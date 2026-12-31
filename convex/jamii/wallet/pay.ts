/**
 * Moving a person's own money: paying with the wallet or with a prompt on any number, sending money, bills.
 *   payNow(ctx, charge, how, userId)   how.payWith "wallet" (balance and PIN are checked first) or "phone" (how.payPhone gets the prompt)
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalAction, internalMutation, internalQuery } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { fail, formatKes, kes, toCents } from "../kit";
import { checkPin, inMs, networkOf, normalizePhone, nowIso, randomCode, randomToken } from "../lib";
import { charge } from "../core/charge";
import type { ChargeInput } from "../core/charge";
import { decide, walletReady } from "./approvals";
import { startMoneyOut, watchMoneyIn } from "../core/moneyOut";
import { payBill, payUtility, requestIntoWallet, sendMoney } from "../core/olefi";

// ---------------- the person's own PIN ----------------
export const pinOf = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => { const u = await ctx.db.get("ttUsers", a.userId); if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED"); return { hash: u.pinHash ?? null, locked: !!u.pinLockedUntil && u.pinLockedUntil > nowIso(), free: u.nopinConsentAt ? (u.nopinLimit ?? 0) * 100 : 0 }; },
});
/** Wrong tries are kept: 5 lock the PIN for 30 minutes, the same lock as signing in. */
export const pinTried = internalMutation({
  args: { userId: v.id("ttUsers"), ok: v.boolean() },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId); if (!u || (u.pinLockedUntil && u.pinLockedUntil > nowIso())) return 0;
    const fails = a.ok ? 0 : u.pinFails + 1; await ctx.db.patch("ttUsers", u._id, { pinFails: fails, pinLockedUntil: fails >= 5 ? inMs(30 * 60_000) : undefined }); return 5 - fails;
  },
});
/** Asks for the Jamii PIN above the amount the person lets go without it. always = ask for every amount. */
export async function checkMyPin(ctx: ActionCtx, userId: Id<"ttUsers">, cents: number, pin?: string, always = false) {
  const p = await ctx.runQuery(internal.jamii.wallet.pay.pinOf, { userId });
  if (!always && cents <= p.free) return;
  if (!p.hash) throw fail(400, "Make your Jamii PIN first (Settings)", "NO_PIN");
  if (p.locked) throw fail(400, "Too many wrong PINs. Wait 30 minutes.", "PIN_LOCKED");
  if (!pin) throw fail(400, "Enter your Jamii PIN", "MY_PIN");
  const left = await ctx.runMutation(internal.jamii.wallet.pay.pinTried, { userId, ok: await checkPin(pin, p.hash) });
  if (left < 5) throw fail(400, left > 0 ? `Wrong PIN. ${left} tries left.` : "Too many wrong PINs. Wait 30 minutes.", left > 0 ? "MY_PIN_WRONG" : "PIN_LOCKED");
}

