/** Jamii "bills" HTTP routes. Most are in data.ts; here are the ones that ask Olefi for money or send it back. */
import { z } from "zod";
import type { FunctionArgs } from "convex/server";
import type { ActionCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import type { Routes } from "../kit";
import { asHttpError, kes, parse, queryObject, requireMerchant } from "../kit";
import { bad } from "../lib";
import { routesFrom } from "../core/area";
import { charge } from "../core/charge";
import { checkHolder } from "../core/holder";
import { startMoneyOut } from "../core/moneyOut";
import { sendMoney } from "../core/olefi";
import { handlers } from "./data";

const D = internal.jamii.bills.data;
const ID = z.string().min(5).max(64);
const payShape = {
  tip: z.number().min(0).max(100000).optional(), mode: z.enum(["all", "person", "items", "amount"]), personId: ID.nullable().optional(), itemIds: z.array(ID).max(200).optional(), amount: z.number().positive().max(1000000).optional(),
  phone: z.string().max(20).optional(), payerName: z.string().max(60).optional(),
};

async function start(ctx: ActionCtx, args: FunctionArgs<typeof D.startPay>, pinOk = false) {
  const s = await ctx.runMutation(D.startPay, args);
  if (s.done) return { payId: s.payId, status: "paid", amount: s.amount };
  try {
    const r = await charge(ctx, { ...s.charge, pinOk });
    if (r.status === "failed") throw bad(r.message || "Prompt failed", "PROMPT_FAILED");
    if (r.status === "duplicate") throw bad("A prompt is already waiting on this phone", "PROMPT_WAITING");
    await ctx.runMutation(D.payStarted, { payId: s.payId, paymentId: r.paymentId });
    return { payId: s.payId, paymentId: r.paymentId, status: "pending", amount: s.amount, customer: s.customer, awaitingApproval: r.status === "awaiting_approval" };
  } catch (e) {
    await ctx.runMutation(D.payStarted, { payId: s.payId });
    throw asHttpError(e);
  }
}

export const routes: Routes = {
  ...routesFrom(handlers, D.get, D.post),
  "POST /bills/bills/:id/pay": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    const { pin, pinQr, qr, personId, ...b } = parse(z.object({ ...payShape, method: z.enum(["scan", "phone", "cash", "card", "insurance"]), qr: z.string().max(300).optional(), pin: z.string().max(8).optional(), pinQr: z.string().max(80).optional() }), req.body);
    let pinOk = false;
    if (b.method === "scan") {
      if (!qr) throw bad("Scan the customer's Jamii QR");
      pinOk = await checkHolder(ctx, qr, { pin, pinQr });
    }
    if (b.method === "phone" && !b.phone) throw bad("Type the phone number");
    const out = await start(ctx, { ...b, personId: personId ?? undefined, scanned: qr, billId: req.params.id, merchantId: m.merchantId, userId: m.userId, manager: ["owner", "manager"].includes(m.role) }, pinOk);
    const view = JSON.parse(await ctx.runQuery(D.get, { key: "GET /bills/bills/:id", params: { id: req.params.id }, query: {}, bodyJson: "", appUrl: "", userId: m.userId, merchantId: m.merchantId, role: m.role })) as object;
    return { status: 201, json: { ...out, view } };
  },
  "POST /bills/bills/:id/pays/:payId/refund": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, ["owner", "manager"]);
    const b = parse(z.object({ amount: z.number().positive().optional(), reason: z.string().trim().min(3).max(200) }), req.body);
    const s = await ctx.runMutation(D.startRefund, { merchantId: m.merchantId, userId: m.userId, billId: req.params.id, payId: req.params.payId, ...b });
    let note = "Recorded";
    const to = s.send;
    if (to) {
      const r = await startMoneyOut(ctx, { area: "bills", refId: `refund:${s.payId}:${s.cents}`, send: (reference) => sendMoney({ ...to, amountKes: kes(s.cents), reason: "Refund", reference }) });
      if (!r.accepted) throw bad(r.message || "Refund could not be sent from your wallet", "REFUND_FAILED");
      note = `Sending KES ${kes(s.cents)} back to ${to.receiverNumber.slice(0, 6)}***`;
    }
    const view = JSON.parse(await ctx.runQuery(D.get, { key: "GET /bills/bills/:id", params: { id: req.params.id }, query: {}, bodyJson: "", appUrl: "", userId: m.userId, merchantId: m.merchantId, role: m.role })) as object;
    return { json: { ok: true, note, view } };
  },
  "POST /bills/public/t/:qr/pay": async (ctx, req) => {
    const { personId, ...b } = parse(z.object({ ...payShape, me: z.string().max(40).nullable().optional() }), req.body);
    return { status: 201, json: await start(ctx, { ...b, me: b.me ?? undefined, personId: personId ?? undefined, qr: req.params.qr, method: "table_qr", manager: false }) };
  },
  "POST /bills/public/b/:code/pay": async (ctx, req) => {
    const { personId, me: _me, ...b } = parse(z.object({ ...payShape, me: z.string().max(40).nullable().optional() }), req.body);
    const q = parse(z.object({ k: z.string().max(40).optional(), p: z.string().max(64).optional(), pk: z.string().max(40).optional() }), queryObject(req));
    return { status: 201, json: await start(ctx, { ...b, personId: personId ?? undefined, link: { code: req.params.code, ...q }, method: "table_qr", manager: false }) };
  },
};