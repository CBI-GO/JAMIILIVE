/** The money steps of the shop: what to charge, refund or send, saved BEFORE Olefi is asked, and the answers applied once. */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, jsonOr, kes } from "../kit";
import { normalizePhone } from "../lib";
import type { ChargeInput } from "../core/charge";
import { ensureCustomer, holderByCode, parseQr } from "../core/customers";
import { systemCollection } from "../core/payments";
import { queueWhatsApp } from "../core/reawap";
import { ensureShopCustomer, needShift, runOf, saleOf, saleView, shiftOf } from "./data";
import * as E from "./engine";
import * as R from "./records";
import { payoutResult } from "./shop";

const who = { merchantId: v.id("ttMerchants"), userId: v.id("ttUsers") };
const biz = async (ctx: MutationCtx, id: Id<"ttMerchants">) => { const m = await ctx.db.get("ttMerchants", id); if (!m) throw fail(404, "Business not found", "NOT_FOUND"); return m; };
const phoneOf = (p: string) => { try { return normalizePhone(p); } catch { throw fail(400, "Enter a valid phone number", "BAD_PHONE"); } };

/** Take a Jamii QR / phone payment for a sale. The amount is kept for this prompt, so two prompts never take the same money. */
export const startTill = internalMutation({
  args: { ...who, saleId: v.string(), qr: v.optional(v.string()), phone: v.optional(v.string()), amount: v.optional(v.number()) },
  handler: async (ctx, a): Promise<{ tenderId: Id<"ttErpTenders">; charge: ChargeInput; customerName: string }> => {
    const s = await saleOf(ctx, a.merchantId, a.saleId, ["open", "parked", "awaiting_payment"]), { t } = await needShift(ctx, a.merchantId, a.userId);
    const due = await E.dueOf(ctx, s), cents = Math.min(due, a.amount ? E.cents(a.amount) : due);
    if (cents <= 0) throw fail(400, "Nothing is due. A prompt may still be waiting.", "NOTHING_DUE");
    const h = a.qr ? await holderByCode(ctx, parseQr(a.qr) ?? "") : null;
    if (a.qr && !h) throw fail(400, "Unknown Jamii QR or card", "UNKNOWN_QR");
    if (!a.qr && !a.phone) throw fail(400, "Scan the QR or type the phone number", "BAD_REQUEST");
    const c = h?.user ?? (await ensureCustomer(ctx, phoneOf(a.phone!)));
    const tenderId = await E.addTender(ctx, s, { method: a.qr ? "jamii_qr" : "mpesa_prompt", cents, pending: true });
    if (!s.customerId) await ctx.db.patch("ttErpSales", s._id, { customerId: (await ensureShopCustomer(ctx, a.merchantId, c.phone, c.name, c._id))._id });
    return { tenderId, customerName: h?.dependent?.name ?? c.name, charge: { collectionId: t.collectionId, clientId: c._id, amountCents: cents, lines: [{ label: `Receipt ${s.receiptNo}`, amount: kes(cents), qty: 1 }], source: a.qr ? "scan" : "till", refKind: "erp:tender", refId: tenderId, initiatedBy: a.userId, dependentId: h?.dependent?._id } };
  },
});
export const tenderStarted = internalMutation({
  args: { tenderId: v.id("ttErpTenders"), paymentId: v.optional(v.id("ttPayments")) },
  handler: async (ctx, a) => {
    const t = await ctx.db.get("ttErpTenders", a.tenderId);
    if (!t) return null;
    await ctx.db.patch("ttErpTenders", t._id, a.paymentId ? { paymentId: a.paymentId } : { status: "failed" });
    if (!a.paymentId) await E.maybeComplete(ctx, t.saleId);
    return null;
  },
});
/** Olefi answered a till or online payment. */
export async function tenderResult(ctx: MutationCtx, t: Doc<"ttErpTenders">, ok: boolean) {
  if (t.status === "done") return;
  const s = await ctx.db.get("ttErpSales", t.saleId);
  if (!s) return;
  if (!ok) { if (t.status === "pending") { await ctx.db.patch("ttErpTenders", t._id, { status: "failed" }); await E.maybeComplete(ctx, s._id); } return; }
  if (["open", "parked", "awaiting_payment"].includes(s.status)) { await ctx.db.patch("ttErpTenders", t._id, { status: "done" }); await E.maybeComplete(ctx, s._id); return; }
  // the sale was already paid another way, or voided: the money did arrive, so it is recorded and the owner is told to send it back
  await ctx.db.patch("ttErpTenders", t._id, { status: "extra" });
  await E.post(ctx, s.merchantId, { memo: `Late payment on ${s.receiptNo}`, source: "late", sourceId: t._id, lines: [{ key: "wallet", debit: t.cents }, { key: "deposits", credit: t.cents }] });
  const m = await ctx.db.get("ttMerchants", s.merchantId);
  if (m) await ctx.db.insert("ttNotices", { userId: m.ownerId, title: `Late payment of KES ${kes(t.cents)}`, body: `It arrived after receipt ${s.receiptNo} was finished another way. Refund the customer.`, link: "/merchant/grow" });
}

/** Return items. Saved first; a wallet refund is sent after. */
export const startReturn = internalMutation({
  args: { ...who, saleId: v.string(), items: v.array(v.object({ lineId: v.number(), qty: v.number() })), restock: v.boolean(), refundTo: v.string(), reason: v.string(), maxRefundCents: v.optional(v.number()) },
  handler: async (ctx, a): Promise<{ refund: { method: string; amount: number }; send: { senderAccount: string; receiverNumber: string; channel: string; cents: number; refId: string; reason: string } | null }> => {
    const s = await saleOf(ctx, a.merchantId, a.saleId, ["paid", "partly_returned"]), m = await biz(ctx, a.merchantId), lines = s.lines.map((l) => ({ ...l }));
    let cents = 0, vat = 0, cost = 0;
    for (const it of a.items) {
      const l = lines.find((x) => x.id === it.lineId);
      if (!l) throw fail(404, "Item not found on this receipt", "NOT_FOUND");
      const q = Math.min(it.qty, l.qty - l.returnedQty);
      if (q <= 0) continue;
      const upTo = (n: number, of: number) => Math.round((of * n) / l.qty); // counts from the start, so all parts add up to the full price
      cents += upTo(l.returnedQty + q, l.totalCents) - upTo(l.returnedQty, l.totalCents); vat += upTo(l.returnedQty + q, l.vatCents) - upTo(l.returnedQty, l.vatCents); cost += Math.round(l.costCents * q);
      l.returnedQty += q;
      await E.moveStock(ctx, a.restock ? { merchantId: m._id, productId: l.productId, branchId: s.branchId, qty: q, kind: "return", ref: s.receiptNo, userId: a.userId } : { merchantId: m._id, productId: l.productId, branchId: s.branchId, qty: 0, kind: "wastage", ref: s.receiptNo, note: "returned damaged", userId: a.userId });
    }
    if (cents <= 0) throw fail(400, "These items were already returned", "NOTHING_TO_RETURN");
    if (a.maxRefundCents !== undefined && cents > a.maxRefundCents) throw fail(403, `Your role can refund up to KES ${kes(a.maxRefundCents)}. Ask a manager.`, "ROLE_LIMIT");
    await ctx.db.patch("ttErpSales", s._id, { lines, status: lines.every((l) => l.returnedQty >= l.qty) ? "returned" : "partly_returned" });
    const tenders = (await E.tendersOf(ctx, s._id)).filter((t) => t.status === "done"), c = s.customerId ? await ctx.db.get("ttErpCustomers", s.customerId) : null;
    // what was bought on credit is taken off the customer's debt first
    const owed = a.refundTo === "original" && c ? Math.min(cents, c.balanceCents, tenders.filter((t) => t.method === "credit").reduce((t, x) => t + x.cents, 0)) : 0;
    if (c) await ctx.db.patch("ttErpCustomers", c._id, { balanceCents: c.balanceCents - owed, points: Math.max(0, c.points - Math.floor((s.pointsEarned * cents) / s.totalCents)) });
    const back = cents - owed, tip = tenders.find((t) => t.paymentId), pay = tip?.paymentId ? await ctx.db.get("ttPayments", tip.paymentId) : null;
    const sentBefore = tenders.filter((t) => t.method === "refund").reduce((t, x) => t - x.cents, 0), walletPaid = tenders.filter((t) => t.paymentId).reduce((t, x) => t + x.cents, 0);
    const byWallet = a.refundTo === "original" && !!pay && !!m.waasAccount && back > 0 && sentBefore + back <= walletPaid;
    const payer = byWallet && pay ? await ctx.db.get("ttUsers", pay.clientId) : null;
    await E.post(ctx, m._id, { memo: `Return on ${s.receiptNo}: ${a.reason}`, source: "return", sourceId: s._id, userId: a.userId, lines: [{ key: "sales", debit: cents - vat }, { key: "vat", debit: vat }, { key: "debtors", credit: owed }, { key: payer ? "wallet" : "cash", credit: back }, ...(a.restock ? [{ key: "inventory", debit: cost }, { key: "cogs", credit: cost }] : [])] });
    const shift = !payer && back > 0 ? await shiftOf(ctx, m._id, a.userId) : null; // cash handed back leaves this person's drawer
    if (shift) await ctx.db.patch("ttErpShifts", shift.sh._id, { refundCents: (shift.sh.refundCents ?? 0) + back });
    if (!payer || !m.waasAccount) return { refund: { method: owed && !back ? "credit" : "cash", amount: kes(cents) }, send: null };
    const tid = await ctx.db.insert("ttErpTenders", { merchantId: m._id, saleId: s._id, method: "refund", cents: -back, status: "done" });
    return { refund: { method: "jamii", amount: kes(cents) }, send: { senderAccount: m.waasAccount, receiverNumber: payer.phone, channel: payer.networkCode && payer.networkCode !== "0" ? payer.networkCode : "63902", cents: back, refId: `refund:${tid}`, reason: `Refund ${s.receiptNo}` } };
  },
});

