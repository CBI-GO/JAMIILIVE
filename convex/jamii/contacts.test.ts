// @vitest-environment node
/** Ji Chat: contacts, the call log, who sees a status, and posting a status as a business. */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { modules } from "../test.setup";
import * as calls from "./chat/calls";
import * as contacts from "./chat/contacts";
import * as chat from "./chat/data";
import * as stories from "./social/stories";

const J = internal.jamii, AREAS = [[contacts.handlers, J.chat.contacts], [calls.handlers, J.chat.calls], [chat.handlers, J.chat.data], [stories.handlers, J.social.stories]] as const;
type T = ReturnType<typeof convexTest>; type U = Id<"ttUsers">;
async function ask(t: T, key: string, userId?: string, body: unknown = {}, params: Record<string, string> = {}) {
  const [h, N] = AREAS.find(([x]) => key in x)!, a = { key, params, query: key.startsWith("GET") ? (body as Record<string, string>) : {}, bodyJson: JSON.stringify(body), appUrl: "", userId: userId as never };
  const x = JSON.parse("read" in h[key] ? await t.query(N.get, a) : await t.mutation(N.post, a)); return x?.$created ?? x;
}
const person = (t: T, n: number, name: string): Promise<U> => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name, roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000 } as never)) as Promise<U>;
const add = (t: T, me: U, name: string, n: number) => ask(t, "POST /contacts", me, { items: [{ name, numbers: [`071200000${n}`] }] });
const names = (l: { who: { name: string } }[]) => l.map((g) => g.who.name);

describe("contacts", () => {
  test("saved once, private, found when the person joins, and erased", async () => {
    const t = convexTest(schema, modules), a = await person(t, 1, "AMINA"), b = await person(t, 2, "BRIAN");
    expect(await ask(t, "POST /contacts", a, { items: [{ name: "Bro", numbers: ["0712 000 002", "+254712000002", "0712000003"] }, { name: "Me", numbers: ["0712000001"] }, { name: "x", numbers: ["12"] }] })).toMatchObject({ added: 2, changed: 1, skipped: 2, found: 2 });
    const l = (await ask(t, "GET /contacts", a)).items; expect(l).toHaveLength(1); expect(l[0]).toMatchObject({ name: "Bro", user: { id: b } }); expect(l[0].numbers.map((n: { on: boolean }) => n.on)).toEqual([true, false]);
    expect((await ask(t, "GET /contacts", b)).items).toEqual([]); await expect(ask(t, "PUT /contacts/:id", b, { name: "Hack" }, { id: l[0].id })).rejects.toThrow(/not found/i);
    const c = await person(t, 3, "CARO"); await t.run((ctx) => contacts.claim(ctx as never, "254712000003", c)); expect(await t.run((ctx) => contacts.saved(ctx as never, a, c))).toBe(true);
    await ask(t, "PUT /contacts/:id", a, { name: "Brother" }, { id: l[0].id }); expect((await ask(t, "GET /contacts", a)).items[0]).toMatchObject({ name: "Brother", numbers: [{}, {}] });
    await t.run((ctx) => contacts.forget(ctx as never, b)); expect(await t.run((ctx) => contacts.saved(ctx as never, a, b))).toBe(false);
    await ask(t, "DELETE /contacts/:id", a, {}, { id: l[0].id }); expect((await ask(t, "GET /contacts", a)).items).toEqual([]);
  });
  test("calls: one list with my name for the person, missed calls, and contacts only", async () => {
    const t = convexTest(schema, modules), a = await person(t, 1, "AMINA"), b = await person(t, 2, "BRIAN"); await add(t, a, "Bro", 2);
    const { id } = await ask(t, "POST /chat/direct", b, { userId: a }), call = await ask(t, "POST /chat/:id/calls", b, { kind: "voice", from: "254712000002" }, { id });
    expect((await ask(t, "GET /chat/calls", a)).items[0]).toMatchObject({ name: "Bro", way: "jamii", missed: false, out: false }); expect((await ask(t, "GET /chat/calls/:id", a, {}, { id: call.id })).from).toBe("0712 000 002");
    await ask(t, "POST /chat/calls/:id/leave", b, {}, { id: call.id }); expect((await ask(t, "GET /chat/calls", a)).items[0].missed).toBe(true); expect((await ask(t, "POST /chat/sync", a, { since: 0 })).missed).toBe(1);
    await ask(t, "POST /chat/calls/seen", a); expect((await ask(t, "POST /chat/sync", a, { since: 0 })).missed).toBe(0); expect((await ask(t, "GET /chat/calls", b)).items[0].missed).toBe(false);
    await ask(t, "PUT /chat/settings", b, { callsFrom: "contacts" }); await person(t, 3, "CARO"); await add(t, b, "Caro", 3); await expect(ask(t, "POST /chat/:id/calls", a, { kind: "voice" }, { id })).rejects.toThrow(/contacts only/); await add(t, b, "Amina", 1); expect((await ask(t, "POST /chat/:id/calls", a, { kind: "voice" }, { id })).id).toBeTruthy();
  });
});
describe("status", () => {
  test("contacts see it only when both saved each other; the choice of the person is kept", async () => {
    const t = convexTest(schema, modules), a = await person(t, 1, "AMINA"), b = await person(t, 2, "BRIAN"), c = await person(t, 3, "CARO"), { id } = await ask(t, "POST /social/stories", b, { kind: "words", words: "Hello" });
    const see = async (me: U) => { const s = await ask(t, "GET /social/status", me); return { contacts: names(s.contacts), people: names(s.people), more: names(s.more) }; }, none = { contacts: [], people: [], more: [] };
    await add(t, a, "Bro", 2); expect(await see(a)).toEqual(none); await expect(ask(t, "POST /social/stories/:id/seen", a, {}, { id })).rejects.toThrow(/gone/);
    await add(t, b, "Amina", 1); expect(await see(a)).toEqual({ ...none, contacts: ["BRIAN"] }); await ask(t, "POST /social/stories/:id/seen", a, {}, { id });
    await t.run((ctx) => ctx.db.insert("ttSocialFollows", { userId: c, target: `u:${b}` })); expect(await see(c)).toEqual({ ...none, people: ["BRIAN"] });
    const to = (to: string, people: U[] = []) => ask(t, "PUT /social/status/who", b, { to, people });
    await to("contacts"); expect(await see(c)).toEqual(none); expect((await see(a)).contacts).toEqual(["BRIAN"]); await to("except", [a]); expect(await see(a)).toEqual(none); expect((await see(c)).people).toEqual(["BRIAN"]);
    await to("only", [c]); expect(await see(a)).toEqual(none); expect((await see(c)).people).toEqual(["BRIAN"]); await expect(to("only")).rejects.toThrow(/at least one/);
    const d = await person(t, 4, "DAN"); await to("all"); expect(await see(d)).toEqual({ ...none, more: ["BRIAN"] }); expect((await ask(t, "GET /social/stories", d)).items).toEqual([]);
    await t.run((ctx) => ctx.db.insert("ttSocialBlocks", { userId: b, otherId: d })); expect(await see(d)).toEqual(none);
  });
  test("a business posts as itself, and its customers see it under businesses", async () => {
    const t = convexTest(schema, modules), a = await person(t, 1, "AMINA"), b = await person(t, 2, "BRIAN");
    const m = await t.run(async (ctx) => { const id = await ctx.db.insert("ttMerchants", { ownerId: b, name: "Mama Shop", kind: "shop", category: "Shop", verified: true, status: "active", country: "KE", currency: "KES", settlementMode: "WAAS", kycStatus: "approved", feePercent: 1, tillCode: "T1" } as never); await ctx.db.insert("ttMerchantMembers", { merchantId: id, userId: b, role: "owner", status: "active" } as never); return id; });
    expect((await ask(t, "GET /social/status", b)).voices).toMatchObject([{ key: `biz:${m}`, name: "Mama Shop" }]); await expect(ask(t, "POST /social/stories", a, { kind: "words", words: "x", as: `biz:${m}` })).rejects.toThrow(/your own/);
    await ask(t, "POST /social/stories", b, { kind: "words", words: "Fresh bread", as: `biz:${m}` }); expect(names((await ask(t, "GET /social/status", a)).more)).toEqual(["Mama Shop"]);
    await ask(t, "POST /chat/business", a, { merchantId: m }); expect(names((await ask(t, "GET /social/status", a)).businesses)).toEqual(["Mama Shop"]);
  });
});
