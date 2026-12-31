import { defineTable } from "convex/server";
import { v } from "convex/values";

const S = v.string(), N = v.number(), O = v.optional, U = v.id("ttUsers"), SHOP = v.id("ttMarketShops"), ITEM = v.id("ttMarketItems");
/** Jamii "market" tables: shops, items, cart, orders with safe holding, auctions, ads. Money is whole cents. */
export const jamiiMarketTables = {
  ttMarketShops: defineTable({
    ownerId: U, name: S, category: S, about: O(S), logoUrl: O(S), coverUrl: O(S), phone: O(S), email: O(S), area: O(S), lat: O(N), lng: O(N), status: S, // pending | verified | rejected | suspended
    auctioneer: S, // none | pending | verified | rejected
    note: O(S), deliveryCents: N, followers: N, endorsements: O(N), stars: O(N), reviews: O(N), verifiedAt: O(S), isDemo: O(v.boolean()),
    merchantId: O(v.id("ttMerchants")), // the business account behind the shop
  })
    .index("by_ownerId", ["ownerId"])
    .index("by_merchantId", ["merchantId"])
    .index("by_status", ["status"]),
  ttMarketItems: defineTable({
    shopId: SHOP, kind: S, title: S, description: O(S), category: S, priceCents: N, priceUnit: O(S), images: v.array(S), stock: O(N), condition: O(S), sku: O(S), syncedAt: O(S), attrs: S, area: O(S), lat: O(N), lng: O(N), status: S, // active | hidden | sold_out
    views: N, sold: N, saves: N, endorsements: O(N), // verified people and businesses who endorse it (stars are no longer shown)
    wasCents: O(N), // the price before the sale
    options: O(v.array(v.object({ name: S, values: v.array(S) }))), // Size: S, M, L
    stars: O(N), reviews: O(N), // sum of stars and how many buyers reviewed
  })
    .index("by_shopId_and_sku", ["shopId", "sku"])
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes -- newest first
    .index("by_shopId", ["shopId"])
    .index("by_status_and_kind", ["status", "kind"]),
  ttMarketSaves: defineTable({ userId: U, itemId: ITEM }).index("by_userId_and_itemId", ["userId", "itemId"]),
  ttMarketFollows: defineTable({ userId: U, shopId: SHOP })
    .index("by_userId_and_shopId", ["userId", "shopId"])
    .index("by_shopId", ["shopId"]),
  ttMarketCart: defineTable({ userId: U, itemId: ITEM, qty: N, choice: O(S) }).index("by_userId_and_itemId", ["userId", "itemId"]),
  ttMarketOrders: defineTable({
    userId: U, shopId: SHOP, sellerId: U, status: S, // holding | paid_held | packed | on_the_way | delivered | disputed | released | refunded | failed
    lines: v.array(v.object({ itemId: ITEM, title: S, cents: N, qty: N, image: O(S), choice: O(S) })), goodsCents: N, deliveryCents: N, address: S, code: S, goodsRef: O(S), deliveryRef: O(S),
    rider: O(v.object({ name: S, phone: S, plate: O(S), userId: O(U) })), dispute: O(S), releaseAfter: O(S), timeline: v.array(v.object({ what: S, by: S, at: S })), split: O(S),
  })
    .index("by_userId", ["userId"])
    .index("by_sellerId", ["sellerId"])
    .index("by_status_and_releaseAfter", ["status", "releaseAfter"]),
  ttMarketAuctions: defineTable({
    itemId: ITEM, shopId: SHOP, sellerId: U, startCents: N, raisePct: N, holdPct: N, startsAt: S, endsAt: S, status: S, // scheduled | live | awaiting_payment | in_escrow | released | refunded | cancelled | ended_no_bids
    dueAt: O(S), // when the next automatic step happens
    topCents: O(N), topBidder: O(U), bids: N, winnerId: O(U), balanceRef: O(S), paying: O(S), decision: O(S), note: O(S),
  })
    .index("by_itemId", ["itemId"])
    .index("by_status_and_dueAt", ["status", "dueAt"]),
  ttMarketBids: defineTable({ auctionId: v.id("ttMarketAuctions"), userId: U, cents: N, holdCents: N, refs: v.array(S), status: S }) // held | raised | released | captured
    // newest bid first
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_auctionId", ["auctionId"])
    .index("by_auctionId_and_userId", ["auctionId", "userId"])
    .index("by_userId", ["userId"]),
  // Only people who bought and received the item can review it, once per order.
  ttMarketReviews: defineTable({ itemId: ITEM, shopId: SHOP, orderId: v.id("ttMarketOrders"), userId: U, stars: N, body: O(S), choice: O(S), hidden: v.boolean() })
    .index("by_itemId_and_hidden", ["itemId", "hidden"])
    .index("by_shopId_and_hidden", ["shopId", "hidden"])
    .index("by_orderId_and_itemId", ["orderId", "itemId"]),
  ttMarketAds: defineTable({ title: S, subtitle: O(S), imageUrl: S, link: O(S), sort: N, active: v.boolean(), isDemo: O(v.boolean()) }).index("by_active_and_sort", ["active", "sort"]),
};