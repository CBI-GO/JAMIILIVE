/** The Jamii Wallet book, and what Olefi and Reawap send us. */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import { hmacHex } from "./core/olefi";
import { move } from "./core/ledger";
import type { Order } from "./core/olefi";

type T = ReturnType<typeof convexTest>;
const L = internal.jamii.core.ledger, M = internal.jamii.core.moneyOut;
const KEYS = { OLEFI_URL: "https://pay.example.com", OLEFI_CLIENT_ID: "client", OLEFI_AUTH_KEY: "secret", OLEFI_ACCOUNT_CODE: "JAMII", OLEFI_PAYOUTS: "on" };
const connect = () => { for (const [k, v] of Object.entries(KEYS)) vi.stubEnv(k, v); };
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const person = (t: T, phone: string, account: string) => t.run((ctx) => ctx.db.insert("ttUsers", { phone, name: `P${account}`, roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: account, referralCode: account, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000, waasAccount: account, waasStatus: "active", phoneProof: "whatsapp" }));
const A = "2000000001", B = "2000000002";
const give = (t: T, to: string, cents: number, ref = `in:${to}`) => t.run((ctx) => move(ctx as never, { ref, from: "OLEFI", to, cents, kind: "in" }));
const has = (t: T, account: string) => t.query(L.balanceOf, { account });
const order = (cents: number, to: Order["to"]): Order => ({ account: A, cents, to, note: "Send" });
const out = (t: T, reference: string, o: Order) => t.mutation(M.begin, { reference, area: "wallet", refId: "none", ok: true, message: "", order: o, sent: { dir: "out", kind: "send", title: "Send", account: A, cents: o.cents }, simulateFail: false });
const total = (t: T) => t.run(async (ctx) => (await ctx.db.query("ttLedger").collect()).reduce((s, l) => s + l.cents, 0));
/** A message signed the way Olefi signs. */
async function olefiSays(t: T, body: Record<string, unknown>, o: { key?: string; at?: number } = {}) {
  const raw = JSON.stringify(body), Timestamp = new Date(o.at ?? Date.now()).toISOString(), Nonce = "n1", path = "/olefi/callback";
  return t.fetch(path, { method: "POST", body: raw, headers: { Timestamp, Nonce, Signature: await hmacHex(o.key ?? KEYS.OLEFI_AUTH_KEY, `POST${path}${Timestamp}${Nonce}${raw}`) } });
}
const paid = (ref: string, amount: number, more: object = {}) => ({ transactiontype: "C2B", transactionstatus: "SUCCESS", merchantreference: ref, amount, msisdn: "254711000111", providerreference: `P${ref}`, ...more });

describe("the book", () => {
  test("every movement adds up to zero, happens once, and never goes below zero", async () => {
    const t = convexTest(schema, modules);
    expect(await give(t, A, 10_000)).toBe("done"); expect(await give(t, A, 10_000)).toBe("again"); expect(await has(t, A)).toBe(100);
    expect(await t.run((ctx) => move(ctx as never, { ref: "x", from: A, to: B, cents: 10_001, kind: "wallet" }))).toBe("short");
    expect(await t.run((ctx) => move(ctx as never, { ref: "y", from: A, to: B, cents: 2_500, kind: "wallet" }))).toBe("done");
    expect([await has(t, A), await has(t, B), await total(t)]).toEqual([75, 25, 0]);
    for (const cents of [0, -5, 1.5, NaN]) await expect(t.run((ctx) => move(ctx as never, { ref: `bad${cents}`, from: A, to: B, cents, kind: "wallet" }))).rejects.toThrow();
    vi.advanceTimersByTime(1000); await t.mutation(L.check, {}); expect(await t.query(L.lastCheck, {})).toMatchObject({ ok: true, at_olefi: 100, wallets: 100 });
  });
  test("test money does not become real money when the keys are saved", async () => {
    const t = convexTest(schema, modules); await give(t, A, 500_000); expect(await has(t, A)).toBe(5000); connect(); expect(await has(t, A)).toBe(0);
  });
});

describe("money out", () => {
  test("JamiiTap to another wallet arrives at once", async () => {
    const t = convexTest(schema, modules); await person(t, "254711000111", A); await person(t, "254711000112", B); await give(t, A, 10_000);
    expect(await out(t, "R1", order(4_000, { kind: "jamii", account: B }))).toMatchObject({ state: "done" }); expect([await has(t, A), await has(t, B)]).toEqual([60, 40]);
    expect(await out(t, "R2", order(7_000, { kind: "jamii", account: B }))).toMatchObject({ state: "refused" }); expect(await out(t, "R3", order(100, { kind: "jamii", account: "2999999999" }))).toMatchObject({ state: "refused" });
    expect([await has(t, A), await has(t, B), await total(t)]).toEqual([60, 40, 0]);
  });
  test("to M-Pesa: out of the wallet first, gone when Olefi says paid, back when it says failed", async () => {
    const t = convexTest(schema, modules); connect(); await person(t, "254711000111", A); await give(t, A, 10_000);
    for (const r of ["R1", "R2"]) expect(await out(t, r, order(4_000, { kind: "phone", number: "254711000111" }))).toMatchObject({ state: "send" });
    expect(await out(t, "R3", order(4_000, { kind: "phone", number: "254711000111" }))).toMatchObject({ state: "refused" }); expect(await has(t, A)).toBe(20);
    await olefiSays(t, paid("R1", 40, { transactiontype: "B2C" })); await olefiSays(t, paid("R1", 40, { transactiontype: "B2C" })); expect(await has(t, A)).toBe(20);
    await olefiSays(t, { transactiontype: "B2C", transactionstatus: "FAILED", merchantreference: "R2", amount: 40 }); await olefiSays(t, { transactiontype: "B2C", transactionstatus: "FAILED", merchantreference: "R2", amount: 40 });
    expect([await has(t, A), await total(t)]).toEqual([60, 0]); vi.advanceTimersByTime(1000); await t.mutation(L.check, {}); expect(await t.query(L.lastCheck, {})).toMatchObject({ on_the_way: 0, at_olefi: 60, wallets: 60, ok: true });
  });
});

