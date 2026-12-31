/**
 * Money moving in or out of a Jamii Wallet, and what happens when it is finished.
 *
 * In an area route (action):
 *   await startMoneyOut(ctx, { area: "bills", refId, send: (reference) => olefi.sendMoney({ ..., reference }) });
 * The money leaves the wallet FIRST (core/ledger.ts), so two payments can never spend the same shilling. Then:
 *   - to another Jamii Wallet: it arrives in the same step;
 *   - to M-Pesa, a till or a paybill: it waits "on the way" until Olefi says paid (gone) or failed (back in the wallet).
 * The end is told to the area that started it: jamii/<area>/hooks:onMoneyOut, :onMoneyIn or :onOnboarding.
 */
import { makeFunctionReference } from "convex/server";
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import type { ActionCtx, MutationCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { formatKes } from "../kit";
import { randomCode } from "../lib";
import { closeMoney, openMoney, saveMoney, walletOwner } from "./money";
import { entryOf, modeOfRef, move } from "./ledger";
import { isSimulated, sendOut, type PayResult, type Sent } from "./olefi";

const AREA_RE = /^[a-z][a-zA-Z0-9]{1,30}$/;
const SIMULATED_MS = 3_000;

export type MoneyOutArgs = { reference: string; success: boolean; resultDesc: string; providerRef: string; refId: string };
export type OnboardingArgs = { requestId: string; approved: boolean; accountNumber: string; resultDesc: string; refId: string };

const outRef = (area: string) => makeFunctionReference<"mutation", MoneyOutArgs, unknown>(`jamii/${area}/hooks:onMoneyOut`);
const inRef = (area: string) => makeFunctionReference<"mutation", MoneyOutArgs, unknown>(`jamii/${area}/hooks:onMoneyIn`);
const kycRef = (area: string) => makeFunctionReference<"mutation", OnboardingArgs, unknown>(`jamii/${area}/hooks:onOnboarding`);

const sentV = v.object({ dir: v.string(), kind: v.string(), title: v.string(), account: v.string(), cents: v.number(), reference: v.optional(v.string()), payerPhone: v.optional(v.string()), payeeTo: v.optional(v.string()), payeeName: v.optional(v.string()) });
const orderV = v.object({ account: v.string(), cents: v.number(), note: v.string(), to: v.union(v.object({ kind: v.literal("jamii"), account: v.string() }), v.object({ kind: v.union(v.literal("phone"), v.literal("till")), number: v.string() }), v.object({ kind: v.literal("paybill"), number: v.string(), ref: v.string() })) });

export const register = internalMutation({
  args: { ref: v.string(), kind: v.string(), area: v.string(), refId: v.string(), account: v.optional(v.string()), cents: v.optional(v.number()) },
  handler: async (ctx, a) => {
    if (!AREA_RE.test(a.area)) throw new Error("bad area");
    await ctx.db.insert("ttPayRequests", { ...a, status: "pending" });
    return null;
  },
});

/** The answer about one request. Applied once. paidKes: what really came in. */
async function finish(ctx: MutationCtx, a: { ref: string; kind: string; success: boolean; resultDesc: string; providerRef: string; paidKes?: number }) {
  const rows = await ctx.db.query("ttPayRequests").withIndex("by_ref", (q) => q.eq("ref", a.ref)).take(20);
  // money that arrives after a "failed" still belongs to the person
  const r = rows.find((x) => x.kind === a.kind && (x.status === "pending" || (a.kind === "in" && a.success && x.status === "failed")));
  if (!r) return false;
  await ctx.db.patch("ttPayRequests", r._id, { status: a.success ? "success" : "failed", resultDesc: a.resultDesc });
  if (a.kind === "in" && a.success && r.account) {
    const cents = a.paidKes === undefined ? r.cents ?? 0 : Math.round(a.paidKes * 100);
    await move(ctx, { ref: a.ref, from: "OLEFI", to: r.account, cents, kind: "in", note: a.providerRef, mode: modeOfRef(a.ref) });
  }
  if (a.kind === "out") {
    const hold = await entryOf(ctx, a.ref), held = hold && (await ctx.db.query("ttLedger").withIndex("by_ref", (q) => q.eq("ref", a.ref)).take(2)).some((l) => l.number === "TRANSIT");
    if (hold && held && r.account && r.cents) // the same book as the hold, also when the keys changed in between
      await move(ctx, a.success ? { ref: `${a.ref}:out`, from: "TRANSIT", to: "OLEFI", cents: r.cents, kind: "out", note: a.providerRef, mode: hold.mode } : { ref: `${a.ref}:back`, from: "TRANSIT", to: r.account, cents: r.cents, kind: "back", note: a.resultDesc, mode: hold.mode });
  }
  if (a.kind !== "onboarding") await closeMoney(ctx, a.ref, a.success, a.resultDesc, a.providerRef);
  const said = { reference: a.ref, success: a.success, resultDesc: a.resultDesc, providerRef: a.providerRef, refId: r.refId };
  if (a.kind === "out") await ctx.scheduler.runAfter(0, outRef(r.area), said);
  else if (a.kind === "in") await ctx.scheduler.runAfter(0, inRef(r.area), said);
  else await ctx.scheduler.runAfter(0, kycRef(r.area), { requestId: a.ref, approved: a.success, accountNumber: a.providerRef, resultDesc: a.resultDesc, refId: r.refId });
  return true;
}
/** Olefi answered, or the test finished. False when nothing was waiting for it. */
export const complete = internalMutation({
  args: { ref: v.string(), kind: v.string(), success: v.boolean(), resultDesc: v.string(), providerRef: v.string(), paidKes: v.optional(v.number()) },
  handler: async (ctx, a): Promise<boolean> => finish(ctx, a),
});

/** Step 1, all or nothing: write it down and take the money out of the wallet. */
export const begin = internalMutation({
  args: { reference: v.string(), area: v.string(), refId: v.string(), ok: v.boolean(), message: v.string(), order: v.optional(orderV), sent: v.optional(sentV), simulateFail: v.boolean() },
  handler: async (ctx, a): Promise<{ state: "refused" | "done" | "send"; message: string }> => {
    if (!AREA_RE.test(a.area)) throw new Error("bad area");
    const { reference, order } = a;
    let to: string | null = null, problem = a.ok ? "" : a.message || "Refused", stays = order?.to.kind === "jamii";
    if (!problem && order) {
      if (order.to.kind === "jamii") {
        // a wallet number, or the phone of someone with a wallet (refunds)
        const given = order.to.account, u = /^254\d{9}(\d{2})?$/.test(given) ? await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", given)).first() : null;
        to = u ? (u.waasStatus === "active" ? u.waasAccount ?? null : null) : (await walletOwner(ctx, given)).name ? given : null;
        if (!to) problem = "There is no Jamii Wallet with this number";
        else if (to === order.account) problem = "That is the same wallet";
      }
      if (a.simulateFail && isSimulated()) stays = false; // test numbers ending in 99 fail a moment later
    } else if (!problem) problem = "Nothing to send";
    await ctx.db.insert("ttPayRequests", { ref: reference, kind: "out", area: a.area, refId: a.refId, account: order?.account, cents: order?.cents, status: "pending" });
    if (!problem && order) {
      const r = await move(ctx, { ref: reference, from: order.account, to: stays && to ? to : "TRANSIT", cents: order.cents, kind: stays ? "wallet" : "hold", note: order.note });
      if (r === "short") problem = `There is not enough money in the Jamii Wallet for ${formatKes(order.cents)}`;
    }
    if (a.sent) await openMoney(ctx, { ...a.sent, ref: reference, refused: problem || undefined });
    if (problem) { await finish(ctx, { ref: reference, kind: "out", success: false, resultDesc: problem, providerRef: "" }); return { state: "refused", message: problem }; }
    if (stays && order && a.sent) {
      // the receiver sees it in their own activity too
      const w = await walletOwner(ctx, to ?? undefined), from = await walletOwner(ctx, order.account);
      await saveMoney(ctx, { ref: `${reference}:in`, dir: "in", kind: a.sent.kind === "refund" ? "refund" : "received", title: `From ${from.name ?? "Jamii"}`, cents: order.cents, status: "success", userId: w.userId, merchantId: w.merchantId, code: reference, payerName: from.name, payeeName: w.name, payeeTo: to ?? undefined, wallet: true });
    }
    if (stays) { await finish(ctx, { ref: reference, kind: "out", success: true, resultDesc: "Done", providerRef: reference }); return { state: "done", message: "" }; }
    if (isSimulated()) {
      const ok = !a.simulateFail;
      await ctx.scheduler.runAfter(SIMULATED_MS, internal.jamii.core.moneyOut.complete, { ref: reference, kind: "out", success: ok, resultDesc: ok ? "Done (test mode)" : "Failed (test mode)", providerRef: ok ? "SIM" + randomCode(7) : "" });
      return { state: "done", message: "" };
    }
    // written down before Olefi is asked, so the answer is looked up even if this server stops right now
    await ctx.scheduler.runAfter(45_000, internal.jamii.core.webhooks.look, { ref: reference, kind: order!.to.kind === "phone" ? "B2C" : "B2B", attempt: 0 });
    return { state: "send", message: "" };
  },
});

/** Send money out of a wallet (always the payer's OWN wallet). Returns the reference. When it is refused, the area hook is called with success=false. */
export async function startMoneyOut(
  ctx: ActionCtx,
  p: { area: string; refId: string; send: (reference: string) => PayResult; simulateFail?: boolean },
): Promise<{ reference: string; accepted: boolean; message: string }> {
  const reference = "JM" + randomCode(14), r = p.send(reference);
  const s = await ctx.runMutation(internal.jamii.core.moneyOut.begin, { reference, area: p.area, refId: p.refId, ok: r.ok, message: r.message, order: r.order, sent: r.sent, simulateFail: !!p.simulateFail });
  if (s.state === "refused") return { reference, accepted: false, message: s.message };
  if (s.state === "done" || !r.order) return { reference, accepted: true, message: "" };
  const o = await sendOut(r.order, reference);
  if (o.state !== "refused") return { reference, accepted: true, message: "" }; // "unsure" stays on the way: core/webhooks.ts asks Olefi until it knows
  await ctx.runMutation(internal.jamii.core.moneyOut.complete, { ref: reference, kind: "out", success: false, resultDesc: o.message, providerRef: "" });
  return { reference, accepted: false, message: o.message };
}

/** Wait for a prompt that puts money into someone's wallet. The end goes to jamii/<area>/hooks:onMoneyIn. */
export async function watchMoneyIn(ctx: ActionCtx, p: { area: string; refId: string; checkoutRequestId: string; phone: string; sent: Sent }) {
  await ctx.runMutation(internal.jamii.core.moneyOut.register, { ref: p.checkoutRequestId, kind: "in", area: p.area, refId: p.refId, account: p.sent.account, cents: p.sent.cents });
  const logId = await ctx.runMutation(internal.jamii.core.money.open, { ...p.sent, ref: p.checkoutRequestId });
  if (isSimulated()) {
    const ok = !p.phone.endsWith("99");
    await ctx.scheduler.runAfter(SIMULATED_MS, internal.jamii.core.moneyOut.complete, {
      ref: p.checkoutRequestId, kind: "in", success: ok, resultDesc: ok ? "Done (test mode)" : "Cancelled (test mode)", providerRef: ok ? "SIM" + randomCode(7) : "",
    });
  } else await ctx.scheduler.runAfter(20_000, internal.jamii.core.webhooks.look, { ref: p.checkoutRequestId, kind: "C2B", attempt: 0 });
  return logId;
}

/** ID papers were sent: a Jamii admin looks at them (admin/kyc.ts). In test mode they are approved after 3 s. */
export async function startOnboarding(ctx: ActionCtx, p: { area: string; refId: string; requestId: string; accountNumber?: string }) {
  await ctx.runMutation(internal.jamii.core.moneyOut.register, { ref: p.requestId, kind: "onboarding", area: p.area, refId: p.refId });
  if (isSimulated()) await ctx.scheduler.runAfter(SIMULATED_MS, internal.jamii.core.moneyOut.complete, { ref: p.requestId, kind: "onboarding", success: true, resultDesc: "Approved (test mode)", providerRef: p.accountNumber ?? "" });
}
