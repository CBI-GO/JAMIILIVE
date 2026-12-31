/** Bookings: hotels, tours, tables, cars, classes, halls, viewings and new products (convex/jamii/book). */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), B = v.boolean(), O = v.optional, U = v.id("ttUsers"), M = v.id("ttMerchants"), HOLD = v.object({ ref: S, account: S, mode: S });
/** The cancelling rule a client agreed to. It stays with the booking when the admin changes the rule later. */
export const RULE = v.object({ freeHours: N, latePct: N, lastHours: N, lastPct: N, lastOk: B });
/** One thing to choose: a room type, a table for four, a car, a class on Tuesdays at 9. */
const OPTION = v.object({
  id: S, name: S, about: O(S), cents: N,
  qty: N, // how many of it there are, or how many places
  people: N, // how many people one of it is for
  minutes: O(N), days: O(v.array(N)), time: O(S), // classes and trips: on which days (0 = Sunday), at what time
  on: B,
});
export const jamiiBookTables = {
  ttBookItems: defineTable({
    merchantId: M, cat: S, sub: S, title: S, about: O(S), county: O(S), area: O(S), lat: O(N), lng: O(N), images: v.array(S), video: O(S),
    facts: v.array(S), house: O(S) /* house rules */, more: v.record(S, S) /* bedrooms, size, year ... */, offer: O(S),
    hours: v.array(v.object({ day: N, from: S, to: S })), ahead: N, closed: v.array(S) /* days that cannot be booked */,
    options: v.array(OPTION), fromCents: N, deposit: O(N) /* percent paid now, new products only */, arrives: O(S) /* new products */,
    on: B, stars: N, reviews: N, booked: N, demo: O(B), words: S,
  }).index("by_on_and_cat", ["on", "cat"]).index("by_merchantId", ["merchantId"]).searchIndex("by_words", { searchField: "words", filterFields: ["on", "cat"] }),
  ttBookings: defineTable({
    itemId: v.id("ttBookItems"), merchantId: M, userId: U, cat: S, title: S, optionId: S, option: S, startsAt: N, endsAt: N, qty: N, people: N, cents: N,
    status: S, // booked | in | done | paid | cancelled | refunded | problem | noshow
    note: O(S), place: O(S), why: O(S), code: S, rule: RULE, terms: N /* version agreed to */, feeCents: O(N),
    paid: N /* paid so far */, hold: O(HOLD), rest: O(HOLD) /* second payment */, restCents: O(N), ready: O(B), autoAt: O(N), told: O(N), demo: O(B),
  }).index("by_itemId_and_startsAt", ["itemId", "startsAt"]).index("by_merchantId_and_startsAt", ["merchantId", "startsAt"]).index("by_userId_and_startsAt", ["userId", "startsAt"]).index("by_status_and_startsAt", ["status", "startsAt"]).index("by_code", ["code"]),
  ttBookSaves: defineTable({ userId: U, itemId: v.id("ttBookItems"), told: O(B) }).index("by_userId_and_itemId", ["userId", "itemId"]).index("by_itemId", ["itemId"]),
  ttBookFollows: defineTable({ userId: U, merchantId: M }).index("by_userId_and_merchantId", ["userId", "merchantId"]).index("by_merchantId", ["merchantId"]),
  /** Only people who booked and went can write one. target = "item:<id>" or "pro:<id>". */
  ttBookReviews: defineTable({ target: S, merchantId: M, userId: U, booking: S, stars: N, text: S, reply: O(S), hidden: B }).index("by_target", ["target"]).index("by_merchantId", ["merchantId"]).index("by_booking", ["booking"]),
  /** One row: every number and word of the booking rules. Admins change them in /admin/bookings. */
  ttBookRules: defineTable({ share: N, freeHours: N, latePct: N, lastHours: N, lastPct: N, lastOk: B, feeTo: S /* business | jamii */, depMin: N, depMax: N, terms: S, byCat: v.record(S, S), version: N, byId: O(U) }),
};
