/** Shared helpers for the Jamii API (runs in the default Convex runtime). */

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
export const bad = (message: string, code = "BAD_REQUEST") => new HttpError(400, message, code);

export const nowIso = () => new Date().toISOString();
export const inMs = (ms: number) => new Date(Date.now() + ms).toISOString();

/** Kenyan numbers to 2547XXXXXXXX / 2541XXXXXXXX (same rules as server/src/lib/util.js, Kenya only). */
/**
 * One phone can have several accounts, one for each Google account. The first has the phone number itself. The others have the same
 * number and two more digits (02 to 10), so every account has its own number, wallet and history. realPhone gives the phone to send to.
 */
const JAMII_NUMBER = /^254[17]\d{8}(0[2-9]|10)?$/;
export const ACCOUNTS_PER_PHONE = 10;
export const accountNumber = (phone: string, n: number) => (n === 1 ? phone : phone + String(n).padStart(2, "0"));
export const realPhone = (p: string) => (JAMII_NUMBER.test(p) ? p.slice(0, 12) : p);

export function normalizePhone(input: string): string {
  if (!input) throw bad("Phone number is required", "PHONE_REQUIRED");
  let p = String(input).replace(/[\s\-()]/g, "");
  if (p.startsWith("+")) p = p.slice(1);
  if (JAMII_NUMBER.test(p)) return p;
  const local = p.replace(/^0/, "");
  if (JAMII_NUMBER.test("254" + local)) return "254" + local;
  throw bad("Enter a valid Kenyan phone number, e.g. 0712 345 678", "PHONE_INVALID");
}

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function randomCode(len = 10): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let s = "";
  for (let i = 0; i < len; i++) s += ALPHA[bytes[i] % ALPHA.length];
  return s;
}
export const newClientQrCode = () => "A" + randomCode(11);

const toB64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const toHex = (buf: ArrayBuffer) =>
  Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");

export const randomToken = (bytes = 32) => toB64url(crypto.getRandomValues(new Uint8Array(bytes)));
export async function sha256Hex(text: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}
/** 6-digit login code. */
export function randomDigits(n = 6): string {
  const max = 10 ** n;
  const buf = crypto.getRandomValues(new Uint32Array(1));
  return String(buf[0] % max).padStart(n, "0");
}

// PINs: PBKDF2-SHA256 with a random salt (Web Crypto, no Node needed)
const PIN_ITER = 100_000;
async function pbkdf2(pin: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: PIN_ITER },
    key,
    256,
  );
  return toHex(bits);
}
/** The usual network of a Kenyan number. People who moved networks can choose it themselves. */
export function networkOf(phone: string): string { const n = phone.replace(/^254/, ""); return /^(73|78|10|75[0-6]|762)/.test(n) ? "63903" : /^77/.test(n) ? "63907" : "63902"; }
export async function hashPin(pin: string): Promise<string> {
  const salt = randomToken(16);
  return `pbkdf2:${salt}:${await pbkdf2(pin, salt)}`;
}
export async function checkPin(pin: string, stored: string | undefined): Promise<boolean> {
  if (!stored || !/^\d{4,6}$/.test(pin)) return false;
  const [kind, salt, hash] = stored.split(":");
  if (kind !== "pbkdf2" || !salt || !hash) return false;
  const got = await pbkdf2(pin, salt);
  // constant-time compare
  let diff = got.length ^ hash.length;
  for (let i = 0; i < Math.min(got.length, hash.length); i++) diff |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

export const PIN_RE = /^\d{4,6}$/;
export const WEAK_PINS = ["0000", "1111", "1234", "12345", "123456", "4321", "2580", "000000", "111111", "654321"];

export const capsName = (...parts: Array<string | undefined>) =>
  parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim().toUpperCase() || null;

export const maskEmail = (e: string) => e.replace(/^(.{2})[^@]*(@.*)$/, "$1•••$2");