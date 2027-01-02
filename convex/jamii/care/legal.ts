/**
 * Who runs Jamii (/company), and requests about rights and the law (/legal/ask): my data, copyright, refunds, accessibility.
 * Anybody may write, also without an account. The days are the ones Jamii promises in its privacy notice and terms.
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { v } from "convex/values";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { ownerIds } from "../accounts";
import { demoOn } from "../book/data";
import { isSimulated } from "../core/olefi";
import { fail } from "../kit";
import { randomCode } from "../lib";
import * as S from "../social/core";

const DAY = 864e5;
/** kind: [what it is, days to answer]. Copyright is two days because the law counts in hours. */
export const KINDS = {
  see: ["See or get a copy of my data", 7], fix: ["Correct my data", 14], erase: ["Delete my data", 14], stop: ["Stop using my data", 14],
  copyright: ["Copyright: my work is used without permission", 2], money: ["A refund or a payment", 14], access: ["I cannot use a page", 14], other: ["Another legal question", 14],
} as const;
type Kind = keyof typeof KINDS;
const kindV = z.enum(Object.keys(KINDS) as [Kind, ...Kind[]]);
const line = (max: number) => z.string().trim().max(max).optional();
/** KEEP: how long a call record and an answered request stay. The privacy notice says the same. */
export const KEEP = 730 * DAY;

export const handlers: Handlers = {
  "GET /legal/company": read("public", async (ctx) => {
    const c = await ctx.db.query("ttLegalCompany").first();
    return {
      name: c?.name ?? null, reg_no: c?.regNo ?? null, address: c?.address ?? null, email: c?.email ?? null, phone: c?.phone ?? null, data_person: c?.dataPerson ?? null, data_email: c?.dataEmail ?? null,
      odpc_no: c?.odpcNo ?? null, tax_pin: c?.taxPin ?? null, licences: c?.licences ?? null, at: c?.at ?? null, test_money: isSimulated(), demo: await demoOn(ctx),
    };
  }),
  "PUT /legal/company": write("admin", async (ctx, r) => {
    const mail = z.union([z.literal(""), z.string().trim().email("Write a correct email").max(120)]).optional();
    const b = r.body(z.object({ name: line(120), regNo: line(60), address: line(300), email: mail, phone: line(40), dataPerson: line(120), dataEmail: mail, odpcNo: line(60), taxPin: line(40), licences: line(600) }));
    const row = { ...Object.fromEntries(Object.entries(b).map(([k, x]) => [k, x || undefined])), at: Date.now(), byId: r.userId }, old = await ctx.db.query("ttLegalCompany").first();
    if (old) await ctx.db.patch("ttLegalCompany", old._id, row); else await ctx.db.insert("ttLegalCompany", row);
    return { ok: true };
  }),
  "POST /legal/ask": write("guest", async (ctx, r) => {
    const b = r.body(z.object({
      kind: kindV, name: z.string().trim().min(3, "Write your full name").max(120), contact: z.string().trim().min(6, "Write your email or phone number").max(120), phone: line(40), address: line(300),
      link: line(1000), work: line(1000), text: z.string().trim().min(10, "Write a few more words").max(4000), signed: line(120), sure: z.boolean().optional(),
    }));
    if (b.kind === "copyright") {
      if (!b.phone || !b.address || !b.link || !b.work) throw fail(400, "For copyright we need your phone, your address, the link, and what your own work is", "VALIDATION");
      if (!b.sure || !b.signed) throw fail(400, "Tick that it is true, and sign with your name", "VALIDATION");
    }
    const contact = b.contact.toLowerCase(), now = Date.now();
    if ((await ctx.db.query("ttLegalAsks").withIndex("by_contact", (q) => q.eq("contact", contact).gt("_creationTime", now - DAY)).take(5)).length >= 5) throw fail(429, "You wrote 5 times today. We have them all. Write again tomorrow.", "TOO_MANY");
    if ((await ctx.db.query("ttLegalAsks").order("desc").take(60)).filter((x) => x._creationTime > now - 36e5).length >= 60) throw fail(429, "Many people are writing now. Try again in an hour.", "TOO_MANY");
    const ref = `JL${randomCode(7)}`, [what, days] = KINDS[b.kind], dueAt = now + days * DAY;
    await ctx.db.insert("ttLegalAsks", { ref, kind: b.kind, name: b.name, contact, phone: b.phone || undefined, address: b.address || undefined, link: b.link || undefined, work: b.work || undefined, text: b.text, signed: b.signed || undefined, userId: r.me, dueAt, status: "open" });
    await S.notify(ctx, await ownerIds(ctx), `Legal request: ${what}`, `Answer within ${days} days. ${ref}`, "/admin/legal");
    return created({ ok: true, ref, days });
  }),
  "GET /legal/asks": read("admin", async (ctx, r) => {
    const { status } = r.query(z.object({ status: z.enum(["open", "done"]).catch("open") }));
    return { items: (await ctx.db.query("ttLegalAsks").withIndex("by_status_and_dueAt", (q) => q.eq("status", status)).order(status === "open" ? "asc" : "desc").take(100)).map((x) => ({
      id: x._id, ref: x.ref, kind: x.kind, what: KINDS[x.kind as Kind]?.[0] ?? x.kind, name: x.name, contact: x.contact, phone: x.phone ?? null, address: x.address ?? null, link: x.link ?? null, work: x.work ?? null, text: x.text, signed: x.signed ?? null,
      user: x.userId ?? null, at: x._creationTime, due_at: x.dueAt, late: x.status === "open" && x.dueAt < Date.now(), note: x.note ?? null, done_at: x.doneAt ?? null,
    })) };
  }),
  "POST /legal/asks/:id": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ done: z.boolean(), note: line(1000) })), id = ctx.db.normalizeId("ttLegalAsks", r.params.id), x = id && (await ctx.db.get("ttLegalAsks", id)); if (!x) throw fail(404, "Not found", "NOT_FOUND");
    if (b.done && !b.note) throw fail(400, "Write what you answered. It is your proof.", "VALIDATION");
    await ctx.db.patch("ttLegalAsks", x._id, { status: b.done ? "done" : "open", note: b.note || x.note, doneAt: b.done ? Date.now() : undefined }); return { ok: true };
  }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** Every day: call records and answered requests older than two years go. */
export const sweep = internalMutation({ args: {}, returns: v.null(), handler: async (ctx) => {
  const old = Date.now() - KEEP; let n = 0;
  for (const c of await ctx.db.query("ttChatCalls").withIndex("by_creation_time", (q) => q.lt("_creationTime", old)).take(200)) {
    for (const s of await ctx.db.query("ttChatCallSeen").withIndex("by_callId_and_userId", (q) => q.eq("callId", c._id)).take(50)) await ctx.db.delete("ttChatCallSeen", s._id);
    await ctx.db.delete("ttChatCalls", c._id); n++;
  }
  for (const x of await ctx.db.query("ttLegalAsks").withIndex("by_creation_time", (q) => q.lt("_creationTime", old)).take(200)) if (x.status === "done" && (x.doneAt ?? 0) < old) { await ctx.db.delete("ttLegalAsks", x._id); n++; }
  if (n >= 200) await ctx.scheduler.runAfter(1000, internal.jamii.care.legal.sweep, {});
  return null;
} });
