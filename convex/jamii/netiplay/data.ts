/**
 * Netiplay — films and shows on Jamii.
 *   watch      home rows (featured, continue watching, new, popular, by genre), title pages with seasons and
 *              episodes, play from where you stopped, My List, search
 *   download   titles the rights holder allows can be kept on the phone (the app stores them; see the frontend)
 *   studio     rights holders (studios, distributors, creators, businesses) add titles, upload the video,
 *              add episodes and send them for checking; an admin checks the rights and puts them live
 *   rights     every title names its rights holder and licence; licences can end on a date; anyone can report
 *              a title and an admin can take it down at once
 * Only titles Jamii may show are listed. There is no scraping of other sites.
 */
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { ageAllowed, ageLimitOf } from "../plus/common";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";

type Title = Doc<"ttNpTitles">;
type Video = NonNullable<Title["video"]>;
const GENRES = ["Action", "Comedy", "Drama", "Romance", "Thriller", "Horror", "Family", "Kids", "Animation", "Documentary", "Music", "Sport", "Faith", "Nollywood", "Bongo", "Kenyan", "Classic", "Reality", "Crime", "Sci-fi"];
const AGES = ["G", "PG", "13", "16", "18"] as const;
const OK = { ok: true };
const ID = z.string().min(5).max(64);
const HTTPS = z.string().trim().max(2000).refine((u) => { try { return new URL(u).protocol === "https:"; } catch { return false; } }, "Use an https:// address");
const now = () => Date.now();

/** Where an admin may point a film at (instead of uploading it): Jamii's own storage, the Internet Archive, or a licensed distributor's https server. */
const allowedVideoUrl = (u: string, admin: boolean) => {
  try {
    const h = new URL(u).hostname;
    if (/\.convex\.(cloud|site)$/.test(h) || h === "archive.org" || h.endsWith(".archive.org")) return true;
    return admin; // a licensed distributor's server: only an admin can add it
  } catch { return false; }
};

const isLive = (t: Title) => t.status === "live" && (!t.rightsUntil || t.rightsUntil > now());
async function titleOf(ctx: QueryCtx, id: string) {
  const tid = ctx.db.normalizeId("ttNpTitles", id), t = tid ? await ctx.db.get("ttNpTitles", tid) : null;
  if (!t) throw fail(404, "This title is not on Netiplay", "NOT_FOUND");
  return t;
}
const canEdit = (t: Title, r: Ask) => !!r.me && (t.ownerId === r.me || r.isAdmin);
async function viewable(ctx: QueryCtx, id: string, r: Ask) {
  const t = await titleOf(ctx, id);
  if (!isLive(t) && !canEdit(t, r)) throw fail(404, "This title is not on Netiplay", "NOT_FOUND");
  return t;
}
async function playUrl(ctx: QueryCtx, x?: Video) {
  if (!x) return null;
  if (x.storageId) return (await ctx.storage.getUrl(x.storageId)) ?? null;
  return x.url ?? null;
}
const card = (t: Title) => ({
  id: t._id, kind: t.kind, title: t.title, year: t.year ?? null, poster: t.poster ?? null, backdrop: t.backdrop ?? null, age: t.age,
  genres: t.genres, minutes: t.minutes ?? null, downloadable: t.downloadable, featured: t.featured, source: t.source,
});
const liveTitles = async (ctx: QueryCtx, n = 400) => (await ctx.db.query("ttNpTitles").withIndex("by_status", (q) => q.eq("status", "live")).order("desc").take(n)).filter(isLive);

const VIDEO_IN = z.object({ storageId: z.string().min(5).max(80).optional(), url: HTTPS.optional() }).refine((x) => !!x.storageId !== !!x.url, "Upload the video or give its address");
async function videoFrom(ctx: QueryCtx, b: z.infer<typeof VIDEO_IN>, admin: boolean): Promise<Video> {
  if (b.storageId) {
    const sid: Id<"_storage"> | null = ctx.db.system.normalizeId("_storage", b.storageId);
    const meta = sid ? await ctx.db.system.get(sid) : null;
    if (!sid || !meta) throw fail(400, "The upload did not finish. Try again.", "BAD_UPLOAD");
    if (!String(meta.contentType ?? "").startsWith("video/")) throw fail(400, "That file is not a video", "BAD_TYPE");
    return { storageId: sid, mime: meta.contentType, size: meta.size };
  }
  if (!allowedVideoUrl(b.url!, admin)) throw fail(403, "Upload the video in the app. Only an admin can link a distributor's server.", "FORBIDDEN");
  return { url: b.url };
}

const TITLE_IN = z.object({
  kind: z.enum(["movie", "show"]), title: z.string().trim().min(1).max(140), year: z.number().int().min(1888).max(2100).optional(),
  synopsis: z.string().trim().max(3000).default(""), genres: z.array(z.enum(GENRES as [string, ...string[]])).max(5).default([]),
  age: z.enum(AGES).default("PG"), minutes: z.number().int().min(1).max(1000).optional(), lang: z.string().max(40).optional(), country: z.string().max(60).optional(),
  poster: HTTPS.optional(), backdrop: HTTPS.optional(), trailer: HTTPS.optional(),
  source: z.enum(["public_domain", "licensed", "own"]), rightsHolder: z.string().trim().min(2).max(140), rightsNote: z.string().trim().min(5).max(1000),
  rightsUntil: z.number().optional(), downloadable: z.boolean().default(false),
});