// ---------------- wallet, my number, or another number ----------------
export const howShape = { payWith: z.enum(["wallet", "phone"]).optional(), payPhone: z.string().max(20).optional(), network: z.enum(["63902", "63903", "63907"]).optional(), pin: z.string().max(8).optional() };
export type How = { payWith?: "wallet" | "phone"; payPhone?: string; network?: string; pin?: string };
export const askOther = internalMutation({
  args: { userId: v.id("ttUsers"), phone: v.string() },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId); if (u?.frozenAt) throw fail(400, "Your Jamii account is frozen", "FROZEN"); if (!u || u.phone === a.phone || u.payPhone === a.phone) return null;
    const since = Date.now() - 600_000, to = await ctx.db.query("ttWalletAsks").withIndex("by_phone", (q) => q.eq("phone", a.phone).gt("_creationTime", since)).take(5), by = await ctx.db.query("ttWalletAsks").withIndex("by_byId", (q) => q.eq("byId", a.userId).gt("_creationTime", since)).take(10);
    if (to.length >= 4 || by.length >= 8) throw fail(429, "Too many prompts to other numbers. Try again in 10 minutes.", "THROTTLED");
    await ctx.db.insert("ttWalletAsks", { phone: a.phone, byId: a.userId }); return null;
  },
});
export const phoneIn = (p: string) => { try { return normalizePhone(p); } catch { throw fail(400, "Enter a valid phone number, e.g. 0712 345 678", "PHONE_INVALID"); } };
const waiting = () => fail(400, "A payment here is already waiting. Finish it on the phone, or wait 3 minutes.", "PROMPT_WAITING");
/** Pay a business the way the person chose in the app. */
export async function payNow(ctx: ActionCtx, input: ChargeInput, how: How, userId?: Id<"ttUsers">) {
  if (how.payWith === "wallet") {
    if (!userId || userId !== input.clientId) throw fail(401, "Sign in to pay from your wallet", "UNAUTHENTICATED");
    const me = await ctx.runQuery(internal.jamii.wallet.data.me, { userId });
    await walletReady(ctx, userId, me.waasStatus === "active" ? me.waasAccount : null, input.amountCents + (input.tipCents ?? 0), how.pin);
    const r = await charge(ctx, { ...input, payWith: "wallet", forcePrompt: false });
    if (r.status === "duplicate") throw waiting();
    if (r.status !== "awaiting_approval" || !r.approvalId) return { ...r, step: "done" };
    const d = await decide(ctx, r.approvalId, userId, "allow", { ready: true });
    return { paymentId: r.paymentId, status: "sent" as const, step: d.status, message: undefined };
  }
  const phone = how.payPhone ? phoneIn(how.payPhone) : undefined;
  if (phone && userId) await ctx.runMutation(internal.jamii.wallet.pay.askOther, { userId, phone });
  const r = await charge(ctx, { ...input, forcePrompt: how.payWith === "phone" || !!phone || input.forcePrompt, promptPhone: phone ?? input.promptPhone, networkCode: how.network ?? input.networkCode });
  if (r.status === "duplicate" && how.payWith) throw waiting();
  return { ...r, step: "prompt_sent" };
}

// ---------------- send money, or take it out to M-Pesa ----------------
const shortName = (n: string) => { const [a, ...b] = n.trim().split(/\s+/); return [a, ...b.map((x) => `${x[0]}.`)].join(" "); };
export const who = internalQuery({
  args: { userId: v.id("ttUsers"), phone: v.string() },
  handler: async (ctx, a) => { const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", a.phone)).first(), ok = u?.status === "active" && !u.deletedAt; return { phone: a.phone, me: u?._id === a.userId, name: ok ? shortName(u.verifiedName ?? u.name) : null, wallet: !!ok && u.waasStatus === "active" && !!u.waasAccount && u._id !== a.userId }; },
});
export const lastSends = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => { const seen = new Set<string>(), items = []; for (const s of await ctx.db.query("ttWalletSends").withIndex("by_userId", (q) => q.eq("userId", a.userId)).order("desc").take(60)) { if (s.status !== "sent" || seen.has(s.toPhone) || items.length >= 8) continue; seen.add(s.toPhone); items.push({ phone: s.toPhone, name: s.toName ?? null, wallet: s.how === "wallet" }); } return { items }; },
});
export const startSend = internalMutation({
  args: { userId: v.id("ttUsers"), phone: v.string(), cents: v.number(), how: v.string(), channel: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId), to = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", a.phone)).first(); if (!u?.waasAccount || u.waasStatus !== "active") throw fail(400, "Open your Jamii Wallet first", "NEED_WALLET"); if (u.frozenAt) throw fail(400, "Your Jamii account is frozen", "FROZEN");
    if (a.how === "wallet" && (!to?.waasAccount || to.waasStatus !== "active" || to.status !== "active")) throw fail(400, "This person has no Jamii Wallet yet. Send to their M-Pesa instead.", "NO_WALLET"); if (a.how === "wallet" && to?._id === u._id) throw fail(400, "That is your own wallet", "OWN");
    const today = await ctx.db.query("ttWalletSends").withIndex("by_userId", (q) => q.eq("userId", u._id).gt("_creationTime", Date.now() - 864e5)).take(60); if (today.length >= 50) throw fail(429, "Too many transfers today. Try again tomorrow.", "THROTTLED");
    if (today.some((s) => s.status === "sending" && s.toPhone === a.phone && s.cents === a.cents && s._creationTime > Date.now() - 60_000)) throw fail(400, "This money is already on its way", "DUPLICATE"); // a double tap
    const id = await ctx.db.insert("ttWalletSends", { userId: u._id, toPhone: a.phone, toUserId: to?._id, toName: to ? shortName(to.verifiedName ?? to.name) : undefined, how: a.how, channel: a.how === "wallet" ? "0" : a.channel, cents: a.cents, note: a.note, status: "sending" });
    await ctx.db.insert("ttAudit", { userId: u._id, action: "wallet.send", entity: "send", entityId: id, meta: JSON.stringify({ amount: formatKes(a.cents), how: a.how }) });
    return { id, account: u.waasAccount, to: a.how === "wallet" ? to!.waasAccount! : a.phone, channel: a.how === "wallet" ? "0" : a.channel, name: to ? shortName(to.verifiedName ?? to.name) : null, mine: to?._id === u._id };
  },
});
export const sendOne = internalQuery({ args: { userId: v.id("ttUsers"), id: v.string() }, handler: async (ctx, a) => { const id = ctx.db.normalizeId("ttWalletSends", a.id), s = id ? await ctx.db.get("ttWalletSends", id) : null; if (!s || s.userId !== a.userId) throw fail(404, "Not found", "NOT_FOUND"); const l = s.reference ? await ctx.db.query("ttMoneyLog").withIndex("by_ref", (q) => q.eq("ref", s.reference!)).first() : null; return { status: s.status, amount: kes(s.cents), to: s.toName ?? s.toPhone, why: s.status === "failed" ? s.resultDesc ?? "It was not sent" : null, receipt: l?._id ?? null }; } });
export async function sendOut(ctx: ActionCtx, userId: Id<"ttUsers">, b: { phone: string; amount: number; how: "wallet" | "mobile"; network?: string; note?: string; pin?: string }) {
  const phone = phoneIn(b.phone), cents = toCents(b.amount), me = await ctx.runQuery(internal.jamii.wallet.data.me, { userId });
  if (me.frozen) throw fail(400, "Your Jamii account is frozen", "FROZEN");
  await walletReady(ctx, userId, me.waasStatus === "active" ? me.waasAccount : null, cents, b.pin, true); // sending always needs the PIN
  const s = await ctx.runMutation(internal.jamii.wallet.pay.startSend, { userId, phone, cents, how: b.how, channel: b.network ?? networkOf(phone), note: b.note });
  const title = s.mine ? "Taken out to M-Pesa" : `Sent to ${s.name ?? phone.replace(/^254/, "0")}`;
  const r = await startMoneyOut(ctx, { area: "wallet", refId: `send:${s.id}`, simulateFail: phone.endsWith("99"), send: (reference) => sendMoney({ senderAccount: s.account, receiverNumber: s.to, channel: s.channel, amountKes: b.amount, reason: title, reference }) });
  if (!r.accepted) throw fail(400, r.message || "Olefi did not accept it", "SEND_FAILED");
  return { id: s.id, status: "sending" };
}

// ---------------- bills ----------------
async function send(ctx: ActionCtx, id: Id<"ttWalletBillPayments">) {
  const b = await ctx.runMutation(internal.jamii.wallet.data.takeBill, { id });
  if (!b) return null;
  return startMoneyOut(ctx, {
    area: "wallet", refId: `bill:${id}`,
    send: (reference) => b.kind === "utility"
      ? payUtility({ payerAccount: b.payer, serviceCode: b.receiver, accountNumber: b.accountRef, amountKes: b.amountKes, reference })
      : payBill({
        senderAccount: b.payer, receiverMerchantCode: b.receiver, accountReference: b.accountRef, amountKes: b.amountKes,
        billerType: b.kind === "till" ? "TILL" : b.kind === "jamii" ? "JAMII" : "PAYBILL", reason: "Bill payment", reference,
      }),
  });
}

