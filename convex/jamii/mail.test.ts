// @vitest-environment node
/** Chat Mail: who gets an address, writing inside Jamii, taking back, rules, teams, limits. The mail host itself is not used here. */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import type { Id } from "../_generated/dataModel";
import { handlers } from "./mail/data";

type T = ReturnType<typeof convexTest>;
beforeEach(() => { vi.useFakeTimers(); }); afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const person = (t: T, n: number, name: string, verified = true): Promise<Id<"ttUsers">> => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name, verifiedName: verified ? name : undefined, verifiedAt: verified ? "2026-01-01" : undefined, email: `p${n}@gmail.test`, roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000 } as never));
async function ask(t: T, key: string, userId: string, o: { body?: unknown; params?: Record<string, string>; query?: Record<string, string> } = {}) {
  const N = internal.jamii.mail.data, a = { key, params: o.params ?? {}, query: o.query ?? {}, bodyJson: JSON.stringify(o.body ?? {}), appUrl: "", userId: userId as never };
  const out = JSON.parse("read" in handlers[key] ? await t.query(N.get, a) : await t.mutation(N.post, a)); return out && typeof out === "object" && "$created" in out ? out.$created : out;
}
/** What host.ts does for mail that stays inside Jamii. */
async function deliver(t: T, id: string, o: { error?: string; again?: boolean } = {}) { const m = await t.mutation(internal.jamii.mail.data.claim, { id: id as never }); if (m) await t.mutation(internal.jamii.mail.data.sent, { id: id as never, ...o }); return m; }
const list = (t: T, u: string, box: string, query: Record<string, string> = {}) => ask(t, "GET /mail/box/:id/list", u, { params: { id: box }, query });
const later = () => vi.advanceTimersByTime(9000);

async function business(t: T, owner: string, approved = true) {
  return t.run(async (ctx) => { const m = await ctx.db.insert("ttMerchants", { ownerId: owner, name: "Mama Mboga", kind: "shop", verified: approved, status: "active", country: "KE", currency: "KES", settlementMode: "WAAS", kycStatus: approved ? "approved" : "none", feePercent: 1 } as never); await ctx.db.insert("ttMerchantMembers", { merchantId: m, userId: owner as never, role: "owner", status: "active" }); return m; });
}

