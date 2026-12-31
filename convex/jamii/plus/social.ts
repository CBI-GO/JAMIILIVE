// 28. NEW FILE: convex/jamii/plus/social.ts
/**
 * Batch 10 — Onea and Profiles: saved collections (folders with tags and notes), editing a comment with its history kept,
 * saved jobs, job alerts and "my applications".
 *   GET/POST /onea/collections · GET/PATCH/DELETE /onea/collections/:id
 *   POST /onea/collections/:id/items · DELETE /onea/collections/:id/items/:itemId
 *   PATCH /social/comments/:id (only the writer) · GET /social/comments/:id/edits
 *   POST /profiles/jobs/:id/save · GET /profiles/my/saved-jobs · GET /profiles/my/applications
 *   GET/POST /profiles/my/job-alerts · DELETE /profiles/my/job-alerts/:id   (alerts are sent by a daily job)
 * Collections are private to their owner. Hidden posts or posts by people who blocked you never show inside one.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail } from "../kit";
import { clip, gated, recordJob, rowOf, tell } from "./common";

const MAX_COLLECTIONS = 50, MAX_ITEMS = 500, MAX_ALERTS = 10;
const TARGET = z.string().regex(/^(post|v):[A-Za-z0-9]{5,64}$/, "Unknown item");
const nameOf = async (ctx: QueryCtx, id: Id<"ttUsers"> | undefined) => (id ? (await ctx.db.get("ttUsers", id))?.name ?? null : null);

const collIn = async (ctx: QueryCtx, r: Ask, id: string) => { const c = await rowOf(ctx, "ttSocialCollections", id, "That collection"); if (c.userId !== r.userId) throw fail(404, "That collection was not found", "NOT_FOUND"); return c; };
const blocked = async (ctx: QueryCtx, me: Id<"ttUsers">, other: Id<"ttUsers">) =>
  !!(await ctx.db.query("ttSocialBlocks").withIndex("by_userId_and_otherId", (q) => q.eq("userId", other).eq("otherId", me)).first());

/** What a saved target looks like now (or that it is gone). */
async function resolve(ctx: QueryCtx, me: Id<"ttUsers">, target: string) {
  const [kind, id] = target.split(":");
  if (kind === "post") {
    const pid = ctx.db.normalizeId("ttSocialPosts", id), p = pid ? await ctx.db.get("ttSocialPosts", pid) : null;
    if (!p || p.hidden || (p.userId !== me && (await blocked(ctx, me, p.userId)))) return { kind: "post", gone: true, title: "This post is no longer available", link: null, by: null, image: null };
    return { kind: "post", gone: false, title: clip(p.body, 140) || "Photo post", link: `/onea/p/${p._id}`, by: await nameOf(ctx, p.userId), image: p.media?.[0]?.url ?? null };
  }
  const vid = ctx.db.normalizeId("ttSocialVideos", id), x = vid ? await ctx.db.get("ttSocialVideos", vid) : null;
  if (!x || x.status !== "active") return { kind: "video", gone: true, title: "This video is no longer available", link: null, by: null, image: null };
  return { kind: "video", gone: false, title: x.title, link: `/live/v/${x._id}`, by: await nameOf(ctx, x.userId), image: x.coverUrl ?? null };
}

const jobOut = async (ctx: QueryCtx, j: Doc<"ttSocialJobs">) => ({
  id: j._id, title: j.title, location: j.location ?? null, job_type: j.jobType, pay: j.pay ?? null, closes_on: j.closesOn ?? null, status: j.status,
  company: (await ctx.db.get("ttMarketShops", j.shopId))?.name ?? null, link: `/jobs/${j._id}`,
});
export const jobMatches = (j: Doc<"ttSocialJobs">, a: { words: string; location?: string; jobType?: string }) => {
  const text = `${j.title} ${j.description ?? ""}`.toLowerCase(), words = a.words.toLowerCase().split(/[\s,]+/).filter((w) => w.length > 1);
  return (!words.length || words.some((w) => text.includes(w))) && (!a.location || (j.location ?? "").toLowerCase().includes(a.location.toLowerCase())) && (!a.jobType || j.jobType === a.jobType);
};

