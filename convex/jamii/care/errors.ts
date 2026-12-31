/**
 * Error alerts: when a screen breaks on somebody's phone, or the server fails, the owner is told in the bell.
 * The same problem is one row with a count. Numbers, emails, links and ids are taken out before anything is saved,
 * and nothing says whose phone it was.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import { fail } from "../kit";
import { askArgs, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";
import { ownerIds } from "../accounts";
import * as S from "../social/core";

/** Take out everything that could be about a person. */
export const clean = (s: string, max: number) => s
  .replace(/https?:\/\/[^\s)'"]+/g, (u) => { try { return new URL(u).pathname; } catch { return "(link)"; } })
  .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "(email)")
  .replace(/\?[^\s)'":]*/g, "").replace(/#[A-Za-z][^\s)'":]*/g, "")
  .replace(/\b(?=[A-Za-z_-]*\d)[A-Za-z0-9_-]{16,}\b/g, ":id")
  .replace(/\+?\d[\d\s-]{5,}\d/g, "(number)")
  .replace(/(["'`“])[^"'`”]{40,}(["'`”])/g, "$1…$2")
  .slice(0, max).trim();
const place = (s: string) => clean(s, 160).split("/").map((p) => (/^[a-z0-9]{20,}$/i.test(p) || /^\d{4,}$/.test(p) ? ":id" : p)).join("/") || "/";

const MIN = 60_000, NEW_PER_HOUR = 40, QUIET = 10 * MIN;
type Seen = { kind: string; message: string; place: string; stack?: string; app?: string };
export async function seen(ctx: MutationCtx, e: Seen): Promise<{ saved: boolean }> {
  const now = Date.now(), message = clean(e.message, 300) || "Unknown problem", at = place(e.place), key = `${e.kind}|${at}|${message.slice(0, 160)}`;
  const old = await ctx.db.query("ttErrors").withIndex("by_key", (q) => q.eq("key", key)).first();
  if (old && old.status !== "fixed" && old.lastAt > now - 5000) return { saved: false }; // many phones at once: one count is enough
  let row: Doc<"ttErrors">;
  if (old) {
    const back = old.status === "fixed", count = back ? 1 : old.count + 1;
    await ctx.db.patch("ttErrors", old._id, { count, lastAt: now, status: back ? "open" : old.status, ...(back ? { alerted: 0, firstAt: now } : {}) });
    row = (await ctx.db.get("ttErrors", old._id))!;
  } else {
    if ((await ctx.db.query("ttErrors").withIndex("by_firstAt", (q) => q.gt("firstAt", now - 60 * MIN)).take(NEW_PER_HOUR)).length >= NEW_PER_HOUR) return { saved: false }; // somebody is flooding us
    row = (await ctx.db.get("ttErrors", await ctx.db.insert("ttErrors", { key, kind: e.kind, message, place: at, stack: e.stack ? clean(e.stack, 1500) : undefined, app: e.app?.slice(0, 40), count: 1, firstAt: now, lastAt: now, alerted: 0, status: "open" })))!;
  }
  if (row.status !== "open" || !(row.alerted === 0 || row.count >= row.alerted * 10)) return { saved: true };
  // at most one alert in ten minutes; what is held back is told the next time it happens, and it is in the list at once
  const last = await ctx.db.query("ttErrors").withIndex("by_alertAt", (q) => q.gt("alertAt", now - QUIET)).first();
  if (last && e.kind !== "test") return { saved: true };
  await ctx.db.patch("ttErrors", row._id, { alertAt: now, alerted: row.count });
  const what = e.kind === "server" ? "The server failed" : e.kind === "test" ? "Test alert" : e.kind === "screen" ? "A screen did not load" : "Something broke on a screen";
  await S.notify(ctx, await ownerIds(ctx), row.count > 1 ? `${what}, ${row.count} times` : what, `${row.place}: ${row.message}`, "/admin/errors");
  return { saved: true };
}

const out = (e: Doc<"ttErrors">) => ({ id: e._id, kind: e.kind, message: e.message, place: e.place, stack: e.stack ?? null, app: e.app ?? null, count: e.count, status: e.status, first_at: new Date(e.firstAt).toISOString(), last_at: new Date(e.lastAt).toISOString() });
export const handlers: Handlers = {
  /** From the app itself; also from people who are not signed in. */
  "POST /care/error": write("public", async (ctx, r) => {
    const b = r.body(z.object({ kind: z.enum(["screen", "script"]), message: z.string().max(4000), place: z.string().max(1000), stack: z.string().max(20_000).optional(), app: z.string().max(200).optional() }));
    await seen(ctx, b); return { ok: true };
  }),
  "GET /care/errors": read("admin", async (ctx, r) => {
    const { tab } = r.query(z.object({ tab: z.enum(["open", "fixed", "muted"]).default("open") }));
    return { items: (await ctx.db.query("ttErrors").withIndex("by_status_and_lastAt", (q) => q.eq("status", tab)).order("desc").take(100)).map(out) };
  }),
  "POST /care/errors/test": write("admin", async (ctx) => { await seen(ctx, { kind: "test", message: `Error alerts work. Sent at ${new Date(Date.now() + 3 * 36e5).toISOString().slice(11, 16)}.`, place: "/admin/errors" }); return { ok: true }; }),
  "POST /care/errors/:id": write("admin", async (ctx, r) => {
    const { status } = r.body(z.object({ status: z.enum(["open", "fixed", "muted"]) })), id = ctx.db.normalizeId("ttErrors", r.params.id); if (!id || !(await ctx.db.get("ttErrors", id))) throw fail(404, "Not found", "NOT_FOUND");
    await ctx.db.patch("ttErrors", id, { status }); return { ok: true };
  }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a): Promise<string> => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a): Promise<string> => runWrite(handlers, ctx, a) });
/** A request that failed inside the server (router.ts). */
export const server = internalMutation({ args: { message: v.string(), place: v.string(), stack: v.optional(v.string()) }, handler: async (ctx, a): Promise<null> => { await seen(ctx, { kind: "server", ...a }); return null; } });
/** Every night: problems nobody has met for 60 days are removed. */
export const sweep = internalMutation({ args: {}, handler: async (ctx): Promise<null> => { for (const e of await ctx.db.query("ttErrors").withIndex("by_lastAt", (q) => q.lt("lastAt", Date.now() - 60 * 864e5)).take(500)) await ctx.db.delete("ttErrors", e._id); return null; } });
