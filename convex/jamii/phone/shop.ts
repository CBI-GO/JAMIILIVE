/**
 * Free Jamii numbers, call credit and minutes.
 *   number   everybody can choose one free number from our own series. Its ending is made from a SIM number they proved. It rings in
 *            Ji Chat at once; from normal phones only after a phone company gives us the series.
 *   credit   money put aside from the wallet for calls (wallet → ESCROW). What is not used can go back at any time.
 *   minutes  a pack is paid once and is used before credit. Nothing is sold while no phone company is on.
 */
import { z } from "zod";
import { env } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, kes } from "../kit";
import { normalizePhone, realPhone } from "../lib";
import { created, read, write } from "../core/area";
import type { Handlers } from "../core/area";
import { balanceCents, modeNow, move } from "../core/ledger";
import { saveMoney } from "../core/money";
import { isSimulated } from "../core/olefi";
import { nameOf } from "../social/core";
import { endingsFor, FIRST_PACKS, FIRST_SHOP, fullNumber, showNumber, tailOf } from "./rules";
import { claim } from "../chat/contacts";

type Uid = Id<"ttUsers">;
const DAY = 86400_000, REST_DAYS = 90, CHANGES = 3;
export const NET_NAME: Record<string, string> = { safaricom: "Safaricom", airtel: "Airtel", telkom: "Telkom" };

export const linkOf = (ctx: QueryCtx, number: string) => ctx.db.query("ttPhoneLinks").withIndex("by_number", (q) => q.eq("number", number)).unique();
export const prefsOf = (ctx: QueryCtx, userId: Uid) => ctx.db.query("ttPhonePrefs").withIndex("by_userId", (q) => q.eq("userId", userId)).unique();
export async function savePrefs(ctx: MutationCtx, userId: Uid, set: Partial<Omit<Doc<"ttPhonePrefs">, "_id" | "_creationTime" | "userId">>) {
  const p = await prefsOf(ctx, userId); if (p) await ctx.db.patch("ttPhonePrefs", p._id, set); else await ctx.db.insert("ttPhonePrefs", { userId, dailyCents: 0, ...set });
}
/** The practice line never works next to real money. */
export const allTrunks = async (ctx: QueryCtx) => (await ctx.db.query("ttPhoneTrunks").take(100)).map((t) => ({ ...t, on: t.on && t.kind === "practice" && isSimulated() }));
export const shopOf = async (ctx: QueryCtx) => (await ctx.db.query("ttPhoneShop").first()) ?? FIRST_SHOP;
const packsOf = async (ctx: QueryCtx) => { const rows = await ctx.db.query("ttPhonePacks").take(40); return (rows.length ? rows.map((p) => ({ ...p, id: p._id as string })) : FIRST_PACKS.map((p, i) => ({ ...p, id: `first:${i}` }))).sort((a, b) => a.cents - b.cents); };
const packOut = (p: Awaited<ReturnType<typeof packsOf>>[number]) => ({ id: p.id, name: p.name, price: kes(p.cents), same: p.same, other: p.other, days: p.days, on: p.on });

export async function jamiiNumberOf(ctx: QueryCtx, userId: Uid): Promise<string | null> {
  const n = await ctx.db.query("ttPhoneNumbers").withIndex("by_userId", (q) => q.eq("userId", userId)).first(); return n ? fullNumber((await shopOf(ctx)).series, n.tail) : null;
}
/** undefined: not one of our numbers. null: ours, but nobody has it. */
export async function ownerOfJamii(ctx: QueryCtx, input: string): Promise<{ number: string; user: Doc<"ttUsers"> | null } | undefined> {
  const { series } = await shopOf(ctx), tail = tailOf(series, input); if (!tail) return undefined;
  const n = await ctx.db.query("ttPhoneNumbers").withIndex("by_tail", (q) => q.eq("tail", tail)).unique(), u = n?.userId ? await ctx.db.get("ttUsers", n.userId) : null;
  return { number: fullNumber(series, tail), user: u?.status === "active" && !u.isDemo ? u : null };
}
/** Who rings when this number is dialled: a free Jamii number, else the account that proved the SIM, else the account that signed up with it. */
export async function ownerOf(ctx: QueryCtx, number: string): Promise<Doc<"ttUsers"> | null> {
  const ours = await ownerOfJamii(ctx, number); if (ours) return ours.user;
  const l = await linkOf(ctx, number), u = l ? await ctx.db.get("ttUsers", l.userId) : await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", number)).first();
  return u?.status === "active" && !u.isDemo ? u : null; // example people cannot answer
}
export async function jamiiWallet(ctx: QueryCtx) {
  const id = env.JAMII_MERCHANT_ID ? ctx.db.normalizeId("ttMerchants", env.JAMII_MERCHANT_ID) : null, m = id ? await ctx.db.get("ttMerchants", id) : null;
  return m?.status === "active" ? m.waasAccount ?? null : null;
}
/** Credit from another money mode (test money before real money) is never counted. */
export const creditOf = (p: Doc<"ttPhonePrefs"> | null) => (p?.creditMode === modeNow() ? p.creditCents ?? 0 : 0);
export const bundlesOf = async (ctx: QueryCtx, userId: Uid) => (await ctx.db.query("ttPhoneBundles").withIndex("by_userId_and_until", (q) => q.eq("userId", userId).gt("until", Date.now())).take(60)).filter((b) => b.left > 0 && b.mode === modeNow());
/** All credit goes back to the wallet. Also used when an account is deleted. */
export async function creditBack(ctx: MutationCtx, u: Doc<"ttUsers">) {
  const p = await prefsOf(ctx, u._id), cents = creditOf(p); if (!cents || !u.waasAccount) return 0;
  const ref = `credit:${u._id}:back:${Date.now()}`;
  await ctx.db.patch("ttPhonePrefs", p!._id, { creditCents: 0 });
  if ((await move(ctx, { ref, from: "ESCROW", to: u.waasAccount, cents, kind: "call", note: "Call credit back" })) !== "done") throw fail(400, "Try again in a moment", "TRY_AGAIN");
  await saveMoney(ctx, { ref, dir: "in", kind: "call", title: "Call credit back", cents, status: "success", userId: u._id, wallet: true, payeeName: nameOf(u) });
  return cents;
}

/** Is this SIM proved by this person: linked with a code, or the one they signed up with. */
async function simOf(ctx: QueryCtx, input: string, userId: Uid) {
  const number = realPhone(normalizePhone(input)), l = await linkOf(ctx, number), u = await ctx.db.get("ttUsers", userId);
  return { number, proved: l ? l.userId === userId : !!u && realPhone(u.phone) === number };
}
const freeTail = async (ctx: QueryCtx, tail: string, userId: Uid) => { const n = await ctx.db.query("ttPhoneNumbers").withIndex("by_tail", (q) => q.eq("tail", tail)).unique(); return !n || n.userId === userId || (!n.userId && (n.restUntil ?? 0) < Date.now()); };
function payer(u: Doc<"ttUsers">) {
  if (u.frozenAt) throw fail(400, "Your Jamii account is frozen", "FROZEN");
  if (u.waasStatus !== "active" || !u.waasAccount) throw fail(400, "Open your Jamii Wallet first", "NO_WALLET");
  return u.waasAccount;
}
const mustOpen = async (ctx: QueryCtx) => { if (!(await allTrunks(ctx)).some((t) => t.on)) throw fail(400, "Calls to normal phones are not open yet, so nothing is sold. Tap “Tell me” and we write to you.", "NOT_OPEN"); };
const KEY = z.string().regex(/^[\w-]{8,60}$/), NUM = z.string().trim().min(3).max(24);

