/**
 * Ji Chat: everything a messenger needs, on the Jamii account (one sign-in, one PIN).
 *   chats      one-to-one, groups (admins, invite links, join approval), communities (groups + announcements),
 *              channels (one-way, with followers, in a directory), chats with businesses, "message yourself"
 *   messages   text, photos, videos, voice notes, audio, files, location, contacts, polls, stickers, products,
 *              money (Jamii Wallet), replies, forwards, @mentions, reactions, edit (15 min), delete for me / for everyone,
 *              star, pin, view once, disappearing messages, scheduled messages, search, media gallery
 *   ticks      sent · delivered · read (and "who read it" in groups); read receipts can be switched off
 *   presence   online, last seen (with privacy), typing… / recording…
 *   inbox      pin, archive, mute, mark unread, folders, clear chat, block and report
 *   business   one inbox for the business, answered by staff as the business: greeting, away message,
 *              quick replies, labels, assign to a staff member, close
 *   lists      broadcast lists
 * Calls are in calls.ts. Sending money is in routes.ts (it needs the wallet and the PIN).
 */
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, jsonOr } from "../kit";
import { ownerOfJamii } from "../phone/shop";
import { normalizePhone, randomCode, realPhone } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { nameOf, profileOf } from "../social/core";
import { internal } from "../../_generated/api";
import { showNumber } from "../phone/rules";
import { fileReport } from "../care/reports";

type Chat = Doc<"ttChats">;
type Member = Doc<"ttChatMembers">;
type Msg = Doc<"ttChatMessages">;
type Uid = Id<"ttUsers">;

const OK = { ok: true };
const ID = z.string().min(5).max(64);
const MEDIA_URL = z.string().max(2000).refine((u) => { try { const x = new URL(u); return x.protocol === "https:" && /\.convex\.(cloud|site)$/.test(x.hostname); } catch { return false; } }, "Upload the file in the app");
const MEDIA = z.array(z.object({ url: MEDIA_URL, type: z.string().max(80), name: z.string().max(200).optional(), size: z.number().max(200 * 1024 * 1024).optional(), dur: z.number().max(36000).optional(), w: z.number().max(20000).optional(), h: z.number().max(20000).optional() })).max(30).optional();
const KINDS = ["text", "image", "video", "audio", "voice", "file", "location", "contact", "poll", "sticker", "product", "event"] as const;
export const EDIT_MS = 15 * 60_000, EVERYONE_MS = 2 * 24 * 3600_000, ONLINE_MS = 35_000, TYPING_MS = 6_000, PAGE = 40;
const DISAPPEAR = [0, 86400, 604800, 7776000];
export const now = () => Date.now();

// ---------------- finding things ----------------
export async function chatOf(ctx: QueryCtx, id: string): Promise<Chat> {
  const cid = ctx.db.normalizeId("ttChats", id), c = cid ? await ctx.db.get("ttChats", cid) : null;
  if (!c || c.status !== "active") throw fail(404, "This chat is not there any more", "NOT_FOUND");
  return c;
}
export const memberRow = (ctx: QueryCtx, chatId: Id<"ttChats">, userId: Uid) => ctx.db.query("ttChatMembers").withIndex("by_chatId_and_userId", (q) => q.eq("chatId", chatId).eq("userId", userId)).unique();
export async function mustMember(ctx: QueryCtx, c: Chat, userId: Uid): Promise<Member> {
  const m = await memberRow(ctx, c._id, userId);
  if (!m || m.left || m.asked) throw fail(403, c.kind === "channel" ? "Follow the channel first" : "You are not in this chat", "NOT_MEMBER");
  return m;
}
const membersOf = (ctx: QueryCtx, chatId: Id<"ttChats">, n = 1100) => ctx.db.query("ttChatMembers").withIndex("by_chatId_and_userId", (q) => q.eq("chatId", chatId)).take(n);
const isAdmin = (m: Member | null | undefined) => !!m && (m.role === "owner" || m.role === "admin");
async function msgOf(ctx: QueryCtx, id: string): Promise<Msg> {
  const mid = ctx.db.normalizeId("ttChatMessages", id), m = mid ? await ctx.db.get("ttChatMessages", mid) : null;
  if (!m) throw fail(404, "Message not found", "NOT_FOUND");
  return m;
}
const pairKey = (a: Uid, b: Uid) => [a, b].sort().join("|");
export async function blocked(ctx: QueryCtx, a: Uid, b: Uid) {
  const x = await ctx.db.query("ttSocialBlocks").withIndex("by_userId_and_otherId", (q) => q.eq("userId", a).eq("otherId", b)).first();
  const y = await ctx.db.query("ttSocialBlocks").withIndex("by_userId_and_otherId", (q) => q.eq("userId", b).eq("otherId", a)).first();
  return { iBlocked: !!x, blockedMe: !!y };
}
export const presenceOf = (ctx: QueryCtx, userId: Uid) => ctx.db.query("ttChatPresence").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
/** Somebody called me and I did not answer. */
export const isMissed = (c: Doc<"ttChatCalls">, me: Uid) => c.byId !== me && !c.declined.includes(me) && (c.status === "missed" || (c.status === "ended" && !c.answeredAt));
/** People I have a one-to-one chat with count as my contacts (for "last seen: my contacts"). */
async function isContact(ctx: QueryCtx, a: Uid, b: Uid) { return !!(await ctx.db.query("ttChats").withIndex("by_key", (q) => q.eq("key", pairKey(a, b))).first()); }

/** Name and photo of a person, as one cached lookup per answer. */
export function peopleCache(ctx: QueryCtx) {
  const seen = new Map<string, Promise<{ id: string; name: string; photo: string | null; phone: string | null; verified: boolean }>>();
  return (id: Uid) => {
    let p = seen.get(id);
    if (!p) { p = (async () => { const u = await ctx.db.get("ttUsers", id), x = await profileOf(ctx, id); return { id, name: nameOf(u), photo: x?.photoUrl ?? null, phone: u?.phone ?? null, verified: !!u?.verifiedAt }; })(); seen.set(id, p); }
    return p;
  };
}
type People = ReturnType<typeof peopleCache>;

async function business(ctx: QueryCtx, id: Id<"ttMerchants">) {
  const m = await ctx.db.get("ttMerchants", id), b = jsonOr<{ color?: string; logo?: string }>(m?.branding, {});
  return { id, name: m?.name ?? "Business", photo: b.logo && /^https:/.test(b.logo) ? b.logo : null, color: b.color ?? null, verified: !!m && m.status === "active", slug: m?.slug ?? null };
}

/** How I see a chat in the list: the other person (one-to-one), the business, or the group. */
async function title(ctx: QueryCtx, c: Chat, me: Uid, who: People) {
  if (c.kind === "direct") {
    const [a, b] = (c.key ?? "").split("|") as Uid[], other = a === me ? b : a, p = await who(other);
    return { name: p.name, photo: p.photo, other: other as string, verified: p.verified };
  }
  if (c.kind === "self") { const p = await who(me); return { name: `${p.name} (You)`, photo: p.photo, other: null, verified: p.verified }; }
  if (c.kind === "business" && c.merchantId) { const b = await business(ctx, c.merchantId); return { name: b.name, photo: b.photo, other: null, verified: b.verified, business: b }; }
  return { name: c.name ?? "Group", photo: c.photoUrl ?? null, other: null, verified: false };
}

async function online(ctx: QueryCtx, me: Uid, other: Uid) {
  const p = await presenceOf(ctx, other), mine = await presenceOf(ctx, me);
  if (!p) return { online: false, last_seen: null };
  const rule = p.lastSeen ?? "everyone", hide = rule === "nobody" || (rule === "contacts" && !(await isContact(ctx, me, other))) || (mine?.lastSeen === "nobody");
  if (hide) return { online: false, last_seen: null };
  return { online: now() - p.onlineAt < ONLINE_MS, last_seen: p.onlineAt };
}

// ---------------- writing messages ----------------
const preview = (m: { kind: string; body?: string; media?: { type: string }[] }) => {
  const icon: Record<string, string> = { image: "📷 Photo", video: "🎥 Video", voice: "🎤 Voice message", audio: "🎵 Audio", file: "📄 Document", location: "📍 Location", contact: "👤 Contact", poll: "📊 Poll", sticker: "Sticker", product: "🛍 Product", money: "💸 Money", event: "📅 Event", call: "📞 Call" };
  return (m.body?.trim() ? (icon[m.kind] && m.kind !== "text" ? `${icon[m.kind].split(" ")[0]} ` : "") + m.body.trim() : icon[m.kind] ?? "Message").slice(0, 120);
};

export type NewMsg = { kind: string; body?: string; media?: Msg["media"]; data?: unknown; replyTo?: Id<"ttChatMessages">; forwarded?: number; mentions?: Uid[]; viewOnce?: boolean; asBusiness?: Id<"ttMerchants">; sendAt?: number };

/** Save a message and update the chat, everybody's inbox, and push notices. Channels do not touch their followers' rows. */
export async function send(ctx: MutationCtx, c: Chat, from: Uid, n: NewMsg): Promise<Id<"ttChatMessages">> {
  const t = now(), later = n.sendAt && n.sendAt > t + 30_000 ? n.sendAt : undefined, at = later ?? t;
  const id = await ctx.db.insert("ttChatMessages", {
    chatId: c._id, userId: from, asBusiness: n.asBusiness, kind: n.kind, body: n.body?.slice(0, 6000) || undefined, media: n.media?.length ? n.media : undefined,
    data: n.data === undefined ? undefined : JSON.stringify(n.data), replyTo: n.replyTo, forwarded: n.forwarded, mentions: n.mentions?.length ? n.mentions : undefined,
    viewOnce: n.viewOnce || undefined, at, scheduled: later ? true : undefined, changedAt: t, expiresAt: c.disappearS ? at + c.disappearS * 1000 : undefined,
  });
  if (!later) await delivered(ctx, c, from, id);
  return id;
}

/** The message shows: the chat's last line, unread counts, pushes. */
export async function delivered(ctx: MutationCtx, c: Chat, from: Uid, id: Id<"ttChatMessages">) {
  const m = await ctx.db.get("ttChatMessages", id); if (!m) return;
  const t = m.at, line = preview({ kind: m.kind, body: m.body, media: m.media });
  const fromBiz = !!m.asBusiness, sys = m.kind === "system";
  await ctx.db.patch("ttChats", c._id, { lastAt: t, lastText: line, lastBy: from, lastKind: m.kind, ...(c.kind === "business" && !fromBiz && !sys ? { bizUnread: (c.bizUnread ?? 0) + 1, bizClosed: false } : {}) });
  if (c.kind === "channel") {
    const me = await memberRow(ctx, c._id, from); if (me) await ctx.db.patch("ttChatMembers", me._id, { lastAt: t, readAt: t });
    return;
  }
  const sender = fromBiz && c.merchantId ? (await ctx.db.get("ttMerchants", c.merchantId))?.name ?? "Business" : nameOf(await ctx.db.get("ttUsers", from));
  for (const x of await membersOf(ctx, c._id)) {
    if (x.left || x.asked) continue;
    if (x.userId === from && !fromBiz) { await ctx.db.patch("ttChatMembers", x._id, { lastAt: t, readAt: Math.max(x.readAt, t), gotAt: Math.max(x.gotAt, t), markedUnread: false }); continue; }
    await ctx.db.patch("ttChatMembers", x._id, { lastAt: t, unread: x.unread + (sys ? 0 : 1) });
    const muted = (x.muteUntil ?? 0) > t, mentioned = m.mentions?.includes(x.userId);
    if (!sys && (!muted || mentioned)) await ctx.db.insert("ttPushQueue", {
      userId: x.userId, title: c.kind === "direct" || c.kind === "business" ? sender : `${sender} @ ${c.name ?? "Group"}`,
      body: m.viewOnce ? "📷 View once" : line, link: `/chat/${c._id}`, tag: `chat:${c._id}`,
    });
  }
  // a customer wrote to a business: tell the owner (or the staff member the chat is given to)
  if (c.kind === "business" && !fromBiz && !sys && c.merchantId) {
    const biz = await ctx.db.get("ttMerchants", c.merchantId), to = c.bizAssignee ?? biz?.ownerId;
    if (to && to !== from) await ctx.db.insert("ttPushQueue", { userId: to, title: `${sender} → ${biz?.name ?? "your business"}`, body: line, link: `/merchant/chat/${c._id}`, tag: `biz:${c._id}` });
  }
}

/** Admins, and the moderators they chose: remove messages, quiet and remove people. */
const isMod = (m: Member | null | undefined) => isAdmin(m) || m?.role === "moderator";
const system = (ctx: MutationCtx, c: Chat, by: Uid, body: string, data?: unknown) => send(ctx, c, by, { kind: "system", body, data });

async function newChat(ctx: MutationCtx, row: Partial<Chat> & { kind: string }, people: { userId: Uid; role: string }[]) {
  const t = now();
  const id = await ctx.db.insert("ttChats", { onlyAdminsPost: false, onlyAdminsEdit: false, members: people.length, lastAt: t, status: "active", ...row } as Omit<Chat, "_id" | "_creationTime">);
  for (const p of people) await ctx.db.insert("ttChatMembers", { chatId: id, userId: p.userId, role: p.role, joinedAt: t, lastAt: t, readAt: t, gotAt: t, unread: 0 });
  return (await ctx.db.get("ttChats", id))!;
}

export async function directChat(ctx: MutationCtx, me: Uid, other: Uid, line?: string): Promise<Chat> {
  if (me === other) {
    const self = await ctx.db.query("ttChats").withIndex("by_key", (q) => q.eq("key", `self:${me}`)).first();
    return self ?? newChat(ctx, { kind: "self", key: `self:${me}` }, [{ userId: me, role: "owner" }]);
  }
  const u = await ctx.db.get("ttUsers", other); if (!u || u.status !== "active") throw fail(404, "This person is not on Jamii", "NOT_FOUND");
  const key = line ? `${pairKey(me, other)}|${line}` : pairKey(me, other), old = await ctx.db.query("ttChats").withIndex("by_key", (q) => q.eq("key", key)).first();
  if (old) {
    for (const x of await membersOf(ctx, old._id, 3)) if (x.left) await ctx.db.patch("ttChatMembers", x._id, { left: false });
    if (old.status !== "active") await ctx.db.patch("ttChats", old._id, { status: "active" });
    return (await ctx.db.get("ttChats", old._id))!;
  }
  const disappear = (await presenceOf(ctx, me))?.defaultDisappearS;
  return newChat(ctx, { kind: "direct", key, disappearS: disappear || undefined, ...(line ? { lineNumber: line, lineOwner: other } : {}) }, [{ userId: me, role: "member" }, { userId: other, role: "member" }]);
}

async function bizChat(ctx: MutationCtx, me: Uid, merchantId: Id<"ttMerchants">): Promise<Chat> {
  const m = await ctx.db.get("ttMerchants", merchantId); if (!m || m.status !== "active") throw fail(404, "This business is not taking messages", "NOT_FOUND");
  const key = `${merchantId}|${me}`, old = await ctx.db.query("ttChats").withIndex("by_key", (q) => q.eq("key", key)).first();
  if (old) return old;
  const c = await newChat(ctx, { kind: "business", key, merchantId, customerId: me, bizUnread: 0 }, [{ userId: me, role: "member" }]);
  const s = await bizSettings(ctx, merchantId);
  if (s?.greeting) await send(ctx, c, m.ownerId, { kind: "text", body: s.greeting, asBusiness: merchantId });
  return (await ctx.db.get("ttChats", c._id))!;
}
const bizSettings = (ctx: QueryCtx, merchantId: Id<"ttMerchants">) => ctx.db.query("ttChatBizSettings").withIndex("by_merchantId", (q) => q.eq("merchantId", merchantId)).unique();
function openNow(hoursJson: string | undefined) {
  const hours = jsonOr<{ day: number; from: string; to: string }[]>(hoursJson, []); if (!hours.length) return true;
  const k = new Date(now() + 3 * 3600_000), day = k.getUTCDay(), hm = k.toISOString().slice(11, 16);
  return hours.some((h) => h.day === day && h.from <= hm && hm < h.to);
}

// ---------------- reading ----------------
type Ticks = "sent" | "got" | "read";
async function msgOut(ctx: QueryCtx, m: Msg, me: Uid, who: People, others: Member[], receiptsOff: Set<string>, c: Chat) {
  const deleted = !!m.deletedAt, mine = m.userId === me && !(c.kind === "business" && m.asBusiness && c.customerId === me);
  const from = m.asBusiness ? { ...(await business(ctx, m.asBusiness)), staff: mine || c.customerId !== me ? (await who(m.userId)).name : null } : await who(m.userId);
  const reacts = await ctx.db.query("ttChatReactions").withIndex("by_messageId_and_userId", (q) => q.eq("messageId", m._id)).take(200);
  const byEmoji = new Map<string, { emoji: string; count: number; mine: boolean }>();
  for (const r of reacts) { const e = byEmoji.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false }; e.count++; if (r.userId === me) e.mine = true; byEmoji.set(r.emoji, e); }
  let reply = null;
  if (m.replyTo) { const o = await ctx.db.get("ttChatMessages", m.replyTo); if (o) reply = { id: o._id, from: o.asBusiness ? (await business(ctx, o.asBusiness)).name : (await who(o.userId)).name, mine: o.userId === me, kind: o.kind, body: o.deletedAt ? "This message was deleted" : preview({ kind: o.kind, body: o.body, media: o.media }), thumb: o.media?.find((x) => x.type.startsWith("image"))?.url ?? null }; }
  let ticks: Ticks | null = null;
  if (mine && !m.scheduled) {
    const rest = others.filter((x) => x.userId !== m.userId && !x.left && !x.asked && x.joinedAt <= m.at);
    if (c.kind === "business" && !m.asBusiness) ticks = (c.bizUnread ?? 0) === 0 ? "read" : "got";
    else if (!rest.length) ticks = c.kind === "self" ? "read" : "sent";
    else ticks = rest.every((x) => x.readAt >= m.at && !receiptsOff.has(x.userId)) ? "read" : rest.every((x) => x.gotAt >= m.at || x.readAt >= m.at) ? "got" : "sent";
  }
  const data = jsonOr<Record<string, unknown> | null>(m.data, null);
  let poll = null;
  if (m.kind === "poll" && data) {
    const votes = await ctx.db.query("ttChatVotes").withIndex("by_messageId_and_userId", (q) => q.eq("messageId", m._id)).take(1100), opts = (data.options as string[]) ?? [];
    poll = { question: data.question, multi: !!data.multi, total: votes.length, options: opts.map((o, i) => ({ text: o, votes: votes.filter((x) => x.options.includes(i)).length, mine: votes.some((x) => x.userId === me && x.options.includes(i)) })) };
  }
  const opened = !!m.openedBy?.includes(me), hideOnce = m.viewOnce && !mine && opened;
  const star = await ctx.db.query("ttChatStars").withIndex("by_userId_and_messageId", (q) => q.eq("userId", me).eq("messageId", m._id)).first();
  return {
    id: m._id, chat_id: m.chatId, kind: m.kind, mine, from,
    body: deleted ? null : m.body ?? null, media: deleted || hideOnce ? [] : m.media ?? [], data: deleted ? null : data, poll,
    reply, forwarded: m.forwarded ?? 0, mentions: m.mentions ?? [], view_once: !!m.viewOnce, opened,
    at: m.at, scheduled: !!m.scheduled, edited: !!m.editedAt && !deleted, deleted, expires_at: m.expiresAt ?? null, pinned: (m.pinnedUntil ?? 0) > now(),
    reactions: [...byEmoji.values()], ticks, starred: !!star, changed_at: m.changedAt,
  };
}
type Out = Awaited<ReturnType<typeof msgOut>>;

async function visible(ctx: QueryCtx, m: Msg, me: Uid, cleared: number) {
  if (m.at < cleared) return false;
  if (m.scheduled && m.userId !== me) return false;
  if (m.expiresAt && m.expiresAt < now()) return false;
  return !(await ctx.db.query("ttChatHides").withIndex("by_userId_and_messageId", (q) => q.eq("userId", me).eq("messageId", m._id)).first());
}

async function receiptsOffOf(ctx: QueryCtx, list: Member[]) {
  const off = new Set<string>();
  for (const x of list.slice(0, 300)) { const p = await presenceOf(ctx, x.userId); if (p?.readReceipts === false) off.add(x.userId); }
  return off;
}

async function chatHead(ctx: QueryCtx, c: Chat, me: Uid, who: People, m: Member | null) {
  const t = await title(ctx, c, me, who), members = await membersOf(ctx, c._id, 300), inside = members.filter((x) => !x.left && !x.asked);
  let community = null; if (c.communityId) { const x = await ctx.db.get("ttChats", c.communityId); if (x) community = { id: x._id, name: x.name ?? "Community" }; }
  const b = t.other ? await blocked(ctx, me, t.other as Uid) : { iBlocked: false, blockedMe: false };
  return {
    id: c._id, kind: c.kind, ...t, about: c.about ?? (t.other ? (await presenceOf(ctx, t.other as Uid))?.about ?? null : null),
    members: c.members, role: m?.role ?? null, admin: isAdmin(m), mod: isMod(m), line: await lineTag(ctx, c, me), slow_s: c.slowS ?? 0, no_links: !!c.noLinks, words: isMod(m) ? c.words ?? [] : [], banned: isMod(m) ? await Promise.all((c.banned ?? []).slice(-60).map((x) => who(x))) : [], quiet_until: m?.quietUntil ?? null, only_admins_post: c.onlyAdminsPost, only_admins_edit: c.onlyAdminsEdit, approve_joins: !!c.approveJoins,
    disappear_s: c.disappearS ?? 0, muted_until: m?.muteUntil ?? null, pinned: !!m?.pinned, archived: !!m?.archived, folder: m?.folder ?? null,
    invite_code: isAdmin(m) ? c.inviteCode ?? null : null, community, announce: !!c.announce, public: !!c.public,
    can_post: c.kind === "channel" || c.announce || c.onlyAdminsPost ? isAdmin(m) : !b.blockedMe && !b.iBlocked,
    blocked: b.iBlocked, blocked_me: b.blockedMe,
    presence: t.other && !b.blockedMe ? await online(ctx, me, t.other as Uid) : null,
    people: c.kind === "channel" ? [] : await Promise.all(inside.slice(0, 120).map(async (x) => ({ ...(await who(x.userId)), role: x.role, quiet: (x.quietUntil ?? 0) > now() }))),
    asking: isAdmin(m) ? await Promise.all(members.filter((x) => x.asked).slice(0, 50).map((x) => who(x.userId))) : [],
  };
}

async function messagesPage(ctx: QueryCtx, c: Chat, me: Uid, m: Member | null, before?: number) {
  const who = peopleCache(ctx), others = await membersOf(ctx, c._id, 300), off = await receiptsOffOf(ctx, others), cleared = m?.clearedAt ?? 0;
  const rows = await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => (before ? q.eq("chatId", c._id).lt("at", before) : q.eq("chatId", c._id))).order("desc").take(PAGE + 20);
  const items: Out[] = [];
  for (const x of rows) { if (items.length >= PAGE) break; if (await visible(ctx, x, me, cleared)) items.push(await msgOut(ctx, x, me, who, others, off, c)); }
  return { items: items.reverse(), more: rows.length >= PAGE, who };
}

async function changesSince(ctx: QueryCtx, c: Chat, me: Uid, m: Member | null, after: number) {
  const who = peopleCache(ctx), others = await membersOf(ctx, c._id, 300), off = await receiptsOffOf(ctx, others), cleared = m?.clearedAt ?? 0;
  const rows = await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_changedAt", (q) => q.eq("chatId", c._id).gt("changedAt", after)).take(200);
  const items: Out[] = [];
  for (const x of rows) if (await visible(ctx, x, me, cleared)) items.push(await msgOut(ctx, x, me, who, others, off, c));
  return items;
}

async function typingIn(ctx: QueryCtx, c: Chat, me: Uid, who: People) {
  const out = [];
  for (const p of await ctx.db.query("ttChatPresence").withIndex("by_typingIn", (q) => q.eq("typingIn", c._id)).take(20))
    if (p.userId !== me && (p.typingAt ?? 0) > now() - TYPING_MS) out.push({ name: (await who(p.userId)).name.split(" ")[0], recording: !!p.recording });
  return out;
}

