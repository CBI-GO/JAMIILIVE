/**
 * Olefi (OleSwitch): the only payment company Jamii uses. The company has ONE account there, the collection account.
 * Customers' balances are Jamii Wallets in our own book (core/ledger.ts); Olefi only brings money in and sends it out.
 *
 *   collect   the PIN prompt on a phone: money comes into the collection account
 *   sendOut   money to an M-Pesa number, a till or a paybill
 *   askStatus how one of them ended, for when Olefi's message never arrived
 *
 * Every request and every message is signed (HMAC-SHA256 with OLEFI_AUTH_KEY).
 * "unsure" means no clear answer: it may have gone through, so it is NEVER sent again and never given back until Olefi says "failed".
 *
 * TEST MODE: until OLEFI_URL, OLEFI_CLIENT_ID, OLEFI_AUTH_KEY and OLEFI_ACCOUNT_CODE are saved in Convex, nothing is sent.
 * Prompts and payouts are pretended: numbers ending in 99 fail, all others work.
 */
import { env } from "../../_generated/server";
import { realPhone } from "../lib";

type Kind = "C2B" | "B2C" | "B2B";
const url = () => { const raw = (env.OLEFI_URL ?? "").trim(); if (!raw) return null; try { const u = new URL(/^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`); return u.protocol === "https:" ? u : null; } catch { return null; } };
/** Which settings are filled in (never their values). */
export const haveKeys = () => ({ url: !!url(), clientId: !!env.OLEFI_CLIENT_ID, authKey: !!env.OLEFI_AUTH_KEY, accountCode: !!(env.OLEFI_ACCOUNT_C2B || env.OLEFI_ACCOUNT_CODE), payouts: payoutsOn() });
export const isSimulated = () => !(url() && env.OLEFI_CLIENT_ID && env.OLEFI_AUTH_KEY && (env.OLEFI_ACCOUNT_C2B || env.OLEFI_ACCOUNT_CODE));
/** Real calls, but to Olefi's sandbox: no real money. */
export const isSandbox = () => !isSimulated() && (env.OLEFI_SANDBOX === "true" || /^(sb|sandbox)/.test(url()!.hostname));
export const noRealMoney = () => isSimulated() || isSandbox();
/** Olefi must first allow the account to send money out. Until then withdrawals say so, and nobody's money moves. */
const payoutsOn = () => env.OLEFI_PAYOUTS === "on";
const accountCode = (k: Kind) => (k === "C2B" ? env.OLEFI_ACCOUNT_C2B : k === "B2C" ? env.OLEFI_ACCOUNT_B2C : env.OLEFI_ACCOUNT_B2B) || `${env.OLEFI_ACCOUNT_CODE ?? ""}${k}`;

export async function hmacHex(secret: string, text: string): Promise<string> {
  const enc = new TextEncoder(), key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(text))), (x) => x.toString(16).padStart(2, "0")).join("");
}
export function same(a: string, b: string): boolean { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
const sign = (path: string, timestamp: string, nonce: string, body: string) => hmacHex(env.OLEFI_AUTH_KEY ?? "", `POST${path}${timestamp}${nonce}${body}`);

type Answer = { http: number; message: string; json: Record<string, unknown> };
/** One signed request. Null = no clear answer, and it may still have gone through. */
async function post(path: string, payload: Record<string, unknown> | null, query = ""): Promise<Answer | null> {
  const none = (why: string): null => { console.error(`olefi ${path}: ${why}`); return null; }; // never a key, a phone or an amount
  const body = payload ? JSON.stringify(payload) : "", timestamp = new Date().toISOString().replace(/\.\d{3}Z$/, "Z"), nonce = crypto.randomUUID();
  try {
    const res = await fetch(`${url()!.origin}${path}${query}`, {
      method: "POST", body, signal: AbortSignal.timeout(25_000),
      headers: { "Content-Type": "application/json", ClientId: env.OLEFI_CLIENT_ID ?? "", Timestamp: timestamp, Nonce: nonce, Signature: await sign(path, timestamp, nonce, body) },
    });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    // too busy, or a server fault that can come AFTER the money moved: that is no answer, never a refusal
    if (res.status === 429 || res.status >= 500) return none(`answer ${res.status}`);
    if (!json) return res.status >= 400 ? { http: res.status, message: "", json: {} } : none(`answer ${res.status} is not JSON`);
    const inside = Number(json.status ?? res.status); // the body has a status of its own: only 200 in both places is a yes
    if (inside === 429 || inside >= 500) return none(`answer ${inside} inside`);
    return { http: res.status === 200 && inside !== 200 ? inside : res.status, message: typeof json.message === "string" ? json.message : "", json };
  } catch (e) { return none(e instanceof Error && e.name === "TimeoutError" ? "no answer in 25 seconds" : "the address could not be reached"); }
}
export type SentState = { state: "sent" | "refused" | "unsure"; message: string };
function sentState(r: Answer | null): SentState {
  if (!r) return { state: "unsure", message: "" };
  if (r.http === 200) return { state: "sent", message: "" };
  console.error(`olefi refused: ${r.http} ${r.message.slice(0, 200)}`);
  return { state: "refused", message: (r.message || "Olefi refused the request").slice(0, 200) };
}
const callback = () => `${env.CONVEX_SITE_URL}/olefi/callback`;
export const callbackUrl = callback;

// ---------------- money in ----------------
/** What we asked for, so it can be written in the money record and later put into the right wallet. */
export type Sent = { dir: "in" | "out"; kind: string; title: string; account: string; cents: number; reference?: string; payerPhone?: string; payeeTo?: string; payeeName?: string };
const newRef = () => "JM" + crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();

/** Ask a phone to pay into a Jamii Wallet. checkoutRequestId is our own reference: Olefi repeats it in its answer. */
export async function requestIntoWallet(p: {
  receiverAccount: string; phone: string; amountKes: number; networkCode: string; reference: string; description: string; kind?: string;
}): Promise<{ accepted: boolean; checkoutRequestId?: string; message: string; sent: Sent }> {
  const amount = Math.ceil(p.amountKes); // Olefi takes whole shillings only
  const sent: Sent = { dir: "in", kind: p.kind ?? "topup", title: p.description, account: p.receiverAccount, cents: amount * 100, reference: p.reference.slice(0, 20), payerPhone: p.phone, payeeTo: p.receiverAccount };
  if (isSimulated()) return { accepted: true, checkoutRequestId: "sim_" + newRef(), message: "Simulated", sent };
  const ref = newRef();
  const r = sentState(await post("/api/v1/collect", {
    accountcode: accountCode("C2B"), merchantreference: ref, amount, currencycode: "KES", msisdn: realPhone(p.phone), billrefnumber: p.reference.slice(0, 20), description: p.description.slice(0, 40),
    initiationchannel: "STK_PUSH", completedcallbackurl: callback(), failedcallbackurl: callback(),
  }));
  if (r.state === "refused") return { accepted: false, message: "Phone payments are not working right now. No money was taken.", sent };
  return { accepted: true, checkoutRequestId: ref, message: "", sent }; // "unsure" is waited for: the prompt may be on the phone
}

// ---------------- money out ----------------
/** Where the money goes. "jamii" stays inside the book; the others leave through Olefi. */
export type Order = { account: string; cents: number; to: { kind: "jamii"; account: string } | { kind: "phone" | "till"; number: string } | { kind: "paybill"; number: string; ref: string }; note: string };
/** `order` is carried out by core/moneyOut.ts, which first takes the money out of the wallet. Nothing is sent here. */
export type PayResult = { ok: boolean; message: string; order?: Order; sent?: Sent };
const no = (message: string, sent: Sent): PayResult => ({ ok: false, message, sent });

/** From a wallet to a phone, or (channel "0") to another Jamii Wallet. */
export function sendMoney(p: { senderAccount: string; receiverNumber: string; channel: string; amountKes: number; reason: string; reference: string }): PayResult {
  const cents = Math.round(p.amountKes * 100), sent: Sent = { dir: "out", kind: /refund/i.test(p.reason) ? "refund" : "send", title: p.reason, account: p.senderAccount, cents, reference: p.reference, payeeTo: p.receiverNumber };
  if (p.channel === "BANK") return no("Money cannot be sent to a bank account yet. Send it to M-Pesa.", sent);
  if (p.channel === "0") return { ok: true, message: "", order: { account: p.senderAccount, cents, to: { kind: "jamii", account: p.receiverNumber }, note: p.reason }, sent };
  return outside({ account: p.senderAccount, cents, to: { kind: "phone", number: p.receiverNumber }, note: p.reason }, sent);
}
/** From a wallet to a paybill, a till, or (JAMII) a business's Jamii Wallet. */
export function payBill(p: { senderAccount: string; receiverMerchantCode: string; accountReference: string; amountKes: number; billerType: "PAYBILL" | "TILL" | "JAMII"; reason: string; reference: string }): PayResult {
  const cents = Math.round(p.amountKes * 100), sent: Sent = { dir: "out", kind: "bill", title: p.reason, account: p.senderAccount, cents, reference: p.reference, payeeTo: `${p.receiverMerchantCode}${p.accountReference ? ` · ${p.accountReference}` : ""}` };
  if (p.billerType === "JAMII") return { ok: true, message: "", order: { account: p.senderAccount, cents, to: { kind: "jamii", account: p.receiverMerchantCode }, note: p.reason }, sent };
  return outside({ account: p.senderAccount, cents, to: p.billerType === "TILL" ? { kind: "till", number: p.receiverMerchantCode } : { kind: "paybill", number: p.receiverMerchantCode, ref: p.accountReference }, note: p.reason }, sent);
}
/** Electricity, water, TV: paid to the company's paybill, when that number is saved in UTILITY_PAYBILLS. */
export function payUtility(p: { payerAccount: string; serviceCode: string; accountNumber: string; amountKes: number; reference: string }): PayResult {
  const cents = Math.round(p.amountKes * 100), name = NAMES.find((u) => u.code === p.serviceCode)?.name ?? p.serviceCode, sent: Sent = { dir: "out", kind: "bill", title: name, account: p.payerAccount, cents, reference: p.reference, payeeTo: p.accountNumber };
  const paybill = isSimulated() ? "000000" : paybills()[p.serviceCode];
  if (!paybill) return no(`${name} cannot be paid from Jamii yet.`, sent);
  return outside({ account: p.payerAccount, cents, to: { kind: "paybill", number: paybill, ref: p.accountNumber }, note: name }, sent);
}
function outside(order: Order, sent: Sent): PayResult {
  if (order.cents % 100) return no("M-Pesa takes whole shillings only.", sent);
  if (!isSimulated() && !payoutsOn()) return no("Sending money out of Jamii is not switched on yet. Your money stays in your Jamii Wallet.", sent);
  return { ok: true, message: "", order, sent };
}
/** Never call this twice for one reference. */
export async function sendOut(o: Order, reference: string): Promise<SentState> {
  if (o.to.kind === "jamii") throw new Error("this money stays inside Jamii");
  const kind: Kind = o.to.kind === "phone" ? "B2C" : "B2B";
  return sentState(await post(`/api/v1/${kind.toLowerCase()}`, {
    accountcode: accountCode(kind), merchantreference: reference, amount: o.cents / 100, currencycode: "KES",
    ...(kind === "B2C" ? { msisdn: realPhone(o.to.number) } : { accountnumber: o.to.number, billrefnumber: o.to.kind === "paybill" && o.to.ref ? o.to.ref : reference }),
    description: o.note.slice(0, 60), completedcallbackurl: callback(), failedcallbackurl: callback(),
  }));
}

// ---------------- what Olefi says ----------------
/** One final answer about a prompt or a payout. */
export type Result = { kind: Kind; ref: string; ok: boolean; code: string; kes: number; phone?: string; billRef?: string; why: string };
const text = (x: unknown) => (typeof x === "string" || typeof x === "number" ? String(x).trim() : "");
function readResult(b: Record<string, unknown>, asked?: Kind): Result | null {
  const state = text(b.transactionstatus).toUpperCase(), code = text(b.providerreference) || text(b.checkoutreference), amount = Number(b.amount);
  const kind = asked ?? (["C2B", "B2C", "B2B"] as const).find((k) => k === text(b.transactiontype).toUpperCase() || text(b.accountcode).toUpperCase() === accountCode(k).toUpperCase());
  if (!kind || !["SUCCESS", "FAILED"].includes(state)) return null; // MANUAL_REVIEW: Olefi's people look at it, so we keep waiting
  if (state === "SUCCESS" && !(code && amount > 0)) return null;
  return { kind, ref: text(b.merchantreference), ok: state === "SUCCESS", code, kes: Number.isFinite(amount) ? amount : 0, phone: text(b.msisdn) || undefined, billRef: text(b.billrefnumber) || undefined, why: text(b.resultdescription).slice(0, 200) };
}
/** A message sent to /olefi/callback. Null when it is not from Olefi, was changed, is older than 5 minutes, or is not final. */
export async function readCallback(headers: Headers, path: string, raw: string): Promise<Result | null> {
  const timestamp = headers.get("Timestamp") ?? "", nonce = headers.get("Nonce") ?? "";
  if (isSimulated() || !nonce || !(Math.abs(Date.now() - Date.parse(timestamp)) <= 5 * 60_000)) return null;
  if (!same(await sign(path, timestamp, nonce, raw), (headers.get("Signature") ?? "").trim().toLowerCase())) return null;
  try { return readResult(JSON.parse(raw) as Record<string, unknown>); } catch { return null; }
}
/** Ask Olefi how it ended. Null = not known yet. */
export async function askStatus(ref: string, kind: Kind): Promise<Result | null> {
  if (isSimulated()) return null;
  const r = await post("/api/v1/query", null, `?merchantreference=${encodeURIComponent(ref)}&accountcode=${encodeURIComponent(accountCode(kind))}`);
  return r?.http === 200 && text(r.json.merchantreference) === ref ? readResult(r.json, kind) : null;
}
/** Asks about a payment that does not exist: "not found" means the address, the keys and the signature are right. No money can move. */
export async function testConnection(): Promise<{ ok: boolean; message: string }> {
  if (isSimulated()) return { ok: false, message: "No Olefi keys yet" };
  const r = await post("/api/v1/query", null, `?merchantreference=JAMIITEST0&accountcode=${encodeURIComponent(accountCode("C2B"))}`);
  if (!r) return { ok: false, message: "Olefi gave no proper answer. Check OLEFI_URL." };
  if (r.http === 404 && /not found/i.test(r.message)) return { ok: true, message: "Olefi accepted the address and the keys" };
  if (r.http === 401) return { ok: false, message: "Olefi refused the keys. Check OLEFI_CLIENT_ID and OLEFI_AUTH_KEY." };
  return { ok: false, message: `Olefi answered ${r.http}: ${r.message.slice(0, 120) || "no reason given"}` };
}

// ---------------- utilities ----------------
const NAMES = [
  { code: "KPLC_PREPAID", name: "KPLC tokens (prepaid)" }, { code: "KPLC_POSTPAID", name: "KPLC bill (postpaid)" }, { code: "NAIROBI_WATER", name: "Nairobi Water" },
  { code: "DSTV", name: "DStv" }, { code: "GOTV", name: "GOtv" }, { code: "ZUKU", name: "Zuku" }, { code: "STARTIMES", name: "StarTimes" },
];
/** UTILITY_PAYBILLS: "DSTV=123456,GOTV=234567". The owner saves the numbers, so money never goes to a guessed one. */
const paybills = () => Object.fromEntries((env.UTILITY_PAYBILLS ?? "").split(",").map((x) => x.split("=").map((y) => y.trim())).filter(([k, n]) => k && /^\d{5,8}$/.test(n ?? ""))) as Record<string, string>;
export const utilities = () => NAMES.filter((u) => isSimulated() || paybills()[u.code]);

/** Test mode: numbers ending in 99 fail. */
export const simulatedSuccess = (phone: string) => !phone.endsWith("99");
