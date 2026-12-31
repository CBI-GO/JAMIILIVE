/**
 * Accounts of a person: their own Jamii Home account, and one account for each business. A business keeps its own wallet:
 * every QR code of it pays into that one, never into the owner's.
 *   GET /accounts            my profile, my businesses, what I started and did not send
 *   POST /accounts {type}    start (or go on with) one of the nine types; the personal profile comes first
 *   DELETE /accounts/:id     throw away what was started and never sent
 *   GET /admin/accounts      the owner: how many of each type, and where people stop
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { askArgs, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { fail, jsonOr } from "../kit";
import { nowIso } from "../lib";
import { categoryByKey, categoryForKind } from "./catalog";
import { papersFor } from "./papers";

export const TYPES = ["creator", "shop", "food", "transport", "school", "health", "pro", "media", "public"] as const;
export type AccountType = (typeof TYPES)[number];
/** What each type may be: "category", or "category/kind" when only some of its kinds belong here. The first one is chosen for the person. */
export const PICKS: Record<AccountType, string[]> = {
  creator: ["online/creator", "online/artist", "online/photographer", "online/digital"],
  shop: ["retail", "online/shop", "online/social", "beauty", "auto", "agri", "property", "events", "other"],
  food: ["food", "stays"], transport: ["transport"], school: ["education"], health: ["health"], pro: ["professional", "trades"], media: ["media"], public: ["faith", "public"],
};
export function typeOf(cat?: string, sub?: string): AccountType {
  for (const t of TYPES) if (PICKS[t].includes(`${cat}/${sub}`)) return t;
  for (const t of TYPES) if (PICKS[t].includes(cat ?? "")) return t;
  return cat === "online" ? "creator" : "shop";
}
/** The kinds a person can choose inside a type, by category. */
export const kindsFor = (t: AccountType) => PICKS[t].reduce<Array<{ key: string; label: string; subs: Array<{ key: string; label: string }> }>>((out, p) => {
  const [cat, sub] = p.split("/"), c = categoryByKey(cat), subs = c.subs.filter((s) => !sub || s.key === sub).map(({ key, label }) => ({ key, label })), old = out.find((x) => x.key === c.key);
  if (old) old.subs.push(...subs); else out.push({ key: c.key, label: c.label, subs });
  return out;
}, []);

export const STEPS = 4; // 1 what it is · 2 where it is · 3 its tools · 4 papers and send
type AppData = { type?: string; step?: number; businessName?: string; bizCategory?: string; bizSub?: string; kind?: string };
const dataOf = (x: Doc<"ttBusinessApplications">) => jsonOr<AppData>(x.data, {});
const appType = (d: AppData): AccountType => (TYPES.includes(d.type as AccountType) ? (d.type as AccountType) : typeOf(d.bizCategory ?? categoryForKind(d.kind ?? "")[0], d.bizSub));
const started = (d: AppData) => !!(d.type || d.businessName || d.bizCategory);
const merchantType = (m: Doc<"ttMerchants">) => { const [c, s] = m.bizCategory ? [m.bizCategory, m.bizSub] : categoryForKind(m.kind); return typeOf(c, s); };

/** The person's own profile. "must" comes before any business. */
export async function profile(ctx: QueryCtx, u: Doc<"ttUsers">) {
  const likes = await ctx.db.query("ttCbiPeople").withIndex("by_userId", (q) => q.eq("userId", u._id)).first(), p = await ctx.db.query("ttSocialProfiles").withIndex("by_userId", (q) => q.eq("userId", u._id)).first();
  const steps = [
    { key: "phone", label: "Phone number confirmed", done: !!u.phoneVerifiedAt, must: true }, { key: "username", label: "Username", done: !!u.username, must: true },
    { key: "likes", label: "What you like", done: !!likes, must: true }, { key: "photo", label: "Profile photo", done: !!p?.photoUrl, must: false },
  ];
  return { steps, ready: steps.every((s) => s.done || !s.must) };
}
export async function needProfile(ctx: QueryCtx, u: Doc<"ttUsers">) {
  const gone = (await profile(ctx, u)).steps.filter((s) => s.must && !s.done);
  if (gone.length) throw fail(400, `Finish your own profile first: ${gone.map((s) => s.label.toLowerCase()).join(", ")}`, "PROFILE_FIRST");
}
/** At most three businesses of one person wait for a check at the same time. Told before the form, and again when it is sent. */
export async function needRoom(ctx: QueryCtx, userId: Id<"ttUsers">) {
  if ((await ctx.db.query("ttMerchants").withIndex("by_ownerId", (q) => q.eq("ownerId", userId)).take(100)).filter((m) => m.status === "pending" && m.kind !== "temporary").length >= 3) throw fail(400, "Three of your businesses are still waiting for checks. Wait for one of them first.", "TOO_MANY");
}
async function dropDocs(ctx: MutationCtx, id: Id<"ttBusinessApplications">) { for (const d of await ctx.db.query("ttBusinessAppDocs").withIndex("by_applicationId_and_key", (q) => q.eq("applicationId", id)).take(20)) await ctx.db.delete("ttBusinessAppDocs", d._id); }

