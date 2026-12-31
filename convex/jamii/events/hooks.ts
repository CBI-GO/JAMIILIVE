/** Money for a group of tickets arrived, or the prompt failed. */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import { groupPaid } from "./data";

export const onPayment = internalMutation({
  args: { paymentId: v.id("ttPayments"), status: v.string(), refKind: v.string(), refId: v.string() },
  handler: async (ctx, a): Promise<null> => { const id = a.refKind === "events:group" ? ctx.db.normalizeId("ttEventsGroups", a.refId) : null; if (id) await groupPaid(ctx, id, a.status === "SUCCESS"); return null; },
});