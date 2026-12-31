import { defineTable } from "convex/server";
import { v } from "convex/values";

/** Jamii "business" tables: opening a business, logins, links, repeat payments, reviews, scans. */
export const jamiiBusinessTables = {
  ttBusinessGroups: defineTable({ name: v.string(), ownerId: v.optional(v.id("ttUsers")) }),

  /** A customer asks to open a business; a Jamii admin checks it. */
  /** Papers of a business that end on a date (permit, licences). The photo itself is in ttBusinessAppDocs. */
  ttBusinessPapers: defineTable({
    merchantId: v.id("ttMerchants"), applicationId: v.id("ttBusinessApplications"), key: v.string(), number: v.optional(v.string()), expiresOn: v.optional(v.string()),
    status: v.string(), // check | ok | no
    note: v.optional(v.string()), toldOn: v.optional(v.string()),
  }).index("by_merchantId_and_key", ["merchantId", "key"]).index("by_status", ["status"]).index("by_expiresOn", ["expiresOn"]),

  ttBusinessApplications: defineTable({
    userId: v.id("ttUsers"),
    status: v.string(), // draft | submitted | approved | rejected
    data: v.string(), // JSON of the form
    submittedAt: v.optional(v.string()),
    updatedAt: v.string(),
    reviewNote: v.optional(v.string()),
    reviewedBy: v.optional(v.id("ttUsers")),
    reviewedAt: v.optional(v.string()),
    merchantId: v.optional(v.id("ttMerchants")),
  })
    .index("by_userId", ["userId"])
    .index("by_merchantId", ["merchantId"])
    .index("by_status", ["status"]),

  /** One row per document photo, so no row gets too big. */
  ttBusinessAppDocs: defineTable({
    applicationId: v.id("ttBusinessApplications"),
    key: v.string(),
    dataUrl: v.string(),
  }).index("by_applicationId_and_key", ["applicationId", "key"]),

  /** Logins waiting for a person: joins when they sign in with this verified email AND this phone. */
  ttBusinessInvites: defineTable({
    merchantId: v.id("ttMerchants"),
    email: v.string(),
    phone: v.string(),
    role: v.string(),
    staffRole: v.optional(v.string()),
    invitedBy: v.id("ttUsers"),
    acceptedAt: v.optional(v.string()),
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_email", ["email"]),

  ttBusinessLinks: defineTable({
    merchantId: v.id("ttMerchants"),
    code: v.string(),
    cents: v.number(),
    description: v.string(),
    phone: v.optional(v.string()),
    status: v.string(), // open | paid | cancelled | expired
    expiresAt: v.string(),
    paidAt: v.optional(v.string()),
    createdBy: v.id("ttUsers"),
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_code", ["code"])
    .index("by_status_and_expiresAt", ["status", "expiresAt"]),

  /** Repeat payments. The customer approves once and still enters their PIN each time. */
  ttBusinessMandates: defineTable({
    merchantId: v.id("ttMerchants"),
    clientId: v.id("ttUsers"),
    cents: v.number(),
    description: v.string(),
    frequency: v.string(), // daily | weekly | monthly
    startDay: v.string(),
    nextRun: v.string(), // YYYY-MM-DD
    runs: v.number(),
    maxRuns: v.optional(v.number()),
    approveCode: v.string(),
    status: v.string(), // pending | active | cancelled | ended
    approvedAt: v.optional(v.string()),
    createdBy: v.id("ttUsers"),
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_clientId", ["clientId"])
    .index("by_approveCode", ["approveCode"])
    .index("by_status_and_nextRun", ["status", "nextRun"]),

  /** Reviews (one per payment) and complaints. */
  ttBusinessFeedback: defineTable({
    kind: v.string(), // review | complaint
    paymentId: v.id("ttPayments"),
    clientId: v.id("ttUsers"),
    merchantId: v.id("ttMerchants"),
    rating: v.optional(v.number()),
    message: v.optional(v.string()),
    status: v.string(), // open | resolved
    response: v.optional(v.string()),
    dueAt: v.optional(v.string()),
    resolvedAt: v.optional(v.string()),
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_clientId", ["clientId"])
    .index("by_paymentId_and_kind", ["paymentId", "kind"]),

  /** "Check the face first" scans, waiting for staff to confirm (5 minutes). */
  ttBusinessPreviews: defineTable({
    collectionId: v.id("ttCollections"),
    clientId: v.id("ttUsers"),
    dependentId: v.optional(v.id("ttClientDependents")),
    order: v.string(), // JSON
    status: v.string(), // open | confirmed | rejected
    operatorId: v.id("ttUsers"),
  }),

  ttBusinessAttendance: defineTable({
    collectionId: v.id("ttCollections"),
    clientId: v.id("ttUsers"),
    dependentId: v.optional(v.id("ttClientDependents")),
    operatorId: v.id("ttUsers"),
  })
    .index("by_collectionId", ["collectionId"])
    .index("by_dependentId", ["dependentId"]),

  /** Roles the owner changed or added. Ready-made roles come from business/catalog.ts. */
  ttBusinessRoles: defineTable({
    merchantId: v.id("ttMerchants"),
    key: v.string(),
    label: v.string(),
    perms: v.array(v.string()),
    scope: v.string(), // all | branch | shift | own
    tiles: v.array(v.string()),
    legacy: v.string(), // manager | operator
    custom: v.boolean(),
  }).index("by_merchantId_and_key", ["merchantId", "key"]),

  /** Adding staff: acceptance code → private Start key → the person agrees and starts. */
  ttBusinessStaffInvites: defineTable({
    merchantId: v.id("ttMerchants"),
    name: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    staffRole: v.string(),
    branch: v.optional(v.string()),
    status: v.string(), // pending | accepted | joined | declined | cancelled | expired
    codeHash: v.optional(v.string()),
    expiresAt: v.string(),
    attempts: v.number(),
    sends: v.number(),
    sentAt: v.string(),
    keyHash: v.optional(v.string()),
    keyExpiresAt: v.optional(v.string()),
    keyAttempts: v.number(),
    keySends: v.number(),
    consentAt: v.optional(v.string()),
    openedAt: v.optional(v.string()),
    declinedReason: v.optional(v.string()),
    invitedBy: v.id("ttUsers"),
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_phone_and_status", ["phone", "status"]),

  ttBusinessActivity: defineTable({
    merchantId: v.id("ttMerchants"),
    userId: v.optional(v.id("ttUsers")),
    action: v.string(),
    detail: v.string(), // JSON
  })
    // newest-first list for the business; the second index finds one person's last action
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_merchantId", ["merchantId"])
    .index("by_merchantId_and_userId", ["merchantId", "userId"]),

  ttBusinessPromos: defineTable({ merchantId: v.id("ttMerchants"), message: v.string(), recipients: v.number(), createdBy: v.id("ttUsers") }).index("by_merchantId", ["merchantId"]),

  /** Matatu / SACCO vehicles. */
  ttBusinessVehicles: defineTable({
    merchantId: v.id("ttMerchants"),
    plate: v.string(),
    route: v.optional(v.string()),
    ownerName: v.optional(v.string()),
    ownerPhone: v.optional(v.string()),
    conductorId: v.optional(v.id("ttUsers")),
    active: v.boolean(),
    kind: v.optional(v.string()), // matatu | bus | boda | taxi
    targetCents: v.optional(v.number()),
    insuranceExpiry: v.optional(v.string()),
    inspectionExpiry: v.optional(v.string()),
    riderId: v.optional(v.id("ttUsers")),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    seenAt: v.optional(v.string()),
    speed: v.optional(v.number()),
    speedLimit: v.optional(v.number()),
    busToken: v.optional(v.string()), // lets parents follow the school bus
  }).index("by_merchantId_and_plate", ["merchantId", "plate"]),

  ttBusinessOffers: defineTable({
    merchantId: v.id("ttMerchants"),
    title: v.string(),
    body: v.optional(v.string()),
    endsOn: v.optional(v.string()),
    active: v.boolean(),
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_active", ["active"]),
  ttBusinessRefundRequests: defineTable({
    paymentId: v.id("ttPayments"),
    userId: v.id("ttUsers"),
    merchantId: v.id("ttMerchants"),
    reason: v.string(),
    status: v.string(), // open | sending | refunded | declined
    response: v.optional(v.string()),
    decidedAt: v.optional(v.string()),
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_paymentId", ["paymentId"]),
  ttBusinessStaffRatings: defineTable({ paymentId: v.id("ttPayments"), staffId: v.id("ttUsers"), merchantId: v.id("ttMerchants"), rating: v.number() })
    .index("by_paymentId", ["paymentId"])
    .index("by_merchantId", ["merchantId"]),

  // ---------------- ticket tools ----------------
  ttBusinessSeats: defineTable({ collectionId: v.id("ttCollections"), section: v.string(), row: v.string(), no: v.number(), label: v.string(), itemId: v.optional(v.string()), status: v.string(), holdKey: v.optional(v.string()), holdUntil: v.optional(v.string()), paymentId: v.optional(v.id("ttPayments")) }) // free | held | sold | blocked
    .index("by_collectionId", ["collectionId"])
    .index("by_holdKey", ["holdKey"])
    .index("by_paymentId", ["paymentId"]),
  ttBusinessPromoCodes: defineTable({ collectionId: v.id("ttCollections"), code: v.string(), percentOff: v.optional(v.number()), centsOff: v.optional(v.number()), maxUses: v.optional(v.number()), uses: v.number(), expiresAt: v.optional(v.string()), active: v.boolean() }).index("by_collectionId_and_code", ["collectionId", "code"]),
  ttBusinessWaitlist: defineTable({ collectionId: v.id("ttCollections"), phone: v.string(), name: v.optional(v.string()), qty: v.number(), notifiedAt: v.optional(v.string()) }).index("by_collectionId_and_phone", ["collectionId", "phone"]),
  ttBusinessGateEvents: defineTable({ collectionId: v.id("ttCollections"), ticketId: v.id("ttTickets"), direction: v.string(), gate: v.optional(v.string()), byId: v.optional(v.id("ttUsers")), offline: v.boolean(), at: v.string(), day: v.string() }).index("by_collectionId_and_day", ["collectionId", "day"]),
  /** Shares of an event's income, paid out of the organiser's own wallet. */
  ttBusinessShares: defineTable({ collectionId: v.id("ttCollections"), merchantId: v.id("ttMerchants"), paymentId: v.id("ttPayments"), name: v.string(), channel: v.string(), account: v.string(), cents: v.number(), status: v.string(), batch: v.optional(v.string()) }) // due | sending | paid | failed | reversed
    .index("by_collectionId", ["collectionId"])
    .index("by_paymentId", ["paymentId"])
    .index("by_status", ["status"])
    .index("by_batch", ["batch"]),
  ttBusinessSeries: defineTable({ merchantId: v.id("ttMerchants"), name: v.string(), cents: v.number() }).index("by_merchantId", ["merchantId"]),
  ttBusinessSeasonTickets: defineTable({ seriesId: v.id("ttBusinessSeries"), holderId: v.id("ttUsers"), code: v.string(), status: v.string(), paymentId: v.optional(v.id("ttPayments")) }).index("by_seriesId_and_status", ["seriesId", "status"]), // pending | active
  /** A ticket its owner wants to sell again. The buyer pays the seller's own wallet. */
  ttBusinessResale: defineTable({ ticketId: v.id("ttTickets"), collectionId: v.id("ttCollections"), sellerId: v.id("ttUsers"), cents: v.number(), status: v.string(), reservedAt: v.optional(v.number()), buyerPhone: v.optional(v.string()) }) // listed | reserved | sold | withdrawn
    .index("by_ticketId", ["ticketId"])
    .index("by_collectionId_and_status", ["collectionId", "status"]),
  // ---------------- the business's own systems ----------------
  ttBusinessWebhooks: defineTable({ merchantId: v.id("ttMerchants"), event: v.string(), payload: v.string(), status: v.string(), attempts: v.number(), lastError: v.optional(v.string()), sentAt: v.optional(v.string()) }).index("by_merchantId", ["merchantId"]), // pending | sent | failed
  ttBusinessStoreReceipts: defineTable({ merchantId: v.id("ttMerchants"), phone: v.string(), ref: v.string(), cents: v.number(), lines: v.string(), paidWith: v.optional(v.string()) })
    .index("by_phone", ["phone"])
    .index("by_merchantId_and_ref", ["merchantId", "ref"]),
};