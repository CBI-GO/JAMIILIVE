/** Calls to normal phones: people's own SIM numbers in Ji Chat, prices, the phone companies (trunks) and every call. See docs/CALLS.md. */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), B = v.boolean(), O = v.optional, U = v.id("ttUsers");
export const jamiiPhoneTables = {
  /** A SIM number its owner proved with a WhatsApp code. One number rings one account. */
  ttPhoneLinks: defineTable({ number: S, userId: U }).index("by_number", ["number"]).index("by_userId", ["userId"]),
  /** What a person allows: how much calls may take from the wallet in a day (set with the PIN; 0 = off). */
  ttPhonePrefs: defineTable({ userId: U, dailyCents: N, askDay: O(S), asks: O(N), creditCents: O(N), creditMode: O(S), want: O(B) }).index("by_userId", ["userId"]).index("by_want", ["want"]),
  /** One row: the first digits of every free Jamii number, and which network counts as "the same". The owner sets it. */
  ttPhoneShop: defineTable({ series: S, network: S }),
  /** A person's free Jamii number: the series + these 6 digits. A number that was given back rests before somebody else can take it. */
  ttPhoneNumbers: defineTable({ tail: S, userId: O(U), sim: O(S), restUntil: O(N) }).index("by_tail", ["tail"]).index("by_sim", ["sim"]).index("by_userId", ["userId"]),
  /** Minutes for sale. One pot: `same` minutes to the same network, or `other` minutes to the others. */
  ttPhonePacks: defineTable({ name: S, cents: N, same: N, other: N, days: N, on: B }),
  /** Minutes a person has. `left` is in seconds to the same network. */
  ttPhoneBundles: defineTable({ userId: U, ref: S, name: S, same: N, other: N, left: N, until: N, mode: S, by: O(U) }).index("by_userId_and_until", ["userId", "until"]).index("by_ref", ["ref"]),
  /** What people pay for a minute. The longest prefix that fits is used. */
  ttPhoneRates: defineTable({ prefix: S, name: S, cents: N, on: B }).index("by_prefix", ["prefix"]),
  /** Phone companies. "practice" pretends (test money only); "sip" is a real one and works after its connector is added. */
  ttPhoneTrunks: defineTable({ name: S, kind: S, serves: v.array(S), costCents: N, on: B }).index("by_kind", ["kind"]),
  ttPhoneCalls: defineTable({
    userId: U, from: O(S), number: S, place: S, trunkId: v.id("ttPhoneTrunks"), practice: O(B),
    status: S, // ringing | live | ended | missed
    rateCents: N, costCents: N, holdCents: N, mode: S, account: S,
    fromCredit: O(B), bundleId: O(v.id("ttPhoneBundles")), freeSecs: O(N), freeRate: O(N),
    startedAt: N, answeredAt: O(N), endedAt: O(N), seconds: N, cents: N, lastPing: N,
  }).index("by_userId_and_startedAt", ["userId", "startedAt"]).index("by_status_and_startedAt", ["status", "startedAt"]).index("by_startedAt", ["startedAt"]),
  /** One row. testers: who may practise joining with a SIM. odpc: the data protection registration number; without it nobody can send ID photos. */
  ttSimShop: defineTable({ testers: v.array(U), odpc: O(S) }),
  /** Practice SIMs. No ID photo and no whole ID number is ever here. */
  ttSims: defineTable({
    userId: U, kind: S, tries: N, tryDay: O(S), at: N, // kind: esim | card
    tail: O(S), card: O(S), first: O(S), last: O(S), idMask: O(S), second: O(S), puk: O(S), lpa: O(S), liveAt: O(N), blockedAt: O(N),
  }).index("by_userId", ["userId"]).index("by_tail", ["tail"]).index("by_card", ["card"]).index("by_second", ["second"]),
  /** One call to customer care: opened with a code from the person's second number, for a quarter of an hour. */
  ttSimVisits: defineTable({ simId: v.id("ttSims"), staffId: U, why: S, until: O(N) }).index("by_simId", ["simId"]),
  /** Everything that happened to a SIM. The person sees it too. */
  ttSimLog: defineTable({ userId: U, what: S, by: O(U), why: O(S), at: N }).index("by_userId", ["userId"]),
};
