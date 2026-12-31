/** The booking rules: Jamii's share, cancelling, deposits and the terms people agree to. Admins change every one of them. */
import type { QueryCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";

const HOUR = 3600_000;
export type Rule = { freeHours: number; latePct: number; lastHours: number; lastPct: number; lastOk: boolean };
export type Rules = Omit<Doc<"ttBookRules">, "_id" | "_creationTime" | "byId">;
export const START: Rules = {
  share: 5, freeHours: 24, latePct: 3, lastHours: 24, lastPct: 20, lastOk: true, feeTo: "business", depMin: 10, depMax: 50, version: 1,
  terms: "1. The booking is between you and the business. Jamii takes the payment, holds it safely and helps when something goes wrong.\n2. You pay the full price shown before you pay. The business is paid after the service.\n3. If the business cancels, or the service does not happen, all your money comes back.\n4. If you cancel, the cancelling rule shown on this page applies. If you do not come, it counts as cancelling on the last day.\n5. Come on time with your booking code. The house rules of the business also apply.\n6. Tell Jamii about a problem within 24 hours after the service. Until Jamii has decided, the money stays safe.\n7. Never pay a business outside Jamii for a Jamii booking.",
  byCat: {
    home: "Jamii only books the viewing. Never pay a deposit or rent before you have seen the place, checked the owner and signed. Jamii takes no payment for homes and land.",
    soon: "You pay a deposit now and the rest when the product is ready. If it does not come, the deposit comes back.",
    health: "This is not for emergencies. In an emergency call 999 or 112, or go to the nearest hospital.",
    car: "The driver needs a valid licence and ID. The business may ask you to sign its own hire agreement.",
    tour: "Tell the guide about health conditions before you go. Follow the guide's safety instructions.",
  },
};
export const rulesNow = async (ctx: QueryCtx): Promise<Rules> => (await ctx.db.query("ttBookRules").first()) ?? START;
export const ruleOf = (r: Rules): Rule => ({ freeHours: r.freeHours, latePct: r.latePct, lastHours: r.lastHours, lastPct: r.lastPct, lastOk: r.lastOk });

/** What cancelling costs now: the last hours before it starts come first, then the free time after booking, then the small fee. */
export function cancelCost(rule: Rule, bookedAt: number, startsAt: number, now: number): { ok: boolean; pct: number } {
  if (now >= startsAt) return { ok: false, pct: 100 };
  if (startsAt - now <= rule.lastHours * HOUR) return { ok: rule.lastOk, pct: rule.lastPct };
  return { ok: true, pct: now - bookedAt <= rule.freeHours * HOUR ? 0 : rule.latePct };
}
/** The rule in words, for one booking. */
export function ruleLines(r: Rule, startsAt: number | null, now: number): string[] {
  const last = r.lastOk ? `In the last ${r.lastHours} hours before it starts, cancelling costs ${r.lastPct}%.` : `In the last ${r.lastHours} hours before it starts you cannot cancel.`;
  if (startsAt !== null && startsAt - now <= r.lastHours * HOUR) return [`It starts within ${r.lastHours} hours. ${r.lastOk ? `Cancelling costs ${r.lastPct}% from now on.` : "You cannot cancel it."}`];
  return [`Cancel free within ${r.freeHours} hours after you book.`, `After that, cancelling costs ${r.latePct}%.`, last];
}
