/**
 * Jamii Home quick buttons, payment choices and Safety (freeze, trusted contact, export, delete).
 * Same rules as server/src/routes/me.js, foryou.js and v5.js (v18). Wallet parts answer zero until Wallet and payments moves.
 */
import { scrub } from "./core/papers";
import { dropSim } from "./phone/sim";
import { creditBack } from "./phone/shop";
import { forget } from "./chat/contacts";
import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { internal } from "../_generated/api";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { jsonOr, kes, nairobiDay } from "./kit";
import { inMs, nowIso, realPhone } from "./lib";

const fail = (status: number, message: string, code: string) => new ConvexError({ status, message, code });

export const DEFAULT_QUICK = ["scan", "myqr", "send", "bills", "travel", "tickets", "wallet", "family"];
const OTP_MS = 5 * 60_000;
const OTP_MAX_ATTEMPTS = 5;
const purposeV = v.union(v.literal("unfreeze"), v.literal("delete_account"));

async function getUser(ctx: QueryCtx, userId: Id<"ttUsers">) {
  const u = await ctx.db.get("ttUsers", userId);
  if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
  return u;
}

async function audit(ctx: MutationCtx, userId: Id<"ttUsers">, action: string) {
  await ctx.db.insert("ttAudit", { userId, action, entity: "user", entityId: userId });
}

// ---------------- Home quick buttons ----------------
export const quick = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a0) => {
    const u = await getUser(ctx, a0.userId);
    const apps = [];
    for (const a of await ctx.db.query("ttSchoolsApps").withIndex("by_userId", (q) => q.eq("userId", a0.userId)).take(50)) { const m = await ctx.db.get("ttMerchants", a.merchantId); if (m) apps.push({ key: `app:${m.slug ?? m._id}`, name: m.name, color: jsonOr<{ color?: string }>(m.branding, {}).color ?? null }); }
    return { items: u.quickItems ?? DEFAULT_QUICK, custom: !!u.quickItems, apps };
  },
});

export const setQuick = internalMutation({
  args: { userId: v.id("ttUsers"), items: v.array(v.string()) },
  handler: async (ctx, a) => {
    const u = await getUser(ctx, a.userId);
    const items = [...new Set(a.items)];
    if (items.length > 24 || items.some((x) => !x || x.length > 80)) throw fail(400, "Too many quick buttons", "VALIDATION");
    await ctx.db.patch("ttUsers", u._id, { quickItems: items });
    return { ok: true };
  },
});

// ---------------- How you pay (Home) ----------------
export const setPrefs = internalMutation({
  args: {
    userId: v.id("ttUsers"),
    paySource: v.optional(v.union(v.literal("ask"), v.literal("wallet"), v.literal("mpesa"))),
    nopinLimit: v.optional(v.number()),
    nopinConsent: v.optional(v.boolean()),
    nopinDaily: v.optional(v.number()), payPhone: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, a) => {
    const u = await getUser(ctx, a.userId);
    if (a.nopinLimit !== undefined && !(a.nopinLimit >= 0 && a.nopinLimit <= 2000)) throw fail(400, "No-PIN limit must be 0 to 2,000", "VALIDATION");
    if (a.nopinDaily !== undefined && !(a.nopinDaily >= 0 && a.nopinDaily <= 10000)) throw fail(400, "The daily amount must be 0 to 10,000", "VALIDATION");
    if (a.paySource === "wallet" && u.waasStatus !== "active") throw fail(400, "Open your Jamii Wallet first", "WALLET_NOT_OPEN");
    await ctx.db.patch("ttUsers", u._id, {
      paySource: a.paySource ?? u.paySource,
      nopinLimit: a.nopinLimit ?? u.nopinLimit,
      nopinDaily: a.nopinDaily ?? u.nopinDaily, ...(a.payPhone !== undefined ? { payPhone: a.payPhone === u.phone ? undefined : (a.payPhone ?? undefined) } : {}),
      nopinConsentAt: a.nopinConsent === undefined ? u.nopinConsentAt : a.nopinConsent ? nowIso() : undefined,
    });
    await audit(ctx, u._id, "client.pay_prefs");
    return { ok: true };
  },
});

