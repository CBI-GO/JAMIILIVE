/**
 * Calls to normal phones. Dialling the number of somebody on Jamii is a free Ji Chat call (chat/calls.ts does that one).
 * Any other number goes out through a phone company ("trunk") and is paid by the second from the caller's Jamii Wallet:
 *   start: money for the longest possible call is put aside (wallet → ESCROW)
 *   end:   the price goes to Jamii's own business wallet and the rest straight back to the caller.
 * No phone company is connected yet. The practice line pretends one, with test money only. A real one needs its connector:
 * it starts the call after "POST /phone/calls", and tells us through `answered` and `finish`.
 */
import { z } from "zod";
import { v } from "convex/values";
import { env, internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { fail, formatKes, kes, nairobiDay } from "../kit";
import { normalizePhone, realPhone } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { balanceCents, modeNow, move } from "../core/ledger";
import { saveMoney } from "../core/money";
import { isSimulated } from "../core/olefi";
import { nameOf } from "../social/core";
import { FIRST_RATES, NETWORKS, pickTrunk, priceOf, rateFor, readNumber, showNumber } from "./rules";
import type { Rate } from "./rules";

type Uid = Id<"ttUsers">;
type Call = Doc<"ttPhoneCalls">;
const RING_MS = 45_000, GONE_MS = 40_000, MAX_MIN = 60, MAX_LINKS = 5, ASKS_A_DAY = 10;
const ID = z.string().min(5).max(64), NUMBER = z.string().trim().min(3).max(24);

const prefsOf = (ctx: QueryCtx, userId: Uid) => ctx.db.query("ttPhonePrefs").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
const linkOf = (ctx: QueryCtx, number: string) => ctx.db.query("ttPhoneLinks").withIndex("by_number", (q) => q.eq("number", number)).unique();
const allRates = async (ctx: QueryCtx): Promise<Array<Rate & { _id?: Id<"ttPhoneRates"> }>> => { const rows = await ctx.db.query("ttPhoneRates").take(500); return [...rows, ...FIRST_RATES.filter((f) => !rows.some((r) => r.prefix === f.prefix))]; };
/** The practice line never works next to real money. */
const allTrunks = async (ctx: QueryCtx) => (await ctx.db.query("ttPhoneTrunks").take(100)).map((t) => ({ ...t, on: t.on && t.kind === "practice" && isSimulated() }));
/** Who rings when this SIM number is dialled: the account that proved it, else the account that signed up with it. */
export async function ownerOf(ctx: QueryCtx, number: string): Promise<Doc<"ttUsers"> | null> {
  const l = await linkOf(ctx, number), u = l ? await ctx.db.get("ttUsers", l.userId) : await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", number)).first();
  return u?.status === "active" && !u.isDemo ? u : null; // example people cannot answer
}
const today = (ctx: QueryCtx, userId: Uid) => ctx.db.query("ttPhoneCalls").withIndex("by_userId_and_startedAt", (q) => q.eq("userId", userId).gte("startedAt", Date.parse(nairobiDay() + "T00:00:00+03:00"))).order("desc").take(500);
const isOpen = (c: Call) => c.status === "ringing" || c.status === "live";

/** Where a dialled number leads, and what it costs. */
async function look(ctx: QueryCtx, input: string, me: Uid) {
  const d = readNumber(input);
  if (!d.ok) return { where: "none" as const, code: d.code, message: d.message };
  const show = showNumber(d.number), owner = await ownerOf(ctx, d.number);
  if (owner?._id === me) return { where: "none" as const, code: "ME", message: "This is your own number", show };
  if (owner) return { where: "jamii" as const, show, user: { id: owner._id, name: nameOf(owner) } };
  const rate = rateFor(await allRates(ctx), d.number), trunk = pickTrunk(await allTrunks(ctx), d.network);
  if (!rate) return { where: "none" as const, code: "COUNTRY", message: "Ji Chat does not call this country yet", show };
  if (!trunk) return { where: "none" as const, code: "NO_LINE", message: "This person is not on Jamii. Calls to normal phones open soon.", show, place: rate.name, price: kes(rate.cents) };
  return { where: "phone" as const, show, number: d.number, place: rate.name, price: kes(rate.cents), practice: trunk.kind === "practice", rate, trunk };
}
const out = (c: Call) => ({ id: c._id, show: showNumber(c.number), place: c.place, status: c.status, practice: !!c.practice, price: kes(c.rateCents), started_at: c.startedAt, answered_at: c.answeredAt ?? null, seconds: c.seconds, cost: kes(c.cents), max_seconds: Math.floor((c.holdCents * 60) / c.rateCents) });

async function jamiiWallet(ctx: QueryCtx) {
  const id = env.JAMII_MERCHANT_ID ? ctx.db.normalizeId("ttMerchants", env.JAMII_MERCHANT_ID) : null, m = id ? await ctx.db.get("ttMerchants", id) : null;
  return m?.status === "active" ? m.waasAccount ?? null : null;
}
/** Ends a call once: takes the price, gives back the rest. */
async function end(ctx: MutationCtx, c: Call, at = Date.now()) {
  if (!isOpen(c)) return c;
  const longest = Math.floor((c.holdCents * 60) / c.rateCents), seconds = c.answeredAt ? Math.min(longest, Math.max(0, Math.ceil((at - c.answeredAt) / 1000))) : 0, cents = priceOf(seconds, c.rateCents, c.holdCents), ref = `call:${c._id}`;
  const to = await jamiiWallet(ctx); // without Jamii's own business (test mode only) the price stays in ESCROW
  if (cents > 0 && to) await move(ctx, { ref: `${ref}:price`, from: "ESCROW", to, cents, kind: "call", note: showNumber(c.number), mode: c.mode });
  if (c.holdCents > cents) await move(ctx, { ref: `${ref}:back`, from: "ESCROW", to: c.account, cents: c.holdCents - cents, kind: "call", note: "Not used", mode: c.mode });
  if (cents > 0) await saveMoney(ctx, { ref, dir: "out", kind: "call", title: `Call to ${showNumber(c.number)}`, cents, status: "success", userId: c.userId, wallet: true, payeeName: "Jamii calls", code: String(c._id).slice(-10).toUpperCase() });
  const done = { status: c.answeredAt ? "ended" : "missed", endedAt: at, seconds, cents };
  await ctx.db.patch("ttPhoneCalls", c._id, done);
  return { ...c, ...done };
}
async function mine(ctx: QueryCtx, id: string, userId: Uid): Promise<Call> {
  const cid = ctx.db.normalizeId("ttPhoneCalls", id), c = cid ? await ctx.db.get("ttPhoneCalls", cid) : null;
  if (!c || c.userId !== userId) throw fail(404, "This call has ended", "NOT_FOUND");
  return c;
}

const SERVES = z.array(z.enum(NETWORKS)).min(1).max(NETWORKS.length), MONEY = z.number().min(0.01).max(1000);
export const handlers: Handlers = {
  "GET /phone/me": read("user", async (ctx, r) => {
    const own = realPhone(r.user.phone), links = await ctx.db.query("ttPhoneLinks").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_LINKS), p = await prefsOf(ctx, r.userId), calls = await today(ctx, r.userId);
    const numbers = links.map((l) => ({ id: l._id as string | null, number: l.number, show: showNumber(l.number) }));
    if ((await ownerOf(ctx, own))?._id === r.userId && !numbers.some((n) => n.number === own)) numbers.unshift({ id: null, number: own, show: showNumber(own) });
    return {
      numbers, own: { show: showNumber(own), mine: numbers.some((n) => n.number === own) }, max_links: MAX_LINKS, daily: kes(p?.dailyCents), spent_today: kes(calls.reduce((n, c) => n + c.cents, 0)),
      verified: !!r.user.verifiedAt, balance: kes(r.user.waasStatus === "active" ? await balanceCents(ctx, r.user.waasAccount) : 0), open: (await allTrunks(ctx)).some((t) => t.on),
      recent: (await ctx.db.query("ttPhoneCalls").withIndex("by_userId_and_startedAt", (q) => q.eq("userId", r.userId)).order("desc").take(30)).map(out),
    };
  }),
  "GET /phone/look": read("user", async (ctx, r) => { const { rate: _r, trunk: _t, ...x } = (await look(ctx, r.query(z.object({ number: NUMBER })).number, r.userId)) as Record<string, unknown>; return x; }),
  "POST /phone/calls": write("user", async (ctx, r) => {
    const u = r.user, x = await look(ctx, r.body(z.object({ number: NUMBER })).number, r.userId), t = Date.now();
    if (x.where === "jamii") throw fail(400, "This person is on Jamii: call them free in Ji Chat", "ON_JAMII");
    if (x.where === "none") throw fail(400, x.message, x.code);
    if (u.frozenAt) throw fail(400, "Your Jamii account is frozen", "FROZEN");
    if (!u.verifiedAt) throw fail(400, "Verify your name first. Then you can call normal phones.", "NOT_VERIFIED");
    if (u.waasStatus !== "active" || !u.waasAccount) throw fail(400, "Open your Jamii Wallet first", "NO_WALLET");
    const calls = await today(ctx, r.userId);
    for (const c of calls.filter(isOpen)) { if (t - c.lastPing < GONE_MS) throw fail(400, "You are already in a call", "BUSY"); await end(ctx, c, c.lastPing); }
    if (calls.filter((c) => c.startedAt > t - 600_000).length >= 15) throw fail(429, "Too many calls. Wait 10 minutes.", "THROTTLED");
    const daily = (await prefsOf(ctx, r.userId))?.dailyCents ?? 0, left = daily - (await today(ctx, r.userId)).reduce((n, c) => n + c.cents, 0), has = await balanceCents(ctx, u.waasAccount);
    if (!daily) throw fail(400, "Choose how much calls may take from your wallet in a day", "NO_LIMIT");
    if (left < x.rate.cents) throw fail(400, `You reached your limit for today (${formatKes(daily)})`, "DAY_LIMIT");
    if (has < x.rate.cents) throw fail(400, `Add money first. One minute is ${formatKes(x.rate.cents)}.`, "LOW_BALANCE");
    const hold = Math.min(left, has, x.rate.cents * MAX_MIN), practice = x.trunk.kind === "practice", mode = modeNow();
    const id = await ctx.db.insert("ttPhoneCalls", { userId: r.userId, number: x.number, place: x.place, trunkId: x.trunk._id, practice: practice || undefined, status: "ringing", rateCents: x.rate.cents, costCents: x.trunk.costCents, holdCents: hold, mode, account: u.waasAccount, startedAt: t, seconds: 0, cents: 0, lastPing: t });
    if ((await move(ctx, { ref: `call:${id}:hold`, from: u.waasAccount, to: "ESCROW", cents: hold, kind: "call", note: `Call to ${x.show}`, mode })) !== "done") throw fail(400, "There is not enough money in your wallet", "LOW_BALANCE");
    if (practice) await ctx.scheduler.runAfter(4000, internal.jamii.phone.data.answered, { id });
    return created({ id });
  }),
  /** The screen asks this every two seconds: it keeps the call alive and says how it is going. */
  "POST /phone/calls/:id/beat": write("user", async (ctx, r) => {
    const c = await mine(ctx, r.params.id, r.userId);
    if (!isOpen(c)) return out(c);
    await ctx.db.patch("ttPhoneCalls", c._id, { lastPing: Date.now() });
    return out(c);
  }),
  "POST /phone/calls/:id/end": write("user", async (ctx, r) => out(await end(ctx, await mine(ctx, r.params.id, r.userId)))),

  // ---------------- my numbers and my limit (the code and the PIN are checked in routes.ts) ----------------
  "POST /phone/link/ask#": write("user", async (ctx, r) => {
    const number = realPhone(normalizePhone(r.body(z.object({ number: NUMBER })).number)), p = await prefsOf(ctx, r.userId), day = nairobiDay(), asks = p?.askDay === day ? p.asks ?? 0 : 0;
    if ((await linkOf(ctx, number))?.userId === r.userId) throw fail(400, "This number already rings here", "ALREADY");
    if ((await ctx.db.query("ttPhoneLinks").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_LINKS)).length >= MAX_LINKS) throw fail(400, `You can link ${MAX_LINKS} numbers`, "TOO_MANY");
    if (asks >= ASKS_A_DAY) throw fail(429, "Too many codes today. Try again tomorrow.", "THROTTLED");
    if (p) await ctx.db.patch("ttPhonePrefs", p._id, { askDay: day, asks: asks + 1 }); else await ctx.db.insert("ttPhonePrefs", { userId: r.userId, dailyCents: 0, askDay: day, asks: 1 });
    return { number };
  }),
  "POST /phone/link/save#": write("user", async (ctx, r) => {
    const number = realPhone(normalizePhone(r.body(z.object({ number: NUMBER })).number)), before = await ownerOf(ctx, number), old = await linkOf(ctx, number);
    if (old) await ctx.db.patch("ttPhoneLinks", old._id, { userId: r.userId }); else await ctx.db.insert("ttPhoneLinks", { number, userId: r.userId });
    if (before && before._id !== r.userId) await ctx.db.insert("ttNotices", { userId: before._id, title: "Your number now rings another account", body: `Somebody proved ${showNumber(number)} with a code, so Ji Chat calls to it go to their account. Not you? Link it again.`, link: "/chat/dial?settings=1" });
    return { ok: true, show: showNumber(number) };
  }),
  "DELETE /phone/links/:id": write("user", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttPhoneLinks", r.params.id), l = id ? await ctx.db.get("ttPhoneLinks", id) : null;
    if (!l || l.userId !== r.userId) throw fail(404, "Number not found", "NOT_FOUND");
    await ctx.db.delete("ttPhoneLinks", l._id); return { ok: true };
  }),
  "POST /phone/limit#": write("user", async (ctx, r) => {
    const dailyCents = Math.round(r.body(z.object({ daily: z.number().min(0).max(5000) })).daily * 100), p = await prefsOf(ctx, r.userId);
    if (p) await ctx.db.patch("ttPhonePrefs", p._id, { dailyCents }); else await ctx.db.insert("ttPhonePrefs", { userId: r.userId, dailyCents });
    return { daily: kes(dailyCents) };
  }),

  // ---------------- the owner: prices and phone companies ----------------
  "GET /phone/admin": read("admin", async (ctx) => {
    const calls = await ctx.db.query("ttPhoneCalls").withIndex("by_startedAt", (q) => q.gte("startedAt", Date.now() - 30 * 86400_000)).order("desc").take(3000), trunks = await ctx.db.query("ttPhoneTrunks").take(100), talked = calls.filter((c) => c.seconds > 0);
    return {
      test_money: isSimulated(), jamii_business: !!(await jamiiWallet(ctx)), practice: (await allTrunks(ctx)).some((t) => t.on && t.kind === "practice"),
      rates: (await allRates(ctx)).map((x) => ({ id: x._id ?? null, prefix: x.prefix, name: x.name, price: kes(x.cents), on: x.on })).sort((a, b) => a.name.localeCompare(b.name)),
      trunks: trunks.filter((t) => t.kind === "sip").map((t) => ({ id: t._id, name: t.name, serves: t.serves, cost: kes(t.costCents), on: t.on })),
      month: { calls: calls.length, minutes: Math.round(talked.reduce((n, c) => n + c.seconds, 0) / 60), income: kes(talked.reduce((n, c) => n + c.cents, 0)), cost: kes(talked.reduce((n, c) => n + Math.ceil((c.seconds * c.costCents) / 60), 0)), practice: calls.filter((c) => c.practice).length },
    };
  }),
  "POST /phone/admin/rates": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ prefix: z.string().regex(/^\d{1,8}$/, "Only digits, e.g. 254"), name: z.string().trim().min(2).max(40), price: MONEY, on: z.boolean().default(true) })), row = { prefix: b.prefix, name: b.name, cents: Math.round(b.price * 100), on: b.on };
    const old = await ctx.db.query("ttPhoneRates").withIndex("by_prefix", (q) => q.eq("prefix", b.prefix)).unique();
    if (old) await ctx.db.patch("ttPhoneRates", old._id, row); else await ctx.db.insert("ttPhoneRates", row);
    return { ok: true };
  }),
  "DELETE /phone/admin/rates/:id": write("admin", async (ctx, r) => { const id = ctx.db.normalizeId("ttPhoneRates", r.params.id); if (id && (await ctx.db.get("ttPhoneRates", id))) await ctx.db.delete("ttPhoneRates", id); return { ok: true }; }),
  "POST /phone/admin/trunks": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ id: ID.optional(), name: z.string().trim().min(2).max(40), serves: SERVES, cost: MONEY })), row = { name: b.name, serves: [...new Set(b.serves)], costCents: Math.round(b.cost * 100) }, id = b.id ? ctx.db.normalizeId("ttPhoneTrunks", b.id) : null, old = id ? await ctx.db.get("ttPhoneTrunks", id) : null;
    if (b.id && old?.kind !== "sip") throw fail(404, "Phone company not found", "NOT_FOUND");
    if (old) await ctx.db.patch("ttPhoneTrunks", old._id, row); else await ctx.db.insert("ttPhoneTrunks", { ...row, kind: "sip", on: false });
    return { ok: true };
  }),
  "DELETE /phone/admin/trunks/:id": write("admin", async (ctx, r) => { const id = ctx.db.normalizeId("ttPhoneTrunks", r.params.id), t = id ? await ctx.db.get("ttPhoneTrunks", id) : null; if (t?.kind === "sip") await ctx.db.delete("ttPhoneTrunks", t._id); return { ok: true }; }),
  "POST /phone/admin/practice": write("admin", async (ctx, r) => {
    const { on } = r.body(z.object({ on: z.boolean() })), old = await ctx.db.query("ttPhoneTrunks").withIndex("by_kind", (q) => q.eq("kind", "practice")).first();
    if (on && !isSimulated()) throw fail(400, "The practice line works with test money only", "REAL_MONEY");
    if (old) await ctx.db.patch("ttPhoneTrunks", old._id, { on }); else if (on) await ctx.db.insert("ttPhoneTrunks", { name: "Practice line", kind: "practice", serves: [...NETWORKS], costCents: 300, on });
    return { on };
  }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** The other side picked up. The call stops by itself when the money that was put aside is used. */
export const answered = internalMutation({
  args: { id: v.id("ttPhoneCalls") },
  handler: async (ctx, a): Promise<null> => {
    const c = await ctx.db.get("ttPhoneCalls", a.id); if (c?.status !== "ringing") return null;
    await ctx.db.patch("ttPhoneCalls", c._id, { status: "live", answeredAt: Date.now() });
    await ctx.scheduler.runAfter(Math.floor((c.holdCents * 60_000) / c.rateCents), internal.jamii.phone.data.finish, { id: c._id }); return null;
  },
});
export const finish = internalMutation({ args: { id: v.id("ttPhoneCalls") }, handler: async (ctx, a): Promise<null> => { const c = await ctx.db.get("ttPhoneCalls", a.id); if (c) await end(ctx, c); return null; } });
/** Every minute: nobody answered, or the caller's screen is gone. */
export const tick = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const t = Date.now();
    for (const status of ["ringing", "live"]) for (const c of await ctx.db.query("ttPhoneCalls").withIndex("by_status_and_startedAt", (q) => q.eq("status", status)).take(100))
      if (t - c.lastPing > GONE_MS) await end(ctx, c, c.lastPing); else if (status === "ringing" && t - c.startedAt > RING_MS) await end(ctx, c);
    return null;
  },
});
