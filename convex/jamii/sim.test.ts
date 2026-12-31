// @vitest-environment node
/** Joining with a Jamii SIM (practice), customer care, and what happens to a person's ID photos. */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { modules } from "../test.setup";
import { maskId, scrub } from "./core/papers";
import { handlers, luhn, practiceCard, readCard } from "./phone/sim";

const M = internal.jamii.phone.sim;
type T = ReturnType<typeof convexTest>;
async function ask(t: T, key: string, userId: Id<"ttUsers">, body: unknown = {}, params: Record<string, string> = {}) {
  const a = { key, params, query: {}, bodyJson: JSON.stringify(body), appUrl: "", userId };
  return JSON.parse("read" in handlers[key] ? await t.query(M.get, a) : await t.mutation(M.post, a));
}
const person = (t: T, n: number, o: object = {}) => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name: `P${n}`, roles: ["client"], status: "active", pinHash: "x", pinFails: 0, lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 70000, dailyLimit: 100000, phoneVerifiedAt: "2026-01-01", username: `p${n}`, usernameLower: `p${n}`, waasStatus: "active", waasAccount: `JW${n}`, ...o }));
async function joined(t: T, u: Id<"ttUsers">, tail = "345678", second = "254722000001") {
  await ask(t, "POST /sim/start", u, { kind: "esim", adult: true }); await ask(t, "POST /sim/number", u, { tail }); await ask(t, "POST /sim/id", u, { sample: "good" }); await ask(t, "POST /sim/second/save#", u, { number: second }); await ask(t, "POST /sim/finish", u);
}
describe("jamii sim, practice", () => {
  test("only the owner and chosen people; every step in order; five tries; a refused ID does not pass", async () => {
    const t = convexTest(schema, modules), boss = await person(t, 9, { roles: ["client", "admin"] }), a = await person(t, 1), b = await person(t, 2);
    expect(await ask(t, "GET /sim/me", a)).toEqual({ allowed: false }); await expect(ask(t, "POST /sim/start", a, { kind: "esim", adult: true })).rejects.toThrow(/not open/);
    await ask(t, "POST /sim/testers", boss, { who: "@P1" }); await ask(t, "POST /sim/testers", boss, { who: "0712000002" });
    await expect(ask(t, "POST /sim/start", a, { kind: "card", adult: false })).rejects.toThrow(/18/); await ask(t, "POST /sim/start", a, { kind: "card", adult: true });
    await joined(t, b, "111222"); const no = await ask(t, "POST /sim/try", a, { tail: "111222" }); expect(no).toMatchObject({ free: false, left: 4 }); expect(no.ideas.length).toBeGreaterThan(3);
    for (let i = 0; i < 4; i++) await ask(t, "POST /sim/try", a, { tail: `90000${i}` }); await expect(ask(t, "POST /sim/try", a, { tail: "900009" })).rejects.toThrow(/5 tries/);
    await expect(ask(t, "POST /sim/number", a, { tail: "111222" })).rejects.toThrow(/taken/); await ask(t, "POST /sim/number", a, { tail: "900001" }); expect((await ask(t, "GET /sim/me", a)).step).toBe("card");
    await expect(ask(t, "POST /sim/finish", a)).rejects.toThrow(/missing/);
    const card = practiceCard(1); expect(luhn(card)).toBe(true); await expect(ask(t, "POST /sim/card", a, { card: card.slice(0, -1) + ((Number(card.slice(-1)) + 1) % 10) })).rejects.toThrow(/digit is wrong/); await ask(t, "POST /sim/card", a, { card: card.replace(/(\d{4})/g, "$1 ") });
    expect((await ask(t, "POST /sim/id", a, { sample: "young" })).$refuse.message).toMatch(/under 18/); expect((await ask(t, "GET /sim/me", a)).step).toBe("id"); await ask(t, "POST /sim/id", a, { sample: "good" });
    expect((await ask(t, "GET /sim/me", a)).sim).toMatchObject({ idMask: "1*****78", name: "Wanjiku Sample" }); await expect(ask(t, "POST /sim/second/ask#", a, { number: "0910900001" })).rejects.toThrow(/not your Jamii number/);
    expect((await ask(t, "POST /sim/second/ask#", a, { number: "0712000001" })).known).toBe(true); expect((await ask(t, "POST /sim/second/ask#", a, { number: "0712000002" })).known).toBe(false);
    await ask(t, "POST /sim/second/save#", a, { number: "254712000001" }); await ask(t, "POST /sim/finish", a); expect((await ask(t, "GET /sim/me", a)).step).toBe("ready");
    expect(await t.run((ctx) => ctx.db.query("ttPhoneNumbers").collect())).toEqual([]);   // no real number was made: nothing can call it
    expect(() => readCard("8925403000000000000")).toThrow();
  });
  test("customer care sees nothing without the code, everything is written down, and the person can block", async () => {
    const t = convexTest(schema, modules), boss = await person(t, 9, { roles: ["client", "admin"] }), a = await person(t, 1), c = await person(t, 3, { roles: ["client", "moderator"] }), c2 = await person(t, 4, { roles: ["client", "moderator"] });
    await ask(t, "POST /sim/testers", boss, { who: "@p1" }); await joined(t, a); expect(Object.entries(handlers).filter(([k]) => k.includes("/care/")).every(([, h]) => h.who === "moderator")).toBe(true);
    const v = await ask(t, "POST /sim/care/ask#", c, { number: "0910 345 678", why: "Lost the phone" }); expect(v.show).toBe("0722 ••• 001");
    await expect(ask(t, "GET /sim/care/:id", c, {}, { id: v.id })).rejects.toThrow(/ended/); await ask(t, "POST /sim/care/open#", c, { id: v.id }); await expect(ask(t, "GET /sim/care/:id", c2, {}, { id: v.id })).rejects.toThrow(/not found/i);
    expect(await ask(t, "GET /sim/care/:id", c, {}, { id: v.id })).toMatchObject({ name: "Wanjiku Sample", idMask: "1*****78", second: "0722 ••• 001" });
    await ask(t, "POST /sim/block", a); await expect(ask(t, "POST /sim/secret#", a)).rejects.toThrow(/blocked/); await ask(t, "POST /sim/care/:id/do", c, { act: "unblock" }, { id: v.id }); await ask(t, "POST /sim/care/:id/do", c, { act: "end" }, { id: v.id });
    await expect(ask(t, "POST /sim/care/:id/do", c, { act: "block" }, { id: v.id })).rejects.toThrow(/ended/); expect((await ask(t, "GET /sim/me", a)).log.map((l: { what: string }) => l.what)).toEqual(["unblocked", "blocked", "opened", "asked", "made"]);
    await ask(t, "POST /sim/again", a); expect(await t.run(async (ctx) => [(await ctx.db.query("ttSims").collect()).length, (await ctx.db.query("ttSimLog").collect()).length, (await ctx.db.query("ttSimVisits").collect()).length])).toEqual([0, 0, 0]);
  });
  test("a person's ID photos are deleted after the answer; business papers stay; photos are closed without a registration number", async () => {
    const t = convexTest(schema, modules), boss = await person(t, 9, { roles: ["client", "admin"] }), a = await person(t, 1); expect(maskId("12345678")).toBe("1*****78");
    expect(await ask(t, "GET /id/open", a)).toEqual({ open: false }); await expect(ask(t, "POST /sim/photos", boss, { odpc: "" })).rejects.toThrow(); await ask(t, "POST /sim/photos", boss, { odpc: "ODPC-TEST" }); expect(await ask(t, "GET /id/open", a)).toEqual({ open: true });
    const put = (area: string, refId: string) => t.run(async (ctx) => ctx.db.insert("ttKycPapers", { requestId: `K-${area}`, area, refId, name: "P1", idNumber: "12345678", status: "waiting", files: [{ label: "ID", type: "image/png", storageId: await ctx.storage.store(new Blob(["x"])) }] }));
    const one = await put("wallet", a), two = await put("business", "m"); const files = await t.run(async (ctx) => (await ctx.db.query("ttKycPapers").collect()).map((k) => k.files[0].storageId));
    await t.mutation(internal.jamii.core.papers.decide, { adminId: boss, id: one, ok: false, why: "Not clear" }); await t.run((ctx) => scrub(ctx, "K-business"));
    expect(await t.run((ctx) => ctx.db.get("ttKycPapers", one))).toMatchObject({ status: "rejected", idNumber: "1*****78", files: [] }); expect(await t.run((ctx) => ctx.storage.getUrl(files[0]))).toBeNull();
    expect((await t.run((ctx) => ctx.db.get("ttKycPapers", two)))?.files).toHaveLength(1); expect(await t.run((ctx) => ctx.storage.getUrl(files[1]))).not.toBeNull();
  });
});
