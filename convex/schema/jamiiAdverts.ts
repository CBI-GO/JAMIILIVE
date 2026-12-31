/** One advert system for all of Jamii, and paid endorsements (convex/jamii/adverts). */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional, U = v.id("ttUsers"), HOLD = v.object({ ref: S, account: S, mode: S });
export const jamiiAdvertsTables = {
  /** What the advert says. Where and how long it runs is in ttAdRuns: one line for each place, each with its own money. */
  ttAdverts: defineTable({
    byId: U, merchantId: v.id("ttMerchants"), title: S, body: O(S), image: O(S), button: S, to: S, county: O(S), topic: O(S), offer: O(S), cents: N,
    status: S, // asked | on | refused
    note: O(S),
  }).index("by_merchantId", ["merchantId"]).index("by_byId", ["byId"]).index("by_status", ["status"]),
  ttAdRuns: defineTable({
    advertId: v.id("ttAdverts"), place: S, // home | feed | market | search | live | news | station
    channelId: O(v.id("ttSocialChannels")), rate: O(S), qty: N /* days on Jamii, plays on a station */, eachCents: N, cents: N,
    status: S, // asked | on | done | refused | stopped
    from: O(S), to: O(S), seen: N, taps: N, plays: N, hold: HOLD, note: O(S),
  }).index("by_advertId", ["advertId"]).index("by_place_and_status", ["place", "status"]).index("by_channelId_and_status", ["channelId", "status"]).index("by_status_and_to", ["status", "to"]),
  ttAdPrices: defineTable({ place: S, cents: N }).index("by_place", ["place"]),
  /** A business pays a person or creator to endorse it. The post must say it is paid. */
  ttAdDeals: defineTable({
    merchantId: v.id("ttMerchants"), byId: U, creatorId: U, brief: S, cents: N, due: O(S), status: S, // offered | accepted | posted | paid | declined | cancelled | problem
    postId: O(v.id("ttSocialPosts")), hold: HOLD, autoAt: O(N), why: O(S),
  }).index("by_merchantId", ["merchantId"]).index("by_creatorId", ["creatorId"]).index("by_status", ["status"]).index("by_postId", ["postId"]),
};
