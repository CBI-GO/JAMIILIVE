// @vitest-environment node
/** Bookings, adverts, endorsements, the newsroom, voicemail and switchboards, group moderators, and spelling help in search. */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { modules } from "../test.setup";
import * as adverts from "./adverts/data";
import * as chat from "./chat/data";
import * as calls from "./chat/calls";
import { balanceCents } from "./core/ledger";
import * as news from "./news/data";
import * as pros from "./pros/data";
import { slotsFor } from "./pros/slots";
import { apart, matcher, spell } from "./social/spell";
import * as voice from "./voice/data";
import { missingPapers, papersFor } from "./business/papers";

type T = ReturnType<typeof convexTest>; type U = Id<"ttUsers">; type M = Id<"ttMerchants">;
const J = internal.jamii, AREAS = [[pros.handlers, J.pros.data], [adverts.handlers, J.adverts.data], [news.handlers, J.news.data], [voice.handlers, J.voice.data], [calls.handlers, J.chat.calls], [chat.handlers, J.chat.data]] as const;
beforeEach(() => { vi.useFakeTimers({ now: new Date("2026-06-10T09:00:00Z") }); }); afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const person = (t: T, n: number, name: string, o: Record<string, unknown> = {}): Promise<U> => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name, verifiedName: name, verifiedAt: "2026-01-01", roles: ["client"], status: "active", lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000, pinFails: 0, waasStatus: "active", waasAccount: `200000000${n}`, ...o })) as never;
const shop = (t: T, owner: U, n: number, name: string, o: Record<string, unknown> = {}): Promise<M> => t.run(async (ctx) => { const id = await ctx.db.insert("ttMerchants", { ownerId: owner, name, kind: "shop", category: "Services", verified: true, status: "active", country: "KE", currency: "KES", settlementMode: "WAAS", kycStatus: "approved", feePercent: 1, tillCode: `T${n}`, waasAccount: `700000000${n}`, ...o }); await ctx.db.insert("ttMerchantMembers", { merchantId: id, userId: owner, role: "owner", status: "active" }); return id; }) as never;
async function ask(t: T, key: string, userId: string, body: unknown = {}, params: Record<string, string> = {}, merchantId?: string) {
  const [h, N] = AREAS.find(([x]) => key in x)!, a = { key, params, query: key.startsWith("GET") ? (body as Record<string, string>) : {}, bodyJson: JSON.stringify(body), appUrl: "", userId: userId as never, ...(merchantId ? { merchantId: merchantId as never } : {}) };
  const out = JSON.parse("read" in h[key] ? await t.query(N.get, a) : await t.mutation(N.post, a)); return out && "$created" in out ? out.$created : out;
}
const fund = (t: T, number: string, cents: number) => t.run(async (ctx) => { await ctx.db.insert("ttWallets", { number, mode: "test", cents }); await ctx.db.insert("ttLedger", { ref: `seed:${number}`, mode: "test", number, cents, after: cents, kind: "seed", day: "2026-06-10" }); await ctx.db.insert("ttLedger", { ref: `seed:${number}`, mode: "test", number: "OLEFI", cents: -cents, kind: "seed", day: "2026-06-10" }); });
const has = (t: T, number: string) => t.run((ctx) => balanceCents(ctx as never, number, "test"));
const book = (t: T) => t.run(async (ctx) => (await ctx.db.query("ttLedger").collect()).reduce((s, l) => ({ all: s.all + l.cents, escrow: s.escrow + (l.number === "ESCROW" ? l.cents : 0) }), { all: 0, escrow: 0 }));
const HOURS = [1, 2, 3, 4, 5, 6, 0].map((day) => ({ day, from: "09:00", to: "17:00" })), MIN = 60_000;
async function world() {
  const t = convexTest(schema, modules), owner = await person(t, 9, "OWNER", { roles: ["client", "admin"] }), amina = await person(t, 1, "AMINA"), brian = await person(t, 2, "BRIAN");
  const jamii = await shop(t, owner, 1, "Jamii"), law = await shop(t, brian, 2, "Brian Advocates", { bizCategory: "professional" }); vi.stubEnv("JAMII_MERCHANT_ID", jamii);
  await fund(t, "2000000001", 1_000_000); await fund(t, "7000000002", 1_000_000); return { t, owner, amina, brian, law };
}