/** For a chat with one of several numbers: its owner sees the name they gave it, the other person sees the number. */
async function lineTag(ctx: QueryCtx, c: Chat, me: Uid) { if (!c.lineNumber) return null; const l = c.lineOwner === me ? await ctx.db.query("ttVoiceLines").withIndex("by_key", (q) => q.eq("key", c.lineNumber!)).unique() : null; return l?.name ?? showNumber(c.lineNumber); }
async function inboxRow(ctx: QueryCtx, c: Chat, x: Member, me: Uid, who: People) {
  const t = await title(ctx, c, me, who), typing = await typingIn(ctx, c, me, who);
  const last = c.lastBy ? (c.lastBy === me ? "You" : c.kind === "direct" ? null : (await who(c.lastBy)).name.split(" ")[0]) : null;
  const hide = (x.clearedAt ?? 0) >= c.lastAt;
  return {
    id: c._id, kind: c.kind, ...t, last_at: c.lastAt, last_text: hide ? "" : c.lastText ?? "", last_by: last, last_kind: c.lastKind ?? null,
    unread: x.unread, marked_unread: !!x.markedUnread, pinned: !!x.pinned, archived: !!x.archived, muted: (x.muteUntil ?? 0) > now(), folder: x.folder ?? null,
    line: await lineTag(ctx, c, me), typing, members: c.members, community_id: c.communityId ?? null, announce: !!c.announce, role: x.role,
  };
}

// ---------------- the handlers ----------------
const NEW_MSG = z.object({
  kind: z.enum(KINDS).default("text"), body: z.string().max(6000).optional(), media: MEDIA,
  data: z.record(z.string(), z.unknown()).optional(), replyTo: ID.optional(), mentions: z.array(ID).max(50).optional(),
  viewOnce: z.boolean().optional(), sendAt: z.number().optional(), clientId: z.string().max(40).optional(),
});
const PREFS = z.object({
  pinned: z.boolean().optional(), archived: z.boolean().optional(), muteHours: z.number().min(0).max(24 * 365 * 10).optional(),
  markedUnread: z.boolean().optional(), clear: z.boolean().optional(), folder: z.string().trim().max(30).nullable().optional(),
});
const PRIVACY = z.object({
  lastSeen: z.enum(["everyone", "contacts", "nobody"]).optional(), readReceipts: z.boolean().optional(), about: z.string().trim().max(140).optional(),
  photo: z.enum(["everyone", "contacts", "nobody"]).optional(), groupsFrom: z.enum(["everyone", "contacts"]).optional(), callsFrom: z.enum(["everyone", "contacts"]).optional(),
  defaultDisappearS: z.number().refine((n) => DISAPPEAR.includes(n), "Pick off, 24 hours, 7 days or 90 days").optional(),
  enterSends: z.boolean().optional(), wallpaper: z.string().max(40).optional(), fontSize: z.enum(["small", "medium", "large"]).optional(),
});

async function checkMessage(ctx: MutationCtx, c: Chat, me: Uid, b: z.infer<typeof NEW_MSG>) {
  if (b.kind === "text" && !b.body?.trim()) throw fail(400, "Type a message", "EMPTY");
  if (["image", "video", "audio", "voice", "file", "sticker"].includes(b.kind) && !b.media?.length) throw fail(400, "Add the file first", "EMPTY");
  if (b.kind === "poll") {
    const o = (b.data?.options as unknown[]) ?? [];
    if (!String(b.data?.question ?? "").trim() || !Array.isArray(o) || o.filter((x) => String(x).trim()).length < 2 || o.length > 12) throw fail(400, "A poll needs a question and 2 to 12 answers", "BAD_POLL");
    b.data = { question: String(b.data?.question).slice(0, 255), options: o.map((x) => String(x).slice(0, 100)).filter((x) => x.trim()), multi: !!b.data?.multi };
  }
  if (b.kind === "location") { const lat = Number(b.data?.lat), lng = Number(b.data?.lng); if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw fail(400, "Location missing", "BAD_LOCATION"); b.data = { lat, lng, name: String(b.data?.name ?? "").slice(0, 120), live_until: Number(b.data?.live_until) > now() ? Math.min(Number(b.data?.live_until), now() + 8 * 3600_000) : undefined }; }
  if (b.kind === "contact") b.data = { name: String(b.data?.name ?? "").slice(0, 80), phone: String(b.data?.phone ?? "").slice(0, 20), user_id: typeof b.data?.user_id === "string" ? b.data.user_id : undefined };
  if (b.kind === "product" || b.kind === "event") b.data = { title: String(b.data?.title ?? "").slice(0, 140), price: Number(b.data?.price) || undefined, image: typeof b.data?.image === "string" && /^https:/.test(b.data.image) ? b.data.image : undefined, link: typeof b.data?.link === "string" && b.data.link.startsWith("/") ? b.data.link.slice(0, 300) : undefined };
  let replyTo: Id<"ttChatMessages"> | undefined;
  if (b.replyTo) { const r = await msgOf(ctx, b.replyTo); if (r.chatId !== c._id) throw fail(400, "Reply to a message in this chat", "BAD_REPLY"); replyTo = r._id; }
  const mentions: Uid[] = [];
  for (const x of b.mentions ?? []) { const id = ctx.db.normalizeId("ttUsers", x); if (id && (await memberRow(ctx, c._id, id))) mentions.push(id); }
  return { replyTo, mentions };
}

/** The rules of a group: quiet people, slow mode, blocked words, no links. Admins and moderators are free of them. */
async function groupRules(ctx: QueryCtx, c: Chat, m: Member, text: string) {
  if (c.kind !== "group" || isMod(m)) return;
  if ((m.quietUntil ?? 0) > now()) throw fail(403, "A moderator paused your messages in this group for now", "QUIET");
  const t = ` ${text.toLowerCase()} `; if (c.words?.some((w) => t.includes(w.toLowerCase()))) throw fail(400, "This message has a word this group does not allow", "BAD_WORD");
  if (c.noLinks && /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|ke|co|io|me|info|xyz)\b/i.test(text)) throw fail(400, "Links are not allowed in this group", "NO_LINKS");
  if (c.slowS) { const last = (await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => q.eq("chatId", c._id).gt("at", now() - c.slowS! * 1000)).order("desc").take(300)).find((x) => x.userId === m.userId && x.kind !== "system"); if (last) throw fail(429, `Slow mode: you can write again in ${Math.max(1, Math.ceil((last.at + c.slowS * 1000 - now()) / 1000))} seconds`, "SLOW"); }
}
async function mayPost(ctx: QueryCtx, c: Chat, me: Uid, text = "") {
  const m = await mustMember(ctx, c, me); await groupRules(ctx, c, m, text);
  if ((c.kind === "channel" || c.announce || c.onlyAdminsPost) && !isAdmin(m)) throw fail(403, c.kind === "channel" ? "Only the channel’s admins post here" : "Only admins can send messages here", "ADMINS_ONLY");
  if (c.kind === "direct") {
    const [a, b] = (c.key ?? "").split("|") as Uid[], other = a === me ? b : a, x = await blocked(ctx, me, other);
    if (x.iBlocked) throw fail(403, "You blocked this person. Unblock them to send a message.", "BLOCKED");
    if (x.blockedMe) throw fail(403, "You cannot send messages to this person", "BLOCKED");
  }
  return m;
}

async function addPeople(ctx: MutationCtx, c: Chat, by: Uid, ids: string[]) {
  const t = now(); let added = 0; const names: string[] = [];
  for (const raw of ids.slice(0, 256)) {
    const id = ctx.db.normalizeId("ttUsers", raw); if (!id) continue;
    const u = await ctx.db.get("ttUsers", id); if (!u || u.status !== "active") continue;
    const p = await presenceOf(ctx, id); if (p?.groupsFrom === "contacts" && !(await isContact(ctx, by, id))) continue; // they only let contacts add them
    if ((await blocked(ctx, by, id)).blockedMe) continue;
    if (c.banned?.includes(id)) continue; // a moderator banned them
    const old = await memberRow(ctx, c._id, id);
    if (old && !old.left && !old.asked) continue;
    if (old) await ctx.db.patch("ttChatMembers", old._id, { left: false, asked: false, joinedAt: t, readAt: t, gotAt: t, unread: 0, role: "member" });
    else await ctx.db.insert("ttChatMembers", { chatId: c._id, userId: id, role: "member", joinedAt: t, lastAt: t, readAt: t, gotAt: t, unread: 0 });
    added++; names.push(nameOf(u).split(" ")[0]);
  }
  if (added > 1100 - c.members) throw fail(400, "A group can have up to 1,100 people", "FULL");
  if (added) { await ctx.db.patch("ttChats", c._id, { members: c.members + added }); await system(ctx, (await ctx.db.get("ttChats", c._id))!, by, `${nameOf(await ctx.db.get("ttUsers", by)).split(" ")[0]} added ${names.slice(0, 5).join(", ")}${names.length > 5 ? ` and ${names.length - 5} more` : ""}`); }
  return added;
}

