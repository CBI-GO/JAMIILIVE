/** Olefi answered: an insurance instalment or a farmer's payment went through, or not. */
import { v } from "convex/values";
import { internalMutation } from "../../_generated/server";
import { lineDone, planPaid } from "./data";

export const onMoneyOut = internalMutation({
  args: { reference: v.string(), success: v.boolean(), resultDesc: v.string(), providerRef: v.string(), refId: v.string() },
  handler: async (ctx, a): Promise<null> => { const [what, id] = a.refId.split(":"), ref = a.providerRef || a.reference; if (what === "plan") await planPaid(ctx, id, a.success, a.resultDesc, ref); if (what === "line") await lineDone(ctx, id, a.success, a.resultDesc, ref); return null; },
});