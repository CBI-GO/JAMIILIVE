/**
 * Safe holding (escrow): money leaves the buyer's Jamii Wallet, waits in the book, and goes to the seller or back to the buyer.
 *   const ref = await hold(ctx, { kind, payerId, cents, note });      in an action (HTTP route)
 *   await settle(ctx, ref, sellerAccount);  await settle(ctx, ref);   in a mutation: release to the seller / give back to the buyer
 * Settling is decided once. The money itself never leaves the Olefi collection account.
 */
import { saveMoney, walletOwner } from "./money";
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import type { ActionCtx, MutationCtx, QueryCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { fail, kes } from "../kit";
import { randomCode } from "../lib";
import { entryOf, move } from "./ledger";

const FOR: Record<string, string> = { market: "order", order: "order", auction: "bid", bid: "bid", ride: "ride", parcel: "parcel", job: "ride" };
export async function walletOf(ctx: QueryCtx, userId: Id<"ttUsers">) { const u = await ctx.db.get("ttUsers", userId); return u?.waasStatus === "active" && u.waasAccount ? u.waasAccount : null; }

export const reserve = internalMutation({
  args: { kind: v.string(), payerId: v.id("ttUsers"), merchantId: v.optional(v.id("ttMerchants")), cents: v.number() },
  handler: async (ctx, a): Promise<string> => {
    const m = a.merchantId ? await ctx.db.get("ttMerchants", a.merchantId) : null, account = a.merchantId ? (m && ["active", "pending"].includes(m.status) ? m.waasAccount : null) : await walletOf(ctx, a.payerId);
    if (!account) throw fail(400, a.merchantId ? `${m?.name ?? "This business"} has no active Jamii Wallet yet` : "Open your Jamii Wallet first (Home → Wallet)", "NEED_WALLET");
    const u = await ctx.db.get("ttUsers", a.payerId);
    if (u?.frozenAt || u?.status !== "active") throw fail(400, "Your account is frozen", "FROZEN");
    if (!(a.cents > 0)) throw fail(400, "Nothing to hold", "BAD_AMOUNT");
    const ref = "JME" + randomCode(12), what = FOR[a.kind.split(":").pop() ?? ""] ?? "order";
    if ((await move(ctx, { ref, from: account, to: "ESCROW", cents: a.cents, kind: "escrow", note: a.kind })) === "short") throw fail(400, `You need KES ${kes(a.cents)} free in your Jamii Wallet`, "INSUFFICIENT");
    await ctx.db.insert("ttEscrow", { ref, kind: a.kind, payerId: a.payerId, payerAccount: account, cents: a.cents, status: "held", tries: 0 });
    const w = await walletOwner(ctx, account);
    await saveMoney(ctx, { ref, dir: "out", kind: "hold", title: `Held for your ${what}`, cents: a.cents, status: "success", reference: ref, userId: w.userId, merchantId: w.merchantId, payerName: w.name, payeeName: "Held safely until you receive it", wallet: true });
    return ref;
  },
});
export const hold = (ctx: ActionCtx, p: { kind: string; payerId: Id<"ttUsers">; merchantId?: Id<"ttMerchants">; cents: number; note: string }): Promise<string> =>
  ctx.runMutation(internal.jamii.core.escrow.reserve, { kind: p.kind, payerId: p.payerId, merchantId: p.merchantId, cents: p.cents });

/** Release to payeeAccount, or give back to the payer when it is missing. The first decision wins. */
export async function settle(ctx: MutationCtx, ref: string | null | undefined, payeeAccount?: string) {
  const e = ref ? await ctx.db.query("ttEscrow").withIndex("by_ref", (q) => q.eq("ref", ref)).first() : null;
  if (e?.status !== "held") return false;
  const held = await entryOf(ctx, e.ref); if (!held) return false; // an old hold from before the Jamii Wallet: nothing is in the book
  await move(ctx, { ref: `${e.ref}:end`, from: "ESCROW", to: payeeAccount ?? e.payerAccount, cents: e.cents, kind: payeeAccount ? "release" : "refund", note: e.kind, mode: held.mode });
  await ctx.db.patch("ttEscrow", e._id, { status: payeeAccount ? "released" : "refunded", payeeAccount });
  const w = await walletOwner(ctx, payeeAccount ?? e.payerAccount), from = await walletOwner(ctx, e.payerAccount);
  await saveMoney(ctx, { ref: `${e.ref}:end`, dir: "in", kind: payeeAccount ? "received" : "refund", title: payeeAccount ? "Money for an order" : "Money given back", cents: e.cents, status: "success", reference: e.ref, userId: w.userId, merchantId: w.merchantId, payerName: payeeAccount ? from.name : "Jamii", payeeName: w.name, wallet: true });
  return true;
}
/** For a hold that was made but whose order could not be saved. */
export const giveBack = internalMutation({ args: { ref: v.string() }, handler: async (ctx, a): Promise<null> => { await settle(ctx, a.ref); return null; } });