describe("bookings", () => {
  test("free times follow the hours, the rest between bookings and what is taken", () => {
    const now = Date.parse("2026-06-10T09:00:00Z"), days = slotsFor({ hours: [{ day: 4, from: "09:00", to: "11:00" }], gap: 0, ahead: 7 } as never, 60, [{ startsAt: Date.parse("2026-06-11T06:00:00Z"), endsAt: Date.parse("2026-06-11T07:00:00Z") }] as never, now), all = days.flatMap((d: { times: number[] }) => d.times);
    expect(all.length).toBeGreaterThan(0); expect(all).not.toContain(Date.parse("2026-06-11T06:00:00Z")); expect(all).toContain(Date.parse("2026-06-11T07:00:00Z"));
  });
  test("the client pays into safety, the business is paid when it is done, Jamii keeps 5%", async () => {
    const { t, amina, law, brian } = await world(); await ask(t, "PUT /pros/desk", brian, { title: "Advocate", on: true, hours: HOURS, gap: 0, ahead: 14 }, {}, law);
    await ask(t, "POST /pros/desk/services", brian, { name: "Consultation", price: 1000, minutes: 60, how: "video", on: true }, {}, law);
    const list = await ask(t, "GET /pros", amina), id = list.items[0].id, page = await ask(t, "GET /pros/:id", amina, {}, { id }), s = page.services[0], times = await ask(t, "GET /pros/:id/times", amina, { service: s.id }, { id }), at = times.days.flatMap((d: { times: number[] }) => d.times)[8];
    await expect(ask(t, "POST /pros/:id/book#", amina, { service: s.id, at, cents: 50_000, agree: true, version: 1 }, { id })).rejects.toThrow(/price/);
    const b = await ask(t, "POST /pros/:id/book#", amina, { service: s.id, at, cents: 100_000, agree: true, version: 1 }, { id }); expect(await has(t, "2000000001")).toBe(900_000);
    await expect(ask(t, "POST /pros/:id/book#", amina, { service: s.id, at, cents: 100_000, agree: true, version: 1 }, { id })).rejects.toThrow(/took that time/);
    await expect(ask(t, "POST /pros/bookings/:id/ok", amina, {}, { id: b.id })).rejects.toThrow(/not started/); vi.setSystemTime(at + 61 * MIN);
    await ask(t, "POST /pros/desk/bookings/:id/done", brian, {}, { id: b.id }, law); vi.setSystemTime(at + 26 * 60 * MIN); await t.mutation(J.pros.data.tick, {}); await t.mutation(J.pros.data.tick, {});
    expect([await has(t, "7000000002"), await has(t, "7000000001")]).toEqual([1_095_000, 5_000]); expect(await book(t)).toEqual({ all: 0, escrow: 0 });
  });
  test("cancelled in time gives all back; a problem waits for Jamii; other people see nothing", async () => {
    const { t, owner, amina, law, brian } = await world(); await ask(t, "PUT /pros/desk", brian, { title: "Advocate", on: true, hours: HOURS, gap: 0, ahead: 14 }, {}, law); await ask(t, "POST /pros/desk/services", brian, { name: "Letter", price: 500, minutes: 30, how: "office", on: true }, {}, law);
    const id = (await ask(t, "GET /pros", amina)).items[0].id, s = (await ask(t, "GET /pros/:id", amina, {}, { id })).services[0], times = (await ask(t, "GET /pros/:id/times", amina, { service: s.id }, { id })).days.flatMap((d: { times: number[] }) => d.times), take = (at: number) => ask(t, "POST /pros/:id/book#", amina, { service: s.id, at, cents: 50_000, agree: true, version: 1 }, { id });
    const a = await take(times[40]); await expect(ask(t, "POST /pros/bookings/:id/cancel", brian, {}, { id: a.id })).rejects.toThrow(/not found/); await ask(t, "POST /pros/bookings/:id/cancel", amina, {}, { id: a.id }); expect(await has(t, "2000000001")).toBe(1_000_000);
    const b = await take(times[10]); vi.setSystemTime(times[10] + 40 * MIN); await ask(t, "POST /pros/bookings/:id/problem", amina, { why: "Nobody was there" }, { id: b.id }); vi.setSystemTime(times[10] + 90 * 60 * MIN); await t.mutation(J.pros.data.tick, {});
    expect((await book(t)).escrow).toBe(50_000); await ask(t, "POST /pros/admin/problems/:id", owner, { pay: false }, { id: b.id }); expect(await has(t, "2000000001")).toBe(1_000_000); expect(await book(t)).toEqual({ all: 0, escrow: 0 });
  });
  test("each business is asked for the papers of its own kind", () => { const all = papersFor("professional", "law").filter((p) => p.must).map((p) => p.key); expect(all).toContain("licence"); expect(missingPapers("professional", "law", all.filter((k) => k !== "licence"))).toMatchObject([{ by: "Law Society of Kenya" }]); expect(missingPapers("food", "kibanda", ["id_front", "id_back"]).map((p) => p.key)).not.toContain("registration"); });
});

