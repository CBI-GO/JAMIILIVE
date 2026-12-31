/** Admin: the Olefi report (every movement of money, who paid, the exact messages), the test button, and names to check. */
import { z } from "zod";
import { v } from "convex/values";
import { env, internalMutation, internalQuery } from "../../_generated/server";
import type { ActionCtx, QueryCtx } from "../../_generated/server";
import { internal } from "../../_generated/api";
import type { Id } from "../../_generated/dataModel";
import { fail, kes, nairobiDay, parse, queryObject, requireAdmin } from "../kit";
import type { Req, Routes } from "../kit";
import { nowIso } from "../lib";
import { modeNow } from "../core/ledger";
import { moneyOut, realName } from "../core/money";
import { callbackUrl, haveKeys, testConnection } from "../core/olefi";
import { reawapReady, reawapStatus } from "../core/reawap";

/** Money screens are for the owner and admins with the finance right. */
export const allowed = internalQuery({
  args: { userId: v.id("ttUsers") },
  handler: async (ctx, a) => { const p = (await ctx.db.get("ttUsers", a.userId))?.adminPerms ?? []; if (p.length && !p.includes("finance")) throw fail(403, "You do not have permission for this", "FORBIDDEN"); return null; },
});
const boss = async (ctx: ActionCtx, req: Req): Promise<Id<"ttUsers">> => { const userId = await requireAdmin(ctx, req); await ctx.runQuery(internal.jamii.admin.olefi.allowed, { userId }); return userId; };

export const home = internalQuery({
  args: {},
  handler: async (ctx) => {
    const since = Date.parse(`${nairobiDay()}T00:00:00+03:00`), today = await ctx.db.query("ttMoneyLog").withIndex("by_creation_time", (q) => q.gte("_creationTime", since)).take(4000);
    const ok = today.filter((l) => l.status === "success"), sum = (f: (l: (typeof ok)[number]) => boolean) => kes(ok.filter(f).reduce((t, l) => t + l.cents, 0)), last = await ctx.db.query("ttWebhookEvents").order("desc").first();
    return {
      today: { in: sum((l) => l.kind === "payment" || l.dir === "in"), out: sum((l) => l.dir === "out" && !["payment", "check"].includes(l.kind)), count: ok.length, failed: today.filter((l) => l.status === "failed").length, waiting: today.filter((l) => l.status === "pending").length, no_name: ok.filter((l) => ["payment", "check", "unmatched"].includes(l.kind) && !l.payerName).length },
      unmatched: (await ctx.db.query("ttMoneyLog").withIndex("by_kind", (q) => q.eq("kind", "unmatched")).take(100)).length, names: (await ctx.db.query("ttUsers").withIndex("by_nameStatus", (q) => q.eq("nameStatus", "typed")).take(100)).length,
      last_message: last ? new Date(last._creationTime).toISOString() : null,
    };
  },
});
async function pick(ctx: QueryCtx, a: { kind?: string; status?: string; q?: string; before?: number }, most: number) {
  const word = a.q?.trim().toLowerCase(), phone = word && /^[0+]?\d{7,}$/.test(word) ? word.replace(/^\+?(254|0)/, "") : null, out = [];
  let looked = 0, more = false, at = a.before ?? Number.MAX_SAFE_INTEGER;
  for await (const l of ctx.db.query("ttMoneyLog").withIndex("by_creation_time", (q) => q.lt("_creationTime", at)).order("desc")) {
    if (++looked > 3000 || out.length >= most) { more = true; break; }
    at = l._creationTime;
    if ((a.kind && l.kind !== a.kind) || (a.status && l.status !== a.status)) continue;
    if (word && ![l.title, l.payerName, l.payeeName, l.code, l.thirdCode, l.reference, l.payeeTo].some((x) => x?.toLowerCase().includes(word)) && !(phone && l.payerPhone?.includes(phone))) continue;
    out.push(l);
  }
  return { out, next: more ? at : null };
}
const filters = { kind: v.optional(v.string()), status: v.optional(v.string()), q: v.optional(v.string()), before: v.optional(v.number()) };
export const list = internalQuery({ args: filters, handler: async (ctx, a) => { const r = await pick(ctx, a, 40); return { items: r.out.map((l) => moneyOut(l, "admin")), next: r.next }; } });
export const sheet = internalQuery({ args: filters, handler: async (ctx, a) => (await pick(ctx, a, 2000)).out.map((l) => moneyOut(l, "admin")) });
/** One movement with the exact messages Olefi sent about it. */
export const detail = internalQuery({
  args: { id: v.string() },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttMoneyLog", a.id), l = id ? await ctx.db.get("ttMoneyLog", id) : null; if (!l) throw fail(404, "Not found", "NOT_FOUND");
    const own = await ctx.db.query("ttWebhookEvents").withIndex("by_logId", (q) => q.eq("logId", l._id)).take(20);
    return { item: moneyOut(l, "admin"), messages: own.map((e) => ({ id: e._id, at: new Date(e._creationTime).toISOString(), kind: e.source === "olefi-asked" ? "Answer when we asked Olefi" : "Message from Olefi", name: e.name ?? null, text: e.payload })) };
  },
});
export const names = internalQuery({ args: {}, handler: async (ctx) => ({ items: (await ctx.db.query("ttUsers").withIndex("by_nameStatus", (q) => q.eq("nameStatus", "typed")).order("desc").take(100)).map((u) => ({ id: u._id, name: u.name, username: u.username ?? null, phone: u.phone, proof: u.phoneProof ?? null, created_at: new Date(u._creationTime).toISOString() })) }) });
export const decideName = internalMutation({
  args: { adminId: v.id("ttUsers"), id: v.string(), ok: v.boolean(), name: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttUsers", a.id), u = id ? await ctx.db.get("ttUsers", id) : null; if (!u || u.nameStatus !== "typed") throw fail(404, "Not found", "NOT_FOUND");
    if (a.ok) { const name = realName(a.name); if (!name) throw fail(400, "Type the full name as on the ID", "VALIDATION"); await ctx.db.patch("ttUsers", u._id, { nameStatus: "approved", verifiedName: name, verifiedAt: nowIso(), name: u.username ?? name }); } else await ctx.db.patch("ttUsers", u._id, { nameStatus: "rejected" });
    if (a.ok) await ctx.db.insert("ttNotices", { userId: u._id, title: "Choose your own email address", body: "You are verified, so you can have one free Chat Mail address. Choose it before somebody else takes it.", link: "/chat/mail" });
    await ctx.db.insert("ttNotices", { userId: u._id, title: a.ok ? "Your name is verified" : "We could not verify your name", body: a.ok ? undefined : "Call Jamii support with your ID.", link: "/settings" });
    await ctx.db.insert("ttAudit", { userId: a.adminId, action: a.ok ? "name.approve" : "name.reject", entity: "user", entityId: u._id });
    return { ok: true };
  },
});

