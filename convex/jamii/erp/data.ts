/** Jamii "erp" endpoints that only read or save: products, stock, till, buying, books, staff pay, orders. Payments are in routes.ts. */
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, jsonOr, kes, nairobiDay } from "../kit";
import { normalizePhone, nowIso } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { holderByCode, parseQr } from "../core/customers";
import { queueWhatsApp } from "../core/reawap";
import { iso } from "../bills/engine";
import * as E from "./engine";

const ID = z.string().min(5).max(64);
const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const OK = { ok: true };
const phoneOf = (p: string) => { try { return normalizePhone(p); } catch { throw fail(400, "Enter a valid phone number", "BAD_PHONE"); } };
type Mid = Id<"ttMerchants">;
const SOLD = ["paid", "partly_returned", "returned"];
const names = <T extends { _id: string }>(rows: T[]) => new Map(rows.map((r) => [r._id as string, r]));
const products = (ctx: QueryCtx, m: Mid, n = 5000) => ctx.db.query("ttErpProducts").withIndex("by_merchantId_and_name", (q) => q.eq("merchantId", m)).take(n);
const cats = (ctx: QueryCtx, m: Mid) => ctx.db.query("ttErpCategories").withIndex("by_merchantId_and_name", (q) => q.eq("merchantId", m)).take(500);
const suppliers = (ctx: QueryCtx, m: Mid) => ctx.db.query("ttErpSuppliers").withIndex("by_merchantId", (q) => q.eq("merchantId", m)).take(1000);
const readBranch = async (ctx: QueryCtx, m: Mid, id?: string) => { const b = await E.branches(ctx, m); return id ? b.find((x) => x._id === id) : b[0]; };

export const productRow = (p: Doc<"ttErpProducts">, x: { qty?: number; avg?: number; category?: string | null } = {}) => ({
  id: p._id, sku: p.sku, name: p.name, category_id: p.categoryId ?? null, category: x.category ?? null, unit: p.unit, sold_by_weight: p.soldByWeight, cost: kes(p.costCents), price: kes(p.priceCents), vat_rate: p.vatRate,
  reorder_level: p.reorderLevel, reorder_qty: p.reorderQty, track_expiry: p.trackExpiry, online: p.online, active: p.active, supplier_id: p.supplierId ?? null, barcodes: p.barcodes.length ? p.barcodes : null, image: p.hasImage ? `/api/store/image/${p._id}` : null,
  qty: x.qty ?? 0, avg_cost: kes(Math.round(x.avg ?? p.costCents)), pack_of: p.packOf ?? null, pack_size: p.packSize ?? null, scale_plu: p.scalePlu ?? null, pack_qty: 1,
});
async function categoryId(ctx: MutationCtx, m: Mid, name: string) {
  const c = await ctx.db.query("ttErpCategories").withIndex("by_merchantId_and_name", (q) => q.eq("merchantId", m).eq("name", name)).first();
  return c?._id ?? ctx.db.insert("ttErpCategories", { merchantId: m, name });
}
const productShape = z.object({
  sku: z.string().trim().min(1).max(40), name: z.string().trim().min(1).max(120), categoryId: ID.nullable().optional(), category: z.string().max(60).optional(), unit: z.enum(["pc", "kg", "g", "l", "ml", "pack", "box", "m"]).default("pc"),
  soldByWeight: z.boolean().default(false), cost: z.number().min(0).max(1e7).default(0), price: z.number().min(0).max(1e7), vatRate: z.number().min(0).max(30).default(16), reorderLevel: z.number().min(0).default(0), reorderQty: z.number().min(0).default(0),
  trackExpiry: z.boolean().default(false), online: z.boolean().default(true), active: z.boolean().default(true), barcodes: z.array(z.string().trim().min(4).max(40)).max(10).optional(), supplierId: ID.nullable().optional(),
  image: z.string().max(200000).nullable().optional(), openingQty: z.number().min(0).max(1e6).optional(), packOf: ID.nullable().optional(), packSize: z.number().positive().nullable().optional(), scalePlu: z.string().max(10).nullable().optional(), consignment: z.boolean().optional(),
});
async function saveProduct(ctx: MutationCtx, r: Ask, p: z.output<typeof productShape>) {
  const m = r.m._id, sku = p.sku.toUpperCase();
  const old = await ctx.db.query("ttErpProducts").withIndex("by_merchantId_and_sku", (q) => q.eq("merchantId", m).eq("sku", sku)).first();
  for (const b of p.barcodes ?? []) {
    const used = await ctx.db.query("ttErpBarcodes").withIndex("by_merchantId_and_barcode", (q) => q.eq("merchantId", m).eq("barcode", b)).first();
    if (used && used.productId !== old?._id) throw fail(400, `Barcode ${b} is already on another product`, "BARCODE_USED");
  }
  let cid = p.categoryId ? ctx.db.normalizeId("ttErpCategories", p.categoryId) : null;
  if (cid && (await ctx.db.get("ttErpCategories", cid))?.merchantId !== m) cid = null;
  if (!cid && p.category?.trim()) cid = await categoryId(ctx, m, p.category.trim());
  const sup = p.supplierId ? await supplierOf(ctx, m, p.supplierId) : null;
  const packOf = p.packOf ? (await E.productOf(ctx, m, p.packOf))._id : undefined;
  const row = {
    name: p.name, categoryId: cid ?? undefined, unit: p.unit, soldByWeight: p.soldByWeight, costCents: E.cents(p.cost), priceCents: E.cents(p.price), vatRate: p.vatRate, reorderLevel: p.reorderLevel, reorderQty: p.reorderQty, trackExpiry: p.trackExpiry,
    online: p.online, active: p.active, supplierId: sup?._id, barcodes: p.barcodes ?? old?.barcodes ?? [], packOf: packOf ?? old?.packOf, packSize: p.packSize ?? old?.packSize, scalePlu: p.scalePlu ?? old?.scalePlu, consignment: p.consignment ?? old?.consignment,
    ...(old && old.priceCents !== E.cents(p.price) ? { oldPriceCents: old.priceCents } : {}),
  };
  const id = old?._id ?? (await ctx.db.insert("ttErpProducts", { merchantId: m, sku, ...row }));
  if (old) await ctx.db.patch("ttErpProducts", id, row);
  if (p.barcodes) {
    for (const b of old?.barcodes ?? []) {
      const x = await ctx.db.query("ttErpBarcodes").withIndex("by_merchantId_and_barcode", (q) => q.eq("merchantId", m).eq("barcode", b)).first();
      if (x) await ctx.db.delete("ttErpBarcodes", x._id);
    }
    for (const barcode of new Set(p.barcodes)) await ctx.db.insert("ttErpBarcodes", { merchantId: m, barcode, productId: id });
  }
  if (p.image) {
    const img = await ctx.db.query("ttErpImages").withIndex("by_productId", (q) => q.eq("productId", id)).first();
    if (img) await ctx.db.patch("ttErpImages", img._id, { data: p.image });
    else await ctx.db.insert("ttErpImages", { productId: id, data: p.image });
    await ctx.db.patch("ttErpProducts", id, { hasImage: true });
  }
  if (!old && p.openingQty) {
    const value = Math.round(p.openingQty * E.cents(p.cost));
    await E.moveStock(ctx, { merchantId: m, productId: id, branchId: (await E.mainBranch(ctx, r.m))._id, qty: p.openingQty, kind: "receive", unitCents: E.cents(p.cost), ref: "OPENING", userId: r.userId });
    await E.post(ctx, m, { memo: `Opening stock: ${p.name}`, source: "stock", userId: r.userId, lines: [{ key: "inventory", debit: value }, { key: "equity", credit: value }] });
  }
  return (await ctx.db.get("ttErpProducts", id))!;
}
export async function supplierOf(ctx: QueryCtx, m: Mid, id: string) {
  const sid = ctx.db.normalizeId("ttErpSuppliers", id);
  const s = sid ? await ctx.db.get("ttErpSuppliers", sid) : null;
  if (!s || s.merchantId !== m) throw fail(404, "Supplier not found", "NOT_FOUND");
  return s;
}

