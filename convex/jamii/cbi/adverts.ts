/**
 * How CBI chooses adverts, for every place in Jamii (adverts/data.ts and social/feedManager.ts both use it).
 *   fit      what the advertiser asked for against what this person likes; the right county
 *   quality  how many people open it when they see it
 *   price    what it costs; small on purpose, so money alone never wins
 *   turn     one that was shown less than the others goes first: everybody who paid gets a fair share
 * The same person sees one advert only a few times a day, and never again after "Hide this advert".
 * Politics, religion and health are never used, and the advertiser never learns who saw it.
 */
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { nairobiDay } from "../kit";
import { COUNTIES } from "../business/papers";
import * as S from "../social/core";
import { INTERESTS } from "./rules";

const NEVER = new Set(["politics", "faith", "health"]), SECRET = /^(cat|wire):(politics|faith|religion|gospel|church|health)/;
/** What an advertiser may choose: people who like … */
export const TARGETS = Object.fromEntries(Object.entries(INTERESTS).filter(([k]) => !NEVER.has(k)));
/** The advert's subject as topics of ttSocialInterests. Older adverts have a category in place of one of TARGETS. */
export const topicsOf = (topic?: string | null) => { const k = topic ? S.cat(topic) : null; return (topic && TARGETS[topic] ? TARGETS[topic].topics : k ? [`cat:${k}`] : []).filter((x) => !SECRET.test(x)); };
export const topicName = (topic?: string | null) => (!topic || !topicsOf(topic).length ? null : TARGETS[topic]?.name ?? topic[0].toUpperCase() + topic.slice(1).replace(/_/g, " "));

export const DEFAULTS = { cap: 3, every: 8, off: [] as string[] };
export async function rulesOf(ctx: QueryCtx) { const r = await ctx.db.query("ttCbiRules").first(); return r ? { cap: r.cap, every: r.every, off: r.off } : DEFAULTS; }

export type Ad = { key: string; topic?: string | null; county?: string | null; seen: number; taps: number; cents: number; demo?: boolean };
export type Past = { today: number; total: number; taps: number; hidden: boolean };
export type Viewer = { t: Record<string, number>; town: string; personal: boolean; past: Map<string, Past> };
/** 0 to 1: how often it is opened, careful while few people saw it (an advert starts as an average one: 2 in 100). */
export const quality = (seen: number, taps: number) => Math.min(1, (taps + 2) / (seen + 100) / 0.06);
export const likes = (v: Viewer, topic?: string | null) => (v.personal ? Math.max(0, ...topicsOf(topic).map((k) => v.t[k] ?? 0)) : 0);
/** The score of one advert for one person, or null when this person may not see it now. usual: how often the others were shown. */
export function score(a: Ad, v: Viewer, usual: number, cap: number) {
  const p = v.past.get(a.key); if (p && (p.hidden || p.today >= cap)) return null;
  const here = !!a.county && !!v.town && v.town.includes(a.county.toLowerCase()); if (a.county && !here && COUNTIES.some((c) => v.town.includes(c.toLowerCase()))) return null; // surely in another county
  const tired = p ? p.today * 0.9 + (p.taps ? 0 : Math.min(1.5, p.total / 10)) : 0;
  return Math.min(2, Math.log1p(likes(v, a.topic))) + (here ? 0.6 : a.county ? -0.4 : 0) + quality(a.seen, a.taps) * 1.2 + Math.min(0.4, Math.log10(1 + a.cents / 10_000) * 0.4) + 1.4 * Math.exp(-a.seen / Math.max(20, usual)) - tired - (a.demo ? 1 : 0);
}
export function rankAds<A extends Ad>(list: A[], v: Viewer, cap: number, turn = 0): A[] {
  const usual = list.reduce((n, a) => n + a.seen, 0) / Math.max(1, list.length);
  return list.map((a, i) => ({ a, s: score(a, v, usual, cap), i: (i + turn) % Math.max(1, list.length) })).filter((x): x is { a: A; s: number; i: number } => x.s !== null).sort((x, y) => (Math.abs(y.s - x.s) > 0.05 ? y.s - x.s : x.i - y.i)).map((x) => x.a);
}

/** What CBI may use for this person. A visitor has nothing. */
export async function viewer(ctx: QueryCtx, me: S.Me, t?: Record<string, number>, county?: string): Promise<Viewer> {
  if (!me) return { t: {}, town: (county ?? "").toLowerCase(), personal: true, past: new Map() };
  const today = nairobiDay(), mine = await ctx.db.query("ttCbiPeople").withIndex("by_userId", (q) => q.eq("userId", me)).first(), rows = await ctx.db.query("ttCbiAds").withIndex("by_userId_and_ad", (q) => q.eq("userId", me)).take(500);
  // only after a clear yes (Data Protection Act, section 37); an older "no" stays a no
  const fit = !!mine?.fitAds && !mine.plainAds;
  return { t: t ?? (await S.taste(ctx, me)), town: (county ?? (fit ? (await S.people(ctx)(me)).location : null) ?? "").toLowerCase(), personal: fit, past: new Map(rows.map((x) => [x.ad, { today: x.day === today ? x.today : 0, total: x.total, taps: x.taps, hidden: !!x.hidden }])) };
}
/** Remembers for one person that an advert was seen, opened or hidden. The person's own list only; the advertiser sees totals. */
export async function noteAd(ctx: MutationCtx, me: S.Me, ad: string, what: "seen" | "tap" | "hide" | "back", topic?: string | null) {
  if (!me) return; const day = nairobiDay(), old = await ctx.db.query("ttCbiAds").withIndex("by_userId_and_ad", (q) => q.eq("userId", me).eq("ad", ad)).first();
  const row = { day, today: (old?.day === day ? old.today : 0) + (what === "seen" ? 1 : 0), total: (old?.total ?? 0) + (what === "seen" ? 1 : 0), taps: (old?.taps ?? 0) + (what === "tap" ? 1 : 0), hidden: what === "hide" ? true : what === "back" ? undefined : old?.hidden };
  if (old) await ctx.db.patch("ttCbiAds", old._id, row); else await ctx.db.insert("ttCbiAds", { userId: me, ad, ...row });
  const kinds = topicsOf(topic); if (what === "tap" && kinds.length) await S.learn(ctx, me, "open", kinds);
}
/** The true reasons for one advert, in plain words. */
export function whyAd(a: { topic?: string | null; county?: string | null; place: string }, v: Viewer, me: S.Me) {
  const name = topicName(a.topic), out: string[] = [];
  if (!v.personal) out.push("You did not switch on adverts that follow what you like, so it does not use that.");
  else if (name) out.push(me && likes(v, a.topic) > 1 ? `The business wants people who like ${name}, and you seem to like it.` : `The business wants people who like ${name}.`);
  if (a.county) out.push(`It is for people in ${a.county}.`);
  out.push(`It is running now in ${a.place}.`, "The business does not know who you are. It only sees how many people saw it."); return out;
}
