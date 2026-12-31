/** Newsroom of a media house: assignments, stories, live reporting, press cards, and the radio day sheet (convex/jamii/news). */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), B = v.boolean(), O = v.optional, U = v.id("ttUsers"), H = v.id("ttMediaHouses");
export const jamiiNewsTables = {
  ttNewsStories: defineTable({
    houseId: H, authorId: U, editorId: O(U), kind: S /* story | live */, title: S, summary: O(S), body: S, image: O(S), credit: O(S), topic: S, county: O(S), breaking: O(B),
    status: S, // draft | review | published | taken
    note: O(S), publishedAt: O(N), changedAt: N, fixes: v.array(v.object({ at: N, text: S })), over: O(B), views: N,
  }).index("by_status_and_publishedAt", ["status", "publishedAt"]).index("by_houseId_and_changedAt", ["houseId", "changedAt"]).index("by_authorId_and_changedAt", ["authorId", "changedAt"]).searchIndex("find", { searchField: "title", filterFields: ["status"] }),
  ttNewsUpdates: defineTable({ storyId: v.id("ttNewsStories"), byId: U, text: S, url: O(S), video: O(B), key: O(B) }).index("by_storyId", ["storyId"]),
  ttNewsJobs: defineTable({ houseId: H, byId: U, toId: U, title: S, brief: O(S), place: O(S), due: O(S), status: S /* new | going | done */, storyId: O(v.id("ttNewsStories")) }).index("by_toId", ["toId"]).index("by_houseId", ["houseId"]),
  ttPressCards: defineTable({ userId: U, number: S, until: S, photo: S, status: S /* check | ok | no */, note: O(S) }).index("by_userId", ["userId"]).index("by_status", ["status"]),
  /** What a station plays on a day, in order. Ticked when it was played: this is also the proof for advertisers and the song list. */
  ttAirItems: defineTable({ channelId: v.id("ttSocialChannels"), day: S, at: S, kind: S /* song | advert | news | show | jingle */, title: S, by: O(S), runId: O(v.id("ttAdRuns")), playedAt: O(N), playedBy: O(U) }).index("by_channelId_and_day_and_at", ["channelId", "day", "at"]),
};
