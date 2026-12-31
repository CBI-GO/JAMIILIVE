/**
 * Ji Chat calls: voice and video, one-to-one and in groups (up to 16 people), plus meetings anyone joins by link.
 * The sound and video go straight between the phones (WebRTC); Jamii only passes the "how to connect" notes
 * (signals) and keeps who is in the call. Screen sharing, raise hand, mute and camera state are shared here.
 * Hosts: mute, remove, waiting room, lock, end for all. Recording: only when everybody agreed; the file stays with the person who recorded.
 */
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { randomCode } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { nameOf } from "../social/core";
import { showNumber } from "../phone/rules";
import { beforeCall, lineOf, numbersOf } from "../voice/data";
import { saved } from "./contacts";
import { blocked, chatOf, isMissed, memberRow, mustMember, now, peopleCache, presenceOf, send } from "./data";

type Call = Doc<"ttChatCalls">;
type Uid = Id<"ttUsers">;
export const MAX_IN_CALL = 16, RING_MS = 45_000, GONE_MS = 25_000;
const ID = z.string().min(5).max(64);

async function callOf(ctx: QueryCtx, id: string): Promise<Call> {
  const cid = ctx.db.normalizeId("ttChatCalls", id), c = cid ? await ctx.db.get("ttChatCalls", cid) : null;
  if (!c) throw fail(404, "This call has ended", "NOT_FOUND");
  return c;
}
/** May this person be in the call: in the chat, or let in by the meeting link. */
async function mayJoin(ctx: QueryCtx, call: Call, me: Uid) {
  if (call.removed?.includes(me)) throw fail(403, "The host removed you from this call", "REMOVED");
  if (call.inCall.includes(me) || call.invited.includes(me)) return;
  const chat = await chatOf(ctx, call.chatId), m = await memberRow(ctx, chat._id, me);
  if (!m || m.left || m.asked) throw fail(403, "You are not in this call", "NOT_IN_CALL");
}
const seenRow = (ctx: QueryCtx, callId: Id<"ttChatCalls">, userId: Uid) => ctx.db.query("ttChatCallSeen").withIndex("by_callId_and_userId", (q) => q.eq("callId", callId).eq("userId", userId)).unique();

const isHost = (call: Call, id: Uid) => call.byId === id || !!call.hosts?.includes(id);
const WAIT_MS = 12_000;
const without = <T>(list: T[] | undefined, x: T) => (list ?? []).filter((y) => y !== x);
/** After somebody came, left or answered: there is always a host; a recording ends with its maker, and starts when all said yes. */
async function settle(ctx: MutationCtx, id: Id<"ttChatCalls">): Promise<Call> {
  const c = (await ctx.db.get("ttChatCalls", id))!; if (!["ringing", "live"].includes(c.status) || !c.inCall.length) return c;
  const set: Partial<Call> = {};
  if (!c.inCall.some((x) => isHost(c, x))) set.hosts = [...(c.hosts ?? []), c.inCall[0]];
  if (c.rec && !c.inCall.includes(c.rec.by)) set.rec = undefined;
  else if (c.rec && !c.rec.on && c.inCall.length > 1 && c.inCall.every((x) => c.rec!.yes.includes(x))) set.rec = { ...c.rec, on: true, at: now() };
  if (!Object.keys(set).length) return c;
  await ctx.db.patch("ttChatCalls", id, set); return { ...c, ...set };
}
async function state(ctx: QueryCtx, call: Call, me: Uid) {
  const who = peopleCache(ctx), t = now(), chat = await ctx.db.get("ttChats", call.chatId);
  const people = [];
  for (const s of await ctx.db.query("ttChatCallSeen").withIndex("by_callId_and_userId", (q) => q.eq("callId", call._id)).take(40))
    if (t - s.at < GONE_MS && call.inCall.includes(s.userId)) people.push({ ...(await who(s.userId)), cam: s.cam, mic: s.mic && !s.mutedAt && !(call.hush && !isHost(call, s.userId)), quiet: !!s.mutedAt || (!!call.hush && !isHost(call, s.userId)), host: isHost(call, s.userId), screen: !!s.screen, hand: !!s.hand, me: s.userId === me });
  let name = chat?.name ?? "Call";
  if (chat?.kind === "direct") { const other = (chat.key ?? "").split("|").slice(0, 2).find((k) => k !== me) as Uid | undefined; if (other) name = (await who(other)).name; }
  const ringing = await Promise.all(call.invited.filter((x) => !call.inCall.includes(x) && !call.declined.includes(x)).slice(0, 20).map((x) => who(x)));
  const host = isHost(call, me), inside = call.inCall.includes(me), closed = !inside && !host && (!!call.lobby || !!call.locked), rec = call.rec;
  const more = {
    host, removed: !!call.removed?.includes(me), locked: !!call.locked, lobby: !!call.lobby, hush: !!call.hush, share_hosts: !!call.shareHosts, can_record: chat?.kind === "direct" || host, my_mute_at: (await seenRow(ctx, call._id, me))?.mutedAt ?? 0,
    waiting: host && inside ? await Promise.all((call.waiting ?? []).filter((w) => t - w.at < WAIT_MS).slice(0, 20).map((w) => who(w.id))) : [],
    rec: rec ? { on: rec.on, at: rec.at, mine: rec.by === me, by: (await who(rec.by)).name, agreed: rec.yes.includes(me), left: call.inCall.filter((x) => !rec.yes.includes(x)).length } : null,
  };
  if (closed) { people.length = 0; ringing.length = 0; }   // somebody at the door sees no names
  return { ...more, id: call._id, chat_id: call.chatId, kind: call.kind, status: call.status, name, group: chat?.kind !== "direct", by: await who(call.byId), started_at: call.startedAt, answered_at: call.answeredAt ?? null, from: call.from ? showNumber(call.from) : null, people, ringing, link_code: closed || (call.locked && !host) ? null : call.linkCode ?? null, max: MAX_IN_CALL };
}

