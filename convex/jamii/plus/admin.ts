// 17. NEW FILE: convex/jamii/plus/admin.ts
/**
 * Batch 15 + 16 — one activity timeline for each person, and the owner's monitoring tools.
 *   GET /me/activity                 everything that happened on my account, one searchable list (area, words, older pages)
 *   GET /flags/me                    the parts of Jamii switched off for me (the app hides their buttons; the server refuses them)
 *   GET /admin/flags · PUT /admin/flags/:key      feature switches with who / when / why (a note is needed to switch off)
 *   GET /admin/jobs · POST /admin/jobs/:job/run   background jobs: last runs, failures, run again now
 *   GET /admin/audit                  search the security log (export from the screen)
 *   GET /admin/notices-stats          notices sent in the last day and week
 *   GET /admin/appeals · POST /admin/appeals/:id  locked or suspended people asking for help
 */
import { actionText } from "../core/actions";
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import { internal } from "../../_generated/api";
import type { Handlers } from "../core/area";
import { askArgs, read, runRead, runWrite, write } from "../core/area";
import type { Routes } from "../kit";
import { fail, jsonOr, requireAdmin } from "../kit";
import { HttpError } from "../lib";
import { clip, featureOn, rowOf, tell } from "./common";

/** Every switchable part added in Batches 5–16. */
export const FLAGS: Record<string, string> = {
  "plus.school": "School: timetable versions and health", "plus.erp": "ERP: stock-takes, transfers, role preview", "plus.market": "Market: recently viewed, questions, returns",
  "plus.travel": "GetGo: trip plans, saved places, recipients", "plus.social": "Onea: collections, comment edits, job tools", "plus.chat": "Ji Chat: message reminders",
  "plus.watch": "Live: continue watching, station health", "plus.ai": "Quick AI: memory, prompts, projects", "plus.field": "Field work, public-service requests, invitations",
  "plus.cloud": "Jamii Cloud", "plus.automation": "Jamii Automation", "plus.spaces": "Shared spaces (teams, families)", "plus.modules": "Custom Module Builder",
};
/** Jobs an admin may start by hand from Admin → Jobs. */
const JOBS: Record<string, string> = { chat_reminders: "Ji Chat message reminders", job_alerts: "Job alerts", automation_daily: "Daily automation rules" };

const AREA_LABEL: Record<string, string> = { security: "Security", notice: "Notices" };
export const handlers: Handlers = {
  "GET /me/activity": read("user", async (ctx, r) => {
    const f = r.query(z.object({ area: z.string().max(20).optional(), q: z.string().trim().max(80).optional(), before: z.coerce.number().int().positive().optional() }));
    const before = f.before ?? Number.MAX_SAFE_INTEGER, t = f.q?.toLowerCase(), items: Array<{ id: string; area: string; title: string; body: string | null; link: string | null; at: string; ms: number }> = [];
    const keep = (x: { title: string; body: string | null }) => !t || `${x.title} ${x.body ?? ""}`.toLowerCase().includes(t);
    if (!f.area || !["security", "notice"].includes(f.area)) for (const x of await ctx.db.query("ttActivity").withIndex("by_userId", (q) => q.eq("userId", r.userId).lt("_creationTime", before)).order("desc").take(400)) {
      const row = { id: x._id, area: x.area, title: x.title, body: null, link: x.link ?? null, at: new Date(x._creationTime).toISOString(), ms: x._creationTime };
      if ((!f.area || f.area === x.area) && keep(row)) items.push(row);
    }
    if (!f.area || f.area === "security") for (const x of await ctx.db.query("ttAudit").withIndex("by_userId", (q) => q.eq("userId", r.userId).lt("_creationTime", before)).order("desc").take(400)) {
      const meta = jsonOr<Record<string, unknown>>(x.meta, {}), row = { id: x._id, area: "security", title: actionText(x.action), body: typeof meta.device === "string" ? meta.device : null, link: x.action.startsWith("auth.") ? "/settings#devices" : null, at: new Date(x._creationTime).toISOString(), ms: x._creationTime };
      if (keep(row)) items.push(row);
    }
    if (!f.area || f.area === "notice") for (const n of await ctx.db.query("ttNotices").withIndex("by_userId", (q) => q.eq("userId", r.userId).lt("_creationTime", before)).order("desc").take(400)) {
      const row = { id: n._id, area: "notice", title: n.title, body: n.body ?? null, link: n.link ?? null, at: new Date(n._creationTime).toISOString(), ms: n._creationTime };
      if (keep(row)) items.push(row);
    }
    const page = items.sort((a, b) => b.ms - a.ms).slice(0, 50);
    return { items: page, next: page.length === 50 ? page[page.length - 1].ms : null, areas: { ...AREA_LABEL, school: "School", erp: "Shop and stock", market: "Market", travel: "GetGo", cloud: "Cloud", spaces: "Spaces", field: "Field work", services: "Public services", modules: "Modules" } };
  }),
  "GET /flags/me": read("guest", async (ctx, r) => {
    const user = r.me ? await ctx.db.get("ttUsers", r.me) : null, off: string[] = [];
    for (const key of Object.keys(FLAGS)) if (!(await featureOn(ctx, key, user))) off.push(key);
    return { off };
  }),
  "GET /admin/flags": read("admin", async (ctx) => {
    const rows = new Map((await ctx.db.query("ttFeatureFlags").take(200)).map((x) => [x.key, x]));
    const names = new Map<string, string | null>();
    const who = async (id: string) => { if (!names.has(id)) { const uid = ctx.db.normalizeId("ttUsers", id); names.set(id, uid ? (await ctx.db.get("ttUsers", uid))?.name ?? null : null); } return names.get(id) ?? null; };
    return {
      items: await Promise.all(Object.entries(FLAGS).map(async ([key, label]) => {
        const x = rows.get(key);
        return { key, label, on: x ? x.on : true, audience: x?.audience ?? "everyone", note: x?.note ?? null, history: x ? await Promise.all([...x.history].reverse().slice(0, 20).map(async (h) => ({ at: new Date(h.at).toISOString(), by: await who(h.by), on: h.on, audience: h.audience, note: h.note ?? null }))) : [] };
      })),
    };
  }),
  "PUT /admin/flags/:key": write("admin", async (ctx, r) => {
    const key = r.params.key;
    if (!(key in FLAGS)) throw fail(404, "Unknown switch", "NOT_FOUND");
    const b = r.body(z.object({ on: z.boolean(), audience: z.enum(["everyone", "staff", "admins"]).default("everyone"), note: z.string().trim().max(500).optional() }));
    if ((!b.on || b.audience !== "everyone") && !b.note) throw fail(400, "Write why (for example the problem being fixed), so the team knows when to switch it back", "NOTE_REQUIRED");
    const x = await ctx.db.query("ttFeatureFlags").withIndex("by_key", (q) => q.eq("key", key)).unique(), step = { at: Date.now(), by: r.userId, on: b.on, audience: b.audience, note: b.note || undefined };
    if (x) await ctx.db.patch("ttFeatureFlags", x._id, { on: b.on, audience: b.audience, note: b.note || undefined, history: [...x.history, step].slice(-100), updatedAt: Date.now() });
    else await ctx.db.insert("ttFeatureFlags", { key, label: FLAGS[key], on: b.on, audience: b.audience, note: b.note || undefined, history: [step], updatedAt: Date.now() });
    await ctx.db.insert("ttAudit", { userId: r.userId, action: "admin.flag", entity: "flag", entityId: key, meta: JSON.stringify({ on: b.on, audience: b.audience, note: b.note ?? null }) });
    return { ok: true };
  }),
  "GET /admin/jobs": read("admin", async (ctx) => ({
    items: await Promise.all(Object.entries(JOBS).map(async ([job, label]) => {
      const runs = await ctx.db.query("ttJobRuns").withIndex("by_job", (q) => q.eq("job", job)).order("desc").take(20);
      return { job, label, last: runs[0] ? { at: new Date(runs[0]._creationTime).toISOString(), ok: runs[0].ok, detail: runs[0].detail, ms: runs[0].ms } : null, failures: runs.filter((x) => !x.ok).length, runs: runs.map((x) => ({ at: new Date(x._creationTime).toISOString(), ok: x.ok, detail: x.detail, ms: x.ms })) };
    })),
  })),
  "GET /admin/audit": read("admin", async (ctx, r) => {
    const f = r.query(z.object({ q: z.string().trim().max(80).optional(), action: z.string().trim().max(60).optional(), before: z.coerce.number().int().positive().optional() }));
    const t = f.q?.toLowerCase(), names = new Map<string, { name: string; phone: string } | null>(), out = [];
    let looked = 0;
    for await (const x of ctx.db.query("ttAudit").withIndex("by_creation_time", (q) => q.lt("_creationTime", f.before ?? Date.now() + 1000)).order("desc")) {
      if (++looked > 20_000) break; // one page looks at most this many rows; "Show older" carries on
      if (f.action && !x.action.startsWith(f.action)) continue;
      if (x.userId && !names.has(x.userId)) { const u = await ctx.db.get("ttUsers", x.userId); names.set(x.userId, u ? { name: u.name, phone: u.phone } : null); }
      const u = x.userId ? names.get(x.userId) : null;
      const row = { id: x._id, action: x.action, entity: x.entity, entity_id: x.entityId, user: u?.name ?? null, phone: u?.phone ?? null, meta: x.meta ? clip(x.meta, 300) : null, at: new Date(x._creationTime).toISOString(), ms: x._creationTime };
      if (t && !`${row.action} ${row.user ?? ""} ${row.phone ?? ""} ${row.entity_id} ${row.meta ?? ""}`.toLowerCase().includes(t)) continue;
      out.push(row);
      if (out.length >= 200) break;
    }
    return { items: out, next: out.length === 200 ? out[out.length - 1].ms : null };
  }),
  "GET /admin/notices-stats": read("admin", async (ctx) => {
    const day = Date.now() - 864e5, week = Date.now() - 7 * 864e5, rows = await ctx.db.query("ttNotices").order("desc").take(5000);
    const recent = rows.filter((x) => x._creationTime > week), kinds = new Map<string, number>();
    for (const x of recent) { const k = x.title.split(/[:—-]/)[0].trim().slice(0, 40); kinds.set(k, (kinds.get(k) ?? 0) + 1); }
    return { day: rows.filter((x) => x._creationTime > day).length, week: recent.length, unread_week: recent.filter((x) => !x.readAt).length, top: [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([title, n]) => ({ title, n })), capped: rows.length === 5000 };
  }),
  "GET /admin/appeals": read("admin", async (ctx, r) => {
    const status = r.query(z.object({ status: z.enum(["open", "answered", "closed"]).default("open") })).status;
    return { items: await Promise.all((await ctx.db.query("ttAccountAppeals").withIndex("by_status", (q) => q.eq("status", status)).order("desc").take(200)).map(async (x) => ({ id: x._id, phone: x.phone, message: x.message, status: x.status, reply: x.reply ?? null, account: x.userId ? (await ctx.db.get("ttUsers", x.userId))?.status ?? null : "no account", at: new Date(x._creationTime).toISOString() }))) };
  }),
  "POST /admin/appeals/:id": write("admin", async (ctx, r) => {
    const x = await rowOf(ctx, "ttAccountAppeals", r.params.id, "That request"), b = r.body(z.object({ status: z.enum(["answered", "closed"]), reply: z.string().trim().max(1000).optional() }));
    await ctx.db.patch("ttAccountAppeals", x._id, { status: b.status, reply: b.reply || x.reply });
    if (x.userId && b.reply) await tell(ctx, x.userId, "Jamii support answered your request", b.reply, "/support");
    await ctx.db.insert("ttAudit", { userId: r.userId, action: "admin.appeal", entity: "appeal", entityId: x._id, meta: JSON.stringify({ status: b.status }) });
    return { ok: true };
  }),
};

export const jobRoutes: Routes = {
  "POST /admin/jobs/:job/run": async (ctx, req) => {
    await requireAdmin(ctx, req);
    const job = req.params.job, P = internal.jamii.plus;
    if (job === "chat_reminders") return { json: await ctx.runMutation(P.chat.sendChatReminders, {}) };
    if (job === "job_alerts") return { json: await ctx.runMutation(P.social.sendJobAlerts, {}) };
    if (job === "automation_daily") return { json: await ctx.runMutation(P.automation.runDaily, {}) };
    throw new HttpError(404, "Unknown job", "NOT_FOUND");
  },
};

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });