/** Businesses (merchants) and who may act for them. Shared by every area. */
import { v } from "convex/values";
import { internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail } from "../kit";

/** Which business the user acts for (X-Merchant-Id or their first one). Admins get read-only access to any business. */
export const access = internalQuery({
  args: { userId: v.id("ttUsers"), wanted: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const memberships = await ctx.db.query("ttMerchantMembers").withIndex("by_userId", (q) => q.eq("userId", a.userId)).take(50);
    const wantedId = a.wanted ? ctx.db.normalizeId("ttMerchants", a.wanted) : null;
    if (a.wanted && !wantedId) return null;
    const pick = wantedId
      ? memberships.find((m) => m.merchantId === wantedId)
      : [...memberships].sort((x, y) => Number(x.status === "paused") - Number(y.status === "paused"))[0];
    if (pick) {
      const m = await ctx.db.get("ttMerchants", pick.merchantId);
      if (!m) return null;
      return { merchantId: m._id, name: m.name, role: pick.role, staffRole: pick.staffRole ?? null, viewOnly: false, paused: pick.status === "paused" };
    }
    if (wantedId) {
      const u = await ctx.db.get("ttUsers", a.userId);
      const m = await ctx.db.get("ttMerchants", wantedId);
      if (u?.roles.includes("admin") && m) return { merchantId: m._id, name: m.name, role: "viewer", staffRole: null, viewOnly: true, paused: false };
    }
    return null;
  },
});

export async function getMerchant(ctx: QueryCtx, id: Id<"ttMerchants">): Promise<Doc<"ttMerchants">> {
  const m = await ctx.db.get("ttMerchants", id);
  if (!m) throw fail(404, "Business not found", "NOT_FOUND");
  return m;
}

/** A business id from a URL/body (text): null when malformed or missing. */
export async function merchantFromText(ctx: QueryCtx, id: string | undefined | null): Promise<Doc<"ttMerchants"> | null> {
  const nid = id ? ctx.db.normalizeId("ttMerchants", id) : null;
  return nid ? await ctx.db.get("ttMerchants", nid) : null;
}

export function requireActive(m: Doc<"ttMerchants">) {
  if (m.status !== "active") throw fail(403, `${m.name} is ${m.status}. Wait for approval.`, "MERCHANT_INACTIVE");
}

/** Short public shape of a business, as the app lists it. */
export const merchantOut = (m: Doc<"ttMerchants">) => ({
  id: m._id, business_name: m.name, businessName: m.name, kind: m.kind, category: m.category ?? null, status: m.status,
  slug: m.slug ?? null, till_code: m.tillCode ?? null, location: m.location ?? null, verified: m.verified, logo: m.logo ?? null,
  country: m.country, currency: m.currency, waas_account: m.waasAccount ?? null, kyc_status: m.kycStatus,
});

/** Merchants list for screens (bounded). */
export const byIds = internalQuery({
  args: { ids: v.array(v.id("ttMerchants")) },
  handler: async (ctx, a) => {
    const rows = await Promise.all(a.ids.slice(0, 100).map((id) => ctx.db.get("ttMerchants", id)));
    return rows.filter((m): m is Doc<"ttMerchants"> => !!m).map(merchantOut);
  },
});
