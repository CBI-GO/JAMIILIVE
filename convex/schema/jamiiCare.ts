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
};
