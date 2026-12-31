/** Jamii "social" HTTP routes: posts, chats, profiles, jobs, Live, feeds and search. See data.ts, live.ts and feed.ts. */
import { internal } from "../../_generated/api";
import { env } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import type { Handler, Routes } from "../kit";
import { optionalUser, requireUser } from "../kit";
import { routesFrom } from "../core/area";
import * as stories from "./stories";
import * as data from "./data";
import * as feed from "./feed";
import * as front from "./feedManager";
import * as live from "./live";
import * as studio from "./studio";
import * as sounds from "./sounds";
import * as leaders from "./leaders";
import * as media from "./media";

const N = internal.jamii.social;
const inside = async (ctx: ActionCtx, key: string, userId: Id<"ttUsers">, body: unknown) => JSON.parse(await ctx.runMutation(N.live.post, { key, params: {}, query: {}, bodyJson: JSON.stringify(body ?? {}), appUrl: "", userId })) as Record<string, unknown>;
const own = { ...routesFrom(live.handlers, N.live.get, N.live.post) };
const home = own["GET /live/home"], page = own["GET /live/channels/:id"], station = own["GET /live/stations/:id"], feeds = routesFrom(feed.handlers, N.feed.get, N.data.post), EMPTY = { params: {}, query: {}, bodyJson: "{}", appUrl: "" };
async function stations(ctx: ActionCtx) { const { behind } = JSON.parse(await ctx.runQuery(N.live.get, { key: "GET /live/stations#", ...EMPTY })) as { behind: boolean }; if (behind) await ctx.runMutation(N.live.post, { key: "POST /live/seed#", ...EMPTY }); }

type Found = { title?: string; url?: string; link?: string; description?: string; snippet?: string; displayLink?: string; meta_url?: { hostname?: string; favicon?: string } };
const web: Handler = async (ctx, req) => {
  const me = await optionalUser(ctx, req); // the paid web search is only for people who are signed in
  const q = (req.query.get("q") ?? "").trim().slice(0, 120), google_url = `https://www.google.com/search?q=${encodeURIComponent(q)}`, brave = env.BRAVE_SEARCH_KEY, key = env.GOOGLE_CSE_KEY, cx = env.GOOGLE_CSE_CX, provider = brave ? "brave" : key && cx ? "google" : null;
  if (q.length < 2 || !provider || !me) return { json: { q, items: [], provider: null, google_url } };
  try {
    const res = await fetch(brave ? `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=10&country=KE&safesearch=moderate` : `https://www.googleapis.com/customsearch/v1?key=${key}&cx=${cx}&q=${encodeURIComponent(q)}&num=10&gl=ke&safe=active`, { headers: brave ? { Accept: "application/json", "X-Subscription-Token": brave } : {}, signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`search ${res.status}`);
    const j = (await res.json()) as { web?: { results?: Found[] }; items?: Found[] }, rows = (brave ? j.web?.results : j.items) ?? [];
    return { json: { q, provider, google_url, items: rows.map((x) => ({ title: x.title ?? "", url: x.url ?? x.link ?? "", snippet: (x.description ?? x.snippet ?? "").replace(/<[^>]+>/g, ""), site: x.meta_url?.hostname ?? x.displayLink ?? "", icon: x.meta_url?.favicon ?? null })).filter((x) => /^https?:\/\//.test(x.url)).slice(0, 10) } };
  } catch { return { json: { q, items: [], provider, google_url, error: "Web results are not available right now" } }; }
};

/** A station page also gets its schedule, presenters, what is playing now and its sound link (the radio panel uses them). */
const withRadio = (h: Handler): Handler => async (ctx, req) => {
    const res = await h(ctx, req), j = res.json as { channel?: { id: string; kind: string } } | undefined;
    if (!j?.channel || (res.status ?? 200) >= 300) return res;
    const userId = await optionalUser(ctx, req), x = JSON.parse(await ctx.runQuery(N.studio.get, { key: "GET /live/channels/:id/radio#", params: { id: j.channel.id }, query: {}, bodyJson: "", appUrl: "", userId: userId ?? undefined })) as { stream_authorised: boolean; recording_allowed: boolean; listen_url: string | null; programmes: unknown[]; presenters: unknown[]; nowPlaying: unknown };
    return { ...res, json: { ...j, channel: { ...j.channel, stream_authorised: x.stream_authorised, recording_allowed: x.recording_allowed, listen_url: x.listen_url }, programmes: x.programmes, presenters: x.presenters, nowPlaying: x.nowPlaying } };
  };

export const routes: Routes = {
  ...routesFrom(data.handlers, N.data.get, N.data.post),
  ...own,
  ...feeds,
  ...routesFrom(front.handlers, N.feedManager.get, N.feedManager.post),
  ...routesFrom(studio.handlers, N.studio.get, N.studio.post),
  ...routesFrom(sounds.handlers, N.sounds.get, N.sounds.post),
  ...routesFrom(leaders.handlers, N.leaders.get, N.leaders.post),
  ...routesFrom(media.handlers, N.media.get, N.media.post),
  ...routesFrom(stories.handlers, N.stories.get, N.stories.post),
  "GET /search/web": web,
  "GET /live/channels/:id": withRadio(page),
  "GET /live/stations/:id": withRadio(station),

  // Station links come from channels.ts. When that list changes, the saved stations follow by themselves.
  "GET /live/home": async (ctx, req) => { await stations(ctx); return home(ctx, req); },
  "GET /spotlight": async (ctx, req) => { await stations(ctx); return feeds["GET /spotlight"](ctx, req); },
  "POST /live/streams": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = (req.body ?? {}) as Record<string, unknown>;
    await inside(ctx, "POST /live/streams/check#", userId, b);
    return { status: 201, json: await inside(ctx, "POST /live/streams/save#", userId, { ...b, input: await live.liveInput(String(b.title ?? "Live")) }) };
  },
};