export const handlers: Handlers = {
  // ---------------- watching ----------------
  "GET /netiplay/home": read("guest", async (ctx, r) => {
    const limit = await ageLimitOf(ctx, r.me), all = (await liveTitles(ctx)).filter((t) => ageAllowed(t.age, limit)); // parental controls (Batch 12)
    const byViews = [...all].sort((a, b) => b.views - a.views);
    const rows: Array<{ key: string; name: string; items: ReturnType<typeof card>[] }> = [];
    let resume: Array<ReturnType<typeof card> & { at: number; dur: number; episodeId: string | null }> = [];
    if (r.me) {
      for (const p of await ctx.db.query("ttNpProgress").withIndex("by_userId_and_updated", (q) => q.eq("userId", r.me!)).order("desc").take(30)) {
        const t = all.find((x) => x._id === p.titleId);
        if (t && p.dur > 0 && p.at / p.dur < 0.95) resume.push({ ...card(t), at: p.at, dur: p.dur, episodeId: p.episodeId ?? null });
      }
      resume = resume.slice(0, 15);
    }
    rows.push({ key: "new", name: "New on Netiplay", items: all.slice(0, 20).map(card) });
    rows.push({ key: "popular", name: "Popular in Kenya", items: byViews.slice(0, 20).map(card) });
    rows.push({ key: "movies", name: "Movies", items: all.filter((t) => t.kind === "movie").slice(0, 20).map(card) });
    rows.push({ key: "shows", name: "Shows", items: all.filter((t) => t.kind === "show").slice(0, 20).map(card) });
    rows.push({ key: "offline", name: "Watch offline", items: all.filter((t) => t.downloadable).slice(0, 20).map(card) });
    for (const g of GENRES) { const items = all.filter((t) => t.genres.includes(g)); if (items.length >= 2) rows.push({ key: `g:${g}`, name: g, items: items.slice(0, 20).map(card) }); }
    const hero = all.filter((t) => t.featured && t.backdrop)[0] ?? byViews.find((t) => t.backdrop) ?? all[0] ?? null;
    return { hero: hero ? { ...card(hero), synopsis: hero.synopsis } : null, resume, rows: rows.filter((x) => x.items.length), genres: GENRES, total: all.length };
  }),
  "GET /netiplay/browse": read("guest", async (ctx, r) => {
    const { kind, genre, q, sort } = r.query(z.object({ kind: z.enum(["movie", "show"]).optional(), genre: z.string().max(40).optional(), q: z.string().trim().max(80).optional(), sort: z.enum(["new", "popular", "az", "year"]).default("new") }));
    let items = q
      ? (await ctx.db.query("ttNpTitles").withSearchIndex("search_title", (s) => s.search("title", q).eq("status", "live")).take(60)).filter(isLive)
      : await liveTitles(ctx);
    if (kind) items = items.filter((t) => t.kind === kind);
    if (genre) items = items.filter((t) => t.genres.includes(genre));
    const limit = await ageLimitOf(ctx, r.me); if (limit) items = items.filter((t) => ageAllowed(t.age, limit));
    if (!q) items.sort((a, b) => sort === "popular" ? b.views - a.views : sort === "az" ? a.title.localeCompare(b.title) : sort === "year" ? (b.year ?? 0) - (a.year ?? 0) : b._creationTime - a._creationTime);
    return { items: items.slice(0, 120).map(card) };
  }),
  "GET /netiplay/t/:id": read("guest", async (ctx, r) => {
    const t = await viewable(ctx, r.params.id, r);
    if (!canEdit(t, r) && !ageAllowed(t.age, await ageLimitOf(ctx, r.me))) throw fail(403, `This title is rated ${t.age}. Parental controls on this account hide it (Settings → Parental controls).`, "AGE_LIMIT");
    const eps = t.kind === "show" ? await ctx.db.query("ttNpEpisodes").withIndex("by_titleId_and_season_and_episode", (q) => q.eq("titleId", t._id)).take(500) : [];
    const mine = r.me ? await ctx.db.query("ttNpProgress").withIndex("by_userId_and_titleId", (q) => q.eq("userId", r.me!).eq("titleId", t._id)).take(500) : [];
    const listed = r.me ? !!(await ctx.db.query("ttNpList").withIndex("by_userId_and_titleId", (q) => q.eq("userId", r.me!).eq("titleId", t._id)).unique()) : false;
    const at = (epId?: Id<"ttNpEpisodes">) => { const p = mine.find((x) => (x.episodeId ?? null) === (epId ?? null)); return p ? { at: p.at, dur: p.dur } : null; };
    const more = (await liveTitles(ctx, 200)).filter((x) => x._id !== t._id && x.genres.some((g) => t.genres.includes(g))).slice(0, 12).map(card);
    return {
      ...card(t), synopsis: t.synopsis, lang: t.lang ?? null, country: t.country ?? null, trailer: t.trailer ?? null,
      rights: { holder: t.rightsHolder, source: t.source, note: t.source === "public_domain" ? t.rightsNote : null }, views: t.views,
      status: t.status, reason: canEdit(t, r) ? t.reason ?? null : null, mine: canEdit(t, r),
      play: t.kind === "movie" ? await playUrl(ctx, t.video) : null, progress: at(),
      episodes: await Promise.all(eps.sort((a, b) => a.season - b.season || a.episode - b.episode).map(async (e) => ({
        id: e._id, season: e.season, episode: e.episode, name: e.name, synopsis: e.synopsis ?? null, minutes: e.minutes ?? null, play: await playUrl(ctx, e.video), progress: at(e._id),
      }))),
      listed, more,
    };
  }),
  /** Every few seconds while watching: where I am. The first save of a title counts one view. */
  "POST /netiplay/progress": write("user", async (ctx, r) => {
    const b = r.body(z.object({ titleId: ID, episodeId: ID.optional(), at: z.number().min(0).max(1e6), dur: z.number().min(0).max(1e6) }));
    const t = await titleOf(ctx, b.titleId);
    const epId = b.episodeId ? ctx.db.normalizeId("ttNpEpisodes", b.episodeId) ?? undefined : undefined;
    const rows = await ctx.db.query("ttNpProgress").withIndex("by_userId_and_titleId", (q) => q.eq("userId", r.userId).eq("titleId", t._id)).take(500);
    const row = rows.find((x) => (x.episodeId ?? null) === (epId ?? null));
    if (row) await ctx.db.patch("ttNpProgress", row._id, { at: b.at, dur: b.dur, updated: now() });
    else {
      await ctx.db.insert("ttNpProgress", { userId: r.userId, titleId: t._id, episodeId: epId, at: b.at, dur: b.dur, updated: now() });
      if (!rows.length) await ctx.db.patch("ttNpTitles", t._id, { views: t.views + 1 });
    }
    return OK;
  }),
  "POST /netiplay/list/:id": write("user", async (ctx, r) => {
    const t = await titleOf(ctx, r.params.id);
    const row = await ctx.db.query("ttNpList").withIndex("by_userId_and_titleId", (q) => q.eq("userId", r.userId).eq("titleId", t._id)).unique();
    if (row) await ctx.db.delete("ttNpList", row._id); else await ctx.db.insert("ttNpList", { userId: r.userId, titleId: t._id });
    return { listed: !row };
  }),
  "GET /netiplay/list": read("user", async (ctx, r) => {
    const items = [], limit = await ageLimitOf(ctx, r.userId);
    for (const x of await ctx.db.query("ttNpList").withIndex("by_userId_and_titleId", (q) => q.eq("userId", r.userId)).take(200)) {
      const t = await ctx.db.get("ttNpTitles", x.titleId); if (t && isLive(t) && ageAllowed(t.age, limit)) items.push(card(t));
    }
    return { items };
  }),
  "POST /netiplay/report/:id": write("guest", async (ctx, r) => {
    const t = await titleOf(ctx, r.params.id), b = r.body(z.object({ reason: z.string().trim().min(5).max(1000), contact: z.string().trim().max(120).optional() }));
    await ctx.db.insert("ttNpReports", { titleId: t._id, userId: r.me, reason: b.reason, contact: b.contact, status: "open" });
    return OK;
  }),

  // ---------------- studio: adding titles ----------------
  "GET /netiplay/studio": read("user", async (ctx, r) => {
    const mine = await ctx.db.query("ttNpTitles").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).order("desc").take(200);
    const review = r.isAdmin ? await ctx.db.query("ttNpTitles").withIndex("by_status", (q) => q.eq("status", "review")).take(100) : [];
    const reports = r.isAdmin ? await ctx.db.query("ttNpReports").withIndex("by_status", (q) => q.eq("status", "open")).take(100) : [];
    const row = (t: Title) => ({ ...card(t), status: t.status, reason: t.reason ?? null, hasVideo: !!t.video, rightsHolder: t.rightsHolder, rightsNote: t.rightsNote, views: t.views });
    return {
      admin: r.isAdmin, genres: GENRES, ages: AGES, mine: mine.map(row), review: review.map(row),
      reports: await Promise.all(reports.map(async (x) => ({ id: x._id, reason: x.reason, contact: x.contact ?? null, title: (await ctx.db.get("ttNpTitles", x.titleId))?.title ?? "?", titleId: x.titleId }))),
    };
  }),
  "POST /netiplay/titles": write("user", async (ctx, r) => {
    const b = r.body(TITLE_IN.extend({ confirm: z.literal(true, { errorMap: () => ({ message: "Confirm that you hold the rights or that the title is public domain" }) }) }));
    const { confirm: _c, ...rest } = b; void _c;
    const id = await ctx.db.insert("ttNpTitles", { ...rest, status: "draft", ownerId: r.userId, featured: false, views: 0 });
    return created({ id });
  }),
  "POST /netiplay/titles/:id": write("user", async (ctx, r) => {
    const t = await titleOf(ctx, r.params.id);
    if (!canEdit(t, r)) throw fail(403, "Only the person who added it can change it", "FORBIDDEN");
    const b = r.body(TITLE_IN.partial());
    // a live title that changes goes back for checking (unless an admin changed it)
    await ctx.db.patch("ttNpTitles", t._id, { ...b, ...(t.status === "live" && !r.isAdmin ? { status: "review" } : {}) });
    return OK;
  }),
  "POST /netiplay/titles/:id/video": write("user", async (ctx, r) => {
    const t = await titleOf(ctx, r.params.id);
    if (!canEdit(t, r)) throw fail(403, "Only the person who added it can change it", "FORBIDDEN");
    const video = await videoFrom(ctx, r.body(VIDEO_IN), r.isAdmin);
    if (t.video?.storageId && t.video.storageId !== video.storageId) await ctx.storage.delete(t.video.storageId);
    await ctx.db.patch("ttNpTitles", t._id, { video, ...(t.status === "live" && !r.isAdmin ? { status: "review" } : {}) });
    return OK;
  }),
  "POST /netiplay/titles/:id/episodes": write("user", async (ctx, r) => {
    const t = await titleOf(ctx, r.params.id);
    if (!canEdit(t, r)) throw fail(403, "Only the person who added it can change it", "FORBIDDEN");
    if (t.kind !== "show") throw fail(400, "Only shows have episodes", "NOT_A_SHOW");
    const b = r.body(z.object({ season: z.number().int().min(1).max(100), episode: z.number().int().min(1).max(500), name: z.string().trim().min(1).max(140), synopsis: z.string().trim().max(1000).optional(), minutes: z.number().int().min(1).max(600).optional(), video: VIDEO_IN }));
    const video = await videoFrom(ctx, b.video, r.isAdmin);
    const same = await ctx.db.query("ttNpEpisodes").withIndex("by_titleId_and_season_and_episode", (q) => q.eq("titleId", t._id).eq("season", b.season).eq("episode", b.episode)).unique();
    if (same) { if (same.video?.storageId && same.video.storageId !== video.storageId) await ctx.storage.delete(same.video.storageId); await ctx.db.patch("ttNpEpisodes", same._id, { name: b.name, synopsis: b.synopsis, minutes: b.minutes, video }); return { id: same._id }; }
    return created({ id: await ctx.db.insert("ttNpEpisodes", { titleId: t._id, season: b.season, episode: b.episode, name: b.name, synopsis: b.synopsis, minutes: b.minutes, video }) });
  }),
  "POST /netiplay/episodes/:id/delete": write("user", async (ctx, r) => {
    const eid = ctx.db.normalizeId("ttNpEpisodes", r.params.id), e = eid ? await ctx.db.get("ttNpEpisodes", eid) : null;
    if (!e) throw fail(404, "Episode not found", "NOT_FOUND");
    const t = await ctx.db.get("ttNpTitles", e.titleId);
    if (!t || !canEdit(t, r)) throw fail(403, "Only the person who added it can change it", "FORBIDDEN");
    if (e.video?.storageId) await ctx.storage.delete(e.video.storageId);
    await ctx.db.delete("ttNpEpisodes", e._id);
    return OK;
  }),
  /** Send for checking. Admins can put their own titles live at once. */
  "POST /netiplay/titles/:id/submit": write("user", async (ctx, r) => {
    const t = await titleOf(ctx, r.params.id);
    if (!canEdit(t, r)) throw fail(403, "Only the person who added it can send it", "FORBIDDEN");
    if (t.kind === "movie" && !t.video) throw fail(400, "Upload the film first", "NO_VIDEO");
    if (t.kind === "show" && !(await ctx.db.query("ttNpEpisodes").withIndex("by_titleId_and_season_and_episode", (q) => q.eq("titleId", t._id)).first())) throw fail(400, "Add at least one episode first", "NO_VIDEO");
    if (!t.poster) throw fail(400, "Add a poster picture first", "NO_POSTER");
    await ctx.db.patch("ttNpTitles", t._id, { status: r.isAdmin ? "live" : "review", reason: undefined });
    return { status: r.isAdmin ? "live" : "review" };
  }),
  "POST /netiplay/titles/:id/delete": write("user", async (ctx, r) => {
    const t = await titleOf(ctx, r.params.id);
    if (!canEdit(t, r)) throw fail(403, "Only the person who added it can delete it", "FORBIDDEN");
    for (const e of await ctx.db.query("ttNpEpisodes").withIndex("by_titleId_and_season_and_episode", (q) => q.eq("titleId", t._id)).take(500)) { if (e.video?.storageId) await ctx.storage.delete(e.video.storageId); await ctx.db.delete("ttNpEpisodes", e._id); }
    if (t.video?.storageId) await ctx.storage.delete(t.video.storageId);
    await ctx.db.delete("ttNpTitles", t._id);
    return OK;
  }),

  // ---------------- admin: rights check ----------------
  "POST /netiplay/admin/titles/:id": write("admin", async (ctx, r) => {
    const t = await titleOf(ctx, r.params.id), b = r.body(z.object({ decision: z.enum(["approve", "reject", "remove", "feature", "unfeature"]), reason: z.string().trim().max(500).optional() }));
    if (b.decision === "approve") await ctx.db.patch("ttNpTitles", t._id, { status: "live", reason: undefined });
    else if (b.decision === "feature" || b.decision === "unfeature") await ctx.db.patch("ttNpTitles", t._id, { featured: b.decision === "feature" });
    else await ctx.db.patch("ttNpTitles", t._id, { status: b.decision === "reject" ? "draft" : "removed", reason: b.reason || (b.decision === "reject" ? "The rights could not be checked" : "Taken down") });
    await ctx.db.insert("ttNotices", { userId: t.ownerId, title: b.decision === "approve" ? `“${t.title}” is live on Netiplay` : b.decision === "reject" ? `“${t.title}” needs changes` : b.decision === "remove" ? `“${t.title}” was taken down` : `“${t.title}” updated`, body: b.reason ?? "", link: "/netiplay/studio" });
    return OK;
  }),
  "POST /netiplay/admin/reports/:id/done": write("admin", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttNpReports", r.params.id), x = id ? await ctx.db.get("ttNpReports", id) : null;
    if (!x) throw fail(404, "Report not found", "NOT_FOUND");
    await ctx.db.patch("ttNpReports", x._id, { status: "done" });
    return OK;
  }),
};

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** A public-domain title from the Internet Archive (admin import), saved as live. */
export const addImported = internalMutation({
  args: { ownerId: v.id("ttUsers"), kind: v.string(), title: v.string(), year: v.optional(v.number()), synopsis: v.string(), genres: v.array(v.string()), minutes: v.optional(v.number()), poster: v.string(), url: v.string(), rightsNote: v.string(), downloadable: v.boolean(), live: v.boolean() },
  returns: v.id("ttNpTitles"),
  handler: async (ctx, a) => ctx.db.insert("ttNpTitles", {
    kind: a.kind, title: a.title, year: a.year, synopsis: a.synopsis, genres: a.genres.filter((g) => GENRES.includes(g)).slice(0, 5), age: "PG", minutes: a.minutes,
    poster: a.poster, backdrop: a.poster, video: { url: a.url, mime: "video/mp4" }, source: "public_domain", rightsHolder: "Public domain (Internet Archive)", rightsNote: a.rightsNote,
    downloadable: a.downloadable, status: a.live ? "live" : "review", ownerId: a.ownerId, featured: false, views: 0,
  }),
});
export const isAdminUser = internalQuery({ args: { userId: v.id("ttUsers") }, returns: v.boolean(), handler: async (ctx, a) => !!(await ctx.db.get("ttUsers", a.userId))?.roles.includes("admin") });