/** Shop engine: prices and promotions, stock ledger, till sales, double-entry books, Kenyan payroll. Rules from server/src/services/erp.js. */
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, jsonOr, nairobiDay } from "../kit";
import { nowIso, randomCode, randomToken } from "../lib";
import type { Ask } from "../core/area";
import { COMMON_ROLES, rolesFor } from "../business/catalog";

type Mid = Id<"ttMerchants">;
export type Sale = Doc<"ttErpSales">;
export type Line = Sale["lines"][number];
export const cents = (kes: number) => Math.round(kes * 100);

// ---------------- who may do what ----------------
const ERP_ROLES = ["admin", "supervisor", "cashier", "storekeeper", "buyer", "accountant", "hr"];
export function erpRole(r: Ask, category: string) {
  if (r.viewOnly) return "viewer";
  if (r.manager) return "admin";
  const k = r.staffRole ?? "cashier";
  return ERP_ROLES.includes(k) ? k : ([...COMMON_ROLES, ...rolesFor(category)].find((x) => x.key === k)?.erp ?? "cashier");
}
const AREAS: Record<string, string[]> = {
  pos: ["admin", "supervisor", "cashier"], supervise: ["admin", "supervisor"], stock: ["admin", "storekeeper", "supervisor"], buy: ["admin", "buyer", "storekeeper"], books: ["admin", "accountant"], hr: ["admin", "hr"],
  catalog: ["admin", "storekeeper", "buyer"], reports: ["admin", "accountant", "supervisor"], admin: ["admin"], any: ERP_ROLES,
};
const READS = ["reports", "books", "any", "buy", "stock"];
/** Batch 7 permission preview reads these same lists, so the preview always matches what the server allows. */
export const ERP_AREAS: Readonly<Record<string, readonly string[]>> = AREAS;
export const ERP_ROLE_KEYS: readonly string[] = ERP_ROLES;
export function need(r: Ask, area: string): string {
  const role = erpRole(r, r.m.bizCategory ?? "retail");
  if (role === "viewer" && READS.includes(area)) return role;
  if (!AREAS[area].includes(role)) throw fail(403, `Your role (${role}) can't do this`, "FORBIDDEN");
  return role;
}
export type ErpSettings = {
  receiptHeader?: string; receiptFooter?: string; pointsPer100?: number; pointValue?: number; deliveryFee?: number; onlineStore?: boolean; singleApprover?: boolean; payroll?: Partial<typeof PAYROLL>;
  limits?: Record<string, { maxDiscountPercent: number; canVoid: boolean; maxRefund: number }>;
};
export const settingsOf = (m: Doc<"ttMerchants">) => jsonOr<ErpSettings>(m.erpSettings, {});

// ---------------- numbers and branches ----------------
export async function nextNo(ctx: MutationCtx, merchantId: Mid, prefix: string) {
  const c = await ctx.db.query("ttErpCounters").withIndex("by_merchantId_and_prefix", (q) => q.eq("merchantId", merchantId).eq("prefix", prefix)).first();
  const n = (c?.n ?? 0) + 1;
  if (c) await ctx.db.patch("ttErpCounters", c._id, { n });
  else await ctx.db.insert("ttErpCounters", { merchantId, prefix, n });
  return `${prefix}${nairobiDay().slice(2, 4)}${String(n).padStart(6, "0")}`;
}
export const branches = (ctx: QueryCtx, m: Mid) => ctx.db.query("ttErpBranches").withIndex("by_merchantId", (q) => q.eq("merchantId", m)).take(100);
export async function mainBranch(ctx: MutationCtx, m: Doc<"ttMerchants">) {
  const b = (await branches(ctx, m._id))[0];
  if (b) return b;
  const id = await ctx.db.insert("ttErpBranches", { merchantId: m._id, name: "Main branch", location: m.location });
  return (await ctx.db.get("ttErpBranches", id))!;
}
export async function branchOf(ctx: MutationCtx, m: Doc<"ttMerchants">, id?: string | null) {
  if (!id) return mainBranch(ctx, m);
  const b = (await branches(ctx, m._id)).find((x) => x._id === id);
  if (!b) throw fail(404, "Branch not found", "NOT_FOUND");
  return b;
}
export async function productOf(ctx: QueryCtx, m: Mid, id: string) {
  const pid = ctx.db.normalizeId("ttErpProducts", id);
  const p = pid ? await ctx.db.get("ttErpProducts", pid) : null;
  if (!p || p.merchantId !== m) throw fail(404, "Product not found", "NOT_FOUND");
  return p;
}
export async function productByCode(ctx: QueryCtx, m: Mid, code: string) {
  const b = await ctx.db.query("ttErpBarcodes").withIndex("by_merchantId_and_barcode", (q) => q.eq("merchantId", m).eq("barcode", code)).first();
  const p = b ? await ctx.db.get("ttErpProducts", b.productId) : await ctx.db.query("ttErpProducts").withIndex("by_merchantId_and_sku", (q) => q.eq("merchantId", m).eq("sku", code.toUpperCase())).first();
  return p?.active ? p : null;
}

