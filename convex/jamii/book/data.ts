/**
 * Bookings: one place for hotels, tours, tables, cars, classes, halls, viewings and new products (/bookings).
 * Trips, events and professionals keep their own booking; their cards are shown here too.
 * Money: the client pays from the Jamii Wallet with the PIN, it waits in ESCROW, and the business gets it after the service.
 * Examples (demo) can be booked to see how it works: no money moves and nobody is told.
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, kes, toCents } from "../kit";
import { randomCode } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { cutOf, jamiiWallet, payPart, payer, putAside } from "../core/house";
import type { Aside } from "../core/house";
import { admins, notify } from "../market/engine";
import { MEDIA, nameOf } from "../social/core";
import { categoryByKey } from "../business/catalog";
import { COUNTIES } from "../business/papers";
import { demoState } from "../social/seedData";
import { spell, wordsOf } from "../social/spell";
import { CATS, MINE, PRO_CAT, catOf, subName } from "./cats";
import type { Mode } from "./cats";
import { START, cancelCost, ruleLines, ruleOf, rulesNow } from "./rules";
import { DAY, MIN, dayOf, freeFor, openNow, span, weekday, zero } from "./times";
import { sayings } from "./demo";

type Item = Doc<"ttBookItems">; type Book = Doc<"ttBookings">; type Shop = Doc<"ttMerchants">; type Option = Item["options"][number];
const ID = z.string().min(2).max(64), txt = (n: number) => z.string().trim().max(n), day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the day"), hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose the time");
const GONE = ["cancelled", "refunded", "noshow"], modeOf = (cat: string): Mode => catOf(cat)?.mode ?? "slot";
const open = (m: Shop | null, demo?: boolean): m is Shop => m?.status === "active" && (m.verified || !!demo);
/** The badge already says it is an example. */
const plain = (m: Shop) => (m.isDemo ? m.name.replace(/ \(demo\)$/, "") : m.name);
const staffOf = async (ctx: QueryCtx, m: Id<"ttMerchants">) => (await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", m)).take(200)).filter((x) => x.status === "active" && ["owner", "manager"].includes(x.role)).map((x) => x.userId).slice(0, 10);
const shops = (ctx: QueryCtx) => { const kept = new Map<string, Promise<Shop | null>>(); return (id: Id<"ttMerchants">) => { let p = kept.get(id); if (!p) { p = ctx.db.get("ttMerchants", id); kept.set(id, p); } return p; }; };
const itemOf = async (ctx: QueryCtx, id: string) => { const k = ctx.db.normalizeId("ttBookItems", id), i = k ? await ctx.db.get("ttBookItems", k) : null, m = i ? await ctx.db.get("ttMerchants", i.merchantId) : null; if (!i || !m) throw fail(404, "This is not here any more", "NOT_FOUND"); return { i, m }; };
const bookingOf = async (ctx: QueryCtx, id: string) => { const k = ctx.db.normalizeId("ttBookings", id), b = k ? await ctx.db.get("ttBookings", k) : null; if (!b) throw fail(404, "Booking not found", "NOT_FOUND"); return b; };
const myBooking = async (ctx: QueryCtx, r: Ask) => { const b = await bookingOf(ctx, r.params.id); if (b.userId !== r.userId) throw fail(404, "Booking not found", "NOT_FOUND"); return b; };
const deskBooking = async (ctx: QueryCtx, r: Ask) => { const b = await bookingOf(ctx, r.params.id); if (b.merchantId !== r.m._id) throw fail(404, "Booking not found", "NOT_FOUND"); return b; };
const taken = async (ctx: QueryCtx, i: Item) => (await ctx.db.query("ttBookings").withIndex("by_itemId_and_startsAt", (q) => (modeOf(i.cat) === "reserve" ? q.eq("itemId", i._id) : q.eq("itemId", i._id).gte("startsAt", Date.now() - 62 * DAY))).take(3000)).filter((b) => !GONE.includes(b.status) && !(b.status === "paid" && b.endsAt < Date.now() && modeOf(i.cat) !== "reserve"));

// ---------------- cards ----------------
export type Card = { key: string; id: string | null; cat: string; sub: string; title: string; by: string; by_id: string | null; county: string | null; area: string | null; images: string[]; video: string | null; from: number | null; unit: string; stars: number | null; reviews: number; when: string | null; to: string; example: boolean; verified: boolean; offer: string | null; facts: string[]; more: Record<string, string>; saved: boolean; lat: number | null; lng: number | null; km: number | null; open: boolean | null; at: number };
const km = (a: { lat?: number; lng?: number }, lat?: number | null, lng?: number | null) => { if (a.lat == null || a.lng == null || lat == null || lng == null) return null; const R = Math.PI / 180, x = Math.sin(((lat - a.lat) * R) / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(lat * R) * Math.sin(((lng - a.lng) * R) / 2) ** 2; return Math.round(127420 * Math.asin(Math.sqrt(x))) / 10; };
type At = { lat?: number; lng?: number };
const star = (sum: number, n: number) => (n ? Math.round((sum / n) * 10) / 10 : null);
function card(i: Item, m: Shop, at: At, saved: Set<string>): Card {
  return { key: `i:${i._id}`, id: i._id, cat: i.cat, sub: i.sub, title: i.title, by: plain(m), by_id: m._id, county: i.county ?? null, area: i.area ?? null, images: i.images.slice(0, 5), video: i.video ?? null, from: modeOf(i.cat) === "view" ? null : kes(i.fromCents), unit: catOf(i.cat)?.unit ?? "", stars: star(i.stars, i.reviews), reviews: i.reviews, when: i.arrives ?? null, to: `/bookings/i/${i._id}`, example: !!i.demo, verified: m.verified && !m.isDemo, offer: i.offer ?? null, facts: i.facts.slice(0, 4), more: i.more, saved: saved.has(i._id), lat: i.lat ?? null, lng: i.lng ?? null, km: km(at, i.lat, i.lng), open: i.hours.length && ["slot", "view"].includes(modeOf(i.cat)) ? openNow(i.hours, Date.now()) : null, at: i._creationTime };
}
const blank = { video: null, offer: null, more: {}, saved: false, open: null, id: null, facts: [] as string[], reviews: 0, stars: null };
const savedOf = async (ctx: QueryCtx, me?: Id<"ttUsers">) => new Set<string>(me ? (await ctx.db.query("ttBookSaves").withIndex("by_userId_and_itemId", (q) => q.eq("userId", me)).take(500)).map((s) => s.itemId) : []);
async function proCards(ctx: QueryCtx, cat: string | null, at: At, shop: ReturnType<typeof shops>, max = 400): Promise<Card[]> {
  const out: Card[] = [];
  for (const p of await ctx.db.query("ttPros").withIndex("by_on", (q) => q.eq("on", true)).order("desc").take(max)) {
    const m = await shop(p.merchantId), c = PRO_CAT[m?.bizCategory ?? ""] ?? "pro"; if (!open(m, p.demo) || (cat && c !== cat)) continue;
    const ss = (await ctx.db.query("ttProServices").withIndex("by_proId", (q) => q.eq("proId", p._id)).take(20)).filter((s) => s.on); if (!ss.length) continue;
    const kind = categoryByKey(m.bizCategory ?? "other");
    out.push({ ...blank, key: `p:${p._id}`, cat: c, sub: p.sub ?? "", title: plain(m), by: p.title, by_id: m._id, county: p.county ?? m.county ?? null, area: m.location ?? null, images: [p.photo ?? m.logo ?? ""].filter(Boolean), from: kes(Math.min(...ss.map((s) => s.cents))), unit: catOf(c)?.unit || "a visit", stars: star(p.stars ?? 0, p.reviews ?? 0), reviews: p.reviews ?? 0, when: null, to: `/pros/${p._id}`, example: !!p.demo, verified: m.verified && !m.isDemo, facts: [kind.subs.find((s) => s.key === m.bizSub)?.label ?? "", ss.some((s) => ["video", "voice"].includes(s.how)) ? "Video or phone" : "", ss.some((s) => s.how === "visit") ? "Comes to you" : "", p.languages ?? ""].filter(Boolean).slice(0, 3), lat: m.lat ?? null, lng: m.lng ?? null, km: km(at, m.lat, m.lng), open: openNow(p.hours, Date.now()), at: p._creationTime });
  }
  return out;
}
async function tripCards(ctx: QueryCtx, max: number, shop: ReturnType<typeof shops>): Promise<Card[]> {
  const out: Card[] = [], seen = new Set<string>();
  for (const t of await ctx.db.query("ttTravelTrips").withIndex("by_departsAt", (q) => q.gt("departsAt", new Date(Date.now() + 30 * MIN).toISOString())).take(max * 4)) {
    const k = `${t.operatorId}:${t.fromKey}:${t.toKey}`; if (t.status !== "scheduled" || seen.has(k)) continue; seen.add(k);
    const o = await ctx.db.get("ttTravelOperators", t.operatorId), m = o && (await shop(o.merchantId)); if (!o || m?.status !== "active") continue;
    out.push({ ...blank, key: `t:${t._id}`, cat: "travel", sub: o.kind, title: `${t.from} to ${t.to}`, by: o.name.replace(/ \(demo\)$/, ""), by_id: null, county: COUNTIES.find((c) => t.from.startsWith(c)) ?? null, area: t.from, images: m.logo ? [m.logo] : [], from: kes(t.cents), unit: "a seat", when: t.departsAt, to: `/getgo/trip/${t._id}`, example: !!m.isDemo, verified: m.verified && !m.isDemo, stars: o.rating ? Math.round(o.rating * 10) / 10 : null, reviews: 0, lat: null, lng: null, km: null, at: t._creationTime });
    if (out.length >= max) break;
  }
  return out;
}
async function eventCards(ctx: QueryCtx, max: number): Promise<Card[]> {
  const now = new Date().toISOString();
  return (await ctx.db.query("ttEventsEvents").withIndex("by_overAt", (q) => q.gt("overAt", now)).take(max)).filter((e) => e.status === "active").map((e): Card => ({ ...blank, key: `e:${e._id}`, cat: "event", sub: e.category, title: e.title, by: e.host ?? "Jamii Events", by_id: null, county: COUNTIES.find((c) => e.venue?.includes(c)) ?? null, area: e.venue ?? null, images: e.coverUrl ? [e.coverUrl] : [], from: kes(e.cents), unit: e.cents ? "a ticket" : "", when: e.startsAt, to: `/events/${e._id}`, example: !!e.isDemo, verified: false, lat: null, lng: null, km: null, at: e._creationTime }));
}
async function itemCards(ctx: QueryCtx, cat: string, max: number, at: At, saved: Set<string>, shop: ReturnType<typeof shops>) {
  const out: Card[] = []; for (const i of await ctx.db.query("ttBookItems").withIndex("by_on_and_cat", (q) => q.eq("on", true).eq("cat", cat)).order("desc").take(max)) { const m = await shop(i.merchantId); if (open(m, i.demo)) out.push(card(i, m, at, saved)); } return out;
}
async function cardsFor(ctx: QueryCtx, cat: string, max: number, at: At, saved: Set<string>, shop: ReturnType<typeof shops>) {
  if (cat === "travel") return await tripCards(ctx, max, shop);
  if (cat === "event") return await eventCards(ctx, max);
  const own = catOf(cat)?.mode === "link" ? [] : await itemCards(ctx, cat, max, at, saved, shop);
  return Object.values(PRO_CAT).includes(cat) ? [...own, ...(await proCards(ctx, cat, at, shop))].slice(0, max) : own;
}
/** Every word people may type, for the spelling help. */
const KNOWN = new Map([...CATS.flatMap((c) => wordsOf(`${c.label} ${c.words} ${c.find} ${c.subs.map((s) => s[1]).join(" ")} ${c.facts.join(" ")}`)), ...COUNTIES.flatMap((c) => wordsOf(c)), ...wordsOf("Diani Malindi Watamu Naivasha Nanyuki Westlands Karen Kilimani Thika Ruiru Nyali Rongai Juja")].map((w) => [w, 1] as const));
const place = z.object({ lat: z.coerce.number().min(-90).max(90).optional(), lng: z.coerce.number().min(-180).max(180).optional() });

// ---------------- the price of a choice ----------------
const choice = z.object({ option: z.string().min(1).max(20), day: day.optional(), at: z.coerce.number().int().optional(), n: z.coerce.number().int().min(1).max(60).default(1), people: z.coerce.number().int().min(1).max(500).default(1), qty: z.coerce.number().int().min(1).max(20).default(1) });
export type Choice = z.output<typeof choice>;
export function priceOf(i: Item, c: Choice, list: Awaited<ReturnType<typeof taken>>, now: number) {
  const mode = modeOf(i.cat), o = i.options.find((x) => x.id === c.option && x.on); if (!o) throw fail(404, "This choice is not open now", "NOT_FOUND");
  const free = freeFor(mode, i, o, list, now), full = () => fail(400, "Somebody just took that. Choose another day or time.", "TAKEN"), hall = (n: number) => { if (c.people > n) throw fail(400, `This is for up to ${n} ${n === 1 ? "person" : "people"}`, "TOO_MANY_PEOPLE"); };
  if (mode === "reserve") { const d = free[0]; if (!d || (d.left ?? 0) < c.qty) throw full(); const cents = o.cents * c.qty; return { o, mode, startsAt: zero(d.day) + 9 * 60 * MIN, endsAt: zero(d.day) + 30 * DAY, qty: c.qty, people: 1, cents, nowCents: Math.round((cents * (i.deposit ?? 100)) / 100), line: `${c.qty} × ${formatKes(o.cents)}` }; }
  if (mode === "night" || mode === "day") {
    if (!c.day) throw fail(400, "Choose the day", "VALIDATION"); const qty = mode === "night" ? c.qty : 1; hall(o.people * qty);
    for (let k = 0; k < c.n; k++) { const d = dayOf(zero(c.day) + k * DAY), f = free.find((x) => x.day === d); if (!f || (f.left ?? 0) < qty) throw full(); }
    return { o, mode, ...span(mode, c.day, c.n), qty, people: c.people, cents: o.cents * c.n * qty, nowCents: o.cents * c.n * qty, line: `${c.n} ${mode === "night" ? (c.n === 1 ? "night" : "nights") : c.n === 1 ? "day" : "days"}${qty > 1 ? ` × ${qty}` : ""} × ${formatKes(o.cents)}` };
  }
  const t = free.flatMap((d) => d.times ?? []).find((x) => x.at === c.at); if (!t || !c.at) throw full(); const len = (o.minutes ?? 60) * MIN;
  if (mode === "session") { if (t.left < c.people) throw fail(400, t.left ? `Only ${t.left} ${t.left === 1 ? "place is" : "places are"} left` : "This one is full", "TAKEN"); return { o, mode, startsAt: c.at, endsAt: c.at + len, qty: 1, people: c.people, cents: o.cents * c.people, nowCents: o.cents * c.people, line: `${c.people} × ${formatKes(o.cents)}` }; }
  hall(o.people); const n = i.cat === "sport" ? c.n : 1; for (let k = 1; k < n; k++) if (!free.some((d) => d.times?.some((x) => x.at === c.at! + k * len))) throw fail(400, "Not free for that long. Choose fewer hours.", "TAKEN");
  const cents = mode === "view" ? 0 : o.cents * n; return { o, mode, startsAt: c.at, endsAt: c.at + n * len, qty: 1, people: c.people, cents, nowCents: cents, line: n > 1 ? `${n} × ${formatKes(o.cents)}` : o.name };
}

// ---------------- money ----------------
/** What is held goes to the business (Jamii keeps its share), all or a part; the rest goes back. Decided once. `fee` is a cancelling fee in percent. */
async function settle(ctx: MutationCtx, b: Book, how: "pay" | "back" | "fee", status: string, pct = 0) {
  if (["paid", "refunded", "cancelled", "noshow"].includes(b.status)) return 0;
  const r = await rulesNow(ctx), m = await ctx.db.get("ttMerchants", b.merchantId), holds = [[b.hold, "a"], [b.rest, "b"]] as Array<[Aside | undefined, string]>; let fee = 0;
  const amount = (n: string) => (n === "a" ? b.paid - (b.restCents ?? 0) : (b.restCents ?? 0));
  for (const [h, n] of holds) {
    if (!h) continue; const all = amount(n), take = how === "pay" ? all : how === "fee" ? cutOf(all, pct) : 0; fee += how === "fee" ? take : 0;
    if (take > 0) {
      const house = how === "fee" && r.feeTo === "jamii", cut = house ? take : cutOf(take, r.share);
      if (!house) { if (!m?.waasAccount) throw fail(400, "This business has no open wallet", "NO_WALLET"); await payPart(ctx, h, { part: `biz${n}`, to: m.waasAccount, cents: take - cut, title: how === "fee" ? `Cancelling fee: ${b.title}` : `Booking: ${b.title}`, kind: "release" }); }
      await payPart(ctx, h, { part: `jamii${n}`, to: await jamiiWallet(ctx), cents: cut, title: house ? "Cancelling fee of a booking" : "Jamii share of a booking", kind: "fee" });
    }
    await payPart(ctx, h, { part: `back${n}`, to: h.account, cents: all - take, title: `Money back: ${b.title}`, kind: "refund" });
  }
  await ctx.db.patch("ttBookings", b._id, { status, autoAt: undefined, ...(fee ? { feeCents: fee } : {}) }); return fee;
}
const PAGE = "/bookings/mine", DESK = "/merchant/bookings?tab=day";
const tell = async (ctx: MutationCtx, b: Pick<Book, "demo">, ids: Array<Id<"ttUsers">>, title: string, body: string | undefined, link: string) => { if (!b.demo) await notify(ctx, ids, title, body, link); };

// ---------------- one booking, for the client or for the business ----------------
async function out(ctx: QueryCtx, b: Book, side: "client" | "business") {
  const now = Date.now(), i = await ctx.db.get("ttBookItems", b.itemId), m = await ctx.db.get("ttMerchants", b.merchantId), u = side === "business" ? await ctx.db.get("ttUsers", b.userId) : null, live = b.status === "booked", c = b.cents ? cancelCost(b.rule, b._creationTime, b.startsAt, now) : { ok: now < b.startsAt, pct: 0 };
  const seen = await ctx.db.query("ttBookReviews").withIndex("by_booking", (q) => q.eq("booking", b._id)).first();
  return {
    id: b._id, kind: "book", item_id: b.itemId, cat: b.cat, mode: modeOf(b.cat), title: b.title, option: b.option, business: m ? plain(m) : "", business_id: b.merchantId, slug: m?.slug ?? null, image: i?.images[0] ?? null, area: [i?.area, i?.county].filter(Boolean).join(", ") || null, lat: i?.lat ?? null, lng: i?.lng ?? null,
    client: u ? nameOf(u) : null, client_phone: u && !b.demo ? u.phone : null, starts_at: b.startsAt, ends_at: b.endsAt, qty: b.qty, people: b.people, price: kes(b.cents), paid: kes(b.paid), rest: kes(b.cents - b.paid), ready: !!b.ready, status: b.status, note: b.note ?? null, place: b.place ?? null, why: b.why ?? null, code: b.code, fee: b.feeCents ? kes(b.feeCents) : null, example: !!b.demo,
    can_cancel: live && c.ok, cancel_pct: c.pct, cancel_fee: kes(cutOf(b.paid, c.pct)), rule: b.cents ? ruleLines(b.rule, null, now) : [], can_ok: ["booked", "in", "done"].includes(b.status) && now >= b.startsAt && b.cents > 0, can_problem: ["booked", "in", "done"].includes(b.status) && now >= b.startsAt && b.cents > 0, can_review: ["paid", "done", "in"].includes(b.status) && !seen && side === "client", can_rest: live && !!b.ready && b.cents > b.paid, auto_at: b.autoAt ?? null,
  };
}
const reviewsOf = async (ctx: QueryCtx, target: string, n = 30) => { const items = []; for (const r of await ctx.db.query("ttBookReviews").withIndex("by_target", (q) => q.eq("target", target)).order("desc").take(n)) if (!r.hidden) items.push({ id: r._id, name: nameOf(await ctx.db.get("ttUsers", r.userId)), stars: r.stars, text: r.text, reply: r.reply ?? null, at: r._creationTime, example: false }); return items; };
export async function addReview(ctx: MutationCtx, a: { target: string; merchantId: Id<"ttMerchants">; userId: Id<"ttUsers">; booking: string; stars: number; text: string }) {
  if (await ctx.db.query("ttBookReviews").withIndex("by_booking", (q) => q.eq("booking", a.booking)).first()) throw fail(400, "You already wrote a review", "ALREADY");
  await ctx.db.insert("ttBookReviews", { ...a, hidden: false });
}
const words = (i: { title: string; cat: string; sub: string; county?: string; area?: string; facts: string[]; about?: string }, by: string) => { const c = catOf(i.cat); return [i.title, by, c?.label, c?.words, subName(i.cat, i.sub), i.county, i.area, i.facts.join(" "), i.about?.slice(0, 200)].filter(Boolean).join(" ").toLowerCase(); };
export { words as wordsFor };

const optionIn = z.object({ id: z.string().max(20).optional(), name: txt(80).min(2), about: txt(200).optional(), price: z.number().min(0).max(5_000_000), qty: z.number().int().min(1).max(5000), people: z.number().int().min(1).max(5000).default(1), minutes: z.number().int().min(10).max(60 * 24 * 14).optional(), days: z.array(z.number().int().min(0).max(6)).max(7).optional(), time: hhmm.optional(), on: z.boolean().default(true) });
const itemIn = z.object({
  id: ID.optional(), cat: z.enum(MINE.map((c) => c.key) as [string, ...string[]]), sub: z.string().max(20), title: txt(90).min(3), about: txt(3000).optional(), county: z.string().max(40).optional(), area: txt(120).optional(), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), images: z.array(MEDIA).min(1, "Add at least one photo").max(12), video: MEDIA.or(z.literal("")).optional(),
  facts: z.array(txt(40)).max(16).default([]), house: txt(1500).optional(), more: z.record(txt(20), txt(40)).default({}), offer: txt(40).optional(), hours: z.array(z.object({ day: z.number().int().min(0).max(6), from: hhmm, to: hhmm })).max(21).default([]), ahead: z.number().int().min(1).max(180).default(60), closed: z.array(day).max(200).default([]),
  options: z.array(optionIn).max(40).default([]), deposit: z.number().int().min(1).max(100).optional(), arrives: day.optional(), on: z.boolean(),
});

export const handlers: Handlers = {
  // ---------------- look around ----------------
  "GET /book/home": read("guest", async (ctx, r) => {
    const at = r.query(place), saved = await savedOf(ctx, r.me), shop = shops(ctx), rows: Record<string, Card[]> = {};
    for (const c of CATS) rows[c.key] = await cardsFor(ctx, c.key, c.mode === "link" && c.key !== "travel" ? 30 : 14, at, saved, shop);
    const all = Object.values(rows).flat(), good = (l: Card[]) => [...l].sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0) || b.reviews - a.reviews), mixed = (n: number, f: (c: Card) => boolean, keys = CATS.map((c) => c.key)) => { const l = keys.map((k) => good(rows[k]).filter(f)), o: Card[] = []; for (let i = 0; o.length < n && i < 14; i++) for (const x of l) if (x[i] && o.length < n) o.push(x[i]); return o; };
    const mine = r.me ? (await ctx.db.query("ttBookings").withIndex("by_userId_and_startsAt", (q) => q.eq("userId", r.userId).gt("startsAt", Date.now() - DAY)).take(10)).find((b) => ["booked", "in"].includes(b.status) && b.endsAt > Date.now()) : null;
    return {
      top: mixed(6, (c) => c.images.length > 0, ["tour", "stay", "hall", "table", "car"]), offers: all.filter((c) => c.offer).slice(0, 12),
      near: at.lat != null ? all.filter((c) => c.km !== null).sort((a, b) => a.km! - b.km!).slice(0, 12) : [], open: all.filter((c) => c.open).slice(0, 14), videos: [...all.filter((c) => c.video), ...mixed(8, (c) => c.images.length > 2, ["tour", "stay", "car", "sport"])].slice(0, 8),
      soon: [...rows.soon.slice(0, 6), ...rows.event.filter((e) => e.when && Date.parse(e.when) > Date.now() + 3 * DAY).slice(0, 5), ...rows.home.filter((h) => h.sub === "plan").slice(0, 3)], rows: Object.fromEntries(Object.entries(rows).map(([k, l]) => [k, l.slice(0, 10)])), next: mine ? await out(ctx, mine, "client") : null,
    };
  }),
  "GET /book/list": read("guest", async (ctx, r) => {
    const f = r.query(place.extend({ cat: z.string().max(12).optional(), sub: z.string().max(20).optional(), q: txt(60).optional(), exact: z.string().optional(), county: z.string().max(40).optional(), date: day.optional(), people: z.coerce.number().int().min(1).max(5000).optional(), min: z.coerce.number().min(0).optional(), max: z.coerce.number().min(0).optional(), sort: z.enum(["top", "new", "near", "low", "high", "popular"]).default("top"), facts: z.string().max(200).optional(), open: z.string().optional(), verified: z.string().optional(), offer: z.string().optional(), stars: z.coerce.number().optional(), from: z.coerce.number().int().min(0).default(0) }));
    const at = f.lat != null && f.lng != null ? { lat: f.lat, lng: f.lng } : {}, saved = await savedOf(ctx, r.me), shop = shops(ctx), meant = f.q && !f.exact ? spell(f.q, KNOWN) : null, q = (meant ?? f.q ?? "").toLowerCase(), ws = wordsOf(q), cats = f.cat ? [f.cat] : CATS.map((c) => c.key); let list: Card[] = [];
    if (f.cat && !catOf(f.cat)) throw fail(404, "This category is not here", "NOT_FOUND");
    if (ws.length) {
      const hits = await ctx.db.query("ttBookItems").withSearchIndex("by_words", (x) => { const s = x.search("words", q).eq("on", true); return f.cat ? s.eq("cat", f.cat) : s; }).take(300), every = (t: string) => ws.every((w) => t.includes(w)), best = hits.filter((i) => every(i.words));
      for (const i of best.length ? best : hits.slice(0, 40)) { const m = await shop(i.merchantId); if (open(m, i.demo)) list.push(card(i, m, at, saved)); }
      const linked: Card[] = []; for (const c of cats) if (catOf(c)?.mode === "link") linked.push(...(await cardsFor(ctx, c, 120, at, saved, shop))); else if (Object.values(PRO_CAT).includes(c)) linked.push(...(await proCards(ctx, c, at, shop)));
      list.push(...linked.filter((c) => { const k = catOf(c.cat); return every(`${c.title} ${c.by} ${k?.label} ${k?.words} ${subName(c.cat, c.sub)} ${c.county} ${c.area} ${c.facts.join(" ")}`.toLowerCase()); }));
    } else for (const c of cats) list.push(...(await cardsFor(ctx, c, f.cat ? 400 : 60, at, saved, shop)));
    const want = f.facts ? f.facts.split("|").filter(Boolean) : [], full = new Map<string, Item>();
    list = list.filter((c) => (!f.sub || c.sub === f.sub) && (!f.county || c.county === f.county) && (f.min == null || (c.from ?? 0) >= f.min) && (f.max == null || (c.from ?? 0) <= f.max) && (!f.open || c.open) && (!f.verified || c.verified) && (!f.offer || c.offer) && (!f.stars || (c.stars ?? 0) >= f.stars) && (!f.date || !c.when || c.cat === "soon" || dayOf(Date.parse(c.when)) === f.date));
    if (want.length || f.date || f.people) {
      const keep: Card[] = [];
      for (const c of list) {
        const k = c.id ? ctx.db.normalizeId("ttBookItems", c.id) : null, i = k ? await ctx.db.get("ttBookItems", k) : null; if (!i) { if (!want.length) keep.push(c); continue; } full.set(c.key, i);
        if (!want.every((w) => i.facts.includes(w)) || (f.people && modeOf(i.cat) !== "reserve" && !i.options.some((o) => (modeOf(i.cat) === "session" ? o.qty : o.people * (modeOf(i.cat) === "night" ? o.qty : 1)) >= f.people!))) continue;
        if (f.date && modeOf(i.cat) !== "reserve") { const d = f.date, wd = weekday(d); if (i.closed.includes(d) || (["slot", "view"].includes(modeOf(i.cat)) && !i.hours.some((h) => h.day === wd)) || (modeOf(i.cat) === "session" && !i.options.some((o) => o.days?.includes(wd)))) continue; }
        keep.push(c);
      }
      list = keep;
    }
    const by: Record<string, (a: Card, b: Card) => number> = { top: (a, b) => (b.stars ?? 0) * Math.log2(b.reviews + 2) - (a.stars ?? 0) * Math.log2(a.reviews + 2), new: (a, b) => b.at - a.at, near: (a, b) => (a.km ?? 1e9) - (b.km ?? 1e9), low: (a, b) => (a.from ?? 0) - (b.from ?? 0), high: (a, b) => (b.from ?? 0) - (a.from ?? 0), popular: (a, b) => b.reviews - a.reviews };
    if (f.sort === "top" && f.cat && ["travel", "event", "soon"].includes(f.cat)) list.sort((a, b) => (a.when ?? "").localeCompare(b.when ?? "")); else if (!(ws.length && f.sort === "top")) list.sort(by[f.sort]);
    const counts: Record<string, number> = {}; if (!f.cat) for (const c of list) counts[c.cat] = (counts[c.cat] ?? 0) + 1;
    return { items: list.slice(f.from, f.from + 24), total: list.length, next: f.from + 24 < list.length ? f.from + 24 : null, meant, counts };
  }),
  "GET /book/item/:id": read("guest", async (ctx, r) => {
    const { i, m } = await itemOf(ctx, r.params.id), mine = !!r.me && (await staffOf(ctx, m._id)).includes(r.me); if (!mine && !r.isAdmin && (!i.on || !open(m, i.demo))) throw fail(404, "This is closed for now", "NOT_FOUND");
    const rules = await rulesNow(ctx), saved = await savedOf(ctx, r.me), shop = shops(ctx), more = (await itemCards(ctx, i.cat, 40, { lat: i.lat, lng: i.lng }, saved, shop)).filter((c) => c.id !== i._id).sort((a, b) => Number(b.sub === i.sub) - Number(a.sub === i.sub) || (a.km ?? 1e9) - (b.km ?? 1e9)).slice(0, 8), real = await reviewsOf(ctx, `item:${i._id}`);
    return { ...card(i, m, {}, saved), images: i.images, about: i.about ?? null, facts: i.facts, house: i.house ?? null, more: i.more, hours: i.hours, mode: modeOf(i.cat), sub_name: subName(i.cat, i.sub), arrives: i.arrives ?? null, deposit: i.deposit ?? null, booked: i.booked, mine, live: i.on && open(m, i.demo), slug: m.slug ?? null, owner_id: i.demo ? null : m.ownerId, about_business: m.category ?? null,
      options: i.options.filter((o) => o.on).map((o) => ({ id: o.id, name: o.name, about: o.about ?? null, price: kes(o.cents), qty: o.qty, people: o.people, minutes: o.minutes ?? null, days: o.days ?? null, time: o.time ?? null })), reviews_list: i.demo && !real.length ? sayings(i.title, i.cat) : real, rule: ruleLines(ruleOf(rules), null, Date.now()), like: more };
  }),
  "GET /book/item/:id/free": read("guest", async (ctx, r) => { const { i } = await itemOf(ctx, r.params.id), { option } = r.query(z.object({ option: z.string().max(20) })), o = i.options.find((x) => x.id === option && x.on); if (!o) throw fail(404, "This choice is not open now", "NOT_FOUND"); return { mode: modeOf(i.cat), days: freeFor(modeOf(i.cat), i, o, await taken(ctx, i), Date.now()) }; }),
  /** The whole price and the rules, before anybody pays. */
  "GET /book/item/:id/quote": read("guest", async (ctx, r) => { const { i, m } = await itemOf(ctx, r.params.id), now = Date.now(), p = priceOf(i, r.query(choice), await taken(ctx, i), now), rules = await rulesNow(ctx); return { total: kes(p.cents), now: kes(p.nowCents), rest: kes(p.cents - p.nowCents), line: p.line, starts_at: p.startsAt, ends_at: p.endsAt, option: p.o.name, business: plain(m), example: !!i.demo, rule: p.cents ? ruleLines(ruleOf(rules), p.startsAt, now) : ["Free to book and free to cancel."], terms: { version: rules.version, text: rules.terms, extra: rules.byCat[i.cat] ?? null, house: i.house ?? null } }; }),
  "GET /book/by/:id": read("guest", async (ctx, r) => {
    const k = ctx.db.normalizeId("ttMerchants", r.params.id), m = k ? await ctx.db.get("ttMerchants", k) : null; if (!m || !open(m, m.isDemo)) throw fail(404, "This business is not here", "NOT_FOUND");
    const saved = await savedOf(ctx, r.me), items = (await ctx.db.query("ttBookItems").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(100)).filter((i) => i.on), reviews = (await ctx.db.query("ttBookReviews").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).order("desc").take(40)).filter((x) => !x.hidden), list = [], pro = await ctx.db.query("ttPros").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).unique();
    for (const x of reviews.slice(0, 20)) list.push({ id: x._id, name: nameOf(await ctx.db.get("ttUsers", x.userId)), stars: x.stars, text: x.text, reply: x.reply ?? null, at: x._creationTime, example: false });
    const sum = items.reduce((n, i) => n + i.stars, pro?.stars ?? 0), n = items.reduce((a, i) => a + i.reviews, pro?.reviews ?? 0), shop = await ctx.db.query("ttMarketShops").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).first(), fans = await ctx.db.query("ttBookFollows").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(5000);
    return { id: m._id, name: plain(m), kind: m.category ?? null, logo: m.logo ?? items[0]?.images[0] ?? null, cover: items[0]?.images[1] ?? items[0]?.images[0] ?? null, county: m.county ?? items[0]?.county ?? null, area: m.location ?? null, verified: m.verified && !m.isDemo, example: !!m.isDemo, since: m._creationTime, slug: m.slug ?? null, owner_id: m.isDemo ? null : m.ownerId, stars: star(sum, n), reviews: n, booked: items.reduce((a, i) => a + i.booked, 0), followers: fans.length, following: !!r.me && fans.some((f) => f.userId === r.me), shop_id: shop?.status === "verified" ? shop._id : null, pro_id: pro?.on ? pro._id : null, mine: r.me === m.ownerId, items: items.map((i) => card(i, m, {}, saved)), reviews_list: m.isDemo && !list.length ? sayings(m.name, items[0]?.cat ?? "stay") : list };
  }),
  "POST /book/by/:id/follow": write("user", async (ctx, r) => { const k = ctx.db.normalizeId("ttMerchants", r.params.id), m = k ? await ctx.db.get("ttMerchants", k) : null; if (!m) throw fail(404, "This business is not here", "NOT_FOUND"); const x = await ctx.db.query("ttBookFollows").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", r.userId).eq("merchantId", m._id)).first(); if (x) await ctx.db.delete("ttBookFollows", x._id); else await ctx.db.insert("ttBookFollows", { userId: r.userId, merchantId: m._id }); return { following: !x }; }),
  "POST /book/save/:id": write("user", async (ctx, r) => { const { i } = await itemOf(ctx, r.params.id), x = await ctx.db.query("ttBookSaves").withIndex("by_userId_and_itemId", (q) => q.eq("userId", r.userId).eq("itemId", i._id)).first(); if (x) await ctx.db.delete("ttBookSaves", x._id); else await ctx.db.insert("ttBookSaves", { userId: r.userId, itemId: i._id }); return { saved: !x }; }),
  "GET /book/saved": read("user", async (ctx, r) => { const items = [], saved = await savedOf(ctx, r.userId); for (const s of await ctx.db.query("ttBookSaves").withIndex("by_userId_and_itemId", (q) => q.eq("userId", r.userId)).order("desc").take(200)) { const i = await ctx.db.get("ttBookItems", s.itemId), m = i && (await ctx.db.get("ttMerchants", i.merchantId)); if (i && m && i.on) items.push(card(i, m, {}, saved)); } return { items }; }),

  // ---------------- book ----------------
  /** Only from routes.ts, after the PIN. `cents` is the price the client saw. */
  "POST /book/item/:id/book#": write("user", async (ctx, r) => {
    const { i, m } = await itemOf(ctx, r.params.id), b = r.body(choice.extend({ note: txt(500).optional(), place: txt(160).optional(), agree: z.literal(true, { errorMap: () => ({ message: "Read and agree to the terms first" }) }), version: z.number().int(), cents: z.number().int() })), now = Date.now(), rules = await rulesNow(ctx);
    if (!i.on || !open(m, i.demo)) throw fail(404, "This cannot be booked now", "NOT_FOUND"); if (m.ownerId === r.userId) throw fail(400, "This is your own business", "OWN");
    if (b.version !== rules.version) throw fail(400, "The terms just changed. Read them again.", "TERMS_CHANGED");
    const p = priceOf(i, b, await taken(ctx, i), now); if (p.nowCents !== b.cents) throw fail(400, "The price just changed. Look at it again.", "PRICE_CHANGED"); if (i.cat === "fix" && !b.place) throw fail(400, "Write where they should come", "VALIDATION");
    if ((await ctx.db.query("ttBookings").withIndex("by_userId_and_startsAt", (q) => q.eq("userId", r.userId).gt("startsAt", now)).take(60)).filter((x) => x.status === "booked").length >= 30) throw fail(400, "You have many bookings already", "TOO_MANY");
    const code = randomCode(6), id = await ctx.db.insert("ttBookings", { itemId: i._id, merchantId: m._id, userId: r.userId, cat: i.cat, title: i.title, optionId: p.o.id, option: p.o.name, startsAt: p.startsAt, endsAt: p.endsAt, qty: p.qty, people: p.people, cents: p.cents, status: "booked", note: b.note || undefined, place: b.place || undefined, code, rule: ruleOf(rules), terms: rules.version, paid: p.nowCents, demo: i.demo || undefined });
    if (p.nowCents > 0 && !i.demo) await ctx.db.patch("ttBookings", id, { hold: await putAside(ctx, await payer(ctx, r.user), { ref: `bk:${id}`, cents: p.nowCents, title: `${i.title}, ${m.name}`, kind: "booking" }) });
    await ctx.db.patch("ttBookItems", i._id, { booked: i.booked + 1 });
    await tell(ctx, { demo: i.demo }, await staffOf(ctx, m._id), `New booking: ${i.title}`, `${nameOf(r.user)}, ${p.o.name}${p.nowCents ? `, ${formatKes(p.nowCents)} paid and held` : ""}`, DESK);
    return created({ id, code });
  }),
  /** The rest of a new product, when it is ready. Only from routes.ts, after the PIN. */
  "POST /book/mine/:id/rest#": write("user", async (ctx, r) => { const b = await myBooking(ctx, r), { cents } = r.body(z.object({ cents: z.number().int() })), left = b.cents - b.paid; if (b.status !== "booked" || !b.ready || left <= 0 || b.rest) throw fail(400, "Nothing to pay now", "BAD_STATUS"); if (cents !== left) throw fail(400, "The price just changed. Look at it again.", "PRICE_CHANGED"); await ctx.db.patch("ttBookings", b._id, { paid: b.cents, restCents: left, rest: await putAside(ctx, await payer(ctx, r.user), { ref: `bk:${b._id}:rest`, cents: left, title: `The rest: ${b.title}`, kind: "booking" }) }); await tell(ctx, b, await staffOf(ctx, b.merchantId), `Paid in full: ${b.title}`, nameOf(r.user), DESK); return { ok: true }; }),

  // ---------------- my bookings ----------------
  "GET /book/mine": read("user", async (ctx, r) => {
    const items = []; for (const b of await ctx.db.query("ttBookings").withIndex("by_userId_and_startsAt", (q) => q.eq("userId", r.userId)).order("desc").take(100)) items.push(await out(ctx, b, "client"));
    const other = []; const soon = new Date(Date.now() - 6 * 3600_000).toISOString();
    for (const b of (await ctx.db.query("ttTravelBookings").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(30)).filter((x) => ["paid", "boarded"].includes(x.status))) { const t = await ctx.db.get("ttTravelTrips", b.tripId), o = await ctx.db.get("ttTravelOperators", b.operatorId); if (t && t.departsAt > soon) other.push({ id: b._id, icon: "bus", title: `${t.from} to ${t.to}`, sub: `${o?.name ?? ""}, seat ${b.seats.join(", ")}`, at: Date.parse(t.departsAt), to: `/getgo/ticket/${b.code}` }); }
    for (const e of (await ctx.db.query("ttEventsMembers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(60)).filter((x) => x.status !== "pending_payment")) { const v = await ctx.db.get("ttEventsEvents", e.eventId); if (v && v.overAt > soon) other.push({ id: e._id, icon: "ticket", title: v.title, sub: v.venue ?? "", at: Date.parse(v.startsAt), to: `/events/${v._id}/ticket` }); }
    for (const b of (await ctx.db.query("ttProBookings").withIndex("by_userId_and_startsAt", (q) => q.eq("userId", r.userId).gt("startsAt", Date.now() - 2 * DAY)).take(40)).filter((x) => ["booked", "done"].includes(x.status))) other.push({ id: b._id, icon: "briefcase", title: b.service, sub: (await ctx.db.get("ttMerchants", b.merchantId))?.name ?? "", at: b.startsAt, to: "/pros/bookings" });
    return { items, other: other.sort((a, b) => a.at - b.at) };
  }),
  "POST /book/mine/:id/cancel": write("user", async (ctx, r) => {
    const b = await myBooking(ctx, r), { fee } = r.body(z.object({ fee: z.number().min(0) })), now = Date.now(); if (b.status !== "booked") throw fail(400, "This booking cannot be cancelled now", "BAD_STATUS");
    const c = b.cents ? cancelCost(b.rule, b._creationTime, b.startsAt, now) : { ok: now < b.startsAt, pct: 0 }; if (!c.ok) throw fail(400, now >= b.startsAt ? "It has already started" : `It starts within ${b.rule.lastHours} hours, so it cannot be cancelled. Talk to the business.`, "TOO_LATE");
    if (toCents(fee) !== cutOf(b.paid, c.pct)) throw fail(400, "The cancelling fee just changed. Look at it again.", "FEE_CHANGED");
    if (b.demo) await ctx.db.patch("ttBookings", b._id, { status: "cancelled" }); else await settle(ctx, b, c.pct ? "fee" : "back", "cancelled", c.pct); await tell(ctx, b, await staffOf(ctx, b.merchantId), `Booking cancelled: ${b.title}`, nameOf(r.user), DESK); return { ok: true };
  }),
  "POST /book/mine/:id/ok": write("user", async (ctx, r) => { const b = await myBooking(ctx, r); if (!["booked", "in", "done"].includes(b.status) || Date.now() < b.startsAt) throw fail(400, "Not yet: it has not started", "BAD_STATUS"); await settle(ctx, b, "pay", "paid"); await tell(ctx, b, await staffOf(ctx, b.merchantId), `Paid: ${b.title}`, `${nameOf(r.user)} said it was good.`, DESK); return { ok: true }; }),
  "POST /book/mine/:id/problem": write("user", async (ctx, r) => { const b = await myBooking(ctx, r), { why } = r.body(z.object({ why: txt(500).min(5) })); if (!["booked", "in", "done"].includes(b.status) || Date.now() < b.startsAt) throw fail(400, "You can say this after it starts", "BAD_STATUS"); if (b.demo) throw fail(400, "This is only an example booking", "EXAMPLE"); await ctx.db.patch("ttBookings", b._id, { status: "problem", why, autoAt: undefined }); await tell(ctx, b, await admins(ctx), `Problem with a booking: ${b.title}`, why, "/admin/bookings"); await tell(ctx, b, await staffOf(ctx, b.merchantId), `Problem with a booking: ${b.title}`, why, DESK); return { ok: true }; }),
  "POST /book/mine/:id/review": write("user", async (ctx, r) => { const b = await myBooking(ctx, r), { stars, text } = r.body(z.object({ stars: z.number().int().min(1).max(5), text: txt(600).min(3) })); if (!["paid", "done", "in"].includes(b.status) || b.demo) throw fail(400, "You can write a review after you have been there", "BAD_STATUS"); await addReview(ctx, { target: `item:${b.itemId}`, merchantId: b.merchantId, userId: r.userId, booking: b._id, stars, text }); const i = await ctx.db.get("ttBookItems", b.itemId); if (i) await ctx.db.patch("ttBookItems", i._id, { stars: i.stars + stars, reviews: i.reviews + 1 }); await notify(ctx, await staffOf(ctx, b.merchantId), `${stars} stars for ${b.title}`, text, "/merchant/bookings?tab=reviews"); return { ok: true }; }),

  // ---------------- the business ----------------
  "GET /book/desk": read("staff", async (ctx, r) => {
    const items = await ctx.db.query("ttBookItems").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(200), rules = await rulesNow(ctx), bookings = []; for (const b of await ctx.db.query("ttBookings").withIndex("by_merchantId_and_startsAt", (q) => q.eq("merchantId", r.m._id).gte("startsAt", Date.now() - 45 * DAY)).take(600)) bookings.push(await out(ctx, b, "business"));
    const reviews = []; for (const x of await ctx.db.query("ttBookReviews").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(60)) reviews.push({ id: x._id, name: nameOf(await ctx.db.get("ttUsers", x.userId)), stars: x.stars, text: x.text, reply: x.reply ?? null, at: x._creationTime });
    return { name: r.m.name, id: r.m._id, county: r.m.county ?? null, area: r.m.location ?? null, lat: r.m.lat ?? null, lng: r.m.lng ?? null, live: open(r.m), manager: r.manager, share: rules.share, dep: [rules.depMin, rules.depMax], rule: ruleLines(ruleOf(rules), null, Date.now()), items: items.map(({ options, fromCents, _id, _creationTime, merchantId: _m, words: _w, ...i }) => ({ ...i, id: _id, at: _creationTime, from: kes(fromCents), options: options.map(({ cents, ...o }) => ({ ...o, price: kes(cents) })) })), bookings, reviews };
  }),
  "PUT /book/desk/items": write("manage", async (ctx, r) => {
    const { id, options: list, ...b } = r.body(itemIn), c = catOf(b.cat)!, rules = await rulesNow(ctx); let opts = list;
    if (!c.subs.some((s) => s[0] === b.sub)) throw fail(400, "Choose the kind", "VALIDATION"); if (b.county && !(COUNTIES as readonly string[]).includes(b.county)) throw fail(400, "Choose the county", "VALIDATION"); if (b.hours.some((h) => h.from >= h.to)) throw fail(400, "The closing time must be after the opening time", "VALIDATION");
    if (c.mode === "view") opts = [{ id: "view", name: "Viewing", price: 0, qty: 1, people: 6, minutes: 30, on: true }]; if (!opts.length) throw fail(400, `Add at least one: ${c.one.toLowerCase()}`, "VALIDATION");
    if (["slot", "view"].includes(c.mode) && !b.hours.length) throw fail(400, "Write your opening hours", "VALIDATION");
    if (c.mode === "session" && opts.some((o) => !o.days?.length || !o.time || !o.minutes)) throw fail(400, "Choose the days, the time and how long it takes", "VALIDATION"); if (c.mode === "slot" && opts.some((o) => !o.minutes)) throw fail(400, "Write how long each one takes", "VALIDATION");
    if (c.mode === "reserve") { if (!b.arrives || zero(b.arrives) <= Date.now()) throw fail(400, "Choose the day it arrives, after today", "VALIDATION"); if (!b.deposit || b.deposit < rules.depMin || b.deposit > rules.depMax) throw fail(400, `The deposit must be ${rules.depMin}% to ${rules.depMax}%`, "VALIDATION"); }
    const k = id ? ctx.db.normalizeId("ttBookItems", id) : null, old = k ? await ctx.db.get("ttBookItems", k) : null; if (id && old?.merchantId !== r.m._id) throw fail(404, "Not found", "NOT_FOUND");
    if (!old && (await ctx.db.query("ttBookItems").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(201)).length >= 200) throw fail(400, "That is enough listings", "TOO_MANY");
    const options: Option[] = opts.map(({ price, about, ...o }, n) => ({ ...o, about: about || undefined, cents: toCents(price), id: o.id || `o${Date.now().toString(36)}${n}` })), on = options.filter((o) => o.on), f = { ...b, about: b.about || undefined, area: b.area || undefined, video: b.video || undefined, house: b.house || undefined, offer: b.offer || undefined, deposit: c.mode === "reserve" ? b.deposit : undefined, arrives: c.mode === "reserve" ? b.arrives : undefined, options, fromCents: on.length ? Math.min(...on.map((o) => o.cents)) : 0, on: b.on && on.length > 0, words: words({ ...b, facts: b.facts }, r.m.name) };
    if (old) { await ctx.db.patch("ttBookItems", old._id, f); return { id: old._id }; }
    const made = await ctx.db.insert("ttBookItems", { merchantId: r.m._id, ...f, stars: 0, reviews: 0, booked: 0 });
    if (f.on && open(r.m)) await notify(ctx, (await ctx.db.query("ttBookFollows").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(500)).map((x) => x.userId), `New from ${r.m.name}`, b.title, `/bookings/i/${made}`);
    return created({ id: made });
  }),
  "DELETE /book/desk/items/:id": write("manage", async (ctx, r) => { const { i } = await itemOf(ctx, r.params.id); if (i.merchantId !== r.m._id) throw fail(404, "Not found", "NOT_FOUND"); if ((await ctx.db.query("ttBookings").withIndex("by_itemId_and_startsAt", (q) => q.eq("itemId", i._id)).take(1)).length) { await ctx.db.patch("ttBookItems", i._id, { on: false }); return { ok: true, message: "It has bookings, so it is only closed, not deleted." }; } for (const s of await ctx.db.query("ttBookSaves").withIndex("by_itemId", (q) => q.eq("itemId", i._id)).take(1000)) await ctx.db.delete("ttBookSaves", s._id); await ctx.db.delete("ttBookItems", i._id); return { ok: true }; }),
  /** The client shows the code at the door. */
  "POST /book/desk/check": write("staff", async (ctx, r) => { const { code } = r.body(z.object({ code: txt(20).min(4) })), b = await ctx.db.query("ttBookings").withIndex("by_code", (q) => q.eq("code", code.toUpperCase())).first(); if (b?.merchantId !== r.m._id) throw fail(404, "No booking of yours has this code", "NOT_FOUND"); if (b.status !== "booked") throw fail(400, b.status === "in" ? "This code was already used" : "This booking is closed", "BAD_STATUS"); if (Date.now() < b.startsAt - 12 * 3600_000) throw fail(400, `This booking is for another day. Look under Coming`, "TOO_EARLY"); await ctx.db.patch("ttBookings", b._id, { status: "in", autoAt: Math.max(b.endsAt, Date.now()) + DAY }); return { ok: true, booking: await out(ctx, { ...b, status: "in" }, "business") }; }),
  "POST /book/desk/bookings/:id/:what": write("staff", async (ctx, r) => {
    const b = await deskBooking(ctx, r), now = Date.now(), { why } = r.body(z.object({ why: txt(200).optional() })), what = r.params.what, client = [b.userId];
    if (what === "done") { if (!["booked", "in"].includes(b.status) || now < b.startsAt) throw fail(400, "You can do this after it starts", "BAD_STATUS"); if (!b.cents) await ctx.db.patch("ttBookings", b._id, { status: "paid" }); else { await ctx.db.patch("ttBookings", b._id, { status: "done", autoAt: now + DAY }); await tell(ctx, b, client, `${b.title} is marked as done`, "If something was wrong, tell us within 24 hours. After that the business is paid.", PAGE); } return { ok: true }; }
    if (!r.manager) throw fail(403, "Only the owner or a manager can do this", "FORBIDDEN");
    if (what === "ready") { if (b.status !== "booked" || modeOf(b.cat) !== "reserve") throw fail(400, "This is only for new products", "BAD_STATUS"); await ctx.db.patch("ttBookings", b._id, { ready: true }); await tell(ctx, b, client, `${b.title} is ready`, b.cents > b.paid ? `Pay the rest, ${formatKes(b.cents - b.paid)}, and collect it.` : "You can collect it.", PAGE); return { ok: true }; }
    if (what === "noshow") { if (b.status !== "booked" || now < b.startsAt + 30 * MIN) throw fail(400, "You can say this 30 minutes after it starts", "BAD_STATUS"); await settle(ctx, b, "fee", "noshow", b.rule.lastPct); await tell(ctx, b, client, `You did not come: ${b.title}`, b.cents ? `${b.rule.lastPct}% was kept. The rest is back in your wallet.` : undefined, PAGE); return { ok: true }; }
    if (what === "cancel") { if (!["booked", "in", "done", "problem"].includes(b.status)) throw fail(400, "This booking is closed", "BAD_STATUS"); await settle(ctx, b, "back", "cancelled"); await tell(ctx, b, client, `${r.m.name} cancelled ${b.title}`, `${b.paid ? "All your money is back in your wallet. " : ""}${why ?? ""}`, PAGE); return { ok: true }; }
    throw fail(404, "Not found", "NOT_FOUND");
  }),
  "POST /book/desk/reviews/:id": write("manage", async (ctx, r) => { const k = ctx.db.normalizeId("ttBookReviews", r.params.id), x = k ? await ctx.db.get("ttBookReviews", k) : null, { reply } = r.body(z.object({ reply: txt(500).min(2) })); if (x?.merchantId !== r.m._id) throw fail(404, "Review not found", "NOT_FOUND"); await ctx.db.patch("ttBookReviews", x._id, { reply }); return { ok: true }; }),

  // ---------------- Jamii ----------------
  "GET /book/rules": read("public", async (ctx) => { const r = await rulesNow(ctx); return { rule: ruleLines(ruleOf(r), null, Date.now()), terms: r.terms, byCat: r.byCat, version: r.version }; }),
  "GET /book/admin": read("admin", async (ctx) => { const items = []; for (const b of await ctx.db.query("ttBookings").withIndex("by_status_and_startsAt", (q) => q.eq("status", "problem")).take(100)) items.push(await out(ctx, b, "business")); const { _id, _creationTime, byId: _b, ...rules } = (await rulesNow(ctx)) as Doc<"ttBookRules">; return { rules, start: START, problems: items, cats: CATS.map((c) => ({ key: c.key, label: c.label })) }; }),
  "PUT /book/admin/rules": write("admin", async (ctx, r) => {
    const pct = z.number().min(0).max(100), hours = z.number().int().min(0).max(24 * 60), b = r.body(z.object({ share: z.number().min(0).max(50), freeHours: hours, latePct: pct, lastHours: hours, lastPct: pct, lastOk: z.boolean(), feeTo: z.enum(["business", "jamii"]), depMin: z.number().int().min(1).max(100), depMax: z.number().int().min(1).max(100), terms: txt(12000).min(40), byCat: z.record(z.enum(CATS.map((c) => c.key) as [string, ...string[]]), txt(3000)) }));
    if (b.depMin > b.depMax) throw fail(400, "The smallest deposit is more than the biggest", "VALIDATION"); const old = await ctx.db.query("ttBookRules").first(), f = { ...b, byCat: Object.fromEntries(Object.entries(b.byCat).filter(([, t]) => t)) as Record<string, string>, version: (old ?? START).version + 1, byId: r.userId };
    if (old) await ctx.db.patch("ttBookRules", old._id, f); else await ctx.db.insert("ttBookRules", f); await ctx.db.insert("ttAudit", { userId: r.userId, action: "book.rules", entity: "book", entityId: String(f.version) }); return { ok: true, version: f.version };
  }),
  "POST /book/admin/problems/:id": write("admin", async (ctx, r) => { const b = await bookingOf(ctx, r.params.id), { pay } = r.body(z.object({ pay: z.boolean() })); if (b.status !== "problem") throw fail(400, "Already decided", "BAD_STATUS"); await settle(ctx, b, pay ? "pay" : "back", pay ? "paid" : "refunded"); const say = pay ? "The business was paid." : "The money went back to the client."; await tell(ctx, b, [b.userId], `Decided: ${b.title}`, say, PAGE); await tell(ctx, b, await staffOf(ctx, b.merchantId), `Decided: ${b.title}`, say, DESK); return { ok: true }; }),
  "POST /book/admin/items/:id": write("admin", async (ctx, r) => { const { i } = await itemOf(ctx, r.params.id), { on } = r.body(z.object({ on: z.boolean() })); await ctx.db.patch("ttBookItems", i._id, { on }); await ctx.db.insert("ttAudit", { userId: r.userId, action: on ? "book.item_on" : "book.item_off", entity: "bookItem", entityId: i._id }); return { ok: true }; }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** Every 5 minutes: reminders, paying what is done, giving back what nobody closed, and new products that arrive. */
export const tick = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const now = Date.now(), near = (from: number, to: number) => ctx.db.query("ttBookings").withIndex("by_status_and_startsAt", (q) => q.eq("status", "booked").gt("startsAt", now + from).lt("startsAt", now + to)).take(200);
    for (const [step, from, to, text] of [[1, 70 * MIN, 24.2 * 60 * MIN, "tomorrow"], [2, 0, 65 * MIN, "in 1 hour"]] as const) for (const b of await near(from, to)) { if (b.demo || (b.told ?? 0) >= step) continue; await ctx.db.patch("ttBookings", b._id, { told: step }); if (step === 1 && b.startsAt - now < 20 * 60 * MIN) continue; await notify(ctx, [b.userId], `${b.title} is ${text}`, `Your code: ${b.code}`, PAGE); await notify(ctx, await staffOf(ctx, b.merchantId), `${b.title} is ${text}`, b.option, DESK); }
    for (const status of ["in", "done"]) for (const b of await ctx.db.query("ttBookings").withIndex("by_status_and_startsAt", (q) => q.eq("status", status)).take(300)) if (b.autoAt && b.autoAt < now) { if (b.demo) await ctx.db.patch("ttBookings", b._id, { status: "paid" }); else await settle(ctx, b, "pay", "paid"); }
    // nobody closed it for seven days after it ended: the money goes back
    for (const b of (await ctx.db.query("ttBookings").withIndex("by_status_and_startsAt", (q) => q.eq("status", "booked").lt("startsAt", now - 7 * DAY)).take(200)).filter((x) => x.endsAt < now - 7 * DAY)) { if (!b.cents || b.demo) { await ctx.db.patch("ttBookings", b._id, { status: "paid" }); continue; } await settle(ctx, b, "back", "refunded"); await notify(ctx, [b.userId], `Money back: ${b.title}`, "The business did not mark it as done within 7 days.", PAGE); }
    return null;
  },
});
/** Once a day: people who asked to be reminded hear about new products that arrive tomorrow. */
export const arrivals = internalMutation({ args: {}, handler: async (ctx): Promise<null> => { const tomorrow = dayOf(Date.now() + DAY); for (const i of await ctx.db.query("ttBookItems").withIndex("by_on_and_cat", (q) => q.eq("on", true).eq("cat", "soon")).take(1000)) if (i.arrives === tomorrow && !i.demo) for (const s of await ctx.db.query("ttBookSaves").withIndex("by_itemId", (q) => q.eq("itemId", i._id)).take(500)) if (!s.told) { await ctx.db.patch("ttBookSaves", s._id, { told: true }); await notify(ctx, [s.userId], `${i.title} arrives tomorrow`, undefined, `/bookings/i/${i._id}`); } return null; } });
export const demoOn = async (ctx: QueryCtx) => !!(await demoState(ctx))?.on;