describe("messages from Olefi", () => {
  const waiting = (t: T, ref: string, cents: number) => t.mutation(M.register, { ref, kind: "in", area: "wallet", refId: "none", account: A, cents });
  test("a top-up is written once, with the amount that really came", async () => {
    const t = convexTest(schema, modules); connect(); await person(t, "254711000111", A); await waiting(t, "JM1", 10_000);
    await olefiSays(t, paid("JM1", 90)); await olefiSays(t, paid("JM1", 90)); expect([await has(t, A), await total(t)]).toEqual([90, 0]);
  });
  test("a wrong key, an old message, or no keys at all: nothing happens", async () => {
    const t = convexTest(schema, modules); connect(); await person(t, "254711000111", A); await waiting(t, "JM1", 10_000);
    expect((await olefiSays(t, paid("JM1", 100), { key: "guess" })).status).toBe(200); await olefiSays(t, paid("JM1", 100), { at: Date.now() - 6 * 60_000 }); await olefiSays(t, { ...paid("JM1", 100), transactionstatus: "MANUAL_REVIEW" });
    expect(await has(t, A)).toBe(0); vi.unstubAllEnvs(); await olefiSays(t, paid("JM1", 100), { key: "secret" }); expect(await has(t, A)).toBe(0);
  });
  test("money nobody asked for: to the wallet it names, or to the admin's list", async () => {
    const t = convexTest(schema, modules); connect(); await person(t, "254711000111", A);
    await olefiSays(t, paid("X1", 50, { billrefnumber: A })); await olefiSays(t, paid("X2", 30, { billrefnumber: "hello" })); expect(await has(t, A)).toBe(50);
    vi.advanceTimersByTime(1000); await t.mutation(L.check, {}); expect(await t.query(L.lastCheck, {})).toMatchObject({ unknown: 30, wallets: 50, at_olefi: 80, ok: true });
  });
  test("a prompt that got no clear answer is asked about, never given up", async () => {
    const t = convexTest(schema, modules); connect(); await person(t, "254711000111", A); await waiting(t, "JM7", 10_000);
    const asked: Array<{ url: string; h: Headers }> = []; vi.stubGlobal("fetch", async (url: string, i: RequestInit) => { asked.push({ url: String(url), h: new Headers(i.headers) }); return Response.json({ status: 200, transactionstatus: "SUCCESS", merchantreference: "JM7", amount: 100, providerreference: "Q1" }); });
    await t.action(internal.jamii.core.webhooks.look, { ref: "JM7", kind: "C2B", attempt: 9 }); expect(await has(t, A)).toBe(100);
    expect(asked[0].url).toBe("https://pay.example.com/api/v1/query?merchantreference=JM7&accountcode=JAMIIC2B");
    expect(asked[0].h.get("Signature")).toBe(await hmacHex("secret", `POST/api/v1/query${asked[0].h.get("Timestamp")}${asked[0].h.get("Nonce")}`));
  });
});

describe("messages from Reawap", () => {
  const says = async (t: T, body: object, secret = "whsec", at = Date.now()) => { const raw = JSON.stringify(body), s = String(Math.floor(at / 1000)); return t.fetch("/reawap/webhook", { method: "POST", body: raw, headers: { "reawap-signature": `t=${s},v1=${await hmacHex(secret, `${s}.${raw}`)}` } }); };
  test("only signed and fresh ones are read", async () => {
    const t = convexTest(schema, modules); const e = { type: "message.delivered", data: { id: "m1" } };
    expect((await says(t, e)).status).toBe(403); // no secret saved: nobody is trusted
    vi.stubEnv("REAWAP_WEBHOOK_SECRET", "whsec"); expect((await says(t, e, "guess")).status).toBe(403); expect((await says(t, e, "whsec", Date.now() - 10 * 60_000)).status).toBe(403);
    await t.run((ctx) => ctx.db.insert("ttOutbox", { phone: "254711000111", text: "x", status: "sent", tries: 1, dueAt: 0, reawapId: "m1" })); expect((await says(t, e)).status).toBe(200);
    expect((await t.run((ctx) => ctx.db.query("ttOutbox").first()))?.tick).toBe("delivered");
  });
});
