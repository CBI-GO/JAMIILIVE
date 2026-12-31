// @vitest-environment node
/** The WhatsApp number is for codes only: no receipts, no notices, no answers. */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { hmacHex } from "./core/olefi";
import { queueCode, tellPhone } from "./core/reawap";

let sent: string[] = [];
beforeEach(() => {
  vi.useFakeTimers(); sent = []; vi.stubEnv("REAWAP_API_KEY", "test"); vi.stubEnv("REAWAP_WEBHOOK_SECRET", "hook");
  vi.stubGlobal("fetch", async (_u: string, o?: { body?: string }) => { sent.push(String(o?.body)); return new Response(JSON.stringify({ id: "m1" })); });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const user = { phone: "254712000001", name: "AMINA", roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: "Q1", referralCode: "R1", networkCode: "63902", maxPerTxn: 5000, dailyLimit: 20000 };

test("somebody who writes to the number gets no answer, whatever they write", async () => {
  const t = convexTest(schema, modules);
  for (const text of ["hello", "STOP", "BAL", "BLOCK"]) {
    const raw = JSON.stringify({ type: "message.received", data: { id: `x${text}`, from: "254712000001@c.us", text } }), at = String(Math.floor(Date.now() / 1000));
    const r = await t.fetch("/reawap/webhook", { method: "POST", body: raw, headers: { "reawap-signature": `t=${at},v1=${await hmacHex("hook", `${at}.${raw}`)}` } });
    expect(r.status).toBe(200);
  }
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(sent).toEqual([]); expect(await t.run((ctx) => ctx.db.query("ttOutbox").collect())).toEqual([]);
});

test("receipts and notices go into the app once; only codes go by WhatsApp; old waiting messages are dropped", async () => {
  const t = convexTest(schema, modules);
  await t.run(async (ctx) => {
    const id = await ctx.db.insert("ttUsers", user as never);
    await ctx.db.insert("ttOutbox", { phone: user.phone, text: "An old receipt", status: "waiting", tries: 0, dueAt: 0 });
    await tellPhone(ctx, user.phone, "Mama Shop: your order is ready. See https://jamii.test/orders/5");
    await ctx.db.insert("ttNotices", { userId: id, title: "Card blocked", body: "Your card is off.", link: "/cards" }); await tellPhone(ctx, user.phone, "Jamii: Card blocked. Your card is off.");
    await tellPhone(ctx, "254799999999", "Jamii: nobody here.");
    await queueCode(ctx, user.phone, "Your parcel code: 4821");
  });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  expect(sent.map((x) => JSON.parse(x).text)).toEqual(["Your parcel code: 4821"]);
  const notes = await t.run((ctx) => ctx.db.query("ttNotices").collect());
  expect(notes.map((n) => [n.title, n.body, n.link])).toEqual([["Card blocked", "Your card is off.", "/cards"], ["Mama Shop", "your order is ready.", "/orders/5"]]);
  expect(await t.mutation(internal.jamii.core.reawap.claim, {})).toBeNull();
});