export const payer = internalQuery({
  args: { ...who },
  handler: async (ctx, a) => {
    const m = await ctx.db.get("ttMerchants", a.merchantId), u = await ctx.db.get("ttUsers", a.userId);
    if (!m || !u) throw fail(404, "Business not found", "NOT_FOUND");
    if (!m.waasAccount || m.status !== "active") throw fail(400, "Your Jamii Wallet is not active yet", "NO_WALLET");
    return { phone: u.phone, name: m.name, account: m.waasAccount };
  },
});
type Send = { kind: "phone"; to: string; channel: string } | { kind: "bill"; to: string; ref: string; billerType: "PAYBILL" | "TILL" | "JAMII" };
/** Reserve the money on the bill before sending, so a double tap can't pay twice. */
export const startSupplier = internalMutation({
  args: { ...who, billId: v.string(), amount: v.optional(v.number()) },
  handler: async (ctx, a): Promise<{ cents: number; refId: string; supplier: string; send: Send }> => {
    const id = ctx.db.normalizeId("ttErpSupplierBills", a.billId), b = id ? await ctx.db.get("ttErpSupplierBills", id) : null;
    if (!b || b.merchantId !== a.merchantId) throw fail(404, "Bill not found", "NOT_FOUND");
    const s = await ctx.db.get("ttErpSuppliers", b.supplierId), due = b.cents - b.paidCents, cents = Math.min(due, a.amount ? E.cents(a.amount) : due);
    if (!s || cents <= 0) throw fail(400, "Nothing to pay", "NOTHING_DUE");
    let send: Send;
    if (s.jamiiId) {
      const t = await ctx.db.get("ttMerchants", s.jamiiId);
      if (!t?.waasAccount) throw fail(400, `${s.name} has no Jamii Wallet yet`, "NO_WALLET");
      send = { kind: "bill", to: t.waasAccount, ref: b.billNo ?? b.grnNo ?? "", billerType: "JAMII" };
    } else if (s.channel === "PAYBILL" || s.channel === "TILL") { const [to, ref] = s.account.split("#"); send = { kind: "bill", to, ref: ref ?? b.billNo ?? "", billerType: s.channel }; }
    else send = { kind: "phone", to: s.account, channel: s.channel };
    await ctx.db.patch("ttErpSupplierBills", b._id, { paidCents: b.paidCents + cents });
    await E.post(ctx, a.merchantId, { memo: `Paid ${s.name} ${b.billNo ?? b.grnNo ?? ""}`, source: "supplier_payment", sourceId: b._id, userId: a.userId, lines: [{ key: "creditors", debit: cents }, { key: "wallet", credit: cents }] });
    return { cents, refId: `supplier:${b._id}:${cents}`, supplier: s.name, send };
  },
});
/** A manager approves payroll: books are posted once and every payslip is claimed before money moves. */
export const approvePayroll = internalMutation({
  args: { ...who, payrunId: v.string() },
  handler: async (ctx, a): Promise<{ period: string; slips: Array<{ refId: string; cents: number; to: string; channel: string }>; total: number }> => {
    const p = await runOf(ctx, a.merchantId, a.payrunId), m = await biz(ctx, a.merchantId), slips = await ctx.db.query("ttErpPayslips").withIndex("by_payrunId", (q) => q.eq("payrunId", p._id)).take(1000);
    if (p.status === "draft") {
      if (p.createdBy === a.userId && E.settingsOf(m).singleApprover !== true) throw fail(400, "Another manager must approve payroll", "SAME_PERSON");
      const t = jsonOr<Record<string, number>>(p.totals, {});
      await E.post(ctx, m._id, { memo: `Payroll ${p.period}`, source: "payroll", sourceId: p._id, userId: a.userId, lines: [{ key: "salaries", debit: t.gross }, { key: "er_nssf", debit: t.employerNssf }, { key: "er_housing", debit: t.employerHousing }, { key: "paye", credit: t.paye }, { key: "nssf", credit: t.nssf + t.employerNssf }, { key: "shif", credit: t.shif }, { key: "housing", credit: t.housing + t.employerHousing }, { key: "debtors", credit: t.other }, { key: "wages", credit: t.net }] });
      await ctx.db.patch("ttErpPayruns", p._id, { status: "approved", approvedBy: a.userId });
    } else if (!slips.some((s) => s.payStatus === "failed")) throw fail(400, "Already approved", "APPROVED"); // approve again = send the failed ones again
    const out = [];
    for (const s of slips) {
      const e = await ctx.db.get("ttErpEmployees", s.employeeId);
      if (!e || s.netCents <= 0 || !["unpaid", "failed"].includes(s.payStatus)) continue;
      await ctx.db.patch("ttErpPayslips", s._id, { payStatus: "processing" });
      out.push({ refId: `slip:${s._id}`, cents: s.netCents, to: e.payAccount || e.phone, channel: e.payChannel });
    }
    return { period: p.period, slips: out, total: slips.length };
  },
});