async function ended(ctx: MutationCtx, call: Call, status: "ended" | "missed" | "declined") {
  const t = now();
  await ctx.db.patch("ttChatCalls", call._id, { status, endedAt: t, inCall: [] });
  for (const s of await ctx.db.query("ttChatCallSeen").withIndex("by_callId_and_userId", (q) => q.eq("callId", call._id)).take(40)) await ctx.db.delete("ttChatCallSeen", s._id);
  // the call line in the chat gets its result and length
  const line = (await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => q.eq("chatId", call.chatId).gte("at", call.startedAt - 5000)).take(200)).find((x) => x.kind === "call" && x.data?.includes(call._id));
  if (line) await ctx.db.patch("ttChatMessages", line._id, { data: JSON.stringify({ call_id: call._id, kind: call.kind, status, seconds: call.answeredAt ? Math.round((t - call.answeredAt) / 1000) : 0 }), changedAt: t });
  if (status === "missed") for (const u of call.invited.filter((x) => !call.declined.includes(x)).slice(0, 30)) await ctx.db.insert("ttPushQueue", { userId: u, title: `Missed ${call.kind} call`, body: nameOf(await ctx.db.get("ttUsers", call.byId)), link: `/chat/${call.chatId}`, tag: `call:${call._id}` });
}

