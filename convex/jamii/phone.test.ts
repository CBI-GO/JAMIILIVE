// @vitest-environment node
/** Calls to normal phones: reading numbers, prices, which company, linking a SIM, and the money of a call. */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { balanceCents } from "./core/ledger";
import type { Id } from "../_generated/dataModel";
import { handlers } from "./phone/data";
import { pickTrunk, priceOf, rateFor, readNumber, showNumber } from "./phone/rules";

type T = ReturnType<typeof convexTest>;
beforeEach(() => { vi.useFakeTimers({ now: new Date("2026-06-10T09:00:00Z") }); }); afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const person = (t: T, n: number, name: string, o: Record<string, unknown> = {}): Promise<Id<"ttUsers">> => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name, verifiedName: name, verifiedAt: "2026-01-01", roles: ["client"], status: "active", waasAccount: `200000000${n}`, waasStatus: "active", pinFails: 0, lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000, ...o } as never));
async function ask(t: T, key: string, userId: string, body: unknown = {}, params: Record<string, string> = {}) {
  const N = internal.jamii.phone.data, a = { key, params, query: key.startsWith("GET") ? (body as Record<string, string>) : {}, bodyJson: JSON.stringify(body), appUrl: "", userId: userId as never };
  const out = JSON.parse("read" in handlers[key] ? await t.query(N.get, a) : await t.mutation(N.post, a)); return out && "$created" in out ? out.$created : out;
}
const fund = (t: T, number: string, cents: number) => t.run(async (ctx) => { await ctx.db.insert("ttWallets", { number, mode: "test", cents }); await ctx.db.insert("ttLedger", { ref: `seed:${number}`, mode: "test", number, cents, after: cents, kind: "seed", day: "2026-06-10" }); await ctx.db.insert("ttLedger", { ref: `seed:${number}`, mode: "test", number: "OLEFI", cents: -cents, kind: "seed", day: "2026-06-10" }); });
const wallet = (t: T, number: string) => t.run((ctx) => balanceCents(ctx as never, number, "test"));
const book = (t: T) => t.run(async (ctx) => (await ctx.db.query("ttLedger").collect()).reduce((s, l) => ({ all: s.all + l.cents, escrow: s.escrow + (l.number === "ESCROW" ? l.cents : 0) }), { all: 0, escrow: 0 }));
const OUTSIDE = "0722 111 222";
async function ready() {
  const t = convexTest(schema, modules), owner = await person(t, 9, "OWNER"), amina = await person(t, 1, "AMINA");
  const shop = await t.run((ctx) => ctx.db.insert("ttMerchants", { ownerId: owner, name: "Jamii", kind: "shop", verified: true, status: "active", country: "KE", currency: "KES", settlementMode: "WAAS", kycStatus: "approved", feePercent: 1, waasAccount: "7000000001" } as never));
  vi.stubEnv("JAMII_MERCHANT_ID", shop); await ask(t, "POST /phone/admin/practice", owner, { on: true }); return { t, owner, amina };
}

