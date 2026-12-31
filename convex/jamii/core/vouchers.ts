/**
 * Shop vouchers and points. Jamii holds no money: a gift voucher was already paid to the shop, and a points voucher is a discount
 * given by shops that chose to accept points.
 */
import type { MutationCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, nairobiDay } from "../kit";

type Pay = Doc<"ttPayments">;
/** Takes what the voucher can cover. A rest below KES 1 cannot be prompted, so at least KES 1 (or nothing) is left to pay. */
export async function takeVoucher(ctx: MutationCtx, code: string, m: Doc<"ttMerchants">, cents: number) {
  const x = await ctx.db.query("ttWalletVouchers").withIndex("by_code", (q) => q.eq("code", code.trim().toUpperCase())).first();
  if (!x || x.status !== "active" || x.balanceCents <= 0 || x.expiresOn < nairobiDay() || (x.merchantId ? x.merchantId !== m._id : !m.acceptsPoints)) throw fail(400, "This voucher is not valid here or is already used", "VOUCHER_INVALID");
  let used = Math.min(x.balanceCents, cents); if (used < cents && cents - used < 100) used = Math.max(0, cents - 100);
  await ctx.db.patch("ttWalletVouchers", x._id, { balanceCents: x.balanceCents - used });
  return { voucherId: x._id, voucherCents: used, voucherHeld: true };
}
/** The payment failed, or was refunded: the voucher gets its value back, once. */
export async function giveBack(ctx: MutationCtx, p: Pay) {
  const x = p.voucherId && p.voucherHeld ? await ctx.db.get("ttWalletVouchers", p.voucherId) : null; if (!x) return;
  await ctx.db.patch("ttWalletVouchers", x._id, { balanceCents: Math.min(x.valueCents, x.balanceCents + (p.voucherCents ?? 0)) }); await ctx.db.patch("ttPayments", p._id, { voucherHeld: undefined });
}
export async function takeAgain(ctx: MutationCtx, p: Pay): Promise<boolean> {
  const x = p.voucherId ? await ctx.db.get("ttWalletVouchers", p.voucherId) : null, need = p.voucherCents ?? 0; if (!x || x.status !== "active" || x.balanceCents < need) return false;
  await ctx.db.patch("ttWalletVouchers", x._id, { balanceCents: x.balanceCents - need }); await ctx.db.patch("ttPayments", p._id, { voucherHeld: true }); return true;
}
/** 1 point for every KES 100 paid; taken back after a refund (cents below zero). */
export async function addPoints(ctx: MutationCtx, userId: Id<"ttUsers">, cents: number) {
  const n = Math.trunc(cents / 10000), u = n ? await ctx.db.get("ttUsers", userId) : null; if (u) await ctx.db.patch("ttUsers", u._id, { points: Math.max(0, (u.points ?? 0) + n) });
}