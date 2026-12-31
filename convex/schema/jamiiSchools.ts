import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional, B = v.boolean(), U = v.id("ttUsers"), M = v.id("ttMerchants"), P = v.id("ttSchoolsPeople"), C = v.id("ttSchoolsClasses"), J = v.id("ttSchoolsSubjects"), T = v.id("ttSchoolsPeriods");
/** Jamii "schools" tables: learners (or patients, guests, members), classes, timetable, fees, gate, canteen, marks, parents' portal. Money is whole cents. */
export const jamiiSchoolsTables = {
  ttSchoolsPeople: defineTable({
    merchantId: M, type: S, name: S, refNo: O(S), refKey: O(S), classId: O(C), gender: O(S), dob: O(S), idNumber: O(S), phone: O(S), photoUrl: O(S), kycStatus: S, kyc: S, qr: S, status: S, inside: B, notes: O(S), // active | left
    upi: O(S), birthCertNo: O(S), assessmentNo: O(S), pathway: O(S), boarding: O(B), medical: O(S), consentBy: O(S), consentAt: O(S),
    pinHash: O(S), pinFails: O(N), pinLockedUntil: O(S), dependentId: O(v.id("ttClientDependents")),
    billed: N, paid: N, canteen: N, // running totals, so a balance never needs adding up
  })
    .index("by_merchantId_and_status", ["merchantId", "status"])
    .index("by_classId_and_status", ["classId", "status"])
    .index("by_qr", ["qr"])
    .index("by_merchantId_and_refKey", ["merchantId", "refKey"])
    .index("by_merchantId_and_upi", ["merchantId", "upi"])
    .index("by_dependentId", ["dependentId"]),
  ttSchoolsGuardians: defineTable({ merchantId: M, personId: P, name: S, phone: S, relation: O(S), notify: B, invitedAt: O(S), idNumber: O(S), walletName: O(S), verified: B })
    .index("by_personId", ["personId"])
    .index("by_merchantId_and_phone", ["merchantId", "phone"]),
  ttSchoolsClasses: defineTable({ merchantId: M, name: S, level: O(S), levelCode: O(S), curriculum: O(S), pathway: O(S), stream: O(S), room: O(S), teacherId: O(U), capacity: O(N) }).index("by_merchantId", ["merchantId"]),
  ttSchoolsSubjects: defineTable({ merchantId: M, name: S, code: O(S), color: S }).index("by_merchantId", ["merchantId"]),
  ttSchoolsAssignments: defineTable({ merchantId: M, classId: C, subjectId: J, teacherId: O(U), perWeek: N })
    .index("by_merchantId", ["merchantId"])
    .index("by_classId_and_subjectId", ["classId", "subjectId"]),
  ttSchoolsPeriods: defineTable({ merchantId: M, day: N, idx: N, starts: S, ends: S, kind: S, label: S }).index("by_merchantId_and_day_and_idx", ["merchantId", "day", "idx"]),
  ttSchoolsTimetable: defineTable({ merchantId: M, classId: C, periodId: T, subjectId: J, teacherId: O(U), room: O(S), locked: B })
    .index("by_merchantId", ["merchantId"])
    .index("by_classId_and_periodId", ["classId", "periodId"]),
  ttSchoolsLessons: defineTable({ merchantId: M, classId: C, subjectId: O(J), teacherId: U, onDate: S, periodId: O(T), topic: S, notes: O(S), homework: O(S), status: S })
    .index("by_merchantId_and_onDate", ["merchantId", "onDate"])
    .index("by_classId_and_onDate", ["classId", "onDate"]),
  ttSchoolsShifts: defineTable({ merchantId: M, name: S, starts: S, ends: S, color: S }).index("by_merchantId", ["merchantId"]),
  ttSchoolsRoster: defineTable({ merchantId: M, shiftId: v.id("ttSchoolsShifts"), userId: U, onDate: S }).index("by_merchantId_and_onDate", ["merchantId", "onDate"]),
  ttSchoolsFeeItems: defineTable({ merchantId: M, classId: O(C), term: S, name: S, cents: N, charged: N }).index("by_merchantId", ["merchantId"]),
  ttSchoolsTerms: defineTable({ merchantId: M, term: S, billed: N }).index("by_merchantId_and_term", ["merchantId", "term"]),
  ttSchoolsCharges: defineTable({ merchantId: M, personId: P, feeItemId: O(v.id("ttSchoolsFeeItems")), term: S, name: S, cents: N, byId: O(U) })
    .index("by_personId_and_feeItemId", ["personId", "feeItemId"])
    .index("by_feeItemId", ["feeItemId"]),
  ttSchoolsReceipts: defineTable({ merchantId: M, personId: P, cents: N, method: S, ref: S, note: O(S), paymentId: O(v.id("ttPayments")), payerPhone: O(S), byId: O(U), day: S })
    .index("by_personId", ["personId"])
    .index("by_merchantId_and_day", ["merchantId", "day"])
    .index("by_paymentId", ["paymentId"]),
  ttSchoolsCashbook: defineTable({ merchantId: M, kind: S, category: S, cents: N, note: O(S), byId: U, onDate: S }).index("by_merchantId_and_onDate", ["merchantId", "onDate"]),
  ttSchoolsGate: defineTable({ merchantId: M, personId: O(P), userId: O(U), direction: S, gate: O(S), byId: O(U), notified: N, at: S, day: S })
    .index("by_merchantId_and_day", ["merchantId", "day"])
    .index("by_personId", ["personId"])
    .index("by_merchantId_and_userId", ["merchantId", "userId"]),
  ttSchoolsCanteen: defineTable({ merchantId: M, personId: P, kind: S, cents: N, items: O(S), byId: O(U), paymentId: O(v.id("ttPayments")), day: S }) // sale | topup
    .index("by_merchantId_and_day", ["merchantId", "day"])
    .index("by_personId_and_day", ["personId", "day"])
    .index("by_paymentId", ["paymentId"]),
  ttSchoolsMarks: defineTable({ merchantId: M, personId: P, subjectId: J, term: S, exam: S, score: N, outOf: N, comment: O(S), byId: U }).index("by_personId_and_term_and_subjectId", ["personId", "term", "subjectId"]),
  ttSchoolsUpdates: defineTable({ merchantId: M, title: S, body: S, classId: O(C), sms: B, byId: U }).index("by_merchantId", ["merchantId"]),
  ttSchoolsAttendance: defineTable({ merchantId: M, personId: P, onDate: S, status: S, byId: U }).index("by_personId_and_onDate", ["personId", "onDate"]),
  ttSchoolsNotes: defineTable({ merchantId: M, personId: P, kind: S, title: S, body: O(S), share: B, byId: U }).index("by_personId", ["personId"]),
  ttSchoolsLoans: defineTable({ merchantId: M, personId: P, title: S, code: O(S), dueOn: S, returnedAt: O(S), byId: U })
    .index("by_merchantId", ["merchantId"])
    .index("by_personId", ["personId"]),
  ttSchoolsPickups: defineTable({ merchantId: M, personId: P, name: S, phone: O(S), relation: O(S), idNumber: O(S), photoUrl: O(S), code: S, active: B }).index("by_personId", ["personId"]),
  ttSchoolsExeats: defineTable({ merchantId: M, personId: P, reason: S, leavesAt: S, returnsAt: S, code: S, status: S, approvedBy: U, usedOut: O(S), usedIn: O(S) }) // approved | closed
    .index("by_merchantId_and_code", ["merchantId", "code"])
    .index("by_merchantId_and_returnsAt", ["merchantId", "returnsAt"]),
  ttSchoolsVisitors: defineTable({ merchantId: M, name: S, phone: O(S), idNumber: O(S), purpose: O(S), host: O(S), outAt: O(S), byId: U }).index("by_merchantId", ["merchantId"]),
  ttSchoolsAdmissions: defineTable({ merchantId: M, data: S, parentPhone: S, status: S, note: O(S), personId: O(P) }) // new | admitted | declined
    .index("by_merchantId_and_status", ["merchantId", "status"])
    .index("by_merchantId_and_parentPhone", ["merchantId", "parentPhone"]),
  /** What happened, for the live screens. scope: "all", "c:<class>" or "p:<person>". */
  ttSchoolsActivity: defineTable({ merchantId: M, scope: S, personId: O(P), classId: O(C), kind: S, title: S, body: O(S) })
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes -- newest first for the whole school
    .index("by_merchantId", ["merchantId"])
    .index("by_merchantId_and_scope", ["merchantId", "scope"]),
  /** Signed in to the parents' or the students' page. */
  ttSchoolsTokens: defineTable({ tokenHash: S, merchantId: M, phone: O(S), personId: O(P), expiresAt: S }).index("by_tokenHash", ["tokenHash"]),
  ttSchoolsApps: defineTable({ userId: U, merchantId: M }).index("by_userId", ["userId"]),
};