describe("calls to normal phones", () => {
  test("numbers are read the way people write them; emergency and 0900 are refused", () => {
    for (const [i, number, network] of [["0712 345 678", "254712345678", "safaricom"], ["+254 733-111-222", "254733111222", "airtel"], ["0770111222", "254770111222", "telkom"], ["712345678", "254712345678", "safaricom"], ["020 7946000", "254207946000", "landline"], ["+44 20 7946 0000", "442079460000", "abroad"], ["00256772123456", "256772123456", "abroad"]]) expect(readNumber(i), i).toEqual({ ok: true, number, network });
    for (const [i, code] of [["999", "EMERGENCY"], ["112", "EMERGENCY"], ["0900 123456", "PREMIUM"], ["+254900123456", "PREMIUM"], ["12", "BAD_NUMBER"], ["07123", "BAD_NUMBER"], ["0712 345 6789", "BAD_NUMBER"], ["abc", "BAD_NUMBER"]]) expect(readNumber(i), i).toMatchObject({ ok: false, code });
    expect(showNumber("254712345678")).toBe("0712 345 678"); expect(showNumber("442079460000")).toBe("+442079460000");
  });
  test("the longest prefix sets the price, the cheapest company that serves the network takes the call", () => {
    const rates = [{ prefix: "44", name: "UK", cents: 600, on: true }, { prefix: "447", name: "UK mobile", cents: 900, on: true }, { prefix: "4470", name: "UK personal", cents: 1, on: false }];
    expect(rateFor(rates, "442079460000")?.cents).toBe(600); expect(rateFor(rates, "447911123456")?.cents).toBe(900); expect(rateFor(rates, "447011123456")).toBeNull(); expect(rateFor(rates, "33100000000")).toBeNull();
    const a = { on: true, serves: ["safaricom", "airtel"], costCents: 300 }, b = { on: true, serves: ["airtel"], costCents: 150 }, c = { on: false, serves: ["airtel"], costCents: 1 };
    expect(pickTrunk([a, b, c], "airtel")).toBe(b); expect(pickTrunk([a, b, c], "safaricom")).toBe(a); expect(pickTrunk([a, b, c], "abroad")).toBeNull();
    expect([priceOf(0, 400, 9999), priceOf(1, 400, 9999), priceOf(60, 400, 9999), priceOf(999, 400, 400)]).toEqual([0, 7, 400, 400]);
  });
  test("a call puts money aside, takes the price by the second and gives the rest back; the book adds up", async () => {
    const { t, amina } = await ready(); await fund(t, "2000000001", 10_000);
    const start = () => ask(t, "POST /phone/calls", amina, { number: OUTSIDE });
    await expect(start()).rejects.toThrow(/call credit/); await ask(t, "POST /phone/limit#", amina, { daily: 50 });
    const { id } = await start(); expect(await wallet(t, "2000000001")).toBe(5_000); // the day's limit, not the whole wallet
    await expect(start()).rejects.toThrow(/already in a call/);
    await t.mutation(internal.jamii.phone.data.answered, { id }); vi.setSystemTime(Date.now() + 90_000);
    const done = await ask(t, "POST /phone/calls/:id/end", amina, {}, { id }); expect(done).toMatchObject({ status: "ended", seconds: 90, cost: 6 });
    await ask(t, "POST /phone/calls/:id/end", amina, {}, { id }); await t.mutation(internal.jamii.phone.data.finish, { id }); // again changes nothing
    expect([await wallet(t, "2000000001"), await wallet(t, "7000000001")]).toEqual([9_400, 600]); expect(await book(t)).toEqual({ all: 0, escrow: 0 });
    expect(await t.run((ctx) => ctx.db.query("ttMoneyLog").collect())).toMatchObject([{ kind: "call", cents: 600, title: "Call to 0722 111 222", userId: amina }]);
    expect(await ask(t, "GET /phone/me", amina)).toMatchObject({ spent_today: 6, daily: 50, balance: 94 });
  });
  test("a call stops at the limit, nobody answering costs nothing, a closed screen is charged only until it was last seen", async () => {
    const { t, amina } = await ready(); await fund(t, "2000000001", 10_000); await ask(t, "POST /phone/limit#", amina, { daily: 12 });
    const a = await ask(t, "POST /phone/calls", amina, { number: OUTSIDE }); vi.setSystemTime(Date.now() + 46_000); await ask(t, "POST /phone/calls/:id/beat", amina, {}, { id: a.id }); await t.mutation(internal.jamii.phone.data.tick, {});
    expect(await ask(t, "POST /phone/calls/:id/beat", amina, {}, { id: a.id })).toMatchObject({ status: "missed", cost: 0 }); expect(await wallet(t, "2000000001")).toBe(10_000);
    const b = await ask(t, "POST /phone/calls", amina, { number: OUTSIDE }); await t.mutation(internal.jamii.phone.data.answered, { id: b.id }); vi.setSystemTime(Date.now() + 30_000); await ask(t, "POST /phone/calls/:id/beat", amina, {}, { id: b.id });
    vi.setSystemTime(Date.now() + 100_000); await t.mutation(internal.jamii.phone.data.tick, {}); expect(await wallet(t, "2000000001")).toBe(9_800);
    const c = await ask(t, "POST /phone/calls", amina, { number: OUTSIDE }); await t.mutation(internal.jamii.phone.data.answered, { id: c.id }); vi.setSystemTime(Date.now() + 3600_000); await t.mutation(internal.jamii.phone.data.finish, { id: c.id });
    expect(await wallet(t, "2000000001")).toBe(8_800); await expect(ask(t, "POST /phone/calls", amina, { number: OUTSIDE })).rejects.toThrow(/limit for today/); expect(await book(t)).toEqual({ all: 0, escrow: 0 });
  });
  test("who may call: verified, not frozen, money, a company that is on; nobody touches another person's call", async () => {
    const { t, owner, amina } = await ready(), john = await person(t, 2, "JOHN", { verifiedAt: undefined }), ann = await person(t, 3, "ANN", { frozenAt: "2026-06-01" }), call = (u: string, number = OUTSIDE) => ask(t, "POST /phone/calls", u, { number });
    await expect(call(john)).rejects.toThrow(/Verify your name/); await expect(call(ann)).rejects.toThrow(/frozen/); await expect(call(amina, "+33 1 23 45 67 89")).rejects.toThrow(/this country/); await expect(call(amina, "0712 000 009")).rejects.toThrow(/free in Ji Chat/);
    await ask(t, "POST /phone/limit#", amina, { daily: 50 }); await expect(call(amina)).rejects.toThrow(/Add money/); await fund(t, "2000000001", 5_000);
    const { id } = await call(amina); await expect(ask(t, "POST /phone/calls/:id/end", john, {}, { id })).rejects.toThrow(/ended/); await ask(t, "POST /phone/calls/:id/end", amina, {}, { id });
    await ask(t, "POST /phone/admin/practice", owner, { on: false }); await ask(t, "POST /phone/admin/trunks", owner, { name: "Airtel", serves: ["airtel", "safaricom"], cost: 2 }); await expect(call(amina)).rejects.toThrow(/open soon/); // a real company does nothing until its connector is there
    await ask(t, "POST /phone/admin/practice", owner, { on: true }); for (const k of ["OLEFI_URL", "OLEFI_CLIENT_ID", "OLEFI_AUTH_KEY", "OLEFI_ACCOUNT_CODE"]) vi.stubEnv(k, "https://x.test");
    expect(await ask(t, "GET /phone/look", amina, { number: OUTSIDE })).toMatchObject({ where: "none", code: "NO_LINE" }); // practice never runs beside real money
  });
  test("a number rings the account that proved it, and the one before is told", async () => {
    const { t, amina } = await ready(), john = await person(t, 2, "JOHN"), look = async (u: string, number: string) => (await ask(t, "GET /phone/look", u, { number })).user?.id;
    expect(await look(john, "0712000001")).toBe(amina); expect(await look(john, "0733555666")).toBeUndefined();
    await ask(t, "POST /phone/link/save#", amina, { number: "0733 555 666" }); expect(await look(john, "+254733555666")).toBe(amina); expect((await ask(t, "GET /phone/me", amina)).numbers.map((n: { show: string }) => n.show)).toEqual(["0712 000 001", "0733 555 666"]);
    await ask(t, "POST /phone/link/save#", john, { number: "0733555666" }); expect(await look(amina, "0733555666")).toBe(john); expect(await t.run((ctx) => ctx.db.query("ttNotices").collect())).toMatchObject([{ userId: amina }]);
    const mine = (await ask(t, "GET /phone/me", john)).numbers.find((n: { id: string | null }) => n.id); await expect(ask(t, "DELETE /phone/links/:id", amina, {}, { id: mine.id })).rejects.toThrow(/not found/); await ask(t, "DELETE /phone/links/:id", john, {}, { id: mine.id }); expect(await look(amina, "0733555666")).toBeUndefined();
  });

  test("a free number: made from an own SIM, one for each person, found when dialled, and it rests after a change", async () => {
    const { t, owner, amina } = await ready(), me = "0712 000 001";
    const x = await ask(t, "GET /phone/ideas", amina, { sim: me }); expect(x).toMatchObject({ proved: true, series: "0910" }); expect(x.ideas[0]).toEqual({ tail: "000001", show: "0910 000 001" }); expect(x.ideas).toHaveLength(6);
    expect((await ask(t, "GET /phone/ideas", amina, { sim: me, want: "77" })).ideas.every((i: { tail: string }) => i.tail.endsWith("77"))).toBe(true);
    await expect(ask(t, "POST /phone/number", amina, { sim: "0722 111 222", tail: "111222" })).rejects.toThrow(/code/);
    expect(await ask(t, "POST /phone/number", amina, { sim: me, tail: "000001" })).toEqual({ show: "0910 000 001" });
    for (const n of ["0910 000 001", "+254910000001"]) expect(await ask(t, "GET /phone/look", owner, { number: n })).toMatchObject({ where: "jamii", user: { id: amina } });
    expect(await ask(t, "GET /phone/look", owner, { number: "0910 999 999" })).toMatchObject({ where: "none", code: "NOBODY" }); expect(await ask(t, "GET /phone/look", owner, { number: "0900 123 456" })).toMatchObject({ code: "PREMIUM" });
    await expect(ask(t, "POST /phone/number", owner, { sim: "0712 000 009", tail: "000001" })).rejects.toThrow(/just taken/);
    await ask(t, "POST /phone/number", amina, { sim: me, tail: "123456" }); await expect(ask(t, "POST /phone/number", owner, { sim: "0712 000 009", tail: "000001" })).rejects.toThrow(/just taken/);
    vi.setSystemTime(Date.now() + 91 * 86400_000); expect(await ask(t, "POST /phone/number", owner, { sim: "0712 000 009", tail: "000001" })).toEqual({ show: "0910 000 001" });
    await ask(t, "POST /phone/admin/shop", owner, { series: "0915", network: "telkom" }); expect(await ask(t, "GET /phone/look", owner, { number: "0915 123 456" })).toMatchObject({ where: "jamii", user: { id: amina } });
  });
  test("minutes are used first, then credit; what is left goes back; the book adds up", async () => {
    const { t, owner, amina } = await ready(); await fund(t, "2000000001", 10_000);
    const packs = (await ask(t, "GET /phone/shop", amina)).packs; expect(packs[0]).toMatchObject({ price: 20, same: 20, other: 10 });
    const buy = { id: packs[0].id, key: "key-00000001" }; await ask(t, "POST /phone/packs/buy#", amina, buy); await ask(t, "POST /phone/packs/buy#", amina, buy); expect(await wallet(t, "2000000001")).toBe(8_000);
    await ask(t, "POST /phone/credit/load#", amina, { amount: 10, key: "key-00000002" }); expect(await ask(t, "GET /phone/shop", amina)).toMatchObject({ credit: 10, bundles: [{ same: 20, other: 10 }] });
    // another network: 10 minutes from the pot, then credit
    const a = await ask(t, "POST /phone/calls", amina, { number: OUTSIDE }); expect(await ask(t, "GET /phone/shop", amina)).toMatchObject({ credit: 0, bundles: [] });
    await t.mutation(internal.jamii.phone.data.answered, { id: a.id }); vi.setSystemTime(Date.now() + 5 * 60_000);
    expect(await ask(t, "POST /phone/calls/:id/end", amina, {}, { id: a.id })).toMatchObject({ seconds: 300, cost: 0 }); expect(await ask(t, "GET /phone/shop", amina)).toMatchObject({ credit: 10, bundles: [{ same: 10, other: 5 }] });
    const b = await ask(t, "POST /phone/calls", amina, { number: OUTSIDE }); await t.mutation(internal.jamii.phone.data.answered, { id: b.id }); vi.setSystemTime(Date.now() + 6 * 60_000);
    expect(await ask(t, "POST /phone/calls/:id/end", amina, {}, { id: b.id })).toMatchObject({ seconds: 360, cost: 4 }); expect(await ask(t, "GET /phone/shop", amina)).toMatchObject({ credit: 6, bundles: [] });
    // the same network takes one minute for one minute
    await ask(t, "POST /phone/packs/buy#", amina, { ...buy, key: "key-00000003" }); const c = await ask(t, "POST /phone/calls", amina, { number: "0770 111 222" }); await t.mutation(internal.jamii.phone.data.answered, { id: c.id }); vi.setSystemTime(Date.now() + 5 * 60_000);
    await ask(t, "POST /phone/calls/:id/end", amina, {}, { id: c.id }); expect(await ask(t, "GET /phone/shop", amina)).toMatchObject({ credit: 6, bundles: [{ same: 15 }] });
    expect(await ask(t, "POST /phone/credit/back", amina)).toEqual({ back: 6 }); expect(await wallet(t, "2000000001")).toBe(5_600); expect(await book(t)).toEqual({ all: 0, escrow: 0 });
    await ask(t, "POST /phone/admin/practice", owner, { on: false }); await expect(ask(t, "POST /phone/packs/buy#", amina, { ...buy, key: "key-00000004" })).rejects.toThrow(/not open yet/);
  });
});
