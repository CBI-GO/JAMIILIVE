/**
 * When a payment ends, tell the area that started it.
 * A payment with refKind "<area>:<thing>" calls the internal mutation `onPayment` exported from
 * convex/jamii/<area>/hooks.ts with { paymentId, status, refKind, refId }. No shared list to edit:
 * an area that sets refKind must export that hook.
 */
import { makeFunctionReference } from "convex/server";
import type { MutationCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";

export type PaymentHookArgs = { paymentId: Id<"ttPayments">; status: string; refKind: string; refId: string };

const AREA_RE = /^[a-z][a-zA-Z0-9]{1,30}$/;

export async function scheduleHook(ctx: MutationCtx, p: Doc<"ttPayments">, status: "SUCCESS" | "FAILED" | "TIMEOUT") {
  if (!p.refKind) return;
  const area = p.refKind.split(":")[0];
  if (!AREA_RE.test(area)) return;
  const ref = makeFunctionReference<"mutation", PaymentHookArgs, unknown>(`jamii/${area}/hooks:onPayment`);
  await ctx.scheduler.runAfter(0, ref, { paymentId: p._id, status, refKind: p.refKind, refId: p.refId ?? "" });
}
