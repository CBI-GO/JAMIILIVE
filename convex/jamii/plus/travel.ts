// 31. NEW FILE: convex/jamii/plus/travel.ts
/**
 * Batch 9 — GetGo: trip plans (one place for travel, stays, things to do, reminders and documents), sharing a plan with a
 * link that can be revoked, saved places, and an address book of parcel recipients.
 *   GET/POST /getgo/plans · GET/PATCH/DELETE /getgo/plans/:id
 *   POST /getgo/plans/:id/shares · DELETE /getgo/plans/:id/shares/:shareId · GET /getgo/shared/:token (no sign-in)
 *   GET/POST /getgo/places · PATCH/DELETE /getgo/places/:id   (kind: place | recipient)
 * A revoked link stops working at once. Shared plans never show the owner's phone or saved places.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { QueryCtx } from "../../_generated/server";
import type { Doc } from "../../_generated/dataModel";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail } from "../kit";
import { normalizePhone } from "../lib";
import { gated, logActivity, rowOf } from "./common";

const MAX_PLANS = 100, MAX_ITEMS = 150, MAX_SHARES = 10, MAX_PLACES = 200;
const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const ITEM = z.object({
  id: z.string().min(1).max(40), kind: z.enum(["travel", "stay", "place", "reminder", "document", "note"]), title: z.string().trim().min(1, "Give each step a title").max(140),
  day: DAY.optional().nullable(), time: z.string().regex(/^\d{2}:\d{2}$/).optional().nullable(), note: z.string().trim().max(1000).optional().nullable(),
  link: z.string().trim().max(400).optional().nullable(), done: z.boolean().optional(),
});
const PLAN = z.object({
  title: z.string().trim().min(2, "Name the trip").max(80), from: z.string().trim().max(80).optional().nullable(), to: z.string().trim().max(80).optional().nullable(),
  startDate: DAY.optional().nullable(), endDate: DAY.optional().nullable(), items: z.array(ITEM).max(MAX_ITEMS).optional(),
});
/** Only links to Jamii pages or the web: never javascript: or data: links in a plan that others open. */
const safeLink = (l?: string | null) => (l && (/^\/[^/]/.test(l) || /^https:\/\//i.test(l)) ? l : undefined);
const cleanItems = (items: z.infer<typeof ITEM>[] = []) => items.map((x) => ({ id: x.id, kind: x.kind, title: x.title, day: x.day || undefined, time: x.time || undefined, note: x.note || undefined, link: safeLink(x.link), done: x.done || undefined }));

const planOut = (x: Doc<"ttTripPlans">) => ({
  id: x._id, title: x.title, from: x.from ?? null, to: x.to ?? null, start_date: x.startDate ?? null, end_date: x.endDate ?? null,
  items: [...x.items].sort((a, b) => (a.day ?? "9999").localeCompare(b.day ?? "9999") || (a.time ?? "99").localeCompare(b.time ?? "99")).map((i) => ({ ...i, day: i.day ?? null, time: i.time ?? null, note: i.note ?? null, link: i.link ?? null, done: !!i.done })),
  updated_at: new Date(x.updatedAt).toISOString(),
});
const planIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttTripPlans", id, "That trip plan"); if (x.userId !== r.userId) throw fail(404, "That trip plan was not found", "NOT_FOUND"); return x; };
const hashToken = async (t: string) => { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`trip:${t}`)); return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join(""); };
const newToken = () => { const b = crypto.getRandomValues(new Uint8Array(18)); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };

const PLACE = z.object({
  kind: z.enum(["place", "recipient"]).default("place"), label: z.string().trim().min(1, "Give it a name, e.g. Home").max(60), address: z.string().trim().min(3, "Write the address or landmark").max(300),
  name: z.string().trim().max(80).optional().nullable(), phone: z.string().trim().max(20).optional().nullable(), note: z.string().trim().max(300).optional().nullable(),
  lat: z.number().min(-90).max(90).optional().nullable(), lng: z.number().min(-180).max(180).optional().nullable(),
});
const placeOut = (x: Doc<"ttSavedPlaces">) => ({ id: x._id, kind: x.kind, label: x.label, address: x.address, name: x.name ?? null, phone: x.phone ?? null, note: x.note ?? null, lat: x.lat ?? null, lng: x.lng ?? null, uses: x.uses });
const phoneOrNull = (p?: string | null) => { if (!p) return undefined; try { return normalizePhone(p); } catch { throw fail(400, "Enter a valid phone number, e.g. 0712 345 678", "BAD_PHONE"); } };

