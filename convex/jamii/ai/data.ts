/** Quick AI's saved state: daily limits per person, video jobs, and the owner's "notify everyone". */
import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "../../_generated/server";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { makeVideo } from "./nvidia";

/** Per person per day. Admins get ten times more. */
export const LIMITS = { chat: 150, image: 40, video: 6, search: 120 } as const;
export type Kind = keyof typeof LIMITS;
const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10); // Nairobi day

export const who = internalQuery({
  args: { userId: v.id("ttUsers") },
  returns: v.object({ admin: v.boolean(), owner: v.boolean(), name: v.string(), merchants: v.array(v.object({ id: v.string(), name: v.string(), role: v.string() })) }),
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId), merchants = [];
    for (const m of await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", a.userId)).take(20)) {
      const b = await ctx.db.get("ttMerchants", m.merchantId); if (b && m.status === "active") merchants.push({ id: b._id as string, name: b.name, role: m.role });
    }
    for (const b of await ctx.db.query("ttMerchants").withIndex("by_ownerId", (q) => q.eq("ownerId", a.userId)).take(20)) if (!merchants.some((m) => m.id === b._id)) merchants.push({ id: b._id as string, name: b.name, role: "owner" });
    const admin = !!u?.roles.includes("admin");
    return { admin, owner: admin && !!(u as { owner?: boolean } | null)?.owner, name: u?.verifiedName ?? u?.name ?? "there", merchants };
  },
});

/** Count one use; refuse when today's limit is reached. */
export const use = internalMutation({
  args: { userId: v.id("ttUsers"), kind: v.union(v.literal("chat"), v.literal("image"), v.literal("video"), v.literal("search")), admin: v.boolean() },
  returns: v.object({ ok: v.boolean(), left: v.number() }),
  handler: async (ctx, a) => {
    const day = today(), row = await ctx.db.query("ttAiUsage").withIndex("by_userId_and_day", (q) => q.eq("userId", a.userId).eq("day", day)).unique();
    const limit = LIMITS[a.kind] * (a.admin ? 10 : 1), used = row ? row[a.kind] : 0;
    if (used >= limit) return { ok: false, left: 0 };
    if (row) await ctx.db.patch("ttAiUsage", row._id, { [a.kind]: used + 1 });
    else await ctx.db.insert("ttAiUsage", { userId: a.userId, day, chat: 0, image: 0, video: 0, search: 0, [a.kind]: 1 });
    return { ok: true, left: limit - used - 1 };
  },
});
/** Give one use back (the AI failed, so it should not count). Never below zero. */
export const refund = internalMutation({
  args: { userId: v.id("ttUsers"), kind: v.union(v.literal("chat"), v.literal("image"), v.literal("video"), v.literal("search")) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.db.query("ttAiUsage").withIndex("by_userId_and_day", (q) => q.eq("userId", a.userId).eq("day", today())).unique();
    if (row && row[a.kind] > 0) await ctx.db.patch("ttAiUsage", row._id, { [a.kind]: row[a.kind] - 1 });
    return null;
  },
});
export const usage = internalQuery({
  args: { userId: v.id("ttUsers"), admin: v.boolean() },
  returns: v.object({ chat: v.number(), image: v.number(), video: v.number(), search: v.number() }),
  handler: async (ctx, a) => {
    const row = await ctx.db.query("ttAiUsage").withIndex("by_userId_and_day", (q) => q.eq("userId", a.userId).eq("day", today())).unique(), m = a.admin ? 10 : 1;
    return { chat: LIMITS.chat * m - (row?.chat ?? 0), image: LIMITS.image * m - (row?.image ?? 0), video: LIMITS.video * m - (row?.video ?? 0), search: LIMITS.search * m - (row?.search ?? 0) };
  },
});

