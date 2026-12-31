/** Jamii "admin" HTTP routes: check applications, open businesses and their Jamii Wallets. Admins can see a business's money but never move it. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import type { ActionCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import type { Routes } from "../kit";
import { parse, queryObject, requireAdmin, requireMerchant, requireUser } from "../kit";
import { HttpError, bad, normalizePhone, randomCode } from "../lib";
import { routesFrom } from "../core/area";
import { checkCode, sendCode } from "../core/codes";
import { startMoneyOut, startOnboarding } from "../core/moneyOut";
import { savePapers } from "../core/papers";
import { reawapReady } from "../core/reawap";
import { paySavedBill } from "../wallet/pay";
import { handlers as generalHandlers } from "./general";
import { handlers as agentHandlers } from "./agents";
import { handlers as officeHandlers } from "./office";
import * as olefi from "../core/olefi";
import { routes as olefiRoutes } from "./olefi";
import { appUrl } from "../wallet/routes";

const B = internal.jamii.business.data;
const KINDS = ["supermarket", "shop", "restaurant", "hotel", "hospital", "pharmacy", "school", "county", "transport", "church", "events", "salon", "garage", "fuel", "parking", "media", "business"] as const;
const SLUG = z.string().trim().regex(/^[a-z0-9-]{3,40}$/, "Web name: small letters, numbers and -");

const G = internal.jamii.admin.general;
const general = routesFrom(generalHandlers, G.get, G.post);
const A = internal.jamii.admin.agents, O = internal.jamii.admin.office;
const office = routesFrom(officeHandlers, O.get, O.post);
const step = async (ctx: ActionCtx, ref: typeof A.post, key: string, userId: Id<"ttUsers">, body: unknown) => { const r = JSON.parse(await ctx.runMutation(ref, { key, params: {}, query: {}, bodyJson: JSON.stringify(body ?? {}), appUrl: "", userId })) as Record<string, unknown> & { $refuse?: { status: number; message: string; code: string }; $created?: object }; if (r.$refuse) throw new HttpError(r.$refuse.status, r.$refuse.message, r.$refuse.code); return r; };
const statement = z.array(z.object({ code: z.string().max(60).optional(), reference: z.string().max(60).optional(), amount: z.number() }));
/** Compare in parts of 200 rows, then look for payments the statement does not have. */
async function reconcile(ctx: ActionCtx, kind: string, by: Id<"ttUsers">, rows: z.infer<typeof statement>, from: string, to: string) {
  const t = { checked: 0, ok: 0, fixed: 0, unmatched: 0, mismatch: 0 }; let runId: Id<"ttAdminReconRuns"> | undefined;
  for (let i = 0; i === 0 || i < rows.length; i += 200) { const r: Awaited<ReturnType<typeof ctx.runMutation<typeof O.matchRows>>> = await ctx.runMutation(O.matchRows, { runId, kind, by, rows: rows.slice(i, i + 200) }); runId = r.runId; for (const k of Object.keys(t) as Array<keyof typeof t>) t[k] += r[k]; }
  const seen = [...new Set(rows.flatMap((x) => [x.reference ?? "", x.code ?? ""]).filter(Boolean))].slice(0, 8000), whole = rows.length > 0 && rows.length <= 4000; // longer statements: only the first check
  const successWithoutMoney = await ctx.runMutation(O.missingFrom, { runId: runId!, from: whole ? from : "", to, seen: whole ? seen : [], summary: JSON.stringify(rows.length ? t : { note: "No payment notices from Olefi in this period" }) });
  return { runId, ...t, successWithoutMoney };
}
const CODE = z.string().regex(/^\d{4,8}$/, "Enter the code");
const cell = (x: string) => `"${(/^[=+\-@]/.test(x) ? "'" + x : x).replace(/"/g, '""')}"`;