export const handlers: Handlers = {
  "POST /chat/:id/calls": write("user", async (ctx, r) => {
    const { kind, direct, from } = r.body(z.object({ kind: z.enum(["voice", "video"]), direct: z.boolean().optional(), from: z.string().max(24).optional() })), chat = await chatOf(ctx, r.params.id), t = now();
    await mustMember(ctx, chat, r.userId);
    if (chat.kind === "business") await beforeCall(ctx, chat, r.userId, direct);
    if (chat.kind === "channel" || chat.kind === "community" || chat.kind === "business") throw fail(400, "Calls are for chats with people and groups", "NO_CALLS");
    const last = await ctx.db.query("ttChatCalls").withIndex("by_chatId_and_startedAt", (q) => q.eq("chatId", chat._id)).order("desc").first();
    if (last && ["ringing", "live"].includes(last.status) && t - last.lastPing < GONE_MS) {
      // a call is going on here already: their screen joins it, past the same door as everybody else
      return { id: last._id, joined: true };
    }
    const everyone = (await ctx.db.query("ttChatMembers").withIndex("by_chatId_and_userId", (q) => q.eq("chatId", chat._id)).take(300)).filter((x) => !x.left && !x.asked && x.userId !== r.userId).map((x) => x.userId);
    if (chat.kind === "direct") {
      const other = everyone[0]; if (!other) throw fail(400, "Nobody to call", "ALONE");
      const b = await blocked(ctx, r.userId, other); if (b.iBlocked || b.blockedMe) throw fail(403, "You cannot call this person", "BLOCKED");
      if ((await presenceOf(ctx, other))?.callsFrom === "contacts" && !(await saved(ctx, other, r.userId)) && (await ctx.db.query("ttChatContacts").withIndex("by_userId_and_number", (q) => q.eq("userId", other)).first())) throw fail(400, "This person takes calls from their contacts only. Send a message.", "CONTACTS_ONLY");
      await beforeCall(ctx, chat, r.userId, direct);
    }
    const own = from && (await numbersOf(ctx, r.user)).includes(from) ? from : undefined;
    const id = await ctx.db.insert("ttChatCalls", { chatId: chat._id, byId: r.userId, kind, from: own, status: "ringing", startedAt: t, inCall: [r.userId], invited: everyone.slice(0, 256), declined: [], linkCode: randomCode(10), lastPing: t });
    await ctx.db.insert("ttChatCallSeen", { callId: id, userId: r.userId, at: t, cam: kind === "video", mic: true });
    await send(ctx, chat, r.userId, { kind: "call", body: undefined, data: { call_id: id, kind, status: "ringing" } });
    for (const u of everyone.slice(0, 256)) await ctx.db.insert("ttPushQueue", { userId: u, title: `Incoming ${kind} call`, body: `${nameOf(r.user)}${chat.kind === "group" ? ` · ${chat.name}` : ""}`, link: `/chat/call/${id}`, tag: `call:${id}` });
    return created({ id });
  }),
  /** A meeting: its own small group with a link anyone signed in can join. */
  "POST /chat/meetings": write("user", async (ctx, r) => {
    const { title, kind } = r.body(z.object({ title: z.string().trim().min(1).max(100).default("Meeting"), kind: z.enum(["voice", "video"]).default("video") })), t = now();
    const chatId = await ctx.db.insert("ttChats", { kind: "group", name: title, ownerId: r.userId, onlyAdminsPost: false, onlyAdminsEdit: true, members: 1, lastAt: t, status: "active", inviteCode: randomCode(12) });
    await ctx.db.insert("ttChatMembers", { chatId, userId: r.userId, role: "owner", joinedAt: t, lastAt: t, readAt: t, gotAt: t, unread: 0 });
    const code = randomCode(10), id = await ctx.db.insert("ttChatCalls", { chatId, byId: r.userId, kind, status: "live", startedAt: t, answeredAt: t, inCall: [r.userId], invited: [], declined: [], linkCode: code, lastPing: t });
    await ctx.db.insert("ttChatCallSeen", { callId: id, userId: r.userId, at: t, cam: kind === "video", mic: true });
    const chat = (await ctx.db.get("ttChats", chatId))!;
    await send(ctx, chat, r.userId, { kind: "call", data: { call_id: id, kind, status: "live", meeting: true, code } });
    return created({ id, code, chat_id: chatId });
  }),
  "GET /chat/meet/:code": read("user", async (ctx, r) => {
    const call = await ctx.db.query("ttChatCalls").withIndex("by_linkCode", (q) => q.eq("linkCode", r.params.code)).first();
    if (!call) throw fail(404, "This meeting link does not work", "NOT_FOUND");
    const chat = await ctx.db.get("ttChats", call.chatId), live = ["ringing", "live"].includes(call.status) && now() - call.lastPing < GONE_MS;
    return { id: call._id, title: chat?.name ?? "Meeting", kind: call.kind, live, people: call.inCall.length, by: nameOf(await ctx.db.get("ttUsers", call.byId)) };
  }),
  "POST /chat/meet/:code/join": write("user", async (ctx, r) => {
    const call = await ctx.db.query("ttChatCalls").withIndex("by_linkCode", (q) => q.eq("linkCode", r.params.code)).first(), t = now();
    if (!call || !["ringing", "live"].includes(call.status) || t - call.lastPing > GONE_MS) throw fail(400, "This meeting has ended", "ENDED");
    if (call.removed?.includes(r.userId)) throw fail(403, "The host removed you from this call", "REMOVED");
    if (call.inCall.length >= MAX_IN_CALL && !call.inCall.includes(r.userId)) throw fail(400, `A call can have up to ${MAX_IN_CALL} people`, "FULL");
    await ctx.db.patch("ttChatCalls", call._id, { invited: call.invited.includes(r.userId) ? call.invited : [...call.invited, r.userId] });
    return { id: call._id };
  }),
  "GET /chat/calls/:id": read("user", async (ctx, r) => { const call = await callOf(ctx, r.params.id); await mayJoin(ctx, call, r.userId); return state(ctx, call, r.userId); }),
  "POST /chat/calls/:id/join": write("user", async (ctx, r) => {
    const b = r.body(z.object({ cam: z.boolean().default(false), mic: z.boolean().default(true), agree: z.boolean().optional() })), call = await callOf(ctx, r.params.id), t = now(); await mayJoin(ctx, call, r.userId);
    if (!["ringing", "live"].includes(call.status)) throw fail(400, "This call has ended", "ENDED");
    if (call.inCall.length >= MAX_IN_CALL && !call.inCall.includes(r.userId)) throw fail(400, `A call can have up to ${MAX_IN_CALL} people. Try again when someone leaves.`, "FULL");
    const chat = await ctx.db.get("ttChats", call.chatId), role = chat?.kind === "group" ? (await memberRow(ctx, chat._id, r.userId)) : null, boss = !!role && !role.left && ["owner", "admin"].includes(role.role), host = boss || isHost(call, r.userId);
    if (!call.inCall.includes(r.userId) && !host) {
      if (call.locked) throw fail(400, "The host locked this call", "LOCKED");
      if (call.lobby && !call.letIn?.includes(r.userId)) { await ctx.db.patch("ttChatCalls", call._id, { waiting: [...(call.waiting ?? []).filter((w) => w.id !== r.userId && t - w.at < WAIT_MS), { id: r.userId, at: t }].slice(-50) }); return { ...(await state(ctx, call, r.userId)), wait: true }; }
    }
    if (call.rec && call.rec.by !== r.userId && !call.rec.yes.includes(r.userId) && !b.agree && call.rec.on) return { ...(await state(ctx, call, r.userId)), rec_ask: true };   // nobody is recorded who did not say yes
    const rec = !call.rec || call.rec.by === r.userId ? undefined : b.agree ? { ...call.rec, yes: [...without(call.rec.yes, r.userId), r.userId] } : call.rec;   // its maker opened the call again: that recording is over
    // the caller's own screen joins too: the call keeps ringing until somebody else is in it
    const inCall = call.inCall.includes(r.userId) ? call.inCall : [...call.inCall, r.userId], answered = call.status === "live" || inCall.some((x) => x !== call.byId);
    await ctx.db.patch("ttChatCalls", call._id, { inCall, ...(answered ? { status: "live", answeredAt: call.answeredAt ?? t } : {}), lastPing: t, declined: call.declined.filter((x) => x !== r.userId), rec, waiting: (call.waiting ?? []).filter((w) => w.id !== r.userId), ...(boss && !isHost(call, r.userId) ? { hosts: [...(call.hosts ?? []), r.userId] } : {}) });
    const s = await seenRow(ctx, call._id, r.userId);
    if (s) await ctx.db.patch("ttChatCallSeen", s._id, { at: t, cam: b.cam, mic: b.mic }); else await ctx.db.insert("ttChatCallSeen", { callId: call._id, userId: r.userId, at: t, cam: b.cam, mic: b.mic });
    return state(ctx, await settle(ctx, call._id), r.userId);
  }),
  "POST /chat/calls/:id/decline": write("user", async (ctx, r) => {
    const call = await callOf(ctx, r.params.id); await mayJoin(ctx, call, r.userId);
    if (call.declined.includes(r.userId)) return { ok: true };
    await ctx.db.patch("ttChatCalls", call._id, { declined: [...call.declined, r.userId] });
    const chat = await ctx.db.get("ttChats", call.chatId);
    if (chat?.kind === "direct" && call.status === "ringing") await ended(ctx, (await ctx.db.get("ttChatCalls", call._id))!, "declined");
    return { ok: true };
  }),
  /** About once a second while in a call: I am here (camera, mic, screen, hand), and the notes sent to me. */
  "POST /chat/calls/:id/beat": write("user", async (ctx, r) => {
    const b = r.body(z.object({ after: z.number().min(0), cam: z.boolean(), mic: z.boolean(), screen: z.boolean().optional(), hand: z.boolean().optional(), muteSeen: z.number().optional() })), call = await callOf(ctx, r.params.id), t = now();
    if (!call.inCall.includes(r.userId)) return { ...(await state(ctx, call, r.userId)), signals: [], now: t, out: true };
    const s = await seenRow(ctx, call._id, r.userId);
    if (call.shareHosts && !isHost(call, r.userId)) b.screen = false;
    // a host muted them: it holds until their phone has switched the microphone off
    if (s) await ctx.db.patch("ttChatCallSeen", s._id, { at: t, cam: b.cam, mic: b.mic, screen: b.screen, hand: b.hand, ...(s.mutedAt && (b.muteSeen ?? 0) >= s.mutedAt ? { mutedAt: undefined } : {}) }); else await ctx.db.insert("ttChatCallSeen", { callId: call._id, userId: r.userId, at: t, cam: b.cam, mic: b.mic, screen: b.screen, hand: b.hand });
    await ctx.db.patch("ttChatCalls", call._id, { lastPing: t });
    // people whose phone went quiet are out of the call
    const gone: Uid[] = [];
    for (const x of await ctx.db.query("ttChatCallSeen").withIndex("by_callId_and_userId", (q) => q.eq("callId", call._id)).take(40)) if (t - x.at > GONE_MS) { gone.push(x.userId); await ctx.db.delete("ttChatCallSeen", x._id); }
    let fresh = (await ctx.db.get("ttChatCalls", call._id))!;
    if (gone.length) { await ctx.db.patch("ttChatCalls", call._id, { inCall: fresh.inCall.filter((x) => !gone.includes(x)) }); fresh = await settle(ctx, call._id); }
    if (fresh.status === "ringing" && t - fresh.startedAt > RING_MS && fresh.inCall.length <= 1) { await ended(ctx, fresh, "missed"); fresh = (await ctx.db.get("ttChatCalls", call._id))!; }
    const signals = (await ctx.db.query("ttChatSignals").withIndex("by_callId_and_to_and_at", (q) => q.eq("callId", call._id).eq("to", r.userId).gt("at", b.after)).take(200)).map((x) => ({ from: x.from, kind: x.kind, data: x.data, at: x.at }));
    return { ...(await state(ctx, fresh, r.userId)), signals, now: t, out: false };
  }),
  "POST /chat/calls/:id/signal": write("user", async (ctx, r) => {
    const b = r.body(z.object({ to: ID, kind: z.enum(["offer", "answer", "ice", "bye", "renegotiate"]), data: z.string().max(60_000) })), call = await callOf(ctx, r.params.id);
    if (!call.inCall.includes(r.userId)) throw fail(403, "Join the call first", "NOT_IN_CALL");
    const to = ctx.db.normalizeId("ttUsers", b.to); if (!to || !call.inCall.includes(to)) return { ok: false };
    await ctx.db.insert("ttChatSignals", { callId: call._id, from: r.userId, to, kind: b.kind, data: b.data, at: now() });
    return { ok: true };
  }),
  "POST /chat/calls/:id/leave": write("user", async (ctx, r) => {
    const call = await callOf(ctx, r.params.id), rest = call.inCall.filter((x) => x !== r.userId), s = await seenRow(ctx, call._id, r.userId);
    if (s) await ctx.db.delete("ttChatCallSeen", s._id);
    if (call.waiting?.some((w) => w.id === r.userId)) await ctx.db.patch("ttChatCalls", call._id, { waiting: call.waiting.filter((w) => w.id !== r.userId) });
    if (!call.inCall.includes(r.userId)) return { ok: true };
    if (!["ringing", "live"].includes(call.status)) return { ok: true };
    const chat = await ctx.db.get("ttChats", call.chatId);
    if (!rest.length || (chat?.kind === "direct" && rest.length < 2)) await ended(ctx, call, call.answeredAt && call.inCall.length > 1 ? "ended" : call.status === "ringing" ? "missed" : "ended");
    else { await ctx.db.patch("ttChatCalls", call._id, { inCall: rest }); await settle(ctx, call._id); }
    return { ok: true };
  }),
  /** What a host may do. Only the person who started the call can act on another host. */
  "POST /chat/calls/:id/host": write("user", async (ctx, r) => {
    const b = r.body(z.object({ act: z.enum(["mute", "mute_all", "remove", "host", "admit", "refuse", "set", "end"]), who: ID.optional(), lobby: z.boolean().optional(), locked: z.boolean().optional(), hush: z.boolean().optional(), shareHosts: z.boolean().optional() })), call = await callOf(ctx, r.params.id), t = now();
    if (!["ringing", "live"].includes(call.status) || !call.inCall.includes(r.userId)) throw fail(400, "You are not in this call", "NOT_IN_CALL");
    if (!isHost(call, r.userId)) throw fail(403, "Only the host can do this", "NOT_HOST");
    if (b.act === "end") { await ended(ctx, call, "ended"); return { ok: true }; }
    if (b.act === "set") { const { lobby, locked, hush, shareHosts } = b; await ctx.db.patch("ttChatCalls", call._id, Object.fromEntries(Object.entries({ lobby, locked, hush, shareHosts }).filter(([, x]) => x !== undefined))); return state(ctx, (await ctx.db.get("ttChatCalls", call._id))!, r.userId); }
    if (b.act === "mute_all") { for (const s of await ctx.db.query("ttChatCallSeen").withIndex("by_callId_and_userId", (q) => q.eq("callId", call._id)).take(40)) if (!isHost(call, s.userId) && s.mic) await ctx.db.patch("ttChatCallSeen", s._id, { mutedAt: t }); return state(ctx, call, r.userId); }
    const who = b.who ? ctx.db.normalizeId("ttUsers", b.who) : null; if (!who || who === r.userId) throw fail(400, "Choose a person", "BAD_REQUEST");
    if (["mute", "remove"].includes(b.act) && isHost(call, who) && call.byId !== r.userId) throw fail(403, "This person is a host too", "HOST");
    const s = await seenRow(ctx, call._id, who), waiting = (call.waiting ?? []).filter((w) => w.id !== who);
    if (b.act === "mute" && s) await ctx.db.patch("ttChatCallSeen", s._id, { mutedAt: t });
    if (b.act === "host" && call.inCall.includes(who) && !isHost(call, who)) await ctx.db.patch("ttChatCalls", call._id, { hosts: [...(call.hosts ?? []), who] });
    if (b.act === "admit") await ctx.db.patch("ttChatCalls", call._id, { waiting, letIn: [...without(call.letIn, who), who] });
    if (b.act === "remove" || b.act === "refuse") {
      if (s) await ctx.db.delete("ttChatCallSeen", s._id);
      await ctx.db.patch("ttChatCalls", call._id, { waiting, removed: [...without(call.removed, who), who], inCall: without(call.inCall, who), invited: without(call.invited, who), letIn: without(call.letIn, who), hosts: without(call.hosts, who) });
    }
    return state(ctx, await settle(ctx, call._id), r.userId);
  }),
  /** ask: may I record? · yes · no: not me, also later, and it stops for everybody · stop: its maker is done. */
  "POST /chat/calls/:id/record": write("user", async (ctx, r) => {
    const { act } = r.body(z.object({ act: z.enum(["ask", "yes", "no", "stop"]) })), call = await callOf(ctx, r.params.id), t = now(), chat = await ctx.db.get("ttChats", call.chatId);
    if (call.status !== "live" || !call.inCall.includes(r.userId)) throw fail(400, "You are not in this call", "NOT_IN_CALL");
    if (act === "ask") {
      if (chat?.kind !== "direct" && !isHost(call, r.userId)) throw fail(403, "Only the host can record", "NOT_HOST");
      if (call.inCall.length < 2) throw fail(400, "Wait until somebody is in the call", "ALONE");
      if (call.rec) throw fail(400, "Somebody is recording already", "RECORDING");
      await ctx.db.patch("ttChatCalls", call._id, { rec: { by: r.userId, yes: [r.userId], on: false, at: t } });
    } else if (call.rec && act === "yes") await ctx.db.patch("ttChatCalls", call._id, { rec: { ...call.rec, yes: [...without(call.rec.yes, r.userId), r.userId] } });
    else if (call.rec && (act === "no" || call.rec.by === r.userId)) await ctx.db.patch("ttChatCalls", call._id, { rec: undefined });
    const now2 = await settle(ctx, call._id); if (now2.rec?.on && !call.rec?.on && chat) await send(ctx, chat, now2.rec.by, { kind: "system", body: `${nameOf(await ctx.db.get("ttUsers", now2.rec.by))} recorded a call. Everybody in it agreed.` });
    return state(ctx, now2, r.userId);
  }),
  /** Every call in one list: Jamii voice and video, and calls to normal phones; which of my lines it was on. */
  "GET /chat/calls": read("user", async (ctx, r) => {
    const who = peopleCache(ctx), out = [], names = new Map<string, string>(), line = async (n?: string) => { if (!n) return null; if (!names.has(n)) names.set(n, (await lineOf(ctx, n))?.name ?? showNumber(n)); return { key: n, name: names.get(n)! }; };
    for (const x of await ctx.db.query("ttChatMembers").withIndex("by_userId_and_lastAt", (q) => q.eq("userId", r.userId)).order("desc").take(80)) {
      if (x.left) continue; const chat = await ctx.db.get("ttChats", x.chatId); if (!chat || chat.kind === "channel") continue;
      for (const c of await ctx.db.query("ttChatCalls").withIndex("by_chatId_and_startedAt", (q) => q.eq("chatId", chat._id)).order("desc").take(10)) {
        if (c.startedAt < x.joinedAt - 1000) continue;
        const other = chat.kind === "direct" ? ((chat.key ?? "").split("|").find((k) => k !== r.userId) as Uid) : null, p = other ? await who(other) : null, mine = c.byId === r.userId;
        const book = other ? await ctx.db.query("ttChatContacts").withIndex("by_userId_and_otherId", (q) => q.eq("userId", r.userId).eq("otherId", other)).first() : null;
        out.push({ id: c._id as string, way: "jamii", chat_id: chat._id as string | null, number: null as string | null, kind: c.kind, out: mine, missed: isMissed(c, r.userId), status: c.status, at: c.startedAt, seconds: c.answeredAt && c.endedAt ? Math.round((c.endedAt - c.answeredAt) / 1000) : 0, name: book?.name ?? p?.name ?? chat.name ?? "Group", photo: p?.photo ?? chat.photoUrl ?? null, user_id: other as string | null, contact_id: (book?._id ?? null) as string | null, group: chat.kind !== "direct", line: await line(mine ? c.from : chat.lineOwner === r.userId ? chat.lineNumber : undefined), practice: false });
      }
      if (out.length >= 150) break;
    }
    for (const c of await ctx.db.query("ttPhoneCalls").withIndex("by_userId_and_startedAt", (q) => q.eq("userId", r.userId)).order("desc").take(60)) {
      const book = await ctx.db.query("ttChatContacts").withIndex("by_userId_and_number", (q) => q.eq("userId", r.userId).eq("number", c.number)).unique();
      out.push({ id: c._id, way: "cell", chat_id: null, number: showNumber(c.number), kind: "voice", out: true, missed: false, status: c.status, at: c.startedAt, seconds: c.seconds, name: book?.name ?? showNumber(c.number), photo: null, user_id: book?.otherId ?? null, contact_id: book?._id ?? null, group: false, line: await line(c.from), practice: !!c.practice });
    }
    return { items: out.sort((a, b) => b.at - a.at).slice(0, 100) };
  }),
  "POST /chat/calls/seen": write("user", async (ctx, r) => { const p = await presenceOf(ctx, r.userId), t = now(); if (p) await ctx.db.patch("ttChatPresence", p._id, { callsSeenAt: t }); else await ctx.db.insert("ttChatPresence", { userId: r.userId, onlineAt: t, callsSeenAt: t }); return { ok: true };   }),
};

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** Calls nobody answered, calls whose people all went quiet, and old connection notes. */
export const tick = internalMutation({
  args: {}, returns: v.null(),
  handler: async (ctx) => {
    const t = now();
    for (const c of await ctx.db.query("ttChatCalls").withIndex("by_status", (q) => q.eq("status", "ringing")).take(100)) if (t - c.startedAt > RING_MS + 10_000) await ended(ctx, c, c.inCall.length > 1 ? "ended" : "missed");
    for (const c of await ctx.db.query("ttChatCalls").withIndex("by_status", (q) => q.eq("status", "live")).take(200)) if (t - c.lastPing > GONE_MS * 2) await ended(ctx, c, "ended");
    for (const s of await ctx.db.query("ttChatSignals").take(300)) { if (t - s.at > 10 * 60_000) await ctx.db.delete("ttChatSignals", s._id); else break; }
    return null;
  },
});