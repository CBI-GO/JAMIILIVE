// @vitest-environment node
/** Legal requests without an account, the days promised, who may read them, and what the daily sweep forgets. */
import { convexTest } from "convex-test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { handlers, KEEP } from "./care/legal";

const J = internal.jamii.care.legal;
type T = ReturnType<typeof convexTest>;
const ask = async (t: T, key: string, userId?: string, body: unknown = {}, params: Record<string, string> = {}) => {
  const a = { key, params, query: key.startsWith("GET") ? (body as Record<string, string>) : {}, bodyJson: JSON.stringify(body), appUrl: "", userId: userId as never };
  return JSON.parse("read" in handlers[key] ? await t.query(J.get, a) : await t.mutation(J.post, a));
};
const person = (t: T, n: number, roles = ["client"]) => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name: `P${n}`, roles, status: "active", pinFails: 0, lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 1000, dailyLimit: 1000, points: 0 } as never));
const base = { kind: "see", name: "Test Person", contact: "A@example.com", text: "Please send me my data" };
afterEach(() => { vi.useRealTimers(); });

describe("legal requests", () => {
  test("a visitor can write; the owner sees it with the day to answer, and must write what was answered", async () => {
    const t = convexTest(schema, modules), owner = await person(t, 9, ["client", "admin"]), r = await ask(t, "POST /legal/ask", undefined, base); expect(r.$created ?? r.body ?? r).toMatchObject({ ok: true, days: 7 });
    const { items } = await ask(t, "GET /legal/asks", owner); expect(items[0]).toMatchObject({ kind: "see", contact: "a@example.com", late: false }); expect(Math.round((items[0].due_at - items[0].at) / 864e5)).toBe(7);
    await expect(ask(t, "POST /legal/asks/:id", owner, { done: true }, { id: items[0].id })).rejects.toThrow(/proof/); await ask(t, "POST /legal/asks/:id", owner, { done: true, note: "Sent the copy" }, { id: items[0].id });
    expect((await ask(t, "GET /legal/asks", owner)).items).toEqual([]); expect((await ask(t, "GET /legal/asks", owner, { status: "done" })).items.length).toBe(1);
    for (const k of ["GET /legal/asks", "POST /legal/asks/:id", "PUT /legal/company"]) expect(handlers[k].who).toBe("admin");
  });
  test("copyright needs everything the law asks for, and a contact can write five times a day", async () => {
    const t = convexTest(schema, modules), c = { ...base, kind: "copyright" }; await expect(ask(t, "POST /legal/ask", undefined, c)).rejects.toThrow(/address/);
    const full = { ...c, phone: "0712", address: "Nairobi", link: "/onea/p/1", work: "My song" }; await expect(ask(t, "POST /legal/ask", undefined, full)).rejects.toThrow(/sign/); const r = await ask(t, "POST /legal/ask", undefined, { ...full, sure: true, signed: "Test Person" }); expect((r.$created ?? r.body ?? r).days).toBe(2);
    for (let i = 0; i < 4; i++) await ask(t, "POST /legal/ask", undefined, base); await expect(ask(t, "POST /legal/ask", undefined, base)).rejects.toThrow(/5 times/);
  });
  test("company details are empty until the owner writes them", async () => {
    const t = convexTest(schema, modules), owner = await person(t, 9, ["client", "admin"]); expect(await ask(t, "GET /legal/company")).toMatchObject({ name: null, reg_no: null, test_money: true });
    await ask(t, "PUT /legal/company", owner, { name: "Test Ltd", email: "" }); expect(await ask(t, "GET /legal/company")).toMatchObject({ name: "Test Ltd", email: null }); await expect(ask(t, "PUT /legal/company", owner, { email: "wrong" })).rejects.toThrow(/email/);
  });
  test("the sweep takes answered requests after two years, never an open one", async () => {
    vi.useFakeTimers(); const t = convexTest(schema, modules), owner = await person(t, 9, ["client", "admin"]); await ask(t, "POST /legal/ask", undefined, base); await ask(t, "POST /legal/ask", undefined, { ...base, text: "Another one, still open" });
    const { items } = await ask(t, "GET /legal/asks", owner); await ask(t, "POST /legal/asks/:id", owner, { done: true, note: "ok" }, { id: items[0].id }); vi.setSystemTime(Date.now() + KEEP + 864e5); await t.mutation(J.sweep, {});
    const left = await t.run((ctx) => ctx.db.query("ttLegalAsks").collect()); expect(left.map((x) => x.status)).toEqual(["open"]);
  });
});
