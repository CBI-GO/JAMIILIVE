/** Named numbers, voice status ("I am away, leave a message"), voicemail and the switchboard ("press 1 for sales"). See convex/jamii/voice. */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), B = v.boolean(), O = v.optional, U = v.id("ttUsers");
export const jamiiVoiceTables = {
  /** One row for each number of a person, and one for each business (key "biz:<id>"). */
  ttVoiceLines: defineTable({
    key: S, userId: U, merchantId: O(v.id("ttMerchants")), name: S, primary: B, away: B,
    status: O(v.object({ url: O(S), secs: O(N), text: O(S), at: N, until: O(N) })),
    menuOn: B, menuSay: O(S), menu: v.array(v.object({ label: S, number: S })),
  }).index("by_key", ["key"]).index("by_userId", ["userId"]),
  ttVoiceMails: defineTable({ toId: O(U), merchantId: O(v.id("ttMerchants")), line: S, fromId: U, chatId: v.id("ttChats"), url: S, secs: N, heard: B }).index("by_toId", ["toId"]).index("by_merchantId", ["merchantId"]),
  /** Who wants a service that is not open yet (SMS, WhatsApp plans), so the owner sees the demand. */
  ttWaits: defineTable({ merchantId: v.id("ttMerchants"), userId: U, what: S, plan: S }).index("by_merchantId", ["merchantId"]).index("by_what", ["what"]),
};
