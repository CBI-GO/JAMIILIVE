/** Jamii "market" HTTP routes. Most are in data.ts; here are the ones that hold money. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { Routes } from "../kit";
import { asHttpError, parse, requireUser } from "../kit";
import { bad } from "../lib";
import { routesFrom } from "../core/area";
import { hold } from "../core/escrow";
import { handlers } from "./data";

const D = internal.jamii.market.data;
export const routes: Routes = {
  ...routesFrom(handlers, D.get, D.post),
  "POST /market/orders/checkout": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ address: z.string().trim().min(3).max(200), phone: z.string().max(20).optional(), note: z.string().max(200).optional() }), req.body), orders: unknown[] = [];
    let why = "";
    for (const p of await ctx.runMutation(D.startOrders, { userId, address: b.note ? `${b.address} (${b.note})` : b.address })) {
      let goodsRef: string | undefined, deliveryRef: string | undefined, ok = true;
      try { goodsRef = await hold(ctx, { kind: "market_goods", payerId: userId, cents: p.goodsCents, note: p.note }); if (p.deliveryCents > 0) deliveryRef = await hold(ctx, { kind: "market_delivery", payerId: userId, cents: p.deliveryCents, note: "Delivery" }); }
      catch (e) { ok = false; why = asHttpError(e).message; }
      const o = await ctx.runMutation(D.orderHeld, { orderId: p.orderId, goodsRef, deliveryRef, ok }); if (o) orders.push(JSON.parse(o));
    }
    if (!orders.length) throw bad(why || "The order could not be paid", "INSUFFICIENT");
    return { status: 201, json: { orders, note: `Your money is held safely. The seller and rider are paid only when you confirm you received it.${why ? ` One shop's order was not placed: ${why}` : ""}` } };
  },
  // The old "test" checkout took orders without money. The app uses the safe one above.
  "POST /market/checkout": async () => { throw bad("Use Pay safely in your cart", "USE_SAFE_CHECKOUT"); },
  "POST /market/auctions/:id/bid": async (ctx, req) => {
    const userId = await requireUser(ctx, req), amount = Math.round(parse(z.object({ amount: z.number().positive().max(1e7) }), req.body).amount), plan = await ctx.runQuery(D.bidPlan, { id: req.params.id, userId, amount });
    const ref = plan.extra > 0 ? await hold(ctx, { kind: "bid", payerId: userId, cents: plan.extra, note: plan.note }) : null, done = await ctx.runMutation(D.bidDone, { id: req.params.id, userId, amount, ref });
    if (!done) throw bad("Someone just bid higher, or the auction ended. Your hold is going back. Refresh and try again.", "OUTBID");
    return { json: done };
  },
  "POST /market/auctions/:id/pay-balance": async (ctx, req) => { const userId = await requireUser(ctx, req), why = await ctx.runAction(D.collect, { auctionId: req.params.id, userId, first: false }); if (why) throw bad(why, "INSUFFICIENT"); return { json: { status: "in_escrow" } }; },
};