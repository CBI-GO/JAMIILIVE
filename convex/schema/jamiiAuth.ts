import { defineTable } from "convex/server";
import { v } from "convex/values";

/** Jamii accounts and sign-in (moved from PostgreSQL `users` + `clients`, `otps`, `phone_verifications`). */
export const jamiiAuthTables = {
  ttUsers: defineTable({
    phone: v.string(), // 2547XXXXXXXX
    name: v.string(),
    roles: v.array(v.string()), // client | merchant | agent | admin (small, fixed set)
    status: v.string(), // active | suspended
    email: v.optional(v.string()), // lower case
    emailVerifiedAt: v.optional(v.string()),
    isDemo: v.optional(v.boolean()), // an example person from seedData.ts: cannot sign in, removed with the examples
    username: v.optional(v.string()),
    usernameLower: v.optional(v.string()),
    verifiedAt: v.optional(v.string()),
    verifiedName: v.optional(v.string()),
    accountType: v.optional(v.string()),
    pinHash: v.optional(v.string()),
    pinFails: v.number(),
    pinLockedUntil: v.optional(v.string()),
    phoneVerifiedAt: v.optional(v.string()),
    phoneProof: v.optional(v.string()), // whatsapp (also sms, kes1: old proofs) | screen (only while testing: asked again when real money starts)
    nameStatus: v.optional(v.string()), // paid (Olefi gave it) | typed (an admin checks it) | approved | rejected
    googleSub: v.optional(v.string()),
    googleEmail: v.optional(v.string()),
    lastLoginAt: v.optional(v.string()),
    // client profile
    lang: v.string(),
    locale: v.optional(v.string()), // en | sw | so | ki | luo
    qrCode: v.string(),
    referralCode: v.string(),
    referredBy: v.optional(v.id("ttUsers")),
    campaignCode: v.optional(v.string()),
    networkCode: v.string(),
    maxPerTxn: v.number(), // KES, whole shillings
    dailyLimit: v.number(),
    // payment preferences (Settings)
    promptsEnabled: v.optional(v.boolean()),
    consentAt: v.optional(v.string()),
    receiptChannel: v.optional(v.string()), // sms | whatsapp | both
    paySource: v.optional(v.string()), // ask | wallet | mpesa
    nopinLimit: v.optional(v.number()), // KES, "Allow" without PIN up to this
    nopinConsentAt: v.optional(v.string()),
    nopinDaily: v.optional(v.number()), // KES a day that may go without a PIN
    payPhone: v.optional(v.string()), // another number that gets the M-Pesa prompts (confirmed by WhatsApp code)
    quickItems: v.optional(v.array(v.string())), // Home quick buttons, max 24
    // safety
    frozenAt: v.optional(v.string()),
    trustedPhone: v.optional(v.string()),
    deletedAt: v.optional(v.string()),
    // customer's own Jamii Wallet (Wallet and payments)
    waasAccount: v.optional(v.string()),
    waasStatus: v.optional(v.string()), // none | signup_sent | active
    waasRequestId: v.optional(v.string()),
    walletKycStatus: v.optional(v.string()), // none | submitted | approved | rejected
    pausedUntil: v.optional(v.string()), // prompts paused for safety
    idLast4: v.optional(v.string()),
    idHash: v.optional(v.string()), // scrambled ID number, to stop one ID on two phones
    kes1Owed: v.optional(v.boolean()), // not used any more
    points: v.optional(v.number()), // 1 point for every KES 100 paid
    totpSecret: v.optional(v.string()), // two-step sign-in (authenticator app)
    totpOn: v.optional(v.boolean()),
    totpStep: v.optional(v.number()), // last code used, so a code works once
    totpFails: v.optional(v.number()),
    totpLockedUntil: v.optional(v.string()),
    adminPerms: v.optional(v.array(v.string())), // support | finance | compliance | auditor; empty = everything
  })
    .index("by_idHash", ["idHash"])
    .index("by_waasAccount", ["waasAccount"])
    .index("by_nameStatus", ["nameStatus"])
    .index("by_phone", ["phone"])
    .index("by_qrCode", ["qrCode"])
    .index("by_googleSub", ["googleSub"])
    .index("by_usernameLower", ["usernameLower"])
    .index("by_email", ["email"])
    .index("by_referralCode", ["referralCode"]),

  ttOtps: defineTable({
    phone: v.string(),
    purpose: v.string(),
    codeHash: v.string(),
    proof: v.optional(v.string()), // sms | screen
    expiresAt: v.string(),
    attempts: v.number(),
    consumedAt: v.optional(v.string()),
  }).index("by_phone_and_purpose", ["phone", "purpose"]),

  /** A proven phone number, waiting for names + PIN. */
  ttPhoneChecks: defineTable({
    phone: v.string(),
    purpose: v.string(), // signup | pin_reset | verify
    method: v.string(), // whatsapp | screen
    userId: v.optional(v.id("ttUsers")), toWallet: v.optional(v.boolean()), // verify: a signed-in person; the KSh 1 goes straight into their own wallet
    tokenHash: v.string(),
    expiresAt: v.string(),
    consumedAt: v.optional(v.string()),
    // the KSh 1 prompt (empty for codes)
    status: v.optional(v.string()), // pending | paid | failed
    reference: v.optional(v.string()), checkoutRequestId: v.optional(v.string()), networkCode: v.optional(v.string()), code: v.optional(v.string()),
    name: v.optional(v.string()), nameFrom: v.optional(v.string()), // ipn | result | lookup | test
    resultDesc: v.optional(v.string()), paidAt: v.optional(v.string()), nameDone: v.optional(v.boolean()), // we stopped waiting for a name
  }).index("by_phone", ["phone"]).index("by_reference", ["reference"]).index("by_checkoutRequestId", ["checkoutRequestId"]),
  /** Short pass that proves this device signed in with Google (30 minutes). */
  ttGooglePasses: defineTable({
    tokenHash: v.string(),
    sub: v.string(),
    email: v.optional(v.string()),
    emailVerified: v.boolean(),
    name: v.optional(v.string()),
    expiresAt: v.string(),
  }).index("by_tokenHash", ["tokenHash"]),

  /** Jamii sessions (the app keeps the token in tt_token). */
  ttSessions: defineTable({
    tokenHash: v.string(),
    userId: v.id("ttUsers"),
    expiresAt: v.string(),
    lockedAt: v.optional(v.string()), // 5 minutes without use: opens nothing until the PIN is typed
    pre: v.optional(v.boolean()), // PIN was right, the authenticator code is still missing: opens nothing
    // which phone or computer (shown in Settings → Devices, so a person can sign one out)
    deviceId: v.optional(v.string()), // random id kept on the device (all Jamii apps on one Android phone share it)
    device: v.optional(v.string()), // "Android - Chrome", "iPhone - Safari"
    app: v.optional(v.string()), // the Jamii app it was last used in (onea, getgo…)
    lastSeenAt: v.optional(v.string()), // updated at most every 10 minutes
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_userId", ["userId"]),

  // Unsent work kept on the server, so a long form survives refresh, a lost connection or another device
  ttDrafts: defineTable({ userId: v.id("ttUsers"), key: v.string(), data: v.string(), at: v.number() })
    .index("by_userId_and_key", ["userId", "key"]),

  // One save per Idempotency-Key: a retried request gets the first answer instead of saving twice
  ttIdem: defineTable({ keyHash: v.string(), state: v.string(), status: v.optional(v.number()), body: v.optional(v.string()), at: v.number() }) // state: busy | done
    .index("by_keyHash", ["keyHash"]),

  // Jamii Hub: a person's own tasks, notes and reminders (times in ms; due is a Nairobi date or date-time)
  ttHubItems: defineTable({
    userId: v.id("ttUsers"),
    kind: v.string(), // task | note | reminder
    title: v.string(),
    body: v.optional(v.string()),
    status: v.string(), // todo | doing | done
    priority: v.number(), // 0 none · 1 low · 2 medium · 3 high
    due: v.optional(v.string()), // "2026-12-24" or "2026-12-24T09:00"
    repeat: v.optional(v.string()), // daily | weekly | monthly
    folder: v.optional(v.string()),
    tags: v.optional(v.array(v.string())),
    pinned: v.optional(v.boolean()),
    archived: v.boolean(),
    remindAt: v.optional(v.number()), // when to send the reminder notice
    remindedAt: v.optional(v.number()),
    doneAt: v.optional(v.number()),
    updatedAt: v.number(),
  })
    .index("by_userId_and_updatedAt", ["userId", "updatedAt"])
    .index("by_remindAt", ["remindAt"]),

  // Admin Centre: tasks, incidents, feature tests, releases and knowledge-base pages (Jamii admins only)
  ttAdminItems: defineTable({
    kind: v.string(), // task | incident | test | release | kb
    title: v.string(),
    body: v.optional(v.string()),
    status: v.string(), // per kind (see convex/jamii/hub.ts)
    priority: v.optional(v.number()),
    area: v.optional(v.string()), // module or page it is about
    version: v.optional(v.string()),
    assigneeId: v.optional(v.id("ttUsers")),
    due: v.optional(v.string()),
    createdBy: v.id("ttUsers"),
    log: v.array(v.object({ at: v.number(), by: v.id("ttUsers"), text: v.string() })),
    updatedAt: v.number(),
  }).index("by_kind_and_updatedAt", ["kind", "updatedAt"]),

  // Jamii apps a person has on a home screen (each installed app reports itself when it opens)
  ttAppInstalls: defineTable({ userId: v.id("ttUsers"), app: v.string(), deviceId: v.string(), device: v.optional(v.string()), lastOpenAt: v.string() })
    .index("by_userId_and_deviceId_and_app", ["userId", "deviceId", "app"]),

  ttReferrals: defineTable({
    referrerId: v.id("ttUsers"),
    refereeId: v.id("ttUsers"),
    reward: v.number(),
    status: v.optional(v.string()), // pending (default) | earned | paid
  })
    .index("by_status", ["status"])
    .index("by_refereeId", ["refereeId"])
    .index("by_referrerId", ["referrerId"]),

  ttNotices: defineTable({
    userId: v.id("ttUsers"),
    title: v.string(),
    body: v.optional(v.string()),
    link: v.optional(v.string()),
    readAt: v.optional(v.string()),
  })
    // newest-first list of all notices; the readAt index serves unread counts
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_userId", ["userId"])
    .index("by_userId_and_readAt", ["userId", "readAt"]),

  // Web push: one subscription per phone or computer, shared by every Jamii app on it (one account, one PIN)
  ttPushSubs: defineTable({
    userId: v.id("ttUsers"),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    app: v.optional(v.string()), // the app it was switched on from (onea, getgo, market…)
    ua: v.optional(v.string()),
  })
    .index("by_userId", ["userId"])
    .index("by_endpoint", ["endpoint"]),
  // how far the push sender has read ttNotices
  ttPushCursor: defineTable({ key: v.string(), at: v.number() }).index("by_key", ["key"]),
  // pushes that are not notices (chat messages, reactions, calls): sent once, then deleted
  ttPushQueue: defineTable({ userId: v.id("ttUsers"), title: v.string(), body: v.optional(v.string()), link: v.optional(v.string()), tag: v.optional(v.string()) }),

  ttAudit: defineTable({
    userId: v.optional(v.id("ttUsers")),
    action: v.string(),
    entity: v.string(),
    entityId: v.string(),
    meta: v.optional(v.string()), // JSON
  }).index("by_userId", ["userId"]),
};