/** The customer's own payments, tickets, children's cards, repeat payments, reviews and complaints. */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, kes, nairobiDay } from "../kit";
import { inMs, nowIso, randomCode, randomToken } from "../lib";
import { paymentOut } from "../core/payments";
import { ensureCustomer } from "../core/customers";
import { queueWhatsApp } from "../core/reawap";
import { checkPhoto } from "../client";

const iso = (d: { _creationTime: number }) => new Date(d._creationTime).toISOString();
const U = { userId: v.id("ttUsers") };

/** Look up names once each while building a list. */
function names(ctx: QueryCtx) {
  const m = new Map<string, Doc<"ttMerchants"> | null>(), c = new Map<string, Doc<"ttCollections"> | null>();
  return {
    merchant: async (id: Id<"ttMerchants">) => { if (!m.has(id)) m.set(id, await ctx.db.get("ttMerchants", id)); return m.get(id) ?? null; },
    collection: async (id: Id<"ttCollections">) => { if (!c.has(id)) c.set(id, await ctx.db.get("ttCollections", id)); return c.get(id) ?? null; },
  };
}
const recent = (ctx: QueryCtx, userId: Id<"ttUsers">, n: number) =>
  ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", userId)).order("desc").take(n);

export const spentToday = internalQuery({
  args: U,
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", a.userId).eq("day", nairobiDay())).take(500);
    return kes(rows.filter((p) => p.status === "SUCCESS" && !p.isTraining).reduce((t, p) => t + p.amountCents, 0));
  },
});

export const payments = internalQuery({
  args: U,
  handler: async (ctx, a) => {
    const n = names(ctx);
    const out = [];
    for (const p of await recent(ctx, a.userId, 200)) {
      const m = await n.merchant(p.merchantId);
      out.push({ ...paymentOut(p, { merchantName: m?.name, ownerView: true }), sessionName: (await n.collection(p.collectionId))?.name ?? null });
    }
    return { payments: out };
  },
});

export const merchants = internalQuery({
  args: U,
  handler: async (ctx, a) => {
    const last = new Map<Id<"ttMerchants">, number>();
    for (const p of await recent(ctx, a.userId, 1000)) last.set(p.merchantId, Math.max(last.get(p.merchantId) ?? 0, p._creationTime));
    const out = [];
    for (const [id, at] of [...last].sort((x, y) => y[1] - x[1]).slice(0, 100)) {
      const m = await ctx.db.get("ttMerchants", id);
      if (!m) continue;
      const blocked = await ctx.db.query("ttMerchantBlocks").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", a.userId).eq("merchantId", id)).first();
      const subscribed = await ctx.db.query("ttMerchantSubscribers").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", a.userId).eq("merchantId", id)).first();
      out.push({ id, business_name: m.name, last_paid: new Date(at).toISOString(), blocked: !!blocked, subscribed: !!subscribed });
    }
    return { merchants: out };
  },
});

// ---------------- tickets ----------------
export const tickets = internalQuery({
  args: U,
  handler: async (ctx, a) => {
    const n = names(ctx);
    const out = [];
    for (const t of await ctx.db.query("ttTickets").withIndex("by_holderId", (q) => q.eq("holderId", a.userId)).order("desc").take(300)) {
      const c = await n.collection(t.collectionId);
      if (!c || c.systemKind) continue;
      const m = await n.merchant(c.merchantId);
      const d = t.dependentId ? await ctx.db.get("ttClientDependents", t.dependentId) : null;
      const from = t.transferredFrom ? await ctx.db.get("ttUsers", t.transferredFrom) : null;
      out.push({
        ticket_no: t.ticketNo, label: t.label ?? null, redeemed_at: t.redeemedAt ?? null, received: !!t.transferredFrom, created_at: iso(t), session_name: c.name,
        session_status: c.status, starts_at: c.startsAt ?? null, business_name: m?.name ?? null, dependent_name: d?.name ?? null, from_name: from?.name ?? null,
      });
    }
    return { tickets: out.sort((x, y) => Number(!!x.redeemed_at) - Number(!!y.redeemed_at)) };
  },
});

export const transferTicket = internalMutation({
  args: { ...U, ticketNo: v.string(), phone: v.string(), name: v.optional(v.string()), appUrl: v.string() },
  handler: async (ctx, a) => {
    const t = await ctx.db.query("ttTickets").withIndex("by_ticketNo", (q) => q.eq("ticketNo", a.ticketNo.toUpperCase())).first();
    const me = await ctx.db.get("ttUsers", a.userId);
    if (!t || !me || t.holderId !== a.userId) throw fail(404, "Ticket not found", "NOT_FOUND");
    if (t.redeemedAt) throw fail(400, "This ticket was already used", "USED");
    const c = await ctx.db.get("ttCollections", t.collectionId);
    if (c?.status === "closed") throw fail(400, "This event is closed", "SESSION_CLOSED");
    if (a.phone === me.phone) throw fail(400, "That is your own number", "VALIDATION");
    const to = await ensureCustomer(ctx, a.phone, a.name);
    const publicToken = randomToken(12); // the old holder's receipt link stops being an owner link
    await ctx.db.patch("ttTickets", t._id, { holderId: to._id, transferredFrom: me._id, dependentId: undefined, publicToken });
    await ctx.db.insert("ttNotices", { userId: to._id, title: `${me.name} sent you a ticket`, body: `${t.ticketNo} · ${c?.name ?? ""}`, link: `/t/${t.ticketNo}?k=${publicToken}` });
    await queueWhatsApp(ctx, to.phone, `${me.name} sent you ticket ${t.ticketNo} for ${c?.name ?? "an event"}: ${a.appUrl}/t/${t.ticketNo}?k=${publicToken}`);
    await ctx.db.insert("ttAudit", { userId: me._id, action: "ticket.transfer", entity: "ticket", entityId: t.ticketNo });
    return { ok: true };
  },
});

// ---------------- children / parents with their own card ----------------
const depOut = (d: Doc<"ttClientDependents">) => ({
  id: d._id, name: d.name, relation: d.relation, qrCode: d.qrCode, qrPayload: `JAMII:${d.qrCode}`, maxPerTxn: d.maxPerTxn, dailyLimit: d.dailyLimit,
  attendanceSms: d.attendanceSms, hasPhoto: !!d.photo, photo: d.photo ?? null, status: d.status,
});
const newDepCode = () => "D" + randomCode(11);

export const dependents = internalQuery({
  args: U,
  handler: async (ctx, a) => ({
    dependents: (await ctx.db.query("ttClientDependents").withIndex("by_sponsorId", (q) => q.eq("sponsorId", a.userId)).take(50)).filter((d) => d.status !== "removed").map(depOut),
  }),
});
export const addDependent = internalMutation({
  args: { ...U, name: v.string(), relation: v.string(), maxPerTxn: v.number(), dailyLimit: v.number(), attendanceSms: v.boolean(), photo: v.optional(v.string()) },
  handler: async (ctx, { userId, ...b }) => {
    if (b.photo) checkPhoto(b.photo);
    const mine = await ctx.db.query("ttClientDependents").withIndex("by_sponsorId", (q) => q.eq("sponsorId", userId)).take(100);
    if (mine.filter((d) => d.status === "active").length >= 10) throw fail(400, "Maximum 10 dependents", "LIMIT");
    const d = await ctx.db.get("ttClientDependents", await ctx.db.insert("ttClientDependents", { sponsorId: userId, qrCode: newDepCode(), status: "active", ...b }));
    return { dependent: d && depOut(d) };
  },
});
export const editDependent = internalMutation({
  args: {
    ...U, id: v.string(), newCard: v.optional(v.boolean()), removePhoto: v.optional(v.boolean()), name: v.optional(v.string()), relation: v.optional(v.string()),
    maxPerTxn: v.optional(v.number()), dailyLimit: v.optional(v.number()), attendanceSms: v.optional(v.boolean()), photo: v.optional(v.string()), status: v.optional(v.string()),
  },
  handler: async (ctx, { userId, id, newCard, removePhoto, ...b }) => {
    const nid = ctx.db.normalizeId("ttClientDependents", id);
    const d = nid ? await ctx.db.get("ttClientDependents", nid) : null;
    if (!d || d.sponsorId !== userId || d.status === "removed") throw fail(404, "Not found", "NOT_FOUND");
    if (b.photo) checkPhoto(b.photo);
    const changes = Object.fromEntries(Object.entries(b).filter(([, x]) => x !== undefined));
    await ctx.db.patch("ttClientDependents", d._id, { ...changes, ...(newCard ? { qrCode: newDepCode() } : {}), ...(removePhoto || b.status === "removed" ? { photo: undefined } : {}) });
    const now = await ctx.db.get("ttClientDependents", d._id);
    return { ok: true, dependent: now && depOut(now) };
  },
});
export const attendance = internalQuery({
  args: { ...U, id: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttClientDependents", a.id);
    const d = id ? await ctx.db.get("ttClientDependents", id) : null;
    if (!d || d.sponsorId !== a.userId) throw fail(404, "Not found", "NOT_FOUND");
    const n = names(ctx);
    const out = [];
    for (const x of await ctx.db.query("ttBusinessAttendance").withIndex("by_dependentId", (q) => q.eq("dependentId", d._id)).order("desc").take(100)) {
      const c = await n.collection(x.collectionId);
      out.push({ created_at: iso(x), session_name: c?.name ?? null, business_name: c ? (await n.merchant(c.merchantId))?.name ?? null : null });
    }
    return { attendance: out };
  },
});

// ---------------- repeat payments ----------------
export const mandates = internalQuery({
  args: U,
  handler: async (ctx, a) => {
    const out = [];
    for (const m of await ctx.db.query("ttBusinessMandates").withIndex("by_clientId", (q) => q.eq("clientId", a.userId)).order("desc").take(100)) {
      if (!["pending", "active"].includes(m.status)) continue;
      const b = await ctx.db.get("ttMerchants", m.merchantId);
      out.push({
        id: m._id, business_name: b?.name ?? null, currency: "KES", amount: kes(m.cents), description: m.description, frequency: m.frequency,
        next_run: m.nextRun, runs: m.runs, max_runs: m.maxRuns ?? null, status: m.status, approve_code: m.approveCode, created_at: iso(m),
      });
    }
    return { mandates: out };
  },
});
export const cancelMandate = internalMutation({
  args: { ...U, id: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttBusinessMandates", a.id);
    const m = id ? await ctx.db.get("ttBusinessMandates", id) : null;
    if (!m || m.clientId !== a.userId) throw fail(404, "Not found", "NOT_FOUND");
    if (["pending", "active"].includes(m.status)) await ctx.db.patch("ttBusinessMandates", m._id, { status: "cancelled" });
    await ctx.db.insert("ttAudit", { userId: a.userId, action: "mandate.cancel", entity: "mandate", entityId: m._id });
    return { ok: true };
  },
});

// ---------------- reviews and complaints ----------------
export const feedback = internalMutation({
  args: { ...U, paymentId: v.string(), kind: v.union(v.literal("review"), v.literal("complaint")), rating: v.optional(v.number()), message: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttPayments", a.paymentId);
    const p = id ? await ctx.db.get("ttPayments", id) : null;
    if (!p || p.clientId !== a.userId) throw fail(404, "Payment not found", "NOT_FOUND");
    if (a.kind === "review" && p.status !== "SUCCESS") throw fail(404, "Paid payment not found", "NOT_FOUND");
    const old = await ctx.db.query("ttBusinessFeedback").withIndex("by_paymentId_and_kind", (q) => q.eq("paymentId", p._id).eq("kind", a.kind)).order("desc").first();
    if (a.kind === "review" && old) {
      await ctx.db.patch("ttBusinessFeedback", old._id, { rating: a.rating, message: a.message });
      return { ok: true, id: old._id, dueAt: null };
    }
    if (old?.status === "open") throw fail(400, "You already have an open complaint about this payment", "ALREADY_OPEN");
    const dueAt = a.kind === "complaint" ? inMs(3 * 86_400_000) : undefined;
    const fid = await ctx.db.insert("ttBusinessFeedback", {
      kind: a.kind, paymentId: p._id, clientId: a.userId, merchantId: p.merchantId, rating: a.rating, message: a.message, status: "open", dueAt,
    });
    if (a.kind === "complaint") {
      const m = await ctx.db.get("ttMerchants", p.merchantId);
      const o = m ? await ctx.db.get("ttUsers", m.ownerId) : null;
      if (m && o) {
        await ctx.db.insert("ttNotices", { userId: o._id, title: "A customer raised a complaint", body: `${m.name} · ${formatKes(p.amountCents)}. Please answer within 3 days.`, link: "/merchant/reviews" });
        await queueWhatsApp(ctx, o.phone, "Jamii: a customer raised a complaint about a payment. Please answer within 3 days in the app (Reviews).");
      }
    }
    return { ok: true, id: fid, dueAt: dueAt ?? null };
  },
});
export const complaints = internalQuery({
  args: U,
  handler: async (ctx, a) => {
    const out = [];
    for (const f of await ctx.db.query("ttBusinessFeedback").withIndex("by_clientId", (q) => q.eq("clientId", a.userId)).order("desc").take(200)) {
      if (f.kind !== "complaint") continue;
      out.push({
        id: f._id, message: f.message ?? null, status: f.status, response: f.response ?? null, due_at: f.dueAt ?? null, created_at: iso(f),
        business_name: (await ctx.db.get("ttMerchants", f.merchantId))?.name ?? null,
      });
    }
    return out;
  },
});

// ---------------- statement and receipt search ----------------
export const statement = internalQuery({
  args: { ...U, month: v.string() },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    const rows = (await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", a.userId).gte("day", `${a.month}-01`).lte("day", `${a.month}-31`)).take(3000))
      .filter((p) => p.status === "SUCCESS" && !p.isTraining);
    const n = names(ctx);
    const out = [];
    const cents: Record<string, number> = {};
    let total = 0;
    for (const p of rows) {
      const m = await n.merchant(p.merchantId);
      const c = p.paidCents ?? p.amountCents;
      total += c;
      cents[m?.category ?? "other"] = (cents[m?.category ?? "other"] ?? 0) + c;
      out.push({
        completed_at: p.completedAt ?? iso(p), amount: kes(p.amountCents), paid_amount: kes(c), transaction_code: p.transactionCode ?? null, ticket_no: p.ticketNo ?? null,
        status: p.status, business_name: m?.name ?? null, category: m?.category ?? null, session: (await n.collection(p.collectionId))?.name ?? null,
      });
    }
    return { month: a.month, name: u?.name ?? "", phone: u?.phone ?? "", rows: out, total: kes(total), byCategory: Object.fromEntries(Object.entries(cents).map(([k, x]) => [k, kes(x)])) };
  },
});
export const search = internalQuery({
  args: { ...U, q: v.optional(v.string()), from: v.optional(v.string()), to: v.optional(v.string()), min: v.optional(v.number()), max: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const n = names(ctx);
    const want = a.q?.toLowerCase();
    const items = [];
    const rows = await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", a.userId).gte("day", a.from ?? "").lte("day", a.to ?? "9999")).order("desc").take(2000);
    for (const p of rows) {
      const amount = kes(p.amountCents);
      if ((a.min !== undefined && amount < a.min) || (a.max !== undefined && amount > a.max)) continue;
      const m = await n.merchant(p.merchantId), c = await n.collection(p.collectionId);
      if (want && ![m?.name, c?.name, p.transactionCode, p.ticketNo].some((x) => x?.toLowerCase().includes(want))) continue;
      items.push({
        id: p._id, completed_at: p.completedAt ?? null, created_at: iso(p), amount, status: p.status, transaction_code: p.transactionCode ?? null, ticket_no: p.ticketNo ?? null,
        business_name: m?.name ?? null, session: c?.name ?? null,
      });
      if (items.length >= 100) break;
    }
    return { items };
  },
});