describe("adverts", () => {
  test("Jamii's places are paid by the day: stopping early gives the other days back", async () => {
    const { t, owner, amina, brian, law } = await world(), o = await ask(t, "GET /adverts/options", brian); expect(o.places.find((p: { key: string }) => p.key === "feed").price).toBe(300);
    const make = (total: number) => ask(t, "POST /adverts#", brian, { merchantId: law, title: "Free first talk", days: 10, places: ["feed", "news"], total });
    await expect(make(100)).rejects.toThrow(/price/i); await expect(ask(t, "POST /adverts#", amina, { merchantId: law, title: "Not mine", days: 1, places: ["feed"], total: 300 })).rejects.toThrow(/owner or a manager/);
    const { id } = await make(4500); expect(await has(t, "7000000002")).toBe(550_000); expect((await ask(t, "GET /adverts/show", amina, { place: "feed" })).items).toEqual([]);
    await ask(t, "POST /adverts/admin/:id", owner, { ok: true }, { id }); const shown = (await ask(t, "GET /adverts/show", amina, { place: "feed" })).items; expect(shown[0]).toMatchObject({ title: "Free first talk", business: "Brian Advocates" });
    await ask(t, "POST /adverts/hit/:id", amina, { what: "seen" }, { id: shown[0].run }); await ask(t, "POST /adverts/hit/:id", amina, { what: "tap" }, { id: shown[0].run });
    vi.setSystemTime(Date.now() + 2 * 864e5); await ask(t, "POST /adverts/:id/stop", brian, {}, { id }); // third day
    expect([await has(t, "7000000002"), await has(t, "7000000001")]).toEqual([1_000_000 - 135_000, 135_000]); expect(await book(t)).toEqual({ all: 0, escrow: 0 });
    expect((await ask(t, "GET /adverts/mine", brian)).items[0].runs[0]).toMatchObject({ seen: 1, taps: 1, status: "stopped" }); expect((await ask(t, "GET /adverts/show", amina, { place: "feed" })).items).toEqual([]);
  });
  test("a refused advert gives everything back; a finished one is Jamii's", async () => {
    const { t, owner, brian, law } = await world(), make = () => ask(t, "POST /adverts#", brian, { merchantId: law, title: "Offer", days: 2, places: ["home"], total: 1000 }), a = await make();
    await ask(t, "POST /adverts/admin/:id", owner, { ok: false, note: "No prices" }, { id: a.id }); expect(await has(t, "7000000002")).toBe(1_000_000);
    const b = await make(); await ask(t, "POST /adverts/admin/:id", owner, { ok: true }, { id: b.id }); vi.setSystemTime(Date.now() + 2 * 864e5); await t.mutation(J.adverts.data.tick, {}); await t.mutation(J.adverts.data.tick, {}); expect(await has(t, "7000000001")).toBe(100_000); expect(await book(t)).toEqual({ all: 0, escrow: 0 });
  });
  test("a station is paid for the plays it really did, 80% of them", async () => {
    const { t, amina, brian, law } = await world(), { ch } = await t.run(async (ctx) => { const h = await ctx.db.insert("ttMediaHouses", { ownerId: amina, name: "Pwani Media", status: "active" }); return { ch: await ctx.db.insert("ttSocialChannels", { ownerId: amina, houseId: h, name: "Pwani FM", kind: "radio", status: "active", country: "KE", rank: 1, membersOnly: false, category: "General", rateCard: JSON.stringify([{ name: "Morning 30s", seconds: 30, price: 500, per: "play" }]) }) }; });
    const { id } = await ask(t, "POST /adverts#", brian, { merchantId: law, title: "Call us", days: 1, places: [], stations: [{ id: ch, rate: "Morning 30s", plays: 4 }], total: 2000 }), run = (await ask(t, "GET /adverts/station/:id", amina, {}, { id: ch })).items[0].id;
    await expect(ask(t, "POST /adverts/runs/:id/:act", brian, {}, { id: run, act: "accept" })).rejects.toThrow(); await ask(t, "POST /adverts/runs/:id/:act", amina, {}, { id: run, act: "accept" });
    await ask(t, "POST /air/:id", amina, { day: "2026-06-10", at: "07:15", kind: "advert", title: "Call us", run }, { id: ch }); const sheet = await ask(t, "GET /air/:id", amina, { day: "2026-06-10" }, { id: ch }); await ask(t, "POST /air/items/:id/:act", amina, {}, { id: sheet.items[0].id, act: "played" }); await expect(ask(t, "POST /air/items/:id/:act", amina, {}, { id: sheet.items[0].id, act: "played" })).rejects.toThrow(/Already/);
    await ask(t, "POST /adverts/runs/:id/:act", amina, {}, { id: run, act: "played" }); await ask(t, "POST /adverts/:id/stop", brian, {}, { id });
    expect([await has(t, "2000000001") - 1_000_000, await has(t, "7000000001"), await has(t, "7000000002")]).toEqual([80_000, 20_000, 900_000]); expect(await book(t)).toEqual({ all: 0, escrow: 0 });
  });
  test("an endorsement is paid three days after the post, and only for the creator's own post", async () => {
    const { t, amina, brian, law } = await world(), { id } = await ask(t, "POST /adverts/deals#", brian, { merchantId: law, creatorId: amina, brief: "One post about our free first talk", pay: 1000 }), go = (u: string, act: string, b = {}) => ask(t, "POST /adverts/deals/:id/:act", u, b, { id, act });
    const mk = (u: U) => t.run((ctx) => ctx.db.insert("ttSocialPosts", { userId: u, body: "They helped me", media: [], likes: 0, comments: 0, hidden: false, personal: true })); const other = await mk(brian), mine = await mk(amina);
    await expect(go(amina, "post", { postId: mine })).rejects.toThrow(/cannot be done/); await go(amina, "accept"); await expect(go(amina, "post", { postId: other })).rejects.toThrow(/your own/); await go(amina, "post", { postId: mine }); await expect(go(brian, "cancel")).rejects.toThrow();
    expect(await ask(t, "GET /adverts/paid/:id", brian, {}, { id: mine })).toMatchObject({ business: "Brian Advocates" }); vi.setSystemTime(Date.now() + 3.1 * 864e5); await t.mutation(J.adverts.data.tick, {}); await t.mutation(J.adverts.data.tick, {});
    expect([await has(t, "2000000001"), await has(t, "7000000001")]).toEqual([1_090_000, 10_000]); expect(await book(t)).toEqual({ all: 0, escrow: 0 });
  });
});

