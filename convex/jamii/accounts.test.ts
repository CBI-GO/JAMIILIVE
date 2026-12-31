/** The owner account, and the switch for the demo data. */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import { requestIntoWallet } from "./core/olefi";
import { sendWhatsApp } from "./core/reawap";
import { normalizePhone, realPhone } from "./lib";
import type { Handlers } from "./core/area";

const OWNER_EMAIL = "owner@example.com", OWNER_PHONE = "254700000001";
beforeEach(() => { vi.stubEnv("OWNER_EMAIL", OWNER_EMAIL); vi.stubEnv("OWNER_PHONE", OWNER_PHONE); });
afterEach(() => { vi.unstubAllEnvs(); });

type T = ReturnType<typeof convexTest>;
const A = internal.jamii.accounts, pass = (t: T, sub: string, email: string, emailVerified = true) => t.mutation(A.createGooglePass, { tokenHash: `h_${sub}`, sub, email, emailVerified, name: "Karuga Ngathia" });
const setup = (t: T, sub: string, n = 1) => t.mutation(A.ownerSetup, { hxHash: `h_${sub}`, pinHash: `pin${n}`, sessionHash: `s_${sub}_${n}` });
const customer = (t: T, phone: string, more: object = {}) => t.run((ctx) => ctx.db.insert("ttUsers", { phone, name: "MARY WANJIKU", roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: `Q${phone}`, referralCode: phone.slice(-6), networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000, ...more }));
const ask = async (t: T, area: "more" | "market" | "social" | "feedManager" | "live" | "seats" | "cover" | "events" | "feed", method: string, path: string, o: { userId?: string; body?: unknown; params?: Record<string, string>; query?: Record<string, string> } = {}) => {
  const M = { more: internal.jamii.more.data, market: internal.jamii.market.data, social: internal.jamii.social.data, feedManager: internal.jamii.social.feedManager, live: internal.jamii.social.live, seats: internal.jamii.travel.seats, cover: internal.jamii.cover.data, events: internal.jamii.events.data, feed: internal.jamii.social.feed }[area];
  const a = { key: `${method} ${path}`, params: o.params ?? {}, query: o.query ?? {}, bodyJson: JSON.stringify(o.body ?? {}), appUrl: "", userId: o.userId as never };
  const { handlers } = (await { more: () => import("./more/data"), market: () => import("./market/data"), social: () => import("./social/data"), feedManager: () => import("./social/feedManager"), live: () => import("./social/live"), seats: () => import("./travel/seats"), cover: () => import("./cover/data"), events: () => import("./events/data"), feed: () => import("./social/feed") }[area]()) as { handlers: Handlers };
  return JSON.parse("read" in handlers[a.key] ? await t.query(M.get, a) : await t.mutation((M as typeof internal.jamii.more.data).post, a));
};
const owner = async (t: T) => { await pass(t, "own", OWNER_EMAIL); return (await setup(t, "own")).user.id; };
const loadAll = async (t: T, userId: string) => { const d = await ask(t, "more", "GET", "/market/admin/demo", { userId }); for (const a of d.areas) await ask(t, "more", "POST", "/market/admin/demo", { userId, body: { step: a.key } }); await ask(t, "more", "POST", "/market/admin/demo/mode", { userId, body: { on: true } }); };

describe("the owner account", () => {
  test("the owner's Google email opens it: admin only, no other role", async () => {
    const t = convexTest(schema, modules), h = await pass(t, "own", OWNER_EMAIL.toUpperCase());
    expect(h).toMatchObject({ owner: true, phone: OWNER_PHONE, hasPin: false });
    const r = await setup(t, "own"); expect(r.user).toMatchObject({ phone: OWNER_PHONE, roles: ["admin"] });
    const me = await t.query(A.me, { userId: r.user.id }); expect(me.user).toMatchObject({ owner: true }); expect(me.merchants).toEqual([]);
    // signs out and in again: still the owner, with the PIN
    expect(await pass(t, "own2", "someone@example.com")).toMatchObject({ owner: false });
    const l = await t.query(A.pinLoginLookup, { phone: OWNER_PHONE, hxHash: "h_own" }), again = await t.mutation(A.pinLoginResult, { userId: l.userId, ok: true, hxHash: "h_own", sessionHash: "s_again" });
    expect(again).toMatchObject({ user: { roles: ["admin"] } });
  });
  test("a customer account with this number becomes the owner account", async () => {
    const t = convexTest(schema, modules), id = await customer(t, OWNER_PHONE, { roles: ["client", "merchant"], pinHash: "old" }); await t.run((ctx) => ctx.db.insert("ttSessions", { tokenHash: "old", userId: id, expiresAt: "2099-01-01T00:00:00Z" }));
    await pass(t, "own", OWNER_EMAIL); const r = await setup(t, "own"); expect(r.user.id).toBe(id); expect(r.user.roles).toEqual(["admin"]);
    expect(await t.query(A.sessionUser, { tokenHash: "old" })).toBeNull();
  });
  test("with real money, the number alone, or another Google account, never opens it", async () => {
    for (const [k, v] of Object.entries({ OLEFI_URL: "https://pay.example.com", OLEFI_CLIENT_ID: "c", OLEFI_AUTH_KEY: "k", OLEFI_ACCOUNT_CODE: "JAMII" })) vi.stubEnv(k, v);
    const t = convexTest(schema, modules); await owner(t); await pass(t, "thief", "thief@example.com"); await pass(t, "liar", OWNER_EMAIL, false);
    for (const hxHash of [undefined, "h_thief", "h_liar"]) {
      await expect(t.query(A.pinLoginLookup, { phone: OWNER_PHONE, hxHash })).rejects.toThrow(); // start tells nothing about the owner
      if (hxHash) expect(await t.query(A.start, { phone: OWNER_PHONE, hxHash })).toMatchObject({ exists: false, hasPin: false, name: null });
      await expect(t.mutation(A.issueCode, { phone: OWNER_PHONE, purpose: "pin_reset", hxHash, codeHash: "x" })).rejects.toThrow();
    }
    await expect(setup(t, "thief")).rejects.toThrow(); await expect(setup(t, "liar")).rejects.toThrow();
    await pass(t, "other", OWNER_EMAIL); await expect(setup(t, "other", 2)).rejects.toThrow(); // same email, another sign-in: refused after the first time
  });
  test("the owner's number with another Google account opens a new account of its own, never the owner's", async () => {
    const t = convexTest(schema, modules), own = await owner(t), P = OWNER_PHONE; await pass(t, "guest", "guest@example.com");
    await t.mutation(A.issueCode, { phone: P, purpose: "signup", hxHash: "h_guest", codeHash: "right", proof: "whatsapp" });
    const c = await t.mutation(A.verifyCode, { phone: P, purpose: "signup", hxHash: "h_guest", codeHash: "right", checkTokenHash: "tok" }); expect(c).toMatchObject({ number: `${P}02` });
    const r = await t.mutation(A.setup, { checkId: c.checkId!, checkTokenHash: "tok", pinHash: "g", hxHash: "h_guest", sessionHash: "g", firstName: "Guest", lastName: "Person" });
    expect(r.user).toMatchObject({ phone: `${P}02`, roles: ["client"] }); expect(r.user.id).not.toBe(own);
    expect(await t.run((ctx) => ctx.db.get("ttUsers", own))).toMatchObject({ phone: P, googleSub: "own", pinHash: "pin1", roles: ["admin"] });
  });
  test("the owner's email cannot open a customer account, and an old link is taken off", async () => {
    const t = convexTest(schema, modules), id = await customer(t, "254799000001", { googleSub: "own", roles: ["client", "admin"] }); await owner(t);
    const u = await t.run((ctx) => ctx.db.get("ttUsers", id)); expect(u?.googleSub).toBeUndefined(); expect(u?.roles).toEqual(["client"]);
    await expect(t.query(A.start, { phone: "254799000001", hxHash: "h_own" })).rejects.toThrow();
  });
  test("without OWNER_EMAIL and OWNER_PHONE there is no owner account", async () => {
    vi.stubEnv("OWNER_PHONE", ""); const t = convexTest(schema, modules);
    expect(await pass(t, "own", OWNER_EMAIL)).toMatchObject({ owner: false }); await expect(setup(t, "own")).rejects.toThrow();
  });
});

describe("Google, then the phone, then a PIN", () => {
  const LIVE = { OLEFI_URL: "https://pay.example.com", OLEFI_CLIENT_ID: "c", OLEFI_AUTH_KEY: "k", OLEFI_ACCOUNT_CODE: "JAMII" };
  const live = () => { for (const [k, v] of Object.entries(LIVE)) vi.stubEnv(k, v); };
  const P = "254711000111", code = (t: T, sub: string, purpose: string, proof = "whatsapp", phone = P) => t.mutation(A.issueCode, { phone, purpose, hxHash: `h_${sub}`, codeHash: "right", proof });
  const verify = (t: T, sub: string, purpose: string, codeHash = "right") => t.mutation(A.verifyCode, { phone: P, purpose, hxHash: `h_${sub}`, codeHash, checkTokenHash: `t_${sub}` });
  const finish = async (t: T, sub: string, checkId: string, more: object = {}) => t.mutation(A.setup, { checkId, checkTokenHash: `t_${sub}`, pinHash: "p1", hxHash: `h_${sub}`, sessionHash: `s_${sub}_${Math.random()}`, firstName: "Mary", lastName: "Wanjiku", ...more });
  const join = async (t: T, sub: string) => { await pass(t, sub, `${sub}@example.com`); await code(t, sub, "signup"); const c = await verify(t, sub, "signup"); return (await finish(t, sub, c.checkId!)).user; };

  test("nothing works without Google", async () => {
    const t = convexTest(schema, modules); await customer(t, P, { pinHash: "p" });
    for (const hxHash of [undefined, "h_nobody"]) {
      await expect(t.query(A.start, { phone: P, hxHash })).rejects.toThrow(/GOOGLE_REQUIRED/);
      await expect(t.query(A.pinLoginLookup, { phone: P, hxHash })).rejects.toThrow(/GOOGLE_REQUIRED/);
      await expect(t.mutation(A.issueCode, { phone: P, purpose: "signup", hxHash, codeHash: "x" })).rejects.toThrow(/GOOGLE_REQUIRED/);
    }
  });
  test("a new person: code, name and PIN, and next time only the PIN", async () => {
    const t = convexTest(schema, modules); live(); const u = await join(t, "mary"); expect(u).toMatchObject({ phone: P, name: "MARY WANJIKU", roles: ["client"], hasPin: true });
    expect(await pass(t, "mary", "mary@example.com").catch(() => null)).toBeTruthy();
    expect(await t.query(A.start, { phone: P, hxHash: "h_mary" }).catch((e) => e.message)).toBeTruthy();
    await t.run(async (ctx) => { for (const x of await ctx.db.query("ttGooglePasses").collect()) await ctx.db.delete("ttGooglePasses", x._id); });
    expect(await pass(t, "mary", "mary@example.com")).toMatchObject({ linked: true, hasPin: true, phone: P });
    const l = await t.query(A.pinLoginLookup, { phone: P, hxHash: "h_mary" }); expect(l.pinHash).toBe("p1");
    expect(await t.mutation(A.pinLoginResult, { userId: l.userId, ok: true, hxHash: "h_mary", sessionHash: "again" })).toMatchObject({ user: { phone: P } });
  });
  test("the same phone with another Google account: a new, separate account, and the first is not touched", async () => {
    const t = convexTest(schema, modules); live(); const mary = await join(t, "mary"); await pass(t, "john", "john@example.com");
    const fresh = () => t.run(async (ctx) => { for (const x of await ctx.db.query("ttOtps").collect()) await ctx.db.delete("ttOtps", x._id); });
    expect(await t.query(A.start, { phone: P, hxHash: "h_john" })).toMatchObject({ exists: false, hasPin: false, name: null }); // nothing about Mary
    await expect(t.query(A.pinLoginLookup, { phone: P, hxHash: "h_john" })).rejects.toThrow(/BAD_PIN/);
    await expect(t.query(A.pinLoginLookup, { phone: `${P}02`, hxHash: "h_john" })).rejects.toThrow(/BAD_PIN/);
    await expect(code(t, "john", "pin_reset")).rejects.toThrow(/NO_ACCOUNT/); // Mary's PIN cannot be changed
    await expect(code(t, "john", "signup")).rejects.toThrow(/OTP_THROTTLED/); await fresh(); await t.run(async (ctx) => { for (const x of await ctx.db.query("ttGooglePasses").collect()) if (x.sub === "john") await ctx.db.delete("ttGooglePasses", x._id); }); // codes are counted for the phone, whoever asks
    const john = await join(t, "john"); expect(john.phone).toBe(`${P}02`); expect(john.id).not.toBe(mary.id);
    for (const [sub, id] of [["mary", mary.id], ["john", john.id]] as const) expect((await t.query(A.pinLoginLookup, { phone: P, hxHash: `h_${sub}` })).userId).toBe(id); // the Google account decides
    await fresh(); expect((await join(t, "ann")).phone).toBe(`${P}03`);
    // a Google account keeps one phone
    await expect(t.query(A.start, { phone: "254711000222", hxHash: "h_john" })).rejects.toThrow(/GOOGLE_LINKED/);
    // a suspended person gets no new account with another Google account
    await t.run((ctx) => ctx.db.patch("ttUsers", mary.id, { status: "suspended" })); await pass(t, "again", "again@example.com");
    await expect(t.query(A.start, { phone: P, hxHash: "h_again" })).rejects.toThrow(/SUSPENDED/);
  });
  test("account numbers: messages and prompts go to the real phone", async () => {
    live(); vi.stubEnv("REAWAP_API_KEY", "k"); const sent: string[] = [];
    vi.stubGlobal("fetch", async (_: string, o?: { body?: string }) => { sent.push(String(o?.body ?? "")); return new Response(JSON.stringify({ id: "1" }), { status: 200 }); });
    try {
      await sendWhatsApp(`${P}02`, "hi"); expect(JSON.parse(sent[0])).toMatchObject({ to: `+${P}` });
      sent.length = 0; await requestIntoWallet({ receiverAccount: "W", phone: `${P}02`, amountKes: 10, networkCode: "63902", reference: "R", description: "D" }).catch(() => null);
      expect(sent.join()).toContain(P); expect(sent.join()).not.toContain(`${P}02`);
    } finally { vi.unstubAllGlobals(); }
    expect(normalizePhone("0711 000 111 02")).toBe("25471100011102"); expect(realPhone("25471100011102")).toBe(P); expect(realPhone(P)).toBe(P);
    for (const bad of ["07110001111", "071100011101", "071100011111", "0711000111020"]) expect(() => normalizePhone(bad)).toThrow();
  });
  test("five wrong PINs lock it; forgot PIN opens it again and signs out everybody else", async () => {
    const t = convexTest(schema, modules); live(); await join(t, "mary"); const l = await t.query(A.pinLoginLookup, { phone: P, hxHash: "h_mary" });
    await t.run((ctx) => ctx.db.insert("ttSessions", { tokenHash: "old", userId: l.userId, expiresAt: "2099-01-01T00:00:00Z" }));
    for (let i = 0; i < 5; i++) await t.mutation(A.pinLoginResult, { userId: l.userId, ok: false, hxHash: "h_mary", sessionHash: `w${i}` });
    await expect(t.query(A.pinLoginLookup, { phone: P, hxHash: "h_mary" })).rejects.toThrow(/PIN_LOCKED/);
    await t.run(async (ctx) => { for (const x of await ctx.db.query("ttOtps").collect()) await ctx.db.delete("ttOtps", x._id); }); // no 30-second wait in a test
    await code(t, "mary", "pin_reset"); const c = await verify(t, "mary", "pin_reset"); await finish(t, "mary", c.checkId!, { pinHash: "p2" });
    expect((await t.query(A.pinLoginLookup, { phone: P, hxHash: "h_mary" })).pinHash).toBe("p2");
    expect(await t.query(A.sessionUser, { tokenHash: "old" })).toBeNull();
  });
  test("wrong codes run out, and a used check cannot be used again", async () => {
    const t = convexTest(schema, modules); await pass(t, "mary", "mary@example.com"); await code(t, "mary", "signup");
    for (let i = 0; i < 5; i++) expect(await verify(t, "mary", "signup", "wrong")).toMatchObject({ code: "OTP_INVALID" });
    expect(await verify(t, "mary", "signup")).toMatchObject({ code: "OTP_LOCKED" });
    await expect(code(t, "mary", "signup")).rejects.toThrow(/OTP_THROTTLED/);
  });
  test("a code shown on the screen never opens a proven account, and ends when real money starts", async () => {
    const t = convexTest(schema, modules); await customer(t, P, { pinHash: "p", phoneProof: "kes1" }); await pass(t, "thief", "thief@example.com");
    await expect(code(t, "thief", "signup", "screen")).rejects.toThrow(/WHATSAPP_NOT_READY/);
    const t2 = convexTest(schema, modules); await pass(t2, "mary", "mary@example.com"); await code(t2, "mary", "signup", "screen"); const c = await verify(t2, "mary", "signup"); const r = await finish(t2, "mary", c.checkId!, { sessionHash: "test-days" });
    expect(await t2.query(A.sessionUser, { tokenHash: "test-days" })).toMatchObject({ id: r.user.id });
    live(); expect(await t2.query(A.sessionUser, { tokenHash: "test-days" })).toBeNull(); await expect(t2.query(A.pinLoginLookup, { phone: P, hxHash: "h_mary" })).rejects.toThrow(/PHONE_RECHECK/);
  });
  test("an account from the old app opens after a WhatsApp code and keeps its own data", async () => {
    const t = convexTest(schema, modules); live(); const id = await customer(t, P, { pinHash: "old", phoneProof: "kes1", name: "KEPT NAME", verifiedAt: "2026-01-01T00:00:00Z", waasAccount: "2000000001", waasStatus: "active" });
    await pass(t, "mary", "mary@example.com"); expect(await t.query(A.start, { phone: P, hxHash: "h_mary" })).toMatchObject({ exists: true, hasPin: false, name: null });
    await code(t, "mary", "signup"); const c = await verify(t, "mary", "signup"), r = await finish(t, "mary", c.checkId!); expect(r.user.id).toBe(id);
    expect(await t.run((ctx) => ctx.db.get("ttUsers", id))).toMatchObject({ googleSub: "mary", waasAccount: "2000000001", pinHash: "p1", verifiedAt: "2026-01-01T00:00:00Z" });
  });
});

describe("demo data", () => {
  test("on: at least 10 in every area. off: every row is gone and real ones stay", async () => {
    const t = convexTest(schema, modules), me = await owner(t), real = await customer(t, "254711000222", { pinHash: "p" }), seller = await customer(t, "254711000333");
    const shop = await t.run((ctx) => ctx.db.insert("ttMarketShops", { ownerId: seller, name: "Real Shop", category: "food", status: "verified", auctioneer: "none", deliveryCents: 0, followers: 0 }));
    const item = await t.run((ctx) => ctx.db.insert("ttMarketItems", { shopId: shop, kind: "product", title: "Real bread", category: "food", priceCents: 5000, images: [], attrs: "{}", status: "active", views: 0, sold: 0, saves: 0 }));
    const tables = Object.keys(schema.tables) as Array<keyof typeof schema.tables>, count = () => t.run(async (ctx) => { const o: Record<string, number> = {}; for (const k of tables) if (!["ttAudit", "ttSessions", "ttGooglePasses"].includes(k)) o[k] = (await ctx.db.query(k as "ttUsers").collect()).length; return o; });
    const before = await count(), glance = await ask(t, "market", "GET", "/market/admin/glance", { userId: me });
    expect(await ask(t, "more", "GET", "/discover/status")).toEqual({ demo: false });
    await loadAll(t, me);

    const s = await ask(t, "more", "GET", "/discover/status"); expect(s).toMatchObject({ demo: true, members: 10000 });
    const items = async (q: Record<string, string>) => (await ask(t, "market", "GET", "/market/items", { query: { limit: "60", ...q } })).total as number;
    for (const c of ["phones", "electronics", "fashion", "beauty", "home", "food", "farm", "vehicles", "houses", "land", "services", "professionals", "health", "education", "art", "other"]) expect(await items({ category: c }), c).toBeGreaterThanOrEqual(10);
    expect(await items({ kind: "auction" })).toBeGreaterThanOrEqual(10);
    for (const c of ["shop", "food", "fashion", "electronics", "beauty", "home", "services", "professional", "real_estate", "auto", "farm", "health", "education", "events", "auctioneer", "other"]) expect((await ask(t, "market", "GET", "/market/shops", { query: { category: c } })).shops.length, c).toBeGreaterThanOrEqual(10);
    const ev = await t.run((ctx) => ctx.db.query("ttEventsEvents").collect()); for (const c of ["music", "sports", "church", "business", "education", "community", "party", "food", "tech", "other"]) expect(ev.filter((e) => e.category === c && e.overAt > new Date().toISOString()).length, c).toBeGreaterThanOrEqual(10);
    const n = await count(); for (const k of ["ttSocialProfiles", "ttSocialPosts", "ttSocialComments", "ttSocialGroups", "ttSocialStories", "ttSocialBoosts", "ttSocialJobs", "ttSocialVideos", "ttSocialStreams", "ttSocialChannels", "ttMarketAds", "ttTravelOperators", "ttTravelTrips", "ttMerchants", "ttBusinessOffers", "ttErpProducts", "ttSchoolsPeople", "ttSchoolsClasses", "ttCoopMembers", "ttTravelDrivers", "ttCreditPartners"]) expect(n[k], k).toBeGreaterThanOrEqual(10);
    for (const kind of ["bus", "shuttle", "matatu", "train", "flight"]) expect((await ask(t, "seats", "GET", "/travel/search", { query: { kind } })).items.length, kind).toBeGreaterThanOrEqual(10);
    for (const kind of ["insurance", "pension"]) expect((await ask(t, "cover", "GET", "/cover/partners", { userId: real })).items.filter((x: { kind: string; is_demo: boolean }) => x.kind === kind && x.is_demo).length).toBeGreaterThanOrEqual(10);

    // the feeds work, for visitors and for members
    for (const userId of [undefined, real]) { const f = await ask(t, "feedManager", "GET", "/feed/home", { userId }); expect(f.items.length).toBeGreaterThan(8); const so = await ask(t, "feedManager", "GET", "/social/now", { userId }); expect(so.items.length).toBeGreaterThan(5); }
    expect((await ask(t, "feedManager", "GET", "/social/reels")).items.length).toBeGreaterThan(5); expect((await ask(t, "feed", "GET", "/search", { query: { q: "pilau" } }))).toBeTruthy(); expect((await ask(t, "live", "GET", "/live/home", { userId: real })).live.length).toBeGreaterThanOrEqual(10);

    // nothing in it can be bought, booked or joined, and nobody in it can be written to
    const pick = await t.run(async (ctx) => { const g = (await ctx.db.query("ttMarketItems").collect()).find((x) => x._id !== item && x.kind === "product")!, trip = (await ctx.db.query("ttTravelTrips").first())!, who = (await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", "example:p001")).first())!, plan = (await ctx.db.query("ttCoverPartners").first())!, lender = (await ctx.db.query("ttCreditPartners").first())!; return { item: g._id, trip: trip._id, who: who._id, event: (await ctx.db.query("ttEventsEvents").first())!._id, plan: plan._id, lender: lender._id }; });
    await expect(ask(t, "market", "POST", "/market/cart", { userId: real, body: { itemId: pick.item, qty: 1 } })).rejects.toThrow(/example/); await expect(t.mutation(internal.jamii.travel.seats.book, { userId: real, tripId: pick.trip, seats: ["1"], passengers: [{ name: "Mary" }] })).rejects.toThrow(/example/);
    await expect(ask(t, "events", "POST", "/social/events/:id/join", { userId: real, params: { id: pick.event }, body: {} })).rejects.toThrow(/example/); await expect(ask(t, "cover", "POST", "/cover/plans#", { userId: real, body: { partnerId: pick.plan, amount: 50 } })).rejects.toThrow(/example/); await expect(ask(t, "cover", "POST", "/credit/share", { userId: real, body: { partnerId: pick.lender } })).rejects.toThrow(/example/);
    await expect(ask(t, "social", "POST", "/profiles/u/:id/message", { userId: real, params: { id: pick.who } })).rejects.toThrow(/example/); expect((await ask(t, "market", "POST", "/market/cart", { userId: real, body: { itemId: item, qty: 1 } }))).toBeTruthy(); await ask(t, "market", "POST", "/market/cart", { userId: real, body: { itemId: item, qty: 0, set: true } });

    // the owner's own numbers count real people only
    expect((await ask(t, "market", "GET", "/market/admin/glance", { userId: me })).counts).toEqual(glance.counts);
    expect((await ask(t, "cover", "GET", "/pilot/stats", { userId: me })).totals).toMatchObject({ users: 3, businesses: 0, drivers: 0, farmers: 0 });

    // three weeks later the demo still has buses and events
    vi.useFakeTimers({ now: Date.now() + 21 * 864e5, toFake: ["Date"] }); await t.mutation(internal.jamii.more.data.demoFresh, {}); expect((await ask(t, "seats", "GET", "/travel/search", { query: { kind: "bus" } })).items.length).toBeGreaterThanOrEqual(10); expect(await items({ kind: "auction" })).toBeGreaterThanOrEqual(10); vi.useRealTimers();

    // a real person followed, liked and commented. Off takes that away with the example, and leaves the real rows
    const post = await t.run(async (ctx) => (await ctx.db.query("ttSocialPosts").withIndex("by_isDemo", (q) => q.eq("isDemo", true)).first())!._id); await ask(t, "social", "POST", "/social/posts/:id/like", { userId: real, params: { id: post } }); await ask(t, "social", "POST", "/engage/:kind/:id/follow", { userId: real, params: { kind: "u", id: pick.who }, body: { on: true } });
    let turns = 0; for (; turns < 20; turns++) if ((await ask(t, "more", "DELETE", "/market/admin/demo", { userId: me })).done) break; expect(turns).toBeLessThan(12);
    const after = await count(); for (const k of ["ttSocialInterests"]) { delete after[k]; delete before[k]; } expect(after).toEqual(before); expect(await ask(t, "more", "GET", "/discover/status")).toEqual({ demo: false });
    // and on again
    await loadAll(t, me); expect((await ask(t, "more", "GET", "/market/admin/demo", { userId: me }))).toMatchObject({ on: true, loaded: true });
  }, 120_000);
});