/** The last small pieces (see data.ts), and clear answers for things Jamii stopped doing on purpose. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import { env } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import type { Handler, Req, Routes } from "../kit";
import { parse, requireUser } from "../kit";
import { appUrl } from "../wallet/routes";
import { HttpError, bad, normalizePhone, randomToken, sha256Hex } from "../lib";
import { routesFrom } from "../core/area";
import { charge } from "../core/charge";
import type { ChargeInput } from "../core/charge";
import { handlers } from "./data";
import { drawn } from "../social/seedData";
import { newSecret, stepOf } from "./totp";

const D = internal.jamii.more.data, CODE = z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") });
const gone = (message: string, code = "RETIRED"): Handler => async () => { throw new HttpError(410, message, code); };
const wrongCode = () => bad("That code is not right. Check the time on your phone and use a new code.", "TOTP_WRONG");
const pages = routesFrom(handlers, D.get, D.post);
async function brand(ctx: ActionCtx, req: Req) { return JSON.parse(await ctx.runQuery(D.get, { key: "GET /brand/:slug/logo#", params: req.params, query: {}, bodyJson: "{}", appUrl: "" })) as { name: string; slug: string; color: string | null; logo: string | null }; }
/** Turn two-step login on or off with a code from the app. */
const flip = (then: "on" | "off"): Handler => async (ctx, req) => { const userId = await requireUser(ctx, req), { code } = parse(CODE, req.body), s = await ctx.runQuery(D.secretOf, { userId }); if (!s.secret || s.on !== (then === "off")) throw bad(then === "on" ? (s.on ? "Two-step login is already on" : "Tap Set up first") : "Two-step login is not on", "BAD_STATE"); if (!(await ctx.runMutation(D.codeResult, { userId, step: await stepOf(s.secret, code), then }))) throw wrongCode(); return { json: { ok: true } }; };

export const routes: Routes = {
  ...pages,
  "POST /me/vouchers": async (ctx, req) => { const userId = await requireUser(ctx, req), s = JSON.parse(await ctx.runMutation(D.post, { key: "POST /me/vouchers#", params: {}, query: {}, bodyJson: JSON.stringify(req.body ?? {}), appUrl: "", userId })) as { code: string; charge: ChargeInput }, r = await charge(ctx, s.charge); if (r.status === "failed") throw bad(r.message ?? "The prompt could not be sent", "PROMPT_FAILED"); return { status: 201, json: { code: s.code, paymentId: r.paymentId, id: r.paymentId, status: "PENDING" } }; },
  // ---------------- two-step login ----------------
  "POST /v6/2fa/setup": async (ctx, req) => { const userId = await requireUser(ctx, req), secret = newSecret(); await ctx.runMutation(D.saveSecret, { userId, secret }); const { phone } = await ctx.runQuery(D.secretOf, { userId }); return { json: { secret, otpauth: `otpauth://totp/Jamii:${phone}?secret=${secret}&issuer=Jamii` } }; },
  "POST /v6/2fa/enable": flip("on"),
  "POST /v6/2fa/disable": flip("off"),
  "POST /v6/2fa/login": async (ctx, req) => { const { code } = parse(CODE, req.body), preHash = await sha256Hex((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "")), w = await ctx.runQuery(D.waiting, { tokenHash: preHash }), token = randomToken(32); if (!(await ctx.runMutation(D.codeResult, { userId: w.userId, step: await stepOf(w.secret, code), then: "login", preHash, sessionHash: await sha256Hex(token) }))) throw wrongCode(); return { json: { token } }; },
  // ---------------- drawn pictures of the demo data ----------------
  "GET /demo/pic/:name": async (_ctx, req) => { const svg = drawn(req.params.name); if (!svg) throw new HttpError(404, "No picture", "NOT_FOUND"); return { raw: { body: svg, contentType: "image/svg+xml; charset=utf-8", keep: true } }; },
  // ---------------- brand ----------------
  "GET /brand/:slug/logo": async (ctx, req) => { const b = await brand(ctx, req), [, type, data] = b.logo?.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/) ?? []; if (!data) throw new HttpError(404, "No logo", "NOT_FOUND"); return { raw: { body: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer, contentType: type } }; },
  "GET /b/:slug/manifest.webmanifest": async (ctx, req) => { const b = await brand(ctx, req), app = appUrl(req); return { raw: { contentType: "application/manifest+json", body: JSON.stringify({ name: b.name, short_name: b.name.slice(0, 12), start_url: `${app}/b/${b.slug}`, scope: `${app}/`, display: "standalone", background_color: "#F4F1EA", theme_color: b.color ?? "#0E3B2E", icons: [{ src: b.logo ?? `${app}/icon.svg`, sizes: "any" }] }) } }; },
  "GET /.well-known/security.txt": async (_ctx, req) => ({ raw: { contentType: "text/plain", body: `Contact: ${appUrl(req)}/support\nPreferred-Languages: en, sw\nPolicy: ${appUrl(req)}/security\nExpires: ${new Date(Date.now() + 365 * 864e5).toISOString()}\n` } }),
  "GET /health/deep": async (ctx, req) => { const r = await pages["GET /health/deep"](ctx, req); return { ...r, status: (r.json as { ok: boolean }).ok ? 200 : 503 }; },
  // ---------------- stopped on purpose ----------------
  "POST /auth/otp": gone("Sign in with your phone and PIN.", "USE_PHONE_PIN"),
  "POST /auth/verify": gone("Sign in with your phone and PIN.", "USE_PHONE_PIN"),
  "POST /auth/olefi-signup": gone("Create your Jamii account first, then open your wallet inside the app.", "USE_WALLET"),
  "POST /auth/olefi-confirm": gone("Create your Jamii account first, then open your wallet inside the app.", "USE_WALLET"),
  "POST /auth/olefi-kyc": gone("Create your Jamii account first, then open your wallet inside the app.", "USE_WALLET"),
  "POST /me/wallet/topup": gone("Use your Jamii Wallet: Home, Wallet."),
  "POST /me/wallet/settings": gone("Use your Jamii Wallet: Home, Wallet."),
  "POST /me/wallet/withdraw": gone("Use your Jamii Wallet: Home, Wallet."),
  "GET /me/wallet/history": async (ctx, req) => { await requireUser(ctx, req); return { json: { items: [] } }; }, // old in-app balance; the Jamii Wallet has its own statement
  "POST /me/dependents/:id/allowance": gone("Set limits in Pay-for-me instead."),
  "POST /me/credit": async (ctx, req) => { await requireUser(ctx, req); throw new HttpError(404, "This event does not use Jamii credit", "NOT_FOUND"); },
  "POST /pay/card/start": gone("Card payments are not switched on", "CARDS_OFF"),
  "POST /webhooks/paystack": gone("Card payments are not switched on", "CARDS_OFF"),
  "GET /media/:id": gone("This photo was on the old server. Add it again."),
  "POST /adminbiz/:id/direct": gone("Every business now has its own Jamii Wallet."),
};