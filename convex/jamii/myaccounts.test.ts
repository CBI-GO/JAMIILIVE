// @vitest-environment node
/** Accounts: the profile comes first, each business is its own account with its own wallet and email, and the owner sees where people stop. */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { modules } from "../test.setup";
import { PICKS, TYPES, handlers, kindsFor, typeOf } from "./business/accounts";
import { CATEGORIES } from "./business/catalog";
import { papersFor } from "./business/papers";

const B = internal.jamii.business;
type T = ReturnType<typeof convexTest>;
async function ask(t: T, key: string, userId: Id<"ttUsers">, body: unknown = {}, params: Record<string, string> = {}) {
  const a = { key, params, query: {}, bodyJson: JSON.stringify(body), appUrl: "", userId };
  const x = JSON.parse("read" in handlers[key] ? await t.query(B.accounts.get, a) : await t.mutation(B.accounts.post, a)); return x?.$created ?? x;
}
const person = (t: T, n: number, o: object = {}) => t.run((ctx) => ctx.db.insert("ttUsers", { phone: `25471200000${n}`, name: `P${n}`, roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: `Q${n}`, referralCode: `R${n}`, networkCode: "63902", maxPerTxn: 70000, dailyLimit: 100000, phoneVerifiedAt: "2026-01-01", email: `p${n}@example.com`, ...o }));
const ready = async (t: T, id: Id<"ttUsers">) => { await t.run(async (ctx) => { await ctx.db.patch("ttUsers", id, { username: "amina", usernameLower: "amina" }); await ctx.db.insert("ttCbiPeople", { userId: id, picks: [], at: 1 }); }); };
const form = (o: object) => JSON.stringify({ businessName: "Mama Duka", bizCategory: "retail", bizSub: "duka", county: "Nairobi", location: "Tom Mboya Street", ownerIdNumber: "12345678", email: "duka@example.com", step: 4, ...o });
const photo = { key: "id_front", dataUrl: "data:image/jpeg;base64,AAAA" };

describe("accounts", () => {
  test("every kind of business belongs to one type, and each type offers real kinds", () => {
    for (const c of CATEGORIES) for (const s of c.subs) expect(TYPES).toContain(typeOf(c.key, s.key));
    for (const t of TYPES) { const k = kindsFor(t); expect(k.length).toBeGreaterThan(0); for (const c of k) for (const s of c.subs) expect(typeOf(c.key, s.key)).toBe(t); for (const p of PICKS[t]) expect(k.some((c) => c.key === p.split("/")[0])).toBe(true); }
    expect(papersFor("media", "radio").some((p) => p.key === "licence" && p.must)).toBe(true);
  });
  test("the profile first; then two businesses side by side, each with its own wallet; the person's email stays", async () => {
    const t = convexTest(schema, modules), a = await person(t, 1), boss = await person(t, 9, { roles: ["client", "admin"] });
    await expect(ask(t, "POST /accounts", a, { type: "shop" })).rejects.toThrow(/profile first/); await ready(t, a);
    const one = await ask(t, "POST /accounts", a, { type: "shop" }); expect((await ask(t, "POST /accounts", a, { type: "shop" })).id).toBe(one.id);
    await t.mutation(B.data.saveApplication, { userId: a, id: one.id, data: form({ type: "shop" }) }); await t.mutation(B.data.saveApplication, { userId: a, id: one.id, doc: photo }); await t.mutation(B.data.submitApplication, { userId: a, id: one.id });
    const two = await ask(t, "POST /accounts", a, { type: "school" }); expect(two.id).not.toBe(one.id);   // while the first one waits
    let l = await ask(t, "GET /accounts", a); expect(l.businesses).toMatchObject([{ name: "Mama Duka", type: "shop", status: "pending" }]); expect(l.started).toMatchObject([{ type: "school", step: 1 }]);
    await t.mutation(B.data.saveApplication, { userId: a, id: two.id, data: form({ type: "school", businessName: "Uhuru School", bizCategory: "education", bizSub: "primary_private", email: "school@example.com" }) });
    await t.mutation(B.data.saveApplication, { userId: a, id: two.id, doc: photo }); await t.mutation(B.data.submitApplication, { userId: a, id: two.id });
    const wallets = await t.run(async (ctx) => (await ctx.db.query("ttMerchants").collect()).map((m) => m.waasAccount)); expect(new Set(wallets).size).toBe(2);
    await t.mutation(B.data.approveApplication, { adminId: boss, id: one.id, anyway: true } as never); expect(await t.run(async (ctx) => (await ctx.db.get("ttUsers", a))?.email)).toBe("p1@example.com");
    l = await ask(t, "GET /accounts", a); expect(l.businesses.map((b: { status: string }) => b.status).sort()).toEqual(["active", "pending"]);
    expect(l.businesses.find((b: { type: string }) => b.type === "school").missing.length).toBeGreaterThan(0);
    await expect(t.mutation(B.data.saveApplication, { userId: a, id: one.id, data: form({}) })).rejects.toThrow(/closed/);
  });
  test("nobody opens another person's draft; a draft can be thrown away; the owner sees where people stop", async () => {
    const t = convexTest(schema, modules), a = await person(t, 1), b = await person(t, 2), boss = await person(t, 9, { roles: ["admin"] }); await ready(t, a);
    const x = await ask(t, "POST /accounts", a, { type: "food" }); await t.mutation(B.data.saveApplication, { userId: a, id: x.id, data: JSON.stringify({ step: 3 }) });
    await expect(t.mutation(B.data.saveApplication, { userId: b, id: x.id, data: "{}" })).rejects.toThrow(/Not found/); await expect(t.query(B.data.myApplication, { userId: b, id: x.id })).rejects.toThrow(/Not found/); await expect(ask(t, "DELETE /accounts/:id", b, {}, { id: x.id })).rejects.toThrow(/Not found/);
    expect(handlers["GET /admin/accounts"].who).toBe("admin"); const s = await ask(t, "GET /admin/accounts", boss); expect(s.types.find((y: { type: string }) => y.type === "food")).toMatchObject({ started: 1, stop: [0, 0, 1, 0] }); expect(s.last[0]).toMatchObject({ step: 3, by: { name: "P1" } });
    await ask(t, "DELETE /accounts/:id", a, {}, { id: x.id }); expect((await ask(t, "GET /accounts", a)).started).toEqual([]);
  });
});
