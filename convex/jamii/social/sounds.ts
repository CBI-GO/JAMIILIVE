// 3. NEW convex/jamii/social/sounds.ts
/**
 * Jamii Sounds: original sounds people upload (a song, a beat, a voice), at most 30 seconds each.
 * Anybody can put a sound under their video (it repeats when the video is longer); every video that uses it shows
 * "♪ <sound> · <person>", and the sound's page lists every video that uses it ("Use this sound").
 * Whoever uploads a sound confirms it is their own or that they may share it. Three reports hide it until a Jamii
 * admin decides, so the real owner of a song can get it taken down.
 */
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { nowIso } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import * as S from "./core";
import { tally } from "./stats";
import { postOut } from "./data";
import { videoOut } from "./live";

type Sound = Doc<"ttSocialSounds">;
export const MAX_SECONDS = 30;
const NAME = z.string().trim().min(2, "Give the sound a name").max(80);
const LIST = z.object({ q: z.string().trim().max(60).optional(), sort: z.enum(["trending", "new", "mine"]).default("trending"), offset: z.coerce.number().int().min(0).max(2000).default(0) });

/** The sound as the app shows it. */
export async function soundOut(ctx: QueryCtx, s: Sound, me: S.Me, who = S.people(ctx)) {
  const p = await who(s.userId), shop = s.shopId ? await ctx.db.get("ttMarketShops", s.shopId) : null;
  return {
    id: s._id, title: s.title, artist: s.artist ?? null, url: s.url, cover: s.coverUrl ?? shop?.logoUrl ?? p.photo ?? null, seconds: s.durationS,
    uses: s.uses, plays: s.plays, status: s.status, mine: s.userId === me, example: !!s.isDemo, created_at: new Date(s._creationTime).toISOString(),
    by: shop ? { id: shop._id, kind: "shop", name: shop.name, verified: shop.status === "verified", photo: shop.logoUrl ?? null } : { id: p.id, kind: "u", name: p.username ?? p.name, verified: p.verified, photo: p.photo },
  };
}
export async function soundOf(ctx: QueryCtx, id: string): Promise<Sound> {
  const x = ctx.db.normalizeId("ttSocialSounds", id), s = x ? await ctx.db.get("ttSocialSounds", x) : null;
  if (!s) throw fail(404, "Sound not found", "NOT_FOUND");
  return s;
}
/** The small label under a video: "♪ Sound name · Creator" (null when the video has no Jamii sound or it was taken down). */
export async function soundTag(ctx: QueryCtx, id: Id<"ttSocialSounds"> | undefined) {
  if (!id) return null;
  const s = await ctx.db.get("ttSocialSounds", id);
  if (!s || s.status !== "active") return null;
  const p = await S.people(ctx)(s.userId);
  return { id: s._id, title: s.title, by: p.username ?? p.name, url: s.url, seconds: s.durationS };
}
/** A post or video was published with this sound: count the use (and give the sound's maker credit on the Leaders page). */
export async function takeSound(ctx: MutationCtx, id: string | undefined, actor: Id<"ttUsers">): Promise<Id<"ttSocialSounds"> | undefined> {
  if (!id) return undefined;
  const s = await soundOf(ctx, id);
  if (s.status !== "active") throw fail(400, "This sound is not available any more", "SOUND_GONE");
  await ctx.db.patch("ttSocialSounds", s._id, { uses: s.uses + 1 });
  await tally(ctx, `sound:${s._id}`, "uses", 1, actor);
  return s._id;
}

const admin = (r: { isAdmin: boolean }) => r.isAdmin;

export const handlers: Handlers = {
  /** Browse and search: trending (most used), new, or my own. */
  "GET /sounds": read("guest", async (ctx, r) => {
    const f = r.query(LIST), who = S.people(ctx);
    let rows: Sound[];
    if (f.q && f.q.length >= 2) rows = await ctx.db.query("ttSocialSounds").withSearchIndex("search_title", (q) => q.search("title", f.q!).eq("status", "active")).take(60);
    else if (f.sort === "mine") rows = r.me ? (await ctx.db.query("ttSocialSounds").withIndex("by_userId", (q) => q.eq("userId", r.me!)).order("desc").take(200)).filter((s) => s.status !== "removed") : [];
    else if (f.sort === "new") rows = (await ctx.db.query("ttSocialSounds").order("desc").take(400)).filter((s) => s.status === "active");
    else rows = await ctx.db.query("ttSocialSounds").withIndex("by_status_and_uses", (q) => q.eq("status", "active")).order("desc").take(f.offset + 40);
    const page = rows.slice(f.offset, f.offset + 40), items = [];
    for (const s of page) items.push(await soundOut(ctx, s, r.me, who));
    return { items, next: rows.length > f.offset + 40 ? f.offset + 40 : null, max_seconds: MAX_SECONDS };
  }),
  /** One sound: who made it, and every video that uses it. */
  "GET /sounds/:id": read("guest", async (ctx, r) => {
    const s = await soundOf(ctx, r.params.id), who = S.people(ctx);
    if (s.status !== "active" && s.userId !== r.me && !r.isAdmin) throw fail(404, "This sound was taken down", "NOT_FOUND");
    const eyes = await S.eyes(ctx, r.me), posts = [], videos = [];
    for (const p of await ctx.db.query("ttSocialPosts").withIndex("by_soundId", (q) => q.eq("soundId", s._id)).order("desc").take(120)) if (!p.hidden && S.maySee(p, eyes) && posts.length < 60) posts.push(await postOut(ctx, p, r.me, who));
    for (const x of await ctx.db.query("ttSocialVideos").withIndex("by_soundId", (q) => q.eq("soundId", s._id)).order("desc").take(60)) if (x.status === "active") videos.push(await videoOut(ctx, x, who));
    return { sound: await soundOut(ctx, s, r.me, who), posts, videos };
  }),
  /** Share a sound (uploaded in the app first). At most 30 seconds; the person confirms it is theirs to share. */
  "POST /sounds": write("user", async (ctx, r) => {
    const b = r.body(z.object({
      title: NAME, artist: S.txt(80), url: S.MEDIA, coverUrl: S.MEDIA.optional(), shopId: S.ID.optional(),
      durationS: z.number().min(1, "The sound is too short").max(MAX_SECONDS + 0.6, `A sound can be at most ${MAX_SECONDS} seconds. Pick the best ${MAX_SECONDS} seconds.`),
      rights: z.literal(true, { errorMap: () => ({ message: "Confirm that the sound is yours or that you may share it" }) }),
    }));
    const today = (await ctx.db.query("ttSocialSounds").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(40)).filter((s) => s._creationTime > Date.now() - 864e5);
    if (today.length >= 20) throw fail(400, "You shared 20 sounds today. Try again tomorrow.", "TOO_MANY");
    let shopId: Id<"ttMarketShops"> | undefined;
    if (b.shopId) { const x = ctx.db.normalizeId("ttMarketShops", b.shopId), s = x ? await ctx.db.get("ttMarketShops", x) : null; if (!s || s.ownerId !== r.userId || s.status !== "verified") throw fail(403, "You can share sounds only as your own verified business", "FORBIDDEN"); shopId = s._id; }
    const id = await ctx.db.insert("ttSocialSounds", { userId: r.userId, shopId, title: b.title, artist: b.artist || undefined, url: b.url, coverUrl: b.coverUrl, durationS: Math.min(MAX_SECONDS, Math.round(b.durationS * 10) / 10), uses: 0, plays: 0, status: "active", rights: true });
    return created({ sound: await soundOut(ctx, (await ctx.db.get("ttSocialSounds", id))!, r.userId) });
  }),
  "PUT /sounds/:id": write("user", async (ctx, r) => {
    const s = await soundOf(ctx, r.params.id); if (s.userId !== r.userId) throw fail(403, "This is not your sound", "FORBIDDEN");
    const b = r.body(z.object({ title: NAME.optional(), artist: S.txt(80), coverUrl: S.MEDIA.optional() }));
    await ctx.db.patch("ttSocialSounds", s._id, { ...(b.title ? { title: b.title } : {}), ...(b.artist !== undefined ? { artist: b.artist || undefined } : {}), ...(b.coverUrl ? { coverUrl: b.coverUrl } : {}) });
    return { sound: await soundOut(ctx, (await ctx.db.get("ttSocialSounds", s._id))!, r.userId) };
  }),
  /** Take a sound down (its maker or a Jamii admin). Videos that used it keep playing; the label goes. */
  "DELETE /sounds/:id": write("user", async (ctx, r) => {
    const s = await soundOf(ctx, r.params.id); if (s.userId !== r.userId && !admin(r)) throw fail(403, "This is not your sound", "FORBIDDEN");
    await ctx.db.patch("ttSocialSounds", s._id, { status: "removed" }); return S.OK;
  }),
  /** Somebody listened to it (counts once a day per person). */
  "POST /sounds/:id/play": write("guest", async (ctx, r) => {
    const s = await soundOf(ctx, r.params.id); if (s.status !== "active") return S.OK;
    await ctx.db.patch("ttSocialSounds", s._id, { plays: s.plays + 1 }); await tally(ctx, `sound:${s._id}`, "plays", 1, r.me); return S.OK;
  }),
  /** "This is my song" / "This is not allowed": three reports hide it until an admin decides. */
  "POST /sounds/:id/report": write("user", async (ctx, r) => {
    const s = await soundOf(ctx, r.params.id), { reason } = r.body(z.object({ reason: z.string().trim().min(3, "Say what is wrong").max(500) }));
    const mine = (await ctx.db.query("ttSocialFlags").withIndex("by_userId_and_kind", (q) => q.eq("userId", r.userId).eq("kind", "report")).order("desc").take(200)).find((f) => f.targetType === "sound" && f.targetId === s._id);
    if (mine) return { ok: true, already: true };
    await ctx.db.insert("ttSocialFlags", { kind: "report", userId: r.userId, targetType: "sound", targetId: s._id, reason, status: "open" });
    const all = (await ctx.db.query("ttSocialFlags").withIndex("by_kind_and_status", (q) => q.eq("kind", "report").eq("status", "open")).take(2000)).filter((f) => f.targetType === "sound" && f.targetId === s._id);
    if (all.length >= 3 && s.status === "active") {
      await ctx.db.patch("ttSocialSounds", s._id, { status: "review" });
      const admins = (await ctx.db.query("ttUsers").take(2000)).filter((u) => u.roles.includes("admin")).map((u) => u._id);
      await S.notify(ctx, admins, `Sound hidden for review: ${s.title}`, reason, `/admin/sounds`);
    }
    return S.OK;
  }),
  /** Admin: reported sounds. */
  "GET /sounds/admin/review": read("admin", async (ctx, r) => {
    const who = S.people(ctx), flags = (await ctx.db.query("ttSocialFlags").withIndex("by_kind_and_status", (q) => q.eq("kind", "report").eq("status", "open")).take(2000)).filter((f) => f.targetType === "sound");
    const ids = [...new Set(flags.map((f) => f.targetId!))], items = [];
    for (const id of ids.slice(0, 100)) { const s = await soundOf(ctx, id).catch(() => null); if (s) items.push({ ...(await soundOut(ctx, s, r.me, who)), reports: flags.filter((f) => f.targetId === id).map((f) => f.reason) }); }
    return { items };
  }),
  /** Admin: keep it (reports closed) or take it down. */
  "POST /sounds/:id/decide": write("admin", async (ctx, r) => {
    const s = await soundOf(ctx, r.params.id), { keep } = r.body(z.object({ keep: z.boolean() }));
    await ctx.db.patch("ttSocialSounds", s._id, { status: keep ? "active" : "removed" });
    for (const f of (await ctx.db.query("ttSocialFlags").withIndex("by_kind_and_status", (q) => q.eq("kind", "report").eq("status", "open")).take(2000)).filter((x) => x.targetType === "sound" && x.targetId === s._id)) await ctx.db.patch("ttSocialFlags", f._id, { status: "done", data: JSON.stringify({ keep, at: nowIso() }) });
    if (!keep) await S.notify(ctx, [s.userId], `Your sound “${s.title}” was taken down`, "Somebody showed that it was not yours to share.", "/sounds?sort=mine");
    return S.OK;
  }),
};

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });