// 2. NEW convex/jamii/social/media.ts
/**
 * Media houses (business type "media"): a company that runs TV, radio and podcast stations on Jamii Live.
 *   house     a verified person asks; Jamii approves; the house admin adds stations (logo and cover are uploads, not links)
 *   staff     the house admin adds people by phone number to the whole house or one station, with tick-box permissions
 *             (like the Jamii Live media desk): analytics, stations, programmes, presenters, content, adverts, live,
 *             finance, staff, advertisers
 *   on air    polls the audience votes in, a queue of call-ins / song requests / shout-outs, closing comments
 *   money     a rate card (what each advert costs) that advertisers see when they book an advert
 * Station owners from before keep full control; staff only get what their boxes allow.
 */
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";
import { normalizePhone } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import * as S from "./core";
import { admins } from "../market/engine";

export const PERMS = ["view_analytics", "manage_stations", "manage_programs", "manage_presenters", "manage_content", "manage_ads", "manage_live", "view_finance", "manage_staff", "manage_advertisers", "write_news", "manage_news"] as const;
export type Perm = (typeof PERMS)[number];
export const PERM_WORDS: Record<Perm, string> = {
  view_analytics: "See numbers", manage_stations: "Edit stations", manage_programs: "Programme guide", manage_presenters: "Presenters",
  manage_content: "Posts & videos", manage_ads: "Adverts", manage_live: "On air: polls, calls, comments", view_finance: "Money & rate card",
  manage_staff: "Staff", manage_advertisers: "Advertisers", write_news: "Write news", manage_news: "Editor: publish news",
};
/** Ready-made roles, so the house admin rarely ticks boxes by hand. */
export const ROLES: Record<string, Perm[]> = {
  "Station manager": [...PERMS],
  Producer: ["view_analytics", "manage_programs", "manage_presenters", "manage_content", "manage_live"],
  Presenter: ["manage_content", "manage_live"],
  "Sales / adverts": ["view_analytics", "manage_ads", "manage_advertisers", "view_finance"],
  "Social media": ["manage_content", "view_analytics"],
  Editor: ["write_news", "manage_news", "manage_content", "view_analytics"],
  Reporter: ["write_news"],
  "Camera / photos": ["write_news", "manage_content"],
  "Radio presenter": ["manage_live", "manage_programs", "manage_content"],
  Accountant: ["view_finance", "view_analytics"],
};
type Channel = Doc<"ttSocialChannels">;
type House = Doc<"ttMediaHouses">;
const PERM = z.enum(PERMS);
const MEDIA0 = S.MEDIA.optional().or(z.literal("")).optional();

const houseOf = async (ctx: QueryCtx, id: string) => { const h = ctx.db.normalizeId("ttMediaHouses", id), x = h ? await ctx.db.get("ttMediaHouses", h) : null; if (!x) throw fail(404, "Media house not found", "NOT_FOUND"); return x; };
const channelOf = async (ctx: QueryCtx, id: string) => { const c = ctx.db.normalizeId("ttSocialChannels", id), x = c ? await ctx.db.get("ttSocialChannels", c) : null; if (!x) throw fail(404, "Station not found", "NOT_FOUND"); return x; };

/** Everything this person may do at this station: owner, house admin and Jamii admins may do all. */
export async function permsAt(ctx: QueryCtx, c: Channel, r: Pick<Ask, "me" | "isAdmin">): Promise<Set<Perm>> {
  if (r.isAdmin || (r.me && c.ownerId === r.me)) return new Set(PERMS);
  if (!r.me) return new Set();
  const house = c.houseId ? await ctx.db.get("ttMediaHouses", c.houseId) : null;
  if (house && house.ownerId === r.me && house.status === "active") return new Set(PERMS);
  const out = new Set<Perm>();
  for (const s of await ctx.db.query("ttMediaStaff").withIndex("by_userId", (q) => q.eq("userId", r.me!)).take(50))
    if (s.status === "active" && house && s.houseId === house._id && (!s.channelId || s.channelId === c._id)) s.perms.forEach((p) => out.add(p as Perm));
  return out;
}
/** Stop here unless this person may do `perm` (any staff place at all when perm is left out). */
export async function mustDo(ctx: QueryCtx, c: Channel, r: Pick<Ask, "me" | "isAdmin">, perm?: Perm) {
  const p = await permsAt(ctx, c, r);
  if (perm ? !p.has(perm) : !p.size) throw fail(403, perm ? `You need the “${PERM_WORDS[perm]}” permission for this` : "Only the people of this station can do this", "FORBIDDEN");
  return p;
}
const mayRunHouse = async (ctx: QueryCtx, h: House, r: Ask, perm: Perm) => {
  if (r.isAdmin || h.ownerId === r.me) return true;
  return (await ctx.db.query("ttMediaStaff").withIndex("by_userId", (q) => q.eq("userId", r.userId!)).take(50)).some((s) => s.houseId === h._id && !s.channelId && s.status === "active" && s.perms.includes(perm));
};
const houseOut = (h: House) => ({ id: h._id, name: h.name, about: h.about ?? null, logo_url: h.logoUrl ?? null, status: h.status, owner_id: h.ownerId, shop_id: h.shopId ?? null });
const stationOut = (c: Channel) => ({ id: c._id, kind: c.kind, name: c.name, logo_url: c.logoUrl ?? null, cover_url: c.coverUrl ?? null, category: c.category, status: c.status, comments_off: !!c.commentsOff });
type Rate = { name: string; seconds?: number; price: number; per: string };
const rateOf = (c: Channel): Rate[] => { try { return JSON.parse(c.rateCard || "[]"); } catch { return []; } };
const pollOut = async (ctx: QueryCtx, p: Doc<"ttMediaPolls">, me?: Id<"ttUsers">) => {
  const mine = me ? await ctx.db.query("ttMediaVotes").withIndex("by_pollId_and_userId", (q) => q.eq("pollId", p._id).eq("userId", me)).first() : null, total = p.votes.reduce((a, b) => a + b, 0);
  return { id: p._id, question: p.question, options: p.options.map((t, i) => ({ text: t, votes: p.votes[i] ?? 0, pct: total ? Math.round(((p.votes[i] ?? 0) / total) * 100) : 0 })), total, open: p.status === "open" && (!p.closesAt || p.closesAt > Date.now()), my_choice: mine?.choice ?? null, closes_at: p.closesAt ?? null };
};

