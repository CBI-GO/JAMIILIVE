/** Quick AI (convex/jamii/ai): how much each person used today, and video jobs that take a while. */
import { defineTable } from "convex/server";
import { v } from "convex/values";

export const jamiiAiTables = {
  ttAiUsage: defineTable({ userId: v.id("ttUsers"), day: v.string(), chat: v.number(), image: v.number(), video: v.number(), search: v.number() })
    .index("by_userId_and_day", ["userId", "day"]),
  ttAiJobs: defineTable({
    userId: v.id("ttUsers"), kind: v.string(), // video
    status: v.string(), // working | done | failed
    prompt: v.string(), url: v.optional(v.string()), error: v.optional(v.string()),
    input: v.optional(v.string()), // JSON of the request
  }).index("by_userId", ["userId"]),
};