/**
 * What Olefi tells us: POST /olefi/callback (convex/http.ts), signed by Olefi. If a message never comes, look() asks Olefi itself.
 * Both ways end in take(), which is safe to call more than once.
 */
import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { move } from "./ledger";
import { saveMoney, walletOwner } from "./money";
import { askStatus, type Result } from "./olefi";
import { formatKes } from "../kit";

/** Store a message from another company; false if this exact one was already handled. */
export const record = internalMutation({
  args: { source: v.string(), eventKey: v.string(), payload: v.string(), code: v.optional(v.string()), reference: v.optional(v.string()), phone: v.optional(v.string()), cents: v.optional(v.number()) },
  handler: async (ctx, a) => {
    if (await ctx.db.query("ttWebhookEvents").withIndex("by_eventKey", (q) => q.eq("eventKey", a.eventKey)).first()) return false;
    const log = a.reference ? await ctx.db.query("ttMoneyLog").withIndex("by_ref", (q) => q.eq("ref", a.reference!)).first() : null;
    await ctx.db.insert("ttWebhookEvents", { ...a, payload: a.payload.slice(0, 20000), processed: true, logId: log?._id });
    return true;
  },
});

/** Money came in that Jamii did not ask for. With a wallet number as the account it goes there; otherwise the admin sees it. */
export const stray = internalMutation({
  args: { code: v.string(), kes: v.number(), phone: v.optional(v.string()), account: v.optional(v.string()), why: v.optional(v.string()) },
  handler: async (ctx, a): Promise<null> => {
    const who = await walletOwner(ctx, a.account), mine = !!(who.userId || who.merchantId), cents = Math.round(a.kes * 100), ref = `stray:${a.code}`;
    if ((await move(ctx, { ref, from: "OLEFI", to: mine ? a.account! : "SUSPENSE", cents, kind: "in", note: a.why ?? "Not asked for" })) !== "done") return null;
    const id = await saveMoney(ctx, { ref, dir: "in", kind: mine ? "received" : "unmatched", title: mine ? "Money received" : "Not matched", cents, status: "success", why: a.why, reference: a.account, code: a.code, userId: who.userId, merchantId: who.merchantId, payeeName: who.name, payeeTo: a.account, payerPhone: a.phone, wallet: mine });
    if (who.userId) await ctx.db.insert("ttNotices", { userId: who.userId, title: `${formatKes(cents)} received`, body: "It is in your Jamii Wallet.", link: `/receipt/${id}` });
    return null;
  },
});

/** One final answer from Olefi: kept word for word, then given to the payment, top-up or payout that waits for it. */
export async function take(ctx: ActionCtx, r: Result, raw: string, source: "olefi" | "olefi-asked", tries = 0): Promise<void> {
  await ctx.runMutation(internal.jamii.core.webhooks.record, { source, eventKey: `olefi:${r.kind}:${r.ref}:${r.ok ? "ok" : "no"}:${r.code}`, payload: raw, code: r.code || undefined, reference: r.ref || undefined, phone: r.phone, cents: Math.round(r.kes * 100) });
  if (r.kind !== "C2B") { await ctx.runMutation(internal.jamii.core.moneyOut.complete, { ref: r.ref, kind: "out", success: r.ok, resultDesc: r.ok ? "Done" : r.why || "It could not be sent", providerRef: r.code }); return; }
  const why = r.ok ? "Paid" : r.why || "The payment was cancelled or did not go through";
  const p = r.ref ? await ctx.runMutation(internal.jamii.core.payments.applyResult, { checkoutRequestId: r.ref, success: r.ok, resultCode: r.ok ? "0" : "1", resultDesc: why, paidKes: r.ok ? r.kes : undefined, transactionCode: r.code || undefined }) : { ignored: "unknown payment", status: undefined };
  if (!("ignored" in p) || p.ignored !== "unknown payment") {
    // money that did not settle the payment (too little, or after it had failed) is never lost: the admin sees it
    if (r.ok && p.status === "FAILED") await ctx.runMutation(internal.jamii.core.webhooks.stray, { code: r.code, kes: r.kes, phone: r.phone, why: "ignored" in p ? "Paid after the payment had failed" : "Less than the bill" });
    return;
  }
  const known = await ctx.runQuery(internal.jamii.core.webhooks.known, { ref: r.ref });
  if (known) await ctx.runMutation(internal.jamii.core.moneyOut.complete, { ref: r.ref, kind: "in", success: r.ok, resultDesc: why, providerRef: r.code, paidKes: r.ok ? r.kes : undefined });
  // the person can pay faster than we finish writing the request down: look again a little later before calling it unknown
  else if (r.ok && r.ref.startsWith("JM") && tries < 3) await ctx.scheduler.runAfter(30_000, internal.jamii.core.webhooks.takeAgain, { result: r, raw, tries: tries + 1 });
  else if (r.ok) await ctx.runMutation(internal.jamii.core.webhooks.stray, { code: r.code, kes: r.kes, phone: r.phone, account: r.billRef });
}

const kindV = v.union(v.literal("C2B"), v.literal("B2C"), v.literal("B2B"));
export const takeAgain = internalAction({
  args: { result: v.object({ kind: kindV, ref: v.string(), ok: v.boolean(), code: v.string(), kes: v.number(), phone: v.optional(v.string()), billRef: v.optional(v.string()), why: v.string() }), raw: v.string(), tries: v.number() },
  handler: async (ctx, a): Promise<null> => { await take(ctx, a.result, a.raw, "olefi", a.tries); return null; },
});

export const known = internalQuery({ args: { ref: v.string() }, handler: async (ctx, a) => !!(a.ref && (await ctx.db.query("ttPayRequests").withIndex("by_ref", (q) => q.eq("ref", a.ref)).first())) });
/** Is anything still waiting for an answer about this reference? */
export const waiting = internalQuery({
  args: { ref: v.string() },
  handler: async (ctx, a) => {
    const p = await ctx.db.query("ttPayments").withIndex("by_checkoutRequestId", (q) => q.eq("checkoutRequestId", a.ref)).first(); if (p) return ["PENDING", "TIMEOUT"].includes(p.status);
    return (await ctx.db.query("ttPayRequests").withIndex("by_ref", (q) => q.eq("ref", a.ref)).first())?.status === "pending";
  },
});

// seconds until the next look. The last ones find an answer that comes very late.
const AGAIN_S = [20, 20, 30, 60, 60, 180, 600, 3600, 6 * 3600, 24 * 3600];
/** Ask Olefi how it ended, until it knows. */
export const look = internalAction({
  args: { ref: v.string(), kind: kindV, attempt: v.number() },
  handler: async (ctx, a): Promise<null> => {
    if (!(await ctx.runQuery(internal.jamii.core.webhooks.waiting, { ref: a.ref }))) return null;
    const wait = AGAIN_S[a.attempt];
    if (wait !== undefined) await ctx.scheduler.runAfter(wait * 1000, internal.jamii.core.webhooks.look, { ...a, attempt: a.attempt + 1 });
    const r = await askStatus(a.ref, a.kind);
    if (r) await take(ctx, r, JSON.stringify(r), "olefi-asked");
    return null;
  },
});