// ---------------- video jobs (a short video takes one to a few minutes) ----------------
export const newJob = internalMutation({
  args: { userId: v.id("ttUsers"), prompt: v.string(), input: v.string() },
  returns: v.id("ttAiJobs"),
  handler: async (ctx, a) => {
    const id = await ctx.db.insert("ttAiJobs", { userId: a.userId, kind: "video", status: "working", prompt: a.prompt, input: a.input });
    await ctx.scheduler.runAfter(0, internal.jamii.ai.data.runVideo, { id });
    return id;
  },
});
export const job = internalQuery({
  args: { id: v.string(), userId: v.id("ttUsers") },
  returns: v.union(v.null(), v.object({ id: v.string(), status: v.string(), url: v.union(v.string(), v.null()), error: v.union(v.string(), v.null()), prompt: v.string() })),
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttAiJobs", a.id), j = id ? await ctx.db.get("ttAiJobs", id) : null;
    return j && j.userId === a.userId ? { id: j._id, status: j.status, url: j.url ?? null, error: j.error ?? null, prompt: j.prompt } : null;
  },
});
export const jobInput = internalQuery({
  args: { id: v.id("ttAiJobs") },
  returns: v.union(v.null(), v.object({ input: v.string(), userId: v.id("ttUsers") })),
  handler: async (ctx, a) => { const j = await ctx.db.get("ttAiJobs", a.id); return j ? { input: j.input ?? "{}", userId: j.userId } : null; },
});
export const jobDone = internalMutation({
  args: { id: v.id("ttAiJobs"), url: v.optional(v.string()), error: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, a) => { await ctx.db.patch("ttAiJobs", a.id, { status: a.url ? "done" : "failed", url: a.url, error: a.error }); return null; },
});
export const runVideo = internalAction({
  args: { id: v.id("ttAiJobs") },
  returns: v.null(),
  handler: async (ctx, a) => {
    const row = await ctx.runQuery(internal.jamii.ai.data.jobInput, { id: a.id });
    if (!row) return null;
    const i = JSON.parse(row.input || "{}") as { prompt: string; seconds: number; shape: "16_9" | "9_16" | "1_1"; image?: string; imageId?: Id<"_storage"> };
    try {
      let image = i.image;
      if (i.imageId) {   // the photo to animate, kept in file storage until now
        const blob = await ctx.storage.get(i.imageId);
        if (blob) image = `data:${blob.type || "image/jpeg"};base64,${toB64(new Uint8Array(await blob.arrayBuffer()))}`;
      }
      const bytes = await makeVideo(i.prompt, { seconds: i.seconds, shape: i.shape, image });
      const storageId = await ctx.storage.store(new Blob([bytes], { type: "video/mp4" }));
      await ctx.runMutation(internal.jamii.ai.data.jobDone, { id: a.id, url: (await ctx.storage.getUrl(storageId)) ?? undefined });
    } catch (e) {
      await ctx.runMutation(internal.jamii.ai.data.jobDone, { id: a.id, error: (e as Error).message?.slice(0, 300) || "The video could not be made" });
      await ctx.runMutation(internal.jamii.ai.data.refund, { userId: row.userId, kind: "video" });   // a failed video does not count
    } finally {
      if (i.imageId) await ctx.storage.delete(i.imageId).catch(() => null);
    }
    return null;
  },
});

const toB64 = (b: Uint8Array) => { let s = ""; for (let k = 0; k < b.length; k += 0x8000) s += String.fromCharCode(...b.subarray(k, k + 0x8000)); return btoa(s); };

// ---------------- the owner's "notify everyone" ----------------
/** Sends a notice (and push) to every active person, 400 at a time. */
export const notifyEveryone = internalMutation({
  args: { title: v.string(), body: v.string(), link: v.string(), cursor: v.union(v.string(), v.null()), sent: v.number() },
  returns: v.null(),
  handler: async (ctx, a) => {
    const page = await ctx.db.query("ttUsers").paginate({ cursor: a.cursor, numItems: 400 });
    let n = 0;
    for (const u of page.page) if (u.status === "active" && !u.isDemo) { await ctx.db.insert("ttNotices", { userId: u._id, title: a.title, body: a.body, link: a.link }); n++; }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.jamii.ai.data.notifyEveryone, { ...a, cursor: page.continueCursor, sent: a.sent + n });
    return null;
  },
});