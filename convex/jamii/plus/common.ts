// 22. NEW FILE: convex/jamii/plus/common.ts
/**
 * Shared by every Batch 5–16 module:
 *   logActivity  one line in the person's Activity timeline (/activity)
 *   emit         an event (a return was asked for, a request changed ...): the person's Automation rules run on it, once
 *   prefs        small personal settings (age limit, AI memory on/paused)
 *   gated        a module switched off by an admin (Admin → Feature switches) answers 403 on the server, not only in the app
 */
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id, TableNames } from "../../_generated/dataModel";
import type { Handlers, ReadHandler, WriteHandler } from "../core/area";
import { fail } from "../kit";

export type Uid = Id<"ttUsers">;
export const now = () => Date.now();
export const iso = (ms: number | undefined | null) => (ms ? new Date(ms).toISOString() : null);
export const created = (x: { _creationTime: number }) => new Date(x._creationTime).toISOString();
export const clip = (s: string | undefined | null, n: number) => (s ? (s.length > n ? `${s.slice(0, n - 1)}…` : s) : "");

/** A row of `table` by an id from the address bar or a form; 404 when it is not a real id of that table. */
export async function rowOf<T extends TableNames>(ctx: QueryCtx, table: T, id: string | undefined, what = "That"): Promise<Doc<T>> {
  const nid = id ? ctx.db.normalizeId(table, id) : null, x = nid ? await ctx.db.get(table, nid) : null;
  if (!x) throw fail(404, `${what} was not found`, "NOT_FOUND");
  return x;
}

// ---------------- activity timeline ----------------
export async function logActivity(ctx: MutationCtx, a: { userId: Uid; merchantId?: Id<"ttMerchants">; area: string; title: string; link?: string }) {
  await ctx.db.insert("ttActivity", { userId: a.userId, merchantId: a.merchantId, area: a.area, title: clip(a.title, 200), link: a.link });
}
/** A notice (bell, and a push through the notice sender). Notices also show in the Activity timeline. */
export async function tell(ctx: MutationCtx, userId: Uid, title: string, body?: string, link?: string) {
  await ctx.db.insert("ttNotices", { userId, title: clip(title, 140), body: body ? clip(body, 300) : undefined, link });
}

// ---------------- personal settings ----------------
export async function getPref(ctx: QueryCtx, userId: Uid, key: string): Promise<string | null> {
  return (await ctx.db.query("ttPlusPrefs").withIndex("by_userId_and_key", (q) => q.eq("userId", userId).eq("key", key)).unique())?.value ?? null;
}
export async function setPref(ctx: MutationCtx, userId: Uid, key: string, value: string | null) {
  const old = await ctx.db.query("ttPlusPrefs").withIndex("by_userId_and_key", (q) => q.eq("userId", userId).eq("key", key)).unique();
  if (value === null) { if (old) await ctx.db.delete("ttPlusPrefs", old._id); return; }
  if (old) await ctx.db.patch("ttPlusPrefs", old._id, { value }); else await ctx.db.insert("ttPlusPrefs", { userId, key, value });
}

// ---------------- age limit (parental controls, Batch 12) ----------------
export const AGES = ["G", "PG", "13", "16", "18"] as const;
const ageRank = (a: string) => { const i = (AGES as readonly string[]).indexOf(a); return i === -1 ? AGES.length - 1 : i; };
/** The highest age rating this person may watch; null = no limit. */
export async function ageLimitOf(ctx: QueryCtx, userId: Uid | undefined): Promise<string | null> {
  return userId ? await getPref(ctx, userId, "age_limit") : null;
}
export const ageAllowed = (titleAge: string, limit: string | null) => !limit || ageRank(titleAge) <= ageRank(limit);

// ---------------- feature switches (Batch 16) ----------------
/** Is this feature on for this person? A switch nobody created is on. */
export async function featureOn(ctx: QueryCtx, key: string, user: Doc<"ttUsers"> | null, isStaff = false): Promise<boolean> {
  const f = await ctx.db.query("ttFeatureFlags").withIndex("by_key", (q) => q.eq("key", key)).unique();
  if (!f) return true;
  if (user?.roles.includes("admin")) return true; // admins always see it, to test before turning it back on
  if (!f.on) return false;
  return f.audience === "everyone" || (f.audience === "staff" && (isStaff || !!user?.roles.includes("merchant")));
}
/** Every handler of a module first checks its switch (plus.<area>). */
export function gated(area: string, handlers: Handlers): Handlers {
  const key = `plus.${area}`, out: Handlers = {};
  for (const [route, h] of Object.entries(handlers)) {
    const check = async (ctx: QueryCtx, r: Parameters<ReadHandler["read"]>[1]) => {
      const user = r.me ? await ctx.db.get("ttUsers", r.me) : null;
      if (!(await featureOn(ctx, key, user))) throw fail(403, "This part of Jamii is switched off for now. Try again later.", "FEATURE_OFF");
    };
    out[route] = "read" in h
      ? { who: h.who, read: async (ctx, r) => { await check(ctx, r); return h.read(ctx, r); } } satisfies ReadHandler
      : { who: h.who, write: async (ctx, r) => { await check(ctx, r); return h.write(ctx, r); } } satisfies WriteHandler;
  }
  return out;
}

