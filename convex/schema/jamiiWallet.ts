import { defineTable } from "convex/server";
import { v } from "convex/values";

/** Jamii "wallet" tables (moved from `saved_bills`, `bill_payments`, `wallet_transfers`). Amounts are whole cents. */
export const jamiiWalletTables = {
  /** Bills a customer or a business pays again and again. */
  ttWalletSavedBills: defineTable({
    ownerId: v.optional(v.id("ttUsers")),
    ownerMerchantId: v.optional(v.id("ttMerchants")),
    nickname: v.string(),
    kind: v.string(), // jamii | paybill | till | utility
    merchantId: v.optional(v.id("ttMerchants")),
    accountRef: v.optional(v.string()),
    paybill: v.optional(v.string()),
    serviceCode: v.optional(v.string()),
    defaultCents: v.optional(v.number()),
    paySource: v.string(), // ask | wallet | mpesa
    lastPaidAt: v.optional(v.string()),
    lastCents: v.optional(v.number()),
    reminderDay: v.optional(v.number()), // 1-28
  })
    .index("by_reminderDay", ["reminderDay"])
    .index("by_ownerId", ["ownerId"])
    .index("by_ownerMerchantId", ["ownerMerchantId"]),

  ttWalletBillPayments: defineTable({
    savedBillId: v.optional(v.id("ttWalletSavedBills")),
    payerId: v.optional(v.id("ttUsers")),
    payerMerchantId: v.optional(v.id("ttMerchants")),
    kind: v.string(),
    merchantId: v.optional(v.id("ttMerchants")),
    target: v.string(), // business name, paybill/till number or service code
    accountRef: v.optional(v.string()),
    cents: v.number(),
    source: v.string(), // wallet | mpesa
    status: v.string(), // new | funding | prompt_sent | processing | paid | failed
    resultDesc: v.optional(v.string()),
    providerRef: v.optional(v.string()),
    paymentId: v.optional(v.id("ttPayments")),
    completedAt: v.optional(v.string()),
    createdBy: v.id("ttUsers"),
  })
    .index("by_payerId", ["payerId"])
    .index("by_payerMerchantId", ["payerMerchantId"]),

  /** People a customer lets pay one of their saved bills. */
  ttWalletBillShares: defineTable({ billId: v.id("ttWalletSavedBills"), userId: v.id("ttUsers") })
    .index("by_userId", ["userId"])
    .index("by_billId_and_userId", ["billId", "userId"]),

  /** Money a business moves out of its own wallet. */
  ttWalletTransfers: defineTable({
    merchantId: v.id("ttMerchants"),
    receiver: v.string(),
    channel: v.string(),
    cents: v.number(),
    reason: v.string(),
    reference: v.optional(v.string()),
    status: v.string(), // PENDING | SUCCESS | FAILED
    resultDesc: v.optional(v.string()),
    requestedBy: v.id("ttUsers"),
    completedAt: v.optional(v.string()),
  }).index("by_merchantId", ["merchantId"]),
  // Shop vouchers: the buyer paid the shop itself, so the shop gives the goods later. No merchantId = made from points, for shops that accept points.
  ttWalletVouchers: defineTable({
    code: v.string(),
    merchantId: v.optional(v.id("ttMerchants")),
    buyerId: v.id("ttUsers"),
    recipientPhone: v.optional(v.string()),
    message: v.optional(v.string()),
    valueCents: v.number(),
    balanceCents: v.number(),
    status: v.string(), // waiting | active | cancelled
    expiresOn: v.string(), // YYYY-MM-DD
  })
    .index("by_code", ["code"])
    .index("by_buyerId", ["buyerId"])
    .index("by_recipientPhone", ["recipientPhone"]),
  /** Money a person sends out of their own wallet: to another person, or to their own M-Pesa. */
  ttWalletSends: defineTable({
    userId: v.id("ttUsers"), toPhone: v.string(), toUserId: v.optional(v.id("ttUsers")), toName: v.optional(v.string()), how: v.string(), // wallet | mobile
    channel: v.string(), cents: v.number(), note: v.optional(v.string()), status: v.string(), // sending | sent | failed
    resultDesc: v.optional(v.string()), reference: v.optional(v.string()), completedAt: v.optional(v.string()),
  }).index("by_userId", ["userId"]),
  /** Prompts asked to a phone that is not the person's own, so nobody can keep disturbing a stranger. */
  ttWalletAsks: defineTable({ phone: v.string(), byId: v.id("ttUsers") }).index("by_phone", ["phone"]).index("by_byId", ["byId"]),
  ttWalletDevices: defineTable({ userId: v.id("ttUsers"), token: v.string(), platform: v.optional(v.string()) }).index("by_userId_and_token", ["userId", "token"]),
  ttWalletQuizzes: defineTable({ userId: v.id("ttUsers"), quiz: v.string(), score: v.number(), total: v.number() }).index("by_userId_and_quiz", ["userId", "quiz"]),
};