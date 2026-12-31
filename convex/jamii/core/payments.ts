/**
 * Payment engine shared by every area (same rules as server/src/services/payments.js, v18).
 * Flow: createCharge (checks + record) → olefi prompt (core/charge.ts, an action helper) → markSent
 *       → Olefi callback / simulation → applyResult (once) → area hook (core/hooks.ts).
 * The money of a prompt goes into the BUSINESS's own Jamii Wallet (merchant.waasAccount, core/ledger.ts) in applyResult.
 * A payment from the customer's wallet has already moved it (core/moneyOut.ts) when applyResult is told.
 */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { fail, formatKes, kes, maskPhone, nairobiDay } from "../kit";
import { networkOf, nowIso, randomCode, randomToken } from "../lib";
import { queueWhatsApp } from "./reawap";
import { modeOfRef, move } from "./ledger";
import { logPayment } from "./money";
import { scheduleHook } from "./hooks";
import { addPoints, giveBack, takeAgain, takeVoucher } from "./vouchers";

export const LIVE = ["SUCCESS", "PENDING", "AWAITING_OTP"];
/** Find or open a business's automatic collection, from an action. */
export const ensureSystem = internalMutation({
  args: { merchantId: v.id("ttMerchants"), kind: v.string(), name: v.optional(v.string()) },
  handler: async (ctx, a): Promise<Id<"ttCollections">> => {
    const m = await ctx.db.get("ttMerchants", a.merchantId);
    if (!m) throw fail(404, "Business not found", "NOT_FOUND");
    return (await systemCollection(ctx, m, a.kind, a.name))._id;
  },
});

export const FINAL = ["SUCCESS", "FAILED"];
/** A prompt nobody answers becomes TIMEOUT after this (a late success still wins). */
export const PAYMENT_TIMEOUT_MS = 3 * 60_000;
/** Test mode: how long until the simulated phone "answers". */
export const SIMULATED_ANSWER_MS = 4_000;

const isLive = (p: Doc<"ttPayments">) => LIVE.includes(p.status) && !p.supersededBy;

/** Money a customer has committed today (Nairobi day), for the daily limit. */
export async function spentTodayCents(ctx: QueryCtx, clientId: Id<"ttUsers">): Promise<number> {
  const rows = await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", clientId).eq("day", nairobiDay())).take(500);
  return rows.filter((p) => isLive(p) && !p.isTraining).reduce((t, p) => t + p.amountCents, 0);
}

/** Find (or create) a business's automatic collection: till | links | repeat | bills | market | events ... */
export async function systemCollection(ctx: MutationCtx, merchant: Doc<"ttMerchants">, kind: string, name?: string): Promise<Doc<"ttCollections">> {
  const found = await ctx.db
    .query("ttCollections")
    .withIndex("by_merchantId_and_systemKind", (q) => q.eq("merchantId", merchant._id).eq("systemKind", kind))
    .take(5);
  const open = found.find((c) => c.status === "open");
  if (open) return open;
  const id = await ctx.db.insert("ttCollections", {
    merchantId: merchant._id, name: name ?? kind[0].toUpperCase() + kind.slice(1), kind: "other", priceCents: 0, currency: merchant.currency,
    ticketPrefix: kind.slice(0, 3).toUpperCase(), ticketSeq: 0, allowRepeat: true, pricingMode: "custom", status: "open", systemKind: kind,
  });
  const c = await ctx.db.get("ttCollections", id);
  if (!c) throw fail(500, "Could not open collection", "SERVER_ERROR");
  return c;
}

const hourNow = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(11, 16);
/** The rules the payer put on a "pay for me" card. */
export function checkCard(dep: Doc<"ttClientDependents">, m: Doc<"ttMerchants">, cents: number) {
  const who = dep.name, day = new Date(`${nairobiDay()}T00:00:00Z`).getUTCDay();
  if (dep.expiresOn && dep.expiresOn < nairobiDay()) throw fail(400, `${who}'s QR has ended`, "CARD_EXPIRED");
  if (dep.onlyMerchantIds?.length && !dep.onlyMerchantIds.includes(m._id)) throw fail(400, `${who}'s QR can't be used at ${m.name}`, "WRONG_SHOP");
  if (dep.schoolDays && (day === 0 || day === 6)) throw fail(400, `${who}'s QR works from Monday to Friday`, "WRONG_DAY");
  if (dep.hours && (hourNow() < dep.hours.from || hourNow() > dep.hours.to)) throw fail(400, `${who}'s QR works from ${dep.hours.from} to ${dep.hours.to}`, "WRONG_TIME");
  if (cents > dep.maxPerTxn * 100) throw fail(400, `Amount exceeds ${who}'s per-payment limit`, "LIMIT_TXN");
}

export type Prompt = { paymentId: Id<"ttPayments">; receiverAccount: string; phone: string; amountKes: number; networkCode: string; reference: string; description: string };

export const chargeArgs = {
  collectionId: v.id("ttCollections"),
  clientId: v.id("ttUsers"),
  amountCents: v.number(),
  tipCents: v.optional(v.number()),
  quantity: v.optional(v.number()),
  lines: v.optional(v.array(v.object({ label: v.string(), amount: v.number(), qty: v.number(), entries: v.optional(v.number()) }))),
  source: v.string(), // scan (business scanned the customer) | app | till | link | bill | market | ...
  refKind: v.optional(v.string()), // "<area>:<thing>" → core/hooks.ts calls that area when the payment ends
  refId: v.optional(v.string()),
  initiatedBy: v.optional(v.id("ttUsers")),
  forcePrompt: v.optional(v.boolean()), // skip the in-app "Allow" and send the M-Pesa prompt
  dependentId: v.optional(v.id("ttClientDependents")), // a child's card was scanned: their own limits apply
  staffUserId: v.optional(v.id("ttUsers")),
  publicToken: v.optional(v.string()),
  discountCents: v.optional(v.number()),
  promoId: v.optional(v.id("ttBusinessPromoCodes")),
  seatHold: v.optional(v.string()),
  voucherCode: v.optional(v.string()),
  networkCode: v.optional(v.string()), // override the customer's usual network for this payment
  promptPhone: v.optional(v.string()), // send the prompt to this number instead of the customer's own
  payWith: v.optional(v.literal("wallet")), // the person chose their wallet in the app (wallet/pay.ts answers at once)
  pinOk: v.optional(v.boolean()), // the holder of a "pay for me" card typed the right PIN
};

const ASK = "Open Jamii to pay it or say no";
/** A shop's request was answered: its notice on Home is old now. */
export async function askSeen(ctx: MutationCtx, userId: Id<"ttUsers">) {
  for (const n of await ctx.db.query("ttNotices").withIndex("by_userId_and_readAt", (q) => q.eq("userId", userId).eq("readAt", undefined)).take(100)) if (n.body === ASK) await ctx.db.patch("ttNotices", n._id, { readAt: nowIso() });
}

/**
 * Check every rule and record the payment. Returns what to do next:
 * { prompt } → send it with core/charge.ts; { approval } → the customer taps Allow in the app; { duplicate } → reuse.
 */
