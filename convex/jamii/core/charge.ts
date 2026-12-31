/**
 * Start a payment from an HTTP route (action): record it with every check, then send the Olefi prompt.
 * Usage in an area route:  const r = await charge(ctx, { collectionId, clientId, amountCents, source: "app", refKind: "bills:bill", refId });
 */
import type { ActionCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import type { Prompt } from "./payments";
import { isSimulated, payBill, requestIntoWallet } from "./olefi";
import { startMoneyOut } from "./moneyOut";

export type ChargeInput = {
  collectionId: Id<"ttCollections">;
  clientId: Id<"ttUsers">;
  amountCents: number;
  tipCents?: number;
  quantity?: number;
  lines?: Array<{ label: string; amount: number; qty: number; entries?: number }>;
  source: string;
  refKind?: string;
  refId?: string;
  initiatedBy?: Id<"ttUsers">;
  forcePrompt?: boolean;
  dependentId?: Id<"ttClientDependents">;
  staffUserId?: Id<"ttUsers">;
  publicToken?: string;
  discountCents?: number;
  promoId?: Id<"ttBusinessPromoCodes">;
  seatHold?: string;
  networkCode?: string;
  voucherCode?: string;
  promptPhone?: string;
  payWith?: "wallet";
  pinOk?: boolean;
};

export type ChargeResult = { paymentId: Id<"ttPayments">; status: "sent" | "awaiting_approval" | "duplicate" | "failed"; message?: string; approvalId?: Id<"ttApprovals"> };

/** Ask Olefi to prompt the customer (or simulate it), then record the answer. */
export async function sendPrompt(ctx: ActionCtx, prompt: Prompt): Promise<{ accepted: boolean; message: string }> {
  const simulated = isSimulated() || prompt.receiverAccount === "TRAINING";
  let accepted = false;
  let checkoutRequestId: string | undefined;
  let message: string;
  try {
    const r = simulated
      ? { accepted: true, checkoutRequestId: "sim_CO_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16), message: "Simulated" }
      : await requestIntoWallet(prompt);
    accepted = r.accepted;
    checkoutRequestId = r.checkoutRequestId;
    message = r.message;
  } catch (e) {
    message = e instanceof Error ? e.message : "Prompt could not be sent";
  }
  await ctx.runMutation(internal.jamii.core.payments.markSent, { paymentId: prompt.paymentId, accepted, checkoutRequestId, message, simulated });
  return { accepted, message };
}

/** KES in this Jamii Wallet now. */
export const walletHas = (ctx: ActionCtx, account: string): Promise<number> => ctx.runQuery(internal.jamii.core.ledger.balanceOf, { account });
/** Out of the payer's own wallet, straight into the shop's wallet. The answer comes to wallet/hooks.ts. */
export async function fromWallet(ctx: ActionCtx, account: string, p: Prompt) {
  const r = await startMoneyOut(ctx, {
    area: "wallet", refId: `apr:${p.paymentId}`,
    // the payment writes its own receipt, so this step adds no second line to the activity
    send: (reference) => ({ ...payBill({ senderAccount: account, receiverMerchantCode: p.receiverAccount, accountReference: p.reference, amountKes: p.amountKes, billerType: "JAMII", reason: `Jamii ${p.description}`, reference }), sent: undefined }),
  });
  return r;
}

export async function charge(ctx: ActionCtx, input: ChargeInput): Promise<ChargeResult> {
  const r = await ctx.runMutation(internal.jamii.core.payments.createCharge, input);
  if (r.duplicate) return { paymentId: r.paymentId, status: "duplicate" };
  if (r.approval) return { paymentId: r.paymentId, status: "awaiting_approval", approvalId: r.approval };
  if (r.auto) {
    const has = await walletHas(ctx, r.auto.account), need = await ctx.runQuery(internal.jamii.wallet.approvals.promptOf, { paymentId: r.paymentId });
    if (has >= need.amountKes) { const s = await fromWallet(ctx, r.auto.account, need); return { paymentId: r.paymentId, status: s.accepted ? "sent" : "failed", message: s.accepted ? "Paid from the wallet" : s.message }; }
    const to = await ctx.runMutation(internal.jamii.core.payments.toPhone, { paymentId: r.paymentId }), s = to ? await sendPrompt(ctx, to) : { accepted: false, message: "Could not send the prompt" };
    return { paymentId: r.paymentId, status: s.accepted ? "sent" : "failed", message: s.message };
  }
  if (r.covered) return { paymentId: r.paymentId, status: "sent", message: "Paid with a voucher" };
  if (!r.prompt) return { paymentId: r.paymentId, status: "failed", message: "Prompt could not be sent" };
  const s = await sendPrompt(ctx, r.prompt);
  return { paymentId: r.paymentId, status: s.accepted ? "sent" : "failed", message: s.message };
}

/** Re-prompt a failed / timed-out payment. */
export async function reprompt(ctx: ActionCtx, paymentId: Id<"ttPayments">, byUserId: Id<"ttUsers">): Promise<ChargeResult> {
  const prompt = await ctx.runMutation(internal.jamii.core.payments.reprompt, { paymentId, byUserId });
  const s = await sendPrompt(ctx, prompt);
  return { paymentId: prompt.paymentId, status: s.accepted ? "sent" : "failed", message: s.message };
}