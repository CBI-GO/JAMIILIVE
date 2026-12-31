/** Opening a business, its profile, staff, wallet, payment links, repeat payments and reviews. */
import { move, newNumber } from "../core/ledger";
import { moneyOut, saveMoney } from "../core/money";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, jsonOr, kes, maskPhone, nairobiDay } from "../kit";
import { inMs, nowIso, randomCode } from "../lib";
import { joinBusiness } from "../accounts";
import { ensureCustomer } from "../core/customers";
import { tellPhone } from "../core/reawap";
import { seedPreset } from "../bills/engine";
import { needProfile, needRoom } from "./accounts";
import { categoryByKey, kindFor } from "./catalog";
import { DAY, missingPapers, papersFor, remindNow } from "./papers";
import { z } from "zod";
import { askArgs, read, runRead, runWrite, write } from "../core/area";
import type { Handlers } from "../core/area";

const iso = (d: { _creationTime: number }) => new Date(d._creationTime).toISOString();
const M = { merchantId: v.id("ttMerchants") };
const ADMIN = { adminId: v.id("ttUsers") };

async function audit(ctx: MutationCtx, userId: Id<"ttUsers">, action: string, entity: string, entityId: string, meta?: Record<string, unknown>) {
  await ctx.db.insert("ttAudit", { userId, action, entity, entityId, meta: meta ? JSON.stringify(meta) : undefined });
}
async function notify(ctx: MutationCtx, userId: Id<"ttUsers">, title: string, body: string, link: string) {
  await ctx.db.insert("ttNotices", { userId, title, body, link });
  const u = await ctx.db.get("ttUsers", userId);
  if (u) await tellPhone(ctx, u.phone, `Jamii: ${title}. ${body}`);
}
async function biz(ctx: QueryCtx, id: string) {
  const mid = ctx.db.normalizeId("ttMerchants", id);
  const m = mid ? await ctx.db.get("ttMerchants", mid) : null;
  if (!m) throw fail(404, "Business not found", "NOT_FOUND");
  return m;
}

export const view = (m: Doc<"ttMerchants">, role: string) => ({
  id: m._id, businessName: m.name, category: m.category ?? null, location: m.location ?? null, county: m.county ?? null, bizCategory: m.bizCategory ?? null, bizSub: m.bizSub ?? null, kraPin: m.kraPin ?? null, settlementMode: m.settlementMode,
  olefiMerchantCode: null, hasDirectCredentials: false, payoutChannel: m.payoutChannel ?? "63902", payoutAccount: m.payoutAccount ?? null, feePercent: m.feePercent,
  status: m.status, role, kind: m.kind, viewOnly: role === "viewer", country: m.country, currency: m.currency, tillCode: m.tillCode ?? null,
  orgType: m.kind === "county" ? "county" : "business", verified: m.verified, kycStatus: m.kycStatus, waasAccount: m.waasAccount ?? null, slug: m.slug ?? null,
  branding: jsonOr<Record<string, unknown>>(m.branding, {}), createdAt: iso(m),
});

// ---------------- create a business (Jamii admins only: the form, or approving an application) ----------------
type NewBusiness = {
  kind?: string; bizCategory?: string; bizSub?: string; setupAnswers?: Record<string, boolean>; businessName: string; category?: string; location?: string; ownerName: string; ownerPhone: string;
  ownerEmail?: string; kraPin?: string; registrationNumber?: string; slug?: string; color?: string; groupId?: string; county?: string; owner?: Doc<"ttUsers">; kycExtra?: Record<string, unknown>;
};
async function createBusiness(ctx: MutationCtx, adminId: Id<"ttUsers">, b: NewBusiness): Promise<Id<"ttMerchants">> {
  let { kind, bizSub } = b;
  if (b.bizCategory) {
    const c = categoryByKey(b.bizCategory);
    if (c.key !== b.bizCategory) throw fail(400, "Unknown type of business", "VALIDATION");
    if (bizSub && !c.subs.some((s) => s.key === bizSub)) throw fail(400, "Unknown sub-category", "VALIDATION");
    bizSub ??= c.subs[0].key;
    kind = kindFor(c.key, bizSub);
  }
  if (!kind) throw fail(400, "Pick the type of business", "VALIDATION");
  if (b.slug && (await ctx.db.query("ttMerchants").withIndex("by_slug", (q) => q.eq("slug", b.slug)).first())) throw fail(400, "That web name is taken", "SLUG_TAKEN");
  const owner = b.owner ?? (await ensureCustomer(ctx, b.ownerPhone, b.ownerName));
  const id = await ctx.db.insert("ttMerchants", {
    ownerId: owner._id, name: b.businessName, kind, category: b.category ?? kind, status: "pending", country: "KE", currency: "KES", slug: b.slug, tillCode: "M" + randomCode(9),
    settlementMode: "WAAS", kycStatus: "none", feePercent: 0, location: b.location, county: b.county, verified: false, kraPin: b.kraPin, bizCategory: b.bizCategory, bizSub,
    setupAnswers: b.setupAnswers ? JSON.stringify(b.setupAnswers) : undefined, branding: b.color ? JSON.stringify({ color: b.color }) : undefined, phone: b.ownerPhone, email: b.ownerEmail,
    groupId: (b.groupId && ctx.db.normalizeId("ttBusinessGroups", b.groupId)) || undefined, createdByAdmin: adminId, kyc: JSON.stringify({ registrationNumber: b.registrationNumber ?? null, ...b.kycExtra }),
  });
  await joinBusiness(ctx, id, owner._id, "owner", "owner");
  const made = await ctx.db.get("ttMerchants", id);
  if (made && ["restaurant", "hotel", "hospital", "pharmacy", "salon", "garage"].includes(kind)) await seedPreset(ctx, made);
  if (b.ownerEmail)
    await ctx.db.insert("ttBusinessInvites", { merchantId: id, email: b.ownerEmail.toLowerCase(), phone: b.ownerPhone, role: "owner", staffRole: "owner", invitedBy: adminId });
  await audit(ctx, adminId, "admin.business_create", "merchant", id, { kind, name: b.businessName });
  return id;
}

export const adminCreate = internalMutation({
  args: {
    ...ADMIN, kind: v.optional(v.string()), bizCategory: v.optional(v.string()), bizSub: v.optional(v.string()), setupAnswers: v.optional(v.record(v.string(), v.boolean())),
    businessName: v.string(), category: v.optional(v.string()), location: v.optional(v.string()), ownerName: v.string(), ownerPhone: v.string(), ownerEmail: v.optional(v.string()),
    kraPin: v.optional(v.string()), registrationNumber: v.optional(v.string()), slug: v.optional(v.string()), color: v.optional(v.string()), groupId: v.optional(v.string()),
  },
  handler: async (ctx, { adminId, ...b }) => {
    const m = await biz(ctx, await createBusiness(ctx, adminId, b));
    return { ...view(m, "viewer"), business_name: m.name };
  },
});

async function daySums(ctx: QueryCtx, merchantId: Id<"ttMerchants">, fromDay: string) {
  const rows = await ctx.db.query("ttPayments").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", merchantId).gte("day", fromDay)).take(8000);
  return rows.filter((p) => p.status === "SUCCESS" && !p.isTraining && p.refundStatus !== "refunded");
}
const sumOf = (rows: Doc<"ttPayments">[]) => kes(rows.reduce((t, p) => t + (p.paidCents ?? p.amountCents), 0));
/** All-time totals from the running totals on each collection. */
async function totals(ctx: QueryCtx, merchantId: Id<"ttMerchants">) {
  const cs = (await ctx.db.query("ttCollections").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", merchantId)).take(3000)).filter((c) => !c.isTraining);
  const month = nairobiDay().slice(0, 7);
  return { month: cs.reduce((t, c) => t + (c.month === month ? c.monthCents ?? 0 : 0), 0), cents: cs.reduce((t, c) => t + (c.paidCents ?? 0), 0), count: cs.reduce((t, c) => t + (c.paidCount ?? 0), 0), open: cs.filter((c) => c.status === "open").length };
}

export const adminList = internalQuery({
  args: { kind: v.optional(v.string()), q: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const want = a.q?.toLowerCase();
    const rows = a.kind ? await ctx.db.query("ttMerchants").withIndex("by_kind", (q) => q.eq("kind", a.kind ?? "")).order("desc").take(2000) : await ctx.db.query("ttMerchants").order("desc").take(2000);
    const items = [];
    for (const m of rows.filter((x) => !want || x.name.toLowerCase().includes(want)).slice(0, 200)) {
      const o = await ctx.db.get("ttUsers", m.ownerId);
      const inv = await ctx.db.query("ttBusinessInvites").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(20);
      items.push({
        id: m._id, business_name: m.name, kind: m.kind, org_type: m.kind === "county" ? "county" : "business", status: m.status, kyc_status: m.kycStatus, waas_account: m.waasAccount ?? null,
        settlement_mode: m.settlementMode, slug: m.slug ?? null, verified: m.verified, till_code: m.tillCode ?? null, created_at: iso(m), owner_name: o?.name ?? null, owner_phone: o?.phone ?? null,
        group_name: m.groupId ? (await ctx.db.get("ttBusinessGroups", m.groupId))?.name ?? null : null, month_sales: kes((await totals(ctx, m._id)).month), logins: inv.map((i) => i.email).join(", ") || null,
      });
    }
    return { items, groups: (await ctx.db.query("ttBusinessGroups").take(200)).map((g) => ({ id: g._id, name: g.name })) };
  },
});

/** Numbers for the admin home. People and payments are counted up to 5,000 of the newest. */
export const adminOverview = internalQuery({
  args: {},
  handler: async (ctx) => {
    const users = (await ctx.db.query("ttUsers").order("desc").take(5000)).filter((u) => !u.isDemo);
    const count = async (status: string) => (await ctx.db.query("ttMerchants").withIndex("by_status", (q) => q.eq("status", status)).take(5000)).filter((m) => m.kind !== "temporary" && !m.isDemo).length; // real ones only
    const cs = (await ctx.db.query("ttCollections").take(8000)).filter((c) => !c.isTraining);
    const last = await ctx.db.query("ttPayments").order("desc").take(5000);
    const complaints = (await ctx.db.query("ttBusinessFeedback").order("desc").take(5000)).filter((f) => f.kind === "complaint" && f.status === "open").length;
    const waiting = (await ctx.db.query("ttBusinessApplications").withIndex("by_status", (q) => q.eq("status", "submitted")).take(1000)).length;
    return {
      clients: users.filter((u) => u.roles.includes("client")).length, merchants: await count("active"), merchants_pending: await count("pending"), agents: (await ctx.db.query("ttAdminAgents").withIndex("by_status", (q) => q.eq("status", "active")).take(2000)).length, agents_pending: (await ctx.db.query("ttAdminAgents").withIndex("by_status", (q) => q.eq("status", "pending")).take(1000)).length,
      volume: kes(cs.reduce((t, c) => t + (c.paidCents ?? 0), 0)), paid_count: cs.reduce((t, c) => t + (c.paidCount ?? 0), 0),
      failed_count: last.filter((p) => ["FAILED", "TIMEOUT"].includes(p.status) && !p.isTraining).length, open_alerts: (await ctx.db.query("ttAdminRisk").withIndex("by_open", (q) => q.eq("open", true)).take(500)).length, open_complaints: complaints, onboarding_new: waiting, recon_open: (await ctx.db.query("ttAdminReconItems").withIndex("by_open", (q) => q.eq("open", true)).take(500)).length,
    };
  },
});
export const adminMerchants = internalQuery({
  args: {},
  handler: async (ctx) => {
    const out = [];
    for (const m of (await ctx.db.query("ttMerchants").order("desc").take(500)).filter((x) => x.kind !== "temporary").slice(0, 200)) {
      const o = await ctx.db.get("ttUsers", m.ownerId);
      out.push({
        id: m._id, business_name: m.name, status: m.status, owner_name: o?.name ?? null, owner_phone: o?.phone ?? null, category: m.category ?? null, location: m.location ?? null, kra_pin: m.kraPin ?? null,
        settlement_mode: m.settlementMode, payout_account: m.payoutAccount ?? null, fee_percent: m.feePercent, org_type: m.kind === "county" ? "county" : "business", created_at: iso(m),
      });
    }
    return out;
  },
});

export const adminGet = internalQuery({
  args: { id: v.string() },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.id);
    const o = await ctx.db.get("ttUsers", m.ownerId);
    const invites = await ctx.db.query("ttBusinessInvites").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(100);
    const staff = [];
    for (const mm of await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", m._id)).take(200)) {
      const u = await ctx.db.get("ttUsers", mm.userId);
      staff.push({ name: u?.name ?? null, phone: u?.phone ?? null, email: u?.email ?? null, role: mm.role, erp_role: mm.staffRole ?? null });
    }
    const today = nairobiDay();
    const month = await daySums(ctx, m._id, `${today.slice(0, 7)}-01`);
    return {
      merchant: {
        ...view(m, "viewer"), business_name: m.name, kyc_status: m.kycStatus, waas_account: m.waasAccount ?? null, waas_request_id: m.waasRequestId ?? null, settlement_mode: m.settlementMode,
        till_code: m.tillCode ?? null, kra_pin: m.kraPin ?? null, org_type: m.kind === "county" ? "county" : "business", group_id: m.groupId ?? null, biz_category: m.bizCategory ?? null,
        kyc: jsonOr<Record<string, unknown>>(m.kyc, {}), created_at: iso(m), owner_name: o?.name ?? null, owner_phone: o?.phone ?? null,
      },
      invites: invites.map((i) => ({ id: i._id, email: i.email, phone: i.phone, role: i.role, erp_role: i.staffRole ?? null, accepted_at: i.acceptedAt ?? null })),
      staff, sales: { today: sumOf(month.filter((p) => p.day === today)), month: sumOf(month), payments: (await totals(ctx, m._id)).count },
    };
  },
});

export const adminUpdate = internalMutation({
  args: {
    ...ADMIN, id: v.string(), status: v.optional(v.string()), slug: v.optional(v.union(v.string(), v.null())), groupId: v.optional(v.union(v.string(), v.null())),
    businessName: v.optional(v.string()), kraPin: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.id);
    if (a.status === "active" && !m.waasAccount) throw fail(400, "Open the business’s Jamii Wallet first (KYC) — it can’t collect money without one", "NO_WALLET");
    if (a.slug && a.slug !== m.slug && (await ctx.db.query("ttMerchants").withIndex("by_slug", (q) => q.eq("slug", a.slug ?? undefined)).first())) throw fail(400, "That web name is taken", "SLUG_TAKEN");
    await ctx.db.patch("ttMerchants", m._id, {
      status: a.status ?? m.status, name: a.businessName ?? m.name, kraPin: a.kraPin ?? m.kraPin, slug: a.slug === undefined ? m.slug : (a.slug ?? undefined),
      groupId: a.groupId === undefined ? m.groupId : ((a.groupId && ctx.db.normalizeId("ttBusinessGroups", a.groupId)) || undefined),
    });
    await audit(ctx, a.adminId, "admin.business_update", "merchant", m._id, { status: a.status, slug: a.slug });
    return { ok: true };
  },
});
/** Wallet steps done by an admin: sign-up, Olefi code, documents. */
export const walletInfo = internalQuery({
  args: { id: v.string() },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.id);
    return { id: m._id, name: m.name, requestId: m.waasRequestId ?? null, account: m.waasAccount ?? null, kyc: m.kycStatus };
  },
});
export const openWallet = internalMutation({
  args: { ...ADMIN, ...M, kraPin: v.string(), kyc: v.string() },
  handler: async (ctx, a): Promise<string> => {
    const m = await biz(ctx, a.merchantId), account = m.waasAccount ?? (await newNumber(ctx, "7"));
    await ctx.db.patch("ttMerchants", m._id, { waasAccount: account, kraPin: a.kraPin, kycStatus: ["approved", "kyc_submitted"].includes(m.kycStatus) ? m.kycStatus : "details_saved", kyc: JSON.stringify({ ...jsonOr<object>(m.kyc, {}), ...jsonOr<object>(a.kyc, {}) }) });
    await audit(ctx, a.adminId, "admin.wallet_open", "merchant", m._id);
    return account;
  },
});
export const walletStep = internalMutation({
  args: { ...ADMIN, ...M, kycStatus: v.string(), requestId: v.optional(v.string()), account: v.optional(v.string()), kraPin: v.optional(v.string()), kyc: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.merchantId);
    await ctx.db.patch("ttMerchants", m._id, {
      kycStatus: a.kycStatus, waasRequestId: a.requestId ?? m.waasRequestId, waasAccount: a.account ?? m.waasAccount, kraPin: a.kraPin ?? m.kraPin,
      kyc: a.kyc ? JSON.stringify({ ...jsonOr<object>(m.kyc, {}), ...jsonOr<object>(a.kyc, {}) }) : m.kyc,
    });
    await audit(ctx, a.adminId, `admin.waas_${a.kycStatus}`, "merchant", m._id);
    return null;
  },
});
export const invite = internalMutation({
  args: { ...ADMIN, id: v.string(), email: v.string(), phone: v.string(), role: v.string(), staffRole: v.string(), appUrl: v.string() },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.id);
    const email = a.email.toLowerCase();
    const old = (await ctx.db.query("ttBusinessInvites").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(200)).find((i) => i.email === email);
    const row = { phone: a.phone, role: a.role, staffRole: a.staffRole, acceptedAt: undefined };
    if (old) await ctx.db.patch("ttBusinessInvites", old._id, row);
    else await ctx.db.insert("ttBusinessInvites", { merchantId: m._id, email, invitedBy: a.adminId, ...row });
    await tellPhone(ctx, a.phone, `Jamii: you can now sign in to ${m.name} with ${email}. Open ${a.appUrl}/login`);
    await audit(ctx, a.adminId, "admin.invite", "merchant", m._id, { email, role: a.role });
    return { ok: true };
  },
});
export const removeInvite = internalMutation({
  args: { ...ADMIN, id: v.string(), inviteId: v.string() },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.id);
    const iid = ctx.db.normalizeId("ttBusinessInvites", a.inviteId);
    const i = iid ? await ctx.db.get("ttBusinessInvites", iid) : null;
    if (i?.merchantId === m._id) {
      const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", i.phone)).first();
      const mm = u && (await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", m._id).eq("userId", u._id)).first());
      if (mm && mm.role !== "owner") await ctx.db.delete("ttMerchantMembers", mm._id);
      await ctx.db.delete("ttBusinessInvites", i._id);
      await audit(ctx, a.adminId, "admin.invite_remove", "merchant", m._id, { email: i.email });
    }
    return { ok: true };
  },
});
export const addGroup = internalMutation({
  args: { name: v.string(), ownerPhone: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const o = a.ownerPhone ? await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", a.ownerPhone ?? "")).first() : null;
    const id = await ctx.db.insert("ttBusinessGroups", { name: a.name, ownerId: o?._id });
    return { group: { id, name: a.name, owner_user_id: o?._id ?? null } };
  },
});

// ---------------- applications ----------------
type AppData = { step?: number } & Partial<Record<"type" | "businessName" | "kind" | "bizCategory" | "bizSub" | "location" | "kraPin" | "registrationNumber" | "email" | "businessPhone" | "ownerIdNumber" | "description" | "county" | "permitNumber" | "permitUntil" | "licenceNumber" | "licenceUntil" | "licence2Number" | "licence2Until", string>> & { setupAnswers?: Record<string, boolean> };
const docsOf = (ctx: QueryCtx, id: Id<"ttBusinessApplications">) => ctx.db.query("ttBusinessAppDocs").withIndex("by_applicationId_and_key", (q) => q.eq("applicationId", id)).take(10);
async function appOut(ctx: QueryCtx, x: Doc<"ttBusinessApplications"> | null) {
  if (!x) return null;
  return {
    id: x._id, status: x.status, data: jsonOr<AppData>(x.data, {}), docs: Object.fromEntries((await docsOf(ctx, x._id)).map((d) => [d.key, true])), submittedAt: x.submittedAt ?? null,
    reviewNote: x.reviewNote ?? null, merchantId: x.merchantId ?? null, updatedAt: x.updatedAt,
  };
}
const latest = (ctx: QueryCtx, userId: Id<"ttUsers">) => ctx.db.query("ttBusinessApplications").withIndex("by_userId", (q) => q.eq("userId", userId)).order("desc").first();

async function mine(ctx: QueryCtx, userId: Id<"ttUsers">, id: string) {
  const aid = ctx.db.normalizeId("ttBusinessApplications", id), x = aid ? await ctx.db.get("ttBusinessApplications", aid) : null;
  if (!x || x.userId !== userId) throw fail(404, "Not found", "NOT_FOUND");
  return x;
}
export const myApplication = internalQuery({
  args: { userId: v.id("ttUsers"), id: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    return { application: await appOut(ctx, a.id ? await mine(ctx, a.userId, a.id) : await latest(ctx, a.userId)), accountType: u?.accountType ?? null, verified: !!u?.phoneVerifiedAt };
  },
});

async function openApp(ctx: MutationCtx, userId: Id<"ttUsers">, id?: string) {
  let x = id ? await mine(ctx, userId, id) : await latest(ctx, userId);
  if (x?.status === "submitted") throw fail(400, "Your application is with Jamii for checking. You will be told when it is verified.", "ALREADY_SUBMITTED");
  if (id && x?.status !== "draft") throw fail(400, "This one is closed. Start a new one.", "BAD_STATUS");
  if (x?.status !== "draft") x = await ctx.db.get("ttBusinessApplications", await ctx.db.insert("ttBusinessApplications", { userId, status: "draft", data: "{}", updatedAt: nowIso() }));
  if (!x) throw fail(500, "Could not save", "SERVER_ERROR");
  return x;
}

export const saveApplication = internalMutation({
  args: { userId: v.id("ttUsers"), id: v.optional(v.string()), data: v.optional(v.string()), doc: v.optional(v.object({ key: v.string(), dataUrl: v.string() })) },
  handler: async (ctx, a) => {
    const x = await openApp(ctx, a.userId, a.id);
    if (a.data) await ctx.db.patch("ttBusinessApplications", x._id, { data: JSON.stringify({ ...jsonOr<object>(x.data, {}), ...jsonOr<object>(a.data, {}) }) });
    const doc = a.doc;
    if (doc) {
      const old = await ctx.db.query("ttBusinessAppDocs").withIndex("by_applicationId_and_key", (q) => q.eq("applicationId", x._id).eq("key", doc.key)).first();
      if (old) await ctx.db.delete("ttBusinessAppDocs", old._id);
      if (doc.dataUrl) await ctx.db.insert("ttBusinessAppDocs", { applicationId: x._id, ...doc });
    }
    await ctx.db.patch("ttBusinessApplications", x._id, { updatedAt: nowIso() });
    await ctx.db.patch("ttUsers", a.userId, { accountType: "business" });
    return { application: await appOut(ctx, await ctx.db.get("ttBusinessApplications", x._id)) };
  },
});

async function emailTaken(ctx: QueryCtx, email: string, userId: Id<"ttUsers">) {
  const u = await ctx.db.query("ttUsers").withIndex("by_email", (q) => q.eq("email", email.toLowerCase())).first();
  return !!u && u._id !== userId;
}

/** The business opens as soon as the form is sent. It can prepare everything and pay others; it sells only after Jamii says yes. */
export const submitApplication = internalMutation({
  args: { userId: v.id("ttUsers"), id: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const x = await openApp(ctx, a.userId, a.id);
    const d = jsonOr<AppData>(x.data, {});
    const docs = await docsOf(ctx, x._id);
    const missing = [
      (d.businessName ?? "").length < 2 && "business name", !d.kind && !d.bizCategory && "type of business", d.bizCategory && !d.bizSub && "which kind of business", !d.county && "county", !d.location && "location",
      !d.ownerIdNumber && "your ID number", !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(d.email ?? "") && "business email (Gmail)", !docs.some((y) => y.key === "id_front") && "photo of your ID (front)",
    ].filter(Boolean);
    if (missing.length) throw fail(400, "Please add: " + missing.join(", "), "APPLICATION_INCOMPLETE");
    const email = (d.email ?? "").toLowerCase();
    if (await emailTaken(ctx, email, a.userId)) throw fail(400, "That business email is already used by another Jamii account. Use another one.", "EMAIL_TAKEN");
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u?.phoneVerifiedAt) throw fail(400, "Confirm your phone number first.", "PHONE_NOT_VERIFIED");
    if (!x.merchantId) await needProfile(ctx, u);
    let merchantId = x.merchantId;
    if (!merchantId) {
      await needRoom(ctx, u._id);
      merchantId = await createBusiness(ctx, u._id, {
        kind: d.kind ?? "business", bizCategory: d.bizCategory, bizSub: d.bizSub, setupAnswers: d.setupAnswers, businessName: d.businessName ?? "Business", location: d.location, county: d.county, owner: u, ownerName: u.verifiedName ?? u.name,
        ownerPhone: u.phone, kraPin: d.kraPin, registrationNumber: d.registrationNumber, kycExtra: { ownerIdLast4: d.ownerIdNumber?.slice(-4) ?? null, businessPhone: d.businessPhone ?? null, applicationId: x._id },
      });
      await ctx.db.patch("ttMerchants", merchantId, { waasAccount: await newNumber(ctx, "7"), kycStatus: "details_saved", email });
    } else await ctx.db.patch("ttMerchants", merchantId, { name: d.businessName, location: d.location, county: d.county, kraPin: d.kraPin, email });
    for (const p of papersFor(d.bizCategory, d.bizSub)) if (docs.some((y) => y.key === p.key)) await paper(ctx, merchantId, x._id, p.key, d);
    await ctx.db.patch("ttUsers", u._id, { accountType: "business" });
    await ctx.db.patch("ttBusinessApplications", x._id, { status: "submitted", merchantId, submittedAt: nowIso(), reviewNote: undefined, updatedAt: nowIso() });
    await audit(ctx, a.userId, "business.apply", "business_application", x._id, { name: d.businessName });
    for (const ad of (await ctx.db.query("ttUsers").take(2000)).filter((y) => y.roles.includes("admin"))) await ctx.db.insert("ttNotices", { userId: ad._id, title: `Business to check: ${d.businessName}`, body: d.county, link: `/admin/applications/${x._id}` });
    return { application: await appOut(ctx, await ctx.db.get("ttBusinessApplications", x._id)) };
  },
});
/** Save (or save again) one paper. A new photo or date always waits for a check. */
async function paper(ctx: MutationCtx, merchantId: Id<"ttMerchants">, applicationId: Id<"ttBusinessApplications">, key: string, d: AppData, status = "check") {
  const old = await ctx.db.query("ttBusinessPapers").withIndex("by_merchantId_and_key", (q) => q.eq("merchantId", merchantId).eq("key", key)).first();
  const f = { number: key === "permit" ? d.permitNumber : key === "licence" ? d.licenceNumber : key === "licence2" ? d.licence2Number : key === "registration" ? d.registrationNumber : undefined, expiresOn: (key === "permit" ? d.permitUntil : key === "licence" ? d.licenceUntil : key === "licence2" ? d.licence2Until : undefined) || undefined, status, note: undefined, toldOn: undefined };
  if (old) await ctx.db.patch("ttBusinessPapers", old._id, f); else await ctx.db.insert("ttBusinessPapers", { merchantId, applicationId, key, ...f });
}

