/**
 * Chat Mail: real email inside Ji Chat, name@<MAIL_DOMAIN>. Mail is kept here for ever; the mail host only carries it.
 * Lists read ttMailMessages (small rows); the words of a mail are in ttMailBodies and its files in ttMailFiles.
 */
import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), B = v.boolean(), O = v.optional, U = v.id("ttUsers"), BOX = v.id("ttMailBoxes"), M = v.id("ttMailMessages");
export const who = v.object({ name: O(S), address: S });

export const jamiiMailTables = {
  /** One address. A person has one; a business has several, answered by its team. An address is never given to somebody else. */
  ttMailBoxes: defineTable({
    address: S, name: S, kind: S, // person | business
    ownerId: U, merchantId: O(v.id("ttMerchants")), main: O(B), // the business's first address
    team: O(v.array(U)), // staff who may use it, besides the owner and managers
    status: S, // on | off
    signature: O(S), signatureOn: O(B),
    awayOn: O(B), awaySubject: O(S), awayText: O(S), awayFrom: O(S), awayTo: O(S), // YYYY-MM-DD
    copyToGoogle: O(B), // a copy of new mail goes to the owner's own Google email
    pictures: O(B), // show pictures from the internet without asking
    undoS: O(N), notify: O(B),
    labels: v.array(S), blocked: v.array(S),
    rules: v.array(v.object({ from: O(S), subject: O(S), has: O(S), label: O(S), star: O(B), archive: O(B), read: O(B), trash: O(B), assignee: O(U) })),
    templates: v.array(v.object({ name: S, subject: O(S), text: S })),
    bytes: N, day: O(S), sentToday: O(N),
  }).index("by_address", ["address"]).index("by_ownerId", ["ownerId"]).index("by_merchantId", ["merchantId"]),
  ttMailMessages: defineTable({
    boxId: BOX, thread: S, folder: S, // inbox | sent | drafts | outbox | archive | spam | trash
    from: who, to: v.array(who), cc: O(v.array(who)), bcc: O(v.array(who)), replyTo: O(S),
    subject: S, snippet: S, at: N, size: N,
    messageId: O(S), inReplyTo: O(S), refs: O(S),
    read: B, star: O(B), labels: O(v.array(S)), files: O(N), was: O(S), // the folder it was in before spam or trash
    sendAt: O(N), state: O(S), error: O(S), tries: O(N), // outbox: waiting | sending | failed
    snoozeUntil: O(N), trashedAt: O(N),
    inside: O(B), // came from another Chat Mail address, so the sender is certain
    verified: O(B), doubt: O(S), // why Chat Mail does not trust it
    unsubscribe: O(S), byUserId: O(U), assigneeId: O(U), replyOf: O(M),
  }).index("by_boxId_and_folder_and_at", ["boxId", "folder", "at"]).index("by_boxId_and_thread_and_at", ["boxId", "thread", "at"]).index("by_boxId_and_star_and_at", ["boxId", "star", "at"])
    .index("by_boxId_and_messageId", ["boxId", "messageId"]).index("by_boxId_and_folder_and_read", ["boxId", "folder", "read"]).index("by_state_and_sendAt", ["state", "sendAt"])
    .index("by_snoozeUntil", ["snoozeUntil"]).index("by_trashedAt", ["trashedAt"]),
  ttMailBodies: defineTable({ messageId: M, boxId: BOX, text: S, html: O(S), htmlFile: O(v.id("_storage")), hay: S })
    .index("by_messageId", ["messageId"]).searchIndex("search_hay", { searchField: "hay", filterFields: ["boxId"] }),
  ttMailFiles: defineTable({ messageId: M, storageId: v.id("_storage"), name: S, mime: S, size: N, cid: O(S) }).index("by_messageId", ["messageId"]).index("by_storageId", ["storageId"]),
  /** Notes the team writes to each other on a conversation. The customer never sees them. */
  ttMailNotes: defineTable({ boxId: BOX, thread: S, userId: U, text: S }).index("by_boxId_and_thread", ["boxId", "thread"]),
  ttMailContacts: defineTable({ boxId: BOX, address: S, name: O(S), n: N, lastAt: N, awaySentAt: O(N) }).index("by_boxId_and_address", ["boxId", "address"]).index("by_boxId_and_lastAt", ["boxId", "lastAt"]),
  /** One row: where reading the mail host stopped, and how much went out this hour. */
  ttMailHost: defineTable({ key: S, validity: O(S), uid: O(N), busyUntil: O(N), readAt: O(N), error: O(S), hour: O(S), sent: O(N), stuck: O(N), stuckTries: O(N) }).index("by_key", ["key"]),
};
