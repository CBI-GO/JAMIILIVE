/**
 * Shared building blocks for every Jamii area's HTTP routes (convex/jamii/<area>/routes.ts).
 * A route key is "METHOD /path" (path without the /api prefix); ":name" parts become req.params.name.
 */
import { ConvexError } from "convex/values";
import { z } from "zod";
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { HttpError, bad, sha256Hex } from "./lib";

export type Req = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  rawBody?: string; // as it arrived, to check signatures
  headers: Headers;
  params: Record<string, string>;
};
/** json is sent as JSON; raw (CSV, text, HTML) is sent as is. keep: phones may save it for a year. */
export type Res = { status?: number; json?: unknown; raw?: { body: string | ArrayBuffer; contentType: string; filename?: string; keep?: boolean } };
export type Handler = (ctx: ActionCtx, req: Req) => Promise<Res>;
export type Routes = Record<string, Handler>;

/** Validate a request body (or query object) with zod; the first problem becomes a 400. */
export const parse = <S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> => {
  const r = schema.safeParse(data ?? {});
  if (!r.success) throw bad(r.error.issues[0]?.message ?? "Invalid request", "VALIDATION");
  return r.data;
};
/** Query string as a plain object, for parse(). */
export const queryObject = (req: Req) => Object.fromEntries(req.query.entries());

/** Throw this from queries/mutations: the router turns it into the same HTTP error. */
export const fail = (status: number, message: string, code: string) => new ConvexError({ status, message, code });

/** Turn errors thrown inside queries/mutations ({ status, message, code }) back into HTTP errors. */
export function asHttpError(e: unknown): HttpError {
  if (e instanceof HttpError) return e;
  if (e instanceof ConvexError) {
    const d: unknown = e.data;
    if (d && typeof d === "object" && "message" in d) {
      const o = d as { status?: unknown; message?: unknown; code?: unknown };
      return new HttpError(typeof o.status === "number" ? o.status : 400, String(o.message), typeof o.code === "string" ? o.code : "BAD_REQUEST");
    }
  }
  console.error("jamii api", e);
  return new HttpError(500, "Something went wrong. Please try again.", "SERVER_ERROR");
}

/** A result of { error, code } from a mutation that must save its change (e.g. a wrong PIN try) before failing. */
export function orFail<T extends object>(r: T | { error: string; code: string }): T {
  if ("error" in r && typeof r.error === "string") throw bad(r.error, (r as { code: string }).code);
  return r as T;
}

const bearer = (req: Req) => {
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7) : "";
};

/** The signed-in Jamii user (session token in the Authorization header). */
export async function requireUser(ctx: ActionCtx, req: Req): Promise<Id<"ttUsers">> {
  const token = bearer(req);
  if (!token) throw new HttpError(401, "Please log in", "UNAUTHENTICATED");
  const s = await ctx.runQuery(internal.jamii.accounts.sessionUser, { tokenHash: await sha256Hex(token) });
  if (!s) throw new HttpError(401, "Session expired, please log in again", "UNAUTHENTICATED");
  if (s.status !== "active") throw new HttpError(403, "Account suspended", "FORBIDDEN");
  if (s.locked) throw new HttpError(423, "Enter your PIN to continue", "LOCKED");
  await seen(ctx, req, s);
  return s.id;
}

/** Settings → Devices: when and on which device each session was last used (written at most every 10 minutes). */
async function seen(ctx: ActionCtx, req: Req, s: { sessionId?: Id<"ttSessions">; lastSeenAt?: string | null; deviceId?: string | null; app?: string | null }) {
  if (!s.sessionId) return;
  const deviceId = req.headers.get("x-device-id")?.slice(0, 64) || undefined, app = req.headers.get("x-app")?.slice(0, 60) || undefined;
  const stale = !s.lastSeenAt || Date.parse(s.lastSeenAt) < Date.now() - 10 * 60_000;
  if (!stale && (!deviceId || deviceId === s.deviceId) && (!app || app === s.app)) return;
  try {
    await ctx.runMutation(internal.jamii.accounts.touchSession, { sessionId: s.sessionId, deviceId, device: req.headers.get("x-device")?.slice(0, 60) || undefined, app });
  } catch { /* never block a request for this */ }
}

/** The session behind this request (for "this device" in Settings → Devices). */
export async function currentSession(ctx: ActionCtx, req: Req): Promise<{ userId: Id<"ttUsers">; sessionId: Id<"ttSessions"> }> {
  const token = bearer(req);
  if (!token) throw new HttpError(401, "Please log in", "UNAUTHENTICATED");
  const s = await ctx.runQuery(internal.jamii.accounts.sessionUser, { tokenHash: await sha256Hex(token) });
  if (!s) throw new HttpError(401, "Session expired, please log in again", "UNAUTHENTICATED");
  if (s.status !== "active") throw new HttpError(403, "Account suspended", "FORBIDDEN");
  if (s.locked) throw new HttpError(423, "Enter your PIN to continue", "LOCKED");
  await seen(ctx, req, s);
  return { userId: s.id, sessionId: s.sessionId };
}

/** Signed-in user if there is one (public pages that show more when signed in). */
export async function optionalUser(ctx: ActionCtx, req: Req): Promise<Id<"ttUsers"> | null> {
  const token = bearer(req);
  if (!token) return null;
  const s = await ctx.runQuery(internal.jamii.accounts.sessionUser, { tokenHash: await sha256Hex(token) });
  return s && s.status === "active" && !s.locked ? s.id : null;
}

export type MerchantAccess = {
  userId: Id<"ttUsers">;
  merchantId: Id<"ttMerchants">;
  role: string; // owner | manager | operator | viewer (Jamii admin, read only)
  staffRole: string | null;
  viewOnly: boolean;
};

/**
 * The business the user acts for: X-Merchant-Id header, otherwise their first business.
 * roles: who may call (e.g. ["owner","manager"]). Jamii admins may only read (GET) any business.
 */
export async function requireMerchant(ctx: ActionCtx, req: Req, roles?: string[]): Promise<MerchantAccess> {
  const userId = await requireUser(ctx, req);
  const wanted = req.headers.get("x-merchant-id") ?? undefined;
  const m = await ctx.runQuery(internal.jamii.core.merchants.access, { userId, wanted });
  if (!m) throw new HttpError(403, "You are not registered as a merchant", "FORBIDDEN");
  if (m.paused) throw new HttpError(403, `Your access to ${m.name} is paused. Ask the business admin.`, "FORBIDDEN");
  if (m.viewOnly && !["GET", "HEAD"].includes(req.method))
    throw new HttpError(403, "View only: Jamii admins can see this business but not change it.", "FORBIDDEN");
  if (roles && !m.viewOnly && !roles.includes(m.role)) throw new HttpError(403, "Only " + roles.join("/") + " can do this", "FORBIDDEN");
  return { userId, merchantId: m.merchantId, role: m.role, staffRole: m.staffRole, viewOnly: m.viewOnly };
}

/** Jamii admin only. */
export async function requireAdmin(ctx: ActionCtx, req: Req): Promise<Id<"ttUsers">> {
  const userId = await requireUser(ctx, req);
  const me = await ctx.runQuery(internal.jamii.accounts.me, { userId });
  if (!me.user.roles.includes("admin")) throw new HttpError(403, "Jamii admins only", "FORBIDDEN");
  return userId;
}

/** Moderators and Jamii admins: the list of reports, nothing else. */
export async function requireModerator(ctx: ActionCtx, req: Req): Promise<Id<"ttUsers">> {
  const userId = await requireUser(ctx, req);
  const me = await ctx.runQuery(internal.jamii.accounts.me, { userId });
  if (!me.user.roles.some((x) => x === "admin" || x === "moderator")) throw new HttpError(403, "Jamii moderators only", "FORBIDDEN");
  return userId;
}

// ---------------- money and dates ----------------
/** KES (may have 2 decimals) to whole cents. */
export const toCents = (kes: number) => Math.round(kes * 100);
/** Whole cents to KES, as the app shows it. */
export const kes = (cents: number | undefined | null) => (cents ?? 0) / 100;
export const formatKes = (cents: number) => "KES " + (cents / 100).toLocaleString("en-KE", { maximumFractionDigits: 2 });
/** Today's date in Nairobi (UTC+3, no daylight saving) as YYYY-MM-DD. */
export const nairobiDay = (ms = Date.now()) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);
/** Mask a phone for screens other than the owner's: 2547••••5678. */
export const maskPhone = (p: string) => (p.length > 8 ? p.slice(0, 4) + "••••" + p.slice(-4) : p);
/** Safe JSON parse with a fallback. */
export function jsonOr<T>(text: string | undefined | null, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}