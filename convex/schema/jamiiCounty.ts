import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional, B = v.boolean(), U = v.id("ttUsers"), M = v.id("ttMerchants"), P = v.id("ttPayments"), L = v.id("ttCollections"), Z = v.id("ttCountyZones");
/** Street parking by zone, season stickers, penalties (counties) and private parking lots (malls, hospitals). Money is whole cents; times are ISO text. */
export const jamiiCountyTables = {
  ttCountyZones: defineTable({ merchantId: M, code: S, name: S, hourCents: O(N), dayCents: N, maxHours: O(N), startHour: N, endHour: N, freeDays: v.array(N), freeDates: v.array(S), active: B })
    .index("by_merchantId", ["merchantId"])
    .index("by_code", ["code"]),
  ttCountyStreet: defineTable({ merchantId: M, zoneId: Z, plate: S, phone: S, hours: O(N), cents: N, status: S, startAt: O(S), endAt: O(S), paymentId: O(P) }) // pending | active | failed
    .index("by_merchantId_and_plate_and_endAt", ["merchantId", "plate", "endAt"])
    .index("by_zoneId_and_endAt", ["zoneId", "endAt"])
    .index("by_zoneId_and_startAt", ["zoneId", "startAt"]),
  ttCountyPasses: defineTable({ merchantId: M, collectionId: O(L), kind: S, plate: S, userId: O(U), code: S, status: S, validFrom: O(S), validTo: O(S), period: S, days: N, paymentId: O(P) }) // county_season | lot_monthly; pending | active
    .index("by_code", ["code"])
    .index("by_merchantId_and_kind", ["merchantId", "kind"])
    .index("by_collectionId", ["collectionId"])
    .index("by_merchantId_and_plate", ["merchantId", "plate"]),
  ttCountyPenalties: defineTable({ merchantId: M, zoneId: O(Z), plate: S, officerId: U, cents: N, reason: S, photo: O(S), clamped: B, code: S, status: S, lat: O(N), lng: O(N), paidAt: O(S), paymentId: O(P), waivedBy: O(U), waiveReason: O(S) }) // unpaid | paid | waived
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes -- newest first
    .index("by_merchantId", ["merchantId"])
    .index("by_merchantId_and_plate", ["merchantId", "plate"])
    .index("by_code", ["code"]),
  ttCountyStays: defineTable({ merchantId: M, collectionId: L, plate: S, userId: O(U), passId: O(v.id("ttCountyPasses")), inside: B, paidAt: O(S), paidCents: N, freeMinutes: N, exitAt: O(S), entryBy: O(U), exitBy: O(U) })
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes -- cars in the order they came
    .index("by_collectionId", ["collectionId"])
    .index("by_collectionId_and_inside", ["collectionId", "inside"])
    .index("by_collectionId_and_plate", ["collectionId", "plate"]),
  ttCountyValidators: defineTable({ merchantId: M, collectionId: L, name: S, code: S, minutes: N, monthlyLimit: O(N), active: B })
    .index("by_collectionId", ["collectionId"])
    .index("by_code", ["code"]),
  ttCountyValidations: defineTable({ validatorId: v.id("ttCountyValidators"), stayId: v.id("ttCountyStays"), minutes: N })
    .index("by_validatorId", ["validatorId"])
    .index("by_stayId", ["stayId"]),
};