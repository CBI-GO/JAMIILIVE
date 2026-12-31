/** Find or make a customer by phone, and find who a scanned QR / card belongs to. */
import type { Doc } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { capsName, newClientQrCode, randomCode } from "../lib";

/** A person who pays without an account still gets a record (no PIN; they claim it when they sign up). */
export async function ensureCustomer(ctx: MutationCtx, phone: string, name?: string): Promise<Doc<"ttUsers">> {
  const old = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();
  if (old) {
    if (!old.roles.includes("client")) await ctx.db.patch("ttUsers", old._id, { roles: [...old.roles, "client"] });
    return old;
  }
  const id = await ctx.db.insert("ttUsers", {
    phone, name: capsName(name) ?? "CUSTOMER", roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: newClientQrCode(),
    referralCode: randomCode(6), networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000,
  });
  const u = await ctx.db.get("ttUsers", id);
  if (!u) throw new Error("customer not saved");
  return u;
}

/** JAMII:A... (app), C... (card), D... (child's card), or a link ending in /q/CODE or /n/CODE. */
export function parseQr(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = raw.trim();
  const m = s.replace(/\s/g, "").match(/^(?:JAMII:|jamii:\/\/p\/)?([ACD][A-Z0-9]{11})$/i);
  if (m) return m[1].toUpperCase();
  const u = s.match(/\/(?:q|n)\/([ACD][A-Z0-9]{11})/i);
  return u ? u[1].toUpperCase() : null;
}

export type Holder = { user: Doc<"ttUsers">; dependent: Doc<"ttClientDependents"> | null; source: string };

export async function holderByCode(ctx: QueryCtx, code: string): Promise<Holder | null> {
  const user = await ctx.db.query("ttUsers").withIndex("by_qrCode", (q) => q.eq("qrCode", code)).first();
  if (user) return { user, dependent: null, source: "app" };
  const card = await ctx.db.query("ttQrCards").withIndex("by_code", (q) => q.eq("code", code)).first();
  if (card?.status === "active") {
    const u = await ctx.db.get("ttUsers", card.userId);
    return u ? { user: u, dependent: null, source: card.kind } : null;
  }
  const d = await ctx.db.query("ttClientDependents").withIndex("by_qrCode", (q) => q.eq("qrCode", code)).first();
  if (d?.status !== "active") return null;
  // "pay for me": the person who accepted pays; nobody pays while they have not answered, declined or stopped
  const who = (d.payerStatus ?? "self") === "self" ? d.sponsorId : d.payerStatus === "accepted" ? d.payerId : undefined;
  const sponsor = who ? await ctx.db.get("ttUsers", who) : null;
  return sponsor ? { user: sponsor, dependent: d, source: "dependent" } : null;
}

export async function identityOf(ctx: QueryCtx, h: Holder) {
  if (h.dependent)
    return { name: h.dependent.name, sponsor: h.user.name, phoneEnd: h.user.phone.slice(-3), photo: h.dependent.photo ?? null, source: "dependent", nameCheck: "unchecked" };
  const photo = await ctx.db.query("ttClientPhotos").withIndex("by_userId", (q) => q.eq("userId", h.user._id)).first();
  return { name: h.user.name, phoneEnd: h.user.phone.slice(-3), photo: photo?.data ?? null, source: h.source, nameCheck: "unchecked", verified: !!h.user.verifiedAt };
}