async function application(ctx: QueryCtx, id: string) {
  const aid = ctx.db.normalizeId("ttBusinessApplications", id);
  const x = aid ? await ctx.db.get("ttBusinessApplications", aid) : null;
  const u = x ? await ctx.db.get("ttUsers", x.userId) : null;
  if (!x || !u) throw fail(404, "Application not found", "NOT_FOUND");
  return { x, u };
}
const appRow = (x: Doc<"ttBusinessApplications">, u: Doc<"ttUsers"> | null) => ({
  id: x._id, status: x.status, data: jsonOr<AppData>(x.data, {}), submitted_at: x.submittedAt ?? null, updated_at: x.updatedAt, review_note: x.reviewNote ?? null, merchant_id: x.merchantId ?? null,
  name: u?.name ?? null, verified_name: u?.verifiedName ?? null, phone: u?.phone ?? null, verified: !!u?.phoneVerifiedAt,
});
export const applications = internalQuery({
  args: { status: v.string() },
  handler: async (ctx, a) => {
    const rows = a.status === "all" ? await ctx.db.query("ttBusinessApplications").order("desc").take(200) : await ctx.db.query("ttBusinessApplications").withIndex("by_status", (q) => q.eq("status", a.status)).order("desc").take(200);
    const items = [];
    for (const x of rows) items.push(appRow(x, await ctx.db.get("ttUsers", x.userId)));
    return { items };
  },
});
/** Document photos are sensitive, so each look is recorded. */
export const readApplication = internalMutation({
  args: { ...ADMIN, id: v.string() },
  handler: async (ctx, a) => {
    const { x, u } = await application(ctx, a.id);
    await audit(ctx, a.adminId, "admin.application_view", "business_application", x._id);
    return { application: { ...appRow(x, u), docs: Object.fromEntries((await docsOf(ctx, x._id)).map((d) => [d.key, d.dataUrl])) } };
  },
});
export const approveApplication = internalMutation({
  args: { ...ADMIN, id: v.string(), anyway: v.optional(v.boolean()) },
  handler: async (ctx, a) => {
    const { x, u } = await application(ctx, a.id);
    if (x.status !== "submitted") throw fail(400, "Only submitted applications can be approved", "BAD_STATUS");
    const d = jsonOr<AppData>(x.data, {});
    const email = (d.email ?? "").toLowerCase(), have = (await docsOf(ctx, x._id)).map((y) => y.key), gone = missingPapers(d.bizCategory, d.bizSub, have);
    if (gone.length && !a.anyway) throw fail(400, `Still missing: ${gone.map((p) => p.label).join(", ")}. Send it back, or approve without them.`, "PAPERS_MISSING");
    if (await emailTaken(ctx, email, u._id)) throw fail(400, `${email} is already used by another Jamii account. Send it back and ask for another email.`, "EMAIL_TAKEN");
    const merchantId = x.merchantId ?? (await createBusiness(ctx, a.adminId, {
      kind: d.kind ?? "business", bizCategory: d.bizCategory, bizSub: d.bizSub, setupAnswers: d.setupAnswers, businessName: d.businessName ?? "Business", location: d.location, county: d.county, owner: u, ownerName: u.verifiedName ?? u.name,
      ownerPhone: u.phone, kraPin: d.kraPin, registrationNumber: d.registrationNumber, kycExtra: { ownerIdLast4: d.ownerIdNumber?.slice(-4) ?? null, businessPhone: d.businessPhone ?? null, applicationId: x._id },
    }));
    const m = await biz(ctx, merchantId);
    await ctx.db.patch("ttMerchants", m._id, { status: m.status === "suspended" ? m.status : "active", verified: true, kycStatus: "approved", waasAccount: m.waasAccount ?? (await newNumber(ctx, "7")) });
    for (const key of have) await paper(ctx, m._id, x._id, key, d, "ok");
    // its Jamii Market shop is checked together with the business
    for (const s of await ctx.db.query("ttMarketShops").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(5)) if (s.status === "pending") await ctx.db.patch("ttMarketShops", s._id, { status: "verified", verifiedAt: nowIso() });
    // the business keeps its own email: the person's stays as it is
    await ctx.db.patch("ttMerchants", m._id, { email });
    await ctx.db.patch("ttUsers", u._id, { accountType: "business" });
    await ctx.db.patch("ttBusinessApplications", x._id, { status: "approved", reviewedBy: a.adminId, reviewedAt: nowIso(), merchantId, updatedAt: nowIso() });
    await audit(ctx, a.adminId, "admin.application_approve", "business_application", x._id, { merchantId, without: gone.map((p) => p.key) });
    await notify(ctx, u._id, `${d.businessName} is approved`, "You can now sell and receive money on Jamii.", "/merchant");
    return { ok: true, merchantId, next: "It can now sell and receive money." };
  },
});
export const returnApplication = internalMutation({
  args: { ...ADMIN, id: v.string(), note: v.string(), reject: v.boolean() },
  handler: async (ctx, a) => {
    const { x, u } = await application(ctx, a.id);
    if (x.status !== "submitted") throw fail(400, "Only submitted applications can be sent back", "BAD_STATUS");
    await ctx.db.patch("ttBusinessApplications", x._id, { status: a.reject ? "rejected" : "draft", reviewNote: a.note, reviewedBy: a.adminId, reviewedAt: nowIso(), updatedAt: nowIso() });
    await audit(ctx, a.adminId, a.reject ? "admin.application_reject" : "admin.application_return", "business_application", x._id, { note: a.note });
    await notify(ctx, u._id, a.reject ? "Business application not approved" : "Please update your business application", a.note, `/accounts/setup/${x._id}`);
    return { ok: true };
  },
});

const shopCat: Record<string, string> = { food: "food", beauty: "beauty", auto: "auto", health: "health", education: "education", events: "events", property: "real_estate", agri: "farm", professional: "professional", trades: "services", transport: "services" };
/** The business's own page on Jamii Market. It shows to everybody once the business is checked. */
export async function marketShop(ctx: MutationCtx, m: Doc<"ttMerchants">): Promise<Id<"ttMarketShops">> {
  const old = await ctx.db.query("ttMarketShops").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).first(); if (old) return old._id;
  const same = (await ctx.db.query("ttMarketShops").withIndex("by_ownerId", (q) => q.eq("ownerId", m.ownerId)).take(20)).find((s) => !s.merchantId && s.name.toLowerCase() === m.name.toLowerCase());
  if (same) { await ctx.db.patch("ttMarketShops", same._id, { merchantId: m._id }); return same._id; }
  const good = m.status === "active" && m.verified;
  return ctx.db.insert("ttMarketShops", { ownerId: m.ownerId, merchantId: m._id, name: m.name, category: shopCat[m.bizCategory ?? ""] ?? "shop", phone: m.phone, area: [m.location, m.county].filter(Boolean).join(", ").slice(0, 80) || undefined, status: good ? "verified" : "pending", verifiedAt: good ? nowIso() : undefined, auctioneer: "none", deliveryCents: 15000, followers: 0 });
}

