import { defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * Jamii shared core (moved from PostgreSQL `merchants`, `merchant_members`, `collection_sessions`, `payments`,
 * `tickets`, `pay_approvals`, `webhook_events`). Money is stored as whole cents (KES x 100).
 * Every area (wallet, bills, market, ...) builds on these; area-only data lives in its own schema file.
 */
export const jamiiCoreTables = {
  ttMerchants: defineTable({
    ownerId: v.id("ttUsers"),
    name: v.string(), // business_name
    kind: v.string(), // business | supermarket | shop | restaurant | school | county | transport | events | temporary ...
    category: v.optional(v.string()),
    status: v.string(), // pending | active | suspended | rejected
    country: v.string(), // KE
    currency: v.string(), // KES
    slug: v.optional(v.string()),
    tillCode: v.optional(v.string()), // printed "pay me" QR code
    settlementMode: v.string(), // always WAAS: a Jamii Wallet under Jamii's one Olefi merchant code
    waasAccount: v.optional(v.string()), // the business's own Jamii Wallet
    kycStatus: v.string(), // none | signup_sent | otp_confirmed | kyc_submitted | approved | rejected
    feePercent: v.number(),
    location: v.optional(v.string()),
    county: v.optional(v.string()), // one of the 47
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    verified: v.boolean(),
    orgKind: v.optional(v.string()), // business | institution | ngo | public_company | government
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    logo: v.optional(v.string()),
    isDemo: v.optional(v.boolean()),
    expiresAt: v.optional(v.string()), // temporary collections
    bizCategory: v.optional(v.string()),
    bizSub: v.optional(v.string()),
    setupAnswers: v.optional(v.string()), // JSON
    kraPin: v.optional(v.string()),
    branding: v.optional(v.string()), // JSON
    kyc: v.optional(v.string()), // JSON (no full ID numbers)
    waasRequestId: v.optional(v.string()),
    payoutChannel: v.optional(v.string()),
    payoutAccount: v.optional(v.string()),
    groupId: v.optional(v.id("ttBusinessGroups")),
    createdByAdmin: v.optional(v.id("ttUsers")),
    testMode: v.optional(v.boolean()),
    managersCanWithdraw: v.optional(v.boolean()),
    billSettings: v.optional(v.string()), // JSON (bills/engine.ts)
    modules: v.optional(v.array(v.string())), // screens the owner switched on; empty = the category's own
    tierOverride: v.optional(v.string()),
    onMap: v.optional(v.boolean()),
    apiKeyHash: v.optional(v.string()), // the business's own systems call /v1 with this key
    webhookUrl: v.optional(v.string()),
    webhookSecret: v.optional(v.string()),
    countySettings: v.optional(v.string()), // JSON: season prices, penalty and clamp fee (county/data.ts)
    imsSettings: v.optional(v.string()), // JSON (schools/engine.ts Settings)
    erpSettings: v.optional(v.string()), // JSON (erp/engine.ts ErpSettings)
    publicDashboard: v.optional(v.boolean()),
    acceptsPoints: v.optional(v.boolean()), // the shop itself gives the discount for points vouchers
    onboarding: v.optional(v.array(v.string())), // steps ticked by hand
  })
    .index("by_apiKeyHash", ["apiKeyHash"])
    .index("by_waasAccount", ["waasAccount"])
    .index("by_ownerId", ["ownerId"])
    .index("by_slug", ["slug"])
    .index("by_tillCode", ["tillCode"])
    .index("by_status", ["status"])
    .index("by_kind", ["kind"]),

  ttMerchantMembers: defineTable({
    merchantId: v.id("ttMerchants"),
    userId: v.id("ttUsers"),
    role: v.string(), // owner | manager | operator
    staffRole: v.optional(v.string()), // cashier | storekeeper | accountant | hr | supervisor | ...
    branch: v.optional(v.string()),
    tipCode: v.optional(v.string()), // staff "tip me" QR
    officerCode: v.optional(v.string()), // county officer badge QR
    billCash: v.optional(v.boolean()), // may record cash, card and insurance on bills
    stationIds: v.optional(v.array(v.string())),
    consentAt: v.optional(v.string()),
    status: v.string(), // active | paused
  })
    .index("by_userId", ["userId"])
    .index("by_merchantId_and_userId", ["merchantId", "userId"])
    .index("by_officerCode", ["officerCode"])
    .index("by_tipCode", ["tipCode"]),

  /** Collection sessions: what a business charges for (gate pass, ticket, fare, till, bills ...). */
  ttCollections: defineTable({
    merchantId: v.id("ttMerchants"),
    name: v.string(),
    kind: v.string(), // gate_pass | ticket | fare | fee | other
    priceCents: v.number(),
    currency: v.string(),
    ticketPrefix: v.string(),
    ticketSeq: v.number(),
    paidCount: v.optional(v.number()), // running totals, kept by applyResult
    paidCents: v.optional(v.number()),
    month: v.optional(v.string()), // YYYY-MM the next number is for
    monthCents: v.optional(v.number()),
    allowRepeat: v.boolean(),
    pricingMode: v.string(), // fixed | custom | tiers
    fareCapCents: v.optional(v.number()), // highest fare allowed on this route
    studentDiscount: v.optional(v.number()), // percent, shown to the conductor
    capacity: v.optional(v.number()),
    maxPerPerson: v.optional(v.number()),
    status: v.string(), // open | paused | closed
    systemKind: v.optional(v.string()), // till | links | repeat | county | bills | fees | canteen | travel | market | events ...
    isTraining: v.optional(v.boolean()),
    startsAt: v.optional(v.string()),
    endsAt: v.optional(v.string()),
    closedAt: v.optional(v.string()),
    createdBy: v.optional(v.id("ttUsers")),
    vehicleId: v.optional(v.id("ttBusinessVehicles")),
    extra: v.optional(v.string()), // JSON: items, maxQty, description ... (business/collections.ts Extra)
  })
    .index("by_merchantId_and_status", ["merchantId", "status"])
    .index("by_merchantId_and_systemKind", ["merchantId", "systemKind"])
    .index("by_vehicleId", ["vehicleId"]),

  /** Money held for a market order, auction bid, ride or parcel (core/escrow.ts). */
  ttEscrow: defineTable({
    ref: v.string(), kind: v.string(), payerId: v.id("ttUsers"), payerAccount: v.string(), payeeAccount: v.optional(v.string()), cents: v.number(), status: v.string(), // holding | held | closing | released | refunded | failed
    olefiRef: v.optional(v.string()), tries: v.number(), why: v.optional(v.string()),
  })
    .index("by_ref", ["ref"])
    .index("by_payerAccount_and_status", ["payerAccount", "status"]),

  ttPayments: defineTable({
    collectionId: v.id("ttCollections"),
    merchantId: v.id("ttMerchants"),
    clientId: v.id("ttUsers"),
    phone: v.string(),
    amountCents: v.number(),
    tipCents: v.number(),
    currency: v.string(),
    networkCode: v.string(),
    accountReference: v.string(),
    status: v.string(), // PENDING | AWAITING_OTP | SUCCESS | FAILED | TIMEOUT
    attempt: v.number(),
    parentId: v.optional(v.id("ttPayments")),
    supersededBy: v.optional(v.id("ttPayments")),
    checkoutRequestId: v.optional(v.string()),
    transactionCode: v.optional(v.string()),
    resultCode: v.optional(v.string()),
    resultDesc: v.optional(v.string()),
    paidCents: v.optional(v.number()),
    ticketNo: v.optional(v.string()),
    initiatedBy: v.optional(v.id("ttUsers")),
    source: v.string(), // scan | till | link | presale | repeat | app | bill | market | ...
    quantity: v.number(),
    lines: v.string(), // JSON [{label, amount, qty}]
    refKind: v.optional(v.string()), // which area owns it: "bill:...", "market:order", "ride", ... (see core/hooks.ts)
    refId: v.optional(v.string()),
    isTraining: v.boolean(),
    day: v.string(), // YYYY-MM-DD in Nairobi time, for daily limits
    completedAt: v.optional(v.string()),
    dependentId: v.optional(v.id("ttClientDependents")),
    staffUserId: v.optional(v.id("ttUsers")), // who the tip is for
    discountCents: v.optional(v.number()),
    promoId: v.optional(v.id("ttBusinessPromoCodes")),
    seatHold: v.optional(v.string()), // the seats this buyer chose (ttBusinessSeats.holdKey)
    publicToken: v.optional(v.string()), // lets a payer without an account follow this payment
    disputedAt: v.optional(v.string()), // staff said "not this person"
    redeemedAt: v.optional(v.string()),
    refundStatus: v.optional(v.string()),
    voucherId: v.optional(v.id("ttWalletVouchers")),
    voucherCents: v.optional(v.number()), // part paid by voucher (not in amountCents)
    payerName: v.optional(v.string()), // the name on the phone line that paid (from Olefi's notice)
    noPin: v.optional(v.boolean()), // went from the wallet without asking (counts for the daily no-PIN limit)
    voucherHeld: v.optional(v.boolean()), // taken off the voucher; given back if the payment fails
  })
    .index("by_checkoutRequestId", ["checkoutRequestId"])
    .index("by_clientId_and_day", ["clientId", "day"])
    .index("by_collectionId", ["collectionId"])
    .index("by_merchantId_and_day", ["merchantId", "day"])
    .index("by_accountReference", ["accountReference"])
    .index("by_transactionCode", ["transactionCode"])
    .index("by_refKind_and_refId", ["refKind", "refId"]),

  ttTickets: defineTable({
    paymentId: v.id("ttPayments"),
    collectionId: v.id("ttCollections"),
    ticketNo: v.string(),
    label: v.optional(v.string()),
    holderId: v.id("ttUsers"),
    dependentId: v.optional(v.id("ttClientDependents")),
    publicToken: v.optional(v.string()),
    seatLabel: v.optional(v.string()),
    status: v.optional(v.string()), // refunded | cancelled (empty = good)
    comp: v.optional(v.boolean()), // guest ticket
    accessCode: v.optional(v.string()), // livestream
    entriesAllowed: v.number(),
    entriesUsed: v.optional(v.number()),
    inside: v.optional(v.boolean()),
    gate: v.optional(v.string()),
    lastEntryDay: v.optional(v.string()),
    redeemedAt: v.optional(v.string()),
    redeemedBy: v.optional(v.id("ttUsers")),
    transferredFrom: v.optional(v.id("ttUsers")),
  })
    .index("by_accessCode", ["accessCode"])
    .index("by_ticketNo", ["ticketNo"])
    .index("by_holderId", ["holderId"])
    .index("by_paymentId", ["paymentId"])
    .index("by_collectionId", ["collectionId"]),

  /** In-app "Allow" requests (customer approves a business's request from their own wallet). */
  ttApprovals: defineTable({
    paymentId: v.id("ttPayments"),
    clientId: v.id("ttUsers"),
    status: v.string(), // waiting | allowed | declined | expired | mpesa
    decidedAt: v.optional(v.string()),
  })
    .index("by_clientId_and_status", ["clientId", "status"])
    .index("by_paymentId", ["paymentId"]),

  /** Olefi callbacks, so each one is applied once. */
  ttWebhookEvents: defineTable({
    source: v.string(),
    eventKey: v.string(),
    payload: v.string(),
    processed: v.boolean(),
    error: v.optional(v.string()),
    // what Jamii read in the message
    code: v.optional(v.string()), reference: v.optional(v.string()), checkout: v.optional(v.string()), name: v.optional(v.string()), phone: v.optional(v.string()), cents: v.optional(v.number()),
    logId: v.optional(v.id("ttMoneyLog")), checkId: v.optional(v.id("ttPhoneChecks")),
  }).index("by_eventKey", ["eventKey"]).index("by_logId", ["logId"]).index("by_checkId", ["checkId"]),

  /** Every movement of money: the person's receipt, the business's wallet activity and the admin's Olefi report (core/money.ts). */
  ttMoneyLog: defineTable({
    ref: v.string(), // Olefi's CheckoutRequestID, or our own TT... reference for money out
    dir: v.string(), // in | out, seen from the person
    kind: v.string(), // topup | payment | send | bill | received | request | refund | check | unmatched
    title: v.string(),
    cents: v.number(),
    status: v.string(), // pending | success | failed
    mode: v.string(), // test | sandbox | live
    reference: v.optional(v.string()), // our reference inside Olefi's messages (BillRefNumber)
    userId: v.optional(v.id("ttUsers")),
    merchantId: v.optional(v.id("ttMerchants")),
    paymentId: v.optional(v.id("ttPayments")),
    wallet: v.optional(v.boolean()), // it changed a Jamii Wallet's balance
    code: v.optional(v.string()), // Olefi transaction code
    thirdCode: v.optional(v.string()), // M-Pesa or Airtel code
    payerName: v.optional(v.string()), // as Olefi gave it
    payerPhone: v.optional(v.string()),
    payeeName: v.optional(v.string()),
    payeeTo: v.optional(v.string()), // phone, till or wallet number
    channel: v.optional(v.string()),
    why: v.optional(v.string()),
    doneAt: v.optional(v.string()),
  })
    .index("by_ref", ["ref"])
    .index("by_reference", ["reference"])
    .index("by_code", ["code"])
    .index("by_userId", ["userId"])
    .index("by_merchantId", ["merchantId"])
    .index("by_kind", ["kind"])
    .index("by_status", ["status"]),

  /**
   * Money out of a wallet (bill, transfer, payout, refund) or a wallet opening, waiting for Olefi's answer.
   * The answer is passed to jamii/<area>/hooks:onMoneyOut or :onOnboarding (see core/moneyOut.ts).
   */
  ttPayRequests: defineTable({
    ref: v.string(), // transaction reference (money out) or requestId (onboarding)
    kind: v.string(), // out | in | onboarding
    area: v.string(),
    refId: v.string(), // the area's own record id
    account: v.optional(v.string()), // the Jamii Wallet it goes into or comes out of
    cents: v.optional(v.number()),
    status: v.string(), // pending | success | failed
    resultDesc: v.optional(v.string()),
  }).index("by_ref", ["ref"]),

  // ---------------- the Jamii Wallet book (core/ledger.ts) ----------------
  /** What is in each Jamii Wallet now. Changed only by core/ledger.ts, together with its lines. */
  ttWallets: defineTable({
    number: v.string(), // the person's or business's waasAccount
    mode: v.string(), // test | sandbox | live: separate books
    cents: v.number(), // never below zero
  }).index("by_number_and_mode", ["number", "mode"]),
  /** Two lines for every movement; together they are zero. Never changed and never deleted. */
  ttLedger: defineTable({
    ref: v.string(),
    mode: v.string(),
    number: v.string(), // a wallet number, or OLEFI | TRANSIT | ESCROW | SUSPENSE
    cents: v.number(), // + into it, - out of it
    after: v.optional(v.number()), // the wallet's balance after this line
    kind: v.string(), // in | out | hold | back | wallet | payment | escrow | release | refund
    note: v.optional(v.string()),
    day: v.string(),
  }).index("by_ref", ["ref"]).index("by_number_and_mode", ["number", "mode"]).index("by_mode", ["mode"]),
  /** The daily sum of the whole book. */
  ttLedgerChecks: defineTable({
    mode: v.string(), atOlefi: v.number(), transit: v.number(), escrow: v.number(), suspense: v.number(), wallets: v.number(), lines: v.number(), off: v.number(),
  }).index("by_mode", ["mode"]),
  /** WhatsApp messages waiting to leave, and the last 90 days of sent ones (core/reawap.ts). Codes are never kept here. */
  ttOutbox: defineTable({
    phone: v.string(), text: v.string(), code: v.optional(v.boolean()), status: v.string(), // waiting | sending | sent | failed | off
    tries: v.number(), dueAt: v.number(), reawapId: v.optional(v.string()), tick: v.optional(v.string()), why: v.optional(v.string()), // tick: sent | delivered | read | failed
  }).index("by_status_and_dueAt", ["status", "dueAt"]).index("by_reawapId", ["reawapId"]),
  ttOutboxLock: defineTable({ until: v.number() }),
  /** ID papers sent to open a wallet with full limits, for a Jamii admin to check. */
  ttKycPapers: defineTable({
    requestId: v.string(), area: v.string(), // wallet (a person) | business
    refId: v.string(), name: v.string(), phone: v.optional(v.string()), idNumber: v.optional(v.string()),
    files: v.array(v.object({ label: v.string(), storageId: v.id("_storage"), type: v.string() })),
    status: v.string(), // waiting | approved | rejected
    by: v.optional(v.id("ttUsers")), why: v.optional(v.string()), decidedAt: v.optional(v.string()),
  }).index("by_status", ["status"]).index("by_requestId", ["requestId"]),
};