// ---------------- Automation (Batch 15) ----------------
/** What can start a rule, and the details a condition can look at. */
export const TRIGGERS: Record<string, { label: string; fields: string[] }> = {
  "market.return": { label: "A buyer asks to return or cancel an order (sellers)", fields: ["reason", "kind", "shop"] },
  "market.question": { label: "Someone asks a question about my item (sellers)", fields: ["item", "question"] },
  "service.update": { label: "My public-service request changes", fields: ["status", "category", "ref"] },
  "field.task": { label: "A field task is given to me", fields: ["title", "place"] },
  "space.item": { label: "Something is added to a shared space I am in", fields: ["space", "kind", "title"] },
  "cloud.shared": { label: "Someone shares a file with me", fields: ["file", "from"] },
  "event.rsvp": { label: "A guest answers my event invitation", fields: ["rsvp", "event", "category"] },
  daily: { label: "Every morning at 07:00", fields: ["weekday"] },
};
export const OPS = ["equals", "not_equals", "contains"] as const;
export const ACTIONS = ["notice", "hub_task"] as const;
const fill = (text: string, data: Record<string, string>) => text.replace(/\{(\w+)\}/g, (_, k: string) => data[k] ?? "");
export const matches = (conds: Doc<"ttAutoRules">["conditions"], data: Record<string, string>) => conds.every((c) => {
  const got = (data[c.field] ?? "").toLowerCase(), want = c.value.toLowerCase();
  return c.op === "equals" ? got === want : c.op === "not_equals" ? got !== want : got.includes(want);
});

/** Run one rule on one event. test = only write down what would happen. */
export async function runRule(ctx: MutationCtx, rule: Doc<"ttAutoRules">, eventKey: string, data: Record<string, string>, test: boolean): Promise<{ ran: boolean; detail: string }> {
  if (!matches(rule.conditions, data)) return { ran: false, detail: "Conditions not met" };
  const title = fill(rule.action.title, data).slice(0, 140) || "Automation", body = rule.action.body ? fill(rule.action.body, data).slice(0, 300) : undefined;
  let detail: string;
  if (rule.action.kind === "hub_task") {
    detail = `${test ? "Would add" : "Added"} a Hub task: ${title}`;
    if (!test) await ctx.db.insert("ttHubItems", { userId: rule.userId, kind: "task", title, body, status: "todo", priority: 0, archived: false, updatedAt: now() });
  } else {
    detail = `${test ? "Would send" : "Sent"} a notice: ${title}`;
    if (!test) await tell(ctx, rule.userId, title, body, "/automation");
  }
  await ctx.db.insert("ttAutoRuns", { ruleId: rule._id, userId: rule.userId, eventKey, test, ok: true, detail });
  await ctx.db.patch("ttAutoRules", rule._id, { runs: rule.runs + 1, lastRunAt: now() });
  return { ran: true, detail };
}

/**
 * Something happened to `userId`. Each of their switched-on rules for this trigger runs at most once per eventKey
 * (a retried save, a double tap or a re-sent event never runs it twice). Rules in test mode only write down what they would do.
 */
export async function emit(ctx: MutationCtx, userId: Uid, trigger: string, eventKey: string, data: Record<string, string>) {
  for (const rule of await ctx.db.query("ttAutoRules").withIndex("by_userId_and_trigger", (q) => q.eq("userId", userId).eq("trigger", trigger)).take(50)) {
    if (!rule.enabled) continue;
    const seen = await ctx.db.query("ttAutoRuns").withIndex("by_ruleId_and_eventKey", (q) => q.eq("ruleId", rule._id).eq("eventKey", eventKey)).first();
    if (seen) continue;
    try { await runRule(ctx, rule, eventKey, data, rule.testMode); }
    catch (e) { await ctx.db.insert("ttAutoRuns", { ruleId: rule._id, userId, eventKey, test: rule.testMode, ok: false, detail: clip((e as Error).message, 200) }); }
  }
}

// ---------------- background jobs (Admin → Jobs) ----------------
export async function recordJob(ctx: MutationCtx, job: string, started: number, detail: string, ok = true) {
  await ctx.db.insert("ttJobRuns", { job, ok, detail: clip(detail, 300), ms: now() - started });
}

// ---------------- money-free business roles ----------------
/** owner and manager may manage; everyone else is staff. */
export const isManager = (role: string) => role === "owner" || role === "manager";