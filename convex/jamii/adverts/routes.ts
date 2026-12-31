/** Addresses under /api/adverts. Paying for an advert or an endorsement always needs the Jamii PIN. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { ActionCtx } from "../../_generated/server";
import { routesFrom } from "../core/area";
import { requireUser } from "../kit";
import type { Req, Routes } from "../kit";
import { checkMyPin } from "../wallet/pay";
import * as data from "./data";

const A = internal.jamii.adverts.data;
const paid = async (ctx: ActionCtx, req: Req, key: string, amount: string) => {
  const userId = await requireUser(ctx, req), body = z.record(z.unknown()).parse(req.body ?? {}), { pin, ...rest } = body;
  await checkMyPin(ctx, userId, Math.round(Number(rest[amount]) * 100) || 0, typeof pin === "string" ? pin : undefined, true);
  return { status: 201, json: (JSON.parse(await ctx.runMutation(A.post, { key, params: {}, query: {}, bodyJson: JSON.stringify(rest), appUrl: "", userId })) as { $created: unknown }).$created };
};
export const advertsRoutes: Routes = {
  ...routesFrom(data.handlers, A.get, A.post),
  "POST /adverts": (ctx, req) => paid(ctx, req, "POST /adverts#", "total"),
  "POST /adverts/deals": (ctx, req) => paid(ctx, req, "POST /adverts/deals#", "pay"),
};
