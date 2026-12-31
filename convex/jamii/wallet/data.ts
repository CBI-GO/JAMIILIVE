/** Own Jamii Wallet, saved bills and customers' temporary collections (same rules as server/src/services/wallets.js). */
import { internal } from "../../_generated/api";
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import { newNumber } from "../core/ledger";
import { fail, kes, maskPhone } from "../kit";
import { nowIso, randomCode } from "../lib";
import { moneyOut } from "../core/money";

const iso = (d: { _creationTime: number }) => new Date(d._creationTime).toISOString();

export const billOut = (b: Doc<"ttWalletSavedBills">, businessName?: string | null) => ({
  id: b._id, nickname: b.nickname, kind: b.kind, merchant_id: b.merchantId ?? null, business_name: businessName ?? null, account_ref: b.accountRef ?? null,
  paybill: b.paybill ?? null, service_code: b.serviceCode ?? null, default_amount: b.defaultCents === undefined ? null : kes(b.defaultCents),
  pay_source: b.paySource, last_paid_at: b.lastPaidAt ?? null, last_amount: b.lastCents === undefined ? null : kes(b.lastCents), created_at: iso(b), reminder_day: b.reminderDay ?? null,
});
export const billPaymentOut = (b: Doc<"ttWalletBillPayments">) => ({
  id: b._id, kind: b.kind, target: b.target, account_ref: b.accountRef ?? null, amount: kes(b.cents), source: b.source, status: b.status,
  result_desc: b.resultDesc ?? null, created_at: iso(b),
});

export const homeExtras = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const bills = await ctx.db.query("ttWalletSavedBills").withIndex("by_ownerId", (q) => q.eq("ownerId", a.userId)).take(100);
    const out = [];
    for (const b of bills) out.push(billOut(b, b.merchantId ? (await ctx.db.get("ttMerchants", b.merchantId))?.name : null));
    out.sort((x, y) => (y.last_paid_at ?? "").localeCompare(x.last_paid_at ?? ""));
    const mine = await ctx.db.query("ttMerchants").withIndex("by_ownerId", (q) => q.eq("ownerId", a.userId)).order("desc").take(100);
    const collections = [];
    for (const m of mine.filter((x) => x.kind === "temporary").slice(0, 20)) {
      const c = (await ctx.db.query("ttCollections").withIndex("by_merchantId_and_systemKind", (q) => q.eq("merchantId", m._id).eq("systemKind", undefined)).first());
      collections.push({
        id: m._id, title: m.name, till_code: m.tillCode ?? null, expires_at: m.expiresAt ?? null, status: m.status, session_id: c?._id ?? null,
        price: kes(c?.priceCents), raised: kes(c?.paidCents), payers: c?.paidCount ?? 0,
      });
    }
    return { bills: out, collections };
  },
});

export const me = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
    return {
      id: u._id, name: u.name, verifiedName: u.verifiedName ?? null, phone: u.phone, email: u.email ?? null, networkCode: u.networkCode,
      frozen: !!u.frozenAt, waasAccount: u.waasAccount ?? null, waasStatus: u.waasStatus ?? "none", waasRequestId: u.waasRequestId ?? null, payPhone: u.payPhone ?? null, hasPin: !!u.pinHash, kyc: u.walletKycStatus ?? "none",
    };
  },
});

/** Opens the person's Jamii Wallet: a number in our own book. The phone was already confirmed when they signed up. */
export const openWallet = internalMutation({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a): Promise<string> => {
    const u = await ctx.db.get("ttUsers", a.userId); if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
    if (u.waasStatus === "active" && u.waasAccount) return u.waasAccount;
    if (u.frozenAt) throw fail(400, "Your Jamii account is frozen", "FROZEN");
    const account = u.waasAccount ?? (await newNumber(ctx, "2"));
    await ctx.db.patch("ttUsers", u._id, { waasAccount: account, waasStatus: "active" });
    await ctx.db.insert("ttAudit", { userId: u._id, action: "wallet.active", entity: "user", entityId: u._id });
    return account;
  },
});

export const setWallet = internalMutation({
  args: { userId: v.id("ttUsers"), requestId: v.optional(v.string()), account: v.optional(v.string()), status: v.optional(v.string()), kyc: v.optional(v.string()) },
  handler: async (ctx, a) => {
    await ctx.db.patch("ttUsers", a.userId, {
      ...(a.requestId ? { waasRequestId: a.requestId } : {}), ...(a.account ? { waasAccount: a.account } : {}),
      ...(a.status ? { waasStatus: a.status } : {}), ...(a.kyc ? { walletKycStatus: a.kyc } : {}),
    });
    await ctx.db.insert("ttAudit", { userId: a.userId, action: `wallet.${a.kyc ? "kyc_" + a.kyc : a.status ?? "update"}`, entity: "user", entityId: a.userId });
    return null;
  },
});

// ---------------- activity and receipts (core/money.ts) ----------------
export const activity = internalQuery({
  args: { userId: v.id("ttUsers"), before: v.optional(v.number()), walletOnly: v.boolean() },
  handler: async (ctx, a) => {
    const rows = await ctx.db.query("ttMoneyLog").withIndex("by_userId", (q) => (a.before ? q.eq("userId", a.userId).lt("_creationTime", a.before) : q.eq("userId", a.userId))).order("desc").take(a.walletOnly ? 300 : 31);
    const list = (a.walletOnly ? rows.filter((l) => l.wallet) : rows).slice(0, 30), last = list.at(-1);
    return { items: list.map((l) => moneyOut(l, "user")), next: last && rows.length > list.length ? last._creationTime : null };
  },
});
/** The person who paid or received, someone of the business that was paid, or a Jamii admin. */
export const receipt = internalQuery({
  args: { userId: v.id("ttUsers"), id: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttMoneyLog", a.id), l = id ? await ctx.db.get("ttMoneyLog", id) : null, u = await ctx.db.get("ttUsers", a.userId);
    if (!l || !u) throw fail(404, "Receipt not found", "NOT_FOUND");
    const member = l.merchantId ? await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", l.merchantId!).eq("userId", u._id)).first() : null;
    const as = l.userId === u._id ? "user" : member?.status === "active" ? "business" : u.roles.includes("admin") ? "admin" : null;
    if (!as) throw fail(404, "Receipt not found", "NOT_FOUND");
    const p = l.paymentId ? await ctx.db.get("ttPayments", l.paymentId) : null;
    return { receipt: { ...moneyOut(l, as), lines: p ? (JSON.parse(p.lines) as unknown) : [], ticket_no: p?.ticketNo ?? null, as } };
  },
});

// ---------------- saved bills ----------------
export const billers = internalQuery({
  args: { q: v.string() },
  handler: async (ctx, a) => {
    const want = a.q.toLowerCase();
    const rows = await ctx.db.query("ttMerchants").withIndex("by_status", (q) => q.eq("status", "active")).take(3000);
    return rows.filter((m) => m.kind !== "temporary" && !m.isDemo && m.name.toLowerCase().includes(want))
      .sort((x, y) => Number(y.verified) - Number(x.verified) || x.name.localeCompare(y.name)).slice(0, 20)
      .map((m) => ({ id: m._id, business_name: m.name, kind: m.kind, org_type: m.kind === "county" ? "county" : "business", verified: m.verified }));
  },
});

const owner = { userId: v.optional(v.id("ttUsers")), ownerMerchantId: v.optional(v.id("ttMerchants")) };
const owns = (b: Doc<"ttWalletSavedBills">, o: { userId?: string; ownerMerchantId?: string }) =>
  o.ownerMerchantId ? b.ownerMerchantId === o.ownerMerchantId : !!o.userId && b.ownerId === o.userId;

