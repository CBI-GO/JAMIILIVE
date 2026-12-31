/**
 * Joining with a Jamii SIM or eSIM: PRACTICE ONLY, for the owner and the people they choose.
 *   kind → last 6 digits (5 tries) → SIM card number (physical only) → ID check → second number → username and wallet → ready
 * The ID check uses three sample people: no camera, no real ID, nothing kept but a sample name and "1*****78", which is all a phone
 * company would send us. A practice number is never a real number: it is not in ttPhoneNumbers, so nothing can call it.
 * Customer care opens a person's SIM only with a code from that person's second number, and every visit is written down.
 * Also here: whether real ID photos may be sent at all (closed until the data protection registration is done).
 */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { askArgs, read, refuse, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { maskId } from "../core/papers";
import { fail } from "../kit";
import { normalizePhone, realPhone } from "../lib";
import { nameOf } from "../social/core";
import { endingsFor, fullNumber, showNumber, tailOf } from "./rules";
import { linkOf, shopOf } from "./shop";

type Uid = Id<"ttUsers">; type Sim = Doc<"ttSims">;
export const TRIES = 5, VISIT_MS = 15 * 60_000;
const DAY = 86400_000, TAIL = z.string().regex(/^\d{6}$/, "The ending has 6 digits"), NUM = z.string().trim().min(9).max(24);
/** Sample people, invented. They show the three answers a real check can give. */
export const SAMPLES = [
  { key: "good", first: "Wanjiku", last: "Sample", id: "12345678", ok: true, why: "" },
  { key: "blurred", first: "Otieno", last: "Sample", id: "23456789", ok: false, why: "The ID photo is not clear. Take it again in good light." },
  { key: "young", first: "Chebet", last: "Sample", id: "34567890", ok: false, why: "This person is under 18, so they cannot open a line." },
];
/** SIM card numbers end with a check digit. Practice cards start with 8925400, which no company uses. */
export function luhn(n: string) { let s = 0; [...n].reverse().forEach((c, i) => { let d = Number(c); if (i % 2) { d *= 2; if (d > 9) d -= 9; } s += d; }); return s % 10 === 0; }
export const practiceCard = (i: number) => { const base = "8925400" + String(41000000000 + i * 7919); for (let d = 0; d < 10; d++) if (luhn(base + d)) return base + d; return base; };
export function readCard(input: string) {
  const n = input.replace(/\D/g, "");
  if (n.length < 18 || n.length > 20) throw fail(400, "The card number has 18 to 20 digits. It is printed on the SIM card.", "BAD_CARD");
  if (!luhn(n)) throw fail(400, "One digit is wrong. Check the card number again.", "BAD_CARD");
  if (!n.startsWith("8925400")) throw fail(400, "This is not a Jamii SIM card", "NOT_OURS");
  return n;
}
const settings = (ctx: QueryCtx) => ctx.db.query("ttSimShop").first();
async function setSettings(ctx: MutationCtx, set: Partial<Omit<Doc<"ttSimShop">, "_id" | "_creationTime">>) { const s = await settings(ctx); if (s) await ctx.db.patch("ttSimShop", s._id, set); else await ctx.db.insert("ttSimShop", { testers: [], ...set }); }
/** May real people send photos of their ID? Only after the owner typed the data protection registration number. */
export const idOpen = async (ctx: QueryCtx) => !!(await settings(ctx))?.odpc;
const allowed = async (ctx: QueryCtx, u: Doc<"ttUsers">) => u.roles.includes("admin") || !!(await settings(ctx))?.testers.includes(u._id);
const must = async (ctx: QueryCtx, u: Doc<"ttUsers">) => { if (!(await allowed(ctx, u))) throw fail(403, "Jamii SIM is not open yet", "NOT_OPEN"); };
export const simOf = (ctx: QueryCtx, userId: Uid) => ctx.db.query("ttSims").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
const mine = async (ctx: QueryCtx, u: Doc<"ttUsers">) => { await must(ctx, u); const s = await simOf(ctx, u._id); if (!s) throw fail(404, "Start first", "NOT_FOUND"); return s; };
const joining = async (ctx: QueryCtx, u: Doc<"ttUsers">) => { const s = await mine(ctx, u); if (s.liveAt) throw fail(400, "This SIM is ready already", "READY"); return s; };
/** Which step comes next. The server decides, so a page that was left can go on. */
export const stepOf = (s: Sim) => (s.liveAt ? "ready" : !s.tail ? "number" : s.kind === "card" && !s.card ? "card" : !s.first ? "id" : !s.second ? "second" : "finish");
const hide = (n: string) => { const s = showNumber(n); return `${s.slice(0, 4)} ••• ${s.slice(-3)}`; };

/** Free: nobody's free Jamii number, and nobody's practice number. One that was picked and left for a day is free again. */
async function freeFor(ctx: QueryCtx, tail: string, userId: Uid) {
  const [n, s] = await Promise.all([ctx.db.query("ttPhoneNumbers").withIndex("by_tail", (q) => q.eq("tail", tail)).unique(), ctx.db.query("ttSims").withIndex("by_tail", (q) => q.eq("tail", tail)).unique()]);
  return (!n || n.userId === userId || (!n.userId && (n.restUntil ?? 0) < Date.now())) && (!s || s.userId === userId || (!s.liveAt && s.at < Date.now() - DAY));
}
async function ideas(ctx: QueryCtx, u: Doc<"ttUsers">, want?: string) {
  const own = await ctx.db.query("ttPhoneNumbers").withIndex("by_userId", (q) => q.eq("userId", u._id)).first(), out: string[] = own ? [own.tail] : [];
  for (const t of [...(want ? endingsFor("254700" + want) : []), ...endingsFor(realPhone(u.phone))]) { if (out.length >= 6) break; if (!out.includes(t) && t !== want && (await freeFor(ctx, t, u._id))) out.push(t); }
  return out;
}
const log = (ctx: MutationCtx, s: Sim, what: string, by?: Uid, why?: string) => ctx.db.insert("ttSimLog", { userId: s.userId, what, by, why, at: Date.now() });
const tell = (ctx: MutationCtx, userId: Uid, title: string, body: string) => ctx.db.insert("ttNotices", { userId, title, body, link: "/sim" });
const logOf = async (ctx: QueryCtx, userId: Uid) => Promise.all((await ctx.db.query("ttSimLog").withIndex("by_userId", (q) => q.eq("userId", userId)).order("desc").take(20)).map(async (l) => { const by = l.by ? await ctx.db.get("ttUsers", l.by) : null; return { id: l._id, what: l.what, why: l.why ?? null, by: by ? nameOf(by) : null, at: l.at }; }));

/** The visit this member of staff has open with this SIM. Without one they see and change nothing. */
async function visit(ctx: QueryCtx, id: string, staff: Uid) {
  const v = ctx.db.normalizeId("ttSimVisits", id), x = v ? await ctx.db.get("ttSimVisits", v) : null, s = x ? await ctx.db.get("ttSims", x.simId) : null;
  if (!x || !s || x.staffId !== staff) throw fail(404, "Visit not found", "NOT_FOUND");
  return { x, s };
}
async function openVisit(ctx: QueryCtx, id: string, staff: Uid) { const v = await visit(ctx, id, staff); if (!v.x.until || v.x.until <= Date.now()) throw fail(400, "This visit has ended. Ask for a new code.", "ENDED"); return v; }
/** Whose number is this: a Jamii practice number, or the second number of one. */
async function find(ctx: QueryCtx, input: string): Promise<Sim> {
  const { series } = await shopOf(ctx), tail = tailOf(series, input);
  const s = tail ? await ctx.db.query("ttSims").withIndex("by_tail", (q) => q.eq("tail", tail)).unique() : await ctx.db.query("ttSims").withIndex("by_second", (q) => q.eq("second", realPhone(normalizePhone(input)))).first();
  if (!s?.liveAt || !s.second) throw fail(404, "No Jamii SIM with this number", "NOT_FOUND");
  return s;
}
const newPuk = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 100_000_000).padStart(8, "0"), newLpa = () => `LPA:1$practice.invalid$PRACTICE-${crypto.randomUUID().slice(0, 13).toUpperCase()}`;

