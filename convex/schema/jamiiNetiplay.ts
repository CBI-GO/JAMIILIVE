/**
 * Netiplay: films and shows on Jamii. Only titles Jamii may show are listed: public-domain classics,
 * films and shows a rights holder (studio, distributor, creator) uploads or licenses, and Jamii's own.
 * Every title says who holds the rights; an admin checks it before it goes live; anyone can report a title.
 */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const video = v.object({ storageId: v.optional(v.id("_storage")), url: v.optional(v.string()), mime: v.optional(v.string()), size: v.optional(v.number()) });

export const jamiiNetiplayTables = {
  ttNpTitles: defineTable({
    kind: v.string(),                     // movie | show
    title: v.string(),
    year: v.optional(v.number()),
    synopsis: v.string(),
    genres: v.array(v.string()),
    age: v.string(),                      // G | PG | 13 | 16 | 18
    minutes: v.optional(v.number()),
    lang: v.optional(v.string()),
    country: v.optional(v.string()),
    poster: v.optional(v.string()),       // https picture (portrait)
    backdrop: v.optional(v.string()),     // https picture (wide)
    trailer: v.optional(v.string()),      // YouTube link or a video address
    video: v.optional(video),             // the film itself (shows: on each episode)
    source: v.string(),                   // public_domain | licensed | own
    rightsHolder: v.string(),
    rightsNote: v.string(),               // licence, contract reference, or why it is public domain
    rightsUntil: v.optional(v.number()),  // licence end (ms); the title hides itself after this
    downloadable: v.boolean(),            // may people keep it on their phone to watch offline
    status: v.string(),                   // draft | review | live | removed
    reason: v.optional(v.string()),       // why it was turned down or removed
    ownerId: v.id("ttUsers"),
    featured: v.boolean(),
    views: v.number(),
  }).index("by_status", ["status"]).index("by_ownerId", ["ownerId"])
    .searchIndex("search_title", { searchField: "title", filterFields: ["status"] }),
  ttNpEpisodes: defineTable({
    titleId: v.id("ttNpTitles"), season: v.number(), episode: v.number(), name: v.string(),
    synopsis: v.optional(v.string()), minutes: v.optional(v.number()), video: v.optional(video),
  }).index("by_titleId_and_season_and_episode", ["titleId", "season", "episode"]),
  ttNpProgress: defineTable({
    userId: v.id("ttUsers"), titleId: v.id("ttNpTitles"), episodeId: v.optional(v.id("ttNpEpisodes")),
    at: v.number(), dur: v.number(), updated: v.number(),
  }).index("by_userId_and_titleId", ["userId", "titleId"]).index("by_userId_and_updated", ["userId", "updated"]),
  ttNpList: defineTable({ userId: v.id("ttUsers"), titleId: v.id("ttNpTitles") }).index("by_userId_and_titleId", ["userId", "titleId"]),
  ttNpReports: defineTable({
    titleId: v.id("ttNpTitles"), userId: v.optional(v.id("ttUsers")), reason: v.string(), contact: v.optional(v.string()), status: v.string(), // open | done
  }).index("by_status", ["status"]),
};