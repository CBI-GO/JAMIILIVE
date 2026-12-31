/**
 * Adverts: a business makes ONE advert, chooses the places, and pays from its wallet. Every advert opens the business's own page.
 * The money waits in ESCROW. On Jamii it is earned by the day, on a station by the play; what was not used goes back.
 *   Jamii's places   an admin approves     100% Jamii
 *   a station        its sales person approves and ticks each play     station 80%, Jamii 20%
 *   an endorsement   the creator posts, marked "Paid partnership"       creator 90%, Jamii 10%
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, kes, nairobiDay, toCents } from "../kit";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { SHARE, cutOf, jamiiWallet, payPart, payer, putAside } from "../core/house";
import { walletOf } from "../core/escrow";
import { admins, notify } from "../market/engine";
import { marketShop } from "../business/data";
import { COUNTIES } from "../business/papers";
import { MEDIA, nameOf, people } from "../social/core";
import { mustDo } from "../social/media";
import { noteAd, rankAds, rulesOf, TARGETS, topicName, topicsOf, viewer } from "../cbi/adverts";

const ID = z.string().min(5).max(64), txt = (n: number) => z.string().trim().max(n);
export const PLACES = [["home", "Home page", 500], ["feed", "Onea feed", 300], ["market", "Jamii Market", 200], ["search", "Search results", 200], ["live", "Jamii Live", 200], ["news", "News", 150], ["status", "Ji Chat status", 200]] as const;
const PLACE = z.enum(["home", "feed", "market", "search", "live", "news", "status"]);
/** Some professions have their own rules about advertising; the admin is reminded. */
const CAREFUL = new Set(["law", "clinic", "hospital", "pharmacy", "dental", "maternity", "lab", "physio", "optical", "accounting", "liquor", "bar", "club"]);
type Ad = Doc<"ttAdverts">; type Run = Doc<"ttAdRuns">; type Deal = Doc<"ttAdDeals">;
const prices = async (ctx: QueryCtx) => { const saved = await ctx.db.query("ttAdPrices").take(20); return PLACES.map(([key, label, first]) => ({ key, label, cents: saved.find((x) => x.place === key)?.cents ?? first * 100 })); };
const runsOf = (ctx: QueryCtx, a: Ad) => ctx.db.query("ttAdRuns").withIndex("by_advertId", (q) => q.eq("advertId", a._id)).take(40);
const adOf = async (ctx: QueryCtx, id: string) => { const a = ctx.db.normalizeId("ttAdverts", id), x = a ? await ctx.db.get("ttAdverts", a) : null; if (!x) throw fail(404, "Advert not found", "NOT_FOUND"); return x; };
const runOf = async (ctx: QueryCtx, id: string) => { const a = ctx.db.normalizeId("ttAdRuns", id), x = a ? await ctx.db.get("ttAdRuns", a) : null; if (!x) throw fail(404, "Advert not found", "NOT_FOUND"); return x; };
const channel = async (ctx: QueryCtx, id: string) => { const c = ctx.db.normalizeId("ttSocialChannels", id), x = c ? await ctx.db.get("ttSocialChannels", c) : null; if (!x) throw fail(404, "Station not found", "NOT_FOUND"); return x; };
const placeName = async (ctx: QueryCtx, x: Run) => (x.channelId ? (await ctx.db.get("ttSocialChannels", x.channelId))?.name ?? "Station" : PLACES.find((p) => p[0] === x.place)?.[1] ?? x.place);
const card = (a: Ad, m: Doc<"ttMerchants">, runId?: string) => ({ id: a._id, run: runId ?? null, title: a.title, body: a.body ?? null, image: a.image ?? null, button: a.button, to: a.to, offer: a.offer ?? null, business: m.name, verified: m.verified, category: m.bizCategory ?? null, county: a.county ?? null, likes: topicName(a.topic) });
const runOut = async (ctx: QueryCtx, x: Run) => ({ id: x._id, place: x.place, name: await placeName(ctx, x), rate: x.rate ?? null, qty: x.qty, price: kes(x.cents), status: x.status, from: x.from ?? null, to: x.to ?? null, seen: x.seen, taps: x.taps, plays: x.plays, note: x.note ?? null });
const adOut = async (ctx: QueryCtx, a: Ad) => { const m = await ctx.db.get("ttMerchants", a.merchantId), runs = []; for (const x of await runsOf(ctx, a)) runs.push(await runOut(ctx, x)); return { ...card(a, m!), status: a.status, note: a.note ?? null, price: kes(a.cents), at: a._creationTime, waiting: m?.status === "pending", runs }; };
const mineAd = async (ctx: QueryCtx, r: Ask) => { const a = await adOf(ctx, r.params.id), mm = await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", a.merchantId).eq("userId", r.userId)).first(); if (!r.isAdmin && (mm?.status !== "active" || !["owner", "manager"].includes(mm.role))) throw fail(404, "Advert not found", "NOT_FOUND"); return a; };
const plus = (day: string, n: number) => nairobiDay(Date.parse(`${day}T09:00:00Z`) + n * 864e5);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** What was used is paid, what was not goes back. Runs once: afterwards the run is closed. */
async function close(ctx: MutationCtx, x: Run, status: "done" | "refused" | "stopped", note?: string) {
  if (!["asked", "on"].includes(x.status)) return;
  const used = x.status === "asked" ? 0 : x.place === "station" ? Math.min(x.plays, x.qty) : Math.min(x.qty, Math.max(0, daysBetween(x.from ?? nairobiDay(), nairobiDay()) + (status === "done" ? 0 : 1)));
  let earned = used >= x.qty ? x.cents : used * x.eachCents;
  const c = x.channelId ? await ctx.db.get("ttSocialChannels", x.channelId) : null, h = c?.houseId ? await ctx.db.get("ttMediaHouses", c.houseId) : null, owner = h?.ownerId ?? c?.ownerId, station = owner ? await walletOf(ctx, owner) : null;
  if (x.place === "station" && earned && !station) { await notify(ctx, [owner], "Open your Jamii Wallet to receive advert money", undefined, "/wallet"); throw fail(400, "The station has no open Jamii Wallet yet", "STATION_WALLET"); }
  if (earned > x.cents) earned = x.cents;
  const cut = x.place === "station" ? cutOf(earned, SHARE.stationAdvert) : earned;
  await payPart(ctx, x.hold, { part: "station", to: station, cents: earned - cut, title: "Advert played", kind: "release" });
  await payPart(ctx, x.hold, { part: "jamii", to: await jamiiWallet(ctx), cents: cut, title: "Advert on Jamii", kind: "fee" });
  await payPart(ctx, x.hold, { part: "back", to: x.hold.account, cents: x.cents - earned, title: "Advert money not used", kind: "refund" });
  await ctx.db.patch("ttAdRuns", x._id, { status, note, to: x.status === "on" ? (x.to && x.to < nairobiDay() ? x.to : nairobiDay()) : x.to });
}
async function start(ctx: MutationCtx, x: Run) { const today = nairobiDay(); await ctx.db.patch("ttAdRuns", x._id, { status: "on", from: today, to: plus(today, x.place === "station" ? 60 : x.qty - 1) }); }
/** One more play of a station advert. The last one pays the station. */
export async function played(ctx: MutationCtx, runId: Id<"ttAdRuns">) {
  const x = await ctx.db.get("ttAdRuns", runId); if (x?.status !== "on" || x.place !== "station") throw fail(400, "This advert is not running", "BAD_STATUS");
  await ctx.db.patch("ttAdRuns", x._id, { plays: x.plays + 1 });
  if (x.plays + 1 >= x.qty) { await close(ctx, (await ctx.db.get("ttAdRuns", x._id))!, "done"); const a = await ctx.db.get("ttAdverts", x.advertId); await notify(ctx, [a?.byId], `All ${x.qty} plays are done`, a?.title, "/ads"); }
}
const dealOut = async (ctx: QueryCtx, d: Deal) => ({ id: d._id, business: (await ctx.db.get("ttMerchants", d.merchantId))?.name ?? "", creator: nameOf(await ctx.db.get("ttUsers", d.creatorId)), creator_id: d.creatorId, brief: d.brief, pay: kes(d.cents), gets: kes(d.cents - cutOf(d.cents, SHARE.endorsement)), due: d.due ?? null, status: d.status, post_id: d.postId ?? null, auto_at: d.autoAt ?? null, why: d.why ?? null });
async function endDeal(ctx: MutationCtx, d: Deal, ok: boolean, status: string) {
  if (["paid", "declined", "cancelled"].includes(d.status)) return;
  if (!ok) await payPart(ctx, d.hold, { part: "back", to: d.hold.account, cents: d.cents, title: "Endorsement money back", kind: "refund" });
  else { const w = await walletOf(ctx, d.creatorId), cut = cutOf(d.cents, SHARE.endorsement); if (!w) throw fail(400, "The creator has no open Jamii Wallet yet", "NEED_WALLET"); await payPart(ctx, d.hold, { part: "creator", to: w, cents: d.cents - cut, title: "Paid endorsement", kind: "release" }); await payPart(ctx, d.hold, { part: "jamii", to: await jamiiWallet(ctx), cents: cut, title: "Jamii share of an endorsement", kind: "fee" }); }
  await ctx.db.patch("ttAdDeals", d._id, { status, autoAt: undefined });
}
const dealOf = async (ctx: QueryCtx, r: Ask) => { const i = ctx.db.normalizeId("ttAdDeals", r.params.id), d = i ? await ctx.db.get("ttAdDeals", i) : null; if (!d) throw fail(404, "Not found", "NOT_FOUND"); const mm = await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", d.merchantId).eq("userId", r.userId)).first(), buyer = mm?.status === "active" && ["owner", "manager"].includes(mm.role); if (!buyer && d.creatorId !== r.userId) throw fail(404, "Not found", "NOT_FOUND"); return { d, buyer }; };

/** Adverts that run now in one place, the best for this person first (cbi/adverts.ts). */
export async function running(ctx: QueryCtx, place: string, n: number, county?: string, me?: Id<"ttUsers">) {
  const now = (await ctx.db.query("ttAdRuns").withIndex("by_place_and_status", (q) => q.eq("place", place).eq("status", "on")).take(200)).filter((x) => (x.to ?? "") >= nairobiDay()).sort((x, y) => x.seen - y.seen).slice(0, 60), list = [];
  if (!now.length) return [];
  for (const x of now) { const a = await ctx.db.get("ttAdverts", x.advertId), m = a && (await ctx.db.get("ttMerchants", a.merchantId)); if (a?.status === "on" && m?.status === "active") list.push({ key: `advert:${a._id}`, topic: a.topic, county: a.county, seen: x.seen, taps: x.taps, cents: x.eachCents, a, m, x }); }
  return rankAds(list, await viewer(ctx, me, undefined, county), (await rulesOf(ctx)).cap, Math.floor(Date.now() / 60_000)).slice(0, n).map((o) => card(o.a, o.m, o.x._id));
}

export const handlers: Handlers = {
  "GET /adverts/show": read("guest", async (ctx, r) => { const q = r.query(z.object({ place: PLACE, n: z.string().optional(), county: z.string().max(40).optional() })); return { items: await running(ctx, q.place, Math.min(6, Math.max(1, Number(q.n) || 1)), q.county, r.me) }; }),
  "POST /adverts/hit/:id": write("guest", async (ctx, r) => { const { what } = r.body(z.object({ what: z.enum(["seen", "tap"]) })), x = await runOf(ctx, r.params.id); if (x.status === "on") await ctx.db.patch("ttAdRuns", x._id, what === "tap" ? { taps: x.taps + 1 } : { seen: x.seen + 1 }); await noteAd(ctx, r.me, `advert:${x.advertId}`, what, (await ctx.db.get("ttAdverts", x.advertId))?.topic); return { ok: true }; }),
  /** Every advert of Jamii in one place, whatever it was made with. */
  "GET /adverts/all": read("guest", async (ctx, r) => {
    const f = r.query(z.object({ q: txt(60).optional(), county: z.string().max(40).optional(), offers: z.string().optional() })), seen = new Set<string>(), items: Array<ReturnType<typeof card> & { where: string }> = [], w = (f.q ?? "").toLowerCase();
    for (const a of await ctx.db.query("ttAdverts").withIndex("by_status", (q) => q.eq("status", "on")).order("desc").take(300)) { const m = await ctx.db.get("ttMerchants", a.merchantId), on = (await runsOf(ctx, a)).filter((x) => x.status === "on"); if (m?.status !== "active" || !on.length || seen.has(a._id)) continue; seen.add(a._id); items.push({ ...card(a, m, on[0]._id), where: (await Promise.all(on.map((x) => placeName(ctx, x)))).join(", ") }); }
    const plain = (o: { id: string; title: string; body?: string | null; image?: string | null; to: string; business: string; where: string }) => items.push({ run: null, button: "Open", offer: null, verified: false, category: null, county: null, body: null, image: null, ...o } as never);
    for (const x of (await ctx.db.query("ttSocialAds").withIndex("by_status", (q) => q.eq("status", "on")).order("desc").take(100)).filter((y) => !y.endsOn || y.endsOn >= nairobiDay())) { const c = await ctx.db.get("ttSocialChannels", x.channelId), s = x.shopId ? await ctx.db.get("ttMarketShops", x.shopId) : null; plain({ id: x._id, title: x.title, body: x.text, image: x.imageUrl, to: s ? `/market/shop/${s._id}` : `/live/c/${x.channelId}`, business: s?.name ?? c?.name ?? "Station", where: c?.name ?? "Station" }); }
    for (const b of (await ctx.db.query("ttSocialBoosts").withIndex("by_status", (q) => q.eq("status", "on")).order("desc").take(100)).filter((y) => !y.endsAt || y.endsAt > new Date().toISOString())) { const s = b.shopId ? await ctx.db.get("ttMarketShops", b.shopId) : null, it = b.itemId ? await ctx.db.get("ttMarketItems", b.itemId) : null, ev = b.eventId ? await ctx.db.get("ttEventsEvents", b.eventId) : null, to = it ? `/market/item/${it._id}` : s ? `/market/shop/${s._id}` : ev ? `/events/${ev._id}` : b.postId ? `/onea/post/${b.postId}` : null; if (to) plain({ id: b._id, title: b.title ?? it?.title ?? ev?.title ?? s?.name ?? "Promoted post", body: b.text, image: b.imageUrl ?? it?.images[0] ?? ev?.coverUrl ?? s?.coverUrl, to, business: s?.name ?? nameOf(await ctx.db.get("ttUsers", b.byId)), where: "Onea feed" }); }
    for (const b of await ctx.db.query("ttMarketAds").withIndex("by_active_and_sort", (q) => q.eq("active", true)).take(30)) if (b.link?.startsWith("/") && !b.isDemo) plain({ id: b._id, title: b.title, body: b.subtitle, image: b.imageUrl.startsWith("http") ? b.imageUrl : null, to: b.link, business: "Jamii Market", where: "Jamii Market" });
    return { items: items.filter((x) => (!w || `${x.title} ${x.body ?? ""} ${x.business}`.toLowerCase().includes(w)) && (!f.county || !x.county || x.county === f.county) && (!f.offers || x.offer)).slice(0, 120) };
  }),
  /** About how many people an advert can find. Never an exact number, and nothing at all under 10 people. */
  "GET /adverts/reach": read("user", async (ctx, r) => {
    const q = r.query(z.object({ topic: z.string().max(20).optional(), county: z.string().max(40).optional() })), kinds = topicsOf(q.topic), town = q.county?.toLowerCase(), who = people(ctx); let n = 0;
    if (kinds.length) for (const x of await ctx.db.query("ttSocialInterests").order("desc").take(1500)) { let t: Record<string, number> = {}; try { t = JSON.parse(x.data).t ?? {}; } catch { continue; } if (kinds.some((k) => (t[k] ?? 0) > 1) && (!town || ((await who(x.userId)).location ?? "").toLowerCase().includes(town))) n++; }
    return { people: n < 10 ? null : Math.floor(n / 10) * 10, asked: kinds.length > 0 };
  }),
  "GET /adverts/options": read("user", async (ctx, r) => {
    const businesses = [], stations = [];
    for (const mm of await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(60)) { const m = mm.status === "active" && ["owner", "manager"].includes(mm.role) ? await ctx.db.get("ttMerchants", mm.merchantId) : null; if (m && ["active", "pending"].includes(m.status) && m.kind !== "temporary") businesses.push({ id: m._id, name: m.name, waiting: m.status === "pending", wallet: !!m.waasAccount }); }
    for (const c of await ctx.db.query("ttSocialChannels").withIndex("by_status_and_rank", (q) => q.eq("status", "active")).take(600)) if (c.houseId && c.rateCard) { let rates: Array<{ name: string; seconds?: number; price: number; per: string }> = []; try { rates = JSON.parse(c.rateCard); } catch { /* none */ } if (rates.length) stations.push({ id: c._id, name: c.name, kind: c.kind, logo: c.logoUrl ?? null, rates }); }
    return { places: (await prices(ctx)).map((p) => ({ key: p.key, label: p.label, price: kes(p.cents) })), businesses, stations, counties: COUNTIES, likes: Object.entries(TARGETS).map(([id, x]) => ({ id, name: x.name })) };
  }),
  /** Only from routes.ts, after the PIN. */
  "POST /adverts#": write("user", async (ctx, r) => {
    const b = r.body(z.object({ merchantId: ID, title: txt(70).min(4), body: txt(200).optional(), image: MEDIA.optional(), button: z.enum(["Open", "Order now", "Book", "Call", "Learn more"]).default("Open"), offer: txt(40).optional(), county: z.enum(COUNTIES).optional(), topic: z.string().refine((k) => k in TARGETS, "Choose from the list").optional(), days: z.number().int().min(1).max(60), places: z.array(PLACE).max(6), stations: z.array(z.object({ id: ID, rate: txt(60), plays: z.number().int().min(1).max(200) })).max(10).default([]), total: z.number() }));
    const mid = ctx.db.normalizeId("ttMerchants", b.merchantId), m = mid ? await ctx.db.get("ttMerchants", mid) : null; if (!m) throw fail(404, "Business not found", "NOT_FOUND");
    const p = await payer(ctx, r.user, m._id), price = await prices(ctx), lines: Array<{ place: string; channelId?: Id<"ttSocialChannels">; rate?: string; qty: number; eachCents: number; who?: Id<"ttUsers"> }> = [...new Set(b.places)].map((k) => ({ place: k, qty: b.days, eachCents: price.find((x) => x.key === k)!.cents }));
    for (const s of b.stations) { const c = await channel(ctx, s.id), rate = (JSON.parse(c.rateCard || "[]") as Array<{ name: string; price: number }>).find((x) => x.name === s.rate), h = c.houseId ? await ctx.db.get("ttMediaHouses", c.houseId) : null; if (!rate || !(rate.price > 0) || h?.status !== "active") throw fail(400, `${c.name} has changed its prices. Choose again.`, "RATE"); lines.push({ place: "station", channelId: c._id, rate: rate.name, qty: s.plays, eachCents: toCents(rate.price), who: h.ownerId }); }
    if (!lines.length) throw fail(400, "Choose where it should show", "VALIDATION");
    const cents = lines.reduce((t, l) => t + l.eachCents * l.qty, 0); if (cents !== toCents(b.total)) throw fail(400, "A price just changed. Look at the total again.", "PRICE_CHANGED");
    const pro = await ctx.db.query("ttPros").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).unique(), to = b.button === "Book" && pro ? `/pros/${pro._id}` : `/market/shop/${await marketShop(ctx, m)}`;
    const id = await ctx.db.insert("ttAdverts", { byId: r.userId, merchantId: m._id, title: b.title, body: b.body || undefined, image: b.image, button: b.button, to, county: b.county, topic: b.topic, offer: b.offer || undefined, cents, status: "asked" });
    for (const [i, l] of lines.entries()) await ctx.db.insert("ttAdRuns", { advertId: id, place: l.place, channelId: l.channelId, rate: l.rate, qty: l.qty, eachCents: l.eachCents, cents: l.eachCents * l.qty, status: "asked", seen: 0, taps: 0, plays: 0, hold: await putAside(ctx, p, { ref: `ad:${id}:${i}`, cents: l.eachCents * l.qty, title: `Advert: ${b.title}`, kind: "advert" }) });
    if (b.places.length) await notify(ctx, await admins(ctx), `Advert to approve: ${b.title}`, m.name, "/admin/adverts");
    for (const l of lines) if (l.who) await notify(ctx, [l.who], `New advert order: ${formatKes(l.eachCents * l.qty)}`, `${m.name}: ${b.title}`, `/live/c/${l.channelId}/adverts`);
    return created({ id });
  }),
  "GET /adverts/mine": read("user", async (ctx, r) => { const items = [], seen = new Set<string>(); for (const mm of await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(40)) if (mm.status === "active" && ["owner", "manager"].includes(mm.role) && !seen.has(mm.merchantId)) { seen.add(mm.merchantId); for (const a of await ctx.db.query("ttAdverts").withIndex("by_merchantId", (q) => q.eq("merchantId", mm.merchantId)).order("desc").take(40)) items.push(await adOut(ctx, a)); } return { items: items.sort((a, b) => b.at - a.at) }; }),
  "POST /adverts/:id/stop": write("user", async (ctx, r) => { const a = await mineAd(ctx, r); for (const x of await runsOf(ctx, a)) await close(ctx, x, "stopped"); return { ok: true }; }),

  // ---------------- a station's advert desk ----------------
  "GET /adverts/station/:id": read("user", async (ctx, r) => { const c = await channel(ctx, r.params.id); await mustDo(ctx, c, r, "manage_ads"); const items = []; let earned = 0; for (const s of ["asked", "on", "done", "stopped"]) for (const x of await ctx.db.query("ttAdRuns").withIndex("by_channelId_and_status", (q) => q.eq("channelId", c._id).eq("status", s)).order("desc").take(80)) { const a = await ctx.db.get("ttAdverts", x.advertId), m = a && (await ctx.db.get("ttMerchants", a.merchantId)); if (!a || !m) continue; const e = Math.min(x.plays, x.qty) * x.eachCents; earned += e - cutOf(e, SHARE.stationAdvert); items.push({ ...card(a, m), ...(await runOut(ctx, x)), advert_id: a._id }); } return { station: { id: c._id, name: c.name, kind: c.kind }, items, earned: kes(earned), share: SHARE.stationAdvert }; }),
  "POST /adverts/runs/:id/:act": write("user", async (ctx, r) => {
    const x = await runOf(ctx, r.params.id), a = await adOf(ctx, x.advertId), { note } = r.body(z.object({ note: txt(200).optional() })), act = r.params.act; if (!x.channelId) throw fail(404, "Not found", "NOT_FOUND"); await mustDo(ctx, await channel(ctx, x.channelId), r, "manage_ads");
    if (act === "accept") { if (x.status !== "asked") throw fail(400, "Already answered", "BAD_STATUS"); const m = await ctx.db.get("ttMerchants", a.merchantId); if (m?.status !== "active") throw fail(400, "Jamii is still checking this business. Try again when it is approved.", "BUSINESS_WAITING"); await start(ctx, x); if (a.status === "asked" && (await runsOf(ctx, a)).every((y) => y.place === "station")) await ctx.db.patch("ttAdverts", a._id, { status: "on" }); await notify(ctx, [a.byId], `${await placeName(ctx, x)} accepted your advert`, a.title, "/ads"); }
    else if (act === "refuse") { if (x.status !== "asked") throw fail(400, "Already answered", "BAD_STATUS"); await close(ctx, x, "refused", note); await notify(ctx, [a.byId], `${await placeName(ctx, x)} did not take your advert`, note ?? "The money is back in the wallet.", "/ads"); }
    else if (act === "played") await played(ctx, x._id);
    else throw fail(404, "Not found", "NOT_FOUND");
    return { ok: true };
  }),

  // ---------------- Jamii admins ----------------
  "GET /adverts/admin": read("admin", async (ctx) => { const items = []; for (const s of ["asked", "on"]) for (const a of await ctx.db.query("ttAdverts").withIndex("by_status", (q) => q.eq("status", s)).order("desc").take(100)) { const m = await ctx.db.get("ttMerchants", a.merchantId); items.push({ ...(await adOut(ctx, a)), careful: CAREFUL.has(m?.bizSub ?? "") ? "This line of business has its own advertising rules. Check the words." : null }); } return { items, prices: (await prices(ctx)).map((p) => ({ key: p.key, label: p.label, price: kes(p.cents) })), problems: await Promise.all((await ctx.db.query("ttAdDeals").withIndex("by_status", (q) => q.eq("status", "problem")).take(50)).map((d) => dealOut(ctx, d))) }; }),
  "PUT /adverts/admin/prices": write("admin", async (ctx, r) => { const b = r.body(z.object({ place: PLACE, price: z.number().min(10).max(1_000_000) })), old = await ctx.db.query("ttAdPrices").withIndex("by_place", (q) => q.eq("place", b.place)).first(); if (old) await ctx.db.patch("ttAdPrices", old._id, { cents: toCents(b.price) }); else await ctx.db.insert("ttAdPrices", { place: b.place, cents: toCents(b.price) }); return { ok: true }; }),
  "POST /adverts/admin/:id": write("admin", async (ctx, r) => {
    const a = await adOf(ctx, r.params.id), b = r.body(z.object({ ok: z.boolean(), note: txt(200).optional() })), runs = await runsOf(ctx, a), m = await ctx.db.get("ttMerchants", a.merchantId);
    if (b.ok && m?.status !== "active") throw fail(400, "Approve the business first", "BUSINESS_WAITING");
    if (!b.ok && !b.note) throw fail(400, "Write why", "VALIDATION");
    await ctx.db.patch("ttAdverts", a._id, { status: b.ok ? "on" : "refused", note: b.note });
    for (const x of runs) if (b.ok) { if (x.place !== "station" && x.status === "asked") await start(ctx, x); } else await close(ctx, x, "refused", b.note);
    await notify(ctx, [a.byId], b.ok ? "Your advert is running" : "Your advert was not accepted", b.note ?? a.title, "/ads"); return { ok: true };
  }),
  "POST /adverts/admin/deals/:id": write("admin", async (ctx, r) => { const i = ctx.db.normalizeId("ttAdDeals", r.params.id), d = i ? await ctx.db.get("ttAdDeals", i) : null, { pay } = r.body(z.object({ pay: z.boolean() })); if (d?.status !== "problem") throw fail(404, "Not found", "NOT_FOUND"); await endDeal(ctx, d, pay, pay ? "paid" : "cancelled"); await notify(ctx, [d.byId, d.creatorId], pay ? "The creator was paid" : "The money went back to the business", d.brief, "/ads/endorse"); return { ok: true }; }),

  // ---------------- paid endorsements ----------------
  "GET /adverts/deals": read("user", async (ctx, r) => { const bought = [], mine = []; for (const mm of await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(40)) if (mm.status === "active" && ["owner", "manager"].includes(mm.role)) for (const d of await ctx.db.query("ttAdDeals").withIndex("by_merchantId", (q) => q.eq("merchantId", mm.merchantId)).order("desc").take(40)) bought.push(await dealOut(ctx, d)); for (const d of await ctx.db.query("ttAdDeals").withIndex("by_creatorId", (q) => q.eq("creatorId", r.userId)).order("desc").take(60)) mine.push(await dealOut(ctx, d)); const posts = (await ctx.db.query("ttSocialPosts").withIndex("by_userId_and_personal_and_hidden", (q) => q.eq("userId", r.userId).eq("personal", true).eq("hidden", false)).order("desc").take(20)).map((p) => ({ id: p._id, body: p.body?.slice(0, 80) ?? "Photo", at: p._creationTime })); return { bought, mine, posts, share: SHARE.endorsement }; }),
  "POST /adverts/deals#": write("user", async (ctx, r) => { const b = r.body(z.object({ merchantId: ID, creatorId: ID, brief: txt(600).min(10), pay: z.number().min(100).max(1_000_000), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })), mid = ctx.db.normalizeId("ttMerchants", b.merchantId), cid = ctx.db.normalizeId("ttUsers", b.creatorId), u = cid ? await ctx.db.get("ttUsers", cid) : null; if (!mid || !u || u.status !== "active" || u.isDemo) throw fail(404, "Person not found", "NOT_FOUND"); if (u._id === r.userId) throw fail(400, "Choose another person", "OWN"); const p = await payer(ctx, r.user, mid), cents = toCents(b.pay), id = await ctx.db.insert("ttAdDeals", { merchantId: mid, byId: r.userId, creatorId: u._id, brief: b.brief, cents, due: b.due, status: "offered", hold: { ref: "-", account: p.account, mode: "-" } }); await ctx.db.patch("ttAdDeals", id, { hold: await putAside(ctx, p, { ref: `deal:${id}`, cents, title: `Endorsement by ${nameOf(u)}`, kind: "advert" }) }); await notify(ctx, [u._id], `${p.name} offers you ${formatKes(cents - cutOf(cents, SHARE.endorsement))}`, "To endorse them on Jamii. Open it to say yes or no.", "/ads/endorse"); return created({ id }); }),
  "POST /adverts/deals/:id/:act": write("user", async (ctx, r) => {
    const { d, buyer } = await dealOf(ctx, r), b = r.body(z.object({ postId: ID.optional(), why: txt(300).optional() })), me = d.creatorId === r.userId, act = r.params.act, bad = () => fail(400, "This cannot be done now", "BAD_STATUS");
    if (act === "accept" && me) { if (d.status !== "offered") throw bad(); if (!(await walletOf(ctx, r.userId))) throw fail(400, "Open your Jamii Wallet first", "NEED_WALLET"); await ctx.db.patch("ttAdDeals", d._id, { status: "accepted" }); await notify(ctx, [d.byId], `${nameOf(r.user)} said yes`, d.brief, "/ads/endorse"); }
    else if (act === "decline" && me) { if (!["offered", "accepted"].includes(d.status)) throw bad(); await endDeal(ctx, d, false, "declined"); await notify(ctx, [d.byId], `${nameOf(r.user)} said no`, "The money is back in the business wallet.", "/ads/endorse"); }
    else if (act === "post" && me) { const pid = b.postId ? ctx.db.normalizeId("ttSocialPosts", b.postId) : null, p = pid ? await ctx.db.get("ttSocialPosts", pid) : null; if (d.status !== "accepted") throw bad(); if (p?.userId !== r.userId || p.hidden) throw fail(400, "Choose one of your own posts", "POST"); if (await ctx.db.query("ttAdDeals").withIndex("by_postId", (q) => q.eq("postId", p._id)).first()) throw fail(400, "This post is already used for another endorsement", "USED"); await ctx.db.patch("ttAdDeals", d._id, { status: "posted", postId: p._id, autoAt: Date.now() + 3 * 864e5 }); await notify(ctx, [d.byId], `${nameOf(r.user)} posted your endorsement`, "Look at it. If all is good they are paid in 3 days, or now if you say so.", "/ads/endorse"); }
    else if (act === "pay" && buyer) { if (d.status !== "posted") throw bad(); await endDeal(ctx, d, true, "paid"); await notify(ctx, [d.creatorId], "You are paid for the endorsement", d.brief, "/ads/endorse"); }
    else if (act === "cancel" && buyer) { if (d.status !== "offered") throw bad(); await endDeal(ctx, d, false, "cancelled"); await notify(ctx, [d.creatorId], "The offer was taken back", d.brief, "/ads/endorse"); }
    else if (act === "problem" && buyer) { if (d.status !== "posted" || !b.why) throw b.why ? bad() : fail(400, "Write what is wrong", "VALIDATION"); await ctx.db.patch("ttAdDeals", d._id, { status: "problem", why: b.why, autoAt: undefined }); await notify(ctx, [d.creatorId, ...(await admins(ctx))], "Problem with a paid endorsement", b.why, undefined); }
    else throw fail(403, "You cannot do this", "FORBIDDEN");
    return { ok: true };
  }),
  /** The "Paid partnership" words under a post. */
  "GET /adverts/paid/:id": read("guest", async (ctx, r) => { const id = ctx.db.normalizeId("ttSocialPosts", r.params.id), d = id ? await ctx.db.query("ttAdDeals").withIndex("by_postId", (q) => q.eq("postId", id)).first() : null, m = d && (await ctx.db.get("ttMerchants", d.merchantId)), s = m && (await ctx.db.query("ttMarketShops").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).first()); return { business: m?.name ?? null, to: s ? `/market/shop/${s._id}` : null }; }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });
/** Every hour: adverts whose days are over, orders nobody answered in 7 days, endorsements to pay. */
export const tick = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const today = nairobiDay();
    for (const x of await ctx.db.query("ttAdRuns").withIndex("by_status_and_to", (q) => q.eq("status", "on").lt("to", today)).take(100)) try { await close(ctx, x, "done"); } catch (e) { console.warn("advert not closed yet", x._id, String(e)); }
    for (const x of await ctx.db.query("ttAdRuns").withIndex("by_status_and_to", (q) => q.eq("status", "asked")).take(200)) if (x._creationTime < Date.now() - 14 * 864e5) { await close(ctx, x, "refused", "Nobody answered in 14 days"); const a = await ctx.db.get("ttAdverts", x.advertId); await notify(ctx, [a?.byId], "Advert money is back", "Nobody answered the order in 14 days.", "/ads"); }
    for (const d of await ctx.db.query("ttAdDeals").withIndex("by_status", (q) => q.eq("status", "posted")).take(200)) if (d.autoAt && d.autoAt < Date.now()) { const p = d.postId ? await ctx.db.get("ttSocialPosts", d.postId) : null; if (!p || p.hidden) { await endDeal(ctx, d, false, "cancelled"); await notify(ctx, [d.byId, d.creatorId], "The endorsed post was removed", "The money went back to the business.", "/ads/endorse"); } else try { await endDeal(ctx, d, true, "paid"); await notify(ctx, [d.creatorId], "You are paid for the endorsement", d.brief, "/ads/endorse"); } catch { /* no wallet yet */ } }
    return null;
  },
});
