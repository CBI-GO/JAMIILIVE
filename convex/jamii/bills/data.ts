/** Open bills for staff (setup, floor, kitchen, cash-up, reports) and for guests. Rules from server/src/routes/bills.js. */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { ensureCustomer, holderByCode, parseQr } from "../core/customers";
import { systemCollection } from "../core/payments";
import { queueWhatsApp } from "../core/reawap";
import { fail, formatKes, jsonOr, kes, nairobiDay } from "../kit";
import { nowIso, normalizePhone, randomCode, randomToken } from "../lib";
import * as E from "./engine";

const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const ID = z.string().min(5).max(64);
const audit = (ctx: MutationCtx, userId: Id<"ttUsers">, action: string, entityId: string, meta?: object) => ctx.db.insert("ttAudit", { userId, action, entity: "bill", entityId, meta: meta ? JSON.stringify(meta) : undefined });
const nameOf = async (ctx: QueryCtx, id?: Id<"ttUsers">) => (id ? (await ctx.db.get("ttUsers", id))?.name ?? null : null);
export const phoneOf = (p: string) => { try { return normalizePhone(p); } catch { throw fail(400, "Enter a valid Kenyan phone number, e.g. 0712 345 678", "PHONE_INVALID"); } };

async function mine(ctx: QueryCtx, m: Doc<"ttMerchants">, id: string) {
  const bid = ctx.db.normalizeId("ttBillsBills", id);
  const b = bid ? await ctx.db.get("ttBillsBills", bid) : null;
  if (!b || b.merchantId !== m._id) throw fail(404, "Bill not found", "NOT_FOUND");
  return b;
}
const open = (b: E.Bill) => { if (b.status !== "open") throw fail(400, "This bill is closed", "BILL_CLOSED"); return b; };
const again = async (ctx: QueryCtx, id: Id<"ttBillsBills">) => { const b = await ctx.db.get("ttBillsBills", id); if (!b) throw fail(404, "Bill not found", "NOT_FOUND"); return E.view(ctx, b); };
async function item(ctx: QueryCtx, m: Doc<"ttMerchants">, id: string) {
  const iid = ctx.db.normalizeId("ttBillsItems", id);
  const i = iid ? await ctx.db.get("ttBillsItems", iid) : null;
  if (!i || i.merchantId !== m._id) throw fail(404, "Item not found", "NOT_FOUND");
  return i;
}
async function point(ctx: QueryCtx, m: Doc<"ttMerchants">, id: string) {
  const pid = ctx.db.normalizeId("ttBillsPoints", id);
  const p = pid ? await ctx.db.get("ttBillsPoints", pid) : null;
  if (!p || p.merchantId !== m._id) throw fail(404, "Table not found", "NOT_FOUND");
  return p;
}
const member = (ctx: QueryCtx, r: Ask) => ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", r.m._id).eq("userId", r.userId)).first();
const points = (ctx: QueryCtx, m: Id<"ttMerchants">) => ctx.db.query("ttBillsPoints").withIndex("by_merchantId_and_name", (q) => q.eq("merchantId", m)).take(500);
const byArea = (a: Doc<"ttBillsPoints">, b: Doc<"ttBillsPoints">) => (a.area ?? "").localeCompare(b.area ?? "") || a.name.localeCompare(b.name, "en", { numeric: true });
const stationOut = (s: Doc<"ttBillsStations">) => ({ id: s._id, name: s.name, color: s.color, pay_first: s.payFirst, active: s.active, sort: s.sort });
const catalogOut = (c: Doc<"ttBillsCatalog">, st: Map<string, Doc<"ttBillsStations">>) => ({
  id: c._id, name: c.name, category: c.category, price: kes(c.cents), station_id: c.stationId ?? null, station: c.stationId ? st.get(c.stationId)?.name ?? null : null, pay_first: !!(c.stationId && st.get(c.stationId)?.payFirst),
  description: c.description ?? null, photo: c.photo ?? null, available: c.available, guest_can_order: c.guestCanOrder, prep_minutes: c.prepMinutes ?? null, vat_rate: c.vatRate, erp_product_id: null,
});
const stationMap = async (ctx: QueryCtx, m: Id<"ttMerchants">) => new Map<string, Doc<"ttBillsStations">>((await E.stationsOf(ctx, m)).map((s) => [s._id, s]));
const RANK: Record<string, number> = { emergency: 0, urgent: 1 };
const billLink = (url: string, b: E.Bill) => `${url}/bill/${b.code}?k=${b.token}`;
const paysOf = (ctx: QueryCtx, m: Id<"ttMerchants">, from: string, to: string) => ctx.db.query("ttBillsPays").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", m).gte("day", from).lte("day", to)).take(6000);
const DIGITAL = ["scan", "phone", "table_qr"];
const avgSeconds = (ps: Doc<"ttBillsPays">[]) => {
  const d = ps.filter((p) => DIGITAL.includes(p.method) && p.paidAt).map((p) => (Date.parse(p.paidAt ?? "") - p._creationTime) / 1000);
  return d.length ? Math.round(d.reduce((a, b) => a + b, 0) / d.length) : 0;
};

