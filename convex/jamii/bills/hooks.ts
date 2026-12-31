/** Answers for bills: a customer paid (or did not), a refund went out (or did not). */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import { markFailed, markPaid, publish } from "./engine";

export const onPayment = internalMutation({
  args: { paymentId: v.id("ttPayments"), status: v.string(), refKind: v.string(), refId: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttBillsPays", a.refId);
    const p = id ? await ctx.db.get("ttBillsPays", id) : null;
    if (!p) return null;
    if (a.status === "SUCCESS") await markPaid(ctx, p); // also when it was cancelled or timed out: the money did arrive
    else await markFailed(ctx, p);
    return null;
  },
});

export const onMoneyOut = internalMutation({
  args: { reference: v.string(), success: v.boolean(), resultDesc: v.string(), providerRef: v.string(), refId: v.string() },
  handler: async (ctx, a) => {
    const [what, raw, cents] = a.refId.split(":");
    const id = what === "refund" ? ctx.db.normalizeId("ttBillsPays", raw) : null;
    const p = id ? await ctx.db.get("ttBillsPays", id) : null;
    if (!p || a.success) return null;
    await ctx.db.patch("ttBillsPays", p._id, { refundedCents: Math.max(0, p.refundedCents - Number(cents)), status: "paid", refundReason: `Refund failed: ${a.resultDesc}`.slice(0, 200) });
    await publish(ctx, p.merchantId, "pay", p.billId);
    return null;
  },
});