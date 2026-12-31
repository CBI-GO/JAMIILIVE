import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "vitest";
import schema from "../../schema";
import { internal } from "../../_generated/api";
import { modules } from "../../test.setup";
import type { Id } from "../../_generated/dataModel";

type T = ReturnType<typeof convexTest>;

async function setup(t: T, opts: { promptsEnabled?: boolean; maxPerTxn?: number; dailyLimit?: number; phone?: string } = {}) {
  return t.run(async (ctx) => {
    const clientId = await ctx.db.insert("ttUsers", {
      phone: opts.phone ?? "254712345678", name: "MARY WANJIKU", roles: ["client"], status: "active", pinFails: 0, lang: "en",
      qrCode: "AABCDEFGHJKL", referralCode: "REF123", networkCode: "63902", maxPerTxn: opts.maxPerTxn ?? 5000, dailyLimit: opts.dailyLimit ?? 20000,
      promptsEnabled: opts.promptsEnabled ?? true,
    });
    const ownerId = await ctx.db.insert("ttUsers", {
      phone: "254700000001", name: "OWNER", roles: ["client", "merchant"], status: "active", pinFails: 0, lang: "en",
      qrCode: "AOWNER000001", referralCode: "OWN123", networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
    });
    const merchantId = await ctx.db.insert("ttMerchants", {
      ownerId, name: "Mama Shop", kind: "shop", status: "active", country: "KE", currency: "KES", settlementMode: "WAAS",
      waasAccount: "700000001", kycStatus: "approved", feePercent: 0, verified: true,
    });
    const collectionId: Id<"ttCollections"> = await ctx.db.insert("ttCollections", {
      merchantId, name: "Till", kind: "other", priceCents: 0, currency: "KES", ticketPrefix: "TIL", ticketSeq: 0, allowRepeat: true,
      pricingMode: "custom", status: "open", systemKind: "till",
    });
    return { clientId, merchantId, collectionId };
  });
}

describe("Jamii payment engine", () => {
  test("a business cannot prompt a customer who has not allowed prompts", async () => {
    const t = convexTest(schema, modules);
    const s = await setup(t, { promptsEnabled: false });
    await expect(t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 10000, source: "scan" })).rejects.toThrow(/not allowed payment prompts/);
  });

  test("per-payment and daily limits apply to business scans", async () => {
    const t = convexTest(schema, modules);
    const s = await setup(t, { maxPerTxn: 1000, dailyLimit: 1500 });
    await expect(t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 100_100, source: "scan" })).rejects.toThrow(/per-payment limit/);
    await t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 100_000, source: "scan", refId: "a" });
    await expect(t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 60_000, source: "scan", refId: "b" })).rejects.toThrow(/daily limit/);
  });

  test("a blocked business cannot prompt", async () => {
    const t = convexTest(schema, modules);
    const s = await setup(t);
    await t.run((ctx) => ctx.db.insert("ttMerchantBlocks", { userId: s.clientId, merchantId: s.merchantId }));
    await expect(t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 10000, source: "scan" })).rejects.toThrow(/blocked/);
  });

  test("a second scan while a prompt is waiting reuses it", async () => {
    const t = convexTest(schema, modules);
    const s = await setup(t);
    const a = await t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 10000, source: "scan" });
    const b = await t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 10000, source: "scan" });
    expect(b.duplicate).toBe(true);
    expect(b.paymentId).toBe(a.paymentId);
  });

  test("a result is applied once and underpayment fails", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema, modules);
    const s = await setup(t);
    const a = await t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 10000, source: "app" });
    await t.mutation(internal.jamii.core.payments.markSent, { paymentId: a.paymentId, accepted: true, checkoutRequestId: "CO1", message: "", simulated: false });
    await t.mutation(internal.jamii.core.payments.applyResult, { checkoutRequestId: "CO1", success: true, paidKes: 100, transactionCode: "X1" });
    const again = await t.mutation(internal.jamii.core.payments.applyResult, { checkoutRequestId: "CO1", success: false });
    expect(again).toMatchObject({ ignored: "already final" });
    const p = await t.run((ctx) => ctx.db.get("ttPayments", a.paymentId));
    expect(p?.status).toBe("SUCCESS");
    const tickets = await t.run((ctx) => ctx.db.query("ttTickets").withIndex("by_paymentId", (q) => q.eq("paymentId", a.paymentId)).take(5));
    expect(tickets).toHaveLength(1);

    const b = await t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 10000, source: "app", refId: "u" });
    await t.mutation(internal.jamii.core.payments.markSent, { paymentId: b.paymentId, accepted: true, checkoutRequestId: "CO2", message: "", simulated: false });
    await t.mutation(internal.jamii.core.payments.applyResult, { checkoutRequestId: "CO2", success: true, paidKes: 50 });
    expect((await t.run((ctx) => ctx.db.get("ttPayments", b.paymentId)))?.status).toBe("FAILED");
    vi.useRealTimers();
  });

  test("money never goes to a business without its own wallet", async () => {
    const t = convexTest(schema, modules);
    const s = await setup(t);
    await t.run((ctx) => ctx.db.patch("ttMerchants", s.merchantId, { waasAccount: undefined }));
    await expect(t.mutation(internal.jamii.core.payments.createCharge, { clientId: s.clientId, collectionId: s.collectionId, amountCents: 10000, source: "app" })).rejects.toThrow(/no Jamii Wallet/);
  });
});