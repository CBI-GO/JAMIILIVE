/** Collections (what a business charges for), prices, scanning, gate checks and reports. Same rules as server/src/routes/sessions.js. */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { fail, jsonOr, kes, nairobiDay, toCents } from "../kit";
import { nowIso, randomCode } from "../lib";
import { paymentOut } from "../core/payments";
import { holderByCode, identityOf, parseQr } from "../core/customers";
import { queueWhatsApp } from "../core/reawap";

export type Item = { id: string; label: string; amount: number; earlyAmount?: number; earlyUntil?: string; entries?: number; available?: boolean; stock?: number; lowStock?: number; image?: string };
export type Happy = { days: number[]; from: string; to: string; percentOff: number };
export type Split = { name: string; percent: number; channel: string; account: string };
/** What a collection keeps in its JSON "extra". Amounts in KES, as the app sends them. */
export type Extra = { items?: Item[]; maxQty?: number; publicSale?: boolean; description?: string; verifyBeforePrompt?: boolean; allowReentry?: boolean; parking?: Record<string, number>; splits?: Split[]; seating?: boolean; happyHours?: Happy[]; listed?: boolean; ageRestricted?: boolean; creditEnabled?: boolean; streamUrl?: string; seriesId?: string; surveySentAt?: string; cancelledAt?: string };
export const extraOf = (c: Doc<"ttCollections">) => jsonOr<Extra>(c.extra, {});
const iso = (d: { _creationTime: number }) => new Date(d._creationTime).toISOString();
const M = { merchantId: v.id("ttMerchants") };

export const sessionOut = (c: Doc<"ttCollections">) => {
  const e = extraOf(c);
  return {
    id: c._id, name: c.name, kind: c.kind, price: kes(c.priceCents), currency: c.currency, ticketPrefix: c.ticketPrefix, allowRepeat: c.allowRepeat,
    verifyBeforePrompt: !!e.verifyBeforePrompt, capacity: c.capacity ?? null, status: c.status, startsAt: c.startsAt ?? null, endsAt: c.endsAt ?? null, createdAt: iso(c),
    closedAt: c.closedAt ?? null, pricingMode: c.pricingMode, items: e.items ?? [], maxQty: e.maxQty ?? 10, isTraining: !!c.isTraining, publicSale: !!e.publicSale,
    systemKind: c.systemKind ?? null, description: e.description ?? null, vehicleId: c.vehicleId ?? null, maxPerPerson: c.maxPerPerson ?? null, allowReentry: !!e.allowReentry,
    splits: e.splits ?? [], seating: !!e.seating, parking: e.parking ?? null, cancelledAt: e.cancelledAt ?? null, happyHours: e.happyHours ?? null, listed: !!e.listed, ageRestricted: !!e.ageRestricted, creditEnabled: !!e.creditEnabled, streamUrl: e.streamUrl ?? null, seriesId: e.seriesId ?? null, surveySentAt: e.surveySentAt ?? null,
  };
};

export type OrderInput = { qty?: number; itemId?: string; items?: Array<{ id: string; qty: number }>; customAmount?: number; label?: string };
export type Order = { cents: number; quantity: number; lines: Array<{ label: string; amount: number; qty: number; entries?: number }> };

/** Percent off right now, from the "happy hours" of this collection (Nairobi time). */
export function happyPercent(e: Extra, at = Date.now()) { const n = new Date(at + 3 * 36e5), t = n.toISOString().slice(11, 16), on = (e.happyHours ?? []).filter((h) => h.days.includes(n.getUTCDay()) && t >= h.from && t < h.to); return on.length ? Math.max(...on.map((h) => h.percentOff)) : 0; }
/** The price always comes from the collection, never from the phone that asks. */
export function priceOrder(c: Doc<"ttCollections">, input: OrderInput): Order {
  const o = fullPrice(c, input), off = c.pricingMode === "custom" ? 0 : happyPercent(extraOf(c));
  if (!off) return o;
  const lines = o.lines.map((l) => ({ ...l, amount: kes(Math.round(toCents(l.amount) * (1 - off / 100))) }));
  return { ...o, lines, cents: lines.reduce((t, l) => t + toCents(l.amount) * l.qty, 0) };
}
const inStock = (it: Item, qty: number) => { if (it.available === false || (it.stock !== undefined && it.stock < qty)) throw fail(400, it.stock ? `Only ${it.stock} of ${it.label} left` : `${it.label} is not available now`, "UNAVAILABLE"); };
function fullPrice(c: Doc<"ttCollections">, input: OrderInput): Order {
  const e = extraOf(c);
  const items = e.items ?? [];
  const qtyOf = (q: number | undefined) => Math.min(Math.max(1, e.maxQty ?? 10), Math.max(1, Math.floor(Number(q) || 1)));
  if (c.pricingMode === "tiers") {
    const it = input.itemId ? items.find((i) => i.id === input.itemId) : items[0];
    if (!it) throw fail(400, "Choose a price", "NO_PRICE");
    inStock(it, qtyOf(input.qty));
    const unit = it.earlyAmount && it.earlyUntil && Date.parse(it.earlyUntil) > Date.now() ? it.earlyAmount : it.amount;
    const q = qtyOf(input.qty);
    return { cents: toCents(unit) * q, quantity: q, lines: [{ label: it.label, amount: unit, qty: q, entries: it.entries ?? 1 }] };
  }
  if (c.pricingMode === "menu") {
    const lines = (input.items ?? []).map((x) => {
      const it = items.find((i) => i.id === x.id);
      if (!it) throw fail(400, "Unknown menu item", "NO_PRICE");
      inStock(it, qtyOf(x.qty));
      return { label: it.label, amount: it.amount, qty: qtyOf(x.qty) };
    });
    if (!lines.length) throw fail(400, "Choose at least one item", "EMPTY_ORDER");
    return { cents: lines.reduce((t, l) => t + toCents(l.amount) * l.qty, 0), quantity: lines.reduce((t, l) => t + l.qty, 0), lines };
  }
  if (c.pricingMode === "custom") {
    const cents = toCents(Number(input.customAmount) || 0);
    if (cents < 100) throw fail(400, "Enter an amount", "AMOUNT_REQUIRED");
    if (cents > 25_000_000) throw fail(400, "Amount too large", "BAD_AMOUNT");
    return { cents, quantity: 1, lines: [{ label: input.label ?? c.name, amount: kes(cents), qty: 1 }] };
  }
  const q = qtyOf(input.qty);
  return { cents: c.priceCents * q, quantity: q, lines: [{ label: c.name, amount: kes(c.priceCents), qty: q }] };
}

async function mine(ctx: QueryCtx, merchantId: Id<"ttMerchants">, id: string) {
  const cid = ctx.db.normalizeId("ttCollections", id);
  const c = cid ? await ctx.db.get("ttCollections", cid) : null;
  if (!c || c.merchantId !== merchantId) throw fail(404, "Collection not found", "NOT_FOUND");
  return c;
}

async function summary(ctx: QueryCtx, c: Doc<"ttCollections">, rows: Doc<"ttPayments">[]) {
  const live = rows.filter((p) => !p.supersededBy);
  const paid = rows.filter((p) => p.status === "SUCCESS");
  const tickets = await ctx.db.query("ttTickets").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).order("desc").take(3000);
  const att = c.kind === "attendance" ? await ctx.db.query("ttBusinessAttendance").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).take(3000) : [];
  return {
    paid_count: c.paidCount ?? 0, units_sold: paid.reduce((t, p) => t + p.quantity, 0), collected: kes(c.paidCents), tips: kes(paid.reduce((t, p) => t + p.tipCents, 0)),
    failed_count: live.filter((p) => ["FAILED", "TIMEOUT"].includes(p.status)).length, pending_count: rows.filter((p) => ["PENDING", "AWAITING_OTP"].includes(p.status)).length,
    redeemed_count: tickets.filter((t) => t.redeemedAt).length, attendance_count: att.length, unique_clients: new Set(rows.map((p) => p.clientId)).size,
  };
}
const paymentsOf = (ctx: QueryCtx, id: Id<"ttCollections">, n: number) => ctx.db.query("ttPayments").withIndex("by_collectionId", (q) => q.eq("collectionId", id)).order("desc").take(n);

/** Payment rows with people's names, each person read once. */
async function withNames(ctx: QueryCtx, rows: Doc<"ttPayments">[]) {
  const seen = new Map<string, string | null>();
  const nameOf = async (id: Id<"ttUsers"> | undefined) => {
    if (!id) return null;
    if (!seen.has(id)) seen.set(id, (await ctx.db.get("ttUsers", id))?.name ?? null);
    return seen.get(id) ?? null;
  };
  const out = [];
  for (const p of rows) {
    const dep = p.dependentId ? (await ctx.db.get("ttClientDependents", p.dependentId))?.name ?? null : null;
    out.push({ p, operator: await nameOf(p.initiatedBy), staff: await nameOf(p.staffUserId), view: { ...paymentOut(p, { clientName: dep ?? (await nameOf(p.clientId)) ?? undefined }), dependentName: dep } });
  }
  return out;
}

export const list = internalQuery({
  args: M,
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttCollections").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", a.merchantId)).order("desc").take(300);
    const sorted = rows.sort((x, y) => Number(y.status === "open") - Number(x.status === "open") || y._creationTime - x._creationTime).slice(0, 150);
    const plates = new Map<string, string>();
    for (const c of sorted) if (c.vehicleId && !plates.has(c.vehicleId)) plates.set(c.vehicleId, (await ctx.db.get("ttBusinessVehicles", c.vehicleId))?.plate ?? "");
    return { sessions: sorted.map((c) => ({ ...sessionOut(c), plate: (c.vehicleId && plates.get(c.vehicleId)) || null, paidCount: c.paidCount ?? 0, collected: kes(c.paidCents) })) };
  },
});

export const get = internalQuery({
  args: { ...M, id: v.string() },
  handler: async (ctx, a) => {
    const c = await mine(ctx, a.merchantId, a.id);
    return { session: sessionOut(c), summary: await summary(ctx, c, await paymentsOf(ctx, c._id, 3000)) };
  },
});

async function activeMerchant(ctx: QueryCtx, id: Id<"ttMerchants">) {
  const m = await ctx.db.get("ttMerchants", id);
  if (m?.status !== "active") throw fail(403, `Merchant account is ${m?.status ?? "missing"}. Wait for approval.`, "FORBIDDEN");
  return m;
}

export const create = internalMutation({
  args: {
    ...M, userId: v.id("ttUsers"), name: v.string(), kind: v.string(), pricingMode: v.string(), price: v.number(), ticketPrefix: v.optional(v.string()), allowRepeat: v.boolean(),
    capacity: v.optional(v.number()), maxPerPerson: v.optional(v.number()), startsAt: v.optional(v.string()), endsAt: v.optional(v.string()), isTraining: v.boolean(), extra: v.string(), vehicleId: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const m = await activeMerchant(ctx, a.merchantId);
    const vid = a.vehicleId ? ctx.db.normalizeId("ttBusinessVehicles", a.vehicleId) : null;
    if (a.vehicleId && (!vid || (await ctx.db.get("ttBusinessVehicles", vid))?.merchantId !== m._id)) throw fail(400, "Unknown vehicle", "NOT_FOUND");
    const items = (jsonOr<Extra>(a.extra, {}).items ?? []).map((i) => ({ ...i, id: i.id || randomCode(5) }));
    const id = await ctx.db.insert("ttCollections", {
      merchantId: m._id, name: a.name, kind: a.kind, priceCents: toCents(a.pricingMode === "fixed" ? a.price : (items[0]?.amount ?? 0)), currency: m.currency,
      ticketPrefix: a.ticketPrefix ?? (a.name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "TKT"), ticketSeq: 0,
      allowRepeat: a.allowRepeat || a.kind === "attendance" || ["menu", "custom"].includes(a.pricingMode), pricingMode: a.kind === "attendance" ? "fixed" : a.pricingMode,
      capacity: a.capacity, maxPerPerson: a.maxPerPerson, status: "open", isTraining: a.isTraining || !!m.testMode, startsAt: a.startsAt, endsAt: a.endsAt, createdBy: a.userId, vehicleId: vid ?? undefined,
      extra: JSON.stringify({ ...jsonOr<Extra>(a.extra, {}), items }),
    });
    await ctx.db.insert("ttAudit", { userId: a.userId, action: "session.create", entity: "session", entityId: id });
    const c = await ctx.db.get("ttCollections", id);
    return { session: c && sessionOut(c) };
  },
});

/** The always-open "any amount" counter for scanning straight from the home screen. */
export const quick = internalMutation({
  args: { ...M, userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const m = await activeMerchant(ctx, a.merchantId);
    const open = await ctx.db.query("ttCollections").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", m._id).eq("status", "open")).take(300);
    let c = open.find((x) => x.name === "Quick pay" && x.pricingMode === "custom") ?? null;
    if (!c) {
      const id = await ctx.db.insert("ttCollections", {
        merchantId: m._id, name: "Quick pay", kind: "shop", priceCents: 0, currency: m.currency, ticketPrefix: "QP", ticketSeq: 0, allowRepeat: true, pricingMode: "custom",
        status: "open", isTraining: !!m.testMode, createdBy: a.userId, extra: JSON.stringify({ maxQty: 1 }),
      });
      c = await ctx.db.get("ttCollections", id);
    }
    return { session: c && sessionOut(c) };
  },
});

export const update = internalMutation({
  args: {
    ...M, userId: v.id("ttUsers"), id: v.string(), status: v.optional(v.string()), price: v.optional(v.number()), name: v.optional(v.string()),
    verifyBeforePrompt: v.optional(v.boolean()), publicSale: v.optional(v.boolean()), items: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const c = await mine(ctx, a.merchantId, a.id);
    if (c.status === "closed" && a.status && a.status !== "closed") throw fail(400, "Closed sessions cannot be reopened", "SESSION_CLOSED");
    const e = extraOf(c);
    const items = a.items ? jsonOr<Item[]>(a.items, []).map((i) => ({ ...i, id: i.id || randomCode(5) })) : e.items;
    await ctx.db.patch("ttCollections", c._id, {
      status: a.status ?? c.status, name: a.name ?? c.name, priceCents: a.price === undefined ? c.priceCents : toCents(a.price), closedAt: a.status === "closed" ? nowIso() : c.closedAt,
      extra: JSON.stringify({ ...e, items, verifyBeforePrompt: a.verifyBeforePrompt ?? e.verifyBeforePrompt, publicSale: a.publicSale ?? e.publicSale }),
    });
    await ctx.db.insert("ttAudit", { userId: a.userId, action: "session.update", entity: "session", entityId: c._id });
    const now = await ctx.db.get("ttCollections", c._id);
    return { session: now && sessionOut(now) };
  },
});

// ---------------- the scan ----------------
const orderArgs = {
  qty: v.optional(v.number()), itemId: v.optional(v.string()), items: v.optional(v.array(v.object({ id: v.string(), qty: v.number() }))), customAmount: v.optional(v.number()),
};
/** Who was scanned and what they pay. Attendance and "check the face first" end here; otherwise the route sends the prompt. */
export const scan = internalMutation({
  args: { ...M, userId: v.id("ttUsers"), id: v.string(), qr: v.string(), order: v.object(orderArgs) },
  handler: async (ctx, a) => {
    const m = await activeMerchant(ctx, a.merchantId);
    const c = await mine(ctx, a.merchantId, a.id);
    const code = parseQr(a.qr);
    const h = code ? await holderByCode(ctx, code) : null;
    if (!h) throw fail(400, "This QR/card is not linked to any customer", "UNKNOWN_QR");
    if (c.kind === "parking_lot") throw fail(400, "Use the Parking screen for this lot", "USE_PARKING");
    if (c.status !== "open") throw fail(400, "This collection is not open", "SESSION_CLOSED");
    const identity = { ...(await identityOf(ctx, h)), method: "qr" };
    const who = { clientId: h.user._id, dependentId: h.dependent?._id };
    if (c.kind === "attendance") {
      const last = await ctx.db.query("ttBusinessAttendance").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).order("desc").take(500);
      const duplicate = last.some((x) => x.clientId === who.clientId && x.dependentId === who.dependentId && x._creationTime > Date.now() - 600_000);
      if (!duplicate) {
        await ctx.db.insert("ttBusinessAttendance", { collectionId: c._id, ...who, operatorId: a.userId });
        if (h.dependent?.attendanceSms) {
          const time = new Date(Date.now() + 3 * 3600_000).toISOString().slice(11, 16);
          await ctx.db.insert("ttNotices", { userId: h.user._id, title: `${h.dependent.name} arrived at ${m.name}`, body: time });
          await queueWhatsApp(ctx, h.user.phone, `Jamii: ${h.dependent.name} arrived at ${m.name} at ${time}.`);
        }
      }
      return { kind: "attendance" as const, identity, attendance: { name: identity.name, duplicate, at: nowIso() } };
    }
    const order = priceOrder(c, a.order);
    if (extraOf(c).verifyBeforePrompt) {
      const id = await ctx.db.insert("ttBusinessPreviews", { collectionId: c._id, ...who, order: JSON.stringify(order), status: "open", operatorId: a.userId });
      return { kind: "preview" as const, identity, preview: { id, amount: kes(order.cents), quantity: order.quantity } };
    }
    return { kind: "charge" as const, identity, charge: { collectionId: c._id, ...who, amountCents: order.cents, quantity: order.quantity, lines: order.lines } };
  },
});

async function wrongPerson(ctx: MutationCtx, merchantId: Id<"ttMerchants">, operatorId: Id<"ttUsers">, clientId: Id<"ttUsers">) {
  const m = await ctx.db.get("ttMerchants", merchantId);
  const u = await ctx.db.get("ttUsers", clientId);
  await ctx.db.insert("ttAudit", { userId: operatorId, action: "scan.not_this_person", entity: "user", entityId: clientId, meta: JSON.stringify({ merchantId }) });
  if (!u) return;
  const text = `Someone used your QR/card at ${m?.name ?? "a business"} and staff said it was not you. Nothing is charged without your PIN. If your card is lost, block it in Settings.`;
  await ctx.db.insert("ttNotices", { userId: u._id, title: "Was this you?", body: text, link: "/settings" });
  await queueWhatsApp(ctx, u.phone, `Jamii: ${text}`);
}

export const answerPreview = internalMutation({
  args: { ...M, userId: v.id("ttUsers"), id: v.string(), previewId: v.string(), ok: v.boolean() },
  handler: async (ctx, a) => {
    const c = await mine(ctx, a.merchantId, a.id);
    const pid = ctx.db.normalizeId("ttBusinessPreviews", a.previewId);
    const p = pid ? await ctx.db.get("ttBusinessPreviews", pid) : null;
    if (!p || p.collectionId !== c._id) throw fail(404, "Scan not found", "NOT_FOUND");
    if (p.status !== "open") throw fail(400, "This scan was already handled", "ANSWERED");
    if (p._creationTime < Date.now() - 300_000) throw fail(400, "Scan expired, scan again", "EXPIRED");
    await ctx.db.patch("ttBusinessPreviews", p._id, { status: a.ok ? "confirmed" : "rejected" });
    if (!a.ok) {
      await wrongPerson(ctx, a.merchantId, a.userId, p.clientId);
      return null;
    }
    const order = JSON.parse(p.order) as Order;
    return { collectionId: c._id, clientId: p.clientId, dependentId: p.dependentId, amountCents: order.cents, quantity: order.quantity, lines: order.lines };
  },
});

async function minePayment(ctx: QueryCtx, merchantId: Id<"ttMerchants">, sessionId: string, id: string) {
  const c = await mine(ctx, merchantId, sessionId);
  const pid = ctx.db.normalizeId("ttPayments", id);
  const p = pid ? await ctx.db.get("ttPayments", pid) : null;
  if (!p || p.collectionId !== c._id) throw fail(404, "Payment not found", "NOT_FOUND");
  return { c, p };
}
export const notThisPerson = internalMutation({
  args: { ...M, userId: v.id("ttUsers"), id: v.string(), paymentId: v.string() },
  handler: async (ctx, a) => {
    const { p } = await minePayment(ctx, a.merchantId, a.id, a.paymentId);
    if (!p.disputedAt) {
      await ctx.db.patch("ttPayments", p._id, { disputedAt: nowIso() });
      await wrongPerson(ctx, a.merchantId, a.userId, p.clientId);
    }
    return { ok: true };
  },
});
export const onePayment = internalQuery({
  args: { ...M, id: v.string(), paymentId: v.string() },
  handler: async (ctx, a) => {
    const { c, p } = await minePayment(ctx, a.merchantId, a.id, a.paymentId);
    const m = await ctx.db.get("ttMerchants", a.merchantId);
    const [row] = await withNames(ctx, [p]);
    const tickets = await ctx.db.query("ttTickets").withIndex("by_paymentId", (q) => q.eq("paymentId", p._id)).take(100);
    return {
      paymentId: p._id, merchant: m?.name ?? "", location: m?.location ?? null, session: c.name, payment: row.view,
      tickets: tickets.map((t) => ({ ticket_no: t.ticketNo, label: t.label ?? null })), paidAt: p.completedAt ?? null, training: p.isTraining,
    };
  },
});
export const resendReceipt = internalMutation({
  args: { ...M, id: v.string(), paymentId: v.string() },
  handler: async (ctx, a) => {
    const { p } = await minePayment(ctx, a.merchantId, a.id, a.paymentId);
    if (p.status !== "SUCCESS") throw fail(404, "Paid payment not found", "NOT_FOUND");
    const m = await ctx.db.get("ttMerchants", a.merchantId);
    await queueWhatsApp(ctx, p.phone, `Jamii receipt: KES ${kes(p.paidCents ?? p.amountCents)} to ${m?.name ?? "business"}. Ref ${p.transactionCode ?? "-"}${p.ticketNo ? `. Ticket ${p.ticketNo}` : ""}`);
    return { ok: true };
  },
});

export const payments = internalQuery({
  args: { ...M, id: v.string(), status: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const c = await mine(ctx, a.merchantId, a.id);
    const rows = await paymentsOf(ctx, c._id, 3000);
    const show = rows.filter((p) => !p.supersededBy && (a.status === "failed" ? ["FAILED", "TIMEOUT"].includes(p.status) : a.status === "paid" ? p.status === "SUCCESS" : true)).slice(0, 300);
    let attendance: Array<{ created_at: string; name: string | null }> | undefined;
    if (c.kind === "attendance") {
      attendance = [];
      for (const x of await ctx.db.query("ttBusinessAttendance").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).order("desc").take(300))
        attendance.push({ created_at: iso(x), name: (x.dependentId ? await ctx.db.get("ttClientDependents", x.dependentId) : await ctx.db.get("ttUsers", x.clientId))?.name ?? null });
    }
    return { payments: (await withNames(ctx, show)).map((x) => x.view), attendance, summary: await summary(ctx, c, rows), serverTime: nowIso() };
  },
});

export const failedIds = internalQuery({
  args: { ...M, id: v.string() },
  handler: async (ctx, a) => {
    const c = await mine(ctx, a.merchantId, a.id);
    return (await paymentsOf(ctx, c._id, 3000)).filter((p) => ["FAILED", "TIMEOUT"].includes(p.status) && !p.supersededBy).slice(0, 100).map((p) => p._id);
  },
});

// ---------------- gate check ----------------
export const redeem = internalMutation({
  args: { ...M, userId: v.id("ttUsers"), id: v.string(), qr: v.optional(v.string()), ticketNo: v.optional(v.string()), markUsed: v.boolean(), direction: v.string(), gate: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const c = await mine(ctx, a.merchantId, a.id);
    const reentry = !!extraOf(c).allowReentry;
    const today = nairobiDay();
    const usable = (t: Doc<"ttTickets">) => !t.status && !t.inside && ((t.entriesUsed ?? 0) < t.entriesAllowed || (reentry && t.lastEntryDay === today));
    // a printed ticket's QR is the link .../t/<TICKET>
    const no = a.ticketNo ?? a.qr?.match(/\/t\/([A-Z0-9-]{3,30})(?:[?#]|$)/i)?.[1];
    let t: Doc<"ttTickets"> | undefined;
    let left = 0;
    if (no) {
      t = (await ctx.db.query("ttTickets").withIndex("by_ticketNo", (q) => q.eq("ticketNo", no.trim().toUpperCase())).take(20)).find((x) => x.collectionId === c._id);
      if (!t) return { valid: false, reason: "No ticket with that number for this collection" };
    } else {
      const code = parseQr(a.qr);
      const h = code ? await holderByCode(ctx, code) : null;
      if (!h) throw fail(400, "Unknown QR/card", "UNKNOWN_QR");
      const all = (await ctx.db.query("ttTickets").withIndex("by_holderId", (q) => q.eq("holderId", h.user._id)).order("desc").take(1000)).filter((x) => x.collectionId === c._id && x.dependentId === h.dependent?._id);
      if (!all.length) return { valid: false, reason: `${h.dependent?.name ?? h.user.name} has no valid ticket for this collection` };
      const fits = all.filter((x) => (a.direction === "out" ? x.inside : usable(x)));
      t = fits[0] ?? all[0];
      left = Math.max(0, fits.length - 1);
    }
    const holder = t.dependentId ? await ctx.db.get("ttClientDependents", t.dependentId) : await ctx.db.get("ttUsers", t.holderId);
    const ticket = {
      ticketNo: t.ticketNo, label: t.label ?? null, seat: t.seatLabel ?? null, holderName: holder?.name ?? null, redeemedAt: t.redeemedAt ?? null,
      entriesAllowed: t.entriesAllowed, entriesUsed: t.entriesUsed ?? 0, comp: !!t.comp,
    };
    const pay = await ctx.db.get("ttPayments", t.paymentId);
    if (t.status) return { valid: false, reason: `Ticket ${t.ticketNo} was ${t.status}`, ticket };
    if (pay?.refundStatus) return { valid: false, reason: `Ticket ${t.ticketNo} was refunded`, ticket };
    if (!a.markUsed) return { valid: true, ticket };
    const no2 = t.ticketNo;
    if (a.direction === "out") {
      if (!t.inside) return { valid: false, reason: "This ticket is not checked in", ticket };
      await ctx.db.patch("ttTickets", t._id, { inside: false });
    } else {
      if (t.inside) return { valid: false, reason: `Ticket ${no2} is already inside${t.gate ? ` (entered at ${t.gate})` : ""}`, ticket };
      const sameDay = t.lastEntryDay === today;
      if (sameDay && !reentry) return { valid: false, reason: `Ticket ${no2} already used today`, ticket };
      if (!sameDay && (t.entriesUsed ?? 0) >= t.entriesAllowed) return { valid: false, reason: `Ticket ${no2} has no entries left`, ticket };
      ticket.redeemedAt = t.redeemedAt ?? nowIso();
      await ctx.db.patch("ttTickets", t._id, {
        inside: true, gate: a.gate, entriesUsed: (t.entriesUsed ?? 0) + (sameDay ? 0 : 1), lastEntryDay: today, redeemedAt: ticket.redeemedAt, redeemedBy: t.redeemedBy ?? a.userId,
      });
    }
    await ctx.db.insert("ttBusinessGateEvents", { collectionId: c._id, ticketId: t._id, direction: a.direction, gate: a.gate, byId: a.userId, offline: false, at: nowIso(), day: today });
    return { valid: true, direction: a.direction, ticket, ticketsLeft: left, checkId: !!extraOf(c).ageRestricted };
  },
});

// ---------------- report ----------------
export const report = internalQuery({
  args: { ...M, id: v.string() },
  handler: async (ctx, a) => {
    const c = await mine(ctx, a.merchantId, a.id);
    const rows = await paymentsOf(ctx, c._id, 2000);
    const named = await withNames(ctx, rows);
    const latest = named.filter((x) => !x.p.supersededBy);
    const paid = latest.filter((x) => x.p.status === "SUCCESS");
    const sum = (key: string, parts: Array<[string, number, number]>) => {
      const acc = new Map<string, { count: number; cents: number }>();
      for (const [k, cents, n] of parts) { const o = acc.get(k) ?? { count: 0, cents: 0 }; acc.set(k, { count: o.count + n, cents: o.cents + cents }); }
      return [...acc].map(([k, o]) => ({ [key]: k, count: o.count, amount: kes(o.cents) }));
    };
    const lines = (p: Doc<"ttPayments">) => jsonOr<Array<{ label: string; amount: number; qty: number }>>(p.lines, []);
    return {
      session: sessionOut(c), summary: await summary(ctx, c, rows), generatedAt: nowIso(),
      failed: latest.filter((x) => ["FAILED", "TIMEOUT"].includes(x.p.status)).map((x) => x.view), paid: paid.map((x) => x.view),
      byOperator: sum("operator", paid.map((x) => [x.operator ?? (x.p.source === "scan" ? "Unknown" : `Customer (${x.p.source})`), x.p.paidCents ?? x.p.amountCents, 1])),
      byItem: sum("item", paid.flatMap((x) => lines(x.p).map((l): [string, number, number] => [l.label, toCents(l.amount) * l.qty, l.qty]))),
      tipsByStaff: sum("staff", paid.filter((x) => x.p.tipCents > 0).map((x) => [x.staff ?? "Team", x.p.tipCents, 1])),
      csv: named.map((x) => [
        iso(x.p), x.view.clientName, x.p.phone, lines(x.p).map((l) => `${l.qty}x ${l.label}`).join("; "), x.p.quantity, kes(x.p.tipCents), kes(x.p.amountCents), x.p.status, x.p.ticketNo,
        x.p.transactionCode, x.p.resultDesc, x.p.attempt, x.p.supersededBy ? "yes" : "", x.p.source, x.operator, x.staff,
      ].map((y) => (y === undefined || y === null ? "" : String(y)))),
    };
  },
});

export const closeExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = nowIso();
    const rows = await ctx.db.query("ttMerchants").withIndex("by_kind", (q) => q.eq("kind", "temporary")).order("desc").take(2000);
    for (const m of rows) {
      if (m.status !== "active" || !m.expiresAt || m.expiresAt > now) continue;
      await ctx.runMutation(internal.jamii.wallet.data.myCollection, { userId: m.ownerId, id: m._id, close: true });
    }
    return null;
  },
});