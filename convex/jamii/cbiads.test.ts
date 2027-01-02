// @vitest-environment node
/** CBI and adverts: who sees which one, how often, hiding, the reasons, and the owner's page. */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { modules } from "../test.setup";
import * as adverts from "./adverts/data";
import { quality, rankAds, topicName, topicsOf } from "./cbi/adverts";
import type { Ad, Past, Viewer } from "./cbi/adverts";
import * as cbi from "./cbi/data";
import * as feed from "./social/feedManager";
import * as core from "./social/core";

const J = internal.jamii, AREAS = [[adverts.handlers, J.adverts.data], [cbi.handlers, J.cbi.data], [feed.handlers, J.social.feedManager]] as const;
type T = ReturnType<typeof convexTest>;
async function ask(t: T, key: string, userId?: string, body: unknown = {}, params: Record<string, string> = {}) {
  const [h, N] = AREAS.find(([x]) => key in x)!, a = { key, params, query: key.startsWith("GET") ? (body as Record<string, string>) : {}, bodyJson: JSON.stringify(body), appUrl: "", userId: userId as never };
  return JSON.parse("read" in h[key] ? await t.query(N.get, a) : await t.mutation(N.post, a));
}
const ad = (key: string, o: Partial<Ad> = {}): Ad => ({ key, seen: 200, taps: 4, cents: 30_000, ...o }), who = (o: Partial<Viewer> = {}): Viewer => ({ t: {}, town: "", personal: true, past: new Map(), ...o }), past = (o: Partial<Past>): Past => ({ today: 0, total: 0, taps: 0, hidden: false, ...o });
const order = (l: Ad[], v: Viewer) => rankAds(l, v, 3).map((a) => a.key);
const person = (t: T, n: number, roles = ["client"]) => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name: `P${n}`, roles, status: "active", pinFails: 0, lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000 } as never)) as Promise<Id<"ttUsers">>;
async function world() {
  const t = convexTest(schema, modules), owner = await person(t, 9, ["client", "admin"]), amina = await person(t, 1), HOLD = { ref: "x", account: "1", mode: "test" };
  const m = await t.run((ctx) => ctx.db.insert("ttMerchants", { ownerId: owner, name: "Mama Shop", kind: "shop", category: "Shop", verified: true, status: "active", country: "KE", currency: "KES", settlementMode: "WAAS", kycStatus: "approved", feePercent: 1, tillCode: "T1" } as never)) as Id<"ttMerchants">;
  const run = async (title: string, topic?: string) => t.run(async (ctx) => { const a = await ctx.db.insert("ttAdverts", { byId: owner, merchantId: m, title, topic, button: "Open", to: "/x", cents: 100, status: "on" }); return ctx.db.insert("ttAdRuns", { advertId: a, place: "feed", qty: 7, eachCents: 30_000, cents: 210_000, status: "on", from: "2020-01-01", to: "2999-01-01", seen: 0, taps: 0, plays: 0, hold: HOLD }); });
  return { t, owner, amina, run };
}

describe("CBI and adverts", () => {
  test("fit first, then quality; money helps only a little, and everybody gets a turn", () => {
    expect(order([ad("any"), ad("sports", { topic: "sports" })], who({ t: { "cat:sports": 8 } }))[0]).toBe("sports");
    expect(order([ad("poor", { taps: 0 }), ad("good", { taps: 20 })], who())[0]).toBe("good");
    expect(order([ad("rich", { cents: 9_000_000, taps: 1 }), ad("good", { cents: 10_000, taps: 16 })], who())[0]).toBe("good");
    expect(order([ad("often", { seen: 5000, taps: 100 }), ad("new", { seen: 0, taps: 0 })], who())[0]).toBe("new");
    expect(quality(0, 0)).toBeLessThan(quality(1000, 60));
  });
  test("a person sees one advert at most 3 times a day, and never after hiding it; another county is left out", () => {
    const v = who({ past: new Map([["a", past({ today: 3, total: 3 })], ["b", past({ hidden: true })], ["c", past({ today: 1, total: 1 })]]) }); expect(order([ad("a"), ad("b"), ad("c"), ad("d")], v)).toEqual(["d", "c"]);
    const l = [ad("kisumu", { county: "Kisumu" }), ad("nakuru", { county: "Nakuru" })]; expect(order(l, who({ town: "nakuru" }))).toEqual(["nakuru"]); expect(order(l, who({ town: "some village" })).length).toBe(2);
  });
  test("politics, religion and health are never used, and a person can switch personal adverts off", () => {
    for (const k of ["politics", "faith", "health", "church"]) { expect(topicsOf(k).filter((x) => !/lifestyle/.test(x))).toEqual([]); }
    expect(topicName("sports")).toBe("Sports"); const l = [ad("sports", { topic: "sports", taps: 3 }), ad("any", { taps: 12 })], t = { "cat:sports": 20 };
    expect(order(l, who({ t }))[0]).toBe("sports"); expect(order(l, who({ t, personal: false }))[0]).toBe("any");
  });
  test("the right advert comes first, says why, and goes away when hidden", async () => {
    const { t, owner, amina, run } = await world(), plain = await run("For all"), fit = await run("Football boots", "sports"); await t.run((ctx) => core.learn(ctx as never, amina, "pick", ["cat:sports", "wire:sports"]));
    expect((await ask(t, "GET /feed/why", amina, { t: "run", id: fit })).reasons[0]).toMatch(/did not switch on/); await ask(t, "POST /cbi/me", amina, { fitAds: true });
    const show = async (n = "1") => (await ask(t, "GET /adverts/show", amina, { place: "feed", n })).items.map((x: { run: string }) => x.run); expect(await show()).toEqual([fit]);
    const why = await ask(t, "GET /feed/why", amina, { t: "run", id: fit }); expect(why.reasons[0]).toMatch(/like Sports, and you seem to/); expect(why.reasons.at(-1)).toMatch(/does not know who you are/);
    for (let i = 0; i < 3; i++) await ask(t, "POST /adverts/hit/:id", amina, { what: "seen" }, { id: fit }); expect(await show("6")).toEqual([plain]); expect((await ask(t, "GET /adverts/show", undefined, { place: "feed", n: "6" })).items.length).toBe(2);
    await ask(t, "POST /cbi/ad", amina, { t: "run", id: plain }); expect(await show("6")).toEqual([]); await ask(t, "POST /cbi/ad", amina, { t: "run", id: plain, on: false }); expect(await show("6")).toEqual([plain]);
    await ask(t, "POST /cbi/me", amina, { fitAds: false }); expect(await ask(t, "GET /cbi/me", amina)).toMatchObject({ fitAds: false, asked: false }); expect((await ask(t, "GET /feed/why", amina, { t: "run", id: fit })).reasons[0]).toMatch(/did not switch on/);
    expect(await ask(t, "GET /adverts/reach", amina, { topic: "sports" })).toEqual({ people: null, asked: true });
    await ask(t, "POST /cbi/ad", amina, { t: "run", id: plain }); const a = await ask(t, "GET /cbi/admin", owner); expect(a.ads.find((x: { title: string }) => x.title === "For all").hidden).toBe(1); expect(a.likes).toEqual([]); expect(cbi.handlers["GET /cbi/admin"].who).toBe("admin"); expect(cbi.handlers["PUT /cbi/admin"].who).toBe("admin");
  });
  test("the owner sets the limit and can switch a station off", async () => {
    const { t, owner, amina, run } = await world(), a = await run("One"); await ask(t, "PUT /cbi/admin", owner, { cap: 1 }); await ask(t, "POST /adverts/hit/:id", amina, { what: "seen" }, { id: a }); expect((await ask(t, "GET /adverts/show", amina, { place: "feed" })).items).toEqual([]);
    await t.mutation(J.cbi.wire.save, { items: [{ id: "abcdefgh", src: "ntv-kenya", by: "NTV Kenya", topic: "news", title: "Some news today", at: Date.now(), views: 5 }] }); const n = async () => (await ask(t, "GET /cbi/wire", undefined, { topic: "news" })).items.length; expect(await n()).toBe(1);
    const id = (await ask(t, "GET /cbi/admin", owner)).sources.find((s: { clips: number }) => s.clips === 1).id; await ask(t, "PUT /cbi/admin", owner, { source: { id, on: false } }); expect(await n()).toBe(0); expect((await ask(t, "GET /cbi/admin", owner)).rules.cap).toBe(1);
    await expect(ask(t, "PUT /cbi/admin", owner, { source: { id: "nope", on: false } })).rejects.toThrow(/station/);
  });
});
