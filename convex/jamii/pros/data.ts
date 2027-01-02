/**
 * Bookings with professionals and service businesses (lawyers, clinics, salons, fundis ...).
 * The client pays when booking. The money waits in ESCROW and reaches the business when the client says it is done,
 * or by itself 24 hours after the business marks it done. A problem stops that and Jamii decides.
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, kes, toCents } from "../kit";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { cutOf, jamiiWallet, payPart, payer, putAside } from "../core/house";
import { admins, notify } from "../market/engine";
import { MEDIA, nameOf } from "../social/core";
import { categoryByKey } from "../business/catalog";
import { cancelCost, ruleLines, ruleOf, rulesNow } from "../book/rules";
import { addReview } from "../book/data";
import { DAY_MS, dayOf, slotsFor } from "./slots";

const ID = z.string().min(5).max(64), txt = (n: number) => z.string().trim().max(n), HOUR = 3600_000;
export const HOW: Record<string, string> = { video: "Video call", voice: "Voice call", office: "At the office", visit: "They come to you" };
type Pro = Doc<"ttPros">; type Book = Doc<"ttProBookings">;
const proOf = async (ctx: QueryCtx, id: string) => { const p = ctx.db.normalizeId("ttPros", id), x = p ? await ctx.db.get("ttPros", p) : null, m = x ? await ctx.db.get("ttMerchants", x.merchantId) : null; if (!x || !m) throw fail(404, "This page is not here", "NOT_FOUND"); return { p: x, m }; };
const myPro = (ctx: QueryCtx, m: Id<"ttMerchants">) => ctx.db.query("ttPros").withIndex("by_merchantId", (q) => q.eq("merchantId", m)).unique();
const services = (ctx: QueryCtx, p: Pro) => ctx.db.query("ttProServices").withIndex("by_proId", (q) => q.eq("proId", p._id)).take(60);
const service = (s: Doc<"ttProServices">) => ({ id: s._id, name: s.name, about: s.about ?? null, price: kes(s.cents), minutes: s.minutes, how: s.how, how_text: HOW[s.how], on: s.on });
const selling = (m: Doc<"ttMerchants">) => m.status === "active" && (m.verified || !!m.isDemo);
/** What cancelling costs the client now. Bookings from before the rules, and free ones, cost nothing. */
const costOf = (b: Book, now: number) => (b.cents && b.rule ? cancelCost(b.rule, b._creationTime, b.startsAt, now) : { ok: now < b.startsAt, pct: 0 });
const kindOf = (m: Doc<"ttMerchants">) => { const c = categoryByKey(m.bizCategory ?? "other"); return { category: c.key, label: c.subs.find((s) => s.key === m.bizSub)?.label ?? c.label, icon: c.icon }; };
async function card(ctx: QueryCtx, p: Pro, m: Doc<"ttMerchants">) {
  const ss = (await services(ctx, p)).filter((s) => s.on), licence = await ctx.db.query("ttBusinessPapers").withIndex("by_merchantId_and_key", (q) => q.eq("merchantId", m._id).eq("key", "licence")).first();
  return { id: p._id, name: m.name, title: p.title, about: p.about ?? null, photo: p.photo ?? m.logo ?? null, languages: p.languages ?? null, county: p.county ?? m.county ?? null, location: m.location ?? null, ...kindOf(m), verified: m.verified && !m.isDemo, licence: licence?.status === "ok" && (!licence.expiresOn || licence.expiresOn >= dayOf(Date.now())) ? { number: licence.number ?? null, until: licence.expiresOn ?? null } : null, from: ss.length ? kes(Math.min(...ss.map((s) => s.cents))) : null, online: ss.some((s) => s.how === "video" || s.how === "voice"), example: !!p.demo, stars: p.reviews ? Math.round(((p.stars ?? 0) / p.reviews) * 10) / 10 : null, reviews: p.reviews ?? 0 };
}
const busy = (ctx: QueryCtx, p: Pro, from: number, to: number) => ctx.db.query("ttProBookings").withIndex("by_proId_and_startsAt", (q) => q.eq("proId", p._id).gte("startsAt", from - 8 * HOUR).lt("startsAt", to)).take(1000).then((l) => l.filter((b) => !["cancelled", "refunded"].includes(b.status)));
async function bookOut(ctx: QueryCtx, b: Book, side: "client" | "business") {
  const m = await ctx.db.get("ttMerchants", b.merchantId), u = await ctx.db.get("ttUsers", b.userId), now = Date.now(), c = costOf(b, now), seen = await ctx.db.query("ttBookReviews").withIndex("by_booking", (q) => q.eq("booking", b._id)).first();
  return { id: b._id, pro_id: b.proId, business: m?.name ?? "Business", client: nameOf(u), client_phone: side === "business" ? u?.phone ?? null : null, service: b.service, how: b.how, how_text: HOW[b.how], starts_at: b.startsAt, ends_at: b.endsAt, price: kes(b.cents), status: b.status, note: b.note ?? null, place: b.how === "office" ? m?.location ?? null : b.place ?? null, why: b.why ?? null, auto_at: b.autoAt ?? null,
    call_with: side === "client" ? m?.ownerId ?? null : b.userId, example: !!b.demo, cancel_pct: c.pct, cancel_fee: kes(cutOf(b.cents, c.pct)), fee: b.feeCents ? kes(b.feeCents) : null, can_review: side === "client" && !b.demo && !seen && ["paid", "done"].includes(b.status), can_call: b.status === "booked" && !b.demo && ["video", "voice"].includes(b.how) && now > b.startsAt - 10 * 60_000 && now < b.endsAt + 30 * 60_000, can_cancel: b.status === "booked" && (side === "business" || c.ok) };
}
const bookOf = async (ctx: QueryCtx, id: string) => { const b = ctx.db.normalizeId("ttProBookings", id), x = b ? await ctx.db.get("ttProBookings", b) : null; if (!x) throw fail(404, "Booking not found", "NOT_FOUND"); return x; };
const mineBook = async (ctx: QueryCtx, r: Ask) => { const b = await bookOf(ctx, r.params.id); if (b.userId !== r.userId) throw fail(404, "Booking not found", "NOT_FOUND"); return b; };
const deskBook = async (ctx: QueryCtx, r: Ask) => { const b = await bookOf(ctx, r.params.id); if (b.merchantId !== r.m._id) throw fail(404, "Booking not found", "NOT_FOUND"); return b; };
const staffOf = async (ctx: QueryCtx, m: Id<"ttMerchants">) => (await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", m)).take(200)).filter((x) => x.status === "active" && ["owner", "manager"].includes(x.role)).map((x) => x.userId).slice(0, 10);

/** The money goes to the business (Jamii keeps its share) or all back to the client. Decided once. */
async function finish(ctx: MutationCtx, b: Book, ok: boolean, why?: string, pct = 0) {
  if (["paid", "refunded", "cancelled"].includes(b.status)) return;
  const m = await ctx.db.get("ttMerchants", b.merchantId);
  if (b.hold && b.cents > 0) {
    const rules = await rulesNow(ctx), fee = ok ? 0 : cutOf(b.cents, pct), house = rules.feeTo === "jamii" ? fee : cutOf(fee, rules.share);
    if (fee > 0) { if (fee > house) { if (!m?.waasAccount) throw fail(400, "This business has no open wallet", "NO_WALLET"); await payPart(ctx, b.hold, { part: "fee", to: m.waasAccount, cents: fee - house, title: `Cancelling fee: ${b.service}`, kind: "release" }); } await payPart(ctx, b.hold, { part: "jamii", to: await jamiiWallet(ctx), cents: house, title: "Jamii share of a cancelling fee", kind: "fee" }); await ctx.db.patch("ttProBookings", b._id, { feeCents: fee }); }
    if (!ok) await payPart(ctx, b.hold, { part: "back", to: b.hold.account, cents: b.cents - fee, title: `Money back: ${b.service}`, kind: "refund" });
    else { if (!m?.waasAccount) throw fail(400, "This business has no open wallet", "NO_WALLET"); const cut = cutOf(b.cents, rules.share); await payPart(ctx, b.hold, { part: "pro", to: m.waasAccount, cents: b.cents - cut, title: `Booking: ${b.service}`, kind: "release" }); await payPart(ctx, b.hold, { part: "jamii", to: await jamiiWallet(ctx), cents: cut, title: "Jamii share of a booking", kind: "fee" }); }
  }
  return ctx.db.patch("ttProBookings", b._id, { status: ok ? "paid" : why === "cancelled" ? "cancelled" : "refunded", autoAt: undefined });
}
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose the time");

export const handlers: Handlers = {
  "GET /pros": read("guest", async (ctx, r) => {
    const f = r.query(z.object({ q: txt(60).optional(), cat: z.string().max(30).optional(), sub: z.string().max(30).optional(), county: z.string().max(40).optional(), online: z.string().optional() })), items = [], words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    for (const p of await ctx.db.query("ttPros").withIndex("by_on", (q) => q.eq("on", true)).order("desc").take(600)) {
      const m = await ctx.db.get("ttMerchants", p.merchantId); if (!m || !selling(m) || (f.cat && m.bizCategory !== f.cat) || (f.sub && m.bizSub !== f.sub)) continue;
      const c = await card(ctx, p, m); if ((f.county && c.county !== f.county) || (f.online && !c.online) || c.from === null) continue;
      if (words.length && !words.every((w) => `${c.name} ${c.title} ${c.label} ${c.about ?? ""} ${c.county ?? ""}`.toLowerCase().includes(w))) continue;
      items.push(c); if (items.length >= 60) break;
    }
    return { items };
  }),
  "GET /pros/bookings": read("user", async (ctx, r) => { const items = []; for (const b of await ctx.db.query("ttProBookings").withIndex("by_userId_and_startsAt", (q) => q.eq("userId", r.userId)).order("desc").take(80)) items.push(await bookOut(ctx, b, "client")); const files = []; for (const x of await ctx.db.query("ttProFiles").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(40)) { const notes = (await ctx.db.query("ttProNotes").withIndex("by_fileId", (q) => q.eq("fileId", x._id)).order("desc").take(200)).filter((n) => n.shared); if (notes.length) files.push({ id: x._id, title: x.title, business: (await ctx.db.get("ttMerchants", x.merchantId))?.name ?? "", notes: notes.map((n) => ({ id: n._id, kind: n.kind, text: n.text, url: n.url ?? null, due: n.due ?? null, at: n._creationTime })) }); } return { items, files }; }),
  "GET /pros/desk": read("staff", async (ctx, r) => {
    const p = await myPro(ctx, r.m._id), bs = p ? await ctx.db.query("ttProBookings").withIndex("by_proId_and_startsAt", (q) => q.eq("proId", p._id).gte("startsAt", Date.now() - 30 * DAY_MS)).take(400) : [], items = []; for (const b of bs) items.push(await bookOut(ctx, b, "business"));
    return { page: p ? { id: p._id, title: p.title, about: p.about ?? "", photo: p.photo ?? "", languages: p.languages ?? "", on: p.on, hours: p.hours, gap: p.gap, ahead: p.ahead } : null, kind: kindOf(r.m), name: r.m.name, selling: selling(r.m), services: p ? (await services(ctx, p)).map(service) : [], bookings: items, share: (await rulesNow(ctx)).share, manager: r.manager, how: HOW };
  }),
  "PUT /pros/desk": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ title: txt(80).min(3), about: txt(1200).optional(), photo: MEDIA.or(z.literal("")).optional(), languages: txt(80).optional(), on: z.boolean(), gap: z.number().int().min(0).max(120), ahead: z.number().int().min(1).max(60), hours: z.array(z.object({ day: z.number().int().min(0).max(6), from: hhmm, to: hhmm })).max(21) }));
    if (b.hours.some((h) => h.from >= h.to)) throw fail(400, "The closing time must be after the opening time", "VALIDATION");
    const f = { ...b, about: b.about || undefined, photo: b.photo || undefined, languages: b.languages || undefined, county: r.m.county }, p = await myPro(ctx, r.m._id);
    if (p) await ctx.db.patch("ttPros", p._id, f); else await ctx.db.insert("ttPros", { merchantId: r.m._id, ...f });
    return { ok: true };
  }),
  "POST /pros/desk/services": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ id: ID.optional(), name: txt(80).min(2), about: txt(300).optional(), price: z.number().min(0).max(500_000), minutes: z.number().int().min(10).max(480), how: z.enum(["video", "voice", "office", "visit"]), on: z.boolean().default(true) })), p = await myPro(ctx, r.m._id);
    if (!p) throw fail(400, "Save your page first", "NO_PAGE");
    const { id, price, ...rest } = b, f = { ...rest, about: b.about || undefined, cents: toCents(price) }, old = id ? ctx.db.normalizeId("ttProServices", id) : null, x = old ? await ctx.db.get("ttProServices", old) : null;
    if (id) { if (x?.proId !== p._id) throw fail(404, "Service not found", "NOT_FOUND"); await ctx.db.patch("ttProServices", x._id, f); }
    else { if ((await services(ctx, p)).length >= 50) throw fail(400, "That is enough services", "TOO_MANY"); await ctx.db.insert("ttProServices", { proId: p._id, ...f }); }
    return { ok: true };
  }),
  "GET /pros/:id": read("guest", async (ctx, r) => {
    const { p, m } = await proOf(ctx, r.params.id), mine = !!r.me && (await staffOf(ctx, m._id)).includes(r.me); if (!mine && !r.isAdmin && (!p.on || !selling(m))) throw fail(404, "This page is closed for now", "NOT_FOUND");
    const shop = await ctx.db.query("ttMarketShops").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).first();
    return { ...(await card(ctx, p, m)), hours: p.hours, open: p.on && selling(m), mine, owner_id: m.ownerId, shop_id: shop?.status === "verified" ? shop._id : null, services: (await services(ctx, p)).filter((s) => s.on).map(service), rule: ruleLines(ruleOf(await rulesNow(ctx)), null, Date.now()) };
  }),
  "GET /pros/:id/times": read("guest", async (ctx, r) => {
    const { p } = await proOf(ctx, r.params.id), { service: sid } = r.query(z.object({ service: ID })), s = (await services(ctx, p)).find((x) => x._id === sid); if (!s) throw fail(404, "Service not found", "NOT_FOUND");
    const now = Date.now(), to = now + (p.ahead + 1) * DAY_MS; const rules = await rulesNow(ctx); return { days: slotsFor(p, s.minutes, await busy(ctx, p, now, to), now), last_hours: rules.lastHours, rule: ruleLines(ruleOf(rules), null, now), rule_last: ruleLines(ruleOf(rules), now, now), terms: { version: rules.version, text: rules.terms, extra: rules.byCat[(await ctx.db.get("ttMerchants", p.merchantId))?.bizCategory === "health" ? "health" : "pro"] ?? null } };
  }),
  /** Only from routes.ts, after the PIN. */
  "POST /pros/:id/book#": write("user", async (ctx, r) => {
    const { p, m } = await proOf(ctx, r.params.id), b = r.body(z.object({ service: ID, at: z.number().int(), note: txt(500).optional(), place: txt(160).optional(), cents: z.number().int(), agree: z.literal(true, { errorMap: () => ({ message: "Read and agree to the terms first" }) }), version: z.number().int() })), s = (await services(ctx, p)).find((x) => x._id === b.service && x.on), rules = await rulesNow(ctx);
    if (b.version !== rules.version) throw fail(400, "The terms just changed. Read them again.", "TERMS_CHANGED");
    if (!s || !p.on || !selling(m)) throw fail(404, "This cannot be booked now", "NOT_FOUND");
    if (s.cents !== b.cents) throw fail(400, "The price just changed. Look at it again.", "PRICE_CHANGED");
    if (m.ownerId === r.userId) throw fail(400, "This is your own page", "OWN");
    if (s.how === "visit" && !b.place) throw fail(400, "Write where they should come", "VALIDATION");
    const now = Date.now(); if (!slotsFor(p, s.minutes, await busy(ctx, p, now, now + (p.ahead + 1) * DAY_MS), now).some((d) => d.times.includes(b.at))) throw fail(400, "Somebody just took that time. Choose another one.", "TAKEN");
    if ((await ctx.db.query("ttProBookings").withIndex("by_userId_and_startsAt", (q) => q.eq("userId", r.userId).gt("startsAt", now)).take(40)).filter((x) => x.status === "booked").length >= 20) throw fail(400, "You have many bookings already", "TOO_MANY");
    const id = await ctx.db.insert("ttProBookings", { proId: p._id, merchantId: m._id, serviceId: s._id, userId: r.userId, service: s.name, how: s.how, startsAt: b.at, endsAt: b.at + s.minutes * 60_000, cents: s.cents, status: "booked", note: b.note || undefined, place: s.how === "visit" ? b.place : undefined, rule: ruleOf(rules), terms: rules.version, demo: p.demo || undefined });
    if (p.demo) return created({ id }); // an example: no money moves and nobody is told
    if (s.cents > 0) await ctx.db.patch("ttProBookings", id, { hold: await putAside(ctx, await payer(ctx, r.user), { ref: `book:${id}`, cents: s.cents, title: `${s.name}, ${m.name}`, kind: "booking" }) });
    await notify(ctx, await staffOf(ctx, m._id), `New booking: ${s.name}`, `${nameOf(r.user)}${s.cents ? `, ${formatKes(s.cents)} paid and held` : ""}`, "/merchant/practice");
    return created({ id });
  }),
  "POST /pros/bookings/:id/cancel": write("user", async (ctx, r) => { const b = await mineBook(ctx, r); if (b.status !== "booked") throw fail(400, "This booking cannot be cancelled now", "BAD_STATUS"); const c = costOf(b, Date.now()); if (!c.ok) throw fail(400, "It is too late to cancel. Talk to the business about it.", "TOO_LATE"); if (toCents(r.body(z.object({ fee: z.number().min(0).default(0) })).fee) !== cutOf(b.cents, c.pct)) throw fail(400, "The cancelling fee just changed. Look at it again.", "FEE_CHANGED"); if (b.demo) { await ctx.db.patch("ttProBookings", b._id, { status: "cancelled" }); return { ok: true }; } await finish(ctx, b, false, "cancelled", c.pct); await notify(ctx, await staffOf(ctx, b.merchantId), `Booking cancelled: ${b.service}`, nameOf(r.user), "/merchant/practice"); return { ok: true }; }),
  "POST /pros/bookings/:id/ok": write("user", async (ctx, r) => { const b = await mineBook(ctx, r); if (!["booked", "done"].includes(b.status) || Date.now() < b.startsAt) throw fail(400, "Not yet: it has not started", "BAD_STATUS"); await finish(ctx, b, true); await notify(ctx, await staffOf(ctx, b.merchantId), `Paid: ${b.service}`, `${nameOf(r.user)} said it is done.`, "/merchant/practice"); return { ok: true }; }),
  "POST /pros/bookings/:id/problem": write("user", async (ctx, r) => { const b = await mineBook(ctx, r), { why } = r.body(z.object({ why: txt(500).min(5) })); if (!["booked", "done"].includes(b.status) || Date.now() < b.startsAt) throw fail(400, "You can say this after it starts", "BAD_STATUS"); await ctx.db.patch("ttProBookings", b._id, { status: "problem", why, autoAt: undefined }); await notify(ctx, [...(await admins(ctx)), ...(await staffOf(ctx, b.merchantId))], `Problem with a booking: ${b.service}`, why, undefined); return { ok: true }; }),
  "POST /pros/bookings/:id/review": write("user", async (ctx, r) => { const b = await mineBook(ctx, r), { stars, text } = r.body(z.object({ stars: z.number().int().min(1).max(5), text: txt(600).min(3) })); if (b.demo || !["paid", "done"].includes(b.status)) throw fail(400, "You can write a review after the service", "BAD_STATUS"); await addReview(ctx, { target: `pro:${b.proId}`, merchantId: b.merchantId, userId: r.userId, booking: b._id, stars, text }); const p = await ctx.db.get("ttPros", b.proId); if (p) await ctx.db.patch("ttPros", p._id, { stars: (p.stars ?? 0) + stars, reviews: (p.reviews ?? 0) + 1 }); return { ok: true }; }),
  "POST /pros/desk/bookings/:id/done": write("staff", async (ctx, r) => { const b = await deskBook(ctx, r); if (b.status !== "booked" || Date.now() < b.startsAt) throw fail(400, "You can do this after it starts", "BAD_STATUS"); if (b.cents === 0) await ctx.db.patch("ttProBookings", b._id, { status: "paid" }); else { await ctx.db.patch("ttProBookings", b._id, { status: "done", autoAt: Date.now() + DAY_MS }); await notify(ctx, [b.userId], `${b.service} is marked as done`, "If something was wrong, tell us within 24 hours. After that the business is paid.", "/pros/bookings"); } return { ok: true }; }),
  "POST /pros/desk/bookings/:id/cancel": write("manage", async (ctx, r) => { const b = await deskBook(ctx, r), { why } = r.body(z.object({ why: txt(200).optional() })); if (!["booked", "done", "problem"].includes(b.status)) throw fail(400, "This booking is closed", "BAD_STATUS"); await finish(ctx, b, false, "cancelled"); await notify(ctx, [b.userId], `${r.m.name} cancelled ${b.service}`, `${b.cents ? "All your money is back in your wallet. " : ""}${why ?? ""}`, "/pros/bookings"); return { ok: true }; }),

  // ---------------- client files (cases, patients, projects) ----------------
  "GET /pros/desk/files": read("manage", async (ctx, r) => ({ items: (await ctx.db.query("ttProFiles").withIndex("by_merchantId_and_at", (q) => q.eq("merchantId", r.m._id)).order("desc").take(300)).map((f) => ({ id: f._id, client: f.client, phone: f.phone ?? null, title: f.title, status: f.status, at: f.at, on_jamii: !!f.userId })) })),
  "POST /pros/desk/files": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ bookingId: ID.optional(), client: txt(80).optional(), phone: txt(20).optional(), title: txt(120).min(2) })), k = b.bookingId ? await bookOf(ctx, b.bookingId) : null; if (k && k.merchantId !== r.m._id) throw fail(404, "Booking not found", "NOT_FOUND");
    const u = k ? await ctx.db.get("ttUsers", k.userId) : null; if (!u && !b.client) throw fail(400, "Write the client's name", "VALIDATION");
    return created({ id: await ctx.db.insert("ttProFiles", { merchantId: r.m._id, userId: u?._id, client: b.client || nameOf(u), phone: b.phone || u?.phone, title: b.title, status: "open", at: Date.now() }) });
  }),
  "GET /pros/desk/files/:id": read("manage", async (ctx, r) => { const f = await file(ctx, r), notes = []; for (const n of await ctx.db.query("ttProNotes").withIndex("by_fileId", (q) => q.eq("fileId", f._id)).order("desc").take(500)) notes.push({ id: n._id, kind: n.kind, text: n.text, url: n.url ?? null, due: n.due ?? null, done: !!n.done, shared: n.shared, by: nameOf(await ctx.db.get("ttUsers", n.byId)), at: n._creationTime }); return { id: f._id, client: f.client, phone: f.phone ?? null, title: f.title, status: f.status, on_jamii: !!f.userId, notes }; }),
  "POST /pros/desk/files/:id": write("manage", async (ctx, r) => {
    const f = await file(ctx, r), b = r.body(z.object({ status: z.enum(["open", "closed"]).optional(), note: z.object({ kind: z.enum(["note", "todo", "paper"]), text: txt(4000).min(1), url: MEDIA.optional(), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), shared: z.boolean().default(false) }).optional(), tick: ID.optional() }));
    if (b.status) await ctx.db.patch("ttProFiles", f._id, { status: b.status, at: Date.now() });
    if (b.note) { await ctx.db.insert("ttProNotes", { fileId: f._id, byId: r.userId, ...b.note }); await ctx.db.patch("ttProFiles", f._id, { at: Date.now() }); if (b.note.shared && f.userId) await notify(ctx, [f.userId], `${r.m.name} shared something with you`, f.title, "/pros/bookings"); }
    if (b.tick) { const id = ctx.db.normalizeId("ttProNotes", b.tick), n = id ? await ctx.db.get("ttProNotes", id) : null; if (n?.fileId === f._id) await ctx.db.patch("ttProNotes", n._id, { done: !n.done }); }
    return { ok: true };
  }),

  // ---------------- Jamii decides problems ----------------
  "GET /pros/admin/problems": read("admin", async (ctx) => { const items = []; for (const b of await ctx.db.query("ttProBookings").withIndex("by_status_and_startsAt", (q) => q.eq("status", "problem")).take(100)) items.push(await bookOut(ctx, b, "business")); return { items }; }),
  "POST /pros/admin/problems/:id": write("admin", async (ctx, r) => { const b = await bookOf(ctx, r.params.id), { pay } = r.body(z.object({ pay: z.boolean() })); if (b.status !== "problem") throw fail(400, "Already decided", "BAD_STATUS"); await finish(ctx, b, pay); await notify(ctx, [b.userId, ...(await staffOf(ctx, b.merchantId))], `Decided: ${b.service}`, pay ? "The business was paid." : "The money went back to the client.", undefined); return { ok: true }; }),
};
const file = async (ctx: QueryCtx, r: Ask) => { const id = ctx.db.normalizeId("ttProFiles", r.params.id), f = id ? await ctx.db.get("ttProFiles", id) : null; if (f?.merchantId !== r.m._id) throw fail(404, "File not found", "NOT_FOUND"); return f; };

