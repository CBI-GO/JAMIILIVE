/** A parent paid fees, topped up the canteen, or allowed pocket money. */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import * as E from "./engine";

export const onPayment = internalMutation({
  args: { paymentId: v.id("ttPayments"), status: v.string(), refKind: v.string(), refId: v.string() },
  handler: async (ctx, a): Promise<null> => {
    const id = ctx.db.normalizeId("ttSchoolsPeople", a.refId), person = id ? await ctx.db.get("ttSchoolsPeople", id) : null, p = await ctx.db.get("ttPayments", a.paymentId), m = p ? await ctx.db.get("ttMerchants", p.merchantId) : null;
    if (!person || !p || !m || person.merchantId !== m._id) return null;
    const paid = a.status === "SUCCESS", payer = await ctx.db.get("ttUsers", p.clientId);
    if (a.refKind === "schools:pocket") { await E.act(ctx, m._id, { personId: person._id, kind: "pocket", title: paid ? `Pocket money: ${E.money(p.amountCents)} paid` : `Pocket money: ${E.money(p.amountCents)} not paid`, body: paid ? null : (p.resultDesc ?? null) }); return null; }
    if (!paid) return null;
    if (a.refKind === "schools:fee" && !(await ctx.db.query("ttSchoolsReceipts").withIndex("by_paymentId", (q) => q.eq("paymentId", p._id)).first())) await E.receipt(ctx, m, person, { cents: p.amountCents, method: "olefi", ref: p.transactionCode ?? p._id.slice(-8).toUpperCase(), paymentId: p._id, payerPhone: payer?.phone });
    if (a.refKind === "schools:canteen" && !(await ctx.db.query("ttSchoolsCanteen").withIndex("by_paymentId", (q) => q.eq("paymentId", p._id)).first())) { const left = await E.canteen(ctx, person, { kind: "topup", cents: p.amountCents, paymentId: p._id }); await E.act(ctx, m._id, { personId: person._id, kind: "canteen", title: `Canteen top-up ${E.money(p.amountCents)}`, body: `Balance ${E.money(left)}` }); }
    return null;
  },
});