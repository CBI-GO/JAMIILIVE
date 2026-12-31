/** ID papers of a person or a business: kept in Convex storage until a Jamii admin approves or refuses them (Admin → ID papers). */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { ActionCtx, MutationCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { fail } from "../kit";
import { bad, nowIso } from "../lib";

/** "12345678" → "1*****78": all that stays of a person's ID number. */
export const maskId = (n: string) => (n.length < 4 ? "*".repeat(n.length) : n[0] + "*".repeat(n.length - 3) + n.slice(-2));
/** The answer is given, or the account is gone: a PERSON's photos are deleted and the ID number is hidden. Business papers are kept. */
export async function scrub(ctx: MutationCtx, requestId: string | undefined, gone = false) {
  const k = requestId ? await ctx.db.query("ttKycPapers").withIndex("by_requestId", (q) => q.eq("requestId", requestId)).first() : null;
  if (!k || k.area !== "wallet") return;
  for (const f of k.files) await ctx.storage.delete(f.storageId);
  if (gone) await ctx.db.delete("ttKycPapers", k._id); else await ctx.db.patch("ttKycPapers", k._id, { files: [], ...(k.idNumber ? { idNumber: k.idNumber.includes("*") ? k.idNumber : maskId(k.idNumber) } : {}), ...(k.status === "waiting" ? { status: "approved", decidedAt: nowIso() } : {}) });
}
export async function savePapers(ctx: ActionCtx, p: { requestId: string; area: "wallet" | "business"; refId: string; name: string; phone?: string; idNumber?: string; files: Array<{ label: string; data: string }> }) {
  const files: Array<{ label: string; type: string; storageId: Id<"_storage"> }> = [];
  for (const f of p.files) {
    const m = /^data:(image\/(?:jpeg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(f.data);
    if (!m) throw bad(`${f.label}: add a photo or a PDF`, "BAD_FILE");
    files.push({ label: f.label, type: m[1], storageId: await ctx.storage.store(new Blob([Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0))], { type: m[1] })) });
  }
  await ctx.runMutation(internal.jamii.core.papers.save, { ...p, files });
}
export const save = internalMutation({
  args: { requestId: v.string(), area: v.string(), refId: v.string(), name: v.string(), phone: v.optional(v.string()), idNumber: v.optional(v.string()), files: v.array(v.object({ label: v.string(), type: v.string(), storageId: v.id("_storage") })) },
  handler: async (ctx, a): Promise<null> => { await ctx.db.insert("ttKycPapers", { ...a, status: "waiting" }); return null; },
});
export const waiting = internalQuery({
  args: {},
  handler: async (ctx) => ({
    items: await Promise.all((await ctx.db.query("ttKycPapers").withIndex("by_status", (q) => q.eq("status", "waiting")).take(50)).map(async (k) => ({
      id: k._id, kind: k.area === "business" ? "business" : "person", name: k.name, phone: k.phone ?? null, id_number: k.idNumber ?? null, at: new Date(k._creationTime).toISOString(),
      files: await Promise.all(k.files.map(async (f) => ({ label: f.label, type: f.type, url: await ctx.storage.getUrl(f.storageId) }))),
    }))),
  }),
});
/** The admin's answer. The person or business is told by their area's onOnboarding. */
export const decide = internalMutation({
  args: { adminId: v.id("ttUsers"), id: v.string(), ok: v.boolean(), why: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const id = ctx.db.normalizeId("ttKycPapers", a.id), k = id ? await ctx.db.get("ttKycPapers", id) : null;
    if (!k || k.status !== "waiting") throw fail(404, "Not found, or already answered", "NOT_FOUND");
    if (k.area === "wallet" && k.refId === a.adminId) throw fail(400, "Someone else must check your own ID", "OWN");
    await ctx.db.patch("ttKycPapers", k._id, { status: a.ok ? "approved" : "rejected", by: a.adminId, why: a.why, decidedAt: nowIso() });
    await scrub(ctx, k.requestId);
    await ctx.db.insert("ttAudit", { userId: a.adminId, action: a.ok ? "kyc.approve" : "kyc.reject", entity: k.area, entityId: k.refId });
    await ctx.scheduler.runAfter(0, internal.jamii.core.moneyOut.complete, { ref: k.requestId, kind: "onboarding", success: a.ok, resultDesc: a.why ?? (a.ok ? "Approved" : "Please send clearer papers"), providerRef: "" });
    return { ok: true };
  },
});
