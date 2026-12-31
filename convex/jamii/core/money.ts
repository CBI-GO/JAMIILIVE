/**
 * One record for every movement of money (ttMoneyLog). It is the receipt a person sees, the business's wallet activity
 * and the admin's money report. Balances do NOT come from here: they are in the Jamii Wallet book (core/ledger.ts).
 */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { kes, maskPhone } from "../kit";
import { nowIso } from "../lib";
import { modeNow, modeOfRef } from "./ledger";
import { isSimulated } from "./olefi";

/** "John kym  doe" → "JOHN KYM DOE". Hidden (J*** D**) or empty names give undefined, so nobody is verified with half a name. */
export function realName(...parts: Array<string | undefined>): string | undefined {
  const n = parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim().toUpperCase();
  if (n.length < 3 || n.length > 90 || /[*\d@]/.test(n) || !/\p{L}{2}/u.test(n) || /^(NULL|NONE|N\/?A|UNKNOWN|CUSTOMER|TEST)$/.test(n)) return undefined;
  return n;
}
// ---------------- the record ----------------
type MoneyIn = {
  ref: string; dir: "in" | "out"; kind: string; title: string; cents: number; status: "pending" | "success" | "failed"; reference?: string; userId?: Id<"ttUsers">; merchantId?: Id<"ttMerchants">;
  paymentId?: Id<"ttPayments">; wallet?: boolean; code?: string; thirdCode?: string; payerName?: string; payerPhone?: string; payeeName?: string; payeeTo?: string; channel?: string; why?: string;
};
const tidy = <T extends object>(o: T): Partial<T> => Object.fromEntries(Object.entries(o).filter(([, x]) => x !== undefined && x !== "")) as Partial<T>;

/** Add the record, or fill in what is new. "Paid" is never turned back (but "no answer" can still become paid), and a known name is never removed. */
export async function saveMoney(ctx: MutationCtx, m: MoneyIn): Promise<Id<"ttMoneyLog">> {
  const old = await ctx.db.query("ttMoneyLog").withIndex("by_ref", (q) => q.eq("ref", m.ref)).first();
  const status = old?.status === "success" || (old?.status === "failed" && m.status === "pending") ? old.status : m.status, done = status !== "pending";
  if (old) {
    await ctx.db.patch("ttMoneyLog", old._id, { ...tidy({ ...m, payerName: old.payerName ?? m.payerName }), status, ...(done && old.status !== status ? { doneAt: nowIso() } : {}) });
    return old._id;
  }
  const id = await ctx.db.insert("ttMoneyLog", { ...m, mode: modeOfRef(m.ref), status, ...(done ? { doneAt: nowIso() } : {}) });
  return id;
}

/** Whose wallet is this account number? */
export async function walletOwner(ctx: QueryCtx, account: string | undefined) {
  if (!account) return {};
  const u = await ctx.db.query("ttUsers").withIndex("by_waasAccount", (q) => q.eq("waasAccount", account)).first();
  if (u) return { userId: u._id, name: u.verifiedName ?? u.name };
  const m = await ctx.db.query("ttMerchants").withIndex("by_waasAccount", (q) => q.eq("waasAccount", account)).first();
  return m ? { merchantId: m._id, name: m.name } : {};
}

type Opened = { ref: string; dir: string; kind: string; title: string; cents: number; account: string; reference?: string; payerPhone?: string; payeeTo?: string; payeeName?: string; refused?: string };
/** Money into or out of a wallet was asked for (top-up, send, bill, refund, salary ...). */
export async function openMoney(ctx: MutationCtx, a: Opened): Promise<Id<"ttMoneyLog">> {
  const { account, refused, ...m } = a, who = await walletOwner(ctx, account), to = a.dir === "out" && a.payeeTo ? await walletOwner(ctx, a.payeeTo) : {};
  // the answer can be faster than we are
  const asked = await ctx.db.query("ttPayRequests").withIndex("by_ref", (q) => q.eq("ref", a.ref)).first();
  const status = refused !== undefined ? "failed" : asked?.status === "success" ? "success" : asked?.status === "failed" ? "failed" : "pending";
  return saveMoney(ctx, { ...m, dir: a.dir === "in" ? "in" : "out", status, why: refused ?? asked?.resultDesc, userId: who.userId, merchantId: who.merchantId, payeeName: a.dir === "in" ? who.name : a.payeeName ?? to.name, payerName: a.dir === "out" || (a.kind === "topup" && isSimulated()) ? who.name : undefined, wallet: true });
}
export const open = internalMutation({
  args: { ref: v.string(), dir: v.string(), kind: v.string(), title: v.string(), cents: v.number(), account: v.string(), reference: v.optional(v.string()), payerPhone: v.optional(v.string()), payeeTo: v.optional(v.string()), payeeName: v.optional(v.string()) },
  handler: async (ctx, a): Promise<Id<"ttMoneyLog">> => openMoney(ctx, a),
});

/** The end of money in or out. Called for every Olefi answer (core/moneyOut.ts). */
export async function closeMoney(ctx: MutationCtx, ref: string, success: boolean, why: string, code: string) {
  const l = await ctx.db.query("ttMoneyLog").withIndex("by_ref", (q) => q.eq("ref", ref)).first();
  if (!l || l.status === "success" || (l.status === "failed" && !success)) return l;
  await ctx.db.patch("ttMoneyLog", l._id, { status: success ? "success" : "failed", why: why || l.why, code: l.code ?? (code || undefined), doneAt: nowIso() });
  return ctx.db.get("ttMoneyLog", l._id);
}

/** A payment to a business ended: the receipt for the customer and the line in the business's wallet. */
export async function logPayment(ctx: MutationCtx, p: Doc<"ttPayments">, status: "success" | "failed", extra: { code?: string; why?: string; paidCents?: number; payerName?: string; thirdCode?: string; channel?: string }) {
  const m = await ctx.db.get("ttMerchants", p.merchantId), c = await ctx.db.get("ttCollections", p.collectionId), u = await ctx.db.get("ttUsers", p.clientId), fromWallet = ["0", "wallet"].includes(p.networkCode);
  // a person's own contribution page: the money lands in their own wallet, so they see it too
  if (status === "success" && m?.kind === "temporary") await saveMoney(ctx, { ref: `${p.checkoutRequestId ?? p.accountReference}:in`, dir: "in", kind: "received", title: m.name, cents: extra.paidCents ?? p.amountCents, status, reference: `${p.accountReference}:in`, userId: m.ownerId, code: extra.code, thirdCode: extra.thirdCode, payerName: extra.payerName ?? p.payerName ?? u?.verifiedName ?? u?.name, payerPhone: p.phone, payeeName: m.name, channel: extra.channel, wallet: true });
  return saveMoney(ctx, {
    ref: p.checkoutRequestId ?? p.accountReference, dir: "out", kind: "payment", title: `${m?.name ?? "Business"}${c && c.name !== m?.name ? ` · ${c.name}` : ""}`, cents: extra.paidCents ?? p.amountCents, status, reference: p.accountReference,
    userId: p.clientId, merchantId: p.merchantId, paymentId: p._id, wallet: fromWallet, code: extra.code, thirdCode: extra.thirdCode, why: extra.why, payeeName: m?.name, payeeTo: m?.waasAccount,
    payerName: extra.payerName ?? p.payerName ?? (fromWallet ? u?.verifiedName : undefined), payerPhone: p.phone, channel: extra.channel ?? (p.networkCode === "63902" ? "M-PESA" : p.networkCode === "63903" ? "Airtel Money" : p.networkCode === "voucher" ? "Voucher" : fromWallet ? "Jamii Wallet" : undefined),
  });
}

// ---------------- what people see ----------------
export const KIND: Record<string, string> = { topup: "Money added", payment: "Payment", send: "Money sent", bill: "Bill payment", received: "Money received", request: "Money received", refund: "Refund", call: "Phone call", hold: "Held safely", check: "Number check", unmatched: "Not matched" };
/** as: the person, the business, or the admin who looks. Other people's phone numbers are hidden, except from the admin. */
export function moneyOut(l: Doc<"ttMoneyLog">, as: "user" | "business" | "admin") {
  const incoming = as === "business" ? l.kind === "payment" || l.dir === "in" : l.dir === "in";
  return {
    id: l._id, kind: l.kind, type: KIND[l.kind] ?? l.kind, title: as === "business" && l.kind === "payment" ? (l.payerName ?? maskPhone(l.payerPhone ?? "")) : l.title, incoming, amount: kes(l.cents), status: l.status, why: l.status === "failed" ? l.why ?? null : null,
    from: l.payerName ?? null, from_phone: l.payerPhone ? (as === "admin" || (as === "user" && (l.dir === "out" || l.kind === "topup")) ? l.payerPhone : maskPhone(l.payerPhone)) : null,
    to: l.payeeName ?? null, to_account: l.payeeTo ? (as === "admin" || l.dir === "out" ? l.payeeTo : null) : null,
    code: l.code ?? null, network_code: l.thirdCode ?? null, reference: l.reference ?? null, channel: l.channel ?? (l.wallet && l.dir === "out" ? "Jamii Wallet" : null), mode: l.mode, payment_id: l.paymentId ?? null,
    created_at: new Date(l._creationTime).toISOString(), done_at: l.doneAt ?? null, wallet: !!l.wallet,
  };
}