export const sendBill = internalAction({
  args: { id: v.id("ttWalletBillPayments") },
  handler: async (ctx, a) => {
    await send(ctx, a.id);
    return null;
  },
});

export async function paySavedBill(
  ctx: ActionCtx,
  p: { savedBillId: string; createdBy: Id<"ttUsers">; ownerMerchantId?: Id<"ttMerchants">; amount: number; source: "wallet" | "mpesa"; how?: How },
) {
  const cents = toCents(p.amount), phone = p.source === "mpesa" && p.how?.payPhone ? phoneIn(p.how.payPhone) : undefined;
  if (phone) await ctx.runMutation(internal.jamii.wallet.pay.askOther, { userId: p.createdBy, phone });
  const ask = { savedBillId: p.savedBillId, createdBy: p.createdBy, userId: p.ownerMerchantId ? undefined : p.createdBy, ownerMerchantId: p.ownerMerchantId, cents, source: p.source };
  await ctx.runMutation(internal.jamii.wallet.data.startBill, { ...ask, onlyCheck: true }); // may this person pay it at all?
  if (p.source === "wallet" && !p.ownerMerchantId) { const me = await ctx.runQuery(internal.jamii.wallet.data.me, { userId: p.createdBy }); if (me.waasStatus === "active") await walletReady(ctx, p.createdBy, me.waasAccount, cents, p.how?.pin, true); }
  const b = await ctx.runMutation(internal.jamii.wallet.data.startBill, ask);
  if (!b) throw fail(500, "Could not start the bill", "SERVER_ERROR");
  const set = (status: string, extra: { resultDesc?: string; paymentId?: Id<"ttPayments"> } = {}) => ctx.runMutation(internal.jamii.wallet.data.setBillPayment, { id: b.id, status, ...extra });
  if (b.direct && b.toMerchantId) {
    const token = randomToken(16);
    try {
      const collectionId = await ctx.runMutation(internal.jamii.core.payments.ensureSystem, { merchantId: b.toMerchantId, kind: "links", name: "Payment links" });
      const r = await charge(ctx, {
        collectionId, clientId: p.createdBy, amountCents: cents, source: "bill", refKind: "wallet:bill", refId: b.id, publicToken: token, forcePrompt: true, promptPhone: phone, networkCode: p.how?.network,
        lines: [{ label: `${b.accountRef ? b.accountRef + " " : ""}bill`, amount: p.amount, qty: 1 }],
      });
      if (r.status === "failed") throw fail(400, r.message || "Could not send the prompt", "PROMPT_FAILED");
      return { billPayment: await set("prompt_sent", { paymentId: r.paymentId }), paymentId: r.paymentId, token };
    } catch (e) {
      await set("failed");
      throw e;
    }
  }
  if (p.source === "mpesa") {
    const r = await requestIntoWallet({ receiverAccount: b.wallet ?? "", phone: phone ?? b.phone, amountKes: p.amount, networkCode: p.how?.network ?? networkOf(phone ?? b.phone), reference: "BL" + randomCode(10), description: `Bill ${b.target}` });
    if (!r.accepted || !r.checkoutRequestId) {
      await set("failed", { resultDesc: r.message });
      throw fail(400, r.message || "Could not send the prompt", "PROMPT_FAILED");
    }
    const billPayment = await set("funding");
    await watchMoneyIn(ctx, { area: "wallet", refId: `bill:${b.id}`, checkoutRequestId: r.checkoutRequestId, phone: phone ?? b.phone, sent: r.sent });
    return { billPayment };
  }
  const r = await send(ctx, b.id);
  if (!r?.accepted) throw fail(400, r?.message || "Payment failed — check the wallet balance", "WALLET_FAILED");
  return { billPayment: await set("processing") };
}