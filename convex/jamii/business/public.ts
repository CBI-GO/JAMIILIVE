/** Pages anyone can open: pay by till QR, payment link, event page, repeat-payment approval and ticket check. */
import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { fail, jsonOr, kes, maskPhone, nairobiDay } from "../kit";
import { nowIso } from "../lib";
import { paymentOut, systemCollection } from "../core/payments";
import { ensureCustomer } from "../core/customers";
import { charge } from "../core/charge";
import { holdSeats, promoCut } from "./seats";
import { extraOf, priceOrder, sessionOut } from "./collections";

const targetArgs = { kind: v.string(), code: v.string(), s: v.optional(v.string()), staff: v.optional(v.string()) };
type Target = { m: Doc<"ttMerchants">; c: Doc<"ttCollections"> | null; link: Doc<"ttBusinessLinks"> | null; staff: Doc<"ttUsers"> | null; closed: string | null; source: string };

async function target(ctx: QueryCtx, a: { kind: string; code: string; s?: string; staff?: string }): Promise<Target> {
  if (a.kind === "link") {
    const link = await ctx.db.query("ttBusinessLinks").withIndex("by_code", (q) => q.eq("code", a.code.toUpperCase())).first();
    const m = link ? await ctx.db.get("ttMerchants", link.merchantId) : null;
    if (!link || !m) throw fail(404, "Payment link not found", "NOT_FOUND");
    const closed = link.status === "paid" ? "This link has been paid. Thank you!" : link.status !== "open" || link.expiresAt < nowIso() || m.status !== "active" ? "This payment link is no longer active." : null;
    return { m, c: null, link, staff: null, closed, source: "link" };
  }
  const cid = a.s ?? (a.kind === "event" ? a.code : undefined);
  const id = cid ? ctx.db.normalizeId("ttCollections", cid) : null;
  const c = id ? await ctx.db.get("ttCollections", id) : null;
  if (a.kind === "event") {
    const m = c ? await ctx.db.get("ttMerchants", c.merchantId) : null;
    if (!c || !m || c.status !== "open" || !extraOf(c).publicSale || m.status !== "active") throw fail(404, "Tickets for this event are not on sale", "NOT_FOUND");
    return { m, c, link: null, staff: null, closed: null, source: "presale" };
  }
  const m = await ctx.db.query("ttMerchants").withIndex("by_tillCode", (q) => q.eq("tillCode", a.code.toUpperCase())).first();
  if (m?.status !== "active") throw fail(404, "This merchant is not accepting payments", "NOT_FOUND");
  if (cid && (!c || c.merchantId !== m._id || c.status !== "open" || c.kind === "attendance")) throw fail(404, "That collection is closed", "SESSION_CLOSED");
  const mm = a.staff ? await ctx.db.query("ttMerchantMembers").withIndex("by_tipCode", (q) => q.eq("tipCode", a.staff?.toUpperCase())).first() : null;
  return { m, c, link: null, staff: mm?.merchantId === m._id ? await ctx.db.get("ttUsers", mm.userId) : null, closed: null, source: "till" };
}

export const info = internalQuery({
  args: targetArgs,
  handler: async (ctx, a) => {
    const t = await target(ctx, a);
    let ticketsLeft: number | null = null;
    if (t.c?.capacity) {
      const rows = await ctx.db.query("ttPayments").withIndex("by_collectionId", (q) => q.eq("collectionId", t.c!._id)).take(8000);
      ticketsLeft = Math.max(0, t.c.capacity - rows.filter((p) => ["SUCCESS", "PENDING", "AWAITING_OTP"].includes(p.status) && !p.supersededBy).reduce((n, p) => n + p.quantity, 0));
    }
    const s = t.c ? sessionOut(t.c) : null;
    return {
      merchant: { name: t.m.name, location: t.m.location ?? null, currency: t.m.currency, country: t.m.country, status: t.m.status, verified: t.m.verified, branding: jsonOr<object>(t.m.branding, {}), cardsEnabled: false },
      session: s && { ...s, ticketsLeft, items: s.items.map((i) => ({ ...i, current: i.earlyAmount && i.earlyUntil && Date.parse(i.earlyUntil) > Date.now() ? i.earlyAmount : i.amount })) },
      staff: t.staff ? { name: t.staff.name } : null, link: t.link ? { amount: kes(t.link.cents), description: t.link.description, status: t.link.status } : null, closed: t.closed, tipsEnabled: a.kind === "till",
    };
  },
});

export const prepare = internalMutation({
  args: {
    ...targetArgs, phone: v.string(), name: v.optional(v.string()), qty: v.optional(v.number()), itemId: v.optional(v.string()), items: v.optional(v.array(v.object({ id: v.string(), qty: v.number() }))),
    customAmount: v.optional(v.number()), promo: v.optional(v.string()), seatIds: v.optional(v.array(v.string())),
  },
  handler: async (ctx, a) => {
    const t = await target(ctx, a);
    if (t.closed) throw fail(400, t.closed, "CLOSED");
    const u = await ensureCustomer(ctx, a.phone, a.name);
    // nobody can use a public page to keep prompting someone else's phone
    const today = await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", u._id).eq("day", nairobiDay())).order("desc").take(50);
    if (today.filter((p) => ["till", "link", "presale"].includes(p.source) && p._creationTime > Date.now() - 600_000).length >= 5) throw fail(429, "Too many payment requests to this number. Try again in a few minutes.", "THROTTLED");
    const c = t.c ?? (await systemCollection(ctx, t.m, t.link ? "links" : "till", t.link ? "Payment links" : "Till"));
    const o = t.link ? priceOrder(c, { customAmount: kes(t.link.cents), label: t.link.description }) : priceOrder(c, { ...a, label: t.c ? undefined : "Payment" });
    const cut = a.promo && t.c ? await promoCut(ctx, t.c, a.promo, o.cents) : null;
    const seatHold = t.c && extraOf(t.c).seating && a.seatIds?.length ? await holdSeats(ctx, t.c, a.seatIds, o.quantity) : undefined;
    return {
      seatHold, promoId: cut?.promoId, discountCents: cut?.off,
      collectionId: c._id, clientId: u._id, amountCents: o.cents - (cut?.off ?? 0), quantity: o.quantity, lines: o.lines, source: t.source, staffUserId: t.staff?._id,
      ...(t.link ? { refKind: "business:link", refId: t.link._id as string } : {}),
    };
  },
});

/** Follow a payment without signing in: only with the secret given when it started. */
export const status = internalQuery({
  args: { id: v.string(), token: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttPayments", a.id);
    const p = id ? await ctx.db.get("ttPayments", id) : null;
    if (!p?.publicToken || p.publicToken !== a.token) throw fail(404, "Payment not found", "NOT_FOUND");
    const tickets = p.status === "SUCCESS" ? await ctx.db.query("ttTickets").withIndex("by_paymentId", (q) => q.eq("paymentId", p._id)).take(100) : [];
    const m = await ctx.db.get("ttMerchants", p.merchantId);
    return {
      payment: paymentOut(p), merchant: m?.name ?? null, session: (await ctx.db.get("ttCollections", p.collectionId))?.name ?? null, tickets: tickets.map((t) => t.ticketNo),
      receipt: tickets[0] ? `/t/${tickets[0].ticketNo}?k=${tickets[0].publicToken ?? ""}` : null,
    };
  },
});

// ---------------- repeat payments ----------------
const byCode = async (ctx: QueryCtx, code: string) => {
  const x = await ctx.db.query("ttBusinessMandates").withIndex("by_approveCode", (q) => q.eq("approveCode", code.toUpperCase())).first();
  const m = x ? await ctx.db.get("ttMerchants", x.merchantId) : null;
  const u = x ? await ctx.db.get("ttUsers", x.clientId) : null;
  if (!x || !m || !u) throw fail(404, "Request not found", "NOT_FOUND");
  return { x, m, u };
};
export const mandate = internalQuery({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    const { x, m, u } = await byCode(ctx, a.code);
    return {
      phone: u.phone,
      view: { merchant: m.name, amount: kes(x.cents), currency: m.currency, description: x.description, frequency: x.frequency, nextRun: x.nextRun, maxRuns: x.maxRuns ?? null, status: x.status, phone: maskPhone(u.phone) },
    };
  },
});
export const approveMandate = internalMutation({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    const { x } = await byCode(ctx, a.code);
    if (x.status !== "pending") throw fail(400, "This request is no longer waiting for approval", "BAD_STATUS");
    const nextRun = x.nextRun < nairobiDay() ? nairobiDay() : x.nextRun;
    await ctx.db.patch("ttBusinessMandates", x._id, { status: "active", approvedAt: nowIso(), nextRun });
    await ctx.db.insert("ttAudit", { userId: x.clientId, action: "mandate.approve", entity: "mandate", entityId: x._id });
    return { ok: true, nextRun };
  },
});
/** The nth date counted from the start day, so a payment on the 31st stays at month end and never drifts. */
export function runDay(start: string, frequency: string, n: number): string {
  const [y, m, d] = start.split("-").map(Number);
  if (frequency !== "monthly") return new Date(Date.UTC(y, m - 1, d + n * (frequency === "weekly" ? 7 : 1))).toISOString().slice(0, 10);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}
