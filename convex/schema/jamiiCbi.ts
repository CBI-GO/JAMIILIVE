/** CBI, Jamii's own brain for the feed: what each person chose, and today's clips from the open channels of TV stations (convex/jamii/cbi). */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional;
export const clipShape = v.object({ id: S, src: S, by: S, topic: S, title: S, text: O(S), at: N, views: N, home: O(v.boolean()), short: O(v.boolean()), show: O(v.boolean()) });
export const jamiiCbiTables = {
  ttCbiPeople: defineTable({ userId: v.id("ttUsers"), picks: v.array(S), style: O(S), plainAds: O(v.boolean()), /** when the person said yes to adverts that follow what they like; empty: no */ fitAds: O(N), at: N }).index("by_userId", ["userId"]),
  /** One person and one advert: how often, and "Hide this advert". Only CBI reads it; the advertiser gets totals (cbi/adverts.ts). */
  ttCbiAds: defineTable({ userId: v.id("ttUsers"), ad: S, day: S, today: N, total: N, taps: N, hidden: O(v.boolean()) }).index("by_userId_and_ad", ["userId", "ad"]).index("by_hidden", ["hidden"]),
  /** One row: what the owner set at /admin/cbi. */
  ttCbiRules: defineTable({ cap: N, every: N, off: v.array(S), at: N, byId: v.id("ttUsers") }),
  /** One row with everything, written again every 20 minutes: a visitor then costs one small read. */
  ttCbiWire: defineTable({ at: N, items: v.array(clipShape) }),
};
