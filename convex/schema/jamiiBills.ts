import { defineTable } from "convex/server";
import { v } from "convex/values";

/** Open bills: tables, rooms, hospital visits, job cards. Amounts are whole cents. merchantId and day are copied onto rows so reports read one index. */
export const jamiiBillsTables = {
  ttBillsPoints: defineTable({
    merchantId: v.id("ttMerchants"),
    name: v.string(),
    area: v.optional(v.string()),
    seats: v.number(),
    qrCode: v.string(),
    active: v.boolean(),
  })
    .index("by_merchantId_and_name", ["merchantId", "name"])
    .index("by_qrCode", ["qrCode"]),

  ttBillsStations: defineTable({
    merchantId: v.id("ttMerchants"),
    name: v.string(),
    color: v.string(),
    payFirst: v.boolean(),
    active: v.boolean(),
    sort: v.number(),
  }).index("by_merchantId_and_name", ["merchantId", "name"]),

  ttBillsCatalog: defineTable({
    merchantId: v.id("ttMerchants"),
    category: v.string(),
    name: v.string(),
    cents: v.number(),
    stationId: v.optional(v.id("ttBillsStations")),
    description: v.optional(v.string()),
    photo: v.optional(v.string()),
    available: v.boolean(),
    guestCanOrder: v.boolean(),
    prepMinutes: v.optional(v.number()),
    vatRate: v.number(),
    sort: v.number(),
  }).index("by_merchantId_and_category", ["merchantId", "category"]),

  ttBillsBills: defineTable({
    merchantId: v.id("ttMerchants"),
    pointId: v.optional(v.id("ttBillsPoints")),
    code: v.string(),
    token: v.string(), // secret part of the customer's link
    kind: v.string(), // table | takeaway | room | visit | job
    title: v.optional(v.string()),
    guests: v.number(),
    phone: v.optional(v.string()),
    clientId: v.optional(v.id("ttUsers")),
    openedBy: v.optional(v.id("ttUsers")),
    waiterId: v.optional(v.id("ttUsers")),
    servicePercent: v.number(),
    status: v.string(), // open | closed | cancelled
    day: v.string(), // opened, Nairobi day
    closedAt: v.optional(v.string()),
    callWaiterAt: v.optional(v.string()),
    note: v.optional(v.string()),
    queueNo: v.optional(v.number()),
    priority: v.optional(v.string()), // emergency | urgent | normal
    anonymisedAt: v.optional(v.string()),
  })
    .index("by_merchantId_and_status", ["merchantId", "status"])
    .index("by_merchantId_and_day", ["merchantId", "day"])
    .index("by_pointId_and_status", ["pointId", "status"])
    .index("by_code", ["code"])
    .index("by_kind_and_anonymisedAt_and_closedAt", ["kind", "anonymisedAt", "closedAt"]),

  ttBillsPeople: defineTable({
    billId: v.id("ttBillsBills"),
    label: v.string(),
    sort: v.number(),
    token: v.string(), // the guest's phone, or this person's own slip
  }).index("by_billId", ["billId"]),

  ttBillsItems: defineTable({
    billId: v.id("ttBillsBills"),
    merchantId: v.id("ttMerchants"),
    day: v.string(),
    personId: v.optional(v.id("ttBillsPeople")),
    catalogId: v.optional(v.id("ttBillsCatalog")),
    stationId: v.optional(v.id("ttBillsStations")),
    name: v.string(),
    cents: v.number(), // price of one
    qty: v.number(),
    notes: v.optional(v.string()),
    status: v.string(), // new | awaiting_payment | sent | preparing | ready | done | void
    payFirst: v.boolean(),
    paid: v.boolean(),
    orderedBy: v.string(), // staff | guest
    addedBy: v.optional(v.id("ttUsers")),
    round: v.number(),
    sentAt: v.optional(v.string()),
    startedAt: v.optional(v.string()),
    readyAt: v.optional(v.string()),
    doneAt: v.optional(v.string()),
    voidReason: v.optional(v.string()),
  })
    .index("by_billId", ["billId"])
    .index("by_stationId_and_status", ["stationId", "status"])
    .index("by_merchantId_and_day", ["merchantId", "day"]),

  ttBillsPays: defineTable({
    billId: v.id("ttBillsBills"),
    merchantId: v.id("ttMerchants"),
    personId: v.optional(v.id("ttBillsPeople")),
    itemIds: v.array(v.id("ttBillsItems")),
    cents: v.number(),
    tipCents: v.number(),
    refundedCents: v.number(),
    method: v.string(), // scan | phone | table_qr | cash | card | insurance
    status: v.string(), // pending | paid | failed | refunded
    paymentId: v.optional(v.id("ttPayments")),
    payerName: v.optional(v.string()),
    createdBy: v.optional(v.id("ttUsers")),
    paidAt: v.optional(v.string()),
    day: v.optional(v.string()), // paid, Nairobi day
    refundReason: v.optional(v.string()),
  })
    .index("by_billId", ["billId"])
    .index("by_merchantId_and_day", ["merchantId", "day"]),

  ttBillsCashups: defineTable({
    merchantId: v.id("ttMerchants"),
    userId: v.id("ttUsers"),
    day: v.string(),
    expectedCents: v.number(),
    countedCents: v.number(),
    cardCents: v.number(),
    jamiiCents: v.number(),
    tipCents: v.number(),
    note: v.optional(v.string()),
    checkedBy: v.optional(v.id("ttUsers")),
    checkedAt: v.optional(v.string()),
  }).index("by_merchantId_and_day", ["merchantId", "day"]),

  /** What changed, for staff screens that ask every few seconds. Cleared after an hour. */
  ttBillsEvents: defineTable({ merchantId: v.id("ttMerchants"), kind: v.string(), billId: v.optional(v.id("ttBillsBills")), ready: v.boolean() }).index("by_merchantId", ["merchantId"]),
};