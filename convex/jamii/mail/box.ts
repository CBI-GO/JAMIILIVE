/** Chat Mail: addresses, who may use them, and how a mail is put in a box. Used by data.ts and by the mail host (host.ts). */
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { env } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { fail } from "../kit";

export type Box = Doc<"ttMailBoxes">; export type Mail = Doc<"ttMailMessages">; export type Who = { name?: string; address: string };
export type FileIn = { storageId: Id<"_storage">; name: string; mime: string; size: number; cid?: string };
export const domain = () => (env.MAIL_DOMAIN || "jiichat.com").trim().toLowerCase();
export const hostReady = () => !!(env.MAIL_HOST && env.MAIL_USER && env.MAIL_PASSWORD);
export const isOurs = (address: string) => address.toLowerCase().endsWith(`@${domain()}`);
export const EMAIL = /^[^\s@<>"(),;:\\]{1,64}@[a-z0-9](?:[a-z0-9.-]{0,250}[a-z0-9])?\.[a-z]{2,24}$/i;
/** Emails in one day: people and businesses. It keeps the domain out of spam lists. */
export const DAY = { person: 100, business: 500 } as const, MAX_BOXES = 10, MAX_FILES = 20 * 1024 * 1024;

// ---------------- names ----------------
const KEPT = new Set("hello welcome system service customer care admin administrator root postmaster hostmaster webmaster abuse security noreply no-reply no.reply mailer-daemon daemon mail email support help helpdesk info contact billing payments payment pay sales team staff office owner ceo legal privacy press careers jobs news api www ftp smtp imap pop test spam alert alerts notice notices verify verification account accounts login signin password bank".split(" "));
const BRANDS = /jamii|jiichat|jichat|jimail|chatmail|chat\.mail|jipay|jitap|olefi|mpesa|m-pesa|safaricom|airtel|equity|kcb|cooperative|co-op|absa|stanbic|ncba|familybank|kra(?![a-z])|ntsa|ecitizen|huduma|police|google|gmail|whatsapp|facebook|paypal|visa|mastercard/;
export const tidyName = (v: string) => v.trim().toLowerCase().normalize("NFKD").replace(/[^a-z0-9._-]+/g, ".").replace(/[._-]{2,}/g, ".").replace(/^[._-]+|[._-]+$/g, "").slice(0, 30);
/** Why this name cannot be taken, or null. */
export async function nameProblem(ctx: QueryCtx, name: string): Promise<string | null> {
  if (!/^[a-z0-9](?:[a-z0-9._-]{1,28}[a-z0-9])$/.test(name) || /[._-]{2}/.test(name)) return "Use 3 to 30 letters, numbers, dots or dashes. Start and end with a letter or number.";
  if (KEPT.has(name) || BRANDS.test(name.replace(/[._]/g, ""))) return "This name is kept for Jamii or belongs to a company. Try another.";
  return (await ctx.db.query("ttMailBoxes").withIndex("by_address", (q) => q.eq("address", `${name}@${domain()}`)).first()) ? "Somebody already has this name. Try another." : null;
}
export async function ideas(ctx: QueryCtx, ...from: (string | undefined)[]) {
  const out: string[] = [];
  for (const f of from) { if (!f) continue; const n = tidyName(f), w = n.split("."); for (const x of [n, w.join(""), w.length > 1 ? `${w[0][0]}${w.at(-1)}` : "", `${n}.ke`, `${w.join("")}254`]) if (x && out.length < 4 && !out.includes(x) && !(await nameProblem(ctx, x))) out.push(x); }
  return out;
}

// ---------------- who may use a box ----------------
export async function mayUse(ctx: QueryCtx, box: Box, userId: Id<"ttUsers">): Promise<"owner" | "manager" | "team" | null> {
  if (!box.merchantId) return box.ownerId === userId ? "owner" : null;
  const m = await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", box.merchantId!).eq("userId", userId)).first();
  if (!m || m.status !== "active") return null;
  return m.role === "owner" || m.role === "manager" ? m.role : box.team?.includes(userId) ? "team" : null;
}
export async function boxOf(ctx: QueryCtx, id: string, userId: Id<"ttUsers">) {
  const b = ctx.db.normalizeId("ttMailBoxes", id), box = b ? await ctx.db.get("ttMailBoxes", b) : null, role = box ? await mayUse(ctx, box, userId) : null;
  if (!box || !role) throw fail(404, "This mailbox is not yours", "NOT_FOUND");
  return { box, role };
}
export async function mailOf(ctx: QueryCtx, id: string, userId: Id<"ttUsers">) {
  const b = ctx.db.normalizeId("ttMailMessages", id), m = b ? await ctx.db.get("ttMailMessages", b) : null;
  if (!m) throw fail(404, "This email is gone", "NOT_FOUND");
  return { m, ...(await boxOf(ctx, m.boxId, userId)) };
}

// ---------------- the words of a mail ----------------
export const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const toText = (html: string) => html.replace(/<(style|script|head|title)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d|blockquote)>/gi, "\n").replace(/<li[^>]*>/gi, "• ").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
export const snippetOf = (text: string) => text.replace(/^>.*$/gm, "").replace(/\s+/g, " ").trim().slice(0, 140);
export const plainSubject = (s: string) => s.replace(/^\s*((re|fwd?|jib|aw|sv)\s*(\[\d+\])?:\s*)+/i, "").trim();

