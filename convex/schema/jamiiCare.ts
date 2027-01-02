import { defineTable } from "convex/server";
import { v } from "convex/values";

/** Moderators and error alerts (convex/jamii/care). Reports themselves are rows of ttSocialFlags. */
export const jamiiCareTables = {
  ttModerators: defineTable({ userId: v.id("ttUsers"), byId: v.id("ttUsers") }).index("by_userId", ["userId"]),
  /** One row for each different problem, not for each time it happened. No names, numbers or ids of people. */
  ttErrors: defineTable({
    key: v.string(), kind: v.string(), // screen | script | server | test
    message: v.string(), place: v.string(), stack: v.optional(v.string()), app: v.optional(v.string()),
    count: v.number(), firstAt: v.number(), lastAt: v.number(), alertAt: v.optional(v.number()), alerted: v.number(), // alerted: the count when the owner was last told
    status: v.string(), // open | fixed | muted
  })
    .index("by_key", ["key"])
    .index("by_firstAt", ["firstAt"])
    .index("by_alertAt", ["alertAt"])
    .index("by_lastAt", ["lastAt"])
    .index("by_status_and_lastAt", ["status", "lastAt"]),
  /** One row: who runs Jamii, as the owner wrote it at /admin/legal. Shown to everybody at /company. */
  ttLegalCompany: defineTable({
    name: v.optional(v.string()), regNo: v.optional(v.string()), address: v.optional(v.string()), email: v.optional(v.string()), phone: v.optional(v.string()),
    dataPerson: v.optional(v.string()), dataEmail: v.optional(v.string()), odpcNo: v.optional(v.string()), taxPin: v.optional(v.string()), licences: v.optional(v.string()), at: v.number(), byId: v.id("ttUsers"),
  }),
  /** Requests about rights and the law, also from people without an account (/legal/ask). */
  ttLegalAsks: defineTable({
    ref: v.string(), kind: v.string(), name: v.string(), contact: v.string(), phone: v.optional(v.string()), address: v.optional(v.string()),
    link: v.optional(v.string()), work: v.optional(v.string()), text: v.string(), signed: v.optional(v.string()), userId: v.optional(v.id("ttUsers")),
    dueAt: v.number(), status: v.string(), // open | done
    note: v.optional(v.string()), doneAt: v.optional(v.number()),
  })
    .index("by_status_and_dueAt", ["status", "dueAt"])
    .index("by_contact", ["contact"]),
};
