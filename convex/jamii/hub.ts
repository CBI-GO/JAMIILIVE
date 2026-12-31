// 12. NEW FILE: convex/jamii/hub.ts
/**
 * Jamii Hub (a person's own tasks, notes and reminders) and the Admin Centre (tasks, incidents, feature tests,
 * releases and knowledge-base pages for Jamii admins).
 *   GET /hub · POST /hub · PATCH /hub/:id · DELETE /hub/:id          (only ever the signed-in person's own items)
 *   GET /admin/centre · POST /admin/centre · PATCH /admin/centre/:id · DELETE /admin/centre/:id   (admins only)
 * Hub reminders arrive as notices (and pushes) from a 5-minute cron; a repeating task done today comes back for its next date.
 */
import { ConvexError, v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import type { Routes } from "./kit";
import { parse, requireAdmin, requireUser } from "./kit";

const fail = (status: number, message: string, code: string) => new ConvexError({ status, message, code });
const MAX_ITEMS = 2000;

// ---------------- dates (Nairobi, no daylight saving) ----------------
const EAT = 3 * 3600_000;
/** "2026-12-24" or "2026-12-24T09:00" (Nairobi) to ms. A date alone means 08:00 that morning. */
export function dueMs(due: string | undefined | null): number | null {
  if (!due) return null;
  const m = /^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}))?$/.exec(due);
  if (!m) return null;
  const t = Date.parse(`${m[1]}T${m[2] ?? "08:00"}:00+03:00`);
  return Number.isNaN(t) ? null : t;
}
/** The next date of a repeating item, keeping the time of day. */
export function nextDue(due: string, repeat: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(T\d{2}:\d{2})?$/.exec(due);
  if (!m) return due;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (repeat === "daily") d.setUTCDate(d.getUTCDate() + 1);
  else if (repeat === "weekly") d.setUTCDate(d.getUTCDate() + 7);
  else if (repeat === "monthly") { const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + 1); const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(day, last)); }
  return d.toISOString().slice(0, 10) + (m[4] ?? "");
}
const todayKE = () => new Date(Date.now() + EAT).toISOString().slice(0, 10);

// ---------------- Hub ----------------
const KIND = z.enum(["task", "note", "reminder"]);
const DUE = z.string().regex(/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/, "Pick a date").nullable().optional();
const ITEM = z.object({
  kind: KIND.default("task"),
  title: z.string().trim().min(1, "Write a title").max(200),
  body: z.string().max(10_000).nullable().optional(),
  status: z.enum(["todo", "doing", "done"]).optional(),
  priority: z.number().int().min(0).max(3).optional(),
  due: DUE,
  repeat: z.enum(["none", "daily", "weekly", "monthly"]).optional(),
  remind: z.number().int().min(-1).max(10080).optional(), // minutes before due; -1 = no reminder
  folder: z.string().trim().max(40).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
});
type ItemIn = z.infer<typeof ITEM>;

const out = (x: Doc<"ttHubItems">) => ({
  id: x._id, kind: x.kind, title: x.title, body: x.body ?? "", status: x.status, priority: x.priority, due: x.due ?? null, repeat: x.repeat ?? "none",
  folder: x.folder ?? null, tags: x.tags ?? [], pinned: !!x.pinned, archived: x.archived, remind_at: x.remindAt ?? null, done_at: x.doneAt ?? null,
  created_at: new Date(x._creationTime).toISOString(), updated_at: new Date(x.updatedAt).toISOString(),
});
/** When to remind: `remind` minutes before the due time (-1 or no due date = no reminder). */
const remindAtOf = (due: string | null | undefined, remind: number) => { const t = dueMs(due); return remind === -1 || t === null ? undefined : t - remind * 60_000; };

export const hubList = internalQuery({
  args: { userId: v.id("ttUsers"), archived: v.boolean() },
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttHubItems").withIndex("by_userId_and_updatedAt", (q) => q.eq("userId", a.userId)).order("desc").take(MAX_ITEMS);
    const items = rows.filter((x) => x.archived === a.archived).map(out);
    const folders = [...new Set(rows.map((x) => x.folder).filter((f): f is string => !!f))].sort();
    return { items, folders, counts: { open: rows.filter((x) => !x.archived && x.kind !== "note" && x.status !== "done").length, archived: rows.filter((x) => x.archived).length } };
  },
});
export const hubCreate = internalMutation({
  args: { userId: v.id("ttUsers"), item: v.any() },
  handler: async (ctx, a) => {
    const b = a.item as ItemIn;
    const n = (await ctx.db.query("ttHubItems").withIndex("by_userId_and_updatedAt", (q) => q.eq("userId", a.userId)).take(MAX_ITEMS + 1)).length;
    if (n >= MAX_ITEMS) throw fail(400, `The Hub keeps up to ${MAX_ITEMS} items. Delete or archive some first.`, "HUB_FULL");
    const repeat = b.repeat && b.repeat !== "none" ? b.repeat : undefined;
    const id = await ctx.db.insert("ttHubItems", {
      userId: a.userId, kind: b.kind, title: b.title, body: b.body || undefined, status: b.kind === "note" ? "todo" : b.status ?? "todo", priority: b.priority ?? 0,
      due: b.due || undefined, repeat, folder: b.folder || undefined, tags: b.tags?.length ? b.tags : undefined, pinned: b.pinned || undefined, archived: false,
      remindAt: b.kind === "note" ? undefined : remindAtOf(b.due, b.remind ?? (b.kind === "reminder" ? 0 : -1)), updatedAt: Date.now(),
    });
    return { item: out((await ctx.db.get("ttHubItems", id))!) };
  },
});
export const hubUpdate = internalMutation({
  args: { userId: v.id("ttUsers"), id: v.string(), item: v.any() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttHubItems", a.id), x = id ? await ctx.db.get("ttHubItems", id) : null;
    if (!x || x.userId !== a.userId) throw fail(404, "That item is not in your Hub", "NOT_FOUND");
    const b = a.item as Partial<ItemIn>, patch: Partial<Doc<"ttHubItems">> = { updatedAt: Date.now() };
    if (b.title !== undefined) patch.title = b.title;
    if (b.body !== undefined) patch.body = b.body || undefined;
    if (b.priority !== undefined) patch.priority = b.priority;
    if (b.folder !== undefined) patch.folder = b.folder || undefined;
    if (b.tags !== undefined) patch.tags = b.tags.length ? b.tags : undefined;
    if (b.pinned !== undefined) patch.pinned = b.pinned || undefined;
    if (b.archived !== undefined) patch.archived = b.archived;
    if (b.kind !== undefined) patch.kind = b.kind;
    if (b.repeat !== undefined) patch.repeat = b.repeat === "none" ? undefined : b.repeat;
    const due = b.due !== undefined ? b.due || undefined : x.due;
    if (b.due !== undefined) patch.due = due;
    if (b.due !== undefined || b.remind !== undefined) {
      const before = x.remindAt !== undefined && dueMs(x.due) !== null ? Math.round((dueMs(x.due)! - x.remindAt) / 60_000) : -1;
      const remind = b.remind ?? before;
      patch.remindAt = remind === -1 ? undefined : (dueMs(due) ?? null) !== null ? dueMs(due)! - remind * 60_000 : undefined;
      patch.remindedAt = undefined;
    }
    let next: string | null = null;
    if (b.status !== undefined && b.status !== x.status) {
      const repeat = patch.repeat !== undefined ? patch.repeat : x.repeat;
      if (b.status === "done" && repeat && due) {
        // a repeating task done: it comes back on its next date, not crossed off for ever
        next = nextDue(due, repeat);
        while ((dueMs(next) ?? 0) < Date.now() - 24 * 3600_000) next = nextDue(next, repeat);
        const before = x.remindAt !== undefined && dueMs(x.due) !== null ? dueMs(x.due)! - x.remindAt : null;
        Object.assign(patch, { status: "todo", due: next, doneAt: Date.now(), remindAt: before === null ? undefined : dueMs(next)! - before, remindedAt: undefined });
      } else Object.assign(patch, { status: b.status, doneAt: b.status === "done" ? Date.now() : undefined });
    }
    await ctx.db.patch("ttHubItems", x._id, patch);
    return { item: out((await ctx.db.get("ttHubItems", x._id))!), next_due: next };
  },
});
export const hubDelete = internalMutation({
  args: { userId: v.id("ttUsers"), id: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttHubItems", a.id), x = id ? await ctx.db.get("ttHubItems", id) : null;
    if (!x || x.userId !== a.userId) throw fail(404, "That item is not in your Hub", "NOT_FOUND");
    await ctx.db.delete("ttHubItems", x._id);
    return { ok: true };
  },
});
/** Every 5 minutes (crons.ts): reminders that are due become notices (and pushes, through the notice sender). */
export const sendHubReminders = internalMutation({
  args: {},
  handler: async (ctx) => {
    let sent = 0;
    for (const x of await ctx.db.query("ttHubItems").withIndex("by_remindAt", (q) => q.gt("remindAt", 0).lte("remindAt", Date.now())).take(500)) {
      if (x.remindedAt !== undefined || x.archived || x.status === "done") { await ctx.db.patch("ttHubItems", x._id, { remindAt: undefined }); continue; }
      const at = dueMs(x.due), mins = at === null ? 0 : Math.round((at - Date.now()) / 60_000);
      await ctx.db.insert("ttNotices", { userId: x.userId, title: `${x.kind === "reminder" ? "Reminder" : "Task"}: ${x.title}`.slice(0, 140), body: mins > 1 ? `Due in ${mins < 120 ? `${mins} min` : `${Math.round(mins / 60)} hours`}` : x.body?.slice(0, 200) || "Due now", link: `/hub?item=${x._id}` });
      await ctx.db.patch("ttHubItems", x._id, { remindedAt: Date.now(), remindAt: undefined });
      sent++;
    }
    return { sent, today: todayKE() };
  },
});

// ---------------- Admin Centre ----------------
export const ADMIN_STATUSES: Record<string, string[]> = {
  task: ["todo", "doing", "blocked", "done"],
  incident: ["open", "investigating", "fixed", "closed"],
  test: ["not_started", "in_development", "awaiting_testing", "failed_testing", "passed_testing", "released", "needs_maintenance"],
  release: ["planned", "deployed", "rolled_back"],
  kb: ["draft", "published"],
};
const AKIND = z.enum(["task", "incident", "test", "release", "kb"]);
const AITEM = z.object({
  kind: AKIND, title: z.string().trim().min(2, "Write a title").max(200), body: z.string().max(40_000).nullable().optional(), status: z.string().max(30).optional(),
  priority: z.number().int().min(0).max(3).optional(), area: z.string().trim().max(60).nullable().optional(), version: z.string().trim().max(30).nullable().optional(),
  assigneeId: z.string().max(64).nullable().optional(), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(), note: z.string().trim().max(1000).optional(),
});
type AItemIn = z.infer<typeof AITEM>;
const aOut = async (ctx: { db: { get: (t: "ttUsers", id: Id<"ttUsers">) => Promise<Doc<"ttUsers"> | null> } }, x: Doc<"ttAdminItems">) => ({
  id: x._id, kind: x.kind, title: x.title, body: x.body ?? "", status: x.status, priority: x.priority ?? 0, area: x.area ?? null, version: x.version ?? null, due: x.due ?? null,
  assignee_id: x.assigneeId ?? null, assignee: x.assigneeId ? (await ctx.db.get("ttUsers", x.assigneeId))?.name ?? null : null,
  created_by: (await ctx.db.get("ttUsers", x.createdBy))?.name ?? null, created_at: new Date(x._creationTime).toISOString(), updated_at: new Date(x.updatedAt).toISOString(),
  log: await Promise.all(x.log.slice(-30).map(async (l) => ({ at: new Date(l.at).toISOString(), by: (await ctx.db.get("ttUsers", l.by))?.name ?? null, text: l.text }))),
});

export const adminList = internalQuery({
  args: { kind: v.string() },
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttAdminItems").withIndex("by_kind_and_updatedAt", (q) => q.eq("kind", a.kind)).order("desc").take(500);
    const admins = (await ctx.db.query("ttUsers").withIndex("by_phone").take(5000)).filter((u) => u.roles.includes("admin")).slice(0, 50).map((u) => ({ id: u._id, name: u.name }));
    return { items: await Promise.all(rows.map((x) => aOut(ctx, x))), statuses: ADMIN_STATUSES[a.kind] ?? [], admins };
  },
});
export const adminSave = internalMutation({
  args: { userId: v.id("ttUsers"), id: v.optional(v.string()), item: v.any() },
  handler: async (ctx, a) => {
    const b = a.item as AItemIn, allowed = ADMIN_STATUSES[b.kind];
    if (b.status && !allowed.includes(b.status)) throw fail(400, `Status must be one of: ${allowed.join(", ")}`, "BAD_STATUS");
    const assigneeId = b.assigneeId ? ctx.db.normalizeId("ttUsers", b.assigneeId) ?? undefined : b.assigneeId === null ? undefined : undefined;
    if (b.assigneeId && !assigneeId) throw fail(400, "Unknown person", "BAD_ASSIGNEE");
    if (!a.id) {
      const id = await ctx.db.insert("ttAdminItems", {
        kind: b.kind, title: b.title, body: b.body || undefined, status: b.status ?? allowed[0], priority: b.priority, area: b.area || undefined, version: b.version || undefined,
        assigneeId, due: b.due || undefined, createdBy: a.userId, log: [{ at: Date.now(), by: a.userId, text: "Created" }], updatedAt: Date.now(),
      });
      if (assigneeId && assigneeId !== a.userId) await ctx.db.insert("ttNotices", { userId: assigneeId, title: `Assigned to you: ${b.title}`.slice(0, 140), link: `/admin/centre?kind=${b.kind}` });
      return { item: await aOut(ctx, (await ctx.db.get("ttAdminItems", id))!) };
    }
    const id = ctx.db.normalizeId("ttAdminItems", a.id), x = id ? await ctx.db.get("ttAdminItems", id) : null;
    if (!x) throw fail(404, "Not found", "NOT_FOUND");
    const changes: string[] = [];
    if (b.status && b.status !== x.status) changes.push(`Status: ${x.status.replace(/_/g, " ")} → ${b.status.replace(/_/g, " ")}`);
    if (b.assigneeId !== undefined && (assigneeId ?? null) !== (x.assigneeId ?? null)) changes.push(assigneeId ? "Assigned" : "Unassigned");
    if (b.note) changes.push(b.note);
    await ctx.db.patch("ttAdminItems", x._id, {
      title: b.title, body: b.body === undefined ? x.body : b.body || undefined, status: b.status ?? x.status, priority: b.priority ?? x.priority,
      area: b.area === undefined ? x.area : b.area || undefined, version: b.version === undefined ? x.version : b.version || undefined,
      assigneeId: b.assigneeId === undefined ? x.assigneeId : assigneeId, due: b.due === undefined ? x.due : b.due || undefined,
      log: changes.length ? [...x.log, ...changes.map((text) => ({ at: Date.now(), by: a.userId, text }))].slice(-100) : x.log, updatedAt: Date.now(),
    });
    if (assigneeId && assigneeId !== x.assigneeId && assigneeId !== a.userId) await ctx.db.insert("ttNotices", { userId: assigneeId, title: `Assigned to you: ${b.title}`.slice(0, 140), link: `/admin/centre?kind=${x.kind}` });
    return { item: await aOut(ctx, (await ctx.db.get("ttAdminItems", x._id))!) };
  },
});
export const adminDelete = internalMutation({
  args: { id: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttAdminItems", a.id), x = id ? await ctx.db.get("ttAdminItems", id) : null;
    if (!x) throw fail(404, "Not found", "NOT_FOUND");
    await ctx.db.delete("ttAdminItems", x._id);
    return { ok: true };
  },
});

// ---------------- HTTP routes (added in router.ts) ----------------
const H = internal.jamii.hub;
export const hubRoutes: Routes = {
  "GET /hub": async (ctx, req) => ({ json: await ctx.runQuery(H.hubList, { userId: await requireUser(ctx, req), archived: req.query.get("archived") === "1" }) }),
  "POST /hub": async (ctx, req) => ({ status: 201, json: await ctx.runMutation(H.hubCreate, { userId: await requireUser(ctx, req), item: parse(ITEM, req.body) }) }),
  "PATCH /hub/:id": async (ctx, req) => ({ json: await ctx.runMutation(H.hubUpdate, { userId: await requireUser(ctx, req), id: req.params.id, item: parse(ITEM.partial(), req.body) }) }),
  "DELETE /hub/:id": async (ctx, req) => ({ json: await ctx.runMutation(H.hubDelete, { userId: await requireUser(ctx, req), id: req.params.id }) }),

  "GET /admin/centre": async (ctx, req) => { await requireAdmin(ctx, req); return { json: await ctx.runQuery(H.adminList, { kind: parse(z.object({ kind: AKIND }), { kind: req.query.get("kind") ?? "task" }).kind }) }; },
  "POST /admin/centre": async (ctx, req) => ({ status: 201, json: await ctx.runMutation(H.adminSave, { userId: await requireAdmin(ctx, req), item: parse(AITEM, req.body) }) }),
  "PATCH /admin/centre/:id": async (ctx, req) => ({ json: await ctx.runMutation(H.adminSave, { userId: await requireAdmin(ctx, req), id: req.params.id, item: parse(AITEM, req.body) }) }),
  "DELETE /admin/centre/:id": async (ctx, req) => { await requireAdmin(ctx, req); return { json: await ctx.runMutation(H.adminDelete, { id: req.params.id }) }; },
};