/** Shared by posts, profiles, events and Live: names, follows, comments, chats, blocks and what each person likes. */
import { z } from "zod";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, jsonOr } from "../kit";
import { nowIso } from "../lib";
import { iso } from "../bills/engine";
import { notify } from "../market/engine";
import { tally } from "./stats";

export type Uid = Id<"ttUsers">;
/** Missing for visitors who are not signed in: they follow, like and have learned nothing. */
export type Me = Uid | undefined;
export const OK = { ok: true }, ID = z.string().min(5).max(64), txt = (n: number) => z.string().trim().max(n).optional(), ON = z.object({ on: z.boolean().default(true) });
/** Photos and videos must be uploaded in the app, so nobody can hide a tracking link in a post. */
export const MEDIA = z.string().max(2000).refine((u) => { try { const x = new URL(u); return x.protocol === "https:" && /\.convex\.(cloud|site)$/.test(x.hostname); } catch { return false; } }, "Upload the photo or video in the app");
export const mediaList = (n: number) => z.array(z.object({ type: z.enum(["image", "video"]), url: MEDIA })).max(n).default([]);
export const BEFORE = z.object({ before: z.string().datetime({ offset: true }).optional() });
export const nameOf = (u: Doc<"ttUsers"> | null | undefined) => u?.verifiedName ?? u?.name ?? "Jamii user";
export const profileOf = (ctx: QueryCtx, u: Uid) => ctx.db.query("ttSocialProfiles").withIndex("by_userId", (q) => q.eq("userId", u)).first();
/** Remembers people while one list is built, so nobody is looked up twice. */
export function people(ctx: QueryCtx) {
  const seen = new Map<string, Promise<{ id: Uid; name: string; verified: boolean; example: boolean; photo: string | null; headline: string | null; username: string | null; location: string | null }>>();
  return (id: Uid) => { const old = seen.get(id); if (old) return old; const p = (async () => { const u = await ctx.db.get("ttUsers", id), x = await profileOf(ctx, id); return { id, name: nameOf(u), verified: !!u?.verifiedAt, example: !!u?.isDemo, photo: x?.photoUrl ?? null, headline: x?.headline ?? null, username: u?.username ?? null, location: x?.location ?? null }; })(); seen.set(id, p); return p; };
}
export const personOf = async (ctx: QueryCtx, id: string) => { const uid = ctx.db.normalizeId("ttUsers", id), u = uid ? await ctx.db.get("ttUsers", uid) : null; if (!u || u.status !== "active") throw fail(404, "Person not found", "NOT_FOUND"); return u; };

/** A paused account can pay, chat and read, but cannot publish anything (reports: convex/jamii/care). */
export const paused = async (ctx: QueryCtx, u: Uid) => (await ctx.db.query("ttSocialFlags").withIndex("by_userId_and_kind", (q) => q.eq("userId", u).eq("kind", "restrict")).order("desc").take(20)).some((f) => f.status === "on" && (f.data ?? "") > nowIso());
export async function mayPublish(ctx: QueryCtx, u: Uid) { if (await paused(ctx, u)) throw fail(403, "You cannot post for now. Open your notifications to see why and until when.", "RESTRICTED"); }

// ---------------- blocks ----------------
export const blocks = (ctx: QueryCtx, me: Uid, other: Uid) => ctx.db.query("ttSocialBlocks").withIndex("by_userId_and_otherId", (q) => q.eq("userId", me).eq("otherId", other)).first();
export const blockedSet = async (ctx: QueryCtx, me: Me) => new Set(!me ? [] : (await ctx.db.query("ttSocialBlocks").withIndex("by_userId_and_otherId", (q) => q.eq("userId", me)).take(500)).map((b) => b.otherId as string));
export async function notBlocked(ctx: QueryCtx, a: Uid, b: Uid) { if ((await blocks(ctx, a, b)) || (await blocks(ctx, b, a))) throw fail(400, "You cannot contact this person", "BLOCKED"); }