export const routes: Routes = {
  ...general,
  ...olefiRoutes,
  ...routesFrom(agentHandlers, A.get, A.post),
  ...office,
  "POST /agent/clients/start": async (ctx, req) => {
    const userId = await requireUser(ctx, req), s = (await step(ctx, A.post, "POST /agent/clients/start#", userId, req.body)) as { phone: string; agent: string; last4: string };
    return { json: { ok: true, phone: s.phone, ...(await sendCode(ctx, s.phone, `agent_link:${userId}`, (c) => `Jamii: ${s.agent} (agent) is registering you. Code ${c} links card ${s.last4} and lets shops send you payment prompts. You still approve each payment with your PIN. Only share this code with the agent if you agree.`)) } };
  },
  "POST /agent/clients/confirm": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ phone: z.string(), code: CODE }).passthrough(), req.body);
    await checkCode(ctx, normalizePhone(b.phone), `agent_link:${userId}`, b.code);
    return { status: 201, json: (await step(ctx, A.post, "POST /agent/clients/confirm#", userId, req.body)).$created };
  },
  "POST /agent/cards/swap/start": async (ctx, req) => {
    const userId = await requireUser(ctx, req), s = (await step(ctx, A.post, "POST /agent/cards/swap/start#", userId, req.body)) as { phone: string; name: string; agent: string; last4: string };
    return { json: { ok: true, phone: s.phone, name: s.name, ...(await sendCode(ctx, s.phone, `card_swap:${userId}`, (c) => `Jamii: agent ${s.agent} is replacing your card. Code ${c} blocks your old card(s) and activates card ${s.last4}. Only share this code if you asked for a replacement.`)) } };
  },
  "POST /agent/cards/swap/confirm": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ phone: z.string(), code: CODE }).passthrough(), req.body);
    await checkCode(ctx, normalizePhone(b.phone), `card_swap:${userId}`, b.code);
    return { json: await step(ctx, A.post, "POST /agent/cards/swap/confirm#", userId, req.body) };
  },
  "GET /admin/card-batches/:id/encode.csv": async (ctx, req) => { const { codes } = (await office["GET /admin/card-batches/:id/codes"](ctx, req)).json as { codes: Array<{ code: string }> }, url = appUrl(req); return { raw: { body: ["code,ndef_url,printed_code", ...codes.map((c) => `${c.code},${url}/n/${c.code},${c.code.slice(-4)}`)].join("\n"), contentType: "text/csv; charset=utf-8", filename: "jamii-stickers.csv" } }; },
  "POST /admin/recon/ipn": async (ctx, req) => { const by = await requireAdmin(ctx, req), b = parse(z.object({ from: z.string().datetime(), to: z.string().datetime() }), req.body); return { json: await reconcile(ctx, "ipn", by, await ctx.runQuery(O.notices, b), b.from, b.to) }; },
  "POST /admin/recon/statement": async (ctx, req) => { const by = await requireAdmin(ctx, req), b = parse(z.object({ rows: statement.max(20000), from: z.string().datetime().optional(), to: z.string().datetime().optional() }), req.body); return { json: await reconcile(ctx, "statement", by, b.rows, b.from ?? "", b.to ?? new Date().toISOString()) }; },
  "POST /admin/rewards/pay": async (ctx, req) => {
    const userId = await requireAdmin(ctx, req), s = (await step(ctx, O.post, "POST /admin/rewards/pay#", userId, req.body)) as { amount: number; refId: string; from: string; phone: string; channel: string };
    const r = await startMoneyOut(ctx, { area: "admin", refId: s.refId, send: (reference) => olefi.sendMoney({ senderAccount: s.from, receiverNumber: s.phone, channel: s.channel, amountKes: s.amount, reason: "Jamii reward", reference }) });
    if (!r.accepted) throw bad(`Payout failed: ${r.message || "try again"}`, "PAYOUT_FAILED");
    return { json: { ok: true, amount: s.amount, reference: r.reference } };
  },
  "GET /v6/me/export.csv": async (ctx, req) => {
    const { rows } = (await general["GET /v6/me/export.csv"](ctx, req)).json as { rows: string[][] };
    return { raw: { body: ["date,paid_to,amount,mpesa_ref,ticket,category,note", ...rows.map((l) => l.map(cell).join(","))].join("\n"), contentType: "text/csv; charset=utf-8", filename: "jamii-payments.csv" } };
  },
  "POST /v6/me/bills/:id/pay-split": async (ctx, req) => {
    const createdBy = await requireUser(ctx, req);
    const b = parse(z.object({ walletAmount: z.number().min(1).max(500000), pin: z.string().max(8).optional(), mpesaAmount: z.number().min(1).max(500000) }), req.body);
    const wallet = await paySavedBill(ctx, { savedBillId: req.params.id, createdBy, amount: b.walletAmount, source: "wallet", how: { pin: b.pin } });
    const mpesa = await paySavedBill(ctx, { savedBillId: req.params.id, createdBy, amount: b.mpesaAmount, source: "mpesa" });
    return { status: 201, json: { wallet: wallet.billPayment, mpesa: mpesa.billPayment, paymentId: "paymentId" in mpesa ? mpesa.paymentId : undefined, token: "token" in mpesa ? mpesa.token : undefined } };
  },
  "POST /v6/biz/refund-requests/:id": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, ["owner", "manager"]);
    const b = parse(z.object({ approve: z.boolean(), response: z.string().max(300).optional() }), req.body);
    const r = await ctx.runMutation(G.decideRefund, { merchantId: m.merchantId, userId: m.userId, id: req.params.id, ...b });
    if (r) {
      const { id, ...to } = r;
      const s = await startMoneyOut(ctx, { area: "business", refId: `refund:${id}`, send: (reference) => olefi.sendMoney({ ...to, reason: "Refund", reference }) });
      if (!s.accepted) throw bad(s.message || "Refund could not be sent from your wallet", "REFUND_FAILED");
    }
    return { json: { ok: true } };
  },
  // Both codes always go by WhatsApp: showing them on screen would let anyone with an open phone move the account.
  "POST /v6/phone/start": async (ctx, req) => {
    const me = await ctx.runQuery(internal.jamii.wallet.data.me, { userId: await requireUser(ctx, req) });
    const phone = normalizePhone(parse(z.object({ newPhone: z.string() }), req.body).newPhone);
    if (!reawapReady()) throw new HttpError(503, "Changing your number needs WhatsApp, which is not connected yet. Contact Jamii support.", "SMS_NOT_READY");
    if (phone === me.phone) throw bad("That is already your number");
    await sendCode(ctx, me.phone, "phone_change_old", (c) => `Jamii: code ${c} confirms you want to move your account to a new number. If this wasn't you, ignore it.`);
    await sendCode(ctx, phone, `phone_change_new:${me.id}`, (c) => `Jamii: code ${c} to move a Jamii account to this number.`);
    return { json: { ok: true } };
  },
  "POST /v6/phone/confirm": async (ctx, req) => {
    const me = await ctx.runQuery(internal.jamii.wallet.data.me, { userId: await requireUser(ctx, req) });
    const b = parse(z.object({ newPhone: z.string(), oldCode: CODE, newCode: CODE }), req.body);
    const phone = normalizePhone(b.newPhone);
    await checkCode(ctx, me.phone, "phone_change_old", b.oldCode);
    await checkCode(ctx, phone, `phone_change_new:${me.id}`, b.newCode);
    await ctx.runMutation(G.changePhone, { userId: me.id, phone });
    return { json: { ok: true, note: "Prompts are paused for 24 hours for safety." } };
  },
  "GET /admin/overview": async (ctx, req) => { await requireAdmin(ctx, req); return { json: { stats: await ctx.runQuery(B.adminOverview, {}) } }; },
  "GET /admin/merchants": async (ctx, req) => { await requireAdmin(ctx, req); return { json: { merchants: await ctx.runQuery(B.adminMerchants, {}) } }; },
  "PATCH /admin/merchants/:id": async (ctx, req) => {
    const adminId = await requireAdmin(ctx, req);
    const { status } = parse(z.object({ status: z.enum(["active", "pending", "suspended", "rejected"], { errorMap: () => ({ message: "Only the status can be changed here" }) }) }), req.body);
    return { json: await ctx.runMutation(B.adminUpdate, { adminId, id: req.params.id, status }) };
  },

  "GET /admin-apply": async (ctx, req) => {
    await requireAdmin(ctx, req);
    return { json: await ctx.runQuery(B.applications, parse(z.object({ status: z.enum(["submitted", "draft", "approved", "rejected", "all"]).default("submitted") }), queryObject(req))) };
  },
  "GET /admin-apply/:id": async (ctx, req) => ({ json: await ctx.runMutation(B.readApplication, { adminId: await requireAdmin(ctx, req), id: req.params.id }) }),
  "POST /admin-apply/:id/approve": async (ctx, req) => ({ json: await ctx.runMutation(B.approveApplication, { adminId: await requireAdmin(ctx, req), id: req.params.id, anyway: (req.body as { anyway?: unknown } | null)?.anyway === true }) }),
  "POST /admin-apply/:id/return": async (ctx, req) => {
    const adminId = await requireAdmin(ctx, req);
    return { json: await ctx.runMutation(B.returnApplication, { adminId, id: req.params.id, ...parse(z.object({ note: z.string().trim().min(3).max(400), reject: z.boolean().default(false) }), req.body) }) };
  },

  "GET /adminbiz": async (ctx, req) => {
    await requireAdmin(ctx, req);
    const b = parse(z.object({ kind: z.string().max(30).optional(), q: z.string().max(60).optional() }), queryObject(req));
    return { json: await ctx.runQuery(B.adminList, { kind: b.kind || undefined, q: b.q || undefined }) };
  },
  "POST /adminbiz": async (ctx, req) => {
    const adminId = await requireAdmin(ctx, req);
    const b = parse(z.object({
      kind: z.enum(KINDS).optional(), bizCategory: z.string().max(30).optional(), bizSub: z.string().max(30).optional(), setupAnswers: z.record(z.boolean()).optional(), businessName: z.string().trim().min(2).max(100),
      category: z.string().max(40).optional(), location: z.string().max(100).optional(), ownerName: z.string().trim().min(2).max(80), ownerPhone: z.string(), ownerEmail: z.string().email().optional(), kraPin: z.string().trim().max(20).optional(),
      registrationNumber: z.string().trim().max(40).optional(), slug: SLUG.optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), groupId: z.string().max(64).optional(),
    }), req.body);
    const merchant = await ctx.runMutation(B.adminCreate, { adminId, ...b, ownerPhone: normalizePhone(b.ownerPhone) });
    return { status: 201, json: { merchant, next: "Open the Jamii Wallet: details → papers → approve" } };
  },
  "POST /adminbiz/groups": async (ctx, req) => {
    await requireAdmin(ctx, req);
    const b = parse(z.object({ name: z.string().trim().min(2).max(80), ownerPhone: z.string().optional() }), req.body);
    return { status: 201, json: await ctx.runMutation(B.addGroup, { name: b.name, ownerPhone: b.ownerPhone ? normalizePhone(b.ownerPhone) : undefined }) };
  },
  "GET /adminbiz/:id": async (ctx, req) => {
    await requireAdmin(ctx, req);
    const r = await ctx.runQuery(B.adminGet, { id: req.params.id });
    return { json: { ...r, walletBalance: r.merchant.waas_account ? await ctx.runQuery(internal.jamii.core.ledger.balanceOf, { account: r.merchant.waas_account }) : null } };
  },
  "PATCH /adminbiz/:id": async (ctx, req) => {
    const adminId = await requireAdmin(ctx, req);
    return {
      json: await ctx.runMutation(B.adminUpdate, {
        adminId, id: req.params.id, ...parse(z.object({
          status: z.enum(["pending", "active", "suspended"]).optional(), slug: SLUG.nullable().optional(), groupId: z.string().max(64).nullable().optional(), businessName: z.string().trim().min(2).max(100).optional(), kraPin: z.string().max(20).optional(),
        }), req.body)
      })
    };
  },
  // a business wallet: the details, then the papers, then an admin says yes (Admin → ID papers)
  "POST /adminbiz/:id/wallet/signup": async (ctx, req) => {
    const adminId = await requireAdmin(ctx, req);
    const b = parse(z.object({ registrationNumber: z.string().trim().min(3).max(40), kraPin: z.string().trim().min(5).max(20), directorName: z.string().trim().min(2).max(80), directorIdNumber: z.string().trim().regex(/^\d{6,10}$/, "Enter the director's ID number") }), req.body);
    const m = await ctx.runQuery(B.walletInfo, { id: req.params.id });
    const account = await ctx.runMutation(B.openWallet, { adminId, merchantId: m.id, kraPin: b.kraPin, kyc: JSON.stringify({ registrationNumber: b.registrationNumber, director: { name: b.directorName, idLast4: b.directorIdNumber.slice(-4) } }) });
    return { json: { ok: true, account, message: `Jamii Wallet ${account} is ready. Now add the papers.` } };
  },
  "POST /adminbiz/:id/wallet/kyc": async (ctx, req) => {
    const adminId = await requireAdmin(ctx, req);
    const doc = z.string().max(2_500_000).regex(/^data:(image\/(jpeg|png)|application\/pdf);base64,/, "Add every document as a photo or PDF");
    const b = parse(z.object({ businessKraPin: doc, businessRegistrationCertificate: doc, directorIdCardFront: doc, directorIdCardBack: doc, directorKraPin: doc }), req.body);
    const m = await ctx.runQuery(B.walletInfo, { id: req.params.id });
    if (!m.account) throw bad("Save the business details first");
    if (m.kyc === "kyc_submitted" || m.kyc === "approved") throw bad("The papers were already sent", "ALREADY_SENT");
    const requestId = "KYB" + randomCode(12);
    await savePapers(ctx, { requestId, area: "business", refId: m.id, name: m.name, files: [
      { label: "Business KRA PIN", data: b.businessKraPin }, { label: "Registration certificate", data: b.businessRegistrationCertificate }, { label: "Director ID front", data: b.directorIdCardFront }, { label: "Director ID back", data: b.directorIdCardBack }, { label: "Director KRA PIN", data: b.directorKraPin }] });
    await ctx.runMutation(B.walletStep, { adminId, merchantId: m.id, kycStatus: "kyc_submitted", requestId });
    await startOnboarding(ctx, { area: "business", refId: m.id, requestId, accountNumber: m.account });
    return { json: { ok: true, message: "Saved. Approve the papers in Admin → ID papers and the business opens." } };
  },
  "POST /adminbiz/:id/invites": async (ctx, req) => {
    const adminId = await requireAdmin(ctx, req);
    const b = parse(z.object({ email: z.string().email(), phone: z.string(), role: z.enum(["owner", "manager", "operator"]).default("manager"), erpRole: z.enum(["admin", "cashier", "storekeeper", "buyer", "accountant", "hr", "supervisor"]).default("admin") }), req.body);
    return { status: 201, json: await ctx.runMutation(B.invite, { adminId, id: req.params.id, email: b.email, phone: normalizePhone(b.phone), role: b.role, staffRole: b.erpRole, appUrl: appUrl(req) }) };
  },
  "DELETE /adminbiz/:id/invites/:inviteId": async (ctx, req) => ({ json: await ctx.runMutation(B.removeInvite, { adminId: await requireAdmin(ctx, req), id: req.params.id, inviteId: req.params.inviteId }) }),
  "GET /adminbiz/:id/statement": async (ctx, req) => {
    await requireAdmin(ctx, req);
    const m = await ctx.runQuery(B.walletInfo, { id: req.params.id });
    if (!m.account) throw bad("No wallet yet");
    return { json: { ok: true, items: await ctx.runQuery(internal.jamii.core.ledger.lines, { account: m.account }) } };
  },
};