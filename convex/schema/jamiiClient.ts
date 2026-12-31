import { defineTable } from "convex/server";
import { v } from "convex/values";

/** Jamii customer extras (moved from PostgreSQL `client_photos`, `client_vehicles`, `qr_cards`, blocks/subscriptions). */
export const jamiiClientTables = {
  /** Optional photo staff see when they scan the customer (small data URL, max ~200 KB). */
  ttClientPhotos: defineTable({
    userId: v.id("ttUsers"),
    data: v.string(),
    consentAt: v.string(),
  }).index("by_userId", ["userId"]),

  ttVehicles: defineTable({
    userId: v.id("ttUsers"),
    plate: v.string(), // upper case, letters and numbers only
  })
    .index("by_plate", ["plate"])
    .index("by_userId_and_plate", ["userId", "plate"]),

  /** Printed cards and NFC stickers linked to a customer (issued by agents). */
  ttQrCards: defineTable({
    userId: v.id("ttUsers"),
    code: v.string(),
    kind: v.string(), // qr_card | nfc
    status: v.string(), // active | void
    activatedAt: v.string(),
    voidedAt: v.optional(v.string()),
  })
    .index("by_userId", ["userId"])
    .index("by_code", ["code"]),

  /** Children / elderly parents with their own QR card; the sponsor's phone gets the prompt. */
  ttClientDependents: defineTable({
    sponsorId: v.id("ttUsers"),
    name: v.string(),
    relation: v.string(), // child | parent | other
    qrCode: v.string(),
    maxPerTxn: v.number(), // KES
    dailyLimit: v.number(),
    attendanceSms: v.boolean(),
    photo: v.optional(v.string()),
    status: v.string(), // active | paused | removed
    // "pay for me": someone else may pay, with extra limits and a second code
    payerPhone: v.optional(v.string()),
    payerStatus: v.optional(v.string()), // self (default) | pending | accepted | declined | stopped
    payerId: v.optional(v.id("ttUsers")),
    payerToken: v.optional(v.string()),
    holderPhone: v.optional(v.string()),
    approveMode: v.optional(v.string()), // prompt | app
    secureMode: v.optional(v.string()), // none | pin_qr | pin
    pinQrCode: v.optional(v.string()),
    pinHash: v.optional(v.string()),
    pinFails: v.optional(v.number()),
    lockedUntil: v.optional(v.string()),
    monthlyLimit: v.optional(v.number()),
    expiresOn: v.optional(v.string()),
    onlyMerchantIds: v.optional(v.array(v.id("ttMerchants"))),
    notifyHolder: v.optional(v.boolean()),
    autoUpTo: v.optional(v.number()), // KES: paid from the payer's wallet without asking, after the holder's PIN
    autoBy: v.optional(v.id("ttUsers")), // the payer who agreed to that
    hours: v.optional(v.object({ from: v.string(), to: v.string() })), // works only between these times, like 10:00 and 14:00
    schoolDays: v.optional(v.boolean()), // Monday to Friday only
    note: v.optional(v.string()), // the cashier sees this, e.g. "No soda"
  })
    .index("by_payerPhone", ["payerPhone"])
    .index("by_holderPhone", ["holderPhone"])
    .index("by_payerToken", ["payerToken"])
    .index("by_sponsorId", ["sponsorId"])
    .index("by_qrCode", ["qrCode"]),

  /** Ask a friend for money: paid straight into the asker's OWN wallet. */
  ttClientRequests: defineTable({
    code: v.string(),
    userId: v.id("ttUsers"),
    payerPhone: v.string(),
    cents: v.number(),
    note: v.optional(v.string()),
    status: v.string(), // open | prompted | paid | declined
    promptedAt: v.optional(v.number()),
    paidAt: v.optional(v.string()),
  })
    .index("by_code", ["code"])
    .index("by_userId", ["userId"]),

  ttClientBudgets: defineTable({ userId: v.id("ttUsers"), category: v.string(), cents: v.number() }).index("by_userId_and_category", ["userId", "category"]),

  /** Businesses a customer blocked from prompting them. merchantId is the business id as text. */
  ttMerchantBlocks: defineTable({
    userId: v.id("ttUsers"),
    merchantId: v.string(),
  }).index("by_userId_and_merchantId", ["userId", "merchantId"]),

  /** Businesses a customer gets offers from. */
  ttMerchantSubscribers: defineTable({
    userId: v.id("ttUsers"),
    merchantId: v.string(),
  })
    .index("by_userId_and_merchantId", ["userId", "merchantId"])
    .index("by_merchantId", ["merchantId"]),

  ttClientFavourites: defineTable({ userId: v.id("ttUsers"), merchantId: v.id("ttMerchants") }).index("by_userId_and_merchantId", ["userId", "merchantId"]),
  /** A customer's own notes on a receipt. */
  ttClientReceipts: defineTable({
    userId: v.id("ttUsers"),
    paymentId: v.id("ttPayments"),
    note: v.optional(v.string()),
    photo: v.optional(v.string()),
    category: v.optional(v.string()),
    warrantyUntil: v.optional(v.string()),
  })
    .index("by_paymentId", ["paymentId"])
    .index("by_userId_and_warrantyUntil", ["userId", "warrantyUntil"]),
};