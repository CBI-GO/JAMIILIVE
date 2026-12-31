/**
 * WhatsApp through Reawap (https://reawap.com/docs) is for codes only. Nothing else is ever sent from the number, and nobody who writes to it gets an answer.
 * Sign-in codes go out at once and are never stored. Codes another person must hand over (parcel, pick-up, new staff) wait in ttOutbox and leave one by one.
 * Receipts, notices and offers go into the Jamii app (tellPhone). Reawap tells us at POST /reawap/webhook (convex/http.ts) if a code arrived.
 */
import { v } from "convex/values";
import { env, internalAction, internalMutation } from "../../_generated/server";
import type { MutationCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import { realPhone } from "../lib";
import { hmacHex, same } from "./olefi";

const API = "https://reawap.com/api/v1", GAP_MS = 2_500, LOCK_MS = 60_000, MAX_TRIES = 5, KEEP_MS = 90 * 864e5;
export const reawapReady = () => !!env.REAWAP_API_KEY;

type Said = { ok: true; id?: string } | { ok: false; code: string; retry: boolean };
/** One message. The idempotency key makes a retry safe: Reawap never sends the same key twice. */
async function post(phone: string, text: string, key: string, numberId = env.REAWAP_NUMBER_ID): Promise<Said> {
  try {
    const res = await fetch(`${API}/messages`, {
      method: "POST", signal: AbortSignal.timeout(20_000), headers: { Authorization: `Bearer ${env.REAWAP_API_KEY ?? ""}`, "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify({ to: `+${realPhone(phone.replace(/^\+/, ""))}`, text, ...(numberId ? { numberId } : {}) }),
    });
    const j = (await res.json().catch(() => ({}))) as { id?: string; code?: string; data?: { id?: string }; message?: { id?: string } | string; error?: { code?: string } | string };
    if (res.ok) return { ok: true, id: j.id ?? j.data?.id ?? (typeof j.message === "object" ? j.message.id : undefined) };
    const code = j.code ?? (typeof j.error === "string" ? j.error : j.error?.code) ?? `http_${res.status}`;
    // a key for several numbers must say which one sends: the only connected one, never a guess
    if (code === "number_required" && !numberId) { const only = await onlyNumber(); if (only) return post(phone, text, key, only); }
    return { ok: false, code, retry: res.status === 429 || res.status >= 500 || code === "request_in_progress" };
  } catch { return { ok: false, code: "network", retry: true }; }
}
async function onlyNumber(): Promise<string | undefined> {
  const res = await fetch(`${API}/numbers`, { headers: { Authorization: `Bearer ${env.REAWAP_API_KEY ?? ""}` } }), j = (await res.json().catch(() => null)) as null | Array<{ id?: string; status?: string }> | { data?: Array<{ id?: string; status?: string }>; numbers?: Array<{ id?: string; status?: string }> };
  const on = (Array.isArray(j) ? j : j?.data ?? j?.numbers ?? []).filter((n) => n.status === "connected");
  if (on.length !== 1) console.error(`reawap: ${on.length} connected numbers. Save the right one as REAWAP_NUMBER_ID.`);
  return on.length === 1 ? on[0].id : undefined;
}

/** Send now and say if WhatsApp took it. For codes. */
export async function sendWhatsApp(phone: string, text: string): Promise<boolean> {
  if (!reawapReady()) return false;
  const key = crypto.randomUUID();
  let r = await post(phone, text, key);
  if (!r.ok && r.retry) r = await post(phone, text, key);
  if (!r.ok) console.error(`reawap: a message was not sent (${r.code})`);
  return r.ok;
}
/** Is the WhatsApp number connected? For the admin's page. */
export async function reawapStatus(): Promise<{ ok: boolean; message: string }> {
  if (!reawapReady()) return { ok: false, message: "REAWAP_API_KEY is not saved yet" };
  try {
    const res = await fetch(`${API}/number`, { headers: { Authorization: `Bearer ${env.REAWAP_API_KEY ?? ""}` }, signal: AbortSignal.timeout(15_000) });
    if (res.status === 401) return { ok: false, message: "Reawap refused the key" };
    const j = (await res.json().catch(() => ({}))) as { status?: string; data?: { status?: string } }, status = j.status ?? j.data?.status;
    if (res.ok && status) return { ok: status === "connected", message: status === "connected" ? "The WhatsApp number is connected" : `The WhatsApp number is ${status}. Open Reawap and connect it.` };
    return (await onlyNumber()) || env.REAWAP_NUMBER_ID ? { ok: true, message: "The WhatsApp number is connected" } : { ok: false, message: "Choose the number: save its id as REAWAP_NUMBER_ID" };
  } catch { return { ok: false, message: "Reawap did not answer" }; }
}

// ---------------- the outbox ----------------
/** Send a one-time code from a mutation (goes out only if the mutation is saved). Only for codes: everything else is tellPhone. */
export async function queueCode(ctx: MutationCtx, phone: string, text: string) {
  if (!reawapReady()) return;
  await ctx.db.insert("ttOutbox", { phone, text, code: true, status: "waiting", tries: 0, dueAt: Date.now() });
  await ctx.scheduler.runAfter(0, internal.jamii.core.reawap.pump, {});
}
/** Tell the person with this number inside the Jamii app (bell and push), never on WhatsApp. A number without a Jamii account gets nothing. */
export async function tellPhone(ctx: MutationCtx, phone: string | undefined, text: string) { await tellPhones(ctx, phone ? [phone] : [], text); }
export async function tellPhones(ctx: MutationCtx, phones: string[], text: string) { const to = [...new Set(phones)]; for (let i = 0; i < to.length; i += 50) await ctx.scheduler.runAfter(0, internal.jamii.core.reawap.note, { phones: to.slice(i, i + 50), text, at: Date.now() }); }
/** "Jamii: Title. More" or "Shop: what happened" becomes a notice. Skipped when the same action already made one for this person. */
export const note = internalMutation({
  args: { phones: v.array(v.string()), text: v.string(), at: v.number() },
  handler: async (ctx, a): Promise<null> => {
    const m = /^([^:.\n]{2,60}): ([\s\S]+)$/.exec(a.text), from = m && m[1] !== "Jamii" ? m[1] : null, rest = (m ? m[2] : a.text).trim(), url = /https?:\/\/[^\s/]+(\/[^\s]*)/.exec(rest)?.[1]?.replace(/[.,)]+$/, ""), body = rest.replace(/(\s(see|open|track it|approve|pay here|pay it here|pay or ignore|update it here|read it))?:?\s*https?:\/\/\S+/gi, "").trim(), cut = body.search(/[.!?](\s|$)/);
    const title = from ?? (cut > 3 && cut < 90 ? body.slice(0, cut) : "Jamii"), text = from || title === "Jamii" ? body : body.slice(cut + 1).trim();
    for (const phone of a.phones) {
      const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first(); if (!u || u.deletedAt) continue;
      const same = (await ctx.db.query("ttNotices").withIndex("by_userId", (q) => q.eq("userId", u._id)).order("desc").take(8)).some((n) => n._creationTime >= a.at - 2_000 && (body.includes(n.title) || (n.body && (body.includes(n.body) || n.body.includes(body)))));
      if (same) continue;
      await ctx.db.insert("ttNotices", { userId: u._id, title: title.slice(0, 120), body: text.slice(0, 500) || undefined, link: url ?? "/notifications" });
    }
    return null;
  },
});
/** Takes the next message. Null when nothing is due or another sender is busy. */
export const claim = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now(), lock = await ctx.db.query("ttOutboxLock").first();
    if (lock && lock.until > now) return null;
    const m = await ctx.db.query("ttOutbox").withIndex("by_status_and_dueAt", (q) => q.eq("status", "waiting").lte("dueAt", now)).first();
    if (!m) return null;
    // left over from when receipts and notices went by WhatsApp: never sent
    if (!m.code) { await ctx.db.patch("ttOutbox", m._id, { status: "off", text: "" }); await ctx.scheduler.runAfter(0, internal.jamii.core.reawap.pump, {}); return null; }
    await ctx.db.patch("ttOutbox", m._id, { status: "sending", tries: m.tries + 1 });
    if (lock) await ctx.db.patch("ttOutboxLock", lock._id, { until: now + LOCK_MS }); else await ctx.db.insert("ttOutboxLock", { until: now + LOCK_MS });
    return { id: m._id, phone: m.phone, text: m.text };
  },
});
export const sent = internalMutation({
  args: { id: v.id("ttOutbox"), ok: v.boolean(), retry: v.boolean(), reawapId: v.optional(v.string()), why: v.optional(v.string()) },
  handler: async (ctx, a): Promise<null> => {
    const m = await ctx.db.get("ttOutbox", a.id), lock = await ctx.db.query("ttOutboxLock").first();
    if (m) await ctx.db.patch("ttOutbox", m._id, a.ok ? { status: "sent", reawapId: a.reawapId } : a.retry && m.tries < MAX_TRIES ? { status: "waiting", dueAt: Date.now() + 30_000 * 2 ** m.tries, why: a.why } : { status: "failed", why: a.why });
    if (lock) await ctx.db.patch("ttOutboxLock", lock._id, { until: 0 });
    await ctx.scheduler.runAfter(GAP_MS, internal.jamii.core.reawap.pump, {});
    return null;
  },
});
export const pump = internalAction({
  args: {},
  handler: async (ctx): Promise<null> => {
    if (!reawapReady()) return null;
    const m = await ctx.runMutation(internal.jamii.core.reawap.claim, {});
    if (!m) return null;
    const r = await post(m.phone, m.text, m.id);
    await ctx.runMutation(internal.jamii.core.reawap.sent, { id: m.id, ok: r.ok, retry: !r.ok && r.retry, reawapId: r.ok ? r.id : undefined, why: r.ok ? undefined : r.code });
    return null;
  },
});
/** Every minute: messages whose sender stopped half-way go back in line, and old ones are forgotten. */
export const tidy = internalMutation({
  args: {},
  handler: async (ctx): Promise<null> => {
    for (const m of await ctx.db.query("ttOutbox").withIndex("by_status_and_dueAt", (q) => q.eq("status", "sending").lt("dueAt", Date.now() - 5 * LOCK_MS)).take(20)) await ctx.db.patch("ttOutbox", m._id, { status: "waiting", dueAt: Date.now() });
    for (const m of await ctx.db.query("ttOutbox").order("asc").take(50)) { if (m._creationTime > Date.now() - KEEP_MS) break; await ctx.db.delete("ttOutbox", m._id); }
    if (reawapReady() && (await ctx.db.query("ttOutbox").withIndex("by_status_and_dueAt", (q) => q.eq("status", "waiting").lte("dueAt", Date.now())).first())) await ctx.scheduler.runAfter(0, internal.jamii.core.reawap.pump, {});
    return null;
  },
});
export const tick = internalMutation({
  args: { reawapId: v.string(), status: v.string() },
  handler: async (ctx, a): Promise<null> => { const m = await ctx.db.query("ttOutbox").withIndex("by_reawapId", (q) => q.eq("reawapId", a.reawapId)).first(); if (m) await ctx.db.patch("ttOutbox", m._id, { tick: a.status }); return null; },
});

// ---------------- what Reawap tells us ----------------
/** "reawap-signature: t=<time>,v1=<signature>": HMAC-SHA256 of "<t>.<body>", as hex or base64. Older than 5 minutes is refused. */
export async function fromReawap(header: string | null, raw: string): Promise<boolean> {
  const secret = env.REAWAP_WEBHOOK_SECRET, part = (k: string) => (header ?? "").split(",").map((x) => x.trim()).find((x) => x.startsWith(`${k}=`))?.slice(k.length + 1), t = part("t"), v1 = part("v1");
  if (!secret || !t || !v1 || !/^\d+$/.test(t) || Math.abs(Date.now() - (t.length > 11 ? Number(t) : Number(t) * 1000)) > 5 * 60_000) return false;
  const hex = await hmacHex(secret, `${t}.${raw}`), base64 = btoa(String.fromCharCode(...(hex.match(/../g) ?? []).map((x) => parseInt(x, 16))));
  return same(v1.toLowerCase(), hex) || same(v1, base64);
}
export type ReawapEvent = { type?: string; data?: { id?: string } };
