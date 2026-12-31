/**
 * Jamii customer profile, Settings and Home data.
 * Same rules as server/src/routes/client.js and v5.js (v18). Parts that need payments
 * (paid merchants, repeat payments, wallet, approvals, bills) answer empty lists until Wallet and payments moves.
 */
import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { newClientQrCode, nowIso, randomCode } from "./lib";
import { dailyQuiet } from "./core/payments";
import { REFERRAL_REWARD, userOut } from "./accounts";

const fail = (status: number, message: string, code: string) => new ConvexError({ status, message, code });

export const NETWORKS: Record<string, string> = { "63902": "M-Pesa", "63903": "Airtel Money", "63907": "T-Kash", "0": "Jamii Wallet" };

async function getClient(ctx: QueryCtx, userId: Id<"ttUsers">) {
  const u = await ctx.db.get("ttUsers", userId);
  if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
  if (!u.roles.includes("client")) throw fail(403, "Customers only", "FORBIDDEN");
  return u;
}

async function audit(ctx: MutationCtx, userId: Id<"ttUsers">, action: string, entity: string, entityId: string, meta?: Record<string, unknown>) {
  await ctx.db.insert("ttAudit", { userId, action, entity, entityId, meta: meta ? JSON.stringify(meta) : undefined });
}

// ---------------- Profile (Settings, full-screen QR) ----------------
export const profile = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    const photo = await ctx.db.query("ttClientPhotos").withIndex("by_userId", (q) => q.eq("userId", u._id)).unique();
    const cards = await ctx.db.query("ttQrCards").withIndex("by_userId", (q) => q.eq("userId", u._id)).order("desc").take(50);
    return {
      user: userOut(u),
      client: {
        qrCode: u.qrCode,
        qrPayload: `JAMII:${u.qrCode}`,
        promptsEnabled: u.promptsEnabled ?? false, waasStatus: u.waasStatus ?? "none",
        consentAt: u.consentAt ?? null,
        networkCode: u.networkCode,
        maxPerTxn: u.maxPerTxn,
        dailyLimit: u.dailyLimit,
        spentToday: 0, // payments move with "Wallet and payments"
        pausedUntil: null,
        photo: photo?.data ?? null,
        idLast4: null,
        lang: u.lang,
        receiptChannel: u.receiptChannel ?? "sms",
      },
      cards: cards.map((c) => ({ code: c.code, status: c.status, kind: c.kind, activated_at: c.activatedAt })),
      networks: NETWORKS,
      whatsappEnabled: false,
    };
  },
});

export const updateSettings = internalMutation({
  args: {
    userId: v.id("ttUsers"),
    promptsEnabled: v.optional(v.boolean()),
    networkCode: v.optional(v.string()),
    lang: v.optional(v.string()),
    receiptChannel: v.optional(v.string()),
    maxPerTxn: v.optional(v.number()),
    dailyLimit: v.optional(v.number()),
  },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    // re-checked here so a direct caller cannot skip the HTTP checks
    if (a.networkCode !== undefined && !(a.networkCode in NETWORKS)) throw fail(400, "Unknown network", "VALIDATION");
    if (a.lang !== undefined && !["en", "sw"].includes(a.lang)) throw fail(400, "Unknown language", "VALIDATION");
    if (a.receiptChannel !== undefined && !["sms", "whatsapp", "both"].includes(a.receiptChannel)) throw fail(400, "Unknown receipt channel", "VALIDATION");
    if (a.maxPerTxn !== undefined && !(a.maxPerTxn > 0 && a.maxPerTxn <= 250000)) throw fail(400, "Max per payment must be 1 to 250,000", "VALIDATION");
    if (a.dailyLimit !== undefined && !(a.dailyLimit > 0 && a.dailyLimit <= 500000)) throw fail(400, "Daily limit must be 1 to 500,000", "VALIDATION");
    const enabling = a.promptsEnabled === true && !u.promptsEnabled;
    await ctx.db.patch("ttUsers", u._id, {
      promptsEnabled: a.promptsEnabled ?? u.promptsEnabled,
      consentAt: enabling ? nowIso() : u.consentAt,
      networkCode: a.networkCode ?? u.networkCode,
      maxPerTxn: a.maxPerTxn ?? u.maxPerTxn,
      dailyLimit: a.dailyLimit ?? u.dailyLimit,
      lang: a.lang ?? u.lang,
      receiptChannel: a.receiptChannel ?? u.receiptChannel,
    });
    const { userId: _ignored, ...changes } = a;
    await audit(ctx, u._id, "client.settings", "client", u._id, changes);
    return { ok: true };
  },
});

// ---------------- Optional photo ----------------
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const MAX_PHOTO_BYTES = 200 * 1024;

export function checkPhoto(dataUrl: string) {
  const m = PHOTO_RE.exec(dataUrl);
  if (!m) throw fail(400, "Photo must be a JPEG, PNG or WebP image", "PHOTO_INVALID");
  if (Math.floor((m[2].length * 3) / 4) > MAX_PHOTO_BYTES) throw fail(400, "Photo is too large", "PHOTO_TOO_LARGE");
}

export const setPhoto = internalMutation({
  args: { userId: v.id("ttUsers"), image: v.string() },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    checkPhoto(a.image);
    const old = await ctx.db.query("ttClientPhotos").withIndex("by_userId", (q) => q.eq("userId", u._id)).unique();
    if (old) await ctx.db.patch("ttClientPhotos", old._id, { data: a.image, consentAt: nowIso() });
    else await ctx.db.insert("ttClientPhotos", { userId: u._id, data: a.image, consentAt: nowIso() });
    await audit(ctx, u._id, "client.photo_set", "client", u._id);
    return { ok: true };
  },
});

export const deletePhoto = internalMutation({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    const old = await ctx.db.query("ttClientPhotos").withIndex("by_userId", (q) => q.eq("userId", u._id)).unique();
    if (old) await ctx.db.delete("ttClientPhotos", old._id);
    await audit(ctx, u._id, "client.photo_delete", "client", u._id);
    return { ok: true };
  },
});

// ---------------- QR and cards ----------------
export const rotateQr = internalMutation({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    const code = newClientQrCode();
    await ctx.db.patch("ttUsers", u._id, { qrCode: code });
    await audit(ctx, u._id, "client.qr_rotate", "client", u._id);
    return { qrCode: code, qrPayload: `JAMII:${code}` };
  },
});

export const voidCard = internalMutation({
  args: { userId: v.id("ttUsers"), code: v.string() },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    const card = await ctx.db.query("ttQrCards").withIndex("by_code", (q) => q.eq("code", a.code)).first();
    // only the card's owner can block it
    if (!card || card.userId !== u._id) throw fail(404, "Card not found", "NOT_FOUND");
    await ctx.db.patch("ttQrCards", card._id, { status: "void", voidedAt: nowIso() });
    await audit(ctx, u._id, "card.void", "qr_card", card.code);
    return { ok: true };
  },
});

// ---------------- Block / offers from a business ----------------
export const setMerchantFlag = internalMutation({
  args: { userId: v.id("ttUsers"), merchantId: v.string(), flag: v.union(v.literal("block"), v.literal("subscribe")), on: v.boolean() },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    const table = a.flag === "block" ? "ttMerchantBlocks" : "ttMerchantSubscribers";
    const row = await ctx.db.query(table).withIndex("by_userId_and_merchantId", (q) => q.eq("userId", u._id).eq("merchantId", a.merchantId)).first();
    if (a.on && !row) await ctx.db.insert(table, { userId: u._id, merchantId: a.merchantId });
    if (!a.on && row) await ctx.db.delete(table, row._id);
    return { ok: true };
  },
});

// ---------------- Vehicles ----------------
export const vehicles = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    const rows = await ctx.db.query("ttVehicles").withIndex("by_userId_and_plate", (q) => q.eq("userId", u._id)).take(50);
    // parking passes and penalties move with "Business tools"
    return { vehicles: rows.map((r) => ({ plate: r.plate, created_at: new Date(r._creationTime).toISOString() })), passes: [], penalties: [] };
  },
});

export const cleanPlate = (plate: string) => plate.toUpperCase().replace(/[^A-Z0-9]/g, "");

export const addVehicle = internalMutation({
  args: { userId: v.id("ttUsers"), plate: v.string() },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    const plate = cleanPlate(a.plate);
    if (plate.length < 4 || plate.length > 15) throw fail(400, "Enter a valid number plate", "VALIDATION");
    const have = await ctx.db.query("ttVehicles").withIndex("by_userId_and_plate", (q) => q.eq("userId", u._id).eq("plate", plate)).first();
    if (!have) {
      const count = (await ctx.db.query("ttVehicles").withIndex("by_userId_and_plate", (q) => q.eq("userId", u._id)).take(50)).length;
      if (count >= 50) throw fail(400, "Maximum 50 vehicles", "VALIDATION");
      await ctx.db.insert("ttVehicles", { userId: u._id, plate });
    }
    return { ok: true };
  },
});

export const removeVehicle = internalMutation({
  args: { userId: v.id("ttUsers"), plate: v.string() },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    const plate = cleanPlate(a.plate);
    const row = await ctx.db.query("ttVehicles").withIndex("by_userId_and_plate", (q) => q.eq("userId", u._id).eq("plate", plate)).first();
    if (row) await ctx.db.delete("ttVehicles", row._id);
    return { ok: true };
  },
});

// ---------------- Refer a friend ----------------
export const referral = internalMutation({
  args: { userId: v.id("ttUsers"), appUrl: v.string() },
  handler: async (ctx, a) => {
    const u = await getClient(ctx, a.userId);
    let code = u.referralCode;
    if (!code) {
      code = randomCode(6);
      await ctx.db.patch("ttUsers", u._id, { referralCode: code });
    }
    // bounded: shown as "invited", a person rarely refers more than a few hundred
    const rows = await ctx.db.query("ttReferrals").withIndex("by_referrerId", (q) => q.eq("referrerId", u._id)).take(1000);
    const sum = (s: string) => rows.filter((r) => r.status === s).reduce((t, r) => t + r.reward, 0);
    return {
      code,
      link: `${a.appUrl.replace(/\/$/, "")}/login?ref=${code}`,
      reward: REFERRAL_REWARD,
      invited: rows.length,
      joined: rows.filter((r) => r.status === "earned" || r.status === "paid").length,
      due: sum("earned"),
      paid: sum("paid"),
    };
  },
});

// ---------------- Home screen ----------------
export const home = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
    return {
      client: {
        qr_code: u.qrCode,
        waas_account: u.waasAccount ?? null,
        waas_status: u.waasStatus ?? null,
        pay_source: u.paySource ?? "ask",
        nopin_limit: u.nopinLimit ?? 0,
        nopin_consent_at: u.nopinConsentAt ?? null,
        nopin_daily: dailyQuiet(u), pay_phone: u.payPhone ?? null, phone: u.phone, has_pin: !!u.pinHash,
        prompts_enabled: u.promptsEnabled ?? false,
        wallet_kyc_status: u.walletKycStatus ?? null,
      },
      balance: null,
      approvals: [],
      bills: [],
      collections: [],
      nopinEnabled: false,
      utilities: [],
    };
  },
});

export const unreadCounts = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const unread = await ctx.db
      .query("ttNotices")
      .withIndex("by_userId_and_readAt", (q) => q.eq("userId", a.userId).eq("readAt", undefined))
      .take(100);
    const chats = await ctx.db.query("ttSocialMembers").withIndex("by_userId_and_lastAt", (q) => q.eq("userId", a.userId)).order("desc").take(100);
    return { messages: chats.reduce((n, c) => n + c.unread, 0), notices: unread.length };
  },
});