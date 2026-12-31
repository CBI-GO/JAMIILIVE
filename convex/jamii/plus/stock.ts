// 30. NEW FILE: convex/jamii/plus/stock.ts
/**
 * Batch 7 — stock-taking sessions, two-step branch transfers and the role permission preview (ERP).
 *   GET  /erp/stocktakes · POST /erp/stocktakes · GET /erp/stocktakes/:id
 *   PUT  /erp/stocktakes/:id/count       counted quantities (several people can count; each line keeps who and when)
 *   POST /erp/stocktakes/:id/finish      differences go into stock once, with who and when (journal: shrinkage)
 *   POST /erp/stocktakes/:id/cancel
 *   GET  /erp/transfers · POST /erp/transfers (dispatch: leaves the sending branch)
 *   POST /erp/transfers/:id/receive     arrives at the other branch, once; short deliveries are written off
 *   POST /erp/transfers/:id/cancel      still on the road: goes back to the sending branch
 *   GET  /erp/roles/preview              what each till role can do — read from the same table the server checks
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail, kes } from "../kit";
import * as E from "../erp/engine";
import { gated, logActivity, rowOf } from "./common";

const ID = z.string().min(5).max(64);
const MAX_LINES = 2000;
type Take = Doc<"ttStockTakes">;

const qtyAt = async (ctx: QueryCtx, productId: Id<"ttErpProducts">, branchId: Id<"ttErpBranches">) =>
  (await ctx.db.query("ttErpStock").withIndex("by_productId_and_branchId", (q) => q.eq("productId", productId).eq("branchId", branchId)).first())?.qty ?? 0;
const nameOf = async (ctx: QueryCtx, id: Id<"ttUsers"> | undefined) => (id ? (await ctx.db.get("ttUsers", id))?.name ?? null : null);
const branchName = async (ctx: QueryCtx, id: Id<"ttErpBranches">) => (await ctx.db.get("ttErpBranches", id))?.name ?? "Branch";
const takeIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttStockTakes", id, "That stock-take"); if (x.merchantId !== r.m._id) throw fail(404, "That stock-take was not found", "NOT_FOUND"); return x; };
const transferIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttStockTransfers", id, "That transfer"); if (x.merchantId !== r.m._id) throw fail(404, "That transfer was not found", "NOT_FOUND"); return x; };
async function branchRead(ctx: QueryCtx, r: Ask, id: string) { const b = (await E.branches(ctx, r.m._id)).find((x) => x._id === id); if (!b) throw fail(404, "Branch not found", "NOT_FOUND"); return b; }

async function takeOut(ctx: QueryCtx, x: Take, detail: boolean) {
  const counted = x.lines.filter((l) => l.counted !== undefined);
  const base = {
    id: x._id, name: x.name, status: x.status, branch: await branchName(ctx, x.branchId), branch_id: x.branchId, products: x.lines.length, counted: counted.length,
    differences: counted.filter((l) => l.counted !== l.expected).length, by: await nameOf(ctx, x.createdBy), finished_by: await nameOf(ctx, x.finishedBy),
    finished_at: x.finishedAt ? new Date(x.finishedAt).toISOString() : null, created_at: new Date(x._creationTime).toISOString(), note: x.note ?? null,
  };
  if (!detail) return base;
  const names = new Map<string, string | null>();
  const who = async (id?: Id<"ttUsers">) => { if (!id) return null; if (!names.has(id)) names.set(id, await nameOf(ctx, id)); return names.get(id) ?? null; };
  return {
    ...base,
    lines: await Promise.all(x.lines.map(async (l) => ({
      product_id: l.productId, name: l.name, sku: l.sku, expected: l.expected, counted: l.counted ?? null, difference: l.counted === undefined ? null : l.counted - l.expected,
      now: x.status === "open" ? await qtyAt(ctx, l.productId, x.branchId) : null, counted_by: await who(l.countedBy), counted_at: l.countedAt ? new Date(l.countedAt).toISOString() : null,
    }))),
  };
}

const transferOut = async (ctx: QueryCtx, x: Doc<"ttStockTransfers">) => ({
  id: x._id, ref: x.ref, status: x.status, from: await branchName(ctx, x.fromBranchId), to: await branchName(ctx, x.toBranchId), from_id: x.fromBranchId, to_id: x.toBranchId,
  lines: x.lines.map((l) => ({ product_id: l.productId, name: l.name, qty: l.qty, got: l.got ?? null })), note: x.note ?? null,
  dispatched_by: await nameOf(ctx, x.dispatchedBy), received_by: await nameOf(ctx, x.receivedBy), received_at: x.receivedAt ? new Date(x.receivedAt).toISOString() : null,
  created_at: new Date(x._creationTime).toISOString(),
});

export const handlers: Handlers = gated("erp", {
  // ---------------- stock-taking ----------------
  "GET /erp/stocktakes": read("staff", async (ctx, r) => {
    E.need(r, "stock");
    const rows = await ctx.db.query("ttStockTakes").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(100);
    return { items: await Promise.all(rows.map((x) => takeOut(ctx, x, false))), branches: (await E.branches(ctx, r.m._id)).map((b) => ({ id: b._id, name: b.name })) };
  }),
  "POST /erp/stocktakes": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    const b = r.body(z.object({ name: z.string().trim().min(2, "Name the count, e.g. December full count").max(80), branchId: ID.optional(), productIds: z.array(ID).max(MAX_LINES).optional(), note: z.string().trim().max(300).optional() }));
    const br = await E.branchOf(ctx, r.m, b.branchId);
    const open = (await ctx.db.query("ttStockTakes").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(50)).find((x) => x.status === "open" && x.branchId === br._id);
    if (open) throw fail(400, `“${open.name}” is still open for ${br.name}. Finish or cancel it first.`, "TAKE_OPEN");
    const products = b.productIds?.length
      ? await Promise.all([...new Set(b.productIds)].map((id) => E.productOf(ctx, r.m._id, id)))
      : (await ctx.db.query("ttErpProducts").withIndex("by_merchantId_and_name", (q) => q.eq("merchantId", r.m._id)).take(MAX_LINES + 1)).filter((p) => p.active);
    if (!products.length) throw fail(400, "Add products before counting stock", "NO_PRODUCTS");
    if (products.length > MAX_LINES) throw fail(400, `Count up to ${MAX_LINES} products at a time: choose a category or some products`, "TOO_MANY");
    const lines = await Promise.all(products.map(async (p) => ({ productId: p._id, name: p.name, sku: p.sku, expected: await qtyAt(ctx, p._id, br._id) })));
    const id = await ctx.db.insert("ttStockTakes", { merchantId: r.m._id, branchId: br._id, name: b.name, status: "open", lines, createdBy: r.userId, note: b.note || undefined });
    await logActivity(ctx, { userId: r.userId, merchantId: r.m._id, area: "erp", title: `Stock-take started: ${b.name}`, link: `/erp/stocktake/${id}` });
    return created({ id });
  }),
  "GET /erp/stocktakes/:id": read("staff", async (ctx, r) => { E.need(r, "stock"); return { take: await takeOut(ctx, await takeIn(ctx, r, r.params.id), true) }; }),
  "PUT /erp/stocktakes/:id/count": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    const x = await takeIn(ctx, r, r.params.id), b = r.body(z.object({ lines: z.array(z.object({ productId: ID, counted: z.number().min(0).max(1e7).nullable() })).min(1).max(MAX_LINES) }));
    if (x.status !== "open") throw fail(400, "This stock-take is closed", "TAKE_CLOSED");
    const want = new Map(b.lines.map((l) => [l.productId, l.counted])), at = Date.now();
    let changed = 0;
    const lines = x.lines.map((l) => {
      if (!want.has(l.productId)) return l;
      const c = want.get(l.productId);
      if ((c ?? undefined) === l.counted) return l;
      changed++;
      return c === null || c === undefined ? { productId: l.productId, name: l.name, sku: l.sku, expected: l.expected } : { ...l, counted: c, countedBy: r.userId, countedAt: at };
    });
    await ctx.db.patch("ttStockTakes", x._id, { lines });
    return { saved: changed };
  }),
  "POST /erp/stocktakes/:id/finish": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    const x = await takeIn(ctx, r, r.params.id);
    if (x.status !== "open") throw fail(400, x.status === "finished" ? "This stock-take was already finished" : "This stock-take was cancelled", "TAKE_CLOSED");
    let loss = 0, gain = 0, adjusted = 0;
    for (const l of x.lines) {
      if (l.counted === undefined) continue;
      const diff = l.counted - l.expected;
      if (!diff) continue;
      const mv = await E.moveStock(ctx, { merchantId: r.m._id, productId: l.productId, branchId: x.branchId, qty: diff, kind: "count", ref: `ST-${x._id}`.slice(0, 40), note: `Stock-take: ${x.name}`, userId: r.userId });
      const value = Math.round(Math.abs(diff) * mv.avg);
      if (diff < 0) loss += value; else gain += value;
      adjusted++;
    }
    if (loss !== gain) await E.post(ctx, r.m._id, { memo: `Stock-take: ${x.name}`, source: "stocktake", sourceId: x._id, userId: r.userId, lines: [{ key: "shrinkage", debit: loss - gain }, { key: "inventory", credit: loss - gain }] });
    await ctx.db.patch("ttStockTakes", x._id, { status: "finished", finishedBy: r.userId, finishedAt: Date.now() });
    await logActivity(ctx, { userId: r.userId, merchantId: r.m._id, area: "erp", title: `Stock-take finished: ${x.name} (${adjusted} changed)`, link: `/erp/stocktake/${x._id}` });
    return { adjusted, not_counted: x.lines.filter((l) => l.counted === undefined).length, lossValue: kes(loss), gainValue: kes(gain) };
  }),
  "POST /erp/stocktakes/:id/cancel": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    const x = await takeIn(ctx, r, r.params.id);
    if (x.status !== "open") throw fail(400, "Only an open stock-take can be cancelled", "TAKE_CLOSED");
    await ctx.db.patch("ttStockTakes", x._id, { status: "cancelled", finishedBy: r.userId, finishedAt: Date.now() });
    return { ok: true };
  }),

  // ---------------- transfers: dispatch, then receive ----------------
  "GET /erp/transfers": read("staff", async (ctx, r) => {
    E.need(r, "stock");
    const rows = await ctx.db.query("ttStockTransfers").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(150);
    return { items: await Promise.all(rows.map((x) => transferOut(ctx, x))), branches: (await E.branches(ctx, r.m._id)).map((b) => ({ id: b._id, name: b.name })) };
  }),
  "POST /erp/transfers": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    const b = r.body(z.object({ fromBranchId: ID, toBranchId: ID, note: z.string().trim().max(300).optional(), lines: z.array(z.object({ productId: ID, qty: z.number().positive().max(1e7) })).min(1).max(300) }));
    if (b.fromBranchId === b.toBranchId) throw fail(400, "Choose two different branches", "SAME_BRANCH");
    const from = await branchRead(ctx, r, b.fromBranchId), to = await branchRead(ctx, r, b.toBranchId), ref = await E.nextNo(ctx, r.m._id, "TRF");
    const lines = [];
    for (const l of b.lines) {
      const p = await E.productOf(ctx, r.m._id, l.productId);
      const out = await E.moveStock(ctx, { merchantId: r.m._id, productId: p._id, branchId: from._id, qty: -l.qty, kind: "transfer_out", ref, note: `To ${to.name}`, userId: r.userId });
      if (out.qty < 0) throw fail(400, `Not enough ${p.name} at ${from.name}`, "NO_STOCK");
      lines.push({ productId: p._id, name: p.name, qty: l.qty, unitCents: Math.round(out.avg) });
    }
    const id = await ctx.db.insert("ttStockTransfers", { merchantId: r.m._id, fromBranchId: from._id, toBranchId: to._id, ref, status: "in_transit", lines, dispatchedBy: r.userId, note: b.note || undefined });
    await logActivity(ctx, { userId: r.userId, merchantId: r.m._id, area: "erp", title: `Stock sent ${from.name} → ${to.name} (${ref})`, link: "/erp/stocktake?tab=transfers" });
    return created({ id, ref });
  }),
  "POST /erp/transfers/:id/receive": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    const x = await transferIn(ctx, r, r.params.id), b = r.body(z.object({ lines: z.array(z.object({ productId: ID, got: z.number().min(0).max(1e7) })).max(300).optional(), note: z.string().trim().max(300).optional() }));
    if (x.status !== "in_transit") throw fail(400, x.status === "received" ? "This transfer was already received" : "This transfer was cancelled", "TRANSFER_CLOSED");
    const got = new Map((b.lines ?? []).map((l) => [l.productId, l.got]));
    let shortValue = 0;
    const lines = [];
    for (const l of x.lines) {
      const n = Math.min(l.qty, got.get(l.productId) ?? l.qty);
      if (n > 0) await E.moveStock(ctx, { merchantId: r.m._id, productId: l.productId, branchId: x.toBranchId, qty: n, kind: "transfer_in", unitCents: l.unitCents, ref: x.ref, userId: r.userId });
      shortValue += Math.round((l.qty - n) * l.unitCents);
      lines.push({ ...l, got: n });
    }
    if (shortValue > 0) await E.post(ctx, r.m._id, { memo: `Short delivery on transfer ${x.ref}`, source: "transfer", sourceId: x._id, userId: r.userId, lines: [{ key: "shrinkage", debit: shortValue }, { key: "inventory", credit: shortValue }] });
    await ctx.db.patch("ttStockTransfers", x._id, { status: "received", lines, receivedBy: r.userId, receivedAt: Date.now(), note: b.note ? `${x.note ? `${x.note} · ` : ""}${b.note}`.slice(0, 600) : x.note });
    return { ok: true, short: lines.filter((l) => (l.got ?? 0) < l.qty).map((l) => ({ name: l.name, missing: l.qty - (l.got ?? 0) })), shortValue: kes(shortValue) };
  }),
  "POST /erp/transfers/:id/cancel": write("staff", async (ctx, r) => {
    E.need(r, "stock");
    const x = await transferIn(ctx, r, r.params.id);
    if (x.status !== "in_transit") throw fail(400, "Only a transfer still on the road can be cancelled", "TRANSFER_CLOSED");
    for (const l of x.lines) await E.moveStock(ctx, { merchantId: r.m._id, productId: l.productId, branchId: x.fromBranchId, qty: l.qty, kind: "transfer_in", unitCents: l.unitCents, ref: x.ref, note: "Transfer cancelled", userId: r.userId });
    await ctx.db.patch("ttStockTransfers", x._id, { status: "cancelled", receivedBy: r.userId, receivedAt: Date.now() });
    return { ok: true };
  }),

  // ---------------- what each role may do ----------------
  "GET /erp/roles/preview": read("staff", async (ctx, r) => {
    const mine = E.need(r, "any");
    const LABEL: Record<string, string> = { pos: "Sell at the till", supervise: "Voids, returns and refunds", stock: "Stock counts, adjustments and transfers", buy: "Suppliers and purchase orders", books: "Books and accounts", hr: "Staff and payroll", catalog: "Products and prices", reports: "Reports", admin: "Business settings" };
    const limits = E.settingsOf(r.m).limits ?? {};
    return {
      me: mine,
      roles: E.ERP_ROLE_KEYS.map((role) => ({
        role, can: Object.keys(LABEL).filter((a) => E.ERP_AREAS[a]?.includes(role)).map((a) => ({ area: a, label: LABEL[a] })),
        limits: limits[role] ? { max_discount_percent: limits[role].maxDiscountPercent, can_void: limits[role].canVoid, max_refund: limits[role].maxRefund } : null,
      })),
    };
  }),
});

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });