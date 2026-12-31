/** General tools for everyone: terms, support, receipts, refunds asked for, favourites, offers, map, set-up steps, two-admin approvals. Rules from server/src/routes/v6.js. */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { queueWhatsApp } from "../core/reawap";
import { checkPhoto } from "../client";
import { billOut } from "../wallet/data";
import { logActivity } from "../business/team";
import { fail, formatKes, jsonOr, kes, nairobiDay } from "../kit";
import { inMs, normalizePhone, nowIso, randomCode } from "../lib";

const HOURS = "Mon–Sat 7am–9pm";
const ID = z.string().min(5).max(64);
const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const iso = (d: { _creationTime: number }) => new Date(d._creationTime).toISOString();
const audit = (ctx: MutationCtx, userId: Id<"ttUsers">, action: string, entity: string, entityId: string, meta?: object) => ctx.db.insert("ttAudit", { userId, action, entity, entityId, meta: meta ? JSON.stringify(meta) : undefined });
async function tell(ctx: MutationCtx, userId: Id<"ttUsers">, title: string, body: string, link: string) {
  await ctx.db.insert("ttNotices", { userId, title, body, link });
  const u = await ctx.db.get("ttUsers", userId);
  if (u) await queueWhatsApp(ctx, u.phone, `Jamii: ${title}. ${body}`);
}
const gone = () => fail(404, "Not found", "NOT_FOUND");
async function myPayment(ctx: QueryCtx, r: Ask, id: string) {
  const pid = ctx.db.normalizeId("ttPayments", id);
  const p = pid ? await ctx.db.get("ttPayments", pid) : null;
  if (!p || p.clientId !== r.userId) throw fail(404, "Payment not found", "NOT_FOUND");
  return p;
}
async function myBill(ctx: QueryCtx, r: Ask) {
  const id = ctx.db.normalizeId("ttWalletSavedBills", r.params.id);
  const b = id ? await ctx.db.get("ttWalletSavedBills", id) : null;
  if (!b || b.ownerId !== r.userId) throw gone();
  return b;
}
const latestDoc = (ctx: QueryCtx, kind: string) => ctx.db.query("ttAdminLegal").withIndex("by_kind", (q) => q.eq("kind", kind)).order("desc").first();
const myPayments = (ctx: QueryCtx, r: Ask, from = "", to = "9999") => ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", r.userId).gte("day", from).lte("day", to)).take(5000);
const noteFor = (ctx: QueryCtx, id: Id<"ttPayments">) => ctx.db.query("ttClientReceipts").withIndex("by_paymentId", (q) => q.eq("paymentId", id)).first();

const ticketOut = (t: Doc<"ttAdminTickets">) => ({ id: t._id, ticket_no: t.ticketNo, subject: t.subject, status: t.status, priority: t.priority, payment_id: t.paymentId ?? null, merchant_id: t.merchantId ?? null, created_at: iso(t), updated_at: t.updatedAt });
async function ticket(ctx: QueryCtx, r: Ask) {
  const id = ctx.db.normalizeId("ttAdminTickets", r.params.id);
  const t = id ? await ctx.db.get("ttAdminTickets", id) : null;
  const staff = r.user.roles.includes("admin");
  if (!t || (t.userId !== r.userId && !staff)) throw gone();
  return { t, staff: staff && t.userId !== r.userId };
}
const offerOut = (o: Doc<"ttBusinessOffers">) => ({ id: o._id, title: o.title, body: o.body ?? null, ends_on: o.endsOn ?? null, active: o.active, created_at: iso(o) });

const ACTIONS = ["business.suspend", "business.activate", "user.suspend", "user.2fa_off"] as const;

export const handlers: Handlers = {
  // ---------------- terms and data protection ----------------
  "GET /v6/legal/:kind": read("public", async (ctx, r) => {
    const d = await latestDoc(ctx, r.params.kind);
    if (!d) throw fail(404, "Not published yet", "NOT_FOUND");
    return { kind: d.kind, version: d.version, title: d.title, body: d.body, published_at: iso(d) };
  }),
  "GET /v6/legal-status": read("user", async (ctx, r) => {
    const mine = await ctx.db.query("ttAdminConsents").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(100);
    const need = [];
    for (const kind of ["terms", "privacy", ...(r.user.roles.includes("merchant") ? ["merchant_terms"] : [])]) {
      const d = await latestDoc(ctx, kind);
      if (d && !mine.some((c) => c.kind === kind && c.version === d.version)) need.push({ kind, version: d.version, title: d.title });
    }
    return { need };
  }),
  "POST /v6/legal/accept": write("user", async (ctx, r) => {
    const { items } = r.body(z.object({ items: z.array(z.object({ kind: z.string().max(30), version: z.string().max(20) })).min(1).max(5) }));
    const mine = await ctx.db.query("ttAdminConsents").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(100);
    for (const i of items) {
      if ((await latestDoc(ctx, i.kind))?.version !== i.version) throw fail(400, "These terms changed. Read the new version.", "OLD_VERSION");
      if (!mine.some((c) => c.kind === i.kind && c.version === i.version)) await ctx.db.insert("ttAdminConsents", { userId: r.userId, ...i });
    }
    return { ok: true };
  }),
  "POST /v6/admin/legal": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ kind: z.enum(["terms", "privacy", "merchant_terms"]), version: z.string().min(1).max(20), title: z.string().min(1).max(120), body: z.string().min(50).max(100000) }));
    if ((await ctx.db.query("ttAdminLegal").withIndex("by_kind", (q) => q.eq("kind", b.kind)).take(200)).some((d) => d.version === b.version)) throw fail(400, "That version exists. Use a new version number.", "EXISTS");
    await ctx.db.insert("ttAdminLegal", b);
    await audit(ctx, r.userId, "legal.publish", "legal", b.kind, { version: b.version });
    return created({ ok: true, note: "Everyone is asked to accept the new version next time they open the app." });
  }),
  "GET /v6/admin/processing": read("admin", async (ctx) => ({
    items: (await ctx.db.query("ttAdminProcessing").take(300)).sort((a, b) => a.activity.localeCompare(b.activity)).map((p) => ({ id: p._id, activity: p.activity, purpose: p.purpose, data_categories: p.dataCategories, lawful_basis: p.lawfulBasis, retention: p.retention, recipients: p.recipients ?? null, safeguards: p.safeguards ?? null })),
  })),
  "POST /v6/admin/processing": write("admin", async (ctx, r) => {
    await ctx.db.insert("ttAdminProcessing", r.body(z.object({ activity: z.string().min(2).max(100), purpose: z.string().max(300), dataCategories: z.string().max(300), lawfulBasis: z.string().max(100), retention: z.string().max(100), recipients: z.string().max(300).optional(), safeguards: z.string().max(300).optional() })));
    return created({ ok: true });
  }),

  // ---------------- support desk ----------------
  "GET /v6/support": read("user", async (ctx, r) => {
    const items = [];
    for (const t of await ctx.db.query("ttAdminTickets").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(50))
      items.push({ ...ticketOut(t), last: (await ctx.db.query("ttAdminMessages").withIndex("by_ticketId", (q) => q.eq("ticketId", t._id)).order("desc").first())?.body ?? null });
    return { hours: HOURS, items: items.sort((a, b) => b.updated_at.localeCompare(a.updated_at)) };
  }),
  "POST /v6/support": write("user", async (ctx, r) => {
    const b = r.body(z.object({ subject: z.string().trim().min(3).max(120), message: z.string().trim().min(3).max(3000), paymentId: ID.optional(), merchantId: ID.optional() }));
    const open = (await ctx.db.query("ttAdminTickets").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(20)).filter((t) => t._creationTime > Date.now() - 864e5);
    if (open.length >= 10) throw fail(429, "You opened many tickets today. Reply on one of them instead.", "THROTTLED");
    const mid = b.merchantId ? ctx.db.normalizeId("ttMerchants", b.merchantId) : null;
    const member = mid ? await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", mid).eq("userId", r.userId)).first() : null;
    const p = b.paymentId ? await myPayment(ctx, r, b.paymentId) : null;
    const id = await ctx.db.insert("ttAdminTickets", { ticketNo: "TT" + randomCode(7), userId: r.userId, merchantId: member?.merchantId, subject: b.subject, paymentId: p?._id, priority: member || p ? "high" : "normal", status: "open", updatedAt: nowIso() });
    await ctx.db.insert("ttAdminMessages", { ticketId: id, fromId: r.userId, staff: false, body: b.message });
    const t = await ctx.db.get("ttAdminTickets", id);
    return created({ ticket: t && ticketOut(t) });
  }),
  "GET /v6/support/:id": read("user", async (ctx, r) => {
    const { t } = await ticket(ctx, r);
    const messages = [];
    for (const m of await ctx.db.query("ttAdminMessages").withIndex("by_ticketId", (q) => q.eq("ticketId", t._id)).take(500)) messages.push({ id: m._id, body: m.body, from_staff: m.staff, name: m.staff ? "Jamii support" : (await ctx.db.get("ttUsers", m.fromId))?.name ?? null, created_at: iso(m) });
    return { ticket: ticketOut(t), messages };
  }),
  "POST /v6/support/:id": write("user", async (ctx, r) => {
    const b = r.body(z.object({ message: z.string().trim().max(3000).optional(), close: z.boolean().optional() }));
    const { t, staff } = await ticket(ctx, r);
    if (b.message) await ctx.db.insert("ttAdminMessages", { ticketId: t._id, fromId: r.userId, staff, body: b.message });
    await ctx.db.patch("ttAdminTickets", t._id, { updatedAt: nowIso(), status: b.close ? "closed" : staff ? "answered" : "open", assignedTo: t.assignedTo ?? (staff ? r.userId : undefined) });
    if (staff && b.message) await tell(ctx, t.userId, `Support replied on ticket ${t.ticketNo}`, "Open the app to read it.", "/support");
    return { ok: true };
  }),
  "GET /v6/admin/support": read("admin", async (ctx, r) => {
    const { status } = r.query(z.object({ status: z.enum(["open", "answered", "closed"]).default("open") }));
    const items = [];
    for (const t of await ctx.db.query("ttAdminTickets").withIndex("by_status_and_updatedAt", (q) => q.eq("status", status)).take(200)) {
      const u = await ctx.db.get("ttUsers", t.userId);
      items.push({ ...ticketOut(t), name: u?.name ?? null, phone: u?.phone ?? null, business_name: t.merchantId ? (await ctx.db.get("ttMerchants", t.merchantId))?.name ?? null : null, hours_waiting: Math.round((Date.now() - Date.parse(t.updatedAt)) / 360_000) / 10 });
    }
    return { items: items.sort((a, b) => Number(b.priority === "high") - Number(a.priority === "high")) };
  }),

  // ---------------- saved bills: reminders and sharing ----------------
  "PUT /v6/me/bills/:id/reminder": write("user", async (ctx, r) => {
    const { day } = r.body(z.object({ day: z.number().int().min(1).max(28).nullable() }));
    await ctx.db.patch("ttWalletSavedBills", (await myBill(ctx, r))._id, { reminderDay: day ?? undefined });
    return { ok: true };
  }),
  "POST /v6/me/bills/:id/share": write("user", async (ctx, r) => {
    const { phone } = r.body(z.object({ phone: z.string().max(20) }));
    const b = await myBill(ctx, r);
    let p: string;
    try { p = normalizePhone(phone); } catch { throw fail(400, "Enter a valid Kenyan phone number", "PHONE_INVALID"); }
    const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", p)).first();
    if (!u?.pinHash) throw fail(400, "That person is not on Jamii yet — invite them first", "NOT_FOUND");
    if (u._id === r.userId) throw fail(400, "That is your own number", "VALIDATION");
    if (!(await ctx.db.query("ttWalletBillShares").withIndex("by_billId_and_userId", (q) => q.eq("billId", b._id).eq("userId", u._id)).first())) {
      await ctx.db.insert("ttWalletBillShares", { billId: b._id, userId: u._id });
      await tell(ctx, u._id, `${r.user.name} shared the bill "${b.nickname}" with you`, "You can now pay it in one tap.", "/bills");
    }
    return { ok: true };
  }),
  "GET /v6/me/shared-bills": read("user", async (ctx, r) => {
    const items = [];
    for (const s of await ctx.db.query("ttWalletBillShares").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(50)) {
      const b = await ctx.db.get("ttWalletSavedBills", s.billId);
      if (b?.ownerId) items.push({ ...billOut(b, b.merchantId ? (await ctx.db.get("ttMerchants", b.merchantId))?.name : null), owner: (await ctx.db.get("ttUsers", b.ownerId))?.name ?? null });
    }
    return { items };
  }),

  // ---------------- favourites, receipts, spending ----------------
  "GET /v6/me/favourites": read("user", async (ctx, r) => {
    const items = [];
    for (const f of await ctx.db.query("ttClientFavourites").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", r.userId)).take(100)) {
      const m = await ctx.db.get("ttMerchants", f.merchantId);
      if (m) items.push({ id: m._id, business_name: m.name, till_code: m.tillCode ?? null, verified: m.verified, location: m.location ?? null });
    }
    return { items };
  }),
  "POST /v6/me/favourites/:merchantId": write("user", async (ctx, r) => {
    const { on } = r.body(z.object({ on: z.boolean() }));
    const id = ctx.db.normalizeId("ttMerchants", r.params.merchantId);
    if (!id || !(await ctx.db.get("ttMerchants", id))) throw gone();
    const f = await ctx.db.query("ttClientFavourites").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", r.userId).eq("merchantId", id)).first();
    if (on && !f) await ctx.db.insert("ttClientFavourites", { userId: r.userId, merchantId: id });
    if (!on && f) await ctx.db.delete("ttClientFavourites", f._id);
    return { ok: true };
  }),
  "PUT /v6/me/receipts/:paymentId": write("user", async (ctx, r) => {
    const b = r.body(z.object({ note: z.string().max(500).nullable().optional(), photo: z.string().max(400000).nullable().optional(), category: z.string().max(30).nullable().optional(), warrantyUntil: DAY.nullable().optional() }));
    const p = await myPayment(ctx, r, r.params.paymentId);
    if (b.photo) checkPhoto(b.photo);
    const old = await noteFor(ctx, p._id);
    const row = { note: b.note ?? old?.note, photo: b.photo ?? old?.photo, category: b.category ?? old?.category, warrantyUntil: b.warrantyUntil ?? old?.warrantyUntil };
    if (old) await ctx.db.patch("ttClientReceipts", old._id, row);
    else await ctx.db.insert("ttClientReceipts", { userId: r.userId, paymentId: p._id, ...row });
    return { ok: true };
  }),
  "GET /v6/me/spending": read("user", async (ctx, r) => {
    const { month } = r.query(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }));
    const acc = new Map<string, { cents: number; n: number }>();
    for (const p of await myPayments(ctx, r, `${month}-01`, `${month}-31`)) {
      if (p.status !== "SUCCESS" || p.isTraining || p.refundStatus === "refunded") continue;
      const c = (await noteFor(ctx, p._id))?.category ?? (await ctx.db.get("ttMerchants", p.merchantId))?.category ?? "other";
      const a = acc.get(c) ?? { cents: 0, n: 0 };
      acc.set(c, { cents: a.cents + (p.paidCents ?? p.amountCents), n: a.n + 1 });
    }
    return { items: [...acc].map(([category, a]) => ({ category, total: kes(a.cents), n: a.n })).sort((a, b) => b.total - a.total) };
  }),
  "GET /v6/me/warranties": read("user", async (ctx, r) => {
    const items = [];
    for (const n of await ctx.db.query("ttClientReceipts").withIndex("by_userId_and_warrantyUntil", (q) => q.eq("userId", r.userId).gt("warrantyUntil", "")).take(100)) {
      const p = await ctx.db.get("ttPayments", n.paymentId);
      if (p) items.push({ payment_id: p._id, note: n.note ?? null, photo: n.photo ?? null, category: n.category ?? null, warranty_until: n.warrantyUntil ?? null, paid_amount: kes(p.paidCents ?? p.amountCents), completed_at: p.completedAt ?? null, business_name: (await ctx.db.get("ttMerchants", p.merchantId))?.name ?? null });
    }
    return { items };
  }),
  /** Rows for the CSV file (admin/routes.ts writes the file). */
  "GET /v6/me/export.csv": read("user", async (ctx, r) => {
    const rows = [];
    for (const p of (await myPayments(ctx, r)).filter((x) => x.status === "SUCCESS")) {
      const n = await noteFor(ctx, p._id);
      const m = await ctx.db.get("ttMerchants", p.merchantId);
      rows.push([p.completedAt ?? iso(p), m?.name ?? "", String(kes(p.paidCents ?? p.amountCents)), p.transactionCode ?? "", p.ticketNo ?? "", n?.category ?? m?.category ?? "", n?.note ?? ""]);
    }
    return { rows };
  }),
  "PUT /v6/me/locale": write("user", async (ctx, r) => {
    const { locale } = r.body(z.object({ locale: z.enum(["en", "sw", "so", "ki", "luo"]) }));
    await ctx.db.patch("ttUsers", r.userId, { locale, lang: locale === "en" || locale === "sw" ? locale : r.user.lang });
    return { ok: true };
  }),

  // ---------------- asking for a refund, rating staff ----------------
  "POST /v6/me/refund-requests": write("user", async (ctx, r) => {
    const b = r.body(z.object({ paymentId: ID, reason: z.string().trim().min(5).max(500) }));
    const p = await myPayment(ctx, r, b.paymentId);
    if (p.status !== "SUCCESS" || p.isTraining || p.refundStatus || p._creationTime < Date.now() - 30 * 864e5) throw fail(400, "This payment can’t be refunded from the app (older than 30 days or already refunded)", "NOT_REFUNDABLE");
    if (await ctx.db.query("ttBusinessRefundRequests").withIndex("by_paymentId", (q) => q.eq("paymentId", p._id)).first()) throw fail(400, "You already asked for a refund on this payment", "EXISTS");
    await ctx.db.insert("ttBusinessRefundRequests", { paymentId: p._id, userId: r.userId, merchantId: p.merchantId, reason: b.reason, status: "open" });
    const m = await ctx.db.get("ttMerchants", p.merchantId);
    if (m) await tell(ctx, m.ownerId, "A customer asked for a refund", `${formatKes(p.paidCents ?? p.amountCents)}. Approve or decline it in Grow > Refund requests. It comes from your wallet only if you approve.`, "/merchant/grow");
    return created({ ok: true });
  }),
  "POST /v6/me/rate-staff": write("user", async (ctx, r) => {
    const b = r.body(z.object({ paymentId: ID, rating: z.number().int().min(1).max(5) }));
    const p = await myPayment(ctx, r, b.paymentId);
    const staffId = p.staffUserId ?? p.initiatedBy;
    if (p.status !== "SUCCESS" || !staffId || staffId === r.userId) throw gone();
    const old = await ctx.db.query("ttBusinessStaffRatings").withIndex("by_paymentId", (q) => q.eq("paymentId", p._id)).first();
    if (old) await ctx.db.patch("ttBusinessStaffRatings", old._id, { rating: b.rating });
    else await ctx.db.insert("ttBusinessStaffRatings", { paymentId: p._id, staffId, merchantId: p.merchantId, rating: b.rating });
    return { ok: true };
  }),
  "GET /v6/me/offers": read("user", async (ctx, r) => {
    const fav = new Set((await ctx.db.query("ttClientFavourites").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", r.userId)).take(200)).map((f) => f.merchantId));
    const items = [];
    for (const o of await ctx.db.query("ttBusinessOffers").withIndex("by_active", (q) => q.eq("active", true)).order("desc").take(200)) {
      const m = await ctx.db.get("ttMerchants", o.merchantId);
      if (m?.status === "active" && (!o.endsOn || o.endsOn >= nairobiDay())) items.push({ ...offerOut(o), business_name: m.name, till_code: m.tillCode ?? null, verified: m.verified, fav: fav.has(m._id) });
    }
    return { items: items.sort((a, b) => Number(b.fav) - Number(a.fav)).slice(0, 30) };
  }),
  "GET /v6/map": read("public", async (ctx, r) => {
    const q = r.query(z.object({ lat: z.coerce.number().optional(), lng: z.coerce.number().optional(), q: z.string().max(40).optional() }));
    const want = q.q?.toLowerCase();
    const far = (m: Doc<"ttMerchants">) => (q.lat === undefined || q.lng === undefined ? 0 : ((m.lat ?? 0) - q.lat) ** 2 + ((m.lng ?? 0) - q.lng) ** 2);
    const rows = (await ctx.db.query("ttMerchants").withIndex("by_status", (x) => x.eq("status", "active")).take(5000)).filter((m) => m.onMap && m.lat !== undefined && m.kind !== "temporary" && (!want || `${m.name} ${m.category ?? ""}`.toLowerCase().includes(want)));
    return { items: rows.sort((a, b) => far(a) - far(b)).slice(0, 300).map((m) => ({ business_name: m.name, kind: m.kind, category: m.category ?? null, location: m.location ?? null, lat: m.lat, lng: m.lng, verified: m.verified, till_code: m.tillCode ?? null, slug: m.slug ?? null })) };
  }),
  "GET /v6/training-videos": read("user", async (ctx, r) => {
    const { audience } = r.query(z.object({ audience: z.string().max(20).default("agent") }));
    return { items: (await ctx.db.query("ttAdminVideos").take(200)).filter((x) => r.user.roles.includes("admin") || [audience, "all"].includes(x.audience)).map((x) => ({ id: x._id, title: x.title, url: x.url, audience: x.audience, minutes: x.minutes ?? null })) };
  }),
  "POST /v6/admin/training-videos": write("admin", async (ctx, r) => {
    await ctx.db.insert("ttAdminVideos", r.body(z.object({ title: z.string().min(2).max(100), url: z.string().url().regex(/^https:\/\//, "Use an https link"), audience: z.enum(["agent", "cashier", "officer", "merchant", "all"]), minutes: z.number().int().optional() })));
    return created({ ok: true });
  }),

  // ---------------- the business side ----------------
  "POST /v6/biz/kit-orders": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ items: z.array(z.object({ item: z.enum(["qr_stand", "stickers", "a5_poster", "nfc_sticker", "receipt_paper"]), qty: z.number().int().min(1).max(50) })).min(1).max(5), address: z.string().min(5).max(200) }));
    await ctx.db.insert("ttAdminKitOrders", { merchantId: r.m._id, items: JSON.stringify(b.items), address: b.address, status: "new" });
    return created({ ok: true, note: "Free for your first kit. We deliver in 2–5 days." });
  }),
  "GET /v6/biz/offers": read("staff", async (ctx, r) => ({ items: (await ctx.db.query("ttBusinessOffers").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(100)).map(offerOut) })),
  "POST /v6/biz/offers": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ title: z.string().trim().min(3).max(80), body: z.string().max(300).optional(), endsOn: DAY.optional().or(z.literal("")) }));
    await ctx.db.insert("ttBusinessOffers", { merchantId: r.m._id, title: b.title, body: b.body || undefined, endsOn: b.endsOn || undefined, active: true });
    return created({ ok: true });
  }),
  "POST /v6/biz/offers/:id/toggle": write("manage", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttBusinessOffers", r.params.id);
    const o = id ? await ctx.db.get("ttBusinessOffers", id) : null;
    if (!o || o.merchantId !== r.m._id) throw gone();
    await ctx.db.patch("ttBusinessOffers", o._id, { active: !o.active });
    return { ok: true };
  }),
  "PUT /v6/biz/location": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ lat: z.number().min(-5).max(5.1), lng: z.number().min(33).max(42.5), onMap: z.boolean().default(true) }));
    await ctx.db.patch("ttMerchants", r.m._id, b);
    return { ok: true };
  }),
  "PUT /v6/biz/test-mode": write("owner", async (ctx, r) => {
    const { on } = r.body(z.object({ on: z.boolean() }));
    await ctx.db.patch("ttMerchants", r.m._id, { testMode: on });
    await audit(ctx, r.userId, on ? "merchant.test_on" : "merchant.test_off", "merchant", r.m._id);
    return { ok: true, note: on ? "New collections are created in training mode (no real money)." : "Live: new collections take real payments." };
  }),
  "GET /v6/biz/onboarding": read("staff", async (ctx, r) => {
    const cs = await ctx.db.query("ttCollections").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", r.m._id)).take(1000);
    const staff = await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", r.m._id)).take(2);
    const steps: Array<[string, string, boolean]> = [
      ["wallet", "Jamii Wallet opened (KYC)", !!r.m.waasAccount], ["staff", "Staff added", staff.length > 1], ["collection", "First collection created", cs.some((c) => !c.systemKind)], ["training", "Training payment done", cs.some((c) => c.isTraining && c.paidCount)],
      ["live", "First real payment", cs.some((c) => !c.isTraining && c.paidCount)], ["location", "Shop location on the map", r.m.lat !== undefined], ["poster", "Pay-me poster printed", !!r.m.onboarding?.includes("poster")],
    ];
    return { steps: steps.map(([key, label, ok]) => ({ key, label, ok })), percent: Math.round((steps.filter((s) => s[2]).length / steps.length) * 100) };
  }),
  "POST /v6/biz/onboarding/:key": write("staff", async (ctx, r) => {
    if (r.params.key !== "poster") throw fail(400, "This step ticks itself", "VALIDATION");
    await ctx.db.patch("ttMerchants", r.m._id, { onboarding: [...new Set([...(r.m.onboarding ?? []), "poster"])] });
    return { ok: true };
  }),
  "GET /v6/biz/refund-requests": read("staff", async (ctx, r) => {
    const items = [];
    for (const q of await ctx.db.query("ttBusinessRefundRequests").withIndex("by_merchantId", (x) => x.eq("merchantId", r.m._id)).order("desc").take(100)) {
      const p = await ctx.db.get("ttPayments", q.paymentId);
      items.push({ id: q._id, payment_id: q.paymentId, reason: q.reason, status: q.status, response: q.response ?? null, created_at: iso(q), decided_at: q.decidedAt ?? null, paid_amount: kes(p?.paidCents ?? p?.amountCents), transaction_code: p?.transactionCode ?? null, ticket_no: p?.ticketNo ?? null, name: (await ctx.db.get("ttUsers", q.userId))?.name ?? null });
    }
    return { items: items.sort((a, b) => Number(b.status === "open") - Number(a.status === "open")) };
  }),
  "GET /v6/biz/staff-ratings": read("staff", async (ctx, r) => {
    const acc = new Map<Id<"ttUsers">, number[]>();
    for (const s of await ctx.db.query("ttBusinessStaffRatings").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(5000)) acc.set(s.staffId, [...(acc.get(s.staffId) ?? []), s.rating]);
    const items = [];
    for (const [id, x] of acc) items.push({ name: (await ctx.db.get("ttUsers", id))?.name ?? null, avg: Math.round((x.reduce((a, b) => a + b, 0) / x.length) * 100) / 100, n: x.length });
    return { items: items.sort((a, b) => b.avg - a.avg) };
  }),
  "GET /v6/biz/export": read("staff", async (ctx, r) => {
    if (r.role !== "owner") throw fail(403, "Only the owner can do this", "FORBIDDEN");
    const payments = await ctx.db.query("ttPayments").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", r.m._id)).order("desc").take(6000);
    const cs = await ctx.db.query("ttCollections").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", r.m._id)).take(2000);
    return {
      exportedAt: nowIso(), business: { name: r.m.name, till: r.m.tillCode ?? null, wallet: r.m.waasAccount ?? null }, complete: payments.length < 6000, note: payments.length < 6000 ? null : "Newest 6,000 payments. Use the collection reports for older ones.",
      payments: payments.map((p) => ({ created_at: iso(p), completed_at: p.completedAt ?? null, phone: p.phone, amount: kes(p.amountCents), paid_amount: p.paidCents === undefined ? null : kes(p.paidCents), status: p.status, transaction_code: p.transactionCode ?? null, ticket_no: p.ticketNo ?? null, source: p.source, refund: p.refundStatus ?? null })),
      collections: cs.map((c) => ({ name: c.name, kind: c.kind, price: kes(c.priceCents), status: c.status, created_at: iso(c) })),
    };
  }),

  // ---------------- two admins for sensitive actions ----------------
  "POST /v6/admin/requests": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ action: z.string().max(40), payload: z.record(z.string().max(100)), reason: z.string().trim().min(5).max(300) }));
    if (!(ACTIONS as readonly string[]).includes(b.action)) throw fail(400, "This action is not available yet", "NOT_MOVED_YET");
    const ok = b.action.startsWith("user.") ? b.payload.userId && ctx.db.normalizeId("ttUsers", b.payload.userId) : b.payload.merchantId && ctx.db.normalizeId("ttMerchants", b.payload.merchantId);
    if (!ok) throw fail(400, "Choose who this is for", "VALIDATION");
    const id = await ctx.db.insert("ttAdminRequests", { action: b.action, payload: JSON.stringify(b.payload), reason: b.reason, status: "pending", requestedBy: r.userId });
    await audit(ctx, r.userId, "admin.request", "admin_request", id, { action: b.action });
    return created({ id, note: "A second Jamii admin must approve this." });
  }),
  "GET /v6/admin/requests": read("admin", async (ctx) => {
    const items = [];
    for (const a of await ctx.db.query("ttAdminRequests").order("desc").take(100))
      items.push({ id: a._id, action: a.action, payload: { ...jsonOr<object>(a.payload, {}), reason: a.reason }, status: a.status, created_at: iso(a), requested_by: (await ctx.db.get("ttUsers", a.requestedBy))?.name ?? null, decided_by: a.decidedBy ? (await ctx.db.get("ttUsers", a.decidedBy))?.name ?? null : null });
    return { items };
  }),
  "POST /v6/admin/requests/:id": write("admin", async (ctx, r) => {
    const { approve } = r.body(z.object({ approve: z.boolean() }));
    const id = ctx.db.normalizeId("ttAdminRequests", r.params.id);
    const a = id ? await ctx.db.get("ttAdminRequests", id) : null;
    if (a?.status !== "pending") throw gone();
    if (a.requestedBy === r.userId && approve) throw fail(403, "A different admin must approve", "FORBIDDEN");
    if (approve) {
      const p = jsonOr<{ merchantId?: string; userId?: string }>(a.payload, {});
      if (a.action.startsWith("user.")) {
        const uid = ctx.db.normalizeId("ttUsers", p.userId ?? "");
        if (!uid || !(await ctx.db.get("ttUsers", uid))) throw gone();
        await ctx.db.patch("ttUsers", uid, a.action === "user.suspend" ? { status: "suspended" } : { totpOn: undefined, totpSecret: undefined }); // 2fa_off: they lost the phone with the authenticator app
      } else {
        const mid = ctx.db.normalizeId("ttMerchants", p.merchantId ?? "");
        const m = mid ? await ctx.db.get("ttMerchants", mid) : null;
        if (!m) throw gone();
        if (a.action === "business.activate" && !m.waasAccount) throw fail(400, "Open the business’s Jamii Wallet first", "NO_WALLET");
        await ctx.db.patch("ttMerchants", m._id, { status: a.action === "business.activate" ? "active" : "suspended" });
      }
    }
    await ctx.db.patch("ttAdminRequests", a._id, { status: approve ? "approved" : "rejected", decidedBy: r.userId });
    await audit(ctx, r.userId, approve ? "admin.request_approve" : "admin.request_reject", "admin_request", a._id, { action: a.action });
    return { ok: true };
  }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** A manager answers a refund request. Approving reserves it first, so it can't be sent twice. */
export const decideRefund = internalMutation({
  args: { merchantId: v.id("ttMerchants"), userId: v.id("ttUsers"), id: v.string(), approve: v.boolean(), response: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttBusinessRefundRequests", a.id);
    const q = id ? await ctx.db.get("ttBusinessRefundRequests", id) : null;
    const m = await ctx.db.get("ttMerchants", a.merchantId);
    const p = q ? await ctx.db.get("ttPayments", q.paymentId) : null;
    if (!q || !m || !p || q.merchantId !== m._id || q.status !== "open") throw gone();
    if (!a.approve) {
      await ctx.db.patch("ttBusinessRefundRequests", q._id, { status: "declined", response: a.response, decidedAt: nowIso() });
      await tell(ctx, q.userId, `${m.name} declined your refund request`, `${a.response ? a.response + ". " : ""}You can contact Jamii support.`, "/support");
      return null;
    }
    if (p.refKind === "bills:pay") throw fail(400, "Refund this one on the bill itself (Bills → the bill → Refund)", "USE_BILL");
    if (p.refundStatus) throw fail(400, "This payment was already refunded", "REFUNDED");
    if (!m.waasAccount) throw fail(400, "This business has no Jamii Wallet yet", "NO_WALLET");
    const cents = p.paidCents ?? p.amountCents;
    await ctx.db.patch("ttBusinessRefundRequests", q._id, { status: "sending", response: a.response });
    await ctx.db.patch("ttPayments", p._id, { refundStatus: "sending" });
    await logActivity(ctx, m._id, a.userId, "refund.approve", { amount: formatKes(cents) });
    return { id: q._id, senderAccount: m.waasAccount, receiverNumber: p.phone, channel: p.networkCode === "wallet" ? "0" : p.networkCode, amountKes: kes(cents) };
  },
});

/** Move an account to a new number: both numbers must be proven by WhatsApp. Prompts pause for 24 hours. */
export const changePhone = internalMutation({
  args: { userId: v.id("ttUsers"), phone: v.string() },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u) throw gone();
    if (await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", a.phone)).first()) throw fail(400, "That number already has a Jamii account", "EXISTS");
    await ctx.db.patch("ttUsers", u._id, { phone: a.phone, phoneProof: "whatsapp", phoneVerifiedAt: nowIso(), pausedUntil: inMs(864e5) });
    await audit(ctx, u._id, "client.phone_change", "user", u._id, { from: u.phone.slice(-4), to: a.phone.slice(-4) });
    await queueWhatsApp(ctx, u.phone, "Jamii: your account moved to a new number. Prompts are paused for 24 hours for safety. Call support if this was not you.");
    return null;
  },
});

export const billReminders = internalMutation({
  args: {},
  handler: async (ctx) => {
    const day = Number(nairobiDay().slice(8));
    const month = nairobiDay().slice(0, 7);
    for (const b of await ctx.db.query("ttWalletSavedBills").withIndex("by_reminderDay", (q) => q.eq("reminderDay", day)).take(900))
      if (b.ownerId && !(b.lastPaidAt ?? "").startsWith(month)) await tell(ctx, b.ownerId, `Time to pay "${b.nickname}"`, "Open Jamii to pay it in one tap.", "/bills");
    return null;
  },
});