import { afterEach, beforeEach, expect, test } from "vitest";
import { movesMoney, setAgreedTo, setAsk, termsFirst } from "./agreed.js";

const kept = new Map();
beforeEach(() => { kept.clear(); globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }; });
afterEach(() => setAsk(null));

test("payments pass the gate, other saves do not", () => {
  for (const p of ["/w/send", "/w/wallet/topup", "/w/bills/abc/pay", "/mw/bills/inbox/X1/pay", "/bills/public/t/QR1/pay", "/pay/start", "/rides", "/parcels", "/market/orders/checkout", "/market/auctions/a1/bid", "/travel/trips/t1/book", "/social/events/e1/join", "/portal/school/pay", "/adverts"]) expect(movesMoney("POST", p), p).toBe(true);
  for (const p of ["/rides/quote", "/parcels/quote", "/social/g/g1/join", "/book/item/i1/book", "/merchant/lots/l1/exit/pay", "/chat/lists/l1/send", "/adverts/hit/a1"]) expect(movesMoney("POST", p), p).toBe(false);
  expect(movesMoney("GET", "/rides")).toBe(false);
});
test("asked once, and no means no", async () => {
  let asked = 0, say = false; setAsk(async () => { asked++; return say; });
  expect(await termsFirst()).toBe(false); expect(await termsFirst()).toBe(false); expect(asked).toBe(2);
  say = true; expect(await termsFirst()).toBe(true); expect(await termsFirst()).toBe(true); expect(asked).toBe(3);
  kept.clear(); setAgreedTo("market", true); expect(await termsFirst()).toBe(true); expect(asked).toBe(3);
});
