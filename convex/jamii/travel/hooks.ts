/** A seat was paid, or the prompt failed. */
import { v } from "convex/values";
import { env, internalMutation } from "../../_generated/server";
import { fareResult } from "./seats";

export const onPayment = internalMutation({
  args: { paymentId: v.id("ttPayments"), status: v.string(), refKind: v.string(), refId: v.string() },
  handler: async (ctx, a): Promise<null> => {
    const id = a.refKind === "travel:booking" ? ctx.db.normalizeId("ttTravelBookings", a.refId) : null, b = id ? await ctx.db.get("ttTravelBookings", id) : null;
    if (b) await fareResult(ctx, b, a.status === "SUCCESS", (env.APP_URL ?? "").replace(/\/$/, ""));
    return null;
  },
});