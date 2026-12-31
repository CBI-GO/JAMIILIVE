/** Jamii "business" HTTP routes: the business, staff, wallet, collections, links, repeat payments, reviews and public pay pages. */
import { z } from "zod";
import type { ActionCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import type { Handler, Routes } from "../kit";
import { parse, queryObject, requireMerchant, requireUser, toCents } from "../kit";
import { HttpError, bad, normalizePhone, randomToken } from "../lib";
import { charge, reprompt } from "../core/charge";
import type { ChargeInput } from "../core/charge";
import { checkCode, sendCode } from "../core/codes";
import { startMoneyOut } from "../core/moneyOut";
import * as olefi from "../core/olefi";
import { appUrl } from "../wallet/routes";
import { STEPS, TYPES, handlers as accountHandlers } from "./accounts";
import { catalog } from "./catalog";
import { COUNTIES, DAY, PAPER_KEYS, papersFor } from "./papers";
import { paperHandlers } from "./data";
import { randomCode } from "../lib";
import { handlers as teamHandlers } from "./team";
import { routesFrom } from "../core/area";
import { checkMyPin, howShape, payNow } from "../wallet/pay";
import { checkHolder } from "../core/holder";
import { toolRoutes } from "./toolRoutes";

const B = internal.jamii.business.data;
const S = internal.jamii.business.collections;
const P = internal.jamii.business.public;
const T = internal.jamii.business.tickets;
const MANAGE = ["owner", "manager"];
const CODE = z.string().regex(/^\d{4,8}$/, "Enter the code");
const CHANNEL = z.enum(["63902", "63903", "63907", "0", "BANK"]);

const itemsSchema = z.array(z.object({
  id: z.string().max(20).optional(), label: z.string().trim().min(1).max(60), amount: z.number().positive().max(250000), earlyAmount: z.number().positive().max(250000).optional(),
  earlyUntil: z.string().datetime().optional(), entries: z.number().int().min(1).max(60).optional(), available: z.boolean().optional(),
})).max(60);
const sectionShape = z.object({ name: z.string().trim().min(1).max(12), rows: z.number().int().min(1).max(60), perRow: z.number().int().min(1).max(100), itemId: z.string().max(20).optional() });
const splitShape = z.object({ name: z.string().trim().min(2).max(60), percent: z.number().min(0.5).max(100), channel: CHANNEL.exclude(["BANK"]).default("63902"), account: z.string().trim().min(5).max(20) });
const orderShape = {
  qty: z.number().int().min(1).max(100).optional(), itemId: z.string().max(20).optional(),
  items: z.array(z.object({ id: z.string().max(20), qty: z.number().int().min(1).max(100) })).max(60).optional(), customAmount: z.number().positive().max(250000).optional(),
};

/** Send the prompt for a scan and answer with the payment as the screen shows it. */
async function chargeScan(ctx: ActionCtx, a: Omit<ChargeInput, "source">, merchantId: Id<"ttMerchants">, sessionId: string) {
  const r = await charge(ctx, { ...a, source: "scan" });
  const one = await ctx.runQuery(S.onePayment, { merchantId, id: sessionId, paymentId: r.paymentId });
  return { duplicate: r.status === "duplicate", payment: one.payment };
}

const scan: Handler = async (ctx, req) => {
  const m = await requireMerchant(ctx, req);
  const b = parse(z.object({ qr: z.string().min(3).max(300).optional(), tap: z.object({ url: z.string().max(500).optional(), text: z.string().max(500).optional() }).passthrough().optional(), ...orderShape, pin: z.string().max(8).optional(), pinQr: z.string().max(80).optional() }), req.body);
  const qr = b.qr ?? b.tap?.url ?? b.tap?.text;
  if (!qr) throw bad("Scan a QR or enter the code", "UNKNOWN_QR");
  // secure stickers (NTAG 424) carry a signature that must be checked; that check has not moved yet
  if (b.tap && /[?&](picc_data|cmac|e|c)=/i.test(qr)) throw bad("Secure stickers are not supported yet. Scan the customer's QR instead.", "NFC_NOT_READY");
  const pinOk = await checkHolder(ctx, qr, b);
  const { qty, itemId, items, customAmount } = b;
  const r = await ctx.runMutation(S.scan, { merchantId: m.merchantId, userId: m.userId, id: req.params.id, qr, order: { qty, itemId, items, customAmount } });
  if (r.kind !== "charge") return { json: { identity: r.identity, ...(r.kind === "preview" ? { preview: r.preview } : { attendance: r.attendance }) } };
  const out = await chargeScan(ctx, { ...r.charge, pinOk, initiatedBy: m.userId }, m.merchantId, req.params.id);
  return { status: out.duplicate ? 200 : 201, json: { ...out, identity: r.identity } };
};

const csvCell = (x: string) => `"${(/^[=+\-@]/.test(x) ? "'" + x : x).replace(/"/g, '""')}"`; // a leading = + - @ would run as a formula in Excel

export const routes: Routes = {
  ...toolRoutes,
  ...routesFrom(teamHandlers, internal.jamii.business.team.get, internal.jamii.business.team.post),
  ...routesFrom(paperHandlers, B.papersGet, B.papersPost),
  ...routesFrom(accountHandlers, internal.jamii.business.accounts.get, internal.jamii.business.accounts.post),
  "GET /biz/catalog": async (ctx, req) => { await requireUser(ctx, req); return { json: { ...catalog(), counties: COUNTIES } }; },
  "GET /biz/papers": async (ctx, req) => { await requireUser(ctx, req); const q = parse(z.object({ cat: z.string().max(30), sub: z.string().max(30).optional() }), queryObject(req)); return { json: { papers: papersFor(q.cat, q.sub) } }; },
  /** Money from the person's own wallet into the business wallet (also while it waits for checks, so it can pay others). */
  "POST /merchant/fund": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE), b = parse(z.object({ amount: z.number().min(1).max(500_000), pin: z.string().max(8).optional() }), req.body), cents = Math.round(b.amount * 100);
    await checkMyPin(ctx, m.userId, cents, b.pin, true);
    return { json: JSON.parse(await ctx.runMutation(B.papersPost, { key: "POST /merchant/fund#", params: {}, query: {}, bodyJson: JSON.stringify({ cents, ref: `fund_${randomCode(14)}` }), appUrl: "", userId: m.userId, merchantId: m.merchantId, role: m.role })) };
  },

  // ---------------- asking to open a business ----------------
  "GET /apply": async (ctx, req) => ({
    json: { ...(await ctx.runQuery(B.myApplication, { userId: await requireUser(ctx, req), id: req.query.get("id") ?? undefined })), docKeys: PAPER_KEYS, counties: COUNTIES },
  }),
  "PUT /apply": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const t = (n: number) => z.string().trim().max(n).optional(), until = z.string().regex(DAY, "Choose the date").or(z.literal("")).optional();
    const { id, data } = parse(z.object({
      id: z.string().max(64).optional(),
      data: z.object({
        type: z.enum(TYPES).optional(), step: z.number().int().min(1).max(STEPS).optional(), businessName: t(100), kind: t(30), bizCategory: t(30), bizSub: t(30), setupAnswers: z.record(z.boolean()).optional(), location: t(120), kraPin: t(20), registrationNumber: t(40), email: t(120),
        businessPhone: t(16), ownerIdNumber: t(20), description: t(400), county: z.enum(COUNTIES).optional(), permitNumber: t(60), permitUntil: until, licenceNumber: t(60), licenceUntil: until, licence2Number: t(60), licence2Until: until,
      })
    }), req.body);
    return { json: await ctx.runMutation(B.saveApplication, { userId, id, data: JSON.stringify(data) }) };
  },
  "PUT /apply/doc/:key": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const { key } = parse(z.object({ key: z.enum(PAPER_KEYS) }), req.params);
    const { id, dataUrl } = parse(z.object({ id: z.string().max(64).optional(), dataUrl: z.string().max(560_000).regex(/^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+)?$/, "Use a photo") }), req.body);
    return { json: await ctx.runMutation(B.saveApplication, { userId, id, doc: { key, dataUrl } }) };
  },
  "POST /apply/submit": async (ctx, req) => ({ json: await ctx.runMutation(B.submitApplication, { userId: await requireUser(ctx, req), id: parse(z.object({ id: z.string().max(64).optional() }), req.body ?? {}).id }) }),
  "POST /merchant/register": async (ctx, req) => {
    await requireUser(ctx, req);
    throw new HttpError(403, "Businesses are opened by Jamii. Send an application and our team will set you up.", "FORBIDDEN");
  },

  // ---------------- the business ----------------
  "GET /merchant": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runQuery(B.one, { merchantId: m.merchantId, role: m.role }) }; },
  "PATCH /merchant": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, ["owner"]);
    const b = parse(z.object({
      businessName: z.string().trim().min(2).max(100).optional(), category: z.string().trim().max(50).optional(), location: z.string().trim().max(120).optional(), payoutChannel: CHANNEL.optional(), payoutAccount: z.string().trim().max(30).optional(),
    }), req.body);
    return { json: await ctx.runMutation(B.edit, { merchantId: m.merchantId, userId: m.userId, ...b }) };
  },
  "GET /merchant/dashboard": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runQuery(B.dashboard, { merchantId: m.merchantId, role: m.role }) }; },
  "GET /merchant/staff": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: { staff: await ctx.runQuery(B.staff, { merchantId: m.merchantId }) } }; },
  "POST /merchant/staff": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE);
    const b = parse(z.object({ phone: z.string(), name: z.string().trim().min(2).max(80), role: z.enum(["manager", "operator"]).optional() }), req.body);
    if (b.role === "manager" && m.role !== "owner") throw new HttpError(403, "Only the owner can add a manager", "FORBIDDEN");
    return { status: 201, json: await ctx.runMutation(B.addStaff, { merchantId: m.merchantId, userId: m.userId, phone: normalizePhone(b.phone), name: b.name, role: b.role ?? "operator", appUrl: appUrl(req) }) };
  },
  "DELETE /merchant/staff/:userId": async (ctx, req) => { const m = await requireMerchant(ctx, req, ["owner"]); return { json: await ctx.runMutation(B.removeStaff, { merchantId: m.merchantId, userId: m.userId, staffId: req.params.userId }) }; },

  // ---------------- its own wallet ----------------
  "GET /merchant/balance": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE);
    const b = await ctx.runQuery(B.balance, { merchantId: m.merchantId });
    return { json: { ...b, walletBalance: b.account ? await ctx.runQuery(internal.jamii.core.ledger.balanceOf, { account: b.account }) : null } };
  },
  // every movement in the business's wallet, with the payer's name from Olefi
  "GET /merchant/money": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE);
    return { json: await ctx.runQuery(B.money, { merchantId: m.merchantId, before: parse(z.object({ before: z.coerce.number().optional() }), queryObject(req)).before }) };
  },
  "POST /merchant/payouts/otp": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE);
    const w = await ctx.runQuery(B.withdrawer, { merchantId: m.merchantId, userId: m.userId, role: m.role });
    return { json: { ok: true, ...(await sendCode(ctx, w.phone, "wallet_withdraw", (c) => `Jamii: code ${c} to move money out of ${w.name}'s wallet. Never share it.`)) } };
  },
  "POST /merchant/payouts": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE);
    const w = await ctx.runQuery(B.withdrawer, { merchantId: m.merchantId, userId: m.userId, role: m.role });
    const b = parse(z.object({ amount: z.number().min(1).max(5_000_000), code: CODE, receiver: z.string().max(30).optional(), channel: CHANNEL.optional(), reason: z.string().max(80).optional() }), req.body);
    const channel = b.channel ?? w.payoutChannel;
    const receiver = b.receiver ? (channel === "BANK" ? b.receiver.trim() : normalizePhone(b.receiver)) : w.payoutAccount;
    if (!receiver) throw bad("Enter where to send the money");
    await checkCode(ctx, w.phone, "wallet_withdraw", b.code);
    const reason = b.reason ?? "Withdrawal";
    const t = await ctx.runMutation(B.addTransfer, { merchantId: m.merchantId, userId: m.userId, receiver, channel, cents: toCents(b.amount), reason });
    const r = await startMoneyOut(ctx, { area: "wallet", refId: `wt:${t.id}`, send: (reference) => olefi.sendMoney({ senderAccount: w.account, receiverNumber: receiver, channel, amountKes: b.amount, reason, reference }) });
    if (!r.accepted) throw bad("Withdrawal failed: " + (r.message || "unknown error"), "PAYOUT_FAILED");
    return { status: 201, json: { transfer: t.transfer } };
  },

  // ---------------- collections ----------------
  "GET /merchant/sessions": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runQuery(S.list, { merchantId: m.merchantId }) }; },
  "POST /merchant/sessions/quick": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runMutation(S.quick, { merchantId: m.merchantId, userId: m.userId }) }; },
  "POST /merchant/sessions": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE);
    const b = parse(z.object({
      name: z.string().trim().min(2).max(80), kind: z.enum(["gate_pass", "ticket", "fare", "fee", "parking", "shop", "attendance", "parking_lot", "market", "cess", "buspark", "other"]).default("ticket"),
      pricingMode: z.enum(["fixed", "tiers", "menu", "custom"]).default("fixed"), price: z.number().min(0).max(250000).default(0), items: itemsSchema.default([]), maxQty: z.number().int().min(1).max(100).default(10),
      ticketPrefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,6}$/, "letters/numbers, max 6").optional(), allowRepeat: z.boolean().default(false), verifyBeforePrompt: z.boolean().default(false),
      isTraining: z.boolean().default(false), publicSale: z.boolean().default(false), allowReentry: z.boolean().default(false), description: z.string().max(500).optional(), capacity: z.number().int().positive().max(8000, "Up to 8,000 tickets for now").optional(),
      maxPerPerson: z.number().int().min(1).max(100).optional(), startsAt: z.string().datetime().optional(), endsAt: z.string().datetime().optional(),
      sections: z.array(sectionShape).max(20).optional(), splits: z.array(splitShape).max(10).optional(), vehicleId: z.string().optional(),
      parking: z.object({ graceMinutes: z.number().int().min(0).max(1440).default(15), firstHour: z.number().min(0).max(100000), perHour: z.number().min(0).max(100000), dailyMax: z.number().min(0).max(1000000).default(0), monthlyPass: z.number().min(0).max(1000000).default(0), exitMinutes: z.number().int().min(0).max(240).default(15) }).optional(),
    }), req.body);
    if (b.kind === "parking_lot") { if (!b.parking) throw bad("Set the parking rates"); b.pricingMode = "custom"; b.allowRepeat = true; }
    if ((b.splits ?? []).reduce((n, x) => n + x.percent, 0) > 100) throw bad("The shares add up to more than 100%");
    if (b.kind !== "attendance" && b.kind !== "parking_lot") {
      if (b.pricingMode === "fixed" && !(b.price > 0)) throw bad("Enter the standard price");
      if (["tiers", "menu"].includes(b.pricingMode) && !b.items.length) throw bad("Add at least one price/item");
    }
    const { items, maxQty, publicSale, allowReentry, verifyBeforePrompt, description, sections, splits, parking, ...rest } = b;
    const made = await ctx.runMutation(S.create, { merchantId: m.merchantId, userId: m.userId, ...rest, extra: JSON.stringify({ items, maxQty, publicSale, allowReentry, verifyBeforePrompt, description, splits, parking: b.kind === "parking_lot" ? parking : undefined }) });
    if (sections?.length && made.session) { await ctx.runMutation(T.makeSeats, { merchantId: m.merchantId, id: made.session.id, sections }); return { status: 201, json: await ctx.runQuery(S.get, { merchantId: m.merchantId, id: made.session.id }) }; }
    return { status: 201, json: made };
  },
  "GET /merchant/sessions/:id": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runQuery(S.get, { merchantId: m.merchantId, id: req.params.id }) }; },
  "PATCH /merchant/sessions/:id": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE);
    const { items, ...b } = parse(z.object({
      status: z.enum(["open", "paused", "closed"]).optional(), price: z.number().positive().max(250000).optional(), name: z.string().trim().min(2).max(80).optional(), verifyBeforePrompt: z.boolean().optional(), publicSale: z.boolean().optional(), items: itemsSchema.optional(),
    }), req.body);
    return { json: await ctx.runMutation(S.update, { merchantId: m.merchantId, userId: m.userId, id: req.params.id, ...b, items: items ? JSON.stringify(items) : undefined }) };
  },
  "POST /merchant/sessions/:id/scan": scan,
  "POST /merchant/sessions/:id/previews/:pid/confirm": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const c = await ctx.runMutation(S.answerPreview, { merchantId: m.merchantId, userId: m.userId, id: req.params.id, previewId: req.params.pid, ok: true });
    if (!c) throw bad("Scan not found", "NOT_FOUND");
    return { status: 201, json: await chargeScan(ctx, { ...c, initiatedBy: m.userId }, m.merchantId, req.params.id) };
  },
  "POST /merchant/sessions/:id/previews/:pid/reject": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    await ctx.runMutation(S.answerPreview, { merchantId: m.merchantId, userId: m.userId, id: req.params.id, previewId: req.params.pid, ok: false });
    return { json: { ok: true } };
  },
  "GET /merchant/sessions/:id/payments": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runQuery(S.payments, { merchantId: m.merchantId, id: req.params.id, status: req.query.get("status") ?? undefined }) }; },
  "POST /merchant/sessions/:id/payments/:pid/not-this-person": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runMutation(S.notThisPerson, { merchantId: m.merchantId, userId: m.userId, id: req.params.id, paymentId: req.params.pid }) }; },
  "POST /merchant/sessions/:id/payments/:pid/reprompt": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const a = { merchantId: m.merchantId, id: req.params.id };
    const old = await ctx.runQuery(S.onePayment, { ...a, paymentId: req.params.pid });
    const r = await reprompt(ctx, old.paymentId, m.userId);
    return { status: 201, json: { payment: (await ctx.runQuery(S.onePayment, { ...a, paymentId: r.paymentId })).payment } };
  },
  "POST /merchant/sessions/:id/reprompt-failed": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const ids = await ctx.runQuery(S.failedIds, { merchantId: m.merchantId, id: req.params.id });
    const results = [];
    for (const id of ids) {
      try { const r = await reprompt(ctx, id, m.userId); results.push({ id, ok: true, newPaymentId: r.paymentId, status: r.status }); }
      catch (e) { results.push({ id, ok: false, error: e instanceof Error ? e.message : "failed" }); }
    }
    return { json: { count: ids.length, results } };
  },
  "POST /merchant/sessions/:id/payments/:pid/resend-receipt": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runMutation(S.resendReceipt, { merchantId: m.merchantId, id: req.params.id, paymentId: req.params.pid }) }; },
  "GET /merchant/sessions/:id/payments/:pid/receipt": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const r = await ctx.runQuery(S.onePayment, { merchantId: m.merchantId, id: req.params.id, paymentId: req.params.pid });
    if (r.payment.status !== "SUCCESS") throw new HttpError(404, "Paid payment not found", "NOT_FOUND");
    return { json: r };
  },
  "POST /merchant/sessions/:id/redeem": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const b = parse(z.object({ qr: z.string().min(3).max(300).optional(), tap: z.object({ url: z.string().max(500).optional() }).passthrough().optional(), ticketNo: z.string().max(30).optional(), markUsed: z.boolean().default(true), direction: z.enum(["in", "out"]).default("in"), gate: z.string().trim().max(40).optional() }), req.body);
    const qr = b.qr ?? b.tap?.url;
    if (!qr && !b.ticketNo) throw bad("Scan a QR or enter a ticket number");
    return { json: await ctx.runMutation(S.redeem, { merchantId: m.merchantId, userId: m.userId, id: req.params.id, qr, ticketNo: b.ticketNo || undefined, markUsed: b.markUsed, direction: b.direction, gate: b.gate }) };
  },
  "GET /merchant/sessions/:id/report": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const { csv, ...r } = await ctx.runQuery(S.report, { merchantId: m.merchantId, id: req.params.id });
    if (req.query.get("format") !== "csv") return { json: r };
    const head = ["Time", "Customer", "Phone", "Items", "Qty", "Tip", "Amount", "Status", "Ticket", "Receipt", "Reason", "Attempt", "Re-prompted", "Source", "Operator", "Tip to"];
    return { raw: { body: [head.join(","), ...csv.map((l) => l.map(csvCell).join(","))].join("\n"), contentType: "text/csv; charset=utf-8", filename: `${r.session.ticketPrefix}-report.csv` } };
  },

  // ---------------- till QR, links, repeat payments, reviews ----------------
  "GET /merchant/tools/till": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const t = await ctx.runMutation(B.till, { merchantId: m.merchantId });
    const url = `${appUrl(req)}/p/m/${t.tillCode}`;
    const staff = await ctx.runQuery(B.staff, { merchantId: m.merchantId });
    return { json: { tillCode: t.tillCode, url, acceptsPoints: t.acceptsPoints, staff: staff.map((s) => ({ id: s.id, name: s.name, role: s.role, tip_code: s.tip_code, tipUrl: s.tip_code ? `${url}?staff=${s.tip_code}` : null })), sessions: t.sessions.map((s) => ({ ...s, url: `${url}?s=${s.id}` })) } };
  },
  "POST /merchant/tools/staff/:userId/tip-code": async (ctx, req) => { const m = await requireMerchant(ctx, req, MANAGE); return { json: await ctx.runMutation(B.tipCode, { merchantId: m.merchantId, staffId: req.params.userId }) }; },
  "GET /merchant/tools/links": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    return { json: { links: (await ctx.runQuery(B.links, { merchantId: m.merchantId })).map((l) => ({ ...l, url: `${appUrl(req)}/p/l/${l.code}` })) } };
  },
  "POST /merchant/tools/links": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const b = parse(z.object({ amount: z.number().min(1).max(250000), description: z.string().trim().min(2).max(100), phone: z.string().optional(), expiresInDays: z.number().int().min(1).max(90).default(7) }), req.body);
    const l = await ctx.runMutation(B.addLink, { merchantId: m.merchantId, userId: m.userId, cents: toCents(b.amount), description: b.description, phone: b.phone ? normalizePhone(b.phone) : undefined, days: b.expiresInDays, appUrl: appUrl(req) });
    return { status: 201, json: { link: l && { ...l, url: `${appUrl(req)}/p/l/${l.code}` } } };
  },
  "POST /merchant/tools/links/:id/cancel": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runMutation(B.cancelLink, { merchantId: m.merchantId, id: req.params.id }) }; },
  "GET /merchant/tools/mandates": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    return { json: { mandates: (await ctx.runQuery(B.mandateList, { merchantId: m.merchantId })).map((x) => ({ ...x, approveUrl: `${appUrl(req)}/p/r/${x.approve_code}` })) } };
  },
  "POST /merchant/tools/mandates": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE);
    const b = parse(z.object({
      phone: z.string(), name: z.string().trim().max(80).optional(), amount: z.number().min(1).max(250000), description: z.string().trim().min(2).max(100), frequency: z.enum(["daily", "weekly", "monthly"]),
      startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), maxRuns: z.number().int().min(1).max(120).optional(),
    }), req.body);
    const { amount, phone, ...rest } = b;
    const x = await ctx.runMutation(B.addMandate, { merchantId: m.merchantId, userId: m.userId, phone: normalizePhone(phone), cents: toCents(amount), appUrl: appUrl(req), ...rest });
    return { status: 201, json: { mandate: { ...x, approveUrl: `${appUrl(req)}/p/r/${x.approve_code}` } } };
  },
  "POST /merchant/tools/mandates/:id/cancel": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runMutation(B.stopMandate, { merchantId: m.merchantId, id: req.params.id }) }; },
  "GET /merchant/tools/feedback": async (ctx, req) => { const m = await requireMerchant(ctx, req); return { json: await ctx.runQuery(B.feedbackList, { merchantId: m.merchantId }) }; },
  "POST /merchant/tools/feedback/:id/respond": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MANAGE);
    return { json: await ctx.runMutation(B.respond, { merchantId: m.merchantId, id: req.params.id, ...parse(z.object({ response: z.string().trim().min(2).max(500) }), req.body) }) };
  },

  // ---------------- public pay pages (no sign-in) ----------------
  "GET /pay/info": async (ctx, req) => ({
    json: await ctx.runQuery(P.info, parse(z.object({ kind: z.enum(["till", "link", "event"]), code: z.string().max(64), s: z.string().max(64).optional(), staff: z.string().max(20).optional() }), queryObject(req))),
  }),
  "POST /pay/start": async (ctx, req) => {
    const b = parse(z.object({
      kind: z.enum(["till", "link", "event"]), code: z.string().max(64), s: z.string().max(64).optional(), staff: z.string().max(20).optional(), phone: z.string(), name: z.string().trim().max(80).optional(), ...orderShape,
      tip: z.number().min(0).max(50000).optional(), ...howShape, promo: z.string().max(20).optional(), voucher: z.string().max(20).optional(), seatIds: z.array(z.string()).optional(),
    }), req.body);
    const { tip, voucher, phone, payWith, payPhone, network, pin, ...rest } = b, how = { payWith, payPhone, network, pin }, userId = payWith ? await requireUser(ctx, req) : undefined;
    // signed in: the payment, ticket and receipt belong to this person, also when another number gets the prompt
    const own = userId ? (await ctx.runQuery(internal.jamii.wallet.data.me, { userId })).phone : undefined;
    const order = await ctx.runMutation(P.prepare, { ...rest, phone: own ?? normalizePhone(phone) });
    const token = randomToken(16);
    const r = await payNow(ctx, { ...order, tipCents: b.kind === "till" && tip ? toCents(tip) : 0, publicToken: token, voucherCode: voucher || undefined }, how, userId);
    // someone else's waiting payment is never shown here: only its own page has the secret
    if (r.status === "duplicate") throw bad("A prompt is already waiting on this phone. Enter your PIN, or wait 3 minutes and try again.", "PROMPT_WAITING");
    return { status: 201, json: { paymentId: r.paymentId, token, status: r.status === "failed" ? "FAILED" : "PENDING", step: r.step, resultDesc: r.message ?? null } };
  },
  "GET /pay/status/:id": async (ctx, req) => {
    const { receipt, ...r } = await ctx.runQuery(P.status, { id: req.params.id, token: req.query.get("k") ?? "" });
    return { json: { ...r, receiptUrl: receipt ? appUrl(req) + receipt : null } };
  },
  "GET /pay/repeat/:code": async (ctx, req) => ({ json: { mandate: (await ctx.runQuery(P.mandate, { code: req.params.code })).view } }),
  "POST /pay/repeat/:code/otp": async (ctx, req) => {
    const { phone, view } = await ctx.runQuery(P.mandate, { code: req.params.code });
    if (view.status !== "pending") throw bad("This request is no longer waiting for approval");
    const code = req.params.code.toUpperCase();
    return { json: { ok: true, phone: view.phone, ...(await sendCode(ctx, phone, `mandate:${code}`, (c) => `Jamii: code ${c} lets ${view.merchant} prompt you KES ${view.amount} ${view.frequency}. You still enter your PIN each time and can cancel anytime. Don't share this code.`)) } };
  },
  "POST /pay/repeat/:code/approve": async (ctx, req) => {
    const { otp } = parse(z.object({ otp: CODE }), req.body);
    const code = req.params.code.toUpperCase();
    const { phone } = await ctx.runQuery(P.mandate, { code });
    await checkCode(ctx, phone, `mandate:${code}`, otp);
    return { json: await ctx.runMutation(P.approveMandate, { code }) };
  },

  // ---------------- receipts and ticket check ----------------
  "GET /public/tickets/:ticketNo": async (ctx, req) => {
    const t = await ctx.runQuery(P.ticket, { no: req.params.ticketNo, k: req.query.get("k") ?? undefined });
    return t ? { json: t } : { status: 404, json: { valid: false, reason: "Ticket not found" } };
  },
  "POST /public/tickets/:ticketNo/review": async (ctx, req) => {
    const b = parse(z.object({ k: z.string(), rating: z.number().int().min(1).max(5), message: z.string().trim().max(500).optional() }), req.body);
    const o = await ctx.runQuery(P.ticketOwner, { no: req.params.ticketNo, k: b.k });
    await ctx.runMutation(internal.jamii.wallet.customer.feedback, { userId: o.userId, paymentId: o.paymentId, kind: "review", rating: b.rating, message: b.message });
    return { json: { ok: true } };
  },
  "POST /public/tickets/:ticketNo/subscribe": async (ctx, req) => {
    const b = parse(z.object({ k: z.string(), on: z.boolean() }), req.body);
    const o = await ctx.runQuery(P.ticketOwner, { no: req.params.ticketNo, k: b.k });
    return { json: await ctx.runMutation(internal.jamii.client.setMerchantFlag, { userId: o.userId, merchantId: o.merchantId, flag: "subscribe", on: b.on }) };
  },
};