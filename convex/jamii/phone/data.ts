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
import { internalMutation, internalQuery } from "../../_generated/server";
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
import { FIRST_RATES, NETWORKS, pickTrunk, potRate, priceOf, rateFor, readNumber, showNumber } from "./rules";
import type { Rate } from "./rules";
import { allTrunks, bundlesOf, creditOf, jamiiNumberOf, jamiiWallet, linkOf, ownerOf, ownerOfJamii, prefsOf, savePrefs, shopHandlers, shopOf } from "./shop";
import { claim } from "../chat/contacts";
import { numbersOf } from "../voice/data";

type Uid = Id<"ttUsers">;
type Call = Doc<"ttPhoneCalls">;
const RING_MS = 45_000, GONE_MS = 40_000, MAX_MIN = 60, MAX_LINKS = 5, ASKS_A_DAY = 10;
const ID = z.string().min(5).max(64), NUMBER = z.string().trim().min(3).max(24);

const allRates = async (ctx: QueryCtx): Promise<Array<Rate & { _id?: Id<"ttPhoneRates"> }>> => { const rows = await ctx.db.query("ttPhoneRates").take(500); return [...rows, ...FIRST_RATES.filter((f) => !rows.some((r) => r.prefix === f.prefix))]; };
export { ownerOf } from "./shop";
const today = (ctx: QueryCtx, userId: Uid) => ctx.db.query("ttPhoneCalls").withIndex("by_userId_and_startedAt", (q) => q.eq("userId", userId).gte("startedAt", Date.parse(nairobiDay() + "T00:00:00+03:00"))).order("desc").take(500);
const isOpen = (c: Call) => c.status === "ringing" || c.status === "live";

/** Where a dialled number leads, and what it costs. */
async function look(ctx: QueryCtx, input: string, me: Uid) {
  const ours = await ownerOfJamii(ctx, input);
  if (ours) return ours.user?._id === me ? { where: "none" as const, code: "ME", message: "This is your own number", show: showNumber(ours.number) } : ours.user ? { where: "jamii" as const, show: showNumber(ours.number), user: { id: ours.user._id, name: nameOf(ours.user) } } : { where: "none" as const, code: "NOBODY", message: "Nobody has this Jamii number yet", show: showNumber(ours.number) };
  const d = readNumber(input);
  if (!d.ok) return { where: "none" as const, code: d.code, message: d.message };
  const show = showNumber(d.number), owner = await ownerOf(ctx, d.number);
  if (owner?._id === me) return { where: "none" as const, code: "ME", message: "This is your own number", show };
  if (owner) return { where: "jamii" as const, show, user: { id: owner._id, name: nameOf(owner) } };
  const rate = rateFor(await allRates(ctx), d.number), trunk = pickTrunk(await allTrunks(ctx), d.network);
  if (!rate) return { where: "none" as const, code: "COUNTRY", message: "Ji Chat does not call this country yet", show };
  if (!trunk) return { where: "none" as const, code: "NO_LINE", message: "This person is not on Jamii. Calls to normal phones open soon.", show, place: rate.name, price: kes(rate.cents) };
  return { where: "phone" as const, show, number: d.number, place: rate.name, price: kes(rate.cents), practice: trunk.kind === "practice", network: d.network, rate, trunk };
}
/** Minutes first, then the money that was put aside. */
const longestOf = (c: Call) => (c.freeSecs ?? 0) + Math.floor((c.holdCents * 60) / c.rateCents);
const out = (c: Call) => ({ id: c._id, show: showNumber(c.number), place: c.place, status: c.status, practice: !!c.practice, price: kes(c.rateCents), started_at: c.startedAt, answered_at: c.answeredAt ?? null, seconds: c.seconds, cost: kes(c.cents), free_seconds: c.freeSecs ?? 0, credit: !!c.fromCredit, max_seconds: longestOf(c) });

/** Ends a call once: takes the price, gives back the rest. */
async function end(ctx: MutationCtx, c: Call, at = Date.now()) {
  if (!isOpen(c)) return c;
  const longest = longestOf(c), free = c.freeSecs ?? 0, seconds = c.answeredAt ? Math.min(longest, Math.max(0, Math.ceil((at - c.answeredAt) / 1000))) : 0, cents = priceOf(seconds - free, c.rateCents, c.holdCents), ref = `call:${c._id}`;
  const to = await jamiiWallet(ctx); // without Jamii's own business (test mode only) the price stays in ESCROW
  if (cents > 0 && to) await move(ctx, { ref: `${ref}:price`, from: "ESCROW", to, cents, kind: "call", note: showNumber(c.number), mode: c.mode });
  if (c.bundleId && free > seconds) { const b = await ctx.db.get("ttPhoneBundles", c.bundleId); if (b) await ctx.db.patch("ttPhoneBundles", b._id, { left: b.left + Math.ceil(free * (c.freeRate ?? 1)) - Math.ceil(seconds * (c.freeRate ?? 1)) }); }
  if (c.fromCredit) { if (c.holdCents > cents) await savePrefs(ctx, c.userId, { creditCents: ((await prefsOf(ctx, c.userId))?.creditCents ?? 0) + c.holdCents - cents }); }
  else if (c.holdCents > cents) await move(ctx, { ref: `${ref}:back`, from: "ESCROW", to: c.account, cents: c.holdCents - cents, kind: "call", note: "Not used", mode: c.mode });
  // credit was written down when it was loaded
  if (cents > 0 && !c.fromCredit) await saveMoney(ctx, { ref, dir: "out", kind: "call", title: `Call to ${showNumber(c.number)}`, cents, status: "success", userId: c.userId, wallet: true, payeeName: "Jamii calls", code: String(c._id).slice(-10).toUpperCase() });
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
  ...shopHandlers,
  "GET /phone/me": read("user", async (ctx, r) => {
    const own = realPhone(r.user.phone), links = await ctx.db.query("ttPhoneLinks").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_LINKS), p = await prefsOf(ctx, r.userId), calls = await today(ctx, r.userId);
    const numbers = links.map((l) => ({ id: l._id as string | null, number: l.number, show: showNumber(l.number) }));
    if ((await ownerOf(ctx, own))?._id === r.userId && !numbers.some((n) => n.number === own)) numbers.unshift({ id: null, number: own, show: showNumber(own) });
    const free = await jamiiNumberOf(ctx, r.userId); if (free) numbers.unshift({ id: null, number: free, show: showNumber(free) });
    return {
      numbers, own: { show: showNumber(own), mine: numbers.some((n) => n.number === own) }, max_links: MAX_LINKS, daily: kes(p?.dailyCents), spent_today: kes(calls.reduce((n, c) => n + (c.fromCredit ? 0 : c.cents), 0)),
      verified: !!r.user.verifiedAt, balance: kes(r.user.waasStatus === "active" ? await balanceCents(ctx, r.user.waasAccount) : 0), open: (await allTrunks(ctx)).some((t) => t.on),
      recent: (await ctx.db.query("ttPhoneCalls").withIndex("by_userId_and_startedAt", (q) => q.eq("userId", r.userId)).order("desc").take(30)).map(out),
    };
  }),
  "GET /phone/look": read("user", async (ctx, r) => { const { rate: _r, trunk: _t, network: _n, ...x } = (await look(ctx, r.query(z.object({ number: NUMBER })).number, r.userId)) as Record<string, unknown>; return x; }),
  "POST /phone/calls": write("user", async (ctx, r) => {
    const u = r.user, b = r.body(z.object({ number: NUMBER, from: z.string().max(24).optional() })), x = await look(ctx, b.number, r.userId), t = Date.now(), from = b.from && (await numbersOf(ctx, u)).includes(b.from) ? b.from : undefined;
    if (x.where === "jamii") throw fail(400, "This person is on Jamii: call them free in Ji Chat", "ON_JAMII");
    if (x.where === "none") throw fail(400, x.message, x.code);
    if (u.frozenAt) throw fail(400, "Your Jamii account is frozen", "FROZEN");
    if (!u.verifiedAt) throw fail(400, "Verify your name first. Then you can call normal phones.", "NOT_VERIFIED");
    if (u.waasStatus !== "active" || !u.waasAccount) throw fail(400, "Open your Jamii Wallet first", "NO_WALLET");
    const calls = await today(ctx, r.userId);
    for (const c of calls.filter(isOpen)) { if (t - c.lastPing < GONE_MS) throw fail(400, "You are already in a call", "BUSY"); await end(ctx, c, c.lastPing); }
    if (calls.filter((c) => c.startedAt > t - 600_000).length >= 15) throw fail(429, "Too many calls. Wait 10 minutes.", "THROTTLED");
    const p = await prefsOf(ctx, r.userId), daily = p?.dailyCents ?? 0, credit = creditOf(p), rate = x.rate.cents, spent = (await today(ctx, r.userId)).reduce((n, c) => n + (c.fromCredit ? 0 : c.cents), 0), left = daily - spent, has = await balanceCents(ctx, u.waasAccount), shop = await shopOf(ctx);
    // 1. minutes from a package, 2. call credit, 3. the wallet, when the person allowed it
    const pot = (await bundlesOf(ctx, r.userId)).map((b) => ({ b, per: potRate(b, shop.network, x.network) })).find((y) => y.per && y.b.left / y.per >= 1), freeSecs = pot ? Math.min(MAX_MIN * 60, Math.floor(pot.b.left / pot.per!)) : 0;
    const fromCredit = credit >= rate, hold = fromCredit ? Math.min(credit, rate * MAX_MIN) : Math.min(left, has) >= rate ? Math.min(left, has, rate * MAX_MIN) : 0;
    if (!freeSecs && !hold) {
      if (!daily) throw fail(400, "Load call credit, buy minutes, or allow calls to use your wallet", "NO_LIMIT");
      if (left < rate) throw fail(400, `You reached your limit for today (${formatKes(daily)}). Call credit and minutes still work.`, "DAY_LIMIT");
      throw fail(400, `Add money first. One minute is ${formatKes(rate)}.`, "LOW_BALANCE");
    }
    const practice = x.trunk.kind === "practice", mode = modeNow();
    const id = await ctx.db.insert("ttPhoneCalls", { userId: r.userId, from, number: x.number, place: x.place, trunkId: x.trunk._id, practice: practice || undefined, status: "ringing", rateCents: rate, costCents: x.trunk.costCents, holdCents: hold, mode, account: u.waasAccount, startedAt: t, seconds: 0, cents: 0, lastPing: t, ...(hold && fromCredit ? { fromCredit } : {}), ...(freeSecs ? { bundleId: pot!.b._id, freeSecs, freeRate: pot!.per! } : {}) });
    if (freeSecs) await ctx.db.patch("ttPhoneBundles", pot!.b._id, { left: pot!.b.left - Math.ceil(freeSecs * pot!.per!) });
    if (hold && fromCredit) await savePrefs(ctx, r.userId, { creditCents: credit - hold });
    else if (hold && (await move(ctx, { ref: `call:${id}:hold`, from: u.waasAccount, to: "ESCROW", cents: hold, kind: "call", note: `Call to ${x.show}`, mode })) !== "done") throw fail(400, "There is not enough money in your wallet", "LOW_BALANCE");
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
    await claim(ctx, number, r.userId);
    if (before && before._id !== r.userId) await ctx.db.insert("ttNotices", { userId: before._id, title: "Your number now rings another account", body: `Somebody proved ${showNumber(number)} with a code, so Ji Chat calls to it go to their account. Not you? Link it again.`, link: "/chat/dial?settings=1" });
    return { ok: true, show: showNumber(number) };
  }),
  "DELETE /phone/links/:id": write("user", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttPhoneLinks", r.params.id), l = id ? await ctx.db.get("ttPhoneLinks", id) : null;
    if (!l || l.userId !== r.userId) throw fail(404, "Number not found", "NOT_FOUND");
    await ctx.db.delete("ttPhoneLinks", l._id); await claim(ctx, l.number, (await ownerOf(ctx, l.number))?._id); return { ok: true };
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
    await ctx.scheduler.runAfter(longestOf(c) * 1000, internal.jamii.phone.data.finish, { id: c._id }); return null;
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
