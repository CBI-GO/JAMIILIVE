"use node";
/**
 * The post office: Chat Mail's one mailbox at the mail host (HostAfrica).
 *   out: SMTP, each mail from the person's own address   ·   in: IMAP. Everything for the domain lands in that one mailbox;
 *   we put it in the right Chat Mail box, and then remove it from the host. Mail for a name that does not exist stays at the host.
 */
import * as nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import PostalMime, { type Address } from "postal-mime";
import { v } from "convex/values";
import type { ActionCtx } from "../../_generated/server";
import { env, internalAction } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { domain, hostReady, isOurs, toText, type FileIn, type Who } from "./box";

const D = internal.jamii.mail.data, near = () => /^(localhost|127\.0\.0\.1)$/.test(env.MAIL_HOST ?? "");
const post = () => { const port = Number(env.MAIL_SMTP_PORT) || 465; return nodemailer.createTransport({ host: env.MAIL_HOST, port, secure: port === 465, requireTLS: port !== 465 && !near(), ignoreTLS: near(), auth: { user: env.MAIL_USER, pass: env.MAIL_PASSWORD }, connectionTimeout: 20_000, socketTimeout: 120_000 }); };
const box = () => { const port = Number(env.MAIL_IMAP_PORT) || 993; return new ImapFlow({ host: env.MAIL_HOST!, port, secure: port === 993, doSTARTTLS: port !== 993 && !near() ? true : undefined, auth: { user: env.MAIL_USER!, pass: env.MAIL_PASSWORD }, logger: false, socketTimeout: 60_000 }); };
const full = (w: Who) => (w.name ? { name: w.name, address: w.address } : w.address);
/** What went wrong, in words a person can use. Never the password or the host's own name. */
function plain(e: unknown) {
  const x = e as { code?: string; responseCode?: number; response?: string; authenticationFailed?: boolean; message?: string };
  if (x.code === "EAUTH" || x.authenticationFailed) return { again: true, error: "The mail host refused Jamii's password" };
  if (x.code === "EENVELOPE" || (x.responseCode ?? 0) >= 500) return { again: false, error: /user|mailbox|recipient|no such|unknown/i.test(x.response ?? "") ? "The other side says this address does not exist" : `The other side refused it (${(x.response ?? "").replace(/\s+/g, " ").slice(0, 140) || x.responseCode})` };
  return { again: true, error: "The mail host did not answer" };
}

export const send = internalAction({
  args: { id: v.id("ttMailMessages") }, returns: v.null(),
  handler: async (ctx, { id }) => {
    const m = await ctx.runMutation(D.claim, { id }); if (!m) return null; let refused: string[] = [];
    if (m.out.length) try {
      const attachments = []; for (const f of m.files) { const b = await ctx.storage.get(f.storageId); if (!b) throw Object.assign(new Error("file"), { responseCode: 550, response: `the file ${f.name} is gone` }); attachments.push({ filename: f.name, contentType: f.mime, content: Buffer.from(await b.arrayBuffer()) }); }
      const r = await post().sendMail({ from: full(m.from), to: m.to.map(full), cc: m.cc.map(full), envelope: { from: m.from.address, to: m.out }, subject: m.subject, text: m.text, html: m.html ? `<div dir="auto" style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5">${m.html}</div>` : undefined, messageId: m.messageId, inReplyTo: m.inReplyTo, references: m.refs, attachments });
      refused = (r.rejected ?? []).map((x: string | { address: string }) => (typeof x === "string" ? x : x.address));
    } catch (e) { console.warn("chat mail send", (e as { code?: string }).code); await ctx.runMutation(D.sent, { id, ...plain(e) }); return null; }
    await ctx.runMutation(D.sent, { id, refused }); return null;
  },
});
export const auto = internalAction({
  args: { from: v.object({ name: v.optional(v.string()), address: v.string() }), to: v.string(), subject: v.string(), text: v.string(), inReplyTo: v.optional(v.string()) }, returns: v.null(),
  handler: async (_ctx, a) => { try { await post().sendMail({ from: full(a.from), to: a.to, envelope: { from: a.from.address, to: [a.to] }, subject: a.subject, text: a.text, inReplyTo: a.inReplyTo, references: a.inReplyTo, headers: { "Auto-Submitted": "auto-replied", Precedence: "bulk" } }); } catch (e) { console.warn("chat mail auto", (e as { code?: string }).code); } return null; },
});

const flat = (l?: Address[] | Address): Who[] => (Array.isArray(l) ? l : l ? [l] : []).flatMap((a) => (a.group ? a.group : a.address ? [a] : [])).filter((a) => a.address).map((a) => ({ address: a.address!.toLowerCase().slice(0, 250), ...(a.name ? { name: a.name.replace(/[\r\n]/g, " ").slice(0, 120) } : {}) })).slice(0, 200);
/** Read one raw mail. Returns false when it is for nobody here. */
async function takeIn(ctx: ActionCtx, raw: Uint8Array): Promise<boolean> {
  const p = await PostalMime.parse(raw), head = (k: string) => p.headers.filter((h) => h.key === k).map((h) => h.value), to = flat(p.to), cc = flat(p.cc);
  const real = ["envelope-to", "delivered-to", "x-original-to", "x-envelope-to"].flatMap(head).join(",").toLowerCase().match(/[^\s<>,;]+@[^\s<>,;]+/g) ?? [], own = (env.MAIL_USER ?? "").toLowerCase();
  let at = [...new Set(real)].filter((x) => isOurs(x) && x !== own); if (!at.length) at = [...new Set([...to, ...cc, ...flat(p.bcc)].map((x) => x.address))].filter(isOurs);
  const boxes = await ctx.runQuery(D.known, { addresses: at }); if (!boxes.length) return false;
  const from = flat(p.from)[0] ?? { address: "unknown@unknown.invalid" }, auth = head("authentication-results").join(" ").toLowerCase(), files: FileIn[] = [];
  for (const a of p.attachments.slice(0, 50)) { const mime = a.mimeType || "application/octet-stream", bytes = typeof a.content === "string" ? new TextEncoder().encode(a.content) : new Uint8Array(a.content); files.push({ storageId: await ctx.storage.store(new Blob([bytes], { type: /html|svg|xml|javascript/i.test(mime) ? "application/octet-stream" : mime })), name: (a.filename || (a.contentId ? "picture" : "file")).slice(0, 200), mime, size: bytes.byteLength, ...(a.contentId && a.disposition !== "attachment" ? { cid: a.contentId.replace(/[<>]/g, "") } : {}) }); }
  const html = p.html, big = !!html && new TextEncoder().encode(html).length > 250_000, htmlFile: Id<"_storage"> | undefined = big ? await ctx.storage.store(new Blob([html], { type: "text/plain" })) : undefined;
  // somebody outside who says he writes from our own domain is lying: our own mail never comes this way
  const liar = isOurs(from.address), dmarc = /dmarc=fail/.test(auth), spf = /spf=(soft)?fail/.test(auth) && !/dkim=pass/.test(auth);
  const spam = liar || dmarc || head("x-spam-flag").some((x) => /yes/i.test(x)) || head("x-spam-status").some((x) => /^yes/i.test(x)) || /^\s*\*{3,}spam\*{3,}/i.test(p.subject ?? ""), link = head("list-unsubscribe").join(" ").match(/https:\/\/[^\s<>]+/)?.[0];
  const sentAt = Date.parse(p.date ?? ""), at2 = Number.isFinite(sentAt) && sentAt < Date.now() + 60_000 && sentAt > Date.now() - 30 * 86_400_000 ? sentAt : Date.now();
  await ctx.runMutation(D.incoming, { boxes, from, to, cc, replyTo: flat(p.replyTo)[0]?.address, subject: (p.subject ?? "").replace(/[\r\n]+/g, " ").slice(0, 500), text: (p.text?.trim() || toText(html ?? "")).slice(0, 200_000), html: big ? undefined : html, htmlFile, at: at2, size: raw.byteLength, messageId: p.messageId?.slice(0, 500), inReplyTo: p.inReplyTo?.trim().split(/\s+/)[0]?.slice(0, 500), refs: p.references?.replace(/\s+/g, " ").slice(-3000), spam, auto: head("auto-submitted").some((x) => !/^no\b/i.test(x)) || head("precedence").some((x) => /bulk|junk|list|auto/i.test(x)),
    doubt: liar ? `It says it is from @${domain()}, but it did not come from Chat Mail` : dmarc || spf ? "The sender could not be checked. It may be somebody else." : undefined, unsubscribe: link, files });
  return true;
}

export const fetchNew = internalAction({
  args: {}, returns: v.null(),
  handler: async (ctx) => {
    if (!hostReady()) return null; const s = await ctx.runMutation(D.startRead, {}); if (!s) return null;
    const c = box(), until = Date.now() + 3 * 60_000; let uid = s.uid, validity = s.validity, more = false, stuck: number | undefined; c.on("error", () => { /* told below */ });
    try {
      await c.connect(); const lock = await c.getMailboxLock("INBOX");
      try {
        const now = String(c.mailbox && c.mailbox.uidValidity); if (now !== validity) { uid = 0; validity = now; }
        const list = ((await c.search({ uid: `${uid + 1}:*` }, { uid: true })) || []).filter((x) => x > uid).sort((a, b) => a - b);
        for (const id of list) {
          if (Date.now() > until) { more = true; break; }
          const m = await c.fetchOne(String(id), { source: true }, { uid: true });
          let kept = false; if (m && m.source) try { kept = await takeIn(ctx, new Uint8Array(m.source)); } catch (e) {
            console.error("chat mail: a mail could not be saved", id, e instanceof Error ? e.message : "");
            if (s.stuck !== id || s.stuckTries < 5) { stuck = id; break; } // try it again next minute; after five times go on, and it stays at the host
          }
          if (kept) await c.messageDelete(String(id), { uid: true }); uid = id;
        }
      } finally { lock.release(); }
      await c.logout(); await ctx.runMutation(D.endRead, { uid, validity, more, stuck });
    } catch (e) { c.close(); await ctx.runMutation(D.endRead, { uid, validity, error: (e as { authenticationFailed?: boolean }).authenticationFailed ? "The mail host refused the password (MAIL_USER, MAIL_PASSWORD)" : "The mail host did not answer (MAIL_HOST)" }); }
    return null;
  },
});
/** The owner's Test button. */
export const test = internalAction({
  args: {}, returns: v.object({ out: v.string(), in: v.string() }),
  handler: async () => {
    if (!hostReady()) return { out: "Save MAIL_HOST, MAIL_USER and MAIL_PASSWORD in Convex first", in: "" }; let out = "ok", inn = "ok"; const say = (e: unknown) => ((e as { code?: string }).code === "EAUTH" || (e as { authenticationFailed?: boolean }).authenticationFailed ? "The host refused the address or password" : `No answer from the host (${(e as { code?: string }).code ?? "no code"})`);
    try { await post().verify(); } catch (e) { out = say(e); }
    const c = box(); c.on("error", () => { /* told below */ }); try { await c.connect(); await c.logout(); } catch (e) { inn = say(e); c.close(); }
    return { out, in: inn };
  },
});