export const createCharge = internalMutation({
  args: chargeArgs,
  handler: async (ctx, a): Promise<{ paymentId: Id<"ttPayments">; duplicate?: boolean; approval?: Id<"ttApprovals">; covered?: boolean; auto?: { account: string; userId: Id<"ttUsers"> }; prompt?: Prompt }> => {
    const client = await ctx.db.get("ttUsers", a.clientId);
    if (!client) throw fail(404, "Customer not found", "NOT_FOUND");
    const c = await ctx.db.get("ttCollections", a.collectionId);
    if (!c) throw fail(404, "Collection not found", "NOT_FOUND");
    const m = await ctx.db.get("ttMerchants", c.merchantId);
    if (!m) throw fail(404, "Business not found", "NOT_FOUND");
    const dep = a.dependentId ? await ctx.db.get("ttClientDependents", a.dependentId) : null;
    const depPayer = dep?.payerStatus === "accepted" ? dep.payerId : (dep?.payerStatus ?? "self") === "self" ? dep?.sponsorId : undefined;
    if (a.dependentId && (!dep || depPayer !== client._id || dep.status !== "active")) throw fail(400, "This card is not active", "CARD_INACTIVE");
    const who = dep?.name ?? client.name;
    if (client.frozenAt) throw fail(400, `${who}'s Jamii account is frozen`, "FROZEN");
    if (client.status !== "active") throw fail(400, "This customer account is suspended", "CLIENT_SUSPENDED");
    if (c.status !== "open") throw fail(400, "This collection is not open", "SESSION_CLOSED");
    if (m.status !== "active") throw fail(400, `${m.name} is not active yet`, "MERCHANT_INACTIVE");
    if (m.isDemo) throw fail(400, "This is an example business. It cannot be paid.", "DEMO");
    // MONEY RULE: only into the business's own Jamii Wallet
    if (!m.waasAccount && !c.isTraining) throw fail(400, `${m.name} has no Jamii Wallet yet (KYC not finished)`, "NO_WALLET");
    if (client.pausedUntil && client.pausedUntil > nowIso()) throw fail(400, `Prompts to ${who} are paused for safety`, "PROMPTS_PAUSED");

    const tipCents = Math.max(0, Math.round(a.tipCents ?? 0));
    let amountCents = Math.round(a.amountCents) + tipCents;
    if (!(amountCents > 0)) throw fail(400, "Nothing to pay", "BAD_AMOUNT");
    if (amountCents > 100_000_000) throw fail(400, "Amount is too large", "BAD_AMOUNT"); // KES 1,000,000
    const quantity = Math.max(1, Math.floor(a.quantity ?? 1));
    if (c.fareCapCents && Math.round(a.amountCents) > c.fareCapCents * quantity) throw fail(400, `The highest fare on this route is ${formatKes(c.fareCapCents)}`, "FARE_CAP");
    const merchantInitiated = a.source === "scan";

    if (merchantInitiated) {
      if (!dep && !client.promptsEnabled) throw fail(400, `${who} has not allowed payment prompts`, "PROMPTS_DISABLED");
      const blocked = await ctx.db
        .query("ttMerchantBlocks")
        .withIndex("by_userId_and_merchantId", (q) => q.eq("userId", client._id).eq("merchantId", m._id))
        .first();
      if (blocked) throw fail(400, `${who} has blocked prompts from ${m.name}`, "MERCHANT_BLOCKED");
      // a "pay for me" QR has its own limits, which the payer accepted
      if (!dep && amountCents > client.maxPerTxn * 100) throw fail(400, `Amount exceeds ${who}'s per-payment limit`, "LIMIT_TXN");
      if (!dep && (await spentTodayCents(ctx, client._id)) + amountCents > client.dailyLimit * 100) throw fail(400, `${who}'s daily limit reached`, "LIMIT_DAILY");
    }

    if (dep) {
      checkCard(dep, m, amountCents);
      const today = await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", client._id).eq("day", nairobiDay())).take(500);
      const spent = today.filter((p) => p.dependentId === dep._id && isLive(p) && !p.isTraining).reduce((t, p) => t + p.amountCents, 0);
      if (spent + amountCents > dep.dailyLimit * 100) throw fail(400, `${who}'s daily limit reached`, "LIMIT_DAILY");
      if (dep.monthlyLimit) {
        const month = await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", client._id).gte("day", `${nairobiDay().slice(0, 7)}-01`)).take(3000);
        const used = month.filter((p) => p.dependentId === dep._id && isLive(p) && !p.isTraining).reduce((t, p) => t + p.amountCents, 0);
        if (used + amountCents > dep.monthlyLimit * 100) throw fail(400, `${who}'s monthly limit reached`, "LIMIT_MONTHLY");
      }
    }

    const inCollection = await ctx.db.query("ttPayments").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).order("desc")
      .take(c.capacity || c.maxPerPerson || !c.allowRepeat ? 8000 : 300); // limits must count every sale, not only recent ones
    const fixed = ["fixed", "tiers"].includes(c.pricingMode);
    if (fixed && c.maxPerPerson) {
      const mine = inCollection.filter((p) => p.clientId === client._id && isLive(p)).reduce((t, p) => t + p.quantity, 0);
      if (mine + quantity > c.maxPerPerson) throw fail(400, `Limit is ${c.maxPerPerson} ticket(s) per person`, "LIMIT_PER_PERSON");
    }
    if (fixed && c.capacity) {
      const sold = inCollection.filter(isLive).reduce((t, p) => t + p.quantity, 0);
      if (sold + quantity > c.capacity) throw fail(400, "Not enough tickets left", "SOLD_OUT");
    }
    // duplicate-scan protection: a waiting prompt for the same person here is reused
    const pending = inCollection.find((p) => p.clientId === client._id && p.dependentId === a.dependentId && ["PENDING", "AWAITING_OTP"].includes(p.status) && !p.supersededBy && (p.refId ?? "") === (a.refId ?? ""));
    if (pending) return { paymentId: pending._id, duplicate: true };
    if (merchantInitiated && fixed && !c.allowRepeat) {
      const paid = inCollection.find((p) => p.clientId === client._id && p.dependentId === a.dependentId && p.status === "SUCCESS");
      if (paid) throw fail(400, `${who} already paid (ticket ${paid.ticketNo ?? ""})`, "ALREADY_PAID");
    }

    const voucher = a.voucherCode ? await takeVoucher(ctx, a.voucherCode, m, amountCents) : null;
    amountCents -= voucher?.voucherCents ?? 0;
    const reference = `${c.ticketPrefix}${randomCode(6)}`.slice(0, 20);
    const phone = a.promptPhone ?? (merchantInitiated ? client.payPhone : undefined) ?? client.phone, own = client.networkCode === "0" ? "63902" : client.networkCode;
    const base = {
      collectionId: c._id, merchantId: m._id, clientId: client._id, phone, amountCents, tipCents, currency: c.currency,
      networkCode: a.networkCode ?? (phone === client.phone ? own : networkOf(phone)), accountReference: reference, status: "PENDING", attempt: 1, initiatedBy: a.initiatedBy,
      source: a.source, quantity, lines: JSON.stringify(a.lines ?? [{ label: c.name, amount: kes(Math.round(a.amountCents)), qty: quantity }]),
      refKind: a.refKind, refId: a.refId, isTraining: !!c.isTraining, day: nairobiDay(),
      dependentId: a.dependentId, staffUserId: a.staffUserId, publicToken: a.publicToken, discountCents: a.discountCents, promoId: a.promoId, seatHold: a.seatHold, ...voucher,
    };
    if (voucher && amountCents === 0) {
      // the voucher pays everything: no prompt
      const checkoutRequestId = "VCH" + randomCode(12), paymentId = await ctx.db.insert("ttPayments", { ...base, networkCode: "voucher", checkoutRequestId });
      await ctx.scheduler.runAfter(0, internal.jamii.core.payments.applyResult, { checkoutRequestId, success: true, resultDesc: "Paid with a voucher", transactionCode: checkoutRequestId });
      return { paymentId, covered: true };
    }

    // small amounts go from the wallet without asking, when the person turned that on
    const open = !c.isTraining && !!client.waasAccount && client.waasStatus === "active", direct = open && merchantInitiated && !a.forcePrompt;
    const quiet = !direct ? false : dep ? !!dep.autoUpTo && dep.autoBy === client._id && !!a.pinOk && amountCents <= dep.autoUpTo * 100
      : !!client.nopinConsentAt && client.paySource !== "mpesa" && m.kind !== "temporary" && amountCents <= (client.nopinLimit ?? 0) * 100 && (await quietToday(ctx, client._id)) + amountCents <= dailyQuiet(client) * 100;
    if (quiet) {
      const paymentId = await ctx.db.insert("ttPayments", { ...base, networkCode: "wallet", checkoutRequestId: "APR" + randomCode(12), noPin: true });
      await ctx.scheduler.runAfter(PAYMENT_TIMEOUT_MS, internal.jamii.core.payments.expire, { paymentId });
      return { paymentId, auto: { account: client.waasAccount ?? "", userId: client._id } };
    }
    if (a.payWith === "wallet") {
      if (!open) throw fail(400, "Open your Jamii Wallet first", "NEED_WALLET");
      const paymentId = await ctx.db.insert("ttPayments", { ...base, networkCode: "wallet", checkoutRequestId: "APR" + randomCode(12) }), approval = await ctx.db.insert("ttApprovals", { paymentId, clientId: client._id, status: "waiting" });
      await ctx.scheduler.runAfter(2 * PAYMENT_TIMEOUT_MS, internal.jamii.core.payments.expire, { paymentId });
      return { paymentId, approval };
    }

    // customer with their own Jamii Wallet: ask in the app ("Allow" / "Get M-Pesa prompt")
    const wantsWallet = !a.forcePrompt && !c.isTraining && client.waasAccount && client.waasStatus === "active"
      && (dep?.approveMode === "app" || client.paySource === "wallet" || (client.networkCode === "0" && client.paySource !== "mpesa") || ((client.paySource ?? "ask") === "ask" && merchantInitiated));
    if (wantsWallet) {
      const paymentId = await ctx.db.insert("ttPayments", { ...base, networkCode: "wallet", checkoutRequestId: "APR" + randomCode(12) });
      const approval = await ctx.db.insert("ttApprovals", { paymentId, clientId: client._id, status: "waiting" });
      await ctx.db.insert("ttNotices", { userId: client._id, title: `${m.name} requests ${formatKes(amountCents)}`, body: ASK, link: "/" });
      // nobody answers in a minute: send a normal M-Pesa prompt instead, so the queue keeps moving
      await ctx.scheduler.runAfter(60_000, internal.jamii.wallet.approvals.fallback, { paymentId });
      await ctx.scheduler.runAfter(2 * PAYMENT_TIMEOUT_MS, internal.jamii.core.payments.expire, { paymentId });
      return { paymentId, approval };
    }

    const paymentId = await ctx.db.insert("ttPayments", base);
    return {
      paymentId,
      prompt: {
        paymentId, receiverAccount: m.waasAccount ?? "TRAINING", phone, amountKes: kes(amountCents), networkCode: base.networkCode,
        reference, description: `${m.name} - ${c.name}`,
      },
    };
  },
});

/** What already went without a PIN today, and the most that may go. */
async function quietToday(ctx: QueryCtx, id: Id<"ttUsers">) { return (await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", id).eq("day", nairobiDay())).take(500)).filter((p) => p.noPin && !p.dependentId && isLive(p)).reduce((t, p) => t + p.amountCents, 0); }
export const dailyQuiet = (u: Doc<"ttUsers">) => u.nopinDaily ?? Math.min(5000, (u.nopinLimit ?? 0) * 5);
/** The wallet did not have enough: the same payment becomes a prompt on the phone. */
export const toPhone = internalMutation({
  args: { paymentId: v.id("ttPayments") },
  handler: async (ctx, a): Promise<Prompt | null> => {
    const p = await ctx.db.get("ttPayments", a.paymentId), m = p ? await ctx.db.get("ttMerchants", p.merchantId) : null, u = p ? await ctx.db.get("ttUsers", p.clientId) : null; if (!p || !m || !u || p.status !== "PENDING") return null;
    const networkCode = p.phone === u.phone && u.networkCode !== "0" ? u.networkCode : networkOf(p.phone); await ctx.db.patch("ttPayments", p._id, { networkCode, noPin: undefined, checkoutRequestId: "APR" + randomCode(12) });
    return { paymentId: p._id, receiverAccount: m.waasAccount ?? "", phone: p.phone, amountKes: kes(p.amountCents), networkCode, reference: p.accountReference, description: m.name };
  },
});

/** After asking Olefi for the prompt. Schedules the timeout (and, in test mode, the simulated answer). */
export const markSent = internalMutation({
  args: { paymentId: v.id("ttPayments"), accepted: v.boolean(), checkoutRequestId: v.optional(v.string()), message: v.string(), simulated: v.boolean() },
  handler: async (ctx, a) => {
    const p = await ctx.db.get("ttPayments", a.paymentId);
    if (!p) return null;
    if (!a.accepted || !a.checkoutRequestId) {
      await ctx.db.patch("ttPayments", p._id, { status: "FAILED", resultDesc: (a.message || "Prompt could not be sent").slice(0, 300), completedAt: nowIso() });
      await giveBack(ctx, p);
      await scheduleHook(ctx, p, "FAILED");
      return null;
    }
    await ctx.db.patch("ttPayments", p._id, { status: "PENDING", checkoutRequestId: a.checkoutRequestId });
    await ctx.scheduler.runAfter(PAYMENT_TIMEOUT_MS, internal.jamii.core.payments.expire, { paymentId: p._id });
    if (!a.simulated && !p.isTraining) await ctx.scheduler.runAfter(20_000, internal.jamii.core.webhooks.look, { ref: a.checkoutRequestId, kind: "C2B", attempt: 0 });
    if (a.simulated || p.isTraining) {
      const ok = !p.phone.endsWith("99");
      await ctx.scheduler.runAfter(SIMULATED_ANSWER_MS, internal.jamii.core.payments.applyResult, {
        checkoutRequestId: a.checkoutRequestId, success: ok, resultCode: ok ? "0" : "1032",
        resultDesc: ok ? "The service request is processed successfully." : "Request cancelled by user",
        transactionCode: ok ? "SIM" + randomCode(7) : undefined,
      });
    }
    return null;
  },
});

/** The one place a payment becomes SUCCESS or FAILED. Safe to call more than once (callbacks repeat). */
export const applyResult = internalMutation({
  args: {
    checkoutRequestId: v.string(),
    success: v.boolean(),
    resultCode: v.optional(v.string()),
    resultDesc: v.optional(v.string()),
    paidKes: v.optional(v.number()),
    transactionCode: v.optional(v.string()),
    payerName: v.optional(v.string()), thirdCode: v.optional(v.string()), channel: v.optional(v.string()), // from Olefi's message
  },
  handler: async (ctx, a) => {
    const p = await ctx.db.query("ttPayments").withIndex("by_checkoutRequestId", (q) => q.eq("checkoutRequestId", a.checkoutRequestId)).first();
    if (!p) return { ignored: "unknown payment" };
    if (FINAL.includes(p.status)) return { ignored: "already final", status: p.status };
    const paidCents = a.paidKes !== undefined ? Math.round(a.paidKes * 100) : p.amountCents;
    if (!a.success || paidCents < p.amountCents) {
      await ctx.db.patch("ttPayments", p._id, {
        status: "FAILED", resultCode: a.resultCode, completedAt: nowIso(),
        resultDesc: a.success ? `Underpaid: got ${kes(paidCents)}` : (a.resultDesc ?? "Payment failed").slice(0, 300),
      });
      if (!p.isTraining) await logPayment(ctx, p, "failed", { why: a.success ? `Underpaid: got ${kes(paidCents)}` : a.resultDesc, code: a.transactionCode });
      await giveBack(ctx, p);
      await scheduleHook(ctx, p, "FAILED");
      return { status: "FAILED" };
    }
    if (!p.isTraining && !["wallet", "voucher"].includes(p.networkCode)) {
      const to = (await ctx.db.get("ttMerchants", p.merchantId))?.waasAccount;
      await move(ctx, { ref: `pay:${p._id}`, from: "OLEFI", to: to ?? "SUSPENSE", cents: paidCents, kind: "payment", note: p.accountReference, mode: modeOfRef(a.checkoutRequestId) });
    }
    if (p.voucherId && !p.voucherHeld) await takeAgain(ctx, p); // paid after we gave up waiting
    if (!p.isTraining) await addPoints(ctx, p.clientId, paidCents);
    const c = await ctx.db.get("ttCollections", p.collectionId);
    let firstTicket: string | undefined;
    // tickets: one per unit for ticketed sales, one receipt-ticket otherwise; areas with their own records (refKind) get none
    if (c && !p.refKind) {
      const n = ["fixed", "tiers"].includes(c.pricingMode) ? p.quantity : 1;
      const seq = c.ticketSeq + n;
      await ctx.db.patch("ttCollections", c._id, { ticketSeq: seq });
      const line = (JSON.parse(p.lines) as Array<{ label?: string; entries?: number }>)[0];
      const label = line?.label ?? c.name;
      for (let i = n - 1; i >= 0; i--) {
        let ticketNo = `${c.ticketPrefix}-${String(seq - i).padStart(4, "0")}`;
        // two businesses may use the same letters: keep every ticket number unique
        if (await ctx.db.query("ttTickets").withIndex("by_ticketNo", (q) => q.eq("ticketNo", ticketNo)).first()) ticketNo += `-${randomCode(3)}`;
        firstTicket ??= ticketNo;
        await ctx.db.insert("ttTickets", { paymentId: p._id, collectionId: c._id, ticketNo, label, holderId: p.clientId, dependentId: p.dependentId, entriesAllowed: line?.entries ?? 1, publicToken: randomToken(12) });
      }
    }
    const month = nairobiDay().slice(0, 7);
    if (c) await ctx.db.patch("ttCollections", c._id, { paidCount: (c.paidCount ?? 0) + 1, paidCents: (c.paidCents ?? 0) + paidCents, month, monthCents: (c.month === month ? c.monthCents ?? 0 : 0) + paidCents });
    await ctx.db.patch("ttPayments", p._id, {
      status: "SUCCESS", resultCode: a.resultCode ?? "0", resultDesc: a.resultDesc ?? "Success", transactionCode: a.transactionCode,
      paidCents, ticketNo: firstTicket, completedAt: nowIso(), payerName: a.payerName ?? p.payerName,
    });
    const logId = p.isTraining ? null : await logPayment(ctx, p, "success", { code: a.transactionCode, paidCents, payerName: a.payerName, thirdCode: a.thirdCode, channel: a.channel });
    if (!p.isTraining) {
      // first real payment unlocks the referral reward
      const refs = await ctx.db.query("ttReferrals").withIndex("by_refereeId", (q) => q.eq("refereeId", p.clientId)).take(5);
      // and the agent who registered them
      for (const c2 of await ctx.db.query("ttAdminCommissions").withIndex("by_clientId", (q) => q.eq("clientId", p.clientId)).take(5)) if (c2.status === "pending") await ctx.db.patch("ttAdminCommissions", c2._id, { status: "accrued" });
      for (const r of refs) if ((r.status ?? "pending") === "pending") await ctx.db.patch("ttReferrals", r._id, { status: "earned" });
    }
    const m = await ctx.db.get("ttMerchants", p.merchantId);
    await ctx.db.insert("ttNotices", {
      userId: p.clientId, title: `Paid ${formatKes(p.amountCents)} to ${m?.name ?? "business"}`,
      body: [a.transactionCode ? `Ref ${a.transactionCode}` : "", firstTicket ? `Ticket ${firstTicket}` : ""].filter(Boolean).join(" · ") || undefined,
      link: logId ? `/receipt/${logId}` : undefined,
    });
    const buyer = (await ctx.db.get("ttUsers", p.clientId))?.phone ?? p.phone; // the prompt may have gone to another number
    if (!p.isTraining) await queueWhatsApp(ctx, buyer, `Jamii: ${formatKes(p.amountCents)} paid to ${m?.name ?? "business"}${p.voucherCents ? ` and ${formatKes(p.voucherCents)} by voucher` : ""}.${a.transactionCode ? ` Ref ${a.transactionCode}.` : ""}${firstTicket ? ` Ticket ${firstTicket}.` : ""}`);
    const dep = p.dependentId && !p.isTraining ? await ctx.db.get("ttClientDependents", p.dependentId) : null;
    if (dep?.holderPhone && dep.notifyHolder !== false && dep.holderPhone !== buyer) await queueWhatsApp(ctx, dep.holderPhone, `Jamii: ${formatKes(p.amountCents)} paid at ${m?.name ?? "business"} with the "${dep.name}" QR.`);
    // seats, promo counts, shared income and the business's own systems
    await ctx.scheduler.runAfter(0, internal.jamii.business.tickets.afterSale, { paymentId: p._id });
    await scheduleHook(ctx, p, "SUCCESS");
    return { status: "SUCCESS", paymentId: p._id };
  },
});

/** Stale prompt → TIMEOUT (still re-promptable; a late success callback still wins). */
export const expire = internalMutation({
  args: { paymentId: v.id("ttPayments") },
  handler: async (ctx, a) => {
    const p = await ctx.db.get("ttPayments", a.paymentId);
    if (!p || !["PENDING", "AWAITING_OTP"].includes(p.status)) return null;
    await ctx.db.patch("ttPayments", p._id, { status: "TIMEOUT", resultDesc: "No response from customer in time", completedAt: nowIso() });
    const ap = await ctx.db.query("ttApprovals").withIndex("by_paymentId", (q) => q.eq("paymentId", p._id)).first();
    if (ap && ap.status === "waiting") { await ctx.db.patch("ttApprovals", ap._id, { status: "expired", decidedAt: nowIso() }); await askSeen(ctx, ap.clientId); }
    if (!p.isTraining) await logPayment(ctx, p, "failed", { why: "No answer to the prompt" });
    await giveBack(ctx, p);
    await scheduleHook(ctx, p, "TIMEOUT");
    return null;
  },
});

/** Re-prompt a FAILED / TIMEOUT payment (same order). Returns a new prompt for core/charge.ts. */
export const reprompt = internalMutation({
  args: { paymentId: v.id("ttPayments"), byUserId: v.id("ttUsers") },
  handler: async (ctx, a): Promise<Prompt> => {
    const p = await ctx.db.get("ttPayments", a.paymentId);
    if (!p) throw fail(404, "Payment not found", "NOT_FOUND");
    if (p.supersededBy) throw fail(400, "This payment was already re-prompted", "ALREADY_REPROMPTED");
    if (!["FAILED", "TIMEOUT"].includes(p.status)) throw fail(400, "Only failed payments can be re-prompted", "NOT_FAILED");
    const m = await ctx.db.get("ttMerchants", p.merchantId);
    const c = await ctx.db.get("ttCollections", p.collectionId);
    if (!m || !c) throw fail(404, "Business not found", "NOT_FOUND");
    if (p.voucherId && !(await takeAgain(ctx, p))) throw fail(400, "The voucher on this payment was used elsewhere. Start a new payment.", "VOUCHER_USED");
    const { _id, _creationTime, ...rest } = p, networkCode = ["wallet", "0"].includes(p.networkCode) ? networkOf(p.phone) : p.networkCode; // a wallet payment that failed is asked again on the phone
    const reference = `${c.ticketPrefix}${randomCode(6)}`.slice(0, 20);
    const paymentId = await ctx.db.insert("ttPayments", {
      ...rest, networkCode, noPin: undefined, voucherHeld: p.voucherId ? true : undefined, status: "PENDING", attempt: p.attempt + 1, parentId: _id, accountReference: reference, initiatedBy: a.byUserId,
      checkoutRequestId: undefined, resultCode: undefined, resultDesc: undefined, completedAt: undefined, day: nairobiDay(),
    });
    await ctx.db.patch("ttPayments", _id, { supersededBy: paymentId, voucherHeld: undefined });
    return { paymentId, receiverAccount: m.waasAccount ?? "TRAINING", phone: p.phone, amountKes: kes(p.amountCents), networkCode, reference, description: `${m.name} - ${c.name}` };
  },
});

/** The shape the app shows for a payment (amounts in KES). */
export function paymentOut(p: Doc<"ttPayments">, extra: { clientName?: string; merchantName?: string; ownerView?: boolean } = {}) {
  return {
    id: p._id, status: p.status, amount: kes(p.amountCents), currency: p.currency, tip: kes(p.tipCents), quantity: p.quantity,
    lines: JSON.parse(p.lines) as unknown, source: p.source, isTraining: p.isTraining,
    phone: extra.ownerView ? p.phone : maskPhone(p.phone), clientName: extra.clientName ?? null, merchantName: extra.merchantName ?? null,
    business_name: extra.merchantName ?? null, merchant_id: p.merchantId,
    ticketNo: p.ticketNo ?? null, ticket_no: p.ticketNo ?? null, transactionCode: p.transactionCode ?? null, resultDesc: p.resultDesc ?? null, payerName: p.payerName ?? null,
    attempt: p.attempt, networkCode: p.networkCode, redeemedAt: p.redeemedAt ?? null, superseded: !!p.supersededBy, refundStatus: p.refundStatus ?? null, voucher: kes(p.voucherCents ?? 0),
    createdAt: new Date(p._creationTime).toISOString(), created_at: new Date(p._creationTime).toISOString(), completedAt: p.completedAt ?? null,
    refKind: p.refKind ?? null, refId: p.refId ?? null,
  };
}

/** One payment, for status polling (the payer, the business's members, or a Jamii admin). */
export const get = internalQuery({
  args: { paymentId: v.string(), userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttPayments", a.paymentId);
    const p = id ? await ctx.db.get("ttPayments", id) : null;
    if (!p) return null;
    const u = await ctx.db.get("ttUsers", a.userId);
    const member = await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", p.merchantId).eq("userId", a.userId)).first();
    if (p.clientId !== a.userId && !member && !u?.roles.includes("admin")) return null;
    const m = await ctx.db.get("ttMerchants", p.merchantId);
    const client = await ctx.db.get("ttUsers", p.clientId);
    return paymentOut(p, { merchantName: m?.name, clientName: client?.name, ownerView: p.clientId === a.userId });
  },
});