export const handlers: Handlers = {
  // ----- inbox -----
  "GET /chat/inbox": read("user", async (ctx, r) => {
    const { archived, folder, line } = r.query(z.object({ archived: z.enum(["0", "1"]).optional(), folder: z.string().max(30).optional(), line: z.string().max(24).optional() })), who = peopleCache(ctx), items = [];
    for (const x of await ctx.db.query("ttChatMembers").withIndex("by_userId_and_lastAt", (q) => q.eq("userId", r.userId)).order("desc").take(300)) {
      if (x.left || x.asked || x.role === "follower") continue;
      if (!!x.archived !== (archived === "1")) continue;
      if (folder && folder !== "unread" && folder !== "groups" && x.folder !== folder) continue;
      const c = await ctx.db.get("ttChats", x.chatId); if (!c || c.status !== "active" || c.kind === "community") continue;
      if (folder === "unread" && !x.unread && !x.markedUnread) continue;
      if (folder === "groups" && c.kind !== "group") continue;
      if (line && (c.kind !== "direct" || (c.lineOwner === r.userId ? c.lineNumber : "main") !== line)) continue;
      items.push(await inboxRow(ctx, c, x, r.userId, who));
      if (items.length >= 150) break;
    }
    items.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.last_at - a.last_at);
    const all = await ctx.db.query("ttChatMembers").withIndex("by_userId_and_lastAt", (q) => q.eq("userId", r.userId)).order("desc").take(300);
    return { items, archived: all.filter((x) => x.archived && !x.left).length, folders: [...new Set(all.map((x) => x.folder).filter(Boolean))], unread_chats: all.filter((x) => !x.left && !x.archived && (x.unread > 0 || x.markedUnread) && x.role !== "follower").length };
  }),

  /** Every 2 seconds while Ji Chat is open: I am online, I got my messages, and what changed. */
  "POST /chat/sync": write("user", async (ctx, r) => {
    const { since } = r.body(z.object({ since: z.number().min(0).default(0) })), t = now(), who = peopleCache(ctx);
    const p = await presenceOf(ctx, r.userId);
    if (p) await ctx.db.patch("ttChatPresence", p._id, { onlineAt: t, ...((p.typingAt ?? 0) < t - TYPING_MS ? { typingIn: undefined, recording: undefined } : {}) });
    else await ctx.db.insert("ttChatPresence", { userId: r.userId, onlineAt: t });
    const mine = await ctx.db.query("ttChatMembers").withIndex("by_userId_and_lastAt", (q) => q.eq("userId", r.userId)).order("desc").take(60);
    const changed = [], calls = [], quiet: number[] = []; // quiet: calls nobody took
    for (const x of mine) {
      if (x.left) continue;
      if (x.gotAt < x.lastAt) await ctx.db.patch("ttChatMembers", x._id, { gotAt: t });
      const c = await ctx.db.get("ttChats", x.chatId); if (!c || c.status !== "active") continue;
      if (x.lastAt > since && x.role !== "follower" && c.kind !== "community") changed.push(await inboxRow(ctx, c, x, r.userId, who));
      const call = await ctx.db.query("ttChatCalls").withIndex("by_chatId_and_startedAt", (q) => q.eq("chatId", c._id)).order("desc").first();
      if (call && call.byId !== r.userId && c.kind === "direct" && isMissed(call, r.userId)) quiet.push(call.startedAt);
      if (call && ["ringing", "live"].includes(call.status) && call.lastPing > t - 40_000 && call.byId !== r.userId && !call.inCall.includes(r.userId) && !call.declined.includes(r.userId) && (call.status === "ringing" || c.kind !== "direct") && call.startedAt > t - 60_000) {
        const t2 = await title(ctx, c, r.userId, who), by = await who(call.byId);
        calls.push({ id: call._id, chat_id: c._id, kind: call.kind, by, chat: t2.name, photo: c.kind === "direct" ? by.photo : t2.photo, group: c.kind !== "direct", started_at: call.startedAt, from: call.from ? showNumber(call.from) : null, to_line: (await lineTag(ctx, c, r.userId)) });
      }
    }
    const missed = quiet.filter((at) => at > (p?.callsSeenAt ?? 0)).length;
    const unread = mine.filter((x) => !x.left && !x.archived && x.role !== "follower" && (x.unread > 0 || x.markedUnread) && (x.muteUntil ?? 0) < t).length;
    return { now: t, changed, calls, unread, missed };
  }),

  "POST /chat/contacts": read("user", async (ctx, r) => {
    const { phones } = r.body(z.object({ phones: z.array(z.string().max(24)).max(500) })), who = peopleCache(ctx), out = [];
    for (const raw of phones) {
      let phone: string; try { phone = normalizePhone(raw); } catch { continue; }
      const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();
      if (u && u.status === "active" && !u.isDemo) out.push({ ...(await who(u._id)), phone_in: raw, about: (await presenceOf(ctx, u._id))?.about ?? null });
    }
    return { items: out };
  }),
  "GET /chat/people": read("user", async (ctx, r) => {
    const { q } = r.query(z.object({ q: z.string().trim().max(60).default("") })), who = peopleCache(ctx), out: Awaited<ReturnType<People>>[] = [], seen = new Set<string>();
    // a phone number finds the person; otherwise the people I chat with, then people I follow
    if (/^[+\d\s-]{9,}$/.test(q)) { const ours = await ownerOfJamii(ctx, q); if (ours) return { items: ours.user && ours.user._id !== r.userId ? [await who(ours.user._id)] : [] }; try { const phone = normalizePhone(q), u = await ctx.db.query("ttUsers").withIndex("by_phone", (x) => x.eq("phone", phone)).first(); if (u && u.status === "active" && u._id !== r.userId) return { items: [{ ...(await who(u._id)), about: (await presenceOf(ctx, u._id))?.about ?? null }] }; } catch { /* not a phone */ } return { items: [] }; }
    if (q.startsWith("@") && q.length > 2) { const u = await ctx.db.query("ttUsers").withIndex("by_usernameLower", (x) => x.eq("usernameLower", q.slice(1).toLowerCase())).first(); if (u && u.status === "active") return { items: [await who(u._id)] }; }
    for (const x of await ctx.db.query("ttChatMembers").withIndex("by_userId_and_lastAt", (z2) => z2.eq("userId", r.userId)).order("desc").take(200)) {
      const c = await ctx.db.get("ttChats", x.chatId); if (!c || c.kind !== "direct") continue;
      const other = (c.key ?? "").split("|").find((k) => k !== r.userId) as Uid | undefined; if (!other || seen.has(other)) continue;
      seen.add(other); const p = await who(other); if (!q || p.name.toLowerCase().includes(q.toLowerCase())) out.push(p);
    }
    for (const f of await ctx.db.query("ttSocialFollows").withIndex("by_userId", (z2) => z2.eq("userId", r.userId)).take(300)) {
      if (!f.target.startsWith("u:")) continue; const id = ctx.db.normalizeId("ttUsers", f.target.slice(2)); if (!id || seen.has(id) || id === r.userId) continue;
      seen.add(id); const p = await who(id); if (!q || p.name.toLowerCase().includes(q.toLowerCase())) out.push(p);
    }
    return { items: out.slice(0, 120) };
  }),

  // ----- starting chats -----
  "POST /chat/direct": write("user", async (ctx, r) => {
    const b = r.body(z.object({ userId: ID.optional(), phone: z.string().max(24).optional() }));
    let other: Uid | null = b.userId ? ctx.db.normalizeId("ttUsers", b.userId) : null;
    let line: string | undefined;
    const ours = !other && b.phone ? await ownerOfJamii(ctx, b.phone) : undefined;
    if (ours) { if (!ours.user) throw fail(404, "Nobody has this Jamii number yet", "NOT_ON_JAMII"); other = ours.user._id; if (other !== r.userId) line = ours.number; }
    if (!other && b.phone) { const phone = normalizePhone(b.phone), linked = await ctx.db.query("ttPhoneLinks").withIndex("by_number", (q) => q.eq("number", realPhone(phone))).unique(), u = linked ? await ctx.db.get("ttUsers", linked.userId) : await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first(); if (u && linked && realPhone(u.phone) !== linked.number && u._id !== r.userId) line = linked.number; if (!u) throw fail(404, "This number is not on Jamii yet. Invite them!", "NOT_ON_JAMII"); other = u._id; }
    if (!other) throw fail(400, "Pick a person", "BAD_REQUEST");
    return { id: (await directChat(ctx, r.userId, other, line))._id };
  }),
  "POST /chat/business": write("user", async (ctx, r) => {
    const b = r.body(z.object({ merchantId: ID.optional(), slug: z.string().max(80).optional() }));
    let id = b.merchantId ? ctx.db.normalizeId("ttMerchants", b.merchantId) : null;
    if (!id && b.slug) id = (await ctx.db.query("ttMerchants").withIndex("by_slug", (q) => q.eq("slug", b.slug!.toLowerCase())).first())?._id ?? null;
    if (!id) throw fail(404, "Business not found", "NOT_FOUND");
    return { id: (await bizChat(ctx, r.userId, id))._id };
  }),
  "POST /chat/groups": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(1).max(100), about: z.string().trim().max(500).optional(), photoUrl: MEDIA_URL.optional(), members: z.array(ID).max(256).default([]), disappearS: z.number().optional(), communityId: ID.optional() }));
    let communityId: Id<"ttChats"> | undefined;
    if (b.communityId) { const cm = await chatOf(ctx, b.communityId); if (cm.kind !== "community" || !isAdmin(await memberRow(ctx, cm._id, r.userId))) throw fail(403, "Only community admins add groups", "FORBIDDEN"); communityId = cm._id; }
    const c = await newChat(ctx, { kind: "group", name: b.name, about: b.about, photoUrl: b.photoUrl, ownerId: r.userId, inviteCode: randomCode(12), communityId, disappearS: DISAPPEAR.includes(b.disappearS ?? 0) ? b.disappearS || undefined : undefined }, [{ userId: r.userId, role: "owner" }]);
    await system(ctx, c, r.userId, `${nameOf(r.user).split(" ")[0]} created the group “${b.name}”`);
    await addPeople(ctx, (await ctx.db.get("ttChats", c._id))!, r.userId, b.members);
    return created({ id: c._id });
  }),
  "POST /chat/communities": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(1).max(100), about: z.string().trim().max(2000).optional(), photoUrl: MEDIA_URL.optional() }));
    const cm = await newChat(ctx, { kind: "community", name: b.name, about: b.about, photoUrl: b.photoUrl, ownerId: r.userId, inviteCode: randomCode(12) }, [{ userId: r.userId, role: "owner" }]);
    const ann = await newChat(ctx, { kind: "group", name: `${b.name} · Announcements`, photoUrl: b.photoUrl, ownerId: r.userId, communityId: cm._id, announce: true, onlyAdminsPost: true, onlyAdminsEdit: true, inviteCode: randomCode(12) }, [{ userId: r.userId, role: "owner" }]);
    await system(ctx, ann, r.userId, `Welcome to ${b.name}. Admins share news here.`);
    return created({ id: cm._id, announcements: ann._id });
  }),
  "GET /chat/communities/:id": read("user", async (ctx, r) => {
    const cm = await chatOf(ctx, r.params.id); if (cm.kind !== "community") throw fail(404, "Community not found", "NOT_FOUND");
    const me = await memberRow(ctx, cm._id, r.userId), groups = [];
    for (const g of await ctx.db.query("ttChats").withIndex("by_communityId", (q) => q.eq("communityId", cm._id)).take(100)) {
      if (g.status !== "active") continue; const x = await memberRow(ctx, g._id, r.userId);
      groups.push({ id: g._id, name: g.name, photo: g.photoUrl ?? null, members: g.members, announce: !!g.announce, inside: !!x && !x.left && !x.asked, asked: !!x?.asked, last_text: g.lastText ?? "", last_at: g.lastAt });
    }
    groups.sort((a, b) => Number(b.announce) - Number(a.announce) || b.last_at - a.last_at);
    return { id: cm._id, name: cm.name, about: cm.about ?? null, photo: cm.photoUrl ?? null, admin: isAdmin(me), invite_code: isAdmin(me) ? cm.inviteCode : null, groups, members: groups.find((g) => g.announce)?.members ?? 0 };
  }),
  "GET /chat/communities": read("user", async (ctx, r) => {
    const out: { id: Id<"ttChats">; name: string; photo: string | null; last_at: number }[] = [];
    for (const x of await ctx.db.query("ttChatMembers").withIndex("by_userId_and_lastAt", (q) => q.eq("userId", r.userId)).order("desc").take(300)) {
      if (x.left) continue; const c = await ctx.db.get("ttChats", x.chatId); if (!c || c.status !== "active") continue;
      const cmId = c.kind === "community" ? c._id : c.communityId; if (!cmId || out.some((o) => o.id === cmId)) continue;
      const cm = c.kind === "community" ? c : await ctx.db.get("ttChats", cmId); if (!cm || cm.status !== "active") continue;
      out.push({ id: cm._id, name: cm.name ?? "Community", photo: cm.photoUrl ?? null, last_at: c.lastAt });
    }
    return { items: out };
  }),
  "POST /chat/communities/:id/groups": write("user", async (ctx, r) => {
    const cm = await chatOf(ctx, r.params.id), { chatId } = r.body(z.object({ chatId: ID }));
    if (cm.kind !== "community" || !isAdmin(await memberRow(ctx, cm._id, r.userId))) throw fail(403, "Only community admins add groups", "FORBIDDEN");
    const g = await chatOf(ctx, chatId); if (g.kind !== "group" || !isAdmin(await memberRow(ctx, g._id, r.userId))) throw fail(403, "You must be an admin of the group", "FORBIDDEN");
    await ctx.db.patch("ttChats", g._id, { communityId: cm._id }); await system(ctx, g, r.userId, `This group is now in the community “${cm.name}”`);
    return OK;
  }),

  // ----- channels -----
  "POST /chat/channels": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(2).max(100), about: z.string().trim().max(1000).optional(), photoUrl: MEDIA_URL.optional(), public: z.boolean().default(true) }));
    const c = await newChat(ctx, { kind: "channel", name: b.name, about: b.about, photoUrl: b.photoUrl, ownerId: r.userId, public: b.public, onlyAdminsPost: true, onlyAdminsEdit: true, inviteCode: randomCode(12) }, [{ userId: r.userId, role: "owner" }]);
    return created({ id: c._id });
  }),
  "GET /chat/channels": read("user", async (ctx, r) => {
    const { q } = r.query(z.object({ q: z.string().trim().max(60).default("") }));
    const mine = [], seen = new Set<string>();
    for (const x of await ctx.db.query("ttChatMembers").withIndex("by_userId_and_lastAt", (z2) => z2.eq("userId", r.userId)).order("desc").take(300)) {
      if (x.left) continue; const c = await ctx.db.get("ttChats", x.chatId); if (!c || c.kind !== "channel" || c.status !== "active") continue;
      seen.add(c._id); mine.push({ id: c._id, name: c.name, photo: c.photoUrl ?? null, followers: c.members, last_text: c.lastText ?? "", last_at: c.lastAt, unread: c.lastAt > x.readAt, admin: isAdmin(x) });
    }
    mine.sort((a, b) => b.last_at - a.last_at);
    const found = q ? await ctx.db.query("ttChats").withSearchIndex("search_name", (s) => s.search("name", q).eq("kind", "channel").eq("public", true)).take(30)
      : await ctx.db.query("ttChats").withIndex("by_kind_and_members", (s) => s.eq("kind", "channel")).order("desc").take(60);
    const find = found.filter((c) => c.status === "active" && c.public && !seen.has(c._id)).slice(0, 30).map((c) => ({ id: c._id, name: c.name, photo: c.photoUrl ?? null, followers: c.members, about: c.about ?? null }));
    return { mine, find };
  }),
  "POST /chat/channels/:id/follow": write("user", async (ctx, r) => {
    const c = await chatOf(ctx, r.params.id), { on } = r.body(z.object({ on: z.boolean().default(true) })); if (c.kind !== "channel") throw fail(404, "Channel not found", "NOT_FOUND");
    const x = await memberRow(ctx, c._id, r.userId), t = now();
    if (on && (!x || x.left)) { if (x) await ctx.db.patch("ttChatMembers", x._id, { left: false, joinedAt: t, readAt: t }); else await ctx.db.insert("ttChatMembers", { chatId: c._id, userId: r.userId, role: "follower", joinedAt: t, lastAt: t, readAt: t, gotAt: t, unread: 0 }); await ctx.db.patch("ttChats", c._id, { members: c.members + 1 }); }
    if (!on && x && !x.left) { if (x.role === "owner") throw fail(400, "You own this channel", "OWNER"); await ctx.db.patch("ttChatMembers", x._id, { left: true }); await ctx.db.patch("ttChats", c._id, { members: Math.max(0, c.members - 1) }); }
    return OK;
  }),

  // ----- one chat -----
  "GET /chat/:id": read("user", async (ctx, r) => {
    const { before } = r.query(z.object({ before: z.coerce.number().optional() })), c = await chatOf(ctx, r.params.id);
    const m = await memberRow(ctx, c._id, r.userId);
    if (!m || m.left || m.asked) {
      // a public channel can be read before following
      if (!(c.kind === "channel" && c.public)) throw fail(403, m?.asked ? "An admin has not let you in yet" : "You are not in this chat", "NOT_MEMBER");
    }
    const page = await messagesPage(ctx, c, r.userId, m && !m.left ? m : null, before), head = before ? null : await chatHead(ctx, c, r.userId, page.who, m && !m.left ? m : null);
    const pinned = before ? [] : (await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => q.eq("chatId", c._id)).order("desc").take(400)).filter((x) => (x.pinnedUntil ?? 0) > now() && !x.deletedAt).slice(0, 3).map((x) => ({ id: x._id, text: preview({ kind: x.kind, body: x.body, media: x.media }) }));
    return { chat: head, messages: page.items, more: page.more, pinned, following: !!m && !m.left, now: now() };
  }),
  /** While a chat is open (every 1.5 s): changes since `after`, who is typing, and "I read it". */
  "POST /chat/:id/pull": write("user", async (ctx, r) => {
    const b = r.body(z.object({ after: z.number().min(0), seen: z.boolean().default(true) })), c = await chatOf(ctx, r.params.id), t = now();
    const m = await memberRow(ctx, c._id, r.userId);
    if (!m || m.left) { if (c.kind === "channel" && c.public) return { items: await changesSince(ctx, c, r.userId, null, b.after), typing: [], presence: null, now: t }; throw fail(403, "You are not in this chat", "NOT_MEMBER"); }
    if (b.seen && (m.unread || m.readAt < c.lastAt || m.markedUnread)) await ctx.db.patch("ttChatMembers", m._id, { readAt: t, gotAt: t, unread: 0, markedUnread: false });
    const who = peopleCache(ctx), t2 = c.kind === "direct" ? await title(ctx, c, r.userId, who) : null;
    return { items: await changesSince(ctx, c, r.userId, m, b.after), typing: await typingIn(ctx, c, r.userId, who), presence: t2?.other ? await online(ctx, r.userId, t2.other as Uid) : null, now: t };
  }),
  "POST /chat/:id/typing": write("user", async (ctx, r) => {
    const b = r.body(z.object({ on: z.boolean(), recording: z.boolean().optional() })), c = await chatOf(ctx, r.params.id); await mustMember(ctx, c, r.userId);
    const p = await presenceOf(ctx, r.userId), t = now(), patch = b.on ? { typingIn: c._id, typingAt: t, recording: !!b.recording, onlineAt: t } : { typingIn: undefined, typingAt: undefined, recording: undefined };
    if (p) await ctx.db.patch("ttChatPresence", p._id, patch); else await ctx.db.insert("ttChatPresence", { userId: r.userId, onlineAt: t, ...patch });
    return OK;
  }),
  "POST /chat/:id/messages": write("user", async (ctx, r) => {
    const b = r.body(NEW_MSG), c = await chatOf(ctx, r.params.id); await mayPost(ctx, c, r.userId, `${b.body ?? ""} ${b.data ? JSON.stringify(b.data) : ""}`);
    if (c.kind === "business" && c.customerId !== r.userId) throw fail(403, "Answer from the business inbox", "BUSINESS");
    const x = await checkMessage(ctx, c, r.userId, b);
    const id = await send(ctx, c, r.userId, { kind: b.kind, body: b.body?.trim(), media: b.media, data: b.data, replyTo: x.replyTo, mentions: x.mentions, viewOnce: b.viewOnce && ["image", "video", "voice"].includes(b.kind), sendAt: b.sendAt });
    await afterCustomer(ctx, c, r.userId);
    return created({ id, client_id: b.clientId ?? null });
  }),
  "POST /chat/:id/read": write("user", async (ctx, r) => {
    const c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId), t = now();
    await ctx.db.patch("ttChatMembers", m._id, { readAt: t, gotAt: t, unread: 0, markedUnread: false }); return OK;
  }),
  "POST /chat/:id/prefs": write("user", async (ctx, r) => {
    const b = r.body(PREFS), c = await chatOf(ctx, r.params.id), m = await memberRow(ctx, c._id, r.userId); if (!m) throw fail(403, "You are not in this chat", "NOT_MEMBER");
    const t = now();
    await ctx.db.patch("ttChatMembers", m._id, {
      ...(b.pinned !== undefined ? { pinned: b.pinned } : {}), ...(b.archived !== undefined ? { archived: b.archived, pinned: b.archived ? false : m.pinned } : {}),
      ...(b.muteHours !== undefined ? { muteUntil: b.muteHours ? t + b.muteHours * 3600_000 : undefined } : {}), ...(b.markedUnread !== undefined ? { markedUnread: b.markedUnread, ...(b.markedUnread ? {} : { unread: 0 }) } : {}),
      ...(b.clear ? { clearedAt: t, unread: 0 } : {}), ...(b.folder !== undefined ? { folder: b.folder || undefined } : {}),
    });
    if (b.pinned) { const pinned = (await ctx.db.query("ttChatMembers").withIndex("by_userId_and_lastAt", (q) => q.eq("userId", r.userId)).take(500)).filter((x) => x.pinned && !x.left); if (pinned.length > 5) throw fail(400, "You can pin up to 5 chats", "TOO_MANY_PINS"); }
    return OK;
  }),
  "PATCH /chat/:id": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(1).max(100).optional(), about: z.string().trim().max(2000).optional(), photoUrl: MEDIA_URL.nullable().optional(), onlyAdminsPost: z.boolean().optional(), onlyAdminsEdit: z.boolean().optional(), approveJoins: z.boolean().optional(), disappearS: z.number().optional(), public: z.boolean().optional() }));
    const c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId);
    if (c.kind === "business") throw fail(400, "Business chats are set up in the business inbox", "BUSINESS");
    const adminOnly = b.onlyAdminsPost !== undefined || b.onlyAdminsEdit !== undefined || b.approveJoins !== undefined || b.public !== undefined || c.onlyAdminsEdit || c.kind === "channel" || c.kind === "community";
    if (adminOnly && c.kind !== "direct" && !isAdmin(m)) throw fail(403, "Only admins can change this", "ADMINS_ONLY");
    if ((b.name || b.about !== undefined || b.photoUrl !== undefined) && c.kind === "direct") throw fail(400, "A one-to-one chat has no name", "DIRECT");
    if (b.disappearS !== undefined && !DISAPPEAR.includes(b.disappearS)) throw fail(400, "Pick off, 24 hours, 7 days or 90 days", "BAD_TIMER");
    await ctx.db.patch("ttChats", c._id, {
      ...(b.name ? { name: b.name } : {}), ...(b.about !== undefined ? { about: b.about } : {}), ...(b.photoUrl !== undefined ? { photoUrl: b.photoUrl ?? undefined } : {}),
      ...(b.onlyAdminsPost !== undefined ? { onlyAdminsPost: b.onlyAdminsPost } : {}), ...(b.onlyAdminsEdit !== undefined ? { onlyAdminsEdit: b.onlyAdminsEdit } : {}),
      ...(b.approveJoins !== undefined ? { approveJoins: b.approveJoins } : {}), ...(b.disappearS !== undefined ? { disappearS: b.disappearS || undefined } : {}), ...(b.public !== undefined ? { public: b.public } : {}),
    });
    const who = nameOf(r.user).split(" ")[0], fresh = (await ctx.db.get("ttChats", c._id))!;
    if (b.name && b.name !== c.name) await system(ctx, fresh, r.userId, `${who} changed the name to “${b.name}”`);
    if (b.disappearS !== undefined && b.disappearS !== (c.disappearS ?? 0)) await system(ctx, fresh, r.userId, b.disappearS ? `${who} turned on disappearing messages: new messages go after ${b.disappearS === 86400 ? "24 hours" : b.disappearS === 604800 ? "7 days" : "90 days"}` : `${who} turned off disappearing messages`);
    if (b.onlyAdminsPost !== undefined && b.onlyAdminsPost !== c.onlyAdminsPost) await system(ctx, fresh, r.userId, b.onlyAdminsPost ? `${who} changed the settings so only admins can send messages` : `${who} let everyone send messages`);
    return OK;
  }),
  "POST /chat/:id/members": write("user", async (ctx, r) => {
    const { userIds } = r.body(z.object({ userIds: z.array(ID).min(1).max(256) })), c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId);
    if (c.kind !== "group") throw fail(400, "Add people to a group", "NOT_GROUP"); if (c.onlyAdminsEdit && !isAdmin(m)) throw fail(403, "Only admins can add people", "ADMINS_ONLY");
    return { added: await addPeople(ctx, c, r.userId, userIds) };
  }),
  "DELETE /chat/:id/members/:userId": write("user", async (ctx, r) => {
    const c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId), id = ctx.db.normalizeId("ttUsers", r.params.userId); if (!id) throw fail(404, "Not found", "NOT_FOUND");
    const x = await memberRow(ctx, c._id, id); if (!x || x.left) return OK;
    if (!isAdmin(m) || x.role === "owner") throw fail(403, "Only admins can remove people", "ADMINS_ONLY");
    if (x.asked) { await ctx.db.delete("ttChatMembers", x._id); return OK; }
    await ctx.db.patch("ttChatMembers", x._id, { left: true, role: "member" }); await ctx.db.patch("ttChats", c._id, { members: Math.max(0, c.members - 1) });
    await system(ctx, c, r.userId, `${nameOf(r.user).split(" ")[0]} removed ${nameOf(await ctx.db.get("ttUsers", id)).split(" ")[0]}`);
    return OK;
  }),
  "POST /chat/:id/members/:userId/admin": write("user", async (ctx, r) => {
    const { on } = r.body(z.object({ on: z.boolean() })), c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId), id = ctx.db.normalizeId("ttUsers", r.params.userId);
    if (!isAdmin(m)) throw fail(403, "Only admins can do this", "ADMINS_ONLY");
    const x = id ? await memberRow(ctx, c._id, id) : null; if (!x || x.left || x.role === "owner") throw fail(404, "Not in this chat", "NOT_FOUND");
    if (x.asked) { if (on) { await ctx.db.patch("ttChatMembers", x._id, { asked: false, joinedAt: now() }); await ctx.db.patch("ttChats", c._id, { members: c.members + 1 }); await system(ctx, c, r.userId, `${nameOf(await ctx.db.get("ttUsers", x.userId)).split(" ")[0]} joined`); } return OK; }
    await ctx.db.patch("ttChatMembers", x._id, { role: on ? "admin" : c.kind === "channel" ? "follower" : "member" }); return OK;
  }),
  // ----- moderators of a group -----
  "PUT /chat/:id/rules": write("user", async (ctx, r) => {
    const b = r.body(z.object({ slowS: z.union([0, 10, 30, 60, 300, 900].map((n) => z.literal(n)) as never).optional(), words: z.array(z.string().trim().min(2).max(40)).max(100).optional(), noLinks: z.boolean().optional() })) as { slowS?: number; words?: string[]; noLinks?: boolean }, c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId);
    if (c.kind !== "group") throw fail(400, "Rules are for groups", "NOT_GROUP"); if (!isMod(m)) throw fail(403, "Only admins and moderators can do this", "ADMINS_ONLY");
    await ctx.db.patch("ttChats", c._id, { ...(b.slowS !== undefined ? { slowS: b.slowS || undefined } : {}), ...(b.words ? { words: b.words } : {}), ...(b.noLinks !== undefined ? { noLinks: b.noLinks } : {}) }); return OK;
  }),
  "POST /chat/:id/members/:userId/rule": write("user", async (ctx, r) => {
    const b = r.body(z.object({ act: z.enum(["quiet", "speak", "ban", "unban", "moderator", "member"]), hours: z.number().min(1).max(24 * 30).optional() })), c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId), id = ctx.db.normalizeId("ttUsers", r.params.userId), x = id ? await memberRow(ctx, c._id, id) : null, first = nameOf(r.user).split(" ")[0];
    if (c.kind !== "group") throw fail(400, "This is for groups", "NOT_GROUP"); if (!isMod(m) || (["moderator", "member"].includes(b.act) && !isAdmin(m))) throw fail(403, "Only admins and moderators can do this", "ADMINS_ONLY"); if (!id) throw fail(404, "Not found", "NOT_FOUND");
    if (b.act === "unban") { await ctx.db.patch("ttChats", c._id, { banned: (c.banned ?? []).filter((y) => y !== id) }); return OK; }
    if (!x || x.role === "owner" || (isMod(x) && !isAdmin(m)) || (isAdmin(x) && m.role !== "owner")) throw fail(403, "You cannot do this to an admin or moderator", "ADMINS_ONLY");
    const name = nameOf(await ctx.db.get("ttUsers", id)).split(" ")[0];
    if (b.act === "quiet") { await ctx.db.patch("ttChatMembers", x._id, { quietUntil: now() + (b.hours ?? 24) * 3600_000 }); await system(ctx, c, r.userId, `${first} paused messages from ${name} for ${b.hours ?? 24} hours`); }
    else if (b.act === "speak") await ctx.db.patch("ttChatMembers", x._id, { quietUntil: undefined });
    else if (b.act === "ban") { await ctx.db.patch("ttChats", c._id, { banned: [...new Set([...(c.banned ?? []), id])].slice(-500), members: x.left ? c.members : Math.max(0, c.members - 1) }); await ctx.db.patch("ttChatMembers", x._id, { left: true, role: "member" }); if (!x.left) await system(ctx, (await ctx.db.get("ttChats", c._id))!, r.userId, `${first} removed ${name} from the group`); }
    else { if (x.left || x.asked) throw fail(404, "Not in this group", "NOT_FOUND"); await ctx.db.patch("ttChatMembers", x._id, { role: b.act === "moderator" ? "moderator" : "member" }); if (b.act === "moderator") await system(ctx, c, r.userId, `${name} is now a moderator`); }
    return OK;
  }),
  /** Tell the admins and moderators of this group about a message. */
  "POST /chat/messages/:id/flag": write("user", async (ctx, r) => {
    const { why } = r.body(z.object({ why: z.string().trim().min(3).max(200) })), id = ctx.db.normalizeId("ttChatMessages", r.params.id), x = id ? await ctx.db.get("ttChatMessages", id) : null; if (!x) throw fail(404, "Not found", "NOT_FOUND");
    const c = await chatOf(ctx, x.chatId); await mustMember(ctx, c, r.userId); if (c.kind !== "group") throw fail(400, "This is for groups", "NOT_GROUP");
    for (const y of (await membersOf(ctx, c._id, 1100)).filter((y) => !y.left && isMod(y) && y.userId !== r.userId).slice(0, 20)) await ctx.db.insert("ttNotices", { userId: y.userId, title: `Reported in ${c.name ?? "your group"}: ${why}`, body: `${nameOf(await ctx.db.get("ttUsers", x.userId))}: ${(x.body ?? "a file or photo").slice(0, 120)}`, link: `/chat/${c._id}` });
    return OK;
  }),
  "POST /chat/:id/leave": write("user", async (ctx, r) => {
    const c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId);
    if (c.kind === "direct" || c.kind === "self" || c.kind === "business") { await ctx.db.patch("ttChatMembers", m._id, { archived: true, clearedAt: now() }); return OK; }
    await ctx.db.patch("ttChatMembers", m._id, { left: true, pinned: false });
    const rest = (await membersOf(ctx, c._id)).filter((x) => !x.left && !x.asked && x.userId !== r.userId);
    await ctx.db.patch("ttChats", c._id, { members: rest.length, ...(rest.length ? {} : { status: "gone" }) });
    if (m.role === "owner" && rest.length && !rest.some((x) => isAdmin(x))) await ctx.db.patch("ttChatMembers", rest[0]._id, { role: "admin" });
    if (c.kind !== "channel" && rest.length) await system(ctx, c, r.userId, `${nameOf(r.user).split(" ")[0]} left`);
    return OK;
  }),
  "POST /chat/:id/invite": write("user", async (ctx, r) => {
    const c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId); if (!isAdmin(m)) throw fail(403, "Only admins can reset the link", "ADMINS_ONLY");
    const code = randomCode(12); await ctx.db.patch("ttChats", c._id, { inviteCode: code }); return { code };
  }),
  "GET /chat/join/:code": read("user", async (ctx, r) => {
    const c = await ctx.db.query("ttChats").withIndex("by_inviteCode", (q) => q.eq("inviteCode", r.params.code)).first(); if (!c || c.status !== "active") throw fail(404, "This invite link does not work any more", "NOT_FOUND");
    const m = await memberRow(ctx, c._id, r.userId);
    return { id: c._id, kind: c.kind, name: c.name, about: c.about ?? null, photo: c.photoUrl ?? null, members: c.members, inside: !!m && !m.left && !m.asked, asked: !!m?.asked, approve: !!c.approveJoins };
  }),
  "POST /chat/join/:code": write("user", async (ctx, r) => {
    const c = await ctx.db.query("ttChats").withIndex("by_inviteCode", (q) => q.eq("inviteCode", r.params.code)).first(); if (!c || c.status !== "active") throw fail(404, "This invite link does not work any more", "NOT_FOUND");
    const m = await memberRow(ctx, c._id, r.userId), t = now();
    if (c.banned?.includes(r.userId)) throw fail(403, "You cannot join this group", "BANNED");
    if (m && !m.left && !m.asked) return { id: c._id, inside: true };
    if (c.kind === "community") { const ann = (await ctx.db.query("ttChats").withIndex("by_communityId", (q) => q.eq("communityId", c._id)).take(100)).find((x) => x.announce); if (!m) await ctx.db.insert("ttChatMembers", { chatId: c._id, userId: r.userId, role: "member", joinedAt: t, lastAt: t, readAt: t, gotAt: t, unread: 0 }); if (ann) await addPeople(ctx, ann, r.userId, [r.userId]); return { id: ann?._id ?? c._id, inside: true, community: c._id }; }
    if (c.approveJoins) { if (m) await ctx.db.patch("ttChatMembers", m._id, { asked: true, left: false }); else await ctx.db.insert("ttChatMembers", { chatId: c._id, userId: r.userId, role: "member", joinedAt: t, lastAt: t, readAt: t, gotAt: t, unread: 0, asked: true }); return { id: c._id, inside: false, asked: true }; }
    if (m) { await ctx.db.patch("ttChatMembers", m._id, { left: false, asked: false, joinedAt: t, readAt: t, gotAt: t, unread: 0, role: c.kind === "channel" ? "follower" : "member" }); }
    else await ctx.db.insert("ttChatMembers", { chatId: c._id, userId: r.userId, role: c.kind === "channel" ? "follower" : "member", joinedAt: t, lastAt: t, readAt: t, gotAt: t, unread: 0 });
    await ctx.db.patch("ttChats", c._id, { members: c.members + 1 });
    if (c.kind === "group") await system(ctx, c, r.userId, `${nameOf(r.user).split(" ")[0]} joined using the invite link`);
    return { id: c._id, inside: true };
  }),
  "GET /chat/:id/media": read("user", async (ctx, r) => {
    const { kind } = r.query(z.object({ kind: z.enum(["media", "docs", "links", "voice"]).default("media") })), c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId), out = [];
    for (const x of await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => q.eq("chatId", c._id)).order("desc").take(1500)) {
      if (x.deletedAt || !(await visible(ctx, x, r.userId, m.clearedAt ?? 0)) || (x.viewOnce && x.userId !== r.userId)) continue;
      if (kind === "media" && (x.kind === "image" || x.kind === "video")) for (const f of x.media ?? []) out.push({ id: x._id, at: x.at, ...f });
      if (kind === "docs" && x.kind === "file") for (const f of x.media ?? []) out.push({ id: x._id, at: x.at, ...f });
      if (kind === "voice" && (x.kind === "voice" || x.kind === "audio")) for (const f of x.media ?? []) out.push({ id: x._id, at: x.at, ...f });
      if (kind === "links") for (const u of (x.body ?? "").match(/https?:\/\/[^\s]+/g) ?? []) out.push({ id: x._id, at: x.at, url: u, type: "link" });
      if (out.length >= 300) break;
    }
    return { items: out };
  }),
  "GET /chat/:id/search": read("user", async (ctx, r) => {
    const { q } = r.query(z.object({ q: z.string().trim().min(1).max(80) })), c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId), who = peopleCache(ctx), out = [];
    for (const x of await ctx.db.query("ttChatMessages").withSearchIndex("search_body", (s) => s.search("body", q).eq("chatId", c._id)).take(60))
      if (!x.deletedAt && (await visible(ctx, x, r.userId, m.clearedAt ?? 0))) out.push({ id: x._id, at: x.at, body: x.body ?? "", from: x.asBusiness ? (await business(ctx, x.asBusiness)).name : (await who(x.userId)).name });
    return { items: out };
  }),
  "GET /chat/search": read("user", async (ctx, r) => {
    const { q } = r.query(z.object({ q: z.string().trim().min(1).max(80) })), who = peopleCache(ctx), out = [];
    for (const x of await ctx.db.query("ttChatMembers").withIndex("by_userId_and_lastAt", (z2) => z2.eq("userId", r.userId)).order("desc").take(60)) {
      if (x.left || x.asked) continue; const c = await ctx.db.get("ttChats", x.chatId); if (!c || c.status !== "active") continue;
      const t = await title(ctx, c, r.userId, who);
      for (const m of await ctx.db.query("ttChatMessages").withSearchIndex("search_body", (s) => s.search("body", q).eq("chatId", c._id)).take(5))
        if (!m.deletedAt && (await visible(ctx, m, r.userId, x.clearedAt ?? 0))) out.push({ chat_id: c._id, chat: t.name, photo: t.photo, id: m._id, at: m.at, body: m.body ?? "", from: m.userId === r.userId ? "You" : (await who(m.userId)).name.split(" ")[0] });
      if (out.length >= 80) break;
    }
    return { items: out.sort((a, b) => b.at - a.at) };
  }),
  "GET /chat/starred": read("user", async (ctx, r) => {
    const who = peopleCache(ctx), out = [];
    for (const s of await ctx.db.query("ttChatStars").withIndex("by_userId_and_messageId", (q) => q.eq("userId", r.userId)).take(300)) {
      const m = await ctx.db.get("ttChatMessages", s.messageId), c = m ? await ctx.db.get("ttChats", m.chatId) : null; if (!m || !c || m.deletedAt) continue;
      out.push({ id: m._id, chat_id: c._id, chat: (await title(ctx, c, r.userId, who)).name, from: m.userId === r.userId ? "You" : (await who(m.userId)).name, kind: m.kind, body: preview({ kind: m.kind, body: m.body, media: m.media }), media: m.media ?? [], at: m.at });
    }
    return { items: out.sort((a, b) => b.at - a.at) };
  }),

  // ----- one message -----
  "PATCH /chat/messages/:id": write("user", async (ctx, r) => {
    const { body } = r.body(z.object({ body: z.string().trim().min(1).max(6000) })), m = await msgOf(ctx, r.params.id);
    if (m.userId !== r.userId || m.deletedAt) throw fail(403, "You can only edit your own messages", "NOT_YOURS");
    if (!["text", "image", "video", "file"].includes(m.kind)) throw fail(400, "This message cannot be edited", "NO_EDIT");
    if (now() - m.at > EDIT_MS && !m.scheduled) throw fail(400, "Messages can be edited for 15 minutes", "TOO_LATE");
    const t = now(); await ctx.db.patch("ttChatMessages", m._id, { body, editedAt: t, changedAt: t }); return OK;
  }),
  "DELETE /chat/messages/:id": write("user", async (ctx, r) => {
    const { forAll } = r.query(z.object({ forAll: z.enum(["0", "1"]).default("0") })), m = await msgOf(ctx, r.params.id), c = await chatOf(ctx, m.chatId), me = await mustMember(ctx, c, r.userId), t = now();
    if (forAll === "1") {
      const own = m.userId === r.userId, groupAdmin = c.kind !== "direct" && isMod(me);
      if (!own && !groupAdmin) throw fail(403, "You can delete only your own messages for everyone", "NOT_YOURS");
      if (own && t - m.at > EVERYONE_MS && !m.scheduled) throw fail(400, "Messages can be deleted for everyone within 2 days", "TOO_LATE");
      await ctx.db.patch("ttChatMessages", m._id, { deletedAt: t, changedAt: t, body: undefined, media: undefined, data: own ? undefined : JSON.stringify({ by_admin: nameOf(r.user) }), pinnedUntil: undefined });
      for (const s of await ctx.db.query("ttChatStars").withIndex("by_userId_and_messageId", (q) => q.eq("userId", r.userId).eq("messageId", m._id)).take(5)) await ctx.db.delete("ttChatStars", s._id);
    } else if (!(await ctx.db.query("ttChatHides").withIndex("by_userId_and_messageId", (q) => q.eq("userId", r.userId).eq("messageId", m._id)).first())) await ctx.db.insert("ttChatHides", { userId: r.userId, messageId: m._id });
    return OK;
  }),
  "POST /chat/messages/:id/react": write("user", async (ctx, r) => {
    const { emoji } = r.body(z.object({ emoji: z.string().max(16).nullable() })), m = await msgOf(ctx, r.params.id), c = await chatOf(ctx, m.chatId); await mustMember(ctx, c, r.userId);
    const old = await ctx.db.query("ttChatReactions").withIndex("by_messageId_and_userId", (q) => q.eq("messageId", m._id).eq("userId", r.userId)).first();
    if (old) await ctx.db.delete("ttChatReactions", old._id);
    if (emoji && emoji !== old?.emoji) await ctx.db.insert("ttChatReactions", { messageId: m._id, userId: r.userId, emoji });
    await ctx.db.patch("ttChatMessages", m._id, { changedAt: now() });
    if (emoji && m.userId !== r.userId && c.kind !== "channel") await ctx.db.insert("ttPushQueue", { userId: m.userId, title: nameOf(r.user), body: `Reacted ${emoji} to: ${preview({ kind: m.kind, body: m.body, media: m.media })}`, link: `/chat/${c._id}`, tag: `react:${m._id}` });
    return OK;
  }),
  "POST /chat/messages/:id/star": write("user", async (ctx, r) => {
    const { on } = r.body(z.object({ on: z.boolean() })), m = await msgOf(ctx, r.params.id), c = await chatOf(ctx, m.chatId); await mustMember(ctx, c, r.userId);
    const old = await ctx.db.query("ttChatStars").withIndex("by_userId_and_messageId", (q) => q.eq("userId", r.userId).eq("messageId", m._id)).first();
    if (on && !old) await ctx.db.insert("ttChatStars", { userId: r.userId, messageId: m._id, chatId: c._id });
    if (!on && old) await ctx.db.delete("ttChatStars", old._id);
    await ctx.db.patch("ttChatMessages", m._id, { changedAt: now() });
    return OK;
  }),
  "POST /chat/messages/:id/pin": write("user", async (ctx, r) => {
    const { hours } = r.body(z.object({ hours: z.number().min(0).max(24 * 30) })), m = await msgOf(ctx, r.params.id), c = await chatOf(ctx, m.chatId), me = await mustMember(ctx, c, r.userId);
    if (c.kind !== "direct" && c.onlyAdminsEdit && !isAdmin(me)) throw fail(403, "Only admins can pin messages", "ADMINS_ONLY");
    const t = now(); await ctx.db.patch("ttChatMessages", m._id, { pinnedUntil: hours ? t + hours * 3600_000 : undefined, changedAt: t });
    if (hours) await system(ctx, c, r.userId, `${nameOf(r.user).split(" ")[0]} pinned a message`);
    return OK;
  }),
  "POST /chat/messages/:id/vote": write("user", async (ctx, r) => {
    const { options } = r.body(z.object({ options: z.array(z.number().int().min(0).max(11)).max(12) })), m = await msgOf(ctx, r.params.id), c = await chatOf(ctx, m.chatId); await mustMember(ctx, c, r.userId);
    if (m.kind !== "poll" || m.deletedAt) throw fail(400, "Not a poll", "NOT_POLL");
    const d = jsonOr<{ options: string[]; multi: boolean }>(m.data, { options: [], multi: false }), pick = [...new Set(options)].filter((i) => i < d.options.length).slice(0, d.multi ? 12 : 1);
    const old = await ctx.db.query("ttChatVotes").withIndex("by_messageId_and_userId", (q) => q.eq("messageId", m._id).eq("userId", r.userId)).first();
    if (old) { if (pick.length) await ctx.db.patch("ttChatVotes", old._id, { options: pick }); else await ctx.db.delete("ttChatVotes", old._id); } else if (pick.length) await ctx.db.insert("ttChatVotes", { messageId: m._id, userId: r.userId, options: pick });
    await ctx.db.patch("ttChatMessages", m._id, { changedAt: now() }); return OK;
  }),
  "GET /chat/messages/:id/votes": read("user", async (ctx, r) => {
    const m = await msgOf(ctx, r.params.id), c = await chatOf(ctx, m.chatId); await mustMember(ctx, c, r.userId); const who = peopleCache(ctx), d = jsonOr<{ options: string[] }>(m.data, { options: [] });
    const votes = await ctx.db.query("ttChatVotes").withIndex("by_messageId_and_userId", (q) => q.eq("messageId", m._id)).take(1100);
    return { options: await Promise.all(d.options.map(async (text, i) => ({ text, people: await Promise.all(votes.filter((v2) => v2.options.includes(i)).slice(0, 100).map((v2) => who(v2.userId))) }))) };
  }),
  "POST /chat/messages/:id/opened": write("user", async (ctx, r) => {
    const m = await msgOf(ctx, r.params.id), c = await chatOf(ctx, m.chatId); await mustMember(ctx, c, r.userId);
    if (m.viewOnce && m.userId !== r.userId && !m.openedBy?.includes(r.userId)) await ctx.db.patch("ttChatMessages", m._id, { openedBy: [...(m.openedBy ?? []), r.userId], changedAt: now() });
    return OK;
  }),
  "GET /chat/messages/:id/info": read("user", async (ctx, r) => {
    const m = await msgOf(ctx, r.params.id), c = await chatOf(ctx, m.chatId); await mustMember(ctx, c, r.userId);
    if (m.userId !== r.userId) throw fail(403, "Only for your own messages", "NOT_YOURS");
    const who = peopleCache(ctx), out = [];
    for (const x of await membersOf(ctx, c._id, 300)) {
      if (x.userId === r.userId || x.left || x.asked || x.joinedAt > m.at) continue;
      const p = await presenceOf(ctx, x.userId), read2 = x.readAt >= m.at && p?.readReceipts !== false;
      out.push({ ...(await who(x.userId)), read: read2, got: x.gotAt >= m.at || x.readAt >= m.at, played: read2 && (m.kind === "voice") });
    }
    return { read: out.filter((x) => x.read), got: out.filter((x) => x.got && !x.read), waiting: out.filter((x) => !x.got) };
  }),
  "POST /chat/messages/:id/forward": write("user", async (ctx, r) => {
    const { chatIds, note } = r.body(z.object({ chatIds: z.array(ID).min(1).max(5), note: z.string().max(2000).optional() })), m = await msgOf(ctx, r.params.id), c = await chatOf(ctx, m.chatId); await mustMember(ctx, c, r.userId);
    if (m.deletedAt || m.kind === "system" || m.kind === "money" || m.kind === "call" || m.viewOnce) throw fail(400, "This message cannot be forwarded", "NO_FORWARD");
    const times = (m.forwarded ?? 0) + 1;
    for (const id of chatIds) {
      const to = await chatOf(ctx, id); await mayPost(ctx, to, r.userId);
      if (to.kind === "business" && to.customerId !== r.userId) continue;
      await send(ctx, to, r.userId, { kind: m.kind, body: m.body, media: m.media, data: jsonOr(m.data, undefined), forwarded: times });
      if (note?.trim()) await send(ctx, to, r.userId, { kind: "text", body: note.trim() });
    }
    return { ok: true, sent: chatIds.length, often: times >= 5 };
  }),

  // ----- privacy and settings -----
  "GET /chat/settings": read("user", async (ctx, r) => {
    const p = await presenceOf(ctx, r.userId), who = peopleCache(ctx), blocks = [];
    for (const b of await ctx.db.query("ttSocialBlocks").withIndex("by_userId_and_otherId", (q) => q.eq("userId", r.userId)).take(200)) blocks.push(await who(b.otherId));
    const lists = (await ctx.db.query("ttChatLists").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(50)).map((l) => ({ id: l._id, name: l.name, members: l.members.length }));
    return { last_seen: p?.lastSeen ?? "everyone", read_receipts: p?.readReceipts !== false, about: p?.about ?? "Hey there! I am using Ji Chat.", photo: p?.photo ?? "everyone", groups_from: p?.groupsFrom ?? "everyone", calls_from: p?.callsFrom ?? "everyone", default_disappear_s: p?.defaultDisappearS ?? 0, enter_sends: !!p?.enterSends, wallpaper: p?.wallpaper ?? "default", font_size: p?.fontSize ?? "medium", blocked: blocks, lists, me: await who(r.userId) };
  }),
  "PUT /chat/settings": write("user", async (ctx, r) => {
    const b = r.body(PRIVACY), p = await presenceOf(ctx, r.userId), patch = Object.fromEntries(Object.entries(b).filter(([, x]) => x !== undefined));
    if (p) await ctx.db.patch("ttChatPresence", p._id, patch); else await ctx.db.insert("ttChatPresence", { userId: r.userId, onlineAt: now(), ...patch });
    return OK;
  }),
  "POST /chat/block/:userId": write("user", async (ctx, r) => {
    const { on, report } = r.body(z.object({ on: z.boolean(), report: z.string().max(300).optional() })), id = ctx.db.normalizeId("ttUsers", r.params.userId); if (!id || id === r.userId) throw fail(404, "Person not found", "NOT_FOUND");
    const old = await ctx.db.query("ttSocialBlocks").withIndex("by_userId_and_otherId", (q) => q.eq("userId", r.userId).eq("otherId", id)).first();
    if (on && !old) await ctx.db.insert("ttSocialBlocks", { userId: r.userId, otherId: id });
    if (!on && old) await ctx.db.delete("ttSocialBlocks", old._id);
    if (report) await fileReport(ctx, r.userId, { type: "user", id, note: report.slice(0, 300), data: JSON.stringify({ from: "jamiichat" }) });
    return OK;
  }),
  "POST /chat/:id/report": write("user", async (ctx, r) => {
    const { reason, leave } = r.body(z.object({ reason: z.string().trim().min(2).max(300), leave: z.boolean().default(false) })), c = await chatOf(ctx, r.params.id), m = await mustMember(ctx, c, r.userId);
    const last = (await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => q.eq("chatId", c._id)).order("desc").take(5)).map((x) => ({ from: x.userId, body: x.body?.slice(0, 300), kind: x.kind }));
    await fileReport(ctx, r.userId, { type: "chat", id: c._id, note: reason, data: JSON.stringify({ from: "jamiichat", last }) });
    if (leave) await ctx.db.patch("ttChatMembers", m._id, c.kind === "group" || c.kind === "channel" ? { left: true } : { archived: true });
    return OK;
  }),

  // ----- broadcast lists -----
  "POST /chat/lists": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(1).max(60), members: z.array(ID).min(1).max(256) })), ids: Uid[] = [];
    for (const x of b.members) { const id = ctx.db.normalizeId("ttUsers", x); if (id && id !== r.userId) ids.push(id); }
    return created({ id: await ctx.db.insert("ttChatLists", { ownerId: r.userId, name: b.name, members: [...new Set(ids)] }) });
  }),
  "DELETE /chat/lists/:id": write("user", async (ctx, r) => { const id = ctx.db.normalizeId("ttChatLists", r.params.id), l = id ? await ctx.db.get("ttChatLists", id) : null; if (l && l.ownerId === r.userId) await ctx.db.delete("ttChatLists", l._id); return OK; }),
  /** A broadcast goes into each person's own chat with me; only people who chat with me get it (like WhatsApp). */
  "POST /chat/lists/:id/send": write("user", async (ctx, r) => {
    const b = r.body(NEW_MSG), id = ctx.db.normalizeId("ttChatLists", r.params.id), l = id ? await ctx.db.get("ttChatLists", id) : null; if (!l || l.ownerId !== r.userId) throw fail(404, "List not found", "NOT_FOUND");
    let sent = 0;
    for (const u of l.members) {
      const c = await ctx.db.query("ttChats").withIndex("by_key", (q) => q.eq("key", pairKey(r.userId, u))).first(); if (!c) continue;
      if ((await blocked(ctx, r.userId, u)).blockedMe) continue;
      const x = await checkMessage(ctx, c, r.userId, { ...b }); await send(ctx, c, r.userId, { kind: b.kind, body: b.body?.trim(), media: b.media, data: b.data, replyTo: x.replyTo }); sent++;
    }
    return { sent, skipped: l.members.length - sent };
  }),

  // ----- business inbox (staff answer as the business) -----
  "GET /chat/biz/inbox": read("staff", async (ctx, r) => {
    const { filter } = r.query(z.object({ filter: z.enum(["open", "unread", "mine", "closed", "all"]).default("open") })), who = peopleCache(ctx), items = [];
    for (const c of await ctx.db.query("ttChats").withIndex("by_merchantId_and_lastAt", (q) => q.eq("merchantId", r.m._id)).order("desc").take(300)) {
      if (c.status !== "active") continue;
      if (filter === "open" && c.bizClosed) continue; if (filter === "closed" && !c.bizClosed) continue;
      if (filter === "unread" && !c.bizUnread) continue; if (filter === "mine" && c.bizAssignee !== r.userId) continue;
      const p = c.customerId ? await who(c.customerId) : null;
      items.push({ id: c._id, customer: p, last_text: c.lastText ?? "", last_at: c.lastAt, unread: c.bizUnread ?? 0, label: c.bizLabel ?? null, assignee: c.bizAssignee ? await who(c.bizAssignee) : null, closed: !!c.bizClosed, from_customer: c.lastBy === c.customerId });
      if (items.length >= 150) break;
    }
    const s = await bizSettings(ctx, r.m._id);
    return { items, labels: s?.labels ?? ["New customer", "Order", "Paid", "Waiting", "Done"], quick: s?.quickReplies ?? [] };
  }),
  "GET /chat/biz/:id": read("staff", async (ctx, r) => {
    const { before } = r.query(z.object({ before: z.coerce.number().optional() })), c = await chatOf(ctx, r.params.id); if (c.merchantId !== r.m._id) throw fail(404, "Chat not found", "NOT_FOUND");
    const who = peopleCache(ctx), page = await bizPage(ctx, c, r.userId, before);
    const cust = c.customerId ? await who(c.customerId) : null, p = c.customerId ? await presenceOf(ctx, c.customerId) : null;
    // what this customer bought here before (orders and payments), to answer quickly
    return { chat: { id: c._id, customer: cust, label: c.bizLabel ?? null, assignee: c.bizAssignee ?? null, closed: !!c.bizClosed, online: !!p && now() - p.onlineAt < ONLINE_MS }, messages: page.items, more: page.more, typing: await typingIn(ctx, c, r.userId, who), now: now() };
  }),
  "POST /chat/biz/:id/pull": write("staff", async (ctx, r) => {
    const { after } = r.body(z.object({ after: z.number().min(0) })), c = await chatOf(ctx, r.params.id); if (c.merchantId !== r.m._id) throw fail(404, "Chat not found", "NOT_FOUND");
    if (c.bizUnread) await ctx.db.patch("ttChats", c._id, { bizUnread: 0 });
    // seeing the customer's messages counts as read for them
    const who = peopleCache(ctx), others = await membersOf(ctx, c._id, 3), rows = await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_changedAt", (q) => q.eq("chatId", c._id).gt("changedAt", after)).take(200), items = [];
    for (const x of rows) if (!x.scheduled || x.userId === r.userId) items.push(await msgOut(ctx, x, r.userId, who, others, new Set(), { ...c, customerId: undefined }));
    return { items, typing: await typingIn(ctx, c, r.userId, who), now: now() };
  }),
  "POST /chat/biz/:id/messages": write("staff", async (ctx, r) => {
    const b = r.body(NEW_MSG), c = await chatOf(ctx, r.params.id); if (c.merchantId !== r.m._id) throw fail(404, "Chat not found", "NOT_FOUND");
    if (r.viewOnly) throw fail(403, "View only", "FORBIDDEN");
    const x = await checkMessage(ctx, c, r.userId, b);
    const id = await send(ctx, c, r.userId, { kind: b.kind, body: b.body?.trim(), media: b.media, data: b.data, replyTo: x.replyTo, asBusiness: r.m._id, sendAt: b.sendAt });
    await ctx.db.patch("ttChats", c._id, { bizUnread: 0, ...(c.bizAssignee ? {} : { bizAssignee: r.userId }) });
    return created({ id, client_id: b.clientId ?? null });
  }),
  "POST /chat/biz/:id/state": write("staff", async (ctx, r) => {
    const b = r.body(z.object({ label: z.string().max(30).nullable().optional(), assignee: ID.nullable().optional(), closed: z.boolean().optional() })), c = await chatOf(ctx, r.params.id); if (c.merchantId !== r.m._id) throw fail(404, "Chat not found", "NOT_FOUND");
    const to = b.assignee ? ctx.db.normalizeId("ttUsers", b.assignee) : null;
    if (b.assignee && (!to || !(await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", r.m._id).eq("userId", to)).first()) && to !== r.m.ownerId)) throw fail(400, "Pick someone in your team", "NOT_STAFF");
    await ctx.db.patch("ttChats", c._id, { ...(b.label !== undefined ? { bizLabel: b.label ?? undefined } : {}), ...(b.assignee !== undefined ? { bizAssignee: to ?? undefined } : {}), ...(b.closed !== undefined ? { bizClosed: b.closed } : {}) });
    if (to && to !== r.userId) await ctx.db.insert("ttPushQueue", { userId: to, title: `${r.m.name}: a chat for you`, body: c.lastText ?? "", link: `/merchant/chat/${c._id}`, tag: `biz:${c._id}` });
    return OK;
  }),
  /** Send one message from the business to every customer who has chatted with it (they chose to talk to the business). */
  "POST /chat/biz/broadcast": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ title: z.string().trim().min(2).max(140), body: z.string().trim().max(2000).default(""), link: z.string().max(300).optional() }));
    if (r.viewOnly) throw fail(403, "View only", "FORBIDDEN");
    let sent = 0;
    for (const c of await ctx.db.query("ttChats").withIndex("by_merchantId_and_lastAt", (q) => q.eq("merchantId", r.m._id)).order("desc").take(2000)) {
      if (c.status !== "active" || !c.customerId) continue;
      if ((await blocked(ctx, c.customerId, r.m.ownerId)).iBlocked) continue;
      await send(ctx, c, r.userId, { kind: "text", body: `*${b.title}*${b.body ? `\n${b.body}` : ""}${b.link ? `\n${r.appUrl}${b.link}` : ""}`, asBusiness: r.m._id });
      sent++;
    }
    return { sent };
  }),
  "GET /chat/biz-settings": read("staff", async (ctx, r) => {
    const s = await bizSettings(ctx, r.m._id);
    return { greeting: s?.greeting ?? "", away: s?.away ?? "", away_on: !!s?.awayOn, hours: jsonOr(s?.hours, []), quick: s?.quickReplies ?? [], labels: s?.labels ?? ["New customer", "Order", "Paid", "Waiting", "Done"], about: s?.about ?? "", slug: r.m.slug ?? null, ai_on: !!s?.aiOn, ai_facts: s?.aiFacts ?? "" };
  }),
  "PUT /chat/biz-settings": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ greeting: z.string().max(1000).optional(), away: z.string().max(1000).optional(), awayOn: z.boolean().optional(), hours: z.array(z.object({ day: z.number().int().min(0).max(6), from: z.string().regex(/^\d\d:\d\d$/), to: z.string().regex(/^\d\d:\d\d$/) })).max(21).optional(), quick: z.array(z.object({ short: z.string().trim().min(1).max(20).regex(/^[a-z0-9_-]+$/i, "Short code: letters and numbers"), text: z.string().trim().min(1).max(1000) })).max(50).optional(), labels: z.array(z.string().trim().min(1).max(30)).max(20).optional(), about: z.string().max(500).optional(), aiOn: z.boolean().optional(), aiFacts: z.string().max(4000).optional() }));
    const s = await bizSettings(ctx, r.m._id), row = { ...(b.aiOn !== undefined ? { aiOn: b.aiOn } : {}), ...(b.aiFacts !== undefined ? { aiFacts: b.aiFacts || undefined } : {}), ...(b.greeting !== undefined ? { greeting: b.greeting || undefined } : {}), ...(b.away !== undefined ? { away: b.away || undefined } : {}), ...(b.awayOn !== undefined ? { awayOn: b.awayOn } : {}), ...(b.hours ? { hours: JSON.stringify(b.hours) } : {}), ...(b.quick ? { quickReplies: b.quick } : {}), ...(b.labels ? { labels: b.labels } : {}), ...(b.about !== undefined ? { about: b.about || undefined } : {}) };
    if (s) await ctx.db.patch("ttChatBizSettings", s._id, row); else await ctx.db.insert("ttChatBizSettings", { merchantId: r.m._id, quickReplies: [], labels: ["New customer", "Order", "Paid", "Waiting", "Done"], ...row });
    return OK;
  }),
  "GET /chat/biz-public/:merchantId": read("public", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttMerchants", r.params.merchantId); if (!id) throw fail(404, "Business not found", "NOT_FOUND");
    const b = await business(ctx, id), s = await bizSettings(ctx, id);
    return { ...b, about: s?.about ?? null, open_now: openNow(s?.hours), away: !!s?.awayOn };
  }),

  // ----- inside jobs -----
  "POST /chat/:id/system#": write("user", async (ctx, r) => { const b = r.body(z.object({ kind: z.string(), body: z.string().optional(), data: z.unknown().optional() })), c = await chatOf(ctx, r.params.id); return { id: await send(ctx, c, r.userId, { kind: b.kind, body: b.body, data: b.data }) }; }),
  "GET /chat/:id/other#": read("user", async (ctx, r) => {
    const c = await chatOf(ctx, r.params.id); await mustMember(ctx, c, r.userId); if (c.kind !== "direct") throw fail(400, "Send money in a one-to-one chat", "DIRECT_ONLY");
    const other = (c.key ?? "").split("|").find((k) => k !== r.userId) as Uid, u = await ctx.db.get("ttUsers", other), x = await blocked(ctx, r.userId, other);
    if (!u || x.blockedMe || x.iBlocked) throw fail(403, "You cannot send money here", "BLOCKED");
    return { phone: u.phone, name: nameOf(u) };
  }),
};

