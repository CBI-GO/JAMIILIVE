import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "vitest";
import schema from "../schema";
import { internal } from "../_generated/api";
import { modules } from "../test.setup";
import type { Id } from "../_generated/dataModel";
import { sha256Hex } from "./lib";

async function newClient(t: ReturnType<typeof convexTest>, phone = "254712345678"): Promise<Id<"ttUsers">> {
  return t.run((ctx) =>
    ctx.db.insert("ttUsers", {
      phone, name: "MARY WANJIKU", roles: ["client"], status: "active", pinFails: 0, lang: "en",
      qrCode: "AABCDEFGHJKL", referralCode: "REF123", networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
    }),
  );
}

describe("Jamii safety", () => {
  test("freezing needs no code, unfreezing needs the right code", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    expect(await t.mutation(internal.jamii.safety.setFrozen, { userId, frozen: true })).toEqual({ frozen: true });
    expect(await t.mutation(internal.jamii.safety.setFrozen, { userId, frozen: false })).toHaveProperty("error");
    await t.mutation(internal.jamii.safety.issueSafetyCode, { userId, purpose: "unfreeze", codeHash: "good" });
    expect(await t.mutation(internal.jamii.safety.setFrozen, { userId, frozen: false, codeHash: "bad" })).toHaveProperty("error");
    expect((await t.query(internal.jamii.safety.overview, { userId })).frozen).toBe(true);
    expect(await t.mutation(internal.jamii.safety.setFrozen, { userId, frozen: false, codeHash: "good" })).toEqual({ frozen: false });
    // a used code cannot be used again
    await t.mutation(internal.jamii.safety.setFrozen, { userId, frozen: true });
    expect(await t.mutation(internal.jamii.safety.setFrozen, { userId, frozen: false, codeHash: "good" })).toHaveProperty("error");
  });

  test("an unfreeze code cannot delete the account", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    await t.mutation(internal.jamii.safety.issueSafetyCode, { userId, purpose: "unfreeze", codeHash: "c1" });
    expect(await t.mutation(internal.jamii.safety.deleteAccount, { userId, codeHash: "c1" })).toHaveProperty("error");
    const u = await t.run((ctx) => ctx.db.get("ttUsers", userId));
    expect(u?.status).toBe("active");
  });

  test("deleting erases personal details and signs out", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    await t.run((ctx) => ctx.db.insert("ttSessions", { tokenHash: "s1", userId, expiresAt: "2999-01-01T00:00:00.000Z" }));
    await t.mutation(internal.jamii.safety.issueSafetyCode, { userId, purpose: "delete_account", codeHash: "d1" });
    expect(await t.mutation(internal.jamii.safety.deleteAccount, { userId, codeHash: "d1" })).toEqual({ ok: true });
    const u = await t.run((ctx) => ctx.db.get("ttUsers", userId));
    expect(u?.name).toBe("Deleted user");
    expect(u?.status).toBe("deleted");
    expect(await t.query(internal.jamii.accounts.sessionUser, { tokenHash: "s1" })).toBeNull();
  });

  test("wallet cannot be chosen before it opens, no-PIN limit capped", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    await expect(t.mutation(internal.jamii.safety.setPrefs, { userId, paySource: "wallet" })).rejects.toThrow();
    await expect(t.mutation(internal.jamii.safety.setPrefs, { userId, nopinLimit: 5000 })).rejects.toThrow();
    await t.mutation(internal.jamii.safety.setPrefs, { userId, paySource: "mpesa", nopinLimit: 500, nopinConsent: true });
    const h = await t.query(internal.jamii.client.home, { userId });
    expect(h.client.pay_source).toBe("mpesa");
    expect(h.client.nopin_limit).toBe(500);
    expect(h.client.nopin_consent_at).not.toBeNull();
  });

  test("quick buttons are saved without repeats", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    expect((await t.query(internal.jamii.safety.quick, { userId })).custom).toBe(false);
    await t.mutation(internal.jamii.safety.setQuick, { userId, items: ["scan", "send", "scan"] });
    const q = await t.query(internal.jamii.safety.quick, { userId });
    expect(q.items).toEqual(["scan", "send"]);
    expect(q.custom).toBe(true);
  });

  test("trusted contact must be another Kenyan number", async () => {
    const t = convexTest(schema, modules);
    const userId = await newClient(t);
    await expect(t.mutation(internal.jamii.safety.setTrusted, { userId, phone: "254712345678" })).rejects.toThrow();
    await expect(t.mutation(internal.jamii.safety.setTrusted, { userId, phone: "12345" })).rejects.toThrow();
    await t.mutation(internal.jamii.safety.setTrusted, { userId, phone: "254700000001" });
    expect((await t.query(internal.jamii.safety.overview, { userId })).trustedPhone).toBe("254700000001");
  });
});

// ---------------- devices, log out, one save per key, drafts, home-screen apps, activity, reminders, low stock ----------------
type T = ReturnType<typeof convexTest>;
const FUTURE = "2999-01-01T00:00:00.000Z";

async function person(t: T, phone = "254712345678"): Promise<Id<"ttUsers">> {
  return t.run((ctx) => ctx.db.insert("ttUsers", {
    phone, name: "MARY WANJIKU", roles: ["client"], status: "active", pinFails: 0, lang: "en",
    qrCode: `A${phone.slice(-11)}`, referralCode: `R${phone.slice(-6)}`, networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
  }));
}
/** A signed-in session; returns the token to send as "Authorization: Bearer …". */
async function signIn(t: T, userId: Id<"ttUsers">, token: string) {
  const tokenHash = await sha256Hex(token);
  const id = await t.run((ctx) => ctx.db.insert("ttSessions", { tokenHash, userId, expiresAt: FUTURE }));
  return { token, id };
}
const call = (t: T, method: string, path: string, token: string, body?: unknown, extra: Record<string, string> = {}) =>
  t.fetch(`/api${path}`, { method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...extra }, body: body === undefined ? undefined : JSON.stringify(body) });

describe("devices and sessions", () => {
  test("a device is named on first use; a second device brings a notice; one can sign the other out", async () => {
    const t = convexTest(schema, modules), me = await person(t);
    const a = await signIn(t, me, "tt_phone_a"), b = await signIn(t, me, "tt_laptop_b");
    expect((await call(t, "GET", "/auth/sessions", a.token, undefined, { "X-Device-Id": "dev-phone", "X-Device": "Android - Chrome", "X-App": "onea" })).status).toBe(200);
    // first device: nobody else to warn
    expect(await t.run((ctx) => ctx.db.query("ttNotices").collect())).toHaveLength(0);
    const r = await call(t, "GET", "/auth/sessions", b.token, undefined, { "X-Device-Id": "dev-laptop", "X-Device": "Windows - Edge" });
    const list = (await r.json()) as { items: Array<{ id: string; device: string; current: boolean; app: string | null }> };
    expect(list.items).toHaveLength(2);
    expect(list.items[0]).toMatchObject({ current: true, device: "Windows - Edge" });
    expect(list.items.find((x) => !x.current)).toMatchObject({ device: "Android - Chrome", app: "onea" });
    const notices = await t.run((ctx) => ctx.db.query("ttNotices").collect());
    expect(notices).toHaveLength(1);
    expect(notices[0].body).toContain("Windows - Edge");
    // the laptop signs the phone out; the phone's token stops working
    expect((await call(t, "DELETE", `/auth/sessions/${a.id}`, b.token)).status).toBe(200);
    expect((await call(t, "GET", "/auth/sessions", a.token)).status).toBe(401);
  });

  test("someone cannot sign out another person's device", async () => {
    const t = convexTest(schema, modules), me = await person(t), other = await person(t, "254722000111");
    const mine = await signIn(t, me, "tt_mine"), theirs = await signIn(t, other, "tt_theirs");
    expect((await call(t, "DELETE", `/auth/sessions/${theirs.id}`, mine.token)).status).toBe(404);
    expect((await call(t, "GET", "/auth/sessions", theirs.token)).status).toBe(200);
  });

  test("sign out all other devices keeps this one; log out ends the session on the server", async () => {
    const t = convexTest(schema, modules), me = await person(t);
    const a = await signIn(t, me, "tt_a"), b = await signIn(t, me, "tt_b"), c = await signIn(t, me, "tt_c");
    expect(await (await call(t, "POST", "/auth/sessions/end-others", a.token)).json()).toMatchObject({ signed_out: 2 });
    expect((await call(t, "GET", "/auth/sessions", b.token)).status).toBe(401);
    expect((await call(t, "GET", "/auth/sessions", c.token)).status).toBe(401);
    expect((await call(t, "POST", "/auth/logout", a.token)).status).toBe(200);
    expect((await call(t, "GET", "/auth/sessions", a.token)).status).toBe(401);
    // logging out twice never fails
    expect((await call(t, "POST", "/auth/logout", a.token)).status).toBe(200);
  });
});

describe("one save per Idempotency-Key", () => {
  test("the same key twice saves once and gives the same answer", async () => {
    const t = convexTest(schema, modules), me = await person(t), s = await signIn(t, me, "tt_idem");
    const key = { "Idempotency-Key": "k_1234567890abcdef" };
    const r1 = await call(t, "PUT", "/me/drafts/post:me", s.token, { data: { body: "Habari" }, at: 1000 }, key);
    const r2 = await call(t, "PUT", "/me/drafts/post:me", s.token, { data: { body: "changed" }, at: 2000 }, key);
    expect(r1.status).toBe(200);
    expect(r2.headers.get("Idempotent-Replayed")).toBe("true");
    expect(await r2.json()).toEqual(await r1.json());
    const d = await (await call(t, "GET", "/me/drafts/post:me", s.token)).json() as { draft: { data: { body: string } } };
    expect(d.draft.data.body).toBe("Habari"); // the replay did not save "changed"
  });

  test("a failed request is forgotten, so trying again really tries again", async () => {
    const t = convexTest(schema, modules), me = await person(t), s = await signIn(t, me, "tt_idem2");
    const key = { "Idempotency-Key": "k_failfailfail1" };
    expect((await call(t, "PUT", "/me/drafts/BAD KEY!", s.token, { data: 1 }, key)).status).toBe(400);
    expect((await call(t, "PUT", "/me/drafts/BAD KEY!", s.token, { data: 1 }, key)).status).toBe(400);
    expect(await t.run((ctx) => ctx.db.query("ttIdem").collect())).toHaveLength(0);
  });

  test("keys belong to one person: another person's identical key is a different save", async () => {
    const t = convexTest(schema, modules), a = await signIn(t, await person(t), "tt_pa"), b = await signIn(t, await person(t, "254733000222"), "tt_pb");
    const key = { "Idempotency-Key": "k_samesamesame1" };
    await call(t, "PUT", "/me/drafts/note", a.token, { data: "A", at: 5 }, key);
    expect((await call(t, "PUT", "/me/drafts/note", b.token, { data: "B", at: 5 }, key)).headers.get("Idempotent-Replayed")).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("ttDrafts").collect())).toHaveLength(2);
  });
});

describe("drafts", () => {
  test("an older copy from an offline device never overwrites a newer one", async () => {
    const t = convexTest(schema, modules), userId = await person(t);
    await t.mutation(internal.jamii.safety.putDraft, { userId, key: "profile", data: JSON.stringify({ v: "new" }), at: 2000 });
    expect(await t.mutation(internal.jamii.safety.putDraft, { userId, key: "profile", data: JSON.stringify({ v: "old" }), at: 1000 })).toMatchObject({ newer: true });
    expect((await t.query(internal.jamii.safety.getDraft, { userId, key: "profile" })).draft?.data).toEqual({ v: "new" });
    await t.mutation(internal.jamii.safety.dropDraft, { userId, key: "profile" });
    expect((await t.query(internal.jamii.safety.getDraft, { userId, key: "profile" })).draft).toBeNull();
  });
});

describe("home-screen apps", () => {
  test("each installed app reports itself; the list marks this device; it can be forgotten", async () => {
    const t = convexTest(schema, modules), me = await person(t), s = await signIn(t, me, "tt_apps");
    const phone = { "X-Device-Id": "dev-1", "X-Device": "Android - Chrome" };
    await call(t, "POST", "/me/apps/opened", s.token, { app: "onea" }, phone);
    await call(t, "POST", "/me/apps/opened", s.token, { app: "getgo" }, phone);
    await call(t, "POST", "/me/apps/opened", s.token, { app: "onea" }, phone); // opening again is not a second install
    const r = await (await call(t, "GET", "/me/apps", s.token, undefined, phone)).json() as { items: Array<{ id: string; app: string; this_device: boolean }> };
    expect(r.items.map((x) => x.app).sort()).toEqual(["getgo", "onea"]);
    expect(r.items.every((x) => x.this_device)).toBe(true);
    const elsewhere = await (await call(t, "GET", "/me/apps", s.token, undefined, { "X-Device-Id": "dev-2" })).json() as { items: Array<{ this_device: boolean }> };
    expect(elsewhere.items.some((x) => x.this_device)).toBe(false);
    await call(t, "DELETE", `/me/apps/${r.items[0].id}`, s.token);
    expect(((await (await call(t, "GET", "/me/apps", s.token)).json()) as { items: unknown[] }).items).toHaveLength(1);
  });
});

describe("account activity", () => {
  test("sign-ins and notices come back in one list, newest first", async () => {
    const t = convexTest(schema, modules), userId = await person(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("ttAudit", { userId, action: "auth.new_device", entity: "session", entityId: "x", meta: JSON.stringify({ device: "iPhone - Safari" }) });
      await ctx.db.insert("ttNotices", { userId, title: "Your order is on the way" });
    });
    const r = await t.query(internal.jamii.safety.timeline, { userId });
    expect(r.items.map((x) => x.title)).toEqual(["Your order is on the way", "New device signed in"]);
    expect(r.items[1].body).toBe("iPhone - Safari");
    expect((await t.query(internal.jamii.safety.timeline, { userId, kind: "security" })).items).toHaveLength(1);
  });
});

describe("programme reminders", () => {
  test("a reminder sends one notice before the programme, once per airing", async () => {
    vi.useFakeTimers();
    try {
      // Wednesday 2026-12-23, 18:55 in Nairobi; the programme starts 19:00
      vi.setSystemTime(new Date("2026-12-23T15:55:00Z"));
      const t = convexTest(schema, modules), userId = await person(t);
      const prog = await t.run(async (ctx) => {
        const channelId = await ctx.db.insert("ttSocialChannels", { name: "Radio Jamii", kind: "radio", country: "KE", membersOnly: false, category: "talk", status: "active", rank: 1 });
        return ctx.db.insert("ttSocialPrograms", { channelId, title: "Jioni Show", host: "Wanjiru", days: [3], from: "19:00", to: "21:00" });
      });
      await t.run((ctx) => ctx.db.insert("ttSocialMine", { userId, kind: "remind", target: prog, n: 10 }));
      expect(await t.mutation(internal.jamii.social.studio.sendProgrammeReminders, {})).toEqual({ sent: 1 });
      expect(await t.mutation(internal.jamii.social.studio.sendProgrammeReminders, {})).toEqual({ sent: 0 });
      const n = await t.run((ctx) => ctx.db.query("ttNotices").collect());
      expect(n[0].title).toBe("Jioni Show starts in 5 min");
    } finally { vi.useRealTimers(); }
  });

  test("no notice too early, or on a day the programme does not air", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-23T14:00:00Z")); // 17:00 Nairobi: too early
      const t = convexTest(schema, modules), userId = await person(t);
      const prog = await t.run(async (ctx) => {
        const channelId = await ctx.db.insert("ttSocialChannels", { name: "TV Moja", kind: "tv", country: "KE", membersOnly: false, category: "news", status: "active", rank: 1 });
        return ctx.db.insert("ttSocialPrograms", { channelId, title: "News", days: [3], from: "19:00", to: "20:00" });
      });
      await t.run((ctx) => ctx.db.insert("ttSocialMine", { userId, kind: "remind", target: prog, n: 10 }));
      expect(await t.mutation(internal.jamii.social.studio.sendProgrammeReminders, {})).toEqual({ sent: 0 });
      vi.setSystemTime(new Date("2026-12-24T15:55:00Z")); // Thursday: not aired
      expect(await t.mutation(internal.jamii.social.studio.sendProgrammeReminders, {})).toEqual({ sent: 0 });
    } finally { vi.useRealTimers(); }
  });
});

describe("low-stock alerts", () => {
  test("one notice when stock crosses the reorder level, to the owner and the storekeeper only", async () => {
    const t = convexTest(schema, modules), owner = await person(t), keeper = await person(t, "254700111222"), cashier = await person(t, "254700333444");
    const { merchantId, productId, branchId } = await t.run(async (ctx) => {
      const merchantId = await ctx.db.insert("ttMerchants", { ownerId: owner, name: "Mama Duka", kind: "shop", status: "active", country: "KE", currency: "KES", settlementMode: "waas", kycStatus: "approved", feePercent: 0, verified: true });
      await ctx.db.insert("ttMerchantMembers", { merchantId, userId: keeper, role: "operator", staffRole: "storekeeper", status: "active" });
      await ctx.db.insert("ttMerchantMembers", { merchantId, userId: cashier, role: "operator", staffRole: "cashier", status: "active" });
      const branchId = await ctx.db.insert("ttErpBranches", { merchantId, name: "Main" });
      const productId = await ctx.db.insert("ttErpProducts", { merchantId, sku: "SUG1", name: "Sugar 1kg", unit: "pc", soldByWeight: false, costCents: 15000, priceCents: 18000, vatRate: 16, reorderLevel: 5, reorderQty: 20, trackExpiry: false, online: true, active: true, barcodes: [] });
      await ctx.db.insert("ttErpStock", { merchantId, productId, branchId, qty: 10, avgCents: 15000 });
      return { merchantId, productId, branchId };
    });
    const { moveStock } = await import("./erp/engine");
    const sell = (n: number) => t.run((ctx) => moveStock(ctx, { merchantId, productId, branchId, qty: -n, kind: "sale" }));
    await sell(4); // 6 left: above the level
    expect(await t.run((ctx) => ctx.db.query("ttNotices").collect())).toHaveLength(0);
    await sell(2); // 4 left: crossed
    const n = await t.run((ctx) => ctx.db.query("ttNotices").collect());
    expect(n.map((x) => x.userId).sort()).toEqual([owner, keeper].sort());
    expect(n[0].title).toBe("Low stock: Sugar 1kg");
    await sell(1); // still low: no second alert
    expect(await t.run((ctx) => ctx.db.query("ttNotices").collect())).toHaveLength(2);
  });
});