// ---------------- papers after opening: add what is missing, renew what ends ----------------
const paperOut = (p: Doc<"ttBusinessPapers">) => ({ id: p._id, key: p.key, number: p.number ?? null, expires_on: p.expiresOn ?? null, status: p.status, note: p.note ?? null });
const PHOTO = z.string().max(560_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Use a photo");
export const paperHandlers: Handlers = {
  "GET /merchant/papers": read("manage", async (ctx, r) => {
    const have = await ctx.db.query("ttBusinessPapers").withIndex("by_merchantId_and_key", (q) => q.eq("merchantId", r.m._id)).take(20), x = await ctx.db.query("ttBusinessApplications").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).first();
    return { status: r.m.status, county: r.m.county ?? null, category: r.m.bizCategory ?? null, canAdd: !!x && r.role === "owner", review: x?.reviewNote ?? null, papers: papersFor(r.m.bizCategory, r.m.bizSub).map((p) => ({ ...p, has: have.filter((h) => h.key === p.key).map(paperOut)[0] ?? null })) };
  }),
  "PUT /merchant/papers/:key": write("owner", async (ctx, r) => {
    const b = r.body(z.object({ dataUrl: PHOTO, number: z.string().trim().max(60).optional(), expiresOn: z.string().regex(DAY, "Choose the date").optional() })), p = papersFor(r.m.bizCategory, r.m.bizSub).find((y) => y.key === r.params.key);
    if (!p) throw fail(404, "This paper is not needed", "NOT_FOUND");
    if (p.expires && !b.expiresOn) throw fail(400, "Choose the day it ends", "VALIDATION");
    if (b.expiresOn && b.expiresOn < nairobiDay()) throw fail(400, "This paper has already ended", "EXPIRED");
    const x = await ctx.db.query("ttBusinessApplications").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).first(); if (!x) throw fail(400, "Jamii opened this business by hand. Send the paper to Jamii support.", "NO_APPLICATION");
    const old = await ctx.db.query("ttBusinessAppDocs").withIndex("by_applicationId_and_key", (q) => q.eq("applicationId", x._id).eq("key", p.key)).first();
    if (old) await ctx.db.patch("ttBusinessAppDocs", old._id, { dataUrl: b.dataUrl }); else await ctx.db.insert("ttBusinessAppDocs", { applicationId: x._id, key: p.key, dataUrl: b.dataUrl });
    await paper(ctx, r.m._id, x._id, p.key, { [`${p.key}Number`]: b.number, [`${p.key}Until`]: b.expiresOn, ...(p.key === "registration" ? { registrationNumber: b.number } : {}) });
    await audit(ctx, r.userId, "business.paper", "merchant", r.m._id, { key: p.key });
    return { ok: true };
  }),
  "POST /merchant/fund#": write("manage", async (ctx, r) => {
    const { cents, ref } = r.body(z.object({ cents: z.number().int().min(100).max(50_000_000), ref: z.string().max(60) }));
    if (["suspended", "rejected"].includes(r.m.status) || !r.m.waasAccount) throw fail(400, "This business has no open wallet", "NO_WALLET");
    if (r.user.waasStatus !== "active" || !r.user.waasAccount) throw fail(400, "Open your own Jamii Wallet first", "NEED_WALLET");
    if (r.user.frozenAt) throw fail(400, "Your account is frozen", "FROZEN");
    if ((await move(ctx, { ref, from: r.user.waasAccount, to: r.m.waasAccount, cents, kind: "send", note: `Money for ${r.m.name}` })) === "short") throw fail(400, "There is not enough money in your wallet", "LOW_BALANCE");
    await saveMoney(ctx, { ref, dir: "out", kind: "send", title: `Sent to ${r.m.name}`, cents, status: "success", reference: ref, userId: r.userId, payeeName: r.m.name, payeeTo: r.m.waasAccount, wallet: true });
    await saveMoney(ctx, { ref: `${ref}:in`, dir: "in", kind: "received", title: "Added by the owner", cents, status: "success", reference: ref, merchantId: r.m._id, payerName: r.user.verifiedName ?? r.user.name, wallet: true });
    return { ok: true };
  }),
  "POST /merchant/market-shop": write("manage", async (ctx, r) => ({ id: await marketShop(ctx, r.m) })),
  "GET /admin/papers": read("admin", async (ctx) => {
    const items = [];
    for (const p of await ctx.db.query("ttBusinessPapers").withIndex("by_status", (q) => q.eq("status", "check")).take(200)) { const m = await ctx.db.get("ttMerchants", p.merchantId); if (m && m.status !== "pending") items.push({ ...paperOut(p), business: m.name, merchant_id: m._id, label: papersFor(m.bizCategory, m.bizSub).find((y) => y.key === p.key)?.label ?? p.key, by: papersFor(m.bizCategory, m.bizSub).find((y) => y.key === p.key)?.by ?? null }); }
    return { items };
  }),
  "POST /admin/papers/:id/see": write("admin", async (ctx, r) => {
    const id = ctx.db.normalizeId("ttBusinessPapers", r.params.id), p = id ? await ctx.db.get("ttBusinessPapers", id) : null; if (!p) throw fail(404, "Paper not found", "NOT_FOUND");
    await audit(ctx, r.userId, "admin.paper_view", "merchant", p.merchantId, { key: p.key });
    return { dataUrl: (await ctx.db.query("ttBusinessAppDocs").withIndex("by_applicationId_and_key", (q) => q.eq("applicationId", p.applicationId).eq("key", p.key)).first())?.dataUrl ?? null };
  }),
  "POST /admin/papers/:id/decide": write("admin", async (ctx, r) => {
    const b = r.body(z.object({ ok: z.boolean(), note: z.string().trim().max(300).optional() })), id = ctx.db.normalizeId("ttBusinessPapers", r.params.id), p = id ? await ctx.db.get("ttBusinessPapers", id) : null; if (!p) throw fail(404, "Paper not found", "NOT_FOUND");
    if (!b.ok && !b.note) throw fail(400, "Write why", "VALIDATION");
    const m = await biz(ctx, p.merchantId), label = papersFor(m.bizCategory, m.bizSub).find((y) => y.key === p.key)?.label ?? "Paper";
    await ctx.db.patch("ttBusinessPapers", p._id, { status: b.ok ? "ok" : "no", note: b.note });
    await audit(ctx, r.userId, "admin.paper_decide", "merchant", m._id, { key: p.key, ok: b.ok });
    await ctx.db.insert("ttNotices", { userId: m.ownerId, title: b.ok ? `${label} approved` : `${label} was not accepted`, body: b.note ?? m.name, link: "/merchant/papers" });
    return { ok: true };
  }),
};
export const papersGet = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(paperHandlers, ctx, a) });
export const papersPost = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(paperHandlers, ctx, a) });
/** Daily: tell owners a permit or licence is about to end. The business is never closed by itself; the admin decides. */
export const remindPapers = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    const today = nairobiDay(), until = nairobiDay(Date.now() + 31 * 864e5), from = nairobiDay(Date.now() - 29 * 864e5);
    for (const p of await ctx.db.query("ttBusinessPapers").withIndex("by_expiresOn", (q) => q.gte("expiresOn", from).lte("expiresOn", until)).take(2000)) {
      const { left, tell } = remindNow(p.expiresOn ?? today, today); if (!tell || p.toldOn === today) continue;
      const m = await ctx.db.get("ttMerchants", p.merchantId); if (!m || m.status === "suspended") continue;
      const label = papersFor(m.bizCategory, m.bizSub).find((y) => y.key === p.key)?.label ?? "Paper";
      await ctx.db.patch("ttBusinessPapers", p._id, { toldOn: today });
      await ctx.db.insert("ttNotices", { userId: m.ownerId, title: left > 0 ? `${label} ends in ${left} days` : left === 0 ? `${label} ends today` : `${label} has ended`, body: `Add the new one for ${m.name}.`, link: "/merchant/papers" });
    }
    return null;
  },
});

