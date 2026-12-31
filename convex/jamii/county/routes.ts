/** Jamii "county" HTTP routes: county tools, private parking lots and their public pay pages. See data.ts. */
import { internal } from "../../_generated/api";
import type { ActionCtx } from "../../_generated/server";
import type { Req, Routes } from "../kit";
import { requireMerchant } from "../kit";
import { bad, randomToken } from "../lib";
import { routesFrom } from "../core/area";
import { charge } from "../core/charge";
import type { ChargeInput } from "../core/charge";
import { handlers } from "./data";

const D = internal.jamii.county.data;
type Made = { charge?: ChargeInput;[k: string]: unknown };
async function step(ctx: ActionCtx, req: Req, key: string, staff: boolean): Promise<Made> { const m = staff ? await requireMerchant(ctx, req, key.includes("/passes") ? ["owner", "manager"] : undefined) : null; return JSON.parse(await ctx.runMutation(D.post, { key, params: req.params, query: {}, bodyJson: JSON.stringify(req.body ?? {}), appUrl: "", ...(m ? { userId: m.userId, merchantId: m.merchantId, role: m.role, staffRole: m.staffRole ?? undefined, viewOnly: m.viewOnly } : {}) })) as Made; }
/** Save the order, send the prompt, and give a payer without an account a secret to follow it. */
const pay = (key: string, staff = false): Routes[string] => async (ctx, req) => {
  const { charge: input, ...json } = await step(ctx, req, key, staff); if (!input) return { status: staff ? 201 : 200, json };
  const token = randomToken(16), r = await charge(ctx, { ...input, publicToken: token });
  if (r.status === "failed") throw bad(r.message || "The prompt could not be sent", "PROMPT_FAILED");
  if (r.status === "duplicate") throw bad("A prompt is already waiting on this phone. Enter your PIN, or wait 3 minutes and try again.", "PROMPT_WAITING");
  return { status: 201, json: { ...json, paymentId: r.paymentId, token, ...(staff ? { payment: { id: r.paymentId, status: "PENDING", amount: json.amount ?? input.amountCents / 100 } } : {}) } };
};
const general = routesFrom(handlers, D.get, D.post), cell = (x: string) => `"${(/^[=+\-@]/.test(x) ? "'" + x : x).replace(/"/g, '""')}"`;

export const routes: Routes = {
  ...general,
  "GET /county/export.csv": async (ctx, req) => { const { rows } = (await general["GET /county/export.csv"](ctx, req)).json as { rows: string[][] }; return { raw: { body: rows.map((l) => l.map(cell).join(",")).join("\n"), contentType: "text/csv; charset=utf-8", filename: "county-transactions.csv" } }; },
  "POST /merchant/lots/:id/exit/pay": pay("POST /merchant/lots/:id/exit/pay#", true),
  "POST /merchant/lots/:id/passes": pay("POST /merchant/lots/:id/passes#", true),
  "POST /pay/zone/:code": pay("POST /pay/zone/:code#"),
  "POST /pay/season/:till": pay("POST /pay/season/:till#"),
  "POST /pay/penalty/:code": pay("POST /pay/penalty/:code#"),
  "POST /pay/lot/:id": pay("POST /pay/lot/:id#"),
};