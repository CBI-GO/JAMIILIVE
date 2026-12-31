/**
 * One-time codes for actions after sign-in (withdraw, pay a business bill, approve a repeat payment).
 * RULE: once real money is connected, these codes are never shown on screen, only sent by WhatsApp.
 */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { fail, orFail } from "../kit";
import { HttpError, inMs, nowIso, randomDigits, sha256Hex } from "../lib";
import { noRealMoney } from "./olefi";
import { sendWhatsApp, reawapReady } from "./reawap";

const hashOf = (phone: string, purpose: string, code: string) => sha256Hex(`${phone}:${purpose}:${code.trim()}`);

export const issue = internalMutation({
  args: { phone: v.string(), purpose: v.string(), codeHash: v.string() },
  handler: async (ctx, a) => {
    const recent = await ctx.db.query("ttOtps").withIndex("by_phone_and_purpose", (q) => q.eq("phone", a.phone).eq("purpose", a.purpose)).order("desc").take(5);
    const ago = (ms: number) => recent.filter((r) => r._creationTime > Date.now() - ms).length;
    if (ago(30_000) > 0) throw fail(400, "Please wait 30 seconds before requesting another code", "OTP_THROTTLED");
    if (ago(3600_000) >= 5) throw fail(400, "Too many codes requested. Try again in an hour.", "OTP_THROTTLED");
    await ctx.db.insert("ttOtps", { phone: a.phone, purpose: a.purpose, codeHash: a.codeHash, expiresAt: inMs(5 * 60_000), attempts: 0 });
    return null;
  },
});

/** Wrong tries are saved, so the error is returned instead of thrown. */
export const consume = internalMutation({
  args: { phone: v.string(), purpose: v.string(), codeHash: v.string() },
  handler: async (ctx, a): Promise<{ ok: true } | { error: string; code: string }> => {
    const row = await ctx.db.query("ttOtps").withIndex("by_phone_and_purpose", (q) => q.eq("phone", a.phone).eq("purpose", a.purpose)).order("desc").first();
    if (!row || row.consumedAt) return { error: "No code found. Request a new one.", code: "OTP_INVALID" };
    if (row.expiresAt < nowIso()) return { error: "Code expired. Request a new one.", code: "OTP_EXPIRED" };
    if (row.attempts >= 5) return { error: "Too many wrong attempts. Request a new code.", code: "OTP_LOCKED" };
    if (row.codeHash !== a.codeHash) {
      await ctx.db.patch("ttOtps", row._id, { attempts: row.attempts + 1 });
      return { error: "Wrong code", code: "OTP_INVALID" };
    }
    await ctx.db.patch("ttOtps", row._id, { consumedAt: nowIso() });
    return { ok: true };
  },
});

export async function sendCode(ctx: ActionCtx, phone: string, purpose: string, text: (code: string) => string): Promise<{ devCode?: string }> {
  if (!reawapReady() && !noRealMoney()) throw new HttpError(503, "WhatsApp is not connected yet, so this code can't be sent. Ask Jamii support.", "WHATSAPP_NOT_READY");
  const code = randomDigits(6);
  await ctx.runMutation(internal.jamii.core.codes.issue, { phone, purpose, codeHash: await hashOf(phone, purpose, code) });
  if (!reawapReady()) return { devCode: code };
  if (!(await sendWhatsApp(phone, text(code)))) throw new HttpError(502, "The WhatsApp message could not be sent. Try again in a minute.", "WHATSAPP_FAILED");
  return {};
}

export async function checkCode(ctx: ActionCtx, phone: string, purpose: string, code: string) {
  orFail(await ctx.runMutation(internal.jamii.core.codes.consume, { phone, purpose, codeHash: await hashOf(phone, purpose, code) }));
}