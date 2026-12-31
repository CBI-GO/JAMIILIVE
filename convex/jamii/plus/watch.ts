// 32. NEW FILE: convex/jamii/plus/watch.ts
/**
 * Batch 12 — watching and listening.
 *   GET/PUT /me/parental            age limit for Netiplay, enforced by the server (changing it needs the account PIN)
 *   POST /live/videos/:id/progress   where I stopped in a Jamii Live video (any device can resume)
 *   GET  /live/continue              Jamii Live videos and Netiplay titles to carry on watching
 *   GET  /live/health                for station owners: "not playing" reports, live streams and replays
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { Handlers } from "../core/area";
import { askArgs, read, runRead, runWrite, write } from "../core/area";
import { internal } from "../../_generated/api";
import type { Routes } from "../kit";
import { parse, requireUser } from "../kit";
import { bad, checkPin } from "../lib";
import { AGES, ageAllowed, ageLimitOf, gated, getPref, rowOf, setPref } from "./common";

const day = (offset = 0) => new Date(Date.now() + 3 * 3600_000 - offset * 864e5).toISOString().slice(0, 10);
const progKey = (videoId: string) => `vp:${videoId}`;

export const handlers: Handlers = gated("watch", {
  "POST /live/videos/:id/progress": write("user", async (ctx, r) => {
    const x = await rowOf(ctx, "ttSocialVideos", r.params.id, "That video"), b = r.body(z.object({ at: z.number().min(0).max(1e6), dur: z.number().min(0).max(1e6) }));
    const old = await ctx.db.query("ttSocialMine").withIndex("by_userId_and_kind_and_target", (q) => q.eq("userId", r.userId).eq("kind", "vprog").eq("target", x._id)).first();
    const data = JSON.stringify({ at: Math.round(b.at), dur: Math.round(b.dur), ms: Date.now() });
    if (old) await ctx.db.patch("ttSocialMine", old._id, { data }); else await ctx.db.insert("ttSocialMine", { userId: r.userId, kind: "vprog", target: x._id, data });
    return { ok: true, key: progKey(x._id) };
  }),
  "GET /live/continue": read("user", async (ctx, r) => {
    const limit = await ageLimitOf(ctx, r.userId), videos = [], titles: Array<{ id: string; title: string; cover: string | null; at: number; dur: number; link: string }> = [];
    for (const m of await ctx.db.query("ttSocialMine").withIndex("by_userId_and_kind_and_target", (q) => q.eq("userId", r.userId).eq("kind", "vprog")).take(200)) {
      const p = JSON.parse(m.data ?? "{}") as { at?: number; dur?: number; ms?: number }, id = ctx.db.normalizeId("ttSocialVideos", m.target), x = id ? await ctx.db.get("ttSocialVideos", id) : null;
      if (!x || x.status !== "active" || !p.dur || (p.at ?? 0) / p.dur > 0.95 || (p.at ?? 0) < 5) continue;
      videos.push({ id: x._id, title: x.title, cover: x.coverUrl ?? null, at: p.at ?? 0, dur: p.dur, updated: p.ms ?? 0, link: `/live/v/${x._id}?t=${Math.floor(p.at ?? 0)}` });
    }
    for (const p of await ctx.db.query("ttNpProgress").withIndex("by_userId_and_updated", (q) => q.eq("userId", r.userId)).order("desc").take(30)) {
      const t = await ctx.db.get("ttNpTitles", p.titleId);
      if (!t || t.status !== "live" || !p.dur || p.at / p.dur > 0.95 || !ageAllowed(t.age, limit)) continue;
      if (titles.some((x) => x.id === t._id)) continue;
      titles.push({ id: t._id, title: t.title, cover: t.poster ?? null, at: p.at, dur: p.dur, link: `/netiplay/watch/${t._id}${p.episodeId ? `?ep=${p.episodeId}` : ""}` });
    }
    return { videos: videos.sort((a, b) => b.updated - a.updated).slice(0, 20), titles: titles.slice(0, 20) };
  }),
  "GET /live/health": read("user", async (ctx, r) => {
    const channels = await ctx.db.query("ttSocialChannels").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(20), since = day(14), today = day();
    const out = [];
    for (const c of channels) {
      const reports = (await ctx.db.query("ttSocialMine").withIndex("by_kind_and_target", (q) => q.eq("kind", "broken").eq("target", c._id)).take(1000)).filter((x) => (x.data ?? "") >= since);
      const byDay = new Map<string, number>(); for (const x of reports) byDay.set(x.data!, (byDay.get(x.data!) ?? 0) + 1);
      const replays = (await ctx.db.query("ttSocialVideos").withIndex("by_channelId", (q) => q.eq("channelId", c._id)).order("desc").take(10)).map((x) => ({ id: x._id, title: x.title, views: x.views, link: `/live/v/${x._id}`, at: new Date(x._creationTime).toISOString() }));
      const today_n = byDay.get(today) ?? 0;
      out.push({
        id: c._id, name: c.name, kind: c.kind, has_stream: !!(c.ownStream || c.streamUrl || c.listenUrl), status: c.status,
        reports_today: today_n, reports_14d: reports.length, by_day: [...byDay].sort((a, b) => a[0].localeCompare(b[0])).map(([d, n]) => ({ day: d, n })),
        health: !(c.ownStream || c.streamUrl || c.listenUrl) ? "no_stream" : today_n >= 3 ? "down" : today_n > 0 ? "check" : "ok", replays,
      });
    }
    const streams = [];
    for (const status of ["live", "ready", "ended"]) for (const s of await ctx.db.query("ttSocialStreams").withIndex("by_userId_and_status", (q) => q.eq("userId", r.userId).eq("status", status)).order("desc").take(10))
      streams.push({ id: s._id, title: s.title, status: s.status, viewers: s.viewers, peak: s.peak, likes: s.likes, started_at: s.startedAt ?? null, ended_at: s.endedAt ?? null, replay: s.replayId ? `/live/v/${s.replayId}` : null, rtmp_ready: !!s.rtmpUrl });
    return { channels: out, streams };
  }),
});

// ---------------- parental controls (PIN needed, so a child cannot lift the limit) ----------------
export const parental = internalQuery({ args: { userId: v.id("ttUsers") }, handler: async (ctx, a) => ({ limit: await getPref(ctx, a.userId, "age_limit"), ages: AGES }) });
export const setParental = internalMutation({
  args: { userId: v.id("ttUsers"), limit: v.union(v.string(), v.null()) },
  handler: async (ctx, a) => {
    await setPref(ctx, a.userId, "age_limit", a.limit);
    await ctx.db.insert("ttAudit", { userId: a.userId, action: a.limit ? "parental.on" : "parental.off", entity: "user", entityId: a.userId, meta: JSON.stringify({ limit: a.limit }) });
    return { limit: a.limit };
  },
});
export const parentalRoutes: Routes = {
  "GET /me/parental": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.plus.watch.parental, { userId: await requireUser(ctx, req) }) }),
  "PUT /me/parental": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ limit: z.enum(AGES).nullable(), pin: z.string().max(6) }), req.body);
    const pinHash = await ctx.runQuery(internal.jamii.accounts.pinHashFor, { userId });
    if (!pinHash) throw bad("Set a PIN first (Settings → Change PIN), so only you can change this.", "NO_PIN");
    if (!(await checkPin(b.pin, pinHash))) throw bad("Your PIN is wrong", "BAD_PIN");
    return { json: await ctx.runMutation(internal.jamii.plus.watch.setParental, { userId, limit: b.limit }) };
  },
};

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });