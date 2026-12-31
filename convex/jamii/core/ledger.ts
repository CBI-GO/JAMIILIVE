/**
 * The Jamii Wallet book. The company has ONE account at Olefi (the collection account). Every person and business has a
 * Jamii Wallet, which is a line in this book, not an account at a bank or at Olefi.
 *
 * Rules:
 *  - Every movement has two legs that add up to zero: out of one place, into another.
 *  - A movement has a reference and happens once. The same reference again changes nothing.
 *  - A wallet can never go below zero.
 *  - Test money and real money are separate books ("mode"), so a test balance can never become real money.
 *
 * Places that are not wallets: OLEFI (money at the Olefi account), TRANSIT (on its way out, no answer yet),
 * ESCROW (held for an order) and SUSPENSE (money that came in and nobody knows whose it is).
 */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { kes } from "../kit";
import { randomDigits } from "../lib";
import { isSandbox, isSimulated } from "./olefi";

export const PLACES = ["OLEFI", "TRANSIT", "ESCROW", "SUSPENSE"] as const;
type Place = (typeof PLACES)[number];
const isPlace = (n: string): n is Place => (PLACES as readonly string[]).includes(n);
export const modeNow = (): "test" | "sandbox" | "live" => (isSimulated() ? "test" : isSandbox() ? "sandbox" : "live");
/** A prompt that was only pretended can never bring real money, also when the keys are saved a moment later. */
export const modeOfRef = (ref: string) => (/^sim_/.test(ref) ? "test" : modeNow());

const walletRow = (ctx: QueryCtx, number: string, mode: string) => ctx.db.query("ttWallets").withIndex("by_number_and_mode", (q) => q.eq("number", number).eq("mode", mode)).unique();
export async function balanceCents(ctx: QueryCtx, number: string | null | undefined, mode: string = modeNow()): Promise<number> {
  return number ? ((await walletRow(ctx, number, mode))?.cents ?? 0) : 0;
}

/** Was this movement already written down? */
export const entryOf = (ctx: QueryCtx, ref: string) => ctx.db.query("ttLedger").withIndex("by_ref", (q) => q.eq("ref", ref)).first();

export type Move = { ref: string; from: string; to: string; cents: number; kind: string; note?: string; mode?: string };
/** Moves money once. "short": not enough in the wallet, and nothing was changed. */
export async function move(ctx: MutationCtx, m: Move): Promise<"done" | "again" | "short"> {
  if (!Number.isSafeInteger(m.cents) || m.cents <= 0) throw new Error("ledger: the amount must be whole cents above zero");
  if (!m.from || !m.to || m.from === m.to) throw new Error("ledger: money must go from one place to another");
  if (await entryOf(ctx, m.ref)) return "again";
  const mode = m.mode ?? modeNow(), day = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
  if (!isPlace(m.from) && (await balanceCents(ctx, m.from, mode)) < m.cents) return "short";
  for (const [number, cents] of [[m.from, -m.cents], [m.to, m.cents]] as const) {
    let after: number | undefined;
    if (!isPlace(number)) {
      const w = await walletRow(ctx, number, mode);
      after = (w?.cents ?? 0) + cents;
      if (w) await ctx.db.patch("ttWallets", w._id, { cents: after }); else await ctx.db.insert("ttWallets", { number, mode, cents: after });
    }
    await ctx.db.insert("ttLedger", { ref: m.ref, mode, number, cents, after, kind: m.kind, note: m.note?.slice(0, 120), day });
  }
  return "done";
}

/** A new Jamii Wallet number: 10 digits, "2" for people and "7" for businesses. Never one that is in use. */
export async function newNumber(ctx: QueryCtx, first: "2" | "7"): Promise<string> {
  for (;;) {
    const n = first + randomDigits(9);
    if (await ctx.db.query("ttUsers").withIndex("by_waasAccount", (q) => q.eq("waasAccount", n)).first()) continue;
    if (await ctx.db.query("ttMerchants").withIndex("by_waasAccount", (q) => q.eq("waasAccount", n)).first()) continue;
    return n;
  }
}

/** KES in this wallet now. */
export const balanceOf = internalQuery({ args: { account: v.string() }, handler: async (ctx, a) => kes(await balanceCents(ctx, a.account)) });

/** The lines of one wallet, newest first (admin's statement). */
export const lines = internalQuery({
  args: { account: v.string() },
  handler: async (ctx, a) => (await ctx.db.query("ttLedger").withIndex("by_number_and_mode", (q) => q.eq("number", a.account).eq("mode", modeNow())).order("desc").take(200))
    .map((l) => ({ id: l._id, reference: l.ref, kind: l.kind, note: l.note ?? null, amount: l.cents / 100, balance: (l.after ?? 0) / 100, at: new Date(l._creationTime).toISOString() })),
});

// ---------------- the daily check: does the book add up? ----------------
const PAGE = 2000;
/** Adds up the whole book, a page at a time. The four places plus all wallets must be exactly zero. */
export const check = internalMutation({
  args: { mode: v.optional(v.string()), cursor: v.optional(v.string()), sums: v.optional(v.record(v.string(), v.number())), until: v.optional(v.number()) },
  handler: async (ctx, a): Promise<null> => {
    const mode = a.mode ?? modeNow(), until = a.until ?? Date.now(), sums = { OLEFI: 0, TRANSIT: 0, ESCROW: 0, SUSPENSE: 0, WALLETS: 0, LINES: 0, ...a.sums } as Record<string, number>;
    const p = await ctx.db.query("ttLedger").withIndex("by_mode", (q) => q.eq("mode", mode).lt("_creationTime", until)).paginate({ cursor: a.cursor ?? null, numItems: PAGE });
    for (const l of p.page) { sums[isPlace(l.number) ? l.number : "WALLETS"] += l.cents; sums.LINES++; }
    if (!p.isDone) { await ctx.scheduler.runAfter(0, internal.jamii.core.ledger.check, { mode, cursor: p.continueCursor, sums, until }); return null; }
    const off = sums.OLEFI + sums.TRANSIT + sums.ESCROW + sums.SUSPENSE + sums.WALLETS;
    await ctx.db.insert("ttLedgerChecks", { mode, atOlefi: 0 - sums.OLEFI, transit: sums.TRANSIT, escrow: sums.ESCROW, suspense: sums.SUSPENSE, wallets: sums.WALLETS, lines: sums.LINES, off });
    if (off !== 0) console.error(`ledger: the ${mode} book is off by ${off} cents`);
    return null;
  },
});
/** What the admin sees: how much must be at Olefi, and whose it is. */
export const lastCheck = internalQuery({
  args: {},
  handler: async (ctx) => {
    const c = await ctx.db.query("ttLedgerChecks").withIndex("by_mode", (q) => q.eq("mode", modeNow())).order("desc").first();
    return c && { at: new Date(c._creationTime).toISOString(), at_olefi: c.atOlefi / 100, wallets: c.wallets / 100, held: c.escrow / 100, on_the_way: c.transit / 100, unknown: c.suspense / 100, ok: c.off === 0 };
  },
});
