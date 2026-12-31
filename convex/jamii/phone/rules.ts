/** Calls to normal phones, the parts without the database: reading a number, its price, and which phone company takes the call. */
import { networkOf } from "../lib";

export const NETWORKS = ["safaricom", "airtel", "telkom", "landline", "abroad"] as const;
export type Network = (typeof NETWORKS)[number];
export type Dialled = { ok: true; number: string; network: Network } | { ok: false; code: "EMERGENCY" | "PREMIUM" | "BAD_NUMBER"; message: string };

/** "0712 345 678", "+254712345678", "00447…" → digits with the country in front. */
export function readNumber(input: string): Dialled {
  let d = input.replace(/[\s\-().]/g, "");
  if (/^(999|112|911|1199|116)$/.test(d)) return { ok: false, code: "EMERGENCY", message: "For an emergency call from your phone's own dial pad. Ji Chat cannot call emergency numbers yet." };
  const abroad = /^(\+|00)/.test(d);
  d = d.replace(/^(\+|00)/, "");
  if (!/^\d{3,15}$/.test(d)) return { ok: false, code: "BAD_NUMBER", message: "Check the number, e.g. 0712 345 678 or +44 20 7946 0000" };
  if (!abroad && !(d.startsWith("254") && d.length >= 11)) {
    if (!/^0?[1-9]\d{6,9}$/.test(d)) return { ok: false, code: "BAD_NUMBER", message: "Check the number. For another country start with +" };
    d = "254" + d.replace(/^0/, "");
  }
  if (d.startsWith("254")) {
    const n = d.slice(3).replace(/^0/, "");
    if (/^9/.test(n)) return { ok: false, code: "PREMIUM", message: "Ji Chat does not call 0900 numbers, because they cost a lot" };
    if (/^[71]\d{8}$/.test(n)) return { ok: true, number: "254" + n, network: ({ "63902": "safaricom", "63903": "airtel", "63907": "telkom" } as const)[networkOf("254" + n) as "63902"] };
    if (/^[2-68]\d{6,8}$/.test(n)) return { ok: true, number: "254" + n, network: "landline" };
    return { ok: false, code: "BAD_NUMBER", message: "Check the number, e.g. 0712 345 678" };
  }
  return d.length >= 8 && !d.startsWith("0") ? { ok: true, number: d, network: "abroad" } : { ok: false, code: "BAD_NUMBER", message: "Check the number and the country code" };
}
export const showNumber = (n: string) => (/^254\d{9}$/.test(n) ? `0${n.slice(3, 6)} ${n.slice(6, 9)} ${n.slice(9)}` : n.startsWith("254") ? "0" + n.slice(3) : "+" + n);

export type Rate = { prefix: string; name: string; cents: number; on: boolean };
/** Until the owner saves other prices: Kenya only. */
export const FIRST_RATES: Rate[] = [{ prefix: "254", name: "Kenya", cents: 400, on: true }];
/** The longest prefix wins, also when it is switched off: that is how one expensive area is closed. */
export const rateFor = (rates: Rate[], number: string) => {
  const r = rates.filter((x) => number.startsWith(x.prefix)).sort((a, b) => b.prefix.length - a.prefix.length)[0];
  return r?.on ? r : null;
};
/** The cheapest phone company that is on and serves this network. */
export const pickTrunk = <T extends { on: boolean; serves: string[]; costCents: number }>(trunks: T[], network: Network): T | null =>
  trunks.filter((t) => t.on && t.serves.includes(network)).sort((a, b) => a.costCents - b.costCents)[0] ?? null;
/** By the second, rounded up to a whole cent, never more than was put aside. */
export const priceOf = (seconds: number, rateCents: number, holdCents: number) => Math.min(holdCents, Math.ceil((Math.max(0, seconds) * rateCents) / 60));
