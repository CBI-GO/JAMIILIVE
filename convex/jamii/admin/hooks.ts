/** Olefi answered: an agent's commission or a referral reward left Jamii's own wallet, or it did not. */
import { v } from "convex/values";
import { internal } from "../../_generated/api";
import { internalMutation } from "../../_generated/server";

export const onMoneyOut = internalMutation({
  args: { reference: v.string(), success: v.boolean(), resultDesc: v.string(), providerRef: v.string(), refId: v.string() },
  handler: async (ctx, a): Promise<null> => { await ctx.runMutation(internal.jamii.admin.office.rewardDone, { refId: a.refId, success: a.success, ref: a.providerRef || a.reference }); return null; },
});