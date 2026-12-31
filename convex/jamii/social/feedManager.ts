/**
 * THE FEED MANAGER: every feed of Jamii is made here, so there is one place to change what people see.
 *   1. Home      a fixed start (the chapters below), then an endless mix
 *   2. Social    posts of everybody who can post, with rows of reels, people, pages and groups between them
 *   3. Reels     every video on the whole screen, one after the other
 *   4. Adverts   the advert manager: who asked, who said yes, where they show and how often
 * All feeds work in the same four steps:
 *   collect  everything new that this person may see
 *   score    what you like + who you follow + how much people react + how new it is + photo or video − what you already saw
 *   spread   the same page or person drops lower each time it shows; two cards of one kind never follow each other
 *   order    the owner's order (Admin > Feed manager) and then without end
 * Example content comes from seedData.ts.
 */
import { tally } from "./stats";
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { nowIso } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { iso } from "../bills/engine";
import { onSale } from "../market/data";
import { admins } from "../market/engine";
import type { Card } from "../market/data";
import { fail, kes } from "../kit";
import { groupOut, pageName, postOut, postTopics, saveOf } from "./data";
import { eventMini, eventTopics, INVITES, itemTopics, openJobs, publicPeople, shopsI, soon, trips } from "./feed";
import * as L from "./live";
import * as S from "./core";
import { noteAd, rankAds, rulesOf, TARGETS, viewer, whyAd } from "../cbi/adverts";
import { PLACES } from "../adverts/data";

// ---------------- THE ORDER OF THE HOME FEED ----------------
/**
 * THE FEED MANAGER. This list is what people see on Home, from top to bottom.
 * Each chapter opens with one row (the first one in "rows" that has something in it), then shows "cards" single cards of its "kinds".
 * The owner changes the order, switches chapters off and sets the number of cards in Admin > Feed manager. This file is the starting point.
 * After the last chapter the feed goes on without end: a mix of everything that fits this person (see RHYTHM).
 */
export type Chapter = {
  id: string; name: string; say: string;
  /** rows to open with, best first. Names are made in home.ts, rows(): i = items, a = auctions, e = events, w = posts, p = pages, v = videos, j = jobs, t = trips */
  rows: string[];
  /** when none of the rows has anything */
  title?: string;
  kinds: string[]; cards: number;
  /** what a person must like for this chapter to move up, and the part of the day when it moves up */
  topic?: string; time?: "morning" | "evening" | "weekend";
};
export const CHAPTERS: Chapter[] = [
  { id: "trending", name: "Trending now", say: "Number 1 is big, then numbers 2 to 5", rows: ["trend", "w:photo", "i:new"], kinds: ["hot"], cards: 1 },
  { id: "following", name: "From people you follow", say: "Posts from people, shops and schools they follow. New people see pages to follow", rows: [], title: "From people you follow", kinds: ["follow"], cards: 3 },
  { id: "coming", name: "Coming up", say: "Events as a small calendar, then one ticket card", rows: ["e:today", "e:weekend", "e:week", "e:talk", "e:new"], kinds: ["event"], cards: 1, topic: "kind:events", time: "weekend" },
  { id: "new", name: "New in the market", say: "One big photo and four small ones, then new posts", rows: ["i:mine", "i:new"], kinds: ["photo"], cards: 2, topic: "kind:market" },
  { id: "watch", name: "Watch", say: "Videos that play by themselves, live shows and TV", rows: ["v:hot", "v:short", "v:new"], title: "Watch", kinds: ["watch"], cards: 2, topic: "kind:video", time: "evening" },
  { id: "hot", name: "Hot products", say: "Four products in a square, easy to compare", rows: ["i:hot", "i:best", "i:star", "i:u1000"], kinds: ["product"], cards: 1, topic: "kind:market" },
  { id: "auctions", name: "Auctions with a clock", say: "The clock runs on every card", rows: ["a:end", "a:live", "a:next"], kinds: ["auction"], cards: 1 },
  { id: "companies", name: "Companies", say: "Offers as coupons, news with photos", rows: ["w:offer", "w:news"], kinds: ["company"], cards: 2, time: "morning" },
  { id: "deals", name: "Price drops", say: "Old price, new price and what you save", rows: ["i:drop", "i:u500", "i:u300"], kinds: ["product"], cards: 1, topic: "kind:market" },
  { id: "schools", name: "Schools", say: "School news, photos and notices", rows: ["w:school", "p:education"], kinds: ["school"], cards: 2, topic: "cat:education", time: "morning" },
  { id: "pages", name: "Pages to follow", say: "Shops, schools and clubs this person does not follow yet", rows: ["p:top", "p:new"], kinds: ["photo"], cards: 1 },
  { id: "jobs", name: "Jobs", say: "Job cards with the pay", rows: ["j:new", "w:hire"], kinds: ["job"], cards: 1, topic: "kind:jobs", time: "morning" },
  { id: "homes", name: "Homes and services", say: "Houses to rent, fundis and other services", rows: ["r:low", "r:rent", "s:pro"], kinds: ["home", "service"], cards: 2, topic: "cat:property" },
  { id: "travel", name: "GetGo Travel", say: "Trips leaving soon", rows: ["t:next", "t:low"], kinds: ["trip"], cards: 1, topic: "kind:travel", time: "weekend" },
  { id: "tips", name: "Good to know", say: "Small tips on a coloured card", rows: ["w:tip", "w:talk"], kinds: ["photo"], cards: 1 },
];
/** The endless part. "row" is any row that was not shown yet. */
export const RHYTHM = ["post", "post", "row", "watch", "post", "product", "row", "post", "event", "any", "row", "photo", "auction", "post", "promo", "row", "any", "post", "company", "row"];
/** The first chapters stay where the owner put them. The others may move up to 3 places for what a person likes and the time of day. */
export const FIXED = 4;

type Row = { id: string; [k: string]: unknown };
type Cand = { known: boolean; type: string; id: string; who: string; s: number; heat: number; at: string; watch?: boolean; follow?: boolean; kind?: string | null; photo?: boolean; cat?: string | null; why: string | null; get: () => Promise<Row> };
type Line = { id: string; title: string; sub?: string; look: "items" | "homes" | "grid" | "mosaic" | "deals" | "auctions" | "agenda" | "hero" | "events" | "pages" | "people" | "posts" | "videos" | "jobs" | "trips"; to: string; s: number; ids: string[]; get: () => Promise<Row[]> };
export const TABS = ["all", "following", "trending", "videos", "companies", "schools", "events", "market", "jobs"] as const;
type Tab = (typeof TABS)[number];

/** A short number for a key. The phone makes the same one to say what it already showed (HomeFeed.jsx). */
export const short = (k: string) => { let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const chance = (seed: number, k: string) => (parseInt(short(`${seed}:${k}`), 36) % 1000) / 1000;
const hours = (at: string) => Math.max(0, (Date.now() - Date.parse(at)) / 36e5);
/** Reactions count more while they are new: a comment is worth 3 likes, a share 4. */
const heatOf = (n: number, scale: number, at: string, half: number) => S.pop(n, scale) * 2 ** (-hours(at) / half);

async function collect(ctx: QueryCtx, me: S.Me, seed: number, seen: Set<string>) {
  const t = await S.taste(ctx, me), fol = await S.followsOf(ctx, me), shops = await shopsI(ctx, me), eyes = await S.eyes(ctx, me), bad = eyes.bad, who = S.people(ctx), out: Cand[] = [];
  const like = (c?: string | null) => { const k = S.cat(c); return k && (t[`cat:${k}`] ?? 0) > 1 ? `Because you like ${k.replace("_", " ")}` : null; };
  const add = (c: Omit<Cand, "s" | "known"> & { topics: Array<string | null | undefined | false>; base?: number; days: number; example?: boolean }) => {
    const { topics, base = 0, days, example, ...x } = c, interest = Math.min(3, topics.reduce((n: number, k) => n + (k && t[k] ? Math.log1p(t[k]) : 0), 0));
    out.push({ ...x, known: !!x.follow || interest > 0.4, s: base + interest + (x.follow ? 2.4 : 0) + x.heat * 1.3 + S.fresh(x.at, days) * 1.1 + (x.watch ? 0.3 : 0) + chance(seed, x.type + x.id) * 0.9 - (seen.has(short(`${x.type}:${x.id}`)) ? 2.6 : 0) - (example ? 0.8 : 0) });
  };
  // posts from people, events, shops, schools and companies. Visitors see only public pages and events.
  const alive = new Map<string, Doc<"ttEventsEvents"> | null>(), posts: Doc<"ttSocialPosts">[] = [];
  for (const p of await ctx.db.query("ttSocialPosts").withIndex("by_hidden", (q) => q.eq("hidden", false)).order("desc").take(600)) {
    if (!S.maySee(p, eyes)) continue;
    if (p.eventId) { if (!alive.has(p.eventId)) alive.set(p.eventId, await ctx.db.get("ttEventsEvents", p.eventId)); if (alive.get(p.eventId)?.status !== "active") continue; }
    const at = p.at ?? iso(p), follow = p.shopId ? shops.has(p.shopId) : fol.has(p.channelId ? `ch:${p.channelId}` : `u:${p.userId}`), watch = p.media.some((m) => m.type === "video"); posts.push(p);
    add({ type: "post", id: p._id, who: p.shopId ? `shop:${p.shopId}` : p.channelId ? `ch:${p.channelId}` : `u:${p.userId}`, at, heat: heatOf(p.likes + p.comments * 3, 400, at, 48), follow, watch, kind: p.kind, photo: p.media.some((m) => m.type === "image"), cat: p.category, topics: postTopics(p), base: 0.5 + (p.media.length ? 0.25 : 0), days: 3, example: p.isDemo, why: follow ? null : like(p.category), get: async () => ({ ...(await postOut(ctx, p, me, who)), following: follow }) });
  }
  const videos = (await L.newVideos(ctx, 200)).filter((x) => x.kind !== "podcast" && !bad.has(x.userId));
  for (const x of videos) { const follow = L.boost(fol, x) > 0; add({ type: "video", id: x._id, who: x.channelId ? `ch:${x.channelId}` : `u:${x.userId}`, at: iso(x), heat: heatOf(x.views + x.likes * 8, 30000, iso(x), 96), follow, watch: true, cat: x.category, topics: L.topicsOf.video(x), base: 0.6, days: 5, why: follow ? null : like(x.category), get: async () => ({ ...(await L.videoOut(ctx, x, who)), following: follow }) }); }
  for (const s of await L.liveNow(ctx)) { const follow = L.boost(fol, s) > 0; add({ type: "live", id: s._id, who: `u:${s.userId}`, at: s.startedAt ?? iso(s), heat: S.pop(s.viewers, 3000), follow, watch: true, cat: s.category, topics: L.topicsOf.stream(s), base: 1.8, days: 1, why: null, get: async () => ({ ...(await L.streamOut(ctx, s, who)), following: follow }) }); }
  // TV that plays inside the feed
  const channels = await L.channels(ctx);
  for (const c of channels.filter((x) => x.kind === "tv" && L.playsTv(x))) { const follow = fol.has(`ch:${c._id}`); add({ type: "tv", id: c._id, who: `ch:${c._id}`, at: nowIso(), heat: 0, follow, watch: true, cat: c.category, topics: L.topicsOf.channel(c), base: (c.country === "KE" ? 0.4 : 0) - c.rank / 300 - 0.6, days: 2, why: follow ? null : like(c.category), get: async () => ({ ...L.channelOut(c), following: follow }) }); }
  const sale = (await onSale(ctx, {})).slice(0, 900);
  for (const x of sale) { const follow = shops.has(x.shop_id), example = x.shop_name.endsWith("(demo)"); add({ type: "item", id: x.id, who: `shop:${x.shop_id}`, at: x.created_at, heat: heatOf(x.views + x.sold * 10 + x.saves * 4, 3000, x.created_at, 240), follow, kind: x.auction ? "auction" : x.kind, cat: x.category, topics: itemTopics(x), base: 0.2 + x.off_pct / 100 + (x.auction?.status === "live" ? 0.8 : 0), days: 7, example, why: follow ? null : like(x.category), get: async () => itemOut(x, follow) }); }
  const events = (await soon(ctx)).filter((e) => Date.parse(e.startsAt) < Date.now() + 75 * 864e5).slice(0, 150);
  for (const e of events) { const days = (Date.parse(e.startsAt) - Date.now()) / 864e5; add({ type: "event", id: e._id, who: `org:${e.host ?? e.creatorId}`, at: iso(e), heat: S.pop(talk(e), 300), cat: e.category, topics: eventTopics(e), base: 0.3 + Math.exp(-Math.max(0, days) / 9) * 0.7, days: 6, example: e.isDemo, why: like(e.category), get: async () => eventOut(ctx, e, who) }); }
  const jobs = await openJobs(ctx, 120);
  for (const j of jobs) add({ type: "job", id: j.id, who: `shop:${j.shop_id}`, at: j.created_at, heat: 0, follow: shops.has(j.shop_id), topics: ["kind:jobs"], base: -0.1, days: 10, example: j.company.endsWith("(demo)"), why: null, get: async () => jobOut(j) });
  const rides = await trips(ctx, 120);
  for (const x of rides) add({ type: "trip", id: x._id, who: `op:${x.operatorId}`, at: iso(x), heat: 0, topics: ["kind:travel"], base: -0.3, days: 3, why: null, get: async () => tripOut(ctx, x) });
  const pages = (await ctx.db.query("ttMarketShops").withIndex("by_status", (q) => q.eq("status", "verified")).order("desc").take(400));
  return { t, fol, shops, who, out, posts, videos, sale, events, jobs, rides, pages, me };
}
type All = Awaited<ReturnType<typeof collect>>;
const talk = (e: Doc<"ttEventsEvents">) => e.going * 3 + e.followers * 2 + e.posts * 4;
const itemOut = (x: Card, following: boolean): Row => ({ ...x, shop_name: x.shop_name.replace(/ \(demo\)$/, ""), example: x.shop_name.endsWith("(demo)"), following });
const eventOut = async (ctx: QueryCtx, e: Doc<"ttEventsEvents">, who: All["who"]): Promise<Row> => { const u = await who(e.creatorId); return { ...eventMini(e), about: e.description?.slice(0, 220) ?? null, host: e.host ?? u.username ?? u.name, host_photo: e.host ? null : u.photo, host_verified: !e.host && u.verified }; };
const jobOut = (j: All["jobs"][number]): Row => ({ ...j, company: j.company.replace(/ \(demo\)$/, ""), example: j.company.endsWith("(demo)") });
const tripOut = async (ctx: QueryCtx, x: All["rides"][number]): Promise<Row> => { const o = await ctx.db.get("ttTravelOperators", x.operatorId); return { id: x._id, from_town: x.from, to_town: x.to, departs_at: x.departsAt, price: kes(x.cents), operator: o?.name ?? "", color: o?.color ?? null, kind: o?.kind ?? "bus" }; };
const pageOut = (s: Doc<"ttMarketShops">, following: boolean): Row => ({ id: s._id, name: pageName(s), category: s.category, area: s.area ?? null, logo_url: s.logoUrl ?? null, cover_url: s.coverUrl ?? null, followers: s.followers, verified: !s.isDemo, example: !!s.isDemo, following });

// ---------------- the rows between the posts ----------------
/** How a row of items looks: hot ones in a square, new ones around a big photo, deals with both prices, auctions with the clock. */
const lookOf = (id: string, n: number): Line["look"] => (id.startsWith("a:") ? "auctions" : id.startsWith("r:") ? "homes" : /:sale$|^i:drop$/.test(id) ? "deals" : id === "i:new" || id === "i:mine" ? (n >= 5 ? "mosaic" : "grid") : n >= 4 && (/^i:(hot|best|star)$/.test(id) || parseInt(short(id), 36) % 3 === 0) ? "grid" : "items");
const ITEM_NAMES: Record<string, string> = { phones: "phones", electronics: "electronics", fashion: "fashion", beauty: "beauty", home: "home", food: "food", farm: "farm", vehicles: "cars and bikes", houses: "houses", land: "land", services: "services", professionals: "professionals", health: "health", education: "school things", art: "art and craft", other: "other things" };
const EVENT_NAMES: Record<string, string> = { music: "Music nights", sports: "Sports this month", church: "Church and choir", business: "Business events", education: "Learn something", community: "In the community", party: "Parties", food: "Food events", tech: "Tech meetups", other: "More to do" };
const PAGE_NAMES: Record<string, string> = { education: "Schools and colleges", food: "Places to eat", fashion: "Fashion shops", electronics: "Electronics shops", beauty: "Salons and beauty", home: "For your home", services: "Fundis and services", professional: "Groups and professionals", real_estate: "Homes and land", auto: "Cars and garages", farm: "From the farm", health: "Clinics and health", events: "Clubs and studios", shop: "Supermarkets and shops", auctioneer: "Auctioneers", other: "More pages" };
const CLIP_NAMES: Record<string, string> = { news: "News clips", music: "Music videos", sports: "Goals and games", faith: "Faith and worship", comedy: "Comedy", business: "Business talk", kids: "For the children", education: "Learn with a video", lifestyle: "Life and style", events: "From the events", other: "More videos" };
const day = (at: string | number) => new Date(new Date(at).getTime() + 3 * 36e5).toISOString().slice(0, 10);
function rows(ctx: QueryCtx, a: All, seed: number): Line[] {
  const out: Line[] = [], want = (k: string) => Math.min(2, Math.log1p(a.t[k] ?? 0)), now = Date.now(), today = day(now), add = (x: Omit<Line, "s">, min: number, base: number, topic?: string) => { if (x.ids.length >= min) out.push({ ...x, s: base + (topic ? want(topic) : 0) + chance(seed, x.id) * 1.4 }); };
  const items = (id: string, title: string, list: Card[], to: string, base: number, topic?: string, sub?: string, min = 3) => { const top = list.slice(0, 12); add({ id, title, sub, look: lookOf(id, top.length), to, ids: top.map((x) => x.id), get: async () => top.map((x) => itemOut(x, a.shops.has(x.shop_id))) }, min, base, topic); };
  const goods = a.sale.filter((x) => x.kind === "product"), hot = (x: Card) => (x.views + x.sold * 10 + x.saves * 4) / (hours(x.created_at) / 24 + 2) ** 1.1, by = <T,>(l: T[], f: (x: T) => number) => [...l].sort((x, y) => f(y) - f(x)), busy = (l: Card[]) => l.filter((x) => x.views + x.sold + x.saves > 0);
  items("i:hot", "Hot products", by(busy(goods), hot), "/market/browse?sort=trending", 1.6, "kind:market", "What people are looking at now"); items("i:best", "Best sellers", by(goods.filter((x) => x.sold > 0), (x) => x.sold), "/market/browse?sort=popular", 0.9); items("i:new", "Just added", [...goods].sort((x, y) => y.created_at.localeCompare(x.created_at)), "/market/browse?sort=new", 1.0);
  items("i:drop", "Price drops", by(goods.filter((x) => x.off_pct >= 5), (x) => x.off_pct), "/market/browse?sale=1", 1.5, "kind:market", "Cheaper than before"); items("i:star", "Best rated", by(goods.filter((x) => (x.rating ?? 0) >= 4), (x) => x.reviews), "/market/browse?sort=rating", 0.8); items("i:saved", "Most saved", by(goods.filter((x) => x.saves > 0), (x) => x.saves), "/market", 0.6);
  items("i:last", "Almost sold out", goods.filter((x) => x.stock !== null && x.stock > 0 && x.stock <= 3), "/market", 0.9); items("i:used", "Second hand, good price", goods.filter((x) => x.condition === "used"), "/market", 0.5); items("i:mine", "New from shops you follow", goods.filter((x) => a.shops.has(x.shop_id)), "/market", 2.4, undefined, undefined, 2);
  for (const [n, b] of [[300, 0.5], [500, 0.9], [1000, 0.8], [2500, 0.5]] as const) items(`i:u${n}`, `Under KES ${n.toLocaleString("en-KE")}`, by(goods.filter((x) => x.price <= n && x.price > n / 4), hot), "/market/browse?sort=price_asc", b);
  for (const [c, name] of Object.entries(ITEM_NAMES)) { const l = a.sale.filter((x) => x.category === c && x.kind !== "auction"), k = `cat:${S.cat(c)}`, to = `/market/browse?category=${c}`; items(`c:${c}:hot`, `Popular in ${name}`, by(busy(l), hot), to, 0.5, k); items(`c:${c}:new`, `New in ${name}`, l, to, 0.45, k); items(`c:${c}:sale`, `Deals in ${name}`, by(l.filter((x) => x.off_pct >= 5), (x) => x.off_pct), to, 0.7, k, undefined, 2); items(`c:${c}:low`, `Low prices in ${name}`, by(l, (x) => -x.price), to, 0.2, k, undefined, 5); }
  items("r:rent", "Houses to rent", a.sale.filter((x) => x.kind === "rental"), "/market/browse?kind=rental", 0.7, "cat:property"); items("r:low", "Homes under KES 20,000", a.sale.filter((x) => x.kind === "rental" && x.price < 20000), "/market/browse?kind=rental", 0.6, "cat:property", undefined, 2); items("s:pro", "Book a fundi or a service", a.sale.filter((x) => x.kind === "service"), "/market/browse?kind=service", 0.7, "cat:business");
  const bids = a.sale.filter((x) => x.auction); items("a:live", "Auctions open now", bids.filter((x) => x.auction?.status === "live"), "/market/auctions", 1.7, undefined, "Bid before the time is up", 1); items("a:end", "Auctions ending soon", bids.filter((x) => x.auction?.status === "live" && Date.parse(x.auction.ends_at) < now + 12 * 36e5), "/market/auctions", 1.4, undefined, undefined, 2); items("a:next", "Auctions starting soon", bids.filter((x) => x.auction?.status === "scheduled"), "/market/auctions", 0.8, undefined, undefined, 2);
  const events = (id: string, title: string, list: Doc<"ttEventsEvents">[], base: number, topic = "kind:events", sub?: string, min = 2) => { const top = list.slice(0, 12); add({ id, title, sub, look: /^e:(today|weekend|week|new)$/.test(id) ? "agenda" : "events", to: "/events", ids: top.map((e) => e._id), get: async () => { const r: Row[] = []; for (const e of top) r.push(await eventOut(ctx, e, a.who)); return r; } }, min, base, topic); };
  const wd = new Date(now + 3 * 36e5).getUTCDay(), sat = day(now + ((6 - wd + 7) % 7) * 864e5), sun = day(now + ((7 - wd) % 7) * 864e5);
  events("e:talk", "Most talked about events", by(a.events.filter((e) => talk(e) > 0), talk), 1.6, undefined, "Going, following and posting"); events("e:today", "Happening today", a.events.filter((e) => day(e.startsAt) === today), 1.8, undefined, undefined, 1); events("e:weekend", "This weekend", a.events.filter((e) => [sat, sun].includes(day(e.startsAt))), 1.4); events("e:week", "Coming up this week", a.events.filter((e) => Date.parse(e.startsAt) < now + 7 * 864e5), 1.1);
  events("e:free", "Free to enter", a.events.filter((e) => e.cents === 0), 0.7); events("e:low", "Tickets under KES 1,000", a.events.filter((e) => e.cents > 0 && e.cents <= 100000), 0.7); events("e:full", "Almost full", a.events.filter((e) => !!e.capacity && e.going / e.capacity >= 0.7 && e.going < e.capacity), 1.3, undefined, undefined, 1); events("e:new", "New events", [...a.events].sort((x, y) => y._creationTime - x._creationTime), 0.6);
  for (const [c, name] of Object.entries(EVENT_NAMES)) events(`e:${c}`, name, a.events.filter((e) => e.category === c), 0.5, `cat:${S.cat(c)}`);
  const pages = (id: string, title: string, list: Doc<"ttMarketShops">[], base: number, topic?: string, min = 3) => { const top = list.filter((s) => s.ownerId !== a.me || s.isDemo).filter((s) => !a.shops.has(s._id)).slice(0, 14); add({ id, title, look: "pages", to: "/market", ids: top.map((s) => s._id), get: async () => top.map((s) => pageOut(s, false)) }, min, base, topic); };
  pages("p:top", "Pages people follow", by(a.pages.filter((s) => s.followers > 0), (s) => s.followers), 0.9); pages("p:new", "New on Jamii", a.pages, 1.0); for (const [c, name] of Object.entries(PAGE_NAMES)) pages(`p:${c}`, name, a.pages.filter((s) => s.category === c), c === "education" ? 1.0 : 0.4, `cat:${S.cat(c)}`, 2);
  const posts = (id: string, title: string, list: Doc<"ttSocialPosts">[], base: number, topic?: string, sub?: string, min = 3) => { const top = list.slice(0, 10); add({ id, title, sub, look: "posts", to: "/onea", ids: top.map((p) => p._id), get: async () => { const r: Row[] = []; for (const p of top) r.push(await postOut(ctx, p, a.me, a.who)); return r; } }, min, base, topic); };
  const react = (p: Doc<"ttSocialPosts">) => p.likes + p.comments * 3, pics = a.posts.filter((p) => p.media.some((m) => m.type === "image")), newest = [...a.posts].sort((x, y) => (y.at ?? iso(y)).localeCompare(x.at ?? iso(x)));
  posts("w:follow", "New from people you follow", newest.filter((p) => (p.shopId ? a.shops.has(p.shopId) : a.fol.has(`u:${p.userId}`))), 2.0, undefined, undefined, 2); posts("w:liked", "Most liked this week", by(a.posts.filter((p) => p.likes > 0 && hours(p.at ?? iso(p)) < 168), react), 1.4, undefined, undefined, 2); posts("w:talk", "People are commenting", by(a.posts.filter((p) => p.comments > 0), (p) => p.comments), 1.3, undefined, undefined, 2);
  posts("w:photo", "Photos of the day", by(pics.filter((p) => p.media.length > 1), react), 0.8); posts("w:school", "From schools and colleges", newest.filter((p) => p.category === "education"), 1.2, "cat:education"); posts("w:offer", "Offers from companies", newest.filter((p) => p.kind === "offer"), 1.2, "kind:market"); posts("w:news", "Company news", newest.filter((p) => p.kind === "news"), 1.0); posts("w:tip", "Good to know", newest.filter((p) => p.kind === "tip"), 0.9, undefined, "Small tips from people who do it every day"); posts("w:notice", "Notices", newest.filter((p) => p.kind === "notice"), 0.7, undefined, undefined, 2); posts("w:hire", "They are hiring", newest.filter((p) => p.kind === "hiring"), 0.7, "kind:jobs", undefined, 2);
  const clips = (id: string, title: string, list: Doc<"ttSocialVideos">[], base: number, topic?: string, min = 3) => { const top = list.slice(0, 12); add({ id, title, look: "videos", to: "/live/videos", ids: top.map((x) => x._id), get: async () => { const r: Row[] = []; for (const x of top) r.push(await L.videoOut(ctx, x, a.who)); return r; } }, min, base, topic); };
  clips("v:hot", "Videos people watch now", by(a.videos, (x) => (x.views + x.likes * 8) / (hours(iso(x)) + 2) ** 1.2), 1.5, "kind:video"); clips("v:short", "Under one minute", a.videos.filter((x) => (x.durationS ?? 999) <= 60), 1.2, "kind:video"); clips("v:new", "New videos", a.videos, 0.9, "kind:video"); for (const [c, name] of Object.entries(CLIP_NAMES)) clips(`v:${c}`, name, a.videos.filter((x) => x.category === c), 0.5, `cat:${S.cat(c)}`, 2);
  const jobs = (id: string, title: string, l: All["jobs"], base: number) => { const top = l.slice(0, 8); add({ id, title, look: "jobs", to: "/jobs", ids: top.map((j) => j.id), get: async () => top.map(jobOut) }, 3, base, "kind:jobs"); }; jobs("j:new", "New jobs", a.jobs, 1.0); jobs("j:week", "Jobs added this week", a.jobs.filter((j) => hours(j.created_at) < 168), 0.5);
  const rides = (id: string, title: string, l: All["rides"], base: number, min = 2) => { const top = l.slice(0, 8); add({ id, title, look: "trips", to: "/travel", ids: top.map((x) => x._id), get: async () => { const r: Row[] = []; for (const x of top) r.push(await tripOut(ctx, x)); return r; } }, min, base, "kind:travel"); }; rides("t:next", "Leaving soon", a.rides.filter((x) => Date.parse(x.departsAt) < now + 24 * 36e5), 0.9); rides("t:low", "Trips under KES 1,500", by(a.rides.filter((x) => x.cents <= 150000), (x) => -x.cents), 0.6);
  return out.sort((x, y) => y.s - x.s);
}
/** "Trending now": a numbered list of what gets the most reactions, whatever it is. */
async function trending(a: All, n = 8): Promise<Row[]> {
  const good = a.out.filter((x) => ["post", "item", "event", "video", "live"].includes(x.type) && x.heat > 0.02).sort((x, y) => y.heat - x.heat), used = new Set<string>(), many: Record<string, number> = {}, top: Cand[] = [];
  // at most two of one kind, so it is a real mix; if there is nothing else, more of the same
  for (const most of [2, 99]) for (const c of good) { if (top.length >= n) break; if (used.has(c.who) || (many[c.type] ?? 0) >= most) continue; used.add(c.who); many[c.type] = (many[c.type] ?? 0) + 1; top.push(c); }
  const out: Row[] = []; for (const c of top.sort((x, y) => y.heat - x.heat)) out.push(line(c, await c.get())); return out;
}
function line(c: Cand, d: Row): Row {
  const s = (x: unknown) => (x === null || x === undefined ? "" : String(x)), media = d.media as Array<{ type: string; url: string }> | undefined;
  if (c.type === "item") return { id: c.id, title: d.title, sub: Number(d.sold) ? `${Number(d.sold)} sold` : Number(d.saves) ? `${Number(d.saves)} saved it` : `${Number(d.views)} people looked`, price: d.price, by: d.shop_name, image: d.image, to: `/market/item/${c.id}`, kind: "Product" };
  if (c.type === "event") return { id: c.id, title: d.title, sub: Number(d.going) > 1 ? `${Number(d.going)} people are going` : s(d.venue), by: d.host, image: d.cover_url, to: `/events/${c.id}`, kind: "Event" };
  if (c.type === "post") return { id: c.id, title: s(d.body).slice(0, 90) || `${s(d.user_name)} shared a photo`, sub: [Number(d.likes) ? `${Number(d.likes)} ${Number(d.likes) === 1 ? "like" : "likes"}` : "", Number(d.comments) ? `${Number(d.comments)} ${Number(d.comments) === 1 ? "comment" : "comments"}` : ""].filter(Boolean).join(", "), by: d.user_name, image: media?.find((m) => m.type !== "video")?.url ?? null, to: `/onea/p/${c.id}`, kind: "Post" };
  return { id: c.id, title: d.title, sub: c.type === "live" ? `${Number(d.viewers)} watching` : `${Number(d.views)} views`, by: d.channel_name ?? d.host_name, image: d.cover_url, to: c.type === "live" ? `/live/s/${c.id}` : `/live/v/${c.id}`, kind: c.type === "live" ? "Live" : "Video" };
}

// ---------------- the order ----------------
const ALLOW: Record<string, (c: Cand) => boolean> = {
  any: () => true, hot: (c) => c.heat > 0.02 && c.type !== "tv", post: (c) => c.type === "post" && !c.watch, photo: (c) => c.type === "post" && !!c.photo && !c.watch, watch: (c) => !!c.watch, follow: (c) => !!c.follow, event: (c) => c.type === "event",
  product: (c) => c.type === "item" && c.kind === "product", auction: (c) => c.type === "item" && c.kind === "auction", home: (c) => c.type === "item" && c.kind === "rental", service: (c) => c.type === "item" && c.kind === "service",
  company: (c) => c.type === "post" && c.who.startsWith("shop:") && c.cat !== "education" && c.kind !== "tip", school: (c) => c.type === "post" && c.cat === "education", tip: (c) => c.kind === "tip", job: (c) => c.type === "job", trip: (c) => c.type === "trip",
};
const ONLY: Record<Tab, ((c: Cand) => boolean) | null> = { all: null, following: (c) => !!c.follow, trending: (c) => c.heat > 0, videos: (c) => !!c.watch, companies: (c) => (c.type === "post" && c.who.startsWith("shop:") && c.cat !== "education") || c.type === "job", schools: (c) => c.cat === "education" && (c.type === "post" || c.type === "event"), events: (c) => c.type === "event", market: (c) => c.type === "item", jobs: (c) => c.type === "job" };
const SIZE = 10, OWN = new Set(["tip", "notice", "offer"]); // cards with their own colour: never two of the same after each other
const Q = z.object({ page: z.coerce.number().int().min(0).max(60).catch(0), tab: z.enum(TABS).catch("all"), s: z.coerce.number().int().min(0).max(1e9).catch(1), seen: z.string().max(2600).optional() });
type Unit = { key: string; type: string; why: string | null; data: unknown };
type Step = { key: string; c?: Cand; l?: Line; keep?: Set<string>; promo?: number; ad?: Doc<"ttMarketAds">; head?: { title: string; sub: string | null } };

// ---------------- the owner's order ----------------
// ---------------- Social: what stands between the posts ----------------
export const BLOCKS = [{ id: "reels", name: "Reels", say: "Short videos to slide" }, { id: "people", name: "People you may know", say: "People this person does not follow yet" }, { id: "pages", name: "Pages to follow", say: "Companies, schools and shops" }, { id: "groups", name: "Groups", say: "Groups to join" }, { id: "events", name: "Events", say: "What is coming up" }, { id: "market", name: "Products", say: "What people look at in the market" }, { id: "jobs", name: "Jobs", say: "New jobs with the pay" }] as const;
const socialBody = z.object({ adsEvery: z.number().int().min(4).max(40).default(7), rowEvery: z.number().int().min(2).max(12).default(4), blocks: z.array(z.object({ id: z.string().max(20), on: z.boolean() })).max(20).default([]) });
const planBody = z.object({ social: socialBody.optional(), smart: z.boolean().default(true), chapters: z.array(z.object({ id: z.string().max(30), on: z.boolean(), cards: z.number().int().min(0).max(6) })).max(40) });
type Saved = z.output<typeof planBody>;
async function planOf(ctx: QueryCtx) {
  const row = await ctx.db.query("ttSocialFeedPlan").first(), got = row ? planBody.safeParse(JSON.parse(row.data)) : null, saved: Saved | null = got?.success ? got.data : null, by = new Map(CHAPTERS.map((c) => [c.id, c]));
  const list = (saved?.chapters ?? []).filter((x) => by.has(x.id)).map((x) => ({ ...by.get(x.id)!, cards: x.cards, on: x.on })), have = new Set(list.map((x) => x.id));
  const set = saved?.social ?? socialBody.parse({}), names = new Map(BLOCKS.map((x) => [x.id as string, x])), mine = set.blocks.filter((x) => names.has(x.id)).map((x) => ({ ...names.get(x.id)!, on: x.on })), got2 = new Set(mine.map((x) => x.id as string));
  return { social: { adsEvery: set.adsEvery, rowEvery: set.rowEvery, blocks: [...mine, ...BLOCKS.filter((x) => !got2.has(x.id)).map((x) => ({ ...x, on: true }))] }, smart: saved?.smart ?? true, at: row?.at ?? null, chapters: [...list, ...CHAPTERS.filter((c) => !have.has(c.id)).map((c) => ({ ...c, on: true }))] }; // chapters added by an update come at the end
}
/** The first chapters stay; the others move up to 3 places for what this person likes and for the time of day. */
function forMe(list: Chapter[], a: All, smart: boolean) {
  if (!smart) return list;
  const here = new Date(Date.now() + 3 * 36e5), h = here.getUTCHours(), d = here.getUTCDay(), is = { morning: h >= 5 && h < 10, evening: h >= 17 && h < 24, weekend: d === 6 || d === 0 };
  const up = (c: Chapter) => Math.min(3, (c.topic ? Math.log1p(a.t[c.topic] ?? 0) : 0) + (c.time && is[c.time] ? 1.6 : 0));
  return [...list.slice(0, FIXED), ...list.slice(FIXED).map((c, i) => ({ c, at: i - up(c) })).sort((x, y) => x.at - y.at).map((x) => x.c)];
}

async function build(ctx: QueryCtx, me: S.Me, q: z.output<typeof Q>) {
  const a = await collect(ctx, me, q.s, new Set((q.seen ?? "").split(".").slice(0, 320))), only = ONLY[q.tab], all = q.tab === "all", pool = (only ? a.out.filter(only) : a.out).sort((x, y) => (q.tab === "trending" ? y.heat - x.heat : y.s - x.s)), lines = all ? rows(ctx, a, q.s) : [], need = (q.page + 1) * SIZE, plan: Step[] = [], every = Object.keys(a.t).length ? (await rulesOf(ctx)).every : 0; let cards = 0;
  const times = new Map<string, number>(), shown = new Set<string>(), recent: string[] = [], lastType: string[] = [], used = new Set<Cand>(); let tv = 0, lastKind: string | null | undefined;
  /** Every 8th card is something this person has not shown an interest in, so the feed never closes in on one subject. */
  const pick = (ok: (c: Cand) => boolean, strict: boolean): Cand | null => {
    if (every && all && cards % every === every - 1) { const c = best1((x) => !x.known && ok(x), strict); if (c) { c.why = "Something new for you"; return c; } }
    return best1(ok, strict);
  };
  const best1 = (ok: (c: Cand) => boolean, strict: boolean) => {
    let best: Cand | null = null, top = -1e9, looked = 0;
    for (const c of pool) {
      if (used.has(c) || !ok(c) || (c.type === "tv" && tv > plan.length / 14)) continue;
      if (best && c.s <= top) { if (++looked > 40 || q.tab === "trending") break; continue; } // the pool is sorted: nothing later can win
      if (strict && (recent.slice(-4).includes(c.who) || (!!c.kind && OWN.has(c.kind) && lastKind === c.kind) || (all && c.type !== "post" && lastType.at(-1) === c.type))) continue;
      const s = q.tab === "trending" ? c.heat : c.s - Math.min(2.4, (times.get(c.who) ?? 0) * 0.7) - (shown.has(c.id) ? 2.5 : 0);
      if (s > top) { top = s; best = c; }
    }
    return best;
  };
  const put = (c: Cand) => { cards++; used.add(c); shown.add(c.id); times.set(c.who, (times.get(c.who) ?? 0) + 1); recent.push(c.who); lastType.push(c.type); lastKind = c.kind; if (c.type === "tv") tv++; plan.push({ key: `${c.type}:${c.id}`, c }); };
  const open = (l: Line) => { lines.splice(lines.indexOf(l), 1); const left = l.ids.filter((x) => !shown.has(x)), keep = l.id !== "trend" && left.length >= 3 ? new Set(left) : undefined; l.ids.forEach((x) => shown.add(x)); lastType.push("row"); plan.push({ key: `row:${l.id}`, l, keep }); };
  const stale = (l: Line) => l.ids.filter((x) => shown.has(x)).length > l.ids.length * 0.4;
  if (all) {
    const top = await trending(a, 5), setup = await planOf(ctx); if (top.length >= 3) lines.push({ id: "trend", title: "Trending now", look: "hero", to: "/search", s: -99, ids: top.map((x) => x.id), get: async () => top });
    for (const ch of forMe(setup.chapters.filter((x) => x.on), a, setup.smart)) {
      if (plan.length >= need) break;
      const wants = ch.kinds.map((k) => ALLOW[k]).filter(Boolean), any = (c: Cand) => wants.some((f) => f(c));
      const row = ch.rows.map((id) => lines.find((l) => l.id === id)).find((l) => l && !stale(l)), cards: Cand[] = []; if (row) open(row);
      const head = !row && ch.title ? plan.length : -1;
      for (let i = 0; i < ch.cards; i++) { const c = pick(ch.kinds.length > 1 ? wants[i % wants.length] : any, true) ?? pick(any, false); if (!c) break; put(c); cards.push(c); }
      if (head >= 0 && cards.length) plan.splice(head, 0, { key: `head:${ch.id}`, head: { title: ch.title!, sub: null } });
      if (ch.id === "following" && !cards.length) { const l = lines.find((x) => ["p:top", "p:new"].includes(x.id)); if (l) open(l); for (let i = 0; i < 2; i++) { const c = pick(ALLOW.photo, true); if (c) put(c); } } // follows nobody yet
    }
  }
  const ads = all ? await ctx.db.query("ttMarketAds").withIndex("by_active_and_sort", (x) => x.eq("active", true)).take(8) : [];
  for (let i = 0; plan.length < need && i < need * 3; i++) {
    const want = all ? RHYTHM[i % RHYTHM.length] : "any";
    if (want === "row") { const last = plan.filter((p) => p.l).at(-1)?.l?.look, l = lines.find((x) => x.id !== "trend" && !stale(x) && x.look !== last); if (l) open(l); continue; }
    if (want === "promo") { const n = Math.floor(i / RHYTHM.length), k = (n + q.s) % INVITES.length; if (ads[n]) plan.push({ key: `ad:${ads[n]._id}`, ad: ads[n] }); else if (n < INVITES.length) plan.push({ key: `promo:${INVITES[k].id}`, promo: k }); continue; }
    const c = pick(ALLOW[want], true) ?? (want !== "any" ? null : pick(ALLOW.any, false)); if (c) { put(c); continue; }
    if (want === "any" && !pool.some((x) => !used.has(x) && x.type !== "tv") && !lines.some((l) => !stale(l))) break;
  }
  const out: Unit[] = [], unit = (p: Step, type: string, data: unknown): Unit => ({ key: p.key, type, why: p.c?.why ?? null, data });
  for (const p of plan.slice(q.page * SIZE, need)) out.push(p.c ? unit(p, p.c.type, await p.c.get()) : p.head ? unit(p, "head", p.head) : p.l ? unit(p, "row", { id: p.l.id, title: p.l.title, sub: p.l.sub ?? null, look: p.l.look, to: p.l.to, items: (await p.l.get()).filter((x) => !p.keep || p.keep.has(x.id)) }) : p.ad ? unit(p, "ad", { id: p.ad._id, title: p.ad.title, sub: p.ad.subtitle ?? "", image: p.ad.imageUrl, to: p.ad.link || "/market" }) : unit(p, "promo", INVITES[p.promo ?? 0]));
  if (all) await placeAds(ctx, a, out, q.page * SIZE, (await planOf(ctx)).social.adsEvery + 2, q.s);
  if (q.page === 0 && all) out.unshift(...(await mine(ctx, a)));
  return { page: q.page, items: out, end: plan.length < need, real: a.out.filter((c) => ["post", "item", "event", "video"].includes(c.type)).length, personalised: Object.keys(a.t).length > 0 };
}
/** First for this person: a ticket for today or tomorrow, and things left in the cart. */
async function mine(ctx: QueryCtx, a: All): Promise<Unit[]> {
  const out: Unit[] = [], me = a.me; if (!me) return out;
  for (const m of await ctx.db.query("ttEventsMembers").withIndex("by_userId", (q) => q.eq("userId", me)).order("desc").take(30)) { const e = a.events.find((x) => x._id === m.eventId); if (e && m.status !== "pending_payment" && Date.parse(e.startsAt) < Date.now() + 2 * 864e5) { out.push({ key: `me:${e._id}`, type: "note", why: null, data: { icon: "ticket", title: e.title, sub: day(e.startsAt) === day(Date.now()) ? "Today. Your ticket is ready" : "Soon. Your ticket is ready", to: `/events/${e._id}` } }); break; } }
  const cart = (await ctx.db.query("ttMarketCart").withIndex("by_userId_and_itemId", (q) => q.eq("userId", me)).take(20)).length; if (cart) out.push({ key: "me:cart", type: "note", why: null, data: { icon: "cart", title: cart === 1 ? "1 item is waiting in your cart" : `${cart} items are waiting in your cart`, sub: "Finish your order", to: "/market/cart" } });
  return out;
}

// ---------------- adverts ----------------
type Boost = Doc<"ttSocialBoosts">;
const onAir = (b: Boost) => b.status === "on" && (!b.endsAt || b.endsAt > nowIso());
/** What the advert shows. Nothing, when the post, product, page or event is gone. */
async function boostOut(ctx: QueryCtx, b: Boost, me: S.Me, who: All["who"]) {
  const base = { id: b._id, kind: b.kind, button: b.button, text: b.text ?? null, example: !!b.isDemo, status: b.status, days: b.days, ends_at: b.endsAt ?? null, area: b.area ?? null, topic: b.topic ?? null, shown: b.shown, taps: b.taps, created_at: iso(b), price: null as number | null, was: null as number | null, post: null as Awaited<ReturnType<typeof postOut>> | null };
  if (b.kind === "post") { const p = b.postId && (await ctx.db.get("ttSocialPosts", b.postId)); if (!p || p.hidden || !S.isOpen(p)) return null; const o = await postOut(ctx, p, me, who); return { ...base, post: o, title: (p.body ?? "").slice(0, 90) || "Photo", image: p.media.find((m) => m.type !== "video")?.url ?? null, to: `/onea/p/${p._id}`, by: { id: (o.page?.id ?? o.user_id) as string, name: o.user_name, photo: o.user_photo, verified: o.user_verified, to: o.page ? `/market/shop/${o.page.id}` : `/onea/u/${o.user_id}` } }; }
  const item = b.itemId ? await ctx.db.get("ttMarketItems", b.itemId) : null, ev = b.eventId ? await ctx.db.get("ttEventsEvents", b.eventId) : null, shop = b.shopId ? await ctx.db.get("ttMarketShops", b.shopId) : item ? await ctx.db.get("ttMarketShops", item.shopId) : null, u = await who(b.byId);
  const by = shop ? { id: shop._id as string, name: pageName(shop), photo: shop.logoUrl ?? null, verified: !shop.isDemo, to: `/market/shop/${shop._id}` } : { id: u.id as string, name: u.name, photo: u.photo, verified: u.verified, to: `/onea/u/${u.id}` };
  if (b.kind === "item") return item?.status === "active" && shop?.status === "verified" ? { ...base, title: b.title ?? item.title, image: b.imageUrl ?? item.images[0] ?? null, price: kes(item.priceCents), was: item.wasCents ? kes(item.wasCents) : null, to: `/market/item/${item._id}`, by } : null;
  if (b.kind === "page") return shop?.status === "verified" ? { ...base, title: b.title ?? pageName(shop), text: b.text ?? shop.about ?? null, image: b.imageUrl ?? shop.coverUrl ?? null, to: `/market/shop/${shop._id}`, by } : null;
  if (b.kind === "event") return ev?.status === "active" ? { ...base, title: b.title ?? ev.title, image: b.imageUrl ?? ev.coverUrl ?? null, to: `/events/${ev._id}`, by } : null;
  return { ...base, title: b.title ?? "", image: b.imageUrl ?? null, to: b.link ?? "/", by };
}
/** The adverts for this person, the best first (cbi/adverts.ts). */
async function adsFor(ctx: QueryCtx, a: Pick<All, "t" | "me" | "who">, seed: number, n: number) {
  const out: Array<NonNullable<Awaited<ReturnType<typeof boostOut>>>> = [], list = (await ctx.db.query("ttSocialBoosts").withIndex("by_status", (q) => q.eq("status", "on")).order("desc").take(200)).filter(onAir).map((b) => ({ key: `boost:${b._id}`, topic: b.topic, county: b.area, seen: b.shown, taps: b.taps, cents: 0, demo: b.isDemo, b }));
  if (!list.length) return out;
  for (const x of rankAds(list, await viewer(ctx, a.me, a.t), (await rulesOf(ctx)).cap, seed)) { if (out.length >= n) break; const o = await boostOut(ctx, x.b, a.me, a.who); if (o) out.push(o); } return out;
}
/** Puts one advert after every few cards. The same advert comes at most twice in one visit. */
async function placeAds(ctx: QueryCtx, a: All, out: Unit[], start: number, every: number, seed: number) {
  const ads = await adsFor(ctx, a, seed, 12); if (!ads.length) return;
  for (let i = out.length; i > 0; i--) { const at = start + i; if (at % every) continue; const k = at / every - 1; if (k >= ads.length * 2) continue; const ad = ads[k % ads.length]; out.splice(i, 0, { key: `boost:${ad.id}:${k}`, type: "boost", why: null, data: ad }); }
}

// ---------------- Social ----------------
const SQ = z.object({ page: z.coerce.number().int().min(0).max(200).catch(0), tab: z.enum(["all", "following", "latest"]).catch("all"), s: z.coerce.number().int().min(0).max(1e9).catch(1), seen: z.string().max(2600).optional() });
const direct = (u?: string) => !!u && /^https:/.test(u) && !/cloudflarestream\.com|\.m3u8|youtu\.?be|demo\.jamii/.test(u);
async function block(ctx: QueryCtx, a: All, id: string): Promise<Row | null> {
  const row = (look: string, title: string, to: string, items: Row[], min = 2) => (items.length >= min ? { id: `s:${id}`, title, sub: null, look, to, items } : null);
  if (id === "reels") return row("reels", "Reels", "/onea/reels", (await reels(ctx, a, 7, new Set(), "all")).slice(0, 10));
  if (id === "people") { if (!a.me) return null; const out: Row[] = []; for (const p of await publicPeople(ctx, 80)) { if (out.length >= 12 || p.userId === a.me || a.fol.has(`u:${p.userId}`)) continue; const u = await a.who(p.userId); out.push({ id: u.id, name: u.name, headline: u.headline, photo: u.photo, verified: u.verified, example: u.example }); } return row("people", "People you may know", "/social/people", out); }
  if (id === "pages") return row("pages", "Pages to follow", "/onea/pages", a.pages.filter((s) => !a.shops.has(s._id) && (s.ownerId !== a.me || s.isDemo)).sort((x, y) => y.followers - x.followers).slice(0, 12).map((s) => pageOut(s, false)));
  if (id === "groups") { const all = await ctx.db.query("ttSocialGroups").withIndex("by_status", (q) => q.eq("status", "active")).take(200), my = new Set(a.me ? (await ctx.db.query("ttSocialGroupMembers").withIndex("by_userId", (q) => q.eq("userId", a.me!)).take(500)).map((m) => m.groupId as string) : []); return row("groups", "Groups to join", "/social/groups", all.filter((g) => !my.has(g._id)).sort((x, y) => y.members - x.members).slice(0, 10).map((g) => groupOut(g))); }
  if (id === "events") { const out: Row[] = []; for (const e of a.events.slice(0, 8)) out.push(await eventOut(ctx, e, a.who)); return row("events", "Events coming up", "/events", out); }
  if (id === "market") return row("items", "People look at these now", "/market", a.sale.filter((x) => x.kind === "product").sort((x, y) => y.views + y.sold * 10 - x.views - x.sold * 10).slice(0, 10).map((x) => itemOut(x, a.shops.has(x.shop_id))), 3);
  if (id === "jobs") return row("jobs", "New jobs", "/jobs", a.jobs.slice(0, 8).map(jobOut));
  return null;
}
async function social(ctx: QueryCtx, me: S.Me, q: z.output<typeof SQ>) {
  const a = await collect(ctx, me, q.s, new Set((q.seen ?? "").split(".").slice(0, 320))), set = (await planOf(ctx)).social, my = `u:${me}`, SEE = 8, need = (q.page + 1) * SEE, groups = (await S.eyes(ctx, me)).groups, inGroup = new Set(a.posts.filter((p) => p.groupId && groups.has(p.groupId)).map((p) => p._id as string));
  const mine = a.out.filter((c) => c.who === my && c.type === "post").sort((x, y) => y.at.localeCompare(x.at))[0], just = (c: Cand) => c === mine && hours(c.at) < 0.4, pool = a.out.filter((c) => (c.type === "post" || c.type === "video" || c.type === "live") && (q.tab !== "following" || c.follow || c.who === my || inGroup.has(c.id)) && (q.tab !== "latest" || c.type !== "video"));
  pool.sort((x, y) => (q.tab === "all" ? Number(just(y)) - Number(just(x)) || y.s + (inGroup.has(y.id) ? 1.2 : 0) - x.s - (inGroup.has(x.id) ? 1.2 : 0) : y.at.localeCompare(x.at)));
  const list: Cand[] = [], left = [...pool], times = new Map<string, number>();
  while (left.length && list.length < need) { let k = 0; if (q.tab === "all") { const last = list.slice(-3).map((c) => c.who); let top = -1e9; for (let i = 0; i < Math.min(left.length, 30); i++) { const c = left[i], s = (just(c) ? 99 : c.s - (c.who === my ? 3 : 0)) - (times.get(c.who) ?? 0) * 0.8 - (last.includes(c.who) ? 5 : 0); if (s > top) { top = s; k = i; } } } const [c] = left.splice(k, 1); times.set(c.who, (times.get(c.who) ?? 0) + 1); list.push(c); }
  const out: Unit[] = [], from = q.page * SEE, on = set.blocks.filter((b) => b.on); let n = from;
  for (const c of list.slice(from, need)) { out.push({ key: `${c.type}:${c.id}`, type: c.type, why: q.tab === "all" ? c.why : null, data: await c.get() }); n++; if (q.tab === "all" && n % set.rowEvery === 0) { const b = on[n / set.rowEvery - 1], d = b ? await block(ctx, a, b.id) : null; if (d) out.push({ key: `row:${d.id}`, type: "row", why: null, data: d }); } }
  if (q.page === 0 && !list.length && q.tab === "following") for (const id of ["people", "pages"]) { const d = await block(ctx, a, id); if (d) out.push({ key: `row:${d.id}`, type: "row", why: null, data: d }); }
  await placeAds(ctx, a, out, from, set.adsEvery, q.s);
  return { page: q.page, items: out, end: list.length < need, real: pool.length };
}

// ---------------- Reels ----------------
/** Reels and creators this person said they do not want ("Not interested", "Hide reels from …"). */
async function reelNopes(ctx: QueryCtx, me: Id<"ttUsers"> | undefined) {
  const out = { items: new Set<string>(), people: new Set<string>() };
  if (!me) return out;
  for (const x of await ctx.db.query("ttSocialMine").withIndex("by_userId_and_kind_and_target", (q) => q.eq("userId", me).eq("kind", "reel-nope")).take(500)) out.items.add(x.target);
  for (const x of await ctx.db.query("ttSocialMine").withIndex("by_userId_and_kind_and_target", (q) => q.eq("userId", me).eq("kind", "reel-hide")).take(300)) out.people.add(x.target);
  return out;
}
async function reels(ctx: QueryCtx, a: All, seed: number, seen: Set<string>, tab: "all" | "following") {
  const score = new Map(a.out.map((c) => [c.id, c])), out: Row[] = [], cards: Array<{ s: number; get: () => Promise<Row> }> = [], nope = await reelNopes(ctx, a.me ?? undefined);
  for (const p of a.posts) { const v = p.media.find((m) => m.type === "video"), c = score.get(p._id); if (!direct(v?.url) || !c || (tab === "following" && !c.follow) || nope.items.has(`p${p._id}`) || nope.people.has(p.userId)) continue; cards.push({ s: c.s + chance(seed, p._id) - (seen.has(short(`p${p._id}`)) ? 4 : 0), get: async () => { const o = await postOut(ctx, p, a.me, a.who); return { id: p._id, key: `p${p._id}`, kind: "post", title: o.body ?? "", src: v!.url, cover: p.media.find((m) => m.type !== "video")?.url ?? null, name: o.user_name, verified: o.user_verified, who: { id: o.page?.id ?? o.station?.id ?? o.user_id, name: o.user_name, photo: o.user_photo }, profile: o.page ? `/market/shop/${o.page.id}` : o.station ? `/live/c/${o.station.id}` : `/onea/u/${o.user_id}`, to: `/onea/p/${p._id}`, likes: o.likes, liked: o.liked, comments: o.comments, reposts: o.reposts, open: o.open, saved: o.saved, views: p.views ?? 0, example: o.example, mine: p.userId === a.me, follow: { kind: o.page ? "shop" : o.station ? "ch" : "u", id: o.page?.id ?? o.station?.id ?? o.user_id, on: !!c.follow } }; } }); }
  for (const x of a.videos) { const c = score.get(x._id); if (!direct(x.mediaUrl) || !c || (tab === "following" && !c.follow) || nope.items.has(`v${x._id}`) || nope.people.has(x.userId)) continue; cards.push({ s: c.s + chance(seed, x._id) - (seen.has(short(`v${x._id}`)) ? 4 : 0), get: async () => { const o = await L.videoOut(ctx, x, a.who); return { id: x._id, key: `v${x._id}`, kind: "v", title: x.title, src: x.mediaUrl, cover: x.coverUrl ?? null, name: o.channel_name ?? o.host_name, verified: o.host_verified, who: { id: x.channelId ?? x.userId, name: o.channel_name ?? o.host_name, photo: o.channel_logo }, profile: x.channelId ? `/live/c/${x.channelId}` : `/onea/u/${x.userId}`, to: `/live/v/${x._id}`, likes: x.likes, liked: !!(await S.liked(ctx, a.me, `v:${x._id}`)), comments: (await S.counts(ctx, `video:${x._id}`)).comments, reposts: 0, open: false, saved: !!(await saveOf(ctx, a.me, `v:${x._id}`)), views: x.views, example: !!x.isDemo, mine: x.userId === a.me, follow: { kind: x.channelId ? "ch" : "u", id: x.channelId ?? x.userId, on: !!c.follow } }; } }); }
  for (const c of cards.sort((x, y) => y.s - x.s).slice(0, 60)) out.push(await c.get()); return out;
}

// ---------------- asking for an advert ----------------
const boostBody = z.object({ kind: z.enum(["post", "item", "page", "event", "link"]), id: z.string().max(64).optional(), title: S.txt(80), text: S.txt(200), imageUrl: z.string().url().max(2000).refine((u) => u.startsWith("https://"), "Use an https link").optional().or(z.literal("")), link: z.string().max(500).regex(/^(https:\/\/|\/(?!\/))/, "Use a link that starts with https://").optional().or(z.literal("")), button: z.enum(["Open", "Buy now", "Follow", "Call", "Book", "Learn more", "Get a ticket"]).default("Open"), area: S.txt(40), topic: S.txt(30), days: z.number().int().min(1).max(30).default(7) });
const boostOf = async (ctx: QueryCtx, id: string) => { const bid = ctx.db.normalizeId("ttSocialBoosts", id), b = bid ? await ctx.db.get("ttSocialBoosts", bid) : null; if (!b) throw fail(404, "Advert not found", "NOT_FOUND"); return b; };
const until = (days: number) => new Date(Date.now() + days * 864e5).toISOString();

export const handlers: Handlers = {
  "GET /social/now": read("guest", async (ctx, r) => social(ctx, r.me, r.query(SQ))),
  "GET /social/reels": read("guest", async (ctx, r) => { const q = r.query(z.object({ page: z.coerce.number().int().min(0).max(500).catch(0), s: z.coerce.number().int().min(0).max(1e9).catch(1), tab: z.enum(["all", "following"]).catch("all"), seen: z.string().max(2600).optional() })), a = await collect(ctx, r.me, q.s, new Set()), all = await reels(ctx, a, q.s, new Set((q.seen ?? "").split(".").slice(0, 300)), q.tab), items = all.slice(q.page * 8, q.page * 8 + 8), ads = items.length >= 4 ? (await adsFor(ctx, a, q.s, 6)).filter((x) => x.image) : []; if (ads.length) items.splice(4, 0, { id: ads[q.page % ads.length].id, key: `ad${ads[q.page % ads.length].id}:${q.page}`, kind: "ad", ad: ads[q.page % ads.length] }); return { items, next: (q.page + 1) * 8 < all.length ? q.page + 1 : null }; }),
  /** "Not interested" in one reel, or "Hide reels from this creator" (undo with on: false). */
  "POST /social/reels/nope": write("user", async (ctx, r) => {
    const b = r.body(z.object({ key: z.string().regex(/^[pv][a-z0-9]{10,40}$/).optional(), creator: z.string().min(5).max(64).optional(), on: z.boolean().default(true) }));
    const kind = b.creator ? "reel-hide" : "reel-nope", target = b.creator ?? b.key; if (!target) throw fail(400, "Pick a reel or a creator", "BAD_REQUEST");
    const old = await ctx.db.query("ttSocialMine").withIndex("by_userId_and_kind_and_target", (q) => q.eq("userId", r.userId).eq("kind", kind).eq("target", target)).first();
    if (b.on && !old) await ctx.db.insert("ttSocialMine", { userId: r.userId, kind, target });
    if (!b.on && old) await ctx.db.delete("ttSocialMine", old._id);
    return S.OK;
  }),
  "POST /social/reels/:kind/:id/seen": write("guest", async (ctx, r) => { if (r.params.kind === "post") { const id = ctx.db.normalizeId("ttSocialPosts", r.params.id), p = id && (await ctx.db.get("ttSocialPosts", id)); if (p && !p.hidden) { await ctx.db.patch("ttSocialPosts", p._id, { views: (p.views ?? 0) + 1 }); await tally(ctx, `post:${p._id}`, "views", 1, r.me); } } else { const id = ctx.db.normalizeId("ttSocialVideos", r.params.id), x = id && (await ctx.db.get("ttSocialVideos", id)); if (x?.status === "active") { await ctx.db.patch("ttSocialVideos", x._id, { views: x.views + 1 }); await tally(ctx, `v:${x._id}`, "views", 1, r.me); } } return S.OK; }),
  "GET /social/talk": read("guest", async (ctx, r) => { const eyes = await S.eyes(ctx, r.me), n = new Map<string, number>(); for (const p of await ctx.db.query("ttSocialPosts").withIndex("by_hidden", (q) => q.eq("hidden", false)).order("desc").take(600)) if (p.tags?.length && S.maySee(p, eyes)) for (const t of p.tags) n.set(t, (n.get(t) ?? 0) + 1 + p.likes * 0.1 + p.comments * 0.3); return { tags: [...n].sort((x, y) => y[1] - x[1]).slice(0, 12).map(([tag]) => tag) }; }),
  "GET /social/pages": read("guest", async (ctx, r) => { const { kind, q } = r.query(z.object({ kind: z.enum(["all", "companies", "schools", "shops", "clubs"]).catch("all"), q: z.string().max(60).optional() })), t = (q ?? "").trim().toLowerCase(), fol = await shopsI(ctx, r.me), club = ["events", "professional"], is = { all: () => true, schools: (c: string) => c === "education", clubs: (c: string) => club.includes(c), companies: (c: string) => ["services", "health", "real_estate", "auto", "electronics"].includes(c), shops: (c: string) => !["education", ...club, "services", "health", "real_estate"].includes(c) }[kind]; return { items: (await ctx.db.query("ttMarketShops").withIndex("by_status", (x) => x.eq("status", "verified")).take(1000)).filter((s) => is(s.category) && (!t || `${s.name} ${s.area ?? ""} ${s.about ?? ""}`.toLowerCase().includes(t))).sort((x, y) => Number(!!x.isDemo) - Number(!!y.isDemo) || y.followers - x.followers).slice(0, 80).map((s) => pageOut(s, fol.has(s._id))) }; }),
  // ---------------- the advert manager ----------------
  "GET /social/ads": read("user", async (ctx, r) => { const who = S.people(ctx), out = []; for (const b of await ctx.db.query("ttSocialBoosts").withIndex("by_byId", (q) => q.eq("byId", r.userId)).order("desc").take(60)) { if (b.isDemo) continue; const o = await boostOut(ctx, b, r.me, who); out.push(o ?? { id: b._id, kind: b.kind, title: b.title ?? "This was removed", status: "off", shown: b.shown, taps: b.taps, days: b.days, ends_at: b.endsAt ?? null, image: null }); } return { items: out }; }),
  /** What I can advertise: my open posts, products, pages and events. */
  "GET /social/ads/choose": read("user", async (ctx, r) => { const shops = (await ctx.db.query("ttMarketShops").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(20)).filter((s) => s.status === "verified" && !s.isDemo), items = [], posts = []; for (const s of shops) for (const i of await ctx.db.query("ttMarketItems").withIndex("by_shopId", (q) => q.eq("shopId", s._id)).order("desc").take(40)) if (i.status === "active") items.push({ id: i._id, title: i.title, image: i.images[0] ?? null }); for (const personal of [true, false]) for (const p of await ctx.db.query("ttSocialPosts").withIndex("by_userId_and_personal_and_hidden", (q) => q.eq("userId", r.userId).eq("personal", personal).eq("hidden", false)).order("desc").take(20)) if (!p.isDemo && S.isOpen(p)) posts.push({ id: p._id, title: p.body?.slice(0, 80) || "Photo", image: p.media.find((m) => m.type !== "video")?.url ?? null }); return { likes: Object.entries(TARGETS).map(([id, x]) => ({ id, name: x.name })), posts, items, pages: shops.map((s) => ({ id: s._id, title: s.name, image: s.logoUrl ?? null })), events: (await ctx.db.query("ttEventsEvents").withIndex("by_creatorId", (q) => q.eq("creatorId", r.userId)).order("desc").take(40)).filter((e) => e.status === "active" && !e.isDemo && e.startsAt > nowIso()).map((e) => ({ id: e._id, title: e.title, image: e.coverUrl ?? null })) }; }),
  "POST /social/ads": write("user", async (ctx, r) => {
    const b = r.body(boostBody), no = (m: string) => fail(400, m, "NOT_YOURS"), row: Partial<Boost> = {};
    if (b.kind === "post") { const id = ctx.db.normalizeId("ttSocialPosts", b.id ?? ""), p = id && (await ctx.db.get("ttSocialPosts", id)); if (!p || p.hidden || p.userId !== r.userId || !S.isOpen(p)) throw no("Choose one of your own posts that everybody may see"); row.postId = p._id; }
    if (b.kind === "item") { const id = ctx.db.normalizeId("ttMarketItems", b.id ?? ""), i = id && (await ctx.db.get("ttMarketItems", id)), s = i && (await ctx.db.get("ttMarketShops", i.shopId)); if (!i || s?.ownerId !== r.userId || s.status !== "verified") throw no("Choose one of your own products"); row.itemId = i._id; row.shopId = s._id; }
    if (b.kind === "page") { const id = ctx.db.normalizeId("ttMarketShops", b.id ?? ""), s = id && (await ctx.db.get("ttMarketShops", id)); if (s?.ownerId !== r.userId || s.status !== "verified") throw no("Choose one of your own pages"); row.shopId = s._id; }
    if (b.kind === "event") { const id = ctx.db.normalizeId("ttEventsEvents", b.id ?? ""), e = id && (await ctx.db.get("ttEventsEvents", id)); if (e?.creatorId !== r.userId) throw no("Choose one of your own events"); row.eventId = e._id; }
    if (b.kind === "link" && (!b.title || !b.imageUrl || !b.link)) throw fail(400, "Add a title, a photo and a link", "EMPTY");
    if ((await ctx.db.query("ttSocialBoosts").withIndex("by_byId", (q) => q.eq("byId", r.userId).gt("_creationTime", Date.now() - 864e5)).take(10)).length >= 10 && !r.isAdmin) throw fail(400, "You can ask for 10 adverts a day", "TOO_MANY");
    const on = r.isAdmin, id = await ctx.db.insert("ttSocialBoosts", { byId: r.userId, kind: b.kind, ...row, title: b.title || undefined, text: b.text || undefined, imageUrl: b.imageUrl || undefined, link: b.kind === "link" ? b.link || undefined : undefined, button: b.button, area: b.area || undefined, topic: b.topic || undefined, days: b.days, endsAt: on ? until(b.days) : undefined, status: on ? "on" : "asked", shown: 0, taps: 0 });
    if (!on) await S.notify(ctx, await admins(ctx), "New advert to check", b.title || S.nameOf(r.user), "/admin/feed"); return created({ id, status: on ? "on" : "asked" });
  }),
  "POST /social/ads/:id/stop": write("user", async (ctx, r) => { const b = await boostOf(ctx, r.params.id); if (b.byId !== r.userId && !r.isAdmin) throw fail(403, "Not your advert", "FORBIDDEN"); await ctx.db.patch("ttSocialBoosts", b._id, { status: "off" }); return S.OK; }),
  "POST /social/ad/:id/:what": write("guest", async (ctx, r) => { const id = ctx.db.normalizeId("ttSocialBoosts", r.params.id), b = id ? await ctx.db.get("ttSocialBoosts", id) : null; if (b?.status === "on" && ["tap", "seen"].includes(r.params.what)) await ctx.db.patch("ttSocialBoosts", b._id, r.params.what === "tap" ? { taps: b.taps + 1 } : { shown: b.shown + 1 }); if (b && ["tap", "seen"].includes(r.params.what)) await noteAd(ctx, r.me, `boost:${b._id}`, r.params.what as "tap", b.topic); return S.OK; }),
  "GET /feed/ads": read("admin", async (ctx, r) => { const who = S.people(ctx), out = []; for (const status of ["asked", "on", "off"]) for (const b of await ctx.db.query("ttSocialBoosts").withIndex("by_status", (q) => q.eq("status", status)).order("desc").take(status === "off" ? 20 : 100)) { const o = await boostOut(ctx, b, r.me, who); out.push({ ...(o ?? { id: b._id, title: "Removed", status, shown: b.shown, taps: b.taps, days: b.days, image: null, to: null }), over: status === "on" && !onAir(b), asked_by: (await who(b.byId)).name }); } return { items: out }; }),
  "POST /feed/ads/:id": write("admin", async (ctx, r) => { const { on } = r.body(S.ON), b = await boostOf(ctx, r.params.id), was = b.status; await ctx.db.patch("ttSocialBoosts", b._id, on ? { status: "on", endsAt: until(b.days) } : { status: "off" }); if (was === "asked") await S.notify(ctx, [b.byId], on ? "Your advert is on" : "Your advert was not accepted", b.title ?? "Open the advert manager to see it", "/social/ads"); return S.OK; }),
  "GET /feed/home": read("guest", async (ctx, r) => build(ctx, r.me, r.query(Q))),
  /** "Why am I seeing this?" for one card: only what was really used to choose it. */
  "GET /feed/why": read("guest", async (ctx, r) => {
    const q = r.query(z.object({ t: z.enum(["post", "item", "event", "video", "live", "tv", "job", "trip", "run", "boost"]), id: z.string().min(5).max(64) })), gone = () => fail(404, "This is gone", "NOT_FOUND");
    if (q.t === "run" || q.t === "boost") {
      const me = await viewer(ctx, r.me);
      if (q.t === "boost") { const b = await boostOf(ctx, q.id); return { ad: true, title: b.title ?? null, reasons: whyAd({ topic: b.topic, county: b.area, place: "the Jamii feed" }, me, r.me), personal: me.personal }; }
      const id = ctx.db.normalizeId("ttAdRuns", q.id), x = id && (await ctx.db.get("ttAdRuns", id)), a = x && (await ctx.db.get("ttAdverts", x.advertId)); if (!x || !a) throw gone();
      return { ad: true, title: a.title, reasons: whyAd({ topic: a.topic, county: a.county, place: PLACES.find((p) => p[0] === x.place)?.[1] ?? "Jamii" }, me, r.me), personal: me.personal };
    }
    const a = await collect(ctx, r.me, 1, new Set()), c = a.out.find((x) => x.type === q.t && x.id === q.id), reasons: string[] = []; if (!c) return { ad: false, title: null, reasons: ["It is open for everybody on Jamii."], personal: true };
    if (c.follow) reasons.push("You follow who posted it."); if (!c.follow && c.why) reasons.push(`${c.why}.`); else if (!c.follow && c.known) reasons.push("It is like things you opened, liked or saved before.");
    if (c.heat > 0.25) reasons.push("Many people look at it now."); if (hours(c.at) < 48) reasons.push("It is new.");
    if (!c.known) reasons.push(r.me ? "It is something new for you. Some of these come on purpose, so you do not see the same all the time." : "You are not signed in, so everybody sees about the same.");
    return { ad: false, title: null, reasons, personal: true };
  }),
  // ---------------- the owner's feed manager ----------------
  "GET /feed/plan": read("admin", async (ctx) => { const p = await planOf(ctx); return { social: p.social, smart: p.smart, at: p.at, fixed: FIXED, chapters: p.chapters.map((c) => ({ id: c.id, name: c.name, say: c.say, on: c.on, cards: c.cards })) }; }),
  "PUT /feed/plan": write("admin", async (ctx, r) => { const b = r.body(planBody); if (!b.chapters.some((c) => c.on)) throw fail(400, "Keep at least one chapter on", "EMPTY"); const old = await ctx.db.query("ttSocialFeedPlan").first(), row = { data: JSON.stringify(b), at: nowIso(), byId: r.userId }; if (old) await ctx.db.patch("ttSocialFeedPlan", old._id, row); else await ctx.db.insert("ttSocialFeedPlan", row); return S.OK; }),
  "DELETE /feed/plan": write("admin", async (ctx) => { for (const x of await ctx.db.query("ttSocialFeedPlan").take(5)) await ctx.db.delete("ttSocialFeedPlan", x._id); return S.OK; }),
  // beside the feed on a computer
  "GET /feed/side": read("guest", async (ctx, r) => { const a = await collect(ctx, r.me, Math.floor(Date.now() / 36e5), new Set()), ev: Row[] = []; for (const e of [...a.events].sort((x, y) => talk(y) - talk(x)).slice(0, 4)) ev.push(await eventOut(ctx, e, a.who)); return { trending: await trending(a, 6), pages: S.rank(a.pages.filter((s) => !a.shops.has(s._id) && (s.ownerId !== a.me || s.isDemo)), a.t, (s) => [`shop:${s._id}`, L.catKey(s.category)], (s) => S.pop(s.followers, 2000) + chance(Math.floor(Date.now() / 864e5), s._id)).slice(0, 6).map((s) => pageOut(s, false)), events: ev }; }),
  "GET /feed/people": read("user", async (ctx, r) => { const who = S.people(ctx), fol = await S.followsOf(ctx, r.userId), items: Row[] = []; for (const p of await publicPeople(ctx, 60)) { if (p.userId === r.userId || fol.has(`u:${p.userId}`) || items.length >= 12) continue; const u = await who(p.userId); items.push({ id: p.userId, name: u.name, headline: u.headline, photo_url: u.photo, verified: u.verified }); } return { items }; }),
  // What the person stopped at, passed quickly or asked not to see. It changes their own feed only.
  "POST /feed/notes": write("user", async (ctx, r) => {
    const { list } = r.body(z.object({ list: z.array(z.object({ t: z.enum(["post", "item", "event", "video", "tv"]), id: z.string().min(5).max(64), a: z.enum(["stay", "skip", "hide", "open"]) })).max(25) })), by: Record<string, Array<string | null | undefined | false>> = {};
    for (const x of list) {
      const put = (k: Array<string | null | undefined | false>) => { (by[x.a] ??= []).push(...k); };
      if (x.t === "post") { const id = ctx.db.normalizeId("ttSocialPosts", x.id), p = id && (await ctx.db.get("ttSocialPosts", id)); if (p) put(postTopics(p)); }
      else if (x.t === "item") { const id = ctx.db.normalizeId("ttMarketItems", x.id), p = id && (await ctx.db.get("ttMarketItems", id)); if (p) put([`shop:${p.shopId}`, "kind:market", L.catKey(p.category)]); }
      else if (x.t === "event") { const id = ctx.db.normalizeId("ttEventsEvents", x.id), p = id && (await ctx.db.get("ttEventsEvents", id)); if (p) put(eventTopics(p)); }
      else if (x.t === "video") { const id = ctx.db.normalizeId("ttSocialVideos", x.id), p = id && (await ctx.db.get("ttSocialVideos", id)); if (p) put(L.topicsOf.video(p)); }
      else { const id = ctx.db.normalizeId("ttSocialChannels", x.id), p = id && (await ctx.db.get("ttSocialChannels", id)); if (p) put(L.topicsOf.channel(p)); }
    }
    for (const [a, topics] of Object.entries(by)) await S.learn(ctx, r.userId, a, topics);
    return S.OK;
  }),
};
export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });