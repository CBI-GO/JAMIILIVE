/** "Pay for me" QRs, money requests and budgets. Rules from server/src/routes/payForMe.js and me.js. */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { ensureCustomer } from "../core/customers";
import { systemCollection } from "../core/payments";
import { queueWhatsApp } from "../core/reawap";
import { checkPhoto } from "../client";
import { fail, formatKes, kes, maskPhone, nairobiDay } from "../kit";
import { normalizePhone, randomCode } from "../lib";

type Dep = Doc<"ttClientDependents">;
const iso = (d: { _creationTime: number }) => new Date(d._creationTime).toISOString();
const phoneOf = (p: string) => { try { return normalizePhone(p); } catch { throw fail(400, "Enter a valid Kenyan phone number, e.g. 0712 345 678", "PHONE_INVALID"); } };
const K = (n: number) => formatKes(n * 100);
const payerOf = (d: Dep) => (d.payerStatus === "accepted" ? d.payerId : d.sponsorId);

async function out(ctx: QueryCtx, d: Dep) {
  const today = nairobiDay();
  const payer = payerOf(d);
  const rows = payer ? (await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", payer).gte("day", `${today.slice(0, 7)}-01`)).take(2000)).filter((p) => p.dependentId === d._id && p.status === "SUCCESS" && !p.isTraining) : [];
  const sum = (x: typeof rows) => kes(x.reduce((t, p) => t + (p.paidCents ?? p.amountCents), 0));
  const onlyAt = [];
  for (const id of d.onlyMerchantIds ?? []) { const m = await ctx.db.get("ttMerchants", id); if (m) onlyAt.push({ id, name: m.name, till: m.tillCode ?? null }); }
  const status = d.payerStatus ?? "self";
  return {
    id: d._id, name: d.name, relation: d.relation, status: d.status, qrCode: d.qrCode as string | undefined, qrPayload: `JAMII:${d.qrCode}` as string | undefined, pinCard: (d.secureMode === "pin_qr" && d.pinQrCode ? `JAMIIPIN:${d.pinQrCode}` : null) as string | null | undefined,
    secureMode: d.secureMode ?? "none", approveMode: d.approveMode ?? "prompt", maxPerTxn: d.maxPerTxn, dailyLimit: d.dailyLimit, monthlyLimit: d.monthlyLimit ?? null, expiresOn: d.expiresOn ?? null, onlyAt,
    payer: status === "self" ? { self: true } : { self: false, phone: maskPhone(d.payerPhone ?? ""), status, name: d.payerId ? (await ctx.db.get("ttUsers", d.payerId))?.name ?? null : null },
    holderPhone: d.holderPhone ?? null, notifyHolder: d.notifyHolder ?? true, autoUpTo: d.autoUpTo ?? 0, hours: d.hours ?? null, schoolDays: !!d.schoolDays, note: d.note ?? null, attendanceSms: d.attendanceSms, photo: d.photo ?? null, lockedUntil: d.lockedUntil ?? null, spentMonth: sum(rows), spentToday: sum(rows.filter((p) => p.day === today)),
  };
}
async function mine(ctx: QueryCtx, r: Ask) {
  const id = ctx.db.normalizeId("ttClientDependents", r.params.id);
  const d = id ? await ctx.db.get("ttClientDependents", id) : null;
  if (!d || d.sponsorId !== r.userId || d.status === "removed") throw fail(404, "Not found", "NOT_FOUND");
  return d;
}
async function invitePayer(ctx: MutationCtx, d: Dep, from: string, url: string) {
  const payerToken = randomCode(24);
  await ctx.db.patch("ttClientDependents", d._id, { payerToken, payerStatus: "pending", payerId: undefined });
  const lim = [`up to ${K(d.maxPerTxn)} per payment`, `${K(d.dailyLimit)} a day`, d.monthlyLimit ? `${K(d.monthlyLimit)} a month` : ""].filter(Boolean).join(", ");
  const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", d.payerPhone ?? "")).first();
  if (u) await ctx.db.insert("ttNotices", { userId: u._id, title: `${from} wants you to pay for "${d.name}"`, body: `${lim}. You approve each time and can stop any time.`, link: `/p/pay-for/${payerToken}` });
  await queueWhatsApp(ctx, d.payerPhone ?? "", `Jamii: ${from} wants YOU to pay when "${d.name}" pays with a Jamii QR (${lim}). You get a prompt each time and can stop any time. Accept or decline: ${url}/p/pay-for/${payerToken}`);
}
async function tells(ctx: MutationCtx, userId: Id<"ttUsers">, title: string, body: string) {
  await ctx.db.insert("ttNotices", { userId, title, body, link: "/family" });
  const u = await ctx.db.get("ttUsers", userId);
  if (u) await queueWhatsApp(ctx, u.phone, `Jamii: ${title}. ${body}`);
}
async function tills(ctx: QueryCtx, codes?: string[], shops?: string[]) {
  if (!codes?.length && !shops?.length) return undefined;
  const ids: Array<Id<"ttMerchants">> = [];
  for (const s of shops ?? []) { const id = ctx.db.normalizeId("ttMerchants", s), m = id ? await ctx.db.get("ttMerchants", id) : null; if (m?.status !== "active") throw fail(400, "Business not found", "NOT_FOUND"); ids.push(m._id); }
  for (const t of codes ?? []) {
    const m = await ctx.db.query("ttMerchants").withIndex("by_tillCode", (q) => q.eq("tillCode", t.trim().toUpperCase())).first();
    if (m?.status !== "active") throw fail(400, `Business not found: ${t}`, "NOT_FOUND");
    ids.push(m._id);
  }
  return ids;
}
/** Rules a parent can put on a card (also used by the school's pocket money). autoOk = the payer typed their own PIN (set by the route). */
export const rules = {
  autoUpTo: z.number().min(0).max(5000).optional(), autoOk: z.boolean().optional(), schoolDays: z.boolean().optional(), note: z.string().trim().max(80).optional(),
  hours: z.object({ from: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), to: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).refine((h) => h.from < h.to, "The end time must be after the start").nullable().optional(),
};
/** May this card pay by itself, and up to how much? Needs the payer's own open wallet, the payer's PIN, and a PIN on the card. */
export function autoOf(u: Doc<"ttUsers">, b: { autoUpTo?: number; autoOk?: boolean }, card: { secureMode?: string; maxPerTxn: number }) {
  if (!b.autoUpTo) return { autoUpTo: undefined, autoBy: undefined };
  if (!card.secureMode || card.secureMode === "none") throw fail(400, "Give the card a PIN first, so nobody else can use it", "CARD_NEEDS_PIN");
  if (!u.waasAccount || u.waasStatus !== "active") throw fail(400, "Open your Jamii Wallet first. Automatic payments come from it.", "NEED_WALLET");
  if (!b.autoOk) throw fail(400, "Enter your Jamii PIN", "MY_PIN");
  return { autoUpTo: Math.min(b.autoUpTo, card.maxPerTxn), autoBy: u._id };
}
const shape = z.object({
  name: z.string().trim().min(2).max(60), relation: z.enum(["spouse", "child", "student", "parent", "worker", "other"]).optional(), payerPhone: z.string().max(20).nullable().optional(), holderPhone: z.string().max(20).nullable().optional(),
  maxPerTxn: z.number().positive().max(150000), dailyLimit: z.number().positive().max(300000), monthlyLimit: z.number().positive().max(1000000).nullable().optional(), expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
  approveMode: z.enum(["prompt", "app"]).optional(), secureMode: z.enum(["none", "pin_qr", "pin"]).optional(), pinHash: z.string().max(200).optional(), onlyTills: z.array(z.string().max(20)).max(20).optional(), onlyShops: z.array(z.string().max(64)).max(20).optional(), ...rules, notifyHolder: z.boolean().optional(),
  attendanceSms: z.boolean().optional(), photo: z.string().max(400000).optional(), photoConsent: z.boolean().optional(), status: z.enum(["active", "paused"]).optional(), removePhoto: z.boolean().optional(),
});
function checkLimits(d: { maxPerTxn: number; dailyLimit: number; monthlyLimit?: number | null }, expiresOn?: string | null) {
  if (d.maxPerTxn > d.dailyLimit) throw fail(400, '"Per payment" can\'t be more than "per day"', "VALIDATION");
  if (d.monthlyLimit && d.dailyLimit > d.monthlyLimit) throw fail(400, '"Per day" can\'t be more than "per month"', "VALIDATION");
  if (expiresOn && expiresOn < nairobiDay()) throw fail(400, "End date is in the past", "VALIDATION");
}
const photoOk = (b: { photo?: string; photoConsent?: boolean }) => { if (b.photo) { if (b.photoConsent !== true) throw fail(400, "Confirm consent for the photo", "VALIDATION"); checkPhoto(b.photo); } };
async function byToken(ctx: QueryCtx, token: string) {
  const d = await ctx.db.query("ttClientDependents").withIndex("by_payerToken", (q) => q.eq("payerToken", token)).first();
  const s = d ? await ctx.db.get("ttUsers", d.sponsorId) : null;
  if (!d || !s || d.status === "removed") throw fail(404, "This link is no longer valid", "NOT_FOUND");
  return { d, s };
}
const request = async (ctx: QueryCtx, code: string) => {
  const q = await ctx.db.query("ttClientRequests").withIndex("by_code", (x) => x.eq("code", code.toUpperCase())).first();
  const u = q ? await ctx.db.get("ttUsers", q.userId) : null;
  if (!q || !u) throw fail(404, "Not found", "NOT_FOUND");
  return { q, u };
};

export const handlers: Handlers = {
  "GET /payfor": read("user", async (ctx, r) => {
    const items = [], paying = [], forMe = [];
    for (const d of await ctx.db.query("ttClientDependents").withIndex("by_sponsorId", (q) => q.eq("sponsorId", r.userId)).take(60)) if (d.status !== "removed") items.push(await out(ctx, d));
    const from = async (d: Dep) => (await ctx.db.get("ttUsers", d.sponsorId))?.name ?? null;
    for (const d of await ctx.db.query("ttClientDependents").withIndex("by_payerPhone", (q) => q.eq("payerPhone", r.user.phone)).take(50))
      if (d.status !== "removed" && ["pending", "accepted"].includes(d.payerStatus ?? "")) paying.push({ ...(await out(ctx, d)), from: await from(d), token: d.payerStatus === "pending" ? d.payerToken : undefined, qrCode: undefined, qrPayload: undefined, pinCard: undefined });
    for (const d of await ctx.db.query("ttClientDependents").withIndex("by_holderPhone", (q) => q.eq("holderPhone", r.user.phone)).take(50))
      if (d.status === "active" && d.sponsorId !== r.userId) forMe.push({ ...(await out(ctx, d)), from: await from(d), pinCard: undefined });
    return { items, paying, forMe, nopinEnabled: true };
  }),
  "POST /payfor": write("user", async (ctx, r) => {
    const b = r.body(shape);
    checkLimits(b, b.expiresOn);
    photoOk(b);
    const secureMode = b.secureMode ?? "none";
    if (secureMode === "pin" && !b.pinHash) throw fail(400, "Choose a 4–6 digit PIN for the holder", "VALIDATION");
    if ((await ctx.db.query("ttClientDependents").withIndex("by_sponsorId", (q) => q.eq("sponsorId", r.userId)).take(100)).filter((d) => d.status !== "removed").length >= 20) throw fail(400, "Maximum 20 QRs", "LIMIT");
    const payer = b.payerPhone ? phoneOf(b.payerPhone) : null;
    const other = !!payer && payer !== r.user.phone;
    const holderPhone = b.holderPhone ? phoneOf(b.holderPhone) : undefined;
    const id = await ctx.db.insert("ttClientDependents", {
      sponsorId: r.userId, name: b.name, relation: b.relation ?? "other", qrCode: "D" + randomCode(11), maxPerTxn: b.maxPerTxn, dailyLimit: b.dailyLimit, monthlyLimit: b.monthlyLimit ?? undefined, expiresOn: b.expiresOn ?? undefined, attendanceSms: b.attendanceSms ?? false,
      photo: b.photo || undefined, status: "active", payerPhone: other ? payer : undefined, payerStatus: other ? "pending" : "self", holderPhone, approveMode: b.approveMode ?? "prompt", secureMode, pinQrCode: secureMode === "pin_qr" ? "K" + randomCode(11) : undefined,
      pinHash: secureMode === "pin" ? b.pinHash : undefined, onlyMerchantIds: await tills(ctx, b.onlyTills, b.onlyShops), notifyHolder: b.notifyHolder ?? true,
      hours: b.hours ?? undefined, schoolDays: b.schoolDays || undefined, note: b.note || undefined, ...(other ? {} : autoOf(r.user, b, { secureMode, maxPerTxn: b.maxPerTxn })),
    });
    const d = await ctx.db.get("ttClientDependents", id);
    if (!d) throw fail(500, "Could not save", "SERVER_ERROR");
    if (other) await invitePayer(ctx, d, r.user.name, r.appUrl);
    if (holderPhone && holderPhone !== r.user.phone) await queueWhatsApp(ctx, holderPhone, `Jamii: ${r.user.name} made you a Jamii QR "${d.name}". Shops scan it and the payment is approved by ${other ? "your sponsor" : r.user.name}. Open it in Jamii (Family): ${r.appUrl}/family`);
    return created({ item: await out(ctx, (await ctx.db.get("ttClientDependents", id)) ?? d), note: other ? "Waiting for the payer to accept. The QR works once they accept." : undefined });
  }),
  "PATCH /payfor/:id": write("user", async (ctx, r) => {
    const b = r.body(shape.partial());
    const d = await mine(ctx, r);
    const lim = { maxPerTxn: b.maxPerTxn ?? d.maxPerTxn, dailyLimit: b.dailyLimit ?? d.dailyLimit, monthlyLimit: b.monthlyLimit === undefined ? d.monthlyLimit : (b.monthlyLimit ?? undefined) };
    checkLimits(lim, b.expiresOn);
    photoOk(b);
    const secureMode = b.secureMode ?? d.secureMode ?? "none";
    const pinHash = secureMode === "pin" ? (b.pinHash ?? d.pinHash) : undefined;
    if (secureMode === "pin" && !pinHash) throw fail(400, "Choose a 4–6 digit PIN for the holder", "VALIDATION");
    let payer: Partial<Dep> = {}, ask = false;
    if (b.payerPhone !== undefined) {
      const p = b.payerPhone ? phoneOf(b.payerPhone) : null;
      if (!p || p === r.user.phone) payer = { payerPhone: undefined, payerStatus: "self", payerId: undefined, payerToken: undefined };
      else if (p !== d.payerPhone) { payer = { payerPhone: p }; ask = true; }
    }
    // someone else is paying: higher limits or fewer checks need their yes again
    const looser = lim.maxPerTxn > d.maxPerTxn || lim.dailyLimit > d.dailyLimit || (lim.monthlyLimit ?? Infinity) > (d.monthlyLimit ?? Infinity) || ((b.onlyTills !== undefined || b.onlyShops !== undefined) && !!d.onlyMerchantIds?.length) || (b.expiresOn !== undefined && !!d.expiresOn && (b.expiresOn ?? "9999") > d.expiresOn);
    if (d.payerStatus === "accepted" && b.payerPhone === undefined && looser) ask = true;
    const payerNow = "payerStatus" in payer || ask ? payer.payerStatus : (d.payerStatus ?? "self"), self = payerNow === "self";
    // a new payer, or a card without a PIN, never pays by itself
    const auto: Partial<Dep> = secureMode === "none" || (d.autoUpTo && (ask || "payerPhone" in payer)) ? { autoUpTo: undefined, autoBy: undefined } : b.autoUpTo !== undefined && self ? autoOf(r.user, b, { secureMode, maxPerTxn: lim.maxPerTxn }) : {};
    await ctx.db.patch("ttClientDependents", d._id, {
      ...lim, name: b.name ?? d.name, relation: b.relation ?? d.relation, expiresOn: b.expiresOn === undefined ? d.expiresOn : (b.expiresOn ?? undefined), approveMode: b.approveMode ?? d.approveMode, secureMode, pinHash,
      pinQrCode: secureMode === "pin_qr" ? (d.pinQrCode ?? "K" + randomCode(11)) : undefined, onlyMerchantIds: b.onlyTills === undefined && b.onlyShops === undefined ? d.onlyMerchantIds : await tills(ctx, b.onlyTills, b.onlyShops), holderPhone: b.holderPhone === undefined ? d.holderPhone : b.holderPhone ? phoneOf(b.holderPhone) : undefined,
      notifyHolder: b.notifyHolder ?? d.notifyHolder, attendanceSms: b.attendanceSms ?? d.attendanceSms, status: b.status ?? d.status, photo: b.removePhoto ? undefined : (b.photo ?? d.photo), pinFails: 0, ...payer,
      hours: b.hours === undefined ? d.hours : (b.hours ?? undefined), schoolDays: b.schoolDays === undefined ? d.schoolDays : b.schoolDays || undefined, note: b.note === undefined ? d.note : b.note || undefined, ...auto,
    });
    const now = (await ctx.db.get("ttClientDependents", d._id)) ?? d;
    if (ask) await invitePayer(ctx, now, r.user.name, r.appUrl);
    return { item: await out(ctx, (await ctx.db.get("ttClientDependents", d._id)) ?? now), note: ask ? "Waiting for the payer to accept. The QR works once they accept." : undefined };
  }),
  "POST /payfor/:id/new-card": write("user", async (ctx, r) => {
    const { which } = r.body(z.object({ which: z.enum(["pay", "pin", "both"]).default("pay") }));
    const d = await mine(ctx, r);
    await ctx.db.patch("ttClientDependents", d._id, { qrCode: which === "pin" ? d.qrCode : "D" + randomCode(11), pinQrCode: which !== "pay" && d.secureMode === "pin_qr" ? "K" + randomCode(11) : d.pinQrCode, pinFails: 0, lockedUntil: undefined });
    return { item: await out(ctx, (await ctx.db.get("ttClientDependents", d._id)) ?? d) };
  }),
  "POST /payfor/:id/resend-invite": write("user", async (ctx, r) => {
    const d = await mine(ctx, r);
    if (!["pending", "declined", "stopped"].includes(d.payerStatus ?? "") || !d.payerPhone) throw fail(404, "Not found", "NOT_FOUND");
    await invitePayer(ctx, d, r.user.name, r.appUrl);
    return { ok: true };
  }),
  "DELETE /payfor/:id": write("user", async (ctx, r) => {
    const d = await mine(ctx, r);
    await ctx.db.patch("ttClientDependents", d._id, { status: "removed", photo: undefined, payerToken: undefined });
    if (d.payerStatus === "accepted" && d.payerId) await tells(ctx, d.payerId, `The "${d.name}" QR you paid for was removed`, "You won't get prompts for it any more.");
    return { ok: true };
  }),
  "GET /payfor/:id/payments": read("user", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttClientDependents", r.params.id);
    const d = id ? await ctx.db.get("ttClientDependents", id) : null;
    if (!d || ![d.sponsorId, d.payerStatus === "accepted" ? d.payerId : undefined].includes(r.userId) && d.holderPhone !== r.user.phone) throw fail(404, "Not found", "NOT_FOUND");
    const items = [];
    for (const who of new Set([d.sponsorId, d.payerId])) {
      if (!who) continue;
      for (const p of (await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", who)).order("desc").take(1000)).filter((x) => x.dependentId === d._id && !x.isTraining).slice(0, 100))
        items.push({ id: p._id, amount: kes(p.amountCents), paid_amount: p.paidCents === undefined ? null : kes(p.paidCents), status: p.status, created_at: iso(p), transaction_code: p.transactionCode ?? null, business_name: (await ctx.db.get("ttMerchants", p.merchantId))?.name ?? null });
    }
    return { items: items.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 100) };
  }),
  "POST /payfor/paying/:id/auto": write("user", async (ctx, r) => {
    const b = r.body(z.object(rules)), id = ctx.db.normalizeId("ttClientDependents", r.params.id), d = id ? await ctx.db.get("ttClientDependents", id) : null;
    if (!d || d.payerId !== r.userId || d.payerStatus !== "accepted") throw fail(404, "Not found", "NOT_FOUND");
    await ctx.db.patch("ttClientDependents", d._id, autoOf(r.user, b, d)); return { ok: true };
  }),
  "POST /payfor/paying/:id/stop": write("user", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttClientDependents", r.params.id);
    const d = id ? await ctx.db.get("ttClientDependents", id) : null;
    if (!d || d.payerId !== r.userId || d.payerStatus !== "accepted") throw fail(404, "Not found", "NOT_FOUND");
    await ctx.db.patch("ttClientDependents", d._id, { payerStatus: "stopped", autoUpTo: undefined, autoBy: undefined });
    await tells(ctx, d.sponsorId, `${r.user.name} stopped paying for "${d.name}"`, "The QR won't work until you choose who pays (Family).");
    return { ok: true };
  }),
  "GET /payfor/public/:token": read("public", async (ctx, r) => {
    const { d, s } = await byToken(ctx, r.params.token);
    return {
      name: d.name, relation: d.relation, from: s.name, status: d.payerStatus ?? "self", payerPhone: maskPhone(d.payerPhone ?? ""), maxPerTxn: d.maxPerTxn, dailyLimit: d.dailyLimit, monthlyLimit: d.monthlyLimit ?? null, expiresOn: d.expiresOn ?? null, approveMode: d.approveMode ?? "prompt", secureMode: d.secureMode ?? "none",
    };
  }),
  "POST /payfor/public/:token": write("public", async (ctx, r) => {
    const { accept, name } = r.body(z.object({ accept: z.boolean(), name: z.string().trim().min(2).max(80).optional() }));
    const { d, s } = await byToken(ctx, r.params.token);
    if (d.payerStatus !== "pending" || !d.payerPhone) throw fail(400, `Already ${d.payerStatus}`, "ANSWERED");
    if (!accept) {
      await ctx.db.patch("ttClientDependents", d._id, { payerStatus: "declined" });
      await tells(ctx, s._id, `The payer declined to pay for "${d.name}"`, "Choose another payer in Family.");
      return { ok: true, status: "declined" };
    }
    const u = await ensureCustomer(ctx, d.payerPhone, name);
    await ctx.db.patch("ttClientDependents", d._id, { payerStatus: "accepted", payerId: u._id });
    await ctx.db.insert("ttAudit", { userId: u._id, action: "payfor.accept", entity: "dependent", entityId: d._id });
    await tells(ctx, s._id, `${name ?? "The payer"} accepted`, `The "${d.name}" QR now works. Prompts go to them.`);
    return { ok: true, status: "accepted" };
  }),

  // ---------------- ask a friend for money ----------------
  "GET /me/requests": read("user", async (ctx, r) => ({
    items: (await ctx.db.query("ttClientRequests").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(50)).map((q) => ({ code: q.code, payer_phone: q.payerPhone, amount: kes(q.cents), note: q.note ?? null, status: q.status === "prompted" ? "open" : q.status, created_at: iso(q), paid_at: q.paidAt ?? null })),
  })),
  "POST /me/requests": write("user", async (ctx, r) => {
    const b = r.body(z.object({ phone: z.string(), amount: z.number().min(10).max(70000), note: z.string().max(80).optional() }));
    if (!r.user.waasAccount || r.user.waasStatus !== "active") throw fail(400, "Open your free Jamii Wallet first (Home → Wallet) — the money goes straight into it", "NEED_WALLET");
    const phone = phoneOf(b.phone);
    if (phone === r.user.phone) throw fail(400, "That is your own number", "VALIDATION");
    const recent = (await ctx.db.query("ttClientRequests").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(30)).filter((q) => q._creationTime > Date.now() - 864e5);
    if (recent.length >= 20 || recent.filter((q) => q.payerPhone === phone).length >= 3) throw fail(429, "Too many requests today. Try again tomorrow.", "THROTTLED");
    const code = "Q" + randomCode(8);
    await ctx.db.insert("ttClientRequests", { code, userId: r.userId, payerPhone: phone, cents: Math.round(b.amount * 100), note: b.note, status: "open" });
    const url = `${r.appUrl}/p/ask/${code}`;
    const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();
    if (u) await ctx.db.insert("ttNotices", { userId: u._id, title: `${r.user.name} is asking you for ${K(b.amount)}`, body: b.note, link: `/p/ask/${code}` });
    await queueWhatsApp(ctx, phone, `${r.user.name} is asking you for ${K(b.amount)}${b.note ? ` (${b.note})` : ""} on Jamii. Pay or ignore: ${url}`);
    return created({ code, url });
  }),
  "GET /p2/ask/:code": read("public", async (ctx, r) => { const { q, u } = await request(ctx, r.params.code); return { from: u.name, amount: kes(q.cents), note: q.note ?? null, status: q.status === "prompted" ? "open" : q.status, payer: maskPhone(q.payerPhone) }; }),

  // ---------------- budgets ----------------
  "GET /me/budgets": read("user", async (ctx, r) => {
    const rows = await ctx.db.query("ttClientBudgets").withIndex("by_userId_and_category", (q) => q.eq("userId", r.userId)).take(50);
    if (!rows.length) return { items: [] };
    const spent = new Map<string, number>();
    for (const p of await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", r.userId).gte("day", `${nairobiDay().slice(0, 7)}-01`)).take(2000)) {
      if (p.status !== "SUCCESS" || p.isTraining) continue;
      const c = (await ctx.db.get("ttMerchants", p.merchantId))?.category ?? "other";
      spent.set(c, (spent.get(c) ?? 0) + p.amountCents);
    }
    return { items: rows.map((b) => ({ category: b.category, monthly_limit: kes(b.cents), spent: kes(spent.get(b.category)) })) };
  }),
  "POST /me/budgets": write("user", async (ctx, r) => {
    const b = r.body(z.object({ category: z.string().trim().min(2).max(30), monthlyLimit: z.number().min(0).max(1000000) }));
    const old = await ctx.db.query("ttClientBudgets").withIndex("by_userId_and_category", (q) => q.eq("userId", r.userId).eq("category", b.category)).first();
    const cents = Math.round(b.monthlyLimit * 100);
    if (old) await (cents ? ctx.db.patch("ttClientBudgets", old._id, { cents }) : ctx.db.delete("ttClientBudgets", old._id));
    else if (cents) await ctx.db.insert("ttClientBudgets", { userId: r.userId, category: b.category, cents });
    return { ok: true };
  }),
  "GET /me/split/:group": read("user", async (ctx, r) => {
    const rows = await ctx.db.query("ttPayments").withIndex("by_refKind_and_refId", (q) => q.eq("refKind", "wallet:split").eq("refId", r.params.group)).take(20);
    if (!rows.some((p) => p.initiatedBy === r.userId || p.clientId === r.userId)) throw fail(404, "Not found", "NOT_FOUND");
    return { prompts: rows.map((p) => ({ phone: maskPhone(p.phone), amount: kes(p.amountCents), status: p.status })), paid: rows.filter((p) => p.status === "SUCCESS").length };
  }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });

/** Split one amount between phones. The first pays any odd cents, so the parts add up exactly. */
export const startSplit = internalMutation({
  args: { userId: v.id("ttUsers"), till: v.string(), cents: v.number(), phones: v.array(v.string()), note: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const m = await ctx.db.query("ttMerchants").withIndex("by_tillCode", (q) => q.eq("tillCode", a.till.toUpperCase())).first();
    if (m?.status !== "active") throw fail(404, "Business not found", "NOT_FOUND");
    const c = await systemCollection(ctx, m, "till", "Till");
    const group = "SPL" + randomCode(10);
    const part = Math.floor(a.cents / a.phones.length);
    const charges = [];
    for (const [i, phone] of a.phones.entries()) {
      const u = await ensureCustomer(ctx, phone);
      const today = await ctx.db.query("ttPayments").withIndex("by_clientId_and_day", (q) => q.eq("clientId", u._id).eq("day", nairobiDay())).order("desc").take(50);
      if (today.filter((p) => ["till", "link", "presale", "split"].includes(p.source) && p._creationTime > Date.now() - 600_000).length >= 5) throw fail(429, `Too many payment requests to ${maskPhone(phone)}. Try again in a few minutes.`, "THROTTLED");
      const amountCents = i === 0 ? a.cents - part * (a.phones.length - 1) : part;
      charges.push({ phone: maskPhone(phone), charge: { collectionId: c._id, clientId: u._id, amountCents, source: "split", refKind: "wallet:split", refId: group, initiatedBy: a.userId, lines: [{ label: a.note || "Shared bill", amount: kes(amountCents), qty: 1 }] } });
    }
    return { group, merchant: m.name, charges };
  },
});
/** Reserve a money request for one prompt at a time. */
export const takeRequest = internalMutation({
  args: { code: v.string(), decline: v.boolean() },
  handler: async (ctx, a) => {
    const { q, u } = await request(ctx, a.code);
    const waiting = q.status === "prompted" && (q.promptedAt ?? 0) > Date.now() - 180_000;
    if (!["open", "prompted"].includes(q.status) || q._creationTime < Date.now() - 7 * 864e5) throw fail(400, "This request is closed", "CLOSED");
    if (waiting) throw fail(400, "A prompt is already on the phone. Enter your PIN, or wait 3 minutes.", "PROMPT_WAITING");
    if (a.decline) { await ctx.db.patch("ttClientRequests", q._id, { status: "declined" }); return null; }
    if (!u.waasAccount || u.waasStatus !== "active") throw fail(400, "This request cannot be paid right now", "NO_WALLET");
    await ctx.db.patch("ttClientRequests", q._id, { status: "prompted", promptedAt: Date.now() });
    return { id: q._id, account: u.waasAccount, phone: q.payerPhone, amountKes: kes(q.cents), code: q.code };
  },
});
export const releaseRequest = internalMutation({ args: { id: v.id("ttClientRequests") }, handler: async (ctx, a) => { await ctx.db.patch("ttClientRequests", a.id, { status: "open" }); return null; } });