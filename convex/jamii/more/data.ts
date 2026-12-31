/** The last small pieces: points and gift vouchers, two-step sign-in, WhatsApp and WhatsApp answers, price compare, route fares, demo shops, health. */
import { z } from "zod";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, jsonOr, kes, nairobiDay, toCents } from "../kit";
import { inMs, normalizePhone, nowIso, randomCode } from "../lib";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { DEMO_MEMBERS, demoState, dropDemo, freshDemo, loadStep, STEPS, switchDemo } from "../social/seedData";
import type { StepKey } from "../social/seedData";
import type { Handlers } from "../core/area";
import { systemCollection } from "../core/payments";
import { queueWhatsApp } from "../core/reawap";
import { logActivity } from "../business/team";

const OK = { ok: true }, yearOn = (days: number) => nairobiDay(Date.now() + days * 864e5);
const byPhone = (ctx: QueryCtx, phone: string) => ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();

/** Every night, while the demo is on: its buses, events and auctions move forward. */
export const demoFresh = internalMutation({ args: {}, handler: async (ctx): Promise<null> => { await freshDemo(ctx); return null; } });

// ---------------- what people text to us ----------------
/** STOP, START, BLOCK, STOP PROMO by WhatsApp: people without a smartphone can protect themselves. */
async function textAnswer(ctx: MutationCtx, phone: string, text: string): Promise<string> {
  const w = text.trim().toUpperCase().split(/\s+/), cmd = w[0] === "STOP" && w[1] === "PROMO" ? "PROMO" : w[0], u = await byPhone(ctx, phone); if (!u) return "Jamii: this number is not registered.";
  if (cmd === "PROMO") { for (const s of await ctx.db.query("ttMerchantSubscribers").withIndex("by_userId_and_merchantId", (q) => q.eq("userId", u._id)).take(500)) await ctx.db.delete("ttMerchantSubscribers", s._id); return "Jamii: you will no longer receive offers from businesses."; }
  if (cmd === "STOP") { await ctx.db.patch("ttUsers", u._id, { promptsEnabled: false }); return "Jamii: payment prompts are OFF. Reply START to turn them on again."; }
  if (cmd === "START") { await ctx.db.patch("ttUsers", u._id, { promptsEnabled: true, consentAt: nowIso(), pausedUntil: undefined }); return "Jamii: payment prompts are ON. You still approve each payment with your PIN."; }
  if (cmd === "BLOCK") { let n = 0; for (const c of await ctx.db.query("ttQrCards").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(100)) if (c.status === "active") { await ctx.db.patch("ttQrCards", c._id, { status: "void", voidedAt: nowIso() }); n++; } await ctx.db.insert("ttAudit", { userId: u._id, action: "card.blocked_by_sms", entity: "user", entityId: u._id, meta: JSON.stringify({ cards: n }) }); return `Jamii: ${n} card(s) blocked. Visit any Jamii agent for a new card.`; }
  return "Jamii: reply STOP to turn off prompts, START to turn on, BLOCK to block your card, STOP PROMO to stop offers.";
}
async function chatAnswer(ctx: MutationCtx, phone: string, text: string, appUrl: string): Promise<string> {
  const t = text.trim().toUpperCase(), u = await byPhone(ctx, phone); if (!u || u.deletedAt) return `Hi! You're not on Jamii yet. Join in 1 minute: ${appUrl}/welcome`;
  if (t.startsWith("LAST")) { const rows = []; for (const p of (await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", u._id)).order("desc").take(50)).filter((x) => x.status === "SUCCESS" && !x.isTraining).slice(0, 3)) rows.push(`${formatKes(p.paidCents ?? p.amountCents)} to ${(await ctx.db.get("ttMerchants", p.merchantId))?.name ?? "a business"} - ${p.transactionCode ?? ""}${p.ticketNo ? ` ticket ${p.ticketNo}` : ""}`); return rows.join("\n") || "No payments yet."; }
  if (t.startsWith("BAL")) return `Points: ${u.points ?? 0}\nFor your wallet balance open ${appUrl}/wallet`;
  return `Hi ${u.name.split(" ")[0]}! Reply:\nLAST - last 3 receipts\nBAL - points\nSTOP - turn payment prompts off\nSTART - turn them on again\nBLOCK - block your cards\nOr open ${appUrl}`;
}

export const handlers: Handlers = {
  // ---------------- points and vouchers ----------------
  "POST /me/points/redeem": write("user", async (ctx, r) => { const { points } = r.body(z.object({ points: z.number().int().min(100).max(100000) })); if ((r.user.points ?? 0) < points) throw fail(400, "Not enough points", "POINTS"); const code = "P" + randomCode(9), valueCents = points * 10; await ctx.db.patch("ttUsers", r.userId, { points: (r.user.points ?? 0) - points }); await ctx.db.insert("ttWalletVouchers", { code, buyerId: r.userId, valueCents, balanceCents: valueCents, status: "active", expiresOn: yearOn(90) }); return { code, value: kes(valueCents), note: "Use this code at any shop that accepts Jamii points." }; }),
  "POST /me/vouchers#": write("user", async (ctx, r) => { const b = r.body(z.object({ till: z.string().trim().min(3).max(20), amount: z.number().min(50).max(50000), recipientPhone: z.string().max(20), message: z.string().trim().max(100).optional() })), m = await ctx.db.query("ttMerchants").withIndex("by_tillCode", (q) => q.eq("tillCode", b.till.toUpperCase())).first(); if (m?.status !== "active") throw fail(404, "No active business with that till code", "NOT_FOUND"); const code = "G" + randomCode(9), c = await systemCollection(ctx, m, "vouchers", "Gift vouchers"), cents = toCents(b.amount), refId = await ctx.db.insert("ttWalletVouchers", { code, merchantId: m._id, buyerId: r.userId, recipientPhone: normalizePhone(b.recipientPhone), message: b.message || undefined, valueCents: cents, balanceCents: 0, status: "waiting", expiresOn: yearOn(365) }); return { code, charge: { collectionId: c._id, clientId: r.userId, amountCents: cents, source: "app", refKind: "wallet:voucher", refId, lines: [{ label: `Gift voucher ${m.name}`, amount: b.amount, qty: 1 }] } }; }),
  // The shop gives this discount itself, so only the shop can switch it on.
  "PUT /merchant/tools/points": write("manage", async (ctx, r) => { const { on } = r.body(z.object({ on: z.boolean() })); await ctx.db.patch("ttMerchants", r.m._id, { acceptsPoints: on }); await logActivity(ctx, r.m._id, r.userId, "points.accept", { on }); return { ok: true, acceptsPoints: on }; }),
  "POST /me/device": write("user", async (ctx, r) => { const b = r.body(z.object({ token: z.string().min(20).max(400), platform: z.enum(["android", "ios", "web"]).optional() })), old = await ctx.db.query("ttWalletDevices").withIndex("by_userId_and_token", (q) => q.eq("userId", r.userId).eq("token", b.token)).first(); if (!old) await ctx.db.insert("ttWalletDevices", { userId: r.userId, ...b }); return OK; }),
  "POST /me/quiz": write("user", async (ctx, r) => { const b = r.body(z.object({ quiz: z.string().min(1).max(30), score: z.number().int().min(0).max(1000), total: z.number().int().min(1).max(1000) })), score = Math.min(b.score, b.total), old = await ctx.db.query("ttWalletQuizzes").withIndex("by_userId_and_quiz", (q) => q.eq("userId", r.userId).eq("quiz", b.quiz)).first(); if (old) await ctx.db.patch("ttWalletQuizzes", old._id, { score: Math.max(old.score, score), total: b.total }); else await ctx.db.insert("ttWalletQuizzes", { userId: r.userId, quiz: b.quiz, score, total: b.total }); return { ok: true, passed: score / b.total >= 0.8 }; }),
  // ---------------- supermarkets and routes ----------------
  "GET /v6/compare": read("public", async (ctx, r) => {
    const words = r.query(z.object({ q: z.string().trim().min(3).max(60) })).q.toLowerCase().split(/\s+/), items = [], shops = (await ctx.db.query("ttMerchants").withIndex("by_status", (q) => q.eq("status", "active")).take(2000)).filter((m) => m.kind === "supermarket").slice(0, 40);
    for (const m of shops) for (const p of await ctx.db.query("ttErpProducts").withIndex("by_merchantId_and_sku", (q) => q.eq("merchantId", m._id)).take(300)) if (p.active && p.online && words.every((w) => p.name.toLowerCase().includes(w))) items.push({ name: p.name, price: kes(p.priceCents), unit: p.unit, business_name: m.name, slug: m.slug ?? null, location: m.location ?? null });
    return { items: items.sort((a, b) => a.price - b.price).slice(0, 40) };
  }),
  "PUT /v6/erp/sessions/:id/fares": write("manage", async (ctx, r) => { const b = r.body(z.object({ fareCap: z.number().positive().max(100000).nullable(), studentDiscount: z.number().min(0).max(100).nullable() })), id = ctx.db.normalizeId("ttCollections", r.params.id), c = id ? await ctx.db.get("ttCollections", id) : null; if (c?.merchantId !== r.m._id) throw fail(404, "Collection not found", "NOT_FOUND"); await ctx.db.patch("ttCollections", c._id, { fareCapCents: b.fareCap ? toCents(b.fareCap) : undefined, studentDiscount: b.studentDiscount ?? undefined }); return OK; }),
  // ---------------- demo shops ----------------
  // The owner's switch. On: the app sends the steps one after the other, then "mode". Off: DELETE until done.
  "GET /market/admin/demo": read("admin", async (ctx) => { const s = await demoState(ctx), old = !s && !!(await ctx.db.query("ttSocialPosts").withIndex("by_isDemo", (q) => q.eq("isDemo", true)).first()); return { on: !!s?.on, steps: s?.steps ?? [], areas: STEPS, loaded: !!s && STEPS.every((x) => s.steps.includes(x.key)), old, members: DEMO_MEMBERS, counts: jsonOr<Record<string, number>>(s?.counts, {}) }; }),
  "POST /market/admin/demo": write("admin", async (ctx, r) => { const { step } = r.body(z.object({ step: z.enum(STEPS.map((x) => x.key) as [StepKey, ...StepKey[]]) })); return { loaded: await loadStep(ctx, r.userId, step) }; }),
  "POST /market/admin/demo/mode": write("admin", async (ctx, r) => { const { on } = r.body(z.object({ on: z.literal(true) })); if (!(await switchDemo(ctx, r.userId, on))) throw fail(400, "Some demo data is missing. Tap the switch again.", "DEMO_MISSING"); await ctx.db.insert("ttAudit", { userId: r.userId, action: "demo.on", entity: "demo", entityId: "" }); return { message: "Demo data is on. Home says that the numbers are samples." }; }),
  "DELETE /market/admin/demo": write("admin", async (ctx, r) => { const x = await dropDemo(ctx); if (x.done) await ctx.db.insert("ttAudit", { userId: r.userId, action: "demo.off", entity: "demo", entityId: "" }); return x; }),
  // Everybody may know that the demo is on: Home says that the numbers are samples.
  "GET /discover/status": read("public", async (ctx) => { const s = await demoState(ctx); if (!s?.on) return { demo: false }; const n = jsonOr<Record<string, number>>(s.counts, {}); return { demo: true, members: DEMO_MEMBERS, shops: (n.shops ?? 0) + (n.pages ?? 0), items: n.products ?? 0, events: n.events ?? 0, videos: n.videos ?? 0, jobs: n.jobs ?? 0 }; }),
  // ---------------- checks for a monitor ----------------
  "GET /health/deep": read("public", async (ctx) => { const rows = (await ctx.db.query("ttPayments").order("desc").take(300)).filter((p) => !p.isTraining), ago = (p: Doc<"ttPayments">, min: number) => p._creationTime > Date.now() - min * 60_000, recent = rows.filter((p) => ago(p, 15)), bad = recent.filter((p) => p.status === "FAILED" && !p.resultCode).length, checks = { database: "ok", stuckPayments: rows.filter((p) => ["PENDING", "AWAITING_OTP"].includes(p.status) && !ago(p, 10)).length, recentPayments: recent.length, promptSendFailures15m: bad }; return { ok: !(recent.length >= 5 && bad / recent.length > 0.5), checks, time: nowIso() }; }),
  "GET /brand/:slug/logo#": read("public", async (ctx, r) => { const m = await ctx.db.query("ttMerchants").withIndex("by_slug", (q) => q.eq("slug", r.params.slug.toLowerCase())).first(); if (!m) throw fail(404, "Not found", "NOT_FOUND"); const b = jsonOr<{ logo?: string; color?: string }>(m.branding, {}); return { name: m.name, slug: m.slug, color: b.color ?? null, logo: b.logo ?? m.logo ?? null }; }),
  // ---------------- messages from people ----------------
  // a customer wrote to Jamii on WhatsApp (convex/http.ts): STOP, START and BLOCK first, everything else gets the menu
  "POST /chat#": write("public", async (ctx, r) => { const b = r.body(z.object({ phone: z.string(), text: z.string() })), command = /^\s*(stop|start|block)\b/i.test(b.text); await queueWhatsApp(ctx, b.phone, command ? await textAnswer(ctx, b.phone, b.text) : await chatAnswer(ctx, b.phone, b.text, r.appUrl)); return OK; }),
};
export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });

// ---------------- two-step sign-in ----------------
const locked = (u: Doc<"ttUsers">) => { if (u.totpLockedUntil && u.totpLockedUntil > nowIso()) throw fail(429, "Too many wrong codes. Try again in 15 minutes.", "TOTP_LOCKED"); return u; };
/** The half-open session after a right PIN. */
export const waiting = internalQuery({ args: { tokenHash: v.string() }, handler: async (ctx, a) => { const s = await ctx.db.query("ttSessions").withIndex("by_tokenHash", (q) => q.eq("tokenHash", a.tokenHash)).unique(), u = s?.pre && s.expiresAt > nowIso() ? await ctx.db.get("ttUsers", s.userId) : null; if (!u || u.status !== "active") throw fail(401, "Sign in with your PIN again", "UNAUTHENTICATED"); return { userId: locked(u)._id, secret: u.totpSecret ?? "" }; } });
export const secretOf = internalQuery({ args: { userId: v.id("ttUsers") }, handler: async (ctx, a) => { const u = await ctx.db.get("ttUsers", a.userId); if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED"); return { on: !!locked(u).totpOn, secret: u.totpSecret ?? null, phone: u.phone }; } });
export const saveSecret = internalMutation({ args: { userId: v.id("ttUsers"), secret: v.string() }, handler: async (ctx, a): Promise<null> => { const u = await ctx.db.get("ttUsers", a.userId); if (u?.totpOn) throw fail(400, "Two-step login is already on. Turn it off first.", "ALREADY_ON"); await ctx.db.patch("ttUsers", a.userId, { totpSecret: a.secret, totpStep: undefined }); return null; } });
/** Result of a code. step = the 30 seconds it belongs to; null = wrong. Wrong tries are saved, so this returns false and does not throw. */
export const codeResult = internalMutation({
  args: { userId: v.id("ttUsers"), step: v.union(v.number(), v.null()), then: v.union(v.literal("on"), v.literal("off"), v.literal("login")), preHash: v.optional(v.string()), sessionHash: v.optional(v.string()) },
  handler: async (ctx, a): Promise<boolean> => {
    const u = await ctx.db.get("ttUsers", a.userId); if (!u) return false; locked(u);
    if (a.step === null || a.step <= (u.totpStep ?? 0)) { const n = (u.totpFails ?? 0) + 1; await ctx.db.patch("ttUsers", u._id, n >= 5 ? { totpFails: 0, totpLockedUntil: inMs(15 * 60_000) } : { totpFails: n }); return false; }
    await ctx.db.patch("ttUsers", u._id, { totpStep: a.step, totpFails: 0, totpLockedUntil: undefined, ...(a.then === "on" ? { totpOn: true } : a.then === "off" ? { totpOn: undefined, totpSecret: undefined } : {}) });
    if (a.then !== "login") { await ctx.db.insert("ttAudit", { userId: u._id, action: `auth.2fa_${a.then}`, entity: "user", entityId: u._id }); return true; }
    const s = await ctx.db.query("ttSessions").withIndex("by_tokenHash", (q) => q.eq("tokenHash", a.preHash ?? "")).unique(); if (!s?.pre || !a.sessionHash) return false;
    await ctx.db.delete("ttSessions", s._id); await ctx.db.insert("ttSessions", { tokenHash: a.sessionHash, userId: u._id, expiresAt: inMs(30 * 864e5) }); return true;
  },
});