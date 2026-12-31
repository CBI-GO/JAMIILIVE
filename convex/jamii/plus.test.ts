// 15. NEW FILE: convex/jamii/plus.test.ts
/** Batches 5–16: the "must-pass checks" of the plan, through the real HTTP routes (privacy, once-only, permissions). */
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import type { Id } from "../_generated/dataModel";
import { hashPin, sha256Hex } from "./lib";
import { cleanRecord, nextFields } from "./plus/modules";
import type { Field } from "./plus/modules";
import { diffCells, clashesOf } from "./plus/school";
import { locationAge } from "./plus/travel";

type T = ReturnType<typeof convexTest>;
const FUTURE = "2999-01-01T00:00:00.000Z";
let n = 0;
async function person(t: T, o: { phone?: string; roles?: string[]; pin?: string; name?: string } = {}): Promise<Id<"ttUsers">> {
  const phone = o.phone ?? `2547${String(10_000_000 + n++).slice(-8)}`;
  const pinHash = o.pin ? await hashPin(o.pin) : undefined;
  return t.run((ctx) => ctx.db.insert("ttUsers", {
    phone, name: o.name ?? "MARY WANJIKU", roles: o.roles ?? ["client"], status: "active", pinFails: 0, lang: "en", pinHash, phoneProof: "kes1",
    qrCode: `A${phone.slice(-11)}`, referralCode: `R${phone.slice(-6)}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
  }));
}
async function session(t: T, userId: Id<"ttUsers">) {
  const token = `tt_test_${n++}_${Math.random().toString(36).slice(2)}`;
  await t.run(async (ctx) => ctx.db.insert("ttSessions", { tokenHash: await sha256Hex(token), userId, expiresAt: FUTURE }));
  return token;
}
async function business(t: T, ownerId: Id<"ttUsers">, extra: Record<string, unknown> = {}) {
  return t.run((ctx) => ctx.db.insert("ttMerchants", { ownerId, name: "Mama Duka", kind: "shop", status: "active", country: "KE", currency: "KES", settlementMode: "waas", kycStatus: "approved", feePercent: 0, verified: true, ...extra }));
}
const join = (t: T, merchantId: Id<"ttMerchants">, userId: Id<"ttUsers">, role: string, staffRole?: string) =>
  t.run((ctx) => ctx.db.insert("ttMerchantMembers", { merchantId, userId, role, staffRole, status: "active" }));
async function call(t: T, method: string, path: string, token: string | null, body?: unknown, headers: Record<string, string> = {}) {
  const r = await t.fetch(`/api${path}`, { method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text();
  const parsed = (() => { try { return JSON.parse(text); } catch { return text; } })();
  return { status: r.status, json: parsed as any }; // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Signed in with Google a moment ago: what the app sends as "hx". */
async function google(t: T, sub = "g1") {
  const hx = `hx_${n++}`;
  await t.mutation(internal.jamii.accounts.createGooglePass, { tokenHash: await sha256Hex(hx), sub, email: `${sub}@example.com`, emailVerified: true });
  return hx;
}

// ---------------- Batch 5 ----------------
describe("Batch 5: recovery codes and sign-in history", () => {
  test("a code works once, then is useless and the owner is told", async () => {
    const t = convexTest(schema, modules), me = await person(t, { pin: "4826" }), tok = await session(t, me);
    expect((await call(t, "POST", "/auth/recovery/codes", tok, { pin: "1111" })).status).toBe(400);
    const made = await call(t, "POST", "/auth/recovery/codes", tok, { pin: "4826" });
    expect(made.status).toBe(201);
    expect(made.json.codes).toHaveLength(10);
    const hx = await google(t); const phone = (await t.run((ctx) => ctx.db.get("ttUsers", me)))!.phone, code = made.json.codes[3];
    const first = await call(t, "POST", "/auth/recovery/login", null, { hx, phone, code: code.toLowerCase().replace("-", " "), pin: "7391" });
    expect(first.status).toBe(200);
    expect(first.json.codesLeft).toBe(9);
    expect(first.json.token).toMatch(/^tt_/);
    // every other device was signed out (the old phone)
    expect((await call(t, "GET", "/auth/me", tok)).status).toBe(401);
    const again = await call(t, "POST", "/auth/recovery/login", null, { hx, phone, code, pin: "7391" });
    expect(again.status).toBe(400);
    const notes = await t.run((ctx) => ctx.db.query("ttNotices").collect());
    expect(notes.map((x) => x.title)).toContain("Someone tried a used recovery code");
    expect((await call(t, "GET", "/auth/recovery", first.json.token)).json.left).toBe(9);
  });

  test("new codes replace the old ones; wrong PINs are listed in account activity", async () => {
    const t = convexTest(schema, modules), me = await person(t, { pin: "4826" }), tok = await session(t, me);
    const a = await call(t, "POST", "/auth/recovery/codes", tok, { pin: "4826" });
    await call(t, "POST", "/auth/recovery/codes", tok, { pin: "4826" });
    const hx = await google(t); const phone = (await t.run((ctx) => ctx.db.get("ttUsers", me)))!.phone;
    expect((await call(t, "POST", "/auth/recovery/login", null, { hx, phone, code: a.json.codes[0], pin: "7391" })).status).toBe(400);
    await t.mutation(internal.jamii.accounts.pinLoginResult, { userId: me, ok: false, hxHash: await sha256Hex(hx), sessionHash: "x" });
    const tl = await t.query(internal.jamii.safety.timeline, { userId: me, kind: "security" });
    expect(tl.items.map((x) => x.title)).toEqual(expect.arrayContaining(["Wrong PIN typed at sign-in", "Wrong recovery code typed", "New recovery codes made"]));
  });

  test("an appeal is accepted without saying whether the number has an account, and is limited", async () => {
    const t = convexTest(schema, modules);
    for (let i = 0; i < 3; i++) expect((await call(t, "POST", "/auth/appeal", null, { phone: "0711222333", message: "My account is locked, please help me." })).status).toBe(201);
    expect((await call(t, "POST", "/auth/appeal", null, { phone: "0711222333", message: "My account is locked, please help me." })).status).toBe(429);
  });
});

// ---------------- Batch 6 ----------------
describe("Batch 6: timetable versions", () => {
  test("a restored version matches what was saved, and today's timetable was kept first", async () => {
    const t = convexTest(schema, modules), owner = await person(t), tok = await session(t, owner), m = await business(t, owner, { kind: "school", bizCategory: "education" });
    await join(t, m, owner, "owner");
    const ids = await t.run(async (ctx) => {
      const c = await ctx.db.insert("ttSchoolsClasses", { merchantId: m, name: "Grade 4" });
      const s1 = await ctx.db.insert("ttSchoolsSubjects", { merchantId: m, name: "Maths", color: "#f00" }), s2 = await ctx.db.insert("ttSchoolsSubjects", { merchantId: m, name: "English", color: "#00f" });
      const p = await ctx.db.insert("ttSchoolsPeriods", { merchantId: m, day: 1, idx: 0, starts: "08:00", ends: "08:40", kind: "lesson", label: "1" });
      await ctx.db.insert("ttSchoolsTimetable", { merchantId: m, classId: c, periodId: p, subjectId: s1, room: "Lab", locked: false });
      return { c, s1, s2, p };
    });
    const H = { "X-Merchant-Id": m };
    expect((await call(t, "POST", "/ims/timetable/versions", tok, { name: "Term 1 final" }, H)).status).toBe(201);
    const v1 = (await call(t, "GET", "/ims/timetable/versions", tok, undefined, H)).json.items[0].id;
    await t.run(async (ctx) => { const x = (await ctx.db.query("ttSchoolsTimetable").collect())[0]; await ctx.db.patch("ttSchoolsTimetable", x._id, { subjectId: ids.s2 }); });
    const diff = await call(t, "GET", `/ims/timetable/versions/${v1}/compare`, tok, undefined, H);
    expect(diff.json.changed).toHaveLength(1);
    expect(diff.json.changed[0].before.subject).toBe("Maths");
    const res = await call(t, "POST", `/ims/timetable/versions/${v1}/restore`, tok, {}, H);
    expect(res.json.restored).toBe(1);
    expect((await call(t, "GET", `/ims/timetable/versions/${v1}/compare`, tok, undefined, H)).json.same).toBe(true);
    const list = (await call(t, "GET", "/ims/timetable/versions", tok, undefined, H)).json.items;
    expect(list[0].name).toContain("Before restoring");
  });

  test("clashes and differences are found", () => {
    const a = { classId: "c1", periodId: "p1", subjectId: "s1", teacherId: "t1", room: "Lab", locked: false };
    const b = { ...a, classId: "c2", room: "lab " };
    const c = clashesOf([a, b]);
    expect(c.teacher).toHaveLength(1);
    expect(c.room).toHaveLength(1);
    expect(diffCells([a], [a, b]).added).toHaveLength(1);
  });
});

// ---------------- Batch 7 ----------------
describe("Batch 7: stock-takes and transfers", () => {
  async function shop(t: T) {
    const owner = await person(t), keeper = await person(t), cashier = await person(t), m = await business(t, owner);
    await join(t, m, owner, "owner"); await join(t, m, keeper, "operator", "storekeeper"); await join(t, m, cashier, "operator", "cashier");
    const x = await t.run(async (ctx) => {
      const a = await ctx.db.insert("ttErpBranches", { merchantId: m, name: "Main" }), b = await ctx.db.insert("ttErpBranches", { merchantId: m, name: "Town" });
      const p = await ctx.db.insert("ttErpProducts", { merchantId: m, sku: "SUG1", name: "Sugar 1kg", unit: "pc", soldByWeight: false, costCents: 15000, priceCents: 18000, vatRate: 16, reorderLevel: 0, reorderQty: 0, trackExpiry: false, online: true, active: true, barcodes: [] });
      await ctx.db.insert("ttErpStock", { merchantId: m, productId: p, branchId: a, qty: 10, avgCents: 15000 });
      return { a, b, p };
    });
    return { m, ...x, owner: await session(t, owner), keeper: await session(t, keeper), cashier: await session(t, cashier), H: { "X-Merchant-Id": m } };
  }
  const qty = (t: T, p: Id<"ttErpProducts">, b: Id<"ttErpBranches">) => t.run(async (ctx) => (await ctx.db.query("ttErpStock").collect()).find((x) => x.productId === p && x.branchId === b)?.qty ?? 0);

  test("a difference is recorded once, with who; a cashier cannot count", async () => {
    const t = convexTest(schema, modules), s = await shop(t);
    expect((await call(t, "POST", "/erp/stocktakes", s.cashier, { name: "Dec count", branchId: s.a }, s.H)).status).toBe(403);
    const made = await call(t, "POST", "/erp/stocktakes", s.keeper, { name: "Dec count", branchId: s.a }, s.H);
    expect(made.status).toBe(201);
    await call(t, "PUT", `/erp/stocktakes/${made.json.id}/count`, s.keeper, { lines: [{ productId: s.p, counted: 7 }] }, s.H);
    const fin = await call(t, "POST", `/erp/stocktakes/${made.json.id}/finish`, s.keeper, {}, s.H);
    expect(fin.json.adjusted).toBe(1);
    expect(await qty(t, s.p, s.a)).toBe(7);
    expect((await call(t, "POST", `/erp/stocktakes/${made.json.id}/finish`, s.keeper, {}, s.H)).status).toBe(400);
    expect(await qty(t, s.p, s.a)).toBe(7);
    const detail = await call(t, "GET", `/erp/stocktakes/${made.json.id}`, s.owner, undefined, s.H);
    expect(detail.json.take.lines[0].counted_by).toBe("MARY WANJIKU");
  });

  test("a transfer moves stock once; cancelling brings it back", async () => {
    const t = convexTest(schema, modules), s = await shop(t);
    const tr = await call(t, "POST", "/erp/transfers", s.keeper, { fromBranchId: s.a, toBranchId: s.b, lines: [{ productId: s.p, qty: 4 }] }, s.H);
    expect(tr.status).toBe(201);
    expect(await qty(t, s.p, s.a)).toBe(6);
    expect(await qty(t, s.p, s.b)).toBe(0); // on the road
    expect((await call(t, "POST", `/erp/transfers/${tr.json.id}/receive`, s.keeper, { lines: [{ productId: s.p, got: 3 }] }, s.H)).json.short).toHaveLength(1);
    expect((await call(t, "POST", `/erp/transfers/${tr.json.id}/receive`, s.keeper, {}, s.H)).status).toBe(400);
    expect(await qty(t, s.p, s.b)).toBe(3);
    const tr2 = await call(t, "POST", "/erp/transfers", s.keeper, { fromBranchId: s.a, toBranchId: s.b, lines: [{ productId: s.p, qty: 2 }] }, s.H);
    await call(t, "POST", `/erp/transfers/${tr2.json.id}/cancel`, s.keeper, {}, s.H);
    expect(await qty(t, s.p, s.a)).toBe(6);
    expect((await call(t, "POST", "/erp/transfers", s.keeper, { fromBranchId: s.a, toBranchId: s.b, lines: [{ productId: s.p, qty: 99 }] }, s.H)).status).toBe(400);
  });

  test("the role preview matches what the server allows", async () => {
    const t = convexTest(schema, modules), s = await shop(t);
    const prev = await call(t, "GET", "/erp/roles/preview", s.cashier, undefined, s.H);
    const cashier = prev.json.roles.find((r: { role: string }) => r.role === "cashier");
    expect(cashier.can.map((c: { area: string }) => c.area)).not.toContain("stock");
    expect(prev.json.roles.find((r: { role: string }) => r.role === "storekeeper").can.map((c: { area: string }) => c.area)).toContain("stock");
  });
});

// ---------------- Batch 8 ----------------
describe("Batch 8: market questions and returns", () => {
  async function order(t: T, status = "delivered") {
    const seller = await person(t), buyer = await person(t), other = await person(t);
    const ids = await t.run(async (ctx) => {
      const shop = await ctx.db.insert("ttMarketShops", { ownerId: seller, name: "Duka", category: "home", status: "verified", auctioneer: "none", deliveryCents: 0, followers: 0 });
      const item = await ctx.db.insert("ttMarketItems", { shopId: shop, kind: "product", title: "Kettle", category: "home", priceCents: 150000, images: [], attrs: "{}", status: "active", views: 0, sold: 0, saves: 0 });
      const o = await ctx.db.insert("ttMarketOrders", { userId: buyer, shopId: shop, sellerId: seller, status, lines: [{ itemId: item, title: "Kettle", cents: 150000, qty: 1 }], goodsCents: 150000, deliveryCents: 0, address: "Nairobi", code: "ORD1", timeline: [{ what: "Delivered", by: "rider", at: new Date().toISOString() }] });
      return { shop, item, o };
    });
    return { ...ids, seller: await session(t, seller), buyer: await session(t, buyer), other: await session(t, other) };
  }

  test("a buyer never sees another buyer's order; requests follow the allowed steps", async () => {
    const t = convexTest(schema, modules), x = await order(t);
    expect((await call(t, "POST", `/market/orders/${x.o}/returns`, x.other, { kind: "return", reason: "damaged" })).status).toBe(404);
    expect((await call(t, "POST", `/market/orders/${x.o}/returns`, x.buyer, { kind: "cancel", reason: "late" })).status).toBe(400);
    const r = await call(t, "POST", `/market/orders/${x.o}/returns`, x.buyer, { kind: "return", reason: "damaged", details: "Cracked lid" });
    expect(r.status).toBe(201);
    expect((await call(t, "POST", `/market/orders/${x.o}/returns`, x.buyer, { kind: "return", reason: "damaged" })).status).toBe(400);
    expect((await call(t, "GET", "/market/returns?as=seller", x.other)).json.items).toHaveLength(0);
    expect((await call(t, "POST", `/market/returns/${r.json.id}/status`, x.buyer, { status: "accepted" })).status).toBe(400);
    expect((await call(t, "POST", `/market/returns/${r.json.id}/status`, x.seller, { status: "accepted" })).status).toBe(200);
    expect((await call(t, "POST", `/market/returns/${r.json.id}/status`, x.other, { status: "closed" })).status).toBe(404);
    const mine = await call(t, "GET", "/market/returns", x.buyer);
    expect(mine.json.items[0].history.map((h: { status: string }) => h.status)).toEqual(["requested", "accepted"]);
  });

  test("an unanswered question is seen only by its asker and the seller", async () => {
    const t = convexTest(schema, modules), x = await order(t);
    await call(t, "POST", `/market/items/${x.item}/questions`, x.buyer, { question: "Is it 1.7 litres?" });
    expect((await call(t, "GET", `/market/items/${x.item}/questions`, x.other)).json.items).toHaveLength(0);
    expect((await call(t, "GET", `/market/items/${x.item}/questions`, x.buyer)).json.items).toHaveLength(1);
    const q = (await call(t, "GET", `/market/items/${x.item}/questions`, x.seller)).json.items[0];
    expect((await call(t, "POST", `/market/questions/${q.id}/answer`, x.other, { answer: "no" })).status).toBe(403);
    await call(t, "POST", `/market/questions/${q.id}/answer`, x.seller, { answer: "Yes, 1.7 L" });
    expect((await call(t, "GET", `/market/items/${x.item}/questions`, x.other)).json.items[0].answer).toBe("Yes, 1.7 L");
  });
});

// ---------------- Batch 9 ----------------
describe("Batch 9: trip plans", () => {
  test("a revoked shared trip disappears for the other person; documents stay private", async () => {
    const t = convexTest(schema, modules), me = await person(t), tok = await session(t, me), other = await session(t, await person(t));
    const p = await call(t, "POST", "/getgo/plans", tok, { title: "Mombasa", items: [{ id: "a", kind: "travel", title: "SGR 8am", day: "2027-01-10" }, { id: "b", kind: "document", title: "Ticket", note: "PNR 12345" }] });
    expect((await call(t, "GET", `/getgo/plans/${p.json.plan.id}`, other)).status).toBe(404);
    const share = await call(t, "POST", `/getgo/plans/${p.json.plan.id}/shares`, tok, { label: "Mum" });
    const token = share.json.token;
    const seen = await call(t, "GET", `/getgo/shared/${token}`, null);
    expect(seen.status).toBe(200);
    expect(seen.json.plan.items.find((i: { kind: string }) => i.kind === "document").note).toBeNull();
    const sid = (await call(t, "GET", `/getgo/plans/${p.json.plan.id}`, tok)).json.shares[0].id;
    await call(t, "DELETE", `/getgo/plans/${p.json.plan.id}/shares/${sid}`, tok);
    expect((await call(t, "GET", `/getgo/shared/${token}`, null)).status).toBe(404);
  });

  test("an old location is labelled old", () => {
    expect(locationAge(Date.now() - 10 * 60_000).stale).toBe(true);
    expect(locationAge(Date.now() - 30_000)).toEqual({ label: "Updated just now", stale: false });
    expect(locationAge(null).stale).toBe(true);
  });
});

// ---------------- Batch 10 ----------------
describe("Batch 10: comments and collections", () => {
  test("only the writer changes a comment; the history is kept", async () => {
    const t = convexTest(schema, modules), a = await person(t), b = await person(t), ta = await session(t, a), tb = await session(t, b);
    const c = await t.run((ctx) => ctx.db.insert("ttSocialComments", { target: "post:x", userId: a, body: "Hello", hidden: false }));
    expect((await call(t, "PATCH", `/social/comments/${c}`, tb, { body: "hacked" })).status).toBe(403);
    expect((await call(t, "PATCH", `/social/comments/${c}`, ta, { body: "Hello all" })).json.edits).toBe(1);
    const h = await call(t, "GET", `/social/comments/${c}/edits`, null);
    expect(h.json.now).toBe("Hello all");
    expect(h.json.items[0].before).toBe("Hello");
  });

  test("collections are private to their owner", async () => {
    const t = convexTest(schema, modules), a = await person(t), ta = await session(t, a), tb = await session(t, await person(t));
    const post = await t.run((ctx) => ctx.db.insert("ttSocialPosts", { userId: a, body: "Nice", media: [], likes: 0, comments: 0, hidden: false, personal: false }));
    const c = await call(t, "POST", "/onea/collections", ta, { name: "Recipes" });
    expect((await call(t, "POST", `/onea/collections/${c.json.id}/items`, ta, { target: `post:${post}`, tags: ["Food"] })).status).toBe(201);
    expect((await call(t, "GET", `/onea/collections/${c.json.id}`, tb)).status).toBe(404);
    const mine = await call(t, "GET", `/onea/collections/${c.json.id}?tag=food`, ta);
    expect(mine.json.items[0].title).toBe("Nice");
  });
});

// ---------------- Batch 11 ----------------
describe("Batch 11: Jamii Chat export and reminders", () => {
  test("nobody can export or set reminders on a chat they are not in", async () => {
    const t = convexTest(schema, modules), a = await person(t, { name: "ANN" }), b = await person(t), ta = await session(t, a), tb = await session(t, b);
    const { chat, msg } = await t.run(async (ctx) => {
      const chat = await ctx.db.insert("ttChats", { kind: "group", name: "Family", onlyAdminsPost: false, onlyAdminsEdit: false, members: 1, lastAt: 1, status: "active" });
      await ctx.db.insert("ttChatMembers", { chatId: chat, userId: a, role: "owner", joinedAt: 1, lastAt: 1, readAt: 0, gotAt: 0, unread: 0 });
      const msg = await ctx.db.insert("ttChatMessages", { chatId: chat, userId: a, kind: "text", body: "Dinner at 7", at: Date.now() - 1000, changedAt: Date.now() });
      await ctx.db.insert("ttChatMessages", { chatId: chat, userId: a, kind: "text", body: "secret deleted", at: Date.now() - 500, changedAt: Date.now(), deletedAt: Date.now() });
      return { chat, msg };
    });
    expect((await call(t, "GET", `/chat/${chat}/export`, tb)).status).toBe(404);
    const ok = await call(t, "GET", `/chat/${chat}/export`, ta);
    expect(ok.status).toBe(200);
    expect(ok.json).toContain("ANN: Dinner at 7");
    expect(ok.json).not.toContain("secret deleted");
    expect((await call(t, "POST", `/chat/messages/${msg}/remind`, tb, { at: Date.now() + 3600_000 })).status).toBe(404);
    expect((await call(t, "POST", `/chat/messages/${msg}/remind`, ta, { at: Date.now() + 3600_000, note: "Buy meat" })).status).toBe(201);
  });
});

// ---------------- Batch 12 ----------------
describe("Batch 12: parental controls", () => {
  test("the server hides titles above the age limit; changing it needs the PIN", async () => {
    const t = convexTest(schema, modules), me = await person(t, { pin: "4826" }), tok = await session(t, me), owner = await person(t);
    const title = await t.run((ctx) => ctx.db.insert("ttNpTitles", { kind: "movie", title: "Night Raid", synopsis: "Action", genres: ["Action"], age: "18", status: "live", views: 0, ownerId: owner, rightsHolder: "Studio", source: "licensed", rightsNote: "ok", featured: false, downloadable: false } as never));
    expect((await call(t, "GET", `/netiplay/t/${title}`, tok)).status).toBe(200);
    expect((await call(t, "PUT", "/me/parental", tok, { limit: "13", pin: "0000" })).status).toBe(400);
    expect((await call(t, "PUT", "/me/parental", tok, { limit: "13", pin: "4826" })).json.limit).toBe("13");
    const blocked = await call(t, "GET", `/netiplay/t/${title}`, tok);
    expect(blocked.status).toBe(403);
    expect(blocked.json.code).toBe("AGE_LIMIT");
  });
});

// ---------------- Batch 13 ----------------
describe("Batch 13: AI memory", () => {
  test("deleted memory never comes back; paused memory is not used; another business never sees it", async () => {
    const t = convexTest(schema, modules), me = await person(t), tok = await session(t, me), m1 = await business(t, me), m2 = await business(t, await person(t));
    await join(t, m1, me, "owner");
    expect((await call(t, "POST", "/ai/memory", tok, { text: "I am vegetarian" })).status).toBe(400); // memory is off
    await call(t, "PUT", "/ai/settings", tok, { memory: "on" });
    const a = await call(t, "POST", "/ai/memory", tok, { text: "I am vegetarian" });
    await call(t, "POST", "/ai/memory/business", tok, { text: "We close at 6pm on Sundays" }, { "X-Merchant-Id": m1 });
    expect((await call(t, "POST", "/ai/memory/business", tok, { text: "x".repeat(10) }, { "X-Merchant-Id": m2 })).status).toBe(403);
    let ctxText = await t.query(internal.jamii.plus.ai.memoryFor, { userId: me, wanted: m1 });
    expect(ctxText).toContain("vegetarian");
    expect(ctxText).toContain("6pm on Sundays");
    expect(await t.query(internal.jamii.plus.ai.memoryFor, { userId: me, wanted: m2 })).not.toContain("6pm");
    await call(t, "DELETE", `/ai/memory/${a.json.memory.id}`, tok);
    ctxText = await t.query(internal.jamii.plus.ai.memoryFor, { userId: me });
    expect(ctxText).not.toContain("vegetarian");
    await call(t, "PUT", "/ai/settings", tok, { memory: "paused" });
    expect(await t.query(internal.jamii.plus.ai.memoryFor, { userId: me, wanted: m1 })).toBe("");
  });
});

// ---------------- Batch 14 ----------------
describe("Batch 14: field work, public services, invitations", () => {
  test("agents see only their own tasks; a visit sent twice offline is saved once", async () => {
    const t = convexTest(schema, modules), owner = await person(t), ag1 = await person(t), ag2 = await person(t), m = await business(t, owner);
    await join(t, m, owner, "owner"); await join(t, m, ag1, "operator", "agent"); await join(t, m, ag2, "operator", "agent");
    const [to, t1, t2] = [await session(t, owner), await session(t, ag1), await session(t, ag2)], H = { "X-Merchant-Id": m };
    const task = await call(t, "POST", "/field/tasks", to, { agentId: ag1, title: "Visit 10 shops in Kibra", target: 10 }, H);
    expect(task.status).toBe(201);
    expect((await call(t, "POST", "/field/tasks", t1, { agentId: ag2, title: "Do my work" }, H)).status).toBe(403);
    expect((await call(t, "GET", "/field/tasks", t2, undefined, H)).json.items).toHaveLength(0);
    expect((await call(t, "PATCH", `/field/tasks/${task.json.task.id}`, t2, { status: "done" }, H)).status).toBe(404);
    const visit = { taskId: task.json.task.id, place: "Kibra market", notes: "Signed 3 shops", offlineId: "off_12345678" };
    expect((await call(t, "POST", "/field/visits", t1, visit, H)).status).toBe(201);
    expect((await call(t, "POST", "/field/visits", t1, visit, H)).json.duplicate).toBe(true);
    expect((await call(t, "GET", "/field/visits", to, undefined, H)).json.items).toHaveLength(1);
  });

  test("staff notes are never shown to the citizen", async () => {
    const t = convexTest(schema, modules), clerk = await person(t), citizen = await person(t), m = await business(t, clerk, { kind: "county", bizCategory: "public" });
    await join(t, m, clerk, "owner");
    const [tc, tz] = [await session(t, clerk), await session(t, citizen)];
    const r = await call(t, "POST", "/services/requests", tz, { merchantId: m, category: "Water", title: "Burst pipe", details: "Water flowing on Ngong Road since morning" });
    expect(r.status).toBe(201);
    await call(t, "POST", `/services/desk/${r.json.id}/note`, tc, { text: "Contractor owes us, call before 5" }, { "X-Merchant-Id": m });
    await call(t, "POST", `/services/desk/${r.json.id}/status`, tc, { status: "in_progress", note: "Team sent" }, { "X-Merchant-Id": m });
    const mine = await call(t, "GET", `/services/requests/${r.json.ref}`, tz);
    expect(JSON.stringify(mine.json)).not.toContain("Contractor owes");
    expect(mine.json.request.status).toBe("in_progress");
    expect((await call(t, "GET", "/services/desk", tc, undefined, { "X-Merchant-Id": m })).json.items[0].staff_notes).toHaveLength(1);
    expect((await call(t, "GET", `/services/requests/${r.json.ref}`, await session(t, await person(t)))).status).toBe(404);
  });

  test("a guest answers by link; only the organiser manages invitations", async () => {
    const t = convexTest(schema, modules), org = await person(t), to = await session(t, org), other = await session(t, await person(t));
    const e = await t.run((ctx) => ctx.db.insert("ttEventsEvents", { creatorId: org, title: "Wedding", category: "social", startsAt: "2999-06-01T10:00:00.000Z", overAt: "2999-06-02T00:00:00.000Z", cents: 0, status: "active", sponsorsOn: false, slots: [], going: 0, here: 0, followers: 0, posts: 0 }));
    expect((await call(t, "POST", `/events/${e}/invites`, other, { guests: [{ name: "Joe" }] })).status).toBe(403);
    const inv = await call(t, "POST", `/events/${e}/invites`, to, { guests: [{ name: "Aunt Rose", category: "Family", seat: "T1" }] });
    const token = inv.json.items[0].url.split("/rsvp/")[1];
    expect((await call(t, "GET", `/rsvp/${token}`, null)).json.invite.name).toBe("Aunt Rose");
    await call(t, "POST", `/rsvp/${token}`, null, { rsvp: "yes", guests: 2 });
    const list = await call(t, "GET", `/events/${e}/invites`, to);
    expect(list.json.summary).toMatchObject({ yes: 1, people_coming: 3 });
  });
});

// ---------------- Batch 15 ----------------
describe("Batch 15: Cloud", () => {
  test("a revoked share loses access at once; a restored version is intact", async () => {
    const t = convexTest(schema, modules), a = await person(t), b = await person(t), ta = await session(t, a), tb = await session(t, b);
    const phoneB = (await t.run((ctx) => ctx.db.get("ttUsers", b)))!.phone;
    const s1 = await t.run((ctx) => ctx.storage.store(new Blob(["version one"], { type: "text/plain" })));
    const s2 = await t.run((ctx) => ctx.storage.store(new Blob(["version two!"], { type: "text/plain" })));
    const f = await call(t, "POST", "/cloud/files", ta, { storageId: s1, name: "notes.txt" });
    expect(f.status).toBe(201);
    const id = f.json.file.id;
    await call(t, "POST", "/cloud/files", ta, { storageId: s2, fileId: id });
    expect((await call(t, "GET", `/cloud/files/${id}/download`, ta)).json).toBe("version two!");
    expect((await call(t, "GET", `/cloud/files/${id}/download`, tb)).status).toBe(404);
    await call(t, "POST", `/cloud/files/${id}/shares`, ta, { phone: phoneB });
    expect((await call(t, "GET", `/cloud/files/${id}/download`, tb)).status).toBe(200);
    const shareId = (await call(t, "GET", `/cloud/files/${id}`, ta)).json.shares[0].id;
    await call(t, "DELETE", `/cloud/shares/${shareId}`, ta);
    expect((await call(t, "GET", `/cloud/files/${id}/download`, tb)).status).toBe(404);
    await call(t, "POST", `/cloud/files/${id}/restore-version`, ta, { index: 0 });
    expect((await call(t, "GET", `/cloud/files/${id}/download`, ta)).json).toBe("version one");
    const link = await call(t, "POST", `/cloud/files/${id}/shares`, ta, { link: true });
    const tok = link.json.url.split("/cloud/s/")[1];
    expect((await call(t, "GET", `/cloud/s/${tok}/download`, null)).status).toBe(200);
  });
});

describe("Batch 15: Automation", () => {
  test("a rule in test mode sends nothing real; an event runs a rule once", async () => {
    const t = convexTest(schema, modules), seller = await person(t), ts = await session(t, seller);
    const rule = await call(t, "POST", "/automation", ts, { name: "Damaged returns", trigger: "market.return", conditions: [{ field: "reason", op: "equals", value: "damaged" }], action: { kind: "hub_task", title: "Call buyer about {reason} item" }, testMode: true });
    expect(rule.status).toBe(201);
    const test1 = await call(t, "POST", `/automation/${rule.json.rule.id}/test`, ts, { data: { reason: "damaged" } });
    expect(test1.json.detail).toContain("Would add");
    const { emit } = await import("./plus/common");
    await t.run((ctx) => emit(ctx, seller, "market.return", "ret:1", { reason: "damaged" }));
    expect(await t.run((ctx) => ctx.db.query("ttHubItems").collect())).toHaveLength(0);
    await call(t, "PATCH", `/automation/${rule.json.rule.id}`, ts, { testMode: false });
    await t.run((ctx) => emit(ctx, seller, "market.return", "ret:2", { reason: "damaged" }));
    await t.run((ctx) => emit(ctx, seller, "market.return", "ret:2", { reason: "damaged" }));
    await t.run((ctx) => emit(ctx, seller, "market.return", "ret:3", { reason: "late" }));
    const tasks = await t.run((ctx) => ctx.db.query("ttHubItems").collect());
    expect(tasks.map((x) => x.title)).toEqual(["Call buyer about damaged item"]);
    expect((await call(t, "POST", "/automation", ts, { name: "Bad", trigger: "market.return", conditions: [{ field: "price", op: "equals", value: "1" }], action: { kind: "notice", title: "x" } })).status).toBe(400);
  });
});

describe("Batch 15: shared spaces", () => {
  test("a removed member loses access at once; outsiders never see the space", async () => {
    const t = convexTest(schema, modules), a = await person(t), b = await person(t), ta = await session(t, a), tb = await session(t, b), tc = await session(t, await person(t));
    const phoneB = (await t.run((ctx) => ctx.db.get("ttUsers", b)))!.phone;
    const s = await call(t, "POST", "/spaces", ta, { name: "Kamau family", kind: "family" });
    await call(t, "POST", `/spaces/${s.json.id}/members`, ta, { phone: phoneB });
    expect((await call(t, "GET", `/spaces/${s.json.id}`, tb)).status).toBe(404); // invited, not joined
    await call(t, "POST", `/spaces/${s.json.id}/join`, tb, { accept: true });
    await call(t, "POST", `/spaces/${s.json.id}/items`, tb, { kind: "list", title: "Milk, bread" });
    expect((await call(t, "GET", `/spaces/${s.json.id}`, tb)).json.items).toHaveLength(1);
    expect((await call(t, "GET", `/spaces/${s.json.id}`, tc)).status).toBe(404);
    expect((await call(t, "DELETE", `/spaces/${s.json.id}/members/${a}`, tb)).status).toBe(403);
    await call(t, "DELETE", `/spaces/${s.json.id}/members/${b}`, ta);
    expect((await call(t, "GET", `/spaces/${s.json.id}`, tb)).status).toBe(404);
    expect((await call(t, "POST", `/spaces/${s.json.id}/items`, tb, { kind: "note", title: "still here?" })).status).toBe(404);
  });
});

describe("Batch 15: Custom Module Builder", () => {
  test("records are invisible without access; a design change never damages records", async () => {
    const t = convexTest(schema, modules), owner = await person(t), nurse = await person(t), guard = await person(t), m = await business(t, owner);
    await join(t, m, owner, "owner"); await join(t, m, nurse, "operator", "nurse"); await join(t, m, guard, "operator", "guard");
    const [to, tn, tg] = [await session(t, owner), await session(t, nurse), await session(t, guard)], H = { "X-Merchant-Id": m };
    const mod = await call(t, "POST", "/modules", to, { name: "Patient visits", fields: [{ key: "name", label: "Name", type: "text", required: true }, { key: "temp", label: "Temperature", type: "number" }], viewRoles: ["nurse"], editRoles: ["nurse"] }, H);
    expect(mod.status).toBe(201);
    const id = mod.json.id;
    expect((await call(t, "POST", `/modules/${id}/records`, tn, { data: { temp: 37 } }, H)).status).toBe(400); // name is required
    const rec = await call(t, "POST", `/modules/${id}/records`, tn, { data: { name: "Achieng", temp: "38.5" } }, H);
    expect(rec.json.record.data).toEqual({ name: "Achieng", temp: 38.5 });
    expect((await call(t, "GET", `/modules/${id}/records`, tg, undefined, H)).status).toBe(404);
    expect((await call(t, "GET", "/modules", tg, undefined, H)).json.items).toHaveLength(0);
    // the type of a used field is locked; removing a field keeps its values
    expect((await call(t, "PUT", `/modules/${id}/fields`, to, { fields: [{ key: "name", label: "Name", type: "number" }] }, H)).status).toBe(400);
    await call(t, "PUT", `/modules/${id}/fields`, to, { fields: [{ key: "name", label: "Name", type: "text", required: true }] }, H);
    const edited = await call(t, "PATCH", `/modules/${id}/records/${rec.json.record.id}`, tn, { data: { name: "Achieng O." } }, H);
    expect(edited.json.record.data).toEqual({ name: "Achieng O.", temp: 38.5 });
    await call(t, "POST", `/modules/${id}/rollback`, to, { version: 1 }, H);
    expect((await call(t, "GET", `/modules/${id}`, to, undefined, H)).json.module.fields.filter((f: Field) => !f.removed).map((f: Field) => f.key)).toEqual(["name", "temp"]);
  });

  test("field rules", () => {
    const prev: Field[] = [{ key: "a", label: "A", type: "text", required: false }];
    expect(nextFields(prev, [{ key: "a", label: "A", type: "longtext", required: false }])[0].type).toBe("longtext");
    expect(() => cleanRecord([{ key: "s", label: "S", type: "select", required: false, options: ["x"] }], { s: "y" })).toThrow();
    expect(cleanRecord([{ key: "c", label: "C", type: "checkbox", required: true }], {})).toEqual({});
  });
});

// ---------------- Batch 16 ----------------
describe("Batch 16: feature switches and activity", () => {
  test("a switched-off module is refused on the server for people, not for admins; a reason is needed", async () => {
    const t = convexTest(schema, modules), admin = await person(t, { roles: ["client", "admin"] }), ta = await session(t, admin), tu = await session(t, await person(t));
    expect((await call(t, "PUT", "/admin/flags/plus.travel", tu, { on: false, note: "x" })).status).toBe(403);
    expect((await call(t, "PUT", "/admin/flags/plus.travel", ta, { on: false })).status).toBe(400);
    expect((await call(t, "PUT", "/admin/flags/plus.travel", ta, { on: false, note: "Fixing share links" })).status).toBe(200);
    expect((await call(t, "GET", "/getgo/plans", tu)).status).toBe(403);
    expect((await call(t, "GET", "/getgo/plans", ta)).status).toBe(200);
    expect((await call(t, "GET", "/flags/me", tu)).json.off).toEqual(["plus.travel"]);
    await call(t, "PUT", "/admin/flags/plus.travel", ta, { on: true });
    expect((await call(t, "GET", "/getgo/plans", tu)).status).toBe(200);
    const flags = await call(t, "GET", "/admin/flags", ta);
    expect(flags.json.items.find((f: { key: string }) => f.key === "plus.travel").history).toHaveLength(2);
  });

  test("the activity timeline brings every module together and can be searched", async () => {
    const t = convexTest(schema, modules), me = await person(t), tok = await session(t, me);
    await call(t, "POST", "/spaces", tok, { name: "Chama", kind: "team" });
    await call(t, "POST", "/getgo/plans", tok, { title: "Kisumu trip" });
    const all = await call(t, "GET", "/me/activity", tok);
    expect(all.json.items.map((x: { area: string }) => x.area)).toEqual(expect.arrayContaining(["spaces", "travel"]));
    expect((await call(t, "GET", "/me/activity?q=kisumu", tok)).json.items).toHaveLength(1);
  });
});

// ---------------- regressions found in the debug pass ----------------
describe("debug pass", () => {
  test("old sent reminders never block new ones", async () => {
    const t = convexTest(schema, modules), me = await person(t);
    const { chat, msg } = await t.run(async (ctx) => {
      const chat = await ctx.db.insert("ttChats", { kind: "group", name: "G", onlyAdminsPost: false, onlyAdminsEdit: false, members: 1, lastAt: 1, status: "active" });
      await ctx.db.insert("ttChatMembers", { chatId: chat, userId: me, role: "owner", joinedAt: 1, lastAt: 1, readAt: 0, gotAt: 0, unread: 0 });
      const msg = await ctx.db.insert("ttChatMessages", { chatId: chat, userId: me, kind: "text", body: "hi", at: 1, changedAt: 1 });
      for (let i = 0; i < 320; i++) await ctx.db.insert("ttChatReminders", { userId: me, chatId: chat, messageId: msg, remindAt: 1000 + i, sentAt: 2000 });
      return { chat, msg };
    });
    await t.run((ctx) => ctx.db.insert("ttChatReminders", { userId: me, chatId: chat, messageId: msg, remindAt: Date.now() - 1000 }));
    expect((await t.mutation(internal.jamii.plus.chat.sendChatReminders, {})).sent).toBe(1);
  });

  test("a recovery code cannot skip the phone re-check when real money is on", async () => {
    const t = convexTest(schema, modules), me = await person(t, { pin: "4826" }), tok = await session(t, me);
    const made = await call(t, "POST", "/auth/recovery/codes", tok, { pin: "4826" });
    await t.run((ctx) => ctx.db.patch("ttUsers", me, { phoneProof: "screen" }));
    const { noRealMoney } = await import("./core/olefi");
    const hx = await google(t); const phone = (await t.run((ctx) => ctx.db.get("ttUsers", me)))!.phone;
    const r = await call(t, "POST", "/auth/recovery/login", null, { hx, phone, code: made.json.codes[0], pin: "7391" });
    if (noRealMoney()) expect(r.status).toBe(200); // test mode: a code on screen is accepted, as for PIN sign-in
    else expect(r.json.code).toBe("PHONE_RECHECK");
  });

  test("the admin security log pages past the newest 5,000 rows", async () => {
    const t = convexTest(schema, modules), admin = await person(t, { roles: ["client", "admin"] }), ta = await session(t, admin);
    await t.run(async (ctx) => { await ctx.db.insert("ttAudit", { action: "auth.very_old", entity: "user", entityId: "x" }); for (let i = 0; i < 5100; i++) await ctx.db.insert("ttAudit", { action: "media.noise", entity: "x", entityId: "y" }); });
    const r = await call(t, "GET", "/admin/audit?action=auth.very_old", ta);
    expect(r.json.items.map((x: { action: string }) => x.action)).toContain("auth.very_old");
  });

  test("a stored file cannot be put in Cloud twice (deleting one would break the other)", async () => {
    const t = convexTest(schema, modules), a = await person(t), ta = await session(t, a);
    const s1 = await t.run((ctx) => ctx.storage.store(new Blob(["x"], { type: "text/plain" })));
    expect((await call(t, "POST", "/cloud/files", ta, { storageId: s1, name: "a.txt" })).status).toBe(201);
    expect((await call(t, "POST", "/cloud/files", ta, { storageId: s1, name: "b.txt" })).status).toBe(400);
  });
});

describe("debug pass: paths not covered before", () => {
  test("timed jobs: job alerts, daily rules, chat reminders; and Admin can run them", async () => {
    const t = convexTest(schema, modules), me = await person(t), owner = await person(t), admin = await person(t, { roles: ["client", "admin"] });
    const tok = await session(t, me), ta = await session(t, admin);
    await call(t, "POST", "/profiles/my/job-alerts", tok, { words: "driver" });
    await t.run(async (ctx) => {
      const shopId = await ctx.db.insert("ttMarketShops", { ownerId: owner, name: "Duka", category: "home", status: "verified", auctioneer: "none", deliveryCents: 0, followers: 0 });
      await ctx.db.insert("ttSocialJobs", { shopId, title: "Van driver", jobType: "full_time", status: "open" });
      await ctx.db.insert("ttSocialJobs", { shopId, title: "Accountant", jobType: "full_time", status: "open" });
    });
    expect((await t.mutation(internal.jamii.plus.social.sendJobAlerts, {})).sent).toBe(1);
    expect((await t.mutation(internal.jamii.plus.social.sendJobAlerts, {})).sent).toBe(0); // told once
    await call(t, "POST", "/automation", tok, { name: "Morning", trigger: "daily", action: { kind: "notice", title: "Good {weekday}" }, testMode: false });
    expect((await t.mutation(internal.jamii.plus.automation.runDaily, {})).rules).toBe(1);
    await t.mutation(internal.jamii.plus.automation.runDaily, {}); // same day again: no second notice
    expect((await t.run((ctx) => ctx.db.query("ttNotices").collect())).filter((n) => n.title.startsWith("Good ")).length).toBe(1);
    expect((await call(t, "POST", "/admin/jobs/job_alerts/run", tok, {})).status).toBe(403);
    expect((await call(t, "POST", "/admin/jobs/job_alerts/run", ta, {})).status).toBe(200);
    const jobs = await call(t, "GET", "/admin/jobs", ta);
    expect(jobs.json.items.find((j: { job: string }) => j.job === "job_alerts").last.ok).toBe(true);
  });

  test("cloud: trash, restore, delete for ever (only from the trash), and the quota line", async () => {
    const t = convexTest(schema, modules), a = await person(t), ta = await session(t, a);
    const sid = await t.run((ctx) => ctx.storage.store(new Blob(["hello"], { type: "text/plain" })));
    const id = (await call(t, "POST", "/cloud/files", ta, { storageId: sid, name: "h.txt" })).json.file.id;
    expect((await call(t, "DELETE", `/cloud/files/${id}`, ta)).status).toBe(400);
    await call(t, "PATCH", `/cloud/files/${id}`, ta, { trashed: true });
    expect((await call(t, "GET", "/cloud", ta)).json.files).toHaveLength(0);
    expect((await call(t, "GET", "/cloud?trash=1", ta)).json.files).toHaveLength(1);
    await call(t, "PATCH", `/cloud/files/${id}`, ta, { trashed: false });
    await call(t, "PATCH", `/cloud/files/${id}`, ta, { trashed: true });
    expect((await call(t, "DELETE", `/cloud/files/${id}`, ta)).status).toBe(200);
    expect(await t.run((ctx) => ctx.storage.get(sid))).toBeNull();
    expect((await call(t, "GET", "/cloud", ta)).json.used).toBe(0);
  });

  test("spaces: the owner hands over; the old owner becomes an admin and can no longer delete", async () => {
    const t = convexTest(schema, modules), a = await person(t), b = await person(t), ta = await session(t, a), tb = await session(t, b);
    const phoneB = (await t.run((ctx) => ctx.db.get("ttUsers", b)))!.phone;
    const s = (await call(t, "POST", "/spaces", ta, { name: "Chama", kind: "team" })).json.id;
    await call(t, "POST", `/spaces/${s}/members`, ta, { phone: phoneB });
    await call(t, "POST", `/spaces/${s}/join`, tb, { accept: true });
    expect((await call(t, "PATCH", `/spaces/${s}/members/${b}`, ta, { role: "owner" })).status).toBe(200);
    const view = await call(t, "GET", `/spaces/${s}`, ta);
    expect(view.json.me.role).toBe("admin");
    expect((await call(t, "DELETE", `/spaces/${s}`, ta)).status).toBe(403);
    expect((await call(t, "DELETE", `/spaces/${s}/members/${b}`, ta)).status).toBe(400); // the new owner cannot be removed
  });

  test("an archived module keeps its records readable but takes no new ones", async () => {
    const t = convexTest(schema, modules), owner = await person(t), m = await business(t, owner);
    await join(t, m, owner, "owner");
    const to = await session(t, owner), H = { "X-Merchant-Id": m };
    const id = (await call(t, "POST", "/modules", to, { name: "Repairs", fields: [{ key: "item", label: "Item", type: "text", required: true }] }, H)).json.id;
    await call(t, "POST", `/modules/${id}/records`, to, { data: { item: "Fridge" } }, H);
    await call(t, "PATCH", `/modules/${id}`, to, { status: "archived" }, H);
    expect((await call(t, "GET", `/modules/${id}/records`, to, undefined, H)).json.items).toHaveLength(1);
    expect((await call(t, "POST", `/modules/${id}/records`, to, { data: { item: "TV" } }, H)).status).toBe(400);
  });

  test("a feature switched to admins only is refused for normal people", async () => {
    const t = convexTest(schema, modules), admin = await person(t, { roles: ["client", "admin"] }), ta = await session(t, admin), tu = await session(t, await person(t));
    await call(t, "PUT", "/admin/flags/plus.spaces", ta, { on: true, audience: "admins", note: "Pilot" });
    expect((await call(t, "GET", "/spaces", tu)).status).toBe(403);
    expect((await call(t, "GET", "/spaces", ta)).status).toBe(200);
  });
});