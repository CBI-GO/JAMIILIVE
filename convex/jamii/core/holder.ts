/** Second code for "pay for me" QRs used by people without a phone: a PIN card or a typed PIN. 5 wrong tries lock the QR for 30 minutes. */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { bad, checkPin, inMs, nowIso } from "../lib";
import { holderByCode, parseQr } from "./customers";
import { queueWhatsApp } from "./reawap";

export const parsePinCard = (raw: string | undefined) => /^(?:JAMIIPIN:)?(K[A-Z0-9]{11})$/i.exec((raw ?? "").replace(/\s/g, ""))?.[1].toUpperCase() ?? null;

export const secretOf = internalQuery({
  args: { qr: v.string() },
  handler: async (ctx, a) => {
    const code = parseQr(a.qr);
    const d = code ? (await holderByCode(ctx, code))?.dependent : null;
    if (!d || !d.secureMode || d.secureMode === "none") return null;
    return { id: d._id, name: d.name, mode: d.secureMode, pinQr: d.pinQrCode ?? null, pinHash: d.pinHash ?? null, locked: !!d.lockedUntil && d.lockedUntil > nowIso() };
  },
});
export const tried = internalMutation({
  args: { id: v.id("ttClientDependents"), ok: v.boolean() },
  handler: async (ctx, a) => {
    const d = await ctx.db.get("ttClientDependents", a.id);
    if (!d) return { left: 0, locked: true };
    if (d.lockedUntil && d.lockedUntil > nowIso()) return { left: 0, locked: true }; // also stops many guesses sent at once
    const fails = a.ok ? 0 : (d.pinFails ?? 0) + 1;
    const locked = fails >= 5;
    await ctx.db.patch("ttClientDependents", d._id, { pinFails: locked ? 0 : fails, lockedUntil: locked ? inMs(30 * 60_000) : undefined });
    if (locked) {
      const u = await ctx.db.get("ttUsers", d.sponsorId);
      const text = `Someone tried ${d.name}'s QR with a wrong PIN 5 times. It is locked for 30 minutes. If the card is lost, open Family and tap "New card".`;
      await ctx.db.insert("ttNotices", { userId: d.sponsorId, title: `${d.name}'s QR is locked`, body: text, link: "/family" });
      if (u) await queueWhatsApp(ctx, u.phone, `Jamii: ${text}`);
    }
    return { left: 5 - fails, locked };
  },
});

/** Call before charging a scanned QR. Ordinary QRs give false; true = the right PIN was typed (or the PIN card was scanned). */
export async function checkHolder(ctx: ActionCtx, qr: string, given: { pin?: string; pinQr?: string }): Promise<boolean> {
  if (parsePinCard(qr)) throw bad("That is the PIN card — scan the pay QR first, then the PIN card", "PIN_CARD_FIRST");
  const s = await ctx.runQuery(internal.jamii.core.holder.secretOf, { qr });
  if (!s) return false;
  const card = s.mode === "pin_qr";
  if (s.locked) throw bad(`${s.name}'s QR is locked after wrong PINs. Try again in 30 minutes.`, "QR_LOCKED");
  if (!(card ? given.pinQr : given.pin)) throw bad(card ? `Now scan ${s.name}'s PIN card` : `Ask ${s.name} to type their PIN`, card ? "PIN_QR_REQUIRED" : "PIN_REQUIRED");
  const ok = card ? !!s.pinQr && parsePinCard(given.pinQr) === s.pinQr : await checkPin(given.pin ?? "", s.pinHash ?? undefined);
  const r = await ctx.runMutation(internal.jamii.core.holder.tried, { id: s.id, ok });
  const what = card ? "PIN card" : "PIN";
  if (r.locked) throw bad(`Wrong ${what} 5 times — ${s.name}'s QR is locked for 30 minutes`, "QR_LOCKED");
  if (!ok) throw bad(`Wrong ${what} (${r.left} tries left)`, "PIN_WRONG");
  return true;
}