export const handlers: Handlers = gated("travel", {
  "GET /getgo/plans": read("user", async (ctx, r) => ({ items: (await ctx.db.query("ttTripPlans").withIndex("by_userId", (q) => q.eq("userId", r.userId)).order("desc").take(MAX_PLANS)).map(planOut) })),
  "POST /getgo/plans": write("user", async (ctx, r) => {
    const b = r.body(PLAN);
    if ((await ctx.db.query("ttTripPlans").withIndex("by_userId", (q) => q.eq("userId", r.userId)).take(MAX_PLANS + 1)).length >= MAX_PLANS) throw fail(400, `You can keep up to ${MAX_PLANS} trip plans. Delete an old one first.`, "TOO_MANY");
    if (b.startDate && b.endDate && b.endDate < b.startDate) throw fail(400, "The trip ends before it starts", "BAD_DATES");
    const id = await ctx.db.insert("ttTripPlans", { userId: r.userId, title: b.title, from: b.from || undefined, to: b.to || undefined, startDate: b.startDate || undefined, endDate: b.endDate || undefined, items: cleanItems(b.items), updatedAt: Date.now() });
    await logActivity(ctx, { userId: r.userId, area: "travel", title: `Trip plan made: ${b.title}`, link: `/getgo/plans/${id}` });
    return created({ plan: planOut((await ctx.db.get("ttTripPlans", id))!) });
  }),
  "GET /getgo/plans/:id": read("user", async (ctx, r) => {
    const x = await planIn(ctx, r, r.params.id);
    const shares = (await ctx.db.query("ttTripShares").withIndex("by_planId", (q) => q.eq("planId", x._id)).take(50)).map((s) => ({ id: s._id, label: s.label ?? null, revoked: !!s.revokedAt, opened: s.opened, created_at: new Date(s._creationTime).toISOString() }));
    return { plan: planOut(x), shares };
  }),
  "PATCH /getgo/plans/:id": write("user", async (ctx, r) => {
    const x = await planIn(ctx, r, r.params.id), b = r.body(PLAN.partial());
    const start = b.startDate !== undefined ? b.startDate || undefined : x.startDate, end = b.endDate !== undefined ? b.endDate || undefined : x.endDate;
    if (start && end && end < start) throw fail(400, "The trip ends before it starts", "BAD_DATES");
    await ctx.db.patch("ttTripPlans", x._id, {
      ...(b.title !== undefined ? { title: b.title } : {}), ...(b.from !== undefined ? { from: b.from || undefined } : {}), ...(b.to !== undefined ? { to: b.to || undefined } : {}),
      startDate: start, endDate: end, ...(b.items !== undefined ? { items: cleanItems(b.items) } : {}), updatedAt: Date.now(),
    });
    return { plan: planOut((await ctx.db.get("ttTripPlans", x._id))!) };
  }),
  "DELETE /getgo/plans/:id": write("user", async (ctx, r) => {
    const x = await planIn(ctx, r, r.params.id);
    for (const s of await ctx.db.query("ttTripShares").withIndex("by_planId", (q) => q.eq("planId", x._id)).take(50)) await ctx.db.delete("ttTripShares", s._id);
    await ctx.db.delete("ttTripPlans", x._id);
    return { ok: true };
  }),
  "POST /getgo/plans/:id/shares": write("user", async (ctx, r) => {
    const x = await planIn(ctx, r, r.params.id), { label } = r.body(z.object({ label: z.string().trim().max(60).optional() }));
    if ((await ctx.db.query("ttTripShares").withIndex("by_planId", (q) => q.eq("planId", x._id)).take(50)).filter((s) => !s.revokedAt).length >= MAX_SHARES) throw fail(400, `Up to ${MAX_SHARES} open links per plan. Revoke one first.`, "TOO_MANY");
    const token = newToken();
    await ctx.db.insert("ttTripShares", { planId: x._id, ownerId: r.userId, tokenHash: await hashToken(token), label: label || undefined, opened: 0 });
    return created({ token, url: `${r.appUrl}/plan/${token}` });
  }),
  "DELETE /getgo/plans/:id/shares/:shareId": write("user", async (ctx, r) => {
    const x = await planIn(ctx, r, r.params.id), s = await rowOf(ctx, "ttTripShares", r.params.shareId, "That link");
    if (s.planId !== x._id) throw fail(404, "That link was not found", "NOT_FOUND");
    if (!s.revokedAt) await ctx.db.patch("ttTripShares", s._id, { revokedAt: Date.now() });
    return { ok: true };
  }),
  /** Opening a shared plan counts the visit, so it runs as a save. */
  "GET /getgo/shared/:token": write("public", async (ctx, r) => {
    const tokenHash = await hashToken(r.params.token);
    const row = await ctx.db.query("ttTripShares").withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash)).first();
    if (!row || row.revokedAt) throw fail(404, "This trip link was turned off by its owner, or it is wrong.", "LINK_OFF");
    const plan = await ctx.db.get("ttTripPlans", row.planId);
    if (!plan) throw fail(404, "This trip plan was deleted.", "LINK_OFF");
    await ctx.db.patch("ttTripShares", row._id, { opened: row.opened + 1 });
    const owner = await ctx.db.get("ttUsers", plan.userId), out = planOut(plan);
    // documents can hold ticket numbers: others see that a document exists, not its notes or link
    return { plan: { ...out, items: out.items.map((i) => (i.kind === "document" ? { ...i, note: null, link: null } : i)) }, shared_by: owner?.name?.split(" ")[0] ?? "A Jamii user" };
  }),

  // ---------------- saved places and parcel recipients ----------------
  "GET /getgo/places": read("user", async (ctx, r) => {
    const kind = r.query(z.object({ kind: z.enum(["place", "recipient"]).optional() })).kind;
    const rows = [];
    for (const k of kind ? [kind] : ["place", "recipient"]) rows.push(...(await ctx.db.query("ttSavedPlaces").withIndex("by_userId_and_kind", (q) => q.eq("userId", r.userId).eq("kind", k)).take(MAX_PLACES)));
    return { items: rows.sort((a, b) => b.uses - a.uses || a.label.localeCompare(b.label)).map(placeOut) };
  }),
  "POST /getgo/places": write("user", async (ctx, r) => {
    const b = r.body(PLACE);
    if ((await ctx.db.query("ttSavedPlaces").withIndex("by_userId_and_kind", (q) => q.eq("userId", r.userId).eq("kind", b.kind)).take(MAX_PLACES + 1)).length >= MAX_PLACES) throw fail(400, `Up to ${MAX_PLACES} saved ${b.kind === "place" ? "places" : "recipients"}`, "TOO_MANY");
    if (b.kind === "recipient" && !b.phone) throw fail(400, "Add the recipient's phone number, so the rider can call", "PHONE_REQUIRED");
    const id = await ctx.db.insert("ttSavedPlaces", { userId: r.userId, kind: b.kind, label: b.label, address: b.address, name: b.name || undefined, phone: phoneOrNull(b.phone), note: b.note || undefined, lat: b.lat ?? undefined, lng: b.lng ?? undefined, uses: 0 });
    return created({ place: placeOut((await ctx.db.get("ttSavedPlaces", id))!) });
  }),
  "PATCH /getgo/places/:id": write("user", async (ctx, r) => {
    const x = await rowOf(ctx, "ttSavedPlaces", r.params.id, "That place");
    if (x.userId !== r.userId) throw fail(404, "That place was not found", "NOT_FOUND");
    const b = r.body(PLACE.partial().extend({ used: z.boolean().optional() }));
    await ctx.db.patch("ttSavedPlaces", x._id, {
      ...(b.label !== undefined ? { label: b.label } : {}), ...(b.address !== undefined ? { address: b.address } : {}), ...(b.name !== undefined ? { name: b.name || undefined } : {}),
      ...(b.phone !== undefined ? { phone: phoneOrNull(b.phone) } : {}), ...(b.note !== undefined ? { note: b.note || undefined } : {}),
      ...(b.lat !== undefined ? { lat: b.lat ?? undefined } : {}), ...(b.lng !== undefined ? { lng: b.lng ?? undefined } : {}), ...(b.used ? { uses: x.uses + 1 } : {}),
    });
    return { place: placeOut((await ctx.db.get("ttSavedPlaces", x._id))!) };
  }),
  "DELETE /getgo/places/:id": write("user", async (ctx, r) => {
    const x = await rowOf(ctx, "ttSavedPlaces", r.params.id, "That place");
    if (x.userId !== r.userId) throw fail(404, "That place was not found", "NOT_FOUND");
    await ctx.db.delete("ttSavedPlaces", x._id);
    return { ok: true };
  }),
});

/** How old a location is, in words, and whether it is too old to trust (never show a live ETA on old data). */
export function locationAge(at: number | null | undefined, nowMs = Date.now()): { label: string; stale: boolean } {
  if (!at) return { label: "No location yet", stale: true };
  const s = Math.max(0, Math.round((nowMs - at) / 1000));
  const label = s < 60 ? "Updated just now" : s < 3600 ? `Updated ${Math.round(s / 60)} min ago` : `Last seen ${Math.round(s / 3600)} h ago`;
  return { label, stale: s > 120 };
}

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });
export { hashToken as tripTokenHash };