/** Safe for Excel: a name that starts like a formula stays text. */
const csvCell = (x: unknown) => { const s = x === null || x === undefined ? "" : String(x), t = typeof x === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const S = internal.jamii.admin.olefi;
const query = (req: Req) => parse(z.object({ kind: z.string().max(20).optional(), status: z.enum(["pending", "success", "failed"]).optional(), q: z.string().max(60).optional(), before: z.coerce.number().optional() }), queryObject(req));
export const routes: Routes = {
  "GET /admin/olefi": async (ctx, req) => {
    await boss(ctx, req);
    return { json: { mode: modeNow(), keys: haveKeys(), whatsapp: reawapReady(), whatsapp_hook: !!env.REAWAP_WEBHOOK_SECRET, app_url: !!env.APP_URL, address: callbackUrl(), whatsapp_address: `${env.CONVEX_SITE_URL}/reawap/webhook`, book: await ctx.runQuery(internal.jamii.core.ledger.lastCheck, {}), ...(await ctx.runQuery(S.home, {})) } };
  },
  // no money moves: Olefi is asked about a payment that does not exist, and Reawap about its number
  "POST /admin/olefi/test": async (ctx, req) => { await boss(ctx, req); const [olefi, whatsapp] = await Promise.all([testConnection(), reawapStatus()]); return { json: { olefi, whatsapp } }; },
  "POST /admin/olefi/check": async (ctx, req) => { await boss(ctx, req); await ctx.runMutation(internal.jamii.core.ledger.check, {}); return { json: { ok: true } }; },
  "GET /admin/papers": async (ctx, req) => { await boss(ctx, req); return { json: await ctx.runQuery(internal.jamii.core.papers.waiting, {}) }; },
  "POST /admin/papers/:id": async (ctx, req) => { const adminId = await boss(ctx, req), b = parse(z.object({ ok: z.boolean(), why: z.string().trim().max(200).optional() }), req.body); return { json: await ctx.runMutation(internal.jamii.core.papers.decide, { adminId, id: req.params.id, ...b }) }; },
  "GET /admin/money": async (ctx, req) => { await boss(ctx, req); return { json: await ctx.runQuery(S.list, query(req)) }; },
  "GET /admin/money/csv": async (ctx, req) => {
    await boss(ctx, req);
    const rows = await ctx.runQuery(S.sheet, query(req)), head = ["Time", "Type", "Status", "Amount KES", "Paid by", "Phone", "Paid to", "Account", "Olefi code", "M-Pesa code", "Reference", "Channel", "Mode"];
    const body = [head, ...rows.map((r) => [r.done_at ?? r.created_at, r.type, r.status, r.amount, r.from, r.from_phone, r.to, r.to_account, r.code, r.network_code, r.reference, r.channel, r.mode])].map((l) => l.map(csvCell).join(",")).join("\r\n");
    return { raw: { body: "﻿" + body, contentType: "text/csv; charset=utf-8", filename: "jamii-money.csv" } };
  },
  "GET /admin/money/:id": async (ctx, req) => { await boss(ctx, req); return { json: await ctx.runQuery(S.detail, { id: req.params.id }) }; },
  "GET /admin/names": async (ctx, req) => { await boss(ctx, req); return { json: await ctx.runQuery(S.names, {}) }; },
  "POST /admin/names/:id": async (ctx, req) => { const adminId = await boss(ctx, req), b = parse(z.object({ ok: z.boolean(), name: z.string().max(90).optional() }), req.body); return { json: await ctx.runMutation(S.decideName, { adminId, id: req.params.id, ...b }) }; },
};