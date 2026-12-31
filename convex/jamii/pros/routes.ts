/** Addresses under /api/pros. Paying for a booking needs the Jamii PIN (small amounts follow the person's own no-PIN rule). */
import { z } from "zod";
import { internal } from "../../_generated/api";
import { routesFrom } from "../core/area";
import { parse, requireUser } from "../kit";
import type { Routes } from "../kit";
import { checkMyPin } from "../wallet/pay";
import * as data from "./data";

const P = internal.jamii.pros.data;
export const prosRoutes: Routes = {
  ...routesFrom(data.handlers, P.get, P.post),
  "POST /pros/:id/book": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ service: z.string().max(64), at: z.number().int(), note: z.string().max(500).optional(), place: z.string().max(160).optional(), agree: z.literal(true, { errorMap: () => ({ message: "Read and agree to the terms first" }) }), version: z.number().int(), pin: z.string().max(8).optional() }), req.body), { pin, ...rest } = b;
    const pro = JSON.parse(await ctx.runQuery(P.get, { key: "GET /pros/:id", params: { id: req.params.id }, query: {}, bodyJson: "{}", appUrl: "", userId })) as { example: boolean; services: Array<{ id: string; price: number }> };
    const cents = Math.round((pro.services.find((s) => s.id === b.service)?.price ?? 0) * 100); if (cents > 0 && !pro.example) await checkMyPin(ctx, userId, cents, pin);
    const out = JSON.parse(await ctx.runMutation(P.post, { key: "POST /pros/:id/book#", params: { id: req.params.id }, query: {}, bodyJson: JSON.stringify({ ...rest, cents }), appUrl: "", userId })) as { $created: unknown };
    return { status: 201, json: out.$created };
  },
};
