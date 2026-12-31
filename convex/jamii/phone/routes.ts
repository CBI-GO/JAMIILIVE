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
import { requireModerator } from "../kit";
import * as data from "./data";
import { handlers as simHandlers } from "./sim";

const P = internal.jamii.phone.data, M = internal.jamii.phone.sim;
const sim = async (ctx: ActionCtx, key: string, userId: Id<"ttUsers">, body: unknown): Promise<Record<string, unknown>> => JSON.parse(await ctx.runMutation(M.post, { key, params: {}, query: {}, bodyJson: JSON.stringify(body), appUrl: "", userId }));
const CODE = z.string().trim().regex(/^\d{6}$/, "Enter the 6 digits");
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
  ...routesFrom(simHandlers, M.get, M.post),
  // ---- Jamii SIM, practice: the second number is proved with a WhatsApp code; one this person proved before needs none ----
  "POST /sim/second/start": async (ctx, req) => {
    const userId = await requireUser(ctx, req), { number, known } = (await sim(ctx, "POST /sim/second/ask#", userId, req.body)) as { number: string; known: boolean };
    if (known) { await sim(ctx, "POST /sim/second/save#", userId, { number }); return { json: { done: true } }; }
    return { json: { done: false, ...(await sendCode(ctx, number, `sim_second:${userId}`, (code) => `${code} is your Jamii code to make this your second number. Never share it.`)) } };
  },
  "POST /sim/second/confirm": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ number: z.string().max(24), code: CODE }), req.body), { number } = (await sim(ctx, "POST /sim/second/ask#", userId, { number: b.number })) as { number: string };
    await checkCode(ctx, number, `sim_second:${userId}`, b.code); return { json: await sim(ctx, "POST /sim/second/save#", userId, { number }) };
  },
  "POST /sim/secret": async (ctx, req) => {
    const userId = await requireUser(ctx, req), { pin } = parse(z.object({ pin: z.string().max(8).optional() }), req.body);
    await checkMyPin(ctx, userId, 0, pin, true); return { json: await sim(ctx, "POST /sim/secret#", userId, {}) };
  },
  // ---- customer care: the code goes to the person's second number; they read it to the staff ----
  "POST /sim/care/ask": async (ctx, req) => {
    const staff = await requireModerator(ctx, req), { id, second, show } = (await sim(ctx, "POST /sim/care/ask#", staff, req.body)) as { id: string; second: string; show: string };
    return { json: { id, show, ...(await sendCode(ctx, second, `sim_care:${id}`, (code) => `${code} is your code for Jamii customer care. Read it only if you called us now. If not, ignore this and tell nobody.`)) } };
  },
  "POST /sim/care/open": async (ctx, req) => {
    const staff = await requireModerator(ctx, req), b = parse(z.object({ id: z.string().max(64), code: CODE }), req.body), { second } = (await sim(ctx, "POST /sim/care/look#", staff, { id: b.id })) as { second: string };
    await checkCode(ctx, second, `sim_care:${b.id}`, b.code); return { json: await sim(ctx, "POST /sim/care/open#", staff, { id: b.id }) };
  },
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
