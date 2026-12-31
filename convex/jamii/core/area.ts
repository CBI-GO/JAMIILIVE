/**
 * Shorter way to write an area's endpoints. Each handler is one function that runs inside ONE database transaction:
 *   "POST /bills/setup/points": on("manage", async (ctx, r) => { const b = r.body(schema); ...; return json })
 * GET handlers run as a query (read only); everything else as a mutation (all saved, or nothing).
 * Who may call is checked before the handler runs, and again here for the business's status.
 */
import { v } from "convex/values";
import type { z } from "zod";
import type { FunctionReference } from "convex/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { Routes } from "../kit";
import { asHttpError, fail, optionalUser, parse, requireAdmin, requireModerator, requireMerchant, requireUser } from "../kit";
import { HttpError } from "../lib";
import { env } from "../../_generated/server";

/** public: nobody signed in; guest: anyone may look, r.me is the person when signed in; user: signed in; staff: any member; manage: owner or manager; owner; admin: Jamii admin; moderator: looks at reports only (admins too). */
export type Who = "public" | "guest" | "user" | "staff" | "manage" | "owner" | "admin" | "moderator";
export const askArgs = {
  key: v.string(), params: v.record(v.string(), v.string()), query: v.record(v.string(), v.string()), bodyJson: v.string(), appUrl: v.string(),
  userId: v.optional(v.id("ttUsers")), merchantId: v.optional(v.id("ttMerchants")), role: v.optional(v.string()), staffRole: v.optional(v.string()), viewOnly: v.optional(v.boolean()),
};
type Args = {
  key: string; params: Record<string, string>; query: Record<string, string>; bodyJson: string; appUrl: string;
  userId?: Id<"ttUsers">; merchantId?: Id<"ttMerchants">; role?: string; staffRole?: string; viewOnly?: boolean;
};
export type Ask = {
  params: Record<string, string>; appUrl: string; role: string; staffRole?: string; viewOnly: boolean; manager: boolean;
  /** The signed-in person's id and record (only for handlers that need a person). */
  userId: Id<"ttUsers">; user: Doc<"ttUsers">;
  /** The person if signed in, else undefined (for "guest" handlers). */
  me: Id<"ttUsers"> | undefined; isAdmin: boolean;
  /** The business acted for (staff, manage, owner). */
  m: Doc<"ttMerchants">;
  body: <S extends z.ZodTypeAny>(schema: S) => z.output<S>;
  query: <S extends z.ZodTypeAny>(schema: S) => z.output<S>;
};
export type ReadHandler = { who: Who; read: (ctx: QueryCtx, r: Ask) => Promise<unknown> };
export type WriteHandler = { who: Who; write: (ctx: MutationCtx, r: Ask) => Promise<unknown> };
export type Handlers = Record<string, ReadHandler | WriteHandler>;
export const read = (who: Who, fn: ReadHandler["read"]): ReadHandler => ({ who, read: fn });
export const write = (who: Who, fn: WriteHandler["write"]): WriteHandler => ({ who, write: fn });
/** Return this from a write handler to answer with an error but KEEP what was saved (e.g. a counted wrong code). */
export const refuse = (status: number, message: string, code: string) => ({ $refuse: { status, message, code } });
/** Answer 201 instead of 200. */
export const created = <T extends object>(json: T) => ({ $created: json });

async function ask(ctx: QueryCtx, a: Args): Promise<Ask> {
  const user = a.userId ? await ctx.db.get("ttUsers", a.userId) : null;
  const m = a.merchantId ? await ctx.db.get("ttMerchants", a.merchantId) : null;
  const body: unknown = a.bodyJson ? JSON.parse(a.bodyJson) : {};
  const check = <S extends z.ZodTypeAny>(schema: S, data: unknown): z.output<S> => {
    try { return parse(schema, data); } catch (e) { const h = asHttpError(e); throw fail(h.status, h.message, h.code); }
  };
  return {
    params: a.params, appUrl: a.appUrl, role: a.role ?? "", staffRole: a.staffRole, viewOnly: !!a.viewOnly, manager: ["owner", "manager"].includes(a.role ?? ""),
    me: user?._id, isAdmin: !!user?.roles.includes("admin"),
    get userId() { if (!user) throw fail(401, "Please log in", "UNAUTHENTICATED"); return user._id; },
    get user() { if (!user) throw fail(401, "Please log in", "UNAUTHENTICATED"); return user; },
    get m() { if (!m) throw fail(403, "You are not registered as a merchant", "FORBIDDEN"); return m; },
    body: (s) => check(s, body), query: (s) => check(s, a.query),
  };
}
export async function runRead(handlers: Handlers, ctx: QueryCtx, a: Args): Promise<string> {
  const h = handlers[a.key];
  if (!h || !("read" in h)) throw fail(404, "Not found", "NOT_FOUND");
  return JSON.stringify((await h.read(ctx, await ask(ctx, a))) ?? null);
}
export async function runWrite(handlers: Handlers, ctx: MutationCtx, a: Args): Promise<string> {
  const h = handlers[a.key];
  if (!h || !("write" in h)) throw fail(404, "Not found", "NOT_FOUND");
  return JSON.stringify((await h.write(ctx, await ask(ctx, a))) ?? null);
}

type Fn<K extends "query" | "mutation"> = FunctionReference<K, "internal", Args, string>;
/** Turn handlers into HTTP routes. */
export function routesFrom(handlers: Handlers, readRef: Fn<"query">, writeRef: Fn<"mutation">): Routes {
  const out: Routes = {};
  for (const [key, h] of Object.entries(handlers)) {
    if (key.endsWith("#")) continue; // run by the area's routes.ts, never directly from the internet
    out[key] = async (ctx, req) => {
      const a: Args = {
        key, params: req.params, query: Object.fromEntries([...req.query.entries()].filter(([, x]) => x !== "")), bodyJson: req.body === undefined ? "" : JSON.stringify(req.body),
        appUrl: (env.APP_URL || req.headers.get("origin") || "").replace(/\/$/, ""),
      };
      if (h.who === "public" || h.who === "guest") a.userId = (await optionalUser(ctx, req)) ?? undefined;
      else if (h.who === "user") a.userId = await requireUser(ctx, req);
      else if (h.who === "admin") a.userId = await requireAdmin(ctx, req);
      else if (h.who === "moderator") a.userId = await requireModerator(ctx, req);
      else {
        const m = await requireMerchant(ctx, req, h.who === "owner" ? ["owner"] : h.who === "manage" ? ["owner", "manager"] : undefined);
        Object.assign(a, { userId: m.userId, merchantId: m.merchantId, role: m.role, staffRole: m.staffRole ?? undefined, viewOnly: m.viewOnly });
      }
      const json = JSON.parse("read" in h ? await ctx.runQuery(readRef, a) : await ctx.runMutation(writeRef, a)) as Record<string, unknown> | null;
      if (json && "$refuse" in json) {
        const e = json.$refuse as { status: number; message: string; code: string };
        throw new HttpError(e.status, e.message, e.code);
      }
      return json && "$created" in json ? { status: 201, json: json.$created } : { json };
    };
  }
  return out;
}