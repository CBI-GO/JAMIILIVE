/**
 * Creator Studio, moderation, the TV and radio programme guide, radio favourites and alarms, and the owner's media desk.
 * Nothing here moves money. Owner-only parts check the admin role.
 */
import { tally } from "./stats";
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import * as S from "./core";

const { OK, ID } = S, HOUR = 36e5, EAT = 3 * HOUR;
const TEXT = z.string().trim();
const LINK0 = z.string().trim().max(2000).refine((u) => !u || /^https:\/\/[^\s"'<>]+\.[^\s"'<>]+$/.test(u), "Use an https link").optional();
type Channel = Doc<"ttSocialChannels">;
type Prog = Doc<"ttSocialPrograms">;

const mustAdmin = (r: Ask) => { if (!r.isAdmin) throw fail(403, "Owner only", "FORBIDDEN"); };
const day = (at: number) => new Date(at + EAT).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => day(Date.parse(`${d}T12:00:00+03:00`) + n * 24 * HOUR);
const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const hhmm = (at: number) => new Date(at + EAT).toISOString().slice(11, 16);
const restricted = async (ctx: QueryCtx, u: Id<"ttUsers">) => (await ctx.db.query("ttSocialFlags").withIndex("by_userId_and_kind", (q) => q.eq("userId", u).eq("kind", "restrict")).take(20)).some((f) => f.status === "on" && (f.data ?? "") > new Date().toISOString());

// ---------- my saved things (one small table for many kinds) ----------
const mine = (ctx: QueryCtx, u: Id<"ttUsers">, kind: string, target: string) => ctx.db.query("ttSocialMine").withIndex("by_userId_and_kind_and_target", (q) => q.eq("userId", u).eq("kind", kind).eq("target", target)).first();
const mineAll = (ctx: QueryCtx, u: Id<"ttUsers">, kind: string, n = 200) => ctx.db.query("ttSocialMine").withIndex("by_userId_and_kind_and_target", (q) => q.eq("userId", u).eq("kind", kind)).take(n);
async function setMine(ctx: MutationCtx, u: Id<"ttUsers">, kind: string, target: string, on: boolean, extra: { data?: string; n?: number } = {}) {
  const old = await mine(ctx, u, kind, target);
  if (!on) { if (old) await ctx.db.delete("ttSocialMine", old._id); return; }
  if (old) await ctx.db.patch("ttSocialMine", old._id, extra); else await ctx.db.insert("ttSocialMine", { userId: u, kind, target, ...extra });
}

// ---------- programme guide: weekly slots turned into dated programmes ----------
type Slot = { is_reminder?: boolean; remind_minutes?: number | null; id: string; program_id: Id<"ttSocialPrograms">; title: string; description: string | null; channel_id: Id<"ttSocialChannels">; channel_name: string; channel_kind: string; programme_type: string; starts_at: string; ends_at: string; presenter_names: string[]; is_favourite: boolean };
function slotsOn(p: Prog, c: Channel, d: string, favs: Set<string>, rems: Map<string, number> = new Map()): Slot | null {
  if (!p.days.includes(weekday(d))) return null;
  const a = Date.parse(`${d}T${p.from}:00+03:00`); let b = Date.parse(`${d}T${p.to}:00+03:00`); if (b <= a) b += 24 * HOUR;
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return { id: `${p._id}.${d}`, program_id: p._id, title: p.title, description: p.about ?? null, channel_id: c._id, channel_name: c.name, channel_kind: c.kind, programme_type: c.category, starts_at: new Date(a).toISOString(), ends_at: new Date(b).toISOString(), presenter_names: (p.host ?? "").split(",").map((x) => x.trim()).filter(Boolean), is_favourite: favs.has(p._id), is_reminder: rems.has(p._id), remind_minutes: rems.get(p._id) ?? null };
}
async function guideFor(ctx: QueryCtx, from: string, days: number, me: Id<"ttUsers"> | undefined, only?: Id<"ttSocialChannels">) {
  const chans = new Map((await ctx.db.query("ttSocialChannels").withIndex("by_status_and_rank", (q) => q.eq("status", "active")).take(500)).map((c) => [c._id as string, c]));
  const favs = new Set(me ? (await mineAll(ctx, me, "prog", 500)).map((x) => x.target) : []);
  const rems = new Map(me ? (await mineAll(ctx, me, "remind", 500)).map((x) => [x.target, x.n ?? 10] as [string, number]) : []);
  const progs = only ? await ctx.db.query("ttSocialPrograms").withIndex("by_channelId", (q) => q.eq("channelId", only)).take(300) : await ctx.db.query("ttSocialPrograms").take(3000);
  const out: Slot[] = [];
  for (let i = 0; i < days; i++) { const d = addDays(from, i); for (const p of progs) { const c = chans.get(p.channelId); const s = c ? slotsOn(p, c, d, favs, rems) : null; if (s) out.push(s); } }
  return { out: out.sort((a, b) => a.starts_at.localeCompare(b.starts_at)), chans: [...chans.values()], favs };
}
const progOf = async (ctx: QueryCtx, id: string) => { const x = ctx.db.normalizeId("ttSocialPrograms", id.split(".")[0]), p = x ? await ctx.db.get("ttSocialPrograms", x) : null; if (!p) throw fail(404, "Programme not found", "NOT_FOUND"); return p; };
const chanOf = async (ctx: QueryCtx, id: string) => { const x = ctx.db.normalizeId("ttSocialChannels", id), c = x ? await ctx.db.get("ttSocialChannels", x) : null; if (!c) throw fail(404, "Station not found", "NOT_FOUND"); return c; };
const authorised = (c: Channel) => c.rights ?? (!!c.dirKey && !!(c.listenUrl || c.ownStream || c.streamUrl));
const nowOut = (n: Doc<"ttSocialNowPlaying">, name?: string) => ({ channel_id: n.channelId, channel_name: name ?? null, title: n.title ?? null, artist: n.artist ?? null, programme_title: n.programmeTitle ?? null, presenter: n.presenter ?? null, updated_at: n.at });

// ---------- Creator Studio ----------
const LANGS = ["en", "sw", "ki", "luo", "kln", "kam", "luy", "so"] as const;
const spammy = (t: string) => (t.match(/https?:\/\//g) ?? []).length > 3 || /(.)\1{9,}/.test(t) || /(whatsapp|call|sms)\s*0?7\d{8}.*(win|prize|loan)/i.test(t);
async function publish(ctx: MutationCtx, d: Doc<"ttSocialStudio">) {
  if (await restricted(ctx, d.userId)) throw fail(403, "Your account can't post right now", "RESTRICTED");
  const tags = S.tagsIn(d.body), id = await ctx.db.insert("ttSocialPosts", { userId: d.userId, body: d.body, media: [], likes: 0, comments: 0, hidden: false, personal: true, tags: tags.length ? tags : undefined });
  await ctx.db.patch("ttSocialStudio", d._id, { status: "published", postId: id, at: new Date().toISOString() });
  return id;
}
const studioOut = (d: Doc<"ttSocialStudio">) => ({ id: d._id, body: d.body, language: d.language, status: d.status, kind: d.kind ?? "post", scheduled_at: d.status === "scheduled" ? d.at ?? null : null, post_id: d.postId ?? null, created_at: new Date(d._creationTime).toISOString() });
const studioOf = async (ctx: QueryCtx, r: Ask) => { const x = ctx.db.normalizeId("ttSocialStudio", r.params.id), d = x ? await ctx.db.get("ttSocialStudio", x) : null; if (!d || d.userId !== r.userId) throw fail(404, "Post not found", "NOT_FOUND"); return d; };
const studioBody = z.object({ body: TEXT.min(1, "Write something").max(2000), status: z.enum(["published", "draft", "scheduled"]).default("published"), language: z.enum(LANGS).default("en"), scheduledAt: z.string().datetime({ offset: true }).optional() });
async function saveStudio(ctx: MutationCtx, r: Ask, b: z.output<typeof studioBody>, kind?: string) {
  let status: string = b.status; const review = spammy(b.body); if (review && status === "published") status = "draft";
  if (status === "scheduled") { if (!b.scheduledAt || Date.parse(b.scheduledAt) < Date.now() - 60_000) throw fail(400, "Pick a time in the future", "BAD_TIME"); if (Date.parse(b.scheduledAt) - Date.now() > 90 * 24 * HOUR) throw fail(400, "Schedule within 90 days", "BAD_TIME"); }
  const n = (await ctx.db.query("ttSocialStudio").withIndex("by_userId", (q) => q.eq("userId", r.userId).gt("_creationTime", Date.now() - 600_000)).take(30)).length; if (n >= 10) throw fail(400, "You are posting too fast. Wait a few minutes.", "TOO_FAST");
  const d = (await ctx.db.get("ttSocialStudio", await ctx.db.insert("ttSocialStudio", { userId: r.userId, body: b.body, language: b.language, status, kind, at: status === "scheduled" ? new Date(b.scheduledAt!).toISOString() : undefined })))!;
  const postId = status === "published" ? await publish(ctx, d) : null;
  return created({ post: { ...studioOut(d), status, post_id: postId }, reviewSuggested: review });
}

// ---------- reports, appeals, organisation checks ----------
const flagOf = async (ctx: QueryCtx, id: string, kind: string) => { const x = ctx.db.normalizeId("ttSocialFlags", id), f = x ? await ctx.db.get("ttSocialFlags", x) : null; if (!f || f.kind !== kind) throw fail(404, "Not found", "NOT_FOUND"); return f; };
const openFlags = (ctx: QueryCtx, kind: string) => ctx.db.query("ttSocialFlags").withIndex("by_kind_and_status", (q) => q.eq("kind", kind).eq("status", "open")).order("desc").take(100);
const json = <T,>(s: string | undefined, d: T): T => { try { return s ? (JSON.parse(s) as T) : d; } catch { return d; } };

export const handlers: Handlers = {
  // ---------- radio and programme guide ----------
  "GET /radio/guide": read("guest", async (ctx, r) => {
    const q = r.query(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), view: z.enum(["day", "week"]).default("day"), programme: z.string().max(80).optional(), station: z.string().max(80).optional() }));
    const date = q.date ?? day(Date.now()), now = Date.now(), want = (q.programme ?? "").toLowerCase().trim(), at = (q.station ?? "").toLowerCase().trim();
    const hit = (s: Slot) => (!want || s.title.toLowerCase().includes(want)) && (!at || s.channel_name.toLowerCase().includes(at));
    const g = await guideFor(ctx, date, q.view === "week" ? 7 : 1, r.me), soon = await guideFor(ctx, addDays(day(now), -1), 3, r.me);
    const items = g.out.filter(hit).slice(0, 400), around = soon.out.filter(hit);
    return { date, view: q.view, timezone: "Africa/Nairobi", items, current: around.filter((s) => Date.parse(s.starts_at) <= now && Date.parse(s.ends_at) > now).slice(0, 20), next: around.filter((s) => Date.parse(s.starts_at) > now).slice(0, 12), favourites: [...g.favs], favouriteItems: g.out.filter((s) => s.is_favourite), stations: g.chans.filter((c) => c.kind === "tv" || c.kind === "radio").map((c) => ({ id: c._id, name: c.name, kind: c.kind })) };
  }),
  "POST /radio/programmes/:id/favourite": write("user", async (ctx, r) => { const p = await progOf(ctx, r.params.id), b = r.body(S.ON); await setMine(ctx, r.userId, "prog", p._id, b.on); return { favourite: b.on }; }),
  // a listener says a station or channel will not play: the owner's desk hears about it once per person per day
  "POST /radio/stations/:id/broken": write("user", async (ctx, r) => {
    const c = await chanOf(ctx, r.params.id), b = r.body(z.object({ problem: z.enum(["no_sound", "wont_load", "keeps_stopping", "wrong_station", "other"]).default("wont_load"), note: TEXT.max(300).optional() })), today = day(Date.now());
    const old = await mine(ctx, r.userId, "broken", c._id);
    if (old?.data === today) return { ok: true, already: true };
    if (old) await ctx.db.patch("ttSocialMine", old._id, { data: today }); else await ctx.db.insert("ttSocialMine", { userId: r.userId, kind: "broken", target: c._id, data: today });
    const reports = (await ctx.db.query("ttSocialMine").withIndex("by_kind_and_target", (q) => q.eq("kind", "broken").eq("target", c._id)).take(500)).filter((x) => x.data === today).length;
    await ctx.db.insert("ttAudit", { userId: r.userId, action: "media.stream_broken", entity: "channel", entityId: c._id, meta: JSON.stringify({ problem: b.problem, note: b.note ?? null }) });
    // the owner hears on the 1st, 3rd and 10th report of the day, not on every one
    if ([1, 3, 10].includes(reports)) for (const u of (await ctx.db.query("ttUsers").withIndex("by_phone").take(5000)).filter((x) => x.roles.includes("admin")).slice(0, 10))
      await ctx.db.insert("ttNotices", { userId: u._id, title: `${c.name} may be down`, body: `${reports} listener${reports > 1 ? "s" : ""} reported it today (${b.problem.replace(/_/g, " ")}).`, link: `/live/c/${c._id}` });
    return { ok: true, already: false };
  }),
  "POST /radio/programmes/:id/reminder": write("user", async (ctx, r) => { const p = await progOf(ctx, r.params.id), b = r.body(z.object({ enabled: z.boolean().default(true), remind_minutes: z.number().int().min(0).max(120).default(10) })); await setMine(ctx, r.userId, "remind", p._id, b.enabled, { n: b.remind_minutes }); return { reminder: b.enabled, remind_minutes: b.remind_minutes }; }),
  "GET /radio/me": read("guest", async (ctx, r) => {
    if (!r.me) return { favourites: [], history: [], alarms: [] };
    const name = async (id: string) => { const x = ctx.db.normalizeId("ttSocialChannels", id); return x ? (await ctx.db.get("ttSocialChannels", x))?.name ?? "Station" : "Station"; };
    const favourites = []; for (const f of await mineAll(ctx, r.me, "radio", 100)) favourites.push({ id: f.target, name: await name(f.target) });
    const hist = (await ctx.db.query("ttSocialMine").withIndex("by_userId_and_kind_and_target", (q) => q.eq("userId", r.me!).eq("kind", "heard")).take(200)).sort((a, b) => (b.data ?? "").localeCompare(a.data ?? "")).slice(0, 20), history = [];
    for (const h of hist) history.push({ id: h._id, channel_id: h.target, name: await name(h.target), listened_at: h.data ?? null, seconds: h.n ?? 0 });
    return { favourites, history, alarms: (await mineAll(ctx, r.me, "alarm", 20)).map((a) => ({ id: a._id, channel_id: a.target, ...json(a.data, {}) })) };
  }),
  "POST /radio/favourites/:channelId": write("user", async (ctx, r) => { const c = await chanOf(ctx, r.params.channelId), b = r.body(S.ON); await setMine(ctx, r.userId, "radio", c._id, b.on); return { favourite: b.on }; }),
  "POST /radio/history/:channelId": write("user", async (ctx, r) => { const c = await chanOf(ctx, r.params.channelId), b = r.body(z.object({ duration_seconds: z.number().int().min(0).max(86400).default(0) })), old = await mine(ctx, r.userId, "heard", c._id); await setMine(ctx, r.userId, "heard", c._id, true, { data: new Date().toISOString(), n: (old?.n ?? 0) + b.duration_seconds }); return OK; }),
  "POST /radio/alarms": write("user", async (ctx, r) => {
    const b = r.body(z.object({ channel_id: ID, label: TEXT.max(40).default("Wake up"), time_local: z.string().regex(/^\d{2}:\d{2}$/, "Pick a time"), days: z.array(z.number().int().min(0).max(6)).min(1).max(7) })), c = await chanOf(ctx, b.channel_id);
    if ((await mineAll(ctx, r.userId, "alarm", 20)).length >= 10) throw fail(400, "You can keep up to 10 alarms", "TOO_MANY");
    const id = await ctx.db.insert("ttSocialMine", { userId: r.userId, kind: "alarm", target: c._id, data: JSON.stringify({ label: b.label, time_local: b.time_local, days: b.days }) });
    return created({ alarm: { id, channel_id: c._id, label: b.label, time_local: b.time_local, days: b.days } });
  }),
  // what a station page adds for radio (asked by routes.ts)
  "GET /live/channels/:id/radio#": read("guest", async (ctx, r) => {
    const c = await chanOf(ctx, r.params.id), g = await guideFor(ctx, day(Date.now()), 7, r.me, c._id), np = await ctx.db.query("ttSocialNowPlaying").withIndex("by_channelId", (q) => q.eq("channelId", c._id)).first();
    const now = Date.now(), on = g.out.find((s) => Date.parse(s.starts_at) <= now && Date.parse(s.ends_at) > now);
    return { stream_authorised: authorised(c), recording_allowed: !!c.recording, listen_url: c.listenUrl ?? c.ownStream ?? c.streamUrl ?? null, programmes: g.out.filter((s) => Date.parse(s.ends_at) > now).slice(0, 12), presenters: (await ctx.db.query("ttSocialPresenters").withIndex("by_channelId", (q) => q.eq("channelId", c._id)).take(30)).map((p) => ({ id: p._id, name: p.name, role: p.role ?? null, bio: p.bio ?? null, image_url: p.photoUrl ?? null })), nowPlaying: np ? nowOut(np, c.name) : on ? { channel_id: c._id, title: null, artist: null, programme_title: on.title, presenter: on.presenter_names.join(", ") || null } : null };
  }),

  // ---------- owner's media desk ----------
  "GET /admin/media": read("admin", async (ctx, r) => {
    mustAdmin(r);
    const chans = await ctx.db.query("ttSocialChannels").withIndex("by_status_and_rank").take(500), names = new Map(chans.map((c) => [c._id as string, c.name])), now = Date.now();
    const g = await guideFor(ctx, day(now), 2, undefined);
    return {
      channels: chans.map((c) => ({ id: c._id, kind: c.kind, country: c.country, name: c.name, logo_url: c.logoUrl ?? null, stream_type: /\.m3u8/.test(c.ownStream ?? c.streamUrl ?? "") ? "hls" : c.youtubeChannelId ? "youtube" : c.listenUrl ? "audio" : "website", stream_status: c.ownStream || c.streamUrl || c.listenUrl || c.youtubeChannelId ? "configured" : "no stream", stream_authorised: authorised(c), verified: c.status === "active", recording_allowed: !!c.recording })),
      programmes: g.out.filter((s) => Date.parse(s.ends_at) > now).slice(0, 80),
      presenters: (await ctx.db.query("ttSocialPresenters").take(300)).map((p) => ({ id: p._id, name: p.name, role: p.role ?? null, channel_name: names.get(p.channelId) ?? "" })),
      ads: (await ctx.db.query("ttSocialFlags").withIndex("by_kind_and_status", (q) => q.eq("kind", "mediaAd")).order("desc").take(100)).map((a) => ({ id: a._id, status: a.status, currency: "KES", ...json(a.data, {}) })),
      nowPlaying: (await ctx.db.query("ttSocialNowPlaying").take(200)).map((n) => nowOut(n, names.get(n.channelId))),
    };
  }),
  "POST /admin/media/channels": write("admin", async (ctx, r) => {
    mustAdmin(r);
    const b = r.body(z.object({ kind: z.enum(["tv", "radio"]), country: z.enum(["KE", "INTL"]).default("KE"), name: TEXT.min(2).max(80), short_name: TEXT.max(20).optional(), category: TEXT.max(30).default("news"), website: LINK0, stream_url: LINK0, listen_url: LINK0, youtube_channel_id: TEXT.max(40).optional(), logo_url: LINK0, cover_url: LINK0, stream_authorised: z.boolean().default(false), verified: z.boolean().default(false), recording_allowed: z.boolean().default(false), members_only: z.boolean().default(false), rank: z.coerce.number().int().min(1).max(10000).default(100), about: TEXT.max(600).optional() }).passthrough());
    const id = await ctx.db.insert("ttSocialChannels", { kind: b.kind, country: b.country, name: b.name, shortName: b.short_name || undefined, about: b.about || undefined, logoUrl: b.logo_url || undefined, coverUrl: b.cover_url || undefined, streamUrl: b.stream_url || undefined, youtubeChannelId: b.youtube_channel_id || undefined, website: b.website || undefined, listenUrl: b.listen_url || undefined, membersOnly: b.members_only, category: S.cat(b.category) ?? "other", rank: b.rank, status: b.verified ? "active" : "hidden", rights: b.stream_authorised, recording: b.recording_allowed });
    return created({ id });
  }),
  "POST /admin/media/programmes": write("admin", async (ctx, r) => {
    mustAdmin(r);
    const b = r.body(z.object({ channel_id: ID, title: TEXT.min(2).max(100), description: TEXT.max(600).optional(), starts_at: z.string().datetime({ offset: true }), ends_at: z.string().datetime({ offset: true }), presenter_names: z.array(TEXT.max(60)).max(6).default([]) })), c = await chanOf(ctx, b.channel_id);
    const a = Date.parse(b.starts_at), e = Date.parse(b.ends_at); if (e <= a || e - a > 24 * HOUR) throw fail(400, "End time must be after start, within 24 hours", "BAD_TIME");
    const id = await ctx.db.insert("ttSocialPrograms", { channelId: c._id, title: b.title, about: b.description || undefined, host: b.presenter_names.filter(Boolean).join(", ") || undefined, days: [weekday(day(a))], from: hhmm(a), to: hhmm(e) });
    return created({ id, repeats: "every week on this day" });
  }),
  "POST /admin/media/presenters": write("admin", async (ctx, r) => { mustAdmin(r); const b = r.body(z.object({ channel_id: ID, name: TEXT.min(2).max(60), role: TEXT.max(60).optional(), bio: TEXT.max(300).optional(), image_url: LINK0 })), c = await chanOf(ctx, b.channel_id); return created({ id: await ctx.db.insert("ttSocialPresenters", { channelId: c._id, name: b.name, role: b.role || undefined, bio: b.bio || undefined, photoUrl: b.image_url || undefined }) }); }),
  "PUT /admin/media/now-playing/:channelId": write("admin", async (ctx, r) => {
    mustAdmin(r);
    const c = await chanOf(ctx, r.params.channelId), b = r.body(z.object({ title: TEXT.max(120).optional(), artist: TEXT.max(80).optional(), programme_title: TEXT.max(100).optional(), presenter: TEXT.max(80).optional() }).passthrough()), old = await ctx.db.query("ttSocialNowPlaying").withIndex("by_channelId", (q) => q.eq("channelId", c._id)).first();
    const row = { channelId: c._id, title: b.title || undefined, artist: b.artist || undefined, programmeTitle: b.programme_title || undefined, presenter: b.presenter || undefined, at: new Date().toISOString() };
    if (old) await ctx.db.replace("ttSocialNowPlaying", old._id, row); else await ctx.db.insert("ttSocialNowPlaying", row); return OK;
  }),
  "POST /admin/media/ads": write("admin", async (ctx, r) => { mustAdmin(r); const b = r.body(z.object({ name: TEXT.min(2).max(80), placement: z.enum(["pre_roll", "mid_roll", "banner", "radio_spot"]), media_url: LINK0, click_url: LINK0, budget_minor: z.number().int().min(0).max(1e10).optional() })); return created({ id: await ctx.db.insert("ttSocialFlags", { kind: "mediaAd", userId: r.userId, reason: b.name, status: "draft", data: JSON.stringify(b) }) }); }),

  // ---------- Creator Studio ----------
  "GET /social/studio": read("user", async (ctx, r) => ({ posts: (await ctx.db.query("ttSocialStudio").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(100)).map(studioOut) })),
  "POST /social/studio/posts": write("user", async (ctx, r) => saveStudio(ctx, r, r.body(studioBody))),
  "PATCH /social/studio/posts/:id": write("user", async (ctx, r) => {
    const d = await studioOf(ctx, r), b = r.body(z.object({ status: z.enum(["published", "draft", "scheduled"]).optional(), body: TEXT.min(1).max(2000).optional(), scheduledAt: z.string().datetime({ offset: true }).optional() }));
    if (d.status === "published") throw fail(400, "This post is already out", "DONE");
    if (b.body) await ctx.db.patch("ttSocialStudio", d._id, { body: b.body });
    if (b.status === "published") return { post_id: await publish(ctx, (await ctx.db.get("ttSocialStudio", d._id))!) };
    if (b.status === "draft") await ctx.db.patch("ttSocialStudio", d._id, { status: "draft", at: undefined });
    if (b.status === "scheduled") { if (!b.scheduledAt || Date.parse(b.scheduledAt) < Date.now()) throw fail(400, "Pick a time in the future", "BAD_TIME"); await ctx.db.patch("ttSocialStudio", d._id, { status: "scheduled", at: new Date(b.scheduledAt).toISOString() }); }
    return OK;
  }),
  "DELETE /social/studio/posts/:id": write("user", async (ctx, r) => { const d = await studioOf(ctx, r); await ctx.db.delete("ttSocialStudio", d._id); return OK; }),
  "POST /social/announcements": write("user", async (ctx, r) => { const b = r.body(z.object({ body: TEXT.min(1).max(2000), scheduledAt: z.string().datetime({ offset: true }).optional() })); return saveStudio(ctx, r, { body: b.body, language: "en", status: b.scheduledAt ? "scheduled" : "published", scheduledAt: b.scheduledAt }, "announcement"); }),
  "GET /social/analytics": read("user", async (ctx, r) => {
    const posts = await ctx.db.query("ttSocialPosts").withIndex("by_userId_and_personal_and_hidden", (q) => q.eq("userId", r.userId).eq("personal", true).eq("hidden", false)).order("desc").take(60), out = [];
    for (const p of posts) { const w = (await ctx.db.query("ttSocialMine").withIndex("by_kind_and_target", (q) => q.eq("kind", "watch").eq("target", p._id)).take(300)).reduce((n, x) => n + (x.n ?? 0), 0); out.push({ id: p._id, title: (p.body ?? "Photo or video post").slice(0, 60), reach_count: p.views ?? 0, likes: p.likes, comments: p.comments, watch_seconds: w }); }
    return { totals: { posts: out.length, reach: out.reduce((n, x) => n + x.reach_count, 0), watch_seconds: out.reduce((n, x) => n + x.watch_seconds, 0) }, posts: out.sort((a, b) => b.reach_count - a.reach_count) };
  }),
  "GET /social/topics/trending": read("guest", async (ctx) => {
    const n = new Map<string, number>(); for (const p of await ctx.db.query("ttSocialPosts").order("desc").take(800)) if (!p.hidden && S.isOpen(p)) for (const t of p.tags ?? []) n.set(t, (n.get(t) ?? 0) + 1);
    return { items: [...n].sort((a, b) => b[1] - a[1]).slice(0, 20).map(([t, posts]) => ({ slug: t, label: t, posts })) };
  }),
  "POST /social/topics/:slug/subscribe": write("user", async (ctx, r) => { const t = r.params.slug.toLowerCase().replace(/^#/, "").slice(0, 40); if (t.length < 2) throw fail(400, "Pick a topic", "BAD_TOPIC"); await setMine(ctx, r.userId, "topic", t, true); await S.learn(ctx, r.userId, "follow", [`tag:${t}`]); return { following: true }; }),
  "GET /social/search": read("guest", async (ctx, r) => {
    const q = (r.query(z.object({ q: z.string().max(80).default("") })).q).toLowerCase().trim().replace(/^#/, ""); if (q.length < 2) return { q, posts: [], people: [] };
    const who = S.people(ctx), posts = [];
    for (const p of await ctx.db.query("ttSocialPosts").order("desc").take(1500)) { if (posts.length >= 20) break; if (!p.hidden && S.isOpen(p) && ((p.body ?? "").toLowerCase().includes(q) || (p.tags ?? []).includes(q))) posts.push({ id: p._id, body: p.body ?? null, user_name: (await who(p.userId)).name, example: !!p.isDemo }); }
    const people = (await ctx.db.query("ttUsers").order("desc").take(3000)).filter((u) => S.nameOf(u).toLowerCase().includes(q) || (u.usernameLower ?? "").includes(q)).slice(0, 20).map((u) => ({ id: u._id, name: S.nameOf(u), verified: !!u.verifiedName }));
    return { q, posts, people };
  }),

  // ---------- post extras ----------
  "POST /social/posts/:id/save": write("user", async (ctx, r) => {
    const x = ctx.db.normalizeId("ttSocialPosts", r.params.id), p = x ? await ctx.db.get("ttSocialPosts", x) : null; if (!p || p.hidden) throw fail(404, "Post not found. Check the post ID.", "NOT_FOUND");
    const b = r.body(z.object({ collection: TEXT.min(1).max(60).default("Saved") })), target = `post:${p._id}`;
    if (!(await ctx.db.query("ttSocialSaves").withIndex("by_userId_and_target", (q) => q.eq("userId", r.userId).eq("target", target)).first())) await ctx.db.insert("ttSocialSaves", { userId: r.userId, target });
    await setMine(ctx, r.userId, "coll", p._id, true, { data: b.collection }); return { saved: true, collection: b.collection };
  }),
  "POST /social/posts/:id/translate": write("user", async (ctx, r) => {
    const x = ctx.db.normalizeId("ttSocialPosts", r.params.id), p = x ? await ctx.db.get("ttSocialPosts", x) : null; if (!p || p.userId !== r.userId) throw fail(404, "You can translate only your own posts. Check the post ID.", "NOT_FOUND");
    const b = r.body(z.object({ language: z.enum(LANGS), text: TEXT.min(1).max(2000) })); await setMine(ctx, r.userId, `tr:${b.language}`, p._id, true, { data: b.text }); return OK;
  }),
  "POST /social/posts/:id/view": write("guest", async (ctx, r) => {
    const x = ctx.db.normalizeId("ttSocialPosts", r.params.id), p = x ? await ctx.db.get("ttSocialPosts", x) : null; if (!p || !r.me) return OK;
    const s = Math.min(600, Math.max(0, Math.round(r.body(z.object({ watchSeconds: z.number().min(0).max(86400).default(0) })).watchSeconds))), old = await mine(ctx, r.me, "watch", p._id);
    if (!old) { await ctx.db.insert("ttSocialMine", { userId: r.me, kind: "watch", target: p._id, n: s }); await ctx.db.patch("ttSocialPosts", p._id, { views: (p.views ?? 0) + 1 }); await tally(ctx, `post:${p._id}`, "views", 1, r.me); } else if (s) await ctx.db.patch("ttSocialMine", old._id, { n: Math.min(36000, (old.n ?? 0) + s) });
    return OK;
  }),

  // ---------- reports, appeals, organisation checks ----------
  "POST /social/reports": write("user", async (ctx, r) => { const b = r.body(z.object({ targetType: z.enum(["copyright", "impersonation", "post", "account"]), targetId: TEXT.min(3).max(64), reason: TEXT.min(3).max(500), details: TEXT.max(1000).optional() })); if ((await ctx.db.query("ttSocialFlags").withIndex("by_userId_and_kind", (q) => q.eq("userId", r.userId).eq("kind", "report").gt("_creationTime", Date.now() - 24 * HOUR)).take(25)).length >= 20) throw fail(400, "Too many reports today", "TOO_MANY"); return created({ id: await ctx.db.insert("ttSocialFlags", { kind: "report", userId: r.userId, targetType: b.targetType, targetId: b.targetId, reason: b.reason, data: b.details, status: "open" }) }); }),
  "POST /social/appeals": write("user", async (ctx, r) => { const b = r.body(z.object({ postId: TEXT.max(64).optional(), reason: TEXT.min(10, "Explain a little more").max(1000) })); return created({ id: await ctx.db.insert("ttSocialFlags", { kind: "appeal", userId: r.userId, targetId: b.postId || undefined, reason: b.reason, status: "open" }) }); }),
  "POST /social/org-verification": write("user", async (ctx, r) => { const b = r.body(z.object({ organisationName: TEXT.min(2).max(120), website: TEXT.max(200).optional(), registrationReference: TEXT.max(80).optional() })); if ((await ctx.db.query("ttSocialFlags").withIndex("by_userId_and_kind", (q) => q.eq("userId", r.userId).eq("kind", "org")).take(10)).some((f) => f.status === "open")) throw fail(400, "You already have a request waiting", "WAITING"); return created({ id: await ctx.db.insert("ttSocialFlags", { kind: "org", userId: r.userId, reason: b.organisationName, data: JSON.stringify({ website: b.website ?? "", ref: b.registrationReference ?? "" }), status: "open" }) }); }),
  "GET /social/moderation": read("admin", async (ctx, r) => {
    mustAdmin(r);
    const who = S.people(ctx), name = async (u: Id<"ttUsers">) => (await who(u)).name, reports = [], appeals = [], organisations = [];
    for (const f of await openFlags(ctx, "report")) reports.push({ id: f._id, target_type: f.targetType, target_id: f.targetId, reason: f.reason, details: f.data ?? null, reporter: await name(f.userId), created_at: new Date(f._creationTime).toISOString() });
    for (const f of await openFlags(ctx, "appeal")) appeals.push({ id: f._id, post_id: f.targetId ?? null, reason: f.reason, user_name: await name(f.userId) });
    for (const f of await openFlags(ctx, "org")) organisations.push({ id: f._id, organisation_name: f.reason, ...json(f.data, { website: "", ref: "" }), user_name: await name(f.userId) });
    return { reports, appeals, organisations };
  }),
  "POST /social/moderation/reports/:id/resolve": write("admin", async (ctx, r) => { mustAdmin(r); const f = await flagOf(ctx, r.params.id, "report"), b = r.body(z.object({ status: z.enum(["resolved", "dismissed"]) })); await ctx.db.patch("ttSocialFlags", f._id, { status: b.status }); return OK; }),
  "POST /social/moderation/appeals/:id/resolve": write("admin", async (ctx, r) => { mustAdmin(r); const f = await flagOf(ctx, r.params.id, "appeal"), b = r.body(z.object({ status: z.enum(["resolved", "dismissed"]) })); await ctx.db.patch("ttSocialFlags", f._id, { status: b.status }); await S.notify(ctx, [f.userId], b.status === "resolved" ? "Your appeal was accepted" : "Your appeal was reviewed", f.reason.slice(0, 80), "/social"); return OK; }),
  "POST /social/moderation/organisations/:id/review": write("admin", async (ctx, r) => { mustAdmin(r); const f = await flagOf(ctx, r.params.id, "org"), b = r.body(z.object({ status: z.enum(["approved", "rejected"]) })); await ctx.db.patch("ttSocialFlags", f._id, { status: b.status }); await S.notify(ctx, [f.userId], b.status === "approved" ? `${f.reason} was approved` : `${f.reason} was not approved`, "Organisation check", "/social/studio"); return OK; }),
  "POST /social/moderation/accounts/:id/restrict": write("admin", async (ctx, r) => {
    mustAdmin(r);
    const x = ctx.db.normalizeId("ttUsers", r.params.id), u = x ? await ctx.db.get("ttUsers", x) : null; if (!u) throw fail(404, "Account not found", "NOT_FOUND"); if (u.roles.includes("admin")) throw fail(400, "Owner accounts can't be restricted", "FORBIDDEN");
    const b = r.body(z.object({ hours: z.number().int().min(1).max(24 * 30).default(24), reason: TEXT.min(3).max(300) }));
    await ctx.db.insert("ttSocialFlags", { kind: "restrict", userId: u._id, targetId: r.userId, reason: b.reason, data: new Date(Date.now() + b.hours * HOUR).toISOString(), status: "on" });
    await S.notify(ctx, [u._id], `Posting paused for ${b.hours} hours`, b.reason, "/onea"); return OK;
  }),
};

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** Every 10 minutes: scheduled Studio posts whose time has come go out. */
export const publishDue = internalMutation({
  args: {}, returns: v.number(), handler: async (ctx) => {
    let n = 0; for (const d of await ctx.db.query("ttSocialStudio").withIndex("by_status_and_at", (q) => q.eq("status", "scheduled").lte("at", new Date().toISOString())).take(50)) { try { await publish(ctx, d); n++; } catch { await ctx.db.patch("ttSocialStudio", d._id, { status: "draft" }); } }
    return n;
  }
});

// ---------- programme reminders: a notice (and push) shortly before a programme someone asked about ----------
/** Every 5 minutes (crons.ts). A reminder fires once per airing: ttSocialMine.data keeps the date it last fired. */
export const sendProgrammeReminders = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now(), today = day(now); let sent = 0;
    for (const r of await ctx.db.query("ttSocialMine").withIndex("by_kind_and_target", (q) => q.eq("kind", "remind")).take(5000)) {
      if (r.data === today) continue;
      const pid = ctx.db.normalizeId("ttSocialPrograms", r.target), p = pid ? await ctx.db.get("ttSocialPrograms", pid) : null;
      if (!p) { await ctx.db.delete("ttSocialMine", r._id); continue; } // the programme was removed
      if (!p.days.includes(weekday(today))) continue;
      const starts = Date.parse(`${today}T${p.from}:00+03:00`), before = Math.max(0, Math.min(120, r.n ?? 10)) * 60_000;
      if (Number.isNaN(starts) || now < starts - before || now > starts + 10 * 60_000) continue;
      const c = await ctx.db.get("ttSocialChannels", p.channelId);
      const mins = Math.round((starts - now) / 60_000);
      await ctx.db.insert("ttNotices", { userId: r.userId, title: `${p.title} ${mins > 0 ? `starts in ${mins} min` : "is on now"}`, body: `${c?.name ?? "Your station"} · ${p.from}${p.host ? ` · with ${p.host}` : ""}`, link: `/live/c/${p.channelId}` });
      await ctx.db.patch("ttSocialMine", r._id, { data: today });
      sent++;
    }
    return { sent };
  },
});