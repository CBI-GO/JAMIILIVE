// @vitest-environment node
/** Bookings: free days, the cancelling rules, money held and paid, deposits, viewings, reviews, examples, and what Jamii can set. */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import schema from "../schema";
import { modules } from "../test.setup";
import * as data from "./book/data";
import { BOOK_STEPS } from "./book/demo";
import { CATS } from "./book/cats";
import { START, cancelCost, ruleOf } from "./book/rules";
import { DAY, MIN, dayOf } from "./book/times";
import { balanceCents } from "./core/ledger";
import { dropDemo, loadStep } from "./social/seedData";

type T = ReturnType<typeof convexTest>; type U = Id<"ttUsers">; type M = Id<"ttMerchants">;
const B = internal.jamii.book.data, HOUR = 60 * MIN, NOW = Date.parse("2026-06-10T09:00:00Z");
beforeEach(() => { vi.useFakeTimers({ now: NOW }); }); afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const person = (t: T, n: number, name: string, o: Record<string, unknown> = {}): Promise<U> => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name, verifiedName: name, verifiedAt: "2026-01-01", roles: ["client"], status: "active", lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000, pinFails: 0, waasStatus: "active", waasAccount: `200000000${n}`, ...o })) as never;
const shop = (t: T, owner: U, n: number, name: string): Promise<M> => t.run(async (ctx) => { const id = await ctx.db.insert("ttMerchants", { ownerId: owner, name, kind: "shop", category: "Services", verified: true, status: "active", country: "KE", currency: "KES", settlementMode: "WAAS", kycStatus: "approved", feePercent: 1, tillCode: `T${n}`, waasAccount: `700000000${n}` }); await ctx.db.insert("ttMerchantMembers", { merchantId: id, userId: owner, role: "owner", status: "active" }); return id; }) as never;
async function ask(t: T, key: string, userId: string | undefined, body: unknown = {}, params: Record<string, string> = {}, merchantId?: string) {
  const a = { key, params, query: key.startsWith("GET") ? Object.fromEntries(Object.entries(body as object).map(([k, v]) => [k, String(v)])) : {}, bodyJson: JSON.stringify(body), appUrl: "", ...(userId ? { userId: userId as never } : {}), ...(merchantId ? { merchantId: merchantId as never, role: "owner" } : {}) };
  const out = JSON.parse("read" in data.handlers[key] ? await t.query(B.get, a) : await t.mutation(B.post, a)); return out && "$created" in out ? out.$created : out;
}
const has = (t: T, number: string) => t.run((ctx) => balanceCents(ctx as never, number, "test"));
const all = (t: T) => t.run(async (ctx) => (await ctx.db.query("ttLedger").collect()).reduce((s, l) => ({ all: s.all + l.cents, held: s.held + (l.number === "ESCROW" ? l.cents : 0) }), { all: 0, held: 0 }));
const HOURS = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, from: "09:00", to: "17:00" })), CLIENT = "2000000001", HOTEL = "7000000002", JAMII = "7000000001";
async function world() {
  const t = convexTest(schema, modules), owner = await person(t, 9, "OWNER", { roles: ["client", "admin"] }), amina = await person(t, 1, "AMINA"), brian = await person(t, 2, "BRIAN"), jamii = await shop(t, owner, 1, "Jamii"), hotel = await shop(t, brian, 2, "Brian Hotel"); vi.stubEnv("JAMII_MERCHANT_ID", jamii);
  await t.run(async (ctx) => { await ctx.db.insert("ttWallets", { number: CLIENT, mode: "test", cents: 5_000_000 }); for (const [number, cents] of [[CLIENT, 5_000_000], ["OLEFI", -5_000_000]] as const) await ctx.db.insert("ttLedger", { ref: "seed", mode: "test", number, cents, after: cents, kind: "seed", day: "2026-06-10" }); });
  const list = async (o: Record<string, unknown>) => (await ask(t, "PUT /book/desk/items", brian, { title: "Blue Room", images: ["https://famous-stork-290.eu-west-1.convex.cloud/api/storage/11111111-1111-1111-1111-111111111111"], on: true, ...o }, {}, hotel)).id as string;
  const buy = async (id: string, o: Record<string, unknown>, by = amina) => { const { note: _n, place: _p, ...q } = o, p = await ask(t, "GET /book/item/:id/quote", by, q, { id }); return { ...(await ask(t, "POST /book/item/:id/book#", by, { ...o, agree: true, version: p.terms.version, cents: Math.round(p.now * 100) }, { id })), quote: p }; };
  const opt = async (id: string) => (await ask(t, "GET /book/item/:id", amina, {}, { id })).options[0].id as string, one = (id: string) => t.run((ctx) => ctx.db.get("ttBookings", id as Id<"ttBookings">)) as Promise<Doc<"ttBookings">>;
  return { t, owner, amina, brian, hotel, list, buy, opt, one };
}
const day = (n: number) => dayOf(NOW + n * DAY), ROOM = { cat: "stay", sub: "hotel", options: [{ name: "Double", price: 1000, qty: 1, people: 2 }] };

describe("cancelling rules", () => {
  test("free for 24 hours, then 3%, and 20% in the last 24 hours", () => {
    const r = ruleOf(START), start = NOW + 10 * DAY;
    expect([1, 24, 25, 9 * 24 - 1].map((h) => cancelCost(r, NOW, start, NOW + h * HOUR))).toEqual([{ ok: true, pct: 0 }, { ok: true, pct: 0 }, { ok: true, pct: 3 }, { ok: true, pct: 3 }]);
    expect(cancelCost(r, NOW, start, start - 24 * HOUR)).toEqual({ ok: true, pct: 20 }); expect(cancelCost(r, NOW, NOW + 5 * HOUR, NOW + 1)).toEqual({ ok: true, pct: 20 });
    expect(cancelCost({ ...r, lastOk: false }, NOW, start, start - HOUR).ok).toBe(false); expect(cancelCost(r, NOW, start, start).ok).toBe(false);
  });
});
describe("a room", () => {
  test("is held, cannot be sold twice, and pays the business less 5%", async () => {
    const { t, amina, brian, hotel, list, buy, opt } = await world(), id = await list(ROOM), option = await opt(id), b = await buy(id, { option, day: day(5), n: 2 });
    expect(b.quote).toMatchObject({ total: 2000, now: 2000 }); expect(await has(t, CLIENT)).toBe(4_800_000); expect((await all(t)).held).toBe(200_000);
    await expect(buy(id, { option, day: day(6) })).rejects.toThrow(/just took/); await buy(id, { option, day: day(7) }); // the day they leave is free again
    await expect(ask(t, "POST /book/mine/:id/review", amina, { stars: 5, text: "Good" }, { id: b.id })).rejects.toThrow(/after you have been/);
    await expect(ask(t, "POST /book/desk/check", brian, { code: b.code }, {}, hotel)).rejects.toThrow(/is for/); vi.setSystemTime(NOW + 5 * DAY + 4 * HOUR);
    await ask(t, "POST /book/desk/check", brian, { code: b.code.toLowerCase() }, {}, hotel); await expect(ask(t, "POST /book/desk/check", brian, { code: b.code }, {}, hotel)).rejects.toThrow(/already used/);
    vi.setSystemTime(NOW + 7 * DAY); await t.mutation(B.tick, {}); expect(await has(t, HOTEL)).toBe(0); vi.setSystemTime(NOW + 8 * DAY + HOUR); await t.mutation(B.tick, {}); await t.mutation(B.tick, {});
    expect([await has(t, HOTEL), await has(t, JAMII)]).toEqual([190_000, 10_000]); await ask(t, "POST /book/mine/:id/review", amina, { stars: 4, text: "Clean" }, { id: b.id }); await expect(ask(t, "POST /book/mine/:id/review", amina, { stars: 4, text: "Again" }, { id: b.id })).rejects.toThrow(/already/);
    expect(await ask(t, "GET /book/item/:id", amina, {}, { id })).toMatchObject({ stars: 4, reviews: 1 }); expect((await all(t)).all).toBe(0);
  });
  test("cancelling costs what the client saw, and other people cannot touch it", async () => {
    const { t, brian, amina, list, buy, opt, one } = await world(), id = await list(ROOM), option = await opt(id), a = await buy(id, { option, day: day(9) }), cancel = (x: string, fee: number, by = amina) => ask(t, "POST /book/mine/:id/cancel", by, { fee }, { id: x });
    await expect(cancel(a.id, 0, brian)).rejects.toThrow(/not found/); await cancel(a.id, 0); expect(await has(t, CLIENT)).toBe(5_000_000); await expect(cancel(a.id, 0)).rejects.toThrow(/cannot be cancelled/);
    const b = await buy(id, { option, day: day(9) }); vi.setSystemTime(NOW + 2 * DAY); await expect(cancel(b.id, 0)).rejects.toThrow(/fee just changed/); await cancel(b.id, 30);
    expect([await has(t, CLIENT), await has(t, HOTEL), await has(t, JAMII)]).toEqual([4_997_000, 2850, 150]); expect(await one(b.id)).toMatchObject({ status: "cancelled", feeCents: 3000 });
    const c = await buy(id, { option, day: dayOf(NOW + 2 * DAY) }); await cancel(c.id, 200); expect(await has(t, CLIENT)).toBe(4_977_000); expect(await all(t)).toEqual({ all: 0, held: 0 });
  });
  test("the business cancels: everything goes back; nobody closes it: it goes back after 7 days; a problem waits for Jamii", async () => {
    const { t, owner, amina, brian, hotel, list, buy, opt } = await world(), id = await list({ ...ROOM, options: [{ name: "Double", price: 1000, qty: 5, people: 2 }] }), option = await opt(id), a = await buy(id, { option, day: day(3) }), b = await buy(id, { option, day: day(3) }), c = await buy(id, { option, day: day(3) }), d = await buy(id, { option, day: day(3) });
    await ask(t, "POST /book/desk/bookings/:id/:what", brian, { why: "Water problem" }, { id: a.id, what: "cancel" }, hotel); vi.setSystemTime(NOW + 4 * DAY); await ask(t, "POST /book/mine/:id/problem", amina, { why: "The room was closed" }, { id: b.id }); await ask(t, "POST /book/desk/bookings/:id/:what", brian, {}, { id: d.id, what: "noshow" }, hotel);
    vi.setSystemTime(NOW + 13 * DAY); await t.mutation(B.tick, {}); expect((await all(t)).held).toBe(100_000); expect((await ask(t, "GET /book/admin", owner)).problems).toHaveLength(1);
    await ask(t, "POST /book/admin/problems/:id", owner, { pay: false }, { id: b.id }); expect(await has(t, CLIENT)).toBe(4_980_000); expect(await all(t)).toEqual({ all: 0, held: 0 }); expect(c.id).toBeTruthy();
  });
  test("terms must be agreed, the price must be the one seen, and nobody books their own place", async () => {
    const { t, amina, brian, list, opt } = await world(), id = await list(ROOM), option = await opt(id), b = { option, day: day(4), version: 1, cents: 100_000 }, go = (o: object, by = amina) => ask(t, "POST /book/item/:id/book#", by, { ...b, ...o }, { id });
    await expect(go({})).rejects.toThrow(/agree/i); await expect(go({ agree: false })).rejects.toThrow(/agree/i); await expect(go({ agree: true, version: 0 })).rejects.toThrow(/terms just changed/); await expect(go({ agree: true, cents: 1 })).rejects.toThrow(/price just changed/); await expect(go({ agree: true, people: 9 })).rejects.toThrow(/up to 2/); await expect(go({ agree: true }, brian)).rejects.toThrow(/own business/);
  });
});
describe("other kinds", () => {
  test("a new product takes a deposit, then the rest when it is ready", async () => {
    const { t, amina, brian, hotel, list, buy, opt } = await world(), id = await list({ cat: "soon", sub: "phone", title: "New phone", arrives: day(20), deposit: 20, options: [{ name: "One", price: 10_000, qty: 2 }] }), option = await opt(id), b = await buy(id, { option, qty: 2 }), rest = (cents: number) => ask(t, "POST /book/mine/:id/rest#", amina, { cents }, { id: b.id });
    expect(b.quote).toMatchObject({ total: 20_000, now: 4000, rest: 16_000 }); await expect(buy(id, { option })).rejects.toThrow(/just took/); await expect(rest(1_600_000)).rejects.toThrow(/Nothing to pay/);
    await ask(t, "POST /book/desk/bookings/:id/:what", brian, {}, { id: b.id, what: "ready" }, hotel); await expect(rest(1)).rejects.toThrow(/price/); await rest(1_600_000); await expect(rest(1_600_000)).rejects.toThrow(/Nothing to pay/); expect((await all(t)).held).toBe(2_000_000);
    vi.setSystemTime(NOW + 21 * DAY); await ask(t, "POST /book/mine/:id/ok", amina, {}, { id: b.id }); expect([await has(t, HOTEL), await has(t, JAMII), await has(t, CLIENT)]).toEqual([1_900_000, 100_000, 3_000_000]); expect(await all(t)).toEqual({ all: 0, held: 0 });
  });
  test("a deposit is limited, and it all comes back when the product does not come", async () => {
    const { t, brian, hotel, list, buy, opt } = await world(), item = { cat: "soon", sub: "phone", title: "New phone", arrives: day(20), options: [{ name: "One", price: 1000, qty: 5 }] }; await expect(list({ ...item, deposit: 60 })).rejects.toThrow(/10% to 50%/);
    const id = await list({ ...item, deposit: 50 }), b = await buy(id, { option: await opt(id) }); expect(await has(t, CLIENT)).toBe(4_950_000); await ask(t, "POST /book/desk/bookings/:id/:what", brian, {}, { id: b.id, what: "cancel" }, hotel); expect(await has(t, CLIENT)).toBe(5_000_000);
  });
  test("homes are only viewed: no money, whatever price is sent", async () => {
    const { t, list, buy, amina } = await world(), id = await list({ cat: "home", sub: "rent", hours: HOURS, more: { price: "KES 45,000 a month" }, options: [{ name: "Rent", price: 45_000, qty: 1 }] }), free = await ask(t, "GET /book/item/:id/free", amina, { option: "view" }, { id }), at = free.days[1].times[0].at;
    const b = await buy(id, { option: "view", at }); expect(b.quote.total).toBe(0); expect(await has(t, CLIENT)).toBe(5_000_000); await expect(buy(id, { option: "view", at })).rejects.toThrow(/just took/);
  });
  test("a class sells its places one by one, and a table is free again after its time", async () => {
    const { t, amina, list, buy, opt } = await world(), k = await list({ cat: "class", sub: "music", options: [{ name: "Group", price: 100, qty: 3, days: [0, 1, 2, 3, 4, 5, 6], time: "17:00", minutes: 60 }] }), o = await opt(k), at = (await ask(t, "GET /book/item/:id/free", amina, { option: o }, { id: k })).days[1].times[0].at;
    await buy(k, { option: o, at, people: 2 }); await expect(buy(k, { option: o, at, people: 2 })).rejects.toThrow(/Only 1/); await buy(k, { option: o, at, people: 1 });
    const f = await list({ cat: "table", sub: "local", hours: HOURS, options: [{ name: "Table", price: 0, qty: 1, people: 4, minutes: 90 }] }), p = await opt(f), times = (await ask(t, "GET /book/item/:id/free", amina, { option: p }, { id: f })).days[1].times.map((x: { at: number }) => x.at); await buy(f, { option: p, at: times[0], people: 4 }); await expect(buy(f, { option: p, at: times[1] })).rejects.toThrow(/just took/); await buy(f, { option: p, at: times[2] });
  });
});
describe("Jamii sets the rules", () => {
  test("a booking keeps the rules it was made with; new ones apply to new bookings; only admins change them", async () => {
    const { t, owner, amina, list, buy, opt, one } = await world(), id = await list({ ...ROOM, options: [{ name: "Double", price: 1000, qty: 5, people: 2 }] }), option = await opt(id), old = await buy(id, { option, day: day(9) }), { version: _v, ...r } = START, now = { ...r, share: 10, latePct: 7, lastOk: false, feeTo: "jamii" };
    for (const [k, h] of Object.entries(data.handlers)) expect(h.who === "admin", k).toBe(k.includes("/admin")); /* the web address lets only admins in */  await ask(t, "PUT /book/admin/rules", owner, now); const b = await buy(id, { option, day: day(9) }); expect([(await one(old.id)).rule.latePct, (await one(b.id)).rule.latePct, (await one(b.id)).terms]).toEqual([3, 7, 2]);
    vi.setSystemTime(NOW + 3 * DAY); await ask(t, "POST /book/mine/:id/cancel", amina, { fee: 70 }, { id: b.id }); expect([await has(t, JAMII), await has(t, HOTEL)]).toEqual([7000, 0]);
  });
});
describe("examples", () => {
  test("at least 30 in every category, they move no money, and they all go away", async () => {
    const { t, owner, amina } = await world(); await t.run(async (ctx) => { await ctx.db.insert("ttDemo", { on: true, steps: [], counts: "{}", at: "2026-06-10", byId: owner }); });
    const loaded = await t.run(async (ctx) => { for (const s of BOOK_STEPS) await loadStep(ctx as never, owner, s.key); return (await ctx.db.query("ttBookItems").collect()).length; }); expect(loaded).toBeGreaterThanOrEqual(330);
    for (const c of CATS.filter((x) => !["travel", "event"].includes(x.key))) { const l = await ask(t, "GET /book/list", amina, { cat: c.key }); expect(l.total, c.key).toBeGreaterThanOrEqual(30); expect(l.items.every((x: { example: boolean; images: string[]; sub: string }) => x.example && x.images.length > 0 && c.subs.some((s) => s[0] === x.sub)), c.key).toBe(true); }
    const home = await ask(t, "GET /book/home", undefined); expect(home.top.length).toBe(6); expect(home.soon.length).toBeGreaterThan(5); expect((await ask(t, "GET /book/list", undefined, { q: "hotl nakuru" })).meant).toBeTruthy(); expect((await ask(t, "GET /book/list", undefined, { q: "driving" })).total).toBeGreaterThan(0);
    const x = (await ask(t, "GET /book/list", amina, { cat: "stay" })).items[0], page = await ask(t, "GET /book/item/:id", amina, {}, { id: x.id }), b = await ask(t, "POST /book/item/:id/book#", amina, { option: page.options[0].id, day: day(3), agree: true, version: 1, cents: page.options[0].price * 100 }, { id: x.id }); expect(await has(t, CLIENT)).toBe(5_000_000);
    await ask(t, "POST /book/mine/:id/cancel", amina, { fee: page.options[0].price * 0 }, { id: b.id }); expect((await ask(t, "GET /book/by/:id", amina, {}, { id: page.by_id })).items.length).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) { const r = await t.run((ctx) => dropDemo(ctx as never) as Promise<{ done: boolean }>); if (r.done) break; }
    const left = await t.run(async (ctx) => [(await ctx.db.query("ttBookItems").collect()).length, (await ctx.db.query("ttPros").collect()).length, (await ctx.db.query("ttProServices").collect()).length, (await ctx.db.query("ttMerchants").collect()).length]); expect(left).toEqual([0, 0, 0, 2]);
  }, 60_000);
});
