/** Open bills: order or get served first, pay after. Same rules as server/src/services/bills.js; all money in whole cents. */
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, jsonOr, kes, nairobiDay } from "../kit";
import { nowIso, randomCode, randomToken } from "../lib";

export type Bill = Doc<"ttBillsBills">;
type Item = Doc<"ttBillsItems">;
type Pay = Doc<"ttBillsPays">;
export const iso = (d: { _creationTime: number }) => new Date(d._creationTime).toISOString();

// ---------------- words and starting menu for each kind of business ----------------
type Preset = {
  labels: Record<string, string>; stations: Array<[string, string, boolean?]>; catalog: Array<[string, string, number, string]>;
  settings: { guestOrdering: boolean; guestOrdersNeedWaiter: boolean; servicePercent: number };
};
const L = (point: string, points: string, bill: string, station: string, person: string, catalog: string) => ({ point, points, bill, station, person, catalog });
const S = (guestOrdering: boolean, guestOrdersNeedWaiter: boolean) => ({ guestOrdering, guestOrdersNeedWaiter, servicePercent: 0 });
const PRESETS: Record<string, Preset> = {
  restaurant: {
    labels: L("Table", "Tables", "Order", "Kitchen", "Seat", "Menu"), stations: [["Kitchen", "#F26A12"], ["Bar", "#2563EB"]], settings: S(true, false),
    catalog: [["Mains", "Chicken & chips", 650, "Kitchen"], ["Mains", "Beef stew & ugali", 550, "Kitchen"], ["Mains", "Pilau", 450, "Kitchen"], ["Drinks", "Soda 500ml", 100, "Bar"], ["Drinks", "Fresh juice", 200, "Bar"], ["Drinks", "Tea", 80, "Bar"]],
  },
  hotel: {
    labels: L("Table / room", "Tables & rooms", "Tab", "Kitchen", "Guest", "Menu"), stations: [["Kitchen", "#F26A12"], ["Bar", "#2563EB"], ["Room service", "#7C3AED"]], settings: S(true, true),
    catalog: [["Breakfast", "Full breakfast", 900, "Kitchen"], ["Mains", "Grilled tilapia", 1200, "Kitchen"], ["Drinks", "Coffee", 250, "Bar"]],
  },
  hospital: {
    labels: L("Desk / room", "Rooms & desks", "Visit", "Department", "Patient", "Services"), settings: S(false, true),
    stations: [["Reception", "#64748B"], ["Consultation", "#2563EB"], ["Laboratory", "#7C3AED", true], ["Pharmacy", "#0EA5A4", true], ["X-ray / imaging", "#DB2777", true]],
    catalog: [["Reception", "Registration / card", 200, "Reception"], ["Consultation", "Doctor consultation", 1000, "Consultation"], ["Laboratory", "Full blood count", 800, "Laboratory"], ["Laboratory", "Malaria test", 300, "Laboratory"],
    ["Pharmacy", "Paracetamol (10)", 50, "Pharmacy"], ["X-ray / imaging", "Chest X-ray", 2500, "X-ray / imaging"]],
  },
  salon: { labels: L("Chair", "Chairs", "Visit", "Stylist", "Client", "Services"), stations: [["Stylists", "#DB2777"]], settings: S(false, true), catalog: [["Hair", "Haircut", 300, "Stylists"], ["Hair", "Braids", 2500, "Stylists"], ["Nails", "Manicure", 800, "Stylists"]] },
  garage: { labels: L("Bay", "Bays", "Job card", "Workshop", "Car", "Services & parts"), stations: [["Workshop", "#475569"], ["Parts", "#F59E0B", true]], settings: S(false, true), catalog: [["Service", "Oil change", 3500, "Workshop"], ["Parts", "Oil filter", 900, "Parts"]] },
};
const presetFor = (kind: string) => PRESETS[kind === "pharmacy" ? "hospital" : kind] ?? PRESETS.restaurant;

export type Settings = Preset["settings"] & { vatPercent: number; levyPercent: number; seatedOnly: boolean; tipsOn: boolean; retentionDays?: number; labels: Record<string, string> };
export function settingsOf(m: Doc<"ttMerchants">): Settings {
  const p = presetFor(m.kind);
  const s = jsonOr<Partial<Settings>>(m.billSettings, {});
  const food = ["restaurant", "hotel"].includes(m.kind);
  return { ...p.settings, vatPercent: 16, levyPercent: food ? 2 : 0, seatedOnly: true, tipsOn: food || m.kind === "salon", ...s, labels: { ...p.labels, ...s.labels } };
}
export const stationsOf = async (ctx: QueryCtx, m: Id<"ttMerchants">) =>
  (await ctx.db.query("ttBillsStations").withIndex("by_merchantId_and_name", (q) => q.eq("merchantId", m)).take(100)).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name));
export const catalogOf = async (ctx: QueryCtx, m: Id<"ttMerchants">) =>
  (await ctx.db.query("ttBillsCatalog").withIndex("by_merchantId_and_category", (q) => q.eq("merchantId", m)).take(1000)).sort((a, b) => a.category.localeCompare(b.category) || a.sort - b.sort || a.name.localeCompare(b.name));

export async function seedPreset(ctx: MutationCtx, m: Doc<"ttMerchants">) {
  const p = presetFor(m.kind);
  const have = await stationsOf(ctx, m._id);
  const ids: Record<string, Id<"ttBillsStations">> = Object.fromEntries(have.map((s) => [s.name, s._id]));
  for (const [i, [name, color, payFirst]] of p.stations.entries()) ids[name] ??= await ctx.db.insert("ttBillsStations", { merchantId: m._id, name, color, payFirst: !!payFirst, active: true, sort: i });
  if (!(await catalogOf(ctx, m._id)).length)
    for (const [i, [category, name, price, st]] of p.catalog.entries())
      await ctx.db.insert("ttBillsCatalog", { merchantId: m._id, category, name, cents: price * 100, stationId: ids[st], available: true, guestCanOrder: !["hospital", "pharmacy", "garage"].includes(m.kind), vatRate: 16, sort: i });
}

/** Tell staff screens that something changed. */
export const publish = (ctx: MutationCtx, merchantId: Id<"ttMerchants">, kind: string, billId?: Id<"ttBillsBills">, ready = false) => ctx.db.insert("ttBillsEvents", { merchantId, kind, billId, ready });

// ---------------- the maths ----------------
export const lineCents = (i: { cents: number; qty: number }) => Math.round(i.cents * i.qty);
const kept = (p: Pay) => (["paid", "refunded"].includes(p.status) ? p.cents - p.refundedCents : 0);
export async function load(ctx: QueryCtx, bill: Bill) {
  const people = (await ctx.db.query("ttBillsPeople").withIndex("by_billId", (q) => q.eq("billId", bill._id)).take(100)).sort((a, b) => a.sort - b.sort);
  const items = await ctx.db.query("ttBillsItems").withIndex("by_billId", (q) => q.eq("billId", bill._id)).take(1000);
  const pays = await ctx.db.query("ttBillsPays").withIndex("by_billId", (q) => q.eq("billId", bill._id)).take(300);
  const withService = (c: number) => Math.round(c * (1 + bill.servicePercent / 100));
  const live = items.filter((i) => i.status !== "void");
  const subtotal = live.reduce((t, i) => t + lineCents(i), 0);
  const total = withService(subtotal);
  const paid = pays.reduce((t, p) => t + kept(p), 0);
  const pending = pays.filter((p) => p.status === "pending").reduce((t, p) => t + p.cents, 0);
  const left = Math.max(0, total - paid);
  const owing = (personId: Id<"ttBillsPeople"> | undefined) => {
    const unpaid = live.filter((i) => i.personId === personId && !i.paid);
    // money paid "by amount" for this person is not tied to items, so it comes off here
    const loose = personId ? pays.filter((p) => p.personId === personId && !p.itemIds.length).reduce((t, p) => t + kept(p), 0) : 0;
    return { cents: Math.max(0, withService(unpaid.reduce((t, i) => t + lineCents(i), 0)) - loose), itemIds: unpaid.map((i) => i._id) };
  };
  return {
    bill, people, items, live, pays, subtotal, total, paid, pending, left, due: Math.max(0, left - pending),
    perPerson: people.map((p) => ({ id: p._id, label: p.label, ...owing(p._id) })), shared: owing(undefined), withService,
  };
}
export type Loaded = Awaited<ReturnType<typeof load>>;

export const itemOut = (i: Item, station?: Doc<"ttBillsStations"> | null) => ({
  id: i._id, bill_id: i.billId, person_id: i.personId ?? null, catalog_id: i.catalogId ?? null, station_id: i.stationId ?? null, station: station?.name ?? null, station_color: station?.color ?? null,
  name: i.name, price: kes(i.cents), qty: i.qty, notes: i.notes ?? null, status: i.status, pay_first: i.payFirst, paid: i.paid, ordered_by: i.orderedBy, round: i.round, created_at: iso(i), sent_at: i.sentAt ?? null,
  started_at: i.startedAt ?? null, ready_at: i.readyAt ?? null, void_reason: i.voidReason ?? null,
});
/** The full bill, as staff screens show it. */
export async function view(ctx: QueryCtx, bill: Bill) {
  const v = await load(ctx, bill);
  const point = bill.pointId ? await ctx.db.get("ttBillsPoints", bill.pointId) : null;
  const waiter = bill.waiterId ? await ctx.db.get("ttUsers", bill.waiterId) : null;
  const st = new Map((await stationsOf(ctx, bill.merchantId)).map((s) => [s._id, s]));
  const pays = [];
  for (const p of v.pays) {
    const pm = p.paymentId ? await ctx.db.get("ttPayments", p.paymentId) : null;
    pays.push({
      id: p._id, person_id: p.personId ?? null, item_ids: p.itemIds, amount: kes(p.cents), tip: kes(p.tipCents), refunded: kes(p.refundedCents), method: p.method, status: p.status, payment_id: p.paymentId ?? null,
      payment_status: pm?.status ?? null, payer_name: p.payerName ?? null, created_at: iso(p), paid_at: p.paidAt ?? null, refund_reason: p.refundReason ?? null,
    });
  }
  return {
    bill: {
      id: bill._id, code: bill.code, kind: bill.kind, title: bill.title ?? null, guests: bill.guests, phone: bill.phone ?? null, status: bill.status, point_id: bill.pointId ?? null, point_name: point?.name ?? null,
      point_qr: point?.qrCode ?? null, waiter_id: bill.waiterId ?? null, waiter_name: waiter?.name ?? null, service_percent: bill.servicePercent, opened_at: iso(bill), closed_at: bill.closedAt ?? null,
      call_waiter_at: bill.callWaiterAt ?? null, note: bill.note ?? null, queue_no: bill.queueNo ?? null, priority: bill.priority ?? "normal", merchant_id: bill.merchantId,
    },
    people: v.people.map((p) => ({ id: p._id, label: p.label, sort: p.sort })), items: v.items.map((i) => itemOut(i, i.stationId ? st.get(i.stationId) : null)), pays,
    subtotal: kes(v.subtotal), service: kes(v.total - v.subtotal), total: kes(v.total), paid: kes(v.paid), pending: kes(v.pending), due: kes(v.due), dueIncludingPending: kes(v.left),
    perPerson: v.perPerson.map((p) => ({ id: p.id, label: p.label, amount: kes(p.cents), itemIds: p.itemIds })), shared: { amount: kes(v.shared.cents), itemIds: v.shared.itemIds },
  };
}
/** What a guest may see: items and totals, never other guests' details. */
export async function guestView(ctx: QueryCtx, bill: Bill, me?: string) {
  const v = await view(ctx, bill);
  const people = await ctx.db.query("ttBillsPeople").withIndex("by_billId", (q) => q.eq("billId", bill._id)).take(100);
  const mine = me ? people.find((p) => p.token === me)?._id : undefined;
  return {
    bill: { id: v.bill.id, code: v.bill.code, title: v.bill.title, point: v.bill.point_name, status: v.bill.status, kind: v.bill.kind, servicePercent: v.bill.service_percent },
    people: v.people.map((p) => ({ id: p.id, label: p.label, mine: p.id === mine })),
    items: v.items.filter((i) => i.status !== "void").map((i) => ({ id: i.id, name: i.name, qty: i.qty, price: i.price, status: i.status, paid: i.paid, personId: i.person_id, station: i.station })),
    total: v.total, paid: v.paid, pending: v.pending, due: v.due, perPerson: v.perPerson.map(({ id, label, amount }) => ({ id, label, amount })), shared: { amount: v.shared.amount },
  };
}

// ---------------- changing a bill ----------------
export const openAt = (ctx: QueryCtx, pointId: Id<"ttBillsPoints">) => ctx.db.query("ttBillsBills").withIndex("by_pointId_and_status", (q) => q.eq("pointId", pointId).eq("status", "open")).first();

export async function openBill(
  ctx: MutationCtx, m: Doc<"ttMerchants">,
  a: { pointId?: Id<"ttBillsPoints">; kind: string; title?: string; guests?: number; phone?: string; clientId?: Id<"ttUsers">; userId?: Id<"ttUsers">; people?: string[]; priority?: string },
): Promise<{ bill: Bill; existing: boolean }> {
  const old = a.pointId ? await openAt(ctx, a.pointId) : null;
  if (old) return { bill: old, existing: true };
  const day = nairobiDay();
  let queueNo: number | undefined;
  if (a.kind === "visit") queueNo = Math.max(0, ...(await ctx.db.query("ttBillsBills").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", m._id).eq("day", day)).take(3000)).map((b) => b.queueNo ?? 0)) + 1;
  const id = await ctx.db.insert("ttBillsBills", {
    merchantId: m._id, pointId: a.pointId, code: randomCode(8), token: randomToken(12), kind: a.kind, title: a.title, guests: a.guests ?? 1, phone: a.phone, clientId: a.clientId, openedBy: a.userId, waiterId: a.userId,
    servicePercent: settingsOf(m).servicePercent, status: "open", day, queueNo, priority: a.kind === "visit" ? (a.priority ?? "normal") : undefined,
  });
  for (const [sort, label] of (a.people ?? []).entries()) await ctx.db.insert("ttBillsPeople", { billId: id, label, sort, token: randomToken(15) });
  const bill = await ctx.db.get("ttBillsBills", id);
  if (!bill) throw fail(500, "Could not open the bill", "SERVER_ERROR");
  return { bill, existing: false };
}

export type NewItem = { catalogId?: string; name?: string; price?: number; stationId?: string; qty?: number; notes?: string; personId?: string | null };
export async function addItems(ctx: MutationCtx, m: Doc<"ttMerchants">, bill: Bill, items: NewItem[], o: { userId?: Id<"ttUsers">; guest?: boolean }) {
  const old = await ctx.db.query("ttBillsItems").withIndex("by_billId", (q) => q.eq("billId", bill._id)).take(1000);
  if (old.length + items.length > 900) throw fail(400, "This bill has too many items. Close it and open another.", "LIMIT");
  const round = Math.max(0, ...old.map((i) => i.round)) + 1;
  const out: Item[] = [];
  for (const it of items) {
    let row: Pick<Item, "name" | "cents" | "stationId" | "catalogId">;
    const cid = it.catalogId ? ctx.db.normalizeId("ttBillsCatalog", it.catalogId) : null;
    if (it.catalogId) {
      const c = cid ? await ctx.db.get("ttBillsCatalog", cid) : null;
      if (!c || c.merchantId !== m._id) throw fail(400, "Item not on the menu", "NOT_FOUND");
      if (!c.available) throw fail(400, `${c.name} is not available right now`, "UNAVAILABLE");
      if (o.guest && !c.guestCanOrder) throw fail(400, `${c.name} can only be added by staff`, "STAFF_ONLY");
      row = { name: c.name, cents: c.cents, stationId: c.stationId, catalogId: c._id };
    } else {
      if (o.guest) throw fail(400, "Choose from the menu", "VALIDATION");
      const name = (it.name ?? "").trim();
      if (!name || it.price === undefined || !(it.price >= 0)) throw fail(400, "Item needs a name and price", "VALIDATION");
      row = { name, cents: Math.round(it.price * 100), stationId: (it.stationId && ctx.db.normalizeId("ttBillsStations", it.stationId)) || undefined, catalogId: undefined };
    }
    const st = row.stationId ? await ctx.db.get("ttBillsStations", row.stationId) : null;
    if (st && st.merchantId !== m._id) throw fail(400, "Unknown department", "NOT_FOUND");
    const pid = it.personId ? ctx.db.normalizeId("ttBillsPeople", it.personId) : null;
    if (it.personId && (!pid || (await ctx.db.get("ttBillsPeople", pid))?.billId !== bill._id)) throw fail(400, "Unknown person on this bill", "NOT_FOUND");
    const id = await ctx.db.insert("ttBillsItems", {
      billId: bill._id, merchantId: m._id, day: nairobiDay(), personId: pid ?? undefined, ...row, qty: it.qty ?? 1, notes: it.notes, status: "new", payFirst: !!st?.payFirst, paid: false,
      orderedBy: o.guest ? "guest" : "staff", addedBy: o.userId, round,
    });
    const doc = await ctx.db.get("ttBillsItems", id);
    if (doc) out.push(doc);
  }
  return out;
}
/** New items go to their department; "pay first" departments wait for the money. */
export async function sendItems(ctx: MutationCtx, billId: Id<"ttBillsBills">, only?: Item[]) {
  const items = only ?? (await ctx.db.query("ttBillsItems").withIndex("by_billId", (q) => q.eq("billId", billId)).take(1000));
  for (const i of items.filter((x) => x.status === "new"))
    await ctx.db.patch("ttBillsItems", i._id, i.payFirst && !i.paid ? { status: "awaiting_payment" } : { status: "sent", sentAt: nowIso() });
}
/** Share one item equally. The first person takes the rounding, so the parts always add up to the whole. */
export async function shareItem(ctx: MutationCtx, it: Item, people: Id<"ttBillsPeople">[], userId: Id<"ttUsers">) {
  const part = Math.floor((it.qty / people.length) * 100) / 100;
  if (part <= 0) throw fail(400, "Too many people for this item", "VALIDATION");
  const { _id, _creationTime, ...rest } = it;
  await ctx.db.patch("ttBillsItems", _id, { personId: people[0], qty: Math.round((it.qty - part * (people.length - 1)) * 100) / 100 });
  for (const personId of people.slice(1)) await ctx.db.insert("ttBillsItems", { ...rest, personId, qty: part, name: `${it.name} (shared)`, status: it.status === "new" ? "new" : "done", addedBy: userId });
}

// ---------------- paying ----------------
export type PayAsk = { mode: "all" | "person" | "items" | "amount"; personId?: string; itemIds?: string[]; amount?: number };
/** What a payment covers. Money already being asked for (pending) can't be asked for twice. */
export function plan(v: Loaded, a: PayAsk): { cents: number; itemIds: Id<"ttBillsItems">[]; personId?: Id<"ttBillsPeople">; label: string } {
  if (v.bill.status !== "open") throw fail(400, "This bill is already closed", "BILL_CLOSED");
  if (v.due <= 0) throw fail(400, v.pending > 0 ? "A payment is still in progress for the rest of this bill" : "Nothing left to pay", "NOTHING_DUE");
  const personId = v.people.find((p) => p._id === a.personId)?._id;
  // a prompt already on someone's phone for the same person or items must not be sent again
  const waiting = v.pays.filter((p) => p.status === "pending");
  const asked = new Set(waiting.flatMap((p) => p.itemIds));
  if (a.mode === "all") return { cents: v.due, itemIds: [], label: "Full bill" };
  if (a.mode === "person") {
    const p = v.perPerson.find((x) => x.id === personId);
    if (!p) throw fail(400, "Choose who is paying", "VALIDATION");
    if (p.cents <= 0) throw fail(400, `${p.label} has nothing left to pay`, "NOTHING_DUE");
    const left = p.cents - waiting.filter((x) => x.personId === p.id).reduce((t, x) => t + x.cents, 0);
    if (left <= 0) throw fail(400, `A payment for ${p.label} is already in progress`, "PAY_PENDING");
    // only ticks the items off when the whole amount is covered
    return { cents: Math.min(left, v.due), itemIds: left === p.cents && left <= v.due ? p.itemIds : [], personId, label: p.label };
  }
  if (a.mode === "items") {
    const want = new Set(a.itemIds ?? []);
    const chosen = v.live.filter((i) => want.has(i._id) && !i.paid && !asked.has(i._id));
    if (!chosen.length) throw fail(400, asked.size ? "A payment for these items is already in progress" : "Choose unpaid items", "VALIDATION");
    const cents = v.withService(chosen.reduce((t, i) => t + lineCents(i), 0));
    return { cents: Math.min(cents, v.due), itemIds: cents <= v.due ? chosen.map((i) => i._id) : [], personId, label: chosen.map((i) => i.name).slice(0, 3).join(", ") };
  }
  const cents = Math.round((a.amount ?? 0) * 100);
  if (!(cents > 0)) throw fail(400, "Enter an amount", "BAD_AMOUNT");
  if (cents > v.due) throw fail(400, `Only ${formatKes(v.due)} is left on this bill`, "TOO_MUCH");
  return { cents, itemIds: [], personId, label: "Share of the bill" };
}

export async function closeBill(ctx: MutationCtx, bill: Bill, note?: string) {
  await ctx.db.patch("ttBillsBills", bill._id, { status: "closed", closedAt: nowIso(), note: note ?? bill.note });
}
/** Money arrived: tick items off, release "pay first" items, and close the bill when all is paid and served. */
export async function markPaid(ctx: MutationCtx, pay: Pay) {
  if (["paid", "refunded"].includes(pay.status)) return;
  await ctx.db.patch("ttBillsPays", pay._id, { status: "paid", paidAt: nowIso(), day: nairobiDay() });
  const settle = async (i: Item) => {
    if (i.status === "void") return;
    await ctx.db.patch("ttBillsItems", i._id, { paid: true, ...(i.status === "awaiting_payment" ? { status: "sent", sentAt: nowIso() } : {}) });
  };
  for (const id of pay.itemIds) { const i = await ctx.db.get("ttBillsItems", id); if (i) await settle(i); }
  const bill = await ctx.db.get("ttBillsBills", pay.billId);
  if (!bill) return;
  const v = await load(ctx, bill);
  if (v.total > 0 && v.paid >= v.total) {
    for (const i of v.live.filter((x) => !x.paid)) await settle(i);
    const now = await load(ctx, bill);
    const busy = now.live.some((i) => ["new", "sent", "preparing", "ready"].includes(i.status));
    if (!busy && bill.kind !== "visit" && bill.status === "open") await closeBill(ctx, bill);
  }
  await publish(ctx, bill.merchantId, "pay", bill._id);
}
export async function markFailed(ctx: MutationCtx, pay: Pay) {
  if (pay.status !== "pending") return;
  await ctx.db.patch("ttBillsPays", pay._id, { status: "failed" });
  await publish(ctx, pay.merchantId, "pay", pay.billId);
}