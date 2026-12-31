/**
 * Status (Ji Chat) and stories (Onea): the same thing, gone after 24 hours. A person, a page, a business or a station posts one.
 * A person chooses who sees theirs; the choice is checked every time somebody looks, so a change works at once.
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { running } from "../adverts/data";
import { saved } from "../chat/contacts";
import { presenceOf } from "../chat/data";
import * as S from "./core";

type Uid = Id<"ttUsers">; type Story = Doc<"ttSocialStories">;
/** fans: contacts and followers (the start). all: everybody, so CBI may show it to people who would like it. */
export const TO = ["fans", "all", "contacts", "only", "except"] as const;
const iso = (x: { _creationTime: number }) => new Date(x._creationTime).toISOString(), ID = S.ID;

const linksOf = async (ctx: QueryCtx, u: Uid) => [...(await ctx.db.query("ttSocialConnections").withIndex("by_fromId_and_status", (q) => q.eq("fromId", u).eq("status", "accepted")).take(1000)).map((c) => c.toId), ...(await ctx.db.query("ttSocialConnections").withIndex("by_toId_and_status", (q) => q.eq("toId", u).eq("status", "accepted")).take(1000)).map((c) => c.fromId)];

/** Everything needed to say, for one person looking: may they see this one, and why is it here. */
async function looker(ctx: QueryCtx, me: S.Me) {
  const fol = await S.followsOf(ctx, me), bad = await S.blockedSet(ctx, me), links = new Set<string>(me ? await linksOf(ctx, me) : []), shops = new Set<string>(!me ? [] : (await ctx.db.query("ttMarketFollows").withIndex("by_userId_and_shopId", (q) => q.eq("userId", me)).take(500)).map((f) => f.shopId as string)), known = new Map<string, Promise<"contact" | "near" | "open" | null>>(), biz = new Map<string, Promise<boolean>>();
  const about = async (by: Uid): Promise<"contact" | "near" | "open" | null> => {
    if (bad.has(by) || (me && (await S.blocks(ctx, by, me)))) return null;
    const p = await presenceOf(ctx, by), to = p?.statusTo ?? "fans", list = p?.statusList ?? [];
    if (!me) return to === "all" ? "open" : null;
    const theirs = await saved(ctx, by, me), both = theirs && (await saved(ctx, me, by)), near = fol.has(`u:${by}`) || links.has(by), kind = both ? "contact" as const : near ? "near" as const : null;
    if (to === "all") return kind ?? "open";
    if (to === "contacts") return both ? "contact" : null;
    if (to === "only") return list.includes(me) ? kind ?? "near" : null;
    if (to === "except" && list.includes(me)) return null;
    return kind;
  };
  const customer = async (m: Id<"ttMerchants">) => !!me && !!(await ctx.db.query("ttChats").withIndex("by_key", (q) => q.eq("key", `${m}|${me}`)).first());
  return async (x: Story): Promise<"mine" | "contact" | "near" | "follow" | "open" | null> => {
    if (me && x.userId === me && !x.isDemo) return "mine";
    if (x.shopId) return bad.has(x.userId) ? null : shops.has(x.shopId) ? "follow" : "open";
    if (x.channelId) return fol.has(`ch:${x.channelId}`) ? "follow" : "open";
    if (x.merchantId) { if (bad.has(x.userId)) return null; if (!biz.has(x.merchantId)) biz.set(x.merchantId, customer(x.merchantId)); return (await biz.get(x.merchantId)) ? "follow" : "open"; }
    if (x.isDemo) return bad.has(x.userId) ? null : "open";
    if (!known.has(x.userId)) known.set(x.userId, about(x.userId));
    return known.get(x.userId)!;
  };
}
const storyOf = async (ctx: QueryCtx, id: string) => { const sid = ctx.db.normalizeId("ttSocialStories", id), x = sid ? await ctx.db.get("ttSocialStories", sid) : null; if (!x || x.endsAt < Date.now()) throw fail(404, "This story is over", "NOT_FOUND"); return x; };
export async function dropStory(ctx: MutationCtx, id: Id<"ttSocialStories">) { for (const v of await ctx.db.query("ttSocialStoryViews").withIndex("by_storyId_and_userId", (q) => q.eq("storyId", id)).take(1000)) await ctx.db.delete("ttSocialStoryViews", v._id); await ctx.db.delete("ttSocialStories", id); }
const viewOf = (ctx: QueryCtx, x: Story, me: S.Me) => !me ? Promise.resolve(null) : ctx.db.query("ttSocialStoryViews").withIndex("by_storyId_and_userId", (q) => q.eq("storyId", x._id).eq("userId", me)).first();

type Part = "mine" | "contact" | "near" | "follow" | "open";
type Group = { key: string; part: Part; mine: boolean; near: boolean; topic: string | null; pop: number; who: { id: string; name: string; photo: string | null; to: string; verified: boolean }; example: boolean; items: Array<{ id: string; kind: string; url: string | null; words: string | null; colour: string | null; at: string; seen: boolean; heart: boolean; views: number | null }> };
async function groups(ctx: QueryCtx, me: S.Me): Promise<Group[]> {
  const may = await looker(ctx, me), who = S.people(ctx), by = new Map<string, Group>();
  for (const x of await ctx.db.query("ttSocialStories").withIndex("by_endsAt", (q) => q.gt("endsAt", Date.now())).take(400)) {
    const part = await may(x); if (!part) continue;
    const key = x.shopId ? `shop:${x.shopId}` : x.channelId ? `ch:${x.channelId}` : x.merchantId ? `biz:${x.merchantId}` : `u:${x.userId}`; let g = by.get(key);
    if (!g) {
      const s = x.shopId ? await ctx.db.get("ttMarketShops", x.shopId) : null, c = x.channelId ? await ctx.db.get("ttSocialChannels", x.channelId) : null, m = x.merchantId ? await ctx.db.get("ttMerchants", x.merchantId) : null, u = await who(x.userId), page = !!(s || c || m);
      if ((x.shopId && (!s || s.status === "suspended")) || (x.channelId && !c) || (x.merchantId && m?.status !== "active")) continue;
      g = { key, part, mine: part === "mine" && !page, near: part !== "open", topic: S.cat(s?.category ?? c?.category ?? m?.bizCategory ?? null), pop: s?.followers ?? 0, example: !!x.isDemo, items: [],
        who: s ? { id: s._id, name: s.name, photo: s.logoUrl ?? null, to: `/market/shop/${s._id}`, verified: s.status === "verified" } : c ? { id: c._id, name: c.name, photo: c.logoUrl ?? null, to: `/live/c/${c._id}`, verified: true } : m ? { id: m._id, name: m.name, photo: null, to: `/chat/to-business?id=${m._id}`, verified: m.verified } : { id: u.id, name: u.name, photo: u.photo, to: `/onea/u/${u.id}`, verified: u.verified } };
      by.set(key, g);
    }
    const v = await viewOf(ctx, x, me);
    g.items.push({ id: x._id, kind: x.kind, url: x.url ?? null, words: x.words ?? null, colour: x.colour ?? null, at: iso(x), seen: !!v, heart: !!v?.heart, views: part === "mine" ? x.views : null });
  }
  return [...by.values()];
}
const isFresh = (g: Group) => g.items.some((i) => !i.seen), newest = (g: Group) => g.items[g.items.length - 1].at;

/** Who this person may post as: themselves, their verified pages, businesses they run, and their stations. A business with a page posts as the page. */
async function voices(ctx: QueryCtx, r: Ask) {
  const out: Array<{ key: string; name: string; photo: string | null; kind: string }> = [], pages = new Set<string>(), stations = new Map<string, Doc<"ttSocialChannels">>();
  for (const s of await ctx.db.query("ttMarketShops").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(40)) if (s.status === "verified" && !s.isDemo) { out.push({ key: `shop:${s._id}`, name: s.name, photo: s.logoUrl ?? null, kind: "page" }); if (s.merchantId) pages.add(s.merchantId); }
  for (const mm of await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(40)) if (mm.status === "active" && ["owner", "manager"].includes(mm.role) && !pages.has(mm.merchantId)) { const m = await ctx.db.get("ttMerchants", mm.merchantId); if (m?.status === "active") out.push({ key: `biz:${m._id}`, name: m.name, photo: null, kind: "business" }); }
  for (const c of await ctx.db.query("ttSocialChannels").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(40)) stations.set(c._id, c);
  for (const h of await ctx.db.query("ttMediaHouses").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(10)) if (h.status === "active") for (const c of await ctx.db.query("ttSocialChannels").withIndex("by_houseId", (q) => q.eq("houseId", h._id)).take(40)) stations.set(c._id, c);
  for (const c of stations.values()) if (c.status === "active") out.push({ key: `ch:${c._id}`, name: c.name, photo: c.logoUrl ?? null, kind: "station" });
  return out;
}

