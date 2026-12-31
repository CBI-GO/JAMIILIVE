// 24. NEW FILE: convex/jamii/plus/market.ts
/**
 * Batch 8 — Jamii Market: recently viewed, questions and answers on items, return and cancellation requests.
 *   POST /market/items/:id/viewed · GET /market/recent · DELETE /market/recent
 *   GET  /market/items/:id/questions · POST /market/items/:id/questions
 *   POST /market/questions/:id/answer · POST /market/questions/:id/hide · GET /market/seller/questions
 *   POST /market/orders/:id/returns · GET /market/returns?as=buyer|seller · POST /market/returns/:id/status
 * A buyer only ever sees their own orders and requests; a seller only the requests on their own orders.
 * Refunds are not paid from here: they keep going through the order's existing held-money (escrow) steps.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail, kes } from "../kit";
import { clip, emit, gated, logActivity, rowOf, tell } from "./common";

const RECENT = 30;
const nameOf = async (ctx: QueryCtx, id: Id<"ttUsers"> | undefined) => (id ? (await ctx.db.get("ttUsers", id))?.name ?? null : null);
const itemCard = (x: Doc<"ttMarketItems">) => ({ id: x._id, title: x.title, price: kes(x.priceCents), image: x.images[0] ?? null, status: x.status, shop_id: x.shopId });

const qOut = async (ctx: QueryCtx, x: Doc<"ttMarketQuestions">, me: Id<"ttUsers"> | undefined) => ({
  id: x._id, question: x.question, answer: x.answer ?? null, answered_at: x.answeredAt ? new Date(x.answeredAt).toISOString() : null,
  asked_by: (await nameOf(ctx, x.userId))?.split(" ")[0] ?? "Buyer", mine: x.userId === me, hidden: x.hidden, at: new Date(x._creationTime).toISOString(),
});

/** Which requests each side may move to, from which status. */
const SELLER_MOVES: Record<string, string[]> = { requested: ["accepted", "rejected"], accepted: ["received", "closed"], received: ["closed"] };
const BUYER_MOVES: Record<string, string[]> = { requested: ["withdrawn"], accepted: ["withdrawn"] };
const CANCEL_OK = ["holding", "paid_held", "packed"], RETURN_OK = ["delivered", "released"];
const RETURN_DAYS = 14;

const rOut = async (ctx: QueryCtx, x: Doc<"ttMarketReturns">) => {
  const o = await ctx.db.get("ttMarketOrders", x.orderId), shop = await ctx.db.get("ttMarketShops", x.shopId);
  return {
    id: x._id, kind: x.kind, reason: x.reason, details: x.details ?? null, status: x.status, order_id: x.orderId, order_code: o?.code ?? null, shop: shop?.name ?? null,
    items: o?.lines.map((l) => `${l.qty} × ${l.title}`).join(", ") ?? "", total: o ? kes(o.goodsCents + o.deliveryCents) : null, buyer: await nameOf(ctx, x.buyerId),
    history: await Promise.all(x.history.map(async (h) => ({ at: new Date(h.at).toISOString(), status: h.status, note: h.note ?? null, by: await nameOf(ctx, h.by) }))),
    created_at: new Date(x._creationTime).toISOString(),
  };
};

export const handlers: Handlers = gated("market", {
  // ---------------- recently viewed ----------------
  "POST /market/items/:id/viewed": write("user", async (ctx, r) => {
    const item = await rowOf(ctx, "ttMarketItems", r.params.id, "That item");
    const old = await ctx.db.query("ttMarketViews").withIndex("by_userId_and_itemId", (q) => q.eq("userId", r.userId).eq("itemId", item._id)).first();
    if (old) await ctx.db.patch("ttMarketViews", old._id, { at: Date.now() });
    else {
      await ctx.db.insert("ttMarketViews", { userId: r.userId, itemId: item._id, at: Date.now() });
      const all = await ctx.db.query("ttMarketViews").withIndex("by_userId_and_at", (q) => q.eq("userId", r.userId)).order("asc").take(RECENT + 10);
      for (const x of all.slice(0, Math.max(0, all.length - RECENT))) await ctx.db.delete("ttMarketViews", x._id);
    }
    return { ok: true };
  }),
  "GET /market/recent": read("user", async (ctx, r) => {
    const items = [];
    for (const x of await ctx.db.query("ttMarketViews").withIndex("by_userId_and_at", (q) => q.eq("userId", r.userId)).order("desc").take(RECENT)) {
      const it = await ctx.db.get("ttMarketItems", x.itemId);
      if (it && it.status !== "hidden") items.push({ ...itemCard(it), viewed_at: new Date(x.at).toISOString() });
    }
    return { items };
  }),
  "DELETE /market/recent": write("user", async (ctx, r) => {
    for (const x of await ctx.db.query("ttMarketViews").withIndex("by_userId_and_at", (q) => q.eq("userId", r.userId)).take(100)) await ctx.db.delete("ttMarketViews", x._id);
    return { ok: true };
  }),

  // ---------------- questions and answers ----------------
  "GET /market/items/:id/questions": read("guest", async (ctx, r) => {
    const item = await rowOf(ctx, "ttMarketItems", r.params.id, "That item"), shop = await ctx.db.get("ttMarketShops", item.shopId), seller = !!r.me && shop?.ownerId === r.me;
    const rows = await ctx.db.query("ttMarketQuestions").withIndex("by_itemId", (q) => q.eq("itemId", item._id)).order("desc").take(200);
    // everyone sees answered questions; the asker sees their own waiting one; the seller sees them all
    const shown = rows.filter((x) => (seller ? true : !x.hidden && (x.answer !== undefined || x.userId === r.me)));
    return { items: await Promise.all(shown.map((x) => qOut(ctx, x, r.me))), seller };
  }),
  "POST /market/items/:id/questions": write("user", async (ctx, r) => {
    const item = await rowOf(ctx, "ttMarketItems", r.params.id, "That item"), shop = await rowOf(ctx, "ttMarketShops", item.shopId, "That shop");
    if (shop.ownerId === r.userId) throw fail(400, "You cannot ask your own shop a question", "OWN_ITEM");
    const { question } = r.body(z.object({ question: z.string().trim().min(5, "Write your question (at least 5 letters)").max(500) }));
    const mine = (await ctx.db.query("ttMarketQuestions").withIndex("by_itemId", (q) => q.eq("itemId", item._id)).take(500)).filter((x) => x.userId === r.userId && x.answer === undefined);
    if (mine.length >= 3) throw fail(400, "Wait for the seller to answer your earlier questions first", "TOO_MANY");
    const id = await ctx.db.insert("ttMarketQuestions", { itemId: item._id, shopId: shop._id, userId: r.userId, question, hidden: false });
    await tell(ctx, shop.ownerId, `Question about ${clip(item.title, 60)}`, question, `/market/item/${item._id}#questions`);
    await emit(ctx, shop.ownerId, "market.question", `q:${id}`, { item: item.title, question });
    return created({ id });
  }),
  "POST /market/questions/:id/answer": write("user", async (ctx, r) => {
    const x = await rowOf(ctx, "ttMarketQuestions", r.params.id, "That question"), shop = await ctx.db.get("ttMarketShops", x.shopId);
    if (shop?.ownerId !== r.userId) throw fail(403, "Only the seller can answer", "FORBIDDEN");
    const { answer } = r.body(z.object({ answer: z.string().trim().min(1, "Write the answer").max(1000) }));
    await ctx.db.patch("ttMarketQuestions", x._id, { answer, answeredBy: r.userId, answeredAt: Date.now() });
    const item = await ctx.db.get("ttMarketItems", x.itemId);
    await tell(ctx, x.userId, `The seller answered your question`, `${clip(item?.title, 60)}: ${clip(answer, 200)}`, `/market/item/${x.itemId}#questions`);
    return { ok: true };
  }),
  "POST /market/questions/:id/hide": write("user", async (ctx, r) => {
    const x = await rowOf(ctx, "ttMarketQuestions", r.params.id, "That question"), shop = await ctx.db.get("ttMarketShops", x.shopId);
    if (shop?.ownerId !== r.userId && !r.isAdmin) throw fail(403, "Only the seller can hide a question", "FORBIDDEN");
    const { hidden } = r.body(z.object({ hidden: z.boolean().default(true) }));
    await ctx.db.patch("ttMarketQuestions", x._id, { hidden });
    return { ok: true };
  }),
  "GET /market/seller/questions": read("user", async (ctx, r) => {
    const out = [];
    for (const shop of await ctx.db.query("ttMarketShops").withIndex("by_ownerId", (q) => q.eq("ownerId", r.userId)).take(20))
      for (const x of await ctx.db.query("ttMarketQuestions").withIndex("by_shopId", (q) => q.eq("shopId", shop._id)).order("desc").take(200)) {
        const it = await ctx.db.get("ttMarketItems", x.itemId);
        out.push({ ...(await qOut(ctx, x, r.userId)), item: it ? itemCard(it) : null, shop: shop.name });
      }
    return { items: out.sort((a, b) => Number(!!a.answer) - Number(!!b.answer) || b.at.localeCompare(a.at)).slice(0, 300), waiting: out.filter((x) => !x.answer && !x.hidden).length };
  }),

  // ---------------- returns and cancellations ----------------
  "POST /market/orders/:id/returns": write("user", async (ctx, r) => {
    const o = await rowOf(ctx, "ttMarketOrders", r.params.id, "That order");
    if (o.userId !== r.userId) throw fail(404, "That order was not found", "NOT_FOUND"); // never say it exists
    const b = r.body(z.object({ kind: z.enum(["return", "cancel"]), reason: z.enum(["wrong_item", "damaged", "not_as_described", "changed_mind", "late", "other"]), details: z.string().trim().max(1000).optional() }));
    if (b.kind === "cancel" && !CANCEL_OK.includes(o.status)) throw fail(400, "This order is already on the way or finished. Ask for a return once it arrives.", "TOO_LATE_TO_CANCEL");
    if (b.kind === "return") {
      if (!RETURN_OK.includes(o.status)) throw fail(400, "You can ask for a return after the order arrives", "NOT_DELIVERED");
      const delivered = [...o.timeline].reverse().find((t) => /deliver|received|released/i.test(t.what));
      if (delivered && Date.parse(delivered.at) < Date.now() - RETURN_DAYS * 864e5) throw fail(400, `Returns are accepted within ${RETURN_DAYS} days of delivery`, "TOO_LATE_TO_RETURN");
    }
    const open = (await ctx.db.query("ttMarketReturns").withIndex("by_orderId", (q) => q.eq("orderId", o._id)).take(20)).find((x) => ["requested", "accepted", "received"].includes(x.status));
    if (open) throw fail(400, "You already have a request open for this order", "ALREADY_OPEN");
    const id = await ctx.db.insert("ttMarketReturns", {
      orderId: o._id, buyerId: r.userId, sellerId: o.sellerId, shopId: o.shopId, kind: b.kind, reason: b.reason, details: b.details || undefined, status: "requested",
      history: [{ at: Date.now(), by: r.userId, status: "requested", note: b.details ? clip(b.details, 300) : undefined }],
    });
    const shop = await ctx.db.get("ttMarketShops", o.shopId);
    await tell(ctx, o.sellerId, `${b.kind === "cancel" ? "Cancellation" : "Return"} asked for order ${o.code}`, `Reason: ${b.reason.replace(/_/g, " ")}`, "/market/returns?as=seller");
    await emit(ctx, o.sellerId, "market.return", `ret:${id}`, { reason: b.reason, kind: b.kind, shop: shop?.name ?? "" });
    await logActivity(ctx, { userId: r.userId, area: "market", title: `${b.kind === "cancel" ? "Cancellation" : "Return"} asked for order ${o.code}`, link: "/market/returns" });
    return created({ id });
  }),
  "GET /market/returns": read("user", async (ctx, r) => {
    const as = r.query(z.object({ as: z.enum(["buyer", "seller"]).default("buyer") })).as;
    const rows = as === "seller"
      ? await ctx.db.query("ttMarketReturns").withIndex("by_sellerId", (q) => q.eq("sellerId", r.userId)).order("desc").take(200)
      : await ctx.db.query("ttMarketReturns").withIndex("by_buyerId", (q) => q.eq("buyerId", r.userId)).order("desc").take(200);
    return { items: await Promise.all(rows.map((x) => rOut(ctx, x))) };
  }),
  "POST /market/returns/:id/status": write("user", async (ctx, r) => {
    const x = await rowOf(ctx, "ttMarketReturns", r.params.id, "That request");
    const side = x.sellerId === r.userId ? "seller" : x.buyerId === r.userId ? "buyer" : null;
    if (!side) throw fail(404, "That request was not found", "NOT_FOUND");
    const b = r.body(z.object({ status: z.string().max(20), note: z.string().trim().max(500).optional() }));
    if (!(side === "seller" ? SELLER_MOVES : BUYER_MOVES)[x.status]?.includes(b.status)) throw fail(400, `A request that is ${x.status} cannot become ${b.status.replace(/_/g, " ")}`, "BAD_STEP");
    await ctx.db.patch("ttMarketReturns", x._id, { status: b.status, history: [...x.history, { at: Date.now(), by: r.userId, status: b.status, note: b.note || undefined }].slice(-50) });
    const o = await ctx.db.get("ttMarketOrders", x.orderId), other = side === "seller" ? x.buyerId : x.sellerId;
    await tell(ctx, other, `Order ${o?.code ?? ""}: ${x.kind === "cancel" ? "cancellation" : "return"} ${b.status.replace(/_/g, " ")}`, b.note, side === "seller" ? "/market/returns" : "/market/returns?as=seller");
    return { ok: true, status: b.status };
  }),
});

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });