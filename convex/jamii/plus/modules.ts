// 25. NEW FILE: convex/jamii/plus/modules.ts
/**
 * Batch 15 — Custom Module Builder: a business designs its own records (a form with fields), decides which staff roles may
 * see and edit them, and keeps every version of the design with rollback.
 *   GET /modules · POST /modules · GET/PATCH /modules/:id
 *   PUT  /modules/:id/fields      a new version of the fields · POST /modules/:id/rollback {version}
 *   GET  /modules/:id/records · POST /modules/:id/records · PATCH/DELETE /modules/:id/records/:recordId
 * A design change never damages records: a field's key and type cannot change once used, a removed field is hidden but its
 * values are kept (and come back with it), and a field made required is only asked for on new or edited records.
 * Owners and managers always have access; other staff only through the module's view and edit roles.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail, jsonOr } from "../kit";
import { gated, logActivity, rowOf } from "./common";

export const TYPES = ["text", "longtext", "number", "date", "select", "checkbox", "phone", "email"] as const;
export type Field = { key: string; label: string; type: (typeof TYPES)[number]; required: boolean; options?: string[]; removed?: boolean };
const MAX_MODULES = 30, MAX_FIELDS = 40, MAX_RECORDS = 5000;
const FIELD = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,29}$/, "Field keys: small letters, numbers and _, starting with a letter"), label: z.string().trim().min(1).max(60),
  type: z.enum(TYPES), required: z.boolean().default(false), options: z.array(z.string().trim().min(1).max(60)).max(50).optional(), removed: z.boolean().optional(),
});
const FIELDS = z.array(FIELD).min(1, "Add at least one field").max(MAX_FIELDS);
const ROLES = z.array(z.string().trim().min(1).max(30)).max(20);

const fieldsOf = (m: Doc<"ttModules">) => jsonOr<Field[]>(m.fields, []);
const roleOf = (r: Ask) => r.staffRole ?? r.role;
const canView = (m: Doc<"ttModules">, r: Ask) => r.manager || m.viewRoles.includes("all") || m.viewRoles.includes(roleOf(r)) || canEdit(m, r);
const canEdit = (m: Doc<"ttModules">, r: Ask) => r.manager || m.editRoles.includes("all") || m.editRoles.includes(roleOf(r));
async function moduleFor(ctx: QueryCtx, r: Ask, id: string, need: "view" | "edit" | "manage") {
  const m = await rowOf(ctx, "ttModules", id, "That module");
  if (m.merchantId !== r.m._id || !canView(m, r)) throw fail(404, "That module was not found", "NOT_FOUND");
  if (need === "edit" && !canEdit(m, r)) throw fail(403, "Your role can look at these records but not change them", "FORBIDDEN");
  if (need === "manage" && !r.manager) throw fail(403, "Only an owner or manager can change the module's design", "FORBIDDEN");
  if (need !== "view" && m.status !== "active" && need !== "manage") throw fail(400, "This module is archived", "ARCHIVED");
  return m;
}

/** Is `next` a safe new version of `prev`? Returns the fields to save (keys never lost: missing ones become removed). */
export function nextFields(prev: Field[], next: Field[]): Field[] {
  const keys = new Set<string>();
  for (const f of next) {
    if (keys.has(f.key)) throw fail(400, `Two fields use the key “${f.key}”`, "DUPLICATE_KEY");
    keys.add(f.key);
    if (f.type === "select" && !f.options?.length) throw fail(400, `Give “${f.label}” some choices`, "NO_OPTIONS");
    const old = prev.find((p) => p.key === f.key);
    if (old && old.type !== f.type && !(old.type === "text" && f.type === "longtext") && !(old.type === "longtext" && f.type === "text"))
      throw fail(400, `“${old.label}” is a ${old.type} field and cannot become ${f.type}. Add a new field instead.`, "TYPE_LOCKED");
  }
  // a field left out is kept as removed, so its saved values are never lost
  return [...next.map((f) => ({ ...f, options: f.type === "select" ? f.options : undefined })), ...prev.filter((p) => !keys.has(p.key)).map((p) => ({ ...p, removed: true }))];
}

