/**
 * The Jamii API. The app calls https://<deployment>.convex.site/api/... (src/api.js); each area adds its own routes.
 */
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { env, httpAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  HttpError, PIN_RE, WEAK_PINS, bad, checkPin, hashPin, normalizePhone, randomDigits, randomToken, sha256Hex,
} from "./lib";
import { NETWORKS } from "./client";
import { checkMyPin } from "./wallet/pay";
import { routes as walletRoutes } from "./wallet/routes";
import { routes as billsRoutes } from "./bills/routes";
import { routes as marketRoutes } from "./market/routes";
import { routes as eventsRoutes } from "./events/routes";
import { routes as socialRoutes } from "./social/routes";
import { routes as travelRoutes } from "./travel/routes";
import { routes as businessRoutes } from "./business/routes";
import { routes as countyRoutes } from "./county/routes";
import { routes as schoolsRoutes } from "./schools/routes";
import { routes as moreRoutes } from "./more/routes";
import { routes as coverRoutes } from "./cover/routes";
import { routes as adminRoutes } from "./admin/routes";
import { routes as erpRoutes } from "./erp/routes";
import { routes as chatRoutes } from "./chat/routes";
import { routes as netiplayRoutes } from "./netiplay/routes";
import { aiRoutes } from "./ai/routes";
import { hubRoutes } from "./hub";
import { plusRoutes } from "./plus/routes";
import type { Handler, Req, Res, Routes } from "./kit";
import { asHttpError, currentSession, orFail, parse, requireUser } from "./kit";
import { DRAFT_KEY } from "./safety";
import { careRoutes } from "./care/routes";
import { mailRoutes } from "./mail/routes";
import { phoneRoutes } from "./phone/routes";
import * as cbi from "./cbi/data";
import { bookRoutes } from "./book/routes";
import { prosRoutes } from "./pros/routes";
import { advertsRoutes } from "./adverts/routes";
import * as voice from "./voice/data";
import * as news from "./news/data";
import { routesFrom } from "./core/area";
import { isSandbox, isSimulated, noRealMoney } from "./core/olefi";
import { routes as pushRoutes } from "./core/push";
import { routes as mediaRoutes } from "./core/media";
import { sendWhatsApp, reawapReady } from "./core/reawap";


export function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  const allowed = (env.CORS_ORIGINS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!origin || (allowed.length && !allowed.includes(origin))) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    Vary: "Origin",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Merchant-Id, X-Portal-Token, Accept, Idempotency-Key, X-Device-Id, X-Device, X-App",
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400",
  };
}

// ---------------- sign-in helpers ----------------
const PHONE = z.object({ phone: z.string().min(9).max(16), country: z.enum(["KE", "TZ"]).optional(), hx: z.string().optional() });
const hxHashOf = async (hx: string | undefined) => (hx ? await sha256Hex(hx) : undefined);

async function newSession(): Promise<{ token: string; hash: string }> {
  const token = "tt_" + randomToken(32);
  return { token, hash: await sha256Hex(token) };
}

const GOOGLE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
/** The answer of the Google button: signed by Google, made for our own client id, and not expired. */
async function verifyGoogle(idToken: string) {
  if (!env.AUTH_GOOGLE_ID) throw new HttpError(503, "Google sign-in is not set up yet (AUTH_GOOGLE_ID).", "GOOGLE_NOT_READY");
  try {
    const { payload } = await jwtVerify(idToken, GOOGLE_KEYS, { audience: env.AUTH_GOOGLE_ID, issuer: ["https://accounts.google.com", "accounts.google.com"], algorithms: ["RS256"], clockTolerance: 60 });
    if (!payload.sub) throw new Error("sub");
    const email = typeof payload.email === "string" ? payload.email.toLowerCase() : undefined;
    return { sub: payload.sub, email, emailVerified: payload.email_verified === true && !!email, name: typeof payload.name === "string" ? payload.name : undefined };
  } catch (e) {
    console.warn("google sign-in refused:", e instanceof Error ? e.name : "error");
    throw new HttpError(401, "Your Google sign-in expired. Sign in again.", "GOOGLE_EXPIRED");
  }
}

/** Login code: shown on the screen only while testing. With real money it goes by WhatsApp or not at all. */
const showCodeOnScreen = () => !reawapReady() && noRealMoney();
const tokenOf = (req: Req) => (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");

// ---------------- endpoints ----------------
const baseRoutes: Record<string, Handler> = {
  ...pushRoutes,
  ...mediaRoutes,
  "GET /public/config": async () => ({
    json: { mode: isSimulated() ? "test" : isSandbox() ? "sandbox" : "live", googleClientId: env.AUTH_GOOGLE_ID ?? null, countries: ["KE"], whatsapp: reawapReady(), referralReward: 50, olefiSignupUrl: null },
  }),

  "POST /auth/google": async (ctx, req) => {
    const { idToken } = parse(z.object({ idToken: z.string().min(20).max(8000) }), req.body);
    const h = await verifyGoogle(idToken);
    const hx = "hx_" + randomToken(32);
    const r = await ctx.runMutation(internal.jamii.accounts.createGooglePass, {
      tokenHash: await sha256Hex(hx), sub: h.sub, email: h.email, emailVerified: h.emailVerified, name: h.name,
    });
    return { json: { hx, staffInvite: null, email: h.email ?? null, name: h.name ?? null, ...r } };
  },

  // the owner's Google email opens the owner account: no code to the phone, only a PIN of their own
  "POST /auth/owner-setup": async (ctx, req) => {
    const b = parse(z.object({ hx: z.string().min(10).max(100), pin: z.string().regex(PIN_RE, "PIN must be 4 to 6 digits") }), req.body);
    if (WEAK_PINS.includes(b.pin)) throw bad("That PIN is too easy to guess. Pick another one.", "WEAK_PIN");
    const s = await newSession();
    return { json: { token: s.token, ...(await ctx.runMutation(internal.jamii.accounts.ownerSetup, { hxHash: await sha256Hex(b.hx), pinHash: await hashPin(b.pin), sessionHash: s.hash })) } };
  },

  "POST /auth/start": async (ctx, req) => {
    const b = parse(PHONE, req.body);
    return { json: await ctx.runQuery(internal.jamii.accounts.start, { phone: normalizePhone(b.phone), hxHash: await hxHashOf(b.hx) }) };
  },

  "POST /auth/phone-code": async (ctx, req) => {
    const b = parse(PHONE.extend({ purpose: z.enum(["signup", "pin_reset"]).default("signup"), lang: z.enum(["en", "sw"]).optional() }), req.body);
    if (!reawapReady() && !noRealMoney()) throw new HttpError(503, "WhatsApp codes are not switched on yet. Call Jamii support.", "WHATSAPP_NOT_READY");
    const phone = normalizePhone(b.phone);
    const code = randomDigits(6);
    await ctx.runMutation(internal.jamii.accounts.issueCode, {
      phone, purpose: b.purpose, hxHash: await hxHashOf(b.hx), codeHash: await sha256Hex(`${phone}:login:${code}`),
      proof: showCodeOnScreen() ? "screen" : "whatsapp",
    });
    // until WhatsApp is connected (REAWAP_API_KEY) the code is shown on screen
    if (showCodeOnScreen()) return { json: { sent: true, phone, devCode: code, shownOnScreen: true } };
    if (!(await sendWhatsApp(phone, `Jamii: your code is ${code}. It works for 5 minutes. Never share it.`)))
      throw new HttpError(502, "The WhatsApp message could not be sent. Check that this number has WhatsApp, then try again.", "WHATSAPP_FAILED");
    return { json: { sent: true, phone } };
  },

  "POST /auth/phone-code/verify": async (ctx, req) => {
    const b = parse(PHONE.extend({ code: z.string().regex(/^\d{4,8}$/, "Enter the code"), purpose: z.enum(["signup", "pin_reset"]).default("signup") }), req.body);
    const phone = normalizePhone(b.phone);
    const token = randomToken(24);
    const r = orFail(await ctx.runMutation(internal.jamii.accounts.verifyCode, {
      phone, purpose: b.purpose, hxHash: await hxHashOf(b.hx),
      codeHash: await sha256Hex(`${phone}:login:${b.code.trim()}`), checkTokenHash: await sha256Hex(token),
    }));
    return { json: { checkId: r.checkId, token, purpose: b.purpose, phone, number: r.number ?? null } };
  },

  "POST /auth/setup": async (ctx, req) => {
    const b = parse(z.object({
      checkId: z.string().min(5).max(64), token: z.string().min(10).max(80), pin: z.string().regex(PIN_RE, "PIN must be 4 to 6 digits"),
      username: z.string().trim().regex(/^[A-Za-z0-9_. ]{3,24}$/, "Username: 3–24 letters, numbers, dot or underscore").optional().or(z.literal("")),
      email: z.string().trim().email().max(120).optional().or(z.literal("")),
      name: z.string().trim().min(3).max(80).optional(),
      firstName: z.string().trim().min(2).max(40).optional(), lastName: z.string().trim().min(2).max(40).optional(),
      lang: z.enum(["en", "sw"]).optional(), ref: z.string().trim().max(12).optional(), campaign: z.string().trim().max(20).optional(),
      hx: z.string().optional(),
    }), req.body);
    if (WEAK_PINS.includes(b.pin)) throw bad("That PIN is too easy to guess. Pick another one.", "WEAK_PIN");
    const s = await newSession();
    const r = await ctx.runMutation(internal.jamii.accounts.setup, {
      checkId: b.checkId, checkTokenHash: await sha256Hex(b.token), pinHash: await hashPin(b.pin), hxHash: await hxHashOf(b.hx),
      sessionHash: s.hash, firstName: b.firstName, lastName: b.lastName, name: b.name,
      username: b.username || undefined, email: b.email || undefined, lang: b.lang, ref: b.ref, campaign: b.campaign,
    });
    return { json: { token: s.token, ...r } };
  },

  "POST /auth/pin-login": async (ctx, req) => {
    const b = parse(PHONE.extend({ pin: z.string().max(6) }), req.body);
    const hxHash = await hxHashOf(b.hx);
    const u = await ctx.runQuery(internal.jamii.accounts.pinLoginLookup, { phone: normalizePhone(b.phone), hxHash });
    const ok = await checkPin(b.pin, u.pinHash);
    const s = await newSession();
    const r = orFail(await ctx.runMutation(internal.jamii.accounts.pinLoginResult, { userId: u.userId, ok, hxHash, sessionHash: s.hash }));
    return { json: { token: s.token, ...r } };
  },

  // the 5-minute lock
  "POST /auth/lock": async (ctx, req) => ({ json: await ctx.runMutation(internal.jamii.accounts.lock, { tokenHash: await sha256Hex(tokenOf(req)) }) }),
  "POST /auth/unlock": async (ctx, req) => {
    const { pin } = parse(z.object({ pin: z.string().max(6) }), req.body), tokenHash = await sha256Hex(tokenOf(req));
    const u = await ctx.runQuery(internal.jamii.accounts.unlockLookup, { tokenHash });
    return { json: orFail(await ctx.runMutation(internal.jamii.accounts.unlockResult, { tokenHash, ok: await checkPin(pin, u.pinHash) })) };
  },

  "GET /auth/me": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.accounts.me, { userId: await requireUser(ctx, req) }) }),

  "PATCH /auth/me": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const { name } = parse(z.object({ name: z.string().trim().min(2).max(80) }), req.body);
    return { json: await ctx.runMutation(internal.jamii.accounts.setName, { userId, name }) };
  },

  "GET /auth/profile": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.accounts.profile, { userId: await requireUser(ctx, req) }) }),

  "PATCH /auth/profile": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({
      username: z.string().trim().regex(/^[A-Za-z0-9_. ]{3,24}$/).optional().or(z.literal("")),
      email: z.string().trim().email().max(120).optional().or(z.literal("")),
      accountType: z.enum(["personal", "business"]).optional(),
    }), req.body);
    return { json: await ctx.runMutation(internal.jamii.accounts.updateProfile, { userId, ...b }) };
  },

  "POST /auth/pin/change": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({ oldPin: z.string().max(6), newPin: z.string().regex(PIN_RE, "PIN must be 4 to 6 digits") }), req.body);
    if (WEAK_PINS.includes(b.newPin)) throw bad("That PIN is too easy to guess. Pick another one.", "WEAK_PIN");
    await checkMyPin(ctx, userId, 0, b.oldPin, true); // wrong tries count: 5 lock the PIN for 30 minutes
    if (b.oldPin === b.newPin) throw bad("Choose a PIN that is not your old one", "SAME_PIN");
    return { json: await ctx.runMutation(internal.jamii.accounts.setPin, { userId, pinHash: await hashPin(b.newPin) }) };
  },

  "GET /auth/notices": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.accounts.notices, { userId: await requireUser(ctx, req) }) }),
  "POST /auth/notices/read": async (ctx, req) => ({ json: await ctx.runMutation(internal.jamii.accounts.readNotices, { userId: await requireUser(ctx, req) }) }),

  // Things the app checks on every screen once signed in: nothing pending yet
  "GET /staff/offers": async (ctx, req) => { await requireUser(ctx, req); return { json: { offers: [] } }; },
  "GET /v6/legal-status": async (ctx, req) => { await requireUser(ctx, req); return { json: { need: [] } }; },

  "GET /health": async () => ({ json: { ok: true, database: "convex" } }),

  // ---------------- Home, profile and settings ----------------
  "GET /client/profile": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.client.profile, { userId: await requireUser(ctx, req) }) }),

  "PATCH /client/settings": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({
      promptsEnabled: z.boolean().optional(),
      networkCode: z.string().refine((x) => x in NETWORKS, "Unknown network").optional(),
      lang: z.enum(["en", "sw"]).optional(),
      receiptChannel: z.enum(["sms", "whatsapp", "both"]).optional(),
      maxPerTxn: z.number().positive().max(250000).optional(),
      dailyLimit: z.number().positive().max(500000).optional(),
    }), req.body);
    return { json: await ctx.runMutation(internal.jamii.client.updateSettings, { userId, ...b }) };
  },

  "PUT /client/photo": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({ image: z.string().max(400000), consent: z.literal(true, { message: "Confirm consent for the photo" }) }), req.body);
    return { json: await ctx.runMutation(internal.jamii.client.setPhoto, { userId, image: b.image }) };
  },
  "DELETE /client/photo": async (ctx, req) => ({ json: await ctx.runMutation(internal.jamii.client.deletePhoto, { userId: await requireUser(ctx, req) }) }),

  "POST /client/qr/rotate": async (ctx, req) => ({ json: await ctx.runMutation(internal.jamii.client.rotateQr, { userId: await requireUser(ctx, req) }) }),
  "POST /client/cards/:code/void": async (ctx, req) => ({
    json: await ctx.runMutation(internal.jamii.client.voidCard, { userId: await requireUser(ctx, req), code: req.params.code }),
  }),

  // businesses you paid: payments move with "Wallet and payments", so none yet
  "GET /client/merchants": async (ctx, req) => { await requireUser(ctx, req); return { json: { merchants: [] } }; },
  "POST /client/merchants/:id/block": (ctx, req) => merchantFlag(ctx, req, "block", true),
  "DELETE /client/merchants/:id/block": (ctx, req) => merchantFlag(ctx, req, "block", false),
  "POST /client/merchants/:id/subscribe": (ctx, req) => merchantFlag(ctx, req, "subscribe", true),
  "DELETE /client/merchants/:id/subscribe": (ctx, req) => merchantFlag(ctx, req, "subscribe", false),

  // repeat payments move with "Wallet and payments"
  "GET /client/mandates": async (ctx, req) => { await requireUser(ctx, req); return { json: { mandates: [] } }; },

  "GET /client/vehicles": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.client.vehicles, { userId: await requireUser(ctx, req) }) }),
  "POST /client/vehicles": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const { plate } = parse(z.object({ plate: z.string().max(15) }), req.body);
    return { status: 201, json: await ctx.runMutation(internal.jamii.client.addVehicle, { userId, plate }) };
  },
  "DELETE /client/vehicles/:plate": async (ctx, req) => ({
    json: await ctx.runMutation(internal.jamii.client.removeVehicle, { userId: await requireUser(ctx, req), plate: req.params.plate }),
  }),

  "GET /client/referral": async (ctx, req) => ({
    json: await ctx.runMutation(internal.jamii.client.referral, { userId: await requireUser(ctx, req), appUrl: req.headers.get("origin") ?? "" }),
  }),

  "GET /w/home": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.client.home, { userId: await requireUser(ctx, req) }) }),
  // "Allow" requests come from payments, which move with "Wallet and payments"
  "GET /w/approvals": async (ctx, req) => { await requireUser(ctx, req); return { json: { items: [] } }; },

  // Home "For you": the usual tile order until Live, Market and Events move
  "GET /foryou": async (ctx, req) => {
    await requireUser(ctx, req);
    return {
      json: {
        personalised: false,
        tiles: ["live", "social", "market", "auctions", "events", "travel", "parcel", "wallet", "profiles", "collect", "family", "jobs", "bills"],
        channels: [], live: [], items: [], events: [], topics: [],
      },
    };
  },
  "GET /feed": async (ctx, req) => { await requireUser(ctx, req); return { json: emptyFeed(req) }; },
  "GET /feed/market": async (ctx, req) => { await requireUser(ctx, req); return { json: emptyFeed(req) }; },
  // new tickets move with "Events, tickets and JamiiLive"
  "GET /social/tickets-new": async (ctx, req) => { await requireUser(ctx, req); return { json: { items: [] } }; },

  "GET /me/quick": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.safety.quick, { userId: await requireUser(ctx, req) }) }),
  "PUT /me/quick": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const { items } = parse(z.object({ items: z.array(z.string().min(1).max(80)).max(24) }), req.body);
    return { json: await ctx.runMutation(internal.jamii.safety.setQuick, { userId, items }) };
  },
  "PUT /w/prefs": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({
      paySource: z.enum(["ask", "wallet", "mpesa"]).optional(),
      nopinLimit: z.number().min(0).max(2000).optional(),
      nopinConsent: z.boolean().optional(),
    }), req.body);
    return { json: await ctx.runMutation(internal.jamii.safety.setPrefs, { userId, ...b }) };
  },

  // ---------------- Safety ----------------
  "GET /me/overview": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.safety.overview, { userId: await requireUser(ctx, req) }) }),
  // complaints are about payments, which move with "Wallet and payments"
  "GET /me/disputes": async (ctx, req) => { await requireUser(ctx, req); return { json: { items: [] } }; },
  "GET /me/statement": async (ctx, req) => {
    await requireUser(ctx, req);
    return { json: { month: req.query.get("month") ?? null, items: [], totals: { in: 0, out: 0, count: 0 } } };
  },
  "GET /me/search": async (ctx, req) => { await requireUser(ctx, req); return { json: { items: [] } }; },
  "POST /me/freeze": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({ frozen: z.boolean(), code: z.string().regex(/^\d{4,8}$/, "Enter the code").optional() }), req.body);
    const codeHash = b.code ? await safetyCodeHash(userId, "unfreeze", b.code) : undefined;
    return { json: orFail(await ctx.runMutation(internal.jamii.safety.setFrozen, { userId, frozen: b.frozen, codeHash })) };
  },
  "POST /me/freeze/otp": (ctx, req) => safetyCode(ctx, req, "unfreeze"),
  "POST /me/trusted": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const { phone } = parse(z.object({ phone: z.string().max(20).nullable() }), req.body);
    return { json: await ctx.runMutation(internal.jamii.safety.setTrusted, { userId, phone: phone ? normalizePhone(phone) : null }) };
  },
  "GET /me/export": async (ctx, req) => ({ json: await ctx.runMutation(internal.jamii.safety.exportData, { userId: await requireUser(ctx, req) }) }),
  "POST /me/delete/otp": (ctx, req) => safetyCode(ctx, req, "delete_account"),
  "POST /me/delete": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const { code } = parse(z.object({ code: z.string().regex(/^\d{4,8}$/, "Enter the code") }), req.body);
    const codeHash = await safetyCodeHash(userId, "delete_account", code);
    return { json: orFail(await ctx.runMutation(internal.jamii.safety.deleteAccount, { userId, codeHash })) };
  },
  "GET /apps": async (ctx, req) => { await requireUser(ctx, req); return { json: { items: [] } }; },

  // ---------------- devices and sessions (Settings → Devices) ----------------
  "GET /auth/sessions": async (ctx, req) => { const s = await currentSession(ctx, req); return { json: await ctx.runQuery(internal.jamii.accounts.listSessions, { userId: s.userId, current: s.sessionId }) }; },
  "DELETE /auth/sessions/:id": async (ctx, req) => { const s = await currentSession(ctx, req); return { json: await ctx.runMutation(internal.jamii.accounts.endSession, { userId: s.userId, id: req.params.id, current: s.sessionId }) }; },
  "POST /auth/sessions/end-others": async (ctx, req) => { const s = await currentSession(ctx, req); return { json: await ctx.runMutation(internal.jamii.accounts.endOtherSessions, { userId: s.userId, current: s.sessionId }) }; },
  // works even when the session is locked or already gone: logging out must never fail
  "POST /auth/logout": async (ctx, req) => { const t = tokenOf(req); if (t) await ctx.runMutation(internal.jamii.accounts.endSessionByToken, { tokenHash: await sha256Hex(t) }); return { json: { ok: true } }; },

  // ---------------- drafts (forms that survive refresh, a lost connection and another device) ----------------
  "GET /me/drafts/:key": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.safety.getDraft, { userId: await requireUser(ctx, req), key: draftKey(req) }) }),
  "PUT /me/drafts/:key": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ data: z.unknown(), at: z.number().int().positive().optional() }), req.body);
    return { json: await ctx.runMutation(internal.jamii.safety.putDraft, { userId, key: draftKey(req), data: JSON.stringify(b.data ?? null), at: Math.min(b.at ?? Date.now(), Date.now() + 60_000) }) };
  },
  "DELETE /me/drafts/:key": async (ctx, req) => ({ json: await ctx.runMutation(internal.jamii.safety.dropDraft, { userId: await requireUser(ctx, req), key: draftKey(req) }) }),

  // ---------------- Jamii apps on the home screen ----------------
  "GET /me/apps": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.safety.installedApps, { userId: await requireUser(ctx, req), deviceId: req.headers.get("x-device-id")?.slice(0, 64) || undefined }) }),
  "POST /me/apps/opened": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ app: z.string().regex(/^[a-z0-9:-]{2,90}$/, "Unknown app") }), req.body), deviceId = req.headers.get("x-device-id")?.slice(0, 64);
    if (!deviceId) throw bad("This device has no id yet. Reload the app.", "NO_DEVICE");
    return { json: await ctx.runMutation(internal.jamii.safety.appOpened, { userId, app: b.app, deviceId, device: req.headers.get("x-device")?.slice(0, 60) || undefined }) };
  },
  "DELETE /me/apps/:id": async (ctx, req) => ({ json: await ctx.runMutation(internal.jamii.safety.forgetApp, { userId: await requireUser(ctx, req), id: req.params.id }) }),

  // ---------------- account activity (sign-ins, security changes and notices in one list) ----------------
  "GET /me/timeline": async (ctx, req) => {
    const userId = await requireUser(ctx, req), f = parse(z.object({ before: z.coerce.number().int().positive().optional(), kind: z.enum(["all", "security", "notices"]).optional() }), Object.fromEntries(req.query.entries()));
    return { json: await ctx.runQuery(internal.jamii.safety.timeline, { userId, before: f.before, kind: f.kind === "all" ? undefined : f.kind }) };
  },
  "GET /social/unread": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.client.unreadCounts, { userId: await requireUser(ctx, req) }) }),
};

