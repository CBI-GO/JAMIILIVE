// 3. NEW FILE: convex/schema/jamiiPlus.ts
/**
 * Tables added by Batches 5–16. All new: existing records are never changed by this file.
 * Times are ms since 1970 unless the name says otherwise. JSON is kept in string fields named data / cells / fields.
 */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const U = v.id("ttUsers");
const M = v.id("ttMerchants");
const S = v.string();
const N = v.number();
const B = v.boolean();
const O = v.optional;
const step = v.object({ at: N, by: O(U), status: S, note: O(S) });

export const jamiiPlusTables = {
  // ---------------- Batch 5: account recovery ----------------
  /** One-time recovery codes, stored only as hashes. A new set replaces the old one. */
  ttRecoveryCodes: defineTable({ userId: U, codeHash: S, batch: S, usedAt: O(N) })
    .index("by_userId", ["userId"])
    .index("by_codeHash", ["codeHash"]),
  /** "My account is locked or suspended": a request to support, sent without signing in. */
  ttAccountAppeals: defineTable({ phone: S, userId: O(U), message: S, status: S, reply: O(S) }) // open | answered | closed
    .index("by_phone", ["phone"])
    .index("by_status", ["status"]),

  // ---------------- Batch 6: school timetable versions ----------------
  ttTimetableVersions: defineTable({ merchantId: M, name: S, note: O(S), cells: S, cellCount: N, byId: U })
    .index("by_merchantId", ["merchantId"]),

  // ---------------- Batch 7: stock-taking and two-step transfers ----------------
  ttStockTakes: defineTable({
    merchantId: M, branchId: v.id("ttErpBranches"), name: S, status: S, // open | finished | cancelled
    lines: v.array(v.object({ productId: v.id("ttErpProducts"), name: S, sku: S, expected: N, counted: O(N), countedBy: O(U), countedAt: O(N) })),
    createdBy: U, finishedBy: O(U), finishedAt: O(N), note: O(S),
  }).index("by_merchantId", ["merchantId"]),
  ttStockTransfers: defineTable({
    merchantId: M, fromBranchId: v.id("ttErpBranches"), toBranchId: v.id("ttErpBranches"), ref: S, status: S, // in_transit | received | cancelled
    lines: v.array(v.object({ productId: v.id("ttErpProducts"), name: S, qty: N, got: O(N), unitCents: N })),
    dispatchedBy: U, receivedBy: O(U), receivedAt: O(N), note: O(S),
  }).index("by_merchantId", ["merchantId"]),

  // ---------------- Batch 8: marketplace ----------------
  ttMarketQuestions: defineTable({ itemId: v.id("ttMarketItems"), shopId: v.id("ttMarketShops"), userId: U, question: S, answer: O(S), answeredBy: O(U), answeredAt: O(N), hidden: B })
    .index("by_itemId", ["itemId"])
    .index("by_shopId", ["shopId"]),
  ttMarketReturns: defineTable({
    orderId: v.id("ttMarketOrders"), buyerId: U, sellerId: U, shopId: v.id("ttMarketShops"), kind: S, // return | cancel
    reason: S, details: O(S), status: S, // requested | accepted | rejected | received | closed | withdrawn
    history: v.array(step),
  })
    .index("by_buyerId", ["buyerId"])
    .index("by_sellerId", ["sellerId"])
    .index("by_orderId", ["orderId"]),
  ttMarketViews: defineTable({ userId: U, itemId: v.id("ttMarketItems"), at: N })
    .index("by_userId_and_itemId", ["userId", "itemId"])
    .index("by_userId_and_at", ["userId", "at"]),

  // ---------------- Batch 9: trip plans, saved places and parcel recipients ----------------
  ttTripPlans: defineTable({
    userId: U, title: S, from: O(S), to: O(S), startDate: O(S), endDate: O(S),
    items: v.array(v.object({ id: S, kind: S, title: S, day: O(S), time: O(S), note: O(S), link: O(S), done: O(B) })),
    updatedAt: N,
  }).index("by_userId", ["userId"]),
  ttTripShares: defineTable({ planId: v.id("ttTripPlans"), ownerId: U, tokenHash: S, label: O(S), revokedAt: O(N), opened: N })
    .index("by_planId", ["planId"])
    .index("by_tokenHash", ["tokenHash"]),
  ttSavedPlaces: defineTable({ userId: U, kind: S, label: S, address: S, name: O(S), phone: O(S), note: O(S), lat: O(N), lng: O(N), uses: N }) // place | recipient
    .index("by_userId_and_kind", ["userId", "kind"]),

  // ---------------- Batch 10: Onea collections, comment edits, jobs ----------------
  ttSocialCollections: defineTable({ userId: U, name: S, about: O(S) }).index("by_userId", ["userId"]),
  ttSocialCollectionItems: defineTable({ collectionId: v.id("ttSocialCollections"), userId: U, target: S, tags: v.array(S), note: O(S) })
    .index("by_collectionId", ["collectionId"])
    .index("by_userId_and_target", ["userId", "target"]),
  ttSocialCommentEdits: defineTable({ commentId: v.id("ttSocialComments"), userId: U, before: S }).index("by_commentId", ["commentId"]),
  ttSocialJobSaves: defineTable({ userId: U, jobId: v.id("ttSocialJobs") }).index("by_userId_and_jobId", ["userId", "jobId"]),
  ttSocialJobAlerts: defineTable({ userId: U, words: S, location: O(S), jobType: O(S), lastSentAt: N }).index("by_userId", ["userId"]),

  // ---------------- Batch 11: Jamii Chat message reminders ----------------
  ttChatReminders: defineTable({ userId: U, chatId: v.id("ttChats"), messageId: v.id("ttChatMessages"), remindAt: N, note: O(S), sentAt: O(N) })
    .index("by_userId", ["userId"])
    .index("by_sentAt_and_remindAt", ["sentAt", "remindAt"]), // sentAt empty = still waiting

  // ---------------- Batch 12 + 13: personal settings (age limit, AI memory switches) ----------------
  ttPlusPrefs: defineTable({ userId: U, key: S, value: S }).index("by_userId_and_key", ["userId", "key"]),

  // ---------------- Batch 13: AI prompts, memory and projects ----------------
  ttAiPrompts: defineTable({ userId: U, title: S, body: S, folder: O(S), uses: N, updatedAt: N }).index("by_userId", ["userId"]),
  /** merchantId empty = personal memory. Business memory is only ever read for members of that business. */
  ttAiMemory: defineTable({ userId: U, merchantId: O(M), text: S, updatedAt: N }).index("by_userId_and_merchantId", ["userId", "merchantId"]),
  ttAiProjects: defineTable({
    userId: U, name: S, notes: O(S), items: v.array(v.object({ id: S, kind: S, title: S, body: S, at: N })), updatedAt: N,
  }).index("by_userId", ["userId"]),

  // ---------------- Batch 14: field work, public-service requests, event invitations ----------------
  ttFieldTasks: defineTable({
    merchantId: M, agentId: U, title: S, details: O(S), place: O(S), due: O(S), target: O(N), status: S, // open | done | cancelled
    createdBy: U, updatedAt: N,
  })
    .index("by_merchantId", ["merchantId"])
    .index("by_agentId", ["agentId"]),
  ttFieldVisits: defineTable({
    merchantId: M, taskId: O(v.id("ttFieldTasks")), agentId: U, place: S, notes: S, photos: v.array(S), lat: O(N), lng: O(N), count: O(N),
    review: S, reviewNote: O(S), reviewedBy: O(U), reviewedAt: O(N), offlineId: O(S), // review: waiting | approved | rejected
  })
    .index("by_merchantId", ["merchantId"])
    // newest first for one agent (the offlineId index sorts by offlineId instead)
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_agentId", ["agentId"])
    .index("by_taskId", ["taskId"])
    .index("by_agentId_and_offlineId", ["agentId", "offlineId"]),
  ttServiceRequests: defineTable({
    merchantId: M, citizenId: U, ref: S, category: S, title: S, details: S, place: O(S), photos: v.array(S), status: S, // received | in_progress | resolved | closed | rejected
    history: v.array(step), staffNotes: v.array(v.object({ at: N, by: U, text: S })), assigneeId: O(U), updatedAt: N,
  })
    .index("by_merchantId_and_updatedAt", ["merchantId", "updatedAt"])
    .index("by_citizenId", ["citizenId"])
    .index("by_ref", ["ref"]),
  ttEventInvites: defineTable({
    eventId: v.id("ttEventsEvents"), name: S, phone: O(S), category: S, seat: O(S), tokenHash: S, rsvp: S, // pending | yes | no | maybe
    guests: N, note: O(S), respondedAt: O(N), byId: U,
  })
    .index("by_eventId", ["eventId"])
    .index("by_tokenHash", ["tokenHash"]),

  // ---------------- Batch 15: Cloud ----------------
  ttCloudFolders: defineTable({ ownerId: U, parentId: O(v.id("ttCloudFolders")), name: S }).index("by_ownerId", ["ownerId"]),
  ttCloudFiles: defineTable({
    ownerId: U, folderId: O(v.id("ttCloudFolders")), name: S, mime: S,
    versions: v.array(v.object({ storageId: v.id("_storage"), size: N, at: N, by: U, note: O(S) })),
    bytes: N, deletedAt: O(N), updatedAt: N,
  }).index("by_ownerId", ["ownerId"]),
  ttCloudShares: defineTable({ fileId: v.id("ttCloudFiles"), ownerId: U, toUserId: O(U), tokenHash: O(S), canEdit: B, revokedAt: O(N), expiresAt: O(N) })
    .index("by_fileId", ["fileId"])
    .index("by_toUserId", ["toUserId"])
    .index("by_tokenHash", ["tokenHash"]),

  // ---------------- Batch 15: Automation ----------------
  ttAutoRules: defineTable({
    userId: U, name: S, trigger: S, conditions: v.array(v.object({ field: S, op: S, value: S })),
    action: v.object({ kind: S, title: S, body: O(S) }), enabled: B, testMode: B, runs: N, lastRunAt: O(N), updatedAt: N,
  }).index("by_userId_and_trigger", ["userId", "trigger"]),
  ttAutoRuns: defineTable({ ruleId: v.id("ttAutoRules"), userId: U, eventKey: S, test: B, ok: B, detail: S })
    .index("by_ruleId_and_eventKey", ["ruleId", "eventKey"])
    .index("by_userId", ["userId"]),

  // ---------------- Batch 15: Collaboration spaces (teams, families, projects) ----------------
  ttSpaces: defineTable({ name: S, kind: S, ownerId: U, about: O(S), updatedAt: N }), // team | family | project
  ttSpaceMembers: defineTable({ spaceId: v.id("ttSpaces"), userId: U, role: S, status: S, invitedBy: U }) // owner | admin | member; active | invited
    .index("by_userId", ["userId"])
    .index("by_spaceId_and_userId", ["spaceId", "userId"]),
  ttSpaceItems: defineTable({
    spaceId: v.id("ttSpaces"), kind: S, title: S, body: O(S), due: O(S), done: B, assigneeId: O(U), phone: O(S), byId: U, updatedAt: N, // task | note | event | list | contact
  }).index("by_spaceId", ["spaceId"]),

  // ---------------- Batch 15: Custom Module Builder ----------------
  ttModules: defineTable({
    merchantId: M, name: S, about: O(S), version: N, fields: S, // JSON: [{ key, label, type, required, options?, removed? }]
    viewRoles: v.array(S), editRoles: v.array(S), status: S, // active | archived
    history: v.array(v.object({ version: N, fields: S, at: N, by: U, note: O(S) })), updatedAt: N,
  }).index("by_merchantId", ["merchantId"]),
  ttModuleRecords: defineTable({ moduleId: v.id("ttModules"), merchantId: M, version: N, data: S, byId: U, updatedAt: N })
    .index("by_moduleId", ["moduleId"]),

  // ---------------- Batch 15: activity across every module ----------------
  ttActivity: defineTable({ userId: U, merchantId: O(M), area: S, title: S, link: O(S) }).index("by_userId", ["userId"]),

  // ---------------- Batch 16: admin ----------------
  ttFeatureFlags: defineTable({
    key: S, label: S, on: B, audience: S, note: O(S), // everyone | admins | staff
    history: v.array(v.object({ at: N, by: U, on: B, audience: S, note: O(S) })), updatedAt: N,
  }).index("by_key", ["key"]),
  ttJobRuns: defineTable({ job: S, ok: B, detail: S, ms: N }).index("by_job", ["job"]),
};