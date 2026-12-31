/** Chat Mail: everything the screens call, and the timed jobs. Sending and fetching over the internet is in host.ts. */
import { v } from "convex/values";
import { z } from "zod";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { env, internalMutation, internalQuery } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { askArgs, created, read, runRead, runWrite, write, type Handlers } from "../core/area";
import { fail } from "../kit";
import { mayPublish, paused } from "../social/core";
import * as B from "./box";

type Box = B.Box; type Mail = B.Mail; type Uid = Id<"ttUsers">;
const OK = { ok: true }, WHO = z.object({ name: z.string().trim().max(80).optional(), address: z.string().trim().toLowerCase().max(200).regex(B.EMAIL, "That is not an email address") });
const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).or(z.literal("")).optional(), T = (n: number) => z.string().trim().max(n).optional();
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const FOLDERS = ["inbox", "sent", "drafts", "outbox", "archive", "spam", "trash"];
const BAD_FILE = /\.(exe|bat|cmd|com|scr|pif|js|jse|vbs|vbe|wsf|msi|msp|jar|ps1|hta|lnk|reg|dll|apk|iso|img|cpl)$/i;

const rowOut = (m: Mail, n = 1, unread = !m.read) => ({
  id: m._id, box: m.boxId, thread: m.thread, folder: m.folder, from: m.from, to: m.to, subject: m.subject, snippet: m.snippet, at: m.at, unread, star: !!m.star, labels: m.labels ?? [], files: m.files ?? 0, n,
  send_at: m.sendAt ?? null, state: m.state ?? null, error: m.error ?? null, snooze: m.snoozeUntil ?? null, inside: !!m.inside, verified: !!m.verified, assignee: m.assigneeId ?? null,
});
const settingsOut = (b: Box) => ({ signature: b.signature ?? "", signatureOn: b.signatureOn !== false, awayOn: !!b.awayOn, awaySubject: b.awaySubject ?? "", awayText: b.awayText ?? "", awayFrom: b.awayFrom ?? "", awayTo: b.awayTo ?? "", copyToGoogle: !!b.copyToGoogle, pictures: !!b.pictures, undoS: b.undoS ?? 8, notify: b.notify !== false, blocked: b.blocked, rules: b.rules, templates: b.templates, team: b.team ?? [] });
async function boxOut(ctx: QueryCtx, b: Box, role: string) {
  const u = await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_folder_and_read", (q) => q.eq("boxId", b._id).eq("folder", "inbox").eq("read", false)).take(100), day = B.DAY[b.kind as "person"] ?? 100;
  return { id: b._id, address: b.address, name: b.name, kind: b.kind, merchantId: b.merchantId ?? null, main: !!b.main, role, status: b.status, unread: u.length, labels: b.labels, bytes: b.bytes, sent_today: b.day === today() ? b.sentToday ?? 0 : 0, day_limit: day, settings: settingsOut(b) };
}
/** Jamii let the business open, and it is checked itself or its owner is (ID). */
const verifiedBiz = async (ctx: QueryCtx, m: Doc<"ttMerchants">) => m.status === "active" && (m.verified || m.kycStatus === "approved" || !!(await ctx.db.get("ttUsers", m.ownerId))?.verifiedAt);

/** Search words like Gmail's: from: to: subject: label: has:file is:unread is:starred in:sent before: after: */
function parseSearch(q: string) {
  const f: Record<string, string> = {}, words = q.replace(/(\w+):("[^"]+"|\S+)/g, (_x, k: string, w: string) => { f[k.toLowerCase()] = w.replace(/"/g, "").toLowerCase(); return ""; }).trim();
  return { f, words };
}
function fits(m: Mail, f: Record<string, string>) {
  const inc = (l: B.Who[] | undefined, w: string) => (l ?? []).some((x) => `${x.name ?? ""} ${x.address}`.toLowerCase().includes(w));
  return (!f.from || inc([m.from], f.from)) && (!f.to || inc([...m.to, ...(m.cc ?? [])], f.to)) && (!f.subject || m.subject.toLowerCase().includes(f.subject)) && (!f.label || (m.labels ?? []).some((l) => l.toLowerCase() === f.label))
    && (!f.has || (m.files ?? 0) > 0) && (!f.is || (f.is === "unread" ? !m.read : f.is === "starred" ? !!m.star : m.read)) && (f.in ? f.in === "all" || m.folder === f.in : !["trash", "spam"].includes(m.folder))
    && (!f.before || m.at < Date.parse(f.before)) && (!f.after || m.at >= Date.parse(f.after));
}