const draftKey = (req: Req) => { const k = (req.params.key ?? "").toLowerCase(); if (!DRAFT_KEY.test(k)) throw bad("Unknown draft", "BAD_DRAFT"); return k; };

/** Feed pages: nothing to show until Live, Market and Events move. */
function emptyFeed(req: Req) {
  const page = Math.max(0, Number(req.query.get("page") ?? 0) || 0);
  return { page, next: null, items: [], personalised: false };
}

type SafetyPurpose = "unfreeze" | "delete_account";
const safetyCodeHash = (userId: Id<"ttUsers">, purpose: SafetyPurpose, code: string) => sha256Hex(`${userId}:${purpose}:${code.trim()}`);

/** Send a code for unfreezing or deleting the account (shown on screen until WhatsApp is connected). */
async function safetyCode(ctx: ActionCtx, req: Req, purpose: SafetyPurpose): Promise<Res> {
  const userId = await requireUser(ctx, req);
  const code = randomDigits(6);
  const { phone } = await ctx.runMutation(internal.jamii.safety.issueSafetyCode, { userId, purpose, codeHash: await safetyCodeHash(userId, purpose, code) });
  if (showCodeOnScreen()) return { json: { ok: true, sent: true, devCode: code } };
  if (!(await sendWhatsApp(phone, `Jamii: code ${code} to ${purpose === "unfreeze" ? "unfreeze" : "DELETE"} your account. Never share it.`)))
    throw new HttpError(502, "The WhatsApp message could not be sent. Check that this number has WhatsApp, then try again.", "WHATSAPP_FAILED");
  return { json: { ok: true, sent: true } };
}

/**
 * Every endpoint. Area routes are added after the base ones, so an area can replace a placeholder
 * (e.g. wallet replaces "GET /w/home").
 */
const AREAS: Routes[] = [hubRoutes, walletRoutes, billsRoutes, marketRoutes, eventsRoutes, socialRoutes, travelRoutes, businessRoutes, countyRoutes, schoolsRoutes, coverRoutes, moreRoutes, adminRoutes, erpRoutes, chatRoutes, netiplayRoutes, plusRoutes, careRoutes, mailRoutes, phoneRoutes, routesFrom(cbi.handlers, internal.jamii.cbi.data.get, internal.jamii.cbi.data.post), bookRoutes, prosRoutes, advertsRoutes, routesFrom(voice.handlers, internal.jamii.voice.data.get, internal.jamii.voice.data.post), routesFrom(news.handlers, internal.jamii.news.data.get, internal.jamii.news.data.post)];
const routes: Record<string, Handler> = Object.assign({}, baseRoutes, ...AREAS);

async function merchantFlag(ctx: ActionCtx, req: Req, flag: "block" | "subscribe", on: boolean): Promise<Res> {
  const userId = await requireUser(ctx, req);
  const merchantId = req.params.id;
  if (!merchantId || merchantId.length > 64) throw bad("Business not found", "NOT_FOUND");
  return { json: await ctx.runMutation(internal.jamii.client.setMerchantFlag, { userId, merchantId, flag, on }) };
}

/** Find the handler for "METHOD /path", allowing ":name" parts in route keys. */
function findRoute(method: string, path: string): { handler: Handler; params: Record<string, string> } | null {
  const exact = routes[`${method} ${path}`];
  if (exact) return { handler: exact, params: {} };
  const parts = path.split("/");
  for (const [key, handler] of Object.entries(routes)) {
    const [m, pattern] = key.split(" ");
    if (m !== method || !pattern.includes(":")) continue;
    const pp = pattern.split("/");
    if (pp.length !== parts.length) continue;
    const params: Record<string, string> = {};
    const ok = pp.every((p, i) => {
      if (p.startsWith(":")) {
        try { params[p.slice(1)] = decodeURIComponent(parts[i]); } catch { return false; }
        return parts[i].length > 0;
      }
      return p === parts[i];
    });
    if (ok) return { handler, params };
  }
  return null;
}

/**
 * Call one of Jamii's own endpoints from inside the server, as the same signed-in person (same token, same business).
 * Quick AI uses this, so the AI can only see and do what that person can.
 */
export async function callApi(ctx: ActionCtx, method: string, pathWithQuery: string, headers: Headers, body?: unknown): Promise<{ status: number; json: unknown }> {
  const url = new URL(pathWithQuery, "https://jamii.local");
  const found = findRoute(method, url.pathname);
  if (!found) return { status: 404, json: { error: "Not found" } };
  try {
    const r = await found.handler(ctx, { method, path: url.pathname, query: url.searchParams, body, rawBody: body === undefined ? "" : JSON.stringify(body), headers, params: found.params });
    return { status: r.status ?? 200, json: r.json ?? null };
  } catch (e) {
    const err = asHttpError(e);
    return { status: err.status, json: { error: err.message, code: err.code } };
  }
}
Object.assign(routes, aiRoutes(callApi));

export const jamiiApi = httpAction(async (ctx, request) => {
  const cors = corsHeaders(request);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, "").replace(/\/$/, "") || "/";
  const found = findRoute(request.method, path);
  const send = (status: number, json: unknown) =>
    new Response(JSON.stringify(json), { status, headers: { "Content-Type": "application/json", ...cors } });
  if (!found) {
    return send(503, { error: "This part of Jamii is being moved to the new database and opens soon.", code: "NOT_MOVED_YET" });
  }
  try {
    let body: unknown = undefined, rawBody = "";
    if (!["GET", "HEAD"].includes(request.method)) {
      const text = await request.text();
      if (text) {
        rawBody = text;
        if ((request.headers.get("content-type") ?? "").includes("form-urlencoded")) body = Object.fromEntries(new URLSearchParams(text)); // WhatsApp company callbacks
        else try { body = JSON.parse(text); } catch { throw bad("Invalid request", "BAD_JSON"); }
      }
    }
    // Idempotency-Key: a retried save (lost answer, double tap, offline queue) gets the first answer instead of saving twice
    const idem = idemKey(request), keyHash = idem ? await sha256Hex(`${tokenOf({ headers: request.headers } as Req)}|${request.method} ${path}|${idem}`) : null;
    if (keyHash) {
      const st = await ctx.runMutation(internal.jamii.accounts.idemStart, { keyHash });
      if (st.state === "done") return new Response(st.body, { status: st.status, headers: { "Content-Type": "application/json", "Idempotent-Replayed": "true", ...cors } });
      if (st.state === "busy") return send(409, { error: "This is already being saved. Wait a moment.", code: "IN_PROGRESS" });
    }
    let r: Res;
    try { r = await found.handler(ctx, { method: request.method, path, query: url.searchParams, body, rawBody, headers: request.headers, params: found.params }); }
    catch (e) { if (keyHash) await ctx.runMutation(internal.jamii.accounts.idemFinish, { keyHash }).catch(() => null); throw e; }
    if (keyHash) {
      const text = r.raw ? undefined : JSON.stringify(r.json ?? null);
      await ctx.runMutation(internal.jamii.accounts.idemFinish, { keyHash, ...(text !== undefined && text.length < 200_000 ? { status: r.status ?? 200, body: text } : {}) }).catch(() => null);
    }
    if (r.raw) {
      const headers: Record<string, string> = { "Content-Type": r.raw.contentType, ...cors };
      if (r.raw.keep) headers["Cache-Control"] = "public, max-age=31536000, immutable";
      if (r.raw.filename) headers["Content-Disposition"] = `attachment; filename="${r.raw.filename.replace(/"/g, "")}"`;
      return new Response(r.raw.body, { status: r.status ?? 200, headers });
    }
    return send(r.status ?? 200, r.json);
  } catch (e) {
    const err = asHttpError(e);
    if (err.code === "SERVER_ERROR") await ctx.runMutation(internal.jamii.care.errors.server, { message: e instanceof Error ? e.message : String(e), place: `${request.method} ${path}`, stack: e instanceof Error ? e.stack?.slice(0, 6000) : undefined }).catch(() => null); // the owner is told
    return send(err.status, { error: err.message, code: err.code });
  }
});

/** Only saves carry a key; reads never need one. Webhooks are left alone (their senders retry on purpose). */
function idemKey(request: Request): string | null {
  if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return null;
  const k = (request.headers.get("idempotency-key") ?? "").trim();
  return /^[A-Za-z0-9_-]{8,80}$/.test(k) && !new URL(request.url).pathname.includes("/webhooks/") ? k : null;
}

/** Session check for media uploads (convex/http.ts). */
export async function sessionUserId(ctx: ActionCtx, authHeader: string | null): Promise<Id<"ttUsers"> | null> {
  const token = (authHeader ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const s = await ctx.runQuery(internal.jamii.accounts.sessionUser, { tokenHash: await sha256Hex(token) });
  return s && s.status === "active" && !s.locked ? s.id : null;
}