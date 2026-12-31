/** Answers for the wallet area: bill prompts, money sent out, top-ups and wallet checks. */
import { scrub } from "../core/papers";
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import type { MutationCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { formatKes } from "../kit";
import { nowIso } from "../lib";
import { saveMoney } from "../core/money";
import { tellPhone } from "../core/reawap";

/** The receipt page of a movement of money. */
const receiptLink = async (ctx: MutationCtx, ref: string) => { const l = await ctx.db.query("ttMoneyLog").withIndex("by_ref", (q) => q.eq("ref", ref)).first(); return l ? `/receipt/${l._id}` : "/wallet"; };
const money = { reference: v.string(), success: v.boolean(), resultDesc: v.string(), providerRef: v.string(), refId: v.string() };

async function finishBill(ctx: MutationCtx, b: Doc<"ttWalletBillPayments">, ok: boolean, desc: string, providerRef: string) {
  if (b.status === "paid") return;
  await ctx.db.patch("ttWalletBillPayments", b._id, { status: ok ? "paid" : "failed", resultDesc: desc || undefined, providerRef: providerRef || undefined, completedAt: nowIso() });
  if (!ok) return;
  if (b.savedBillId && (await ctx.db.get("ttWalletSavedBills", b.savedBillId))) await ctx.db.patch("ttWalletSavedBills", b.savedBillId, { lastPaidAt: nowIso(), lastCents: b.cents });
  const u = b.payerId ? await ctx.db.get("ttUsers", b.payerId) : null;
  if (u && b.source === "wallet") await tellPhone(ctx, u.phone, `Jamii: ${formatKes(b.cents)} paid to ${b.target}${b.accountRef ? ` (${b.accountRef})` : ""}. Ref ${providerRef}`);
}

/** The gift was paid to the shop: the code starts working and goes to the person by WhatsApp. */
async function giftPaid(ctx: MutationCtx, raw: string) {
  const id = ctx.db.normalizeId("ttWalletVouchers", raw), x = id ? await ctx.db.get("ttWalletVouchers", id) : null; if (x?.status !== "waiting") return;
  await ctx.db.patch("ttWalletVouchers", x._id, { status: "active", balanceCents: x.valueCents }); const m = x.merchantId ? await ctx.db.get("ttMerchants", x.merchantId) : null;
  if (x.recipientPhone) await tellPhone(ctx, x.recipientPhone, `Jamii gift: a ${formatKes(x.valueCents)} voucher for ${m?.name ?? "a shop"}${x.message ? ` - "${x.message}"` : ""}. Code ${x.code}. Type it when you pay, or give it at the till. Ends ${x.expiresOn}.`);
}

/** A bill to a Jamii business, paid by M-Pesa prompt. */
export const onPayment = internalMutation({
  args: { paymentId: v.id("ttPayments"), status: v.string(), refKind: v.string(), refId: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttWalletBillPayments", a.refId);
    const b = id ? await ctx.db.get("ttWalletBillPayments", id) : null;
    const p = await ctx.db.get("ttPayments", a.paymentId);
    if (a.refKind === "wallet:voucher") { if (a.status === "SUCCESS") await giftPaid(ctx, a.refId); return null; }
    if (b) await finishBill(ctx, b, a.status === "SUCCESS", p?.resultDesc ?? "", p?.transactionCode ?? "");
    return null;
  },
});

export const onMoneyOut = internalMutation({
  args: money,
  handler: async (ctx, a) => {
    const [what, raw] = [a.refId.slice(0, a.refId.indexOf(":")), a.refId.slice(a.refId.indexOf(":") + 1)];
    if (what === "bill") {
      const id = ctx.db.normalizeId("ttWalletBillPayments", raw);
      const b = id ? await ctx.db.get("ttWalletBillPayments", id) : null;
      if (b) await finishBill(ctx, b, a.success, a.resultDesc, a.providerRef);
    } else if (what === "wt") {
      const id = ctx.db.normalizeId("ttWalletTransfers", raw);
      if (id) await ctx.db.patch("ttWalletTransfers", id, { status: a.success ? "SUCCESS" : "FAILED", resultDesc: a.resultDesc || undefined, reference: a.reference, completedAt: nowIso() });
    } else if (what === "send") {
      const id = ctx.db.normalizeId("ttWalletSends", raw), s = id ? await ctx.db.get("ttWalletSends", id) : null; if (!s || s.status !== "sending") return null;
      const u = await ctx.db.get("ttUsers", s.userId), to = s.how === "wallet" && s.toUserId ? await ctx.db.get("ttUsers", s.toUserId) : null, name = s.toName ?? s.toPhone.replace(/^254/, "0");
      await ctx.db.patch("ttWalletSends", s._id, { status: a.success ? "sent" : "failed", resultDesc: a.resultDesc || undefined, reference: a.reference, completedAt: nowIso() });
      await ctx.db.insert("ttNotices", { userId: s.userId, title: a.success ? `${formatKes(s.cents)} sent to ${name}` : `${formatKes(s.cents)} was not sent`, body: a.success ? `Ref ${a.providerRef}` : a.resultDesc || "Your money is still in your wallet.", link: await receiptLink(ctx, a.reference) });
      if (u && a.success) await tellPhone(ctx, u.phone, `Jamii: ${formatKes(s.cents)} sent to ${name}. Ref ${a.providerRef}.`);
      if (to && a.success) {
        const log = await saveMoney(ctx, { ref: `${a.reference}:in`, dir: "in", kind: "received", title: `From ${u?.verifiedName ?? u?.name ?? "a friend"}${s.note ? `: ${s.note}` : ""}`.slice(0, 100), cents: s.cents, status: "success", userId: to._id, code: a.providerRef || undefined, payerName: u?.verifiedName ?? u?.name, payeeName: to.verifiedName ?? to.name, payeeTo: to.waasAccount, wallet: true });
        await ctx.db.insert("ttNotices", { userId: to._id, title: `${formatKes(s.cents)} received`, body: `From ${u?.name ?? "a friend"}${s.note ? `: ${s.note}` : ""}. It is in your Jamii Wallet.`, link: `/receipt/${log}` });
        await tellPhone(ctx, to.phone, `Jamii: you received ${formatKes(s.cents)} from ${u?.name ?? "a friend"}. It is in your Jamii Wallet. Ref ${a.providerRef}.`);
      }
    } else if (what === "apr") {
      const id = ctx.db.normalizeId("ttPayments", raw);
      const p = id ? await ctx.db.get("ttPayments", id) : null;
      if (p?.checkoutRequestId)
        await ctx.runMutation(internal.jamii.core.payments.applyResult, {
          checkoutRequestId: p.checkoutRequestId, success: a.success, resultCode: a.success ? "0" : "1", resultDesc: a.resultDesc || (a.success ? "Paid from Jamii Wallet" : "Wallet payment failed"),
          transactionCode: a.providerRef || a.reference,
        });
    }
    return null;
  },
});

/** The customer's own wallet was topped up: either just a top-up, or the money for an outside bill, which is sent on now. */
export const onMoneyIn = internalMutation({
  args: money,
  handler: async (ctx, a) => {
    if (a.refId.startsWith("bill:")) {
      const id = ctx.db.normalizeId("ttWalletBillPayments", a.refId.slice(5));
      const b = id ? await ctx.db.get("ttWalletBillPayments", id) : null;
      if (b?.status !== "funding") return null;
      if (a.success) await ctx.scheduler.runAfter(0, internal.jamii.wallet.pay.sendBill, { id: b._id });
      else await finishBill(ctx, b, false, a.resultDesc || "Prompt not paid", "");
    } else if (a.refId.startsWith("ask:")) {
      const id = ctx.db.normalizeId("ttClientRequests", a.refId.slice(4));
      const q = id ? await ctx.db.get("ttClientRequests", id) : null;
      if (!q || q.status === "paid") return null;
      await ctx.db.patch("ttClientRequests", q._id, a.success ? { status: "paid", paidAt: nowIso() } : { status: "open" });
      if (a.success) await ctx.db.insert("ttNotices", { userId: q.userId, title: `${formatKes(q.cents)} received`, body: `From ${q.payerPhone.slice(0, 6)}••• into your Jamii Wallet`, link: await receiptLink(ctx, a.reference) });
    } else if (a.refId.startsWith("topup:")) {
      const id = ctx.db.normalizeId("ttUsers", a.refId.slice(6));
      const l = await ctx.db.query("ttMoneyLog").withIndex("by_ref", (q) => q.eq("ref", a.reference)).first(), u = id ? await ctx.db.get("ttUsers", id) : null;
      if (u) await ctx.db.insert("ttNotices", { userId: u._id, title: a.success ? `${formatKes(l?.cents ?? 0)} added to your wallet` : "Money was not added", body: a.success ? `Ref ${a.providerRef}` : a.resultDesc || undefined, link: l ? `/receipt/${l._id}` : "/wallet" });
      if (u && a.success) await tellPhone(ctx, u.phone, `Jamii: ${formatKes(l?.cents ?? 0)} added to your Jamii Wallet. Ref ${a.providerRef}.`);
    }
    return null;
  },
});

/** A Jamii admin checked the customer's ID: the name gets the blue tick. */
export const onOnboarding = internalMutation({
  args: { requestId: v.string(), approved: v.boolean(), accountNumber: v.string(), resultDesc: v.string(), refId: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttUsers", a.refId);
    const u = id ? await ctx.db.get("ttUsers", id) : null;
    if (!u || u.waasRequestId !== a.requestId) return null;
    await scrub(ctx, a.requestId);   // also when test mode answered by itself
    await ctx.db.patch("ttUsers", u._id, {
      walletKycStatus: a.approved ? "verified" : "rejected",
      ...(a.approved ? { verifiedAt: u.verifiedAt ?? nowIso(), verifiedName: u.verifiedName ?? u.name.toUpperCase(), waasStatus: "active", waasAccount: u.waasAccount ?? (a.accountNumber || undefined) } : {}),
    });
    await ctx.db.insert("ttNotices", {
      userId: u._id, title: a.approved ? "Your Jamii Wallet is verified" : "We could not verify your ID",
      body: a.approved ? "Your name now has the blue tick." : "Open Wallet and send clearer ID photos.", link: "/wallet",
    });
    if (a.approved && !u.verifiedAt) await ctx.db.insert("ttNotices", { userId: u._id, title: "Choose your own email address", body: "You are verified, so you can have one free Chat Mail address. Choose it before somebody else takes it.", link: "/chat/mail" });
    await tellPhone(ctx, u.phone, a.approved ? "Jamii: your Jamii Wallet is verified." : "Jamii: we could not verify your ID photos. Open Jamii > Wallet to try again.");
    return null;
  },
});