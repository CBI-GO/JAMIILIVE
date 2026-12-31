/**
 * The person's own contact list: what they chose from the phone, a contacts file, or typed. Only they see it, and nobody is told
 * who saved them. Two people who saved each other are "contacts" (their status, and calls when somebody takes calls from contacts only).
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { nameOf } from "../social/core";
import { readNumber, showNumber } from "../phone/rules";
import { ownerOf, ownerOfJamii } from "../phone/shop";
import { peopleCache } from "./data";

type Uid = Id<"ttUsers">;
export const MAX_CONTACTS = 2000, AT_ONCE = 100;

/** Did this person save the other one? */
export const saved = async (ctx: QueryCtx, owner: Uid, other: Uid) => !!(await ctx.db.query("ttChatContacts").withIndex("by_userId_and_otherId", (q) => q.eq("userId", owner).eq("otherId", other)).first());
/** Both saved each other. */
export const mutual = async (ctx: QueryCtx, a: Uid, b: Uid) => (await saved(ctx, a, b)) && (await saved(ctx, b, a));
const listOf = (ctx: QueryCtx, me: Uid) => ctx.db.query("ttChatContacts").withIndex("by_userId_and_number", (q) => q.eq("userId", me)).take(MAX_CONTACTS + 1);

/** A number now belongs to this account (it joined, or proved the SIM): everybody who saved the number finds the person. */
export async function claim(ctx: MutationCtx, number: string, userId: Uid | undefined) {
  for (const c of await ctx.db.query("ttChatContacts").withIndex("by_number", (q) => q.eq("number", number)).take(1000)) await ctx.db.patch("ttChatContacts", c._id, { otherId: c.userId === userId ? undefined : userId });
}
/** The account goes away: its list is erased, and it is no longer found in the lists of others (their own number stays). True when more is left. */
export async function forget(ctx: MutationCtx, userId: Uid) {
  for (const c of await ctx.db.query("ttChatContacts").withIndex("by_userId_and_number", (q) => q.eq("userId", userId)).take(MAX_CONTACTS + 1)) await ctx.db.delete("ttChatContacts", c._id);
  for (const c of await ctx.db.query("ttChatContacts").withIndex("by_otherId", (q) => q.eq("otherId", userId)).take(1000)) await ctx.db.patch("ttChatContacts", c._id, { otherId: undefined });
}

async function resolve(ctx: QueryCtx, input: string) {
  const ours = await ownerOfJamii(ctx, input); if (ours) return { number: ours.number, jamii: true, other: ours.user?._id };
  const d = readNumber(input); if (!d.ok) return null;
  return { number: d.number, jamii: false, other: (await ownerOf(ctx, d.number))?._id };
}
const EMAIL = z.string().trim().toLowerCase().max(200).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "That is not an email address");
const ITEM = z.object({ userId: z.string().min(5).max(64).optional(), name: z.string().trim().max(80).default(""), numbers: z.array(z.string().max(30)).max(6).default([]), email: z.string().max(200).optional() });
const mine = async (ctx: QueryCtx, id: string, me: Uid) => { const cid = ctx.db.normalizeId("ttChatContacts", id), c = cid ? await ctx.db.get("ttChatContacts", cid) : null; if (!c || c.userId !== me) throw fail(404, "Contact not found", "NOT_FOUND"); return c; };

export const handlers: Handlers = {
  /** One line for each person: numbers under the same name are together. */
  "GET /contacts": read("user", async (ctx, r) => {
    const who = peopleCache(ctx), rows = await listOf(ctx, r.userId), by = new Map<string, Doc<"ttChatContacts">[]>();
    for (const c of rows) { const k = c.name.toLowerCase(); by.set(k, [...(by.get(k) ?? []), c]); }
    const items = [];
    for (const list of by.values()) {
      const p = list.find((c) => c.otherId), user = p?.otherId ? await who(p.otherId) : null;
      items.push({ id: list[0]._id, name: list[0].name, email: list.find((c) => c.email)?.email ?? null, user: user && { id: user.id, name: user.name, photo: user.photo, verified: user.verified }, numbers: list.filter((c) => !c.number.startsWith("u:")).map((c) => ({ id: c._id, number: c.number, show: showNumber(c.number), jamii: !!c.jamii, on: !!c.otherId })) });
    }
    return { items: items.sort((a, b) => a.name.localeCompare(b.name)), max: MAX_CONTACTS };
  }),
  /** What the sheet of one contact needs, asked when it opens: their Chat mail address only when both saved each other. */
  "GET /contacts/:id": read("user", async (ctx, r) => {
    const c = await mine(ctx, r.params.id, r.userId); let mail = c.email ?? null;
    if (c.otherId && (await saved(ctx, c.otherId, r.userId))) mail = (await ctx.db.query("ttMailBoxes").withIndex("by_ownerId", (q) => q.eq("ownerId", c.otherId!)).take(20)).find((b) => b.kind === "person" && b.status === "on")?.address ?? mail;
    return { mail };
  }),
  "POST /contacts": write("user", async (ctx, r) => {
    const { items } = r.body(z.object({ items: z.array(ITEM).min(1).max(AT_ONCE) })); let have = (await listOf(ctx, r.userId)).length, added = 0, changed = 0, skipped = 0, found = 0; const last: { id: string }[] = [];
    if (items.reduce((n, i) => n + i.numbers.length, 0) > 200) throw fail(400, "Send fewer contacts at a time", "TOO_MANY");
    for (const it of items) for (const raw of new Set([...it.numbers, ...(it.userId ? [`u:${it.userId}`] : [])])) {
      // somebody met in Ji Chat whose number the person does not know: saved without it, and it is not shown
      const uid = raw.startsWith("u:") ? ctx.db.normalizeId("ttUsers", raw.slice(2)) : null, u = uid && (await ctx.db.get("ttUsers", uid)), x = raw.startsWith("u:") ? (u?.status === "active" ? { number: `u:${u._id}`, jamii: false, other: u._id } : null) : await resolve(ctx, raw); if (!x || x.other === r.userId) { skipped++; continue; }
      const email = it.email && EMAIL.safeParse(it.email).success ? it.email.trim().toLowerCase() : undefined, name = it.name || (u ? nameOf(u) : showNumber(x.number)), old = await ctx.db.query("ttChatContacts").withIndex("by_userId_and_number", (q) => q.eq("userId", r.userId).eq("number", x.number)).unique();
      if (x.other) found++;
      if (old) { await ctx.db.patch("ttChatContacts", old._id, { name, otherId: x.other, ...(email ? { email } : {}) }); changed++; last.push({ id: old._id }); continue; }
      if (have >= MAX_CONTACTS) throw fail(400, `You can keep ${MAX_CONTACTS.toLocaleString("en-KE")} numbers here`, "FULL");
      last.push({ id: await ctx.db.insert("ttChatContacts", { userId: r.userId, number: x.number, name, otherId: x.other, email, jamii: x.jamii || undefined }) }); have++; added++;
    }
    if (!last.length && items.length === 1) throw fail(400, "Check the phone number", "BAD_NUMBER");
    return created({ added, changed, skipped, found, id: last[0]?.id ?? null });
  }),
  "PUT /contacts/:id": write("user", async (ctx, r) => {
    const c = await mine(ctx, r.params.id, r.userId), b = r.body(z.object({ name: z.string().trim().min(1, "Write a name").max(80), email: z.union([EMAIL, z.literal("")]).optional() }));
    for (const x of (await listOf(ctx, r.userId)).filter((y) => y.name.toLowerCase() === c.name.toLowerCase())) await ctx.db.patch("ttChatContacts", x._id, { name: b.name, ...(b.email !== undefined ? { email: b.email || undefined } : {}) });
    return { ok: true };
  }),
  "DELETE /contacts/:id": write("user", async (ctx, r) => { const c = await mine(ctx, r.params.id, r.userId); for (const x of (await listOf(ctx, r.userId)).filter((y) => y.name.toLowerCase() === c.name.toLowerCase())) await ctx.db.delete("ttChatContacts", x._id); return { ok: true }; }),
  "DELETE /contacts": write("user", async (ctx, r) => { const all = await listOf(ctx, r.userId); for (const c of all) await ctx.db.delete("ttChatContacts", c._id); return { removed: all.length }; }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });
