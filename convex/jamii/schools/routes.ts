/** Jamii "schools" HTTP routes: the school desk (/ims), the parents' and students' pages (/portal) and My apps. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { ActionCtx } from "../../_generated/server";
import type { Handler, Req, Routes } from "../kit";
import { asHttpError, parse, requireMerchant, requireUser } from "../kit";
import { checkHolder } from "../core/holder";
import { cardBody } from "../wallet/familyRoutes";
import { howShape, payNow } from "../wallet/pay";
import { bad, sha256Hex } from "../lib";
import { routesFrom } from "../core/area";
import { charge } from "../core/charge";
import type { ChargeInput } from "../core/charge";
import { checkCode, sendCode } from "../core/codes";
import * as desk from "./desk";
import * as portal from "./portal";

const D = internal.jamii.schools.desk, P = internal.jamii.schools.portal;
/** Run one of desk.ts's "#" steps as the signed-in member of staff. */
async function step<T>(ctx: ActionCtx, req: Req, key: string, body: unknown): Promise<T> { const m = await requireMerchant(ctx, req); return JSON.parse(await ctx.runMutation(D.post, { key, params: req.params, query: {}, bodyJson: JSON.stringify(body ?? {}), appUrl: (req.headers.get("origin") ?? "").replace(/\/$/, ""), userId: m.userId, merchantId: m.merchantId, role: m.role, staffRole: m.staffRole ?? undefined, viewOnly: m.viewOnly })) as T; }
const hashed = async (req: Req) => { const t = req.headers.get("x-portal-token"); return t ? await sha256Hex(t) : ""; };
async function ask(ctx: ActionCtx, input: ChargeInput) { const r = await charge(ctx, input); if (r.status === "failed") throw bad(r.message || "The prompt could not be sent", "PROMPT_FAILED"); return r; }

const pages = routesFrom(portal.handlers, P.get, P.post), withToken: Routes = {};
for (const [key, run] of Object.entries(pages)) { const h: Handler = async (ctx, req) => { req.query.delete("portal_token"); const t = await hashed(req); if (t) req.query.set("portal_token", t); return run(ctx, req); }; withToken[key] = key.includes("/portal/") ? h : run; }

export const routes: Routes = {
  ...routesFrom(desk.handlers, D.get, D.post),
  ...withToken,
  "POST /ims/people/import": async (ctx, req) => {
    const { rows } = parse(z.object({ rows: z.array(z.record(z.unknown())).min(1).max(1000) }), req.body), out = { added: 0, skipped: 0 };
    for (let i = 0; i < rows.length; i += 100) { const r = await step<{ added: number; skipped: number }>(ctx, req, "POST /ims/people/import#", { rows: rows.slice(i, i + 100) }); out.added += r.added; out.skipped += r.skipped; }
    return { json: out };
  },
  "POST /ims/fees/prompt": async (ctx, req) => { const r = await ask(ctx, await step<ChargeInput>(ctx, req, "POST /ims/fees/prompt#", req.body)); return { status: 201, json: { paymentId: r.paymentId, status: "PENDING" } }; },
  "POST /ims/canteen/sell": async (ctx, req) => {
    const { pin, pinQr, pinOk: _never, ...rest } = parse(z.object({ code: z.string().trim().min(3).max(60), pin: z.string().max(8).optional(), pinQr: z.string().max(80).optional() }).passthrough(), req.body), m = await requireMerchant(ctx, req);
    const who = JSON.parse(await ctx.runQuery(D.get, { key: "GET /ims/canteen/look", params: {}, query: { code: rest.code }, bodyJson: "", appUrl: "", userId: m.userId, merchantId: m.merchantId, role: m.role, staffRole: m.staffRole ?? undefined, viewOnly: m.viewOnly })) as { name: string; card: { qr: string; status: string; pin: string | null } | null };
    // the parent gave the child a PIN: it is needed for every sale, also from the canteen account
    const pinOk = who.card?.pin && who.card.status === "active" ? await checkHolder(ctx, who.card.qr, { pin, pinQr }) : false;
    const s = await step<{ done?: object; charge: ChargeInput; name: string; photo: string | null }>(ctx, req, "POST /ims/canteen/sell#", { ...rest, pinOk }); if (s.done) return { json: s.done };
    const r = await ask(ctx, s.charge); return { json: { ok: true, pocket: true, paymentId: r.paymentId, status: "PENDING", asks: r.status === "awaiting_approval", name: s.name, photo: s.photo } };
  },
  // The answer is the same whether or not the phone is listed, so nobody can fish for parents' numbers.
  "POST /portal/:slug/otp": async (ctx, req) => {
    const { phone } = parse(z.object({ phone: z.string().min(9).max(20) }), req.body), w = JSON.parse(await ctx.runQuery(P.get, { key: "GET /portal/:slug/listed#", params: req.params, query: { phone }, bodyJson: "", appUrl: "" })) as { name: string; phone: string; listed: boolean }; if (!w.listed) return { json: { sent: true } };
    try { return { json: { sent: true, ...(await sendCode(ctx, w.phone, "portal", (c) => `${w.name} portal code: ${c}. Never share it.`)) } }; } catch (e) { const h = asHttpError(e); if (h.code === "OTP_THROTTLED") return { json: { sent: true } }; throw h; }
  },
  "POST /portal/:slug/verify": async (ctx, req) => {
    const b = parse(z.object({ phone: z.string().min(9).max(20), code: z.string().trim().regex(/^\d{4,8}$/, "Type the code from the WhatsApp") }), req.body), w = JSON.parse(await ctx.runQuery(P.get, { key: "GET /portal/:slug/listed#", params: req.params, query: { phone: b.phone }, bodyJson: "", appUrl: "" })) as { phone: string };
    await checkCode(ctx, w.phone, "portal", b.code);
    return { json: JSON.parse(await ctx.runMutation(P.post, { key: "POST /portal/:slug/token#", params: req.params, query: {}, bodyJson: JSON.stringify({ phone: w.phone }), appUrl: "" })) as object };
  },
  /** Pocket money rules: the child's PIN is hashed here, and paying without asking needs the parent's own PIN. */
  "POST /portal/:slug/pocket/:personId": async (ctx, req) => pages["POST /portal/:slug/pocket/:personId"](ctx, { ...req, body: await cardBody(ctx, req) }),
  "POST /portal/:slug/pay": async (ctx, req) => { const t = await hashed(req), input = JSON.parse(await ctx.runMutation(P.post, { key: "POST /portal/:slug/pay#", params: req.params, query: t ? { portal_token: t } : {}, bodyJson: JSON.stringify(req.body ?? {}), appUrl: "" })) as ChargeInput, how = parse(z.object(howShape), req.body), userId = how.payWith === "wallet" ? await requireUser(ctx, req) : undefined;
    const r = await payNow(ctx, input, how, userId ?? input.clientId); if (r.status === "failed") throw bad(r.message || "The prompt could not be sent", "PROMPT_FAILED"); return { status: 201, json: { paymentId: r.paymentId, status: "PENDING", step: r.step } };
  },
};