/**
 * Money put aside for something that is paid out in parts (bookings, adverts, endorsements):
 *   putAside  wallet → ESCROW, once
 *   payPart   ESCROW → somebody (a part of it), each with its own reference so it can never be paid twice
 * Jamii's own share goes to Jamii's business wallet (JAMII_MERCHANT_ID). Until that is set it waits in SUSPENSE, where the owner sees it.
 */
import { env } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes } from "../kit";
import { modeNow, move } from "./ledger";
import { saveMoney, walletOwner } from "./money";

/** Jamii's share, in percent. */
export const SHARE = { booking: 5, stationAdvert: 20, endorsement: 10 } as const;
export const cutOf = (cents: number, percent: number) => Math.round((cents * percent) / 100);

export async function jamiiWallet(ctx: QueryCtx) {
  const id = env.JAMII_MERCHANT_ID ? ctx.db.normalizeId("ttMerchants", env.JAMII_MERCHANT_ID) : null, m = id ? await ctx.db.get("ttMerchants", id) : null;
  return m?.status === "active" ? m.waasAccount ?? null : null;
}
/** The wallet somebody pays from: their own, or a business where they are owner or manager. A business that waits for checks may pay too. */
export async function payer(ctx: QueryCtx, u: Doc<"ttUsers">, merchantId?: Id<"ttMerchants"> | null) {
  if (u.frozenAt || u.status !== "active") throw fail(400, "Your account is frozen", "FROZEN");
  if (merchantId) {
    const m = await ctx.db.get("ttMerchants", merchantId), mm = await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", merchantId).eq("userId", u._id)).first();
    if (!m || mm?.status !== "active" || !["owner", "manager"].includes(mm.role)) throw fail(403, "Only the owner or a manager can pay for this business", "FORBIDDEN");
    if (!["active", "pending"].includes(m.status) || !m.waasAccount) throw fail(400, `${m.name} has no open wallet`, "NEED_WALLET");
    return { account: m.waasAccount, merchantId: m._id, userId: undefined, name: m.name };
  }
  if (u.waasStatus !== "active" || !u.waasAccount) throw fail(400, "Open your Jamii Wallet first", "NEED_WALLET");
  return { account: u.waasAccount, merchantId: undefined, userId: u._id, name: u.verifiedName ?? u.name };
}
export type Aside = { ref: string; account: string; mode: string };
export async function putAside(ctx: MutationCtx, p: Awaited<ReturnType<typeof payer>>, a: { ref: string; cents: number; title: string; kind: string }): Promise<Aside> {
  const mode = modeNow(), done = await move(ctx, { ref: a.ref, from: p.account, to: "ESCROW", cents: a.cents, kind: a.kind, note: a.title, mode });
  if (done === "short") throw fail(400, `You need ${formatKes(a.cents)} in the wallet of ${p.name}`, "LOW_BALANCE");
  if (done === "again") throw fail(409, "This was already paid", "ALREADY");
  await saveMoney(ctx, { ref: a.ref, dir: "out", kind: "payment", title: a.title, cents: a.cents, status: "success", reference: a.ref, userId: p.userId, merchantId: p.merchantId, payerName: p.name, payeeName: "Held safely by Jamii", wallet: true });
  return { ref: a.ref, account: p.account, mode };
}
export async function payPart(ctx: MutationCtx, h: Aside, a: { part: string; to: string | null; cents: number; title: string; kind: string }) {
  if (a.cents <= 0) return;
  const ref = `${h.ref}:${a.part}`;
  if ((await move(ctx, { ref, from: "ESCROW", to: a.to ?? "SUSPENSE", cents: a.cents, kind: a.kind, note: a.title, mode: h.mode })) !== "done" || !a.to) return;
  const w = await walletOwner(ctx, a.to), from = await walletOwner(ctx, h.account), back = a.to === h.account;
  await saveMoney(ctx, { ref, dir: "in", kind: back ? "refund" : "received", title: a.title, cents: a.cents, status: "success", reference: h.ref, userId: w.userId, merchantId: w.merchantId, payeeName: w.name, payerName: back ? "Jamii" : from.name, wallet: true });
}