export const handlers: Handlers = {
  "GET /id/open": read("public", async (ctx) => ({ open: await idOpen(ctx) })),
  "GET /sim/me": read("user", async (ctx, r) => {
    const { series } = await shopOf(ctx), ok = await allowed(ctx, r.user), s = ok ? await simOf(ctx, r.userId) : null; if (!ok) return { allowed: false };
    const step = s ? stepOf(s) : "kind", today = s?.tryDay === day();
    return {
      allowed: true, series, step, username: r.user.username ?? null, wallet: r.user.waasStatus === "active", own: showNumber(realPhone(r.user.phone)), ownProved: !!r.user.phoneVerifiedAt, samples: SAMPLES.map(({ key, first, last, id }) => ({ key, name: `${first} ${last}`, id })),
      sim: s && { kind: s.kind, number: s.tail ? showNumber(fullNumber(series, s.tail)) : null, left: TRIES - (today ? s.tries : 0), card: s.card ? `•••• ${s.card.slice(-4)}` : null, name: s.first ? `${s.first} ${s.last}` : null, idMask: s.idMask ?? null, second: s.second ? showNumber(s.second) : null, blocked: !!s.blockedAt, at: s.liveAt ?? null },
      ideas: step === "number" ? (await ideas(ctx, r.user)).map((tail) => ({ tail, show: showNumber(fullNumber(series, tail)) })) : [], log: s ? await logOf(ctx, r.userId) : [], practiceCard: step === "card" ? practiceCard((s!.at % 5000) + 10) : null,
    };
  }),
  "POST /sim/start": write("user", async (ctx, r) => {
    await must(ctx, r.user); const b = r.body(z.object({ kind: z.enum(["esim", "card"]), adult: z.literal(true, { errorMap: () => ({ message: "You must be 18 or older" }) }) })), old = await simOf(ctx, r.userId);
    if (old?.liveAt) throw fail(400, "You have a Jamii SIM already", "READY");
    if (old) await ctx.db.patch("ttSims", old._id, { kind: b.kind, card: b.kind === "esim" ? undefined : old.card }); else await ctx.db.insert("ttSims", { userId: r.userId, kind: b.kind, tries: 0, at: Date.now() });
    return { ok: true };
  }),
  /** Does this ending belong to nobody? Five questions a day; after that the person takes one we offer. */
  "POST /sim/try": write("user", async (ctx, r) => {
    const s = await joining(ctx, r.user), { tail } = r.body(z.object({ tail: TAIL })), { series } = await shopOf(ctx), used = s.tryDay === day() ? s.tries : 0;
    if (used >= TRIES) throw fail(400, "You used your 5 tries today. Choose one of these numbers.", "NO_TRIES");
    const free = await freeFor(ctx, tail, r.userId); await ctx.db.patch("ttSims", s._id, { tries: used + 1, tryDay: day() });
    return { free, left: TRIES - used - 1, show: showNumber(fullNumber(series, tail)), tail, ideas: free ? [] : (await ideas(ctx, r.user, tail)).map((t) => ({ tail: t, show: showNumber(fullNumber(series, t)) })) };
  }),
  "POST /sim/number": write("user", async (ctx, r) => {
    const s = await joining(ctx, r.user), { tail } = r.body(z.object({ tail: TAIL }));
    if (!(await freeFor(ctx, tail, r.userId))) throw fail(400, "Somebody has just taken this number. Choose another.", "TAKEN");
    const left = await ctx.db.query("ttSims").withIndex("by_tail", (q) => q.eq("tail", tail)).unique(); if (left && left._id !== s._id) await ctx.db.patch("ttSims", left._id, { tail: undefined });   // left for more than a day
    await ctx.db.patch("ttSims", s._id, { tail, at: Date.now() }); return { ok: true };
  }),
  "POST /sim/card": write("user", async (ctx, r) => {
    const s = await joining(ctx, r.user), card = readCard(r.body(z.object({ card: z.string().max(40) })).card), other = await ctx.db.query("ttSims").withIndex("by_card", (q) => q.eq("card", card)).first();
    if (s.kind !== "card") throw fail(400, "An eSIM has no card", "NO_CARD");
    if (other && other._id !== s._id) throw fail(400, "This SIM card belongs to somebody else", "TAKEN");
    await ctx.db.patch("ttSims", s._id, { card }); return { ok: true };
  }),
  /** What the phone company would answer. We keep the name and the hidden number, never a picture. */
  "POST /sim/id": write("user", async (ctx, r) => {
    const s = await joining(ctx, r.user), { sample } = r.body(z.object({ sample: z.string().max(20) })), p = SAMPLES.find((x) => x.key === sample);
    if (!p) throw fail(400, "Choose a sample person", "BAD_REQUEST");
    if (!p.ok) return refuse(400, p.why, "ID_REFUSED");
    await ctx.db.patch("ttSims", s._id, { first: p.first, last: p.last, idMask: maskId(p.id) }); return { ok: true };
  }),
  "POST /sim/second/ask#": write("user", async (ctx, r) => {
    await joining(ctx, r.user); const b = r.body(z.object({ number: NUM })), { series } = await shopOf(ctx);
    if (tailOf(series, b.number)) throw fail(400, "Give a number that is not your Jamii number", "SAME");
    const number = realPhone(normalizePhone(b.number)); return { number, known: (realPhone(r.user.phone) === number && !!r.user.phoneVerifiedAt) || (await linkOf(ctx, number))?.userId === r.userId };
  }),
  "POST /sim/second/save#": write("user", async (ctx, r) => { const s = await joining(ctx, r.user); await ctx.db.patch("ttSims", s._id, { second: r.body(z.object({ number: NUM })).number }); return { ok: true }; }),
  "POST /sim/finish": write("user", async (ctx, r) => {
    const s = await joining(ctx, r.user), step = stepOf(s);
    if (step !== "finish") throw fail(400, "One step is still missing", "NOT_READY");
    if (!r.user.pinHash) throw fail(400, "Choose your PIN first, in Settings", "NO_PIN");
    if (!r.user.username) throw fail(400, "Choose a username first", "NO_NAME");
    if (r.user.waasStatus !== "active") throw fail(400, "Open your Jamii Wallet first", "NO_WALLET");
    await ctx.db.patch("ttSims", s._id, { liveAt: Date.now(), puk: newPuk(), lpa: newLpa() }); await log(ctx, s, "made"); return { ok: true };
  }),
  "POST /sim/secret#": write("user", async (ctx, r) => { const s = await mine(ctx, r.user); if (!s.liveAt) throw fail(400, "Not ready yet", "NOT_READY"); if (s.blockedAt) throw fail(400, "This SIM is blocked", "BLOCKED"); await log(ctx, s, "codes"); return { puk: s.puk, lpa: s.kind === "esim" ? s.lpa : null }; }),
  /** Blocking is always allowed, without a PIN: a stolen phone is urgent. Opening again needs customer care. */
  "POST /sim/block": write("user", async (ctx, r) => { const s = await mine(ctx, r.user); if (!s.liveAt) throw fail(400, "Not ready yet", "NOT_READY"); if (!s.blockedAt) { await ctx.db.patch("ttSims", s._id, { blockedAt: Date.now() }); await log(ctx, s, "blocked"); } return { ok: true }; }),
  "POST /sim/again": write("user", async (ctx, r) => { await drop(ctx, await mine(ctx, r.user)); return { ok: true }; }),

  // ---------------- customer care ----------------
  "POST /sim/care/ask#": write("moderator", async (ctx, r) => {
    const b = r.body(z.object({ number: NUM, why: z.string().trim().min(5, "Write why the person called").max(200) })), s = await find(ctx, b.number);
    if (s.userId === r.userId) throw fail(400, "Somebody else must help with your own SIM", "OWN");
    const last = await ctx.db.query("ttSimVisits").withIndex("by_simId", (q) => q.eq("simId", s._id)).order("desc").take(5); if (last.length === 5 && last[4]._creationTime > Date.now() - 3600_000) throw fail(429, "Too many codes for this person. Try again in an hour.", "THROTTLED");
    const id = await ctx.db.insert("ttSimVisits", { simId: s._id, staffId: r.userId, why: b.why }); await log(ctx, s, "asked", r.userId, b.why);
    return { id, second: s.second, show: hide(s.second!) };
  }),
  "POST /sim/care/look#": write("moderator", async (ctx, r) => { const { x, s } = await visit(ctx, r.body(z.object({ id: z.string().max(64) })).id, r.userId); if (x.until) throw fail(400, "This code was used", "USED"); return { second: s.second }; }),
  "POST /sim/care/open#": write("moderator", async (ctx, r) => {
    const { x, s } = await visit(ctx, r.body(z.object({ id: z.string().max(64) })).id, r.userId); if (x.until) throw fail(400, "This code was used", "USED");
    await ctx.db.patch("ttSimVisits", x._id, { until: Date.now() + VISIT_MS }); await log(ctx, s, "opened", r.userId, x.why); await tell(ctx, s.userId, "Customer care opened your SIM", `With the code from your second number. Reason: ${x.why}`); return { ok: true };
  }),
  "GET /sim/care/:id": read("moderator", async (ctx, r) => {
    const { x, s } = await openVisit(ctx, r.params.id, r.userId), { series } = await shopOf(ctx);
    return { id: x._id, until: x.until, why: x.why, number: showNumber(fullNumber(series, s.tail!)), kind: s.kind, name: `${s.first} ${s.last}`, idMask: s.idMask, second: hide(s.second!), blocked: !!s.blockedAt, since: s.liveAt, log: await logOf(ctx, s.userId) };
  }),
  "POST /sim/care/:id/do": write("moderator", async (ctx, r) => {
    const { x, s } = await openVisit(ctx, r.params.id, r.userId), { act } = r.body(z.object({ act: z.enum(["block", "unblock", "renew", "end"]) }));
    if (act === "end") { await ctx.db.patch("ttSimVisits", x._id, { until: Date.now() }); return { ok: true }; }
    if (act === "renew") { if (s.blockedAt) throw fail(400, "Open the SIM again first", "BLOCKED"); await ctx.db.patch("ttSims", s._id, { puk: newPuk(), lpa: newLpa() }); } else await ctx.db.patch("ttSims", s._id, { blockedAt: act === "block" ? s.blockedAt ?? Date.now() : undefined });
    const what = { block: "blocked", unblock: "unblocked", renew: "renewed" }[act]; await log(ctx, s, what, r.userId, x.why);
    await tell(ctx, s.userId, { block: "Your SIM is blocked", unblock: "Your SIM works again", renew: "Your SIM has new codes" }[act], "Customer care did this after your code. Not you? Block the SIM."); return { ok: true };
  }),

  // ---------------- the owner ----------------
  "GET /sim/admin": read("admin", async (ctx) => {
    const s = await settings(ctx), rows = await ctx.db.query("ttSims").order("desc").take(200), { series } = await shopOf(ctx), count: Record<string, number> = {}; for (const x of rows) { const k = stepOf(x); count[k] = (count[k] ?? 0) + 1; }
    return {
      odpc: s?.odpc ?? null, count, testers: (await Promise.all((s?.testers ?? []).map((id) => ctx.db.get("ttUsers", id)))).flatMap((u) => (u ? [{ id: u._id, name: nameOf(u), phone: showNumber(realPhone(u.phone)) }] : [])),
      sims: await Promise.all(rows.slice(0, 30).map(async (x) => { const u = await ctx.db.get("ttUsers", x.userId); return { id: x._id, who: u ? nameOf(u) : "?", number: x.tail ? showNumber(fullNumber(series, x.tail)) : null, kind: x.kind, step: stepOf(x), blocked: !!x.blockedAt, at: x.at }; })),
    };
  }),
  "POST /sim/testers": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ who: z.string().trim().min(3).max(40), off: z.boolean().optional() })), s = await settings(ctx), list = s?.testers ?? [], key = ctx.db.normalizeId("ttUsers", b.who);
    if (b.off) { if (key) await setSettings(ctx, { testers: list.filter((x) => x !== key) }); return { ok: true }; }
    const digits = b.who.replace(/\D/g, ""), u = digits.length >= 9 && !/[a-z]/i.test(b.who) ? await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", normalizePhone(b.who))).first() : await ctx.db.query("ttUsers").withIndex("by_usernameLower", (q) => q.eq("usernameLower", b.who.replace(/^@/, "").toLowerCase())).first();
    if (!u || u.status !== "active") throw fail(404, "Nobody on Jamii with this number or username", "NOT_FOUND");
    if (list.length >= 50) throw fail(400, "You can choose 50 people", "TOO_MANY");
    if (!list.includes(u._id)) { await setSettings(ctx, { testers: [...list, u._id] }); await tell(ctx, u._id, "Try Jamii SIM", "You were chosen to practise joining with a Jamii SIM. It is not a real line."); }
    return { ok: true };
  }),
  /** Real ID photos: open only with the registration number, closed at any time. */
  "POST /sim/photos": write("admin", async (ctx, r) => {
    const { odpc } = r.body(z.object({ odpc: z.string().trim().min(5, "Write the registration number").max(60).nullable() })); await setSettings(ctx, { odpc: odpc ?? undefined });
    await ctx.db.insert("ttAudit", { userId: r.userId, action: odpc ? "id_photos.open" : "id_photos.close", entity: "settings", entityId: "id_photos" }); return { ok: true };
  }),
};
const day = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
async function drop(ctx: MutationCtx, s: Sim) {
  for (const v of await ctx.db.query("ttSimVisits").withIndex("by_simId", (q) => q.eq("simId", s._id)).take(500)) await ctx.db.delete("ttSimVisits", v._id);
  for (const l of await ctx.db.query("ttSimLog").withIndex("by_userId", (q) => q.eq("userId", s.userId)).take(1000)) await ctx.db.delete("ttSimLog", l._id);
  await ctx.db.delete("ttSims", s._id);
}
/** Used when an account is deleted. */
export async function dropSim(ctx: MutationCtx, userId: Uid) {
  const s = await simOf(ctx, userId), set = await settings(ctx); if (s) await drop(ctx, s);
  if (set?.testers.includes(userId)) await setSettings(ctx, { testers: set.testers.filter((x) => x !== userId) });
}
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });
