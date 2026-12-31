import { convexTest } from "convex-test";
import { beforeEach, describe, expect, test, vi } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import type { Id } from "../_generated/dataModel";
import { clean, handlers as errors } from "./care/errors";
import { handlers as reports } from "./care/reports";
import { handlers as market } from "./market/data";
import { handlers as social } from "./social/data";
import type { Handlers } from "./core/area";

type T = ReturnType<typeof convexTest>;
let n = 100;
const person = (t: T, name: string, roles = ["client"]): Promise<Id<"ttUsers">> => { const phone = `254712000${++n}`; return t.run((ctx) => ctx.db.insert("ttUsers", {
  phone, name, roles, status: "active", pinFails: 0, lang: "en", qrCode: `AQ${phone.slice(-9)}`, referralCode: `R${phone.slice(-6)}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
})); };
type Area = typeof internal.jamii.care.reports;
const AREA: Record<string, [Handlers, Pick<Area, "get" | "post">]> = {
  care: [{ ...reports }, internal.jamii.care.reports], err: [errors, internal.jamii.care.errors as unknown as Area], market: [market, internal.jamii.market.data as unknown as Area], social: [social, internal.jamii.social.data as unknown as Area],
};
async function ask(t: T, area: string, key: string, userId?: string, o: { body?: unknown; params?: Record<string, string>; query?: Record<string, string> } = {}) {
  const [h, N] = AREA[area], a = { key, params: o.params ?? {}, query: o.query ?? {}, bodyJson: JSON.stringify(o.body ?? {}), appUrl: "", ...(userId ? { userId } : {}) };
  const out = JSON.parse("read" in h[key] ? await t.query(N.get, a as never) : await t.mutation(N.post, a as never)); return out?.$created ?? out;
}
const report = (t: T, u: string, type: string, id: string, why = "scam", note?: string) => ask(t, "care", "POST /care/report", u, { body: { type, id, why, note } });
const list = async (t: T, u: string, tab = "open") => ask(t, "care", "GET /care/reports", u, { query: { tab } });
const decide = (t: T, u: string, body: object) => ask(t, "care", "POST /care/reports/decide", u, { body });
const notices = (t: T, u: Id<"ttUsers">) => t.run(async (ctx) => (await ctx.db.query("ttNotices").collect()).filter((x) => x.userId === u).map((x) => x.title));

async function world() {
  const t = convexTest(schema, modules), admin = await person(t, "OWNER", ["client", "admin"]), mod = await person(t, "MODI"), seller = await person(t, "SELLER"), a = await person(t, "ANN"), b = await person(t, "BEN"), c = await person(t, "CAT");
  const phone = (await t.run((ctx) => ctx.db.get("ttUsers", mod)))!.phone;
  await ask(t, "care", "POST /care/team", admin, { body: { phone: `0${phone.slice(3)}` } });
  const { shop, item, post } = await t.run(async (ctx) => {
    const shop = await ctx.db.insert("ttMarketShops", { ownerId: seller, name: "Good Shop", category: "general", status: "verified", auctioneer: "none", deliveryCents: 0, followers: 0 });
    const item = await ctx.db.insert("ttMarketItems", { shopId: shop, kind: "product", title: "Cheap phone", category: "electronics", priceCents: 100, images: [], attrs: "{}", status: "active", views: 0, sold: 0, saves: 0 });
    const post = await ctx.db.insert("ttSocialPosts", { userId: seller, body: "Send money first", media: [], likes: 0, comments: 0, hidden: false, personal: true });
    return { shop, item, post };
  });
  return { t, admin, mod, seller, a, b, c, shop, item, post };
}

describe("reports and moderators", () => {
  test("a report reaches the moderator, who takes the product down; the seller is told and cannot put it back alone", async () => {
    const { t, admin, mod, seller, a, item } = await world();
    expect((await t.run((ctx) => ctx.db.get("ttUsers", mod)))!.roles).toEqual(["client", "moderator"]);
    expect(await report(t, a, "item", item, "fake", "It is an empty box")).toEqual({ ok: true, already: false });
    expect((await report(t, a, "item", item)).already).toBe(true);
    expect(await notices(t, mod)).toContain("New report: Fake or not real"); expect(await notices(t, admin)).toEqual([]);
    const { items, admin: isAdmin } = await list(t, mod); expect(isAdmin).toBe(false);
    expect(items).toHaveLength(1); expect(items[0]).toMatchObject({ title: "Cheap phone", link: `/market/item/${item}`, count: 1, state: "shown", owner: { name: "SELLER" }, can: { hide: true, pause: true } });
    expect(items[0].reports[0]).toMatchObject({ why: "Fake or not real", note: "It is an empty box", from: null }); // never who sent it
    expect((await list(t, admin)).items[0].reports[0].from).toBe("ANN");
    await expect(decide(t, mod, { type: "item", id: item, action: "hide" })).rejects.toThrow(/Write why/);
    await decide(t, mod, { type: "item", id: item, action: "hide", note: "Not a real phone" });
    expect((await t.run((ctx) => ctx.db.get("ttMarketItems", item)))!.status).toBe("held");
    expect(await notices(t, seller)).toContain("Jamii took something down");
    await expect(ask(t, "market", "PATCH /market/items/:id", seller, { params: { id: item }, body: { status: "active" } })).rejects.toThrow(/after a report/);
    await expect(ask(t, "market", "GET /market/items/:id", a, { params: { id: item } })).rejects.toThrow(/not found/i);
    expect((await list(t, mod)).items).toEqual([]);
    const [done] = (await list(t, mod, "done")).items; expect(done).toMatchObject({ decided: { by: "MODI", what: "hide", why: "Not a real phone" }, reports: [{ note: "It is an empty box" }], can: { restore: true } });
    await decide(t, admin, { type: "item", id: item, action: "restore" });
    expect((await t.run((ctx) => ctx.db.get("ttMarketItems", item)))!.status).toBe("active");
  });

  test("what holds money goes to the owner; a moderator cannot decide it, nor anything about the team or about themselves", async () => {
    const { t, admin, mod, a, b, shop } = await world();
    await report(t, a, "shop", shop);
    expect((await list(t, mod)).items[0].can).toMatchObject({ hide: false });
    await expect(decide(t, mod, { type: "shop", id: shop, action: "hide", note: "Bad shop" })).rejects.toThrow(/Only the owner/);
    await decide(t, mod, { type: "shop", id: shop, action: "owner", note: "Three people lost money" });
    expect(await notices(t, admin)).toContain("A moderator needs your decision");
    await expect(decide(t, mod, { type: "shop", id: shop, action: "keep" })).rejects.toThrow(/Only the owner/);
    await decide(t, admin, { type: "shop", id: shop, action: "done" });
    await report(t, b, "user", mod); // about a moderator: straight to the owner
    const mine = (await list(t, mod, "owner")).items[0]; expect(mine.can).toMatchObject({ hide: false, pause: false });
    await expect(decide(t, mod, { type: "user", id: mod, action: "keep" })).rejects.toThrow(/Only the owner/);
    await expect(report(t, a, "user", a)).rejects.toThrow(/yours/);
    await expect(report(t, a, "user", b, "other")).rejects.toThrow(/few words/);
  });

  test("pausing stops posts and comments, and can be undone", async () => {
    const { t, mod, seller, a, post } = await world(), say = () => ask(t, "social", "POST /social/posts", seller, { body: { body: "Hello again", media: [] } });
    await ask(t, "social", "POST /social/posts/:id/report", a, { params: { id: post }, body: { reason: "Asks for money" } }); // the older address of posts ends in the same list
    expect((await list(t, mod)).items[0].reports[0].note).toBe("Asks for money");
    await expect(decide(t, mod, { type: "post", id: post, action: "pause", hours: 700, note: "Scam" })).rejects.toThrow(/7 days/);
    await decide(t, mod, { type: "post", id: post, action: "pause", hours: 24, note: "Asking for money first" });
    await expect(say()).rejects.toThrow(/cannot post/);
    await expect(ask(t, "social", "POST /social/posts/:id/comments", seller, { params: { id: post }, body: { body: "Hi" } })).rejects.toThrow(/cannot post/);
    await report(t, a, "user", seller); await decide(t, mod, { type: "user", id: seller, action: "restore" });
    expect((await say()).post ?? true).toBeTruthy();
  });

  test("three people hide a comment until somebody looks; keep brings it back", async () => {
    const { t, mod, seller, a, b, c, post } = await world(), k = await t.run((ctx) => ctx.db.insert("ttSocialComments", { target: `post:${post}`, userId: seller, body: "Rude words", hidden: false }));
    const hidden = async () => (await t.run((ctx) => ctx.db.get("ttSocialComments", k)))!.hidden;
    await report(t, a, "comment", k, "rude"); await report(t, b, "comment", k, "rude"); expect(await hidden()).toBe(false);
    await report(t, c, "comment", k, "rude"); expect(await hidden()).toBe(true);
    await decide(t, mod, { type: "comment", id: k, action: "keep" }); expect(await hidden()).toBe(false);
  });

  test("a moderator who is removed loses the role", async () => {
    const { t, admin, mod } = await world();
    expect((await ask(t, "care", "GET /care/team", admin)).items).toHaveLength(1);
    await ask(t, "care", "DELETE /care/team/:id", admin, { params: { id: mod } });
    expect((await t.run((ctx) => ctx.db.get("ttUsers", mod)))!.roles).toEqual(["client"]); expect((await ask(t, "care", "GET /care/team", admin)).items).toEqual([]);
    expect(reports["GET /care/reports"].who).toBe("moderator"); expect(reports["GET /care/team"].who).toBe("admin"); expect(errors["GET /care/errors"].who).toBe("admin");
  });
});

describe("error alerts", () => {
  beforeEach(() => { vi.useFakeTimers({ now: Date.parse("2026-12-31T09:00:00Z"), toFake: ["Date"] }); return () => vi.useRealTimers(); });
  const send = (t: T, message: string, place = "/market") => ask(t, "err", "POST /care/error", undefined, { body: { kind: "screen", message, place } });
  test("the same problem is one row; the owner is told once, then at ten times, and again when a fixed one is back", async () => {
    const t = convexTest(schema, modules), admin = await person(t, "OWNER", ["admin"]);
    for (let i = 0; i < 12; i++) { await send(t, "x is undefined"); vi.setSystemTime(Date.now() + 11 * 60_000); }
    const [e] = (await ask(t, "err", "GET /care/errors", admin)).items; expect(e).toMatchObject({ count: 12, place: "/market", message: "x is undefined" });
    expect(await notices(t, admin)).toEqual(["A screen did not load", "A screen did not load, 10 times"]);
    await ask(t, "err", "POST /care/errors/:id", admin, { params: { id: e.id }, body: { status: "fixed" } });
    await send(t, "x is undefined"); expect((await ask(t, "err", "GET /care/errors", admin)).items[0].count).toBe(1); expect(await notices(t, admin)).toHaveLength(3);
  });
  test("a flood is cut off, and alerts stay at one in ten minutes", async () => {
    const t = convexTest(schema, modules), admin = await person(t, "OWNER", ["admin"]);
    for (let i = 0; i < 60; i++) await send(t, `problem ${"abcdefghij"[i % 10]}${"klmnop"[Math.floor(i / 10)]}`);
    expect((await ask(t, "err", "GET /care/errors", admin)).items).toHaveLength(40); expect(await notices(t, admin)).toHaveLength(1);
  });
  test("nothing about a person is kept", () => {
    expect(clean("React error #31; visit https://react.dev/errors/31?args[]=x", 200)).toBe("React error #31; visit /errors/31");
    const x = clean("Failed for ann@example.com +254 712 345 678 at https://jamii.example/t/ABC?k=SECRETTOKEN1234567890 id k57a9b8c7d6e5f4g3h2j1k0m9n", 500);
    expect(x).not.toMatch(/ann@|712|SECRET|k57a/); expect(x).toContain("/t/ABC");
  });
});
