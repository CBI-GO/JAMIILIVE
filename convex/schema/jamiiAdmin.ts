import { defineTable } from "convex/server";
import { v } from "convex/values";

/** Jamii "admin" tables: terms and consent, support desk, data-protection register, two-admin approvals, training, starter kits. */
export const jamiiAdminTables = {
  ttAdminLegal: defineTable({ kind: v.string(), version: v.string(), title: v.string(), body: v.string() }).index("by_kind", ["kind"]),
  ttAdminConsents: defineTable({ userId: v.id("ttUsers"), kind: v.string(), version: v.string() }).index("by_userId", ["userId"]),
  ttAdminProcessing: defineTable({
    activity: v.string(),
    purpose: v.string(),
    dataCategories: v.string(),
    lawfulBasis: v.string(),
    retention: v.string(),
    recipients: v.optional(v.string()),
    safeguards: v.optional(v.string()),
  }),
  ttAdminTickets: defineTable({
    ticketNo: v.string(),
    userId: v.id("ttUsers"),
    merchantId: v.optional(v.id("ttMerchants")),
    subject: v.string(),
    paymentId: v.optional(v.id("ttPayments")),
    priority: v.string(), // high | normal
    status: v.string(), // open | answered | closed
    updatedAt: v.string(),
    assignedTo: v.optional(v.id("ttUsers")),
  })
    .index("by_userId", ["userId"])
    .index("by_status_and_updatedAt", ["status", "updatedAt"]),
  ttAdminMessages: defineTable({ ticketId: v.id("ttAdminTickets"), fromId: v.id("ttUsers"), staff: v.boolean(), body: v.string() }).index("by_ticketId", ["ticketId"]),
  /** Sensitive actions: one admin asks, a different one approves. */
  ttAdminRequests: defineTable({
    action: v.string(),
    payload: v.string(), // JSON
    reason: v.string(),
    status: v.string(), // pending | approved | rejected
    requestedBy: v.id("ttUsers"),
    decidedBy: v.optional(v.id("ttUsers")),
  }),
  /** Agents who register customers and hand out cards and stickers. */
  ttAdminAgents: defineTable({ userId: v.id("ttUsers"), territory: v.optional(v.string()), idNumber: v.optional(v.string()), status: v.string(), perClientCents: v.number() }) // pending | active | suspended
    .index("by_userId", ["userId"])
    .index("by_status", ["status"]),
  /** What an agent earned. "pending" until the customer's first real payment. */
  ttAdminCommissions: defineTable({ agentId: v.id("ttUsers"), clientId: v.id("ttUsers"), cents: v.number(), status: v.string(), paidAt: v.optional(v.string()) }) // pending | accrued | sending | paid
    .index("by_agentId_and_status", ["agentId", "status"])
    .index("by_status", ["status"])
    .index("by_clientId", ["clientId"]),
  ttAdminRegistrations: defineTable({ agentId: v.id("ttUsers"), clientId: v.id("ttUsers"), cardCode: v.string(), kind: v.string(), lat: v.optional(v.number()), lng: v.optional(v.number()), accuracy: v.optional(v.number()), photo: v.boolean(), isNew: v.boolean() }).index("by_agentId", ["agentId"]),
  /** Waiting for the customer's WhatsApp code. */
  ttAdminLinking: defineTable({ agentId: v.id("ttUsers"), phone: v.string(), kind: v.string(), cardCode: v.string(), name: v.optional(v.string()), idHash: v.optional(v.string()), idLast4: v.optional(v.string()) }).index("by_agentId_and_phone", ["agentId", "phone"]),
  ttAdminBatches: defineTable({ label: v.optional(v.string()), quantity: v.number(), agentId: v.optional(v.id("ttUsers")), kind: v.string(), createdBy: v.id("ttUsers"), made: v.number(), bound: v.number(), activated: v.number() }),
  /** Printed cards and stickers, blank until an agent links them (then also in ttQrCards). */
  ttAdminStickers: defineTable({ code: v.string(), batchId: v.id("ttAdminBatches"), agentId: v.optional(v.id("ttUsers")), kind: v.string(), status: v.string(), nfcUid: v.optional(v.string()) }) // unassigned | active
    .index("by_code", ["code"])
    .index("by_nfcUid", ["nfcUid"])
    .index("by_batchId", ["batchId"])
    .index("by_agentId_and_status", ["agentId", "status"]),
  ttAdminRisk: defineTable({ kind: v.string(), severity: v.string(), clientId: v.optional(v.id("ttUsers")), agentId: v.optional(v.id("ttUsers")), merchantId: v.optional(v.id("ttMerchants")), cardCode: v.optional(v.string()), details: v.string(), open: v.boolean(), resolvedBy: v.optional(v.id("ttUsers")), resolvedAt: v.optional(v.string()) })
    .index("by_open", ["open"])
    .index("by_agentId_and_open", ["agentId", "open"]),
  ttAdminIncidents: defineTable({ title: v.string(), body: v.optional(v.string()), status: v.string(), resolvedAt: v.optional(v.string()) }), // investigating | identified | monitoring | resolved
  ttAdminCampaigns: defineTable({ code: v.string(), name: v.string(), target: v.string(), ownerId: v.id("ttUsers"), scans: v.number() })
    .index("by_code", ["code"])
    .index("by_ownerId", ["ownerId"]),
  ttAdminHelp: defineTable({ userId: v.id("ttUsers"), businessName: v.string(), details: v.string(), status: v.string() }).index("by_status", ["status"]), // new | contacted | done
  ttAdminReconRuns: defineTable({ kind: v.string(), summary: v.string(), by: v.optional(v.id("ttUsers")) }),
  ttAdminReconItems: defineTable({ runId: v.id("ttAdminReconRuns"), kind: v.string(), paymentId: v.optional(v.id("ttPayments")), reference: v.optional(v.string()), cents: v.number(), details: v.string(), open: v.boolean() }).index("by_open", ["open"]),
  ttAdminVideos: defineTable({ title: v.string(), url: v.string(), audience: v.string(), minutes: v.optional(v.number()) }),
  ttAdminKitOrders: defineTable({ merchantId: v.id("ttMerchants"), items: v.string(), address: v.string(), status: v.string() }).index("by_merchantId", ["merchantId"]),
};