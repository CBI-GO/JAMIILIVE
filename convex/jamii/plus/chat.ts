// 20. NEW FILE: convex/jamii/plus/chat.ts
/**
 * Batch 11 — Jamii Chat: remind me about a message, and export a conversation.
 *   POST /chat/messages/:id/remind · GET /chat/reminders · DELETE /chat/reminders/:id   (sent by a 5-minute job)
 *   GET  /chat/:id/export   a text file of the conversation — only for someone who is in it now
 * The export leaves out deleted messages, messages the person deleted for themselves, messages before they cleared the chat,
 * view-once media and scheduled messages that have not gone out yet.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import type { Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { internal } from "../../_generated/api";
import { HttpError } from "../lib";
import { fail, requireUser } from "../kit";
import type { Routes as KitRoutes } from "../kit";
import { clip, gated, recordJob, rowOf, tell } from "./common";

const MAX_REMINDERS = 200;
async function memberOf(ctx: QueryCtx, chatId: Id<"ttChats">, userId: Id<"ttUsers">) {
  const m = await ctx.db.query("ttChatMembers").withIndex("by_chatId_and_userId", (q) => q.eq("chatId", chatId).eq("userId", userId)).first();
  return m && !m.left && !m.asked ? m : null;
}

export const handlers: Handlers = gated("chat", {
  "POST /chat/messages/:id/remind": write("user", async (ctx, r) => {
    const msg = await rowOf(ctx, "ttChatMessages", r.params.id, "That message");
    if (!(await memberOf(ctx, msg.chatId, r.userId)) || msg.deletedAt) throw fail(404, "That message was not found", "NOT_FOUND");
    const b = r.body(z.object({ at: z.number().int().positive(), note: z.string().trim().max(200).optional() }));
    if (b.at < Date.now() + 60_000) throw fail(400, "Pick a time at least a minute from now", "BAD_TIME");
    if (b.at > Date.now() + 366 * 864e5) throw fail(400, "Pick a time within a year", "BAD_TIME");
    if ((await ctx.db.query("ttChatReminders").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_REMINDERS + 1)).filter((x) => !x.sentAt).length >= MAX_REMINDERS) throw fail(400, "You have too many reminders waiting", "TOO_MANY");
    return created({ id: await ctx.db.insert("ttChatReminders", { userId: r.userId, chatId: msg.chatId, messageId: msg._id, remindAt: b.at, note: b.note || undefined }) });
  }),
  "GET /chat/reminders": read("user", async (ctx, r) => {
    const rows = (await ctx.db.query("ttChatReminders").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(MAX_REMINDERS)).filter((x) => !x.sentAt || x.sentAt > Date.now() - 7 * 864e5);
    const items = [];
    for (const x of rows) {
      const [msg, chat] = await Promise.all([ctx.db.get("ttChatMessages", x.messageId), ctx.db.get("ttChats", x.chatId)]);
      items.push({ id: x._id, chat_id: x.chatId, message_id: x.messageId, chat: chat?.name ?? "Chat", text: msg && !msg.deletedAt ? clip(msg.body, 120) || `[${msg.kind}]` : "Message deleted", note: x.note ?? null, remind_at: new Date(x.remindAt).toISOString(), sent: !!x.sentAt });
    }
    return { items: items.sort((a, b) => Number(a.sent) - Number(b.sent) || a.remind_at.localeCompare(b.remind_at)) };
  }),
  "DELETE /chat/reminders/:id": write("user", async (ctx, r) => {
    const x = await rowOf(ctx, "ttChatReminders", r.params.id, "That reminder");
    if (x.userId !== r.userId) throw fail(404, "That reminder was not found", "NOT_FOUND");
    await ctx.db.delete("ttChatReminders", x._id);
    return { ok: true };
  }),
});

/** Every 5 minutes (crons.ts). */
export const sendChatReminders = internalMutation({
  args: {},
  handler: async (ctx) => {
    const started = Date.now();
    let sent = 0;
    // only reminders not sent yet, so old ones can never crowd out new ones
    for (const x of await ctx.db.query("ttChatReminders").withIndex("by_sentAt_and_remindAt", (q) => q.eq("sentAt", undefined).lte("remindAt", Date.now())).take(300)) {
      const msg = await ctx.db.get("ttChatMessages", x.messageId), still = await memberOf(ctx, x.chatId, x.userId);
      await ctx.db.patch("ttChatReminders", x._id, { sentAt: Date.now() });
      if (!still) continue; // left the chat: nothing to remind about
      await tell(ctx, x.userId, x.note ? `Reminder: ${x.note}` : "Message reminder", msg && !msg.deletedAt ? clip(msg.body, 200) || "Open the message" : "The message was deleted", `/chat/${x.chatId}?m=${x.messageId}`);
      sent++;
    }
    for (const x of await ctx.db.query("ttChatReminders").withIndex("by_sentAt_and_remindAt", (q) => q.gt("sentAt", 0).lt("sentAt", Date.now() - 30 * 864e5)).take(200)) await ctx.db.delete("ttChatReminders", x._id);
    if (sent) await recordJob(ctx, "chat_reminders", started, `${sent} reminders`);
    return { sent };
  },
});

export const exportText = internalQuery({
  args: { userId: v.id("ttUsers"), chatId: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttChats", a.chatId), chat = id ? await ctx.db.get("ttChats", id) : null, me = chat ? await memberOf(ctx, chat._id, a.userId) : null;
    if (!chat || !me) return null; // not in it: the same answer as a chat that does not exist
    const hidden = new Set((await ctx.db.query("ttChatHides").withIndex("by_userId_and_messageId", (q) => q.eq("userId", a.userId)).take(5000)).map((h) => h.messageId as string));
    const names = new Map<string, string>(), now = Date.now();
    const who = async (u: Id<"ttUsers">) => { if (!names.has(u)) names.set(u, (await ctx.db.get("ttUsers", u))?.name ?? "Someone"); return names.get(u)!; };
    const rows = await ctx.db.query("ttChatMessages").withIndex("by_chatId_and_at", (q) => q.eq("chatId", chat._id).gt("at", me.clearedAt ?? 0).lte("at", now)).take(10_000);
    const fmt = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
    const lines = [`Jamii Chat export: ${chat.name ?? (chat.kind === "direct" ? "Direct chat" : "Chat")}`, `Exported ${fmt(now)} (Nairobi time) by ${await who(a.userId)}`, ""];
    for (const m of rows) {
      if (m.deletedAt || hidden.has(m._id) || (m.expiresAt && m.expiresAt < now)) continue;
      const what = m.viewOnce ? "[view-once media]" : m.body ? m.body : m.media?.length ? `[${m.kind}: ${m.media.map((x) => x.name ?? x.url).join(", ")}]` : `[${m.kind}]`;
      lines.push(`${fmt(m.at)}  ${m.kind === "system" ? "•" : `${await who(m.userId)}:`} ${what}${m.editedAt ? " (edited)" : ""}`);
    }
    return { name: (chat.name ?? "chat").replace(/[^\w -]+/g, "").trim().slice(0, 40) || "chat", text: lines.join("\n") };
  },
});

export const exportRoutes: KitRoutes = {
  "GET /chat/:id/export": async (ctx, req) => {
    const userId = await requireUser(ctx, req), r = await ctx.runQuery(internal.jamii.plus.chat.exportText, { userId, chatId: req.params.id });
    if (!r) throw new HttpError(404, "That chat was not found", "NOT_FOUND");
    return { raw: { body: "\ufeff" + r.text, contentType: "text/plain; charset=utf-8", filename: `${r.name} - Jamii Chat.txt` } };
  },
};

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });