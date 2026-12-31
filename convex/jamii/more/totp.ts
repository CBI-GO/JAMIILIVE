/** Codes of an authenticator app (RFC 6238: SHA-1, 6 digits, 30 seconds). */
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function newSecret(): string { return [...crypto.getRandomValues(new Uint8Array(32))].map((b) => ABC[b % 32]).join(""); }
function bytes(secret: string) { const out: number[] = []; let bits = 0, n = 0; for (const c of secret) { n = (n << 5) | ABC.indexOf(c); bits += 5; if (bits >= 8) { bits -= 8; out.push((n >> bits) & 255); n &= (1 << bits) - 1; } } return new Uint8Array(out); }
export async function codeAt(secret: string, step: number): Promise<string> {
  const key = await crypto.subtle.importKey("raw", bytes(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]), msg = new Uint8Array(8); new DataView(msg.buffer).setUint32(4, step);
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg)), o = h[19] & 15; return String((((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1_000_000).padStart(6, "0");
}
/** Which 30 seconds the code belongs to (the one before and after also count, for slow clocks), or null. */
export async function stepOf(secret: string, code: string): Promise<number | null> { const now = Math.floor(Date.now() / 30_000); for (const d of [0, -1, 1]) if (secret && (await codeAt(secret, now + d)) === code) return now + d; return null; }