export const handlers: Handlers = gated("social", {
  // ---------------- collections ----------------
  "GET /onea/collections": read("user", async (ctx, r) => {
    const rows = await ctx.db.query("ttSocialCollections").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_COLLECTIONS);
    const target = r.query(z.object({ target: TARGET.optional() })).target;
    const holding = target ? new Set((await ctx.db.query("ttSocialCollectionItems").withIndex("by_userId_and_target", (q) => q.eq("userId", r.userId).eq("target", target)).take(MAX_COLLECTIONS)).map((x) => x.collectionId as string)) : null;
    return {
      items: await Promise.all(rows.map(async (c) => ({
        id: c._id, name: c.name, about: c.about ?? null, count: (await ctx.db.query("ttSocialCollectionItems").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).take(MAX_ITEMS)).length,
        ...(holding ? { has: holding.has(c._id) } : {}),
      }))),
    };
  }),
  "POST /onea/collections": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(1, "Name the collection").max(40), about: z.string().trim().max(200).optional() }));
    const all = await ctx.db.query("ttSocialCollections").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_COLLECTIONS + 1);
    if (all.length >= MAX_COLLECTIONS) throw fail(400, `Up to ${MAX_COLLECTIONS} collections`, "TOO_MANY");
    if (all.some((c) => c.name.toLowerCase() === b.name.toLowerCase())) throw fail(400, `You already have a collection called ${b.name}`, "NAME_TAKEN");
    return created({ id: await ctx.db.insert("ttSocialCollections", { userId: r.userId, name: b.name, about: b.about || undefined }) });
  }),
  "GET /onea/collections/:id": read("user", async (ctx, r) => {
    const c = await collIn(ctx, r, r.params.id), tag = r.query(z.object({ tag: z.string().max(30).optional() })).tag;
    const rows = await ctx.db.query("ttSocialCollectionItems").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).order("desc").take(MAX_ITEMS);
    const tags = [...new Set(rows.flatMap((x) => x.tags))].sort();
    const shown = tag ? rows.filter((x) => x.tags.includes(tag)) : rows;
    return { collection: { id: c._id, name: c.name, about: c.about ?? null }, tags, items: await Promise.all(shown.map(async (x) => ({ id: x._id, target: x.target, tags: x.tags, note: x.note ?? null, saved_at: new Date(x._creationTime).toISOString(), ...(await resolve(ctx, r.userId, x.target)) }))) };
  }),
  "PATCH /onea/collections/:id": write("user", async (ctx, r) => {
    const c = await collIn(ctx, r, r.params.id), b = r.body(z.object({ name: z.string().trim().min(1).max(40).optional(), about: z.string().trim().max(200).nullable().optional() }));
    await ctx.db.patch("ttSocialCollections", c._id, { ...(b.name ? { name: b.name } : {}), ...(b.about !== undefined ? { about: b.about || undefined } : {}) });
    return { ok: true };
  }),
  "DELETE /onea/collections/:id": write("user", async (ctx, r) => {
    const c = await collIn(ctx, r, r.params.id);
    for (const x of await ctx.db.query("ttSocialCollectionItems").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).take(MAX_ITEMS)) await ctx.db.delete("ttSocialCollectionItems", x._id);
    await ctx.db.delete("ttSocialCollections", c._id);
    return { ok: true };
  }),
  "POST /onea/collections/:id/items": write("user", async (ctx, r) => {
    const c = await collIn(ctx, r, r.params.id), b = r.body(z.object({ target: TARGET, tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(10).default([]), note: z.string().trim().max(300).optional() }));
    const rows = await ctx.db.query("ttSocialCollectionItems").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).take(MAX_ITEMS + 1);
    const old = rows.find((x) => x.target === b.target);
    if (old) { await ctx.db.patch("ttSocialCollectionItems", old._id, { tags: [...new Set(b.tags)], note: b.note || old.note }); return { id: old._id, already: true }; }
    if (rows.length >= MAX_ITEMS) throw fail(400, `A collection holds up to ${MAX_ITEMS} items`, "TOO_MANY");
    if ((await resolve(ctx, r.userId, b.target)).gone) throw fail(404, "That post is no longer available", "NOT_FOUND");
    return created({ id: await ctx.db.insert("ttSocialCollectionItems", { collectionId: c._id, userId: r.userId, target: b.target, tags: [...new Set(b.tags)], note: b.note || undefined }) });
  }),
  "DELETE /onea/collections/:id/items/:itemId": write("user", async (ctx, r) => {
    const c = await collIn(ctx, r, r.params.id), x = await rowOf(ctx, "ttSocialCollectionItems", r.params.itemId, "That item");
    if (x.collectionId !== c._id) throw fail(404, "That item was not found", "NOT_FOUND");
    await ctx.db.delete("ttSocialCollectionItems", x._id);
    return { ok: true };
  }),

  // ---------------- editing a comment, with its history ----------------
  "PATCH /social/comments/:id": write("user", async (ctx, r) => {
    const c = await rowOf(ctx, "ttSocialComments", r.params.id, "That comment");
    if (c.userId !== r.userId) throw fail(403, "Only the person who wrote a comment can change it", "FORBIDDEN");
    if (c.hidden) throw fail(400, "This comment was removed and cannot be changed", "HIDDEN");
    const { body } = r.body(z.object({ body: z.string().trim().min(1, "Write something").max(2000) }));
    if (body === c.body) return { ok: true, edits: (await ctx.db.query("ttSocialCommentEdits").withIndex("by_commentId", (q) => q.eq("commentId", c._id)).take(100)).length };
    await ctx.db.insert("ttSocialCommentEdits", { commentId: c._id, userId: r.userId, before: c.body });
    await ctx.db.patch("ttSocialComments", c._id, { body });
    return { ok: true, edits: (await ctx.db.query("ttSocialCommentEdits").withIndex("by_commentId", (q) => q.eq("commentId", c._id)).take(100)).length };
  }),
  "GET /social/comments/:id/edits": read("guest", async (ctx, r) => {
    const c = await rowOf(ctx, "ttSocialComments", r.params.id, "That comment");
    if (c.hidden && c.userId !== r.me && !r.isAdmin) throw fail(404, "That comment was not found", "NOT_FOUND");
    const rows = await ctx.db.query("ttSocialCommentEdits").withIndex("by_commentId", (q) => q.eq("commentId", c._id)).order("desc").take(50);
    return { now: c.body, items: rows.map((x) => ({ before: x.before, changed_at: new Date(x._creationTime).toISOString() })) };
  }),

  // ---------------- jobs ----------------
  "POST /profiles/jobs/:id/save": write("user", async (ctx, r) => {
    const j = await rowOf(ctx, "ttSocialJobs", r.params.id, "That job");
    const old = await ctx.db.query("ttSocialJobSaves").withIndex("by_userId_and_jobId", (q) => q.eq("userId", r.userId).eq("jobId", j._id)).first();
    if (old) await ctx.db.delete("ttSocialJobSaves", old._id); else await ctx.db.insert("ttSocialJobSaves", { userId: r.userId, jobId: j._id });
    return { saved: !old };
  }),
  "GET /profiles/my/saved-jobs": read("user", async (ctx, r) => {
    const items = [];
    for (const s of await ctx.db.query("ttSocialJobSaves").withIndex("by_userId_and_jobId", (q) => q.eq("userId", r.userId)).take(200)) { const j = await ctx.db.get("ttSocialJobs", s.jobId); if (j) items.push(await jobOut(ctx, j)); }
    return { items };
  }),
  "GET /profiles/my/applications": read("user", async (ctx, r) => {
    const items = [];
    for (const a of await ctx.db.query("ttSocialApplications").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(200)) {
      const j = await ctx.db.get("ttSocialJobs", a.jobId);
      if (j) items.push({ id: a._id, status: a.status, note: a.note ?? null, applied_at: new Date(a._creationTime).toISOString(), job: await jobOut(ctx, j) });
    }
    return { items };
  }),
  "GET /profiles/my/job-alerts": read("user", async (ctx, r) => ({
    items: (await ctx.db.query("ttSocialJobAlerts").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_ALERTS)).map((a) => ({ id: a._id, words: a.words, location: a.location ?? null, job_type: a.jobType ?? null, last_sent_at: a.lastSentAt ? new Date(a.lastSentAt).toISOString() : null })),
  })),
  "POST /profiles/my/job-alerts": write("user", async (ctx, r) => {
    const b = r.body(z.object({ words: z.string().trim().min(2, "What kind of job? e.g. driver, accountant").max(100), location: z.string().trim().max(60).optional(), jobType: z.string().trim().max(30).optional() }));
    if ((await ctx.db.query("ttSocialJobAlerts").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_ALERTS + 1)).length >= MAX_ALERTS) throw fail(400, `Up to ${MAX_ALERTS} job alerts`, "TOO_MANY");
    return created({ id: await ctx.db.insert("ttSocialJobAlerts", { userId: r.userId, words: b.words, location: b.location || undefined, jobType: b.jobType || undefined, lastSentAt: Date.now() }) });
  }),
  "DELETE /profiles/my/job-alerts/:id": write("user", async (ctx, r) => {
    const a = await rowOf(ctx, "ttSocialJobAlerts", r.params.id, "That alert");
    if (a.userId !== r.userId) throw fail(404, "That alert was not found", "NOT_FOUND");
    await ctx.db.delete("ttSocialJobAlerts", a._id);
    return { ok: true };
  }),
});

/** Daily (crons.ts): one notice per alert that has new open jobs since it last told the person. */
export const sendJobAlerts = internalMutation({
  args: {},
  handler: async (ctx) => {
    const started = Date.now(), open = await ctx.db.query("ttSocialJobs").withIndex("by_status", (q) => q.eq("status", "open")).order("desc").take(500);
    let sent = 0;
    for (const a of await ctx.db.query("ttSocialJobAlerts").take(2000)) {
      const fresh = open.filter((j) => j._creationTime > a.lastSentAt && jobMatches(j, a));
      if (fresh.length) {
        await tell(ctx, a.userId, `${fresh.length} new job${fresh.length === 1 ? "" : "s"}: ${clip(a.words, 40)}`, fresh.slice(0, 3).map((j) => j.title).join(" · "), "/jobs");
        sent++;
      }
      // never earlier than the newest job looked at, so a job made in the same millisecond is not announced twice
      await ctx.db.patch("ttSocialJobAlerts", a._id, { lastSentAt: Math.max(Date.now(), open[0]?._creationTime ?? 0) });
    }
    await recordJob(ctx, "job_alerts", started, `${sent} alert notices`);
    return { sent };
  },
});

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });