/** "Allow" requests: the customer answers a business's request in the app (allow from wallet | M-Pesa prompt | decline). */
import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { fail, formatKes, jsonOr, kes } from "../kit";
import { networkOf, nowIso, randomCode } from "../lib";
import { fromWallet, sendPrompt, walletHas } from "../core/charge";
import { askSeen } from "../core/payments";
import type { Prompt } from "../core/payments";
import { checkMyPin } from "./pay";

export const pending = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttApprovals").withIndex("by_clientId_and_status", (q) => q.eq("clientId", a.userId).eq("status", "waiting")).order("desc").take(20);
    const items = [];
    for (const r of rows) {
      if (r._creationTime < Date.now() - 5 * 60_000) continue;
      const p = await ctx.db.get("ttPayments", r.paymentId);
      if (!p || p.status !== "PENDING") continue;
      const m = await ctx.db.get("ttMerchants", p.merchantId);
      const c = await ctx.db.get("ttCollections", p.collectionId);
      const d = p.dependentId ? await ctx.db.get("ttClientDependents", p.dependentId) : null;
      items.push({
        id: r._id, created_at: new Date(r._creationTime).toISOString(), payment_id: p._id, amount: kes(p.amountCents), currency: p.currency,
        lines: jsonOr<unknown[]>(p.lines, []), business_name: m?.name ?? "Business", verified: !!m?.verified, session: c?.name ?? "", for_name: d?.name ?? null,
      });
    }
    return items;
  },
});

type Claim = { mode: "declined"; checkoutRequestId: string } | { mode: "nopin"; senderAccount: string; prompt: Prompt } | { mode: "prompt"; prompt: Prompt };

/** Answer once: the status changes in the same step it is checked, so a double tap can never pay twice. */
export const claim = internalMutation({
  args: { approvalId: v.string(), userId: v.id("ttUsers"), decision: v.union(v.literal("allow"), v.literal("mpesa"), v.literal("decline")), phone: v.optional(v.string()), networkCode: v.optional(v.string()) },
  handler: async (ctx, a): Promise<Claim> => {
    const id = ctx.db.normalizeId("ttApprovals", a.approvalId);
    const ap = id ? await ctx.db.get("ttApprovals", id) : null;
    if (!ap || ap.clientId !== a.userId) throw fail(404, "Request not found", "NOT_FOUND");
    const p = await ctx.db.get("ttPayments", ap.paymentId);
    if (ap.status !== "waiting" || !p || p.status !== "PENDING") throw fail(400, "Already answered", "ANSWERED");
    const u = await ctx.db.get("ttUsers", a.userId);
    const m = await ctx.db.get("ttMerchants", p.merchantId);
    if (!u || !m) throw fail(404, "Request not found", "NOT_FOUND");
    if (u.frozenAt && a.decision !== "decline") throw fail(400, "Your Jamii account is frozen", "FROZEN");
    const done = async (status: string) => { await ctx.db.patch("ttApprovals", ap._id, { status, decidedAt: nowIso() }); await askSeen(ctx, ap.clientId); };
    if (a.decision === "decline") {
      await done("declined");
      return { mode: "declined", checkoutRequestId: p.checkoutRequestId ?? "" };
    }
    if (!m.waasAccount) throw fail(400, `${m.name} has no Jamii Wallet yet`, "NO_WALLET");
    const phone = a.phone ?? p.phone;
    const prompt = (networkCode: string): Prompt => ({
      paymentId: p._id, receiverAccount: m.waasAccount ?? "", phone, amountKes: kes(p.amountCents), networkCode, reference: p.accountReference, description: m.name,
    });
    if (a.decision === "allow") {
      if (!u.waasAccount || u.waasStatus !== "active") throw fail(400, "Open your Jamii Wallet first", "NEED_WALLET"); // decide() already asked for the PIN above the no-PIN amount
      await done("allowed");
      await ctx.db.insert("ttAudit", { userId: u._id, action: "wallet.allow", entity: "payment", entityId: p._id, meta: JSON.stringify({ amount: formatKes(p.amountCents) }) });
      return { mode: "nopin", senderAccount: u.waasAccount, prompt: prompt("wallet") };
    }
    const networkCode = a.networkCode ?? (phone === u.phone && u.networkCode !== "0" ? u.networkCode : networkOf(phone));
    await done("mpesa");
    // a fresh id until Olefi gives the real one, so an old answer can't match
    await ctx.db.patch("ttPayments", p._id, { networkCode, phone, checkoutRequestId: "APR" + randomCode(12) });
    return { mode: "prompt", prompt: prompt(networkCode) };
  },
});

/** What "Allow" needs before anything moves. */
export const look = internalQuery({
  args: { approvalId: v.string(), userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttApprovals", a.approvalId), ap = id ? await ctx.db.get("ttApprovals", id) : null, p = ap ? await ctx.db.get("ttPayments", ap.paymentId) : null, u = await ctx.db.get("ttUsers", a.userId);
    if (!ap || !p || !u || ap.clientId !== a.userId) throw fail(404, "Request not found", "NOT_FOUND");
    return { cents: p.amountCents, account: u.waasStatus === "active" ? u.waasAccount ?? null : null };
  },
});
export const promptOf = internalQuery({ args: { paymentId: v.id("ttPayments") }, handler: async (ctx, a): Promise<Prompt> => { const p = (await ctx.db.get("ttPayments", a.paymentId))!, m = (await ctx.db.get("ttMerchants", p.merchantId))!; return { paymentId: p._id, receiverAccount: m.waasAccount ?? "", phone: p.phone, amountKes: kes(p.amountCents), networkCode: p.networkCode, reference: p.accountReference, description: m.name }; } });
/** Enough money? And the PIN when the amount is above the person's no-PIN amount. Nothing is changed when this says no. */
export async function walletReady(ctx: ActionCtx, userId: Id<"ttUsers">, account: string | null, cents: number, pin?: string, always = false) {
  if (!account) throw fail(400, "Open your Jamii Wallet first", "NEED_WALLET");
  const has = await walletHas(ctx, account), need = kes(cents);
  if (has < need) throw fail(400, `Your wallet has ${formatKes(has * 100)}. You need ${formatKes(Math.round((need - has) * 100))} more.`, "LOW_BALANCE");
  await checkMyPin(ctx, userId, cents, pin, always);
}
export async function decide(ctx: ActionCtx, approvalId: string, userId: Id<"ttUsers">, decision: "allow" | "mpesa" | "decline", how: { pin?: string; phone?: string; networkCode?: string; ready?: boolean } = {}) {
  if (decision === "allow" && !how.ready) { const x: { cents: number; account: string | null } = await ctx.runQuery(internal.jamii.wallet.approvals.look, { approvalId, userId }); await walletReady(ctx, userId, x.account, x.cents, how.pin); }
  const c: Claim = await ctx.runMutation(internal.jamii.wallet.approvals.claim, { approvalId, userId, decision, phone: decision === "mpesa" ? how.phone : undefined, networkCode: decision === "mpesa" ? how.networkCode : undefined });
  if (c.mode === "declined") {
    await ctx.runMutation(internal.jamii.core.payments.applyResult, {
      checkoutRequestId: c.checkoutRequestId, success: false, resultCode: "1032", resultDesc: "Declined by customer in the app",
    });
    return { status: "declined" };
  }
  if (c.mode === "nopin") {
    const r = await fromWallet(ctx, c.senderAccount, c.prompt);
    if (!r.accepted) throw fail(400, r.message || "Wallet payment failed (check your balance)", "WALLET_FAILED");
    return { status: "processing", mode: "nopin", paymentId: c.prompt.paymentId };
  }
  const s = await sendPrompt(ctx, c.prompt);
  if (!s.accepted) throw fail(400, s.message || "Could not start the payment", "PROMPT_FAILED");
  return { status: "prompt_sent", paymentId: c.prompt.paymentId };
}

export const waitingFor = internalQuery({
  args: { paymentId: v.id("ttPayments") },
  handler: async (ctx, a) => {
    const ap = await ctx.db.query("ttApprovals").withIndex("by_paymentId", (q) => q.eq("paymentId", a.paymentId)).first();
    return ap?.status === "waiting" ? { id: ap._id, clientId: ap.clientId } : null;
  },
});

/** No answer in 60 seconds: send a normal M-Pesa prompt. */
export const fallback = internalAction({
  args: { paymentId: v.id("ttPayments") },
  handler: async (ctx, a) => {
    const w: { id: Id<"ttApprovals">; clientId: Id<"ttUsers"> } | null = await ctx.runQuery(internal.jamii.wallet.approvals.waitingFor, a);
    if (w) await decide(ctx, w.id, w.clientId, "mpesa").catch((e: unknown) => console.warn("approval fallback", e instanceof Error ? e.message : e));
    return null;
  },
});