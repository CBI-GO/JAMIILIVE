/**
 * Reports from people and the moderators who read them. One "Report" button for everything, one list to work through.
 *  - A moderator can keep a thing, take down words, pictures, videos and products, and pause somebody's posting.
 *  - Whatever holds money (shops, events with tickets, rides, trips) or belongs to Jamii's own team goes to the owner.
 *  - A moderator never learns who sent a report and sees no other admin page.
 * Reports are rows of ttSocialFlags (kind "report"); Netiplay reports from visitors are rows of ttNpReports and join the same list.
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { askArgs, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { normalizePhone } from "../lib";
import { ownerIds } from "../accounts";
import { endStream } from "../social/live";
import * as S from "../social/core";

type Uid = Id<"ttUsers">;
type Flag = Doc<"ttSocialFlags">;
const HOUR = 36e5, PAGE = "/moderation";
const team = (u: Doc<"ttUsers"> | null | undefined) => !!u && u.roles.some((x) => x === "admin" || x === "moderator");
const cut = (s: string | undefined | null, n = 90) => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** Reasons people can choose. The words are shown in the app. */
export const WHY = {
  scam: "Scam or cheating", fake: "Fake or not real", copied: "Copied without permission", rude: "Insults or hate", sexual: "Sexual", violent: "Violence or danger", child: "Harms a child", illegal: "Against the law", spam: "Spam", other: "Something else",
} as const;
const why = z.enum(Object.keys(WHY) as [keyof typeof WHY, ...Array<keyof typeof WHY>]);
/** These are told to the owner at once as well. */
const URGENT = ["child", "violent"];

// ---------------- what was reported ----------------
type Thing = {
  title: string; link: string | null; owner?: Uid; picture?: string | null; text?: string | null;
  /** shown | hidden | gone (it is not there any more) */
  state: string;
  /** Take it down, or show it again. Missing: only the owner of Jamii can act on it, on its own admin page. */
  set?: (ctx: MutationCtx, show: boolean) => Promise<unknown>; canRestore?: boolean;
};
const image = (m: Array<{ type: string; url: string }>) => m.find((x) => x.type === "image")?.url ?? null;

/** Where a comment stands: "post:<id>", "u:<id>", "item:<id>" … */
const commentPage: Record<string, string> = { post: "/onea/p/", video: "/live/v/", stream: "/live/s/", u: "/live/u/", ch: "/live/c/", shop: "/market/shop/", item: "/market/item/", profile: "/profiles/" };