export const addBill = internalMutation({
  args: {
    ...owner, nickname: v.string(), kind: v.string(), merchantId: v.optional(v.string()), accountRef: v.optional(v.string()), paybill: v.optional(v.string()),
    serviceCode: v.optional(v.string()), defaultCents: v.optional(v.number()), paySource: v.string(),
  },
  handler: async (ctx, a) => {
    const mid = a.merchantId ? ctx.db.normalizeId("ttMerchants", a.merchantId) : null;
    if (a.kind === "jamii" && (!mid || !(await ctx.db.get("ttMerchants", mid)))) throw fail(400, "Choose the business", "VALIDATION");
    const id = await ctx.db.insert("ttWalletSavedBills", {
      ownerId: a.ownerMerchantId ? undefined : a.userId, ownerMerchantId: a.ownerMerchantId, nickname: a.nickname, kind: a.kind, merchantId: mid ?? undefined,
      accountRef: a.accountRef?.toUpperCase(), paybill: a.paybill, serviceCode: a.serviceCode, defaultCents: a.defaultCents, paySource: a.paySource,
    });
    const b = await ctx.db.get("ttWalletSavedBills", id);
    return { bill: b ? billOut(b) : null };
  },
});

export const editBill = internalMutation({
  args: {
    ...owner, id: v.string(), remove: v.optional(v.boolean()), nickname: v.optional(v.string()), defaultCents: v.optional(v.number()),
    paySource: v.optional(v.string()), accountRef: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttWalletSavedBills", a.id);
    const b = id ? await ctx.db.get("ttWalletSavedBills", id) : null;
    if (!b || !owns(b, a)) throw fail(404, "Bill not found", "NOT_FOUND");
    if (a.remove) {
      for (const s of await ctx.db.query("ttWalletBillShares").withIndex("by_billId_and_userId", (q) => q.eq("billId", b._id)).take(100)) await ctx.db.delete("ttWalletBillShares", s._id);
      await ctx.db.delete("ttWalletSavedBills", b._id);
    }
    else await ctx.db.patch("ttWalletSavedBills", b._id, {
      nickname: a.nickname ?? b.nickname, defaultCents: a.defaultCents ?? b.defaultCents, paySource: a.paySource ?? b.paySource, accountRef: a.accountRef?.toUpperCase() ?? b.accountRef,
    });
    return { ok: true };
  },
});

export const businessBills = internalQuery({
  args: { merchantId: v.id("ttMerchants") },
  handler: async (ctx, a) => {
    const saved = await ctx.db.query("ttWalletSavedBills").withIndex("by_ownerMerchantId", (q) => q.eq("ownerMerchantId", a.merchantId)).take(100);
    const history = await ctx.db.query("ttWalletBillPayments").withIndex("by_payerMerchantId", (q) => q.eq("payerMerchantId", a.merchantId)).order("desc").take(50);
    const out = [];
    for (const b of saved) out.push(billOut(b, b.merchantId ? (await ctx.db.get("ttMerchants", b.merchantId))?.name : null));
    const m = await ctx.db.get("ttMerchants", a.merchantId);
    return { inbox: [], saved: out.sort((x, y) => x.nickname.localeCompare(y.nickname)), history: history.map(billPaymentOut), walletAccount: m?.waasAccount ?? null };
  },
});

export const history = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) =>
    (await ctx.db.query("ttWalletBillPayments").withIndex("by_payerId", (q) => q.eq("payerId", a.userId)).order("desc").take(50)).map(billPaymentOut),
});

/** Record a bill payment and say what it needs: who pays, from which wallet, to whom. */
export const startBill = internalMutation({
  args: { ...owner, createdBy: v.id("ttUsers"), savedBillId: v.string(), cents: v.number(), source: v.string(), onlyCheck: v.optional(v.boolean()) },
  handler: async (ctx, a) => {
    const sid = ctx.db.normalizeId("ttWalletSavedBills", a.savedBillId);
    const sb = sid ? await ctx.db.get("ttWalletSavedBills", sid) : null;
    const shared = sb && a.userId && !a.ownerMerchantId ? await ctx.db.query("ttWalletBillShares").withIndex("by_billId_and_userId", (q) => q.eq("billId", sb._id).eq("userId", a.userId!)).first() : null;
    if (!sb || (!owns(sb, a) && !shared)) throw fail(404, "Bill not found", "NOT_FOUND");
    if (!(a.cents >= 100)) throw fail(400, "Enter an amount", "BAD_AMOUNT");
    const u = await ctx.db.get("ttUsers", a.createdBy);
    if (!u) throw fail(401, "Account not found", "UNAUTHENTICATED");
    if (u.frozenAt) throw fail(400, "Your Jamii account is frozen", "FROZEN");
    const payer = a.ownerMerchantId ? await ctx.db.get("ttMerchants", a.ownerMerchantId) : null;
    const wallet = a.ownerMerchantId ? payer?.waasAccount : u.waasStatus === "active" ? u.waasAccount : undefined;
    const to = sb.kind === "jamii" && sb.merchantId ? await ctx.db.get("ttMerchants", sb.merchantId) : null;
    if (sb.kind === "jamii" && (to?.status !== "active" || !to.waasAccount)) throw fail(404, "That business is not accepting payments", "NOT_FOUND");
    const direct = sb.kind === "jamii" && a.source === "mpesa";
    if (!wallet && !direct)
      throw fail(400, a.source === "mpesa" ? "Open your free Jamii Wallet first (Home → Wallet) to pay outside bills" : "No Jamii Wallet on this account yet", "NO_WALLET");
    if (a.onlyCheck) return null;
    const id = await ctx.db.insert("ttWalletBillPayments", {
      savedBillId: sb._id, payerId: a.ownerMerchantId ? undefined : a.createdBy, payerMerchantId: a.ownerMerchantId, kind: sb.kind, merchantId: to?._id,
      target: to?.name ?? (sb.kind === "utility" ? sb.serviceCode : sb.paybill) ?? "", accountRef: sb.accountRef, cents: Math.round(a.cents), source: a.source, status: "new", createdBy: a.createdBy,
    });
    return { id, direct, wallet: wallet ?? null, phone: u.phone, toMerchantId: to?._id ?? null, target: to?.name ?? sb.paybill ?? sb.serviceCode ?? "", accountRef: sb.accountRef ?? "" };
  },
});

export const setBillPayment = internalMutation({
  args: { id: v.id("ttWalletBillPayments"), status: v.string(), resultDesc: v.optional(v.string()), paymentId: v.optional(v.id("ttPayments")) },
  handler: async (ctx, a) => {
    const b = await ctx.db.get("ttWalletBillPayments", a.id);
    if (!b) throw fail(404, "Bill not found", "NOT_FOUND");
    // an answer that already arrived is never overwritten
    if (!["paid", "failed"].includes(b.status))
      await ctx.db.patch("ttWalletBillPayments", b._id, { status: a.status, resultDesc: a.resultDesc ?? b.resultDesc, paymentId: a.paymentId ?? b.paymentId });
    const now = await ctx.db.get("ttWalletBillPayments", a.id);
    return now ? billPaymentOut(now) : null;
  },
});

/** Take the bill for sending. Only "new" or "funding" can be taken, and only once, so it is never sent twice. */
export const takeBill = internalMutation({
  args: { id: v.id("ttWalletBillPayments") },
  handler: async (ctx, a) => {
    const b = await ctx.db.get("ttWalletBillPayments", a.id);
    if (!b || !["new", "funding"].includes(b.status)) return null;
    const payer = b.payerMerchantId ? (await ctx.db.get("ttMerchants", b.payerMerchantId))?.waasAccount : b.payerId ? (await ctx.db.get("ttUsers", b.payerId))?.waasAccount : undefined;
    const to = b.merchantId ? (await ctx.db.get("ttMerchants", b.merchantId))?.waasAccount : undefined;
    if (!payer || (b.kind === "jamii" && !to)) {
      await ctx.db.patch("ttWalletBillPayments", b._id, { status: "failed", resultDesc: "No Jamii Wallet", completedAt: nowIso() });
      return null;
    }
    await ctx.db.patch("ttWalletBillPayments", b._id, { status: "processing" });
    return { kind: b.kind, payer, receiver: to ?? b.target, accountRef: b.accountRef ?? "", amountKes: kes(b.cents) };
  },
});

// ---------------- temporary collections (contributions, trips, funerals): money goes to the customer's OWN wallet ----------------
export const createCollection = internalMutation({
  args: { userId: v.id("ttUsers"), title: v.string(), cents: v.optional(v.number()), endsOn: v.string(), description: v.optional(v.string()), items: v.optional(v.array(v.object({ id: v.string(), label: v.string(), amount: v.number(), stock: v.optional(v.number()) }))), capacity: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const u = await ctx.db.get("ttUsers", a.userId);
    if (!u?.waasAccount || u.waasStatus !== "active") throw fail(400, "Open your free Jamii Wallet first — the money goes straight into it", "NEED_WALLET");
    const mine = await ctx.db.query("ttMerchants").withIndex("by_ownerId", (q) => q.eq("ownerId", u._id)).take(200);
    if (mine.filter((m) => m.kind === "temporary" && m.status === "active").length >= 5) throw fail(400, "You can have at most 5 open collections", "LIMIT");
    const tillCode = "M" + randomCode(9);
    const merchantId = await ctx.db.insert("ttMerchants", {
      ownerId: u._id, name: a.title, kind: "temporary", category: "personal", status: "active", country: "KE", currency: "KES", tillCode, settlementMode: "WAAS",
      waasAccount: u.waasAccount, kycStatus: "personal", feePercent: 0, verified: false, expiresAt: new Date(Date.parse(`${a.endsOn}T23:59:59+03:00`)).toISOString(),
    });
    const sessionId = await ctx.db.insert("ttCollections", {
      merchantId, name: a.title, kind: "other", priceCents: a.cents ?? 0, currency: "KES", ticketPrefix: "TMP", ticketSeq: 0, allowRepeat: true,
      pricingMode: a.items?.length ? "tiers" : a.cents ? "fixed" : "custom", capacity: a.capacity, status: "open", createdBy: u._id, extra: JSON.stringify({ publicSale: true, description: a.description, items: a.items }),
    });
    await ctx.db.insert("ttMerchantMembers", { merchantId, userId: u._id, role: "owner", status: "active" });
    await ctx.db.insert("ttAudit", { userId: u._id, action: "temp_collection.create", entity: "merchant", entityId: merchantId });
    return { id: merchantId, sessionId, tillCode };
  },
});

export const myCollection = internalMutation({
  args: { userId: v.id("ttUsers"), id: v.string(), close: v.boolean() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttMerchants", a.id);
    const m = id ? await ctx.db.get("ttMerchants", id) : null;
    if (!m || m.ownerId !== a.userId || m.kind !== "temporary") throw fail(404, "Collection not found", "NOT_FOUND");
    if (a.close) {
      await ctx.db.patch("ttMerchants", m._id, { status: "closed" });
      for (const c of await ctx.db.query("ttCollections").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", m._id).eq("status", "open")).take(50))
        await ctx.db.patch("ttCollections", c._id, { status: "closed", closedAt: nowIso() });
      return { ok: true };
    }
    const paid = (await ctx.db.query("ttPayments").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", m._id)).order("desc").take(1000)).filter((p) => p.status === "SUCCESS");
    const payers = [];
    for (const p of paid) payers.push({ name: (await ctx.db.get("ttUsers", p.clientId))?.name ?? null, phone: maskPhone(p.phone), paid_amount: kes(p.paidCents ?? p.amountCents), completed_at: p.completedAt ?? null });
    return { title: m.name, payers };
  },
});