// ---------------- counters, follows, likes ----------------
const ZERO = { followers: 0, endorsements: 0, comments: 0, shares: 0, likes: 0 };
export const counts = async (ctx: QueryCtx, target: string) => (await ctx.db.query("ttSocialCounts").withIndex("by_target", (q) => q.eq("target", target)).first()) ?? { ...ZERO, target };
const STAT = { followers: "follows", endorsements: "endorse", shares: "shares", likes: "likes" } as const;
/** Change a counter. `who`: the person who did it (the Leaders page does not count your own things for you). */
export async function bump(ctx: MutationCtx, target: string, k: keyof typeof ZERO, by: number, who?: Uid) {
  const c = await ctx.db.query("ttSocialCounts").withIndex("by_target", (q) => q.eq("target", target)).first(), n = Math.max(0, (c?.[k] ?? 0) + by);
  if (c) await ctx.db.patch("ttSocialCounts", c._id, { [k]: n }); else await ctx.db.insert("ttSocialCounts", { target, ...ZERO, [k]: n });
  if (k !== "comments") await tally(ctx, target, STAT[k], by, who);
  // products and businesses keep their endorsement count on themselves, so every card can show it
  if (k === "endorsements") { const [kind, id] = target.split(":"); const it = kind === "item" ? ctx.db.normalizeId("ttMarketItems", id) : null, sh = kind === "shop" ? ctx.db.normalizeId("ttMarketShops", id) : null; if (it) await ctx.db.patch("ttMarketItems", it, { endorsements: n }); if (sh) await ctx.db.patch("ttMarketShops", sh, { endorsements: n }); }
  return n;
}
export const following = (ctx: QueryCtx, me: Me, target: string) => !me ? Promise.resolve(null) : ctx.db.query("ttSocialFollows").withIndex("by_target_and_userId", (q) => q.eq("target", target).eq("userId", me)).first();
export async function follow(ctx: MutationCtx, me: Uid, target: string, on: boolean) {
  const old = await following(ctx, me, target);
  if (on && !old) { await ctx.db.insert("ttSocialFollows", { userId: me, target }); return { fresh: true, n: await bump(ctx, target, "followers", 1, me) }; }
  if (!on && old) { await ctx.db.delete("ttSocialFollows", old._id); return { fresh: false, n: await bump(ctx, target, "followers", -1, me) }; }
  return { fresh: false, n: (await counts(ctx, target)).followers };
}
export const followsOf = async (ctx: QueryCtx, me: Me) => new Set(!me ? [] : (await ctx.db.query("ttSocialFollows").withIndex("by_userId", (q) => q.eq("userId", me)).order("desc").take(1000)).map((f) => f.target));
export const fans = async (ctx: QueryCtx, target: string) => (await ctx.db.query("ttSocialFollows").withIndex("by_target_and_userId", (q) => q.eq("target", target)).take(500)).map((f) => f.userId);
export const liked = (ctx: QueryCtx, me: Me, target: string) => !me ? Promise.resolve(null) : ctx.db.query("ttSocialLikes").withIndex("by_target_and_userId", (q) => q.eq("target", target).eq("userId", me)).first();
/** Like or take it back. Returns +1 or -1 for the thing's own counter. */
export async function toggleLike(ctx: MutationCtx, me: Uid, target: string) { const old = await liked(ctx, me, target); if (old) await ctx.db.delete("ttSocialLikes", old._id); else await ctx.db.insert("ttSocialLikes", { target, userId: me }); await tally(ctx, target, "likes", old ? -1 : 1, me); return old ? -1 : 1; }

// ---------------- comments ----------------
export async function comments(ctx: QueryCtx, target: string, n: number, before?: string, after?: string) {
  const who = people(ctx), out = [];
  for (const c of await ctx.db.query("ttSocialComments").withIndex("by_target_and_hidden", (q) => { const x = q.eq("target", target).eq("hidden", false); return after ? x.gt("_creationTime", Date.parse(after) + 1) : before ? x.lt("_creationTime", Date.parse(before)) : x; }).order("desc").take(n)) { const p = await who(c.userId); out.push({ id: c._id, likes: c.likes ?? 0, pinned: !!c.pinned, body: c.body, created_at: iso(c), parent_id: c.parentId ?? null, user_id: c.userId, by_user_id: c.userId, name: p.name, user_name: p.name, by_name: p.name, verified: p.verified, user_verified: p.verified, by_verified: p.verified, photo: p.photo }); }
  return out; // newest first
}
export async function comment(ctx: MutationCtx, u: Doc<"ttUsers">, target: string, body: string, parentId?: string) {
  await mayPublish(ctx, u._id);
  if ((await ctx.db.query("ttSocialComments").withIndex("by_userId", (q) => q.eq("userId", u._id).gt("_creationTime", Date.now() - 20_000)).take(6)).length >= 5) throw fail(400, "Slow down a little", "TOO_FAST");
  const c = (await ctx.db.get("ttSocialComments", await ctx.db.insert("ttSocialComments", { target, userId: u._id, body, parentId, hidden: false })))!;
  return { id: c._id, body, created_at: iso(c), parent_id: parentId ?? null, user_id: u._id, name: nameOf(u), verified: !!u.verifiedAt };
}
export const commentBy = async (ctx: QueryCtx, id: string) => { const cid = ctx.db.normalizeId("ttSocialComments", id), c = cid ? await ctx.db.get("ttSocialComments", cid) : null; if (!c || c.hidden) throw fail(404, "That comment is gone", "NOT_FOUND"); return c; };

// ---------------- who may see a post (used by every list and every page) ----------------
export type Eyes = { me: Me; fol: Set<string>; groups: Set<string>; bad: Set<string> };
/** What this person follows, the groups they are in and whom they blocked. */
export async function eyes(ctx: QueryCtx, me: Me): Promise<Eyes> {
  return { me, fol: await followsOf(ctx, me), bad: await blockedSet(ctx, me), groups: new Set(!me ? [] : (await ctx.db.query("ttSocialGroupMembers").withIndex("by_userId", (q) => q.eq("userId", me)).take(500)).filter((m) => m.status === "in").map((m) => m.groupId as string)) };
}
export function maySee(p: Doc<"ttSocialPosts">, v: Eyes) {
  if (p.hidden) return false; if (v.me && p.userId === v.me) return true; if (v.bad.has(p.userId)) return false;
  if (p.closed) return !!p.groupId && v.groups.has(p.groupId);
  if (p.audience === "followers") return v.fol.has(`u:${p.userId}`);
  return !!v.me || !!p.shopId || !!p.eventId || !!p.channelId || p.audience === "public";
}
/** Everybody on Jamii may see it, so it may be shared again or become an advert. */
export const isOpen = (p: Doc<"ttSocialPosts">) => !p.closed && p.audience !== "followers";
export const tagsIn = (t?: string) => [...new Set([...(t ?? "").matchAll(/#([\p{L}\p{N}_]{2,40})/gu)].map((m) => m[1].toLowerCase()))].slice(0, 10);

// ---------------- chats ----------------
export async function chatWith(ctx: MutationCtx, a: Uid, b: Uid, eventId?: Id<"ttEventsEvents">, kind = "direct") {
  if (a === b) throw fail(400, "You cannot message yourself", "BAD_REQUEST");
  await notBlocked(ctx, a, b);
  if ((await ctx.db.get("ttUsers", b))?.isDemo) throw fail(400, "This is an example person. They cannot answer.", "DEMO");
  const pair = [a, b].sort().join(":") + (kind === "sponsor" && eventId ? `:${eventId}` : ""), old = await ctx.db.query("ttSocialChats").withIndex("by_pair", (q) => q.eq("pair", pair)).first();
  if (old) { if (eventId && !old.eventId) await ctx.db.patch("ttSocialChats", old._id, { eventId }); return old._id; }
  const id = await ctx.db.insert("ttSocialChats", { pair, kind, eventId }), lastAt = nowIso();
  await ctx.db.insert("ttSocialMembers", { chatId: id, userId: a, otherId: b, unread: 0, lastAt }); await ctx.db.insert("ttSocialMembers", { chatId: id, userId: b, otherId: a, unread: 0, lastAt });
  return id;
}
export async function say(ctx: MutationCtx, chatId: Id<"ttSocialChats">, from: Uid, body: string, media: Array<{ type: string; url: string }> = []) {
  const m = (await ctx.db.get("ttSocialMessages", await ctx.db.insert("ttSocialMessages", { chatId, userId: from, body: body || undefined, media })))!, lastAt = nowIso();
  await ctx.db.patch("ttSocialChats", chatId, { lastBody: (body || "📷").slice(0, 200) });
  for (const x of await ctx.db.query("ttSocialMembers").withIndex("by_chatId_and_userId", (q) => q.eq("chatId", chatId)).take(5)) await ctx.db.patch("ttSocialMembers", x._id, { lastAt, unread: x.userId === from ? 0 : x.unread + 1 });
  return { id: m._id, user_id: from, body: body || null, media, created_at: iso(m) };
}

// ---------------- what each person likes (stays private; fades by half every 30 days) ----------------
const WEIGHT: Record<string, number> = { pick: 8, drop: -40, follow: 6, unfollow: -6, ticket: 5, buy: 5, endorse: 3, save: 3, like: 2, comment: 2, watch: 1.2, open: 0.6, search: 0.4, stay: 0.5, skip: -0.2, hide: -5 };
const ALIAS: Record<string, string> = { church: "faith", gospel: "faith", party: "music", community: "lifestyle", food: "lifestyle", fashion: "lifestyle", beauty: "lifestyle", health: "lifestyle", art: "lifestyle", home: "lifestyle", phones: "tech", professionals: "business", jobs: "business", houses: "property", land: "property", auto: "vehicles", electronics: "tech", professional: "business", shop: "business", services: "business", farm: "business", real_estate: "property" };
export const cat = (c?: string | null) => { const k = (c ?? "").toLowerCase().trim(); return k ? (ALIAS[k] ?? k) : null; };
type Taste = Record<string, number>;
const fade = (d: { t: Taste; at: number }) => { const f = 0.5 ** ((Date.now() - d.at) / (30 * 864e5)); return Object.fromEntries(Object.entries(d.t).map(([k, n]) => [k, n * f]).filter(([, n]) => (n as number) > 0.05)) as Taste; };
/** Religion and health are never learned from what a person looks at, only from what they chose themselves (or asked not to see). */
const PRIVATE = /^(cat|wire):(faith|religion|gospel|church|health)/;
/** Rows from before that rule (no v) lose those subjects. */
const stored = (data: string): { t: Taste; at: number } => { const d = jsonOr(data, { t: {}, at: Date.now() }) as { v?: number; t: Taste; at: number }; return d.v ? d : { at: d.at, t: Object.fromEntries(Object.entries(d.t).filter(([k]) => !PRIVATE.test(k))) }; };
const tasteRow = (ctx: QueryCtx, u: Me) => !u ? Promise.resolve(null) : ctx.db.query("ttSocialInterests").withIndex("by_userId", (q) => q.eq("userId", u)).first();
export async function taste(ctx: QueryCtx, u: Me): Promise<Taste> { const r = await tasteRow(ctx, u); return r ? fade(stored(r.data)) : {}; }
export async function learn(ctx: MutationCtx, u: Me, action: string, topics: Array<string | null | undefined | false>) {
  if (!u) return;
  if (!["pick", "drop", "hide"].includes(action)) { topics = topics.filter((x) => !x || !PRIVATE.test(x)); if (!topics.some(Boolean)) return; }
  const r = await tasteRow(ctx, u), t = r ? fade(stored(r.data)) : {};
  for (const k of new Set(topics.filter((x): x is string => !!x))) t[k] = Math.max(0, (t[k] ?? 0) + (WEIGHT[action] ?? 1));
  const data = JSON.stringify({ v: 2, at: Date.now(), t: Object.fromEntries(Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 80)) });
  if (r) await ctx.db.patch("ttSocialInterests", r._id, { data }); else await ctx.db.insert("ttSocialInterests", { userId: u, data });
}
export const pop = (n: number, scale: number) => Math.min(1, Math.log1p(n) / Math.log1p(scale));
export const fresh = (at: string, days: number) => Math.exp(-Math.max(0, Date.now() - Date.parse(at)) / (days * 864e5));
/** Best for this person first. topicsOf says what an item is about; base is how good it is for anyone (0 to about 2). */
export const rank = <T,>(list: T[], t: Taste, topicsOf: (x: T) => Array<string | null | undefined | false>, base: (x: T) => number) => list.map((x, i) => ({ x, i, s: base(x) + topicsOf(x).reduce((n: number, k) => n + (k && t[k] ? Math.log1p(t[k]) : 0), 0) })).sort((a, b) => b.s - a.s || a.i - b.i).map((r) => r.x);
export { notify };