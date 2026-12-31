/** Jamii "wallet" HTTP routes: own wallet, "Allow" requests, saved bills, my payments, tickets, children's cards, complaints. */
import { z } from "zod";
import { env } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import type { Handler, Req, Routes } from "../kit";
import { orFail, parse, queryObject, requireMerchant, requireUser, toCents } from "../kit";
import { HttpError, bad, networkOf, normalizePhone, randomCode } from "../lib";
import { checkCode, sendCode } from "../core/codes";
import { startOnboarding, watchMoneyIn } from "../core/moneyOut";
import { savePapers } from "../core/papers";
import { modeNow } from "../core/ledger";
import * as olefi from "../core/olefi";
import { decide } from "./approvals";
import { familyRoutes } from "./familyRoutes";
import { checkMyPin, howShape, paySavedBill, sendOut } from "./pay";

const CODE = z.string().regex(/^\d{4,8}$/, "Enter the code");
const MONEY = ["owner", "manager"];
const billShape = z.object({
  nickname: z.string().trim().min(2).max(40), kind: z.enum(["jamii", "paybill", "till", "utility"]), merchantId: z.string().max(64).optional(),
  accountRef: z.string().trim().max(40).optional(), paybill: z.string().trim().regex(/^\d{5,8}$/, "Enter the paybill or till number").optional(), serviceCode: z.string().max(30).optional(),
  defaultAmount: z.number().positive().max(500000).nullable().optional(), paySource: z.enum(["ask", "wallet", "mpesa"]).optional(),
});
function checkBill(b: z.infer<typeof billShape>) {
  if (b.kind === "jamii" && !b.merchantId) throw bad("Choose the business");
  if (["paybill", "till"].includes(b.kind) && !b.paybill) throw bad("Enter the paybill or till number");
  if (b.kind === "utility" && (!b.serviceCode || !b.accountRef)) throw bad("Choose the service and enter the account / meter number");
  const { defaultAmount, paySource, ...rest } = b;
  return { ...rest, defaultCents: defaultAmount ? toCents(defaultAmount) : undefined, paySource: paySource ?? "ask" };
}
/** The app's own address, for links in WhatsApp and QR codes. */
export const appUrl = (req: Req) => (env.APP_URL || req.headers.get("origin") || "").replace(/\/$/, "");
const D = internal.jamii.wallet.data;
const C = internal.jamii.wallet.customer;
const wallet = async (ctx: ActionCtx, req: Req) => ctx.runQuery(D.me, { userId: await requireUser(ctx, req) });

const depShape = z.object({
  name: z.string().trim().min(2).max(80), relation: z.enum(["child", "parent", "other"]).optional(), maxPerTxn: z.number().positive().max(50000).optional(),
  dailyLimit: z.number().positive().max(100000).optional(), attendanceSms: z.boolean().optional(), photo: z.string().max(400000).optional(), photoConsent: z.boolean().optional(),
});
const photoOk = (b: { photo?: string; photoConsent?: boolean }) => { if (b.photo && b.photoConsent !== true) throw bad("Confirm consent for the photo"); };

const complaint: Handler = async (ctx, req) => {
  const userId = await requireUser(ctx, req);
  const { message } = parse(z.object({ message: z.string().trim().min(5).max(1000) }), req.body);
  return { status: 201, json: await ctx.runMutation(C.feedback, { userId, paymentId: req.params.id, kind: "complaint", message }) };
};

export const routes: Routes = {
  ...familyRoutes,
  "GET /w/home": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const [home, extra, approvals, me] = await Promise.all([
      ctx.runQuery(internal.jamii.client.home, { userId }), ctx.runQuery(D.homeExtras, { userId }),
      ctx.runQuery(internal.jamii.wallet.approvals.pending, { userId }), ctx.runQuery(D.me, { userId }),
    ]);
    const balance = me.waasAccount && me.waasStatus === "active" ? await ctx.runQuery(internal.jamii.core.ledger.balanceOf, { account: me.waasAccount }) : null;
    return { json: { mode: modeNow(), ...home, ...extra, approvals, balance, nopinEnabled: true, utilities: olefi.utilities(), collectionBase: `${appUrl(req)}/p/m/` } };
  },

  // ---- own Jamii Wallet ----
  "POST /w/wallet/start": async (ctx, req) => ({ json: { ok: true, account: await ctx.runMutation(D.openWallet, { userId: await requireUser(ctx, req) }) } }),
  "POST /w/wallet/kyc": async (ctx, req) => {
    if (!(JSON.parse(await ctx.runQuery(internal.jamii.phone.sim.get, { key: "GET /id/open", params: {}, query: {}, bodyJson: "", appUrl: "" })) as { open: boolean }).open) throw bad("ID checks are not open yet. Everything else in your account works.", "ID_CLOSED");
    const img = z.string().max(600000).regex(/^data:image\/(jpeg|png|webp);base64,/, "Add a photo");
    const b = parse(z.object({ idNumber: z.string().trim().regex(/^\d{6,10}$/, "Enter your ID number"), photo: img, front: img, back: img }), req.body);
    const me = await wallet(ctx, req);
    if (me.waasStatus !== "active") throw bad("Open your wallet first", "NEED_WALLET");
    if (["submitted", "verified"].includes(me.kyc)) throw bad(me.kyc === "verified" ? "Your ID is already verified" : "Your ID is already being checked", "ALREADY_SENT");
    const requestId = "KYC" + randomCode(12);
    await savePapers(ctx, { requestId, area: "wallet", refId: me.id, name: me.verifiedName ?? me.name, phone: me.phone, idNumber: b.idNumber, files: [{ label: "Selfie", data: b.photo }, { label: "ID front", data: b.front }, { label: "ID back", data: b.back }] });
    await ctx.runMutation(D.setWallet, { userId: me.id, requestId, kyc: "submitted" });
    await startOnboarding(ctx, { area: "wallet", refId: me.id, requestId, accountNumber: me.waasAccount ?? undefined });
    return { json: { ok: true, message: "Sent. We will tell you when your ID is checked." } };
  },
  // ---- activity and receipts ----
  "GET /w/activity": async (ctx, req) => {
    const userId = await requireUser(ctx, req), q = parse(z.object({ before: z.coerce.number().optional(), wallet: z.enum(["1"]).optional() }), queryObject(req));
    return { json: await ctx.runQuery(D.activity, { userId, before: q.before, walletOnly: q.wallet === "1" }) };
  },
  "GET /w/activity/:id": async (ctx, req) => ({ json: await ctx.runQuery(D.receipt, { userId: await requireUser(ctx, req), id: req.params.id }) }),
  "POST /w/wallet/topup": async (ctx, req) => {
    const { amount, phone: other, network } = parse(z.object({ amount: z.number().min(10).max(150000), phone: z.string().max(20).optional(), network: howShape.network }), req.body);
    const me = await wallet(ctx, req), phone = other ? normalizePhone(other) : me.phone;
    if (!me.waasAccount || me.waasStatus !== "active") throw bad("Open your wallet first", "NEED_WALLET");
    if (phone !== me.phone) await ctx.runMutation(internal.jamii.wallet.pay.askOther, { userId: me.id, phone });
    const r = await olefi.requestIntoWallet({
      receiverAccount: me.waasAccount, phone, amountKes: amount, networkCode: network ?? (phone === me.phone && me.networkCode !== "0" ? me.networkCode : networkOf(phone)), reference: "TU" + randomCode(8), description: phone === me.phone ? "Wallet top-up" : `Top-up for ${me.name}`.slice(0, 60),
    });
    if (!r.accepted || !r.checkoutRequestId) throw bad(r.message || "Could not send the prompt", "PROMPT_FAILED");
    const activityId = await watchMoneyIn(ctx, { area: "wallet", refId: `topup:${me.id}`, checkoutRequestId: r.checkoutRequestId, phone, sent: r.sent });
    return { json: { ok: true, message: "Check the phone and enter the M-Pesa PIN", activityId, phone } };
  },

  // ---- send money, or take it out ----
  "GET /w/send/who": async (ctx, req) => { const userId = await requireUser(ctx, req), { phone } = parse(z.object({ phone: z.string().min(9).max(20) }), queryObject(req)); return { json: await ctx.runQuery(internal.jamii.wallet.pay.who, { userId, phone: normalizePhone(phone) }) }; },
  "GET /w/send/last": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.wallet.pay.lastSends, { userId: await requireUser(ctx, req) }) }),
  "POST /w/send": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ phone: z.string().min(9).max(20), amount: z.number().min(10).max(150000), how: z.enum(["wallet", "mobile"]), network: howShape.network, note: z.string().trim().max(60).optional(), pin: howShape.pin }), req.body);
    return { status: 201, json: await sendOut(ctx, userId, b) };
  },
  "GET /w/send/:id": async (ctx, req) => ({ json: await ctx.runQuery(internal.jamii.wallet.pay.sendOne, { userId: await requireUser(ctx, req), id: req.params.id }) }),

  // ---- how I pay: the no-PIN amount, and the number that gets the prompts ----
  "PUT /w/prefs": async (ctx, req) => {
    const userId = await requireUser(ctx, req), { pin, payPhone, ...b } = parse(z.object({ paySource: z.enum(["ask", "wallet", "mpesa"]).optional(), nopinLimit: z.number().int().min(0).max(2000).optional(), nopinDaily: z.number().int().min(0).max(10000).optional(), nopinConsent: z.boolean().optional(), payPhone: z.null().optional(), pin: howShape.pin }), req.body);
    if (b.nopinConsent) await checkMyPin(ctx, userId, 0, pin, true); // turning it on, or making it higher, needs the PIN
    else if (b.nopinLimit || b.nopinDaily) throw bad("Turn it on with your PIN", "MY_PIN");
    return { json: await ctx.runMutation(internal.jamii.safety.setPrefs, { userId, ...b, payPhone }) };
  },
  "POST /w/pay-phone": async (ctx, req) => {
    const me = await wallet(ctx, req), b = parse(z.object({ phone: z.string().max(20), code: CODE.optional() }), req.body), phone = normalizePhone(b.phone);
    if (phone === me.phone) throw bad("This is already your number");
    if (!b.code) return { json: { sent: true, ...(await sendCode(ctx, phone, `payphone:${me.id}`, (c) => `Jamii: ${me.name} wants to get their payment prompts on this number. If you agree, give them the code ${c}. You can ignore this WhatsApp.`)) } };
    await checkCode(ctx, phone, `payphone:${me.id}`, b.code);
    return { json: await ctx.runMutation(internal.jamii.safety.setPrefs, { userId: me.id, payPhone: phone }) };
  },

  // ---- "Allow" requests ----
  "GET /w/approvals": async (ctx, req) => ({ json: { items: await ctx.runQuery(internal.jamii.wallet.approvals.pending, { userId: await requireUser(ctx, req) }) } }),
  "POST /w/approvals/:id": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const { decision, payPhone, network, pin } = parse(z.object({ decision: z.enum(["allow", "mpesa", "decline"]), ...howShape }), req.body), phone = payPhone ? normalizePhone(payPhone) : undefined;
    if (phone && decision === "mpesa") await ctx.runMutation(internal.jamii.wallet.pay.askOther, { userId, phone });
    return { json: await decide(ctx, req.params.id, userId, decision, { pin, phone, networkCode: network }) };
  },
  "GET /w/payments/:id": async (ctx, req) => {
    const p = await ctx.runQuery(internal.jamii.core.payments.get, { paymentId: req.params.id, userId: await requireUser(ctx, req) });
    if (!p) throw new HttpError(404, "Payment not found", "NOT_FOUND");
    return { json: { payment: { id: p.id, status: p.status, amount: p.amount, transaction_code: p.transactionCode, result_desc: p.resultDesc } } };
  },

  // ---- saved bills ----
  "GET /w/billers": async (ctx, req) => {
    await requireUser(ctx, req);
    return { json: { items: await ctx.runQuery(D.billers, parse(z.object({ q: z.string().trim().min(2).max(40) }), queryObject(req))) } };
  },
  "POST /w/bills": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    return { status: 201, json: await ctx.runMutation(D.addBill, { userId, ...checkBill(parse(billShape, req.body)) }) };
  },
  "PATCH /w/bills/:id": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(billShape.partial(), req.body);
    return { json: await ctx.runMutation(D.editBill, { userId, id: req.params.id, nickname: b.nickname, accountRef: b.accountRef, paySource: b.paySource, defaultCents: b.defaultAmount ? toCents(b.defaultAmount) : undefined }) };
  },
  "DELETE /w/bills/:id": async (ctx, req) => ({ json: await ctx.runMutation(D.editBill, { userId: await requireUser(ctx, req), id: req.params.id, remove: true }) }),
  "POST /w/bills/:id/pay": async (ctx, req) => {
    const createdBy = await requireUser(ctx, req);
    const { amount, source, ...how } = parse(z.object({ amount: z.number().positive().max(500000), source: z.enum(["wallet", "mpesa"]), ...howShape }), req.body);
    return { status: 201, json: await paySavedBill(ctx, { savedBillId: req.params.id, createdBy, amount, source, how }) };
  },
  "GET /w/bills/history": async (ctx, req) => ({ json: { items: await ctx.runQuery(D.history, { userId: await requireUser(ctx, req) }) } }),

  // ---- temporary collections ----
  "POST /w/collections": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({
      title: z.string().trim().min(3).max(60), amount: z.number().positive().max(250000).nullable().optional(), endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), description: z.string().max(300).optional(),
    }), req.body);
    const day = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);
    if (b.endsOn < day(Date.now())) throw bad("Choose an end date from today");
    if (b.endsOn > day(Date.now() + 90 * 864e5)) throw bad("A temporary collection can run for up to 90 days");
    const r = await ctx.runMutation(D.createCollection, { userId, title: b.title, cents: b.amount ? toCents(b.amount) : undefined, endsOn: b.endsOn, description: b.description });
    return { status: 201, json: { id: r.id, sessionId: r.sessionId, url: `${appUrl(req)}/p/m/${r.tillCode}?s=${r.sessionId}` } };
  },
  "POST /w/collections/:id/close": async (ctx, req) => ({ json: await ctx.runMutation(D.myCollection, { userId: await requireUser(ctx, req), id: req.params.id, close: true }) }),
  "GET /w/collections/:id": async (ctx, req) => ({ json: await ctx.runMutation(D.myCollection, { userId: await requireUser(ctx, req), id: req.params.id, close: false }) }),

  // ---- a business paying its own bills ----
  "GET /mw/bills": async (ctx, req) => {
    const m = await requireMerchant(ctx, req);
    return { json: { ...(await ctx.runQuery(D.businessBills, { merchantId: m.merchantId })), utilities: olefi.utilities() } };
  },
  "POST /mw/bills": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MONEY);
    return { status: 201, json: await ctx.runMutation(D.addBill, { ownerMerchantId: m.merchantId, ...checkBill(parse(billShape, req.body)), paySource: "wallet" }) };
  },
  "POST /mw/bills/otp": async (ctx, req) => {
    await requireMerchant(ctx, req, MONEY);
    const me = await wallet(ctx, req);
    return { json: { ok: true, ...(await sendCode(ctx, me.phone, "wallet_withdraw", (c) => `Jamii: code ${c} to pay a bill from your business wallet. Never share it.`)) } };
  },
  "POST /mw/bills/:id/pay": async (ctx, req) => {
    const m = await requireMerchant(ctx, req, MONEY);
    const b = parse(z.object({ amount: z.number().positive().max(1000000), code: CODE }), req.body);
    const me = await wallet(ctx, req);
    await checkCode(ctx, me.phone, "wallet_withdraw", b.code);
    return { status: 201, json: await paySavedBill(ctx, { savedBillId: req.params.id, createdBy: m.userId, ownerMerchantId: m.merchantId, amount: b.amount, source: "wallet" }) };
  },

  // ---- my payments, businesses, tickets ----
  "GET /client/profile": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const p = await ctx.runQuery(internal.jamii.client.profile, { userId });
    return { json: { ...p, client: { ...p.client, spentToday: await ctx.runQuery(C.spentToday, { userId }) } } };
  },
  "GET /client/payments": async (ctx, req) => ({ json: await ctx.runQuery(C.payments, { userId: await requireUser(ctx, req) }) }),
  "GET /client/merchants": async (ctx, req) => ({ json: await ctx.runQuery(C.merchants, { userId: await requireUser(ctx, req) }) }),
  "GET /client/tickets": async (ctx, req) => ({ json: await ctx.runQuery(C.tickets, { userId: await requireUser(ctx, req) }) }),
  "POST /client/tickets/:ticketNo/transfer": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({ phone: z.string(), name: z.string().trim().max(80).optional() }), req.body);
    return { json: await ctx.runMutation(C.transferTicket, { userId, ticketNo: req.params.ticketNo, phone: normalizePhone(b.phone), name: b.name, appUrl: appUrl(req) }) };
  },

  // ---- children's cards ----
  "GET /client/dependents": async (ctx, req) => ({ json: await ctx.runQuery(C.dependents, { userId: await requireUser(ctx, req) }) }),
  "POST /client/dependents": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(depShape, req.body);
    photoOk(b);
    return {
      status: 201, json: await ctx.runMutation(C.addDependent, {
        userId, name: b.name, relation: b.relation ?? "child", maxPerTxn: b.maxPerTxn ?? 300, dailyLimit: b.dailyLimit ?? 1000, attendanceSms: b.attendanceSms ?? true, photo: b.photo || undefined,
      })
    };
  },
  "PATCH /client/dependents/:id": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const { photoConsent, ...b } = parse(depShape.partial().extend({ status: z.enum(["active", "paused"]).optional(), removePhoto: z.boolean().optional() }), req.body);
    photoOk({ photo: b.photo, photoConsent });
    return { json: await ctx.runMutation(C.editDependent, { userId, id: req.params.id, ...b }) };
  },
  "POST /client/dependents/:id/new-card": async (ctx, req) => ({ json: await ctx.runMutation(C.editDependent, { userId: await requireUser(ctx, req), id: req.params.id, newCard: true }) }),
  "DELETE /client/dependents/:id": async (ctx, req) => ({ json: await ctx.runMutation(C.editDependent, { userId: await requireUser(ctx, req), id: req.params.id, status: "removed" }) }),
  "GET /client/dependents/:id/attendance": async (ctx, req) => ({ json: await ctx.runQuery(C.attendance, { userId: await requireUser(ctx, req), id: req.params.id }) }),

  // ---- repeat payments, reviews, complaints ----
  "GET /client/mandates": async (ctx, req) => ({ json: await ctx.runQuery(C.mandates, { userId: await requireUser(ctx, req) }) }),
  "POST /client/mandates/:id/cancel": async (ctx, req) => ({ json: await ctx.runMutation(C.cancelMandate, { userId: await requireUser(ctx, req), id: req.params.id }) }),
  "POST /client/payments/:id/review": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const b = parse(z.object({ rating: z.number().int().min(1).max(5), message: z.string().trim().max(500).optional() }), req.body);
    return { json: orFail(await ctx.runMutation(C.feedback, { userId, paymentId: req.params.id, kind: "review", ...b })) };
  },
  "POST /client/payments/:id/complaint": complaint,
  "GET /client/complaints": async (ctx, req) => ({ json: { complaints: await ctx.runQuery(C.complaints, { userId: await requireUser(ctx, req) }) } }),
  "GET /me/disputes": async (ctx, req) => ({ json: { items: await ctx.runQuery(C.complaints, { userId: await requireUser(ctx, req) }) } }),
  "POST /me/disputes": async (ctx, req) => {
    const { paymentId } = parse(z.object({ paymentId: z.string().min(5).max(64) }), req.body);
    const r = await complaint(ctx, { ...req, params: { id: paymentId } });
    return { ...r, json: { ...(r.json as object), note: "The business has 3 days to answer. After that Jamii support takes over." } };
  },

  // ---- statement and receipt search ----
  "GET /me/statement": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    return { json: await ctx.runQuery(C.statement, { userId, ...parse(z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) }), queryObject(req)) }) };
  },
  "GET /me/search": async (ctx, req) => {
    const userId = await requireUser(ctx, req);
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
    const num = z.coerce.number().optional();
    const clean = Object.fromEntries(Object.entries(queryObject(req)).filter(([, x]) => x !== ""));
    return { json: await ctx.runQuery(C.search, { userId, ...parse(z.object({ q: z.string().max(60).optional(), from: day, to: day, min: num, max: num }), clean) }) };
  },
};