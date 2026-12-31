/** Answers for the business area: a payment link was paid, or Olefi finished checking a business. */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import { addPoints, giveBack } from "../core/vouchers";
import { nowIso } from "../lib";
import { queueWhatsApp } from "../core/reawap";
import { billDone } from "./partner";
import { afterRefund, resaleDone, seasonPaid, sharesDone } from "./tickets";

export const onPayment = internalMutation({
  args: { paymentId: v.id("ttPayments"), status: v.string(), refKind: v.string(), refId: v.string() },
  handler: async (ctx, a) => {
    if (a.refKind === "business:season" && a.status === "SUCCESS") { await seasonPaid(ctx, a.refId, a.paymentId); return null; }
    if (a.refKind !== "business:link" || a.status !== "SUCCESS") return null;
    const id = ctx.db.normalizeId("ttBusinessLinks", a.refId);
    if (id && (await ctx.db.get("ttBusinessLinks", id))) await ctx.db.patch("ttBusinessLinks", id, { status: "paid", paidAt: nowIso() });
    return null;
  },
});

/** A refund left the business's wallet, or Olefi refused it. */
export const onMoneyOut = internalMutation({
  args: { reference: v.string(), success: v.boolean(), resultDesc: v.string(), providerRef: v.string(), refId: v.string() },
  handler: async (ctx, a) => {
    if (a.refId.startsWith("share:")) { await sharesDone(ctx, a.refId.slice(6), a.success); return null; }
    if (a.refId.startsWith("bill:")) { const [, invoice, cents, payer] = a.refId.split(":"); await billDone(ctx, invoice, Number(cents), payer, a.success, a.resultDesc, a.providerRef || a.reference); return null; }
    const id = a.refId.startsWith("refund:") ? ctx.db.normalizeId("ttBusinessRefundRequests", a.refId.slice(7)) : null;
    const r = id ? await ctx.db.get("ttBusinessRefundRequests", id) : null;
    const p = r ? await ctx.db.get("ttPayments", r.paymentId) : null;
    if (!r || !p || r.status !== "sending") return null;
    await ctx.db.patch("ttBusinessRefundRequests", r._id, a.success ? { status: "refunded", decidedAt: nowIso() } : { status: "open", response: `Refund failed: ${a.resultDesc}`.slice(0, 300) });
    await ctx.db.patch("ttPayments", p._id, { refundStatus: a.success ? "refunded" : undefined });
    const gift = p.refKind === "wallet:voucher" && p.refId ? ctx.db.normalizeId("ttWalletVouchers", p.refId) : null; // stopped while the refund was on its way
    if (gift) await ctx.db.patch("ttWalletVouchers", gift, a.success ? { status: "cancelled", balanceCents: 0 } : { status: "active" });
    const m = await ctx.db.get("ttMerchants", r.merchantId);
    if (a.success) {
      await afterRefund(ctx, { ...p, refundStatus: "refunded" });
      await giveBack(ctx, p);
      await addPoints(ctx, p.clientId, -(p.paidCents ?? p.amountCents));
      const c = await ctx.db.get("ttCollections", p.collectionId);
      const cents = p.paidCents ?? p.amountCents;
      if (c) await ctx.db.patch("ttCollections", c._id, { paidCents: Math.max(0, (c.paidCents ?? 0) - cents), monthCents: c.month === p.day.slice(0, 7) ? Math.max(0, (c.monthCents ?? 0) - cents) : c.monthCents });
      await ctx.db.insert("ttNotices", { userId: r.userId, title: `${m?.name ?? "The business"} refunded you`, body: a.providerRef ? `Ref ${a.providerRef}` : undefined, link: "/activity" });
      const u = await ctx.db.get("ttUsers", r.userId);
      if (u) await queueWhatsApp(ctx, u.phone, `Jamii: ${m?.name ?? "The business"} refunded your payment. Ref ${a.providerRef}`);
    } else if (m) await ctx.db.insert("ttNotices", { userId: m.ownerId, title: "A refund could not be sent", body: a.resultDesc || "Check your wallet balance and try again.", link: "/merchant/grow" });
    return null;
  },
});

export const onOnboarding = internalMutation({
  args: { requestId: v.string(), approved: v.boolean(), accountNumber: v.string(), resultDesc: v.string(), refId: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttMerchants", a.refId);
    const m = id ? await ctx.db.get("ttMerchants", id) : null;
    if (!m || m.waasRequestId !== a.requestId) return null;
    const account = m.waasAccount ?? (a.accountNumber || undefined);
    // an admin's suspension is never undone by this answer
    await ctx.db.patch("ttMerchants", m._id, { kycStatus: a.approved ? "approved" : "rejected", waasAccount: account, status: a.approved && account && m.status === "pending" ? "active" : m.status });
    const title = a.approved ? `${m.name}'s Jamii Wallet is approved` : `We could not approve ${m.name}'s papers`;
    const body = a.approved ? "You can now collect payments. Money goes straight to your wallet." : "Jamii support will contact you.";
    await ctx.db.insert("ttNotices", { userId: m.ownerId, title, body, link: "/merchant" });
    const o = await ctx.db.get("ttUsers", m.ownerId);
    if (o) await queueWhatsApp(ctx, o.phone, `Jamii: ${title}. ${body}`);
    return null;
  },
});

/** A resale buyer paid the seller's own wallet, or did not. */
export const onMoneyIn = internalMutation({
  args: { reference: v.string(), success: v.boolean(), resultDesc: v.string(), providerRef: v.string(), refId: v.string() },
  handler: async (ctx, a): Promise<null> => { if (a.refId.startsWith("resale:")) { const [, id, phone] = a.refId.split(":"); await resaleDone(ctx, id, phone, a.success); }; return null; },
});