describe("Chat Mail", () => {
  test("only a verified person gets one address; kept names and taken names are refused", async () => {
    const t = convexTest(schema, modules), mary = await person(t, 1, "MARY WANJIKU"), john = await person(t, 2, "JOHN OTIENO", false), ann = await person(t, 3, "ANN AKINYI");
    expect((await ask(t, "GET /mail/me", mary)).ideas[0]).toBe("mary.wanjiku");
    await expect(ask(t, "POST /mail/boxes", john, { body: { name: "john" } })).rejects.toThrow(/Verify your name/);
    for (const name of ["admin", "jamii.support", "safaricom-care", "m-pesa", "ab", "a..b"]) await expect(ask(t, "POST /mail/boxes", mary, { body: { name } }), name).rejects.toThrow();
    expect((await ask(t, "POST /mail/boxes", mary, { body: { name: "Mary.Wanjiku" } })).address).toBe("mary.wanjiku@jiichat.com");
    await expect(ask(t, "POST /mail/boxes", mary, { body: { name: "mary2" } })).rejects.toThrow(/already have/);
    await expect(ask(t, "POST /mail/boxes", ann, { body: { name: "mary.wanjiku" } })).rejects.toThrow(/already has this name/);
    const me = await ask(t, "GET /mail/me", mary); expect(me.person).toMatchObject({ address: "mary.wanjiku@jiichat.com", unread: 1 });
    await expect(list(t, ann, me.person.id)).rejects.toThrow(/not yours/);
  });

  test("write, take back, send, answer in the same conversation; files are shared and only go when nobody holds them", async () => {
    const t = convexTest(schema, modules), mary = await person(t, 1, "MARY"), ann = await person(t, 3, "ANN AKINYI"), a = (await ask(t, "POST /mail/boxes", mary, { body: { name: "mary" } })).id, b = (await ask(t, "POST /mail/boxes", ann, { body: { name: "ann" } })).id;
    const storageId = await t.run((ctx) => ctx.storage.store(new Blob(["the plan"], { type: "text/plain" }))), files = [{ storageId, name: "plan.txt", mime: "text/plain" }], mail = { boxId: a, to: [{ address: "Ann@JiiChat.com" }], subject: "Harambee plan", html: "<p>See the <b>plan</b></p>", files };
    await expect(ask(t, "POST /mail/send", mary, { body: { ...mail, to: [{ address: "nobody@jiichat.com" }] } })).rejects.toThrow(/There is no nobody/);
    await expect(ask(t, "POST /mail/send", mary, { body: { ...mail, to: [{ address: "x@gmail.com" }] } })).rejects.toThrow(/connects its mail host/);
    await expect(ask(t, "POST /mail/send", mary, { body: { ...mail, files: [{ storageId, name: "game.exe" }] } })).rejects.toThrow(/program/);
    const one = await ask(t, "POST /mail/send", mary, { body: mail }); expect(await deliver(t, one.id)).toBeNull(); // still time to take it back
    await ask(t, "POST /mail/undo/:id", mary, { params: { id: one.id } }); later(); expect(await deliver(t, one.id)).toBeNull(); expect((await list(t, mary, a, { folder: "drafts" })).items).toHaveLength(1);
    await ask(t, "POST /mail/send", mary, { body: { ...mail, id: one.id } }); later(); await deliver(t, one.id);
    expect((await list(t, mary, a, { folder: "sent" })).items[0]).toMatchObject({ subject: "Harambee plan", files: 1 });
    const got = (await list(t, ann, b)).items[0]; expect(got).toMatchObject({ subject: "Harambee plan", unread: true, inside: true, verified: true, from: { address: "mary@jiichat.com" } });
    expect((await t.run((ctx) => ctx.db.query("ttNotices").collect())).map((n) => [n.userId, n.title])).toEqual([[ann, "MARY"]]);
    const back = await ask(t, "POST /mail/send", ann, { body: { boxId: b, to: [{ address: "mary@jiichat.com" }], subject: "Re: Harambee plan", html: "<p>Sawa</p>", replyOf: got.id } }); later(); await deliver(t, back.id);
    const row = (await list(t, mary, a)).items.find((x: { subject: string }) => x.subject.includes("Harambee")); const talk = await ask(t, "GET /mail/msg/:id", mary, { params: { id: row.id } });
    expect(talk.items.map((x: { text: string }) => x.text)).toEqual(["See the plan", "Sawa"]); expect(talk.jamii).toMatchObject({ userId: ann });
    await expect(ask(t, "GET /mail/msg/:id", ann, { params: { id: row.id } })).rejects.toThrow();
    await ask(t, "POST /mail/act", mary, { body: { ids: [row.id], what: "trash" } }); await ask(t, "POST /mail/act", mary, { body: { ids: [row.id], what: "delete" } }); expect(await t.run(async (ctx) => !!(await ctx.storage.get(storageId)))).toBe(true); // Ann still has it
    await ask(t, "POST /mail/act", ann, { body: { ids: [got.id], what: "trash" } }); await ask(t, "POST /mail/act", ann, { body: { ids: [got.id], what: "delete" } }); expect(await t.run(async (ctx) => !!(await ctx.storage.get(storageId)))).toBe(false);
  });

  test("mail from outside: rules, block, spam, away answer once, the same mail once, search", async () => {
    vi.stubEnv("MAIL_HOST", "h"); vi.stubEnv("MAIL_USER", "all@jiichat.com"); vi.stubEnv("MAIL_PASSWORD", "x");
    const t = convexTest(schema, modules), mary = await person(t, 1, "MARY"), a = (await ask(t, "POST /mail/boxes", mary, { body: { name: "mary" } })).id;
    await ask(t, "PATCH /mail/boxes/:id", mary, { params: { id: a }, body: { rules: [{ from: "kplc", label: "Bills", star: true }], awayOn: true, awayText: "I am away" } });
    const come = (from: string, subject: string, o = {}) => t.mutation(internal.jamii.mail.data.incoming, { boxes: ["mary@jiichat.com"], from: { address: from }, to: [{ address: "mary@jiichat.com" }], cc: [], subject, text: `Words about ${subject}`, at: Date.now(), size: 100, messageId: `<${subject}@x>`, spam: false, auto: false, files: [], ...o });
    await come("bills@kplc.test", "Token"); await come("bills@kplc.test", "Token"); await come("win@prize.test", "Prize", { spam: true }); await come("news@shop.test", "Offers", { unsubscribe: "https://x.test/u" });
    const inbox = (await list(t, mary, a)).items; expect(inbox.filter((x: { subject: string }) => x.subject === "Token")).toHaveLength(1); expect(inbox.find((x: { subject: string }) => x.subject === "Token")).toMatchObject({ labels: ["Bills"], star: true });
    expect((await list(t, mary, a, { folder: "spam" })).items).toHaveLength(1);
    expect((await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect())).filter((x) => x.name.includes("robot"))).toHaveLength(1);
    expect((await list(t, mary, a, { q: "token" })).items).toHaveLength(1); expect((await list(t, mary, a, { q: "from:kplc is:starred" })).items).toHaveLength(1); expect((await list(t, mary, a, { q: "from:nobody" })).items).toHaveLength(0);
    const offers = inbox.find((x: { subject: string }) => x.subject === "Offers"); await ask(t, "POST /mail/act", mary, { body: { ids: [offers.id], what: "block" } }); await come("news@shop.test", "More"); expect((await list(t, mary, a, { folder: "spam" })).items).toHaveLength(3);
    const token = inbox.find((x: { subject: string }) => x.subject === "Token"), wake = Date.now() + 3600_000; await ask(t, "POST /mail/act", mary, { body: { ids: [token.id], what: "snooze", value: wake } }); expect((await list(t, mary, a)).items.some((x: { subject: string }) => x.subject === "Token")).toBe(false);
    vi.setSystemTime(wake + 1000); await t.mutation(internal.jamii.mail.data.tick, {}); expect((await list(t, mary, a)).items[0]).toMatchObject({ subject: "Token", unread: true });
  });

  test("a business: only when checked, more addresses under its name, team, give to staff, notes, sending that fails", async () => {
    vi.stubEnv("MAIL_HOST", "h"); vi.stubEnv("MAIL_USER", "all@jiichat.com"); vi.stubEnv("MAIL_PASSWORD", "x");
    const t = convexTest(schema, modules), owner = await person(t, 1, "OWNER", false), staff = await person(t, 2, "STAFF"), m = await business(t, owner, false);
    await expect(ask(t, "POST /mail/boxes", owner, { body: { name: "mamamboga", merchantId: m } })).rejects.toThrow(/checks a business/);
    await t.run(async (ctx) => { await ctx.db.patch("ttMerchants", m, { kycStatus: "approved" } as never); await ctx.db.insert("ttMerchantMembers", { merchantId: m as never, userId: staff, role: "operator", status: "active" }); });
    const main = (await ask(t, "POST /mail/boxes", owner, { body: { name: "mamamboga", merchantId: m } })).id; await expect(ask(t, "POST /mail/boxes", owner, { body: { name: "topdeals", merchantId: m } })).rejects.toThrow(/Start with your business/);
    const sales = (await ask(t, "POST /mail/boxes", owner, { body: { name: "mamamboga.sales", merchantId: m, show: "Mama Mboga Sales" } })).id;
    await expect(list(t, staff, sales)).rejects.toThrow(/not yours/); await ask(t, "PATCH /mail/boxes/:id", owner, { params: { id: sales }, body: { team: [staff] } });
    expect((await ask(t, "GET /mail/me", staff)).businesses[0].boxes.map((b: { address: string }) => b.address)).toEqual(["mamamboga.sales@jiichat.com"]); await expect(list(t, staff, main)).rejects.toThrow();
    await expect(ask(t, "PATCH /mail/boxes/:id", staff, { params: { id: sales }, body: { signature: "x" } })).rejects.toThrow(/owner or a manager/);
    const mail = (await list(t, staff, sales)).items[0]; await ask(t, "POST /mail/act", owner, { body: { ids: [mail.id], what: "assign", value: staff } }); await ask(t, "POST /mail/note", staff, { body: { id: mail.id, text: "I will call them" } });
    expect(await ask(t, "GET /mail/msg/:id", owner, { params: { id: mail.id } })).toMatchObject({ assignee: { name: "STAFF" }, notes: [{ text: "I will call them", by: "STAFF" }] });
    const out = await ask(t, "POST /mail/send", staff, { body: { boxId: sales, to: [{ address: "x@gmail.com" }], subject: "Quote", html: "<p>Hi</p>" } }); later(); expect(await deliver(t, out.id, { error: "The other side says this address does not exist" })).toMatchObject({ out: ["x@gmail.com"], from: { address: "mamamboga.sales@jiichat.com" } });
    expect((await list(t, staff, sales, { folder: "outbox" })).items[0]).toMatchObject({ state: "failed", error: "The other side says this address does not exist" });
  });

  test("the day's limit and the host's hour are kept", async () => {
    vi.stubEnv("MAIL_HOST", "h"); vi.stubEnv("MAIL_USER", "all@jiichat.com"); vi.stubEnv("MAIL_PASSWORD", "x"); vi.stubEnv("MAIL_HOUR_LIMIT", "2");
    const t = convexTest(schema, modules), mary = await person(t, 1, "MARY"), a = (await ask(t, "POST /mail/boxes", mary, { body: { name: "mary" } })).id, to = (n: number) => Array.from({ length: n }, (_, i) => ({ address: `a${i}@x.test` })), send = (n: number) => ask(t, "POST /mail/send", mary, { body: { boxId: a, to: to(n), subject: "Hi", html: "<p>x</p>" } });
    const x = await send(2), y = await send(1); later(); expect(await deliver(t, x.id)).not.toBeNull(); expect(await deliver(t, y.id)).toBeNull(); expect((await list(t, mary, a, { folder: "outbox" })).items[0].state).toBe("waiting");
    await expect(send(98)).rejects.toThrow(/100 people a day/);
  });

  test("a closed account's mail is erased and its address stays taken", async () => {
    const t = convexTest(schema, modules), mary = await person(t, 1, "MARY"), ann = await person(t, 3, "ANN"), a = (await ask(t, "POST /mail/boxes", mary, { body: { name: "mary" } })).id;
    await t.mutation(internal.jamii.mail.data.wipe, { boxId: a }); expect(await t.run((ctx) => ctx.db.query("ttMailBodies").collect())).toHaveLength(0);
    await expect(ask(t, "POST /mail/boxes", ann, { body: { name: "mary" } })).rejects.toThrow(/already has/);
  });
});