export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });
/** Every 5 minutes: reminders, and paying finished bookings nobody complained about. */
export const tick = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const now = Date.now();
    for (const b of await ctx.db.query("ttProBookings").withIndex("by_status_and_startsAt", (q) => q.eq("status", "booked").gt("startsAt", now).lt("startsAt", now + 65 * 60_000)).take(200)) {
      if (b.demo) continue; const step = b.startsAt - now < 12 * 60_000 ? 2 : 1; if ((b.told ?? 0) >= step) continue;
      const m = await ctx.db.get("ttMerchants", b.merchantId); await ctx.db.patch("ttProBookings", b._id, { told: step });
      await notify(ctx, [b.userId], `${b.service} starts in ${step === 2 ? "10 minutes" : "1 hour"}`, m?.name, "/pros/bookings"); await notify(ctx, await staffOf(ctx, b.merchantId), `${b.service} starts in ${step === 2 ? "10 minutes" : "1 hour"}`, undefined, "/merchant/practice");
    }
    for (const b of await ctx.db.query("ttProBookings").withIndex("by_status_and_startsAt", (q) => q.eq("status", "done")).take(300)) if (b.autoAt && b.autoAt < now) await finish(ctx, b, true);
    // nobody closed it for seven days: the money goes back
    for (const b of await ctx.db.query("ttProBookings").withIndex("by_status_and_startsAt", (q) => q.eq("status", "booked").lt("startsAt", now - 7 * DAY_MS)).take(100)) { if (b.demo) { await ctx.db.patch("ttProBookings", b._id, { status: "paid" }); continue; } await finish(ctx, b, false); await notify(ctx, [b.userId], `Money back: ${b.service}`, "The business did not mark it as done within 7 days.", "/pros/bookings"); }
    return null;
  },
});
