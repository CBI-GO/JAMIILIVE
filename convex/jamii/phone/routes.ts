/** Addresses under /api/phone. Linking a number needs its WhatsApp code; the daily limit needs the Jamii PIN. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { ActionCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { checkCode, sendCode } from "../core/codes";
import { routesFrom } from "../core/area";
import { parse, requireUser } from "../kit";
import type { Routes } from "../kit";
import { normalizePhone, realPhone } from "../lib";
import { checkMyPin } from "../wallet/pay";
import * as data from "./data";

const P = internal.jamii.phone.data;
const step = async (ctx: ActionCtx, key: string, userId: Id<"ttUsers">, body: unknown): Promise<Record<string, unknown>> => JSON.parse(await ctx.runMutation(P.post, { key, params: {}, query: {}, bodyJson: JSON.stringify(body), appUrl: "", userId }));
const purpose = (userId: string) => `link_phone:${userId}`;

/** Credit and minutes always ask for the PIN. */
const paid = (key: string): Routes[string] => async (ctx, req) => {
  const userId = await requireUser(ctx, req), { pin, ...b } = parse(z.object({ pin: z.string().max(8).optional() }).passthrough(), req.body);
  await checkMyPin(ctx, userId, 0, pin, true);
  return { json: await step(ctx, key, userId, b) };
};

export const phoneRoutes: Routes = {
  ...routesFrom(data.handlers, P.get, P.post),
  "POST /phone/link/start": async (ctx, req) => {
    const userId = await requireUser(ctx, req), { number } = (await step(ctx, "POST /phone/link/ask#", userId, req.body)) as { number: string };
    const sent = await sendCode(ctx, number, purpose(userId), (code) => `${code} is your Jamii code to link this number to Ji Chat calls. Never share it.`);
    return { json: { ok: true, ...sent } };
  },
  "POST /phone/link/confirm": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ number: z.string().max(24), code: z.string().trim().regex(/^\d{6}$/, "Enter the 6 digits") }), req.body);
    await checkCode(ctx, realPhone(normalizePhone(b.number)), purpose(userId), b.code);
    return { json: await step(ctx, "POST /phone/link/save#", userId, { number: b.number }) };
  },
  "POST /phone/credit/load": paid("POST /phone/credit/load#"),
  "POST /phone/packs/buy": paid("POST /phone/packs/buy#"),
  "POST /phone/limit": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ daily: z.number().min(0).max(5000), pin: z.string().max(8).optional() }), req.body);
    if (b.daily > 0) await checkMyPin(ctx, userId, 0, b.pin, true); // turning it off is always allowed
    return { json: await step(ctx, "POST /phone/limit#", userId, { daily: b.daily }) };
  },
};