export const handlers: Handlers = {
  /** The row on top of the Onea feed. */
  "GET /social/stories": read("guest", async (ctx, r) => {
    const all = (await groups(ctx, r.me)).filter((g) => g.near || g.example || !g.key.startsWith("u:"));
    return { items: all.sort((a, b) => Number(b.mine) - Number(a.mine) || Number(isFresh(b)) - Number(isFresh(a)) || Number(b.near) - Number(a.near)).slice(0, 40).map(({ topic: _t, pop: _p, ...g }) => g) };
  }),
  /** The Status page of Ji Chat: me, contacts, people I follow, businesses I follow, then what I may like. */
  "GET /social/status": read("user", async (ctx, r) => {
    const all = await groups(ctx, r.me), t = await S.taste(ctx, r.me), p = await presenceOf(ctx, r.userId), who = S.people(ctx), out = ({ topic: _t, pop: _p, ...g }: Group) => g, late = (l: Group[]) => l.sort((a, b) => Number(isFresh(b)) - Number(isFresh(a)) || newest(b).localeCompare(newest(a))).slice(0, 60).map(out), list = [];
    for (const id of p?.statusList ?? []) { const u = await who(id); list.push({ id: u.id, name: u.name, photo: u.photo }); }
    return {
      mine: all.filter((g) => g.part === "mine").map(out), contacts: late(all.filter((g) => g.part === "contact")), people: late(all.filter((g) => g.part === "near")), businesses: late(all.filter((g) => g.part === "follow")),
      more: S.rank(all.filter((g) => g.part === "open"), t, (g) => [g.topic && `cat:${g.topic}`], (g) => (isFresh(g) ? 1 : 0) + S.pop(g.pop, 2000) + S.fresh(newest(g), 1)).slice(0, 40).map(out),
      ads: await running(ctx, "status", 6, undefined, r.me), voices: await voices(ctx, r), to: p?.statusTo ?? "fans", list,
    };
  }),
  "PUT /social/status/who": write("user", async (ctx, r) => {
    const b = r.body(z.object({ to: z.enum(TO), people: z.array(ID).max(500).default([]) })), p = await presenceOf(ctx, r.userId), ids = [...new Set(b.people.map((x) => ctx.db.normalizeId("ttUsers", x)).filter((x): x is Uid => !!x && x !== r.userId))];
    if (b.to === "only" && !ids.length) throw fail(400, "Choose at least one person", "EMPTY");
    const set = { statusTo: b.to, statusList: ["only", "except"].includes(b.to) ? ids : [] };
    if (p) await ctx.db.patch("ttChatPresence", p._id, set); else await ctx.db.insert("ttChatPresence", { userId: r.userId, onlineAt: Date.now(), ...set });
    return S.OK;
  }),
  "POST /social/stories": write("user", async (ctx, r) => {
    const b = r.body(z.object({ kind: z.enum(["photo", "video", "words"]), url: S.MEDIA.optional(), words: S.txt(300), colour: z.string().regex(/^[a-z]{3,12}$/).optional(), shopId: ID.optional(), as: z.string().max(80).optional() }));
    await S.mayPublish(ctx, r.userId);
    if (b.kind === "words" ? !b.words : !b.url) throw fail(400, b.kind === "words" ? "Write something" : "Add a photo or a video", "EMPTY");
    const as = b.as && b.as !== "me" ? b.as : b.shopId ? `shop:${b.shopId}` : null; if (as && !(await voices(ctx, r)).some((v) => v.key === as)) throw fail(403, "You can only post as your own verified page, business or station", "FORBIDDEN");
    const [kind, id] = (as ?? ":").split(":"), old = await ctx.db.query("ttSocialStories").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(200);
    for (const x of old) if (x.endsAt < Date.now() && !x.isDemo) await dropStory(ctx, x._id);
    if (old.filter((x) => x.endsAt > Date.now() && !x.isDemo).length >= 30) throw fail(400, "You already have 30 stories today", "TOO_MANY");
    return created({ id: await ctx.db.insert("ttSocialStories", { userId: r.userId, kind: b.kind, url: b.kind === "words" ? undefined : b.url, words: b.words || undefined, colour: b.colour, endsAt: Date.now() + 864e5, views: 0, ...(kind === "shop" ? { shopId: id as Id<"ttMarketShops"> } : kind === "biz" ? { merchantId: id as Id<"ttMerchants"> } : kind === "ch" ? { channelId: id as Id<"ttSocialChannels"> } : {}) }) });
  }),
  "POST /social/stories/:id/seen": write("user", async (ctx, r) => {
    const { heart } = r.body(z.object({ heart: z.boolean().optional() })), x = await storyOf(ctx, r.params.id); if (x.userId === r.userId && !x.isDemo) return S.OK;
    if (!(await (await looker(ctx, r.userId))(x))) throw fail(404, "This story is gone", "NOT_FOUND");
    const v = await viewOf(ctx, x, r.userId);
    if (!v) { await ctx.db.insert("ttSocialStoryViews", { storyId: x._id, userId: r.userId, heart: !!heart }); await ctx.db.patch("ttSocialStories", x._id, { views: x.views + 1 }); } else if (heart !== undefined) await ctx.db.patch("ttSocialStoryViews", v._id, { heart });
    if (heart && !v?.heart && !x.isDemo) await S.notify(ctx, [x.userId], `${S.nameOf(r.user)} loves your story`, x.words ?? null, "/chat/status");
    return S.OK;
  }),
  "GET /social/stories/:id/views": read("user", async (ctx, r) => { const x = await storyOf(ctx, r.params.id), who = S.people(ctx), items = []; if (x.userId !== r.userId) throw fail(403, "Only you see who looked", "FORBIDDEN"); for (const v of await ctx.db.query("ttSocialStoryViews").withIndex("by_storyId_and_userId", (q) => q.eq("storyId", x._id)).order("desc").take(200)) { const u = await who(v.userId); items.push({ id: u.id, name: u.name, photo: u.photo, heart: v.heart }); } return { items }; }),
  "DELETE /social/stories/:id": write("user", async (ctx, r) => { const x = await storyOf(ctx, r.params.id); if (x.userId !== r.userId && !r.isAdmin) throw fail(403, "Not your story", "FORBIDDEN"); await dropStory(ctx, x._id); return S.OK; }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });
