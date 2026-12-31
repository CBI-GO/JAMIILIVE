/** Jamii "erp" HTTP routes. Most are in data.ts, depth.ts and invoices.ts; here are the ones that ask for money, send it, or need a code. */
import { z } from "zod";
import type { ActionCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import type { Req, Routes } from "../kit";
import { asHttpError, kes, parse, requireMerchant } from "../kit";
import type { MerchantAccess } from "../kit";
import { bad, HttpError } from "../lib";
import { routesFrom } from "../core/area";
import { charge } from "../core/charge";
import type { ChargeInput } from "../core/charge";
import { checkCode, sendCode } from "../core/codes";
import { checkHolder } from "../core/holder";
import { startMoneyOut } from "../core/moneyOut";
import { payBill, sendMoney } from "../core/olefi";
import { handlers } from "./data";
import { handlers as depth } from "./depth";
import { handlers as invoices } from "./invoices";
import { handlers as shop } from "./shop";

const D = internal.jamii.erp.data, P = internal.jamii.erp.pay, X = internal.jamii.erp.depth, I = internal.jamii.erp.invoices, S = internal.jamii.erp.shop;
const ID = z.string().min(5).max(64), CODE = z.string().regex(/^\d{4,8}$/, "Enter the code from the WhatsApp");
/** Run one of data.ts's handlers from here, with its role checks. */
const ask = (m: MerchantAccess, key: string, params: Record<string, string>, body: unknown = {}) => ({ key, params, query: {}, bodyJson: JSON.stringify(body), appUrl: "", userId: m.userId, merchantId: m.merchantId, role: m.role, staffRole: m.staffRole ?? undefined, viewOnly: m.viewOnly });
const role = async (ctx: ActionCtx, m: MerchantAccess, area: string) => ctx.runQuery(X.allowed, { ...ask(m, "x", {}), area });

/** Charge, and free the tender when the prompt could not be sent. */
async function prompt(ctx: ActionCtx, s: { tenderId: Id<"ttErpTenders">; charge: ChargeInput }) {
  try {
    const r = await charge(ctx, s.charge);
    if (r.status === "failed") throw bad(r.message || "Prompt failed", "PROMPT_FAILED");
    if (r.status === "duplicate") throw bad("A prompt is already waiting on this phone", "PROMPT_WAITING");
    await ctx.runMutation(P.tenderStarted, { tenderId: s.tenderId, paymentId: r.paymentId });
    return r;
  } catch (e) { await ctx.runMutation(P.tenderStarted, { tenderId: s.tenderId }); throw asHttpError(e); }
}
/** Charge for an invoice, booking, gift card ... (see depth.ts and invoices.ts) */
export async function chargeOut(ctx: ActionCtx, c: ChargeInput) {
  const r = await charge(ctx, c);
  if (r.status === "failed") throw bad(r.message || "Prompt failed", "PROMPT_FAILED");
  return { paymentId: r.paymentId, token: c.publicToken ?? "" };
}
type Started = { json: Record<string, unknown>; charge: ChargeInput | null };
/** Routes whose handler answers { json, charge }: save first, then send the prompt. */
const withCharge = (key: string, ref: typeof X.post | typeof I.post, open: boolean) => async (ctx: ActionCtx, req: Req) => {
  const m = open ? null : await requireMerchant(ctx, req);
  const a = { key, params: req.params, query: {}, bodyJson: JSON.stringify(req.body ?? {}), appUrl: req.headers.get("origin") ?? "" };
  const s = JSON.parse(await ctx.runMutation(ref, m ? { ...a, userId: m.userId, merchantId: m.merchantId, role: m.role, staffRole: m.staffRole ?? undefined } : a)) as Started;
  return { status: 201, json: { ...s.json, ...(s.charge ? await chargeOut(ctx, s.charge) : {}) } };
};

type Out = { account: string; to: string; channel: string; amount: number; reason: string; refId: string };
/** Pay people out of the business's wallet. Each payout was saved and claimed first, so it is sent once. */
const payOut = (key: string) => async (ctx: ActionCtx, req: Req) => {
  const m = await requireMerchant(ctx, req, ["owner", "manager"]), s = JSON.parse(await ctx.runMutation(S.post, ask(m, key, req.params, req.body))) as { json: Record<string, unknown>; send: Out[] };
  let sent = 0;
  for (const o of s.send) if ((await startMoneyOut(ctx, { area: "erp", refId: o.refId, send: (reference) => sendMoney({ senderAccount: o.account, receiverNumber: o.to, channel: o.channel, amountKes: o.amount, reason: o.reason, reference }) })).accepted) sent++;
  return { json: { ...s.json, ...(s.send.length ? { sent } : {}) } };
};

export const routes: Routes = {
  ...routesFrom(shop, S.get, S.post),
  "POST /merchant/shop/pay-supplier": payOut("POST /merchant/shop/pay-supplier#"),
  "POST /merchant/shop/bulk-pay": payOut("POST /merchant/shop/bulk-pay#"),
  "POST /merchant/shop/approvals/:id": payOut("POST /merchant/shop/approvals/:id#"),
  "POST /merchant/billing/chama/payout": payOut("POST /merchant/billing/chama/payout#"),
  "GET /merchant/shop/tax/export": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, ["owner", "manager"]), f = JSON.parse(await ctx.runQuery(S.get, { ...ask(m, "GET /merchant/shop/tax/export#", {}), query: Object.fromEntries(req.query.entries()) })) as { csv: string; name: string };
    return { raw: { body: f.csv, contentType: "text/csv", filename: f.name } };
  },
  ...routesFrom(handlers, D.get, D.post),
  ...routesFrom(depth, X.get, X.post),
  ...routesFrom(invoices, I.get, I.post),
  "POST /erp/products/import": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    await role(ctx, m, "catalog");
    const { rows } = parse(z.object({ rows: z.array(z.unknown()).min(1).max(2000, "Import up to 2,000 rows at a time") }), req.body), errors: string[] = [];
    let saved = 0;
    for (const [k, row] of rows.entries()) { try { await ctx.runMutation(D.importRow, { ask: ask(m, "row", {}, row) }); saved++; } catch (e) { errors.push(`Row ${k + 1}: ${asHttpError(e).message}`); } }
    return { json: { saved, errors: errors.slice(0, 20) } };
  },
  "POST /erp/sales/:id/jamii": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    await role(ctx, m, "pos");
    const { pin, pinQr, ...b } = parse(z.object({ qr: z.string().max(300).optional(), phone: z.string().max(20).optional(), amount: z.number().positive().optional(), pin: z.string().max(8).optional(), pinQr: z.string().max(80).optional() }), req.body);
    const pinOk = b.qr ? await checkHolder(ctx, b.qr, { pin, pinQr }) : false;
    const s = await ctx.runMutation(P.startTill, { merchantId: m.merchantId, userId: m.userId, saleId: req.params.id, qr: b.qr, phone: b.qr ? undefined : b.phone, amount: b.amount }), r = await prompt(ctx, { ...s, charge: { ...s.charge, pinOk } });
    return { json: { ...(await ctx.runQuery(P.viewSale, { merchantId: m.merchantId, saleId: req.params.id })), paymentId: r.paymentId, awaitingApproval: r.status === "awaiting_approval", customerName: s.customerName } };
  },
  "POST /erp/sales/:id/return": async (ctx, req) => {
    const m = await requireMerchant(ctx, req), lim = await role(ctx, m, "supervise");
    const b = parse(z.object({ items: z.array(z.object({ lineId: z.number().int(), qty: z.number().positive() })).min(1).max(300), restock: z.boolean().default(true), refundTo: z.enum(["cash", "original"]).default("original"), reason: z.string().trim().min(1).max(120) }), req.body);
    const s = await ctx.runMutation(P.startReturn, { merchantId: m.merchantId, userId: m.userId, saleId: req.params.id, ...b, maxRefundCents: lim.maxRefundCents }), to = s.send;
    if (to) {
      const r = await startMoneyOut(ctx, { area: "erp", refId: to.refId, send: (reference) => sendMoney({ senderAccount: to.senderAccount, receiverNumber: to.receiverNumber, channel: to.channel, amountKes: kes(to.cents), reason: to.reason, reference }) });
      if (!r.accepted) throw bad(`The return is saved but the refund was not sent: ${r.message || "check your wallet balance"}. Give the customer cash or try from Refunds.`, "REFUND_FAILED");
    }
    return { json: { ...s.refund, sale: (await ctx.runQuery(P.viewSale, { merchantId: m.merchantId, saleId: req.params.id })).sale } };
  },
  "POST /erp/supplier-bills/otp": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    await role(ctx, m, "books");
    const w = await ctx.runQuery(P.payer, { merchantId: m.merchantId, userId: m.userId });
    return { json: { ok: true, ...(await sendCode(ctx, w.phone, "wallet_withdraw", (c) => `Jamii: code ${c} to pay a supplier from ${w.name}'s wallet. Never share it.`)) } };
  },
  "POST /erp/supplier-bills/:id/pay": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    await role(ctx, m, "books");
    const b = parse(z.object({ amount: z.number().positive().optional(), code: CODE }), req.body), w = await ctx.runQuery(P.payer, { merchantId: m.merchantId, userId: m.userId });
    await checkCode(ctx, w.phone, "wallet_withdraw", b.code);
    const s = await ctx.runMutation(P.startSupplier, { merchantId: m.merchantId, userId: m.userId, billId: req.params.id, amount: b.amount }), to = s.send, amountKes = kes(s.cents), reason = `Supplier ${s.supplier}`;
    const r = await startMoneyOut(ctx, { area: "erp", refId: s.refId, send: (reference) => to.kind === "bill" ? payBill({ senderAccount: w.account, receiverMerchantCode: to.to, accountReference: to.ref || w.name, amountKes, billerType: to.billerType, reason, reference }) : sendMoney({ senderAccount: w.account, receiverNumber: to.to, channel: to.channel, amountKes, reason, reference }) });
    if (!r.accepted) throw bad(r.message || "Payment failed — check your wallet balance", "PAYOUT_FAILED");
    return { json: { reference: r.reference, amount: amountKes } };
  },
  "POST /erp/payruns/:id/otp": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, ["owner", "manager"]), w = await ctx.runQuery(P.payer, { merchantId: m.merchantId, userId: m.userId });
    return { json: { ok: true, ...(await sendCode(ctx, w.phone, "wallet_withdraw", (c) => `Jamii: code ${c} to approve and pay salaries from ${w.name}'s wallet. Never share it.`)) } };
  },
  "POST /erp/payruns/:id/approve": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, ["owner", "manager"]);
    const b = parse(z.object({ code: CODE }), req.body), w = await ctx.runQuery(P.payer, { merchantId: m.merchantId, userId: m.userId });
    await checkCode(ctx, w.phone, "wallet_withdraw", b.code);
    const p = await ctx.runMutation(P.approvePayroll, { merchantId: m.merchantId, userId: m.userId, payrunId: req.params.id });
    let sent = 0;
    for (const s of p.slips) if ((await startMoneyOut(ctx, { area: "erp", refId: s.refId, send: (reference) => sendMoney({ senderAccount: w.account, receiverNumber: s.to, channel: s.channel, amountKes: kes(s.cents), reason: `Salary ${p.period}`, reference }) })).accepted) sent++;
    return { json: { sent, total: p.total } };
  },
  // ---------------- online shop ----------------
  "POST /store/:slug/order": async (ctx, req) => {
    const b = parse(z.object({ branchId: ID.optional(), phone: z.string().max(20), name: z.string().trim().max(80).optional(), fulfilment: z.enum(["pickup", "delivery"]), address: z.string().max(200).optional(), items: z.array(z.object({ productId: ID, qty: z.number().positive().max(500) })).min(1).max(100) }), req.body);
    const s = await ctx.runMutation(P.startOnline, { slug: req.params.slug, ...b }), r = await prompt(ctx, s);
    return { status: 201, json: { orderNo: s.orderNo, total: s.total, paymentId: r.paymentId, token: s.token, trackUrl: `${req.headers.get("origin") ?? ""}/s/${req.params.slug}/o/${s.orderNo}?k=${s.token}` } };
  },
  "GET /store/image/:id": async (ctx, req) => {
    const d = await ctx.runQuery(X.image, { id: req.params.id });
    const x = /^data:(image\/(?:png|jpe?g|webp|gif));base64,(.+)$/.exec(d ?? ""); // never HTML or SVG, which could run code
    if (!x) throw new HttpError(404, "Not found", "NOT_FOUND");
    return { status: 200, raw: { body: Uint8Array.from(atob(x[2]), (c) => c.charCodeAt(0)).buffer, contentType: x[1] } };
  },
  "POST /v6/public/cart/:slug/:code/pay": async (ctx, req) => {
    const { phone } = parse(z.object({ phone: z.string().max(20) }), req.body), s = await ctx.runMutation(X.payCart, { slug: req.params.slug, code: req.params.code, phone }), r = await prompt(ctx, s);
    return { status: 201, json: { total: s.total, paymentId: r.paymentId, token: s.token } };
  },
  "POST /merchant/billing/bill-all": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, ["owner", "manager"]);
    let total = 0;
    for (let k = 0; k < 20; k++) { const n = await ctx.runMutation(I.billSome, { merchantId: m.merchantId, userId: m.userId, bodyJson: JSON.stringify(req.body ?? {}), appUrl: req.headers.get("origin") ?? "" }); total += n; if (n < 200) break; } // each step bills up to 200 not yet billed
    return { json: { invoices: total } };
  },
  "POST /v6/erp/gift-cards": withCharge("POST /v6/erp/gift-cards#", X.post, false),
  "POST /v6/erp/rentals": withCharge("POST /v6/erp/rentals#", X.post, false),
  "POST /v6/erp/parcels": withCharge("POST /v6/erp/parcels#", X.post, false),
  "POST /v6/erp/rentals/:id/return": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const s = JSON.parse(await ctx.runMutation(X.post, ask(m, "POST /v6/erp/rentals/:id/return#", req.params, req.body))) as { json: { refund: number }; send: { account: string; phone: string; refId: string } | null }, to = s.send;
    if (to) await startMoneyOut(ctx, { area: "erp", refId: to.refId, send: (reference) => sendMoney({ senderAccount: to.account, receiverNumber: to.phone, channel: "63902", amountKes: s.json.refund, reason: "Deposit refund", reference }) });
    return { json: s.json };
  },
  "POST /p2/i/:code": withCharge("POST /p2/i/:code#", I.post, true),
  "POST /p2/b/:till": withCharge("POST /p2/b/:till#", I.post, true),
  "POST /p2/q/:code": withCharge("POST /p2/q/:code#", I.post, true),
  "POST /p2/h/:code": withCharge("POST /p2/h/:code#", I.post, true),
};