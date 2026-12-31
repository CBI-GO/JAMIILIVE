/** Routes of family.ts, plus the ones that hash a PIN or ask Olefi for money. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { ActionCtx } from "../../_generated/server";
import type { Handler, Req, Routes } from "../kit";
import { asHttpError, parse, requireUser, toCents } from "../kit";
import { PIN_RE, WEAK_PINS, bad, hashPin, normalizePhone } from "../lib";
import { routesFrom } from "../core/area";
import { charge } from "../core/charge";
import { watchMoneyIn } from "../core/moneyOut";
import { requestIntoWallet } from "../core/olefi";
import { handlers } from "./family";
import { checkMyPin } from "./pay";

const F = internal.jamii.wallet.family;
const base = routesFrom(handlers, F.get, F.post);
/** The PIN is hashed here and never reaches the database. */
export async function cardBody(ctx: ActionCtx, req: Req): Promise<Record<string, unknown>> {
  const { pin, pinHash: _never, autoOk: _no, myPin, ...b } = parse(z.object({ pin: z.string().regex(PIN_RE, "PIN must be 4 to 6 digits").optional(), pinHash: z.unknown(), autoOk: z.unknown(), myPin: z.string().max(8).optional() }).passthrough(), req.body);
  if (pin && WEAK_PINS.includes(pin)) throw bad("That PIN is too easy to guess. Pick another one.", "WEAK_PIN");
  if (Number(b.autoUpTo) > 0) { await checkMyPin(ctx, await requireUser(ctx, req), 0, myPin, true); b.autoOk = true; } // paying without asking needs the payer's own PIN
  return pin ? { ...b, pinHash: await hashPin(pin) } : b;
}
const withPin = (key: string): Handler => async (ctx, req) => base[key](ctx, { ...req, body: await cardBody(ctx, req) });
export const familyRoutes: Routes = {
  ...base,
  "POST /payfor": withPin("POST /payfor"),
  "PATCH /payfor/:id": withPin("PATCH /payfor/:id"),
  "POST /payfor/paying/:id/auto": withPin("POST /payfor/paying/:id/auto"),
  "POST /me/split": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({ till: z.string().max(20), total: z.number().positive().max(250000), phones: z.array(z.string()).min(2).max(10), note: z.string().max(60).optional() }), req.body);
    const phones = [...new Set(b.phones.map(normalizePhone))];
    if (phones.length !== b.phones.length) throw bad("Each person needs their own number");
    if (b.total / phones.length < 1) throw bad("Each share must be at least KES 1");
    const s = await ctx.runMutation(F.startSplit, { userId, till: b.till, cents: toCents(b.total), phones, note: b.note });
    const prompts = [];
    for (const x of s.charges) {
      try { const r = await charge(ctx, x.charge); prompts.push({ phone: x.phone, paymentId: r.paymentId, status: r.status === "failed" ? "FAILED" : "PENDING", amount: x.charge.amountCents / 100 }); }
      catch (e) { prompts.push({ phone: x.phone, status: "FAILED", amount: x.charge.amountCents / 100, error: asHttpError(e).message }); }
    }
    return { status: 201, json: { group: s.group, share: prompts[prompts.length - 1].amount, prompts } };
  },
  "POST /p2/ask/:code": async (ctx, req) => {
    const { decline } = parse(z.object({ decline: z.boolean().optional() }), req.body);
    const q = await ctx.runMutation(F.takeRequest, { code: req.params.code, decline: !!decline });
    if (!q) return { json: { ok: true } };
    const r = await requestIntoWallet({ receiverAccount: q.account, phone: q.phone, amountKes: q.amountKes, networkCode: "63902", reference: q.code, description: `Request ${q.code}`, kind: "request" });
    if (!r.accepted || !r.checkoutRequestId) {
      await ctx.runMutation(F.releaseRequest, { id: q.id });
      throw bad(r.message || "Could not send the prompt", "PROMPT_FAILED");
    }
    await watchMoneyIn(ctx, { area: "wallet", refId: `ask:${q.id}`, checkoutRequestId: r.checkoutRequestId, phone: q.phone, sent: r.sent });
    return { status: 201, json: { status: "prompt_sent" } };
  },
};