describe("Jamii Hub", () => {
  test("tasks are private: another person cannot see, change or delete them", async () => {
    const t = convexTest(schema, modules), a = await signIn(t, await person(t), "tt_hub_a"), b = await signIn(t, await person(t, "254744000555"), "tt_hub_b");
    const made = await (await call(t, "POST", "/hub", a.token, { kind: "task", title: "Buy school uniform", priority: 3, due: "2026-12-28" })).json() as { item: { id: string; status: string } };
    expect(made.item.status).toBe("todo");
    expect(((await (await call(t, "GET", "/hub", b.token)).json()) as { items: unknown[] }).items).toHaveLength(0);
    expect((await call(t, "PATCH", `/hub/${made.item.id}`, b.token, { title: "hacked" })).status).toBe(404);
    expect((await call(t, "DELETE", `/hub/${made.item.id}`, b.token)).status).toBe(404);
    expect(((await (await call(t, "GET", "/hub", a.token)).json()) as { items: Array<{ title: string }> }).items[0].title).toBe("Buy school uniform");
  });

  test("a repeating task done comes back on its next date; archive hides it", async () => {
    const t = convexTest(schema, modules), a = await signIn(t, await person(t), "tt_hub_r");
    const { item } = await (await call(t, "POST", "/hub", a.token, { kind: "task", title: "Pay rent", due: "2099-01-31", repeat: "monthly" })).json() as { item: { id: string } };
    const r = await (await call(t, "PATCH", `/hub/${item.id}`, a.token, { status: "done" })).json() as { item: { status: string; due: string }; next_due: string };
    expect(r.next_due).toBe("2099-02-28");
    expect(r.item).toMatchObject({ status: "todo", due: "2099-02-28" });
    await call(t, "PATCH", `/hub/${item.id}`, a.token, { archived: true });
    expect(((await (await call(t, "GET", "/hub", a.token)).json()) as { items: unknown[] }).items).toHaveLength(0);
    expect(((await (await call(t, "GET", "/hub?archived=1", a.token)).json()) as { items: unknown[] }).items).toHaveLength(1);
  });

  test("a reminder becomes one notice when due", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-23T05:00:00Z")); // 08:00 Nairobi
      const t = convexTest(schema, modules), userId = await person(t);
      await t.mutation(internal.jamii.hub.hubCreate, { userId, item: { kind: "reminder", title: "Call mum", due: "2026-12-23T09:00", remind: 15 } });
      expect(await t.mutation(internal.jamii.hub.sendHubReminders, {})).toMatchObject({ sent: 0 }); // 08:00: too early
      vi.setSystemTime(new Date("2026-12-23T05:46:00Z")); // 08:46
      expect(await t.mutation(internal.jamii.hub.sendHubReminders, {})).toMatchObject({ sent: 1 });
      expect(await t.mutation(internal.jamii.hub.sendHubReminders, {})).toMatchObject({ sent: 0 });
      const n = await t.run((ctx) => ctx.db.query("ttNotices").collect());
      expect(n[0].title).toBe("Reminder: Call mum");
    } finally { vi.useRealTimers(); }
  });
});

describe("Admin Centre", () => {
  test("only admins; statuses are checked; changes are logged; the assignee is told", async () => {
    const t = convexTest(schema, modules), owner = await person(t), helper = await person(t, "254755000666"), plain = await person(t, "254766000777");
    await t.run(async (ctx) => { await ctx.db.patch("ttUsers", owner, { roles: ["admin"] }); await ctx.db.patch("ttUsers", helper, { roles: ["admin"] }); });
    const o = await signIn(t, owner, "tt_admin_o"), p = await signIn(t, plain, "tt_admin_p");
    expect((await call(t, "GET", "/admin/centre?kind=incident", p.token)).status).toBe(403);
    expect((await call(t, "POST", "/admin/centre", o.token, { kind: "test", title: "Login works", status: "flying" })).status).toBe(400);
    const r = await (await call(t, "POST", "/admin/centre", o.token, { kind: "incident", title: "Radio Jamii down", priority: 3, assigneeId: helper })).json() as { item: { id: string; status: string } };
    expect(r.item.status).toBe("open");
    const u = await (await call(t, "PATCH", `/admin/centre/${r.item.id}`, o.token, { kind: "incident", title: "Radio Jamii down", status: "fixed", note: "Stream URL replaced" })).json() as { item: { log: Array<{ text: string }> } };
    expect(u.item.log.map((l) => l.text)).toEqual(["Created", "Status: open → fixed", "Stream URL replaced"]);
    const told = await t.run((ctx) => ctx.db.query("ttNotices").collect());
    expect(told.some((n) => n.userId === helper && n.title.includes("Radio Jamii down"))).toBe(true);
  });
});