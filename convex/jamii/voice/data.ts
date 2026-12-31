/**
 * A person can have many numbers. Each one has a name, its own chats, its own voice status and its own switchboard.
 *   away on       a call does not ring: the caller hears the voice status and is asked to leave a message
 *   not answered  the caller sees the same question; the message lands in Ji Chat and in the voicemail list
 *   menu on       the caller first chooses ("1 Sales, 2 Transport") and is passed on to that number
 * A business has the same, for the calls from its customer chats.
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { normalizePhone, realPhone } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { MEDIA, nameOf } from "../social/core";
import { jamiiNumberOf, ownerOf } from "../phone/shop";
import { showNumber } from "../phone/rules";
import { blocked, chatOf, mustMember, peopleCache, send } from "../chat/data";

type Uid = Id<"ttUsers">; type Chat = Doc<"ttChats">; type Line = Doc<"ttVoiceLines">;
const txt = (n: number) => z.string().trim().max(n);
export const lineOf = (ctx: QueryCtx, key: string) => ctx.db.query("ttVoiceLines").withIndex("by_key", (q) => q.eq("key", key)).unique();
const fresh = (l: Line | null) => (l?.status && (!l.status.until || l.status.until > Date.now()) ? l.status : null);

/** All the numbers of a person: the one of the account first, then the linked ones. */
export async function numbersOf(ctx: QueryCtx, u: Doc<"ttUsers">) {
  const own = realPhone(u.phone), list = (await ctx.db.query("ttPhoneLinks").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(20)).map((l) => l.number);
  if (!list.includes(own) && (await ownerOf(ctx, own))?._id === u._id) list.unshift(own);
  const free = await jamiiNumberOf(ctx, u._id); if (free) list.push(free);
  return list;
}
/** The line somebody reaches when they call in this chat. */
export async function lineIn(ctx: QueryCtx, c: Chat, caller: Uid) {
  if (c.kind === "business" && c.merchantId) return { key: `biz:${c.merchantId}`, to: null, line: await lineOf(ctx, `biz:${c.merchantId}`) };
  if (c.kind !== "direct") return null;
  const other = (c.key ?? "").split("|").slice(0, 2).find((x) => x !== caller) as Uid, u = await ctx.db.get("ttUsers", other); if (!u) return null;
  const mine = await ctx.db.query("ttVoiceLines").withIndex("by_userId", (q) => q.eq("userId", other)).take(30), key = c.lineOwner === other && c.lineNumber ? c.lineNumber : mine.find((l) => l.primary && !l.merchantId)?.key ?? realPhone(u.phone);
  return { key, to: other, line: mine.find((l) => l.key === key) ?? null };
}
/** Called when a call starts: tells the caller's app to show the menu or the voicemail instead of ringing. */
export async function beforeCall(ctx: QueryCtx, c: Chat, caller: Uid, direct?: boolean) {
  const x = await lineIn(ctx, c, caller); if (!x?.line) return;
  if (x.line.menuOn && x.line.menu.length && !direct) throw fail(400, "Choose who you want to talk to", "MENU");
  if (x.line.away) throw fail(400, "Not taking calls now. You can leave a message.", "AWAY");
}
const statusOut = (l: Line | null) => { const s = fresh(l); return s ? { url: s.url ?? null, secs: s.secs ?? 0, text: s.text ?? null, at: s.at, until: s.until ?? null } : null; };
const lineOut = (l: Line | null, key: string, show: string, name: string) => ({ key, show, name: l?.name ?? name, primary: !!l?.primary, away: !!l?.away, status: statusOut(l), menu_on: !!l?.menuOn, menu_say: l?.menuSay ?? "", menu: (l?.menu ?? []).map((m) => ({ label: m.label, number: showNumber(m.number) })) });
async function businesses(ctx: QueryCtx, userId: Uid) { const out = []; for (const mm of await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", userId)).take(60)) if (mm.status === "active" && ["owner", "manager"].includes(mm.role)) { const m = await ctx.db.get("ttMerchants", mm.merchantId); if (m && ["active", "pending"].includes(m.status) && m.kind !== "temporary") out.push(m); } return out; }

export const handlers: Handlers = {
  "GET /voice/me": read("user", async (ctx, r) => {
    const nums = await numbersOf(ctx, r.user), saved = await ctx.db.query("ttVoiceLines").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(40), who = peopleCache(ctx), free = await jamiiNumberOf(ctx, r.userId), lines = nums.map((n, i) => ({ free: n === free, ...lineOut(saved.find((l) => l.key === n) ?? null, n, showNumber(n), n === free ? "Jamii number" : i ? `Number ${i + 1}` : "Main") }));
    if (lines.length && !lines.some((l) => l.primary)) lines[0].primary = true;
    const biz = []; for (const m of await businesses(ctx, r.userId)) biz.push(lineOut(await lineOf(ctx, `biz:${m._id}`), `biz:${m._id}`, "Business chat", m.name));
    const mails = []; for (const m of await ctx.db.query("ttVoiceMails").withIndex("by_toId", (q) => q.eq("toId", r.userId)).order("desc").take(50)) mails.push({ id: m._id, from: await who(m.fromId), chat_id: m.chatId, url: m.url, secs: m.secs, heard: m.heard, at: m._creationTime, line: lines.find((l) => l.key === m.line)?.name ?? null });
    return { lines, businesses: biz, mails, unheard: mails.filter((m) => !m.heard).length };
  }),
  "PUT /voice/line": write("user", async (ctx, r) => {
    const b = r.body(z.object({ key: txt(80).min(5), name: txt(30).min(1).optional(), primary: z.literal(true).optional(), away: z.boolean().optional(), status: z.object({ url: MEDIA.optional(), secs: z.number().min(0).max(120).optional(), text: txt(200).optional(), hours: z.number().min(0).max(24 * 90).optional() }).nullable().optional(), menuOn: z.boolean().optional(), menuSay: txt(200).optional(), menu: z.array(z.object({ label: txt(40).min(1), number: txt(24).min(3) })).max(9).optional() }));
    let merchantId: Id<"ttMerchants"> | undefined, name = "Main";
    if (b.key.startsWith("biz:")) { const m = (await businesses(ctx, r.userId)).find((x) => `biz:${x._id}` === b.key); if (!m) throw fail(404, "Business not found", "NOT_FOUND"); merchantId = m._id; name = m.name; }
    else if (!(await numbersOf(ctx, r.user)).includes(b.key)) throw fail(404, "This is not your number", "NOT_FOUND");
    const old = await lineOf(ctx, b.key), menu = b.menu?.map((x) => { const number = realPhone(normalizePhone(x.number)); if (number === b.key) throw fail(400, "A switchboard cannot send calls to its own number", "LOOP"); return { label: x.label, number }; });
    if (b.status && !b.status.url && !b.status.text) throw fail(400, "Record something or write a few words", "VALIDATION");
    const row = {
      ...(b.name ? { name: b.name } : {}), ...(b.primary ? { primary: true } : {}), ...(b.away !== undefined ? { away: b.away } : {}), ...(b.menuOn !== undefined ? { menuOn: b.menuOn } : {}), ...(b.menuSay !== undefined ? { menuSay: b.menuSay || undefined } : {}), ...(menu ? { menu } : {}),
      ...(b.status === null ? { status: undefined } : b.status ? { status: { url: b.status.url, secs: b.status.secs, text: b.status.text || undefined, at: Date.now(), until: b.status.hours ? Date.now() + b.status.hours * 3600_000 : undefined } } : {}),
    };
    if ((b.menuOn ?? old?.menuOn) && !(menu ?? old?.menu)?.length) throw fail(400, "Add at least one choice to the switchboard", "VALIDATION");
    if (b.primary) for (const l of await ctx.db.query("ttVoiceLines").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(40)) if (l.primary) await ctx.db.patch("ttVoiceLines", l._id, { primary: false });
    // a number may have moved from another account: its old settings go with the old owner
    if (old && (merchantId || old.userId === r.userId)) await ctx.db.patch("ttVoiceLines", old._id, row);
    else { if (old) await ctx.db.delete("ttVoiceLines", old._id); await ctx.db.insert("ttVoiceLines", { key: b.key, userId: r.userId, merchantId, name, primary: false, away: false, menuOn: false, menu: [], ...row }); }
    return { ok: true };
  }),
  /** What the caller sees: the choices, or the voice status and "leave a message". */
  "GET /voice/of/:chatId": read("user", async (ctx, r) => {
    const c = await chatOf(ctx, r.params.chatId); await mustMember(ctx, c, r.userId); const x = await lineIn(ctx, c, r.userId); if (!x) throw fail(400, "Voicemail is for calls to one person or a business", "NO_CALLS");
    const who = x.to ? await peopleCache(ctx)(x.to) : null, m = c.merchantId ? await ctx.db.get("ttMerchants", c.merchantId) : null;
    return { chat_id: c._id, name: who?.name ?? m?.name ?? "Business", photo: who?.photo ?? null, away: !!x.line?.away, status: statusOut(x.line), menu: x.line?.menuOn ? x.line.menu.map((o, i) => ({ key: i + 1, label: o.label })) : [], say: x.line?.menuSay ?? null };
  }),
  "POST /voice/of/:chatId/press": write("user", async (ctx, r) => {
    const { key } = r.body(z.object({ key: z.number().int().min(1).max(9) })), c = await chatOf(ctx, r.params.chatId); await mustMember(ctx, c, r.userId);
    const x = await lineIn(ctx, c, r.userId), o = x?.line?.menuOn ? x.line.menu[key - 1] : null; if (!o) throw fail(400, "That is not one of the choices", "BAD_KEY");
    const u = await ownerOf(ctx, o.number); if (u?._id === r.userId) throw fail(400, "This choice is your own number", "ME");
    return u ? { where: "jamii", phone: o.number, label: o.label } : { where: "phone", number: showNumber(o.number), label: o.label };
  }),
  "POST /voice/of/:chatId/leave": write("user", async (ctx, r) => {
    const b = r.body(z.object({ url: MEDIA, type: txt(80).default("audio/webm"), size: z.number().optional(), secs: z.number().min(1).max(180) })), c = await chatOf(ctx, r.params.chatId); await mustMember(ctx, c, r.userId);
    const x = await lineIn(ctx, c, r.userId); if (!x) throw fail(400, "Voicemail is for calls to one person or a business", "NO_CALLS");
    if (x.to) { const k = await blocked(ctx, r.userId, x.to); if (k.iBlocked || k.blockedMe) throw fail(403, "You cannot leave a message here", "BLOCKED"); }
    await send(ctx as MutationCtx, c, r.userId, { kind: "voice", media: [{ url: b.url, type: b.type, size: b.size, dur: b.secs }], data: { voicemail: true } });
    await ctx.db.insert("ttVoiceMails", { toId: x.to ?? undefined, merchantId: c.merchantId, line: x.key, fromId: r.userId, chatId: c._id, url: b.url, secs: b.secs, heard: false });
    if (x.to) await ctx.db.insert("ttNotices", { userId: x.to, title: `Voicemail from ${nameOf(r.user)}`, body: x.line?.name ? `To ${x.line.name}` : undefined, link: "/chat/numbers?tab=mail" });
    return created({ ok: true });
  }),
  "POST /voice/mails/:id/heard": write("user", async (ctx, r) => { const id = ctx.db.normalizeId("ttVoiceMails", r.params.id), m = id ? await ctx.db.get("ttVoiceMails", id) : null; if (m?.toId !== r.userId) throw fail(404, "Not found", "NOT_FOUND"); await ctx.db.patch("ttVoiceMails", m._id, { heard: true }); return { ok: true }; }),
  "DELETE /voice/mails/:id": write("user", async (ctx, r) => { const id = ctx.db.normalizeId("ttVoiceMails", r.params.id), m = id ? await ctx.db.get("ttVoiceMails", id) : null; if (m?.toId !== r.userId) throw fail(404, "Not found", "NOT_FOUND"); await ctx.db.delete("ttVoiceMails", m._id); return { ok: true }; }),

  // ---------------- SMS and WhatsApp plans: not open yet; a business can ask to be told ----------------
  "GET /voice/plans": read("staff", async (ctx, r) => ({ wanted: (await ctx.db.query("ttWaits").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(20)).map((w) => ({ what: w.what, plan: w.plan })) })),
  "POST /voice/plans": write("manage", async (ctx, r) => { const b = r.body(z.object({ what: z.enum(["sms", "whatsapp"]), plan: txt(40).min(1), on: z.boolean() })), old = (await ctx.db.query("ttWaits").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(20)).filter((w) => w.what === b.what); for (const w of old) await ctx.db.delete("ttWaits", w._id); if (b.on) await ctx.db.insert("ttWaits", { merchantId: r.m._id, userId: r.userId, what: b.what, plan: b.plan }); return { ok: true }; }),
  "GET /voice/admin": read("admin", async (ctx) => { const out: Record<string, number> = {}; for (const what of ["sms", "whatsapp"]) for (const w of await ctx.db.query("ttWaits").withIndex("by_what", (q) => q.eq("what", what)).take(2000)) out[`${what}: ${w.plan}`] = (out[`${what}: ${w.plan}`] ?? 0) + 1; return { waiting: Object.entries(out).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count) }; }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });
