// 29. NEW FILE: convex/jamii/plus/spaces.ts
/**
 * Batch 14 + 15 — shared spaces for teams, families and projects: members with roles, invitations, tasks, notes, events,
 * shopping lists and emergency contacts in one place.
 *   GET/POST /spaces · GET/PATCH/DELETE /spaces/:id
 *   POST /spaces/:id/members (invite by phone) · POST /spaces/:id/join · POST /spaces/:id/leave
 *   PATCH /spaces/:id/members/:userId (role) · DELETE /spaces/:id/members/:userId (remove: access ends at once)
 *   POST /spaces/:id/items · PATCH/DELETE /spaces/:id/items/:itemId
 * Only active members see a space. Invited people see only its name until they join. The owner cannot be removed.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail } from "../kit";
import { normalizePhone } from "../lib";
import { clip, emit, gated, logActivity, rowOf, tell } from "./common";

const MAX_SPACES = 30, MAX_MEMBERS = 100, MAX_ITEMS = 2000;
const KINDS = ["task", "note", "event", "list", "contact"] as const;
type Member = Doc<"ttSpaceMembers">;
const nameOf = async (ctx: QueryCtx, id: Id<"ttUsers"> | undefined) => (id ? (await ctx.db.get("ttUsers", id))?.name ?? null : null);

async function membership(ctx: QueryCtx, spaceId: Id<"ttSpaces">, userId: Id<"ttUsers">) {
  return ctx.db.query("ttSpaceMembers").withIndex("by_spaceId_and_userId", (q) => q.eq("spaceId", spaceId).eq("userId", userId)).first();
}
/** The space and my active membership; anyone else gets "not found" (never "you are not allowed", which would say it exists). */
async function spaceFor(ctx: QueryCtx, r: Ask, id: string, need: "member" | "admin" | "owner" = "member") {
  const s = await rowOf(ctx, "ttSpaces", id, "That space"), m = await membership(ctx, s._id, r.userId);
  if (!m || m.status !== "active") throw fail(404, "That space was not found", "NOT_FOUND");
  if (need === "owner" && m.role !== "owner") throw fail(403, "Only the space's owner can do this", "FORBIDDEN");
  if (need === "admin" && !["owner", "admin"].includes(m.role)) throw fail(403, "Only the owner or an admin can do this", "FORBIDDEN");
  return { s, m };
}
const activeMembers = async (ctx: QueryCtx, spaceId: Id<"ttSpaces">) => (await ctx.db.query("ttSpaceMembers").withIndex("by_spaceId_and_userId", (q) => q.eq("spaceId", spaceId)).take(MAX_MEMBERS + 50)).filter((x) => x.status === "active");
const itemOut = async (ctx: QueryCtx, x: Doc<"ttSpaceItems">) => ({ id: x._id, kind: x.kind, title: x.title, body: x.body ?? null, due: x.due ?? null, done: x.done, phone: x.phone ?? null, assignee_id: x.assigneeId ?? null, assignee: await nameOf(ctx, x.assigneeId), by: await nameOf(ctx, x.byId), by_id: x.byId, updated_at: new Date(x.updatedAt).toISOString() });
async function notifyOthers(ctx: MutationCtx, s: Doc<"ttSpaces">, me: Id<"ttUsers">, kind: string, title: string, eventKey: string) {
  for (const m of await activeMembers(ctx, s._id)) if (m.userId !== me) await emit(ctx, m.userId, "space.item", `${eventKey}:${m.userId}`, { space: s.name, kind, title });
}

const ITEM = z.object({
  kind: z.enum(KINDS), title: z.string().trim().min(1, "Write a title").max(200), body: z.string().trim().max(4000).optional().nullable(),
  due: z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, "Pick a date").optional().nullable(), done: z.boolean().optional(),
  assigneeId: z.string().max(64).optional().nullable(), phone: z.string().trim().max(20).optional().nullable(),
});

export const handlers: Handlers = gated("spaces", {
  "GET /spaces": read("user", async (ctx, r) => {
    const items = [], invites = [];
    for (const m of await ctx.db.query("ttSpaceMembers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_SPACES * 3)) {
      const s = await ctx.db.get("ttSpaces", m.spaceId);
      if (!s) continue;
      if (m.status === "active") items.push({ id: s._id, name: s.name, kind: s.kind, about: s.about ?? null, role: m.role, members: (await activeMembers(ctx, s._id)).length, updated_at: new Date(s.updatedAt).toISOString() });
      else invites.push({ id: s._id, name: s.name, kind: s.kind, invited_by: await nameOf(ctx, m.invitedBy) });
    }
    return { items: items.sort((a, b) => b.updated_at.localeCompare(a.updated_at)), invites };
  }),
  "POST /spaces": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(2, "Name the space").max(60), kind: z.enum(["team", "family", "project"]), about: z.string().trim().max(300).optional() }));
    if ((await ctx.db.query("ttSpaceMembers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_SPACES + 1)).filter((m) => m.role === "owner").length >= MAX_SPACES) throw fail(400, `You can own up to ${MAX_SPACES} spaces`, "TOO_MANY");
    const id = await ctx.db.insert("ttSpaces", { name: b.name, kind: b.kind, ownerId: r.userId, about: b.about || undefined, updatedAt: Date.now() });
    await ctx.db.insert("ttSpaceMembers", { spaceId: id, userId: r.userId, role: "owner", status: "active", invitedBy: r.userId });
    await logActivity(ctx, { userId: r.userId, area: "spaces", title: `Space made: ${b.name}`, link: `/spaces/${id}` });
    return created({ id });
  }),
  "GET /spaces/:id": read("user", async (ctx, r) => {
    const { s, m } = await spaceFor(ctx, r, r.params.id);
    const members = await Promise.all((await ctx.db.query("ttSpaceMembers").withIndex("by_spaceId_and_userId", (q) => q.eq("spaceId", s._id)).take(MAX_MEMBERS + 50)).map(async (x: Member) => ({ id: x.userId, name: await nameOf(ctx, x.userId), role: x.role, status: x.status })));
    const items = await ctx.db.query("ttSpaceItems").withIndex("by_spaceId", (q) => q.eq("spaceId", s._id)).order("desc").take(MAX_ITEMS);
    return { space: { id: s._id, name: s.name, kind: s.kind, about: s.about ?? null }, me: { role: m.role }, members, items: await Promise.all(items.map((x) => itemOut(ctx, x))) };
  }),
  "PATCH /spaces/:id": write("user", async (ctx, r) => {
    const { s } = await spaceFor(ctx, r, r.params.id, "admin"), b = r.body(z.object({ name: z.string().trim().min(2).max(60).optional(), about: z.string().trim().max(300).nullable().optional() }));
    await ctx.db.patch("ttSpaces", s._id, { ...(b.name ? { name: b.name } : {}), ...(b.about !== undefined ? { about: b.about || undefined } : {}), updatedAt: Date.now() });
    return { ok: true };
  }),
  "DELETE /spaces/:id": write("user", async (ctx, r) => {
    const { s } = await spaceFor(ctx, r, r.params.id, "owner");
    for (const x of await ctx.db.query("ttSpaceItems").withIndex("by_spaceId", (q) => q.eq("spaceId", s._id)).take(MAX_ITEMS)) await ctx.db.delete("ttSpaceItems", x._id);
    for (const x of await ctx.db.query("ttSpaceMembers").withIndex("by_spaceId_and_userId", (q) => q.eq("spaceId", s._id)).take(MAX_MEMBERS + 50)) await ctx.db.delete("ttSpaceMembers", x._id);
    await ctx.db.delete("ttSpaces", s._id);
    return { ok: true };
  }),

  // ---------------- members ----------------
  "POST /spaces/:id/members": write("user", async (ctx, r) => {
    const { s } = await spaceFor(ctx, r, r.params.id, "admin"), b = r.body(z.object({ phone: z.string().trim().min(9).max(20), role: z.enum(["admin", "member"]).default("member") }));
    let phone: string; try { phone = normalizePhone(b.phone); } catch { throw fail(400, "Enter a valid phone number, e.g. 0712 345 678", "BAD_PHONE"); }
    const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();
    if (!u || u.status !== "active") throw fail(404, "Nobody on Jamii has that number yet. Ask them to join Jamii first.", "NO_USER");
    if ((await ctx.db.query("ttSpaceMembers").withIndex("by_spaceId_and_userId", (q) => q.eq("spaceId", s._id)).take(MAX_MEMBERS + 1)).length >= MAX_MEMBERS) throw fail(400, `Up to ${MAX_MEMBERS} members`, "TOO_MANY");
    const old = await membership(ctx, s._id, u._id);
    if (old) throw fail(400, old.status === "active" ? `${u.name} is already a member` : `${u.name} is already invited`, "ALREADY");
    await ctx.db.insert("ttSpaceMembers", { spaceId: s._id, userId: u._id, role: b.role, status: "invited", invitedBy: r.userId });
    await tell(ctx, u._id, `${(await nameOf(ctx, r.userId)) ?? "Someone"} invited you to “${s.name}”`, `A shared ${s.kind} space on Jamii. Open it to join or decline.`, "/spaces");
    return created({ ok: true, name: u.name });
  }),
  "POST /spaces/:id/join": write("user", async (ctx, r) => {
    const s = await rowOf(ctx, "ttSpaces", r.params.id, "That space"), m = await membership(ctx, s._id, r.userId);
    if (!m) throw fail(404, "That space was not found", "NOT_FOUND");
    const { accept } = r.body(z.object({ accept: z.boolean().default(true) }));
    if (m.status === "active") return { ok: true };
    if (accept) await ctx.db.patch("ttSpaceMembers", m._id, { status: "active" }); else await ctx.db.delete("ttSpaceMembers", m._id);
    if (accept) await tell(ctx, m.invitedBy, `${(await nameOf(ctx, r.userId)) ?? "Someone"} joined “${s.name}”`, undefined, `/spaces/${s._id}`);
    return { ok: true, joined: accept };
  }),
  "POST /spaces/:id/leave": write("user", async (ctx, r) => {
    const { s, m } = await spaceFor(ctx, r, r.params.id);
    if (m.role === "owner") throw fail(400, "The owner cannot leave. Give the space to someone else first, or delete it.", "OWNER");
    await ctx.db.delete("ttSpaceMembers", m._id);
    await ctx.db.patch("ttSpaces", s._id, { updatedAt: Date.now() });
    return { ok: true };
  }),
  "PATCH /spaces/:id/members/:userId": write("user", async (ctx, r) => {
    const { s } = await spaceFor(ctx, r, r.params.id, "owner"), b = r.body(z.object({ role: z.enum(["owner", "admin", "member"]) }));
    const uid = ctx.db.normalizeId("ttUsers", r.params.userId), m = uid ? await membership(ctx, s._id, uid) : null;
    if (!m || m.status !== "active") throw fail(404, "That member was not found", "NOT_FOUND");
    if (m.userId === r.userId) throw fail(400, "Change someone else's role", "SELF");
    if (b.role === "owner") {
      // hand over: the old owner becomes an admin
      const me = (await membership(ctx, s._id, r.userId))!;
      await ctx.db.patch("ttSpaceMembers", me._id, { role: "admin" });
      await ctx.db.patch("ttSpaces", s._id, { ownerId: m.userId, updatedAt: Date.now() });
    }
    await ctx.db.patch("ttSpaceMembers", m._id, { role: b.role });
    return { ok: true };
  }),
  "DELETE /spaces/:id/members/:userId": write("user", async (ctx, r) => {
    const { s, m: me } = await spaceFor(ctx, r, r.params.id, "admin");
    const uid = ctx.db.normalizeId("ttUsers", r.params.userId), m = uid ? await membership(ctx, s._id, uid) : null;
    if (!m) throw fail(404, "That member was not found", "NOT_FOUND");
    if (m.role === "owner") throw fail(400, "The owner cannot be removed", "OWNER");
    if (m.role === "admin" && me.role !== "owner") throw fail(403, "Only the owner can remove an admin", "FORBIDDEN");
    await ctx.db.delete("ttSpaceMembers", m._id);
    // their open tasks go back to nobody, so nothing waits on someone who can no longer see it
    for (const x of await ctx.db.query("ttSpaceItems").withIndex("by_spaceId", (q) => q.eq("spaceId", s._id)).take(MAX_ITEMS)) if (x.assigneeId === m.userId) await ctx.db.patch("ttSpaceItems", x._id, { assigneeId: undefined });
    return { ok: true };
  }),

  // ---------------- items ----------------
  "POST /spaces/:id/items": write("user", async (ctx, r) => {
    const { s } = await spaceFor(ctx, r, r.params.id), b = r.body(ITEM);
    if ((await ctx.db.query("ttSpaceItems").withIndex("by_spaceId", (q) => q.eq("spaceId", s._id)).take(MAX_ITEMS + 1)).length >= MAX_ITEMS) throw fail(400, `A space holds up to ${MAX_ITEMS} items`, "TOO_MANY");
    const assigneeId = await assignee(ctx, s._id, b.assigneeId);
    let phone: string | undefined; if (b.phone) { try { phone = normalizePhone(b.phone); } catch { throw fail(400, "Enter a valid phone number, e.g. 0712 345 678", "BAD_PHONE"); } }
    if (b.kind === "contact" && !phone) throw fail(400, "An emergency contact needs a phone number", "PHONE_REQUIRED");
    const id = await ctx.db.insert("ttSpaceItems", { spaceId: s._id, kind: b.kind, title: b.title, body: b.body || undefined, due: b.due || undefined, done: false, assigneeId, phone, byId: r.userId, updatedAt: Date.now() });
    await ctx.db.patch("ttSpaces", s._id, { updatedAt: Date.now() });
    if (assigneeId && assigneeId !== r.userId) await tell(ctx, assigneeId, `${s.name}: ${clip(b.title, 80)}`, "Given to you", `/spaces/${s._id}`);
    await notifyOthers(ctx, s, r.userId, b.kind, b.title, `item:${id}`);
    return created({ item: await itemOut(ctx, (await ctx.db.get("ttSpaceItems", id))!) });
  }),
  "PATCH /spaces/:id/items/:itemId": write("user", async (ctx, r) => {
    const { s } = await spaceFor(ctx, r, r.params.id), x = await rowOf(ctx, "ttSpaceItems", r.params.itemId, "That item");
    if (x.spaceId !== s._id) throw fail(404, "That item was not found", "NOT_FOUND");
    const b = r.body(ITEM.partial());
    const assigneeId = b.assigneeId !== undefined ? await assignee(ctx, s._id, b.assigneeId) : x.assigneeId;
    let phone = x.phone; if (b.phone !== undefined) { try { phone = b.phone ? normalizePhone(b.phone) : undefined; } catch { throw fail(400, "Enter a valid phone number, e.g. 0712 345 678", "BAD_PHONE"); } }
    await ctx.db.patch("ttSpaceItems", x._id, {
      ...(b.title ? { title: b.title } : {}), ...(b.body !== undefined ? { body: b.body || undefined } : {}), ...(b.due !== undefined ? { due: b.due || undefined } : {}),
      ...(b.done !== undefined ? { done: b.done } : {}), assigneeId, phone, updatedAt: Date.now(),
    });
    if (assigneeId && assigneeId !== x.assigneeId && assigneeId !== r.userId) await tell(ctx, assigneeId, `${s.name}: ${clip(b.title ?? x.title, 80)}`, "Given to you", `/spaces/${s._id}`);
    return { item: await itemOut(ctx, (await ctx.db.get("ttSpaceItems", x._id))!) };
  }),
  "DELETE /spaces/:id/items/:itemId": write("user", async (ctx, r) => {
    const { s, m } = await spaceFor(ctx, r, r.params.id), x = await rowOf(ctx, "ttSpaceItems", r.params.itemId, "That item");
    if (x.spaceId !== s._id) throw fail(404, "That item was not found", "NOT_FOUND");
    if (x.byId !== r.userId && !["owner", "admin"].includes(m.role)) throw fail(403, "Only the person who added it, or an admin, can delete it", "FORBIDDEN");
    await ctx.db.delete("ttSpaceItems", x._id);
    return { ok: true };
  }),
});

async function assignee(ctx: QueryCtx, spaceId: Id<"ttSpaces">, id: string | null | undefined) {
  if (!id) return undefined;
  const uid = ctx.db.normalizeId("ttUsers", id), m = uid ? await membership(ctx, spaceId, uid) : null;
  if (!m || m.status !== "active") throw fail(400, "Give it to someone who is a member of this space", "NOT_MEMBER");
  return m.userId;
}

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });