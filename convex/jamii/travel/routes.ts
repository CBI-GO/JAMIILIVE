/** Jamii "travel" HTTP routes. Most are in jobs.ts and seats.ts; here are the ones that hold or ask for money. */
import { z } from "zod";
import { env } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import type { Req, Routes } from "../kit";
import { asHttpError, parse, requireUser } from "../kit";
import { bad } from "../lib";
import { routesFrom } from "../core/area";
import { charge } from "../core/charge";
import { hold } from "../core/escrow";
import type { NewJob } from "./engine";
import { KINDS } from "./engine";
import { handlers as jobs, PLACE } from "./jobs";
import { handlers as seats } from "./seats";

const W = internal.jamii.travel.jobs, S = internal.jamii.travel.seats, ID = z.string().min(5).max(64);
/** Save the job, hold the fare (and shopping budget), then look for a driver. */
async function start(ctx: ActionCtx, req: Req, userId: Id<"ttUsers">, b: NewJob) {
  const j = await ctx.runMutation(W.start, { userId, ...b });
  let feeRef: string | undefined, budgetRef: string | undefined;
  try {
    if (j.pay === "wallet") feeRef = await hold(ctx, { kind: b.type === "ride" ? "ride_fare" : "parcel_fee", payerId: userId, merchantId: j.paidBy, cents: j.cents, note: j.note });
    if (j.budgetCents > 0) budgetRef = await hold(ctx, { kind: "errand_budget", payerId: userId, cents: j.budgetCents, note: "Shopping budget" });
  } catch (e) { await ctx.runMutation(W.begin, { id: j.id, ok: false, feeRef, budgetRef }); throw asHttpError(e); }
  await ctx.runMutation(W.begin, { id: j.id, ok: true, feeRef, budgetRef });
  return JSON.parse(await ctx.runQuery(W.see, { id: j.id, userId, appUrl: (env.APP_URL || req.headers.get("origin") || "").replace(/\/$/, "") })) as unknown;
}
export const routes: Routes = {
  ...routesFrom(jobs, W.get, W.post),
  ...routesFrom(seats, S.get, S.post),
  "POST /rides": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ from: PLACE, to: PLACE, kind: z.enum(Object.keys(KINDS) as [string, ...string[]]), pay: z.enum(["wallet", "cash"]).default("wallet"), payBy: ID.optional() }), req.body);
    return { status: 201, json: { ride: await start(ctx, req, userId, { type: "ride", ...b }) } };
  },
  "POST /parcels": async (ctx, req) => {
    const userId = await requireUser(ctx, req), { kind, ...b } = parse(z.object({ kind: z.enum(["parcel", "errand"]), from: PLACE, to: PLACE, details: z.string().trim().min(3).max(500), size: z.enum(["small", "medium", "large"]).default("small"), recipientName: z.string().trim().max(60).optional(), recipientPhone: z.string().trim().max(20).optional(), budget: z.number().min(0).max(100000).default(0), trustedId: ID.optional(), fee: z.number().min(50).max(20000).optional(), payBy: ID.optional() }), req.body);
    if (b.payBy && b.budget) throw bad("A business account pays the delivery fee only — pay the shopping budget yourself");
    if (kind === "parcel" && !b.recipientPhone) throw bad("Add the phone number of the person receiving it");
    if (kind === "parcel" && b.budget) throw bad("A shopping budget is only for errands");
    return { status: 201, json: { job: await start(ctx, req, userId, { type: kind, ...b }) } };
  },
  "POST /travel/trips/:id/book": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ seats: z.array(z.string().min(1).max(6)).min(1).max(10), passengers: z.array(z.object({ name: z.string().trim().min(2).max(80), phone: z.string().max(20).optional(), idNo: z.string().max(20).optional() })).max(10).default([]), phone: z.string().min(9).max(20).optional() }), req.body);
    const s = await ctx.runMutation(S.book, { userId, tripId: req.params.id, ...b });
    try {
      const r = await charge(ctx, s.charge);
      if (r.status === "failed") throw bad(r.message || "Prompt failed", "PROMPT_FAILED");
      if (r.status === "duplicate") throw bad("A prompt is already waiting on this phone", "PROMPT_WAITING");
      return { status: 201, json: { booking: JSON.parse(await ctx.runMutation(S.booked, { id: s.bookingId, paymentId: r.paymentId })) as unknown, paymentId: r.paymentId } };
    } catch (e) { await ctx.runMutation(S.booked, { id: s.bookingId }); throw asHttpError(e); }
  },
};