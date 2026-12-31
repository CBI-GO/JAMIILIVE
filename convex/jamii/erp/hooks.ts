/** Olefi's answers for the shop: a sale was paid, a salary / supplier / refund went out (or not). */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import type { MutationCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import { kes } from "../kit";
import { nowIso } from "../lib";
import { queueWhatsApp } from "../core/reawap";
import { cents, post } from "./engine";
import { payInvoice } from "./invoices";
import { moneyOutResult, tenderResult } from "./pay";
import * as R from "./records";

/** Money arrived for something kept in records.ts. Each payment ends once (core/payments.ts), so this runs once. */
async function recordPaid(ctx: MutationCtx, what: string, p: Doc<"ttPayments">) {
  const id = ctx.db.normalizeId("ttErpRecords", p.refId ?? ""), row = id ? await ctx.db.get("ttErpRecords", id) : null;
  if (!row) return;
  const x = R.rec(row), n = p.paidCents ?? p.amountCents, m = await ctx.db.get("ttMerchants", x.m), shop = m?.name ?? "Jamii", books = (lines: Array<{ key: string; debit?: number; credit?: number }>, memo: string) => post(ctx, x.m, { memo, source: what, sourceId: x._id, lines: [{ key: "wallet", debit: n }, ...lines] });
  if (what === "campaign") {
    const u = await ctx.db.get("ttUsers", p.clientId), name = u && u.name !== "CUSTOMER" ? u.name.split(" ")[0] : "Well-wisher";
    await R.save(ctx, x, { raised: x.d.raised + kes(n), givers: x.d.givers + 1 }); await R.add(ctx, x.m, `gift:${x.key}`, p._id, { name, amount: kes(n) }); await books([{ key: "other_income", credit: n }], `Gift: ${x.d.title}`);
  } else if (what === "booking") {
    await R.save(ctx, x, { paid: kes(n) }, "confirmed"); await books([{ key: "deposits", credit: n }], `Booking ${x.key}`); await queueWhatsApp(ctx, x.d.phone, `${shop}: booking ${x.key} confirmed for ${new Date(x.d.starts_at).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" })}.`);
  } else if (what === "queue") {
    if (x.status === "unpaid") await R.save(ctx, x, { paid_at: nowIso() }, "waiting"); await books([{ key: "sales", credit: n }], `Queue ${x.key}`); await queueWhatsApp(ctx, x.d.phone, `${shop}: paid. You are number ${x.key}.`);
  } else if (what === "gift") {
    await R.save(ctx, x, { balance: kes(n) }, "active"); await books([{ key: "deposits", credit: n }], `Gift card ${x.key}`); await queueWhatsApp(ctx, x.d.phone, `${shop}: you have a gift card worth KES ${kes(n)}. Code ${x.key}, valid until ${x.d.expires_on}.`);
  } else if (what === "rental") { const dep = cents(x.d.deposit); await R.save(ctx, x, { deposit_status: dep ? "held" : "none" }); await books([{ key: "deposits", credit: dep }, { key: "sales", credit: n - dep }], `Rental ${x.key}`); }
  else if (what === "parcel") { await R.save(ctx, x, { paid: true }); await books([{ key: "sales", credit: n }], `Parcel ${x.key}`); }
}

export const onPayment = internalMutation({
  args: { paymentId: v.id("ttPayments"), status: v.string(), refKind: v.string(), refId: v.string() },
  handler: async (ctx, a): Promise<null> => {
    const id = a.refKind === "erp:tender" ? ctx.db.normalizeId("ttErpTenders", a.refId) : null, t = id ? await ctx.db.get("ttErpTenders", id) : null;
    if (t) { if (!t.paymentId) await ctx.db.patch("ttErpTenders", t._id, { paymentId: a.paymentId }); await tenderResult(ctx, t, a.status === "SUCCESS"); }
    const p = a.status === "SUCCESS" ? await ctx.db.get("ttPayments", a.paymentId) : null;
    if (p && a.refKind === "erp:invoice") { const iid = ctx.db.normalizeId("ttInvoices", a.refId), i = iid ? await ctx.db.get("ttInvoices", iid) : null; if (i) await payInvoice(ctx, i, p.paidCents ?? p.amountCents, { paymentId: p._id, ref: p.transactionCode }); }
    else if (p && a.refKind !== "erp:tender" && p.refKind === a.refKind) await recordPaid(ctx, a.refKind.split(":")[1], p);
    return null;
  },
});
export const onMoneyOut = internalMutation({
  args: { reference: v.string(), success: v.boolean(), resultDesc: v.string(), providerRef: v.string(), refId: v.string() },
  handler: async (ctx, a): Promise<null> => { await moneyOutResult(ctx, a.refId, a.success, a.resultDesc); return null; },
});