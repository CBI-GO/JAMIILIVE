/** Sends money for cover plans and co-op payouts. */
import { v } from "convex/values";
import { internal } from "../../_generated/api";
import { internalAction } from "../../_generated/server";
import type { ActionCtx } from "../../_generated/server";
import { startMoneyOut } from "../core/moneyOut";
import * as olefi from "../core/olefi";
import type { Out } from "./data";

/** From the member's own wallet to the insurer's or fund's own code. */
export const payPlan = (ctx: ActionCtx, o: Out) => startMoneyOut(ctx, { area: "cover", refId: o.refId, send: (reference) => olefi.payBill({ senderAccount: o.senderAccount, receiverMerchantCode: o.payCode, accountReference: o.accountReference, amountKes: o.amountKes, billerType: o.payType, reason: o.reason, reference }) });
export const collect = internalAction({ args: {}, handler: async (ctx): Promise<null> => { const due = await ctx.runMutation(internal.jamii.cover.data.dueToday, {}); for (const o of due) await payPlan(ctx, o); if (due.length >= 100) await ctx.scheduler.runAfter(2000, internal.jamii.cover.daily.collect, {}); return null; } });
/** One send per farmer, 40 at a time. */
export const sendLines = internalAction({ args: { account: v.string(), reason: v.string(), out: v.array(v.object({ refId: v.string(), receiverNumber: v.string(), amountKes: v.number() })) }, handler: async (ctx, a): Promise<null> => { for (const o of a.out.slice(0, 40)) await startMoneyOut(ctx, { area: "cover", refId: o.refId, send: (reference) => olefi.sendMoney({ senderAccount: a.account, receiverNumber: o.receiverNumber, channel: "63902", amountKes: o.amountKes, reason: a.reason, reference }) }); if (a.out.length > 40) await ctx.scheduler.runAfter(500, internal.jamii.cover.daily.sendLines, { ...a, out: a.out.slice(40) }); return null; } });