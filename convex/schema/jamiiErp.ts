import { defineTable } from "convex/server";
import { v } from "convex/values";

const M = v.id("ttMerchants");
const S = v.string();
const N = v.number();
const O = v.optional;
export const saleLine = v.object({
  id: N, productId: v.id("ttErpProducts"), name: S, qty: N, unitCents: N, discountCents: N, vatRate: N, totalCents: N, vatCents: N, promo: O(S), costCents: N, returnedQty: N,
});
/** Jamii "erp" tables: shop, stock, till, buying, books, staff pay. Money is whole cents; average costs may have decimals. */
export const jamiiErpTables = {
  ttErpBranches: defineTable({ merchantId: M, name: S, location: O(S) }).index("by_merchantId", ["merchantId"]),
  ttErpCounters: defineTable({ merchantId: M, prefix: S, n: N }).index("by_merchantId_and_prefix", ["merchantId", "prefix"]),
  ttErpCategories: defineTable({ merchantId: M, name: S }).index("by_merchantId_and_name", ["merchantId", "name"]),
  ttErpProducts: defineTable({
    merchantId: M, sku: S, name: S, categoryId: O(v.id("ttErpCategories")), unit: S, soldByWeight: v.boolean(), costCents: N, priceCents: N, vatRate: N, reorderLevel: N, reorderQty: N,
    trackExpiry: v.boolean(), online: v.boolean(), active: v.boolean(), supplierId: O(v.id("ttErpSuppliers")), barcodes: v.array(S), hasImage: O(v.boolean()),
    packOf: O(v.id("ttErpProducts")), packSize: O(N), scalePlu: O(S), consignment: O(v.boolean()), oldPriceCents: O(N), // set until the new shelf label is printed
  })
    .index("by_merchantId_and_sku", ["merchantId", "sku"])
    .index("by_merchantId_and_name", ["merchantId", "name"]),
  ttErpImages: defineTable({ productId: v.id("ttErpProducts"), data: S }).index("by_productId", ["productId"]),
  ttErpBarcodes: defineTable({ merchantId: M, barcode: S, productId: v.id("ttErpProducts") }).index("by_merchantId_and_barcode", ["merchantId", "barcode"]),
  ttErpStock: defineTable({ merchantId: M, productId: v.id("ttErpProducts"), branchId: v.id("ttErpBranches"), qty: N, avgCents: N, lastSold: O(S) })
    .index("by_productId_and_branchId", ["productId", "branchId"])
    .index("by_merchantId_and_branchId", ["merchantId", "branchId"]),
  ttErpMovements: defineTable({ merchantId: M, productId: v.id("ttErpProducts"), branchId: v.id("ttErpBranches"), kind: S, qty: N, unitCents: N, ref: O(S), note: O(S), userId: O(v.id("ttUsers")) })
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_merchantId", ["merchantId"])
    .index("by_productId", ["productId"])
    .index("by_merchantId_and_kind", ["merchantId", "kind"]),
  ttErpBatches: defineTable({ merchantId: M, productId: v.id("ttErpProducts"), branchId: v.id("ttErpBranches"), batchNo: O(S), expiry: O(S), qty: N })
    .index("by_merchantId_and_expiry", ["merchantId", "expiry"])
    .index("by_productId_and_expiry", ["productId", "expiry"]),
  ttErpPromotions: defineTable({
    merchantId: M, name: S, kind: S, productId: O(v.id("ttErpProducts")), categoryId: O(v.id("ttErpCategories")), value: O(N), buyQty: O(N), getQty: O(N), startsAt: O(S), endsAt: O(S), active: v.boolean(),
  }).index("by_merchantId", ["merchantId"]),
  ttErpCustomers: defineTable({ merchantId: M, name: S, phone: O(S), userId: O(v.id("ttUsers")), kraPin: O(S), creditLimitCents: N, balanceCents: N, points: N, priceListId: O(S) })
    .index("by_merchantId_and_phone", ["merchantId", "phone"]),
  ttErpTills: defineTable({ merchantId: M, branchId: v.id("ttErpBranches"), name: S, collectionId: v.id("ttCollections"), openShiftId: O(v.id("ttErpShifts")) }).index("by_merchantId", ["merchantId"]),
  ttErpShifts: defineTable({ merchantId: M, tillId: v.id("ttErpTills"), cashierId: v.id("ttUsers"), openingCents: N, closedAt: O(S), countedCents: O(N), refundCents: O(N), report: O(S) })
    .index("by_cashierId_and_closedAt", ["cashierId", "closedAt"]),
  ttErpSales: defineTable({
    merchantId: M, branchId: v.id("ttErpBranches"), shiftId: O(v.id("ttErpShifts")), receiptNo: S, cashierId: O(v.id("ttUsers")), customerId: O(v.id("ttErpCustomers")), channel: S, // pos | online
    status: S, // open | parked | awaiting_payment | paid | partly_returned | returned | void
    lines: v.array(saleLine), subtotalCents: N, discountCents: N, vatCents: N, totalCents: N, paidCents: N, changeCents: N, pointsEarned: N, note: O(S), day: O(S), completedAt: O(S), offlineId: O(S), token: S, orderId: O(v.id("ttErpOrders")),
  })
    .index("by_merchantId_and_status", ["merchantId", "status"])
    .index("by_merchantId_and_day", ["merchantId", "day"])
    .index("by_merchantId_and_offlineId", ["merchantId", "offlineId"])
    .index("by_shiftId", ["shiftId"]),
  ttErpTenders: defineTable({ merchantId: M, saleId: v.id("ttErpSales"), method: S, cents: N, status: S, paymentId: O(v.id("ttPayments")), ref: O(S) }).index("by_saleId", ["saleId"]),
  ttErpSuppliers: defineTable({ merchantId: M, name: S, phone: O(S), kraPin: O(S), termsDays: N, payTo: S, channel: S, account: S, jamiiId: O(M), portalToken: O(S) })
    .index("by_merchantId", ["merchantId"])
    .index("by_portalToken", ["portalToken"]),
  ttErpPurchases: defineTable({
    merchantId: M, branchId: v.id("ttErpBranches"), supplierId: v.id("ttErpSuppliers"), poNo: S, status: S, // draft | sent | partly_received | received
    lines: v.array(v.object({ productId: v.id("ttErpProducts"), name: S, sku: S, qty: N, unitCents: N, gotQty: N })), totalCents: N, expectedOn: O(S), createdBy: v.id("ttUsers"), approvedBy: O(v.id("ttUsers")),
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_supplierId", ["supplierId"]),
  ttErpSupplierBills: defineTable({ merchantId: M, supplierId: v.id("ttErpSuppliers"), grnNo: O(S), billNo: O(S), cents: N, paidCents: N, dueDate: O(S) })
    .index("by_merchantId", ["merchantId"])
    .index("by_supplierId", ["supplierId"]),
  /** Accounts the business added. The standard ones are in erp/engine.ts. An account is known by its code. */
  ttErpAccounts: defineTable({ merchantId: M, code: S, name: S, type: S }).index("by_merchantId_and_code", ["merchantId", "code"]),
  ttErpJournal: defineTable({
    merchantId: M, day: S, memo: S, source: O(S), sourceId: O(S), createdBy: O(v.id("ttUsers")), lines: v.array(v.object({ code: S, debit: N, credit: N })),
  })
    .index("by_merchantId_and_day", ["merchantId", "day"])
    .index("by_merchantId_and_source_and_sourceId", ["merchantId", "source", "sourceId"]),
  /** Running totals per account for each day and each month, so reports never have to add up every sale. */
  ttErpBalances: defineTable({ merchantId: M, period: S, code: S, debit: N, credit: N }).index("by_merchantId_and_period_and_code", ["merchantId", "period", "code"]),
  ttErpEmployees: defineTable({
    merchantId: M, name: S, phone: S, idNumber: O(S), kraPin: O(S), nssfNo: O(S), shifNo: O(S), jobTitle: O(S), branchId: O(v.id("ttErpBranches")), basicCents: N, allowancesCents: N, deductionsCents: N, payChannel: S, payAccount: S,
    startDate: O(S), active: v.boolean(), leaveDays: N,
  }).index("by_merchantId", ["merchantId"]),
  ttErpPayruns: defineTable({ merchantId: M, period: S, status: S, totals: S, createdBy: v.id("ttUsers"), approvedBy: O(v.id("ttUsers")) }).index("by_merchantId_and_period", ["merchantId", "period"]),
  ttErpPayslips: defineTable({
    payrunId: v.id("ttErpPayruns"), employeeId: v.id("ttErpEmployees"), grossCents: N, nssfCents: N, shifCents: N, housingCents: N, payeCents: N, otherCents: N, netCents: N, erNssfCents: N, erHousingCents: N, payStatus: S, // unpaid | processing | paid | failed
  }).index("by_payrunId", ["payrunId"]),
  ttErpLeave: defineTable({ merchantId: M, employeeId: v.id("ttErpEmployees"), kind: S, from: S, to: S, days: N, status: S, decidedBy: O(v.id("ttUsers")) }).index("by_merchantId", ["merchantId"]),
  /** Online shop orders. */
  ttErpOrders: defineTable({
    merchantId: M, branchId: v.id("ttErpBranches"), orderNo: S, token: S, name: S, phone: S, fulfilment: S, address: O(S), status: S, items: v.array(v.object({ productId: v.id("ttErpProducts"), name: S, qty: N, unitCents: N })),
    deliveryCents: N, totalCents: N, saleId: O(v.id("ttErpSales")),
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_token", ["token"]),
  /** Simple lists kept by different kinds of business (rooms, quotes, rentals, library ...). data is JSON; erp/records.ts knows each kind. */
  ttErpRecords: defineTable({ merchantId: M, kind: S, key: S, status: O(S), data: S, createdBy: O(v.id("ttUsers")) })
    .index("by_merchantId_and_kind_and_key", ["merchantId", "kind", "key"])
    // newest first inside one kind
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_merchantId_and_kind", ["merchantId", "kind"])
    .index("by_kind_and_key", ["kind", "key"]),
  // ---- invoices, accounts (students, plots, stalls, members ...) and permits ----
  ttInvAccounts: defineTable({ merchantId: M, kind: S, reference: S, name: S, phone: O(S), groupName: O(S), recurringCents: O(N), frequency: O(S), meta: O(S), active: v.boolean() })
    .index("by_merchantId_and_kind_and_reference", ["merchantId", "kind", "reference"])
    .index("by_phone", ["phone"]),
  ttInvoices: defineTable({
    merchantId: M, accountId: O(v.id("ttInvAccounts")), code: S, title: S, customerName: O(S), phone: O(S), lines: v.array(v.object({ label: S, cents: N, qty: N })), totalCents: N, paidCents: N, status: S, // open | partly_paid | paid | cancelled
    dueDate: O(S), period: O(S), onPaid: O(S), createdBy: O(v.id("ttUsers")), toMerchantId: O(M), paidAt: O(S),
  })
    .index("by_merchantId_and_status", ["merchantId", "status"])
    .index("by_accountId", ["accountId"])
    .index("by_code", ["code"])
    .index("by_toMerchantId", ["toMerchantId"])
    .index("by_phone", ["phone"]),
  ttInvPays: defineTable({ invoiceId: v.id("ttInvoices"), accountId: O(v.id("ttInvAccounts")), paymentId: O(v.id("ttPayments")), cents: N, ref: O(S), note: O(S), at: S })
    .index("by_invoiceId", ["invoiceId"])
    .index("by_accountId", ["accountId"])
    .index("by_paymentId", ["paymentId"]),
  ttPermits: defineTable({ merchantId: M, kind: S, code: S, holderName: S, phone: O(S), accountId: O(v.id("ttInvAccounts")), details: S, validFrom: S, validTo: S, status: S, invoiceId: O(v.id("ttInvoices")) })
    .index("by_merchantId", ["merchantId"])
    .index("by_code", ["code"])
    .index("by_accountId", ["accountId"])
    .index("by_invoiceId", ["invoiceId"]),
};