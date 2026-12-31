/** Calls to normal phones: people's own SIM numbers in Ji Chat, prices, the phone companies (trunks) and every call. See docs/CALLS.md. */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), B = v.boolean(), O = v.optional, U = v.id("ttUsers");
export const jamiiPhoneTables = {
  /** A SIM number its owner proved with a WhatsApp code. One number rings one account. */
  ttPhoneLinks: defineTable({ number: S, userId: U }).index("by_number", ["number"]).index("by_userId", ["userId"]),
  /** What a person allows: how much calls may take from the wallet in a day (set with the PIN; 0 = off). */
  ttPhonePrefs: defineTable({ userId: U, dailyCents: N, askDay: O(S), asks: O(N) }).index("by_userId", ["userId"]),
  /** What people pay for a minute. The longest prefix that fits is used. */
  ttPhoneRates: defineTable({ prefix: S, name: S, cents: N, on: B }).index("by_prefix", ["prefix"]),
  /** Phone companies. "practice" pretends (test money only); "sip" is a real one and works after its connector is added. */
  ttPhoneTrunks: defineTable({ name: S, kind: S, serves: v.array(S), costCents: N, on: B }).index("by_kind", ["kind"]),
  ttPhoneCalls: defineTable({
    userId: U, number: S, place: S, trunkId: v.id("ttPhoneTrunks"), practice: O(B),
    status: S, // ringing | live | ended | missed
    rateCents: N, costCents: N, holdCents: N, mode: S, account: S,
    startedAt: N, answeredAt: O(N), endedAt: O(N), seconds: N, cents: N, lastPing: N,
  }).index("by_userId_and_startedAt", ["userId", "startedAt"]).index("by_status_and_startedAt", ["status", "startedAt"]).index("by_startedAt", ["startedAt"]),
};
