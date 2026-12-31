/**
 * Ji Chat: Jamii's messenger. Chats between people, groups, communities, channels, chats with businesses
 * (answered by the business's staff), voice and video calls (and group calls / meetings), status privacy,
 * broadcast lists. See convex/jamii/chat/.
 * Times are milliseconds (numbers) so new messages and changes can be read "since" a moment.
 */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), B = v.boolean(), O = v.optional, U = v.id("ttUsers"), C = v.id("ttChats");
const media = v.array(v.object({ url: S, type: S, name: O(S), size: O(N), dur: O(N), w: O(N), h: O(N) }));

export const jamiiChatTables = {
  ttChats: defineTable({
    kind: S, // direct | group | business | channel | community | self
    key: O(S), // direct: "<a>|<b>" (sorted ids); business: "<merchantId>|<userId>"; self: "<userId>"
    name: O(S), about: O(S), photoUrl: O(S),
    ownerId: O(U),
    merchantId: O(v.id("ttMerchants")), // business chats: the business; the customer is the only member
    customerId: O(U),
    communityId: O(C), // a group inside a community
    announce: O(B), // the community's announcements group
    onlyAdminsPost: B, onlyAdminsEdit: B, approveJoins: O(B),
    disappearS: O(N), // 0/undefined = off; 86400, 604800, 7776000
    inviteCode: O(S),
    members: N,
    lastAt: N, lastText: O(S), lastBy: O(U), lastKind: O(S),
    bizUnread: O(N), bizLabel: O(S), bizAssignee: O(U), bizClosed: O(B), // business inbox
    lineNumber: O(S), lineOwner: O(U), // a direct chat with one of the other numbers of a person: which number, whose
    slowS: O(N), words: O(v.array(S)), noLinks: O(B), banned: O(v.array(U)), // group rules, kept by admins and moderators
    public: O(B), // channels in the directory
    status: S, // active | gone
  })
    .index("by_key", ["key"])
    .index("by_inviteCode", ["inviteCode"])
    .index("by_merchantId_and_lastAt", ["merchantId", "lastAt"])
    .index("by_communityId", ["communityId"])
    .index("by_kind_and_members", ["kind", "members"])
    .searchIndex("search_name", { searchField: "name", filterFields: ["kind", "public"] }),

  ttChatMembers: defineTable({
    chatId: C, userId: U,
    role: S, // owner | admin | member | follower (channels)
    joinedAt: N, lastAt: N,
    readAt: N, gotAt: N, // read up to / delivered up to (ms)
    unread: N,
    muteUntil: O(N), quietUntil: O(N) /* a moderator stopped this person from writing until then */, pinned: O(B), archived: O(B), clearedAt: O(N), markedUnread: O(B),
    folder: O(S), // the person's own folder: work, family…
    left: O(B),
    asked: O(B), // waiting for an admin to let them in
  })
    .index("by_chatId_and_userId", ["chatId", "userId"])
    .index("by_userId_and_lastAt", ["userId", "lastAt"]),

  ttChatMessages: defineTable({
    chatId: C, userId: U,
    asBusiness: O(v.id("ttMerchants")), // written by staff for the business
    kind: S, // text | image | video | audio | voice | file | location | contact | poll | sticker | product | money | event | system | call
    body: O(S), media: O(media),
    data: O(S), // JSON: poll options, location, contact card, product, money, call, system details
    replyTo: O(v.id("ttChatMessages")),
    forwarded: O(N), // how many times forwarded
    mentions: O(v.array(U)),
    viewOnce: O(B), openedBy: O(v.array(U)),
    at: N, // when it shows (later for scheduled messages)
    scheduled: O(B),
    changedAt: N, // last change: sent, edited, deleted, reacted, voted
    editedAt: O(N), deletedAt: O(N),
    expiresAt: O(N), // disappearing messages
    pinnedUntil: O(N),
  })
    .index("by_chatId_and_at", ["chatId", "at"])
    .index("by_chatId_and_changedAt", ["chatId", "changedAt"])
    .index("by_scheduled_and_at", ["scheduled", "at"])
    .index("by_expiresAt", ["expiresAt"])
    .searchIndex("search_body", { searchField: "body", filterFields: ["chatId"] }),

  ttChatReactions: defineTable({ messageId: v.id("ttChatMessages"), userId: U, emoji: S })
    .index("by_messageId_and_userId", ["messageId", "userId"]),
  ttChatVotes: defineTable({ messageId: v.id("ttChatMessages"), userId: U, options: v.array(N) })
    .index("by_messageId_and_userId", ["messageId", "userId"]),
  ttChatStars: defineTable({ userId: U, messageId: v.id("ttChatMessages"), chatId: C })
    .index("by_userId_and_messageId", ["userId", "messageId"]),
  ttChatHides: defineTable({ userId: U, messageId: v.id("ttChatMessages") }) // "delete for me"
    .index("by_userId_and_messageId", ["userId", "messageId"]),

  ttChatPresence: defineTable({
    userId: U, onlineAt: N,
    typingIn: O(C), typingAt: O(N), recording: O(B),
    // privacy
    lastSeen: O(S), // everyone | contacts | nobody
    readReceipts: O(B),
    about: O(S), // the line under the name ("Available")
    photo: O(S), // everyone | contacts | nobody
    groupsFrom: O(S), // who may add me to groups: everyone | contacts
    defaultDisappearS: O(N),
    callsFrom: O(S), // everyone | contacts
    statusTo: O(S), statusList: O(v.array(U)), // who sees my status: fans (contacts and followers) | all | contacts | only | except, and the people of the last two
    callsSeenAt: O(N), // missed calls before this moment were seen
    enterSends: O(B), wallpaper: O(S), fontSize: O(S),
  }).index("by_userId", ["userId"]).index("by_typingIn", ["typingIn"]),

  /** A person's own contact list, one row for each number. otherId: the Jamii account that has the number now. */
  ttChatContacts: defineTable({ userId: U, number: S, name: S, otherId: O(U), email: O(S), jamii: O(B) })
    .index("by_userId_and_number", ["userId", "number"])
    .index("by_userId_and_otherId", ["userId", "otherId"])
    .index("by_number", ["number"])
    .index("by_otherId", ["otherId"]),

  ttChatLists: defineTable({ ownerId: U, name: S, members: v.array(U) }).index("by_ownerId", ["ownerId"]), // broadcast lists

  ttChatBizSettings: defineTable({
    merchantId: v.id("ttMerchants"),
    greeting: O(S), away: O(S), awayOn: O(B),
    hours: O(S), // JSON [{day:0..6, from:"08:00", to:"17:00"}]
    quickReplies: v.array(v.object({ short: S, text: S })),
    labels: v.array(S),
    about: O(S),
    aiOn: O(B), aiFacts: O(S), // Quick AI answers customers from these facts
  }).index("by_merchantId", ["merchantId"]),

  ttChatCalls: defineTable({
    chatId: C, byId: U, kind: S, // voice | video
    status: S, // ringing | live | ended | missed | declined
    startedAt: N, answeredAt: O(N), endedAt: O(N),
    inCall: v.array(U), invited: v.array(U), declined: v.array(U),
    from: O(S), // the caller's number they chose to call from
    linkCode: O(S), // join by link (meetings)
    lastPing: N,
    // the host is byId, everybody in `hosts`, and the owner and admins of the group once they join
    hosts: O(v.array(U)), locked: O(B), lobby: O(B), hush: O(B), shareHosts: O(B), // hush: only hosts speak · shareHosts: only hosts share a screen
    waiting: O(v.array(v.object({ id: U, at: N }))), letIn: O(v.array(U)), removed: O(v.array(U)),
    rec: O(v.object({ by: U, yes: v.array(U), on: B, at: N })), // a recording starts only when everybody in the call said yes; the file never comes to us
  })
    .index("by_chatId_and_startedAt", ["chatId", "startedAt"])
    .index("by_linkCode", ["linkCode"])
    .index("by_status", ["status"]),
  ttChatCallSeen: defineTable({ callId: v.id("ttChatCalls"), userId: U, at: N, cam: B, mic: B, screen: O(B), hand: O(B), mutedAt: O(N) }) // who is in the call now (heartbeat)
    .index("by_callId_and_userId", ["callId", "userId"]),
  ttChatSignals: defineTable({ callId: v.id("ttChatCalls"), from: U, to: U, kind: S, data: S, at: N }) // offer | answer | ice | bye
    .index("by_callId_and_to_and_at", ["callId", "to", "at"]),
};