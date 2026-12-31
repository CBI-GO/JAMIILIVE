/** Professionals and service businesses: what they offer, their hours, bookings and private client files (convex/jamii/pros). */
import { defineTable } from "convex/server";
import { v } from "convex/values";
import { RULE } from "./jamiiBook";

const S = v.string(), N = v.number(), B = v.boolean(), O = v.optional, U = v.id("ttUsers"), M = v.id("ttMerchants");
export const jamiiProsTables = {
  ttPros: defineTable({
    merchantId: M, title: S, about: O(S), photo: O(S), languages: O(S), county: O(S), on: B, demo: O(B), sub: O(S), stars: O(N), reviews: O(N),
    hours: v.array(v.object({ day: N, from: S, to: S })), // day 0 = Sunday, times in Nairobi
    gap: N, // minutes of rest between two bookings
    ahead: N, // how many days ahead people can book
  }).index("by_merchantId", ["merchantId"]).index("by_on", ["on"]),
  ttProServices: defineTable({ proId: v.id("ttPros"), name: S, about: O(S), cents: N, minutes: N, how: S /* video | voice | office | visit */, on: B }).index("by_proId", ["proId"]),
  ttProBookings: defineTable({
    proId: v.id("ttPros"), merchantId: M, serviceId: v.id("ttProServices"), userId: U, service: S, how: S, startsAt: N, endsAt: N, cents: N,
    status: S, // booked | done | paid | cancelled | problem | refunded
    note: O(S), place: O(S), why: O(S), hold: O(v.object({ ref: S, account: S, mode: S })), autoAt: O(N), told: O(N), demo: O(B), rule: O(RULE), terms: O(N), feeCents: O(N), // told: 1 = an hour before, 2 = ten minutes before
  }).index("by_proId_and_startsAt", ["proId", "startsAt"]).index("by_userId_and_startsAt", ["userId", "startsAt"]).index("by_status_and_startsAt", ["status", "startsAt"]),
  /** A client's file: a case, a patient visit, a project. Only the business sees it, except lines it shares with the client. */
  ttProFiles: defineTable({ merchantId: M, userId: O(U), client: S, phone: O(S), title: S, status: S /* open | closed */, at: N }).index("by_merchantId_and_at", ["merchantId", "at"]).index("by_userId", ["userId"]),
  ttProNotes: defineTable({ fileId: v.id("ttProFiles"), byId: U, kind: S /* note | todo | paper */, text: S, url: O(S), due: O(S), done: O(B), shared: B }).index("by_fileId", ["fileId"]),
};