const COMPOSE = z.object({
  boxId: z.string().max(60), id: z.string().max(60).optional(), to: z.array(WHO).max(100).default([]), cc: z.array(WHO).max(100).default([]), bcc: z.array(WHO).max(100).default([]),
  subject: z.string().max(300).default(""), html: z.string().max(400_000).default(""), files: z.array(z.object({ storageId: z.string().max(80), name: z.string().trim().min(1).max(200), mime: z.string().max(120).default("application/octet-stream") })).max(30).default([]),
  replyOf: z.string().max(60).optional(), sendAt: z.number().optional(),
});
type Compose = z.output<typeof COMPOSE>;
async function filesIn(ctx: QueryCtx, list: Compose["files"]) {
  const out: B.FileIn[] = [];
  for (const f of list) {
    const id = ctx.db.system.normalizeId("_storage", f.storageId), meta = id ? await ctx.db.system.get(id) : null; if (!id || !meta) throw fail(400, `“${f.name}” did not arrive. Add it again.`, "NO_FILE");
    if (BAD_FILE.test(f.name)) throw fail(400, `“${f.name}” is a program. Mail companies refuse those. Put it in a ZIP on Jamii Cloud and send the link.`, "BAD_FILE");
    out.push({ storageId: id, name: f.name.replace(/[\r\n"\\/]/g, "_"), mime: f.mime, size: meta.size });
  }
  if (out.reduce((n, f) => n + f.size, 0) > B.MAX_FILES) throw fail(400, "The files are more than 20 MB together. Send big files with a Jamii Cloud link.", "TOO_BIG");
  return out;
}
/** Save what is being written: a new draft, or the same one again. */
async function saveDraft(ctx: MutationCtx, r: { userId: Uid }, b: Compose) {
  const { box } = await B.boxOf(ctx, b.boxId, r.userId); if (box.status !== "on") throw fail(403, "This address is switched off", "OFF");
  const files = await filesIn(ctx, b.files), text = B.toText(b.html), old = b.id ? (await B.mailOf(ctx, b.id, r.userId)).m : null, src = b.replyOf ? await B.mailOf(ctx, b.replyOf, r.userId).catch(() => null) : null;
  if (old && (old.boxId !== box._id || !["drafts", "outbox"].includes(old.folder) || old.state === "sending")) throw fail(409, "This email has already gone", "SENT");
  const reply = src?.m.boxId === box._id ? src.m : null, size = b.html.length + files.reduce((n, f) => n + f.size, 0);
  const row = { folder: "drafts", from: { name: box.name, address: box.address }, to: b.to, cc: b.cc, bcc: b.bcc, subject: b.subject.replace(/[\r\n]+/g, " ").trim(), at: Date.now(), size, read: true, byUserId: r.userId, state: undefined, sendAt: undefined, error: undefined, tries: undefined };
  if (!old) return B.put(ctx, box, { ...row, text, html: b.html, files, thread: reply?.thread, inReplyTo: reply?.messageId, refs: reply ? [reply.refs, reply.messageId].filter(Boolean).join(" ").split(" ").slice(-20).join(" ") : undefined, replyOf: reply?._id });
  await ctx.db.patch("ttMailMessages", old._id, { ...row, snippet: B.snippetOf(text), files: files.length || undefined });
  await ctx.db.patch("ttMailBoxes", box._id, { bytes: Math.max(0, box.bytes - old.size + size) });
  const body = await ctx.db.query("ttMailBodies").withIndex("by_messageId", (q) => q.eq("messageId", old._id)).unique(); if (body) await ctx.db.patch("ttMailBodies", body._id, { text, html: b.html, hay: [b.subject, ...b.to.map((x) => `${x.name ?? ""} ${x.address}`), text.slice(0, 6000)].join(" ") });
  const have = await ctx.db.query("ttMailFiles").withIndex("by_messageId", (q) => q.eq("messageId", old._id)).take(60), keep = new Set(files.map((f) => f.storageId as string));
  for (const h of have) if (!keep.has(h.storageId)) { await ctx.db.delete("ttMailFiles", h._id); if (!(await ctx.db.query("ttMailFiles").withIndex("by_storageId", (q) => q.eq("storageId", h.storageId)).first())) await ctx.storage.delete(h.storageId).catch(() => null); }
  for (const f of files) if (!have.some((h) => h.storageId === f.storageId)) await ctx.db.insert("ttMailFiles", { messageId: old._id, ...f });
  return old._id;
}
const everyone = (m: Pick<Mail, "to" | "cc" | "bcc">) => [...new Map([...m.to, ...(m.cc ?? []), ...(m.bcc ?? [])].map((x) => [x.address, x])).values()];

const ACTS = ["read", "unread", "star", "unstar", "archive", "inbox", "trash", "spam", "notspam", "label", "unlabel", "snooze", "delete", "assign", "block"] as const;
const RULE = z.object({ from: T(120), subject: T(120), has: T(120), label: T(30), star: z.boolean().optional(), archive: z.boolean().optional(), read: z.boolean().optional(), trash: z.boolean().optional(), assignee: z.string().max(60).optional() }).refine((r) => r.from || r.subject || r.has, "Say which emails this is for");

export const handlers: Handlers = {
  /** My addresses, and whether I may make one. */
  "GET /mail/me": read("user", async (ctx, r) => {
    const mine = await ctx.db.query("ttMailBoxes").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(60), own = mine.find((b) => b.kind === "person"), businesses = [];
    for (const m of await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(30)) {
      const x = m.status === "active" ? await ctx.db.get("ttMerchants", m.merchantId) : null; if (!x) continue;
      const boxes = []; for (const b of await ctx.db.query("ttMailBoxes").withIndex("by_merchantId", (q) => q.eq("merchantId", x._id)).take(B.MAX_BOXES)) { const role = await B.mayUse(ctx, b, r.userId); if (role) boxes.push(await boxOut(ctx, b, role)); }
      if (boxes.length || m.role === "owner") businesses.push({ id: x._id, name: x.name, owner: m.role === "owner", verified: await verifiedBiz(ctx, x), boxes, max: B.MAX_BOXES, ideas: boxes.length || m.role !== "owner" ? [] : await B.ideas(ctx, x.name, x.slug) });
    }
    return { domain: B.domain(), connected: B.hostReady(), verified: !!r.user.verifiedAt, google: r.user.googleEmail ?? r.user.email ?? null, person: own ? await boxOut(ctx, own, "owner") : null, ideas: own ? [] : await B.ideas(ctx, r.user.username, r.user.verifiedName, r.user.name), businesses };
  }),
  "GET /mail/free": read("user", async (ctx, r) => { const { name } = r.query(z.object({ name: z.string().max(60) })), n = name.trim().toLowerCase(), why = await B.nameProblem(ctx, n); return { ok: !why, why, address: `${n}@${B.domain()}` }; }),
  "POST /mail/boxes": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().toLowerCase().max(40), merchantId: z.string().max(60).optional(), show: T(60) })); await mayPublish(ctx, r.userId);
    let kind = "person", merchantId: Id<"ttMerchants"> | undefined, main: boolean | undefined, name = r.user.verifiedName ?? r.user.name;
    if (b.merchantId) {
      const id = ctx.db.normalizeId("ttMerchants", b.merchantId), m = id ? await ctx.db.get("ttMerchants", id) : null; if (!m || m.ownerId !== r.userId) throw fail(403, "Only the owner can add an address to this business", "FORBIDDEN");
      if (!(await verifiedBiz(ctx, m))) throw fail(403, "Jamii checks a business before it gets an address. Finish the checks first.", "NOT_VERIFIED");
      const have = await ctx.db.query("ttMailBoxes").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(B.MAX_BOXES + 1), first = have.find((x) => x.main); if (have.length >= B.MAX_BOXES) throw fail(400, `A business can have ${B.MAX_BOXES} addresses`, "MAX");
      if (first) { const base = first.address.split("@")[0]; if (!b.name.startsWith(`${base}.`) && !b.name.startsWith(`${base}-`)) throw fail(400, `Start with your business's name, for example ${base}.sales`, "NAME"); }
      kind = "business"; merchantId = m._id; main = !first; name = m.name;
    } else {
      if (!r.user.verifiedAt) throw fail(403, "Verify your name with your ID first. Then you can choose your address.", "NOT_VERIFIED");
      if ((await ctx.db.query("ttMailBoxes").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(60)).some((x) => x.kind === "person")) throw fail(400, "You already have a Chat Mail address", "HAVE");
    }
    // the first part is checked for kept names; what comes after a business's own name is free (mamamboga.sales)
    const why = await B.nameProblem(ctx, b.name); if (why) throw fail(400, why, "NAME");
    const id = await ctx.db.insert("ttMailBoxes", { address: `${b.name}@${B.domain()}`, name: (b.show || name).replace(/[\r\n<>"]/g, ""), kind, ownerId: r.userId, merchantId, main, status: "on", labels: kind === "business" ? ["Orders", "Invoices", "Complaints"] : ["Family", "Work", "Bills"], blocked: [], rules: [], templates: kind === "business" ? [{ name: "Thank you for your order", text: "Hello,\n\nThank you for your order. We are preparing it and will tell you when it leaves.\n\nKind regards," }, { name: "Quotation", subject: "Your quotation", text: "Hello,\n\nHere is the quotation you asked for. It is valid for 14 days.\n\nKind regards," }] : [], bytes: 0 });
    const box = (await ctx.db.get("ttMailBoxes", id))!;
    await B.put(ctx, box, { folder: "inbox", from: { name: "Chat Mail", address: `hello@${B.domain()}` }, to: [{ name: box.name, address: box.address }], subject: "Your Chat Mail address is ready", at: Date.now(), size: 0, read: false, inside: true, verified: true,
      text: `Hello ${box.name},\n\n${box.address} is yours. Nobody else can take it.\n\nWhat you can do here:\n• Write to any email address, and get answers here in Ji Chat\n• Take an email back for a few seconds after you press Send, or send it later\n• Put labels on emails, and let rules sort them for you\n• Set a signature and an away answer\n${kind === "business" ? "• Add more addresses (sales, orders, accounts) and share them with your team\n• Give an email to a team member and leave notes that the customer never sees\n• Keep ready answers as templates\n" : ""}\nJamii never asks for your PIN by email. If somebody does, report it.\n\nChat Mail` });
    return created({ id, address: box.address });
  }),
  "PATCH /mail/boxes/:id": write("user", async (ctx, r) => {
    const { box, role } = await B.boxOf(ctx, r.params.id, r.userId); if (role === "team") throw fail(403, "Only the owner or a manager can change this", "FORBIDDEN");
    const b = r.body(z.object({ name: z.string().trim().min(2).max(60).optional(), signature: T(1500), signatureOn: z.boolean().optional(), awayOn: z.boolean().optional(), awaySubject: T(150), awayText: T(3000), awayFrom: DATE, awayTo: DATE, copyToGoogle: z.boolean().optional(), pictures: z.boolean().optional(), undoS: z.number().int().min(0).max(30).optional(), notify: z.boolean().optional(),
      labels: z.array(z.string().trim().min(1).max(30)).max(40).optional(), blocked: z.array(z.string().trim().toLowerCase().min(3).max(200)).max(500).optional(), rules: z.array(RULE).max(40).optional(), templates: z.array(z.object({ name: z.string().trim().min(1).max(60), subject: T(200), text: z.string().trim().min(1).max(5000) })).max(50).optional(), team: z.array(z.string().max(60)).max(50).optional(), status: z.enum(["on", "off"]).optional() }));
    if (b.awayOn && !(b.awayText ?? box.awayText)) throw fail(400, "Write the away answer first", "VALIDATION");
    const { rules, team, name, labels, ...rest } = b, uid = (x?: string) => (x ? ctx.db.normalizeId("ttUsers", x) ?? undefined : undefined);
    if ((team || rules?.some((x) => x.assignee)) && !box.merchantId) throw fail(400, "Teams are for businesses", "BUSINESS");
    if (b.status && role !== "owner") throw fail(403, "Only the owner can switch an address off", "FORBIDDEN");
    await ctx.db.patch("ttMailBoxes", box._id, { ...rest, ...(name ? { name: name.replace(/[\r\n<>"]/g, "") } : {}), ...(labels ? { labels: [...new Set(labels)] } : {}), ...(rules ? { rules: rules.map((x) => ({ ...x, assignee: uid(x.assignee) })) } : {}), ...(team ? { team: team.map(uid).filter((x): x is Uid => !!x) } : {}) });
    return OK;
  }),
  /** The business's staff, to share a box or give somebody an email. */
  "GET /mail/box/:id/team": read("user", async (ctx, r) => { const { box } = await B.boxOf(ctx, r.params.id, r.userId), items = []; if (box.merchantId) for (const m of await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", box.merchantId!)).take(100)) if (m.status === "active") { const u = await ctx.db.get("ttUsers", m.userId); if (u) items.push({ id: u._id, name: u.verifiedName ?? u.name, role: m.staffRole ?? m.role, always: m.role === "owner" || m.role === "manager", on: !!box.team?.includes(u._id) }); } return { items }; }),
  "GET /mail/box/:id/list": read("user", async (ctx, r) => {
    const { box } = await B.boxOf(ctx, r.params.id, r.userId), f = r.query(z.object({ folder: z.string().max(20).default("inbox"), label: T(30), q: T(200), before: z.coerce.number().optional(), mine: z.string().optional() }));
    const at = f.before ?? 9e15, rows: Mail[] = [], MOST = 200, PAGE = 40; let next: number | null = null;
    if (f.q) {
      const { f: only, words } = parseSearch(f.q);
      if (words) { for (const b of await ctx.db.query("ttMailBodies").withSearchIndex("search_hay", (q) => q.search("hay", words).eq("boxId", box._id)).take(120)) { const m = await ctx.db.get("ttMailMessages", b.messageId); if (m && fits(m, only)) rows.push(m); } rows.sort((a, b) => b.at - a.at); }
      else for (const folder of only.in && only.in !== "all" ? [only.in] : FOLDERS) for (const m of await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_folder_and_at", (q) => q.eq("boxId", box._id).eq("folder", folder)).order("desc").take(MOST)) if (fits(m, only)) rows.push(m);
      rows.sort((a, b) => b.at - a.at); return { items: rows.slice(0, 80).map((m) => rowOut(m)), next: null };
    }
    const src = f.folder === "starred" ? ctx.db.query("ttMailMessages").withIndex("by_boxId_and_star_and_at", (q) => q.eq("boxId", box._id).eq("star", true).lt("at", at)) : null, seen = new Map<string, ReturnType<typeof rowOut>>();
    const folders = src ? [""] : f.label || f.folder === "all" || f.folder === "snoozed" ? ["inbox", "archive", "sent"] : [FOLDERS.includes(f.folder) ? f.folder : "inbox"];
    for (const folder of folders) rows.push(...(await (src ?? ctx.db.query("ttMailMessages").withIndex("by_boxId_and_folder_and_at", (q) => q.eq("boxId", box._id).eq("folder", folder).lt("at", at))).order("desc").take(MOST)));
    rows.sort((a, b) => b.at - a.at);
    for (const m of rows) {
      if (f.folder === "starred" && ["trash", "spam"].includes(m.folder)) continue;
      if (f.label && !m.labels?.includes(f.label)) continue;
      if (f.folder === "snoozed" ? !m.snoozeUntil : f.folder === "inbox" && !!m.snoozeUntil) continue;
      if (f.mine === "1" && m.assigneeId !== r.userId) continue;
      const alone = ["drafts", "outbox"].includes(m.folder), old = alone ? undefined : seen.get(m.thread);
      if (old) { old.n++; if (!m.read) old.unread = true; if (m.star) old.star = true; old.files += m.files ?? 0; continue; }
      if (seen.size >= PAGE) { next = [...seen.values()].at(-1)!.at; break; }
      seen.set(alone ? m._id : m.thread, rowOut(m));
    }
    if (next === null && rows.length >= MOST) next = rows.at(-1)!.at;
    const n = async (folder: string, unread: boolean) => (unread ? await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_folder_and_read", (q) => q.eq("boxId", box._id).eq("folder", folder).eq("read", false)).take(100) : await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_folder_and_at", (q) => q.eq("boxId", box._id).eq("folder", folder)).take(100)).length;
    const who = new Map<string, string>(); for (const x of seen.values()) if (x.assignee && !who.has(x.assignee)) who.set(x.assignee, (await ctx.db.get("ttUsers", x.assignee))?.name ?? "");
    return { items: [...seen.values()].map((x) => ({ ...x, assignee_name: x.assignee ? who.get(x.assignee) : null })), next, counts: f.before ? null : { inbox: await n("inbox", true), drafts: await n("drafts", false), outbox: await n("outbox", false), spam: await n("spam", true) } };
  }),
  /** One conversation, oldest first, with its words, files and the team's notes. */
  "GET /mail/msg/:id": read("user", async (ctx, r) => {
    const { m, box, role } = await B.mailOf(ctx, r.params.id, r.userId), all = ["drafts", "outbox"].includes(m.folder) ? [m] : (await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_thread_and_at", (q) => q.eq("boxId", box._id).eq("thread", m.thread)).order("desc").take(60)).reverse().filter((x) => x._id === m._id || (["trash", "spam"].includes(m.folder) ? x.folder === m.folder : !["trash", "spam", "drafts", "outbox"].includes(x.folder)));
    const items = [];
    for (const x of all) {
      const b = await ctx.db.query("ttMailBodies").withIndex("by_messageId", (q) => q.eq("messageId", x._id)).unique(), files = [];
      for (const f of await ctx.db.query("ttMailFiles").withIndex("by_messageId", (q) => q.eq("messageId", x._id)).take(60)) files.push({ storageId: f.storageId, name: f.name, mime: f.mime, size: f.size, cid: f.cid ?? null, url: await ctx.storage.getUrl(f.storageId) });
      const by = x.byUserId && box.merchantId ? await ctx.db.get("ttUsers", x.byUserId) : null;
      items.push({ ...rowOut(x), cc: x.cc ?? [], bcc: x.from.address === box.address ? x.bcc ?? [] : [], reply_to: x.replyTo ?? null, text: b?.text ?? "", html: b?.html ?? null, html_url: b?.htmlFile ? await ctx.storage.getUrl(b.htmlFile) : null, files, unsubscribe: x.unsubscribe ?? null, doubt: x.doubt ?? null, by: by?.name ?? null, size: x.size, reply_of: x.replyOf ?? null });
    }
    const notes = []; if (box.merchantId) for (const n of await ctx.db.query("ttMailNotes").withIndex("by_boxId_and_thread", (q) => q.eq("boxId", box._id).eq("thread", m.thread)).take(100)) notes.push({ id: n._id, text: n.text, at: n._creationTime, by: (await ctx.db.get("ttUsers", n.userId))?.name ?? "" });
    // Is the sender on Jamii? Then a chat or a payment is one tap away.
    const from = [...all].reverse().find((x) => x.from.address !== box.address)?.from.address, their = from && B.isOurs(from) ? await ctx.db.query("ttMailBoxes").withIndex("by_address", (q) => q.eq("address", from)).first() : null;
    const boss = m.assigneeId ? await ctx.db.get("ttUsers", m.assigneeId) : null;
    return { box: await boxOut(ctx, box, role), id: m._id, subject: m.subject, thread: m.thread, items, notes, assignee: boss ? { id: boss._id, name: boss.name } : null, jamii: their && their.ownerId !== r.userId ? (their.merchantId ? { merchantId: their.merchantId, name: their.name } : { userId: their.ownerId, name: their.name }) : null };
  }),
  "GET /mail/box/:id/contacts": read("user", async (ctx, r) => {
    const { box } = await B.boxOf(ctx, r.params.id, r.userId), q = (r.query(z.object({ q: T(80) })).q ?? "").toLowerCase(), items: { name: string | null; address: string; inside: boolean }[] = [];
    for (const c of await ctx.db.query("ttMailContacts").withIndex("by_boxId_and_lastAt", (x) => x.eq("boxId", box._id)).order("desc").take(400)) if (items.length < 8 && (!q || `${c.name ?? ""} ${c.address}`.toLowerCase().includes(q))) items.push({ name: c.name ?? null, address: c.address, inside: B.isOurs(c.address) });
    if (q.length >= 3 && items.length < 8) for (const b of await ctx.db.query("ttMailBoxes").withIndex("by_address", (x) => x.gte("address", q).lt("address", `${q}\uffff`)).take(5)) if (b.status === "on" && b.kind === "business" && !items.some((i) => i.address === b.address)) items.push({ name: b.name, address: b.address, inside: true });
    return { items };
  }),
  "POST /mail/act": write("user", async (ctx, r) => {
    const b = r.body(z.object({ ids: z.array(z.string().max(60)).min(1).max(100), what: z.enum(ACTS), value: z.union([z.string().max(60), z.number()]).nullish(), all: z.boolean().default(true) })), done = new Set<string>(); let n = 0;
    for (const id of b.ids) {
      const got = await B.mailOf(ctx, id, r.userId).catch(() => null); if (!got || done.has(got.m._id)) continue; const { m, box } = got;
      // on a list one row is a whole conversation
      const rows = b.all && !["drafts", "outbox"].includes(m.folder) ? (await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_thread_and_at", (q) => q.eq("boxId", box._id).eq("thread", m.thread)).take(200)).filter((x) => ["trash", "spam"].includes(m.folder) ? x.folder === m.folder : !["trash", "spam", "drafts", "outbox"].includes(x.folder)) : [m];
      for (const x of rows) {
        if (done.has(x._id)) continue; done.add(x._id); n++;
        const set = (p: Partial<Mail>) => ctx.db.patch("ttMailMessages", x._id, p), home = () => (x.was && x.was !== "trash" && x.was !== "spam" ? x.was : x.from.address === box.address ? "sent" : "inbox"), mineSent = x.folder === "sent";
        if (b.what === "read" || b.what === "unread") { if (b.what === "read" || x._id === m._id) await set({ read: b.what === "read" }); }
        else if (b.what === "star") { if (x._id === m._id) await set({ star: true }); } else if (b.what === "unstar") await set({ star: undefined });
        else if (b.what === "archive") { if (!mineSent) await set({ folder: "archive", snoozeUntil: undefined }); }
        else if (b.what === "inbox" || b.what === "notspam") { if (!mineSent) await set({ folder: ["trash", "spam"].includes(x.folder) ? home() : "inbox", was: undefined, trashedAt: undefined, snoozeUntil: undefined }); }
        else if (b.what === "trash" || b.what === "spam") { if (x.state === "sending") throw fail(409, "This email is going out now", "SENDING"); if (b.what === "trash" || !mineSent) await set({ folder: b.what, was: x.folder, trashedAt: Date.now(), snoozeUntil: undefined, state: undefined, sendAt: undefined }); }
        else if (b.what === "label" || b.what === "unlabel") { const l = String(b.value ?? "").trim().slice(0, 30); if (!l) throw fail(400, "Which label?", "VALIDATION"); const now = (x.labels ?? []).filter((y) => y !== l); await set({ labels: b.what === "label" ? [...now, l].slice(-20) : now }); if (b.what === "label") { const fresh = (await ctx.db.get("ttMailBoxes", box._id))!; if (!fresh.labels.includes(l)) await ctx.db.patch("ttMailBoxes", box._id, { labels: [...fresh.labels, l].slice(-40) }); } }
        else if (b.what === "snooze") { const at = Number(b.value); if (!(at > Date.now()) || at > Date.now() + 366 * 86_400_000) throw fail(400, "Choose a time that is still to come", "VALIDATION"); if (!mineSent) await set({ snoozeUntil: at, folder: "inbox" }); }
        else if (b.what === "delete") { if (!["trash", "spam", "drafts"].includes(x.folder)) throw fail(400, "Put it in the bin first", "NOT_IN_TRASH"); await B.erase(ctx, x); }
        else if (b.what === "assign") { if (!box.merchantId) throw fail(400, "Teams are for businesses", "BUSINESS"); const u = b.value ? ctx.db.normalizeId("ttUsers", String(b.value)) : null; if (u && !(await B.mayUse(ctx, box, u))) throw fail(400, "Share this mailbox with that person first (Settings)", "NO_ACCESS"); await set({ assigneeId: u ?? undefined }); if (u && u !== r.userId && x._id === m._id) await ctx.db.insert("ttNotices", { userId: u, title: `Email for you: ${m.subject || "(no subject)"}`, body: `${r.user.name} gave you this email from ${box.address}.`, link: `/chat/mail/m/${m._id}` }); }
        else if (b.what === "block") { const from = m.from.address.toLowerCase(); if (from === box.address) throw fail(400, "That is your own address", "OWN"); if (!box.blocked.includes(from)) await ctx.db.patch("ttMailBoxes", box._id, { blocked: [...box.blocked, from].slice(-500) }); if (!mineSent) await set({ folder: "spam", was: x.folder, trashedAt: Date.now() }); }
      }
    }
    return { ok: true, n };
  }),
  "POST /mail/note": write("user", async (ctx, r) => { const b = r.body(z.object({ id: z.string().max(60), text: z.string().trim().min(1).max(2000) })), { m, box } = await B.mailOf(ctx, b.id, r.userId); if (!box.merchantId) throw fail(400, "Notes are for business teams", "BUSINESS"); await ctx.db.insert("ttMailNotes", { boxId: box._id, thread: m.thread, userId: r.userId, text: b.text }); return OK; }),
  "POST /mail/draft": write("user", async (ctx, r) => ({ id: await saveDraft(ctx, r, r.body(COMPOSE)) })),
  "POST /mail/send": write("user", async (ctx, r) => {
    const b = r.body(COMPOSE); await mayPublish(ctx, r.userId);
    const to = everyone(b); if (!to.length) throw fail(400, "Who is it for? Add an email address.", "NO_TO"); if (!b.subject.trim() && !B.toText(b.html) && !b.files.length) throw fail(400, "The email is empty", "EMPTY");
    const out = to.filter((x) => !B.isOurs(x.address)); if (out.length && !B.hostReady()) throw fail(503, `Chat Mail can write to @${B.domain()} addresses now. Other addresses (${out[0].address}) work as soon as Jamii connects its mail host. Your email is kept in Drafts.`, "NOT_CONNECTED");
    for (const x of to) if (B.isOurs(x.address)) { const their = await ctx.db.query("ttMailBoxes").withIndex("by_address", (q) => q.eq("address", x.address)).first(); if (their?.status !== "on") throw fail(400, `There is no ${x.address}. Check how it is written.`, "NO_ADDRESS"); }
    const { box } = await B.boxOf(ctx, b.boxId, r.userId), max = B.DAY[box.kind as "person"] ?? 100, used = box.day === today() ? box.sentToday ?? 0 : 0; if (used + to.length > max) throw fail(429, `This address can send to ${max} people a day. ${Math.max(0, max - used)} left today.`, "DAY_LIMIT");
    if (b.sendAt && (b.sendAt < Date.now() + 60_000 || b.sendAt > Date.now() + 366 * 86_400_000)) throw fail(400, "Choose a time that is still to come", "VALIDATION");
    const id = await saveDraft(ctx, r, b), at = b.sendAt ?? Date.now() + (box.undoS ?? 8) * 1000;
    await ctx.db.patch("ttMailMessages", id, { folder: "outbox", state: "waiting", sendAt: at, tries: 0 });
    const now = (await ctx.db.get("ttMailBoxes", box._id))!; await ctx.db.patch("ttMailBoxes", box._id, { day: today(), sentToday: used + to.length, bytes: now.bytes });
    for (const x of to) await B.contact(ctx, box._id, x, 3);
    if (!b.sendAt) await ctx.scheduler.runAt(at, internal.jamii.mail.host.send, { id });
    return { id, undo_until: at, later: !!b.sendAt };
  }),
  /** Take it back before it goes: it is a draft again. */
  "POST /mail/undo/:id": write("user", async (ctx, r) => {
    const { m, box } = await B.mailOf(ctx, r.params.id, r.userId); if (m.folder !== "outbox" || m.state === "sending") throw fail(409, "Too late: it has gone", "SENT");
    await ctx.db.patch("ttMailMessages", m._id, { folder: "drafts", state: undefined, sendAt: undefined, error: undefined }); if (box.day === today()) await ctx.db.patch("ttMailBoxes", box._id, { sentToday: Math.max(0, (box.sentToday ?? 0) - everyone(m).length) }); return { id: m._id };
  }),
  "POST /mail/retry/:id": write("user", async (ctx, r) => { const { m } = await B.mailOf(ctx, r.params.id, r.userId); if (m.folder !== "outbox" || m.state !== "failed") throw fail(409, "This email is not waiting", "STATE"); await ctx.db.patch("ttMailMessages", m._id, { state: "waiting", sendAt: Date.now(), tries: 0, error: undefined }); await ctx.scheduler.runAfter(0, internal.jamii.mail.host.send, { id: m._id }); return OK; }),
  "POST /mail/box/:id/empty": write("user", async (ctx, r) => { const { box, role } = await B.boxOf(ctx, r.params.id, r.userId), { folder } = r.body(z.object({ folder: z.enum(["trash", "spam"]) })); if (role === "team") throw fail(403, "Only the owner or a manager can do this", "FORBIDDEN"); const rows = await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_folder_and_at", (q) => q.eq("boxId", box._id).eq("folder", folder)).take(150); for (const m of rows) await B.erase(ctx, m); return { n: rows.length, more: rows.length === 150 }; }),
  /** Look for new mail now (at most every 15 seconds for everybody together). */
  "POST /mail/refresh": write("user", async (ctx) => { if (B.hostReady() && (await hostRow(ctx)).readAt! < Date.now() - 15_000) await ctx.scheduler.runAfter(0, internal.jamii.mail.host.fetchNew, {}); return OK; }),
  // ---------------- Jamii's own page ----------------
  "GET /mail/admin": read("admin", async (ctx) => {
    const h = await ctx.db.query("ttMailHost").withIndex("by_key", (q) => q.eq("key", "main")).unique(), boxes = await ctx.db.query("ttMailBoxes").order("desc").take(200);
    return { domain: B.domain(), keys: { MAIL_HOST: !!env.MAIL_HOST, MAIL_USER: !!env.MAIL_USER, MAIL_PASSWORD: !!env.MAIL_PASSWORD }, connected: B.hostReady(), read_at: h?.readAt ?? null, error: h?.error ?? null, sent_hour: h?.hour === hour() ? h.sent ?? 0 : 0, hour_limit: hourLimit(), boxes: boxes.map((b) => ({ id: b._id, address: b.address, name: b.name, kind: b.kind, status: b.status, bytes: b.bytes, sent_today: b.day === today() ? b.sentToday ?? 0 : 0 })) };
  }),
  "POST /mail/admin/box/:id": write("admin", async (ctx, r) => { const { status } = r.body(z.object({ status: z.enum(["on", "off"]) })), id = ctx.db.normalizeId("ttMailBoxes", r.params.id); if (!id || !(await ctx.db.get("ttMailBoxes", id))) throw fail(404, "Not found", "NOT_FOUND"); await ctx.db.patch("ttMailBoxes", id, { status }); return OK; }),
};
export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });

// ---------------- for host.ts ----------------
const hour = () => new Date().toISOString().slice(0, 13), hourLimit = () => Math.max(1, Number(env.MAIL_HOUR_LIMIT) || 200);
async function hostRow(ctx: MutationCtx) { const h = await ctx.db.query("ttMailHost").withIndex("by_key", (q) => q.eq("key", "main")).unique(); return h ?? (await ctx.db.get("ttMailHost", await ctx.db.insert("ttMailHost", { key: "main", readAt: 0 })))!; }

/** Take a mail out of the outbox to send it. Null: taken back, already gone, or it must wait for the host's hour. */
export const claim = internalMutation({
  args: { id: v.id("ttMailMessages") },
  handler: async (ctx, { id }) => {
    const m = await ctx.db.get("ttMailMessages", id); if (!m || m.folder !== "outbox" || m.state !== "waiting" || (m.sendAt ?? 0) > Date.now() + 500) return null;
    const box = await ctx.db.get("ttMailBoxes", m.boxId); if (!box) return null;
    const stop = async (error: string) => { await ctx.db.patch("ttMailMessages", id, { state: "failed", error }); return null; };
    if (box.status !== "on") return stop("This address is switched off"); if (await paused(ctx, m.byUserId ?? box.ownerId)) return stop("Your account may not send for now. Open your notifications to see why.");
    const to = everyone(m), out = to.filter((x) => !B.isOurs(x.address)).map((x) => x.address);
    if (out.length) {
      if (!B.hostReady()) return stop("The mail host is not connected");
      const h = await hostRow(ctx), sent = h.hour === hour() ? h.sent ?? 0 : 0;
      if (sent > 0 && sent + out.length > hourLimit()) { await ctx.db.patch("ttMailMessages", id, { sendAt: Date.now() + 10 * 60_000 }); return null; }
      await ctx.db.patch("ttMailHost", h._id, { hour: hour(), sent: sent + out.length });
    }
    const messageId = m.messageId ?? `<${id}.${Date.now().toString(36)}@${B.domain()}>`; await ctx.db.patch("ttMailMessages", id, { state: "sending", sendAt: Date.now(), messageId });
    const body = await ctx.db.query("ttMailBodies").withIndex("by_messageId", (q) => q.eq("messageId", id)).unique(), files = await ctx.db.query("ttMailFiles").withIndex("by_messageId", (q) => q.eq("messageId", id)).take(60);
    return { out, from: m.from, to: m.to, cc: m.cc ?? [], subject: m.subject, text: body?.text ?? "", html: body?.html ?? "", messageId, inReplyTo: m.inReplyTo, refs: m.refs, files: files.map((f) => ({ storageId: f.storageId, name: f.name, mime: f.mime })) };
  },
});
/** It went (or not). Chat Mail addresses get their copy here, without the internet. */
export const sent = internalMutation({
  args: { id: v.id("ttMailMessages"), error: v.optional(v.string()), again: v.optional(v.boolean()), refused: v.optional(v.array(v.string())) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const m = await ctx.db.get("ttMailMessages", a.id); if (!m || m.state !== "sending") return null; const box = (await ctx.db.get("ttMailBoxes", m.boxId))!, tries = (m.tries ?? 0) + 1;
    if (a.error) {
      if (a.again && tries < 4) { const at = Date.now() + [60_000, 5 * 60_000, 30 * 60_000][tries - 1]; await ctx.db.patch("ttMailMessages", a.id, { state: "waiting", tries, sendAt: at, error: a.error }); return null; }
      await ctx.db.patch("ttMailMessages", a.id, { state: "failed", tries, error: a.error }); await ctx.db.insert("ttNotices", { userId: m.byUserId ?? box.ownerId, title: "An email did not go", body: `“${m.subject || "(no subject)"}”: ${a.error}`.slice(0, 200), link: `/chat/mail/m/${m._id}` }); return null;
    }
    const body = await ctx.db.query("ttMailBodies").withIndex("by_messageId", (q) => q.eq("messageId", a.id)).unique(), files = (await ctx.db.query("ttMailFiles").withIndex("by_messageId", (q) => q.eq("messageId", a.id)).take(60)).map(({ storageId, name, mime, size, cid }) => ({ storageId, name, mime, size, cid })), owner = await ctx.db.get("ttUsers", box.ownerId);
    for (const x of everyone(m)) if (B.isOurs(x.address)) { const their = await ctx.db.query("ttMailBoxes").withIndex("by_address", (q) => q.eq("address", x.address)).first(); if (their?.status === "on") await B.arrive(ctx, their, { from: m.from, to: m.to, cc: m.cc, subject: m.subject, text: body?.text ?? "", html: body?.html, at: Date.now(), size: m.size, files, messageId: m.messageId, inReplyTo: m.inReplyTo, refs: m.refs, inside: true, verified: box.kind === "business" || !!owner?.verifiedAt }); }
    await ctx.db.patch("ttMailMessages", a.id, { folder: "sent", state: undefined, sendAt: undefined, at: Date.now(), error: a.refused?.length ? `Not delivered to ${a.refused.join(", ")}` : undefined, thread: m.inReplyTo ? m.thread : m.messageId ?? m.thread }); return null;
  },
});
/** Away answers and copies to Google. */
export const robot = internalMutation({
  args: { boxId: v.id("ttMailBoxes"), to: v.string(), subject: v.string(), text: v.string(), inReplyTo: v.optional(v.string()) }, returns: v.null(),
  handler: async (ctx, a) => {
    const box = await ctx.db.get("ttMailBoxes", a.boxId); if (box?.status !== "on") return null; const from = { name: box.name, address: box.address };
    if (B.isOurs(a.to)) { const their = await ctx.db.query("ttMailBoxes").withIndex("by_address", (q) => q.eq("address", a.to)).first(); if (their?.status === "on") await B.arrive(ctx, their, { from, to: [{ address: a.to }], subject: a.subject, text: a.text, at: Date.now(), size: a.text.length, inReplyTo: a.inReplyTo, inside: true, auto: true }); return null; }
    const h = await hostRow(ctx), n = h.hour === hour() ? h.sent ?? 0 : 0; if (n >= hourLimit() * 0.7) return null; // people's own mail goes first
    await ctx.db.patch("ttMailHost", h._id, { hour: hour(), sent: n + 1 }); await ctx.scheduler.runAfter(0, internal.jamii.mail.host.auto, { from, to: a.to, subject: a.subject, text: a.text, inReplyTo: a.inReplyTo }); return null;
  },
});
export const startRead = internalMutation({ args: {}, handler: async (ctx) => { const h = await hostRow(ctx); if ((h.busyUntil ?? 0) > Date.now()) return null; await ctx.db.patch("ttMailHost", h._id, { busyUntil: Date.now() + 4 * 60_000, readAt: Date.now() }); return { uid: h.uid ?? 0, validity: h.validity ?? "", stuck: h.stuck ?? 0, stuckTries: h.stuckTries ?? 0 }; } });
export const endRead = internalMutation({ args: { uid: v.optional(v.number()), validity: v.optional(v.string()), error: v.optional(v.string()), more: v.optional(v.boolean()), stuck: v.optional(v.number()) }, returns: v.null(), handler: async (ctx, a) => { const h = await hostRow(ctx); await ctx.db.patch("ttMailHost", h._id, { busyUntil: 0, error: a.error, stuck: a.stuck, stuckTries: a.stuck ? (h.stuck === a.stuck ? (h.stuckTries ?? 0) + 1 : 1) : undefined, ...(a.uid !== undefined ? { uid: a.uid, validity: a.validity } : {}) }); if (a.more) await ctx.scheduler.runAfter(0, internal.jamii.mail.host.fetchNew, {}); return null; } });
export const known = internalQuery({ args: { addresses: v.array(v.string()) }, returns: v.array(v.string()), handler: async (ctx, a) => { const out = []; for (const x of a.addresses.slice(0, 50)) if ((await ctx.db.query("ttMailBoxes").withIndex("by_address", (q) => q.eq("address", x)).first())?.status === "on") out.push(x); return out; } });
const whoV = v.object({ name: v.optional(v.string()), address: v.string() });
/** A mail from the internet, for one or more of our addresses. */
export const incoming = internalMutation({
  args: { boxes: v.array(v.string()), from: whoV, to: v.array(whoV), cc: v.array(whoV), replyTo: v.optional(v.string()), subject: v.string(), text: v.string(), html: v.optional(v.string()), htmlFile: v.optional(v.id("_storage")), at: v.number(), size: v.number(), messageId: v.optional(v.string()), inReplyTo: v.optional(v.string()), refs: v.optional(v.string()), spam: v.boolean(), auto: v.boolean(), doubt: v.optional(v.string()), unsubscribe: v.optional(v.string()),
    files: v.array(v.object({ storageId: v.id("_storage"), name: v.string(), mime: v.string(), size: v.number(), cid: v.optional(v.string()) })) },
  returns: v.number(),
  handler: async (ctx, { boxes, ...a }) => { let n = 0; for (const [i, x] of boxes.entries()) { const box = await ctx.db.query("ttMailBoxes").withIndex("by_address", (q) => q.eq("address", x)).first(); if (box?.status === "on" && (await B.arrive(ctx, box, { ...a, htmlFile: i ? undefined : a.htmlFile }))) n++; } return n; },
});
/** Every minute: wake snoozed mail, send what is due, look for new mail. */
export const tick = internalMutation({
  args: {}, returns: v.null(),
  handler: async (ctx) => {
    const now = Date.now();
    for (const m of await ctx.db.query("ttMailMessages").withIndex("by_snoozeUntil", (q) => q.gt("snoozeUntil", 0).lte("snoozeUntil", now)).take(50)) { await ctx.db.patch("ttMailMessages", m._id, { snoozeUntil: undefined, at: now, read: false }); const box = await ctx.db.get("ttMailBoxes", m.boxId); if (box) await ctx.db.insert("ttNotices", { userId: m.assigneeId ?? box.ownerId, title: `Back in your inbox: ${m.subject || "(no subject)"}`, body: m.snippet, link: `/chat/mail/m/${m._id}` }); }
    for (const m of await ctx.db.query("ttMailMessages").withIndex("by_state_and_sendAt", (q) => q.eq("state", "waiting").lte("sendAt", now)).take(30)) await ctx.scheduler.runAfter(0, internal.jamii.mail.host.send, { id: m._id });
    for (const m of await ctx.db.query("ttMailMessages").withIndex("by_state_and_sendAt", (q) => q.eq("state", "sending").lte("sendAt", now - 12 * 60_000)).take(10)) await ctx.db.patch("ttMailMessages", m._id, { state: "failed", error: "Sending stopped half-way. It may have gone, so ask before you send it again." });
    if (B.hostReady()) await ctx.scheduler.runAfter(0, internal.jamii.mail.host.fetchNew, {}); return null;
  },
});
/** Spam and the bin are emptied after 30 days. */
export const sweep = internalMutation({ args: {}, returns: v.null(), handler: async (ctx) => { const old = await ctx.db.query("ttMailMessages").withIndex("by_trashedAt", (q) => q.gt("trashedAt", 0).lt("trashedAt", Date.now() - 30 * 86_400_000)).take(100); for (const m of old) if (["trash", "spam"].includes(m.folder)) await B.erase(ctx, m); else await ctx.db.patch("ttMailMessages", m._id, { trashedAt: undefined }); if (old.length === 100) await ctx.scheduler.runAfter(1000, internal.jamii.mail.data.sweep, {}); return null; } });
/** A closed account: every email and known address in the box is erased, a part at a time. */
export const wipe = internalMutation({ args: { boxId: v.id("ttMailBoxes") }, returns: v.null(), handler: async (ctx, { boxId }) => { let n = 0; for (const folder of FOLDERS) if (n < 100) for (const m of await ctx.db.query("ttMailMessages").withIndex("by_boxId_and_folder_and_at", (q) => q.eq("boxId", boxId).eq("folder", folder)).take(100 - n)) { await B.erase(ctx, m); n++; } const c = await ctx.db.query("ttMailContacts").withIndex("by_boxId_and_address", (q) => q.eq("boxId", boxId)).take(200); for (const x of c) await ctx.db.delete("ttMailContacts", x._id); if (n >= 100 || c.length === 200) await ctx.scheduler.runAfter(500, internal.jamii.mail.data.wipe, { boxId }); return null; } });