/** Money out was done or refused. */
export async function moneyOutResult(ctx: MutationCtx, refId: string, ok: boolean, why: string) {
  const [what, raw, n] = refId.split(":"), cents = Number(n);
  const tell = async (id: Id<"ttMerchants">, title: string) => { const m = await ctx.db.get("ttMerchants", id); if (m) await ctx.db.insert("ttNotices", { userId: m.ownerId, title, body: why || "Check your wallet balance and try again.", link: "/erp" }); };
  if (what === "payout") return payoutResult(ctx, raw, ok, why);
  if (what === "slip") {
    const id = ctx.db.normalizeId("ttErpPayslips", raw), s = id ? await ctx.db.get("ttErpPayslips", id) : null, e = s ? await ctx.db.get("ttErpEmployees", s.employeeId) : null, p = s ? await ctx.db.get("ttErpPayruns", s.payrunId) : null;
    if (!s || !e || !p || s.payStatus !== "processing") return;
    await ctx.db.patch("ttErpPayslips", s._id, { payStatus: ok ? "paid" : "failed" });
    if (!ok) return tell(p.merchantId, `${e.name}'s salary was not sent`);
    await E.post(ctx, p.merchantId, { memo: `Salary ${p.period}: ${e.name}`, source: "payroll_pay", sourceId: s._id, lines: [{ key: "wages", debit: s.netCents }, { key: "wallet", credit: s.netCents }] });
    await queueWhatsApp(ctx, e.phone, `${(await ctx.db.get("ttMerchants", p.merchantId))?.name}: your ${p.period} salary of KES ${kes(s.netCents)} has been sent.`);
  } else if (!ok && what === "supplier") {
    const id = ctx.db.normalizeId("ttErpSupplierBills", raw), b = id ? await ctx.db.get("ttErpSupplierBills", id) : null;
    if (!b) return;
    await ctx.db.patch("ttErpSupplierBills", b._id, { paidCents: Math.max(0, b.paidCents - cents) });
    await E.post(ctx, b.merchantId, { memo: `Payment failed: bill ${b.billNo ?? b.grnNo ?? ""}`, source: "supplier_payment", sourceId: b._id, lines: [{ key: "wallet", debit: cents }, { key: "creditors", credit: cents }] });
    await tell(b.merchantId, "A supplier payment was not sent");
  } else if (!ok && what === "rental") {
    const id = ctx.db.normalizeId("ttErpRecords", raw), row = id ? await ctx.db.get("ttErpRecords", id) : null;
    if (!row) return;
    const x = R.rec(row);
    await R.save(ctx, x, { deposit_status: "refund_due" });
    await E.post(ctx, x.m, { memo: `Deposit refund not sent ${x.key}`, source: "rental", sourceId: x._id, lines: [{ key: "wallet", debit: cents }, { key: "deposits", credit: cents }] });
    await tell(x.m, `The deposit for rental ${x.key} was not sent back`);
  } else if (!ok && what === "refund") {
    const id = ctx.db.normalizeId("ttErpTenders", raw), t = id ? await ctx.db.get("ttErpTenders", id) : null;
    if (!t || t.status !== "done") return;
    await ctx.db.patch("ttErpTenders", t._id, { status: "failed" });
    await E.post(ctx, t.merchantId, { memo: "Refund not sent", source: "return", sourceId: t.saleId, lines: [{ key: "wallet", debit: -t.cents }, { key: "deposits", credit: -t.cents }] });
    await tell(t.merchantId, `A refund of KES ${kes(-t.cents)} was not sent`);
  }
}