export const handlers: Handlers = {
  // ---------------- houses ----------------
  /** My media houses and every station where I work. */
  "GET /media/mine": read("user", async (ctx, r) => {
    const houses = new Map<string, House>(), places = [];
    for (const h of await ctx.db.query("ttMediaHouses").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId!)).take(20)) houses.set(h._id, h);
    for (const s of (await ctx.db.query("ttMediaStaff").withIndex("by_userId", (q) => q.eq("userId", r.userId!)).take(50)).filter((x) => x.status !== "off")) {
      const h = await ctx.db.get("ttMediaHouses", s.houseId); if (h) houses.set(h._id, h);
      places.push({ id: s._id, house_id: s.houseId, channel_id: s.channelId ?? null, role: s.role, perms: s.perms, status: s.status });
    }
    const out = [];
    for (const h of houses.values()) out.push({ ...houseOut(h), mine: h.ownerId === r.userId, stations: (await ctx.db.query("ttSocialChannels").withIndex("by_houseId", (q) => q.eq("houseId", h._id)).take(40)).map(stationOut) });
    const own = (await ctx.db.query("ttSocialChannels").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId!)).take(20)).filter((c) => !c.houseId).map(stationOut);
    return { houses: out, places, own_stations: own, perms: PERMS.map((k) => ({ key: k, label: PERM_WORDS[k] })), roles: Object.entries(ROLES).map(([name, perms]) => ({ name, perms })), verified: !!r.user?.verifiedAt };
  }),
  /** A verified person asks to open a media house; Jamii approves it. */
  "POST /media/houses": write("user", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(2).max(80), about: S.txt(500), logoUrl: MEDIA0, shopId: S.ID.optional() }));
    if (!r.user.verifiedAt) throw fail(403, "Get verified first: media houses are opened only by verified people", "VERIFY_FIRST");
    if ((await ctx.db.query("ttMediaHouses").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(5)).length >= 3) throw fail(400, "You already have 3 media houses", "TOO_MANY");
    const sid = b.shopId ? ctx.db.normalizeId("ttMarketShops", b.shopId) : null, shop = sid ? await ctx.db.get("ttMarketShops", sid) : null;
    if (b.shopId && (!shop || shop.ownerId !== r.userId)) throw fail(400, "Choose one of your own businesses", "SHOP");
    const id = await ctx.db.insert("ttMediaHouses", { ownerId: r.userId, name: b.name, about: b.about || undefined, logoUrl: b.logoUrl || undefined, shopId: shop?._id, status: r.isAdmin ? "active" : "asked" });
    if (!r.isAdmin) await S.notify(ctx, await admins(ctx), "New media house to approve", b.name, "/admin/media-houses");
    return created({ house: houseOut((await ctx.db.get("ttMediaHouses", id))!) });
  }),
  "PUT /media/houses/:id": write("user", async (ctx, r) => {
    const h = await houseOf(ctx, r.params.id), b = r.body(z.object({ name: z.string().trim().min(2).max(80).optional(), about: S.txt(500), logoUrl: MEDIA0 }));
    if (!(await mayRunHouse(ctx, h, r, "manage_stations"))) throw fail(403, "Only the house admin can change this", "FORBIDDEN");
    await ctx.db.patch("ttMediaHouses", h._id, { ...(b.name ? { name: b.name } : {}), ...(b.about !== undefined ? { about: b.about || undefined } : {}), ...(b.logoUrl !== undefined ? { logoUrl: b.logoUrl || undefined } : {}) }); return S.OK;
  }),
  "GET /media/admin/houses": read("admin", async (ctx) => {
    const out = []; for (const status of ["asked", "active", "off"]) for (const h of await ctx.db.query("ttMediaHouses").withIndex("by_status", (q) => q.eq("status", status)).order("desc").take(100)) { const o = await ctx.db.get("ttUsers", h.ownerId); out.push({ ...houseOut(h), owner: S.nameOf(o), owner_verified: !!o?.verifiedAt }); }
    return { items: out };
  }),
  "POST /media/admin/houses/:id": write("admin", async (ctx, r) => {
    const h = await houseOf(ctx, r.params.id), { status } = r.body(z.object({ status: z.enum(["active", "off"]) }));
    await ctx.db.patch("ttMediaHouses", h._id, { status }); await S.notify(ctx, [h.ownerId], status === "active" ? `${h.name} is approved` : `${h.name} was turned off`, status === "active" ? "You can now add TV and radio stations and your staff." : null, "/live/media"); return S.OK;
  }),
  /** Add a TV, radio or podcast station to an approved house. Logo and cover are uploads from the phone. */
  "POST /media/houses/:id/stations": write("user", async (ctx, r) => {
    const h = await houseOf(ctx, r.params.id), b = r.body(z.object({ kind: z.enum(["tv", "radio", "podcast"]), name: z.string().trim().min(2).max(60), about: S.txt(500), category: z.string().trim().min(2).max(30).default("general"), logoUrl: S.MEDIA, coverUrl: MEDIA0, brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional() }));
    if (h.status !== "active") throw fail(400, "Jamii has not approved this media house yet", "NOT_APPROVED");
    if (!(await mayRunHouse(ctx, h, r, "manage_stations"))) throw fail(403, "You need the “Edit stations” permission", "FORBIDDEN");
    if ((await ctx.db.query("ttSocialChannels").withIndex("by_houseId", (q) => q.eq("houseId", h._id)).take(40)).length >= 30) throw fail(400, "That is enough stations for one house", "TOO_MANY");
    const id = await ctx.db.insert("ttSocialChannels", { kind: b.kind, country: "KE", name: b.name, about: b.about || undefined, ownAbout: b.about || undefined, logoUrl: b.logoUrl, coverUrl: b.coverUrl || undefined, brandColor: b.brandColor, membersOnly: false, category: b.category, rank: 500, ownerId: h.ownerId, houseId: h._id, status: "active" });
    return created({ station: stationOut((await ctx.db.get("ttSocialChannels", id))!) });
  }),

  // ---------------- staff ----------------
  "GET /media/houses/:id/staff": read("user", async (ctx, r) => {
    const h = await houseOf(ctx, r.params.id); if (!(await mayRunHouse(ctx, h, r, "manage_staff"))) throw fail(403, "You need the “Staff” permission", "FORBIDDEN");
    const items = []; for (const s of await ctx.db.query("ttMediaStaff").withIndex("by_houseId", (q) => q.eq("houseId", h._id)).take(300)) { const u = await ctx.db.get("ttUsers", s.userId); items.push({ id: s._id, user_id: s.userId, name: S.nameOf(u), phone: u?.phone ?? null, channel_id: s.channelId ?? null, role: s.role, perms: s.perms, status: s.status }); }
    return { items };
  }),
  /** Add a person by phone number to the whole house or one station, with a role and the boxes ticked. */
  "POST /media/houses/:id/staff": write("user", async (ctx, r) => {
    const h = await houseOf(ctx, r.params.id), b = r.body(z.object({ phone: z.string().trim().min(9).max(20), channelId: S.ID.optional(), role: z.string().trim().min(2).max(40), perms: z.array(PERM).min(1).max(PERMS.length) }));
    if (!(await mayRunHouse(ctx, h, r, "manage_staff"))) throw fail(403, "You need the “Staff” permission", "FORBIDDEN");
    let phone: string; try { phone = normalizePhone(b.phone); } catch { throw fail(400, "Write a Kenyan phone number, like 0712 345 678", "PHONE_INVALID"); }
    const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first(); if (!u) throw fail(404, "Nobody on Jamii has that number yet. Ask them to join first.", "NOT_FOUND");
    let channelId: Id<"ttSocialChannels"> | undefined; if (b.channelId) { const c = await channelOf(ctx, b.channelId); if (c.houseId !== h._id) throw fail(400, "That station is not in this house", "BAD_REQUEST"); channelId = c._id; }
    // somebody who is not the house admin cannot give boxes they do not have themselves
    if (!r.isAdmin && h.ownerId !== r.userId) { const mine = new Set((await ctx.db.query("ttMediaStaff").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(50)).filter((s) => s.houseId === h._id && s.status === "active").flatMap((s) => s.perms)); if (b.perms.some((p) => !mine.has(p))) throw fail(403, "You can only give permissions that you have", "FORBIDDEN"); }
    const old = (await ctx.db.query("ttMediaStaff").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(50)).find((s) => s.houseId === h._id && (s.channelId ?? null) === (channelId ?? null));
    if (old) await ctx.db.patch("ttMediaStaff", old._id, { role: b.role, perms: b.perms, status: "active" });
    else await ctx.db.insert("ttMediaStaff", { houseId: h._id, channelId, userId: u._id, role: b.role, perms: b.perms, status: "active" });
    await S.notify(ctx, [u._id], `You are now ${b.role} at ${h.name}`, "Open Jamii Live → Media house to start.", "/live/media"); return S.OK;
  }),
  "DELETE /media/staff/:id": write("user", async (ctx, r) => {
    const sid = ctx.db.normalizeId("ttMediaStaff", r.params.id), s = sid ? await ctx.db.get("ttMediaStaff", sid) : null; if (!s) throw fail(404, "Not found", "NOT_FOUND");
    const h = await ctx.db.get("ttMediaHouses", s.houseId); if (!h || (s.userId !== r.userId && !(await mayRunHouse(ctx, h, r, "manage_staff")))) throw fail(403, "You need the “Staff” permission", "FORBIDDEN");
    await ctx.db.patch("ttMediaStaff", s._id, { status: "off" }); return S.OK;
  }),

  // ---------------- the station's control room ----------------
  "GET /media/stations/:id/room": read("user", async (ctx, r) => {
    const c = await channelOf(ctx, r.params.id), p = await mustDo(ctx, c, r), calls = [], polls = [];
    if (p.has("manage_live")) for (const status of ["onair", "waiting"]) for (const x of await ctx.db.query("ttMediaCalls").withIndex("by_channelId_and_status", (q) => q.eq("channelId", c._id).eq("status", status)).order("asc").take(60)) { const u = await ctx.db.get("ttUsers", x.userId); calls.push({ id: x._id, kind: x.kind, topic: x.topic, status: x.status, at: x.at, name: S.nameOf(u), phone: x.kind === "call" ? u?.phone ?? null : null, user_id: x.userId }); }
    for (const x of await ctx.db.query("ttMediaPolls").withIndex("by_channelId_and_status", (q) => q.eq("channelId", c._id).eq("status", "open")).order("desc").take(5)) polls.push(await pollOut(ctx, x, r.me));
    const n = await S.counts(ctx, `ch:${c._id}`), streams = (await ctx.db.query("ttSocialStreams").withIndex("by_status", (q) => q.eq("status", "live")).take(100)).filter((s) => s.channelId === c._id);
    return {
      station: stationOut(c), perms: [...p], calls, polls, rate_card: p.has("view_finance") || p.has("manage_ads") ? rateOf(c) : null,
      numbers: p.has("view_analytics") ? { followers: n.followers, likes: n.likes ?? 0, comments: n.comments, viewers_now: streams.reduce((a, s) => a + s.viewers, 0), peak: streams.reduce((a, s) => Math.max(a, s.peak), 0) } : null
    };
  }),
  "PUT /media/stations/:id/rates": write("user", async (ctx, r) => {
    const c = await channelOf(ctx, r.params.id); await mustDo(ctx, c, r, "view_finance");
    const { items } = r.body(z.object({ items: z.array(z.object({ name: z.string().trim().min(2).max(60), seconds: z.number().int().min(0).max(3600).optional(), price: z.number().int().min(0).max(100_000_000), per: z.string().trim().min(2).max(30) })).max(30) }));
    await ctx.db.patch("ttSocialChannels", c._id, { rateCard: JSON.stringify(items) }); return S.OK;
  }),
  /** Advertisers see the rate card before they book. */
  "GET /media/stations/:id/rates": read("guest", async (ctx, r) => { const c = await channelOf(ctx, r.params.id); return { items: rateOf(c) }; }),
  "POST /media/stations/:id/comments": write("user", async (ctx, r) => { const c = await channelOf(ctx, r.params.id), { off } = r.body(z.object({ off: z.boolean() })); await mustDo(ctx, c, r, "manage_live"); await ctx.db.patch("ttSocialChannels", c._id, { commentsOff: off || undefined }); return S.OK; }),

  // ---------------- polls ----------------
  "POST /media/stations/:id/polls": write("user", async (ctx, r) => {
    const c = await channelOf(ctx, r.params.id), b = r.body(z.object({ question: z.string().trim().min(3).max(200), options: z.array(z.string().trim().min(1).max(80)).min(2).max(6), minutes: z.number().int().min(1).max(10080).optional() }));
    await mustDo(ctx, c, r, "manage_live");
    const id = await ctx.db.insert("ttMediaPolls", { channelId: c._id, byId: r.userId, question: b.question, options: b.options, votes: b.options.map(() => 0), status: "open", closesAt: b.minutes ? Date.now() + b.minutes * 60_000 : undefined });
    return created({ poll: await pollOut(ctx, (await ctx.db.get("ttMediaPolls", id))!, r.me) });
  }),
  "GET /media/stations/:id/polls": read("guest", async (ctx, r) => { const c = await channelOf(ctx, r.params.id), items = []; for (const x of await ctx.db.query("ttMediaPolls").withIndex("by_channelId_and_status", (q) => q.eq("channelId", c._id).eq("status", "open")).order("desc").take(3)) items.push(await pollOut(ctx, x, r.me)); return { items }; }),
  "POST /media/polls/:id/vote": write("user", async (ctx, r) => {
    const pid = ctx.db.normalizeId("ttMediaPolls", r.params.id), p = pid ? await ctx.db.get("ttMediaPolls", pid) : null, { choice } = r.body(z.object({ choice: z.number().int().min(0).max(5) }));
    if (!p || p.status !== "open" || (p.closesAt && p.closesAt < Date.now())) throw fail(400, "This poll is closed", "CLOSED"); if (choice >= p.options.length) throw fail(400, "Choose one of the answers", "BAD_REQUEST");
    const old = await ctx.db.query("ttMediaVotes").withIndex("by_pollId_and_userId", (q) => q.eq("pollId", p._id).eq("userId", r.userId)).first(), votes = [...p.votes];
    if (old) { if (old.choice === choice) return { poll: await pollOut(ctx, p, r.me) }; votes[old.choice] = Math.max(0, votes[old.choice] - 1); await ctx.db.patch("ttMediaVotes", old._id, { choice }); } else await ctx.db.insert("ttMediaVotes", { pollId: p._id, userId: r.userId, choice });
    votes[choice] += 1; await ctx.db.patch("ttMediaPolls", p._id, { votes }); return { poll: await pollOut(ctx, (await ctx.db.get("ttMediaPolls", p._id))!, r.me) };
  }),
  "POST /media/polls/:id/close": write("user", async (ctx, r) => { const pid = ctx.db.normalizeId("ttMediaPolls", r.params.id), p = pid ? await ctx.db.get("ttMediaPolls", pid) : null; if (!p) throw fail(404, "Not found", "NOT_FOUND"); await mustDo(ctx, (await ctx.db.get("ttSocialChannels", p.channelId))!, r, "manage_live"); await ctx.db.patch("ttMediaPolls", p._id, { status: "closed" }); return S.OK; }),

  // ---------------- call-ins, song requests, shout-outs ----------------
  /** A listener joins the queue (one waiting at a time per station). */
  "POST /media/stations/:id/calls": write("user", async (ctx, r) => {
    const c = await channelOf(ctx, r.params.id), b = r.body(z.object({ kind: z.enum(["call", "request", "shoutout"]), topic: z.string().trim().min(2).max(200) }));
    const waiting = (await ctx.db.query("ttMediaCalls").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(10)).find((x) => x.channelId === c._id && (x.status === "waiting" || x.status === "onair"));
    if (waiting) throw fail(400, "You are already in the queue of this station", "QUEUED");
    const id = await ctx.db.insert("ttMediaCalls", { channelId: c._id, userId: r.userId, kind: b.kind, topic: b.topic, status: "waiting", at: Date.now() });
    const ahead = (await ctx.db.query("ttMediaCalls").withIndex("by_channelId_and_status", (q) => q.eq("channelId", c._id).eq("status", "waiting")).take(200)).length - 1;
    return created({ id, ahead });
  }),
  "GET /media/stations/:id/calls/mine": read("user", async (ctx, r) => {
    const c = await channelOf(ctx, r.params.id), x = (await ctx.db.query("ttMediaCalls").withIndex("by_userId", (q) => q.eq("userId", r.userId!)).order("desc").take(10)).find((y) => y.channelId === c._id && (y.status === "waiting" || y.status === "onair"));
    if (!x) return { call: null }; const before = (await ctx.db.query("ttMediaCalls").withIndex("by_channelId_and_status", (q) => q.eq("channelId", c._id).eq("status", "waiting")).take(200)).filter((y) => y.at < x.at).length;
    return { call: { id: x._id, kind: x.kind, topic: x.topic, status: x.status, ahead: before } };
  }),
  /** The presenter puts a caller on air, finishes or drops; the listener may leave the queue. */
  "POST /media/calls/:id/:what": write("user", async (ctx, r) => {
    const cid = ctx.db.normalizeId("ttMediaCalls", r.params.id), x = cid ? await ctx.db.get("ttMediaCalls", cid) : null; if (!x) throw fail(404, "Not found", "NOT_FOUND");
    const what = z.enum(["onair", "done", "dropped", "leave"]).parse(r.params.what), c = (await ctx.db.get("ttSocialChannels", x.channelId))!;
    if (what === "leave") { if (x.userId !== r.userId) throw fail(403, "Not yours", "FORBIDDEN"); await ctx.db.patch("ttMediaCalls", x._id, { status: "dropped" }); return S.OK; }
    await mustDo(ctx, c, r, "manage_live"); await ctx.db.patch("ttMediaCalls", x._id, { status: what });
    if (what === "onair") await S.notify(ctx, [x.userId], x.kind === "call" ? `${c.name} is calling you now` : `${c.name} is playing your ${x.kind === "request" ? "request" : "shout-out"} now`, x.topic, `/live/c/${c._id}`);
    return S.OK;
  }),
};
export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });
export type { MutationCtx };
