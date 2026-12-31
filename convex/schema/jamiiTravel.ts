import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional, U = v.id("ttUsers"), B = v.boolean();
const place = v.object({ label: S, lat: N, lng: N });
/** Jamii "travel" tables: drivers, rides, parcels and errands, staff ride accounts, and bus/train/flight seats. Money is whole cents. */
export const jamiiTravelTables = {
  ttTravelDrivers: defineTable({
    userId: U, kind: S, vehicle: S, plate: S, colour: O(S), licenceNo: S, idNumber: S, doesParcels: B, status: S, // pending | active | suspended
    online: B, lat: O(N), lng: O(N), locAt: O(N), trips: N, rating: N, ratings: N,
  })
    .index("by_userId", ["userId"])
    .index("by_online", ["online"])
    .index("by_status", ["status"]),
  /** One ride, parcel or errand. */
  ttTravelJobs: defineTable({
    type: S, // ride | parcel | errand
    ref: S, userId: U, driverId: O(U), offerTo: O(U), offerAt: O(N), declined: v.array(U), kind: O(S), from: place, to: place, km: N, cents: N, pay: S, // wallet | cash
    status: S, // holding | searching | accepted | arrived | on_trip | completed   (parcels: accepted | picked | delivered) | cancelled | no_driver | no_helper | failed
    live: B, feeRef: O(S), budgetRef: O(S), budgetCents: N, budgetReleased: B, startCode: S, dropCode: S, wrong: N, details: O(S), size: O(S), recipientName: O(S), recipientPhone: O(S), trustedId: O(U), proof: O(S),
    paidBy: O(v.id("ttMerchants")), month: S, day: S, timeline: v.array(v.object({ what: S, by: S, at: S })), shareToken: O(S), sosAt: O(S), stars: O(N), comment: O(S), endedAt: O(N), reason: O(S), searchFrom: N,
  })
    .index("by_userId_and_live", ["userId", "live"])
    .index("by_driverId_and_live", ["driverId", "live"])
    .index("by_offerTo", ["offerTo"])
    .index("by_shareToken", ["shareToken"])
    .index("by_paidBy_and_month", ["paidBy", "month"]),
  ttTravelTrusted: defineTable({ userId: U, contactId: U, label: O(S) }).index("by_userId_and_contactId", ["userId", "contactId"]),
  ttTravelTeam: defineTable({ merchantId: v.id("ttMerchants"), userId: U, limitCents: N, active: B })
    .index("by_merchantId_and_userId", ["merchantId", "userId"])
    .index("by_userId", ["userId"]),
  // ---- buses, shuttles, trains, ferries, flights ----
  ttTravelOperators: defineTable({ merchantId: v.id("ttMerchants"), name: S, short: O(S), color: S, kind: S, about: O(S), phone: O(S), offices: v.array(S), rating: N, tripsDone: N }).index("by_merchantId", ["merchantId"]),
  ttTravelFleet: defineTable({ operatorId: v.id("ttTravelOperators"), model: S, layout: S, plate: O(S), amenities: v.array(S) }).index("by_operatorId", ["operatorId"]),
  ttTravelTrips: defineTable({
    operatorId: v.id("ttTravelOperators"), vehicleId: v.id("ttTravelFleet"), from: S, to: S, fromKey: S, toKey: S, departsAt: S, arrivesAt: O(S), cents: N, vipCents: O(N), stops: v.array(S), leavesWhenFull: B, status: S,
  })
    .index("by_departsAt", ["departsAt"])
    .index("by_fromKey_and_departsAt", ["fromKey", "departsAt"])
    .index("by_operatorId_and_departsAt", ["operatorId", "departsAt"]),
  ttTravelSeats: defineTable({ tripId: v.id("ttTravelTrips"), seat: S, bookingId: v.id("ttTravelBookings"), heldUntil: O(N) }) // no heldUntil = paid
    .index("by_tripId_and_seat", ["tripId", "seat"])
    .index("by_bookingId", ["bookingId"]),
  ttTravelBookings: defineTable({
    tripId: v.id("ttTravelTrips"), operatorId: v.id("ttTravelOperators"), userId: U, phone: S, seats: v.array(S), passengers: v.array(v.object({ name: S, phone: O(S), idNo: O(S) })), cents: N, code: S, status: S, // pending | paid | boarded | cancelled | refund_due
    paymentId: O(v.id("ttPayments")), boardedAt: O(S), paidDay: O(S),
  })
    .index("by_tripId", ["tripId"])
    .index("by_userId", ["userId"])
    .index("by_code", ["code"])
    .index("by_operatorId_and_paidDay", ["operatorId", "paidDay"]),
};