// ---------------- online shop and scan & go ----------------
/** A customer's online basket: prices come from the shop, never from the phone. */
export const startOnline = internalMutation({
  args: { slug: v.string(), phone: v.string(), name: v.optional(v.string()), items: v.array(v.object({ productId: v.string(), qty: v.number() })), branchId: v.optional(v.string()), fulfilment: v.optional(v.string()), address: v.optional(v.string()) },
  handler: async (ctx, a): Promise<{ tenderId: Id<"ttErpTenders">; charge: ChargeInput; total: number; orderNo: string; token: string }> => {
    const m = await ctx.db.query("ttMerchants").withIndex("by_slug", (q) => q.eq("slug", a.slug.toLowerCase())).first();
    if (!m || m.status !== "active") throw fail(400, "This shop is not taking orders yet", "SHOP_CLOSED");
    const st = E.settingsOf(m), c = await ensureCustomer(ctx, phoneOf(a.phone), a.name), br = await E.branchOf(ctx, m, a.branchId);
    if (!st.onlineStore && m.kind !== "supermarket") throw fail(400, "This shop is not taking orders yet", "SHOP_CLOSED");
    if (a.fulfilment === "delivery" && !a.address) throw fail(400, "Enter the delivery address", "NO_ADDRESS");
    for (const i of a.items) {
      const p = await E.productOf(ctx, m._id, i.productId), have = (await ctx.db.query("ttErpStock").withIndex("by_productId_and_branchId", (q) => q.eq("productId", p._id).eq("branchId", br._id)).first())?.qty ?? 0;
      if (!p.active || !p.online) throw fail(400, `${p.name} is not sold online`, "UNAVAILABLE");
      if (have < a.items.filter((x) => x.productId === i.productId).reduce((t, x) => t + x.qty, 0)) throw fail(400, `Only ${have} ${p.name} left`, "NO_STOCK");
    }
    const cust = await ensureShopCustomer(ctx, m._id, c.phone, c.name, c._id), s = await E.newSale(ctx, { merchantId: m._id, branchId: br._id, channel: "online", prefix: "W", items: a.items, customerId: cust._id });
    const fee = a.fulfilment === "delivery" ? E.cents(st.deliveryFee ?? 0) : 0, totalCents = s.totalCents + fee, orderNo = await E.nextNo(ctx, m._id, "ON");
    const orderId = await ctx.db.insert("ttErpOrders", { merchantId: m._id, branchId: br._id, orderNo, token: s.token, name: a.name ?? c.name, phone: c.phone, fulfilment: a.fulfilment ?? "pickup", address: a.address, status: "awaiting_payment", items: s.lines.map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitCents: Math.round(l.totalCents / l.qty) })), deliveryCents: fee, totalCents, saleId: s._id });
    await ctx.db.patch("ttErpSales", s._id, { orderId, totalCents, note: fee ? "incl. delivery" : undefined });
    const fresh = (await ctx.db.get("ttErpSales", s._id))!, tenderId = await E.addTender(ctx, fresh, { method: "mpesa_prompt", cents: totalCents, pending: true });
    return { tenderId, total: kes(totalCents), orderNo, token: s.token, charge: { collectionId: (await systemCollection(ctx, m, "online", "Online shop"))._id, clientId: c._id, amountCents: totalCents, lines: [{ label: `Order ${orderNo}`, amount: kes(totalCents), qty: 1 }], source: "link", refKind: "erp:tender", refId: tenderId, publicToken: s.token } };
  },
});
export const viewSale = internalQuery({ args: { merchantId: v.id("ttMerchants"), saleId: v.string() }, handler: async (ctx, a) => saleView(ctx, (await saleOf(ctx, a.merchantId, a.saleId))._id) });