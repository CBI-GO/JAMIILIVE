/** CBI, Jamii's own brain for the feed: what each person chose, and today's clips from the open channels of TV stations (convex/jamii/cbi). */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional;
export const clipShape = v.object({ id: S, src: S, by: S, topic: S, title: S, text: O(S), at: N, views: N, home: O(v.boolean()), short: O(v.boolean()), show: O(v.boolean()) });
export const jamiiCbiTables = {
  ttCbiPeople: defineTable({ userId: v.id("ttUsers"), picks: v.array(S), style: O(S), at: N }).index("by_userId", ["userId"]),
  /** One row with everything, written again every 20 minutes: a visitor then costs one small read. */
  ttCbiWire: defineTable({ at: N, items: v.array(clipShape) }),
};