// ---------------- the business itself ----------------
export const one = internalQuery({ args: { ...M, role: v.string() }, handler: async (ctx, a) => ({ merchant: view(await biz(ctx, a.merchantId), a.role) }) });
export const edit = internalMutation({
  args: { ...M, userId: v.id("ttUsers"), businessName: v.optional(v.string()), category: v.optional(v.string()), location: v.optional(v.string()), payoutChannel: v.optional(v.string()), payoutAccount: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.merchantId);
    await ctx.db.patch("ttMerchants", m._id, {
      name: a.businessName ?? m.name, category: a.category ?? m.category, location: a.location ?? m.location, payoutChannel: a.payoutChannel ?? m.payoutChannel, payoutAccount: a.payoutAccount ?? m.payoutAccount,
    });
    await audit(ctx, a.userId, "merchant.update", "merchant", m._id, { payoutChanged: a.payoutAccount !== undefined });
    return { ok: true };
  },
});
async function reviews(ctx: QueryCtx, merchantId: Id<"ttMerchants">) {
  const rows = await ctx.db.query("ttBusinessFeedback").withIndex("by_merchantId", (q) => q.eq("merchantId", merchantId)).order("desc").take(2000);
  const r = rows.filter((f) => f.kind === "review" && f.rating);
  return { rows, avg: r.length ? Math.round((r.reduce((t, f) => t + (f.rating ?? 0), 0) / r.length) * 10) / 10 : null, n: r.length, open: rows.filter((f) => f.kind === "complaint" && f.status === "open").length };
}
export const dashboard = internalQuery({
  args: { ...M, role: v.string() },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.merchantId);
    const [today, all, r] = [await daySums(ctx, m._id, nairobiDay()), await totals(ctx, m._id), await reviews(ctx, m._id)];
    return { merchant: view(m, a.role), stats: { today: sumOf(today), all_time: kes(all.cents), paid_count: all.count, openSessions: all.open, rating: r.avg, reviews: r.n, openComplaints: r.open } };
  },
});

export const staff = internalQuery({
  args: M,
  handler: async (ctx, a) => {
    const out = [];
    for (const mm of await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", a.merchantId)).take(300)) {
      const u = await ctx.db.get("ttUsers", mm.userId);
      out.push({ id: mm.userId, name: u?.name ?? null, phone: u?.phone ?? null, role: mm.role, created_at: iso(mm), tip_code: mm.tipCode ?? null });
    }
    return out;
  },
});
export const addStaff = internalMutation({
  args: { ...M, userId: v.id("ttUsers"), phone: v.string(), name: v.string(), role: v.string(), appUrl: v.string() },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.merchantId);
    const u = await ensureCustomer(ctx, a.phone, a.name);
    await joinBusiness(ctx, m._id, u._id, a.role);
    await audit(ctx, a.userId, "merchant.staff_add", "merchant", m._id, { user: u._id, role: a.role });
    await tellPhone(ctx, a.phone, `You have been added as ${a.role} for ${m.name} on Jamii. Log in at ${a.appUrl} with this number.`);
    return { ok: true };
  },
});
export const removeStaff = internalMutation({
  args: { ...M, userId: v.id("ttUsers"), staffId: v.string() },
  handler: async (ctx, a) => {
    const sid = ctx.db.normalizeId("ttUsers", a.staffId);
    const mm = sid ? await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", a.merchantId).eq("userId", sid)).first() : null;
    if (mm?.role === "owner") throw fail(400, "Cannot remove the owner", "OWNER");
    if (mm) {
      await ctx.db.delete("ttMerchantMembers", mm._id);
      await audit(ctx, a.userId, "merchant.staff_remove", "merchant", a.merchantId, { user: sid });
    }
    return { ok: true };
  },
});
export const tipCode = internalMutation({
  args: { ...M, staffId: v.string() },
  handler: async (ctx, a) => {
    const sid = ctx.db.normalizeId("ttUsers", a.staffId);
    const mm = sid ? await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", a.merchantId).eq("userId", sid)).first() : null;
    if (!mm) throw fail(404, "Staff member not found", "NOT_FOUND");
    const code = "T" + randomCode(7);
    await ctx.db.patch("ttMerchantMembers", mm._id, { tipCode: code });
    return { tipCode: code };
  },
});
export const till = internalMutation({
  args: M,
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.merchantId);
    const tillCode = m.tillCode ?? "M" + randomCode(9);
    if (!m.tillCode) await ctx.db.patch("ttMerchants", m._id, { tillCode });
    const open = await ctx.db.query("ttCollections").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", m._id).eq("status", "open")).order("desc").take(200);
    return { tillCode, acceptsPoints: !!m.acceptsPoints, sessions: open.filter((c) => !c.systemKind && c.kind !== "attendance").map((c) => ({ id: c._id, name: c.name, pricing_mode: c.pricingMode })) };
  },
});

// ---------------- the business's own wallet ----------------
const transferOut = (t: Doc<"ttWalletTransfers">) => ({
  id: t._id, kind: "withdraw", receiver: t.receiver, channel: t.channel, amount: kes(t.cents), reason: t.reason, reference: t.reference ?? null, status: t.status,
  result_desc: t.resultDesc ?? null, created_at: iso(t), completed_at: t.completedAt ?? null,
});
export const balance = internalQuery({
  args: M,
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.merchantId);
    const ts = await ctx.db.query("ttWalletTransfers").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).order("desc").take(50);
    return {
      settlementMode: m.settlementMode, collected: kes((await totals(ctx, m._id)).cents), today: sumOf(await daySums(ctx, m._id, nairobiDay())), account: m.waasAccount ?? null, kycStatus: m.kycStatus,
      transfers: ts.map(transferOut), payouts: [], payoutChannel: m.payoutChannel ?? null, payoutAccount: m.payoutAccount ?? null,
    };
  },
});
/** Who may move money out: the owner; a manager only if the owner allowed it. */
export const withdrawer = internalQuery({
  args: { ...M, userId: v.id("ttUsers"), role: v.string() },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.merchantId);
    const u = await ctx.db.get("ttUsers", a.userId);
    if (m.status !== "active") throw fail(403, `Merchant account is ${m.status}. Wait for approval.`, "FORBIDDEN");
    if (a.role !== "owner" && !(a.role === "manager" && m.managersCanWithdraw)) throw fail(403, "Only the owner can withdraw", "FORBIDDEN");
    if (!m.waasAccount || !u) throw fail(400, "This business has no Jamii Wallet yet", "NO_WALLET");
    if (u.frozenAt) throw fail(400, "Your Jamii account is frozen", "FROZEN");
    return { name: m.name, phone: u.phone, account: m.waasAccount, payoutAccount: m.payoutAccount ?? null, payoutChannel: m.payoutChannel ?? "63902" };
  },
});
export const addTransfer = internalMutation({
  args: { ...M, userId: v.id("ttUsers"), receiver: v.string(), channel: v.string(), cents: v.number(), reason: v.string() },
  handler: async (ctx, a) => {
    const id = await ctx.db.insert("ttWalletTransfers", { merchantId: a.merchantId, receiver: a.receiver, channel: a.channel, cents: a.cents, reason: a.reason, status: "PENDING", requestedBy: a.userId });
    await audit(ctx, a.userId, "wallet.withdraw", "merchant", a.merchantId, { amount: formatKes(a.cents), receiver: a.receiver.slice(-4) });
    const t = await ctx.db.get("ttWalletTransfers", id);
    return { id, transfer: t && transferOut(t) };
  },
});

