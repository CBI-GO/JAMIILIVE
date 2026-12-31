import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional, B = v.boolean(), U = v.id("ttUsers"), M = v.id("ttMerchants");
/** Insurance and pension plans, farmers' co-ops, credit reports, pilot dashboard links. Money is whole cents; days are YYYY-MM-DD in Nairobi. */
export const jamiiCoverTables = {
  ttCoverPartners: defineTable({ kind: S, name: S, product: S, about: O(S), benefit: O(S), amounts: v.array(N), forWho: S, payType: S, payCode: S, active: B, isDemo: O(B) }), // insurance | pension; amounts in KES
  ttCoverPlans: defineTable({ userId: U, partnerId: v.id("ttCoverPartners"), cents: N, frequency: S, memberNo: S, beneficiary: O(S), status: S, nextDue: S, triedDay: O(S), busy: B, paidCents: N, paidCount: N, missed: N, lastPaidAt: O(S) }) // active | paused | cancelled
    .index("by_userId", ["userId"])
    .index("by_partnerId", ["partnerId"])
    .index("by_status_and_nextDue", ["status", "nextDue"]),
  ttCoverPayments: defineTable({ planId: v.id("ttCoverPlans"), cents: N, status: S, reference: O(S), note: O(S) }).index("by_planId", ["planId"]), // sending | paid | failed
  ttCoopMembers: defineTable({ merchantId: M, phone: S, name: S, memberNo: S, idNumber: O(S), crops: v.array(S), centre: O(S), active: B, unpaid: N })
    .index("by_merchantId_and_phone", ["merchantId", "phone"])
    .index("by_merchantId_and_memberNo", ["merchantId", "memberNo"])
    .index("by_phone", ["phone"]),
  ttCoopRates: defineTable({ merchantId: M, crop: S, grade: S, unit: S, cents: N }).index("by_merchantId_and_crop_and_grade", ["merchantId", "crop", "grade"]),
  ttCoopDeliveries: defineTable({ merchantId: M, memberId: v.id("ttCoopMembers"), crop: S, grade: S, qty: N, unit: S, rateCents: N, cents: N, centre: O(S), receiptNo: S, byId: U, payoutId: O(v.id("ttCoopPayouts")) })
    .index("by_merchantId", ["merchantId"])
    .index("by_memberId_and_payoutId", ["memberId", "payoutId"]),
  ttCoopPayouts: defineTable({ merchantId: M, label: S, levyPct: N, cents: N, members: N, status: S, createdBy: U, paidAt: O(S) }).index("by_merchantId", ["merchantId"]), // draft | sending | paid | partly
  ttCoopLines: defineTable({ payoutId: v.id("ttCoopPayouts"), memberId: v.id("ttCoopMembers"), grossCents: N, levyCents: N, netCents: N, status: S, reference: O(S), note: O(S) }) // pending | sending | sent | failed
    .index("by_payoutId", ["payoutId"])
    .index("by_memberId", ["memberId"]),
  ttCreditPartners: defineTable({ name: S, kind: S, products: S, about: O(S), contact: O(S), active: B, shares: N, isDemo: O(B) }),
  ttCreditShares: defineTable({ userId: U, partnerId: v.id("ttCreditPartners"), token: S, purpose: O(S), score: N, report: S, expiresAt: S, revokedAt: O(S), viewedAt: O(S) })
    .index("by_userId", ["userId"])
    .index("by_token", ["token"]),
  ttPilotLinks: defineTable({ token: S, label: S, createdBy: U, expiresAt: S, views: N }).index("by_token", ["token"]),
};