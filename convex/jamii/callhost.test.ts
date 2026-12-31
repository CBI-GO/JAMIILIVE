// @vitest-environment node
/** Hosts in Ji Chat calls, and recording only when everybody agreed. */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { modules } from "../test.setup";
import { handlers } from "./chat/calls";

const N = internal.jamii.chat.calls;
type T = ReturnType<typeof convexTest>;
const person = (t: T, n: number): Promise<Id<"ttUsers">> => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name: `P${n} KAMAU`, roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000 }));
async function ask(t: T, key: string, userId: Id<"ttUsers">, params: Record<string, string> = {}, body: unknown = {}) {
  const a = { key, params, query: {}, bodyJson: JSON.stringify(body), appUrl: "", userId }, x = JSON.parse("read" in handlers[key] ? await t.query(N.get, a) : await t.mutation(N.post, a)); return x?.$created ?? x;
}
const beat = (t: T, id: string, u: Id<"ttUsers">, o: object = {}) => ask(t, "POST /chat/calls/:id/beat", u, { id }, { after: 0, cam: false, mic: true, ...o });
async function meeting(t: T, host: Id<"ttUsers">, others: Array<Id<"ttUsers">>) {
  const m = await ask(t, "POST /chat/meetings", host, {}, { title: "Chama" });
  for (const u of others) { await ask(t, "POST /chat/meet/:code/join", u, { code: m.code }); await ask(t, "POST /chat/calls/:id/join", u, { id: m.id }); }
  return m as { id: string; code: string };
}
describe("call hosts", () => {
  test("mute holds until the phone switched off; remove keeps them out; only hosts; a new host when the last one leaves", async () => {
    const t = convexTest(schema, modules), a = await person(t, 1), b = await person(t, 2), c = await person(t, 3), m = await meeting(t, a, [b, c]), H = (u: Id<"ttUsers">, body: object) => ask(t, "POST /chat/calls/:id/host", u, { id: m.id }, body);
    await expect(H(b, { act: "mute", who: c })).rejects.toThrow(/Only the host/); await H(a, { act: "mute", who: b });
    let s = await beat(t, m.id, b); expect(s.my_mute_at).toBeGreaterThan(0); expect(s.people.find((p: { me: boolean }) => p.me)).toMatchObject({ mic: false, quiet: true });
    s = await beat(t, m.id, b, { mic: false, muteSeen: s.my_mute_at }); expect(s.people.find((p: { me: boolean }) => p.me).quiet).toBe(false); expect((await beat(t, m.id, b)).people.find((p: { me: boolean }) => p.me).mic).toBe(true);
    await H(a, { act: "set", hush: true, shareHosts: true }); s = await beat(t, m.id, b, { screen: true }); expect(s.people.find((p: { me: boolean }) => p.me)).toMatchObject({ quiet: true, screen: false }); expect(s.people.find((p: { host: boolean }) => p.host).quiet).toBe(false);
    await H(a, { act: "host", who: c }); await expect(H(c, { act: "remove", who: a })).rejects.toThrow(/host too/); await H(c, { act: "remove", who: b });
    expect(await beat(t, m.id, b)).toMatchObject({ out: true, removed: true }); await expect(ask(t, "POST /chat/calls/:id/join", b, { id: m.id })).rejects.toThrow(/removed you/); await expect(ask(t, "POST /chat/meet/:code/join", b, { code: m.code })).rejects.toThrow(/removed you/);
    await H(a, { act: "end" }); expect((await beat(t, m.id, c)).status).toBe("ended");
    const n = await meeting(t, a, [b]); await ask(t, "POST /chat/calls/:id/leave", a, { id: n.id }); expect((await beat(t, n.id, b)).host).toBe(true);
  });
  test("waiting room and lock", async () => {
    const t = convexTest(schema, modules), a = await person(t, 1), b = await person(t, 2), c = await person(t, 3), m = await meeting(t, a, []), H = (body: object) => ask(t, "POST /chat/calls/:id/host", a, { id: m.id }, body);
    await H({ act: "set", lobby: true }); await ask(t, "POST /chat/meet/:code/join", b, { code: m.code }); const w = await ask(t, "POST /chat/calls/:id/join", b, { id: m.id }); expect(w).toMatchObject({ wait: true, people: [], link_code: null });
    await expect(ask(t, "POST /chat/calls/:id/signal", b, { id: m.id }, { to: a, kind: "offer", data: "{}" })).rejects.toThrow(/Join/); expect((await beat(t, m.id, a)).waiting).toHaveLength(1);
    await H({ act: "admit", who: b }); expect((await ask(t, "POST /chat/calls/:id/join", b, { id: m.id })).people).toHaveLength(2);
    await H({ act: "set", locked: true }); await ask(t, "POST /chat/meet/:code/join", c, { code: m.code }); await expect(ask(t, "POST /chat/calls/:id/join", c, { id: m.id })).rejects.toThrow(/locked/);
    expect((await beat(t, m.id, b)).link_code).toBeNull(); expect((await beat(t, m.id, a)).link_code).toBe(m.code);
  });
  test("a recording needs a yes from everybody, also from late comers; one no stops it", async () => {
    const t = convexTest(schema, modules), a = await person(t, 1), b = await person(t, 2), c = await person(t, 3), d = await person(t, 4), m = await meeting(t, a, [b, c]), R = (u: Id<"ttUsers">, act: string) => ask(t, "POST /chat/calls/:id/record", u, { id: m.id }, { act });
    await expect(R(b, "ask")).rejects.toThrow(/host/); await R(a, "ask"); expect((await R(b, "yes")).rec).toMatchObject({ on: false, left: 1 }); expect((await R(c, "yes")).rec.on).toBe(true);
    await ask(t, "POST /chat/meet/:code/join", d, { code: m.code }); expect(await ask(t, "POST /chat/calls/:id/join", d, { id: m.id })).toMatchObject({ rec_ask: true }); expect((await beat(t, m.id, a)).people).toHaveLength(3);
    expect((await ask(t, "POST /chat/calls/:id/join", d, { id: m.id }, { agree: true })).rec).toMatchObject({ on: true, agreed: true }); expect((await R(d, "no")).rec).toBeNull();
    await R(a, "ask"); await ask(t, "POST /chat/calls/:id/leave", a, { id: m.id }); expect((await beat(t, m.id, b)).rec).toBeNull();
  });
});