// ---------------- payment links ----------------
const linkOut = (l: Doc<"ttBusinessLinks">) => ({
  id: l._id, code: l.code, amount: kes(l.cents), description: l.description, phone: l.phone ? maskPhone(l.phone) : null, status: l.status, expires_at: l.expiresAt, paid_at: l.paidAt ?? null, created_at: iso(l),
});
export const links = internalQuery({
  args: M,
  handler: async (ctx, a) => (await ctx.db.query("ttBusinessLinks").withIndex("by_merchantId", (q) => q.eq("merchantId", a.merchantId)).order("desc").take(200)).map(linkOut),
});
export const addLink = internalMutation({
  args: { ...M, userId: v.id("ttUsers"), cents: v.number(), description: v.string(), phone: v.optional(v.string()), days: v.number(), appUrl: v.string() },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.merchantId);
    if (m.status !== "active") throw fail(403, `Merchant account is ${m.status}. Wait for approval.`, "FORBIDDEN");
    const id = await ctx.db.insert("ttBusinessLinks", {
      merchantId: m._id, code: "L" + randomCode(9), cents: a.cents, description: a.description, phone: a.phone, status: "open", expiresAt: inMs(a.days * 86_400_000), createdBy: a.userId,
    });
    const l = await ctx.db.get("ttBusinessLinks", id);
    if (l && a.phone) await tellPhone(ctx, a.phone, `${m.name} asks you to pay ${formatKes(a.cents)} for ${a.description}. Pay here: ${a.appUrl}/p/l/${l.code}`);
    return l && linkOut(l);
  },
});
export const cancelLink = internalMutation({
  args: { ...M, id: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttBusinessLinks", a.id);
    const l = id ? await ctx.db.get("ttBusinessLinks", id) : null;
    if (l?.merchantId === a.merchantId && l.status === "open") await ctx.db.patch("ttBusinessLinks", l._id, { status: "cancelled" });
    return { ok: true };
  },
});
export const expireLinks = internalMutation({
  args: {},
  handler: async (ctx) => {
    for (const l of await ctx.db.query("ttBusinessLinks").withIndex("by_status_and_expiresAt", (q) => q.eq("status", "open").lt("expiresAt", nowIso())).take(500)) await ctx.db.patch("ttBusinessLinks", l._id, { status: "expired" });
    return null;
  },
});

// ---------------- repeat payments ----------------
export const mandateList = internalQuery({
  args: M,
  handler: async (ctx, a) => {
    const out = [];
    for (const x of await ctx.db.query("ttBusinessMandates").withIndex("by_merchantId", (q) => q.eq("merchantId", a.merchantId)).order("desc").take(300)) {
      const u = await ctx.db.get("ttUsers", x.clientId);
      out.push({
        id: x._id, client_name: u?.name ?? null, phone: u ? maskPhone(u.phone) : null, amount: kes(x.cents), description: x.description, frequency: x.frequency, next_run: x.nextRun, runs: x.runs,
        max_runs: x.maxRuns ?? null, status: x.status, approve_code: x.approveCode, created_at: iso(x),
      });
    }
    return out;
  },
});
export const addMandate = internalMutation({
  args: {
    ...M, userId: v.id("ttUsers"), phone: v.string(), name: v.optional(v.string()), cents: v.number(), description: v.string(), frequency: v.string(), startDate: v.string(), maxRuns: v.optional(v.number()), appUrl: v.string(),
  },
  handler: async (ctx, a) => {
    const m = await biz(ctx, a.merchantId);
    if (m.status !== "active") throw fail(403, `Merchant account is ${m.status}. Wait for approval.`, "FORBIDDEN");
    if (a.startDate < nairobiDay()) throw fail(400, "Choose a start date from today", "VALIDATION");
    const u = await ensureCustomer(ctx, a.phone, a.name);
    const approveCode = "R" + randomCode(9);
    const id = await ctx.db.insert("ttBusinessMandates", {
      merchantId: m._id, clientId: u._id, cents: a.cents, description: a.description, frequency: a.frequency, startDay: a.startDate, nextRun: a.startDate, runs: 0, maxRuns: a.maxRuns, approveCode, status: "pending", createdBy: a.userId,
    });
    await ctx.db.insert("ttNotices", { userId: u._id, title: `${m.name} asks for a repeat payment`, body: `${formatKes(a.cents)} ${a.frequency} for ${a.description}. You still enter your PIN each time.`, link: `/p/r/${approveCode}` });
    await tellPhone(ctx, u.phone, `${m.name} asks to prompt you ${formatKes(a.cents)} ${a.frequency} for ${a.description}. You still enter your PIN each time. Approve: ${a.appUrl}/p/r/${approveCode}`);
    await audit(ctx, a.userId, "mandate.create", "mandate", id);
    return { id, amount: kes(a.cents), description: a.description, frequency: a.frequency, next_run: a.startDate, max_runs: a.maxRuns ?? null, status: "pending", approve_code: approveCode };
  },
});
export const stopMandate = internalMutation({
  args: { ...M, id: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttBusinessMandates", a.id);
    const x = id ? await ctx.db.get("ttBusinessMandates", id) : null;
    if (x?.merchantId === a.merchantId && ["pending", "active"].includes(x.status)) await ctx.db.patch("ttBusinessMandates", x._id, { status: "cancelled" });
    return { ok: true };
  },
});

// ---------------- reviews and complaints ----------------
export const feedbackList = internalQuery({
  args: M,
  handler: async (ctx, a) => {
    const r = await reviews(ctx, a.merchantId);
    const feedback = [];
    for (const f of r.rows.slice(0, 200)) {
      feedback.push({
        id: f._id, kind: f.kind, rating: f.rating ?? null, message: f.message ?? null, status: f.status, response: f.response ?? null, due_at: f.dueAt ?? null, created_at: iso(f),
        client_name: (await ctx.db.get("ttUsers", f.clientId))?.name ?? null, ticket_no: (await ctx.db.get("ttPayments", f.paymentId))?.ticketNo ?? null, payment_id: f.paymentId,
      });
    }
    return { feedback, rating: { avg: r.avg, n: r.n } };
  },
});
export const respond = internalMutation({
  args: { ...M, id: v.string(), response: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttBusinessFeedback", a.id);
    const f = id ? await ctx.db.get("ttBusinessFeedback", id) : null;
    if (f?.merchantId !== a.merchantId || !f) throw fail(404, "Not found", "NOT_FOUND");
    await ctx.db.patch("ttBusinessFeedback", f._id, { response: a.response, status: "resolved", resolvedAt: nowIso() });
    if (f.kind === "complaint") await notify(ctx, f.clientId, `${(await biz(ctx, a.merchantId)).name} replied to your complaint`, a.response.slice(0, 200), "/activity");
    return { ok: true };
  },
});
export const money = internalQuery({
  args: { merchantId: v.id("ttMerchants"), before: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttMoneyLog").withIndex("by_merchantId", (q) => (a.before ? q.eq("merchantId", a.merchantId).lt("_creationTime", a.before) : q.eq("merchantId", a.merchantId))).order("desc").take(31), list = rows.slice(0, 30);
    return { items: list.map((l) => moneyOut(l, "business")), next: rows.length > 30 ? list[29]._creationTime : null };
  },
});
