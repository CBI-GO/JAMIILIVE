/** Market rules: order money, auctions, and the timed steps. Money only moves through core/escrow.ts. */
import { tally } from "../social/stats";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, formatKes, kes } from "../kit";
import { inMs, nowIso } from "../lib";
import { settle, walletOf } from "../core/escrow";
import { queueWhatsApp } from "../core/reawap";
import { internal } from "../../_generated/api";

export type Order = Doc<"ttMarketOrders">;
export type Auction = Doc<"ttMarketAuctions">;
export const HOLD_PCT = 25, RECEIVE_HOURS = 24, PAY_HOURS = 24, AUTO_RELEASE_HOURS = 48;
const SNIPE_MS = 2 * 60_000; // a bid in the last 2 minutes adds 2 minutes
export async function notify(ctx: MutationCtx, to: Array<Id<"ttUsers"> | undefined>, title: string, body?: string | null, link?: string) {
  for (const userId of new Set(to.filter((x): x is Id<"ttUsers"> => !!x))) await ctx.db.insert("ttNotices", { userId, title: title.slice(0, 140), body: body?.slice(0, 280) ?? undefined, link });
}
export async function admins(ctx: QueryCtx) { return (await ctx.db.query("ttUsers").withIndex("by_phone").take(5000)).filter((u) => u.roles.includes("admin")).map((u) => u._id).slice(0, 20); }
export const refOf = (o: { _id: string }) => o._id.slice(-8).toUpperCase();
export const step = (o: Order, what: string, by: string) => [...o.timeline, { what, by, at: nowIso() }];

// ---------------- orders ----------------
export async function restock(ctx: MutationCtx, lines: Order["lines"]) {
  for (const l of lines) { const i = await ctx.db.get("ttMarketItems", l.itemId); if (i) await ctx.db.patch("ttMarketItems", i._id, { stock: i.stock === undefined ? undefined : i.stock + l.qty, sold: Math.max(0, i.sold - l.qty), status: i.status === "sold_out" ? "active" : i.status }); }
}
export async function releaseOrder(ctx: MutationCtx, o: Order, by: string) {
  const seller = await walletOf(ctx, o.sellerId);
  if (!seller) throw fail(400, "The seller’s Jamii Wallet is not active — the money stays held until it is.", "SELLER_WALLET");
  const rider = o.rider?.userId ? await walletOf(ctx, o.rider.userId) : null, shop = await ctx.db.get("ttMarketShops", o.shopId);
  await settle(ctx, o.goodsRef, seller); await settle(ctx, o.deliveryRef, rider ?? seller);
  const split = { goods: kes(o.goodsCents), delivery: kes(o.deliveryCents), paidSeller: kes(o.goodsCents), paidRider: rider ? kes(o.deliveryCents) : 0, riderViaSeller: !rider && o.deliveryCents > 0, releasedAt: nowIso() };
  await ctx.db.patch("ttMarketOrders", o._id, { status: "released", releaseAfter: undefined, split: JSON.stringify(split), timeline: step(o, "released", by) });
  // the Leaders page counts a sale once the buyer has the goods and the seller is paid
  for (const l of o.lines) await tally(ctx, `item:${l.itemId}`, "sales", l.qty, o.userId);
  await notify(ctx, [o.sellerId], `Paid: ${formatKes(o.goodsCents)} for order ${refOf(o)}`, "Released to your Jamii Wallet.", `/market/orders/${o._id}`);
  if (o.rider) await queueWhatsApp(ctx, o.rider.phone, `Jamii: delivery confirmed. ${rider ? `${formatKes(o.deliveryCents)} is on its way to your Jamii Wallet.` : `${shop?.name ?? "The shop"} received your ${formatKes(o.deliveryCents)} fee to pass on — open a Jamii Wallet to be paid directly next time.`}`);
  return split;
}
export async function refundOrder(ctx: MutationCtx, o: Order, by: string) {
  await settle(ctx, o.goodsRef); await settle(ctx, o.deliveryRef); await restock(ctx, o.lines);
  await ctx.db.patch("ttMarketOrders", o._id, { status: "refunded", releaseAfter: undefined, timeline: step(o, "refunded", by) });
  await notify(ctx, [o.userId, by === "buyer" ? o.sellerId : undefined], "Order refunded", `${formatKes(o.goodsCents + o.deliveryCents)} goes back to the buyer’s wallet.`, `/market/orders/${o._id}`);
}

// ---------------- auctions ----------------
export const minNext = (a: Auction) => (a.topCents ? Math.ceil(Number((((a.topCents / 100) * (100 + a.raisePct)) / 100).toFixed(2))) : Math.ceil(a.startCents / 100));
export async function auctionOf(ctx: QueryCtx, id: string) {
  const aid = ctx.db.normalizeId("ttMarketAuctions", id), iid = ctx.db.normalizeId("ttMarketItems", id);
  const a = aid ? await ctx.db.get("ttMarketAuctions", aid) : iid ? await ctx.db.query("ttMarketAuctions").withIndex("by_itemId", (q) => q.eq("itemId", iid)).first() : null, i = a && (await ctx.db.get("ttMarketItems", a.itemId));
  if (!a || !i) throw fail(404, "Auction not found", "NOT_FOUND");
  return { a, i };
}
export const heldBid = async (ctx: QueryCtx, a: Auction, userId: Id<"ttUsers">) => (await ctx.db.query("ttMarketBids").withIndex("by_auctionId_and_userId", (q) => q.eq("auctionId", a._id).eq("userId", userId)).take(500)).find((b) => b.status === "held") ?? null;
/** What may be bid now, and how much more must be held. Raising your own bid only holds the difference. */
export async function checkBid(ctx: QueryCtx, id: string, userId: Id<"ttUsers">, amount: number) {
  const { a, i } = await auctionOf(ctx, id);
  if (a.status !== "live" || a.endsAt <= nowIso()) throw fail(400, a.status === "scheduled" ? "Bidding has not started yet" : "This auction is not open for bids", "NOT_OPEN");
  if ((await ctx.db.get("ttMarketShops", a.shopId))?.isDemo) throw fail(400, "This is an example auction. You cannot bid.", "DEMO");
  if (a.sellerId === userId) throw fail(400, "You cannot bid on your own item", "OWN_ITEM");
  const min = minNext(a);
  if (amount < min) throw fail(400, `Bid at least KES ${min.toLocaleString("en-KE")} (${a.raisePct}% above the current bid)`, "BID_TOO_LOW");
  const mine = await heldBid(ctx, a, userId), holdCents = Math.ceil((amount * a.holdPct) / 100) * 100;
  return { a, i, mine, holdCents, extra: Math.max(0, holdCents - (mine?.holdCents ?? 0)) };
}
const giveBack = async (ctx: MutationCtx, b: Doc<"ttMarketBids">) => { for (const r of b.refs) await settle(ctx, r); await ctx.db.patch("ttMarketBids", b._id, { status: "released" }); };
/** The hold is done: the bid counts only if nobody went higher meanwhile. */
export async function commitBid(ctx: MutationCtx, id: string, userId: Id<"ttUsers">, amount: number, ref: string | null) {
  let c: Awaited<ReturnType<typeof checkBid>>;
  try { c = await checkBid(ctx, id, userId, amount); if (c.extra > 0 && !ref) throw fail(400, "Please try again", "RETRY"); }
  catch { await settle(ctx, ref); return null; } // the caller says "someone bid higher"
  const { a, i, mine } = c, endsAt = Date.parse(a.endsAt) - Date.now() < SNIPE_MS ? new Date(Date.parse(a.endsAt) + SNIPE_MS).toISOString() : a.endsAt;
  if (mine) await ctx.db.patch("ttMarketBids", mine._id, { status: "raised", refs: [] });
  await ctx.db.insert("ttMarketBids", { auctionId: a._id, userId, cents: amount * 100, holdCents: Math.max(c.holdCents, mine?.holdCents ?? 0), refs: [...(mine?.refs ?? []), ...(ref ? [ref] : [])], status: "held" });
  await ctx.db.patch("ttMarketAuctions", a._id, { topCents: amount * 100, topBidder: userId, bids: a.bids + 1, endsAt, dueAt: endsAt });
  const next = minNext({ ...a, topCents: amount * 100 }), link = `/market/item/${i._id}`;
  if (a.topBidder && a.topBidder !== userId) { const b = await heldBid(ctx, a, a.topBidder); if (b) await giveBack(ctx, b); await notify(ctx, [a.topBidder], `You've been outbid on ${i.title}`, `New bid KES ${amount}. Your hold was given back. Bid again from KES ${next}.`, link); }
  await notify(ctx, [a.sellerId], `New bid: KES ${amount}`, i.title, link);
  return { held: kes(c.holdCents), nextMin: next, extended: endsAt !== a.endsAt, auction: { id: a._id, top_bid: amount, ends_at: endsAt, bids: a.bids + 1 } };
}
/** The winner's remaining money: claimed here so two taps can't hold it twice. */
export async function claimBalance(ctx: MutationCtx, id: string, userId?: Id<"ttUsers">) {
  const { a, i } = await auctionOf(ctx, id);
  if (userId && a.winnerId !== userId) throw fail(403, "Only the winner can pay", "FORBIDDEN");
  if (a.status !== "awaiting_payment" || !a.winnerId) throw fail(400, "Nothing to pay on this auction", "BAD_STATE");
  if (a.paying && a.paying > nowIso()) throw fail(400, "Payment is already being processed", "BUSY");
  const b = await heldBid(ctx, a, a.winnerId);
  await ctx.db.patch("ttMarketAuctions", a._id, { paying: inMs(2 * 60_000) });
  return { auctionId: a._id, payerId: a.winnerId, cents: Math.max(0, (a.topCents ?? 0) - (b?.holdCents ?? 0)), note: `Auction ${i.title}` };
}
export async function balanceHeld(ctx: MutationCtx, id: string, ref: string | null, ok: boolean, first: boolean) {
  const { a, i } = await auctionOf(ctx, id), link = `/market/item/${i._id}`, total = formatKes(a.topCents ?? 0);
  if (a.status !== "awaiting_payment" || !a.winnerId) { await settle(ctx, ref); return; }
  if (!ok) { await ctx.db.patch("ttMarketAuctions", a._id, { paying: undefined }); if (first) await notify(ctx, [a.winnerId], `You won ${i.title} — pay the balance`, `Add money to your Jamii Wallet and tap Pay balance within ${PAY_HOURS} h, or the win is cancelled.`, link); return; }
  const b = await heldBid(ctx, a, a.winnerId);
  if (b) await ctx.db.patch("ttMarketBids", b._id, { status: "captured" });
  await ctx.db.patch("ttMarketAuctions", a._id, { status: "in_escrow", balanceRef: ref ?? undefined, paying: undefined, dueAt: inMs(RECEIVE_HOURS * 36e5) });
  await notify(ctx, [a.winnerId], `🎉 You won ${i.title}`, `${total} is held safely. When it arrives tap Received — or Reject to get your money back — within ${RECEIVE_HOURS} h.`, link);
  await notify(ctx, [a.sellerId], `Sold: ${i.title} for ${total}`, "The money is held. Deliver now — it goes to your wallet when the buyer confirms.", link);
}
export async function decide(ctx: MutationCtx, id: string, decision: "received" | "rejected" | "auto_released", userId?: Id<"ttUsers">, note?: string) {
  const { a, i } = await auctionOf(ctx, id), link = `/market/item/${i._id}`, total = formatKes(a.topCents ?? 0);
  if (decision !== "auto_released" && a.winnerId !== userId) throw fail(403, "Only the buyer can confirm", "FORBIDDEN");
  if (a.status !== "in_escrow") throw fail(400, "This auction is not waiting for you", "BAD_STATE");
  if (decision === "rejected" && !note) throw fail(400, "Say why you are rejecting it", "NOTE_REQUIRED");
  const b = (await ctx.db.query("ttMarketBids").withIndex("by_auctionId_and_userId", (q) => q.eq("auctionId", a._id).eq("userId", a.winnerId!)).take(500)).find((x) => x.status === "captured"), refs = [...(b?.refs ?? []), ...(a.balanceRef ? [a.balanceRef] : [])];
  const back = decision === "rejected", wallet = back ? undefined : await walletOf(ctx, a.sellerId);
  if (!back && !wallet) throw fail(400, "The auctioneer has no active Jamii Wallet — contact support", "SELLER_WALLET");
  for (const r of refs) await settle(ctx, r, wallet ?? undefined);
  await ctx.db.patch("ttMarketAuctions", a._id, { status: back ? "refunded" : "released", decision, note, dueAt: undefined });
  if (back) { await ctx.db.patch("ttMarketItems", i._id, { status: "hidden" }); await notify(ctx, [a.sellerId], `Buyer rejected ${i.title}`, `Refunded to the buyer. Reason: ${note}`, link); await notify(ctx, [a.winnerId], "Refund started", `${total} is going back to your Jamii Wallet.`, link); }
  else await notify(ctx, [a.sellerId], `💰 ${total} released to your wallet`, `${i.title}${decision === "auto_released" ? " (buyer did not answer in time)" : " — buyer confirmed"}`, link);
  return back ? "refunded" : "released";
}
/** Every minute: open and end auctions, cancel unpaid wins, release after no answer. */
export async function tick(ctx: MutationCtx) {
  const now = nowIso(), due = (status: string) => ctx.db.query("ttMarketAuctions").withIndex("by_status_and_dueAt", (q) => q.eq("status", status).gt("dueAt", "").lte("dueAt", now)).take(20);
  for (const a of await due("scheduled")) await ctx.db.patch("ttMarketAuctions", a._id, { status: "live", dueAt: a.endsAt });
  for (const a of await due("live")) {
    const i = await ctx.db.get("ttMarketItems", a.itemId);
    if (!a.topBidder) { await ctx.db.patch("ttMarketAuctions", a._id, { status: "ended_no_bids", dueAt: undefined }); await notify(ctx, [a.sellerId], `No bids on ${i?.title ?? "your item"}`, "The auction ended without bids. You can list it again.", `/market/item/${a.itemId}`); continue; }
    await ctx.db.patch("ttMarketAuctions", a._id, { status: "awaiting_payment", winnerId: a.topBidder, dueAt: inMs(PAY_HOURS * 36e5) });
    if (i) await ctx.db.patch("ttMarketItems", i._id, { status: "sold_out" });
    await ctx.scheduler.runAfter(0, internal.jamii.market.data.collect, { auctionId: a._id, first: true });
  }
  for (const a of await due("awaiting_payment")) {
    if (a.paying && a.paying > now) continue;
    const b = a.winnerId ? await heldBid(ctx, a, a.winnerId) : null; if (b) await giveBack(ctx, b);
    await ctx.db.patch("ttMarketAuctions", a._id, { status: "cancelled", dueAt: undefined }); await ctx.db.patch("ttMarketItems", a.itemId, { status: "hidden" });
    await notify(ctx, [a.sellerId, a.winnerId], "Auction cancelled", `The winner did not pay the balance in ${PAY_HOURS} h. The hold was given back.`, `/market/item/${a.itemId}`);
  }
  for (const a of await due("in_escrow")) { if (await walletOf(ctx, a.sellerId)) await decide(ctx, a._id, "auto_released"); else await ctx.db.patch("ttMarketAuctions", a._id, { dueAt: inMs(36e5) }); }
  for (const o of await ctx.db.query("ttMarketOrders").withIndex("by_status_and_releaseAfter", (q) => q.eq("status", "delivered").gt("releaseAfter", "").lte("releaseAfter", now)).take(20)) { if (await walletOf(ctx, o.sellerId)) await releaseOrder(ctx, o, "auto"); else await ctx.db.patch("ttMarketOrders", o._id, { releaseAfter: inMs(36e5) }); }
}