// ---------------- books ----------------
/** code, name, type, short key used by the code */
export const ACCOUNTS: Array<[string, string, string, string]> = [
  ["1000", "Cash in tills", "asset", "cash"], ["1010", "Jamii Wallet", "asset", "wallet"], ["1020", "Card / other receipts", "asset", "card"], ["1100", "Customers owe us (debtors)", "asset", "debtors"], ["1200", "Stock (inventory)", "asset", "inventory"],
  ["1300", "VAT paid on purchases", "asset", "vat_input"], ["1500", "Equipment & furniture", "asset", "fixed_assets"], ["2000", "We owe suppliers (creditors)", "liability", "creditors"], ["2100", "VAT payable", "liability", "vat"], ["2150", "Catering levy payable", "liability", "levy"],
  ["2160", "Staff tips payable", "liability", "tips"], ["2200", "PAYE payable", "liability", "paye"], ["2210", "NSSF payable", "liability", "nssf"], ["2220", "SHIF payable", "liability", "shif"], ["2230", "Housing levy payable", "liability", "housing"],
  ["2300", "Net wages payable", "liability", "wages"], ["2400", "Customer deposits & vouchers", "liability", "deposits"], ["3000", "Owner's equity", "equity", "equity"], ["3100", "Retained earnings", "equity", "retained"], ["4000", "Sales", "income", "sales"],
  ["4100", "Other income", "income", "other_income"], ["5000", "Cost of goods sold", "expense", "cogs"], ["5100", "Stock losses & wastage", "expense", "shrinkage"], ["6000", "Salaries", "expense", "salaries"], ["6010", "Employer NSSF", "expense", "er_nssf"],
  ["6020", "Employer housing levy", "expense", "er_housing"], ["6100", "Rent", "expense", "rent"], ["6200", "Electricity & water", "expense", "utilities"], ["6300", "Transport & fuel", "expense", "transport"], ["6400", "Jamii & bank fees", "expense", "fees"],
  ["6500", "Depreciation", "expense", "depreciation"], ["6900", "Other expenses", "expense", "other_expense"],
];
const CODE = Object.fromEntries(ACCOUNTS.map(([code, , , key]) => [key, code]));
export async function accounts(ctx: QueryCtx, m: Mid) {
  const own = await ctx.db.query("ttErpAccounts").withIndex("by_merchantId_and_code", (q) => q.eq("merchantId", m)).take(300);
  return [...ACCOUNTS.map(([code, name, type, key]) => ({ id: code, code, name, type, system_key: key as string | null })), ...own.map((a) => ({ id: a.code, code: a.code, name: a.name, type: a.type, system_key: null }))].sort((a, b) => a.code.localeCompare(b.code));
}
export type JLine = { key?: string; code?: string; debit?: number; credit?: number };
/** Write one balanced entry (cents). A negative debit becomes a credit. Throws when it does not balance, so nothing half-done is saved. */
export async function post(ctx: MutationCtx, merchantId: Mid, e: { memo: string; lines: JLine[]; source?: string; sourceId?: string; userId?: Id<"ttUsers">; day?: string }) {
  const by = new Map<string, number>();
  for (const l of e.lines) {
    const code = l.code ?? CODE[l.key ?? ""];
    if (!code) throw new Error(`No account for ${l.key}`);
    by.set(code, (by.get(code) ?? 0) + Math.round(l.debit ?? 0) - Math.round(l.credit ?? 0));
  }
  const lines = [...by].filter(([, n]) => n !== 0).map(([code, n]) => ({ code, debit: Math.max(0, n), credit: Math.max(0, -n) }));
  const gap = lines.reduce((t, l) => t + l.debit - l.credit, 0);
  if (gap !== 0) throw fail(400, `This entry does not balance (difference ${Math.abs(gap) / 100})`, "UNBALANCED");
  if (!lines.length) return null;
  const day = e.day ?? nairobiDay();
  const id = await ctx.db.insert("ttErpJournal", { merchantId, day, memo: e.memo, source: e.source, sourceId: e.sourceId, createdBy: e.userId, lines });
  for (const period of [day, day.slice(0, 7)])
    for (const l of lines) {
      const b = await ctx.db.query("ttErpBalances").withIndex("by_merchantId_and_period_and_code", (q) => q.eq("merchantId", merchantId).eq("period", period).eq("code", l.code)).first();
      if (b) await ctx.db.patch("ttErpBalances", b._id, { debit: b.debit + l.debit, credit: b.credit + l.credit });
      else await ctx.db.insert("ttErpBalances", { merchantId, period, code: l.code, debit: l.debit, credit: l.credit });
    }
  return id;
}
const monthAfter = (m: string) => { const [y, n] = m.split("-").map(Number); return new Date(Date.UTC(y, n, 1)).toISOString().slice(0, 7); };
/** Totals per account between two days: whole months from the month rows, the rest day by day. */
export async function trialBalance(ctx: QueryCtx, m: Mid, from: string, to: string) {
  const sum = new Map<string, { debit: number; credit: number }>();
  const add = async (lo: string, hi: string, len: number) => {
    if (lo > hi) return;
    for (const b of await ctx.db.query("ttErpBalances").withIndex("by_merchantId_and_period_and_code", (q) => q.eq("merchantId", m).gte("period", lo).lte("period", hi)).take(15000)) {
      if (b.period.length !== len) continue;
      const s = sum.get(b.code) ?? { debit: 0, credit: 0 };
      sum.set(b.code, { debit: s.debit + b.debit, credit: s.credit + b.credit });
    }
  };
  const first = from.endsWith("-01") ? from.slice(0, 7) : monthAfter(from.slice(0, 7));
  const end = monthAfter(to.slice(0, 7)); // the last, possibly partial, month is read day by day
  const lastFull = to >= new Date(Date.parse(`${end}-01T00:00:00Z`) - 864e5).toISOString().slice(0, 10) ? to.slice(0, 7) : new Date(Date.parse(`${to.slice(0, 7)}-01T00:00:00Z`) - 864e5).toISOString().slice(0, 7);
  if (first > lastFull) await add(from, to, 10);
  else {
    await add(from, `${first}-00`, 10);
    for (let y = first.slice(0, 4); y <= lastFull.slice(0, 4); y = String(Number(y) + 1).padStart(4, "0")) {
      if (y < "2020") { y = "2019"; continue; } // nothing was recorded before Jamii
      const lo = y === first.slice(0, 4) ? first : `${y}-01`, hi = y === lastFull.slice(0, 4) ? lastFull : `${y}-12`;
      for (let mo = lo; mo <= hi; mo = monthAfter(mo)) await add(mo, mo, 7);
    }
    await add(`${lastFull}-99`, to, 10);
  }
  return (await accounts(ctx, m)).map((a) => ({ ...a, debit: sum.get(a.code)?.debit ?? 0, credit: sum.get(a.code)?.credit ?? 0 }));
}

