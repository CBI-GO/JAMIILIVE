/** Addresses under /api/book. Paying needs the Jamii PIN (small amounts follow the person's own no-PIN rule). */
import { internal } from "../../_generated/api";
import { routesFrom } from "../core/area";
import { fail, requireUser } from "../kit";
import type { Routes } from "../kit";
import { checkMyPin } from "../wallet/pay";
import * as data from "./data";

const B = internal.jamii.book.data;
type Body = Record<string, unknown>;
export const bookRoutes: Routes = {
  ...routesFrom(data.handlers, B.get, B.post),
  "POST /book/item/:id/book": async (ctx, req) => {
    const userId = await requireUser(ctx, req), { pin, ...b } = (req.body ?? {}) as Body, q = Object.fromEntries(["option", "day", "at", "n", "people", "qty"].filter((k) => b[k] != null).map((k) => [k, String(b[k])]));
    if (b.agree !== true) throw fail(400, "Read and agree to the terms first", "AGREE");
    const price = JSON.parse(await ctx.runQuery(B.get, { key: "GET /book/item/:id/quote", params: { id: req.params.id }, query: q, bodyJson: "{}", appUrl: "", userId })) as { now: number; example: boolean }, cents = Math.round(price.now * 100);
    if (cents > 0 && !price.example) await checkMyPin(ctx, userId, cents, typeof pin === "string" ? pin : undefined);
    const seen = typeof b.pay === "number" ? Math.round(b.pay * 100) : cents, { pay: _p, ...rest } = b;
    const out = JSON.parse(await ctx.runMutation(B.post, { key: "POST /book/item/:id/book#", params: { id: req.params.id }, query: {}, bodyJson: JSON.stringify({ ...rest, cents: seen }), appUrl: "", userId })) as { $created: unknown };
    return { status: 201, json: out.$created };
  },
  "POST /book/mine/:id/rest": async (ctx, req) => {
    const userId = await requireUser(ctx, req), { pin, pay } = (req.body ?? {}) as Body, cents = Math.round(Number(pay) * 100) || 0; if (cents <= 0) throw fail(400, "Nothing to pay now", "VALIDATION");
    await checkMyPin(ctx, userId, cents, typeof pin === "string" ? pin : undefined);
    return { json: JSON.parse(await ctx.runMutation(B.post, { key: "POST /book/mine/:id/rest#", params: { id: req.params.id }, query: {}, bodyJson: JSON.stringify({ cents }), appUrl: "", userId })) };
  },
};