/** One row per staff member for a day. */
async function dayTotals(ctx: QueryCtx, m: Id<"ttMerchants">, day: string, only?: Id<"ttUsers">) {
  const acc = new Map<string, { user_id: string | null; bills: Set<string>; cash: number; card: number; jamii: number; insurance: number; tips: number; refunds: number }>();
  for (const p of (await paysOf(ctx, m, day, day)).filter((x) => ["paid", "refunded"].includes(x.status))) {
    const who = p.createdBy ?? (await ctx.db.get("ttBillsBills", p.billId))?.waiterId;
    if (only && who !== only) continue;
    const t = acc.get(who ?? "") ?? { user_id: who ?? null, bills: new Set(), cash: 0, card: 0, jamii: 0, insurance: 0, tips: 0, refunds: 0 };
    acc.set(who ?? "", t);
    t.bills.add(p.billId);
    t[DIGITAL.includes(p.method) ? "jamii" : (p.method as "cash" | "card" | "insurance")] += p.cents - p.refundedCents;
    t.tips += p.tipCents; t.refunds += p.refundedCents;
  }
  const out = [];
  for (const t of acc.values()) out.push({ ...t, name: (await nameOf(ctx, (t.user_id as Id<"ttUsers"> | null) ?? undefined)) ?? "—" });
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
const cashupOut = async (ctx: QueryCtx, c: Doc<"ttBillsCashups">) => ({
  id: c._id, user_id: c.userId, name: await nameOf(ctx, c.userId), day: c.day, cash_expected: kes(c.expectedCents), cash_counted: kes(c.countedCents), difference: kes(c.countedCents - c.expectedCents), card: kes(c.cardCents),
  jamii: kes(c.jamiiCents), tips: kes(c.tipCents), note: c.note ?? null, checked_at: c.checkedAt ?? null, checked_by_name: await nameOf(ctx, c.checkedBy),
});

// ---------------- guests ----------------
async function table(ctx: QueryCtx, qr: string) {
  const p = await ctx.db.query("ttBillsPoints").withIndex("by_qrCode", (q) => q.eq("qrCode", qr.toUpperCase())).first();
  const m = p ? await ctx.db.get("ttMerchants", p.merchantId) : null;
  if (!p?.active || m?.status !== "active") throw fail(404, "This table QR is not active", "NOT_FOUND");
  return { p, m };
}
const shopOut = (m: Doc<"ttMerchants">) => ({ name: m.name, branding: jsonOr<object>(m.branding, {}), verified: m.verified, kind: m.kind });
/** A bill opened by its private link. ?p=&pk= narrows it to one person's slip. */
async function byLink(ctx: QueryCtx, code: string, q: { k?: string; p?: string; pk?: string }) {
  const b = await ctx.db.query("ttBillsBills").withIndex("by_code", (x) => x.eq("code", code.toUpperCase())).first();
  const m = b ? await ctx.db.get("ttMerchants", b.merchantId) : null;
  if (!b || !m || !q.k || q.k !== b.token) throw fail(404, "Link not valid", "NOT_FOUND");
  const pid = q.p ? ctx.db.normalizeId("ttBillsPeople", q.p) : null;
  const person = pid ? await ctx.db.get("ttBillsPeople", pid) : null;
  if (q.p && (!person || person.billId !== b._id || person.token !== q.pk)) throw fail(404, "Link not valid", "NOT_FOUND");
  return { b, m, person };
}
const LINK = z.object({ k: z.string().max(40).optional(), p: z.string().max(64).optional(), pk: z.string().max(40).optional() });
async function slipOf(ctx: QueryCtx, b: E.Bill, person: Doc<"ttBillsPeople">) {
  const l = await E.load(ctx, b);
  const st = await stationMap(ctx, b.merchantId);
  const its = l.live.filter((i) => i.personId === person._id);
  const total = l.withService(its.reduce((t, i) => t + E.lineCents(i), 0));
  const owed = l.perPerson.find((x) => x.id === person._id)?.cents ?? 0;
  const pending = l.pays.filter((p) => p.status === "pending" && p.personId === person._id).reduce((t, p) => t + p.cents, 0);
  return {
    scope: { personId: person._id, label: person.label, total: kes(total), paid: kes(total - owed), pending: kes(pending), due: kes(Math.max(0, owed - pending)) },
    items: its.map((i) => ({ id: i._id, name: i.name, qty: i.qty, price: kes(i.cents), status: i.status, paid: i.paid, station: i.stationId ? st.get(i.stationId)?.name ?? null : null })),
  };
}
function km(a: { lat: number; lng: number }, c: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const x = Math.sin(((c.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(c.lat * rad) * Math.sin(((c.lng - a.lng) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

export const handlers: Handlers = {
  // ---------------- floor ----------------
  "GET /bills/live": read("staff", async (ctx, r) => {
    const { since } = r.query(z.object({ since: z.coerce.number().optional() }));
    if (!since) return { poll: true, since: Date.now(), events: [] };
    const rows = await ctx.db.query("ttBillsEvents").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id).gt("_creationTime", since)).take(100);
    return { poll: true, since: rows.length ? rows[rows.length - 1]._creationTime : since, events: rows.map((e) => ({ kind: e.kind, billId: e.billId ?? null, stationId: null, ready: e.ready })) };
  }),
  "GET /bills": read("staff", async (ctx, r) => {
    const bills = await ctx.db.query("ttBillsBills").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", r.m._id).eq("status", "open")).take(250);
    const at = new Map<string, object>(), loose = [];
    for (const b of bills) {
      const l = await E.load(ctx, b);
      const n = (s: string) => l.items.filter((i) => i.status === s).length;
      const row = {
        code: b.code, guests: b.guests, opened_at: E.iso(b), call_waiter_at: b.callWaiterAt ?? null, waiter: await nameOf(ctx, b.waiterId), subtotal: kes(l.subtotal), paid: kes(l.paid), ready: n("ready"), unsent: n("new"), awaiting: n("awaiting_payment"),
      };
      if (b.pointId) at.set(b.pointId, { bill_id: b._id, ...row });
      else loose.push({ id: b._id, kind: b.kind, title: b.title ?? null, phone: b.phone ?? null, queue_no: b.queueNo ?? null, priority: b.priority ?? "normal", ...row });
    }
    loose.sort((a, b) => (RANK[a.priority] ?? 2) - (RANK[b.priority] ?? 2) || a.opened_at.localeCompare(b.opened_at));
    const today = (await paysOf(ctx, r.m._id, nairobiDay(), nairobiDay())).filter((p) => p.status === "paid");
    const mm = r.viewOnly ? null : await member(ctx, r);
    return {
      settings: E.settingsOf(r.m), kind: r.m.kind, bills: loose, canTakeCash: r.manager || !!mm?.billCash, branches: [], stations: (await E.stationsOf(ctx, r.m._id)).filter((s) => s.active).map(stationOut),
      points: (await points(ctx, r.m._id)).filter((p) => p.active).sort(byArea).map((p) => ({ id: p._id, name: p.name, area: p.area ?? null, seats: p.seats, qr_code: p.qrCode, branch_id: null, branch: null, bill_id: null, subtotal: 0, paid: 0, ready: 0, unsent: 0, ...at.get(p._id) })),
      today: { bills: new Set(today.map((p) => p.billId)).size, taken: kes(today.reduce((t, p) => t + p.cents, 0)), avg_pay_seconds: avgSeconds(today) },
    };
  }),
  "GET /bills/catalog": read("staff", async (ctx, r) => { const st = await stationMap(ctx, r.m._id); return { items: (await E.catalogOf(ctx, r.m._id)).map((c) => catalogOut(c, st)) }; }),

  // ---------------- one bill ----------------
  "POST /bills/bills": write("staff", async (ctx, r) => {
    const b = r.body(z.object({
      pointId: ID.optional(), kind: z.enum(["table", "takeaway", "room", "visit", "job"]).default("table"), title: z.string().max(80).optional(), guests: z.number().int().min(1).max(60).optional(), phone: z.string().max(20).optional(),
      qr: z.string().max(300).optional(), people: z.array(z.string().trim().min(1).max(40)).max(30).optional(), smsLink: z.boolean().default(false), priority: z.enum(["emergency", "urgent", "normal"]).optional(),
    }));
    const p = b.pointId ? await point(ctx, r.m, b.pointId) : null;
    let phone = b.phone ? phoneOf(b.phone) : undefined, title = b.title, clientId: Id<"ttUsers"> | undefined;
    if (b.qr) {
      const code = parseQr(b.qr);
      const h = code ? await holderByCode(ctx, code) : null;
      if (!h) throw fail(400, "This QR/card is not linked to any customer", "UNKNOWN_QR");
      clientId = h.user._id; phone ??= h.user.phone; title ||= h.dependent?.name ?? h.user.name;
    }
    const people = b.people?.length ? b.people : b.kind === "visit" && title ? [title] : (b.guests ?? 1) > 1 ? Array.from({ length: b.guests ?? 1 }, (_, i) => `Seat ${i + 1}`) : [];
    const out = await E.openBill(ctx, r.m, { pointId: p?._id, kind: b.kind, title, guests: b.guests, phone, clientId, userId: r.userId, people, priority: b.priority });
    await E.publish(ctx, r.m._id, "bill", out.bill._id);
    const link = billLink(r.appUrl, out.bill);
    if (!out.existing && b.smsLink && phone) await queueWhatsApp(ctx, phone, `${r.m.name}: see your charges and pay from your phone, no queue: ${link}`);
    const json = { ...(await E.view(ctx, out.bill)), existing: out.existing, link };
    return out.existing ? json : created(json);
  }),
  "GET /bills/bills/:id": read("staff", async (ctx, r) => E.view(ctx, await mine(ctx, r.m, r.params.id))),
  "GET /bills/bills/:id/link": read("staff", async (ctx, r) => ({ link: billLink(r.appUrl, await mine(ctx, r.m, r.params.id)) })),
  "GET /bills/bills/:id/slips": read("staff", async (ctx, r) => {
    const b = await mine(ctx, r.m, r.params.id);
    const l = await E.load(ctx, b);
    const s = E.settingsOf(r.m);
    const slip = (label: string, its: typeof l.live, due: number, link: string, personId: string | null = null) => ({
      personId, label, link, due: kes(due), total: kes(l.withService(its.reduce((t, i) => t + E.lineCents(i), 0))), items: its.map((i) => ({ name: i.name, qty: i.qty, amount: kes(E.lineCents(i)), paid: i.paid })),
    });
    const full = billLink(r.appUrl, b);
    return {
      shop: { name: r.m.name, location: r.m.location ?? null, kraPin: r.m.kraPin ?? null },
      bill: {
        code: b.code, title: (b.pointId ? (await ctx.db.get("ttBillsPoints", b.pointId))?.name : null) ?? b.title ?? null, waiter: await nameOf(ctx, b.waiterId), opened_at: E.iso(b), servicePercent: b.servicePercent, queueNo: b.queueNo ?? null,
        vatPercent: s.vatPercent, levyPercent: s.levyPercent, etimsNo: null,
      },
      whole: slip("Whole bill", l.live, l.due, full),
      people: l.people.map((p) => slip(p.label, l.live.filter((i) => i.personId === p._id), l.perPerson.find((x) => x.id === p._id)?.cents ?? 0, `${full}&p=${p._id}&pk=${p.token}`, p._id)),
      shared: l.shared.cents > 0 ? { amount: kes(l.shared.cents), items: l.live.filter((i) => !i.personId && !i.paid).map((i) => i.name) } : null,
    };
  }),
  "POST /bills/bills/:id/slip": write("staff", async (ctx, r) => {
    const q = r.body(z.object({ itemIds: z.array(ID).min(1).max(100), label: z.string().trim().max(40).optional() }));
    const b = open(await mine(ctx, r.m, r.params.id));
    const l = await E.load(ctx, b);
    const its = l.live.filter((i) => q.itemIds.includes(i._id) && !i.paid);
    if (!its.length) throw fail(400, "Choose unpaid items", "VALIDATION");
    const p = { label: q.label || `Order ${l.people.length + 1}`, token: randomToken(15) };
    const id = await ctx.db.insert("ttBillsPeople", { billId: b._id, sort: l.people.length, ...p });
    for (const i of its) await ctx.db.patch("ttBillsItems", i._id, { personId: id });
    return created({ person: { id, label: p.label }, link: `${billLink(r.appUrl, b)}&p=${id}&pk=${p.token}`, view: await again(ctx, b._id) });
  }),
  "POST /bills/bills/:id/separate": write("staff", async (ctx, r) => {
    const b = open(await mine(ctx, r.m, r.params.id));
    const l = await E.load(ctx, b);
    if (!l.people.length) throw fail(400, "Add the people first (Seat 1, Ann …) and put each item on its person", "VALIDATION");
    for (const i of l.live.filter((x) => !x.personId && !x.paid)) await E.shareItem(ctx, i, l.people.map((p) => p._id), r.userId);
    return again(ctx, b._id);
  }),
  "PATCH /bills/bills/:id": write("staff", async (ctx, r) => {
    const q = r.body(z.object({
      title: z.string().max(80).optional(), guests: z.number().int().min(1).max(60).optional(), note: z.string().max(300).nullable().optional(), pointId: ID.nullable().optional(), waiterId: ID.optional(), callSeen: z.boolean().optional(),
      phone: z.string().max(20).optional(), priority: z.enum(["emergency", "urgent", "normal"]).optional(),
    }));
    const b = await mine(ctx, r.m, r.params.id);
    const p = q.pointId ? await point(ctx, r.m, q.pointId) : null;
    const there = p ? await E.openAt(ctx, p._id) : null;
    if (there && there._id !== b._id) throw fail(400, "That table already has an open bill — merge instead", "TABLE_BUSY");
    const wid = q.waiterId ? ctx.db.normalizeId("ttUsers", q.waiterId) : null;
    if (q.waiterId && !(wid && (await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (x) => x.eq("merchantId", r.m._id).eq("userId", wid)).first()))) throw fail(400, "Not staff here", "NOT_FOUND");
    await ctx.db.patch("ttBillsBills", b._id, {
      title: q.title ?? b.title, guests: q.guests ?? b.guests, note: q.note === undefined ? b.note : (q.note ?? undefined), pointId: q.pointId === undefined ? b.pointId : p?._id, waiterId: wid ?? b.waiterId,
      callWaiterAt: q.callSeen ? undefined : b.callWaiterAt, phone: q.phone ? phoneOf(q.phone) : b.phone, priority: q.priority ?? b.priority,
    });
    await E.publish(ctx, r.m._id, "bill", b._id);
    return again(ctx, b._id);
  }),
  "POST /bills/bills/:id/merge": write("staff", async (ctx, r) => {
    const { fromBillId } = r.body(z.object({ fromBillId: ID }));
    const to = await mine(ctx, r.m, r.params.id), from = await mine(ctx, r.m, fromBillId);
    if (to.status !== "open" || from.status !== "open" || to._id === from._id) throw fail(400, "Both bills must be open", "BILL_CLOSED");
    const l = await E.load(ctx, from);
    const have = (await E.load(ctx, to)).people.length;
    for (const p of l.people) await ctx.db.patch("ttBillsPeople", p._id, { billId: to._id, sort: p.sort + have });
    for (const i of l.items) await ctx.db.patch("ttBillsItems", i._id, { billId: to._id });
    for (const p of l.pays) await ctx.db.patch("ttBillsPays", p._id, { billId: to._id });
    await ctx.db.patch("ttBillsBills", from._id, { status: "cancelled", closedAt: nowIso(), note: `Merged into ${to.code}` });
    await E.publish(ctx, r.m._id, "bill", to._id);
    return again(ctx, to._id);
  }),
  "POST /bills/bills/:id/close": write("staff", async (ctx, r) => {
    const { reason } = r.body(z.object({ reason: z.string().trim().max(200).nullable().optional() }));
    const b = open(await mine(ctx, r.m, r.params.id));
    const l = await E.load(ctx, b);
    if (l.left > 0) {
      if (!r.manager) throw fail(400, `${formatKes(l.left)} is still unpaid. A manager can close it with a reason.`, "UNPAID");
      if (!reason) throw fail(400, "Give a reason for closing an unpaid bill", "VALIDATION");
      await audit(ctx, r.userId, "bill.close_unpaid", b._id, { due: formatKes(l.left), reason });
    }
    for (const i of l.items.filter((x) => ["ready", "sent", "preparing"].includes(x.status))) await ctx.db.patch("ttBillsItems", i._id, { status: "done", doneAt: nowIso() });
    await E.closeBill(ctx, b, reason || undefined);
    await E.publish(ctx, r.m._id, "bill", b._id);
    return { ok: true };
  }),
  "POST /bills/bills/:id/people": write("staff", async (ctx, r) => {
    const { label } = r.body(z.object({ label: z.string().trim().min(1).max(40) }));
    const b = open(await mine(ctx, r.m, r.params.id));
    await ctx.db.insert("ttBillsPeople", { billId: b._id, label, sort: (await E.load(ctx, b)).people.length, token: randomToken(15) });
    return created(await again(ctx, b._id));
  }),
  "PATCH /bills/people/:id": write("staff", async (ctx, r) => {
    const { label } = r.body(z.object({ label: z.string().trim().min(1).max(40) }));
    const pid = ctx.db.normalizeId("ttBillsPeople", r.params.id);
    const p = pid ? await ctx.db.get("ttBillsPeople", pid) : null;
    if (!p) throw fail(404, "Not found", "NOT_FOUND");
    const b = await mine(ctx, r.m, p.billId);
    await ctx.db.patch("ttBillsPeople", p._id, { label });
    return again(ctx, b._id);
  }),
  "POST /bills/bills/:id/items": write("staff", async (ctx, r) => {
    const q = r.body(z.object({ send: z.boolean().default(true), items: z.array(z.object({
      catalogId: ID.optional(), name: z.string().max(80).optional(), price: z.number().min(0).max(1000000).optional(), stationId: ID.optional(), qty: z.number().positive().max(100).default(1), notes: z.string().max(200).optional(), personId: ID.nullable().optional(),
    })).min(1).max(60) }));
    const b = open(await mine(ctx, r.m, r.params.id));
    const added = await E.addItems(ctx, r.m, b, q.items, { userId: r.userId });
    if (q.send) await E.sendItems(ctx, b._id, added);
    await E.publish(ctx, r.m._id, "item", b._id);
    return created(await again(ctx, b._id));
  }),
  "POST /bills/bills/:id/send": write("staff", async (ctx, r) => {
    const b = open(await mine(ctx, r.m, r.params.id));
    await E.sendItems(ctx, b._id);
    await E.publish(ctx, r.m._id, "item", b._id);
    return again(ctx, b._id);
  }),
  "PATCH /bills/items/:id": write("staff", async (ctx, r) => {
    const q = r.body(z.object({ personId: ID.nullable().optional(), qty: z.number().positive().max(100).optional(), notes: z.string().max(200).nullable().optional(), status: z.enum(["preparing", "ready", "done"]).optional(), voidReason: z.string().trim().min(1).max(120).optional() }));
    const i = await item(ctx, r.m, r.params.id);
    if (i.status === "void") throw fail(400, "This item was removed", "VOID");
    // an item whose payment is on its way must not change price or disappear under the customer
    const asked = (await ctx.db.query("ttBillsPays").withIndex("by_billId", (x) => x.eq("billId", i.billId)).take(300)).some((p) => p.status === "pending" && p.itemIds.includes(i._id));
    if (q.voidReason) {
      if (i.paid) throw fail(400, "This item is paid — refund it instead", "PAID");
      if (asked) throw fail(400, "A payment for this item is in progress. Cancel it first.", "PAY_PENDING");
      if (i.status !== "new" && !r.manager) throw fail(400, "Only a manager can remove an item that was already sent", "FORBIDDEN");
      await ctx.db.patch("ttBillsItems", i._id, { status: "void", voidReason: q.voidReason });
      await audit(ctx, r.userId, "bill.item_void", i._id, { reason: q.voidReason, name: i.name });
    } else {
      if ((q.qty !== undefined || q.personId !== undefined) && (i.paid || asked)) throw fail(400, i.paid ? "This item is already paid" : "A payment for this item is in progress. Cancel it first.", "PAID");
      if (q.status && i.status === "awaiting_payment") throw fail(400, "Waiting for payment first", "PAY_FIRST");
      const pid = q.personId ? ctx.db.normalizeId("ttBillsPeople", q.personId) : null;
      if (q.personId && (!pid || (await ctx.db.get("ttBillsPeople", pid))?.billId !== i.billId)) throw fail(400, "Unknown person on this bill", "NOT_FOUND");
      const stamp = q.status === "preparing" ? { startedAt: nowIso() } : q.status === "ready" ? { readyAt: nowIso() } : q.status === "done" ? { doneAt: nowIso() } : {};
      await ctx.db.patch("ttBillsItems", i._id, { personId: q.personId === undefined ? i.personId : (pid ?? undefined), qty: q.qty ?? i.qty, notes: q.notes === undefined ? i.notes : (q.notes ?? undefined), status: q.status ?? i.status, ...stamp });
      const b = q.status === "ready" ? await ctx.db.get("ttBillsBills", i.billId) : null;
      if (b?.waiterId) await ctx.db.insert("ttNotices", { userId: b.waiterId, title: `Ready: ${i.name}`, body: (b.pointId ? (await ctx.db.get("ttBillsPoints", b.pointId))?.name : b.title) ?? b.code, link: `/serve/b/${b._id}` });
    }
    await E.publish(ctx, r.m._id, "item", i.billId, q.status === "ready");
    return again(ctx, i.billId);
  }),
  "POST /bills/items/:id/split": write("staff", async (ctx, r) => {
    const { personIds } = r.body(z.object({ personIds: z.array(ID).min(2).max(20) }));
    const i = await item(ctx, r.m, r.params.id);
    if (i.paid || i.status === "void") throw fail(400, "This item can't be shared", "PAID");
    const b = open(await mine(ctx, r.m, i.billId));
    const l = await E.load(ctx, b);
    const people = [...new Set(personIds)].map((x) => l.people.find((p) => p._id === x)?._id);
    if (people.length < 2 || people.some((p) => !p)) throw fail(400, "Unknown person on this bill", "NOT_FOUND");
    await E.shareItem(ctx, i, people.filter((p) => p !== undefined), r.userId);
    return again(ctx, i.billId);
  }),
  "GET /bills/bills/:id/pays/:payId": read("staff", async (ctx, r) => {
    const p = await payOf(ctx, (await mine(ctx, r.m, r.params.id))._id, r.params.payId);
    const pm = p.paymentId ? await ctx.db.get("ttPayments", p.paymentId) : null;
    return { status: p.status, amount: kes(p.cents), payer_name: p.payerName ?? null, payment_status: pm?.status ?? null, result_desc: pm?.resultDesc ?? null };
  }),
  "POST /bills/bills/:id/pays/:payId/cancel": write("staff", async (ctx, r) => {
    const b = await mine(ctx, r.m, r.params.id);
    const p = await payOf(ctx, b._id, r.params.payId);
    if (p.status !== "pending") throw fail(400, "This payment is no longer waiting", "NOT_WAITING");
    await E.markFailed(ctx, p); // if the customer still enters their PIN, the money is recorded on this bill
    return again(ctx, b._id);
  }),

  // ---------------- kitchen / department ----------------
  "GET /bills/stations/:id/queue": read("staff", async (ctx, r) => {
    const sid = ctx.db.normalizeId("ttBillsStations", r.params.id);
    const s = sid ? await ctx.db.get("ttBillsStations", sid) : null;
    if (!s || s.merchantId !== r.m._id) throw fail(404, "Not found", "NOT_FOUND");
    const rows: Doc<"ttBillsItems">[] = [];
    for (const st of ["sent", "preparing", "awaiting_payment", "ready"]) rows.push(...(await ctx.db.query("ttBillsItems").withIndex("by_stationId_and_status", (q) => q.eq("stationId", s._id).eq("status", st)).order("desc").take(150)));
    const recent = new Date(Date.now() - 30 * 60_000).toISOString();
    const bills = new Map<string, { b: E.Bill | null; point: string | null; waiter: string | null }>();
    const items = [];
    for (const i of rows) {
      if (i.status === "ready" && (i.readyAt ?? "") < recent) continue;
      if (!bills.has(i.billId)) {
        const b = await ctx.db.get("ttBillsBills", i.billId);
        bills.set(i.billId, { b, point: b?.pointId ? (await ctx.db.get("ttBillsPoints", b.pointId))?.name ?? null : null, waiter: await nameOf(ctx, b?.waiterId) });
      }
      const x = bills.get(i.billId);
      if (x?.b?.status !== "open") continue;
      items.push({
        id: i._id, name: i.name, qty: i.qty, notes: i.notes ?? null, status: i.status, paid: i.paid, sent_at: i.sentAt ?? null, started_at: i.startedAt ?? null, ready_at: i.readyAt ?? null, created_at: E.iso(i), round: i.round, ordered_by: i.orderedBy,
        bill_id: i.billId, code: x.b.code, kind: x.b.kind, title: x.b.title ?? null, priority: x.b.priority ?? "normal", queue_no: x.b.queueNo ?? null, point_name: x.point, person: i.personId ? (await ctx.db.get("ttBillsPeople", i.personId))?.label ?? null : null, waiter: x.waiter,
      });
    }
    items.sort((a, b) => (RANK[a.priority] ?? 2) - (RANK[b.priority] ?? 2) || (a.sent_at ?? a.created_at).localeCompare(b.sent_at ?? b.created_at));
    return { station: stationOut(s), items };
  }),

  // ---------------- end of day ----------------
  "GET /bills/eod": read("staff", async (ctx, r) => {
    const { date } = r.query(z.object({ date: DAY.default(nairobiDay()) }));
    const all = r.manager || r.viewOnly;
    const cash = (await ctx.db.query("ttBillsCashups").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", r.m._id).eq("day", date)).take(200)).filter((c) => all || c.userId === r.userId);
    const voids = (await ctx.db.query("ttBillsItems").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", r.m._id).eq("day", date)).take(8000)).filter((i) => i.status === "void");
    const openBills = await ctx.db.query("ttBillsBills").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", r.m._id).eq("status", "open")).take(1000);
    const staff = (await dayTotals(ctx, r.m._id, date, all ? undefined : r.userId)).map((t) => ({ ...t, bills: t.bills.size, cash: kes(t.cash), card: kes(t.card), jamii: kes(t.jamii), insurance: kes(t.insurance), tips: kes(t.tips), refunds: kes(t.refunds) }));
    const cashups = []; for (const c of cash) cashups.push(await cashupOut(ctx, c));
    return { date, staff, cashups, openBills: openBills.length, voids: { n: voids.length, value: kes(voids.reduce((t, i) => t + E.lineCents(i), 0)) }, all };
  }),
  "POST /bills/cashup": write("staff", async (ctx, r) => {
    const q = r.body(z.object({ cashCounted: z.number().min(0).max(100_000_000), note: z.string().max(200).optional(), date: DAY.optional() }));
    const day = q.date ?? nairobiDay();
    const t = (await dayTotals(ctx, r.m._id, day, r.userId))[0];
    const row = { expectedCents: t?.cash ?? 0, countedCents: Math.round(q.cashCounted * 100), cardCents: t?.card ?? 0, jamiiCents: t?.jamii ?? 0, tipCents: t?.tips ?? 0, note: q.note, checkedBy: undefined, checkedAt: undefined };
    const old = (await ctx.db.query("ttBillsCashups").withIndex("by_merchantId_and_day", (x) => x.eq("merchantId", r.m._id).eq("day", day)).take(200)).find((c) => c.userId === r.userId);
    if (old) await ctx.db.patch("ttBillsCashups", old._id, row);
    const id = old?._id ?? (await ctx.db.insert("ttBillsCashups", { merchantId: r.m._id, userId: r.userId, day, ...row }));
    const c = await ctx.db.get("ttBillsCashups", id);
    return { cashup: c && (await cashupOut(ctx, c)) };
  }),
  "POST /bills/cashups/:id/check": write("manage", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttBillsCashups", r.params.id);
    const c = id ? await ctx.db.get("ttBillsCashups", id) : null;
    if (!c || c.merchantId !== r.m._id) throw fail(404, "Not found", "NOT_FOUND");
    if (c.userId === r.userId && r.role !== "owner") throw fail(400, "Someone else must check your cash-up", "FORBIDDEN");
    await ctx.db.patch("ttBillsCashups", c._id, { checkedBy: r.userId, checkedAt: nowIso() });
    return { ok: true };
  }),

  // ---------------- setup ----------------
  "GET /bills/setup": read("staff", async (ctx, r) => {
    const st = await stationMap(ctx, r.m._id);
    const staff = [];
    for (const mm of await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", r.m._id)).take(300)) {
      const u = await ctx.db.get("ttUsers", mm.userId);
      staff.push({ id: mm.userId, name: u?.name ?? "", phone: u?.phone ?? null, role: mm.role, station_ids: mm.stationIds ?? [], bill_cash: !!mm.billCash });
    }
    return {
      settings: E.settingsOf(r.m), kind: r.m.kind, points: (await points(ctx, r.m._id)).sort(byArea).map((p) => ({ id: p._id, name: p.name, area: p.area ?? null, seats: p.seats, qr_code: p.qrCode, active: p.active, branch_id: null })),
      stations: [...st.values()].map(stationOut), catalog: (await E.catalogOf(ctx, r.m._id)).map((c) => catalogOut(c, st)), branches: [], erpProducts: [], staff: staff.sort((a, b) => a.name.localeCompare(b.name)),
    };
  }),
  "PUT /bills/setup/settings": write("manage", async (ctx, r) => {
    const b = r.body(z.object({
      guestOrdering: z.boolean().optional(), guestOrdersNeedWaiter: z.boolean().optional(), servicePercent: z.number().min(0).max(20).optional(), vatPercent: z.number().min(0).max(16).optional(), levyPercent: z.number().min(0).max(5).optional(),
      seatedOnly: z.boolean().optional(), tipsOn: z.boolean().optional(), retentionDays: z.number().int().min(30).max(3650).optional(), labels: z.record(z.string().max(30)).optional(),
    }));
    await ctx.db.patch("ttMerchants", r.m._id, { billSettings: JSON.stringify({ ...jsonOr<object>(r.m.billSettings, {}), ...b }) });
    return { ok: true };
  }),
  "POST /bills/setup/points": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ names: z.array(z.string().trim().min(1).max(30)).min(1).max(200), area: z.string().max(40).optional(), seats: z.number().int().min(1).max(60).default(4) }));
    const have = new Set((await points(ctx, r.m._id)).map((p) => p.name));
    if (have.size + b.names.length > 500) throw fail(400, "Up to 500 tables or rooms", "LIMIT");
    let added = 0;
    for (const name of new Set(b.names)) {
      if (have.has(name)) continue;
      await ctx.db.insert("ttBillsPoints", { merchantId: r.m._id, name, area: b.area || undefined, seats: b.seats, qrCode: "T" + randomCode(11), active: true });
      added++;
    }
    return created({ added });
  }),
  "PATCH /bills/setup/points/:id": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ name: z.string().trim().min(1).max(30).optional(), area: z.string().max(40).nullable().optional(), seats: z.number().int().min(1).max(60).optional(), active: z.boolean().optional(), newQr: z.boolean().optional() }));
    const p = await point(ctx, r.m, r.params.id);
    await ctx.db.patch("ttBillsPoints", p._id, { name: b.name ?? p.name, area: b.area === undefined ? p.area : (b.area ?? undefined), seats: b.seats ?? p.seats, active: b.active ?? p.active, qrCode: b.newQr ? "T" + randomCode(11) : p.qrCode });
    return { ok: true };
  }),
  "POST /bills/setup/stations": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ id: ID.optional(), name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#F26A12"), payFirst: z.boolean().default(false), active: z.boolean().default(true) }));
    const all = await E.stationsOf(ctx, r.m._id);
    const { id, ...row } = b;
    const old = all.find((s) => (id ? s._id === id : s.name === b.name));
    if (id && !old) throw fail(404, "Not found", "NOT_FOUND");
    if (old) await ctx.db.patch("ttBillsStations", old._id, row);
    else await ctx.db.insert("ttBillsStations", { merchantId: r.m._id, sort: all.length, ...row });
    return { ok: true };
  }),
  "POST /bills/setup/catalog": write("manage", async (ctx, r) => {
    const b = r.body(z.object({
      id: ID.optional(), name: z.string().trim().min(1).max(80), category: z.string().trim().min(1).max(40), price: z.number().min(0).max(1000000), stationId: ID.nullable().optional(), description: z.string().max(200).nullable().optional(),
      photo: z.string().max(400000).nullable().optional(), available: z.boolean().default(true), guestCanOrder: z.boolean().default(true), prepMinutes: z.number().int().min(0).max(240).nullable().optional(), vatRate: z.union([z.literal(0), z.literal(8), z.literal(16)]).default(16),
      erpProductId: z.string().nullable().optional(),
    }));
    const all = await E.catalogOf(ctx, r.m._id);
    const stationId = b.stationId ? (await E.stationsOf(ctx, r.m._id)).find((s) => s._id === b.stationId)?._id : undefined;
    if (b.stationId && !stationId) throw fail(400, "Unknown department", "NOT_FOUND");
    const old = b.id ? all.find((c) => c._id === b.id) : undefined;
    if (b.id && !old) throw fail(404, "Item not found", "NOT_FOUND");
    if (!old && all.length >= 1000) throw fail(400, "Up to 1,000 items", "LIMIT");
    const row = { name: b.name, category: b.category, cents: Math.round(b.price * 100), stationId, description: b.description ?? undefined, photo: b.photo ?? old?.photo, available: b.available, guestCanOrder: b.guestCanOrder, prepMinutes: b.prepMinutes ?? undefined, vatRate: b.vatRate };
    if (old) await ctx.db.patch("ttBillsCatalog", old._id, row);
    else await ctx.db.insert("ttBillsCatalog", { merchantId: r.m._id, sort: all.length, ...row });
    return { ok: true };
  }),
  "PATCH /bills/setup/catalog/:id/available": write("staff", async (ctx, r) => {
    const { available } = r.body(z.object({ available: z.boolean() }));
    const id = ctx.db.normalizeId("ttBillsCatalog", r.params.id);
    const c = id ? await ctx.db.get("ttBillsCatalog", id) : null;
    if (!c || c.merchantId !== r.m._id) throw fail(404, "Item not found", "NOT_FOUND");
    await ctx.db.patch("ttBillsCatalog", c._id, { available });
    return { ok: true };
  }),
  "PUT /bills/setup/staff/:userId": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ stationIds: z.array(ID).max(20).optional(), billCash: z.boolean().optional() }));
    const uid = ctx.db.normalizeId("ttUsers", r.params.userId);
    const mm = uid ? await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", r.m._id).eq("userId", uid)).first() : null;
    if (!mm) throw fail(404, "Not staff here", "NOT_FOUND");
    await ctx.db.patch("ttMerchantMembers", mm._id, { stationIds: b.stationIds ?? mm.stationIds, billCash: b.billCash ?? mm.billCash });
    if (b.billCash !== undefined) await audit(ctx, r.userId, "bill.cash_permission", mm.userId, { billCash: b.billCash });
    return { ok: true };
  }),
  "POST /bills/setup/preset": write("manage", async (ctx, r) => { await E.seedPreset(ctx, r.m); return { ok: true }; }),

  "GET /bills/report": read("staff", async (ctx, r) => {
    if (!r.manager && !r.viewOnly) throw fail(403, "Only owner/manager can do this", "FORBIDDEN");
    const { from, to } = r.query(z.object({ from: DAY.default(nairobiDay(Date.now() - 6 * 864e5)), to: DAY.default(nairobiDay()) }));
    const range = { m: r.m._id, from, to };
    const items = await ctx.db.query("ttBillsItems").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", range.m).gte("day", from).lte("day", to)).take(12000);
    const bills = new Map((await ctx.db.query("ttBillsBills").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", range.m).gte("day", from).lte("day", to)).take(5000)).map((b) => [b._id, b]));
    const pays = (await paysOf(ctx, r.m._id, from, to)).filter((p) => p.status === "paid");
    const st = await stationMap(ctx, r.m._id);
    const live = items.filter((i) => i.status !== "void");
    const group = <T, A>(rows: T[], key: (x: T) => string, zero: () => A, add: (a: A, x: T) => void) => { const g = new Map<string, A>(); for (const x of rows) { const k = key(x); const a = g.get(k) ?? zero(); add(a, x); g.set(k, a); } return [...g]; };
    const staff = [];
    for (const [id, a] of group(live, (i) => bills.get(i.billId)?.waiterId ?? "", () => ({ bills: new Set<string>(), c: 0 }), (a, i) => { a.bills.add(i.billId); a.c += E.lineCents(i); })) staff.push({ name: (await nameOf(ctx, (id || undefined) as Id<"ttUsers"> | undefined)) ?? "—", bills: a.bills.size, sales: kes(a.c) });
    return {
      totals: { bills: bills.size, taken: kes(pays.reduce((t, p) => t + p.cents - p.refundedCents, 0)), avg_pay_seconds: avgSeconds(pays) },
      items: group(live, (i) => i.name, () => ({ q: 0, c: 0 }), (a, i) => { a.q += i.qty; a.c += E.lineCents(i); }).map(([name, a]) => ({ name, qty: Math.round(a.q * 100) / 100, sales: kes(a.c) })).sort((a, b) => b.sales - a.sales).slice(0, 30),
      staff: staff.sort((a, b) => b.sales - a.sales),
      stations: group(live.filter((i) => i.stationId), (i) => st.get(i.stationId ?? "")?.name ?? "—", () => ({ n: 0, t: 0, k: 0 }), (a, i) => { a.n++; if (i.readyAt && i.sentAt) { a.k++; a.t += (Date.parse(i.readyAt) - Date.parse(i.sentAt)) / 60000; } })
        .map(([name, a]) => ({ name, items: a.n, avg_minutes: a.k ? Math.round((a.t / a.k) * 10) / 10 : 0 })),
      methods: group(pays, (p) => p.method, () => ({ n: 0, c: 0 }), (a, p) => { a.n++; a.c += p.cents; }).map(([method, a]) => ({ method, n: a.n, amount: kes(a.c) })).sort((a, b) => b.amount - a.amount),
      voids: items.filter((i) => i.status === "void").slice(-50).reverse().map((i) => ({ name: i.name, void_reason: i.voidReason ?? null, value: kes(E.lineCents(i)), code: bills.get(i.billId)?.code ?? null })),
    };
  }),

  // ---------------- guests at a table, patients with a visit link ----------------
  "GET /bills/public/t/:qr": read("public", async (ctx, r) => {
    const { me } = r.query(z.object({ me: z.string().max(40).optional() }));
    const { p, m } = await table(ctx, r.params.qr);
    const s = E.settingsOf(m);
    const b = await E.openAt(ctx, p._id);
    return {
      shop: shopOut(m), point: { name: p.name, area: p.area ?? null }, settings: { guestOrdering: s.guestOrdering, labels: s.labels, tipsOn: s.tipsOn, vatPercent: s.vatPercent, levyPercent: s.levyPercent, askLocation: m.lat !== undefined },
      catalog: s.guestOrdering ? (await E.catalogOf(ctx, m._id)).filter((c) => c.guestCanOrder).map((c) => ({ id: c._id, name: c.name, category: c.category, description: c.description ?? null, price: kes(c.cents), photo: c.photo ?? null, available: c.available, prep_minutes: c.prepMinutes ?? null })) : [],
      bill: b ? await E.guestView(ctx, b, me) : null,
    };
  }),
  "POST /bills/public/t/:qr/order": write("public", async (ctx, r) => {
    const q = r.body(z.object({
      name: z.string().trim().max(40).optional(), me: z.string().max(40).optional(), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(),
      items: z.array(z.object({ catalogId: ID, qty: z.number().int().min(1).max(20), notes: z.string().max(120).optional() })).min(1).max(30),
    }));
    const { p, m } = await table(ctx, r.params.qr);
    const s = E.settingsOf(m);
    if (!s.guestOrdering) throw fail(400, "Please order through the waiter", "STAFF_ONLY");
    // a photo of the table QR shared online must not let strangers order
    if (m.lat !== undefined && m.lng !== undefined && q.lat !== undefined && q.lng !== undefined && km({ lat: m.lat, lng: m.lng }, { lat: q.lat, lng: q.lng }) > 0.5)
      throw fail(400, `You seem to be away from ${m.name}. Order when you're at the table.`, "TOO_FAR");
    const seated = await E.openAt(ctx, p._id);
    const needsWaiter = s.guestOrdersNeedWaiter || (s.seatedOnly && !seated?.openedBy);
    const b = seated ?? (await E.openBill(ctx, m, { pointId: p._id, kind: "table", title: p.name })).bill;
    const l = await E.load(ctx, b);
    let person = q.me ? l.people.find((x) => x.token === q.me) : undefined;
    if (!person) {
      if (l.people.length >= 60) throw fail(400, "Please order through the waiter", "LIMIT");
      const id = await ctx.db.insert("ttBillsPeople", { billId: b._id, label: q.name || `Guest ${l.people.length + 1}`, sort: l.people.length, token: randomToken(15) });
      person = (await ctx.db.get("ttBillsPeople", id)) ?? undefined;
    } else if (q.name && q.name !== person.label) await ctx.db.patch("ttBillsPeople", person._id, { label: q.name });
    if (!person) throw fail(500, "Could not save the order", "SERVER_ERROR");
    const added = await E.addItems(ctx, m, b, q.items.map((i) => ({ ...i, personId: person._id })), { guest: true });
    const sum = [...l.live.filter((i) => i.personId === person._id && !i.paid), ...added].reduce((t, i) => t + E.lineCents(i), 0);
    if (sum > 3_000_000) throw fail(400, "Large orders go through the waiter", "LIMIT"); // KES 30,000; nothing is saved
    if (needsWaiter) await ctx.db.patch("ttBillsBills", b._id, { callWaiterAt: nowIso() });
    else await E.sendItems(ctx, b._id, added);
    await E.publish(ctx, m._id, "item", b._id);
    return created({ me: person.token, sentToKitchen: !needsWaiter, bill: await E.guestView(ctx, b, person.token) });
  }),
  "POST /bills/public/t/:qr/call": write("public", async (ctx, r) => {
    const { p, m } = await table(ctx, r.params.qr);
    const b = (await E.openAt(ctx, p._id)) ?? (await E.openBill(ctx, m, { pointId: p._id, kind: "table", title: p.name })).bill;
    if (b.callWaiterAt && b.callWaiterAt > new Date(Date.now() - 30_000).toISOString()) return { ok: true };
    await ctx.db.patch("ttBillsBills", b._id, { callWaiterAt: nowIso() });
    await E.publish(ctx, m._id, "bill", b._id);
    return { ok: true };
  }),
  "GET /bills/public/b/:code": read("public", async (ctx, r) => {
    const { b, m, person } = await byLink(ctx, r.params.code, r.query(LINK));
    const s = E.settingsOf(m);
    return { shop: shopOut(m), settings: { labels: s.labels, tipsOn: s.tipsOn, vatPercent: s.vatPercent, levyPercent: s.levyPercent }, bill: await E.guestView(ctx, b), slip: person ? await slipOf(ctx, b, person) : null };
  }),
  "GET /bills/public/pay-status/:payId": read("public", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttBillsPays", r.params.payId);
    const p = id ? await ctx.db.get("ttBillsPays", id) : null;
    if (!p) throw fail(404, "Not found", "NOT_FOUND");
    const pm = p.paymentId ? await ctx.db.get("ttPayments", p.paymentId) : null;
    return { status: p.status, amount: kes(p.cents), payment_status: pm?.status ?? null, result_desc: pm?.resultDesc ?? null };
  }),
};

async function payOf(ctx: QueryCtx, billId: Id<"ttBillsBills">, id: string) {
  const pid = ctx.db.normalizeId("ttBillsPays", id);
  const p = pid ? await ctx.db.get("ttBillsPays", pid) : null;
  if (!p || p.billId !== billId) throw fail(404, "Payment not found", "NOT_FOUND");
  return p;
}

export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });

// ---------------- taking money (started by routes.ts, because asking Olefi happens outside the database) ----------------
const askPay = { mode: v.union(v.literal("all"), v.literal("person"), v.literal("items"), v.literal("amount")), personId: v.optional(v.string()), itemIds: v.optional(v.array(v.string())), amount: v.optional(v.number()) };
/** Reserve the amount on the bill, so two phones can't pay the same part. Cash, card and insurance are done here. */
export const startPay = internalMutation({
  args: {
    ...askPay, merchantId: v.optional(v.id("ttMerchants")), billId: v.optional(v.string()), qr: v.optional(v.string()), link: v.optional(v.object({ code: v.string(), k: v.optional(v.string()), p: v.optional(v.string()), pk: v.optional(v.string()) })),
    me: v.optional(v.string()), method: v.string(), userId: v.optional(v.id("ttUsers")), manager: v.boolean(), phone: v.optional(v.string()), scanned: v.optional(v.string()), payerName: v.optional(v.string()), tip: v.optional(v.number()),
  },
  handler: async (ctx, a) => {
    let bill: E.Bill, m: Doc<"ttMerchants"> | null, ask: E.PayAsk = { mode: a.mode, personId: a.personId, itemIds: a.itemIds, amount: a.amount };
    if (a.link) {
      const x = await byLink(ctx, a.link.code, a.link);
      bill = x.b; m = x.m;
      if (x.person) {
        const due = (await slipOf(ctx, bill, x.person)).scope.due;
        if (a.mode === "amount" && (a.amount ?? 0) > due) throw fail(400, `Only KES ${due} is left on this slip`, "TOO_MUCH");
        ask = { mode: a.mode === "amount" ? "amount" : "person", personId: x.person._id, amount: a.amount };
      }
    } else if (a.qr) {
      const t = await table(ctx, a.qr);
      const b = await E.openAt(ctx, t.p._id);
      if (!b) throw fail(400, "Nothing to pay at this table", "NOTHING_DUE");
      bill = b; m = t.m;
      const mineHere = a.me ? (await E.load(ctx, b)).people.find((p) => p.token === a.me) : undefined;
      if (a.mode === "person" && mineHere) ask.personId = mineHere._id;
    } else {
      m = a.merchantId ? await ctx.db.get("ttMerchants", a.merchantId) : null;
      if (!m || !a.billId) throw fail(404, "Bill not found", "NOT_FOUND");
      bill = await mine(ctx, m, a.billId);
    }
    if (m.status !== "active") throw fail(403, `Merchant account is ${m.status}. Wait for approval.`, "FORBIDDEN");
    const recorded = ["cash", "card", "insurance"].includes(a.method);
    if (recorded && !a.manager) {
      const mm = a.userId ? await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", m._id).eq("userId", a.userId!)).first() : null;
      if (!mm?.billCash) throw fail(403, "Only the cashier or a manager can record cash, card or insurance. Take it by Jamii QR or phone instead.", "FORBIDDEN");
    }
    const pl = E.plan(await E.load(ctx, bill), ask);
    const guest = !a.userId;
    const tipCents = guest && !E.settingsOf(m).tipsOn ? 0 : Math.min(Math.max(0, Math.round((a.tip ?? 0) * 100)), pl.cents); // a tip is extra, never more than the bill part
    let clientId: Id<"ttUsers"> | undefined, dependentId: Id<"ttClientDependents"> | undefined, payerName = a.payerName;
    if (a.method === "scan") {
      const code = parseQr(a.scanned);
      const h = code ? await holderByCode(ctx, code) : null;
      if (!h) throw fail(400, "This QR/card is not linked to any customer", "UNKNOWN_QR");
      clientId = h.user._id; dependentId = h.dependent?._id; payerName ??= h.dependent?.name ?? h.user.name;
    } else if (!recorded) {
      if (!a.phone) throw fail(400, "Type the M-Pesa number to pay from", "VALIDATION");
      const u = await ensureCustomer(ctx, phoneOf(a.phone), a.payerName);
      const today = await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", u._id).eq("day", nairobiDay())).order("desc").take(50);
      if (guest && today.filter((p) => p.source === "link" && p._creationTime > Date.now() - 600_000).length >= 5) throw fail(429, "Too many payment requests to this number. Try again in a few minutes.", "THROTTLED");
      clientId = u._id;
    }
    const payId = await ctx.db.insert("ttBillsPays", {
      billId: bill._id, merchantId: m._id, personId: pl.personId, itemIds: pl.itemIds, cents: pl.cents, tipCents, refundedCents: 0, method: a.method, status: "pending", payerName, createdBy: a.userId,
    });
    if (recorded) {
      const p = await ctx.db.get("ttBillsPays", payId);
      if (p) await E.markPaid(ctx, p);
      if (a.userId) await audit(ctx, a.userId, "bill.recorded", bill._id, { method: a.method, amount: formatKes(pl.cents) });
      return { payId, billId: bill._id, amount: kes(pl.cents), done: true as const };
    }
    await E.publish(ctx, m._id, "pay", bill._id);
    const c = await systemCollection(ctx, m, "bills", "Bills");
    const where = bill.title ?? (bill.pointId ? (await ctx.db.get("ttBillsPoints", bill.pointId))?.name : null) ?? "Bill";
    return {
      payId, billId: bill._id, amount: kes(pl.cents), done: false as const, customer: payerName ?? null,
      charge: {
        collectionId: c._id, clientId: clientId!, dependentId, amountCents: pl.cents, tipCents, staffUserId: bill.waiterId, refKind: "bills:pay", refId: payId as string, source: a.method === "scan" ? "scan" : guest ? "link" : "till", initiatedBy: a.userId,
        lines: [{ label: `${where} ${bill.code} · ${pl.label}`.slice(0, 90), amount: kes(pl.cents), qty: 1 }],
      },
    };
  },
});
/** The prompt was sent (remember the payment) or could not be (release the amount). */
export const payStarted = internalMutation({
  args: { payId: v.id("ttBillsPays"), paymentId: v.optional(v.id("ttPayments")) },
  handler: async (ctx, a) => {
    const p = await ctx.db.get("ttBillsPays", a.payId);
    if (!p) return null;
    if (a.paymentId) await ctx.db.patch("ttBillsPays", p._id, { paymentId: a.paymentId });
    else await E.markFailed(ctx, p);
    return null;
  },
});

/** Take the refund off the payment first, so two managers can't refund the same money. A failed transfer puts it back (hooks.ts). */
export const startRefund = internalMutation({
  args: { merchantId: v.id("ttMerchants"), userId: v.id("ttUsers"), billId: v.string(), payId: v.string(), amount: v.optional(v.number()), reason: v.string() },
  handler: async (ctx, a) => {
    const m = await ctx.db.get("ttMerchants", a.merchantId);
    if (!m) throw fail(404, "Business not found", "NOT_FOUND");
    const p = await payOf(ctx, (await mine(ctx, m, a.billId))._id, a.payId);
    if (p.status !== "paid") throw fail(400, "Only paid payments can be refunded", "NOT_PAID");
    const left = p.cents - p.refundedCents;
    const cents = a.amount === undefined ? left : Math.round(a.amount * 100);
    if (!(cents > 0) || cents > left) throw fail(400, `You can refund up to ${formatKes(left)}`, "TOO_MUCH");
    const digital = DIGITAL.includes(p.method);
    const pm = p.paymentId ? await ctx.db.get("ttPayments", p.paymentId) : null;
    if (digital && (!m.waasAccount || !pm)) throw fail(400, "This business wallet or the payer number is missing — refund it in Olefi", "NO_WALLET");
    await ctx.db.patch("ttBillsPays", p._id, { refundedCents: p.refundedCents + cents, status: cents === left ? "refunded" : "paid", refundReason: a.reason });
    await audit(ctx, a.userId, "bill.refund", p._id, { amount: formatKes(cents), reason: a.reason });
    await E.publish(ctx, m._id, "pay", p.billId);
    return { payId: p._id, cents, send: digital && pm ? { senderAccount: m.waasAccount ?? "", receiverNumber: pm.phone, channel: pm.networkCode === "wallet" || pm.networkCode === "0" ? "0" : pm.networkCode } : null };
  },
});

// ---------------- timed jobs ----------------
/** Patient privacy: names and phones on old visits are removed; the money records stay. */
export const anonymise = internalMutation({
  args: {},
  handler: async (ctx) => {
    const cut = new Date(Date.now() - 30 * 864e5).toISOString();
    const rows = await ctx.db.query("ttBillsBills").withIndex("by_kind_and_anonymisedAt_and_closedAt", (q) => q.eq("kind", "visit").eq("anonymisedAt", undefined).gt("closedAt", "").lt("closedAt", cut)).take(300);
    const keep = new Map<string, number>();
    for (const b of rows) {
      if (!keep.has(b.merchantId)) { const m = await ctx.db.get("ttMerchants", b.merchantId); keep.set(b.merchantId, (m && E.settingsOf(m).retentionDays) || 730); }
      if ((b.closedAt ?? "") > new Date(Date.now() - (keep.get(b.merchantId) ?? 730) * 864e5).toISOString()) continue;
      await ctx.db.patch("ttBillsBills", b._id, { title: "(removed)", phone: undefined, clientId: undefined, note: undefined, anonymisedAt: nowIso() });
      for (const p of await ctx.db.query("ttBillsPeople").withIndex("by_billId", (q) => q.eq("billId", b._id)).take(100)) await ctx.db.patch("ttBillsPeople", p._id, { label: "Patient" });
      for (const p of await ctx.db.query("ttBillsPays").withIndex("by_billId", (q) => q.eq("billId", b._id)).take(100)) if (p.payerName) await ctx.db.patch("ttBillsPays", p._id, { payerName: undefined });
    }
    return null;
  },
});
export const clearEvents = internalMutation({
  args: {},
  handler: async (ctx) => {
    for (const e of await ctx.db.query("ttBillsEvents").take(2000)) { if (e._creationTime > Date.now() - 3600_000) break; await ctx.db.delete("ttBillsEvents", e._id); }
    return null;
  },
});