// ---------------- prices and promotions ----------------
export type BasketItem = { productId: string; qty: number; priceCents?: number };
export async function priceBasket(ctx: QueryCtx, m: Mid, items: BasketItem[]) {
  const now = nowIso();
  const promos = (await ctx.db.query("ttErpPromotions").withIndex("by_merchantId", (q) => q.eq("merchantId", m)).take(500)).filter((p) => p.active && (!p.startsAt || p.startsAt <= now) && (!p.endsAt || p.endsAt > now));
  const lines: Line[] = [];
  for (const it of items) {
    const p = await productOf(ctx, m, it.productId);
    if (!p.active) throw fail(400, `${p.name} is not sold any more`, "UNAVAILABLE");
    const unit = it.priceCents ?? p.priceCents, gross = Math.round(unit * it.qty);
    let best = 0, promo: string | undefined;
    for (const x of promos.filter((y) => y.productId === p._id || (!!y.categoryId && y.categoryId === p.categoryId))) {
      const buy = x.buyQty ?? 0, get = x.getQty ?? 0, val = x.value ?? 0;
      let d = 0;
      if (x.kind === "percent") d = (gross * val) / 100;
      if (x.kind === "fixed_price") d = gross - cents(val) * it.qty;
      if (x.kind === "multibuy" && buy > 0) d = Math.floor(it.qty / buy) * (buy * unit - cents(val));
      if (x.kind === "bogo" && buy > 0 && get > 0) d = Math.floor(it.qty / (buy + get)) * get * unit;
      if (d > best) { best = d; promo = x.name; }
    }
    const discountCents = Math.min(gross, Math.round(best)), totalCents = gross - discountCents;
    lines.push({ id: lines.length + 1, productId: p._id, name: p.name, qty: it.qty, unitCents: unit, discountCents, vatRate: p.vatRate, totalCents, vatCents: Math.round(totalCents - totalCents / (1 + p.vatRate / 100)), promo, costCents: 0, returnedQty: 0 });
  }
  const sum = (f: (l: Line) => number) => lines.reduce((t, l) => t + f(l), 0);
  return { lines, subtotalCents: sum((l) => l.totalCents + l.discountCents), discountCents: sum((l) => l.discountCents), totalCents: sum((l) => l.totalCents), vatCents: sum((l) => l.vatCents) };
}

// ---------------- stock ----------------
/**
 * Stock just fell to (or below) the reorder level: the owner, managers and storekeepers get one notice.
 * Only when it crosses the line, so a busy till does not send one per sale; a delivery that lifts it above resets it.
 */
async function lowStockAlert(ctx: MutationCtx, merchantId: Mid, productId: Id<"ttErpProducts">, branchId: Id<"ttErpBranches">, before: number, after: number) {
  const p = await ctx.db.get("ttErpProducts", productId);
  if (!p || !p.active || p.reorderLevel <= 0 || !(before > p.reorderLevel && after <= p.reorderLevel)) return;
  const m = await ctx.db.get("ttMerchants", merchantId), branch = await ctx.db.get("ttErpBranches", branchId);
  const to = new Set<Id<"ttUsers">>(m ? [m.ownerId] : []);
  for (const x of await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", merchantId)).take(200))
    if (x.status === "active" && (["owner", "manager"].includes(x.role) || ["storekeeper", "buyer", "supervisor"].includes(x.staffRole ?? ""))) to.add(x.userId);
  const left = Math.max(0, Math.round(after * 1000) / 1000);
  for (const userId of to) await ctx.db.insert("ttNotices", { userId, title: `Low stock: ${p.name}`.slice(0, 140), body: `${left} ${p.unit} left${branch ? ` at ${branch.name}` : ""} (reorder level ${p.reorderLevel}). Reorder ${p.reorderQty || "more"}.`, link: "/erp/stock" });
}

export async function moveStock(ctx: MutationCtx, a: { merchantId: Mid; productId: Id<"ttErpProducts">; branchId: Id<"ttErpBranches">; qty: number; kind: string; unitCents?: number; ref?: string; note?: string; userId?: Id<"ttUsers"> }) {
  const s = await ctx.db.query("ttErpStock").withIndex("by_productId_and_branchId", (q) => q.eq("productId", a.productId).eq("branchId", a.branchId)).first();
  let avg = s?.avgCents ?? (await ctx.db.get("ttErpProducts", a.productId))?.costCents ?? 0;
  if (a.qty > 0 && a.unitCents !== undefined && ["receive", "transfer_in"].includes(a.kind)) {
    const old = Math.max(0, s?.qty ?? 0);
    avg = (old * avg + a.qty * a.unitCents) / (old + a.qty);
  }
  const qty = Math.round(((s?.qty ?? 0) + a.qty) * 1000) / 1000;
  const sold = ["sale", "online"].includes(a.kind) ? { lastSold: nairobiDay() } : {};
  if (s) await ctx.db.patch("ttErpStock", s._id, { qty, avgCents: avg, ...sold });
  else await ctx.db.insert("ttErpStock", { merchantId: a.merchantId, productId: a.productId, branchId: a.branchId, qty, avgCents: avg, ...sold });
  await ctx.db.insert("ttErpMovements", { merchantId: a.merchantId, productId: a.productId, branchId: a.branchId, kind: a.kind, qty: a.qty, unitCents: a.unitCents ?? avg, ref: a.ref, note: a.note, userId: a.userId });
  if (a.qty < 0) {
    // sell the batch that expires first
    let left = -a.qty;
    for (const b of await ctx.db.query("ttErpBatches").withIndex("by_productId_and_expiry", (q) => q.eq("productId", a.productId)).take(50)) {
      if (left <= 0) break;
      if (b.branchId !== a.branchId || b.qty <= 0) continue;
      const take = Math.min(b.qty, left);
      left -= take;
      if (b.qty - take <= 0) await ctx.db.delete("ttErpBatches", b._id);
      else await ctx.db.patch("ttErpBatches", b._id, { qty: b.qty - take });
    }
    await lowStockAlert(ctx, a.merchantId, a.productId, a.branchId, (s?.qty ?? 0), qty);
  }
  return { avg, qty };
}

// ---------------- sales ----------------
export const tendersOf = (ctx: QueryCtx, saleId: Id<"ttErpSales">) => ctx.db.query("ttErpTenders").withIndex("by_saleId", (q) => q.eq("saleId", saleId)).take(100);
const TENDER: Record<string, string> = { cash: "cash", jamii_qr: "wallet", mpesa_prompt: "wallet", wallet: "wallet", card: "card", credit: "debtors", voucher: "deposits", points: "other_expense" };
export async function newSale(ctx: MutationCtx, a: { merchantId: Mid; branchId: Id<"ttErpBranches">; shiftId?: Id<"ttErpShifts">; cashierId?: Id<"ttUsers">; channel?: string; items?: BasketItem[]; offlineId?: string; prefix?: string; customerId?: Id<"ttErpCustomers"> }) {
  const b = await priceBasket(ctx, a.merchantId, a.items ?? []);
  const id = await ctx.db.insert("ttErpSales", {
    merchantId: a.merchantId, branchId: a.branchId, shiftId: a.shiftId, receiptNo: await nextNo(ctx, a.merchantId, a.prefix ?? "R"), cashierId: a.cashierId, channel: a.channel ?? "pos", status: "open", ...b, paidCents: 0, changeCents: 0, pointsEarned: 0,
    offlineId: a.offlineId, customerId: a.customerId, token: randomToken(12),
  });
  return (await ctx.db.get("ttErpSales", id))!;
}
/** Finish the sale when the money covers it: stock out, books, points. */
export async function maybeComplete(ctx: MutationCtx, saleId: Id<"ttErpSales">) {
  const s = await ctx.db.get("ttErpSales", saleId);
  if (!s || !["open", "parked", "awaiting_payment"].includes(s.status)) return s;
  const all = await tendersOf(ctx, s._id), done = all.filter((t) => t.status === "done");
  const paidCents = done.reduce((t, x) => t + x.cents, 0);
  if (paidCents < s.totalCents || s.totalCents <= 0) {
    await ctx.db.patch("ttErpSales", s._id, { paidCents, status: all.some((t) => t.status === "pending") || paidCents > 0 ? "awaiting_payment" : "open" });
    return ctx.db.get("ttErpSales", s._id);
  }
  const m = await ctx.db.get("ttMerchants", s.merchantId);
  const changeCents = paidCents - s.totalCents;
  const lines: Line[] = [];
  let cogs = 0;
  for (const l of s.lines) {
    const mv = await moveStock(ctx, { merchantId: s.merchantId, productId: l.productId, branchId: s.branchId, qty: -l.qty, kind: s.channel === "online" ? "online" : "sale", ref: s.receiptNo, userId: s.cashierId });
    lines.push({ ...l, costCents: mv.avg });
    cogs += Math.round(mv.avg * l.qty);
  }
  const c = s.customerId ? await ctx.db.get("ttErpCustomers", s.customerId) : null;
  const pointsEarned = c ? Math.floor((s.totalCents / 10000) * ((m && settingsOf(m).pointsPer100) ?? 1)) : 0;
  if (c) await ctx.db.patch("ttErpCustomers", c._id, { points: c.points + pointsEarned, balanceCents: c.balanceCents + done.filter((t) => t.method === "credit").reduce((t, x) => t + x.cents, 0) });
  await ctx.db.patch("ttErpSales", s._id, { status: "paid", lines, paidCents, changeCents, pointsEarned, completedAt: nowIso(), day: nairobiDay() });
  await post(ctx, s.merchantId, {
    memo: `Sale ${s.receiptNo}`, source: "sale", sourceId: s._id, userId: s.cashierId,
    lines: [...done.map((t) => ({ key: TENDER[t.method] ?? "cash", debit: t.cents })), { key: "cash", credit: changeCents }, { key: "sales", credit: s.totalCents - s.vatCents }, { key: "vat", credit: s.vatCents }, { key: "cogs", debit: cogs }, { key: "inventory", credit: cogs }],
  });
  if (s.orderId) await ctx.db.patch("ttErpOrders", s.orderId, { status: "paid" });
  return ctx.db.get("ttErpSales", s._id);
}
export async function addTender(ctx: MutationCtx, s: Sale, t: { method: string; cents: number; ref?: string; pending?: boolean }) {
  const id = await ctx.db.insert("ttErpTenders", { merchantId: s.merchantId, saleId: s._id, method: t.method, cents: t.cents, ref: t.ref, status: t.pending ? "pending" : "done" });
  await maybeComplete(ctx, s._id);
  return id;
}
export const dueOf = async (ctx: QueryCtx, s: Sale) => Math.max(0, s.totalCents - (await tendersOf(ctx, s._id)).filter((t) => ["done", "pending"].includes(t.status)).reduce((t, x) => t + x.cents, 0));

// ---------------- payroll: Kenya, rates as in v18 (2026). Every rate can be changed in the shop's ERP settings. ----------------
export const PAYROLL = { bands: [[24000, 0.1], [8333, 0.25], [467667, 0.3], [300000, 0.325], [1e12, 0.35]] as Array<[number, number]>, personalRelief: 2400, shifRate: 0.0275, shifMin: 300, housingRate: 0.015, nssf: { rate: 0.06, uel: 108000 } };
export function payslip(grossCents: number, own: Partial<typeof PAYROLL> = {}) {
  const R = { ...PAYROLL, ...own, nssf: { ...PAYROLL.nssf, ...own.nssf } };
  const gross = grossCents / 100;
  if (gross <= 0) return { gross: 0, nssf: 0, shif: 0, housing: 0, paye: 0, net: 0 };
  const nssf = cents(Math.min(gross, R.nssf.uel) * R.nssf.rate), shif = cents(Math.max(R.shifMin, gross * R.shifRate)), housing = cents(gross * R.housingRate);
  let left = Math.max(0, (grossCents - nssf - shif - housing) / 100), tax = 0;
  for (const [width, rate] of R.bands) { const part = Math.min(left, width); tax += part * rate; left -= part; if (left <= 0) break; }
  const paye = cents(Math.max(0, tax - R.personalRelief));
  return { gross: grossCents, nssf, shif, housing, paye, net: grossCents - nssf - shif - housing - paye };
}
export const code = (p: string) => p + randomCode(6);