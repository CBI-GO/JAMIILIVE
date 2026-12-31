/**
 * CBI (Central Business Intelligence), step 1. It learns for each person what to show, from what they chose and what they do.
 * It never works out a person's health, religion or political side, and adverts never use those subjects.
 */
import { z } from "zod";
import type { QueryCtx } from "../../_generated/server";
import { internalMutation, internalQuery } from "../../_generated/server";
import { askArgs, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { fail } from "../kit";
import * as S from "../social/core";
import { breaking, HARD, heat, INTERESTS, mix, spread, STYLES, TOPICS } from "./rules";
import type { Clip } from "./rules";

const LEAN = z.enum(TOPICS);
const wire = async (ctx: QueryCtx) => (await ctx.db.query("ttCbiWire").first())?.items ?? [];
const out = (c: Clip) => ({ id: c.id, src: c.src, by: c.by, topic: c.topic, title: c.title, text: c.text ?? null, at: c.at, views: c.views, short: !!c.short, image: `https://i.ytimg.com/vi/${c.id}/hqdefault.jpg` });
/** Page after page; when the list is finished it starts again, so nothing is ever empty. */
const slice = <T,>(l: T[], n: number, page: number) => { const pages = Math.max(1, Math.ceil(l.length / n)); return l.slice((page % pages) * n, (page % pages) * n + n); };
const mine = (ctx: QueryCtx, userId: S.Me) => (userId ? ctx.db.query("ttCbiPeople").withIndex("by_userId", (q) => q.eq("userId", userId)).first() : Promise.resolve(null));
const NAMES: Record<string, string> = { "kind:market": "Shopping", "kind:events": "Events", "kind:video": "Videos", "kind:travel": "Travel", "kind:jobs": "Jobs", "kind:auction": "Auctions", "kind:social": "Posts", "cat:tech": "Technology", "cat:property": "Homes and land", "cat:vehicles": "Cars", "cat:lifestyle": "Lifestyle" };
const nameOf = (k: string) => { const w = k.split(":")[1]?.replace(/_/g, " ") ?? ""; return NAMES[k] ?? (w === "tv" ? "TV" : w[0]?.toUpperCase() + w.slice(1)); };

export const handlers: Handlers = {
  /** Clips. topic "top" is a mix that is fit for a first screen; "breaking" is new news; "foryou" follows the person. */
  "GET /cbi/wire": read("guest", async (ctx, r) => {
    const q = r.query(z.object({ topic: z.enum([...TOPICS, "top", "breaking", "foryou"]).catch("foryou"), n: z.coerce.number().int().min(1).max(20).catch(6), page: z.coerce.number().int().min(0).max(500).catch(0), short: z.enum(["0", "1"]).optional() }));
    const now = Date.now(), all = (await wire(ctx)).filter((c) => (q.short === "1" ? c.short : q.short === "0" ? !c.short : true)); let list: Clip[];
    if (q.topic === "breaking") list = breaking(all, now);
    else if (q.topic === "top") { const best = spread(all.filter((c) => !HARD.test(c.title) && !c.short).map((c) => ({ c, s: heat(c, now) }))), seen = new Map<string, number>(); list = best.filter((c) => { const n = seen.get(c.topic) ?? 0; seen.set(c.topic, n + 1); return n < 2; }); }
    else if (q.topic === "foryou") { const t = await S.taste(ctx, r.me); list = mix(all, Object.fromEntries(Object.entries(t).filter(([k]) => k.startsWith("wire:")).map(([k, n]) => [k.slice(5), n])), now); }
    else list = spread(all.filter((c) => c.topic === q.topic).map((c) => ({ c, s: heat(c, now) })));
    return { items: slice(list, q.n, q.page).map(out), total: list.length };
  }),
  "GET /cbi/clip/:id": read("guest", async (ctx, r) => {
    const all = await wire(ctx), c = all.find((x) => x.id === r.params.id), now = Date.now(); if (!c && !/^[\w-]{6,20}$/.test(r.params.id)) throw fail(404, "This video is not here", "NOT_FOUND");
    return { clip: c ? out(c) : null, more: spread(all.filter((x) => x.id !== c?.id && (!c || x.topic === c.topic || x.src === c.src)).map((x) => ({ c: x, s: heat(x, now) * (x.topic === c?.topic ? 1.6 : 1) }))).slice(0, 12).map(out) };
  }),
  "POST /cbi/clip/:id/saw": write("user", async (ctx, r) => {
    const { what } = r.body(z.object({ what: z.enum(["open", "watch", "hide", "like"]) })), c = (await wire(ctx)).find((x) => x.id === r.params.id); if (c) await S.learn(ctx, r.userId, what, [`wire:${c.topic}`]); return S.OK;
  }),
  /** What this person chose, and what CBI thinks they like. The person sees all of it. */
  "GET /cbi/me": read("user", async (ctx, r) => {
    const p = await mine(ctx, r.userId), t = Object.entries(await S.taste(ctx, r.userId)).filter(([k]) => /^(kind|cat|wire):/.test(k)), by = new Map<string, number>(); for (const [k, n] of t) { const name = nameOf(k); by.set(name, Math.max(by.get(name) ?? 0, n)); }
    const top = Math.max(1, ...by.values());
    return { asked: !!p, picks: p?.picks ?? [], style: p?.style ?? "mix", interests: Object.entries(INTERESTS).map(([id, x]) => ({ id, name: x.name })), knows: [...by].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, n]) => ({ name, part: Math.max(4, Math.round((n / top) * 100)) })) };
  }),
  "POST /cbi/me": write("user", async (ctx, r) => {
    const b = r.body(z.object({ picks: z.array(z.string().max(20)).max(30).optional(), style: z.enum(STYLES).optional() })), old = await mine(ctx, r.userId), picks = b.picks ? [...new Set(b.picks)].filter((k) => INTERESTS[k]) : old?.picks ?? [];
    if (b.picks) {
      const add = picks.filter((k) => !old?.picks.includes(k)).flatMap((k) => INTERESTS[k].topics), keepOn = new Set(picks.flatMap((k) => INTERESTS[k].topics)), drop = (old?.picks ?? []).filter((k) => !picks.includes(k)).flatMap((k) => INTERESTS[k].topics).filter((k) => !keepOn.has(k));
      if (drop.length) await S.learn(ctx, r.userId, "drop", drop); if (add.length) await S.learn(ctx, r.userId, "pick", add);
    }
    const row = { picks, style: b.style ?? old?.style, at: Date.now() };
    if (old) await ctx.db.patch("ttCbiPeople", old._id, row); else await ctx.db.insert("ttCbiPeople", { userId: r.userId, ...row }); return { ok: true, picks, style: row.style ?? "mix" };
  }),
  /** "Start again": everything learned is thrown away. What the person chose stays. */
  "POST /cbi/reset": write("user", async (ctx, r) => {
    for (const x of await ctx.db.query("ttSocialInterests").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(5)) await ctx.db.delete("ttSocialInterests", x._id);
    const p = await mine(ctx, r.userId); if (p?.picks.length) await S.learn(ctx, r.userId, "pick", p.picks.flatMap((k) => INTERESTS[k]?.topics ?? [])); return S.OK;
  }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });
