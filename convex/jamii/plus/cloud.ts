// 21. NEW FILE: convex/jamii/plus/cloud.ts
/**
 * Batch 15 — Jamii Cloud: a person's files with folders, versions, a trash, sharing and revoking, and downloads that are
 * checked every time (the file passes through Jamii, so a revoked share stops working at once).
 *   POST /cloud/upload-url → the phone uploads → POST /cloud/files {storageId, name, folderId?, fileId? (= new version)}
 *   GET /cloud · GET /cloud/files/:id · PATCH /cloud/files/:id (rename, move, trash, restore) · DELETE /cloud/files/:id (from the trash, for ever)
 *   POST /cloud/files/:id/restore-version · GET /cloud/files/:id/download?v=
 *   POST /cloud/folders · PATCH/DELETE /cloud/folders/:id
 *   POST /cloud/files/:id/shares (a person by phone, or a link) · DELETE /cloud/shares/:id · GET /cloud/shared
 *   GET /cloud/s/:token · GET /cloud/s/:token/download   (a share link; no sign-in)
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Routes } from "../kit";
import { fail, optionalUser, requireUser } from "../kit";
import { HttpError, normalizePhone, randomToken, sha256Hex } from "../lib";
import { emit, gated, logActivity, rowOf, tell } from "./common";

export const QUOTA = 500 * 1024 * 1024;
export const MAX_FILE = 19 * 1024 * 1024; // downloads pass through Jamii's server, which answers up to 20 MB (headers included)
const MAX_VERSIONS = 20, MAX_FILES = 3000;
const ID = z.string().min(5).max(80);
const NAME = z.string().trim().min(1, "Give it a name").max(120).refine((n) => !/[\\/<>:"|?*]/.test(n), "Names cannot contain \\ / < > : \" | ? *");

type File = Doc<"ttCloudFiles">;
const uniqueBytes = (versions: File["versions"]) => { const seen = new Map<string, number>(); for (const x of versions) seen.set(x.storageId, x.size); return [...seen.values()].reduce((a, b) => a + b, 0); };
async function usedBytes(ctx: QueryCtx, ownerId: Id<"ttUsers">) { return (await ctx.db.query("ttCloudFiles").withIndex("by_ownerId", (q) => q.eq("ownerId", ownerId)).take(MAX_FILES)).reduce((n, f) => n + f.bytes, 0); }
const nameOf = async (ctx: QueryCtx, id: Id<"ttUsers"> | undefined) => (id ? (await ctx.db.get("ttUsers", id))?.name ?? null : null);

/** What this person may do with a file: owner, edit (shared to edit), view (shared), or nothing. */
async function accessTo(ctx: QueryCtx, f: File, userId: Id<"ttUsers"> | undefined): Promise<"owner" | "edit" | "view" | null> {
  if (!userId) return null;
  if (f.ownerId === userId) return "owner";
  if (f.deletedAt) return null;
  const now = Date.now();
  const s = (await ctx.db.query("ttCloudShares").withIndex("by_fileId", (q) => q.eq("fileId", f._id)).take(100)).find((x) => x.toUserId === userId && !x.revokedAt && (!x.expiresAt || x.expiresAt > now));
  return s ? (s.canEdit ? "edit" : "view") : null;
}
const fileOut = async (ctx: QueryCtx, f: File, access: string) => ({
  id: f._id, name: f.name, mime: f.mime, size: f.versions[f.versions.length - 1]?.size ?? 0, folder_id: f.folderId ?? null, versions: f.versions.length, trashed: !!f.deletedAt,
  updated_at: new Date(f.updatedAt).toISOString(), owner: access === "owner" ? null : await nameOf(ctx, f.ownerId), access,
});
const mine = async (ctx: QueryCtx, r: Ask, id: string) => { const f = await rowOf(ctx, "ttCloudFiles", id, "That file"); if (f.ownerId !== r.userId) throw fail(404, "That file was not found", "NOT_FOUND"); return f; };
const folderMine = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttCloudFolders", id, "That folder"); if (x.ownerId !== r.userId) throw fail(404, "That folder was not found", "NOT_FOUND"); return x; };

export const handlers: Handlers = gated("cloud", {
  "GET /cloud": read("user", async (ctx, r) => {
    const f = r.query(z.object({ folder: ID.optional(), trash: z.enum(["1"]).optional(), q: z.string().trim().max(80).optional() }));
    const files = await ctx.db.query("ttCloudFiles").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(MAX_FILES);
    const folders = await ctx.db.query("ttCloudFolders").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(1000);
    const t = f.q?.toLowerCase();
    const shown = files.filter((x) => (f.trash ? !!x.deletedAt : !x.deletedAt) && (t ? x.name.toLowerCase().includes(t) : f.trash ? true : (x.folderId ?? null) === (f.folder ?? null)));
    return {
      folder: f.folder ? { id: f.folder, name: (await folderMine(ctx, r, f.folder)).name } : null,
      folders: t || f.trash ? [] : folders.filter((x) => (x.parentId ?? null) === (f.folder ?? null)).map((x) => ({ id: x._id, name: x.name })).sort((a, b) => a.name.localeCompare(b.name)),
      all_folders: folders.map((x) => ({ id: x._id, name: x.name, parent_id: x.parentId ?? null })),
      files: await Promise.all(shown.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 500).map((x) => fileOut(ctx, x, "owner"))),
      used: files.reduce((n, x) => n + x.bytes, 0), quota: QUOTA,
    };
  }),
  "POST /cloud/files": write("user", async (ctx, r) => {
    const b = r.body(z.object({ storageId: ID, name: NAME.optional(), folderId: ID.optional(), fileId: ID.optional(), note: z.string().trim().max(200).optional() }));
    const sid = ctx.db.system.normalizeId("_storage", b.storageId), meta = sid ? await ctx.db.system.get(sid) : null;
    if (!sid || !meta) throw fail(400, "The upload did not finish. Try again.", "BAD_UPLOAD");
    if (!meta.size) { await ctx.storage.delete(sid); throw fail(400, "That file is empty", "EMPTY"); }
    if (meta.size > MAX_FILE) { await ctx.storage.delete(sid); throw fail(413, `Files up to ${MAX_FILE / 1048576} MB`, "TOO_BIG"); }
    // the same upload can only be in one Cloud file: deleting one must never break another
    if ((await ctx.db.query("ttCloudFiles").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(MAX_FILES)).some((f) => f.versions.some((x) => x.storageId === sid))) throw fail(400, "This upload is already in your Cloud. Upload the file again.", "ALREADY_USED");
    const v0 = { storageId: sid, size: meta.size, at: Date.now(), by: r.userId, note: b.note || undefined };
    if (b.fileId) {
      const f = await rowOf(ctx, "ttCloudFiles", b.fileId, "That file"), access = await accessTo(ctx, f, r.userId);
      if (access !== "owner" && access !== "edit") throw fail(404, "That file was not found", "NOT_FOUND");
      if (f.deletedAt) throw fail(400, "Restore the file from the trash first", "TRASHED");
      if ((await usedBytes(ctx, f.ownerId)) + meta.size > QUOTA) { await ctx.storage.delete(sid); throw fail(413, "The owner's Cloud is full", "QUOTA"); }
      let versions = [...f.versions, v0];
      const drop = versions.length > MAX_VERSIONS ? versions.slice(0, versions.length - MAX_VERSIONS) : [];
      versions = versions.slice(-MAX_VERSIONS);
      for (const d of drop) if (!versions.some((x) => x.storageId === d.storageId)) await ctx.storage.delete(d.storageId);
      await ctx.db.patch("ttCloudFiles", f._id, { versions, bytes: uniqueBytes(versions), mime: meta.contentType ?? f.mime, updatedAt: Date.now() });
      if (f.ownerId !== r.userId) await tell(ctx, f.ownerId, `New version of ${f.name}`, `By ${(await nameOf(ctx, r.userId)) ?? "someone you shared it with"}`, `/cloud?file=${f._id}`);
      return { file: await fileOut(ctx, (await ctx.db.get("ttCloudFiles", f._id))!, access) };
    }
    if (!b.name) throw fail(400, "Give the file a name", "VALIDATION");
    if (b.folderId) await folderMine(ctx, r, b.folderId);
    const all = await ctx.db.query("ttCloudFiles").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(MAX_FILES + 1);
    if (all.length >= MAX_FILES) { await ctx.storage.delete(sid); throw fail(400, `Up to ${MAX_FILES} files`, "TOO_MANY"); }
    if (all.reduce((n, x) => n + x.bytes, 0) + meta.size > QUOTA) { await ctx.storage.delete(sid); throw fail(413, `Your Cloud is full (${QUOTA / 1048576} MB). Empty the trash or delete old versions.`, "QUOTA"); }
    const id = await ctx.db.insert("ttCloudFiles", { ownerId: r.userId, folderId: b.folderId ? ctx.db.normalizeId("ttCloudFolders", b.folderId) ?? undefined : undefined, name: b.name, mime: meta.contentType ?? "application/octet-stream", versions: [v0], bytes: meta.size, updatedAt: Date.now() });
    await logActivity(ctx, { userId: r.userId, area: "cloud", title: `File added: ${b.name}`, link: `/cloud?file=${id}` });
    return created({ file: await fileOut(ctx, (await ctx.db.get("ttCloudFiles", id))!, "owner") });
  }),
  "GET /cloud/files/:id": read("user", async (ctx, r) => {
    const f = await rowOf(ctx, "ttCloudFiles", r.params.id, "That file"), access = await accessTo(ctx, f, r.userId);
    if (!access) throw fail(404, "That file was not found", "NOT_FOUND");
    const shares = access === "owner" ? await Promise.all((await ctx.db.query("ttCloudShares").withIndex("by_fileId", (q) => q.eq("fileId", f._id)).take(100)).map(async (s) => ({
      id: s._id, to: s.toUserId ? await nameOf(ctx, s.toUserId) : null, link: !!s.tokenHash, can_edit: s.canEdit, revoked: !!s.revokedAt,
      expires_at: s.expiresAt ? new Date(s.expiresAt).toISOString() : null, created_at: new Date(s._creationTime).toISOString(),
    }))) : [];
    return {
      file: await fileOut(ctx, f, access),
      versions: await Promise.all(f.versions.map(async (x, i) => ({ index: i, size: x.size, at: new Date(x.at).toISOString(), by: await nameOf(ctx, x.by), note: x.note ?? null, current: i === f.versions.length - 1 }))).then((a) => a.reverse()),
      shares,
    };
  }),
  "PATCH /cloud/files/:id": write("user", async (ctx, r) => {
    const f = await mine(ctx, r, r.params.id), b = r.body(z.object({ name: NAME.optional(), folderId: ID.nullable().optional(), trashed: z.boolean().optional() }));
    if (b.folderId) await folderMine(ctx, r, b.folderId);
    await ctx.db.patch("ttCloudFiles", f._id, {
      ...(b.name ? { name: b.name } : {}), ...(b.folderId !== undefined ? { folderId: b.folderId ? ctx.db.normalizeId("ttCloudFolders", b.folderId) ?? undefined : undefined } : {}),
      ...(b.trashed !== undefined ? { deletedAt: b.trashed ? Date.now() : undefined } : {}), updatedAt: Date.now(),
    });
    return { ok: true };
  }),
  "DELETE /cloud/files/:id": write("user", async (ctx, r) => {
    const f = await mine(ctx, r, r.params.id);
    if (!f.deletedAt) throw fail(400, "Move it to the trash first", "NOT_TRASHED");
    for (const sid of new Set(f.versions.map((x) => x.storageId))) await ctx.storage.delete(sid);
    for (const s of await ctx.db.query("ttCloudShares").withIndex("by_fileId", (q) => q.eq("fileId", f._id)).take(100)) await ctx.db.delete("ttCloudShares", s._id);
    await ctx.db.delete("ttCloudFiles", f._id);
    return { ok: true };
  }),
  "POST /cloud/files/:id/restore-version": write("user", async (ctx, r) => {
    const f = await rowOf(ctx, "ttCloudFiles", r.params.id, "That file"), access = await accessTo(ctx, f, r.userId);
    if (access !== "owner" && access !== "edit") throw fail(404, "That file was not found", "NOT_FOUND");
    const { index } = r.body(z.object({ index: z.number().int().min(0) }));
    const old = f.versions[index];
    if (!old) throw fail(404, "That version was not found", "NOT_FOUND");
    if (index === f.versions.length - 1) return { ok: true, same: true };
    // the old version comes back as the newest one, byte for byte (same stored file); nothing is lost
    const versions = [...f.versions, { ...old, at: Date.now(), by: r.userId, note: `Restored from ${new Date(old.at).toISOString().slice(0, 16).replace("T", " ")}` }].slice(-MAX_VERSIONS);
    for (const d of f.versions) if (!versions.some((x) => x.storageId === d.storageId)) await ctx.storage.delete(d.storageId);
    await ctx.db.patch("ttCloudFiles", f._id, { versions, bytes: uniqueBytes(versions), updatedAt: Date.now() });
    return { ok: true };
  }),
  "POST /cloud/folders": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: NAME, parentId: ID.optional() }));
    if (b.parentId) await folderMine(ctx, r, b.parentId);
    const all = await ctx.db.query("ttCloudFolders").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(1001);
    if (all.length >= 1000) throw fail(400, "Up to 1,000 folders", "TOO_MANY");
    if (all.some((x) => (x.parentId ?? null) === (b.parentId ?? null) && x.name.toLowerCase() === b.name.toLowerCase())) throw fail(400, `There is already a folder called ${b.name} here`, "NAME_TAKEN");
    return created({ id: await ctx.db.insert("ttCloudFolders", { ownerId: r.userId, parentId: b.parentId ? ctx.db.normalizeId("ttCloudFolders", b.parentId) ?? undefined : undefined, name: b.name }) });
  }),
  "PATCH /cloud/folders/:id": write("user", async (ctx, r) => {
    const x = await folderMine(ctx, r, r.params.id), { name } = r.body(z.object({ name: NAME }));
    await ctx.db.patch("ttCloudFolders", x._id, { name });
    return { ok: true };
  }),
  "DELETE /cloud/folders/:id": write("user", async (ctx, r) => {
    const x = await folderMine(ctx, r, r.params.id);
    const files = (await ctx.db.query("ttCloudFiles").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(MAX_FILES)).filter((f) => f.folderId === x._id && !f.deletedAt);
    const subs = (await ctx.db.query("ttCloudFolders").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(1000)).filter((f) => f.parentId === x._id);
    if (files.length || subs.length) throw fail(400, "Empty the folder first", "NOT_EMPTY");
    await ctx.db.delete("ttCloudFolders", x._id);
    return { ok: true };
  }),

  // ---------------- sharing ----------------
  "POST /cloud/files/:id/shares": write("user", async (ctx, r) => {
    const f = await mine(ctx, r, r.params.id);
    if (f.deletedAt) throw fail(400, "Restore the file from the trash first", "TRASHED");
    const b = r.body(z.object({ phone: z.string().trim().max(20).optional(), link: z.boolean().default(false), canEdit: z.boolean().default(false), days: z.number().int().min(1).max(365).optional() }));
    if (!b.link && !b.phone) throw fail(400, "Share with a phone number, or make a link", "VALIDATION");
    if ((await ctx.db.query("ttCloudShares").withIndex("by_fileId", (q) => q.eq("fileId", f._id)).take(101)).filter((s) => !s.revokedAt).length >= 50) throw fail(400, "Up to 50 open shares per file", "TOO_MANY");
    const expiresAt = b.days ? Date.now() + b.days * 864e5 : undefined;
    if (b.link) {
      const token = randomToken(24);
      await ctx.db.insert("ttCloudShares", { fileId: f._id, ownerId: r.userId, tokenHash: await sha256Hex(`cloud:${token}`), canEdit: false, expiresAt });
      return created({ url: `${r.appUrl}/cloud/s/${token}`, note: "Anyone with this link can download the file until you turn the link off." });
    }
    let phone: string; try { phone = normalizePhone(b.phone!); } catch { throw fail(400, "Enter a valid phone number, e.g. 0712 345 678", "BAD_PHONE"); }
    const to = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();
    if (!to || to.status !== "active") throw fail(404, "Nobody on Jamii has that number yet", "NO_USER");
    if (to._id === r.userId) throw fail(400, "That is your own number", "SELF");
    const old = (await ctx.db.query("ttCloudShares").withIndex("by_fileId", (q) => q.eq("fileId", f._id)).take(100)).find((s) => s.toUserId === to._id && !s.revokedAt);
    if (old) await ctx.db.patch("ttCloudShares", old._id, { canEdit: b.canEdit, expiresAt });
    else await ctx.db.insert("ttCloudShares", { fileId: f._id, ownerId: r.userId, toUserId: to._id, canEdit: b.canEdit, expiresAt });
    const from = (await nameOf(ctx, r.userId)) ?? "Someone";
    await tell(ctx, to._id, `${from} shared “${f.name}” with you`, b.canEdit ? "You can view and add new versions." : "You can view and download it.", "/cloud?tab=shared");
    await emit(ctx, to._id, "cloud.shared", `share:${f._id}:${to._id}:${Date.now()}`, { file: f.name, from });
    return created({ ok: true, to: to.name });
  }),
  "DELETE /cloud/shares/:id": write("user", async (ctx, r) => {
    const s = await rowOf(ctx, "ttCloudShares", r.params.id, "That share");
    if (s.ownerId !== r.userId) throw fail(404, "That share was not found", "NOT_FOUND");
    if (!s.revokedAt) await ctx.db.patch("ttCloudShares", s._id, { revokedAt: Date.now() });
    return { ok: true };
  }),
  "GET /cloud/shared": read("user", async (ctx, r) => {
    const now = Date.now(), out = [];
    for (const s of await ctx.db.query("ttCloudShares").withIndex("by_toUserId", (q) => q.eq("toUserId", r.userId)).take(500)) {
      if (s.revokedAt || (s.expiresAt && s.expiresAt < now)) continue;
      const f = await ctx.db.get("ttCloudFiles", s.fileId);
      if (f && !f.deletedAt) out.push(await fileOut(ctx, f, s.canEdit ? "edit" : "view"));
    }
    return { files: out };
  }),
  "GET /cloud/s/:token": read("public", async (ctx, r) => {
    const s = await linkShare(ctx, r.params.token), f = await ctx.db.get("ttCloudFiles", s.fileId);
    if (!f || f.deletedAt) throw fail(404, "This file is no longer shared", "LINK_OFF");
    return { name: f.name, mime: f.mime, size: f.versions[f.versions.length - 1]?.size ?? 0, owner: (await nameOf(ctx, f.ownerId))?.split(" ")[0] ?? null };
  }),
});

async function linkShare(ctx: QueryCtx, token: string) {
  const tokenHash = await sha256Hex(`cloud:${token}`);
  const s = await ctx.db.query("ttCloudShares").withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash)).first();
  if (!s || s.revokedAt || (s.expiresAt && s.expiresAt < Date.now())) throw fail(404, "This link was turned off by its owner, has expired, or is wrong.", "LINK_OFF");
  return s;
}

/** The stored file a download may send, after every check. null = not allowed (answered as not found). */
export const downloadable = internalQuery({
  args: { userId: v.optional(v.id("ttUsers")), fileId: v.optional(v.string()), token: v.optional(v.string()), version: v.optional(v.number()) },
  handler: async (ctx, a) => {
    let f: File | null = null;
    if (a.token) { try { const s = await linkShare(ctx, a.token); f = await ctx.db.get("ttCloudFiles", s.fileId); if (f?.deletedAt) f = null; } catch { return null; } }
    else if (a.fileId) { const id = ctx.db.normalizeId("ttCloudFiles", a.fileId); f = id ? await ctx.db.get("ttCloudFiles", id) : null; if (f && !(await accessTo(ctx, f, a.userId))) f = null; }
    if (!f) return null;
    const ver = a.version !== undefined && !a.token ? f.versions[a.version] : f.versions[f.versions.length - 1];
    return ver ? { storageId: ver.storageId, name: f.name, mime: f.mime } : null;
  },
});

export const cloudRoutes: Routes = {
  "POST /cloud/upload-url": async (ctx, req) => { await requireUser(ctx, req); return { json: { url: await ctx.storage.generateUploadUrl(), max: MAX_FILE } }; },
  "GET /cloud/files/:id/download": async (ctx, req) => {
    const userId = await requireUser(ctx, req), ver = req.query.get("v");
    return send(ctx, await ctx.runQuery(internal.jamii.plus.cloud.downloadable, { userId, fileId: req.params.id, version: ver !== null && /^\d{1,3}$/.test(ver) ? Number(ver) : undefined }));
  },
  "GET /cloud/s/:token/download": async (ctx, req) => {
    void (await optionalUser(ctx, req));
    return send(ctx, await ctx.runQuery(internal.jamii.plus.cloud.downloadable, { token: req.params.token }));
  },
};
async function send(ctx: Parameters<Routes[string]>[0], x: { storageId: Id<"_storage">; name: string; mime: string } | null) {
  if (!x) throw new HttpError(404, "That file was not found, or it is no longer shared with you", "NOT_FOUND");
  const blob = await ctx.storage.get(x.storageId);
  if (!blob) throw new HttpError(404, "The file is missing. Try another version.", "NOT_FOUND");
  return { raw: { body: await blob.arrayBuffer(), contentType: x.mime || "application/octet-stream", filename: x.name.replace(/[^\x20-\x7E]/g, "_") } }; // header values must be plain ASCII
}

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });