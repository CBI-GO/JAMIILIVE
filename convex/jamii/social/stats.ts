// 4. NEW convex/jamii/social/stats.ts
/**
 * Counting for the Leaders page (social/leaders.ts). Every like, share, follow, endorsement, view, sale and sound use
 * adds to the thing's row for today, this week, this month and all time, and to its owner's rows (the creator, the
 * business or the station), so "who is leading" is one quick look-up.
 *
 * Fair counting: your own things never count for you; a person counts once per day per thing for views and plays;
 * example (demo) content and suspended people never count.
 */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { nairobiDay } from "../kit";

export type Field = "views" | "likes" | "shares" | "follows" | "endorse" | "sales" | "uses" | "plays";
export const FIELDS: Field[] = ["views", "likes", "shares", "follows", "endorse", "sales", "uses", "plays"];
/** "Most active overall": a like is worth 3 views, a share 5, an endorsement 10 … */
export const WEIGHT: Record<Field, number> = { views: 1, likes: 3, shares: 5, follows: 2, endorse: 10, sales: 4, uses: 3, plays: 1 };
/** Things that have rows. */
export const KINDS = ["u", "post", "v", "shop", "item", "ch", "sound", "ev"] as const;
export type Kind = (typeof KINDS)[number];
const ZERO = { views: 0, likes: 0, shares: 0, follows: 0, endorse: 0, sales: 0, uses: 0, plays: 0, score: 0 };

/** The period keys of a moment: today, this week (from Monday), this month, all time. */
export function periodKeys(ms = Date.now()): { day: string; week: string; month: string; all: string } {
  const day = nairobiDay(ms), d = new Date(`${day}T00:00:00Z`), wd = (d.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(d.getTime() - wd * 864e5), thursday = new Date(monday.getTime() + 3 * 864e5), y = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(y, 0, 1)) / (7 * 864e5)) + 1;
  return { day, week: `w${y}-${String(week).padStart(2, "0")}`, month: `m${day.slice(0, 7)}`, all: "all" };
}
/** The same keys for the period before (yesterday, last week, last month), for the ↑ ↓ arrows. */
export function previousKeys(ms = Date.now()) {
  const now = periodKeys(ms), y = periodKeys(ms - 864e5), w = periodKeys(ms - 7 * 864e5), d = new Date(ms + 3 * 3600_000);
  const lastMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 0, 12));
  return { day: y.day, week: w.week, month: periodKeys(lastMonth.getTime() - 3 * 3600_000).month, all: now.all };
}

type Owner = { kind: Kind; target: string; userId: Id<"ttUsers"> | null; demo: boolean; owner: string | null };
/** What a target is, who made it, and who gets the credit. Null when it is not something we count. */
export async function ownerOf(ctx: QueryCtx, target: string): Promise<Owner | null> {
  const [k, id] = target.split(":") as [string, string];
  if (!id) return null;
  if (k === "u") { const x = ctx.db.normalizeId("ttUsers", id), u = x ? await ctx.db.get("ttUsers", x) : null; return u ? { kind: "u", target, userId: u._id, demo: !!u.isDemo || u.status !== "active", owner: null } : null; }
  if (k === "post") {
    const x = ctx.db.normalizeId("ttSocialPosts", id), p = x ? await ctx.db.get("ttSocialPosts", x) : null;
    return p ? { kind: "post", target, userId: p.userId, demo: !!p.isDemo || p.hidden, owner: p.shopId ? `shop:${p.shopId}` : p.channelId ? `ch:${p.channelId}` : `u:${p.userId}` } : null;
  }
  if (k === "v") { const x = ctx.db.normalizeId("ttSocialVideos", id), p = x ? await ctx.db.get("ttSocialVideos", x) : null; return p ? { kind: "v", target, userId: p.userId, demo: !!p.isDemo || p.status !== "active", owner: p.channelId ? `ch:${p.channelId}` : `u:${p.userId}` } : null; }
  if (k === "shop") { const x = ctx.db.normalizeId("ttMarketShops", id), s = x ? await ctx.db.get("ttMarketShops", x) : null; return s ? { kind: "shop", target, userId: s.ownerId, demo: !!s.isDemo || s.status !== "verified", owner: null } : null; }
  if (k === "item") { const x = ctx.db.normalizeId("ttMarketItems", id), i = x ? await ctx.db.get("ttMarketItems", x) : null, s = i ? await ctx.db.get("ttMarketShops", i.shopId) : null; return i && s ? { kind: "item", target, userId: s.ownerId, demo: !!s.isDemo || !!(i as { isDemo?: boolean }).isDemo, owner: `shop:${s._id}` } : null; }
  if (k === "ch") { const x = ctx.db.normalizeId("ttSocialChannels", id), c = x ? await ctx.db.get("ttSocialChannels", x) : null; return c ? { kind: "ch", target, userId: c.ownerId ?? null, demo: c.status !== "active", owner: null } : null; }
  if (k === "sound") { const x = ctx.db.normalizeId("ttSocialSounds", id), s = x ? await ctx.db.get("ttSocialSounds", x) : null; return s ? { kind: "sound", target, userId: s.userId, demo: !!s.isDemo || s.status !== "active", owner: `u:${s.userId}` } : null; }
  if (k === "ev") { const x = ctx.db.normalizeId("ttEventsEvents", id), e = x ? await ctx.db.get("ttEventsEvents", x) : null; return e ? { kind: "ev", target, userId: e.creatorId, demo: !!(e as { isDemo?: boolean }).isDemo || e.status !== "active", owner: null } : null; }
  return null;
}

async function add(ctx: MutationCtx, kind: string, target: string, field: Field, by: number, ms: number) {
  for (const day of Object.values(periodKeys(ms))) {
    const row = await ctx.db.query("ttStatDays").withIndex("by_target_and_day", (q) => q.eq("target", target).eq("day", day)).first();
    const next = Math.max(0, (row?.[field] ?? 0) + by), score = Math.max(0, (row?.score ?? 0) + (next - (row?.[field] ?? 0)) * WEIGHT[field]);
    if (row) await ctx.db.patch("ttStatDays", row._id, { [field]: next, score });
    else if (by > 0) await ctx.db.insert("ttStatDays", { ...ZERO, target, kind, day, [field]: next, score });
  }
}

/**
 * Count something that happened to `target` (and credit its owner). `actor`: the person who did it (skipped when it is
 * their own thing; views and plays count once a day per person). Never throws: counting must not break the action.
 */
export async function tally(ctx: MutationCtx, target: string, field: Field, by = 1, actor?: Id<"ttUsers"> | null, ms = Date.now()) {
  try {
    if (!by) return;
    const o = await ownerOf(ctx, target);
    if (!o || o.demo) return;
    if (actor && o.userId === actor) return; // your own likes, views and follows never lift you
    if (actor && (field === "views" || field === "plays") && by > 0) {
      const key = `${nairobiDay(ms)}|${actor}|${target}|${field}`;
      if (await ctx.db.query("ttStatSeen").withIndex("by_key", (q) => q.eq("key", key)).first()) return;
      await ctx.db.insert("ttStatSeen", { key });
    }
    await add(ctx, o.kind, target, field, by, ms);
    if (o.owner && o.owner !== target) {
      const ow = await ownerOf(ctx, o.owner);
      if (ow && !ow.demo) await add(ctx, ow.kind, o.owner, field, by, ms);
    }
  } catch { /* counting never stops the real action */ }
}

/** Every day: forget the "counted once" marks older than two days. */
export const clean = internalMutation({
  args: {}, returns: v.number(),
  handler: async (ctx) => {
    const before = nairobiDay(Date.now() - 2 * 864e5); let n = 0;
    for (const s of await ctx.db.query("ttStatSeen").withIndex("by_key", (q) => q.lt("key", before)).take(4000)) { await ctx.db.delete("ttStatSeen", s._id); n++; }
    return n;
  },
});

export type StatRow = Doc<"ttStatDays">;