// ---------------- sales ----------------
export const saleRow = (s: E.Sale) => ({
  id: s._id, receipt_no: s.receiptNo, status: s.status, channel: s.channel, subtotal: kes(s.subtotalCents), discount: kes(s.discountCents), vat: kes(s.vatCents), total: kes(s.totalCents), paid: kes(s.paidCents), change: kes(s.changeCents), points_earned: s.pointsEarned,
  note: s.note ?? null, customer_id: s.customerId ?? null, cashier_id: s.cashierId ?? null, created_at: iso(s), completed_at: s.completedAt ?? null,
});
const lineRow = (l: E.Line) => ({ id: l.id, product_id: l.productId, name: l.name, qty: l.qty, unit_price: kes(l.unitCents), discount: kes(l.discountCents), vat_rate: l.vatRate, line_total: kes(l.totalCents), promo: l.promo ?? null, returned_qty: l.returnedQty });
const customerRow = (c: Doc<"ttErpCustomers">) => ({ id: c._id, name: c.name, phone: c.phone ?? null, kra_pin: c.kraPin ?? null, credit_limit: kes(c.creditLimitCents), balance: kes(c.balanceCents), points: c.points, price_list_id: c.priceListId ?? null });
export async function saleView(ctx: QueryCtx, id: Id<"ttErpSales">) {
  const s = (await ctx.db.get("ttErpSales", id))!;
  const tenders = await E.tendersOf(ctx, id), c = s.customerId ? await ctx.db.get("ttErpCustomers", s.customerId) : null;
  const done = tenders.filter((t) => t.status === "done" && t.method !== "refund").reduce((a, t) => a + t.cents, 0);
  return { sale: saleRow(s), lines: s.lines.map(lineRow), tenders: tenders.map((t) => ({ method: t.method, amount: kes(t.cents), status: t.status, ref: t.ref ?? null, payment_id: t.paymentId ?? null })), customer: c ? customerRow(c) : null, due: kes(Math.max(0, s.totalCents - done)) };
}
const OPEN = ["open", "parked", "awaiting_payment"];
export async function saleOf(ctx: QueryCtx, m: Mid, id: string, statuses?: string[]) {
  const sid = ctx.db.normalizeId("ttErpSales", id);
  const s = sid ? await ctx.db.get("ttErpSales", sid) : null;
  if (!s || s.merchantId !== m) throw fail(404, "Sale not found", "NOT_FOUND");
  if (statuses && !statuses.includes(s.status)) throw fail(400, `Sale is ${s.status.replace(/_/g, " ")}`, "BAD_STATE");
  return s;
}
export async function shiftOf(ctx: QueryCtx, m: Mid, userId: Id<"ttUsers">) {
  const sh = (await ctx.db.query("ttErpShifts").withIndex("by_cashierId_and_closedAt", (q) => q.eq("cashierId", userId).eq("closedAt", undefined)).take(20)).find((x) => x.merchantId === m);
  const t = sh ? await ctx.db.get("ttErpTills", sh.tillId) : null;
  return sh && t ? { sh, t } : null;
}
export async function needShift(ctx: QueryCtx, m: Mid, userId: Id<"ttUsers">) {
  const x = await shiftOf(ctx, m, userId);
  if (!x) throw fail(400, "Open a till first", "NO_TILL");
  return x;
}
async function tillReport(ctx: QueryCtx, id: Id<"ttErpShifts">) {
  const sales = await ctx.db.query("ttErpSales").withIndex("by_shiftId", (q) => q.eq("shiftId", id)).take(3000);
  const by = new Map<string, { cents: number; sales: number }>();
  let total = 0, change = 0, n = 0;
  for (const s of sales.filter((x) => SOLD.includes(x.status))) {
    n++; total += s.totalCents; change += s.changeCents;
    for (const t of (await E.tendersOf(ctx, s._id)).filter((x) => x.status === "done" && x.method !== "refund")) by.set(t.method, { cents: (by.get(t.method)?.cents ?? 0) + t.cents, sales: (by.get(t.method)?.sales ?? 0) + 1 });
  }
  return { byMethod: [...by].map(([method, x]) => ({ method, amount: kes(x.cents), sales: x.sales })), sales: n, total: kes(total), voids: sales.filter((s) => s.status === "void").length, cashIn: kes((by.get("cash")?.cents ?? 0) - change - ((await ctx.db.get("ttErpShifts", id))?.refundCents ?? 0)) }; // less cash given back
}
export async function ensureShopCustomer(ctx: MutationCtx, m: Mid, phone: string, name?: string, userId?: Id<"ttUsers">) {
  const c = await ctx.db.query("ttErpCustomers").withIndex("by_merchantId_and_phone", (q) => q.eq("merchantId", m).eq("phone", phone)).first();
  if (c) { if (userId && !c.userId) await ctx.db.patch("ttErpCustomers", c._id, { userId }); return c; }
  const id = await ctx.db.insert("ttErpCustomers", { merchantId: m, name: name ?? "Customer", phone, userId, creditLimitCents: 0, balanceCents: 0, points: 0 });
  return (await ctx.db.get("ttErpCustomers", id))!;
}
/** The limits set for this role (supervisors can be told how much they may refund, and if they may void). */
export async function checkLimit(r: Ask, what: "void" | "refund" | "discount", n = 0) {
  const l = E.settingsOf(r.m).limits?.[E.erpRole(r, r.m.bizCategory ?? "retail")];
  if (!l) return;
  if (what === "void" && !l.canVoid) throw fail(403, "Your role can't void sales. Ask a manager.", "ROLE_LIMIT");
  if (what === "refund" && n > E.cents(l.maxRefund)) throw fail(403, `Your role can refund up to ${formatKes(E.cents(l.maxRefund))}. Ask a manager.`, "ROLE_LIMIT");
  if (what === "discount" && n > l.maxDiscountPercent + 0.001) throw fail(403, `Your role can give up to ${l.maxDiscountPercent}% off. Ask a manager.`, "ROLE_LIMIT");
}
const salesIn = async (ctx: QueryCtx, m: Mid, from: string, to: string) =>
  (await ctx.db.query("ttErpSales").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", m).gte("day", from).lte("day", to)).order("desc").take(4000)).filter((s) => ["paid", "partly_returned"].includes(s.status));
const period = (r: Ask) => r.query(z.object({ from: DAY, to: DAY }));
const person = async (ctx: QueryCtx, id?: Id<"ttUsers">) => (id ? ((await ctx.db.get("ttUsers", id))?.name ?? null) : null);

/** Goods arrived: stock in, a supplier bill, the order ticked off, the books. */
async function receive(ctx: MutationCtx, r: Ask, b: { supplierId: string; branchId?: string; poId?: string; supplierInvoiceNo?: string; lines: Array<{ productId: string; qty: number; unitCost: number; expiry?: string; batchNo?: string }> }) {
  const m = r.m._id, s = await supplierOf(ctx, m, b.supplierId), br = await E.branchOf(ctx, r.m, b.branchId), grnNo = await E.nextNo(ctx, m, "GRN");
  let total = 0;
  for (const l of b.lines) {
    const p = await E.productOf(ctx, m, l.productId), unitCents = E.cents(l.unitCost);
    await E.moveStock(ctx, { merchantId: m, productId: p._id, branchId: br._id, qty: l.qty, kind: "receive", unitCents, ref: grnNo, userId: r.userId });
    if (l.expiry || l.batchNo) await ctx.db.insert("ttErpBatches", { merchantId: m, productId: p._id, branchId: br._id, batchNo: l.batchNo, expiry: l.expiry, qty: l.qty });
    await ctx.db.patch("ttErpProducts", p._id, { costCents: unitCents });
    total += Math.round(l.qty * unitCents);
  }
  const billId = await ctx.db.insert("ttErpSupplierBills", { merchantId: m, supplierId: s._id, grnNo, billNo: b.supplierInvoiceNo, cents: total, paidCents: 0, dueDate: nairobiDay(Date.now() + s.termsDays * 864e5) });
  if (b.poId) {
    const pid = ctx.db.normalizeId("ttErpPurchases", b.poId), po = pid ? await ctx.db.get("ttErpPurchases", pid) : null;
    if (!po || po.merchantId !== m) throw fail(404, "Order not found", "NOT_FOUND");
    const lines = po.lines.map((x) => ({ ...x, gotQty: x.gotQty + b.lines.filter((l) => l.productId === x.productId).reduce((t, l) => t + l.qty, 0) }));
    await ctx.db.patch("ttErpPurchases", po._id, { lines, status: lines.every((x) => x.gotQty >= x.qty) ? "received" : "partly_received" });
  }
  await E.post(ctx, m, { memo: `Goods received ${grnNo}`, source: "grn", sourceId: billId, userId: r.userId, lines: [{ key: "inventory", debit: total }, { key: "creditors", credit: total }] });
  return { id: billId, grn_no: grnNo, supplier_id: s._id, total: kes(total) };
}
const empRow = (e: Doc<"ttErpEmployees">, branch: string | null) => ({
  id: e._id, name: e.name, phone: e.phone, id_number: e.idNumber ?? null, kra_pin: e.kraPin ?? null, nssf_no: e.nssfNo ?? null, shif_no: e.shifNo ?? null, job_title: e.jobTitle ?? null, branch_id: e.branchId ?? null, branch, basic_salary: kes(e.basicCents),
  allowances: kes(e.allowancesCents), other_deductions: kes(e.deductionsCents), pay_channel: e.payChannel, pay_account: e.payAccount, start_date: e.startDate ?? null, active: e.active, leave_days: e.leaveDays,
});
const employees = (ctx: QueryCtx, m: Mid) => ctx.db.query("ttErpEmployees").withIndex("by_merchantId", (q) => q.eq("merchantId", m)).take(1000);
const runRow = (p: Doc<"ttErpPayruns">) => ({ id: p._id, period: p.period, status: p.status, totals: Object.fromEntries(Object.entries(jsonOr<Record<string, number>>(p.totals, {})).map(([k, n]) => [k, k === "count" ? n : kes(n)])), created_by: p.createdBy, approved_by: p.approvedBy ?? null, created_at: iso(p) });
export async function runOf(ctx: QueryCtx, m: Mid, id: string) {
  const pid = ctx.db.normalizeId("ttErpPayruns", id), p = pid ? await ctx.db.get("ttErpPayruns", pid) : null;
  if (!p || p.merchantId !== m) throw fail(404, "Payroll not found", "NOT_FOUND");
  return p;
}

export const handlers: Handlers = {
  "GET /erp/me": write("staff", async (ctx, r) => {
    const role = E.need(r, "any");
    if (!r.viewOnly) await E.mainBranch(ctx, r.m);
    return {
      role, branches: (await E.branches(ctx, r.m._id)).map((b) => ({ id: b._id, name: b.name, location: b.location ?? null })),
      merchant: { id: r.m._id, name: r.m.name, kind: r.m.kind, branding: {}, settings: E.settingsOf(r.m), wallet: r.m.waasAccount ?? null, kycStatus: r.m.kycStatus, status: r.m.status },
    };
  }),
  "PUT /erp/settings": write("staff", async (ctx, r) => {
    E.need(r, "books");
    const b = r.body(z.object({
      receiptHeader: z.string().max(200).optional(), receiptFooter: z.string().max(200).optional(), pointsPer100: z.number().min(0).max(10).optional(), pointValue: z.number().min(0.01).max(10).optional(), deliveryFee: z.number().min(0).max(5000).optional(),
      onlineStore: z.boolean().optional(), managersCanWithdraw: z.boolean().optional(), singleApprover: z.boolean().optional(),
      payroll: z.object({ bands: z.array(z.tuple([z.number().positive(), z.number().min(0).max(1)])).min(1).max(10), personalRelief: z.number().min(0), shifRate: z.number().min(0).max(1), shifMin: z.number().min(0), housingRate: z.number().min(0).max(1), nssf: z.object({ rate: z.number().min(0).max(1), uel: z.number().min(0) }) }).partial().optional(),
    }));
    if ((b.managersCanWithdraw !== undefined || b.singleApprover !== undefined || b.payroll) && r.role !== "owner") throw fail(403, "Only the owner can change who approves money or payroll rates", "FORBIDDEN");
    await ctx.db.patch("ttMerchants", r.m._id, { erpSettings: JSON.stringify({ ...E.settingsOf(r.m), ...b }) });
    return OK;
  }),
  // ---------------- products ----------------
  "GET /erp/categories": read("staff", async (ctx, r) => { E.need(r, "any"); return { items: (await cats(ctx, r.m._id)).map((c) => ({ id: c._id, name: c.name })) }; }),
  "POST /erp/categories": write("staff", async (ctx, r) => {
    E.need(r, "catalog");
    const { name } = r.body(z.object({ name: z.string().trim().min(1).max(60), parentId: ID.optional() }));
    return created({ category: { id: await categoryId(ctx, r.m._id, name), name } });
  }),
  "GET /erp/products": read("staff", async (ctx, r) => {
    E.need(r, "any");
    const f = r.query(z.object({ q: z.string().max(60).optional(), branchId: ID.optional(), low: z.string().optional(), limit: z.coerce.number().int().min(1).max(5000).default(300) })), q = f.q?.toLowerCase();
    const br = await readBranch(ctx, r.m._id, f.branchId);
    const stock = br ? new Map((await ctx.db.query("ttErpStock").withIndex("by_merchantId_and_branchId", (x) => x.eq("merchantId", r.m._id).eq("branchId", br._id)).take(5000)).map((s) => [s.productId, s])) : new Map();
    const cn = names(await cats(ctx, r.m._id));
    return {
      items: (await products(ctx, r.m._id)).filter((p) => (!q || p.name.toLowerCase().includes(q) || p.sku.toLowerCase().startsWith(q) || p.barcodes.includes(f.q ?? "")) && (f.low !== "true" || (p.reorderLevel > 0 && (stock.get(p._id)?.qty ?? 0) <= p.reorderLevel)))
        .slice(0, f.limit).map((p) => productRow(p, { qty: stock.get(p._id)?.qty, avg: stock.get(p._id)?.avgCents, category: p.categoryId ? cn.get(p.categoryId)?.name : null })),
    };
  }),
  "POST /erp/products": write("staff", async (ctx, r) => { E.need(r, "catalog"); return created({ product: productRow(await saveProduct(ctx, r, r.body(productShape))) }); }),
  "GET /erp/lookup/:code": read("staff", async (ctx, r) => {
    E.need(r, "any");
    const p = await E.productByCode(ctx, r.m._id, r.params.code.trim());
    if (!p) throw fail(404, "Product not found", "NOT_FOUND");
    return { product: productRow(p) };
  }),
  "GET /erp/promotions": read("staff", async (ctx, r) => {
    E.need(r, "any");
    const pn = names(await products(ctx, r.m._id)), cn = names(await cats(ctx, r.m._id));
    return { items: (await ctx.db.query("ttErpPromotions").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(200)).map((p) => ({ id: p._id, name: p.name, kind: p.kind, product: p.productId ? pn.get(p.productId)?.name ?? null : null, category: p.categoryId ? cn.get(p.categoryId)?.name ?? null : null, value: p.value ?? null, buy_qty: p.buyQty ?? null, get_qty: p.getQty ?? null, starts_at: p.startsAt ?? null, ends_at: p.endsAt ?? null, active: p.active })) };
  }),
  "POST /erp/promotions": write("staff", async (ctx, r) => {
    E.need(r, "catalog");
    const { productId, categoryId: cat, startsAt, endsAt, ...b } = r.body(z.object({ name: z.string().trim().min(2).max(80), kind: z.enum(["percent", "fixed_price", "multibuy", "bogo"]), productId: ID.optional(), categoryId: ID.optional(), value: z.number().min(0).optional(), buyQty: z.number().int().min(1).optional(), getQty: z.number().int().min(1).optional(), startsAt: z.string().max(40).optional(), endsAt: z.string().max(40).optional() }));
    if (!productId && !cat) throw fail(400, "Choose a product or category", "BAD_REQUEST");
    if (b.kind === "percent" && (b.value ?? 0) > 100) throw fail(400, "A percentage can't be more than 100", "BAD_REQUEST");
    const at = (d?: string, end?: boolean) => { if (!d) return undefined; const t = Date.parse(d.length === 10 ? `${d}T${end ? "23:59:59" : "00:00:00"}+03:00` : d); if (Number.isNaN(t)) throw fail(400, "Check the dates", "BAD_DATE"); return new Date(t).toISOString(); };
    const cid = cat ? ctx.db.normalizeId("ttErpCategories", cat) : null;
    if (cat && (!cid || (await ctx.db.get("ttErpCategories", cid))?.merchantId !== r.m._id)) throw fail(404, "Category not found", "NOT_FOUND");
    const id = await ctx.db.insert("ttErpPromotions", { merchantId: r.m._id, ...b, productId: productId ? (await E.productOf(ctx, r.m._id, productId))._id : undefined, categoryId: cid ?? undefined, startsAt: at(startsAt), endsAt: at(endsAt, true), active: true });
    return created({ promotion: { id, ...b } });
  }),
  "POST /erp/promotions/:id/toggle": write("staff", async (ctx, r) => {
    E.need(r, "catalog");
    const id = ctx.db.normalizeId("ttErpPromotions", r.params.id), p = id ? await ctx.db.get("ttErpPromotions", id) : null;
    if (!p || p.merchantId !== r.m._id) throw fail(404, "Offer not found", "NOT_FOUND");
    await ctx.db.patch("ttErpPromotions", p._id, { active: !p.active });
    return OK;
  }),
  // ---------------- stock ----------------
  "POST /erp/stock/adjust": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    const b = r.body(z.object({ branchId: ID.optional(), kind: z.enum(["adjust", "wastage", "count"]), note: z.string().max(200).optional(), lines: z.array(z.object({ productId: ID, qty: z.number().min(-1e6).max(1e6) })).min(1).max(500, "Send up to 500 products at a time") }));
    const br = await E.branchOf(ctx, r.m, b.branchId);
    let loss = 0, gain = 0;
    for (const l of b.lines) {
      const p = await E.productOf(ctx, r.m._id, l.productId);
      let qty = b.kind === "wastage" ? -Math.abs(l.qty) : l.qty;
      if (b.kind === "count") qty = l.qty - ((await ctx.db.query("ttErpStock").withIndex("by_productId_and_branchId", (q) => q.eq("productId", p._id).eq("branchId", br._id)).first())?.qty ?? 0);
      if (!qty) continue;
      const mv = await E.moveStock(ctx, { merchantId: r.m._id, productId: p._id, branchId: br._id, qty, kind: b.kind, ref: b.kind.toUpperCase(), note: b.note, userId: r.userId });
      const value = Math.round(Math.abs(qty) * mv.avg);
      if (qty < 0) loss += value; else gain += value;
    }
    await E.post(ctx, r.m._id, { memo: `Stock ${b.kind}${b.note ? `: ${b.note}` : ""}`, source: "stock", userId: r.userId, lines: [{ key: "shrinkage", debit: loss - gain }, { key: "inventory", credit: loss - gain }] });
    return { ok: true, lossValue: kes(loss), gainValue: kes(gain) };
  }),
  "POST /erp/stock/transfer": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    const b = r.body(z.object({ fromBranchId: ID, toBranchId: ID, lines: z.array(z.object({ productId: ID, qty: z.number().positive() })).min(1).max(300) }));
    if (b.fromBranchId === b.toBranchId) throw fail(400, "Choose two different branches", "SAME_BRANCH");
    const from = await E.branchOf(ctx, r.m, b.fromBranchId), to = await E.branchOf(ctx, r.m, b.toBranchId), ref = E.code("TR");
    for (const l of b.lines) {
      const p = await E.productOf(ctx, r.m._id, l.productId), base = { merchantId: r.m._id, productId: p._id, ref, userId: r.userId };
      const out = await E.moveStock(ctx, { ...base, branchId: from._id, qty: -l.qty, kind: "transfer_out" });
      if (out.qty < 0) throw fail(400, `Not enough ${p.name} at ${from.name}`, "NO_STOCK");
      await E.moveStock(ctx, { ...base, branchId: to._id, qty: l.qty, kind: "transfer_in", unitCents: out.avg });
    }
    return { ok: true, ref };
  }),
  "GET /erp/stock/movements": read("staff", async (ctx, r) => {
    E.need(r, "any");
    const f = r.query(z.object({ productId: ID.optional(), kind: z.string().max(20).optional() }));
    const pid = f.productId ? (await E.productOf(ctx, r.m._id, f.productId))._id : null, kind = f.kind;
    const rows = pid ? await ctx.db.query("ttErpMovements").withIndex("by_productId", (q) => q.eq("productId", pid)).order("desc").take(300)
      : kind ? await ctx.db.query("ttErpMovements").withIndex("by_merchantId_and_kind", (q) => q.eq("merchantId", r.m._id).eq("kind", kind)).order("desc").take(300)
      : await ctx.db.query("ttErpMovements").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(300);
    const bn = names(await E.branches(ctx, r.m._id)), out = [];
    for (const x of rows) out.push({ id: x._id, kind: x.kind, qty: x.qty, unit_cost: kes(Math.round(x.unitCents)), ref: x.ref ?? null, note: x.note ?? null, created_at: iso(x), product_id: x.productId, name: (await ctx.db.get("ttErpProducts", x.productId))?.name ?? "", branch: bn.get(x.branchId)?.name ?? "", by_name: await person(ctx, x.userId) });
    return { items: out };
  }),
  "GET /erp/stock/expiring": read("staff", async (ctx, r) => {
    E.need(r, "any");
    const bn = names(await E.branches(ctx, r.m._id)), out = [];
    for (const x of await ctx.db.query("ttErpBatches").withIndex("by_merchantId_and_expiry", (q) => q.eq("merchantId", r.m._id).gt("expiry", "").lte("expiry", nairobiDay(Date.now() + 30 * 864e5))).take(300))
      if (x.qty > 0) out.push({ id: x._id, batch_no: x.batchNo ?? null, expiry: x.expiry, qty: x.qty, name: (await ctx.db.get("ttErpProducts", x.productId))?.name ?? "", branch: bn.get(x.branchId)?.name ?? "" });
    return { items: out };
  }),
  "GET /erp/stock/reorder": read("staff", async (ctx, r) => {
    E.need(r, "buy");
    const br = await readBranch(ctx, r.m._id, r.query(z.object({ branchId: ID.optional() })).branchId), sn = names(await suppliers(ctx, r.m._id));
    const stock = new Map(br ? (await ctx.db.query("ttErpStock").withIndex("by_merchantId_and_branchId", (q) => q.eq("merchantId", r.m._id).eq("branchId", br._id)).take(5000)).map((s) => [s.productId, s.qty]) : []);
    return { items: (await products(ctx, r.m._id)).filter((p) => p.active && p.reorderLevel > 0 && (stock.get(p._id) ?? 0) <= p.reorderLevel).map((p) => ({ id: p._id, name: p.name, sku: p.sku, reorder_level: p.reorderLevel, reorder_qty: p.reorderQty, cost: kes(p.costCents), qty: stock.get(p._id) ?? 0, supplier_id: p.supplierId ?? null, supplier: p.supplierId ? sn.get(p.supplierId)?.name ?? null : null })) };
  }),
  // ---------------- customers ----------------
  "GET /erp/customers": read("staff", async (ctx, r) => {
    E.need(r, "any");
    const q = r.query(z.object({ q: z.string().max(60).optional() })).q?.toLowerCase();
    return { items: (await ctx.db.query("ttErpCustomers").withIndex("by_merchantId_and_phone", (x) => x.eq("merchantId", r.m._id)).take(3000)).filter((c) => !q || c.name.toLowerCase().includes(q) || (c.phone ?? "").includes(q)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 200).map(customerRow) };
  }),
  "POST /erp/customers": write("staff", async (ctx, r) => {
    const role = E.need(r, "any");
    const b = r.body(z.object({ name: z.string().trim().min(2).max(100), phone: z.string().max(20).optional(), kraPin: z.string().max(20).optional(), creditLimit: z.number().min(0).max(1e7).optional() }));
    if ((b.creditLimit ?? 0) > 0 && !["admin", "accountant"].includes(role)) throw fail(403, "Only admin or accountant can give credit", "FORBIDDEN");
    const phone = b.phone ? phoneOf(b.phone) : undefined;
    const c = phone ? await ensureShopCustomer(ctx, r.m._id, phone, b.name) : (await ctx.db.get("ttErpCustomers", await ctx.db.insert("ttErpCustomers", { merchantId: r.m._id, name: b.name, creditLimitCents: 0, balanceCents: 0, points: 0 })))!;
    await ctx.db.patch("ttErpCustomers", c._id, { name: b.name, kraPin: b.kraPin ?? c.kraPin, creditLimitCents: b.creditLimit === undefined || !["admin", "accountant"].includes(role) ? c.creditLimitCents : E.cents(b.creditLimit) });
    return created({ customer: customerRow((await ctx.db.get("ttErpCustomers", c._id))!) });
  }),
  // ---------------- till ----------------
  "GET /erp/tills": read("staff", async (ctx, r) => {
    E.need(r, "any");
    const bn = names(await E.branches(ctx, r.m._id)), out = [];
    for (const t of await ctx.db.query("ttErpTills").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(200)) {
      const sh = t.openShiftId ? await ctx.db.get("ttErpShifts", t.openShiftId) : null;
      out.push({ id: t._id, name: t.name, branch_id: t.branchId, branch: bn.get(t.branchId)?.name ?? "", open_session: sh ? { id: sh._id, cashier_id: sh.cashierId, cashier: await person(ctx, sh.cashierId), opened_at: iso(sh) } : null });
    }
    return { items: out };
  }),
  "POST /erp/tills": write("staff", async (ctx, r) => {
    E.need(r, "supervise");
    const b = r.body(z.object({ name: z.string().trim().min(1).max(40), branchId: ID.optional() })), br = await E.branchOf(ctx, r.m, b.branchId);
    const collectionId = await ctx.db.insert("ttCollections", { merchantId: r.m._id, name: `${br.name} · ${b.name}`, kind: "shop", priceCents: 0, currency: r.m.currency, ticketPrefix: "POS", ticketSeq: 0, allowRepeat: true, pricingMode: "custom", status: "open", systemKind: "pos" });
    return created({ till: { id: await ctx.db.insert("ttErpTills", { merchantId: r.m._id, branchId: br._id, name: b.name, collectionId }), name: b.name, branch_id: br._id } });
  }),
  "POST /erp/tills/:id/open": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const { openingFloat } = r.body(z.object({ openingFloat: z.number().min(0).max(1e6).default(0) }));
    const id = ctx.db.normalizeId("ttErpTills", r.params.id), t = id ? await ctx.db.get("ttErpTills", id) : null;
    if (!t || t.merchantId !== r.m._id) throw fail(404, "Till not found", "NOT_FOUND");
    if (t.openShiftId) throw fail(400, "This till is already open", "TILL_OPEN");
    if (await shiftOf(ctx, r.m._id, r.userId)) throw fail(400, "You already have an open till", "TILL_OPEN");
    const shift = await ctx.db.insert("ttErpShifts", { merchantId: r.m._id, tillId: t._id, cashierId: r.userId, openingCents: E.cents(openingFloat) });
    await ctx.db.patch("ttErpTills", t._id, { openShiftId: shift });
    return created({ session: { id: shift, till_id: t._id, opening_float: openingFloat } });
  }),
  "GET /erp/till": read("staff", async (ctx, r) => {
    E.need(r, "pos");
    const x = await shiftOf(ctx, r.m._id, r.userId);
    return x ? { session: { id: x.sh._id, till_id: x.t._id, till_name: x.t.name, branch_id: x.t.branchId, opening_float: kes(x.sh.openingCents), opened_at: iso(x.sh) }, report: await tillReport(ctx, x.sh._id) } : { session: null, report: null };
  }),
  "POST /erp/till/close": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const { cashCounted } = r.body(z.object({ cashCounted: z.number().min(0).max(1e8) })), { sh, t } = await needShift(ctx, r.m._id, r.userId);
    if ((await ctx.db.query("ttErpSales").withIndex("by_shiftId", (q) => q.eq("shiftId", sh._id)).take(3000)).some((s) => s.status === "awaiting_payment")) throw fail(400, "A sale is still waiting for payment. Finish or cancel it first.", "SALE_WAITING");
    const rep = await tillReport(ctx, sh._id), expected = sh.openingCents + E.cents(rep.cashIn), diff = E.cents(cashCounted) - expected;
    const zReport = { ...rep, openingFloat: kes(sh.openingCents), expectedCash: kes(expected), cashCounted, difference: kes(diff), closedBy: r.user.name };
    await ctx.db.patch("ttErpShifts", sh._id, { closedAt: nowIso(), countedCents: E.cents(cashCounted), report: JSON.stringify(zReport) });
    await ctx.db.patch("ttErpTills", t._id, { openShiftId: undefined });
    await E.post(ctx, r.m._id, { memo: `Till ${t.name} cash ${diff < 0 ? "short" : "over"}`, source: "till", sourceId: sh._id, userId: r.userId, lines: [{ key: "cash", debit: diff }, { key: diff < 0 ? "shrinkage" : "other_income", credit: diff }] });
    return { zReport };
  }),
  "POST /erp/sales": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const { sh, t } = await needShift(ctx, r.m._id, r.userId);
    return created(await saleView(ctx, (await E.newSale(ctx, { merchantId: r.m._id, branchId: t.branchId, shiftId: sh._id, cashierId: r.userId }))._id));
  }),
  "GET /erp/sales/parked": read("staff", async (ctx, r) => {
    E.need(r, "pos");
    return { items: (await ctx.db.query("ttErpSales").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", r.m._id).eq("status", "parked")).order("desc").take(100)).filter((s) => s._creationTime > Date.now() - 864e5).map(saleRow) };
  }),
  "GET /erp/sales/:id": read("staff", async (ctx, r) => { E.need(r, "any"); return saleView(ctx, (await saleOf(ctx, r.m._id, r.params.id))._id); }),
  "PUT /erp/sales/:id/lines": write("staff", async (ctx, r) => {
    const role = E.need(r, "pos");
    const b = r.body(z.object({ items: z.array(z.object({ productId: ID, qty: z.number().positive().max(10000), priceOverride: z.number().min(0).max(1e7).optional() })).max(300) }));
    const s = await saleOf(ctx, r.m._id, r.params.id, ["open", "parked"]);
    if ((await E.tendersOf(ctx, s._id)).some((t) => ["done", "pending"].includes(t.status))) throw fail(400, "Payment already started — void and start again", "PAYMENT_STARTED");
    const list = s.customerId ? (await ctx.db.get("ttErpCustomers", s.customerId))?.priceListId : undefined, lid = list ? ctx.db.normalizeId("ttErpRecords", list) : null;
    const prices = lid ? jsonOr<{ prices?: Record<string, number> }>((await ctx.db.get("ttErpRecords", lid))?.data, {}).prices ?? {} : {};
    const items = [];
    for (const i of b.items) {
      if (i.priceOverride !== undefined) {
        if (!["admin", "supervisor"].includes(role)) throw fail(403, "A supervisor must change prices", "FORBIDDEN");
        const p = await E.productOf(ctx, r.m._id, i.productId);
        if (p.priceCents > 0) await checkLimit(r, "discount", 100 - (E.cents(i.priceOverride) / p.priceCents) * 100);
      }
      const own = i.priceOverride ?? prices[i.productId];
      items.push({ productId: i.productId, qty: i.qty, priceCents: own === undefined ? undefined : E.cents(own) });
    }
    await ctx.db.patch("ttErpSales", s._id, { ...(await E.priceBasket(ctx, r.m._id, items)), status: "open" });
    return saleView(ctx, s._id);
  }),
  "POST /erp/sales/:id/customer": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const b = r.body(z.object({ customerId: ID.optional(), qr: z.string().max(200).optional(), phone: z.string().max(20).optional() })), s = await saleOf(ctx, r.m._id, r.params.id, OPEN);
    let c: Doc<"ttErpCustomers"> | null = null;
    if (b.customerId) {
      const id = ctx.db.normalizeId("ttErpCustomers", b.customerId);
      c = id ? await ctx.db.get("ttErpCustomers", id) : null;
      if (!c || c.merchantId !== r.m._id) throw fail(404, "Customer not found", "NOT_FOUND");
    } else if (b.qr) {
      const h = await holderByCode(ctx, parseQr(b.qr) ?? "");
      if (!h) throw fail(400, "Unknown Jamii QR", "UNKNOWN_QR");
      c = await ensureShopCustomer(ctx, r.m._id, h.user.phone, h.user.name, h.user._id);
    } else if (b.phone) c = await ensureShopCustomer(ctx, r.m._id, phoneOf(b.phone));
    if (!c) throw fail(400, "Scan the customer QR or enter a phone", "BAD_REQUEST");
    await ctx.db.patch("ttErpSales", s._id, { customerId: c._id });
    return saleView(ctx, s._id);
  }),
  "POST /erp/sales/:id/park": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const { note } = r.body(z.object({ note: z.string().max(60).optional() }));
    await ctx.db.patch("ttErpSales", (await saleOf(ctx, r.m._id, r.params.id, ["open"]))._id, { status: "parked", note });
    return OK;
  }),
  "POST /erp/sales/:id/recall": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const { sh } = await needShift(ctx, r.m._id, r.userId), s = await saleOf(ctx, r.m._id, r.params.id, ["parked"]);
    await ctx.db.patch("ttErpSales", s._id, { status: "open", shiftId: sh._id, cashierId: r.userId });
    return saleView(ctx, s._id);
  }),
  "POST /erp/sales/:id/tender": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const b = r.body(z.object({ method: z.enum(["cash", "card", "credit", "points"]), amount: z.number().positive().max(1e7), ref: z.string().max(40).optional() })), s = await saleOf(ctx, r.m._id, r.params.id, OPEN), n = E.cents(b.amount);
    if (s.totalCents <= 0) throw fail(400, "Add items first", "EMPTY");
    const due = await E.dueOf(ctx, s);
    if (due <= 0) throw fail(400, "Nothing is due. A prompt may still be waiting.", "NOTHING_DUE");
    if (b.method !== "cash" && n > due) throw fail(400, `Only ${kes(due)} is due`, "TOO_MUCH");
    if (b.method === "credit" || b.method === "points") {
      const c = s.customerId ? await ctx.db.get("ttErpCustomers", s.customerId) : null;
      if (!c) throw fail(400, "Add the customer first", "NO_CUSTOMER");
      const onCredit = (await E.tendersOf(ctx, s._id)).filter((t) => t.method === "credit" && t.status === "done").reduce((t, x) => t + x.cents, 0);
      if (b.method === "credit" && c.balanceCents + onCredit + n > c.creditLimitCents) throw fail(400, `Credit limit ${kes(c.creditLimitCents)} would be exceeded`, "CREDIT_LIMIT");
      if (b.method === "points") {
        const pts = Math.ceil(b.amount / (E.settingsOf(r.m).pointValue ?? 1));
        if (c.points < pts) throw fail(400, "Not enough points", "NO_POINTS");
        await ctx.db.patch("ttErpCustomers", c._id, { points: c.points - pts });
      }
    }
    await E.addTender(ctx, s, { method: b.method, cents: n, ref: b.ref });
    return saleView(ctx, s._id);
  }),
  "POST /erp/sales/:id/cancel-pending": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const s = await saleOf(ctx, r.m._id, r.params.id, ["awaiting_payment"]);
    for (const t of await E.tendersOf(ctx, s._id)) if (t.status === "pending") await ctx.db.patch("ttErpTenders", t._id, { status: "cancelled" });
    await E.maybeComplete(ctx, s._id);
    return saleView(ctx, s._id);
  }),
  "POST /erp/sales/:id/void": write("staff", async (ctx, r) => {
    E.need(r, "supervise"); await checkLimit(r, "void");
    const { reason } = r.body(z.object({ reason: z.string().trim().min(3).max(120) })), s = await saleOf(ctx, r.m._id, r.params.id, OPEN);
    const ts = await E.tendersOf(ctx, s._id);
    if (ts.some((t) => t.status === "done")) throw fail(400, "Money was taken — use Return instead", "MONEY_TAKEN");
    for (const t of ts) if (t.status === "pending") await ctx.db.patch("ttErpTenders", t._id, { status: "cancelled" });
    await ctx.db.patch("ttErpSales", s._id, { status: "void", note: `${reason} (${r.user.name})` });
    return OK;
  }),
  "GET /erp/receipts/:id": read("staff", async (ctx, r) => {
    E.need(r, "any");
    const s = await saleOf(ctx, r.m._id, r.params.id), st = E.settingsOf(r.m);
    return { ...(await saleView(ctx, s._id)), shop: { name: r.m.name, kraPin: r.m.kraPin ?? null, header: st.receiptHeader ?? null, footer: st.receiptFooter ?? null, branding: {} }, cashier: await person(ctx, s.cashierId), verifyUrl: `${r.appUrl}/r/${s._id}?k=${s.token}` };
  }),
  "POST /erp/receipts/:id/reawap": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const s = await saleOf(ctx, r.m._id, r.params.id, SOLD), c = s.customerId ? await ctx.db.get("ttErpCustomers", s.customerId) : null;
    if (!c?.phone) throw fail(400, "No customer phone on this sale", "NO_PHONE");
    await queueWhatsApp(ctx, c.phone, `${r.m.name}: receipt ${s.receiptNo}, ${formatKes(s.totalCents)}${s.pointsEarned ? `, +${s.pointsEarned} points` : ""}. ${r.appUrl}/r/${s._id}?k=${s.token}`);
    return OK;
  }),
  // ---------------- buying ----------------
  "GET /erp/suppliers": read("staff", async (ctx, r) => {
    E.need(r, "buy");
    const owed = new Map<string, number>();
    for (const b of await ctx.db.query("ttErpSupplierBills").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(5000)) owed.set(b.supplierId, (owed.get(b.supplierId) ?? 0) + b.cents - b.paidCents);
    return { items: (await suppliers(ctx, r.m._id)).sort((a, b) => a.name.localeCompare(b.name)).map((s) => ({ id: s._id, name: s.name, phone: s.phone ?? null, kra_pin: s.kraPin ?? null, channel: s.channel, account: s.account, payment_terms_days: s.termsDays, jamii_merchant_id: s.jamiiId ?? null, owed: kes(owed.get(s._id)) })) };
  }),
  "POST /erp/suppliers": write("staff", async (ctx, r) => {
    E.need(r, "buy");
    const b = r.body(z.object({ name: z.string().trim().min(2).max(100), phone: z.string().max(20).optional(), kraPin: z.string().max(20).optional(), termsDays: z.number().int().min(0).max(180).default(30), payTo: z.enum(["jamii", "phone", "PAYBILL", "TILL"]), jamiiTill: z.string().max(20).optional(), account: z.string().max(40).optional(), channel: z.enum(["63902", "63903", "0"]).optional() }));
    let jamiiId: Mid | undefined, channel = b.channel ?? "63902", account = b.account ?? "";
    if (b.payTo === "jamii") {
      account = (b.jamiiTill ?? b.account ?? "").trim().toUpperCase();
      const t = account ? await ctx.db.query("ttMerchants").withIndex("by_tillCode", (q) => q.eq("tillCode", account)).first() : null;
      if (!t || t.status !== "active") throw fail(400, "No Jamii business with that till code", "NOT_FOUND");
      if (t._id === r.m._id) throw fail(400, "That is your own till code", "SAME_BUSINESS");
      jamiiId = t._id; channel = "JAMII" as typeof channel;
    } else if (b.payTo === "phone") account = phoneOf(b.account || b.phone || "");
    else { channel = b.payTo as typeof channel; if (!/^\d{5,8}(#.{1,30})?$/.test(account)) throw fail(400, "Paybill/till: number, optionally #account", "BAD_ACCOUNT"); }
    const id = await ctx.db.insert("ttErpSuppliers", { merchantId: r.m._id, name: b.name, phone: b.phone ? phoneOf(b.phone) : undefined, kraPin: b.kraPin, termsDays: b.termsDays, payTo: b.payTo, channel, account, jamiiId });
    return created({ supplier: { id, name: b.name, channel, account } });
  }),
  "GET /erp/purchase-orders": read("staff", async (ctx, r) => {
    E.need(r, "buy");
    const sn = names(await suppliers(ctx, r.m._id)), bn = names(await E.branches(ctx, r.m._id));
    return { items: (await ctx.db.query("ttErpPurchases").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(200)).map((p) => ({ id: p._id, po_no: p.poNo, status: p.status, supplier_id: p.supplierId, supplier: sn.get(p.supplierId)?.name ?? "", branch_id: p.branchId, branch: bn.get(p.branchId)?.name ?? "", total: kes(p.totalCents), expected_on: p.expectedOn ?? null, created_at: iso(p), lines: p.lines.map((l) => ({ productId: l.productId, name: l.name, sku: l.sku, qty: l.qty, unitCost: kes(l.unitCents), gotQty: l.gotQty })) })) };
  }),
  "POST /erp/purchase-orders": write("staff", async (ctx, r) => {
    E.need(r, "buy");
    const b = r.body(z.object({ supplierId: ID, branchId: ID.optional(), expectedOn: DAY.optional(), lines: z.array(z.object({ productId: ID, qty: z.number().positive(), unitCost: z.number().min(0) })).min(1).max(500) }));
    const s = await supplierOf(ctx, r.m._id, b.supplierId), br = await E.branchOf(ctx, r.m, b.branchId), lines = [];
    for (const l of b.lines) { const p = await E.productOf(ctx, r.m._id, l.productId); lines.push({ productId: p._id, name: p.name, sku: p.sku, qty: l.qty, unitCents: E.cents(l.unitCost), gotQty: 0 }); }
    const poNo = await E.nextNo(ctx, r.m._id, "PO"), totalCents = lines.reduce((t, l) => t + Math.round(l.qty * l.unitCents), 0);
    return created({ po: { id: await ctx.db.insert("ttErpPurchases", { merchantId: r.m._id, branchId: br._id, supplierId: s._id, poNo, status: "draft", lines, totalCents, expectedOn: b.expectedOn, createdBy: r.userId }), po_no: poNo, total: kes(totalCents), status: "draft" } });
  }),
  "POST /erp/purchase-orders/:id/approve": write("staff", async (ctx, r) => {
    const role = E.need(r, "buy"), id = ctx.db.normalizeId("ttErpPurchases", r.params.id), po = id ? await ctx.db.get("ttErpPurchases", id) : null;
    if (!po || po.merchantId !== r.m._id || po.status !== "draft") throw fail(404, "Order not found", "NOT_FOUND");
    if (po.createdBy === r.userId && role !== "admin") throw fail(400, "Another person must approve this order", "SAME_PERSON");
    await ctx.db.patch("ttErpPurchases", po._id, { status: "sent", approvedBy: r.userId });
    const s = await ctx.db.get("ttErpSuppliers", po.supplierId);
    if (s?.phone) await queueWhatsApp(ctx, s.phone, `${r.m.name} order ${po.poNo}: ${po.lines.map((l) => `${l.qty} x ${l.name}`).join(", ").slice(0, 300)}. Total ${formatKes(po.totalCents)}.`);
    return OK;
  }),
  "POST /erp/grn": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    return created({ grn: await receive(ctx, r, r.body(z.object({ supplierId: ID, branchId: ID.optional(), poId: ID.optional(), supplierInvoiceNo: z.string().max(40).optional(), lines: z.array(z.object({ productId: ID, qty: z.number().positive(), unitCost: z.number().min(0), expiry: DAY.optional(), batchNo: z.string().max(40).optional() })).min(1).max(300) }))) });
  }),
  "GET /erp/supplier-bills": read("staff", async (ctx, r) => {
    E.need(r, "books");
    const sn = names(await suppliers(ctx, r.m._id));
    return { items: (await ctx.db.query("ttErpSupplierBills").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(1000)).map((b) => ({ id: b._id, supplier: sn.get(b.supplierId)?.name ?? "", grn_no: b.grnNo ?? null, bill_no: b.billNo ?? null, amount: kes(b.cents), paid: kes(b.paidCents), due_date: b.dueDate ?? null, status: b.paidCents >= b.cents ? "paid" : b.paidCents > 0 ? "partly_paid" : "open" })).sort((a, b) => Number(a.status === "paid") - Number(b.status === "paid") || (a.due_date ?? "9").localeCompare(b.due_date ?? "9")).slice(0, 300) };
  }),
  // ---------------- books ----------------
  "GET /erp/accounts": read("staff", async (ctx, r) => { E.need(r, "books"); return { items: await E.accounts(ctx, r.m._id) }; }),
  "POST /erp/accounts": write("staff", async (ctx, r) => {
    E.need(r, "books");
    const b = r.body(z.object({ code: z.string().regex(/^\d{3,6}$/, "3 to 6 digits"), name: z.string().trim().min(2).max(80), type: z.enum(["asset", "liability", "equity", "income", "expense"]) }));
    if ((await E.accounts(ctx, r.m._id)).some((a) => a.code === b.code)) throw fail(400, "That account number is already used", "CODE_TAKEN");
    await ctx.db.insert("ttErpAccounts", { merchantId: r.m._id, ...b });
    return created({ account: { id: b.code, ...b } });
  }),
  "POST /erp/journal": write("staff", async (ctx, r) => {
    E.need(r, "books");
    const b = r.body(z.object({ memo: z.string().trim().min(3).max(200), date: DAY.optional(), lines: z.array(z.object({ accountId: z.string().max(10), debit: z.number().min(0).default(0), credit: z.number().min(0).default(0) })).min(2).max(50) })), known = new Set((await E.accounts(ctx, r.m._id)).map((a) => a.code));
    if (b.lines.some((l) => !known.has(l.accountId))) throw fail(400, "Unknown account", "NOT_FOUND");
    return created({ id: await E.post(ctx, r.m._id, { memo: b.memo, day: b.date, source: "manual", userId: r.userId, lines: b.lines.map((l) => ({ code: l.accountId, debit: E.cents(l.debit), credit: E.cents(l.credit) })) }) });
  }),
  "POST /erp/expenses": write("staff", async (ctx, r) => {
    E.need(r, "books");
    const b = r.body(z.object({ accountKey: z.enum(["rent", "utilities", "transport", "fees", "other_expense", "salaries"]), amount: z.number().positive().max(1e8), paidFrom: z.enum(["cash", "wallet", "creditors"]), memo: z.string().trim().min(1).max(200), date: DAY.optional() })), n = E.cents(b.amount);
    return created({ id: await E.post(ctx, r.m._id, { memo: b.memo, day: b.date, source: "expense", userId: r.userId, lines: [{ key: b.accountKey, debit: n }, { key: b.paidFrom, credit: n }] }) });
  }),
  "GET /erp/ledger/:accountId": read("staff", async (ctx, r) => {
    E.need(r, "books");
    const q = r.query(z.object({ from: DAY.default("2020-01-01"), to: DAY.default("2999-12-31") }));
    let running = 0;
    const items = [];
    for (const j of await ctx.db.query("ttErpJournal").withIndex("by_merchantId_and_day", (x) => x.eq("merchantId", r.m._id).gte("day", q.from).lte("day", q.to)).take(8000))
      for (const l of j.lines) if (l.code === r.params.accountId) { running += l.debit - l.credit; items.push({ entry_date: j.day, memo: j.memo, source: j.source ?? null, debit: kes(l.debit), credit: kes(l.credit), running: kes(running) }); }
    return { items: items.slice(-2000) };
  }),
  "GET /erp/reports/trial-balance": read("staff", async (ctx, r) => { E.need(r, "books"); const p = period(r); return { items: (await E.trialBalance(ctx, r.m._id, p.from, p.to)).map((a) => ({ ...a, debit: kes(a.debit), credit: kes(a.credit) })) }; }),
  "GET /erp/reports/pl": read("staff", async (ctx, r) => { E.need(r, "reports"); const p = period(r); return profit(await E.trialBalance(ctx, r.m._id, p.from, p.to)); }),
  "GET /erp/reports/balance-sheet": read("staff", async (ctx, r) => {
    E.need(r, "books");
    const tb = await E.trialBalance(ctx, r.m._id, "2020-01-01", r.query(z.object({ asOf: DAY })).asOf), profitToDate = profit(tb).profit;
    const side = (type: string, sign: number) => tb.filter((a) => a.type === type).map((a) => ({ ...a, amount: kes(sign * (a.debit - a.credit)) })), sum = (x: Array<{ amount: number }>) => kes(E.cents(x.reduce((t, a) => t + a.amount, 0)));
    const assets = side("asset", 1), liabilities = side("liability", -1), equity = side("equity", -1);
    return { assets, liabilities, equity, profitToDate, totalAssets: sum(assets), totalLiabilities: sum(liabilities), totalEquity: kes(E.cents(sum(equity) + profitToDate)) };
  }),
  "GET /erp/reports/vat": read("staff", async (ctx, r) => {
    E.need(r, "books");
    const p = period(r), by = new Map<number, number>();
    let vat = 0, gross = 0;
    for (const s of await salesIn(ctx, r.m._id, p.from, p.to)) for (const l of s.lines) {
      const left = l.qty > 0 ? (l.qty - l.returnedQty) / l.qty : 0, t = Math.round(l.totalCents * left);
      vat += Math.round(l.vatCents * left); gross += t; by.set(l.vatRate, (by.get(l.vatRate) ?? 0) + t);
    }
    return { outputVat: kes(vat), gross: kes(gross), byRate: [...by].sort((a, b) => a[0] - b[0]).map(([vat_rate, n]) => ({ vat_rate, gross: kes(n) })) };
  }),
  "GET /erp/reports/sales": read("staff", async (ctx, r) => {
    E.need(r, "reports");
    const p = period(r), sales = await salesIn(ctx, r.m._id, p.from, p.to), prod = names(await products(ctx, r.m._id)), cn = names(await cats(ctx, r.m._id)), bn = names(await E.branches(ctx, r.m._id));
    type Row = { n: number; cents: number; margin: number };
    const g = () => new Map<string, Row>(), add = (m: Map<string, Row>, k: string, cents: number, n = 1, margin = 0) => { const x = m.get(k) ?? { n: 0, cents: 0, margin: 0 }; m.set(k, { n: x.n + n, cents: x.cents + cents, margin: x.margin + margin }); };
    const P = g(), C = g(), U = g(), B = g(), H = g(), D = g(), T = g();
    for (const s of sales) {
      for (const l of s.lines) {
        const q = l.qty - l.returnedQty, t = Math.round((l.totalCents * q) / l.qty);
        add(P, l.name, t, q, Math.round(t - l.costCents * q)); const c = prod.get(l.productId)?.categoryId; add(C, (c && cn.get(c)?.name) || "Uncategorised", t);
      }
      add(U, s.cashierId ?? "", s.totalCents); add(B, bn.get(s.branchId)?.name ?? "", s.totalCents); add(D, s.day ?? "", s.totalCents);
      add(H, String(new Date(Date.parse(s.completedAt ?? "") + 108e5).getUTCHours()), s.totalCents);
      if (sales.length <= 1500) for (const t of await E.tendersOf(ctx, s._id)) if (t.status === "done") add(T, t.method, t.cents);
    }
    const desc = (m: Map<string, Row>) => [...m].sort((a, b) => b[1].cents - a[1].cents), total = sales.reduce((t, s) => t + s.totalCents, 0), people = [];
    for (const [id, x] of desc(U)) people.push({ name: id ? await person(ctx, id as Id<"ttUsers">) : "Online", sales: x.n, total: kes(x.cents) });
    return {
      products: desc(P).slice(0, 50).map(([name, x]) => ({ name, qty: x.n, sales: kes(x.cents), margin: kes(x.margin) })), categories: desc(C).map(([name, x]) => ({ name, sales: kes(x.cents) })), cashiers: people,
      branches: desc(B).map(([name, x]) => ({ name, sales: x.n, total: kes(x.cents) })), hours: [...H].map(([h, x]) => ({ hour: Number(h), total: kes(x.cents) })).sort((a, b) => a.hour - b.hour), days: [...D].map(([day, x]) => ({ day, total: kes(x.cents), sales: x.n })).sort((a, b) => a.day.localeCompare(b.day)),
      tenders: desc(T).map(([method, x]) => ({ method, amount: kes(x.cents) })), totals: { sales: sales.length, total: kes(total), discount: kes(sales.reduce((t, s) => t + s.discountCents, 0)), basket: sales.length ? kes(Math.round(total / sales.length)) : 0 }, capped: sales.length >= 4000,
    };
  }),
  "GET /erp/reports/stock": read("staff", async (ctx, r) => {
    E.need(r, "reports");
    const prod = names(await products(ctx, r.m._id)), old = nairobiDay(Date.now() - 30 * 864e5), valuation = [], held = new Map<string, { qty: number; last: string }>();
    for (const b of await E.branches(ctx, r.m._id)) {
      let value = 0, retail = 0, low = 0;
      for (const s of await ctx.db.query("ttErpStock").withIndex("by_merchantId_and_branchId", (q) => q.eq("merchantId", r.m._id).eq("branchId", b._id)).take(5000)) {
        const p = prod.get(s.productId); if (!p) continue;
        value += s.qty * s.avgCents; retail += s.qty * p.priceCents; if (p.reorderLevel > 0 && s.qty <= p.reorderLevel) low++;
        const h = held.get(p._id) ?? { qty: 0, last: "" }; held.set(p._id, { qty: h.qty + s.qty, last: h.last > (s.lastSold ?? "") ? h.last : s.lastSold ?? "" });
      }
      valuation.push({ branch: b.name, value: kes(Math.round(value)), retail: kes(Math.round(retail)), low });
    }
    const shrink = new Map<string, { qty: number; value: number }>();
    for (const kind of ["wastage", "adjust", "count"]) for (const x of await ctx.db.query("ttErpMovements").withIndex("by_merchantId_and_kind", (q) => q.eq("merchantId", r.m._id).eq("kind", kind).gt("_creationTime", Date.now() - 30 * 864e5)).take(1000))
      if (x.qty < 0) { const s = shrink.get(x.productId) ?? { qty: 0, value: 0 }; shrink.set(x.productId, { qty: s.qty - x.qty, value: s.value - x.qty * x.unitCents }); }
    return {
      valuation, slow: [...held].filter(([id, h]) => h.qty > 0 && h.last < old && prod.get(id)?.active).sort((a, b) => b[1].qty - a[1].qty).slice(0, 50).map(([id, h]) => ({ name: prod.get(id)!.name, qty: h.qty, last_sold: h.last || null })),
      shrink: [...shrink].sort((a, b) => b[1].value - a[1].value).slice(0, 30).map(([id, x]) => ({ name: prod.get(id)?.name ?? "", qty: x.qty, value: kes(Math.round(x.value)) })),
    };
  }),
  "GET /erp/reports/group": read("manage", async (ctx, r) => {
    const gid = r.m.groupId;
    if (!gid) throw fail(400, "This business is not in a group", "NO_GROUP");
    const p = period(r), out = [];
    for (const m of (await ctx.db.query("ttMerchants").withIndex("by_ownerId", (q) => q.eq("ownerId", r.m.ownerId)).take(100)).filter((x) => x.groupId === gid)) {
      if (m.ownerId !== r.userId && m._id !== r.m._id) continue; // only your own companies
      const s = await salesIn(ctx, m._id, p.from, p.to);
      out.push({ business_name: m.name, sales: s.length, total: kes(s.reduce((t, x) => t + x.totalCents, 0)) });
    }
    return { group: "Group", companies: out.sort((a, b) => b.total - a.total) };
  }),
  // ---------------- staff pay ----------------
  "GET /erp/employees": read("staff", async (ctx, r) => { E.need(r, "hr"); const bn = names(await E.branches(ctx, r.m._id)); return { items: (await employees(ctx, r.m._id)).map((e) => empRow(e, e.branchId ? bn.get(e.branchId)?.name ?? null : null)).sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name)) }; }),
  "POST /erp/employees": write("staff", async (ctx, r) => {
    E.need(r, "hr");
    const b = r.body(z.object({ id: ID.optional(), name: z.string().trim().min(2).max(100), phone: z.string().max(20), idNumber: z.string().max(20).optional(), kraPin: z.string().max(20).optional(), nssfNo: z.string().max(20).optional(), shifNo: z.string().max(20).optional(), jobTitle: z.string().max(60).optional(), branchId: ID.optional(), basicSalary: z.number().min(0).max(1e7), allowances: z.number().min(0).max(1e7).default(0), otherDeductions: z.number().min(0).max(1e7).default(0), payChannel: z.enum(["63902", "63903", "0"]).default("63902"), payAccount: z.string().max(20).optional(), startDate: DAY.optional(), active: z.boolean().default(true) }));
    const phone = phoneOf(b.phone), row = { name: b.name, phone, idNumber: b.idNumber, kraPin: b.kraPin, nssfNo: b.nssfNo, shifNo: b.shifNo, jobTitle: b.jobTitle, branchId: b.branchId ? (await E.branchOf(ctx, r.m, b.branchId))._id : undefined, basicCents: E.cents(b.basicSalary), allowancesCents: E.cents(b.allowances), deductionsCents: E.cents(b.otherDeductions), payChannel: b.payChannel, payAccount: b.payAccount ? phoneOf(b.payAccount) : phone, startDate: b.startDate, active: b.active };
    let id = b.id ? ctx.db.normalizeId("ttErpEmployees", b.id) : null;
    if (b.id) { if (!id || (await ctx.db.get("ttErpEmployees", id))?.merchantId !== r.m._id) throw fail(404, "Employee not found", "NOT_FOUND"); await ctx.db.patch("ttErpEmployees", id, row); }
    else id = await ctx.db.insert("ttErpEmployees", { merchantId: r.m._id, leaveDays: 21, ...row });
    return created({ employee: empRow((await ctx.db.get("ttErpEmployees", id!))!, null) });
  }),
  "GET /erp/payroll/preview": read("staff", async (_ctx, r) => {
    E.need(r, "hr");
    const p = E.payslip(E.cents(r.query(z.object({ gross: z.coerce.number().min(0).max(1e7) })).gross), E.settingsOf(r.m).payroll);
    return { gross: kes(p.gross), nssf: kes(p.nssf), shif: kes(p.shif), housing: kes(p.housing), paye: kes(p.paye), employerNssf: kes(p.nssf), employerHousing: kes(p.housing), net: kes(p.net) };
  }),
  "GET /erp/payruns": read("staff", async (ctx, r) => { E.need(r, "hr"); return { items: (await ctx.db.query("ttErpPayruns").withIndex("by_merchantId_and_period", (q) => q.eq("merchantId", r.m._id)).order("desc").take(60)).map(runRow) }; }),
  "POST /erp/payruns": write("staff", async (ctx, r) => {
    E.need(r, "hr");
    const { period: per } = r.body(z.object({ period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }));
    for (const p of await ctx.db.query("ttErpPayruns").withIndex("by_merchantId_and_period", (q) => q.eq("merchantId", r.m._id).eq("period", per)).take(5)) {
      if (p.status !== "draft") throw fail(400, "Payroll for this month is already approved", "APPROVED");
      for (const s of await ctx.db.query("ttErpPayslips").withIndex("by_payrunId", (q) => q.eq("payrunId", p._id)).take(1000)) await ctx.db.delete("ttErpPayslips", s._id);
      await ctx.db.delete("ttErpPayruns", p._id);
    }
    const staff = (await employees(ctx, r.m._id)).filter((e) => e.active), rates = E.settingsOf(r.m).payroll;
    if (!staff.length) throw fail(400, "Add your employees first", "NO_STAFF");
    const id = await ctx.db.insert("ttErpPayruns", { merchantId: r.m._id, period: per, status: "draft", totals: "{}", createdBy: r.userId }), t = { gross: 0, net: 0, paye: 0, nssf: 0, shif: 0, housing: 0, employerNssf: 0, employerHousing: 0, other: 0, count: staff.length };
    for (const e of staff) {
      const p = E.payslip(e.basicCents + e.allowancesCents, rates), other = Math.min(e.deductionsCents, Math.max(0, p.net)), net = p.net - other;
      await ctx.db.insert("ttErpPayslips", { payrunId: id, employeeId: e._id, grossCents: p.gross, nssfCents: p.nssf, shifCents: p.shif, housingCents: p.housing, payeCents: p.paye, otherCents: other, netCents: net, erNssfCents: p.nssf, erHousingCents: p.housing, payStatus: "unpaid" });
      t.gross += p.gross; t.net += net; t.paye += p.paye; t.nssf += p.nssf; t.shif += p.shif; t.housing += p.housing; t.employerNssf += p.nssf; t.employerHousing += p.housing; t.other += other;
    }
    await ctx.db.patch("ttErpPayruns", id, { totals: JSON.stringify(t) });
    return created({ payrun: runRow((await ctx.db.get("ttErpPayruns", id))!) });
  }),
  "GET /erp/payruns/:id": read("staff", async (ctx, r) => {
    E.need(r, "hr");
    const p = await runOf(ctx, r.m._id, r.params.id), slips = [];
    for (const s of await ctx.db.query("ttErpPayslips").withIndex("by_payrunId", (q) => q.eq("payrunId", p._id)).take(1000)) { const e = await ctx.db.get("ttErpEmployees", s.employeeId); slips.push({ id: s._id, name: e?.name ?? "", kra_pin: e?.kraPin ?? null, job_title: e?.jobTitle ?? null, gross: kes(s.grossCents), nssf: kes(s.nssfCents), shif: kes(s.shifCents), housing: kes(s.housingCents), paye: kes(s.payeCents), other: kes(s.otherCents), net: kes(s.netCents), employer_nssf: kes(s.erNssfCents), employer_housing: kes(s.erHousingCents), pay_status: s.payStatus }); }
    return { payrun: runRow(p), slips: slips.sort((a, b) => a.name.localeCompare(b.name)) };
  }),
  "GET /erp/leave": read("staff", async (ctx, r) => {
    E.need(r, "hr");
    const en = names(await employees(ctx, r.m._id));
    return { items: (await ctx.db.query("ttErpLeave").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(200)).map((l) => ({ id: l._id, employee_id: l.employeeId, name: en.get(l.employeeId)?.name ?? "", kind: l.kind, from_date: l.from, to_date: l.to, days: l.days, status: l.status, created_at: iso(l) })) };
  }),
  "POST /erp/leave": write("staff", async (ctx, r) => {
    E.need(r, "hr");
    const b = r.body(z.object({ employeeId: ID, kind: z.enum(["annual", "sick", "maternity", "paternity", "unpaid", "compassionate"]), from: DAY, to: DAY })), id = ctx.db.normalizeId("ttErpEmployees", b.employeeId), days = Math.round((Date.parse(b.to) - Date.parse(b.from)) / 864e5) + 1;
    if (!id || (await ctx.db.get("ttErpEmployees", id))?.merchantId !== r.m._id) throw fail(404, "Employee not found", "NOT_FOUND");
    if (!(days >= 1 && days <= 400)) throw fail(400, "The last day must be after the first day", "BAD_DATES");
    return created({ leave: { id: await ctx.db.insert("ttErpLeave", { merchantId: r.m._id, employeeId: id, kind: b.kind, from: b.from, to: b.to, days, status: "pending" }), days } });
  }),
  "POST /erp/leave/:id/:decision": write("staff", async (ctx, r) => {
    E.need(r, "hr");
    const d = r.params.decision, id = ctx.db.normalizeId("ttErpLeave", r.params.id), l = id ? await ctx.db.get("ttErpLeave", id) : null;
    if (!["approved", "rejected"].includes(d) || !l || l.merchantId !== r.m._id || l.status !== "pending") throw fail(404, "Leave request not found", "NOT_FOUND");
    await ctx.db.patch("ttErpLeave", l._id, { status: d, decidedBy: r.userId });
    const e = await ctx.db.get("ttErpEmployees", l.employeeId);
    if (e && d === "approved" && l.kind === "annual") await ctx.db.patch("ttErpEmployees", e._id, { leaveDays: e.leaveDays - l.days });
    return OK;
  }),
  // ---------------- online orders ----------------
  "GET /erp/orders": read("staff", async (ctx, r) => {
    E.need(r, "any");
    const bn = names(await E.branches(ctx, r.m._id));
    return { items: (await ctx.db.query("ttErpOrders").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id).gt("_creationTime", Date.now() - 7 * 864e5)).order("desc").take(300)).map((o) => ({ id: o._id, order_no: o.orderNo, status: o.status, name: o.name, phone: o.phone, fulfilment: o.fulfilment, address: o.address ?? null, total: kes(o.totalCents), delivery_fee: kes(o.deliveryCents), branch: bn.get(o.branchId)?.name ?? "", created_at: iso(o), lines: o.items.map((i) => ({ name: i.name, qty: i.qty, total: kes(Math.round(i.unitCents * i.qty)) })) })) };
  }),
  "POST /erp/orders/:id/status": write("staff", async (ctx, r) => {
    E.need(r, "pos");
    const { status } = r.body(z.object({ status: z.enum(["picking", "ready", "out_for_delivery", "completed", "cancelled"]) })), id = ctx.db.normalizeId("ttErpOrders", r.params.id), o = id ? await ctx.db.get("ttErpOrders", id) : null;
    if (!o || o.merchantId !== r.m._id || ["completed", "cancelled"].includes(o.status)) throw fail(404, "Order not found", "NOT_FOUND");
    if (o.status === "awaiting_payment" && status !== "cancelled") throw fail(400, "This order is not paid yet", "NOT_PAID");
    if (status === "cancelled" && o.status !== "awaiting_payment") throw fail(400, "This order is paid. Refund it from Sales (Return), then mark it completed.", "ALREADY_PAID");
    await ctx.db.patch("ttErpOrders", o._id, { status });
    const track = o.token ? ` Track: ${r.appUrl}/s/${r.m.slug}/o/${o.orderNo}?k=${o.token}` : "";
    if (status === "ready") await queueWhatsApp(ctx, o.phone, `${r.m.name}: order ${o.orderNo} is ready${o.fulfilment === "pickup" ? " for pickup" : ""}.`);
    if (status === "out_for_delivery") await queueWhatsApp(ctx, o.phone, `${r.m.name}: order ${o.orderNo} is on the way.${track}`);
    return OK;
  }),
};
function profit(tb: Awaited<ReturnType<typeof E.trialBalance>>) {
  const income = tb.filter((a) => a.type === "income").map((a) => ({ ...a, amount: kes(a.credit - a.debit) })), expenses = tb.filter((a) => a.type === "expense").map((a) => ({ ...a, amount: kes(a.debit - a.credit) }));
  const ti = tb.reduce((t, a) => t + (a.type === "income" ? a.credit - a.debit : 0), 0), te = tb.reduce((t, a) => t + (a.type === "expense" ? a.debit - a.credit : 0), 0);
  return { income, expenses, totalIncome: kes(ti), totalExpenses: kes(te), profit: kes(ti - te) };
}
export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** One spreadsheet row of products at a time, so one bad row does not stop the others. */
export const importRow = internalMutation({
  args: { ask: v.object(askArgs) },
  handler: async (ctx, a): Promise<null> => {
    const one: Handlers = { row: write("staff", async (c, r) => { E.need(r, "catalog"); await saveProduct(c, r, r.body(productShape)); return OK; }) };
    await runWrite(one, ctx, { ...a.ask, key: "row" });
    return null;
  },
});