export const handlers: Handlers = {
  "GET /accounts": read("user", async (ctx, r) => {
    const apps = await ctx.db.query("ttBusinessApplications").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(60), businesses = [];
    for (const mm of await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(50)) {
      const m = await ctx.db.get("ttMerchants", mm.merchantId); if (!m || m.status === "closed" || m.kind === "temporary") continue;
      const app = apps.find((a) => a.merchantId === m._id), have = m.status === "pending" ? new Set((await ctx.db.query("ttBusinessPapers").withIndex("by_merchantId_and_key", (q) => q.eq("merchantId", m._id)).take(20)).filter((p) => p.status !== "no").map((p) => p.key)) : null;
      businesses.push({ id: m._id, name: m.name, type: merchantType(m), what: categoryByKey(m.bizCategory ?? categoryForKind(m.kind)[0]).label, role: mm.role, logo: m.logo ?? null, status: m.status, back: app?.status === "draft" ? { id: app._id, note: app.reviewNote ?? null } : null, missing: have ? papersFor(m.bizCategory, m.bizSub).filter((p) => p.must && !have.has(p.key)).map((p) => p.label) : [] });
    }
    return {
      profile: await profile(ctx, r.user), businesses, steps: STEPS,
      started: apps.filter((a) => a.status === "draft" && !a.merchantId && started(dataOf(a))).map((a) => { const d = dataOf(a); return { id: a._id, type: appType(d), name: d.businessName || null, step: Math.min(STEPS, d.step ?? 1), note: a.reviewNote ?? null, at: a.updatedAt }; }),
    };
  }),
  "POST /accounts": write("user", async (ctx, r) => {
    const { type } = r.body(z.object({ type: z.enum(TYPES) })); await needProfile(ctx, r.user);
    await needRoom(ctx, r.userId);
    const open = (await ctx.db.query("ttBusinessApplications").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(60)).filter((a) => a.status === "draft" && !a.merchantId);
    const old = open.find((a) => started(dataOf(a)) && appType(dataOf(a)) === type), empty = open.find((a) => !started(dataOf(a)));
    if (old) return { id: old._id, again: true };
    if (!empty && open.length >= 5) throw fail(400, "You started five accounts and did not send them. Finish or delete one first.", "TOO_MANY");
    const all = kindsFor(type), one = all.length === 1 ? all[0] : null, data = JSON.stringify({ type, step: 1, bizCategory: one?.key, bizSub: one?.subs.length === 1 ? one.subs[0].key : undefined, email: r.user.email ?? r.user.googleEmail });
    if (empty) { await ctx.db.patch("ttBusinessApplications", empty._id, { data, updatedAt: nowIso() }); return { id: empty._id, again: false }; }
    return { id: await ctx.db.insert("ttBusinessApplications", { userId: r.userId, status: "draft", data, updatedAt: nowIso() }), again: false };
  }),
  "DELETE /accounts/:id": write("user", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttBusinessApplications", r.params.id), a = id ? await ctx.db.get("ttBusinessApplications", id) : null;
    if (!a || a.userId !== r.userId) throw fail(404, "Not found", "NOT_FOUND");
    if (a.status !== "draft" || a.merchantId) throw fail(400, "This one was already sent to Jamii", "SENT");
    await dropDocs(ctx, a._id); await ctx.db.delete("ttBusinessApplications", a._id); return { ok: true };
  }),
  "GET /accounts/kinds/:type": read("user", async (_ctx, r) => { const t = z.enum(TYPES).safeParse(r.params.type); if (!t.success) throw fail(404, "Not found", "NOT_FOUND"); return { kinds: kindsFor(t.data) }; }),

  "GET /admin/accounts": read("admin", async (ctx) => {
    const rows = Object.fromEntries(TYPES.map((t) => [t, { type: t, open: 0, checking: 0, sentBack: 0, started: 0, stop: Array.from({ length: STEPS }, () => 0) }]));
    for (const m of await ctx.db.query("ttMerchants").order("desc").take(5000)) if (!m.isDemo && m.kind !== "temporary") { if (m.status === "active") rows[merchantType(m)].open++; else if (m.status === "pending") rows[merchantType(m)].checking++; }
    const drafts = (await ctx.db.query("ttBusinessApplications").withIndex("by_status", (q) => q.eq("status", "draft")).order("desc").take(2000)).map((a) => ({ a, d: dataOf(a) })).filter((x) => started(x.d)), last = [];
    for (const { a, d } of drafts) { const w = rows[appType(d)]; if (a.merchantId) w.sentBack++; else { w.started++; w.stop[Math.min(STEPS, d.step ?? 1) - 1]++; } }
    for (const { a, d } of drafts.slice(0, 30)) { const u = await ctx.db.get("ttUsers", a.userId); last.push({ id: a._id, type: appType(d), name: d.businessName || null, step: Math.min(STEPS, d.step ?? 1), sentBack: !!a.merchantId, at: a.updatedAt, by: u ? { name: u.verifiedName ?? u.name, phone: u.phone } : null }); }
    return { types: Object.values(rows), steps: STEPS, last };
  }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });
