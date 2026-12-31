/** Parking, stickers, penalties and lots: the money arrived, or the prompt failed. Safe when called twice. */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import { formatKes } from "../kit";
import { nowIso } from "../lib";
import { queueWhatsApp } from "../core/reawap";
import { showPlate, startPass, streetPaid } from "./data";

export const onPayment = internalMutation({
  args: { paymentId: v.id("ttPayments"), status: v.string(), refKind: v.string(), refId: v.string() },
  handler: async (ctx, a): Promise<null> => {
    const p = await ctx.db.get("ttPayments", a.paymentId), ok = a.status === "SUCCESS", kind = a.refKind.slice(7); if (!p) return null;
    const ref = p.transactionCode ?? p.accountReference, cents = p.paidCents ?? p.amountCents, sms = (text: string) => queueWhatsApp(ctx, p.phone, text);
    if (kind === "street") { const id = ctx.db.normalizeId("ttCountyStreet", a.refId), t = id ? await ctx.db.get("ttCountyStreet", id) : null; if (t && ok) await streetPaid(ctx, t, p); else if (t?.status === "pending") await ctx.db.patch("ttCountyStreet", t._id, { status: "failed" }); return null; }
    if (!ok) return null;
    if (kind === "season" || kind === "lot_pass") { const id = ctx.db.normalizeId("ttCountyPasses", a.refId), x = id ? await ctx.db.get("ttCountyPasses", id) : null; if (x?.status !== "pending") return null; const t = await startPass(ctx, x, p._id); await sms(`${kind === "season" ? "County season parking" : "Jamii: monthly parking pass"} for ${showPlate(x.plate)} is active until ${t.validTo}. Sticker code ${x.code}. Receipt ${ref}.`); }
    if (kind === "penalty") { const id = ctx.db.normalizeId("ttCountyPenalties", a.refId), x = id ? await ctx.db.get("ttCountyPenalties", id) : null; if (!x || x.status === "paid") return null; await ctx.db.patch("ttCountyPenalties", x._id, { status: "paid", paidAt: nowIso(), paymentId: p._id }); await sms(`Penalty ${x.code} for ${showPlate(x.plate)} PAID. Receipt ${ref}.${x.clamped ? " Show this WhatsApp to the officer to remove the clamp." : ""}`); }
    if (kind === "stay") { const id = ctx.db.normalizeId("ttCountyStays", a.refId), x = id ? await ctx.db.get("ttCountyStays", id) : null; if (!x) return null; await ctx.db.patch("ttCountyStays", x._id, { paidAt: nowIso(), paidCents: x.paidCents + cents }); await sms(`Jamii: parking paid for ${showPlate(x.plate)}: ${formatKes(cents)}. Receipt ${ref}. Please exit soon.`); }
    return null;
  },
});