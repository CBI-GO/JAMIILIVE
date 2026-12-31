// 1. NEW convex/jamii/social/leaders.ts
/**
 * Leaders: who is leading in every part of Jamii — today, this week, this month and of all time.
 *   creators   people whose posts and videos get the most views, likes and shares
 *   people     most followed and most endorsed people
 *   content    the most viewed, liked and shared videos and posts
 *   sounds     the most used and played sounds
 *   businesses best selling, most followed, most endorsed businesses
 *   products   best selling, most viewed, most endorsed products
 *   stations   most watched and followed TV and radio stations
 *   events     most tickets sold
 * Numbers come from social/stats.ts (fair counting). The top 3 of each list win a badge when a day, week or month
 * ends; a Jamii admin can offer a prize for a list and mark it given (paying prizes is done by people, not the app).
 */
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { nowIso } from "../lib";
import { askArgs, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import * as S from "./core";
import type { Field, Kind, StatRow } from "./stats";
import { FIELDS, WEIGHT, periodKeys, previousKeys } from "./stats";

type Metric = Field | "score";
type Period = "day" | "week" | "month" | "all";
const PERIODS: Period[] = ["day", "week", "month", "all"];
export const CATEGORIES: Record<string, { name: string; about: string; kinds: Kind[]; metrics: Metric[]; icon: string }> = {
  creators: { name: "Content creators", about: "Most views, likes and shares on their posts and videos", kinds: ["u"], metrics: ["score", "views", "likes", "shares"], icon: "star" },
  people: { name: "People", about: "Most followed and most endorsed", kinds: ["u"], metrics: ["follows", "endorse"], icon: "users" },
  content: { name: "Videos & posts", about: "Most viewed, liked and shared", kinds: ["post", "v"], metrics: ["views", "likes", "shares"], icon: "play" },
  sounds: { name: "Music & sounds", about: "Most used in videos and most played", kinds: ["sound"], metrics: ["uses", "plays"], icon: "music" },
  businesses: { name: "Businesses", about: "Best selling, most followed and most endorsed", kinds: ["shop"], metrics: ["sales", "follows", "endorse", "views"], icon: "store" },
  products: { name: "Products", about: "Best selling, most viewed and most endorsed", kinds: ["item"], metrics: ["sales", "views", "endorse"], icon: "bag" },
  stations: { name: "TV & radio stations", about: "Most watched, followed and liked", kinds: ["ch"], metrics: ["views", "follows", "likes"], icon: "live" },
  events: { name: "Events", about: "Most tickets sold", kinds: ["ev"], metrics: ["sales", "follows"], icon: "calendar" },
};
export const METRIC_NAMES: Record<Metric, string> = { score: "Most active", views: "Views", likes: "Likes", shares: "Shares", follows: "New followers", endorse: "Endorsements", sales: "Sold", uses: "Videos made with it", plays: "Plays" };
const INDEX = {
  score: "by_kind_and_day_and_score", views: "by_kind_and_day_and_views", likes: "by_kind_and_day_and_likes", shares: "by_kind_and_day_and_shares", follows: "by_kind_and_day_and_follows",
  endorse: "by_kind_and_day_and_endorse", sales: "by_kind_and_day_and_sales", uses: "by_kind_and_day_and_uses", plays: "by_kind_and_day_and_plays",
} as const;

/** The top rows of one kind for one period, by one measure (zero rows left out). */
async function top(ctx: QueryCtx, kind: Kind, day: string, metric: Metric, n: number): Promise<StatRow[]> {
  const rows = await ctx.db.query("ttStatDays").withIndex(INDEX[metric], (q) => q.eq("kind", kind).eq("day", day)).order("desc").take(n);
  return rows.filter((r) => r[metric] > 0);
}

/** Name, picture and link of anything on a list. Null when it is gone, hidden, an example, or its owner is suspended. */
async function card(ctx: QueryCtx, target: string, who: ReturnType<typeof S.people>) {
  const [k, id] = target.split(":");
  if (k === "u") { const x = ctx.db.normalizeId("ttUsers", id), u = x ? await ctx.db.get("ttUsers", x) : null; if (!u || u.status !== "active" || u.isDemo) return null; const p = await who(u._id); return { name: p.username ?? p.name, photo: p.photo, verified: p.verified, sub: p.headline, link: `/onea/u/${id}`, follow: { kind: "u", id } }; }
  if (k === "post") {
    const x = ctx.db.normalizeId("ttSocialPosts", id), p = x ? await ctx.db.get("ttSocialPosts", x) : null; if (!p || p.hidden || p.isDemo || !S.isOpen(p)) return null;
    const u = await who(p.userId), s = p.shopId ? await ctx.db.get("ttMarketShops", p.shopId) : null, m = p.media[0];
    return { name: s?.name ?? u.username ?? u.name, photo: s?.logoUrl ?? u.photo, verified: s ? s.status === "verified" : u.verified, sub: (p.body ?? (m?.type === "video" ? "Video" : "Photo")).slice(0, 90), link: `/onea/p/${id}`, image: m?.type === "image" ? m.url : null, video: m?.type === "video" ? m.url : null };
  }
  if (k === "v") { const x = ctx.db.normalizeId("ttSocialVideos", id), p = x ? await ctx.db.get("ttSocialVideos", x) : null; if (!p || p.status !== "active" || p.isDemo) return null; const c = p.channelId ? await ctx.db.get("ttSocialChannels", p.channelId) : null, u = await who(p.userId); return { name: p.title, photo: c?.logoUrl ?? u.photo, verified: c ? true : u.verified, sub: c?.name ?? u.username ?? u.name, link: `/live/v/${id}`, image: p.coverUrl ?? null, video: p.mediaUrl }; }
  if (k === "shop") { const x = ctx.db.normalizeId("ttMarketShops", id), s = x ? await ctx.db.get("ttMarketShops", x) : null; if (!s || s.status !== "verified" || s.isDemo) return null; return { name: s.name, photo: s.logoUrl ?? null, verified: true, sub: s.category, link: `/market/shop/${id}`, follow: { kind: "shop", id } }; }
  if (k === "item") { const x = ctx.db.normalizeId("ttMarketItems", id), i = x ? await ctx.db.get("ttMarketItems", x) : null, s = i ? await ctx.db.get("ttMarketShops", i.shopId) : null; if (!i || !s || i.status === "hidden" || s.isDemo) return null; return { name: i.title, photo: i.images[0] ?? null, verified: s.status === "verified", sub: s.name, link: `/market/item/${id}`, image: i.images[0] ?? null, price: i.priceCents / 100 }; }
  if (k === "ch") { const x = ctx.db.normalizeId("ttSocialChannels", id), c = x ? await ctx.db.get("ttSocialChannels", x) : null; if (!c || c.status !== "active") return null; return { name: c.name, photo: c.logoUrl ?? null, verified: true, sub: c.kind === "radio" ? "Radio" : c.kind === "tv" ? "TV" : c.kind, link: `/live/c/${id}`, follow: { kind: "ch", id } }; }
  if (k === "sound") { const x = ctx.db.normalizeId("ttSocialSounds", id), s = x ? await ctx.db.get("ttSocialSounds", x) : null; if (!s || s.status !== "active" || s.isDemo) return null; const u = await who(s.userId); return { name: s.title, photo: s.coverUrl ?? u.photo, verified: u.verified, sub: u.username ?? u.name, link: `/sounds/${id}`, audio: s.url }; }
  if (k === "ev") { const x = ctx.db.normalizeId("ttEventsEvents", id), e = x ? await ctx.db.get("ttEventsEvents", x) : null; if (!e || e.status !== "active") return null; return { name: e.title, photo: e.coverUrl ?? null, verified: true, sub: e.venue ?? e.category, link: `/events/${id}`, image: e.coverUrl ?? null }; }
  return null;
}

/** One list: the top 50, with movement since the period before. */
async function board(ctx: QueryCtx, cat: string, period: Period, metric: Metric, n = 50) {
  const c = CATEGORIES[cat], now = periodKeys()[period], before = previousKeys()[period], who = S.people(ctx);
  let rows: StatRow[] = [];
  for (const kind of c.kinds) rows.push(...(await top(ctx, kind, now, metric, n + 10)));
  rows = rows.sort((a, b) => b[metric] - a[metric]).slice(0, n + 10);
  const was = new Map<string, number>();
  if (period !== "all") { let prev: StatRow[] = []; for (const kind of c.kinds) prev.push(...(await top(ctx, kind, before, metric, 100))); prev = prev.sort((a, b) => b[metric] - a[metric]); prev.forEach((r, i) => was.set(r.target, i + 1)); }
  const items = [];
  for (const r of rows) {
    if (items.length >= n) break;
    const x = await card(ctx, r.target, who); if (!x) continue;
    const rank: number = items.length + 1, old = was.get(r.target);
    items.push({ rank, target: r.target, kind: r.kind, value: r[metric], views: r.views, likes: r.likes, shares: r.shares, follows: r.follows, endorse: r.endorse, sales: r.sales, uses: r.uses, plays: r.plays, move: period === "all" ? null : old ? old - rank : "new", ...x });
  }
  return items;
}

/** Where my things stand on one list. */
async function myPlace(ctx: QueryCtx, me: Id<"ttUsers">, cat: string, period: Period, metric: Metric) {
  const c = CATEGORIES[cat], day = periodKeys()[period], mine: string[] = [];
  if (c.kinds.includes("u")) mine.push(`u:${me}`);
  if (c.kinds.includes("shop")) for (const s of await ctx.db.query("ttMarketShops").withIndex("by_ownerId", (q) => q.eq("ownerId", me)).take(10)) mine.push(`shop:${s._id}`);
  if (c.kinds.includes("ch")) for (const ch of await ctx.db.query("ttSocialChannels").withIndex("by_ownerId", (q) => q.eq("ownerId", me)).take(10)) mine.push(`ch:${ch._id}`);
  const out = [];
  for (const target of mine) {
    const row = await ctx.db.query("ttStatDays").withIndex("by_target_and_day", (q) => q.eq("target", target).eq("day", day)).first(), value = row?.[metric] ?? 0;
    let ahead = 0, next: number | null = null;
    for (const kind of c.kinds) { const above = await ctx.db.query("ttStatDays").withIndex(INDEX[metric], (q) => q.eq("kind", kind).eq("day", day).gt(metric, value)).take(1000); ahead += above.length; for (const a of above) if (next === null || a[metric] < next) next = a[metric]; }
    out.push({ target, value, rank: value > 0 ? ahead + 1 : null, to_next: next !== null ? next - value : null, name: target === `u:${me}` ? "You" : (await card(ctx, target, S.people(ctx)))?.name ?? "Your page" });
  }
  return out;
}

const LIST = z.object({ cat: z.enum(Object.keys(CATEGORIES) as [string, ...string[]]).default("creators"), period: z.enum(["day", "week", "month", "all"]).default("week"), metric: z.enum(["score", ...FIELDS] as [string, ...string[]]).optional() });

export const handlers: Handlers = {
  /** The categories, their measures and the prizes on offer (for the Leaders page tabs). */
  "GET /leaders/categories": read("guest", async (ctx) => {
    const prizes = (await ctx.db.query("ttLeaderPrizes").take(200)).filter((p) => p.on).map((p) => ({ id: p._id, category: p.category, period: p.period, text: p.text }));
    return { categories: Object.entries(CATEGORIES).map(([id, c]) => ({ id, ...c, metrics: c.metrics.map((m) => ({ id: m, name: METRIC_NAMES[m] })) })), periods: PERIODS, prizes };
  }),
  /** One list. Signed in: also where my things stand ("You are #12, 340 views from #11"). */
  "GET /leaders": read("guest", async (ctx, r) => {
    const f = r.query(LIST), c = CATEGORIES[f.cat], metric = (f.metric && c.metrics.includes(f.metric as Metric) ? f.metric : c.metrics[0]) as Metric, period = f.period as Period;
    const prize = (await ctx.db.query("ttLeaderPrizes").withIndex("by_category", (q) => q.eq("category", f.cat)).take(50)).find((p) => p.on && p.period === period);
    return { cat: f.cat, period, metric, metric_name: METRIC_NAMES[metric], items: await board(ctx, f.cat, period, metric), mine: r.me ? await myPlace(ctx, r.me, f.cat, period, metric) : [], prize: prize ? { id: prize._id, text: prize.text } : null, at: nowIso() };
  }),
  /** For the slider at the top of Home: the leader of each list right now (today first, else this week, else ever). */
  "GET /leaders/highlights": read("guest", async (ctx) => {
    const want: Array<[string, Metric, string]> = [["creators", "score", "🏆 Leading creator"], ["content", "views", "🔥 Most viewed"], ["content", "likes", "❤️ Most liked"], ["content", "shares", "🔁 Most shared"], ["people", "follows", "👤 Trending person"], ["businesses", "sales", "🏪 Trending business"], ["products", "sales", "🛍 Best selling"], ["stations", "views", "📻 Leading station"], ["sounds", "uses", "🎵 Leading sound"]];
    const out = [], seen = new Set<string>();
    for (const [cat, metric, title] of want) for (const period of ["day", "week", "all"] as Period[]) {
      const [x] = (await board(ctx, cat, period, metric, 3)).filter((y) => !seen.has(y.target));
      if (x) { seen.add(x.target); out.push({ title, cat, metric, metric_name: METRIC_NAMES[metric], period, ...x }); break; }
    }
    return { items: out };
  }),
  /** Badges of a person, business or station ("🏆 #1 Creator · Week 51"). */
  "GET /leaders/badges/:kind/:id": read("guest", async (ctx, r) => {
    const list = await ctx.db.query("ttLeaderAwards").withIndex("by_target", (q) => q.eq("target", `${r.params.kind}:${r.params.id}`)).order("desc").take(60);
    return { items: list.map((a) => ({ id: a._id, rank: a.rank, category: a.category, category_name: CATEGORIES[a.category]?.name ?? a.category, label: a.label, period: a.period, value: a.value, prize: a.prize ?? null, rewarded: !!a.rewarded })) };
  }),
  /** Admin: winners, and marking a prize as given. */
  "GET /leaders/admin/awards": read("admin", async (ctx) => {
    const who = S.people(ctx), items = [];
    for (const a of await ctx.db.query("ttLeaderAwards").order("desc").take(150)) items.push({ id: a._id, rank: a.rank, category: a.category, label: a.label, value: a.value, prize: a.prize ?? null, rewarded: !!a.rewarded, note: a.rewardNote ?? null, target: a.target, ...((await card(ctx, a.target, who)) ?? { name: a.target }) });
    return { items, prizes: (await ctx.db.query("ttLeaderPrizes").take(200)).map((p) => ({ id: p._id, category: p.category, period: p.period, text: p.text, on: p.on })) };
  }),
  "POST /leaders/admin/awards/:id/rewarded": write("admin", async (ctx, r) => {
    const x = ctx.db.normalizeId("ttLeaderAwards", r.params.id), a = x ? await ctx.db.get("ttLeaderAwards", x) : null; if (!a) throw fail(404, "Not found", "NOT_FOUND");
    const b = r.body(z.object({ rewarded: z.boolean(), note: S.txt(200) })); await ctx.db.patch("ttLeaderAwards", a._id, { rewarded: b.rewarded, rewardNote: b.note || undefined });
    const [k, id] = a.target.split(":"), owner = k === "u" ? (id as Id<"ttUsers">) : null;
    if (b.rewarded && owner) await S.notify(ctx, [owner], `🎁 Your prize for #${a.rank} ${CATEGORIES[a.category]?.name ?? ""} (${a.label})`, b.note || a.prize || "Jamii sent your prize.", "/leaders");
    return S.OK;
  }),
  /** Admin: offer a prize for a list and period (shown on the Leaders page). */
  "POST /leaders/admin/prizes": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ category: z.enum(Object.keys(CATEGORIES) as [string, ...string[]]), period: z.enum(["day", "week", "month"]), text: z.string().trim().min(3).max(160), on: z.boolean().default(true) }));
    const old = (await ctx.db.query("ttLeaderPrizes").withIndex("by_category", (q) => q.eq("category", b.category)).take(50)).find((p) => p.period === b.period);
    if (old) await ctx.db.patch("ttLeaderPrizes", old._id, { text: b.text, on: b.on, byId: r.userId, at: nowIso() }); else await ctx.db.insert("ttLeaderPrizes", { ...b, byId: r.userId, at: nowIso() });
    return S.OK;
  }),
  /** Admin: fill "all time" from the totals Jamii already has (likes, views, followers, sales…), once after the update. */
  "POST /leaders/admin/backfill": write("admin", async (ctx) => ({ rows: await backfill(ctx) })),
};

/** All-time rows from what is already counted elsewhere (run once). */
async function backfill(ctx: MutationCtx): Promise<number> {
  const all = new Map<string, { kind: Kind; f: Partial<Record<Field, number>> }>();
  const add = (target: string, kind: Kind, f: Partial<Record<Field, number>>) => { const x = all.get(target) ?? { kind, f: {} }; for (const [k, n] of Object.entries(f)) x.f[k as Field] = (x.f[k as Field] ?? 0) + (n ?? 0); all.set(target, x); };
  for (const p of await ctx.db.query("ttSocialPosts").order("desc").take(3000)) { if (p.hidden || p.isDemo) continue; const f = { views: p.views ?? 0, likes: p.likes }; add(`post:${p._id}`, "post", f); add(p.shopId ? `shop:${p.shopId}` : p.channelId ? `ch:${p.channelId}` : `u:${p.userId}`, p.shopId ? "shop" : p.channelId ? "ch" : "u", f); }
  for (const x of await ctx.db.query("ttSocialVideos").order("desc").take(2000)) { if (x.status !== "active" || x.isDemo) continue; const f = { views: x.views, likes: x.likes }; add(`v:${x._id}`, "v", f); add(x.channelId ? `ch:${x.channelId}` : `u:${x.userId}`, x.channelId ? "ch" : "u", f); }
  for (const c of await ctx.db.query("ttSocialCounts").take(4000)) { const k = c.target.split(":")[0] as Kind; if (!["u", "post", "v", "ch", "shop", "item"].includes(k)) continue; add(c.target, k, { follows: c.followers, endorse: c.endorsements, shares: c.shares }); }
  for (const s of await ctx.db.query("ttMarketShops").take(2000)) if (s.status === "verified" && !s.isDemo) add(`shop:${s._id}`, "shop", { follows: s.followers });
  for (const i of await ctx.db.query("ttMarketItems").order("desc").take(3000)) { if (!i.sold) continue; add(`item:${i._id}`, "item", { sales: i.sold, views: i.views }); add(`shop:${i.shopId}`, "shop", { sales: i.sold }); }
  for (const s of await ctx.db.query("ttSocialSounds").take(2000)) if (s.status === "active") add(`sound:${s._id}`, "sound", { uses: s.uses, plays: s.plays });
  let n = 0;
  for (const [target, { kind, f }] of all) {
    const row = await ctx.db.query("ttStatDays").withIndex("by_target_and_day", (q) => q.eq("target", target).eq("day", "all")).first();
    const vals = Object.fromEntries(FIELDS.map((k) => [k, Math.max(row?.[k] ?? 0, f[k] ?? 0)])) as Record<Field, number>;
    const score = FIELDS.reduce((s, k) => s + vals[k] * WEIGHT[k], 0);
    if (row) await ctx.db.patch("ttStatDays", row._id, { ...vals, score }); else await ctx.db.insert("ttStatDays", { target, kind, day: "all", ...vals, score });
    if (++n >= 6000) break;
  }
  return n;
}

/** Every night (00:10 Kenyan time): yesterday's top 3 of each list win a badge; on Monday last week's; on the 1st last month's. */
export const award = internalMutation({
  args: { at: v.optional(v.number()) }, returns: v.number(),
  handler: async (ctx, a) => {
    const now = a.at ?? Date.now(), prev = previousKeys(now), today = periodKeys(now), d = new Date(now + 3 * 3600_000);
    const due: Array<[Period, string, string]> = [["day", prev.day, `Day ${prev.day}`]];
    if (d.getUTCDay() === 1) due.push(["week", prev.week, `Week ${prev.week.slice(-2)}, ${prev.week.slice(1, 5)}`]);
    if (d.getUTCDate() === 1) due.push(["month", prev.month, new Date(`${prev.month.slice(1)}-15T00:00:00Z`).toLocaleString("en-KE", { month: "long", year: "numeric" })]);
    let n = 0;
    for (const [period, key, label] of due) {
      if (key === today[period]) continue;
      if (await ctx.db.query("ttLeaderAwards").withIndex("by_label", (q) => q.eq("label", label)).first()) continue; // already done
      for (const [cat, c] of Object.entries(CATEGORIES)) {
        const metric = c.metrics[0]; let rows: StatRow[] = [];
        for (const kind of c.kinds) rows.push(...(await top(ctx, kind, key, metric, 10)));
        rows = rows.sort((x, y) => y[metric] - x[metric]);
        const prize = (await ctx.db.query("ttLeaderPrizes").withIndex("by_category", (q) => q.eq("category", cat)).take(50)).find((p) => p.on && p.period === period);
        let rank = 0;
        for (const r of rows) {
          if (rank >= 3) break;
          if (!(await card(ctx, r.target, S.people(ctx)))) continue;
          rank++;
          await ctx.db.insert("ttLeaderAwards", { category: cat, period, label, rank, target: r.target, value: r[metric], prize: rank === 1 ? prize?.text : undefined, at: nowIso() });
          const [k, id] = r.target.split(":");
          if (k === "u") await S.notify(ctx, [id as Id<"ttUsers">], `🏆 You are #${rank} ${c.name} · ${label}`, rank === 1 && prize ? `Prize: ${prize.text}` : "The badge is on your profile.", "/leaders");
          n++;
        }
      }
    }
    return n;
  },
});

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });