/** HTTP routes for ticket tools, refunds, resale, season tickets, the partner API (/v1) and bills between businesses. See tickets.ts and partner.ts. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { ActionCtx } from "../../_generated/server";
import type { Handler, Req, Routes } from "../kit";
import { parse, requireMerchant } from "../kit";
import { HttpError, bad, randomToken, sha256Hex } from "../lib";
import { routesFrom } from "../core/area";
import { charge } from "../core/charge";
import type { ChargeInput } from "../core/charge";
import { checkCode } from "../core/codes";
import { startMoneyOut, watchMoneyIn } from "../core/moneyOut";
import * as olefi from "../core/olefi";
import { appUrl } from "../wallet/routes";
import * as partner from "./partner";
import * as tickets from "./tickets";

const T = internal.jamii.business.tickets, P = internal.jamii.business.partner;
type Out = { refId: string; senderAccount: string; receiverNumber: string; channel: string; amountKes: number };
const args = (req: Req, key: string, body: unknown = req.body) => ({ key, params: req.params, query: Object.fromEntries(req.query.entries()), bodyJson: JSON.stringify(body ?? {}), appUrl: appUrl(req) });
async function asStaff<R>(ctx: ActionCtx, req: Req, ref: typeof T.post, key: string): Promise<R> { const m = await requireMerchant(ctx, req, ["owner", "manager"]); return JSON.parse(await ctx.runMutation(ref, { ...args(req, key), userId: m.userId, merchantId: m.merchantId, role: m.role, staffRole: m.staffRole ?? undefined, viewOnly: m.viewOnly })) as R; }
async function send(ctx: ActionCtx, o: Out, reason: string) { const { refId, senderAccount, receiverNumber, channel, amountKes } = o, r = await startMoneyOut(ctx, { area: "business", refId, send: (reference) => olefi.sendMoney({ senderAccount, receiverNumber, channel, amountKes, reason, reference }) }); if (!r.accepted) throw bad(r.message || "It could not be sent from your wallet", "SEND_FAILED"); return r.reference; }

/** The business's own computer, with its API key. */
const keyed = async (ctx: ActionCtx, req: Req) => { const h = req.headers.get("authorization") ?? "", key = h.startsWith("Bearer ") ? h.slice(7) : "", m = key.startsWith("tt_live_") ? await ctx.runQuery(P.keyOwner, { hash: await sha256Hex(key) }) : null; if (!m) throw new HttpError(401, key ? "Invalid API key" : "API key required", "UNAUTHENTICATED"); return m; };
const v1 = (key: string, status = 200): Handler => async (ctx, req) => { const m = await keyed(ctx, req), a = { ...args(req, key), merchantId: m.id, role: "owner" }, r = JSON.parse(key.startsWith("GET") ? await ctx.runQuery(P.get, a) : await ctx.runMutation(P.post, a)) as { $created?: object }; return r.$created ? { status: 201, json: r.$created } : { status, json: r }; };
async function stock(ctx: ActionCtx, merchantId: Awaited<ReturnType<typeof keyed>>["id"], req: Req, rows: unknown[]) { const t = { shopId: "", created: 0, updated: 0 }; for (let i = 0; i < rows.length; i += 300) { const r = JSON.parse(await ctx.runMutation(P.post, { ...args(req, "POST /v1/inventory#", { items: rows.slice(i, i + 300) }), merchantId, role: "owner" })) as typeof t; t.shopId = r.shopId; t.created += r.created; t.updated += r.updated; } return t; }

export const toolRoutes: Routes = {
  ...routesFrom(tickets.handlers, T.get, T.post),
  ...routesFrom(partner.handlers, P.get, P.post),
  "POST /merchant/sessions/:id/payments/:pid/refund": async (ctx, req) => { const o = await asStaff<Out>(ctx, req, T.post, "POST /merchant/sessions/:id/payments/:pid/refund#"); return { json: { reference: await send(ctx, o, "Refund"), amount: o.amountKes } }; },
  "POST /merchant/shop/refund-request": async (ctx, req) => { const o = await asStaff<Out & { waiting?: boolean }>(ctx, req, T.post, "POST /merchant/shop/refund-request#"); return { json: o.waiting ? { status: "awaiting_approval" } : { status: "refunded", reference: await send(ctx, o, "Refund"), amount: o.amountKes } }; },
  "POST /mw/bills/inbox/:code/pay": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, ["owner", "manager"]), b = parse(z.object({ amount: z.number().positive(), code: z.string().regex(/^\d{4,8}$/, "Enter the code") }), req.body), me = await ctx.runQuery(internal.jamii.wallet.data.me, { userId: m.userId });
    await checkCode(ctx, me.phone, "wallet_withdraw", b.code); const o = await asStaff<Out>(ctx, req, P.post, "POST /mw/bills/inbox/:code/pay#");
    return { status: 201, json: { status: "processing", amount: o.amountKes, reference: await send(ctx, o, "Bill") } };
  },
  "POST /p2/resale/:listingId": async (ctx, req) => {
    const s = JSON.parse(await ctx.runMutation(T.post, args(req, "POST /p2/resale/:listingId#"))) as { account: string; phone: string; amountKes: number; ticketNo: string }, id = req.params.listingId;
    const r = await olefi.requestIntoWallet({ receiverAccount: s.account, phone: s.phone, amountKes: s.amountKes, networkCode: "63902", reference: `RS${s.ticketNo}`.slice(0, 20), description: `Ticket ${s.ticketNo}` });
    if (!r.accepted || !r.checkoutRequestId) { await ctx.runMutation(T.post, args(req, "POST /p2/resale/release#", { id, phone: s.phone })); throw bad(r.message || "Could not send the prompt", "PROMPT_FAILED"); }
    await watchMoneyIn(ctx, { area: "business", refId: `resale:${id}:${s.phone}`, checkoutRequestId: r.checkoutRequestId, phone: s.phone, sent: r.sent }); return { status: 201, json: { status: "prompt_sent", listingId: id } };
  },
  "POST /p2/season-ticket/:seriesId": async (ctx, req) => { const input = JSON.parse(await ctx.runMutation(T.post, args(req, "POST /p2/season-ticket/:seriesId#"))) as ChargeInput, token = randomToken(16), r = await charge(ctx, { ...input, publicToken: token }); if (r.status === "failed") throw bad(r.message || "The prompt could not be sent", "PROMPT_FAILED"); return { status: 201, json: { paymentId: r.paymentId, token, amount: input.amountCents / 100 } }; },
  "POST /merchant/integration/inventory/csv": async (ctx, req) => { const m = await requireMerchant(ctx, req, ["owner"]); return { json: await stock(ctx, m.merchantId, req, parse(z.object({ rows: z.array(z.unknown()).min(1).max(5000) }), req.body).rows) }; },
  "GET /v1/transactions": v1("GET /v1/transactions#"), "GET /v1/plates/:plate": v1("GET /v1/plates/:plate#"), "POST /v1/invoices": v1("POST /v1/invoices#"), "GET /v1/invoices/:code": v1("GET /v1/invoices/:code#"), "DELETE /v1/inventory/:sku": v1("DELETE /v1/inventory/:sku#"), "POST /v1/receipts": v1("POST /v1/receipts#"),
  "POST /v1/inventory": async (ctx, req) => { const m = await keyed(ctx, req); return { json: await stock(ctx, m.id, req, parse(z.object({ items: z.array(z.unknown()).min(1).max(1000) }), req.body).items) }; },
  // A number-plate camera: read the plate, answer open / pay first.
  "POST /platform/anpr": async (ctx, req) => { const m = await keyed(ctx, req), b = parse(z.object({ plate: z.string().min(3).max(12), camera: z.string().max(40).optional(), direction: z.enum(["in", "out"]).optional(), confidence: z.number().min(0).max(100).optional(), sessionId: z.string().optional() }), req.body), r = await ctx.runQuery(internal.jamii.county.data.camera, { merchantId: m.id, plate: b.plate, direction: b.direction, lot: b.sessionId }); return { json: b.confidence !== undefined && b.confidence < 80 ? { ...r, action: "manual_check", note: "Low read confidence" } : r }; },
  "GET /v6/openapi.json": async () => ({ json: { openapi: "3.0.3", info: { title: "Jamii partner API", version: "1.0", description: "Use your API key (Business, Integrations) as a Bearer token. Money always goes to your own Jamii Wallet." }, servers: [{ url: "/api/v1" }], components: { securitySchemes: { key: { type: "http", scheme: "bearer" } } }, security: [{ key: [] }], paths: Object.fromEntries([["/transactions", "get", "Successful payments since a time (?since=&limit=)"], ["/plates/{plate}", "get", "Is this vehicle paid up (county)?"], ["/invoices", "post", "Create and WhatsApp an invoice"], ["/invoices/{code}", "get", "Invoice status"], ["/inventory", "post", "Send products, prices and stock"], ["/inventory/{sku}", "delete", "Hide a product"], ["/receipts", "post", "Send a customer's receipt to Jamii"]].map(([p, m, summary]) => [p, { [m]: { summary, responses: { 200: { description: "OK" } } } }])), "x-webhooks": { "payment.succeeded": "POST to your webhook URL, signed with HMAC-SHA256 in X-Jamii-Signature", "payment.refunded": "same" } } }),
};