/** Codes this person can use: gifts sent to their phone, and vouchers they made from points. */
async function vouchersOf(ctx: QueryCtx, u: Doc<"ttUsers">) {
  const gifts = await ctx.db.query("ttWalletVouchers").withIndex("by_recipientPhone", (q) => q.eq("recipientPhone", u.phone)).order("desc").take(50), own = (await ctx.db.query("ttWalletVouchers").withIndex("by_buyerId", (q) => q.eq("buyerId", u._id)).order("desc").take(50)).filter((x) => !x.merchantId), out = [];
  for (const x of [...gifts, ...own]) if (x.status === "active" && x.balanceCents > 0 && x.expiresOn >= nairobiDay()) out.push({ code: x.code, balance: kes(x.balanceCents), expires_at: x.expiresOn, message: x.message ?? null, business_name: x.merchantId ? ((await ctx.db.get("ttMerchants", x.merchantId))?.name ?? null) : null });
  return out;
}

// ---------------- Safety overview ----------------
export const overview = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await getUser(ctx, a.userId);
    return {
      walletEnabled: false,
      cardsEnabled: false,
      wallet: { balance: 0, savings: 0, autopayLimit: 0, roundupTo: 0, points: u.points ?? 0 },
      frozen: !!u.frozenAt,
      trustedPhone: u.trustedPhone ?? null,
      credits: [],
      vouchers: await vouchersOf(ctx, u),
    };
  },
});

// ---------------- Codes for unfreeze / delete ----------------
export const issueSafetyCode = internalMutation({
  args: { userId: v.id("ttUsers"), purpose: purposeV, codeHash: v.string() },
  handler: async (ctx, a) => {
    const u = await getUser(ctx, a.userId);
    const recent = await ctx.db.query("ttOtps").withIndex("by_phone_and_purpose", (q) => q.eq("phone", u.phone).eq("purpose", a.purpose)).order("desc").take(5);
    const ago = (ms: number) => recent.filter((r) => r._creationTime > Date.now() - ms).length;
    if (ago(30_000) > 0) throw fail(400, "Please wait 30 seconds before requesting another code", "OTP_THROTTLED");
    if (ago(3600_000) >= 5) throw fail(400, "Too many codes requested. Try again in an hour.", "OTP_THROTTLED");
    await ctx.db.insert("ttOtps", { phone: u.phone, purpose: a.purpose, codeHash: a.codeHash, expiresAt: inMs(OTP_MS), attempts: 0 });
    return { phone: u.phone };
  },
});

/** Returns an error object (not thrown) when the code is wrong, so the failed try is saved. */
async function consumeCode(ctx: MutationCtx, phone: string, purpose: string, codeHash: string) {
  const row = await ctx.db.query("ttOtps").withIndex("by_phone_and_purpose", (q) => q.eq("phone", phone).eq("purpose", purpose)).order("desc").first();
  if (!row || row.consumedAt) return { error: "No code found. Request a new one.", code: "OTP_INVALID" };
  if (row.expiresAt < nowIso()) return { error: "Code expired. Request a new one.", code: "OTP_EXPIRED" };
  if (row.attempts >= OTP_MAX_ATTEMPTS) return { error: "Too many wrong attempts. Request a new code.", code: "OTP_LOCKED" };
  if (row.codeHash !== codeHash) {
    await ctx.db.patch("ttOtps", row._id, { attempts: row.attempts + 1 });
    return { error: "Wrong code", code: "OTP_INVALID" };
  }
  await ctx.db.patch("ttOtps", row._id, { consumedAt: nowIso() });
  return null;
}

// ---------------- Freeze ----------------
export const setFrozen = internalMutation({
  args: { userId: v.id("ttUsers"), frozen: v.boolean(), codeHash: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const u = await getUser(ctx, a.userId);
    if (!a.frozen) {
      // unfreezing needs a code so a thief with the phone unlocked can't just switch it back on
      if (!a.codeHash) return { error: "Enter the code we sent you", code: "OTP_REQUIRED" };
      const err = await consumeCode(ctx, u.phone, "unfreeze", a.codeHash);
      if (err) return err;
    }
    await ctx.db.patch("ttUsers", u._id, { frozenAt: a.frozen ? nowIso() : undefined });
    await audit(ctx, u._id, a.frozen ? "client.freeze" : "client.unfreeze");
    return { frozen: a.frozen };
  },
});

