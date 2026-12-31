/** Jamii "cover" HTTP routes: insurance, pension, co-ops, credit reports, pilot dashboard. See data.ts. */
import { internal } from "../../_generated/api";
import type { ActionCtx } from "../../_generated/server";
import type { Req, Routes } from "../kit";
import { requireMerchant, requireUser } from "../kit";
import { bad } from "../lib";
import { routesFrom } from "../core/area";
import { payPlan } from "./daily";
import { handlers } from "./data";
import type { Out } from "./data";

const D = internal.jamii.cover.data;
const mine = async (ctx: ActionCtx, req: Req, key: string) => JSON.parse(await ctx.runMutation(D.post, { key, params: req.params, query: {}, bodyJson: JSON.stringify(req.body ?? {}), appUrl: "", userId: await requireUser(ctx, req) })) as { out: Out | null; plan?: object };
const pages = routesFrom(handlers, D.get, D.post);

export const routes: Routes = {
  ...pages,
  "POST /cover/plans": async (ctx, req) => { const { out, plan } = await mine(ctx, req, "POST /cover/plans#"), r = out ? await payPlan(ctx, out) : { accepted: false, message: "No active Jamii Wallet" }; return { status: 201, json: { plan, first: { ok: r.accepted, message: r.message } } }; },
  "POST /cover/plans/:id/pay": async (ctx, req) => { const { out } = await mine(ctx, req, "POST /cover/plans/:id/pay#"); if (!out) throw bad("Open your Jamii Wallet first", "NO_WALLET"); const r = await payPlan(ctx, out); if (!r.accepted) throw bad(`Payment failed: ${r.message}`, "PAY_FAILED"); return { json: { ok: true, reference: r.reference } }; },
  "POST /coop/payouts/:id/pay": async (ctx, req) => { const m = await requireMerchant(ctx, req, ["owner", "manager"]), s = JSON.parse(await ctx.runMutation(D.post, { key: "POST /coop/payouts/:id/pay#", params: req.params, query: {}, bodyJson: "{}", appUrl: "", userId: m.userId, merchantId: m.merchantId, role: m.role, staffRole: m.staffRole ?? undefined, viewOnly: m.viewOnly })) as { account: string; reason: string; out: Array<{ refId: string; receiverNumber: string; amountKes: number }> }; await ctx.scheduler.runAfter(0, internal.jamii.cover.daily.sendLines, s); return { json: { ok: true, sent: s.out.length, failed: 0, status: "sending" } }; },
  "GET /pilot/public/:token": async (ctx, req) => { const r = await pages["GET /pilot/public/:token"](ctx, req); await ctx.runMutation(D.post, { key: "POST /pilot/seen#", params: req.params, query: {}, bodyJson: "{}", appUrl: "" }); return r; },
};