const LOOK: Record<string, (ctx: QueryCtx, id: string) => Promise<Thing | null>> = {
  post: async (ctx, id) => {
    const x = ctx.db.normalizeId("ttSocialPosts", id), p = x && (await ctx.db.get("ttSocialPosts", x)); if (!p) return null;
    return { title: cut(p.body) || "A post with a picture", text: p.body ?? null, picture: image(p.media), link: `/onea/p/${p._id}`, owner: p.userId, state: p.hidden ? "hidden" : "shown", canRestore: true, set: (c, show) => c.db.patch("ttSocialPosts", p._id, { hidden: !show }) };
  },
  comment: async (ctx, id) => {
    const x = ctx.db.normalizeId("ttSocialComments", id), c0 = x && (await ctx.db.get("ttSocialComments", x)); if (!c0) return null;
    const [kind, on] = c0.target.split(":");
    return { title: `Comment: ${cut(c0.body, 70)}`, text: c0.body, link: commentPage[kind] ? commentPage[kind] + on : null, owner: c0.userId, state: c0.hidden ? "hidden" : "shown", canRestore: true, set: async (c, show) => {
      if (c0.hidden !== show) return;
      await c.db.patch("ttSocialComments", c0._id, { hidden: !show });
      const post = kind === "post" ? c.db.normalizeId("ttSocialPosts", on) : null, p = post && (await c.db.get("ttSocialPosts", post)), by = show ? 1 : -1;
      if (p) await c.db.patch("ttSocialPosts", p._id, { comments: Math.max(0, p.comments + by) });
      else if (["ch", "u", "shop", "item"].includes(kind)) await S.bump(c, c0.target, "comments", by);
    } };
  },
  item: async (ctx, id) => {
    const x = ctx.db.normalizeId("ttMarketItems", id), i = x && (await ctx.db.get("ttMarketItems", x)); if (!i) return null;
    const s = await ctx.db.get("ttMarketShops", i.shopId), base = { title: i.title, text: i.description ?? null, picture: i.images[0] ?? null, link: `/market/item/${i._id}`, owner: s?.ownerId, state: ["held", "hidden"].includes(i.status) ? "hidden" : "shown" };
    // an auction can hold people's money, so only the owner touches it
    return i.kind === "auction" ? base : { ...base, canRestore: i.status === "held", set: (c, show) => c.db.patch("ttMarketItems", i._id, { status: show ? (i.stock === 0 ? "sold_out" : "active") : "held" }) };
  },
  shop: async (ctx, id) => { const x = ctx.db.normalizeId("ttMarketShops", id), s = x && (await ctx.db.get("ttMarketShops", x)); return s && { title: s.name, text: s.about ?? null, picture: s.logoUrl ?? null, link: `/market/shop/${s._id}`, owner: s.ownerId, state: s.status === "suspended" ? "hidden" : "shown" }; },
  user: async (ctx, id) => { const x = ctx.db.normalizeId("ttUsers", id), u = x && (await ctx.db.get("ttUsers", x)); return u && { title: S.nameOf(u), text: null, picture: (await S.profileOf(ctx, u._id))?.photoUrl ?? null, link: `/onea/u/${u._id}`, owner: u._id, state: u.status === "active" ? "shown" : "hidden" }; },
  video: async (ctx, id) => { const x = ctx.db.normalizeId("ttSocialVideos", id), v = x && (await ctx.db.get("ttSocialVideos", x)); return v && { title: v.title, text: v.description ?? null, picture: v.coverUrl ?? null, link: `/live/v/${v._id}`, owner: v.userId, state: v.status === "active" ? "shown" : "hidden", canRestore: true, set: (c, show) => c.db.patch("ttSocialVideos", v._id, { status: show ? "active" : "hidden" }) }; },
  live: async (ctx, id) => { const x = ctx.db.normalizeId("ttSocialStreams", id), s = x && (await ctx.db.get("ttSocialStreams", x)); return s && { title: `Live: ${s.title}`, picture: s.coverUrl ?? null, link: `/live/s/${s._id}`, owner: s.userId, state: s.status === "ended" ? "gone" : "shown", set: async (c, show) => { if (show) return; const replay = await endStream(c, s); if (replay) await c.db.patch("ttSocialVideos", replay, { status: "hidden" }); } }; },
  station: async (ctx, id) => { const x = ctx.db.normalizeId("ttSocialChannels", id), s = x && (await ctx.db.get("ttSocialChannels", x)); return s && { title: s.name, text: s.about ?? null, picture: s.logoUrl ?? null, link: `/live/c/${s._id}`, owner: s.ownerId, state: s.status === "active" ? "shown" : "hidden" }; },
  sound: async (ctx, id) => { const x = ctx.db.normalizeId("ttSocialSounds", id), s = x && (await ctx.db.get("ttSocialSounds", x)); return s && { title: `Sound: ${s.title}`, text: s.artist ?? null, picture: s.coverUrl ?? null, link: `/sounds/${s._id}`, owner: s.userId, state: s.status === "active" ? "shown" : "hidden", canRestore: true, set: (c, show) => c.db.patch("ttSocialSounds", s._id, { status: show ? "active" : "removed" }) }; },
  title: async (ctx, id) => { const x = ctx.db.normalizeId("ttNpTitles", id), s = x && (await ctx.db.get("ttNpTitles", x)); return s && { title: s.title, text: s.synopsis, picture: null, link: `/netiplay/t/${s._id}`, owner: s.ownerId, state: s.status === "live" ? "shown" : "hidden", canRestore: s.status === "removed", set: (c, show) => c.db.patch("ttNpTitles", s._id, show ? { status: "live", reason: undefined } : { status: "removed", reason: "Taken down after a report" }) }; },
  event: async (ctx, id) => { const x = ctx.db.normalizeId("ttEventsEvents", id), e = x && (await ctx.db.get("ttEventsEvents", x)); return e && { title: e.title, text: e.description ?? null, picture: e.coverUrl ?? null, link: `/events/${e._id}`, owner: e.creatorId, state: e.status === "active" ? "shown" : "hidden" }; },
  job: async (ctx, id) => { const x = ctx.db.normalizeId("ttSocialJobs", id), j = x && (await ctx.db.get("ttSocialJobs", x)), s = j && (await ctx.db.get("ttMarketShops", j.shopId)); return j && { title: `Job: ${j.title}${s ? `, ${s.name}` : ""}`, text: j.description ?? null, link: `/jobs/${j._id}`, owner: s?.ownerId, state: j.status === "open" ? "shown" : "hidden", canRestore: true, set: (c, show) => c.db.patch("ttSocialJobs", j._id, { status: show ? "open" : "closed" }) }; },
  group: async (ctx, id) => { const x = ctx.db.normalizeId("ttSocialGroups", id), g = x && (await ctx.db.get("ttSocialGroups", x)); return g && { title: `Group: ${g.name}`, text: g.about ?? null, picture: g.coverUrl ?? null, link: `/onea/g/${g._id}`, owner: g.ownerId, state: g.status === "active" ? "shown" : "gone" }; },
  ride: async (ctx, id) => { const x = ctx.db.normalizeId("ttTravelJobs", id), j = x && (await ctx.db.get("ttTravelJobs", x)), d = j?.driverId ? await ctx.db.get("ttUsers", j.driverId) : null; return j && { title: `${j.type === "ride" ? "Ride" : "Delivery"} ${j.ref}${d ? `, ${S.nameOf(d)}` : ""}`, link: null, owner: j.driverId, state: "shown" }; },
  trip: async (ctx, id) => { const x = ctx.db.normalizeId("ttTravelTrips", id), t = x && (await ctx.db.get("ttTravelTrips", x)), o = t && (await ctx.db.get("ttTravelOperators", t.operatorId)), m = o && (await ctx.db.get("ttMerchants", o.merchantId)); return t && { title: `${o?.name ?? "Trip"}: ${t.from} to ${t.to}`, link: `/getgo/trip/${t._id}`, owner: m?.ownerId, state: "shown" }; },
  operator: async (ctx, id) => { const x = ctx.db.normalizeId("ttTravelOperators", id), o = x && (await ctx.db.get("ttTravelOperators", x)), m = o && (await ctx.db.get("ttMerchants", o.merchantId)); return o && { title: o.name, text: o.about ?? null, link: `/getgo/op/${o._id}`, owner: m?.ownerId, state: "shown" }; },
  /** By its own id, its booking page, or its short name (/b/...). */
  business: async (ctx, id) => {
    const a = ctx.db.normalizeId("ttMerchants", id), p = ctx.db.normalizeId("ttPros", id), pro = p && (await ctx.db.get("ttPros", p)), m = a ? await ctx.db.get("ttMerchants", a) : pro ? await ctx.db.get("ttMerchants", pro.merchantId) : await ctx.db.query("ttMerchants").withIndex("by_slug", (q) => q.eq("slug", id)).first();
    return m && { title: `Business: ${m.name}`, text: [m.location, m.county].filter(Boolean).join(", ") || null, link: m.slug ? `/b/${m.slug}` : `/p/m/${m.tillCode}`, owner: m.ownerId, state: m.status === "active" ? "shown" : "hidden" };
  },
  chat: async (ctx, id) => { const x = ctx.db.normalizeId("ttChats", id), c = x && (await ctx.db.get("ttChats", x)); return c && { title: c.name ? `Chat: ${c.name}` : "A private chat", link: null, owner: c.ownerId, state: "shown" }; },
};
/** What people can send from the app. Chats, sounds and Netiplay have their own address and end here too. */
const TYPES = ["post", "comment", "item", "shop", "user", "video", "live", "station", "sound", "event", "job", "group", "ride", "trip", "operator", "business"] as const;
const look = async (ctx: QueryCtx, type: string, id: string): Promise<Thing | null> => (LOOK[type] ? await LOOK[type](ctx, id) : (await LOOK.post(ctx, id)) ?? (await LOOK.user(ctx, id))); // old reports: copyright, impersonation, account

// ---------------- sending a report ----------------
const rowsOf = (ctx: QueryCtx, type: string, id: string) => ctx.db.query("ttSocialFlags").withIndex("by_targetType_and_targetId", (q) => q.eq("targetType", type).eq("targetId", id));
const waiting = (f: Flag) => f.kind === "report" && (f.status === "open" || f.status === "owner");

/** Save a report and tell the right people. Every report button of Jamii ends here. */
export async function fileReport(ctx: MutationCtx, by: Uid, b: { type: string; id: string; why?: string; note?: string; data?: string }): Promise<{ already: boolean; open: number }> {
  const all = (await rowsOf(ctx, b.type, b.id).order("desc").take(200)).filter(waiting);
  if (all.some((f) => f.userId === by)) return { already: true, open: all.length };
  const today = await ctx.db.query("ttSocialFlags").withIndex("by_userId_and_kind", (q) => q.eq("userId", by).eq("kind", "report").gt("_creationTime", Date.now() - 24 * HOUR)).take(21);
  if (today.length >= 20) throw fail(400, "You sent 20 reports today. Try again tomorrow, or write to Help.", "TOO_MANY");
  const t = await look(ctx, b.type, b.id), about = t?.owner ? await ctx.db.get("ttUsers", t.owner) : null, toOwner = team(about) || all.some((f) => f.status === "owner");
  await ctx.db.insert("ttSocialFlags", { kind: "report", userId: by, targetType: b.type, targetId: b.id, reason: b.why ?? "other", note: b.note || undefined, data: b.data, status: toOwner ? "owner" : "open" });
  const open = all.length + 1;
  // told on the 1st, 3rd and 10th report, not on every one
  if ([1, 3, 10].includes(open)) {
    const mods = toOwner ? [] : (await ctx.db.query("ttModerators").take(50)).map((m) => m.userId), to = mods.length && !URGENT.includes(b.why ?? "") ? mods : [...mods, ...(await ownerIds(ctx))];
    await S.notify(ctx, to, open === 1 ? `New report: ${WHY[b.why as keyof typeof WHY] ?? "something is wrong"}` : `${open} people reported the same thing`, t?.title ?? "Open the list of reports", PAGE);
  }
  return { already: false, open };
}

// ---------------- the list ----------------
type Row = { flags: Flag[]; np: Array<Doc<"ttNpReports">>; type: string; id: string };
async function groups(ctx: QueryCtx, status: string): Promise<Row[]> {
  const out = new Map<string, Row>(), put = (type: string, id: string) => { const k = `${type}:${id}`; let g = out.get(k); if (!g) out.set(k, (g = { flags: [], np: [], type, id })); return g; };
  for (const f of await ctx.db.query("ttSocialFlags").withIndex("by_kind_and_status", (q) => q.eq("kind", "report").eq("status", status)).order("desc").take(400)) put(f.targetType ?? "other", f.targetId ?? "").flags.push(f);
  if (status === "open") for (const x of await ctx.db.query("ttNpReports").withIndex("by_status", (q) => q.eq("status", "open")).take(100)) put("title", x.titleId).np.push(x);
  return [...out.values()];
}
const pausedUntil = async (ctx: QueryCtx, u: Uid) => (await ctx.db.query("ttSocialFlags").withIndex("by_userId_and_kind", (q) => q.eq("userId", u).eq("kind", "restrict")).order("desc").take(20)).filter((f) => f.status === "on" && (f.data ?? "") > new Date().toISOString()).map((f) => f.data!).sort().pop() ?? null;

async function card(ctx: QueryCtx, r: Ask, g: Row) {
  const t = await look(ctx, g.type, g.id), who = t?.owner ? await ctx.db.get("ttUsers", t.owner) : null, last = g.flags[0], people = S.people(ctx);
  const reports = [
    ...(await Promise.all(g.flags.slice(0, 20).map(async (f) => ({ why: WHY[f.reason as keyof typeof WHY] ?? f.reason, note: f.note ?? (f.data?.startsWith("{") ? null : f.data ?? null), at: new Date(f._creationTime).toISOString(), from: r.isAdmin ? (await people(f.userId)).name : null, messages: chatLines(f) })))),
    ...g.np.slice(0, 20).map((x) => ({ why: "Netiplay", note: x.reason, at: new Date(x._creationTime).toISOString(), from: r.isAdmin ? x.contact ?? null : null, messages: [] })),
  ];
  const ours = team(who), mayTouch = r.isAdmin || (!ours && t?.owner !== r.userId), decided = last?.decidedAt ? { by: last.byId ? (await people(last.byId)).name : null, at: new Date(last.decidedAt).toISOString(), what: last.decision ?? "done", why: last.answer ?? null } : null;
  return {
    type: g.type, id: g.id, title: t?.title ?? "It is not there any more", text: t?.text ? cut(t.text, 400) : null, picture: t?.picture ?? null, link: t?.link ?? null, state: t?.state ?? "gone",
    owner: who ? { id: who._id, name: S.nameOf(who), paused_until: await pausedUntil(ctx, who._id), team: ours } : null,
    count: g.flags.length + g.np.length, reports, urgent: g.flags.some((f) => URGENT.includes(f.reason)), decided,
    can: { hide: mayTouch && !!t?.set && t.state === "shown", restore: mayTouch && !!t?.canRestore && t.state === "hidden", pause: mayTouch && !!who && !who.roles.includes("admin") && who._id !== r.userId },
  };
}
/** The last five messages of a reported chat (the person who reports is told that Jamii sees them). */
function chatLines(f: Flag): Array<{ mine: boolean; text: string }> {
  if (f.targetType !== "chat" || !f.data) return [];
  try { const d = JSON.parse(f.data) as { last?: Array<{ from?: string; body?: string; kind?: string }> }; return (d.last ?? []).map((m) => ({ mine: m.from === f.userId, text: m.body || `(${m.kind ?? "message"})` })).reverse(); } catch { return []; }
}

const REF = z.object({ type: z.string().trim().min(2).max(20), id: z.string().trim().min(3).max(64) });
const auditRow = (ctx: MutationCtx, r: Ask, action: string, type: string, id: string, meta: object) => ctx.db.insert("ttAudit", { userId: r.userId, action, entity: type, entityId: id, meta: JSON.stringify(meta) });
const DONE: Record<string, string> = { keep: "dismissed", hide: "resolved", pause: "resolved", done: "resolved" };

export const handlers: Handlers = {
  /** The Report button. */
  "POST /care/report": write("user", async (ctx, r) => {
    const b = r.body(z.object({ type: z.enum(TYPES), id: z.string().trim().min(3).max(64), why, note: z.string().trim().max(500).optional() })), t = await look(ctx, b.type, b.id);
    if (b.why === "other" && (b.note ?? "").length < 5) throw fail(400, "Write a few words about what is wrong", "VALIDATION");
    if (!t) throw fail(404, "It is not there any more", "NOT_FOUND");
    if (b.type === "ride") { const id = ctx.db.normalizeId("ttTravelJobs", b.id), j = id && (await ctx.db.get("ttTravelJobs", id)); if (!j || j.userId !== r.userId) throw fail(404, "This is not your ride", "NOT_FOUND"); }
    else if (t.owner === r.userId) throw fail(400, "This is yours. You can change or remove it yourself.", "OWN");
    const { already, open } = await fileReport(ctx, r.userId, b);
    // three different people: a comment waits out of sight until somebody has looked (posts and sounds do the same)
    if (!already && open >= 3 && ["post", "comment", "sound"].includes(b.type) && t.state === "shown") await t.set?.(ctx, false);
    return { ok: true, already };
  }),

  "GET /care/reports": read("moderator", async (ctx, r) => {
    const { tab } = r.query(z.object({ tab: z.enum(["open", "owner", "done"]).default("open") }));
    const list = tab === "done" ? [...(await groups(ctx, "resolved")), ...(await groups(ctx, "dismissed"))].sort((a, b) => (b.flags[0]?.decidedAt ?? 0) - (a.flags[0]?.decidedAt ?? 0)).slice(0, 40) : await groups(ctx, tab);
    const items = []; for (const g of list.slice(0, 80)) items.push(await card(ctx, r, g));
    if (tab !== "done") items.sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.count - a.count);
    return { items, admin: r.isAdmin, waiting: { open: tab === "open" ? list.length : (await groups(ctx, "open")).length, owner: tab === "owner" ? list.length : (await groups(ctx, "owner")).length } };
  }),

  /** keep: nothing is wrong; hide: take it down; pause: it stays, the person cannot post for a while; owner: pass it on; done: the owner dealt with it elsewhere; restore: undo. */
  "POST /care/reports/decide": write("moderator", async (ctx, r) => {
    const b = r.body(REF.extend({ action: z.enum(["keep", "hide", "pause", "owner", "done", "restore"]), hours: z.number().int().min(1).max(720).default(24), note: z.string().trim().max(300).optional() }));
    const t = await look(ctx, b.type, b.id), who = t?.owner ? await ctx.db.get("ttUsers", t.owner) : null;
    const all = (await rowsOf(ctx, b.type, b.id).order("desc").take(400)).filter((f) => f.kind === "report"), open = all.filter(waiting);
    const np = b.type === "title" ? (await ctx.db.query("ttNpReports").withIndex("by_status", (q) => q.eq("status", "open")).take(200)).filter((x) => x.titleId === b.id) : [];
    if (!all.length && !np.length) throw fail(404, "There is no report about this", "NOT_FOUND");
    if (!r.isAdmin) {
      if (b.action !== "owner" && (team(who) || t?.owner === r.userId || open.some((f) => f.status === "owner"))) throw fail(403, "Only the owner of Jamii can decide this one", "OWNER_ONLY");
      if (b.action === "done") throw fail(403, "Pass it to the owner", "OWNER_ONLY");
    }
    if (["hide", "pause"].includes(b.action) && (b.note ?? "").length < 3) throw fail(400, "Write why. The person sees it.", "VALIDATION");
    const mark = async (status: string, decision: string) => { for (const f of open) await ctx.db.patch("ttSocialFlags", f._id, { status, byId: r.userId, decidedAt: Date.now(), decision, answer: b.note || undefined }); };

    if (b.action === "owner") {
      if (!open.length) throw fail(400, "Netiplay reports are decided here: keep it or take it down", "NOT_POSSIBLE");
      for (const f of open) await ctx.db.patch("ttSocialFlags", f._id, { status: "owner", byId: r.userId });
      await S.notify(ctx, await ownerIds(ctx), "A moderator needs your decision", `${t?.title ?? "A report"}${b.note ? `: ${b.note}` : ""}`, `${PAGE}?tab=owner`);
      await auditRow(ctx, r, "report.to_owner", b.type, b.id, { note: b.note ?? null }); return { ok: true };
    }
    if (b.action === "restore") {
      if (b.type === "user" && who) { for (const f of await ctx.db.query("ttSocialFlags").withIndex("by_userId_and_kind", (q) => q.eq("userId", who._id).eq("kind", "restrict")).order("desc").take(20)) if (f.status === "on") await ctx.db.patch("ttSocialFlags", f._id, { status: "off" }); }
      else { if (!t?.set || !t.canRestore) throw fail(400, "This cannot be put back", "NOT_POSSIBLE"); await t.set(ctx, true); }
      if (all[0]) await ctx.db.patch("ttSocialFlags", all[0]._id, { decision: "restored", byId: r.userId, decidedAt: Date.now() });
      if (who) await S.notify(ctx, [who._id], "It is back", `Jamii looked again: ${t?.title ?? ""}`, t?.link ?? "/onea");
      await auditRow(ctx, r, "report.restore", b.type, b.id, {}); return { ok: true };
    }
    if (b.action === "keep" && t?.set && t.canRestore && t.state === "hidden" && open.length >= 3) await t.set(ctx, true); // it was out of sight only because three people reported it
    if (b.action === "hide") {
      if (!t?.set) throw fail(400, "Only the owner of Jamii can stop this. Pass it on.", "OWNER_ONLY");
      await t.set(ctx, false);
      if (who) await S.notify(ctx, [who._id], b.type === "live" ? "Your live was stopped" : "Jamii took something down", `${t.title}. Why: ${b.note}. If this is wrong, answer in Creator Studio, "Appeal".`, "/onea/studio");
    }
    if (b.action === "pause") {
      if (!who || who.roles.includes("admin") || who._id === r.userId) throw fail(400, "This account cannot be paused", "NOT_POSSIBLE");
      if (!r.isAdmin && b.hours > 168) throw fail(403, "A moderator can pause for 7 days at most", "OWNER_ONLY");
      await ctx.db.insert("ttSocialFlags", { kind: "restrict", userId: who._id, targetId: r.userId, reason: b.note!, data: new Date(Date.now() + b.hours * HOUR).toISOString(), status: "on" });
      await S.notify(ctx, [who._id], `You cannot post for ${b.hours >= 48 ? `${Math.round(b.hours / 24)} days` : `${b.hours} hours`}`, `Why: ${b.note}. Paying and chatting still work.`, "/onea/studio");
    }
    await mark(DONE[b.action], b.action);
    for (const x of np) await ctx.db.patch("ttNpReports", x._id, { status: "done" });
    if (np.length) await ctx.db.insert("ttSocialFlags", { kind: "report", userId: np[0].userId ?? r.userId, targetType: "title", targetId: b.id, reason: "copied", note: np[0].reason, status: DONE[b.action], byId: r.userId, decidedAt: Date.now(), decision: b.action, answer: b.note || undefined }); // so it stays in the history
    await auditRow(ctx, r, `report.${b.action}`, b.type, b.id, { note: b.note ?? null, hours: b.action === "pause" ? b.hours : null, reports: open.length + np.length });
    return { ok: true };
  }),

  // ---------------- the moderators ----------------
  "GET /care/team": read("admin", async (ctx) => { const items = []; for (const m of await ctx.db.query("ttModerators").take(100)) { const u = await ctx.db.get("ttUsers", m.userId); if (u) items.push({ id: u._id, name: S.nameOf(u), phone: u.phone, since: new Date(m._creationTime).toISOString() }); } return { items }; }),
  "POST /care/team": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ phone: z.string().trim().min(9).max(16) })); let phone; try { phone = normalizePhone(b.phone); } catch { throw fail(400, "Write the phone number like 0712 345 678", "VALIDATION"); }
    const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();
    if (!u || u.status !== "active") throw fail(404, "Nobody on Jamii has this number. Ask them to join first.", "NOT_FOUND");
    if (u.roles.includes("admin")) throw fail(400, "An admin already sees the reports", "ADMIN");
    if (!(await ctx.db.query("ttModerators").withIndex("by_userId", (q) => q.eq("userId", u._id)).first())) await ctx.db.insert("ttModerators", { userId: u._id, byId: r.userId });
    if (!u.roles.includes("moderator")) await ctx.db.patch("ttUsers", u._id, { roles: [...u.roles, "moderator"] });
    await auditRow(ctx, r, "moderator.add", "user", u._id, {}); await S.notify(ctx, [u._id], "You are a Jamii moderator now", "Open the menu, then Reports.", PAGE);
    return { ok: true, name: S.nameOf(u) };
  }),
  "DELETE /care/team/:id": write("admin", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttUsers", r.params.id), u = id && (await ctx.db.get("ttUsers", id)); if (!u) throw fail(404, "Person not found", "NOT_FOUND");
    for (const m of await ctx.db.query("ttModerators").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(5)) await ctx.db.delete("ttModerators", m._id);
    await ctx.db.patch("ttUsers", u._id, { roles: u.roles.filter((x) => x !== "moderator") }); await auditRow(ctx, r, "moderator.remove", "user", u._id, {}); return { ok: true };
  }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a): Promise<string> => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a): Promise<string> => runWrite(handlers, ctx, a) });