/** Check one record against the current fields. Values of removed fields are kept as they were. */
export function cleanRecord(fields: Field[], data: Record<string, unknown>, before: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.removed) { if (before[f.key] !== undefined) out[f.key] = before[f.key]; continue; }
    const raw = data[f.key];
    const empty = raw === undefined || raw === null || raw === "";
    if (empty) { if (f.required && f.type !== "checkbox") throw fail(400, `Fill in “${f.label}”`, "REQUIRED"); continue; }
    const bad = () => fail(400, `“${f.label}” is not a valid ${f.type}`, "BAD_VALUE");
    switch (f.type) {
      case "number": { const n = typeof raw === "number" ? raw : Number(raw); if (!Number.isFinite(n)) throw bad(); out[f.key] = n; break; }
      case "checkbox": out[f.key] = raw === true || raw === "true"; break;
      case "date": if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw bad(); out[f.key] = raw; break;
      case "select": if (typeof raw !== "string" || !f.options?.includes(raw)) throw fail(400, `Pick one of the choices for “${f.label}”`, "BAD_VALUE"); out[f.key] = raw; break;
      case "email": if (typeof raw !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw) || raw.length > 120) throw bad(); out[f.key] = raw.trim(); break;
      case "phone": if (typeof raw !== "string" || !/^\+?[\d\s-]{9,16}$/.test(raw)) throw bad(); out[f.key] = raw.replace(/[\s-]/g, ""); break;
      default: if (typeof raw !== "string" && typeof raw !== "number") throw bad(); out[f.key] = String(raw).slice(0, f.type === "longtext" ? 10_000 : 300);
    }
  }
  return out;
}

const modOut = (m: Doc<"ttModules">, r: Ask) => ({
  id: m._id, name: m.name, about: m.about ?? null, version: m.version, fields: fieldsOf(m), view_roles: m.viewRoles, edit_roles: m.editRoles, status: m.status,
  can_edit: canEdit(m, r), can_manage: r.manager, updated_at: new Date(m.updatedAt).toISOString(),
});
const recOut = async (ctx: QueryCtx, x: Doc<"ttModuleRecords">) => ({ id: x._id, data: jsonOr<Record<string, unknown>>(x.data, {}), version: x.version, by: (await ctx.db.get("ttUsers", x.byId))?.name ?? null, updated_at: new Date(x.updatedAt).toISOString() });

export const handlers: Handlers = gated("modules", {
  "GET /modules": read("staff", async (ctx, r) => ({ items: (await ctx.db.query("ttModules").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(MAX_MODULES)).filter((m) => canView(m, r)).map((m) => modOut(m, r)), manager: r.manager, types: TYPES })),
  "POST /modules": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(2, "Name the module").max(60), about: z.string().trim().max(300).optional(), fields: FIELDS, viewRoles: ROLES.default([]), editRoles: ROLES.default([]) }));
    const all = await ctx.db.query("ttModules").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(MAX_MODULES + 1);
    if (all.length >= MAX_MODULES) throw fail(400, `Up to ${MAX_MODULES} modules`, "TOO_MANY");
    if (all.some((m) => m.name.toLowerCase() === b.name.toLowerCase())) throw fail(400, `There is already a module called ${b.name}`, "NAME_TAKEN");
    const fields = JSON.stringify(nextFields([], b.fields as Field[]));
    const id = await ctx.db.insert("ttModules", { merchantId: r.m._id, name: b.name, about: b.about || undefined, version: 1, fields, viewRoles: b.viewRoles, editRoles: b.editRoles, status: "active", history: [{ version: 1, fields, at: Date.now(), by: r.userId, note: "Created" }], updatedAt: Date.now() });
    await logActivity(ctx, { userId: r.userId, merchantId: r.m._id, area: "modules", title: `Module made: ${b.name}`, link: `/merchant/modules/${id}` });
    return created({ id });
  }),
  "GET /modules/:id": read("staff", async (ctx, r) => {
    const m = await moduleFor(ctx, r, r.params.id, "view");
    return { module: modOut(m, r), versions: r.manager ? await Promise.all([...m.history].reverse().map(async (h) => ({ version: h.version, at: new Date(h.at).toISOString(), by: (await ctx.db.get("ttUsers", h.by))?.name ?? null, note: h.note ?? null, fields: jsonOr<Field[]>(h.fields, []).filter((f) => !f.removed).length }))) : [] };
  }),
  "PATCH /modules/:id": write("manage", async (ctx, r) => {
    const m = await moduleFor(ctx, r, r.params.id, "manage"), b = r.body(z.object({ name: z.string().trim().min(2).max(60).optional(), about: z.string().trim().max(300).nullable().optional(), viewRoles: ROLES.optional(), editRoles: ROLES.optional(), status: z.enum(["active", "archived"]).optional() }));
    await ctx.db.patch("ttModules", m._id, { ...(b.name ? { name: b.name } : {}), ...(b.about !== undefined ? { about: b.about || undefined } : {}), ...(b.viewRoles ? { viewRoles: b.viewRoles } : {}), ...(b.editRoles ? { editRoles: b.editRoles } : {}), ...(b.status ? { status: b.status } : {}), updatedAt: Date.now() });
    return { ok: true };
  }),
  "PUT /modules/:id/fields": write("manage", async (ctx, r) => {
    const m = await moduleFor(ctx, r, r.params.id, "manage"), b = r.body(z.object({ fields: FIELDS, note: z.string().trim().max(200).optional() }));
    const fields = JSON.stringify(nextFields(fieldsOf(m), b.fields as Field[]));
    if (fields === m.fields) return { version: m.version, unchanged: true };
    const version = m.version + 1;
    await ctx.db.patch("ttModules", m._id, { fields, version, history: [...m.history, { version, fields, at: Date.now(), by: r.userId, note: b.note || undefined }].slice(-50), updatedAt: Date.now() });
    return { version };
  }),
  "POST /modules/:id/rollback": write("manage", async (ctx, r) => {
    const m = await moduleFor(ctx, r, r.params.id, "manage"), { version } = r.body(z.object({ version: z.number().int().min(1) }));
    const h = m.history.find((x) => x.version === version);
    if (!h) throw fail(404, "That version was not found", "NOT_FOUND");
    // rolling back is itself a new version, checked by the same rules (so nothing saved since is lost)
    const back = jsonOr<Field[]>(h.fields, []), fields = JSON.stringify(nextFields(fieldsOf(m), back.filter((f) => !f.removed)));
    const v2 = m.version + 1;
    await ctx.db.patch("ttModules", m._id, { fields, version: v2, history: [...m.history, { version: v2, fields, at: Date.now(), by: r.userId, note: `Rolled back to version ${version}` }].slice(-50), updatedAt: Date.now() });
    return { version: v2 };
  }),

  // ---------------- records ----------------
  "GET /modules/:id/records": read("staff", async (ctx, r) => {
    const m = await moduleFor(ctx, r, r.params.id, "view"), q = r.query(z.object({ q: z.string().trim().max(80).optional() })).q?.toLowerCase();
    const rows = await ctx.db.query("ttModuleRecords").withIndex("by_moduleId", (x) => x.eq("moduleId", m._id)).order("desc").take(MAX_RECORDS);
    const shown = q ? rows.filter((x) => x.data.toLowerCase().includes(q)) : rows;
    return { items: await Promise.all(shown.slice(0, 1000).map((x) => recOut(ctx, x))), total: rows.length };
  }),
  "POST /modules/:id/records": write("staff", async (ctx, r) => {
    const m = await moduleFor(ctx, r, r.params.id, "edit"), { data } = r.body(z.object({ data: z.record(z.string().max(30), z.unknown()) }));
    if ((await ctx.db.query("ttModuleRecords").withIndex("by_moduleId", (x) => x.eq("moduleId", m._id)).take(MAX_RECORDS + 1)).length >= MAX_RECORDS) throw fail(400, `A module holds up to ${MAX_RECORDS} records`, "TOO_MANY");
    const id = await ctx.db.insert("ttModuleRecords", { moduleId: m._id, merchantId: m.merchantId, version: m.version, data: JSON.stringify(cleanRecord(fieldsOf(m), data)), byId: r.userId, updatedAt: Date.now() });
    return created({ record: await recOut(ctx, (await ctx.db.get("ttModuleRecords", id))!) });
  }),
  "PATCH /modules/:id/records/:recordId": write("staff", async (ctx, r) => {
    const m = await moduleFor(ctx, r, r.params.id, "edit"), x = await rowOf(ctx, "ttModuleRecords", r.params.recordId, "That record");
    if (x.moduleId !== m._id) throw fail(404, "That record was not found", "NOT_FOUND");
    const { data } = r.body(z.object({ data: z.record(z.string().max(30), z.unknown()) })), before = jsonOr<Record<string, unknown>>(x.data, {});
    await ctx.db.patch("ttModuleRecords", x._id, { data: JSON.stringify(cleanRecord(fieldsOf(m), { ...before, ...data }, before)), version: m.version, byId: r.userId, updatedAt: Date.now() });
    return { record: await recOut(ctx, (await ctx.db.get("ttModuleRecords", x._id))!) };
  }),
  "DELETE /modules/:id/records/:recordId": write("staff", async (ctx, r) => {
    const m = await moduleFor(ctx, r, r.params.id, "edit"), x = await rowOf(ctx, "ttModuleRecords", r.params.recordId, "That record");
    if (x.moduleId !== m._id) throw fail(404, "That record was not found", "NOT_FOUND");
    await ctx.db.delete("ttModuleRecords", x._id);
    return { ok: true };
  }),
});

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });