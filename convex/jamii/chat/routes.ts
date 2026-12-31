/** Ji Chat HTTP routes: data.ts (chats and messages), calls.ts (calls and meetings), money in chat, and call servers. */
import { z } from "zod";
import { internal } from "../../_generated/api";
import { env } from "../../_generated/server";
import type { Routes } from "../kit";
import { parse, requireUser } from "../kit";
import { routesFrom } from "../core/area";
import { sendOut } from "../wallet/pay";
import * as data from "./data";
import * as calls from "./calls";
import * as contacts from "./contacts";

const N = internal.jamii.chat;
const ask = (key: string, params: Record<string, string>, userId: string, body?: unknown) => ({ key, params, query: {}, bodyJson: body === undefined ? "" : JSON.stringify(body), appUrl: "", userId: userId as never });

/** How phones find each other for calls. A TURN server makes calls work behind strict networks. */
async function iceServers() {
  const list: { urls: string | string[]; username?: string; credential?: string }[] = [{ urls: ["stun:stun.cloudflare.com:3478", "stun:stun.l.google.com:19302"] }];
  if (env.CF_TURN_KEY_ID && env.CF_TURN_API_TOKEN) {
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.CF_TURN_KEY_ID}/credentials/generate`, { method: "POST", headers: { Authorization: `Bearer ${env.CF_TURN_API_TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify({ ttl: 86400 }) });
      if (r.ok) { const j = (await r.json()) as { iceServers?: { urls: string[]; username: string; credential: string } }; if (j.iceServers) list.push(j.iceServers); }
    } catch { /* STUN only */ }
  } else if (env.TURN_URLS) list.push({ urls: env.TURN_URLS.split(",").map((x) => x.trim()).filter(Boolean), username: env.TURN_USERNAME, credential: env.TURN_CREDENTIAL });
  return list;
}

export const routes: Routes = {
  ...routesFrom(data.handlers, N.data.get, N.data.post),
  ...routesFrom(calls.handlers, N.calls.get, N.calls.post),
  ...routesFrom(contacts.handlers, N.contacts.get, N.contacts.post),
  "GET /chat/ice": async (ctx, req) => { await requireUser(ctx, req); return { json: { iceServers: await iceServers(), relay: !!(env.CF_TURN_KEY_ID || env.TURN_URLS) } }; },
  /** Send money from my Jamii Wallet inside a one-to-one chat. The PIN is always asked. */
  "POST /chat/:id/money": async (ctx, req) => {
    const userId = await requireUser(ctx, req), b = parse(z.object({ amount: z.number().min(10).max(150000), pin: z.string().max(6), note: z.string().trim().max(60).optional() }), req.body);
    const other = JSON.parse(await ctx.runQuery(N.data.get, ask("GET /chat/:id/other#", req.params, userId))) as { phone: string; name: string };
    const sent = await sendOut(ctx, userId, { phone: other.phone, amount: b.amount, how: "wallet", pin: b.pin, note: b.note });
    const m = JSON.parse(await ctx.runMutation(N.data.post, ask("POST /chat/:id/system#", req.params, userId, { kind: "money", body: b.note, data: { send_id: sent.id, cents: Math.round(b.amount * 100), to: other.name } }))) as { id: string };
    return { status: 201, json: { id: m.id, send_id: sent.id, status: sent.status } };
  },
};