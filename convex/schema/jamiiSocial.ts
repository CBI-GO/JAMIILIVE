import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional, B = v.boolean(), U = v.id("ttUsers");
const media = v.array(v.object({ type: S, url: S }));
/**
 * Jamii "social" tables: posts, likes, comments, follows, profiles, jobs, chats and Live.
 * A "target" names the thing something is about: "post:<id>", "u:<user>", "ch:<channel>", "shop:<id>", "item:<id>", "s:<stream>", "v:<video>", "profile:<user>".
 */
export const jamiiSocialTables = {
  ttSocialPosts: defineTable({ userId: U, eventId: O(v.id("ttEventsEvents")), body: O(S), media, likes: N, comments: N, hidden: B, personal: B,
    shopId: O(v.id("ttMarketShops")), // posted as a shop, school or company page
    channelId: O(v.id("ttSocialChannels")), // posted by a TV or radio station
    kind: O(S), category: O(S), // news | offer | notice | hiring | tip
    audience: O(S), // public (visitors too) | followers; nothing = everybody who is signed in
    groupId: O(v.id("ttSocialGroups")), closed: O(B), // closed: only members of the group see it
    repostOf: O(v.id("ttSocialPosts")), reposts: O(N), feeling: O(S), place: O(S), tags: O(v.array(S)), views: O(N), pinned: O(B),
    poll: O(v.object({ options: v.array(v.object({ text: S, n: N })), endsAt: S })), moods: O(v.record(S, N)), // how many of each feeling
    soundId: O(v.id("ttSocialSounds")), noDownload: O(B), // the sound under the video; the creator does not allow saving it
    repostVideoOf: O(v.id("ttSocialVideos")), // a Jamii Live video shared on somebody's page (credit goes to the first creator)
    isDemo: O(B), at: O(S) }) // examples loaded by the admin, with their own time
    .index("by_soundId", ["soundId"])
    .index("by_groupId_and_hidden", ["groupId", "hidden"])
    .index("by_hidden", ["hidden"])
    .index("by_shopId_and_hidden", ["shopId", "hidden"])
    .index("by_channelId_and_hidden", ["channelId", "hidden"])
    .index("by_isDemo", ["isDemo"])
    .index("by_eventId_and_hidden", ["eventId", "hidden"])
    .index("by_userId_and_personal_and_hidden", ["userId", "personal", "hidden"]),
  ttSocialLikes: defineTable({ target: S, userId: U, mood: O(S) }).index("by_target_and_userId", ["target", "userId"]),
  ttSocialComments: defineTable({ target: S, userId: U, body: S, parentId: O(S), hidden: B, likes: O(N), pinned: O(B) })
    .index("by_target_and_hidden", ["target", "hidden"])
    .index("by_userId", ["userId"]),
  ttSocialFollows: defineTable({ userId: U, target: S }) // u: or ch:  (shops are in ttMarketFollows)
    .index("by_target_and_userId", ["target", "userId"])
    .index("by_userId", ["userId"]),
  ttSocialCounts: defineTable({ target: S, followers: N, endorsements: N, comments: N, shares: N, likes: O(N) }).index("by_target", ["target"]),
  ttSocialEndorsements: defineTable({ target: S, userId: U, shopId: O(v.id("ttMarketShops")), skill: O(S), note: O(S) })
    .index("by_target_and_userId", ["target", "userId"]),
  ttSocialReports: defineTable({ postId: v.id("ttSocialPosts"), userId: U, reason: O(S) }).index("by_postId_and_userId", ["postId", "userId"]),
  ttSocialBlocks: defineTable({ userId: U, otherId: U }).index("by_userId_and_otherId", ["userId", "otherId"]),
  ttSocialInterests: defineTable({ userId: U, data: S }).index("by_userId", ["userId"]), // what this person likes, fading with time
  ttSocialProfiles: defineTable({ userId: U, isPublic: B, headline: O(S), about: O(S), location: O(S), photoUrl: O(S), coverUrl: O(S), skills: v.array(S), experience: S, education: S, certificates: S, openToWork: B, updatedAt: S })
    .index("by_userId", ["userId"])
    .index("by_isPublic_and_updatedAt", ["isPublic", "updatedAt"]),
  ttSocialConnections: defineTable({ pair: S, fromId: U, toId: U, status: S, at: S }) // pending | accepted | declined
    .index("by_pair", ["pair"])
    .index("by_fromId_and_status", ["fromId", "status"])
    .index("by_toId_and_status", ["toId", "status"]),
  ttSocialJobs: defineTable({ shopId: v.id("ttMarketShops"), title: S, description: O(S), location: O(S), jobType: S, pay: O(S), closesOn: O(S), status: S })
    .index("by_status", ["status"])
    .index("by_shopId_and_status", ["shopId", "status"]),
  ttSocialApplications: defineTable({ jobId: v.id("ttSocialJobs"), userId: U, note: O(S), status: S }).index("by_jobId_and_userId", ["jobId", "userId"]).index("by_userId", ["userId"]), // by_userId: "my applications" (Batch 10)
  ttSocialChats: defineTable({ pair: S, kind: S, eventId: O(v.id("ttEventsEvents")), lastBody: O(S) }).index("by_pair", ["pair"]),
  ttSocialMembers: defineTable({ chatId: v.id("ttSocialChats"), userId: U, otherId: U, unread: N, lastAt: S })
    .index("by_chatId_and_userId", ["chatId", "userId"])
    .index("by_userId_and_lastAt", ["userId", "lastAt"]),
  ttSocialMessages: defineTable({ chatId: v.id("ttSocialChats"), userId: U, body: O(S), media })
    .index("by_chatId", ["chatId"])
    .index("by_userId", ["userId"]),
  ttSocialVotes: defineTable({ postId: v.id("ttSocialPosts"), userId: U, choice: N }).index("by_postId_and_userId", ["postId", "userId"]),
  ttSocialSaves: defineTable({ userId: U, target: S }).index("by_userId_and_target", ["userId", "target"]), // post: or v:
  ttSocialStories: defineTable({ userId: U, shopId: O(v.id("ttMarketShops")), merchantId: O(v.id("ttMerchants")), channelId: O(v.id("ttSocialChannels")), kind: S, url: O(S), words: O(S), colour: O(S), endsAt: N, views: N, isDemo: O(B) }) // photo | video | words; gone after 24 hours
    .index("by_endsAt", ["endsAt"])
    .index("by_userId", ["userId"]),
  ttSocialStoryViews: defineTable({ storyId: v.id("ttSocialStories"), userId: U, heart: B }).index("by_storyId_and_userId", ["storyId", "userId"]),
  ttSocialGroups: defineTable({ ownerId: U, name: S, about: O(S), coverUrl: O(S), category: S, area: O(S), closed: B, members: N, posts: N, status: S, isDemo: O(B) }) // active | gone
    .index("by_status", ["status"]),
  ttSocialGroupMembers: defineTable({ groupId: v.id("ttSocialGroups"), userId: U, role: S, status: S }) // owner | helper | member; in | asked
    .index("by_groupId_and_userId", ["groupId", "userId"])
    .index("by_groupId_and_status", ["groupId", "status"])
    .index("by_userId", ["userId"]),
  // the advert manager: a post, product, page or event shown to more people. Jamii says yes first.
  ttSocialBoosts: defineTable({ byId: U, kind: S, postId: O(v.id("ttSocialPosts")), itemId: O(v.id("ttMarketItems")), shopId: O(v.id("ttMarketShops")), eventId: O(v.id("ttEventsEvents")), title: O(S), text: O(S), imageUrl: O(S), link: O(S), button: S, area: O(S), topic: O(S), days: N, endsAt: O(S), status: S, shown: N, taps: N, isDemo: O(B) }) // asked | on | off
    .index("by_status", ["status"])
    .index("by_byId", ["byId"]),
  ttSocialFeedPlan: defineTable({ data: S, at: S, byId: U }), // one row: the owner's order of the home feed (social/plan.ts)
  ttDemo: defineTable({ on: B, steps: v.array(S), counts: S, at: S, byId: U }), // one row: is the demo data on, and which steps are in (seedData.ts)
  // ---- Live ----
  ttSocialChannels: defineTable({ kind: S, country: S, name: S, shortName: O(S), about: O(S), logoUrl: O(S), coverUrl: O(S), streamUrl: O(S), youtubeChannelId: O(S), website: O(S), listenUrl: O(S), dirKey: O(S), membersOnly: B, brandColor: O(S), category: S, rank: N, ownerId: O(U), houseId: O(v.id("ttMediaHouses")), rateCard: O(S), commentsOff: O(B), ownStream: O(S), ownAbout: O(S), rights: O(B), recording: O(B), status: S }) // active | hidden. own…: written by the station itself, it wins over channels.ts
    .index("by_status_and_rank", ["status", "rank"])
    .index("by_ownerId", ["ownerId"])
    .index("by_houseId", ["houseId"]),
  // Media houses (business type "media"): a company that runs TV, radio and podcast stations (social/media.ts)
  ttMediaHouses: defineTable({ ownerId: U, name: S, about: O(S), logoUrl: O(S), shopId: O(v.id("ttMarketShops")), status: S, phone: O(S) }) // asked | active | off
    .index("by_ownerId", ["ownerId"])
    .index("by_status", ["status"]),
  // Station staff. houseId only = works for the whole house; channelId = one station. perms are the boxes ticked.
  ttMediaStaff: defineTable({ houseId: v.id("ttMediaHouses"), channelId: O(v.id("ttSocialChannels")), userId: U, role: S, perms: v.array(S), status: S }) // invited | active | off
    .index("by_userId", ["userId"])
    .index("by_houseId", ["houseId"])
    .index("by_channelId", ["channelId"]),
  ttMediaPolls: defineTable({ channelId: v.id("ttSocialChannels"), byId: U, question: S, options: v.array(S), votes: v.array(N), status: S, closesAt: O(N) }) // open | closed
    .index("by_channelId_and_status", ["channelId", "status"]),
  ttMediaVotes: defineTable({ pollId: v.id("ttMediaPolls"), userId: U, choice: N }).index("by_pollId_and_userId", ["pollId", "userId"]),
  // Call-ins, song requests and shout-outs waiting for the presenter
  ttMediaCalls: defineTable({ channelId: v.id("ttSocialChannels"), userId: U, kind: S, topic: S, status: S, at: N }) // waiting | onair | done | dropped
    .index("by_channelId_and_status", ["channelId", "status"])
    .index("by_userId", ["userId"]),
  ttSocialStreams: defineTable({ userId: U, channelId: O(v.id("ttSocialChannels")), eventId: O(v.id("ttEventsEvents")), title: S, category: S, coverUrl: O(S), provider: S, providerId: S, whipUrl: O(S), rtmpUrl: O(S), streamKey: O(S), playbackUrl: O(S), status: S, viewers: N, peak: N, likes: N, startedAt: O(S), endedAt: O(S), replayId: O(v.id("ttSocialVideos")), isDemo: O(B) }) // ready | live | ended
    .index("by_status", ["status"])
    .index("by_userId_and_status", ["userId", "status"]),
  // Creator Studio, moderation and radio (social/studio.ts)
  ttSocialMine: defineTable({ userId: U, kind: S, target: S, data: O(S), n: O(N) }) // radio | heard | alarm | prog | remind | topic | coll | watch | tr:<language>
    .index("by_userId_and_kind_and_target", ["userId", "kind", "target"])
    .index("by_kind_and_target", ["kind", "target"]),
  ttSocialStudio: defineTable({ userId: U, body: S, language: S, status: S, kind: O(S), at: O(S), postId: O(v.id("ttSocialPosts")) }) // draft | scheduled | published
    .index("by_userId", ["userId"])
    .index("by_status_and_at", ["status", "at"]),
  ttSocialFlags: defineTable({ kind: S, userId: U, targetType: O(S), targetId: O(S), reason: S, data: O(S), status: S, // report | appeal | org | restrict | mediaAd. Reports: open | owner (waits for the owner) | resolved | dismissed
    byId: O(U), decidedAt: O(N), decision: O(S), answer: O(S), note: O(S) }) // who decided, what (keep | hide | pause | done | restored) and why (answer). note: the words of the person who reported
    .index("by_kind_and_status", ["kind", "status"])
    .index("by_userId_and_kind", ["userId", "kind"])
    .index("by_targetType_and_targetId", ["targetType", "targetId"]),
  ttSocialNowPlaying: defineTable({ channelId: v.id("ttSocialChannels"), title: O(S), artist: O(S), programmeTitle: O(S), presenter: O(S), at: S }).index("by_channelId", ["channelId"]),
  ttSocialPrograms: defineTable({ channelId: v.id("ttSocialChannels"), title: S, host: O(S), about: O(S), days: v.array(N), from: S, to: S }) // days: 0 = Sunday; from and to like 19:00, Kenyan time
    .index("by_channelId", ["channelId"]),
  ttSocialPresenters: defineTable({ channelId: v.id("ttSocialChannels"), name: S, role: O(S), bio: O(S), photoUrl: O(S) }).index("by_channelId", ["channelId"]),
  ttSocialAds: defineTable({ channelId: v.id("ttSocialChannels"), byId: U, title: S, text: O(S), imageUrl: O(S), price: O(S), action: S, phone: O(S), shopId: O(v.id("ttMarketShops")), link: O(S), opens: O(S), closes: O(S), endsOn: O(S), status: S, shown: N, taps: N, isDemo: O(B) }) // asked | on | off
    .index("by_channelId_and_status", ["channelId", "status"])
    .index("by_status", ["status"])
    .index("by_byId", ["byId"]),
  ttSocialViewers: defineTable({ streamId: v.id("ttSocialStreams"), userId: U, seenAt: N })
    .index("by_streamId_and_userId", ["streamId", "userId"])
    .index("by_streamId_and_seenAt", ["streamId", "seenAt"]),
  ttSocialVideos: defineTable({ userId: U, channelId: O(v.id("ttSocialChannels")), eventId: O(v.id("ttEventsEvents")), kind: S, title: S, description: O(S), mediaUrl: S, coverUrl: O(S), category: S, durationS: O(N), views: N, likes: N, status: S, isDemo: O(B),
    soundId: O(v.id("ttSocialSounds")), noDownload: O(B) }) // active | hidden
    .index("by_soundId", ["soundId"])
    .index("by_status", ["status"])
    .index("by_userId", ["userId"])
    .index("by_channelId", ["channelId"]),

  // ---------------- v19: sounds ----------------
  /** Original sounds people upload (at most 30 seconds). Anybody can put one under their video; it repeats when the video is longer. */
  ttSocialSounds: defineTable({ userId: U, shopId: O(v.id("ttMarketShops")), title: S, artist: O(S), url: S, coverUrl: O(S), durationS: N, uses: N, plays: N,
    status: S, rights: B, isDemo: O(B) }) // active | removed (by the person, or after a report)
    .index("by_status_and_uses", ["status", "uses"])
    .index("by_userId", ["userId"])
    .searchIndex("search_title", { searchField: "title", filterFields: ["status"] }),

  // ---------------- v19: leaders (social/leaders.ts) ----------------
  /** One row per thing per Kenyan day: what happened to it that day. kind: u (person) | post | v (video) | shop | item | ch (station) | sound | ev. */
  /** day: "2026-12-20" (a Kenyan day), "w2026-51" (a week from Monday), "m2026-12" (a month) or "all". score: one number for "most active overall". */
  ttStatDays: defineTable({ target: S, kind: S, day: S, views: N, likes: N, shares: N, follows: N, endorse: N, sales: N, uses: N, plays: N, score: N })
    .index("by_target_and_day", ["target", "day"])
    .index("by_kind_and_day_and_score", ["kind", "day", "score"])
    .index("by_kind_and_day_and_views", ["kind", "day", "views"])
    .index("by_kind_and_day_and_likes", ["kind", "day", "likes"])
    .index("by_kind_and_day_and_shares", ["kind", "day", "shares"])
    .index("by_kind_and_day_and_follows", ["kind", "day", "follows"])
    .index("by_kind_and_day_and_endorse", ["kind", "day", "endorse"])
    .index("by_kind_and_day_and_sales", ["kind", "day", "sales"])
    .index("by_kind_and_day_and_uses", ["kind", "day", "uses"])
    .index("by_kind_and_day_and_plays", ["kind", "day", "plays"]),
  /** A person counts once per thing per day for views and plays (so nobody can push a number up alone). */
  ttStatSeen: defineTable({ key: S }).index("by_key", ["key"]),
  /** Winners: top 3 of each list when a day, week or month ends. Badges on profiles; the admin can mark a prize as given. */
  ttLeaderAwards: defineTable({ category: S, period: S, label: S, rank: N, target: S, value: N, prize: O(S), rewarded: O(B), rewardNote: O(S), at: S })
    .index("by_target", ["target"])
    .index("by_label", ["label"]),
  /** Prizes the admin offers for a list ("Top creator this month wins KES 5,000"). Paying them is done by people, never by the app. */
  ttLeaderPrizes: defineTable({ category: S, period: S, text: S, byId: U, at: S, on: B }).index("by_category", ["category"]),
};