/** Choosing numbered seats and using promo codes. Used by the public pay page and by tickets.ts. */
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { nowIso, randomCode } from "../lib";

export type Seat = Doc<"ttBusinessSeats">;
export const seatsOf = (ctx: QueryCtx, c: Id<"ttCollections">) => ctx.db.query("ttBusinessSeats").withIndex("by_collectionId", (q) => q.eq("collectionId", c)).take(8000);
/** A held seat is free again when the buyer did not pay in 10 minutes. */
export const isFree = (s: Seat) => s.status === "free" || (s.status === "held" && (s.holdUntil ?? "") < nowIso());
export async function holdSeats(ctx: MutationCtx, c: Doc<"ttCollections">, ids: string[], qty: number) {
  const want = [...new Set(ids)], holdKey = randomCode(16); if (want.length !== qty) throw fail(400, `Choose ${qty} seat${qty === 1 ? "" : "s"}`, "SEAT_COUNT");
  for (const id of want) { const sid = ctx.db.normalizeId("ttBusinessSeats", id), s = sid ? await ctx.db.get("ttBusinessSeats", sid) : null; if (s?.collectionId !== c._id || !isFree(s)) throw fail(400, "Some of those seats were just taken. Pick again.", "SEAT_TAKEN"); await ctx.db.patch("ttBusinessSeats", s._id, { status: "held", holdKey, holdUntil: new Date(Date.now() + 600_000).toISOString(), paymentId: undefined }); }
  return holdKey;
}
/** How much a code takes off. At least KES 1 is always left to pay. */
export async function promoCut(ctx: QueryCtx, c: Doc<"ttCollections">, code: string, cents: number) {
  const p = await ctx.db.query("ttBusinessPromoCodes").withIndex("by_collectionId_and_code", (q) => q.eq("collectionId", c._id).eq("code", code.trim().toUpperCase())).first();
  if (!p?.active) throw fail(400, "That promo code is not valid", "PROMO_INVALID"); if (p.expiresAt && p.expiresAt < nowIso()) throw fail(400, "That promo code has expired", "PROMO_EXPIRED"); if (p.maxUses && p.uses >= p.maxUses) throw fail(400, "That promo code has been used up", "PROMO_USED");
  return { promoId: p._id, code: p.code, off: Math.max(0, Math.min(cents - 100, Math.round(cents * (p.percentOff ?? 0) / 100) + (p.centsOff ?? 0))) };
}