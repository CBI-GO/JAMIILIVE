/**
 * Push notifications on phones and computers. Every notice that lands in ttNotices (orders, rides, messages,
 * payments, school updates…) is also pushed to the person's devices by convex/jamii/core/pushSend.ts.
 * One subscription per device serves every Jamii app on it (Jamii, Onea, GetGo, Jamii Market…), since they
 * are one website with one account. Off until VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set.
 */
import { v } from "convex/values";
import { z } from "zod";
import { env, internalMutation, internalQuery } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { parse, requireUser } from "../kit";
import type { Handler } from "../kit";

const SUB = z.object({
  endpoint: z.string().url().max(800).refine((u) => u.startsWith("https://"), "Push address must be https"),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(80) }),
  app: z.string().max(90).optional(),
});
const MAX_DEVICES = 10, BATCH = 100;

export const routes: Record<string, Handler> = {
  "GET /push/key": async () => ({ json: { key: env.VAPID_PUBLIC_KEY ?? null } }),
  "POST /push/subscribe": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(SUB, req.body);
    await ctx.runMutation(internal.jamii.core.push.save, { userId, endpoint: b.endpoint, p256dh: b.keys.p256dh, auth: b.keys.auth, app: b.app, ua: (req.headers.get("user-agent") ?? "").slice(0, 160) || undefined });
    return { json: { ok: true } };
  },
  "POST /push/unsubscribe": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const { endpoint } = parse(z.object({ endpoint: z.string().max(800) }), req.body);
    await ctx.runMutation(internal.jamii.core.push.drop, { endpoint, userId });
    return { json: { ok: true } };
  },
  "GET /push/devices": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.core.push.devices, { userId: await requireUser(ctx, req) }) }),
};

export const save = internalMutation({
  args: { userId: v.id("ttUsers"), endpoint: v.string(), p256dh: v.string(), auth: v.string(), app: v.optional(v.string()), ua: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    // the same device may have belonged to someone else before: it now belongs to whoever is signed in
    for (const old of await ctx.db.query("ttPushSubs").withIndex("by_endpoint", (q) => q.eq("endpoint", a.endpoint)).take(5)) await ctx.db.delete("ttPushSubs", old._id);
    const mine = await ctx.db.query("ttPushSubs").withIndex("by_userId", (q) => q.eq("userId", a.userId)).take(50);
    for (const x of mine.slice(0, Math.max(0, mine.length - (MAX_DEVICES - 1)))) await ctx.db.delete("ttPushSubs", x._id);
    await ctx.db.insert("ttPushSubs", a);
    return null;
  },
});

export const drop = internalMutation({
  args: { endpoint: v.string(), userId: v.optional(v.id("ttUsers")) },
  returns: v.null(),
  handler: async (ctx, a) => {
    for (const s of await ctx.db.query("ttPushSubs").withIndex("by_endpoint", (q) => q.eq("endpoint", a.endpoint)).take(5)) if (!a.userId || s.userId === a.userId) await ctx.db.delete("ttPushSubs", s._id);
    return null;
  },
});

export const devices = internalQuery({
  args: { userId: v.id("ttUsers") },
  returns: v.object({ on: v.boolean(), items: v.array(v.object({ endpoint: v.string(), app: v.union(v.string(), v.null()), ua: v.union(v.string(), v.null()), since: v.number() })) }),
  handler: async (ctx, a) => {
    const items = (await ctx.db.query("ttPushSubs").withIndex("by_userId", (q) => q.eq("userId", a.userId)).take(MAX_DEVICES)).map((s) => ({ endpoint: s.endpoint, app: s.app ?? null, ua: s.ua ?? null, since: s._creationTime }));
    return { on: !!env.VAPID_PUBLIC_KEY && !!env.VAPID_PRIVATE_KEY, items };
  },
});

const NOTE = v.object({ title: v.string(), body: v.union(v.string(), v.null()), link: v.union(v.string(), v.null()), tag: v.string(), subs: v.array(v.object({ endpoint: v.string(), p256dh: v.string(), auth: v.string() })) });

/** Notices written since the last run, each with the devices of its person. `last` is null before the first run. */
export const pending = internalQuery({
  args: {},
  returns: v.object({ last: v.union(v.number(), v.null()), items: v.array(NOTE), queued: v.array(v.id("ttPushQueue")) }),
  handler: async (ctx) => {
    const cur = await ctx.db.query("ttPushCursor").withIndex("by_key", (q) => q.eq("key", "notices")).unique();
    if (!cur) return { last: null, items: [], queued: [] };
    const notes = await ctx.db.query("ttNotices").withIndex("by_creation_time", (q) => q.gt("_creationTime", cur.at)).take(BATCH);
    const items = [], subsOf = new Map<string, { endpoint: string; p256dh: string; auth: string }[]>();
    for (const n of notes) {
      if (!subsOf.has(n.userId)) subsOf.set(n.userId, (await ctx.db.query("ttPushSubs").withIndex("by_userId", (q) => q.eq("userId", n.userId)).take(MAX_DEVICES)).map((s) => ({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth })));
      const subs = subsOf.get(n.userId) ?? [];
      if (subs.length) items.push({ title: n.title, body: n.body ?? null, link: n.link ?? null, tag: n._id, subs });
    }
    // chat messages, reactions and calls (Jamii Chat) wait in ttPushQueue
    const queued = [];
    for (const q of await ctx.db.query("ttPushQueue").take(BATCH)) {
      queued.push(q._id);
      if (!subsOf.has(q.userId)) subsOf.set(q.userId, (await ctx.db.query("ttPushSubs").withIndex("by_userId", (x) => x.eq("userId", q.userId)).take(MAX_DEVICES)).map((x) => ({ endpoint: x.endpoint, p256dh: x.p256dh, auth: x.auth })));
      const subs = subsOf.get(q.userId) ?? [];
      if (subs.length) items.push({ title: q.title, body: q.body ?? null, link: q.link ?? null, tag: q.tag ?? q._id, subs });
    }
    return { last: notes.length ? notes[notes.length - 1]._creationTime : cur.at, items, queued };
  },
});

export const advance = internalMutation({
  args: { at: v.number(), queued: v.optional(v.array(v.id("ttPushQueue"))) },
  returns: v.null(),
  handler: async (ctx, a) => {
    for (const id of a.queued ?? []) if (await ctx.db.get("ttPushQueue", id)) await ctx.db.delete("ttPushQueue", id);
    const cur = await ctx.db.query("ttPushCursor").withIndex("by_key", (q) => q.eq("key", "notices")).unique();
    if (!cur) await ctx.db.insert("ttPushCursor", { key: "notices", at: a.at });
    else if (a.at > cur.at) await ctx.db.patch("ttPushCursor", cur._id, { at: a.at });
    return null;
  },
});

/** Push is off: the waiting chat pushes are dropped, so the queue does not grow. */
export const clearQueue = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => { for (const q of await ctx.db.query("ttPushQueue").take(500)) await ctx.db.delete("ttPushQueue", q._id); return null; },
});