// ---------------- put a mail in a box ----------------
export type NewMail = {
  folder: string; from: Who; to: Who[]; cc?: Who[]; bcc?: Who[]; replyTo?: string; subject: string; text: string; html?: string; htmlFile?: Id<"_storage">; at: number; size: number; files?: FileIn[];
  messageId?: string; inReplyTo?: string; refs?: string; read: boolean; thread?: string; inside?: boolean; verified?: boolean; doubt?: string; unsubscribe?: string; byUserId?: Id<"ttUsers">;
  sendAt?: number; state?: string; star?: boolean; labels?: string[]; assigneeId?: Id<"ttUsers">; trashedAt?: number; replyOf?: Id<"ttMailMessages">;
};
/** The conversation a mail belongs to: the one it answers, or a new one. */
export async function threadFor(ctx: QueryCtx, boxId: Id<"ttMailBoxes">, inReplyTo?: string, refs?: string) {
  for (const id of [inReplyTo, ...(refs ?? "").split(/\s+/).reverse().slice(0, 12)]) if (id) { const m = await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_messageId", (q) => q.eq("boxId", boxId).eq("messageId", id)).first(); if (m) return m.thread; }
  return null;
}
export async function put(ctx: MutationCtx, box: Box, m: NewMail) {
  const { text, html, htmlFile, files = [], thread, ...row } = m;
  const id = await ctx.db.insert("ttMailMessages", { ...row, boxId: box._id, snippet: snippetOf(text), files: files.length ? files.filter((f) => !f.cid).length : undefined, thread: thread ?? (await threadFor(ctx, box._id, m.inReplyTo, m.refs)) ?? m.messageId ?? `t${Date.now()}${Math.random().toString(36).slice(2, 8)}` });
  await ctx.db.insert("ttMailBodies", { messageId: id, boxId: box._id, text: text.slice(0, 200_000), html, htmlFile, hay: [m.subject, m.from.name, m.from.address, ...[...m.to, ...(m.cc ?? [])].map((x) => `${x.name ?? ""} ${x.address}`), ...files.map((f) => f.name), text.slice(0, 6000)].join(" ") });
  for (const f of files) await ctx.db.insert("ttMailFiles", { messageId: id, ...f });
  const now = await ctx.db.get("ttMailBoxes", box._id); if (now) await ctx.db.patch("ttMailBoxes", box._id, { bytes: now.bytes + m.size });
  return id;
}
/** Take a mail away for good. A file that another mail still holds stays. */
export async function erase(ctx: MutationCtx, m: Mail) {
  for (const f of await ctx.db.query("ttMailFiles").withIndex("by_messageId", (q) => q.eq("messageId", m._id)).take(60)) {
    await ctx.db.delete("ttMailFiles", f._id);
    if (!(await ctx.db.query("ttMailFiles").withIndex("by_storageId", (q) => q.eq("storageId", f.storageId)).first())) await ctx.storage.delete(f.storageId).catch(() => null);
  }
  const b = await ctx.db.query("ttMailBodies").withIndex("by_messageId", (q) => q.eq("messageId", m._id)).unique();
  if (b) { if (b.htmlFile) await ctx.storage.delete(b.htmlFile).catch(() => null); await ctx.db.delete("ttMailBodies", b._id); }
  const box = await ctx.db.get("ttMailBoxes", m.boxId); if (box) await ctx.db.patch("ttMailBoxes", box._id, { bytes: Math.max(0, box.bytes - m.size) });
  await ctx.db.delete("ttMailMessages", m._id);
}
export async function contact(ctx: MutationCtx, boxId: Id<"ttMailBoxes">, w: Who, weight = 1) {
  const address = w.address.toLowerCase(), old = await ctx.db.query("ttMailContacts").withIndex("by_boxId_and_address", (q) => q.eq("boxId", boxId).eq("address", address)).unique();
  if (old) { await ctx.db.patch("ttMailContacts", old._id, { n: old.n + weight, lastAt: Date.now(), ...(w.name ? { name: w.name } : {}) }); return old; }
  const id = await ctx.db.insert("ttMailContacts", { boxId, address, name: w.name, n: weight, lastAt: Date.now() }); return (await ctx.db.get("ttMailContacts", id))!;
}

export type Arriving = Omit<NewMail, "folder" | "read" | "thread"> & { spam?: boolean; auto?: boolean };
const hit = (have: string, want?: string) => !want || have.toLowerCase().includes(want.toLowerCase());
/** A new mail comes in: blocked senders, the person's own rules, a notice, the away answer, a copy to Google. */
export async function arrive(ctx: MutationCtx, box: Box, a: Arriving) {
  if (a.messageId && (await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_messageId", (q) => q.eq("boxId", box._id).eq("messageId", a.messageId)).take(5)).some((m) => m.folder !== "sent")) return null; // it came twice
  const { spam, auto, ...m } = a, from = m.from.address.toLowerCase(), blocked = box.blocked.some((b) => from === b || from.endsWith(`@${b}`) || from.endsWith(`.${b}`));
  let folder = spam || blocked ? "spam" : "inbox", read = false, star: boolean | undefined, assigneeId: Id<"ttUsers"> | undefined; const labels: string[] = [];
  if (folder === "inbox") for (const r of box.rules) if (hit(`${m.from.name ?? ""} ${from}`, r.from) && hit(m.subject, r.subject) && hit(`${m.subject} ${m.text}`, r.has)) {
    if (r.label && !labels.includes(r.label)) labels.push(r.label);
    if (r.star) star = true; if (r.read) read = true; if (r.archive) folder = "archive"; if (r.trash) folder = "trash"; if (r.assignee) assigneeId = r.assignee;
  }
  const id = await put(ctx, box, { ...m, folder, read, star, labels: labels.length ? labels : undefined, assigneeId, trashedAt: folder === "trash" || folder === "spam" ? Date.now() : undefined });
  if (folder === "spam" || folder === "trash") return id;
  const c = await contact(ctx, box._id, m.from, 1);
  if (box.notify !== false && !read && folder === "inbox") for (const userId of new Set([assigneeId ?? box.ownerId])) await ctx.db.insert("ttNotices", { userId, title: `${m.from.name || from}${box.merchantId ? ` → ${box.name}` : ""}`, body: `${m.subject || "(no subject)"}. ${snippetOf(m.text)}`.slice(0, 180), link: `/chat/mail/m/${id}` });
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10), robot = auto || /^(no-?reply|donotreply|mailer-daemon|postmaster|bounce)/i.test(from) || !!m.unsubscribe;
  if (!robot && box.awayOn && box.awayText && (!box.awayFrom || box.awayFrom <= today) && (!box.awayTo || today <= box.awayTo) && (c.awaySentAt ?? 0) < Date.now() - 4 * 86_400_000 && (isOurs(from) || hostReady())) {
    await ctx.db.patch("ttMailContacts", c._id, { awaySentAt: Date.now() });
    await ctx.scheduler.runAfter(0, internal.jamii.mail.data.robot, { boxId: box._id, to: from, subject: box.awaySubject || `Re: ${plainSubject(m.subject)}`, text: box.awayText, inReplyTo: m.messageId });
  }
  if (box.copyToGoogle && hostReady() && !robot) { const u = await ctx.db.get("ttUsers", box.ownerId); const g = u?.googleEmail ?? u?.email; if (g && !isOurs(g)) await ctx.scheduler.runAfter(0, internal.jamii.mail.data.robot, { boxId: box._id, to: g, subject: `Fwd: ${m.subject}`, text: `From: ${m.from.name ?? ""} <${from}>\n\n${m.text.slice(0, 20_000)}\n\nOpen it in Chat Mail to answer or to see its files.` }); }
  return id;
}