export const setTrusted = internalMutation({
  args: { userId: v.id("ttUsers"), phone: v.union(v.string(), v.null()) },
  handler: async (ctx, a) => {
    const u = await getUser(ctx, a.userId);
    if (a.phone !== null && !/^254[17]\d{8}$/.test(realPhone(a.phone))) throw fail(400, "Enter a valid Kenyan phone number", "VALIDATION");
    if (a.phone && realPhone(a.phone) === realPhone(u.phone)) throw fail(400, "Use someone else's number", "VALIDATION");
    await ctx.db.patch("ttUsers", u._id, { trustedPhone: a.phone ?? undefined });
    await audit(ctx, u._id, "client.trusted");
    return { ok: true };
  },
});

// ---------------- My data ----------------
export const exportData = internalMutation({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await getUser(ctx, a.userId);
    const vehicles = await ctx.db.query("ttVehicles").withIndex("by_userId_and_plate", (q) => q.eq("userId", u._id)).take(50);
    await audit(ctx, u._id, "client.export");
    return {
      exportedAt: nowIso(),
      user: { id: u._id, phone: u.phone, name: u.name, email: u.email ?? null, username: u.username ?? null, created_at: new Date(u._creationTime).toISOString() },
      client: {
        qr_code: u.qrCode, prompts_enabled: u.promptsEnabled ?? false, consent_at: u.consentAt ?? null, max_per_txn: u.maxPerTxn,
        daily_limit: u.dailyLimit, lang: u.lang, receipt_channel: u.receiptChannel ?? "sms", trusted_phone: u.trustedPhone ?? null,
      },
      payments: (await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", u._id)).order("desc").take(2000)).map((p) => ({
        amount: p.amountCents / 100, status: p.status, transaction_code: p.transactionCode ?? null, created_at: new Date(p._creationTime).toISOString(),
      })),
      tickets: (await ctx.db.query("ttTickets").withIndex("by_holderId", (q) => q.eq("holderId", u._id)).take(1000)).map((t) => ({ ticket_no: t.ticketNo, label: t.label ?? null, redeemed_at: t.redeemedAt ?? null })),
      dependents: (await ctx.db.query("ttClientDependents").withIndex("by_sponsorId", (q) => q.eq("sponsorId", u._id)).take(50)).map((d) => ({ name: d.name, relation: d.relation, status: d.status })),
      vehicles: vehicles.map((x) => ({ plate: x.plate, created_at: new Date(x._creationTime).toISOString() })),
      wallet: u.waasAccount ? { account: u.waasAccount, status: u.waasStatus ?? null } : null,
    };
  },
});

export const deleteAccount = internalMutation({
  args: { userId: v.id("ttUsers"), codeHash: v.string() },
  handler: async (ctx, a) => {
    const u = await getUser(ctx, a.userId);
    const err = await consumeCode(ctx, u.phone, "delete_account", a.codeHash);
    if (err) return err;
    // personal details are erased; the phone stays so the number can't be silently re-registered over old records
    await ctx.db.patch("ttUsers", u._id, {
      name: "Deleted user", status: "deleted", deletedAt: nowIso(), promptsEnabled: false, trustedPhone: undefined,
      email: undefined, username: undefined, usernameLower: undefined, googleSub: undefined, googleEmail: undefined,
    });
    const photo = await ctx.db.query("ttClientPhotos").withIndex("by_userId", (q) => q.eq("userId", u._id)).unique();
    if (photo) await ctx.db.delete("ttClientPhotos", photo._id);
    const sessions = await ctx.db.query("ttSessions").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(200);
    for (const s of sessions) await ctx.db.delete("ttSessions", s._id);
    for (const d of await ctx.db.query("ttDrafts").withIndex("by_userId_and_key", (q) => q.eq("userId", u._id)).take(500)) await ctx.db.delete("ttDrafts", d._id);
    for (const x of await ctx.db.query("ttAppInstalls").withIndex("by_userId_and_deviceId_and_app", (q) => q.eq("userId", u._id)).take(200)) await ctx.db.delete("ttAppInstalls", x._id);
    // their own Chat Mail: the address stays taken (nobody else may get their mail), what was in it is erased. A business keeps its addresses.
    for (const b of await ctx.db.query("ttMailBoxes").withIndex("by_ownerId", (q) => q.eq("ownerId", u._id)).take(60)) if (b.kind === "person") { await ctx.db.patch("ttMailBoxes", b._id, { status: "off", name: "Deleted user", signature: undefined, awayText: undefined, awayOn: false }); await ctx.scheduler.runAfter(0, internal.jamii.mail.data.wipe, { boxId: b._id }); }
    for (const l of await ctx.db.query("ttPhoneLinks").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(20)) await ctx.db.delete("ttPhoneLinks", l._id);
    await forget(ctx, u._id);
    await creditBack(ctx, u); await dropSim(ctx, u._id); await scrub(ctx, u.waasRequestId, true);
    for (const n of await ctx.db.query("ttPhoneNumbers").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(5)) await ctx.db.patch("ttPhoneNumbers", n._id, { userId: undefined, sim: undefined, restUntil: Date.now() + 90 * 86400_000 });
    for (const p of await ctx.db.query("ttCbiAds").withIndex("by_userId_and_ad", (q) => q.eq("userId", u._id)).take(1000)) await ctx.db.delete("ttCbiAds", p._id);
    for (const p of await ctx.db.query("ttCbiPeople").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(5)) await ctx.db.delete("ttCbiPeople", p._id);
    for (const p of await ctx.db.query("ttSocialInterests").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(5)) await ctx.db.delete("ttSocialInterests", p._id);
    for (const p of await ctx.db.query("ttPhonePrefs").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(5)) await ctx.db.delete("ttPhonePrefs", p._id);
    await audit(ctx, u._id, "client.delete");
    return { ok: true };
  },
});
// ---------------- drafts: unsent work that survives refresh, lost connection and another device ----------------
export const DRAFT_KEY = /^[a-z0-9][a-z0-9:_.-]{0,79}$/;
const MAX_DRAFT = 60_000;
export const getDraft = internalQuery({
  args: { userId: v.id("ttUsers"), key: v.string() },
  handler: async (ctx, a) => {
    const d = await ctx.db.query("ttDrafts").withIndex("by_userId_and_key", (q) => q.eq("userId", a.userId).eq("key", a.key)).unique();
    return { draft: d ? { data: jsonOr<unknown>(d.data, null), at: d.at } : null };
  },
});
export const putDraft = internalMutation({
  args: { userId: v.id("ttUsers"), key: v.string(), data: v.string(), at: v.number() },
  handler: async (ctx, a) => {
    if (a.data.length > MAX_DRAFT) throw fail(413, "This draft is too big to keep online. It is still kept on this device.", "DRAFT_TOO_BIG");
    const d = await ctx.db.query("ttDrafts").withIndex("by_userId_and_key", (q) => q.eq("userId", a.userId).eq("key", a.key)).unique();
    // an older copy (from a device that was offline) never overwrites a newer one
    if (d && d.at > a.at) return { ok: true, at: d.at, newer: true };
    if (d) await ctx.db.patch("ttDrafts", d._id, { data: a.data, at: a.at });
    else {
      const mine = await ctx.db.query("ttDrafts").withIndex("by_userId_and_key", (q) => q.eq("userId", a.userId)).take(201);
      if (mine.length >= 200) { const oldest = mine.reduce((x, y) => (x.at < y.at ? x : y)); await ctx.db.delete("ttDrafts", oldest._id); }
      await ctx.db.insert("ttDrafts", { userId: a.userId, key: a.key, data: a.data, at: a.at });
    }
    return { ok: true, at: a.at, newer: false };
  },
});
export const dropDraft = internalMutation({
  args: { userId: v.id("ttUsers"), key: v.string() },
  handler: async (ctx, a) => {
    const d = await ctx.db.query("ttDrafts").withIndex("by_userId_and_key", (q) => q.eq("userId", a.userId).eq("key", a.key)).unique();
    if (d) await ctx.db.delete("ttDrafts", d._id);
    return { ok: true };
  },
});

// ---------------- Jamii apps on this person's home screens ----------------
export const appOpened = internalMutation({
  args: { userId: v.id("ttUsers"), app: v.string(), deviceId: v.string(), device: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const x = await ctx.db.query("ttAppInstalls").withIndex("by_userId_and_deviceId_and_app", (q) => q.eq("userId", a.userId).eq("deviceId", a.deviceId).eq("app", a.app)).unique();
    if (x) await ctx.db.patch("ttAppInstalls", x._id, { lastOpenAt: nowIso(), ...(a.device ? { device: a.device } : {}) });
    else {
      const mine = await ctx.db.query("ttAppInstalls").withIndex("by_userId_and_deviceId_and_app", (q) => q.eq("userId", a.userId)).take(101);
      if (mine.length >= 100) { const oldest = mine.reduce((p, q) => (p.lastOpenAt < q.lastOpenAt ? p : q)); await ctx.db.delete("ttAppInstalls", oldest._id); }
      await ctx.db.insert("ttAppInstalls", { userId: a.userId, app: a.app, deviceId: a.deviceId, device: a.device, lastOpenAt: nowIso() });
    }
    return { ok: true };
  },
});
export const installedApps = internalQuery({
  args: { userId: v.id("ttUsers"), deviceId: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttAppInstalls").withIndex("by_userId_and_deviceId_and_app", (q) => q.eq("userId", a.userId)).take(100);
    return {
      items: rows.sort((x, y) => y.lastOpenAt.localeCompare(x.lastOpenAt)).map((x) => ({ id: x._id, app: x.app, device: x.device ?? "Unknown device", this_device: !!a.deviceId && x.deviceId === a.deviceId, last_open_at: x.lastOpenAt })),
    };
  },
});
export const forgetApp = internalMutation({
  args: { userId: v.id("ttUsers"), id: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttAppInstalls", a.id), x = id ? await ctx.db.get("ttAppInstalls", id) : null;
    if (!x || x.userId !== a.userId) throw fail(404, "Not found", "NOT_FOUND");
    await ctx.db.delete("ttAppInstalls", x._id);
    return { ok: true };
  },
});

// ---------------- account activity: one history of sign-ins, security changes and notices ----------------
const ACTION_TEXT: Record<string, string> = {
  "auth.new_device": "New device signed in", "auth.logout": "Signed out", "auth.device_signed_out": "A device was signed out",
  "auth.signed_out_others": "All other devices signed out", "auth.2fa_on": "Two-step login turned on", "auth.2fa_off": "Two-step login turned off",
  "auth.pin_change": "PIN changed", "client.freeze": "Account frozen", "client.unfreeze": "Account unfrozen", "admin.granted": "Admin access given",
  "google.link": "Google sign-in linked", "google.unlink": "Google sign-in removed",
  "auth.pin_failed": "Wrong PIN typed at sign-in", "auth.pin_locked": "Sign-in locked after 5 wrong PINs", "auth.recovery_codes_new": "New recovery codes made",
  "auth.recovery_used": "Signed in with a recovery code", "auth.recovery_failed": "Wrong recovery code typed", "auth.appeal": "Appeal sent to support",
};
export const timeline = internalQuery({
  args: { userId: v.id("ttUsers"), before: v.optional(v.number()), kind: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const before = a.before ?? Number.MAX_SAFE_INTEGER, items: Array<{ id: string; kind: string; title: string; body: string | null; link: string | null; at: string; ms: number }> = [];
    if (a.kind !== "notices") for (const x of await ctx.db.query("ttAudit").withIndex("by_userId", (q) => q.eq("userId", a.userId)).order("desc").take(300)) {
      if (x._creationTime >= before) continue;
      const meta = jsonOr<Record<string, unknown>>(x.meta, {}), device = typeof meta.device === "string" ? meta.device : null;
      items.push({ id: x._id, kind: "security", title: ACTION_TEXT[x.action] ?? x.action.replace(/[._]/g, " "), body: device, link: x.action.startsWith("auth.") ? "/settings#devices" : null, at: new Date(x._creationTime).toISOString(), ms: x._creationTime });
      if (items.length >= 40) break;
    }
    if (a.kind !== "security") for (const n of await ctx.db.query("ttNotices").withIndex("by_userId", (q) => q.eq("userId", a.userId)).order("desc").take(300)) {
      if (n._creationTime >= before) continue;
      items.push({ id: n._id, kind: "notice", title: n.title, body: n.body ?? null, link: n.link ?? null, at: new Date(n._creationTime).toISOString(), ms: n._creationTime });
      if (items.length >= 80) break;
    }
    const page = items.sort((x, y) => y.ms - x.ms).slice(0, 30);
    return { items: page, next: page.length === 30 ? page[page.length - 1].ms : null };
  },
});