/** Take the payments due today and move each to its next date first, so a crash or second run can't charge twice. */
export const takeDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = nairobiDay();
    const due = await ctx.db.query("ttBusinessMandates").withIndex("by_status_and_nextRun", (q) => q.eq("status", "active").lte("nextRun", today)).take(50);
    const out = [];
    for (const x of due) {
      const runs = x.runs + 1;
      let n = runs, next = runDay(x.startDay, x.frequency, n);
      while (next <= today) next = runDay(x.startDay, x.frequency, ++n);
      await ctx.db.patch("ttBusinessMandates", x._id, { runs, nextRun: next, status: x.maxRuns && runs >= x.maxRuns ? "ended" : "active" });
      const m = await ctx.db.get("ttMerchants", x.merchantId);
      if (m?.status !== "active") continue;
      const c = await systemCollection(ctx, m, "repeat", "Repeat payments");
      out.push({ collectionId: c._id, clientId: x.clientId, amountCents: x.cents, source: "repeat", forcePrompt: true, lines: [{ label: x.description, amount: kes(x.cents), qty: 1 }] });
    }
    return out;
  },
});
export const runMandates = internalAction({
  args: {},
  handler: async (ctx) => {
    for (let round = 0; round < 40; round++) {
      const due = await ctx.runMutation(internal.jamii.business.public.takeDue, {});
      if (!due.length) break;
      for (const d of due) await charge(ctx, d).catch((e: unknown) => console.warn("repeat payment", e instanceof Error ? e.message : e));
    }
    return null;
  },
});

// ---------------- ticket check ----------------
export const ticket = internalQuery({
  args: { no: v.string(), k: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const t = await ctx.db.query("ttTickets").withIndex("by_ticketNo", (q) => q.eq("ticketNo", a.no.toUpperCase())).first();
    const p = t ? await ctx.db.get("ttPayments", t.paymentId) : null;
    if (!t || !p) return null;
    const m = await ctx.db.get("ttMerchants", p.merchantId);
    const owner = !!a.k && a.k === t.publicToken;
    const holder = await ctx.db.get("ttUsers", t.holderId);
    const r = owner ? await ctx.db.query("ttBusinessFeedback").withIndex("by_paymentId_and_kind", (q) => q.eq("paymentId", p._id).eq("kind", "review")).first() : null;
    const sub = owner ? await ctx.db.query("ttMerchantSubscribers").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", p.clientId).eq("merchantId", p.merchantId)).first() : null;
    return {
      valid: p.status === "SUCCESS" && !p.isTraining && !t.status, training: p.isTraining, ticketNo: t.ticketNo, label: t.label ?? null, merchant: m?.name ?? null, session: (await ctx.db.get("ttCollections", t.collectionId))?.name ?? null,
      amount: kes(p.paidCents ?? p.amountCents), currency: p.currency, receipt: p.transactionCode ?? null, paidAt: p.completedAt ?? null, used: !!t.redeemedAt, usedAt: t.redeemedAt ?? null,
      phone: holder ? maskPhone(holder.phone) : null, owner, review: r ? { rating: r.rating ?? null, message: r.message ?? null } : null, subscribed: owner ? !!sub : null,
    };
  },
});
/** The receipt link proves who is asking: gives back whose payment it is. */
export const ticketOwner = internalQuery({
  args: { no: v.string(), k: v.string() },
  handler: async (ctx, a) => {
    const t = await ctx.db.query("ttTickets").withIndex("by_ticketNo", (q) => q.eq("ticketNo", a.no.toUpperCase())).first();
    const p = t?.publicToken && t.publicToken === a.k ? await ctx.db.get("ttPayments", t.paymentId) : null;
    if (!p) throw fail(404, "Ticket not found", "NOT_FOUND");
    return { userId: p.clientId, paymentId: p._id, merchantId: p.merchantId };
  },
});