/** A customer wrote to a business that is away or closed: the away message, once an hour. */
async function afterCustomer(ctx: MutationCtx, c: Chat, me: Uid) {
  if (c.kind !== "business" || !c.merchantId || c.customerId !== me) return;
  const s = await bizSettings(ctx, c.merchantId); if (s?.aiOn) await ctx.scheduler.runAfter(1500, internal.jamii.chat.bizai.answer, { chatId: c._id });
  if (!s?.away || (!s.awayOn && openNow(s.hours))) return;
  const recent = await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => q.eq("chatId", c._id).gt("at", now() - 3600_000)).take(50);
  if (recent.some((x) => x.asBusiness && x.data?.includes("\"away\":true"))) return;
  const biz = await ctx.db.get("ttMerchants", c.merchantId); if (!biz) return;
  await send(ctx, (await ctx.db.get("ttChats", c._id))!, biz.ownerId, { kind: "text", body: s.away, asBusiness: c.merchantId, data: { away: true } });
}

async function bizPage(ctx: QueryCtx, c: Chat, me: Uid, before?: number) {
  const who = peopleCache(ctx), others = await membersOf(ctx, c._id, 3);
  const rows = await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => (before ? q.eq("chatId", c._id).lt("at", before) : q.eq("chatId", c._id))).order("desc").take(PAGE);
  const items = [];
  for (const x of rows) if (!x.scheduled || x.userId === me) items.push(await msgOut(ctx, x, me, who, others, new Set(), { ...c, customerId: undefined }));
  return { items: items.reverse(), more: rows.length >= PAGE };
}

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });

// ---------------- timed jobs ----------------
/** Scheduled messages whose time has come, and disappearing messages whose time is up. */
export const tick = internalMutation({
  args: {}, returns: v.null(),
  handler: async (ctx) => {
    const t = now();
    for (const m of await ctx.db.query("ttChatMessages").withIndex("by_scheduled_and_at", (q) => q.eq("scheduled", true).lte("at", t)).take(100)) {
      await ctx.db.patch("ttChatMessages", m._id, { scheduled: undefined, at: t, changedAt: t });
      const c = await ctx.db.get("ttChats", m.chatId); if (c && c.status === "active") await delivered(ctx, c, m.userId, m._id);
    }
    for (const m of await ctx.db.query("ttChatMessages").withIndex("by_expiresAt", (q) => q.gt("expiresAt", 0).lte("expiresAt", t)).take(200)) {
      for (const r of await ctx.db.query("ttChatReactions").withIndex("by_messageId_and_userId", (q) => q.eq("messageId", m._id)).take(200)) await ctx.db.delete("ttChatReactions", r._id);
      await ctx.db.delete("ttChatMessages", m._id);
    }
    return null;
  },
});