export const shopHandlers: Handlers = {
  "GET /phone/offers": read("public", async (ctx) => { const s = await shopOf(ctx); return { series: s.series, network: NET_NAME[s.network], open: (await allTrunks(ctx)).some((t) => t.on), packs: (await packsOf(ctx)).filter((p) => p.on).map(packOut) }; }),
  "GET /phone/shop": read("user", async (ctx, r) => {
    const s = await shopOf(ctx), p = await prefsOf(ctx, r.userId), mine = await jamiiNumberOf(ctx, r.userId), row = await ctx.db.query("ttPhoneNumbers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).first(), trunks = (await allTrunks(ctx)).filter((t) => t.on);
    return {
      series: s.series, network: NET_NAME[s.network], open: trunks.length > 0, practice: trunks.some((t) => t.kind === "practice"), number: mine ? { show: showNumber(mine), sim: row?.sim ? showNumber(row.sim) : null } : null,
      sim: showNumber(realPhone(r.user.phone)), credit: kes(creditOf(p)), balance: kes(r.user.waasStatus === "active" ? await balanceCents(ctx, r.user.waasAccount) : 0), wallet: r.user.waasStatus === "active", verified: !!r.user.verifiedAt, want: !!p?.want,
      packs: (await packsOf(ctx)).filter((x) => x.on).map(packOut),
      bundles: (await bundlesOf(ctx, r.userId)).map((b) => ({ id: b._id, name: b.name, same: Math.floor(b.left / 60), other: Math.floor((b.left * b.other) / b.same / 60), until: b.until })),
    };
  }),
  /** Free numbers that look like the person's own. */
  "GET /phone/ideas": read("user", async (ctx, r) => {
    const q = r.query(z.object({ sim: NUM, want: z.string().regex(/^\d{0,6}$/, "Only digits").optional() })), { series } = await shopOf(ctx), sim = await simOf(ctx, q.sim, r.userId), out: string[] = [];
    for (const t of endingsFor(sim.number, q.want)) { if (out.length >= 6) break; if (await freeTail(ctx, t, r.userId)) out.push(t); }
    return { proved: sim.proved, sim: showNumber(sim.number), series, ideas: out.map((tail) => ({ tail, show: showNumber(fullNumber(series, tail)) })), taken: q.want?.length === 6 && !out.length };
  }),
  "POST /phone/number": write("user", async (ctx, r) => {
    const b = r.body(z.object({ sim: NUM, tail: z.string().regex(/^\d{6}$/, "The ending has 6 digits") })), sim = await simOf(ctx, b.sim, r.userId), { series } = await shopOf(ctx), t = Date.now();
    if (!sim.proved) throw fail(400, "First show that this number is yours with the code", "NOT_PROVED");
    const mine = await ctx.db.query("ttPhoneNumbers").withIndex("by_userId", (q) => q.eq("userId", r.userId)).first(), number = fullNumber(series, b.tail);
    if (mine?.tail === b.tail) return { show: showNumber(number) };
    if (!(await freeTail(ctx, b.tail, r.userId))) throw fail(400, "Somebody has just taken this number. Choose another.", "TAKEN");
    if (mine) {
      const rested = (await ctx.db.query("ttPhoneNumbers").withIndex("by_sim", (q) => q.eq("sim", `was:${r.userId}`)).take(100)).filter((n) => (n.restUntil ?? 0) > t);
      if (rested.length >= CHANGES) throw fail(400, `You can change your number ${CHANGES} times in ${REST_DAYS} days`, "TOO_MANY");
      await ctx.db.patch("ttPhoneNumbers", mine._id, { userId: undefined, sim: `was:${r.userId}`, restUntil: t + REST_DAYS * DAY });
    }
    const old = await ctx.db.query("ttPhoneNumbers").withIndex("by_tail", (q) => q.eq("tail", b.tail)).unique(), row = { tail: b.tail, userId: r.userId, sim: sim.number, restUntil: undefined };
    if (old) await ctx.db.patch("ttPhoneNumbers", old._id, row); else await ctx.db.insert("ttPhoneNumbers", row);
    await claim(ctx, number, r.userId); if (mine) await claim(ctx, fullNumber(series, mine.tail), undefined);
    return created({ show: showNumber(number) });
  }),
  "POST /phone/want": write("user", async (ctx, r) => { const { on } = r.body(z.object({ on: z.boolean() })); await savePrefs(ctx, r.userId, { want: on || undefined }); return { want: on }; }),

  // ---------------- money (the PIN is checked in routes.ts) ----------------
  "POST /phone/credit/load#": write("user", async (ctx, r) => {
    const b = r.body(z.object({ amount: z.number().int().min(5, "The least is KES 5").max(5000), key: KEY })), account = payer(r.user), cents = b.amount * 100, ref = `credit:${r.userId}:${b.key}`, p = await prefsOf(ctx, r.userId);
    await mustOpen(ctx);
    if (creditOf(p) + cents > 1_000_000) throw fail(400, "Call credit can hold up to KES 10,000", "TOO_MUCH");
    const did = await move(ctx, { ref, from: account, to: "ESCROW", cents, kind: "call", note: "Call credit" });
    if (did === "short") throw fail(400, "There is not enough money in your wallet", "LOW_BALANCE");
    if (did === "done") { await savePrefs(ctx, r.userId, { creditCents: creditOf(p) + cents, creditMode: modeNow() }); await saveMoney(ctx, { ref, dir: "out", kind: "call", title: "Call credit", cents, status: "success", userId: r.userId, wallet: true, payeeName: "Jamii calls" }); }
    return { credit: kes(creditOf(await prefsOf(ctx, r.userId))) };
  }),
  "POST /phone/credit/back": write("user", async (ctx, r) => { payer(r.user); return { back: kes(await creditBack(ctx, r.user)) }; }),
  "POST /phone/packs/buy#": write("user", async (ctx, r) => {
    const b = r.body(z.object({ id: z.string().max(64), to: NUM.optional(), key: KEY })), account = payer(r.user), ref = `pack:${r.userId}:${b.key}`;
    if (await ctx.db.query("ttPhoneBundles").withIndex("by_ref", (q) => q.eq("ref", ref)).unique()) return { ok: true };
    await mustOpen(ctx);
    const p = (await packsOf(ctx)).find((x) => x.id === b.id && x.on); if (!p) throw fail(404, "This package has changed. Look again.", "NOT_FOUND");
    const u = b.to ? await ownerOf(ctx, tailOf((await shopOf(ctx)).series, b.to) ? b.to : realPhone(normalizePhone(b.to))) : r.user;
    if (!u) throw fail(400, "This number is not on Jamii yet", "NOT_ON_JAMII");
    if (!u.verifiedAt) throw fail(400, u._id === r.userId ? "Verify your name first. Then you can call normal phones." : `${nameOf(u)} must verify their name before they can use minutes`, "NOT_VERIFIED");
    const to = await jamiiWallet(ctx), did = await move(ctx, { ref, from: account, to: to ?? "ESCROW", cents: p.cents, kind: "call", note: `${p.name} minutes` });
    if (did !== "done") throw fail(400, `There is not enough money in your wallet. This package is ${formatKes(p.cents)}.`, "LOW_BALANCE");
    await ctx.db.insert("ttPhoneBundles", { userId: u._id, ref, name: p.name, same: p.same, other: p.other, left: p.same * 60, until: Date.now() + p.days * DAY, mode: modeNow(), by: u._id === r.userId ? undefined : r.userId });
    await saveMoney(ctx, { ref, dir: "out", kind: "call", title: `Minutes: ${p.name}`, cents: p.cents, status: "success", userId: r.userId, wallet: true, payeeName: "Jamii calls" });
    if (u._id !== r.userId) await ctx.db.insert("ttNotices", { userId: u._id, title: `${nameOf(r.user)} sent you minutes`, body: `${p.same} minutes, for ${p.days} ${p.days === 1 ? "day" : "days"}`, link: "/chat/number" });
    return { ok: true, name: nameOf(u) };
  }),

  // ---------------- the owner ----------------
  "GET /phone/admin/shop": read("admin", async (ctx) => {
    const s = await shopOf(ctx), taken = (await ctx.db.query("ttPhoneNumbers").withIndex("by_userId", (q) => q.gt("userId", undefined)).take(5000)).length, want = (await ctx.db.query("ttPhonePrefs").withIndex("by_want", (q) => q.eq("want", true)).take(5000)).length;
    return { series: s.series, network: s.network, taken, want, packs: (await packsOf(ctx)).map(packOut) };
  }),
  "POST /phone/admin/shop": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ series: z.string().regex(/^0[1-9]\d\d$/, "Four digits that start with 0, e.g. 0910"), network: z.enum(["safaricom", "airtel", "telkom"]) })), old = await ctx.db.query("ttPhoneShop").first();
    if (old) await ctx.db.patch("ttPhoneShop", old._id, b); else await ctx.db.insert("ttPhoneShop", b); return { ok: true };
  }),
  "POST /phone/admin/packs": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ id: z.string().max(64).optional(), name: z.string().trim().min(2).max(24), price: z.number().min(1).max(10000), same: z.number().int().min(1).max(10000), other: z.number().int().min(0).max(10000), days: z.number().int().min(1).max(365), on: z.boolean() })), row = { name: b.name, cents: Math.round(b.price * 100), same: b.same, other: b.other, days: b.days, on: b.on };
    // the first change writes the starting packages down, so the others stay
    const ids: Record<string, Id<"ttPhonePacks">> = {}; if (!(await ctx.db.query("ttPhonePacks").first())) for (const [i, p] of FIRST_PACKS.entries()) ids[`first:${i}`] = await ctx.db.insert("ttPhonePacks", p);
    const id = b.id ? ids[b.id] ?? ctx.db.normalizeId("ttPhonePacks", b.id) : null; if (b.id && !(id && (await ctx.db.get("ttPhonePacks", id)))) throw fail(404, "Package not found", "NOT_FOUND");
    if (id) await ctx.db.patch("ttPhonePacks", id, row); else await ctx.db.insert("ttPhonePacks", row); return { ok: true };
  }),
};