describe("newsroom", () => {
  test("a reporter writes, only an editor publishes, corrections stay visible, live reports get updates", async () => {
    const { t, amina, brian, owner } = await world(), h = await t.run(async (ctx) => { const id = await ctx.db.insert("ttMediaHouses", { ownerId: amina, name: "Pwani Media", status: "active" }); await ctx.db.insert("ttMediaStaff", { houseId: id, userId: brian, role: "Reporter", perms: ["write_news"], status: "active" }); return id; });
    const s = { houseId: h, title: "Rain in Kilifi", body: "It rained all night.", topic: "Weather", kind: "live", send: true }; await expect(ask(t, "POST /news/stories", owner, s)).rejects.toThrow(/reporters/);
    const { id } = await ask(t, "POST /news/stories", brian, s), act = (u: string, a: string, b = {}) => ask(t, "POST /news/stories/:id/:act", u, b, { id, act: a }); expect((await ask(t, "GET /news", owner)).items).toEqual([]); await expect(act(brian, "publish")).rejects.toThrow(/editor/); await expect(ask(t, "GET /news/:id", owner.replace(/.$/, "x"), {}, { id })).rejects.toThrow();
    await act(amina, "back", { note: "Add the place" }); await ask(t, "POST /news/stories", brian, { ...s, id }); await act(amina, "publish"); await ask(t, "POST /news/:id/updates", brian, { text: "Road closed", key: true }, { id }); await act(amina, "correct", { note: "It is Malindi, not Kilifi" });
    expect(await ask(t, "GET /news/:id", owner, {}, { id })).toMatchObject({ status: "published", updates: [{ text: "Road closed", by: "BRIAN" }], fixes: [{ text: "It is Malindi, not Kilifi" }] }); await expect(ask(t, "POST /news/stories", brian, { ...s, id })).rejects.toThrow(/with the editor/); await act(brian, "end"); await expect(ask(t, "POST /news/:id/updates", brian, { text: "More" }, { id })).rejects.toThrow(/not open/);
    const j = await ask(t, "GET /news/desk", brian); expect(j.houses[0]).toMatchObject({ role: "reporter", numbers: { published: 1 } });
  });
});

describe("numbers, voicemail, switchboard and groups", () => {
  test("away: the call does not ring, the caller leaves a message in the chat", async () => {
    const { t, amina, brian } = await world(), c = await ask(t, "POST /chat/direct", amina, { userId: brian }), ring = (o = {}) => ask(t, "POST /chat/:id/calls", amina, { kind: "voice", ...o }, { id: c.id });
    await ask(t, "PUT /voice/line", brian, { key: "254712000002", away: true, status: { text: "In court until 4", hours: 5 } }); await expect(ring()).rejects.toThrow(/leave a message/); await expect(ask(t, "PUT /voice/line", amina, { key: "254712000002", away: false })).rejects.toThrow(/not your number/);
    expect(await ask(t, "GET /voice/of/:chatId", amina, {}, { chatId: c.id })).toMatchObject({ away: true, status: { text: "In court until 4" } }); await ask(t, "POST /voice/of/:chatId/leave", amina, { url: "https://x.convex.cloud/api/storage/a", secs: 9 }, { chatId: c.id });
    expect(await ask(t, "GET /voice/me", brian)).toMatchObject({ unheard: 1, mails: [{ secs: 9, from: { name: "AMINA" } }] }); vi.setSystemTime(Date.now() + 6 * 3600_000); expect((await ask(t, "GET /voice/of/:chatId", amina, {}, { chatId: c.id })).status).toBeNull();
    await ask(t, "PUT /voice/line", brian, { key: "254712000002", away: false }); expect(await ring()).toHaveProperty("id");
  });
  test("a second number has its own chat and name; the switchboard sends the caller to another number", async () => {
    const { t, owner, amina, brian } = await world(); await t.run((ctx) => ctx.db.insert("ttPhoneLinks", { number: "254733111222", userId: brian })); await ask(t, "PUT /voice/line", brian, { key: "254733111222", name: "Shop", menuOn: true, menu: [{ label: "Sales", number: "0712000009" }, { label: "Outside", number: "0722111222" }] });
    const main = await ask(t, "POST /chat/direct", amina, { phone: "0712000002" }), sh = await ask(t, "POST /chat/direct", amina, { phone: "0733111222" }); expect(sh.id).not.toBe(main.id); await ask(t, "POST /chat/:id/messages", amina, { kind: "text", body: "Open today?" }, { id: sh.id });
    expect((await ask(t, "GET /chat/inbox", brian, { line: "254733111222" })).items).toMatchObject([{ id: sh.id, line: "Shop" }]); expect((await ask(t, "GET /chat/inbox", amina, { line: "main" })).items.find((x: { id: string }) => x.id === sh.id).line).toBe("0733 111 222");
    await expect(ask(t, "POST /chat/:id/calls", amina, { kind: "voice" }, { id: sh.id })).rejects.toThrow(/Choose who/); expect(await ask(t, "POST /chat/:id/calls", amina, { kind: "voice" }, { id: main.id })).toHaveProperty("id");
    expect(await ask(t, "POST /voice/of/:chatId/press", amina, { key: 1 }, { chatId: sh.id })).toMatchObject({ where: "jamii", label: "Sales" }); expect(await ask(t, "POST /voice/of/:chatId/press", amina, { key: 2 }, { chatId: sh.id })).toMatchObject({ where: "phone", number: "0722 111 222" }); expect(owner).toBeTruthy();
  });
  test("moderators quiet and ban; blocked words, links and slow mode hold for members only", async () => {
    const { t, owner, amina, brian } = await world(), g = await ask(t, "POST /chat/groups", owner, { name: "Kilifi", members: [amina, brian] }), id = g.id, say = (u: string, body: string) => ask(t, "POST /chat/:id/messages", u, { kind: "text", body }, { id }), rule = (u: string, who: string, act: string) => ask(t, "POST /chat/:id/members/:userId/rule", u, { act }, { id, userId: who });
    await expect(ask(t, "PUT /chat/:id/rules", amina, { noLinks: true }, { id })).rejects.toThrow(/admins/); await rule(owner, amina, "moderator"); await ask(t, "PUT /chat/:id/rules", amina, { noLinks: true, words: ["scam"], slowS: 30 }, { id });
    await expect(say(brian, "see www.x.com")).rejects.toThrow(/Links/); await expect(say(brian, "a SCAM")).rejects.toThrow(/word/); await say(brian, "hello"); await expect(say(brian, "again")).rejects.toThrow(/Slow/); vi.setSystemTime(Date.now() + 31_000); await say(brian, "again"); await say(amina, "https://ok.com"); await say(amina, "ok");
    vi.setSystemTime(Date.now() + 60_000); await rule(amina, brian, "quiet"); await expect(say(brian, "hey")).rejects.toThrow(/paused/); await expect(rule(amina, owner, "ban")).rejects.toThrow(/admin/); await expect(rule(brian, amina, "ban")).rejects.toThrow();
    await rule(amina, brian, "ban"); await expect(say(brian, "hey")).rejects.toThrow(); expect((await ask(t, "POST /chat/:id/members", owner, { userIds: [brian] }, { id })).added).toBe(0); await rule(amina, brian, "unban"); expect((await ask(t, "POST /chat/:id/members", owner, { userIds: [brian] }, { id })).added).toBe(1);
  });
});

test("spelling: only words nobody uses are changed", () => {
  const k = new Map([["mombasa", 5], ["advocate", 2], ["phone", 3], ["phones", 1], ["plumber", 2]]);
  expect([spell("mombsa", k), spell("advocat mombasa", k), spell("plumbr", k), spell("xyzzyq", k), spell("phon", k), spell("0712", k)]).toEqual(["mombasa", null, "plumber", null, null, null]);
  expect([apart("abcd", "abdc", 2), apart("kitten", "sitting", 3), apart("a", "abcdef", 2)]).toEqual([1, 3, 3]); expect(matcher("plumber nakuru")("Best Plumber", "Nakuru")).toBe(true);
});
