import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional, B = v.boolean(), U = v.id("ttUsers"), E = v.id("ttEventsEvents");
/** Jamii "events" tables: community events, who is going, tickets, group payments and sponsors. */
export const jamiiEventsTables = {
  ttEventsEvents: defineTable({
    creatorId: U, title: S, description: O(S), category: S, startsAt: S, endsAt: O(S), overAt: S, venue: O(S), coverUrl: O(S), cents: N, capacity: O(N), status: S, // active | cancelled
    merchantId: O(v.id("ttMerchants")), collectionId: O(v.id("ttCollections")), contactPhone: O(S), contactEmail: O(S), sponsorsOn: B, guidelines: O(S), slots: v.array(v.object({ id: S, title: S, description: O(S), amount: O(N), quantity: N, perks: O(S) })),
    tiers: O(v.array(v.object({ id: S, name: S, cents: N, capacity: O(N) }))), // ticket types, cheapest price is also in "cents"
    going: N, here: N, followers: N, posts: N, isDemo: O(B), host: O(S), // examples loaded by the admin
  })
    .index("by_overAt", ["overAt"])
    .index("by_creatorId", ["creatorId"])
    .index("by_isDemo", ["isDemo"])
    .index("by_collectionId", ["collectionId"]),
  ttEventsMembers: defineTable({ eventId: E, userId: U, status: S, hereAt: O(S) }) // going | paid | pending_payment
    .index("by_eventId_and_userId", ["eventId", "userId"])
    .index("by_userId", ["userId"]),
  ttEventsFollows: defineTable({ eventId: E, userId: U })
    .index("by_eventId_and_userId", ["eventId", "userId"])
    .index("by_userId", ["userId"]),
  ttEventsTickets: defineTable({ eventId: E, userId: U, phone: S, paidBy: U, groupId: O(v.id("ttEventsGroups")), code: S, status: S, checkedInAt: O(S), entries: N, lastEntryAt: O(S), seen: B, tier: O(S) }) // paid | free | pending | cancelled
    .index("by_eventId_and_userId", ["eventId", "userId"])
    .index("by_userId_and_seen", ["userId", "seen"])
    .index("by_code", ["code"]),
  ttEventsGroups: defineTable({ eventId: E, payerId: U, people: v.array(U), cents: N, tier: O(S), status: S, paymentId: O(v.id("ttPayments")), paidAt: O(S) }).index("by_payerId", ["payerId"]),
  ttEventsSponsors: defineTable({ eventId: E, slotId: O(S), userId: U, orgName: S, contactName: S, phone: S, email: O(S), offer: S, amount: O(N), status: S, note: O(S), chatId: O(v.id("ttSocialChats")) })
    .index("by_eventId", ["eventId"])
    .index("by_userId_and_eventId", ["userId", "eventId"]),
};