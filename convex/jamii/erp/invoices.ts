/**
 * Invoices with part payments, billing accounts (students, plots, stalls, water meters, patients, members), permits,
 * fundraisers, chama turns, citizen reports, and the public pages that pay them. Money goes to the business's own Jamii Wallet.
 * Keys ending in # are run by routes.ts, which then sends the payment prompt.
 */
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, jsonOr, kes, maskPhone, nairobiDay } from "../kit";
import { normalizePhone, nowIso, randomCode, randomToken } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import type { ChargeInput } from "../core/charge";
import { ensureCustomer } from "../core/customers";
import { systemCollection } from "../core/payments";
import { queueWhatsApp } from "../core/reawap";
import { iso } from "../bills/engine";
import { cents, post as postBooks } from "./engine";
import * as R from "./records";

type Mid = Id<"ttMerchants">;
type Inv = Doc<"ttInvoices">;
type Acc = Doc<"ttInvAccounts">;
const ID = z.string().min(5).max(64), DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/), OK = { ok: true }, PHONE = z.string().max(20);
export const phoneOf = (p: string) => { try { return normalizePhone(p); } catch { throw fail(400, "Enter a valid phone number", "BAD_PHONE"); } };
const KIND = z.enum(["student", "plot", "stall", "household", "water", "patient", "member"]);
const OPEN = ["open", "partly_paid"];

// ---------------- invoices ----------------
export const invoiceRow = (i: Inv, ref: string | null = null) => ({
  id: i._id, code: i.code, title: i.title, account_id: i.accountId ?? null, account_ref: ref, customer_name: i.customerName ?? null, phone: i.phone ?? null, lines: i.lines.map((l) => ({ label: l.label, amount: kes(l.cents), qty: l.qty })), total: kes(i.totalCents), paid: kes(i.paidCents),
  status: i.status, due_date: i.dueDate ?? null, period: i.period ?? null, created_at: iso(i), paid_at: i.paidAt ?? null,
});
export async function createInvoice(ctx: MutationCtx, m: Mid, b: { title: string; lines: Array<{ label: string; amount: number; qty: number }>; account?: Acc | null; customerName?: string; phone?: string; dueDate?: string; period?: string; onPaid?: R.Data; userId?: Id<"ttUsers">; toMerchantId?: Mid }) {
  const lines = b.lines.map((l) => ({ label: l.label, cents: cents(l.amount), qty: l.qty })), totalCents = lines.reduce((t, l) => t + Math.round(l.cents * l.qty), 0);
  if (totalCents <= 0) throw fail(400, "Invoice total must be more than zero", "BAD_AMOUNT");
  const id = await ctx.db.insert("ttInvoices", { merchantId: m, accountId: b.account?._id, code: "I" + randomCode(9), title: b.title.slice(0, 160), customerName: b.customerName ?? b.account?.name, phone: b.phone ?? b.account?.phone, lines, totalCents, paidCents: 0, status: "open", dueDate: b.dueDate, period: b.period, onPaid: b.onPaid ? JSON.stringify(b.onPaid) : undefined, createdBy: b.userId, toMerchantId: b.toMerchantId });
  return (await ctx.db.get("ttInvoices", id))!;
}
const url = (app: string, i: Inv) => `${app}/p/i/${i.code}`;
export async function sendInvoice(ctx: MutationCtx, i: Inv, shop: string, app: string) {
  if (i.phone) await queueWhatsApp(ctx, i.phone, `${shop}: ${i.title} — ${formatKes(i.totalCents - i.paidCents)} due${i.dueDate ? ` by ${i.dueDate}` : ""}. Pay any amount here: ${url(app, i)}`);
}
const invByCode = async (ctx: QueryCtx, code: string, m?: Mid) => { const i = await ctx.db.query("ttInvoices").withIndex("by_code", (q) => q.eq("code", code.toUpperCase())).first(); if (!i || (m && i.merchantId !== m)) throw fail(404, "Invoice not found", "NOT_FOUND"); return i; };
const invoicesOf = (ctx: QueryCtx, a: Id<"ttInvAccounts">) => ctx.db.query("ttInvoices").withIndex("by_accountId", (q) => q.eq("accountId", a)).take(500);

/** Money arrived for an invoice (or cash was recorded). Posts the books and gives what was promised on payment. */
export async function payInvoice(ctx: MutationCtx, i: Inv, n: number, how: { paymentId?: Id<"ttPayments">; note?: string; ref?: string }) {
  if (how.paymentId && (await ctx.db.query("ttInvPays").withIndex("by_paymentId", (q) => q.eq("paymentId", how.paymentId)).first())) return i; // applied once
  const paidCents = i.paidCents + n, full = paidCents >= i.totalCents, on = jsonOr<R.Data>(i.onPaid, {});
  await ctx.db.patch("ttInvoices", i._id, { paidCents, status: full ? "paid" : "partly_paid", paidAt: full ? nowIso() : undefined });
  await ctx.db.insert("ttInvPays", { invoiceId: i._id, accountId: i.accountId, paymentId: how.paymentId, cents: n, ref: how.ref, note: how.note, at: nowIso() });
  await postBooks(ctx, i.merchantId, { memo: `${i.title} (${i.code})`, source: "invoice", sourceId: i._id, lines: [{ key: how.paymentId ? "wallet" : "cash", debit: n }, { key: on.debtor ? "debtors" : "sales", credit: n }] });
  const debtor = on.debtor ? ctx.db.normalizeId("ttErpCustomers", String(on.debtor)) : null, c = debtor ? await ctx.db.get("ttErpCustomers", debtor) : null;
  if (c) await ctx.db.patch("ttErpCustomers", c._id, { balanceCents: Math.max(0, c.balanceCents - n) });
  if (full && i.status !== "paid" && on.permit) await issuePermit(ctx, i, on.permit as { kind: string; holder?: string; months?: number; details?: R.Data });
  return (await ctx.db.get("ttInvoices", i._id))!;
}

// ---------------- permits ----------------
const LABEL: Record<string, string> = { business: "business permit", health: "health certificate", liquor: "liquor licence", hawker: "hawker permit", exam_card: "exam card" };
const permitOut = (p: Doc<"ttPermits">) => ({ id: p._id, kind: p.kind, code: p.code, holder_name: p.holderName, phone: p.phone ?? null, details: jsonOr(p.details, {}), valid_from: p.validFrom, valid_to: p.validTo, status: p.status, created_at: iso(p) });
async function issuePermit(ctx: MutationCtx, i: Inv, s: { kind: string; holder?: string; months?: number; details?: R.Data }) {
  if (await ctx.db.query("ttPermits").withIndex("by_invoiceId", (q) => q.eq("invoiceId", i._id)).first()) return;
  const d = new Date(Date.parse(`${nairobiDay()}T00:00:00Z`)), day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + (s.months ?? 12)); if (d.getUTCDate() !== day) d.setUTCDate(0); // 31 Jan + 1 month = end of February
  const validTo = d.toISOString().slice(0, 10), code = "PM" + randomCode(8), holderName = s.holder ?? i.customerName ?? "Holder";
  await ctx.db.insert("ttPermits", { merchantId: i.merchantId, kind: s.kind, code, holderName, phone: i.phone, accountId: i.accountId, details: JSON.stringify(s.details ?? {}), validFrom: nairobiDay(), validTo, status: "active", invoiceId: i._id });
  if (i.phone) await queueWhatsApp(ctx, i.phone, `Your ${LABEL[s.kind] ?? "permit"} ${code} is active until ${validTo}.`);
}

// ---------------- accounts ----------------
const accRow = (a: Acc) => ({ id: a._id, kind: a.kind, reference: a.reference, name: a.name, phone: a.phone ?? null, group_name: a.groupName ?? null, recurring_amount: a.recurringCents === undefined ? null : kes(a.recurringCents), frequency: a.frequency ?? null, meta: jsonOr(a.meta, {}), active: a.active });
export async function accountOf(ctx: QueryCtx, m: Mid, id: string) { const aid = ctx.db.normalizeId("ttInvAccounts", id), a = aid ? await ctx.db.get("ttInvAccounts", aid) : null; if (!a || a.merchantId !== m) throw fail(404, "Account not found", "NOT_FOUND"); return a; }
export const accountBy = (ctx: QueryCtx, m: Mid, kind: string, ref: string) => ctx.db.query("ttInvAccounts").withIndex("by_merchantId_and_kind_and_reference", (q) => q.eq("merchantId", m).eq("kind", kind).eq("reference", ref.trim().toUpperCase())).first();
const accountsOf = (ctx: QueryCtx, m: Mid, kind: string) => ctx.db.query("ttInvAccounts").withIndex("by_merchantId_and_kind_and_reference", (q) => q.eq("merchantId", m).eq("kind", kind)).take(3000);
export async function statement(ctx: QueryCtx, a: Acc) {
  const inv = (await invoicesOf(ctx, a._id)).filter((i) => i.status !== "cancelled"), today = nairobiDay(), sum = (f: (i: Inv) => number) => inv.reduce((t, i) => t + f(i), 0), codes = new Map(inv.map((i) => [i._id, i.code]));
  const pays = await ctx.db.query("ttInvPays").withIndex("by_accountId", (q) => q.eq("accountId", a._id)).take(500);
  return { invoices: inv.map((i) => invoiceRow(i)), payments: pays.map((p) => ({ amount: kes(p.cents), transaction_code: p.ref ?? p.note ?? null, completed_at: p.at, invoice: codes.get(p.invoiceId) ?? null })), billed: kes(sum((i) => i.totalCents)), paid: kes(sum((i) => i.paidCents)), balance: kes(sum((i) => i.totalCents - i.paidCents)), arrears: kes(sum((i) => (i.dueDate && i.dueDate < today ? Math.max(0, i.totalCents - i.paidCents) : 0))) };
}
const lineShape = z.object({ label: z.string().trim().min(1).max(80), amount: z.number().positive().max(1e7), qty: z.number().int().min(1).max(1000).default(1) });
const billShape = z.object({ kind: KIND, group: z.string().max(60).optional(), period: z.string().trim().min(4).max(20), title: z.string().trim().min(2).max(80), amount: z.number().positive().max(1e7).optional(), dueDate: DAY.optional(), sms: z.boolean().default(true) });

// ---------------- public pages ----------------
export async function tillShop(ctx: QueryCtx, till: string) { const m = await ctx.db.query("ttMerchants").withIndex("by_tillCode", (q) => q.eq("tillCode", till.toUpperCase())).first(); if (!m || m.status !== "active") throw fail(404, "Business not found", "NOT_FOUND"); return m; }
const pub = (m: Doc<"ttMerchants">) => ({ name: m.name, verified: m.verified, currency: m.currency, branding: jsonOr(m.branding, {}) });
const shop = async (ctx: QueryCtx, id: Mid) => { const m = await ctx.db.get("ttMerchants", id); if (!m || m.status !== "active") throw fail(400, "This business is not accepting payments", "CLOSED"); return m; };
/** Prepare a public payment. At most 5 prompts to one number in 10 minutes, so nobody can use a page to pester someone. */
export async function chargeFor(ctx: MutationCtx, m: Doc<"ttMerchants">, b: { phone: string; name?: string; cents: number; label: string; refKind: string; refId: string; collection?: string }): Promise<{ charge: ChargeInput; userId: Id<"ttUsers"> }> {
  const u = await ensureCustomer(ctx, phoneOf(b.phone), b.name);
  const recent = (await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", u._id).eq("day", nairobiDay())).order("desc").take(50)).filter((p) => p.source === "link" && p._creationTime > Date.now() - 600_000);
  if (recent.length >= 5) throw fail(400, "Too many payment requests to this number. Try again in a few minutes.", "THROTTLED");
  const c = await systemCollection(ctx, m, b.collection ?? "links", b.collection ? undefined : "Payment links");
  return { userId: u._id, charge: { collectionId: c._id, clientId: u._id, amountCents: b.cents, lines: [{ label: b.label.slice(0, 60), amount: kes(b.cents), qty: 1 }], source: "link", refKind: b.refKind, refId: b.refId, publicToken: randomToken(12) } };
}
const invPay = async (ctx: MutationCtx, i: Inv, b: { phone: string; name?: string; amount: number }) => {
  if (!OPEN.includes(i.status)) throw fail(400, "This invoice is already paid or closed", "CLOSED");
  const left = i.totalCents - i.paidCents; if (cents(b.amount) > left) throw fail(400, `The balance is only ${kes(left)}`, "TOO_MUCH");
  return (await chargeFor(ctx, await shop(ctx, i.merchantId), { ...b, cents: cents(b.amount), label: i.title, refKind: "erp:invoice", refId: i._id })).charge;
};
/** Free times of a service on a day (Nairobi). */
async function slots(ctx: QueryCtx, s: R.Rec, date: string) {
  const start = Date.parse(`${date}T00:00:00+03:00`), d = s.d; if (!(d.days as number[]).includes(new Date(start + 108e5).getUTCDay())) return [];
  const busy = new Map<string, number>(), out: string[] = [];
  for (const b of await ctx.db.query("ttErpRecords").withIndex("by_merchantId_and_kind", (q) => q.eq("merchantId", s.m).eq("kind", "booking").gt("_creationTime", start - 90 * 864e5)).take(4000)) {
    const x = R.rec(b); if (x.d.service_id === s._id && (x.status === "confirmed" || (x.status === "pending" && b._creationTime > Date.now() - 15 * 60_000))) busy.set(x.d.starts_at, (busy.get(x.d.starts_at) ?? 0) + 1);
  }
  for (let min = d.open_hour * 60; min + d.minutes <= d.close_hour * 60; min += d.minutes) { const at = new Date(start + min * 60_000).toISOString(); if (Date.parse(at) > Date.now() && (busy.get(at) ?? 0) < d.capacity) out.push(at); }
  return out;
}
const when = (at: string) => new Date(at).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" });
/** People waiting in one queue, oldest first. */
export const inQueue = async (ctx: QueryCtx, q: R.Rec) => (await ctx.db.query("ttErpRecords").withIndex("by_merchantId_and_kind", (x) => x.eq("merchantId", q.m).eq("kind", `qt:${q.key}`).gt("_creationTime", Date.now() - 864e5)).take(1000)).map(R.rec);

export const handlers: Handlers = {
  "GET /merchant/billing/accounts": read("staff", async (ctx, r) => {
    const f = r.query(z.object({ kind: KIND, group: z.string().max(60).optional(), q: z.string().max(60).optional() })), all = await accountsOf(ctx, r.m._id, f.kind), q = f.q?.toLowerCase(), today = nairobiDay(), bal = new Map<string, [number, number]>();
    for (const st of OPEN) for (const i of await ctx.db.query("ttInvoices").withIndex("by_merchantId_and_status", (x) => x.eq("merchantId", r.m._id).eq("status", st)).take(5000)) if (i.accountId) { const n = i.totalCents - i.paidCents, b = bal.get(i.accountId) ?? [0, 0]; bal.set(i.accountId, [b[0] + n, b[1] + (i.dueDate && i.dueDate < today ? n : 0)]); }
    return { items: all.filter((a) => (!f.group || a.groupName === f.group) && (!q || a.name.toLowerCase().includes(q) || a.reference.toLowerCase().startsWith(q))).sort((a, b) => (a.groupName ?? "~").localeCompare(b.groupName ?? "~") || a.name.localeCompare(b.name)).slice(0, 1000).map((a) => ({ ...accRow(a), balance: kes(bal.get(a._id)?.[0]), arrears: kes(bal.get(a._id)?.[1]) })), groups: [...new Set(all.map((a) => a.groupName).filter(Boolean))].sort() };
  }),
  "POST /merchant/billing/accounts": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ kind: KIND, rows: z.array(z.object({ reference: z.string().trim().min(1).max(40), name: z.string().trim().min(2).max(100), phone: PHONE.optional(), groupName: z.string().trim().max(60).optional(), recurringAmount: z.number().min(0).max(1e7).optional(), frequency: z.enum(["monthly", "termly", "annual"]).optional(), meta: z.record(z.unknown()).optional() })).min(1).max(1000, "Add up to 1,000 at a time") }));
    for (const a of b.rows) {
      const reference = a.reference.toUpperCase(), old = await accountBy(ctx, r.m._id, b.kind, reference);
      const row = { name: a.name, phone: a.phone ? phoneOf(a.phone) : old?.phone, groupName: a.groupName ?? old?.groupName, recurringCents: a.recurringAmount === undefined ? old?.recurringCents : cents(a.recurringAmount), frequency: a.frequency ?? old?.frequency, meta: JSON.stringify({ ...jsonOr(old?.meta, {}), ...a.meta }), active: true };
      if (old) await ctx.db.patch("ttInvAccounts", old._id, row); else await ctx.db.insert("ttInvAccounts", { merchantId: r.m._id, kind: b.kind, reference, ...row });
    }
    return created({ saved: b.rows.length });
  }),
  "GET /merchant/billing/accounts/:id": read("staff", async (ctx, r) => { const a = await accountOf(ctx, r.m._id, r.params.id); return { account: accRow(a), ...(await statement(ctx, a)), permits: (await ctx.db.query("ttPermits").withIndex("by_accountId", (q) => q.eq("accountId", a._id)).take(50)).map(permitOut) }; }),
  "GET /merchant/billing/invoices": read("staff", async (ctx, r) => {
    const { status } = r.query(z.object({ status: z.enum(["open", "partly_paid", "paid", "cancelled", "overdue"]).optional() })), today = nairobiDay(), rows: Inv[] = [], out = [];
    for (const s of status === "overdue" ? OPEN : status ? [status] : [...OPEN, "paid", "cancelled"]) rows.push(...(await ctx.db.query("ttInvoices").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", r.m._id).eq("status", s)).order("desc").take(300)));
    for (const i of rows.filter((x) => status !== "overdue" || (!!x.dueDate && x.dueDate < today)).sort((a, b) => b._creationTime - a._creationTime).slice(0, 300)) out.push(invoiceRow(i, i.accountId ? ((await ctx.db.get("ttInvAccounts", i.accountId))?.reference ?? null) : null));
    return { items: out };
  }),
  "POST /merchant/billing/invoices": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ title: z.string().trim().min(2).max(120), customerName: z.string().max(100).optional(), phone: PHONE.optional(), accountId: ID.optional(), lines: z.array(lineShape).min(1).max(50), dueDate: DAY.optional(), send: z.boolean().default(true), tickets: z.unknown().optional(), permit: z.object({ kind: z.enum(["business", "health", "liquor", "hawker", "exam_card", "other"]), holder: z.string().max(100).optional(), months: z.number().int().min(1).max(36).default(12), details: z.record(z.unknown()).optional() }).optional() }));
    if (b.tickets) throw fail(400, "Group tickets on an invoice are not ready yet. Send the invoice without tickets.", "NOT_MOVED_YET");
    const i = await createInvoice(ctx, r.m._id, { title: b.title, lines: b.lines, account: b.accountId ? await accountOf(ctx, r.m._id, b.accountId) : null, customerName: b.customerName, phone: b.phone ? phoneOf(b.phone) : undefined, dueDate: b.dueDate, onPaid: b.permit ? { permit: b.permit } : undefined, userId: r.userId });
    if (b.send) await sendInvoice(ctx, i, r.m.name, r.appUrl);
    return created({ invoice: invoiceRow(i), url: url(r.appUrl, i) });
  }),
  "POST /merchant/billing/invoices/:code/cancel": write("manage", async (ctx, r) => { const i = await invByCode(ctx, r.params.code, r.m._id); if (i.paidCents || i.status !== "open") throw fail(400, "Only unpaid invoices can be cancelled", "ALREADY_PAID"); await ctx.db.patch("ttInvoices", i._id, { status: "cancelled" }); return OK; }),
  "POST /merchant/billing/invoices/:code/remind": write("staff", async (ctx, r) => { const i = await invByCode(ctx, r.params.code, r.m._id); if (!OPEN.includes(i.status)) throw fail(404, "Invoice is already closed", "NOT_FOUND"); await sendInvoice(ctx, i, r.m.name, r.appUrl); return OK; }),
  "POST /merchant/billing/invoices/:code/manual": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ amount: z.number().positive(), note: z.string().max(80) })), i = await invByCode(ctx, r.params.code, r.m._id);
    if (!OPEN.includes(i.status)) throw fail(404, "Invoice is already closed", "NOT_FOUND");
    if (cents(b.amount) > i.totalCents - i.paidCents) throw fail(400, `The balance is only ${kes(i.totalCents - i.paidCents)}`, "TOO_MUCH");
    return { invoice: invoiceRow(await payInvoice(ctx, i, cents(b.amount), { note: `${b.note} (${r.user.name})` })) };
  }),
  "POST /merchant/billing/water-readings": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ period: z.string().max(20), rate: z.number().positive(), standing: z.number().min(0).default(0), dueDate: DAY.optional(), readings: z.array(z.object({ reference: z.string(), reading: z.number().min(0) })).min(1).max(300, "Send up to 300 readings at a time") }));
    let n = 0;
    for (const x of b.readings) {
      const a = await accountBy(ctx, r.m._id, "water", x.reference); if (!a) continue;
      if ((await invoicesOf(ctx, a._id)).some((i) => i.period === b.period && i.status !== "cancelled")) continue; // this month is already billed
      const meta = jsonOr<{ lastReading?: number }>(a.meta, {}), units = Math.max(0, x.reading - (meta.lastReading ?? 0)), lines = [];
      await ctx.db.patch("ttInvAccounts", a._id, { meta: JSON.stringify({ ...meta, lastReading: x.reading }) });
      if (units > 0) lines.push({ label: `Water ${units} units @ ${b.rate}`, amount: units * b.rate, qty: 1 });
      if (b.standing) lines.push({ label: "Standing charge", amount: b.standing, qty: 1 });
      if (!lines.length) continue;
      await sendInvoice(ctx, await createInvoice(ctx, r.m._id, { account: a, title: `Water bill ${b.period} — ${a.reference}`, lines, dueDate: b.dueDate, period: b.period, userId: r.userId }), r.m.name, r.appUrl); n++;
    }
    return { invoices: n };
  }),
  "GET /merchant/billing/permits": read("staff", async (ctx, r) => { const { kind } = r.query(z.object({ kind: z.string().max(20).optional() })); return { items: (await ctx.db.query("ttPermits").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(1000)).filter((p) => !kind || p.kind === kind).slice(0, 500).map(permitOut), verifyBase: `${r.appUrl}/p/permit/` }; }),
  "POST /merchant/billing/permits/:code/revoke": write("manage", async (ctx, r) => { const { reason } = r.body(z.object({ reason: z.string().trim().min(3).max(120) })), p = await ctx.db.query("ttPermits").withIndex("by_code", (q) => q.eq("code", r.params.code)).first(); if (!p || p.merchantId !== r.m._id) throw fail(404, "Permit not found", "NOT_FOUND"); await ctx.db.patch("ttPermits", p._id, { status: "revoked", details: JSON.stringify({ ...jsonOr(p.details, {}), revokedReason: reason, revokedBy: r.user.name }) }); return OK; }),
  "POST /merchant/billing/exam-cards": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ group: z.string().max(60).optional(), exam: z.string().trim().min(2).max(60), validTo: DAY })); let issued = 0, withBalance = 0;
    const group = (await accountsOf(ctx, r.m._id, "student")).filter((a) => a.active && (!b.group || a.groupName === b.group)); if (group.length > 400) throw fail(400, "Choose one class at a time (up to 400 students)", "TOO_MANY");
    for (const a of group) {
      if ((await invoicesOf(ctx, a._id)).some((i) => OPEN.includes(i.status))) { withBalance++; continue; }
      if ((await ctx.db.query("ttPermits").withIndex("by_accountId", (q) => q.eq("accountId", a._id)).take(50)).some((p) => p.kind === "exam_card" && jsonOr<R.Data>(p.details, {}).exam === b.exam)) continue;
      const code = "EX" + randomCode(8); issued++;
      await ctx.db.insert("ttPermits", { merchantId: r.m._id, kind: "exam_card", code, holderName: a.name, phone: a.phone, accountId: a._id, details: JSON.stringify({ exam: b.exam, admission: a.reference, class: a.groupName }), validFrom: nairobiDay(), validTo: b.validTo, status: "active" });
      if (a.phone) await queueWhatsApp(ctx, a.phone, `${r.m.name}: ${a.name}'s exam card for ${b.exam} is ready: ${r.appUrl}/p/permit/${code}`);
    }
    return { issued, withBalance };
  }),
  "POST /merchant/billing/consent": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ group: z.string().max(60).optional(), title: z.string().trim().min(2).max(100), consentText: z.string().trim().min(10).max(600), amount: z.number().positive().max(1e6), dueDate: DAY.optional() })), to = (await accountsOf(ctx, r.m._id, "student")).filter((a) => a.active && a.phone && (!b.group || a.groupName === b.group));
    if (to.length > 400) throw fail(400, "Choose one class at a time (up to 400 students)", "TOO_MANY");
    for (const a of to) { const i = await createInvoice(ctx, r.m._id, { account: a, title: `${b.title} — ${a.name}`, lines: [{ label: b.title, amount: b.amount, qty: 1 }], dueDate: b.dueDate, onPaid: { consent: b.consentText }, userId: r.userId }); await queueWhatsApp(ctx, a.phone!, `${r.m.name}: ${b.title} for ${a.name}. Paying KES ${b.amount} means you agree: "${b.consentText.slice(0, 120)}${b.consentText.length > 120 ? "…" : ""}" ${url(r.appUrl, i)}`); }
    return { sent: to.length };
  }),
  "POST /merchant/billing/fines": write("manage", async (ctx, r) => { const b = r.body(z.object({ accountId: ID, reason: z.string().trim().min(3).max(100), amount: z.number().positive().max(100000) })), a = await accountOf(ctx, r.m._id, b.accountId), i = await createInvoice(ctx, r.m._id, { account: a, title: `Fine: ${b.reason} — ${a.name}`, lines: [{ label: b.reason, amount: b.amount, qty: 1 }], userId: r.userId }); await sendInvoice(ctx, i, r.m.name, r.appUrl); return created({ invoice: invoiceRow(i) }); }),
  "POST /merchant/billing/patients/:id/deposit": write("staff", async (ctx, r) => { const b = r.body(z.object({ amount: z.number().positive().max(1e7), note: z.string().max(80).default("Admission deposit") })), a = await accountOf(ctx, r.m._id, r.params.id); if (a.kind !== "patient") throw fail(400, "Not a patient account", "BAD_REQUEST"); const i = await createInvoice(ctx, r.m._id, { account: a, title: `${b.note} — ${a.name} (${a.reference})`, lines: [{ label: b.note, amount: b.amount, qty: 1 }], userId: r.userId }); await sendInvoice(ctx, i, r.m.name, r.appUrl); return created({ invoice: invoiceRow(i), url: url(r.appUrl, i) }); }),
  // ---------------- fundraisers and giving ----------------
  "GET /merchant/billing/campaigns": read("staff", async (ctx, r) => { const items = []; for (const c of await R.list(ctx, r.m._id, "campaign", 100)) { const p = await R.list(ctx, r.m._id, `pledge:${c.key}`, 1000); items.push({ ...c.out, pledges: p.length, pledged: p.reduce((t, x) => t + x.d.amount, 0) }); } return { items, base: `${r.appUrl}/p/h/` }; }),
  "POST /merchant/billing/campaigns": write("manage", async (ctx, r) => { const b = r.body(z.object({ title: z.string().trim().min(3).max(100), story: z.string().max(2000).optional(), goal: z.number().positive().optional(), endsOn: DAY.optional(), showNames: z.boolean().default(true) })), code = "H" + randomCode(7), c = await R.add(ctx, r.m._id, "campaign", code, { code, title: b.title, story: b.story ?? null, goal: b.goal ?? null, raised: 0, givers: 0, ends_on: b.endsOn ?? null, show_names: b.showNames, active: true }, undefined, r.userId); return created({ campaign: c.out, url: `${r.appUrl}/p/h/${code}` }); }),
  "POST /merchant/billing/campaigns/:code/pledges": write("staff", async (ctx, r) => { const b = r.body(z.object({ rows: z.array(z.object({ name: z.string().max(80).optional(), phone: PHONE, amount: z.number().positive() })).min(1).max(300) })), c = await R.find(ctx, r.m._id, "campaign", r.params.code.toUpperCase()); if (!c) throw fail(404, "Fundraiser not found", "NOT_FOUND"); for (const p of b.rows) { const phone = phoneOf(p.phone); await R.add(ctx, r.m._id, `pledge:${c.key}`, phone, { name: p.name ?? null, phone, amount: p.amount }); await queueWhatsApp(ctx, phone, `${r.m.name}: thank you for pledging KES ${p.amount} to ${c.d.title}. Pay any time: ${r.appUrl}/p/h/${c.key}`); } return created(OK); }),
  "GET /merchant/billing/giving/:phone": read("staff", async (ctx, r) => {
    const { year } = r.query(z.object({ year: z.coerce.number().int().min(2020).max(2100) })), phone = phoneOf(r.params.phone), u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first(), rows = [];
    if (u) for (const p of await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", u._id).gte("day", `${year}-01-01`).lte("day", `${year}-12-31`)).take(2000)) if (p.merchantId === r.m._id && p.status === "SUCCESS") rows.push({ completed_at: p.completedAt ?? null, paid_amount: kes(p.paidCents ?? p.amountCents), transaction_code: p.transactionCode ?? null, fund: (await ctx.db.get("ttCollections", p.collectionId))?.name ?? "" });
    return { phone, year, rows, total: rows.reduce((t, x) => t + x.paid_amount, 0), merchant: r.m.name };
  }),
  // ---------------- chama ----------------
  "GET /merchant/billing/chama": read("staff", async (ctx, r) => { const order = (await R.list(ctx, r.m._id, "turn")).map((x) => x.out).sort((a, b) => a.position - b.position), month = nairobiDay().slice(0, 7); let pot = 0; for (const a of (await accountsOf(ctx, r.m._id, "member")).slice(0, 300)) for (const i of await invoicesOf(ctx, a._id)) if (i.period === month) pot += i.paidCents; return { order, next: order.find((x) => !x.paid_out_at) ?? null, potThisMonth: kes(pot) }; }),
  "PUT /merchant/billing/chama": write("manage", async (ctx, r) => { const { accountIds } = r.body(z.object({ accountIds: z.array(ID).min(2).max(200) })); let position = 0; for (const x of await R.list(ctx, r.m._id, "turn")) { if (x.d.paid_out_at) position = Math.max(position, x.d.position); else await R.remove(ctx, x); } for (const id of accountIds) { const a = await accountOf(ctx, r.m._id, id); position++; await R.add(ctx, r.m._id, "turn", String(position), { position, account_id: a._id, name: a.name, phone: a.phone ?? null, reference: a.reference, paid_out_at: null, amount: null }); } return OK; }),
  // ---------------- county ----------------
  "GET /merchant/billing/reports": read("manage", async (ctx, r) => ({ items: (await R.list(ctx, r.m._id, "report")).map(({ out: { photo, ...x } }) => ({ ...x, has_photo: !!photo })) })),
  "POST /merchant/billing/reports/:id": write("manage", async (ctx, r) => { await R.save(ctx, await R.one(ctx, r.m._id, "report", r.params.id), {}, r.body(z.object({ status: z.enum(["new", "investigating", "closed"]) })).status); return OK; }),
  "GET /merchant/billing/leaderboard": read("staff", async (ctx, r) => {
    const day = nairobiDay(), by = new Map<string, { today: number; month: number; n: number }>(), items = [];
    for (const p of await ctx.db.query("ttPayments").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", r.m._id).gte("day", `${day.slice(0, 7)}-01`).lte("day", day)).take(8000)) if (p.status === "SUCCESS" && p.initiatedBy) { const n = p.paidCents ?? p.amountCents, x = by.get(p.initiatedBy) ?? { today: 0, month: 0, n: 0 }; by.set(p.initiatedBy, { today: x.today + (p.day === day ? n : 0), month: x.month + n, n: x.n + 1 }); }
    for (const s of await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", r.m._id)).take(300)) { const x = by.get(s.userId); items.push({ name: (await ctx.db.get("ttUsers", s.userId))?.name ?? "", officer_code: null, daily_target: null, today: kes(x?.today), month: kes(x?.month), collections: x?.n ?? 0 }); }
    return { items: items.sort((a, b) => b.month - a.month) };
  }),
  "POST /merchant/billing/ping": write("staff", async (ctx, r) => { const b = r.body(z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })); await R.add(ctx, r.m._id, "ping", r.userId, { ...b, name: r.user.name }); return OK; }),
  "GET /merchant/billing/heatmap": read("manage", async (ctx, r) => { const { hours } = r.query(z.object({ hours: z.coerce.number().int().min(1).max(720).default(24) })), since = new Date(Date.now() - hours * 36e5).toISOString(), recent = new Date(Date.now() - 72e5).toISOString(), cells = new Map<string, number>(), officers = new Map<string, R.Data>(); for (const p of await R.list(ctx, r.m._id, "ping", 5000)) { const x = p.out; if (x.created_at < since) break; const k = `${x.lat.toFixed(3)},${x.lng.toFixed(3)}`; cells.set(k, (cells.get(k) ?? 0) + 1); if (x.created_at > recent && !officers.has(p.key)) officers.set(p.key, { name: x.name, lat: x.lat, lng: x.lng, at: x.created_at }); } return { cells: [...cells].map(([k, n]) => ({ lat: Number(k.split(",")[0]), lng: Number(k.split(",")[1]), n })).sort((a, b) => b.n - a.n), officers: [...officers.values()] }; }),
  // ---------------- public ----------------
  "GET /p2/i/:code": read("public", async (ctx, r) => { const i = await invByCode(ctx, r.params.code), m = await ctx.db.get("ttMerchants", i.merchantId); if (i.status === "cancelled" || !m) throw fail(404, "Invoice not found", "NOT_FOUND"); const x = invoiceRow(i); return { merchant: pub(m), invoice: { code: i.code, title: i.title, customer: x.customer_name, account: i.accountId ? ((await ctx.db.get("ttInvAccounts", i.accountId))?.reference ?? null) : null, lines: x.lines, total: x.total, paid: x.paid, balance: kes(Math.max(0, i.totalCents - i.paidCents)), status: i.status, dueDate: x.due_date, consent: jsonOr<R.Data>(i.onPaid, {}).consent ?? null, phone: i.phone ? maskPhone(i.phone) : null } }; }),
  "POST /p2/i/:code#": write("public", async (ctx, r) => { const b = r.body(z.object({ phone: PHONE, amount: z.number().positive().max(1e6), name: z.string().max(80).optional(), agree: z.boolean().optional() })), i = await invByCode(ctx, r.params.code); if (jsonOr<R.Data>(i.onPaid, {}).consent && !b.agree) throw fail(400, "Please tick that you agree first", "CONSENT_REQUIRED"); return { json: {}, charge: await invPay(ctx, i, b) }; }),
  "GET /p2/plot/:till": read("public", async (ctx, r) => {
    const { ref, kind } = r.query(z.object({ ref: z.string().trim().min(1).max(40), kind: KIND.default("plot") })), m = await tillShop(ctx, r.params.till), a = await accountBy(ctx, m._id, kind, ref); if (!a) throw fail(404, "No account with that number", "NOT_FOUND");
    const inv = (await invoicesOf(ctx, a._id)).filter((i) => OPEN.includes(i.status)).map((i) => invoiceRow(i)); // names are hidden: anyone can type a plot number
    return { merchant: pub(m), account: { reference: a.reference, name: a.name.replace(/(\w)\w+/g, "$1***").slice(0, 40), group: a.groupName ?? null }, invoices: inv.map(({ code, title, total, paid, due_date }) => ({ code, title, total, paid, due_date })), balance: inv.reduce((t, i) => t + i.total - i.paid, 0) };
  }),
  "GET /p2/permit/:code": read("public", async (ctx, r) => { const p = await ctx.db.query("ttPermits").withIndex("by_code", (q) => q.eq("code", r.params.code.toUpperCase())).first(); if (!p) throw fail(404, "No permit with that number", "NOT_FOUND"); const valid = p.status === "active" && p.validTo >= nairobiDay(); return { code: p.code, kind: p.kind, label: LABEL[p.kind] ?? "permit", holder: p.holderName, issuer: (await ctx.db.get("ttMerchants", p.merchantId))?.name ?? "", details: jsonOr(p.details, {}), validFrom: p.validFrom, validTo: p.validTo, valid, status: valid ? "VALID" : p.status === "active" ? "EXPIRED" : p.status.toUpperCase() }; }),
  "GET /p2/h/:code": read("public", async (ctx, r) => { const c = await R.byCode(ctx, "campaign", r.params.code.toUpperCase(), "Page not found"), m = await ctx.db.get("ttMerchants", c.m), d = c.d; return { title: d.title, story: d.story, goal: d.goal, raised: d.raised, endsOn: d.ends_on, active: d.active, organiser: m?.name ?? "", verified: !!m?.verified, givers: d.givers, donors: d.show_names ? (await R.list(ctx, c.m, `gift:${c.key}`, 30)).map((g) => ({ name: g.d.name, amount: g.d.amount, completed_at: g.out.created_at })) : [] }; }),
  "POST /p2/h/:code#": write("public", async (ctx, r) => { const b = r.body(z.object({ phone: PHONE, amount: z.number().min(10).max(500000), name: z.string().max(80).optional() })), c = await R.byCode(ctx, "campaign", r.params.code.toUpperCase(), "Page not found"); if (!c.d.active || (c.d.ends_on && c.d.ends_on < nairobiDay())) throw fail(400, "This harambee has closed", "CLOSED"); return { json: {}, charge: (await chargeFor(ctx, await shop(ctx, c.m), { ...b, cents: cents(b.amount), label: c.d.title, refKind: "erp:campaign", refId: c._id })).charge }; }),
  "POST /p2/report/:till": write("public", async (ctx, r) => { const b = r.body(z.object({ kind: z.enum(["bribe", "extortion", "rude", "fake_officer", "other"]), message: z.string().trim().min(10).max(1500), officerCode: z.string().max(20).optional(), location: z.string().max(120).optional(), photo: z.string().max(400000).optional(), phone: PHONE.optional(), anonymous: z.boolean().default(true) })), m = await tillShop(ctx, r.params.till); await R.add(ctx, m._id, "report", randomCode(8), { kind: b.kind, message: b.message, officer_code: b.officerCode?.toUpperCase() ?? null, location: b.location ?? null, photo: b.photo ?? null, phone: !b.anonymous && b.phone ? phoneOf(b.phone) : null }, "new"); return created({ ok: true, note: "Thank you. Your report goes to the county's compliance office, not to the officer." }); }),
  "GET /p2/b/:till": read("public", async (ctx, r) => { const m = await tillShop(ctx, r.params.till), q = r.query(z.object({ date: DAY.optional().catch(undefined) })), date = q.date ?? nairobiDay(), services = []; for (const s of await R.list(ctx, m._id, "service", 50)) if (s.d.active) services.push({ id: s._id, name: s.d.name, minutes: s.d.minutes, price: s.d.price, deposit: s.d.deposit, slots: await slots(ctx, s, date) }); return { merchant: pub(m), date, services }; }),
  "POST /p2/b/:till#": write("public", async (ctx, r) => {
    const b = r.body(z.object({ serviceId: ID, startsAt: z.string().datetime({ offset: true }), phone: PHONE, name: z.string().trim().min(2).max(80), note: z.string().max(200).optional() })), m = await tillShop(ctx, r.params.till), s = await R.one(ctx, m._id, "service", b.serviceId, "Service not found"), at = new Date(b.startsAt).toISOString();
    if (!s.d.active || !(await slots(ctx, s, nairobiDay(Date.parse(at)))).includes(at)) throw fail(400, "That time was just taken. Pick another.", "SLOT_TAKEN");
    const code = "BK" + randomCode(6), phone = phoneOf(b.phone), k = await R.add(ctx, m._id, "booking", code, { code, service_id: s._id, service: s.d.name, name: b.name, phone, starts_at: at, note: b.note ?? null, deposit: s.d.deposit, paid: 0 }, s.d.deposit > 0 ? "pending" : "confirmed");
    if (s.d.deposit <= 0) { await queueWhatsApp(ctx, phone, `${m.name}: booking ${code} confirmed for ${when(at)}.`); return { json: { booking: code, confirmed: true }, charge: null }; }
    return { json: { booking: code }, charge: (await chargeFor(ctx, m, { phone, name: b.name, cents: cents(s.d.deposit), label: `Deposit: ${s.d.name}`, refKind: "erp:booking", refId: k._id })).charge };
  }),
  "GET /p2/q/:code": read("public", async (ctx, r) => {
    const q = await R.byCode(ctx, "queue", r.params.code.toUpperCase(), "Queue not found"), m = await ctx.db.get("ttMerchants", q.m), all = await inQueue(ctx, q), waiting = all.filter((x) => x.status === "waiting"), t = r.query(z.object({ t: z.string().optional() })).t, mine = t ? all.find((x) => x._id === t) : null, done = all.filter((x) => x.d.called_at && x.d.served_at).slice(-20);
    return { name: q.d.name, merchant: m?.name ?? "", verified: !!m?.verified, fee: q.d.fee, active: q.d.active, serving: all.filter((x) => x.status === "called").sort((a, b) => b.d.called_at.localeCompare(a.d.called_at)).slice(0, 4).map((x) => ({ number: x.key, counter: x.d.counter ?? null })), waiting: waiting.length, avgMinutes: done.length ? Math.round(done.reduce((s, x) => s + Date.parse(x.d.served_at) - Date.parse(x.d.called_at), 0) / done.length / 60_000) : null, mine: mine ? { number: mine.key, status: mine.status, ahead: mine.status === "waiting" ? waiting.indexOf(mine) : 0, counter: mine.d.counter ?? null } : null };
  }),
  "POST /p2/q/:code#": write("public", async (ctx, r) => {
    const b = r.body(z.object({ phone: PHONE, name: z.string().max(80).optional() })), q = await R.byCode(ctx, "queue", r.params.code.toUpperCase(), "Queue closed"); if (!q.d.active) throw fail(404, "Queue closed", "CLOSED");
    const m = await shop(ctx, q.m), phone = phoneOf(b.phone), dup = (await inQueue(ctx, q)).find((x) => x.d.phone === phone && ["waiting", "called"].includes(x.status ?? "")); if (dup) return { json: { ticketId: dup._id, number: dup.key, already: true }, charge: null };
    const seq = q.d.day === nairobiDay() ? q.d.seq + 1 : 1, number = `${q.d.prefix}${String(seq).padStart(3, "0")}`; await R.save(ctx, q, { seq, day: nairobiDay() });
    const t = await R.add(ctx, q.m, `qt:${q.key}`, number, { phone, name: b.name ?? null }, q.d.fee > 0 ? "unpaid" : "waiting"), json = { ticketId: t._id, number };
    if (q.d.fee > 0) return { json, charge: (await chargeFor(ctx, m, { phone, name: b.name, cents: cents(q.d.fee), label: `${q.d.name} ${number}`, refKind: "erp:queue", refId: t._id })).charge };
    await queueWhatsApp(ctx, phone, `${m.name}: you are number ${number} in ${q.d.name}. Live: ${r.appUrl}/p/q/${q.key}?t=${t._id}`); return { json, charge: null };
  }),
  "GET /p2/track/:code": read("public", async (ctx, r) => { const d = await R.byCode(ctx, "delivery", r.params.code.toUpperCase(), "Delivery not found"), x = d.out; return { code: d.key, status: d.status, lat: x.lat ?? null, lng: x.lng ?? null, location_at: x.location_at ?? null, created_at: x.created_at, delivered_at: x.delivered_at ?? null, business_name: (await ctx.db.get("ttMerchants", d.m))?.name ?? "", rider: x.rider ?? null, rider_phone: d.status === "on_the_way" ? x.rider_phone ?? null : null }; }),
  "POST /p2/rider/:code": write("public", async (ctx, r) => { const b = r.body(z.object({ k: z.string().max(80), status: z.enum(["picked", "on_the_way", "delivered"]).optional(), lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional() })), d = await R.byCode(ctx, "delivery", r.params.code.toUpperCase(), "Delivery not found"); if (!d.d.k || d.d.k !== b.k) throw fail(404, "Delivery not found", "NOT_FOUND"); await R.save(ctx, d, { ...(b.lat !== undefined && b.lng !== undefined ? { lat: b.lat, lng: b.lng, location_at: nowIso() } : {}), ...(b.status === "delivered" ? { delivered_at: nowIso() } : {}) }, b.status ?? d.status); return OK; }),
};
export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** Bill up to 200 accounts that have no bill yet for this period. routes.ts repeats it until none are left. */
export const billSome = internalMutation({
  args: { merchantId: v.id("ttMerchants"), userId: v.id("ttUsers"), bodyJson: v.string(), appUrl: v.string() },
  handler: async (ctx, a): Promise<number> => {
    const p = billShape.safeParse(JSON.parse(a.bodyJson)); if (!p.success) throw fail(400, p.error.issues[0]?.message ?? "Check the form", "VALIDATION");
    const b = p.data, m = await shop(ctx, a.merchantId); let n = 0;
    for (const x of await accountsOf(ctx, m._id, b.kind)) {
      if (n >= 200) break;
      const amount = b.amount ?? kes(x.recurringCents); if (!x.active || !(amount > 0) || (b.group && x.groupName !== b.group)) continue;
      if ((await ctx.db.query("ttInvoices").withIndex("by_accountId", (q) => q.eq("accountId", x._id)).order("desc").take(60)).some((i) => i.period === b.period && i.status !== "cancelled")) continue;
      const i = await createInvoice(ctx, m._id, { account: x, title: `${b.title} — ${x.name} (${x.reference})`, lines: [{ label: b.title, amount, qty: 1 }], dueDate: b.dueDate, period: b.period, userId: a.userId }); n++;
      if (b.sms) await sendInvoice(ctx, i, m.name, a.appUrl);
    }
    return n;
  },
});