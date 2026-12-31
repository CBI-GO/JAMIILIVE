/** "For you", the endless home and market feeds, and one search box for the whole app. Read only. */
import { z } from "zod";
import { v } from "convex/values";
import { internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import { kes } from "../kit";
import { nowIso } from "../lib";
import { askArgs, read, runRead } from "../core/area";
import type { Handlers } from "../core/area";
import { iso } from "../bills/engine";
import { onSale, SORT } from "../market/data";
import type { Card } from "../market/data";
import * as L from "./live";
import * as S from "./core";

type Taste = Record<string, number>;
const TILES = ["live", "market", "events", "profiles", "wallet", "collect", "family", "receipts", "jobs", "bills"];
export const tiles = (t: Taste) => { const w = (k: string) => t[`kind:${k}`] ?? 0; return TILES.map((k, i) => ({ k, s: Math.log1p(k === "live" ? ["tv", "radio", "podcast", "video", "live"].reduce((n, x) => n + w(x), 0) : w(k)) + (TILES.length - i) * 0.35 })).sort((a, b) => b.s - a.s).map((x) => x.k); };
export const likes = (t: Taste, n: number) => Object.entries(t).filter(([k]) => k.startsWith("cat:")).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k.slice(4));
export const itemTopics = (x: Card) => [`shop:${x.shop_id}`, "kind:market", L.catKey(x.category)], eventTopics = (e: Doc<"ttEventsEvents">) => [`org:${e.creatorId}`, "kind:events", L.catKey(e.category)];
export const eventMini = (e: Doc<"ttEventsEvents">) => ({ id: e._id, title: e.title, cover_url: e.coverUrl ?? null, starts_at: e.startsAt, venue: e.venue ?? null, category: e.category, price: kes(e.cents), creator_user_id: e.creatorId, going: e.going, followers: e.followers, example: !!e.isDemo, created_at: iso(e) });
export const soon = async (ctx: QueryCtx) => (await ctx.db.query("ttEventsEvents").withIndex("by_overAt", (q) => q.gt("overAt", nowIso())).take(500)).filter((e) => e.status === "active").sort((a, b) => a.startsAt.localeCompare(b.startsAt));
export const shopsI = async (ctx: QueryCtx, u: S.Me) => new Set(!u ? [] : (await ctx.db.query("ttMarketFollows").withIndex("by_userId_and_shopId", (q) => q.eq("userId", u)).take(500)).map((f) => f.shopId as string));
const some = async <A, B>(list: A[], n: number, f: (a: A) => Promise<B>) => { const out: B[] = []; for (const a of list.slice(0, n)) out.push(await f(a)); return out; };
export const openJobs = async (ctx: QueryCtx, n: number, ok: (j: Doc<"ttSocialJobs">, s: Doc<"ttMarketShops">) => boolean = () => true) => { const out = [], today = nowIso().slice(0, 10); for (const j of await ctx.db.query("ttSocialJobs").withIndex("by_status", (q) => q.eq("status", "open")).order("desc").take(300)) { if (out.length >= n) break; const s = await ctx.db.get("ttMarketShops", j.shopId); if (s?.status === "verified" && (!j.closesOn || j.closesOn >= today) && ok(j, s)) out.push({ id: j._id, title: j.title, pay: j.pay ?? null, job_type: j.jobType, location: j.location ?? null, created_at: iso(j), company: s.name, shop_id: s._id, logo_url: s.logoUrl ?? null }); } return out; };
export const trips = async (ctx: QueryCtx, n: number) => (await ctx.db.query("ttTravelTrips").withIndex("by_departsAt", (q) => q.gt("departsAt", nowIso())).take(n)).filter((t) => t.status === "scheduled");
export const publicPeople = (ctx: QueryCtx, n: number) => ctx.db.query("ttSocialProfiles").withIndex("by_isPublic_and_updatedAt", (q) => q.eq("isPublic", true)).order("desc").take(n);

type Row = { id: string;[k: string]: unknown };
type Made = { why: string | null; get: () => Promise<Row> };
/** Every kind of card, best first for this person. Only the cards on the page are filled in. */
async function pools(ctx: QueryCtx, me: S.Me, t: Taste, marketOnly: boolean) {
  const who = S.people(ctx), fol = await S.followsOf(ctx, me), shops = await shopsI(ctx, me), like = (c?: string | null) => { const k = S.cat(c); return k && (t[`cat:${k}`] ?? 0) > 1 ? `Because you like ${k}` : null; }, lists: Record<string, Made[]> = {};
  const item = S.rank((await onSale(ctx, {})).sort(SORT.new).slice(0, 200), t, itemTopics, (x) => (shops.has(x.shop_id) ? 2.5 : 0) + S.pop(x.views, 2000) * 0.5 + S.fresh(x.created_at, 7) * 0.5);
  lists.item = item.map((x) => ({ why: shops.has(x.shop_id) ? "You follow this shop" : like(x.category), get: async () => x }));
  lists.shop = S.rank((await ctx.db.query("ttMarketShops").withIndex("by_status", (q) => q.eq("status", "verified")).order("desc").take(80)), t, (s) => [`shop:${s._id}`, L.catKey(s.category)], (s) => (shops.has(s._id) ? 2.5 : 0) + S.fresh(iso(s), 30) * 0.3).map((s) => ({ why: shops.has(s._id) ? "You follow this shop" : like(s.category), get: async () => ({ id: s._id, name: s.name, category: s.category, logo_url: s.logoUrl ?? null, cover_url: s.coverUrl ?? null, area: s.area ?? null, created_at: iso(s) }) }));
  lists.event = S.rank((await soon(ctx)).slice(0, 80), t, eventTopics, (e) => S.fresh(e.startsAt, 10) * 0.3 + 0.5).map((e) => ({ why: like(e.category), get: async () => eventMini(e) }));
  if (marketOnly) return lists;
  const mine = (x: { userId: string; channelId?: string; category: string }) => (x.channelId && fol.has(`ch:${x.channelId}`) ? "You follow this channel" : fol.has(`u:${x.userId}`) ? "You follow them" : like(x.category));
  lists.video = S.rank(await L.newVideos(ctx, 200), t, L.topicsOf.video, (x) => L.boost(fol, x) + S.pop(x.views, 30000) * 0.6 + S.fresh(iso(x), 5)).map((x) => ({ why: mine(x), get: async () => { const o = await L.videoOut(ctx, x, who); return { ...o, host_name: o.channel_name ?? o.host_name }; } }));
  lists.live = S.rank(await L.liveNow(ctx), t, L.topicsOf.stream, (s) => L.boost(fol, s) + S.pop(s.viewers, 5000)).map((s) => ({ why: mine(s), get: async () => { const o = await L.streamOut(ctx, s, who); return { ...o, host_name: o.channel_name ?? o.host_name }; } }));
  lists.tv = S.rank((await L.channels(ctx)).filter((c) => c.kind !== "creator").slice(0, 80), t, L.topicsOf.channel, (c) => (fol.has(`ch:${c._id}`) ? 2.5 : 0) + (c.country === "KE" ? 0.6 : 0) + (1 - c.rank / 200) * 0.5).map((c) => ({ why: fol.has(`ch:${c._id}`) ? "You follow this channel" : like(c.category), get: async () => L.channelOut(c) }));
  lists.person = !me ? [] : (await publicPeople(ctx, 60)).filter((p) => p.userId !== me).map((p) => ({ why: null, get: async () => { const u = await who(p.userId); return { id: p.userId, name: u.name, headline: u.headline, photo_url: u.photo, verified: u.verified }; } }));
  lists.job = (await openJobs(ctx, 40)).map((j) => ({ why: null, get: async () => j }));
  lists.trip = (await trips(ctx, 40)).map((x) => ({ why: null, get: async () => { const o = await ctx.db.get("ttTravelOperators", x.operatorId); return { id: x._id, from_town: x.from, to_town: x.to, departs_at: x.departsAt, price: kes(x.cents), operator: o?.name ?? "", color: o?.color ?? null, kind: o?.kind ?? "bus" }; } }));
  return lists;
}
const HOME = ["video", "item", "tv", "event", "item", "person", "video", "shop", "live", "item", "trip", "video", "job", "item", "event", "tv"], MARKET = ["item", "item", "item", "shop", "item", "item", "item", "item", "shop", "item", "item", "event"];
/** Walks the pattern from the start, so page 2 always follows page 1. Kinds with nothing are skipped; short lists repeat. */
async function page(lists: Record<string, Made[]>, pattern: string[], n: number, size = 12) {
  const out: Array<{ type: string; key: string; again: boolean; why: string | null; data: Row }> = [], used: Record<string, number> = {}, kinds = pattern.filter((k) => lists[k]?.length); if (!kinds.length) return out;
  for (let i = 0; i < (n + 1) * size; i++) { const k = kinds[i % kinds.length], L2 = lists[k], at = (used[k] = (used[k] ?? -1) + 1); if (i < n * size) continue; const x = L2[at % L2.length], data = await x.get(), round = Math.floor(at / L2.length); out.push({ type: k, key: `${k}:${data.id}:${round}`, again: round > 0, why: x.why, data }); }
  return out;
}
const PAGE = z.object({ page: z.coerce.number().int().min(0).max(200).catch(0) });

// ---------------- the sliding strip on top of Home ----------------
type Slide = { key: string; type: string; title: string; sub: string; image: string | null; color: string | null; mark: string | null; to: string; badge: string | null; cta: string; why: string | null; channel?: ReturnType<typeof L.channelOut> };
/** Jamii's own invitations. Only what this person does not have yet. */
export const INVITES: Array<Omit<Slide, "key" | "type" | "image" | "mark" | "badge" | "why"> & { id: string; unless?: "shop" | "business" | "driver" }> = [
  { id: "shop", unless: "shop", title: "Open a shop", sub: "Sell on Jamii Market. Buyers pay safely and you deliver.", color: "#C2410C", to: "/market/my", cta: "Open my shop" },
  { id: "business", unless: "business", title: "Get paid by QR", sub: "Till, stock, staff and reports for your business.", color: "#15213B", to: "/business/apply", cta: "Start a business" },
  { id: "ride", title: "Boda, tuk tuk or cab", sub: "See the fare first. Watch the driver come.", color: "#0E7490", to: "/getgo/rides", cta: "Get a ride" },
  { id: "golive", title: "Go live", sub: "Show your match, church, kitchen or shop to everyone.", color: "#BE123C", to: "/live/studio", cta: "Go live" },
  { id: "drive", unless: "driver", title: "Earn with your boda or car", sub: "Take rides and parcels when you want.", color: "#0F766E", to: "/getgo/drive", cta: "Drive and earn" },
  { id: "event", title: "Sell tickets", sub: "Create an event. Money goes to your own wallet.", color: "#6D28D9", to: "/events/new", cta: "Create event" },
];
const ORDER = ["live", "tv", "item", "event", "ad", "video", "invite", "radio", "shop", "item", "tv", "event", "invite", "video", "ad", "item"];
async function spotlight(ctx: QueryCtx, me: S.Me, skip: Set<string>): Promise<Slide[]> {
  const t = await S.taste(ctx, me), who = S.people(ctx), fol = await S.followsOf(ctx, me), shops = await shopsI(ctx, me), u = me ? await ctx.db.get("ttUsers", me) : null, pool: Record<string, Array<() => Promise<Slide>>> = {}, like = (c?: string | null) => { const k = S.cat(c); return k && (t[`cat:${k}`] ?? 0) > 1 ? `Because you like ${k}` : null; };
  // What people skip again and again goes to the back; the rest keeps its rank.
  const put = <T,>(kind: string, list: T[], id: (x: T) => string, f: (x: T, key: string) => Promise<Slide>) => { const k = (x: T) => `${kind}:${id(x)}`; pool[kind] = [...list.filter((x) => !skip.has(k(x))), ...list.filter((x) => skip.has(k(x)))].map((x) => () => f(x, k(x))); };
  const ch = await L.channels(ctx), fans = new Map<string, number>(); for (const c of ch.slice(0, 60)) fans.set(c._id, (await S.counts(ctx, `ch:${c._id}`)).followers);
  const best = (list: L.Channel[]) => S.rank(list, t, L.topicsOf.channel, (c) => (fol.has(`ch:${c._id}`) ? 3 : 0) + (c.country === "KE" ? 0.8 : 0) + (1 - c.rank / 200) * 0.6 + S.pop(fans.get(c._id) ?? 0, 5000)), station = async (c: L.Channel, key: string): Promise<Slide> => ({ key, type: c.kind, title: c.name, sub: c.about ?? "", image: c.coverUrl ?? null, color: c.brandColor ?? null, mark: c.shortName ?? c.name.slice(0, 4), to: `/live/c/${c._id}`, badge: "LIVE", cta: c.kind === "tv" ? "Watch now" : "Listen now", why: fol.has(`ch:${c._id}`) ? "You follow this station" : like(c.category), channel: L.channelOut(c) });
  put("tv", best(ch.filter((c) => c.kind === "tv" && c.youtubeChannelId && !c.membersOnly)), (c) => c._id, station);
  put("radio", best(ch.filter((c) => c.kind === "radio" && c.streamUrl)), (c) => c._id, station);
  put("live", S.rank(await L.liveNow(ctx), t, L.topicsOf.stream, (s) => L.boost(fol, s, 3) + S.pop(s.viewers, 5000)), (s) => s._id, async (s, key) => { const o = await L.streamOut(ctx, s, who); return { key, type: "live", title: s.title, sub: `${o.channel_name ?? o.host_name} · ${s.viewers} watching`, image: s.coverUrl ?? null, color: "#BE123C", mark: null, to: `/live/s/${s._id}`, badge: "LIVE", cta: "Watch now", why: L.boost(fol, s) ? "You follow them" : like(s.category) }; });
  put("video", S.rank((await L.newVideos(ctx, 150)).filter((x) => x.kind !== "podcast"), t, L.topicsOf.video, (x) => L.boost(fol, x) + S.pop(x.views, 30000) * 0.8 + S.fresh(iso(x), 5)), (x) => x._id, async (x, key) => { const o = await L.videoOut(ctx, x, who); return { key, type: "video", title: x.title, sub: `${o.channel_name ?? o.host_name} · ${x.views} views`, image: x.coverUrl ?? null, color: "#1D4ED8", mark: null, to: `/live/v/${x._id}`, badge: "Video", cta: "Watch", why: L.boost(fol, x) ? "You follow them" : like(x.category) }; });
  const sale = (await onSale(ctx, {})).sort(SORT.trending).slice(0, 80);
  put("item", S.rank(sale, t, itemTopics, (x) => (shops.has(x.shop_id) ? 2.5 : 0) + S.pop(x.views + x.sold * 10, 2000) + x.off_pct / 60 + (x.auction?.status === "live" ? 0.6 : 0)), (x) => x.id, async (x, key) => ({ key, type: "item", title: x.title, sub: `${x.auction ? `Auction · from KES ${(x.auction.top_bid ?? x.auction.start_price).toLocaleString("en-KE")}` : `KES ${x.price.toLocaleString("en-KE")}${x.price_unit ? ` ${x.price_unit}` : ""}`} · ${x.shop_name}`, image: x.image, color: "#C2410C", mark: null, to: `/market/item/${x.id}`, badge: x.auction ? "Auction" : x.off_pct ? `-${x.off_pct}%` : null, cta: x.auction ? "Bid now" : x.kind === "product" ? "Shop now" : "See more", why: shops.has(x.shop_id) ? "From a shop you follow" : like(x.category) }));
  put("event", S.rank((await soon(ctx)).filter((e) => Date.parse(e.startsAt) < Date.now() + 60 * 864e5).slice(0, 60), t, eventTopics, (e) => S.fresh(e.startsAt, 10) * 0.4 + S.pop(e.going, 500)), (e) => e._id, async (e, key) => ({ key, type: "event", title: e.title, sub: `${new Date(e.startsAt).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Nairobi" })}${e.venue ? ` · ${e.venue}` : ""}`, image: e.coverUrl ?? null, color: "#6D28D9", mark: null, to: `/events/${e._id}`, badge: e.cents > 0 ? `KES ${kes(e.cents).toLocaleString("en-KE")}` : "Free", cta: e.cents > 0 ? "Get a ticket" : "Join", why: like(e.category) }));
  put("shop", S.rank((await ctx.db.query("ttMarketShops").withIndex("by_status", (q) => q.eq("status", "verified")).order("desc").take(60)), t, (s) => [`shop:${s._id}`, L.catKey(s.category)], (s) => S.pop(s.followers, 2000) + S.fresh(iso(s), 30) * 0.4), (s) => s._id, async (s, key) => ({ key, type: "shop", title: s.name, sub: [s.area, s.about].filter(Boolean).join(" · ").slice(0, 90), image: s.coverUrl ?? null, color: "#9A3412", mark: null, to: `/market/shop/${s._id}`, badge: "Shop", cta: "Visit shop", why: shops.has(s._id) ? "You follow this shop" : like(s.category) }));
  put("ad", await ctx.db.query("ttMarketAds").withIndex("by_active_and_sort", (q) => q.eq("active", true)).take(8), (a) => a._id, async (a, key) => ({ key, type: "ad", title: a.title, sub: a.subtitle ?? "", image: a.imageUrl, color: "#15213B", mark: null, to: a.link || "/market", badge: "Ad", cta: "Open", why: null }));
  const has = { shop: !!me && !!(await ctx.db.query("ttMarketShops").withIndex("by_ownerId", (q) => q.eq("ownerId", me)).first()), business: !!u?.roles.includes("merchant"), driver: !!me && !!(await ctx.db.query("ttTravelDrivers").withIndex("by_userId", (q) => q.eq("userId", me)).first()) };
  put("invite", INVITES.filter((x) => !x.unless || !has[x.unless]), (x) => x.id, async ({ id: _id, unless: _unless, ...x }, key) => ({ key, type: "invite", image: null, mark: null, badge: null, why: null, ...x }));
  const out: Slide[] = [], at: Record<string, number> = {};
  for (const k of ORDER) { const n = at[k] ?? 0, f = pool[k]?.[n]; at[k] = n + 1; if (f) out.push(await f()); }
  return out.slice(0, 14);
}

export const handlers: Handlers = {
  "GET /spotlight": read("guest", async (ctx, r) => { const { skip } = r.query(z.object({ skip: z.string().max(3000).optional() })); return { items: await spotlight(ctx, r.me, new Set((skip ?? "").split(",").slice(0, 60))), stations: S.rank((await L.channels(ctx)).filter((c) => c.kind === "tv" || c.kind === "radio"), await S.taste(ctx, r.me), L.topicsOf.channel, (c) => (c.country === "KE" ? 1.2 : 0) + (c.kind === "tv" ? 0.5 : 0) + 1 - c.rank / 200).slice(0, 24).map(L.channelOut) }; }),
  "GET /foryou": read("guest", async (ctx, r) => {
    const t = await S.taste(ctx, r.me), who = S.people(ctx), fol = await S.followsOf(ctx, r.me), shops = await shopsI(ctx, r.me);
    return {
      personalised: Object.keys(t).length > 0, tiles: tiles(t), topics: likes(t, 5),
      channels: S.rank((await L.channels(ctx)).filter((c) => c.kind === "tv" || c.kind === "radio").slice(0, 60), t, L.topicsOf.channel, (c) => (fol.has(`ch:${c._id}`) ? 3 : 0) + (c.country === "KE" ? 0.6 : 0) + (1 - c.rank / 200) * 0.6).slice(0, 10).map(L.channelOut),
      live: await some(S.rank(await L.liveNow(ctx), t, L.topicsOf.stream, (s) => S.pop(s.viewers, 5000)), 6, async (s) => { const o = await L.streamOut(ctx, s, who); return { ...o, host_name: o.channel_name ?? o.host_name }; }),
      items: S.rank((await onSale(ctx, {})).sort(SORT.trending).slice(0, 40), t, itemTopics, (x) => (shops.has(x.shop_id) ? 2 : 0) + S.pop(x.views, 2000) * 0.5).slice(0, 10),
      events: S.rank((await soon(ctx)).filter((e) => Date.parse(e.startsAt) < Date.now() + 45 * 864e5).slice(0, 40), t, eventTopics, (e) => S.fresh(e.startsAt, 10) * 0.2 + 0.5).slice(0, 6).map(eventMini),
    };
  }),
  "GET /feed": read("guest", async (ctx, r) => { const p = r.query(PAGE).page, t = await S.taste(ctx, r.me), items = await page(await pools(ctx, r.me, t, false), HOME, p); return { page: p, next: p + 1, items, personalised: Object.keys(t).length > 0 }; }),
  "GET /feed/market": read("guest", async (ctx, r) => { const p = r.query(PAGE).page, t = await S.taste(ctx, r.me), items = await page(await pools(ctx, r.me, t, true), MARKET, p); return { page: p, next: p + 1, items, topics: likes(t, 4) }; }),
  "GET /search": read("guest", async (ctx, r) => {
    const raw = (r.query(z.object({ q: z.string().optional() })).q ?? "").trim().slice(0, 60), q = raw.toLowerCase(); if (q.length < 2) return { q: raw, total: 0 };
    const has = (...x: Array<string | null | undefined>) => x.some((y) => y?.toLowerCase().includes(q)), who = S.people(ctx), t = await S.taste(ctx, r.me), f = await L.find(ctx, q), eyes = await S.eyes(ctx, r.me), all = await onSale(ctx, {}), bad = await S.blockedSet(ctx, r.me), people = [], posts = [], places = [], routes = new Map<string, { from_town: string; to_town: string; kind: string; from_price: number; trips: number; next: string; operators: string[] }>();
    if (r.me) for (const p of await publicPeople(ctx, 1000)) { if (people.length >= 10) break; const u = await who(p.userId); if (has(u.name, u.username, u.headline)) people.push({ id: p.userId, name: u.name, verified: u.verified, headline: u.headline, photo_url: u.photo }); }
    if (r.me) for (const p of await ctx.db.query("ttSocialPosts").withIndex("by_hidden", (x) => x.eq("hidden", false)).order("desc").take(800)) { if (posts.length >= 8) break; if (!p.eventId && !p.channelId && has(p.body) && S.maySee(p, eyes)) posts.push({ id: p._id, body: p.body, media: p.media, likes: p.likes, created_at: iso(p), user_name: (await who(p.userId)).name, user_id: p.userId }); }
    for (const x of await trips(ctx, 600)) { const o = await ctx.db.get("ttTravelOperators", x.operatorId); if (!o || !has(x.from, x.to, o.name, o.kind)) continue; const k = `${x.from}|${x.to}|${o.kind}`, g = routes.get(k) ?? { from_town: x.from, to_town: x.to, kind: o.kind, from_price: kes(x.cents), trips: 0, next: x.departsAt, operators: [] }; g.trips++; g.from_price = Math.min(g.from_price, kes(x.cents)); if (!g.operators.includes(o.name)) g.operators.push(o.name); routes.set(k, g); }
    for (const m of await ctx.db.query("ttMerchants").withIndex("by_status", (x) => x.eq("status", "active")).take(2000)) { if (places.length >= 10) break; if (m.kind !== "temporary" && has(m.name, m.category)) places.push({ id: m._id, name: m.name, category: m.category, org_kind: m.orgKind ?? null, slug: m.slug ?? null, till_code: m.tillCode }); }
    const out = {
      channels: S.rank(f.channels, t, L.topicsOf.channel, (c) => 1 - c.rank / 200).slice(0, 12).map(L.channelOut), live: await some(f.live, 8, (s) => L.streamOut(ctx, s, who)), videos: await some(S.rank(f.videos, t, L.topicsOf.video, (x) => S.pop(x.views, 30000)), 12, (x) => L.videoOut(ctx, x, who)),
      items: S.rank(all.filter((x) => has(x.title, x.description, x.shop_name, x.area, x.category)), t, itemTopics, (x) => S.pop(x.views, 2000)).slice(0, 16), shops: (await ctx.db.query("ttMarketShops").withIndex("by_status", (x) => x.eq("status", "verified")).take(1000)).filter((s) => has(s.name, s.category, s.area)).slice(0, 10).map((s) => ({ id: s._id, name: s.name, category: s.category, logo_url: s.logoUrl ?? null, area: s.area ?? null })),
      events: (await soon(ctx)).filter((e) => has(e.title, e.venue, e.category)).slice(0, 10).map(eventMini), people, jobs: await openJobs(ctx, 10, (j, s) => has(j.title, s.name)), posts,
      auctions: all.filter((x) => x.auction && has(x.title, x.category)).slice(0, 8).map((x) => ({ id: x.auction!.id, status: x.auction!.status, ends_at: x.auction!.ends_at, price: x.auction!.top_bid ?? x.auction!.start_price, item_id: x.id, title: x.title, images: x.images })), travel: [...routes.values()].sort((a, b) => b.trips - a.trips).slice(0, 8), places,
    };
    return { q: raw, ...out, total: Object.values(out).reduce((n, x) => n + x.length, 0) };
  }),
};
export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });