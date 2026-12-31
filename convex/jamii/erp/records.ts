/** Small lists that different businesses keep (rooms, quotes, queues, campaigns ...). Values are plain JSON with money in KES. */
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, jsonOr } from "../kit";

type Mid = Id<"ttMerchants">;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Data = Record<string, any>;
export type Rec = { _id: Id<"ttErpRecords">; m: Mid; key: string; status: string | undefined; d: Data; out: Data };
export function rec(r: Doc<"ttErpRecords">): Rec {
  const d = jsonOr<Data>(r.data, {});
  return { _id: r._id, m: r.merchantId, key: r.key, status: r.status, d, out: { ...d, id: r._id, ...(r.status ? { status: r.status } : {}), created_at: new Date(r._creationTime).toISOString() } };
}
export const list = async (ctx: QueryCtx, m: Mid, kind: string, n = 300) => (await ctx.db.query("ttErpRecords").withIndex("by_merchantId_and_kind", (q) => q.eq("merchantId", m).eq("kind", kind)).order("desc").take(n)).map(rec);
export async function add(ctx: MutationCtx, m: Mid, kind: string, key: string, d: Data, status?: string, createdBy?: Id<"ttUsers">) {
  const id = await ctx.db.insert("ttErpRecords", { merchantId: m, kind, key, status, data: JSON.stringify(d), createdBy });
  return rec((await ctx.db.get("ttErpRecords", id))!);
}
export async function save(ctx: MutationCtx, r: Rec, d: Data, status = r.status) {
  Object.assign(r.d, d); Object.assign(r.out, d, status ? { status } : {}); r.status = status;
  await ctx.db.patch("ttErpRecords", r._id, { data: JSON.stringify(r.d), status });
  return r;
}
export async function find(ctx: QueryCtx, m: Mid, kind: string, key: string) {
  const r = await ctx.db.query("ttErpRecords").withIndex("by_merchantId_and_kind_and_key", (q) => q.eq("merchantId", m).eq("kind", kind).eq("key", key)).first();
  return r ? rec(r) : null;
}
/** By its public code, whichever business it belongs to. */
export async function byCode(ctx: QueryCtx, kind: string, key: string, what = "Not found") {
  const r = await ctx.db.query("ttErpRecords").withIndex("by_kind_and_key", (q) => q.eq("kind", kind).eq("key", key)).first();
  if (!r) throw fail(404, what, "NOT_FOUND");
  return rec(r);
}
export async function one(ctx: QueryCtx, m: Mid, kind: string, id: string, what = "Not found") {
  const rid = ctx.db.normalizeId("ttErpRecords", id), r = rid ? await ctx.db.get("ttErpRecords", rid) : null;
  if (!r || r.merchantId !== m || r.kind !== kind) throw fail(404, what, "NOT_FOUND");
  return rec(r);
}
export const remove = (ctx: MutationCtx, r: Rec) => ctx.db.delete("ttErpRecords", r._id);