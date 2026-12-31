// 16. NEW FILE: convex/jamii/plus/account.ts
/**
 * Batch 5 — getting back into an account safely.
 *   GET  /auth/recovery            how many recovery codes are left (signed in)
 *   POST /auth/recovery/codes      10 new one-time codes, shown once (needs the current PIN); the old ones stop working
 *   POST /auth/recovery/login      lost phone: phone + one code + a new PIN → signed in (no session needed)
 *   POST /auth/appeal              locked or suspended: a request to Jamii support (no session needed)
 * Codes are random (about 50 bits each) and only their SHA-256 is stored. Each use, wrong try and new set is in Account activity.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import { internal } from "../../_generated/api";
import type { Routes } from "../kit";
import { orFail, parse, requireUser } from "../kit";
import { HttpError, PIN_RE, WEAK_PINS, bad, hashPin, normalizePhone, randomCode, randomToken, sha256Hex } from "../lib";

import { checkMyPin } from "../wallet/pay";

export const CODE_COUNT = 10;
/** "ABCDE-FGHJK": no 0/O or 1/I, so it can be read off paper. Spaces, dashes and lower case are forgiven. */
export const tidyCode = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const codeHashOf = (code: string) => sha256Hex(`recovery:${tidyCode(code)}`);

export const status = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttRecoveryCodes").withIndex("by_userId", (q) => q.eq("userId", a.userId)).take(50);
    const used = rows.filter((x) => x.usedAt !== undefined).sort((x, y) => (y.usedAt ?? 0) - (x.usedAt ?? 0));
    return {
      total: rows.length, left: rows.length - used.length,
      made_at: rows.length ? new Date(Math.min(...rows.map((x) => x._creationTime))).toISOString() : null,
      last_used_at: used[0]?.usedAt ? new Date(used[0].usedAt).toISOString() : null,
    };
  },
});

export const replaceCodes = internalMutation({
  args: { userId: v.id("ttUsers"), hashes: v.array(v.string()) },
  handler: async (ctx, a) => {
    for (const x of await ctx.db.query("ttRecoveryCodes").withIndex("by_userId", (q) => q.eq("userId", a.userId)).take(50)) await ctx.db.delete("ttRecoveryCodes", x._id);
    const batch = randomCode(8);
    for (const codeHash of a.hashes) await ctx.db.insert("ttRecoveryCodes", { userId: a.userId, codeHash, batch });
    await ctx.db.insert("ttAudit", { userId: a.userId, action: "auth.recovery_codes_new", entity: "user", entityId: a.userId });
    await ctx.db.insert("ttNotices", { userId: a.userId, title: "New recovery codes made", body: "Your old recovery codes no longer work. Keep the new ones somewhere safe, away from your phone.", link: "/settings#recovery" });
    return { ok: true };
  },
});

const APPEALS_PER_DAY = 3;
export const appeal = internalMutation({
  args: { phone: v.string(), message: v.string() },
  handler: async (ctx, a) => {
    const recent = (await ctx.db.query("ttAccountAppeals").withIndex("by_phone", (q) => q.eq("phone", a.phone)).order("desc").take(10)).filter((x) => x._creationTime > Date.now() - 864e5);
    if (recent.length >= APPEALS_PER_DAY) return { error: "We already have your request. Support will answer you on this number.", code: "APPEAL_LIMIT" };
    const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", a.phone)).first();
    await ctx.db.insert("ttAccountAppeals", { phone: a.phone, userId: u?._id, message: a.message, status: "open" });
    if (u) await ctx.db.insert("ttAudit", { userId: u._id, action: "auth.appeal", entity: "user", entityId: u._id });
    // the answer never says whether the number has an account
    return { ok: true, message: "Sent. Jamii support will contact you on this number, usually within one working day." };
  },
});

const PHONE = z.string().min(9).max(16);
export const accountRoutes: Routes = {
  "GET /auth/recovery": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.plus.account.status, { userId: await requireUser(ctx, req) }) }),

  "POST /auth/recovery/codes": async (ctx, req) => {
    const userId = await requireUser(ctx, req), { pin } = parse(z.object({ pin: z.string().max(6) }), req.body);
    await checkMyPin(ctx, userId, 0, pin, true); // wrong tries count
    const codes = Array.from({ length: CODE_COUNT }, () => { const c = randomCode(10); return `${c.slice(0, 5)}-${c.slice(5)}`; });
    await ctx.runMutation(internal.jamii.plus.account.replaceCodes, { userId, hashes: await Promise.all(codes.map(codeHashOf)) });
    return { status: 201, json: { codes, note: "Each code works once. Write them down or print them now: Jamii cannot show them again." } };
  },

  "POST /auth/recovery/login": async (ctx, req) => {
    const b = parse(z.object({
      phone: PHONE, hx: z.string().max(100).optional(), code: z.string().trim().min(10, "Type the whole code").max(20), pin: z.string().regex(PIN_RE, "PIN must be 4 to 6 digits"), signOutOthers: z.boolean().default(true),
    }), req.body);
    if (WEAK_PINS.includes(b.pin)) throw bad("That PIN is too easy to guess. Pick another one.", "WEAK_PIN");
    if (tidyCode(b.code).length !== 10) throw bad("A recovery code has 10 letters and numbers, like ABCDE-FGHJK", "BAD_RECOVERY");
    const token = "tt_" + randomToken(32);
    const r = orFail(await ctx.runMutation(internal.jamii.accounts.recoveryLogin, {
      phone: normalizePhone(b.phone), hxHash: b.hx ? await sha256Hex(b.hx) : undefined, codeHash: await codeHashOf(b.code), pinHash: await hashPin(b.pin), sessionHash: await sha256Hex(token), signOutOthers: b.signOutOthers,
    }));
    return { json: { token, ...r } };
  },

  "POST /auth/appeal": async (ctx, req) => {
    const b = parse(z.object({ phone: PHONE, message: z.string().trim().min(10, "Tell support what happened (at least 10 letters)").max(2000) }), req.body);
    const r = await ctx.runMutation(internal.jamii.plus.account.appeal, { phone: normalizePhone(b.phone), message: b.message });
    if ("error" in r && r.error) throw new HttpError(429, r.error, r.code ?? "APPEAL_LIMIT");
    return { status: 201, json: r };
  },
};