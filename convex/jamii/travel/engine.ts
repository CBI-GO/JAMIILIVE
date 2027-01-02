/**
 * Rides, parcels and errands. The fare or fee is held before anyone is called, goes to the driver's own wallet at the end,
 * and goes back to the payer when nobody comes or it is cancelled in time.
 * Offers: the nearest free driver has 20 seconds, then the next one. The scheduler moves them on, so no app has to be open.
 */
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { internal } from "../../_generated/api";
import { fail, formatKes, kes, nairobiDay } from "../kit";
import { nowIso, randomCode, randomDigits } from "../lib";
import { settle, walletOf } from "../core/escrow";
import { queueCode } from "../core/reawap";
import { iso } from "../bills/engine";
import { notify } from "../market/engine";
/** A driver location older than 2 minutes is too old for an ETA (the app then says when it was last seen). */
const fresh = (at: number | undefined) => !!at && Date.now() - at < 120_000;

export type Job = Doc<"ttTravelJobs">;
export type Place = Job["from"];
type Uid = Id<"ttUsers">;
export const KINDS: Record<string, { label: string; base: number; perKm: number; min: number; seats: number; driver: string }> = {
  boda: { label: "Boda boda", base: 50, perKm: 30, min: 100, seats: 1, driver: "boda" }, tuk: { label: "Tuk tuk", base: 80, perKm: 40, min: 150, seats: 3, driver: "tuk" }, cab: { label: "Cab · Economy", base: 150, perKm: 55, min: 300, seats: 4, driver: "cab" },
  comfort: { label: "Cab · Comfort", base: 200, perKm: 70, min: 400, seats: 4, driver: "cab" }, xl: { label: "Cab · XL (7 seats)", base: 250, perKm: 90, min: 500, seats: 6, driver: "cab" },
};
export const SIZES: Record<string, { base: number; perKm: number }> = { small: { base: 120, perKm: 25 }, medium: { base: 180, perKm: 35 }, large: { base: 300, perKm: 55 } };
const OFFER_MS = 20_000, RETRY_MS = 10_000, FRESH_MS = 3 * 60_000, TRUSTED_MS = 30 * 60_000, MAX_KM = 8, TRIES = 5;
const giveUpMs = (j: Job) => (j.type === "ride" ? 3 : 5) * 60_000;
export const line = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => { const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
/** Road distance: straight line × 1.3, at least half a km. */
export const km = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.max(0.5, Math.round(line(a, b) * 13) / 10);
const tens = (n: number) => Math.round(n / 10) * 10;
export const fareFor = (kind: string, d: number) => Math.max(KINDS[kind].min, tens(KINDS[kind].base + KINDS[kind].perKm * d));
export const feeFor = (size: string, d: number) => tens(SIZES[size].base + SIZES[size].perKm * d);
export const nameOf = (u: Doc<"ttUsers"> | null | undefined) => u?.verifiedName ?? u?.name ?? "Jamii user";
export const driverOf = (ctx: QueryCtx, u: Uid) => ctx.db.query("ttTravelDrivers").withIndex("by_userId", (q) => q.eq("userId", u)).first();
export const step = (j: Job, what: string, by: string) => [...j.timeline, { what, by, at: nowIso() }];
export const linkOf = (j: Job) => (j.type === "ride" ? `/getgo/rides/${j._id}` : `/getgo/parcel/${j._id}`);
export const working = (ctx: QueryCtx, u: Uid) => ctx.db.query("ttTravelJobs").withIndex("by_driverId_and_live", (q) => q.eq("driverId", u).eq("live", true)).first();
export const offerFor = (ctx: QueryCtx, u: Uid) => ctx.db.query("ttTravelJobs").withIndex("by_offerTo", (q) => q.eq("offerTo", u)).first();

/** The nearest online driver of the right kind who is free and has not said no. */
export async function nearest(ctx: QueryCtx, kind: string | null, at: { lat: number; lng: number }, not: Uid[], parcels: boolean) {
  const near = [];
  for (const d of await ctx.db.query("ttTravelDrivers").withIndex("by_online", (q) => q.eq("online", true)).take(3000)) {
    if (d.status !== "active" || d.lat === undefined || d.lng === undefined || (d.locAt ?? 0) < Date.now() - FRESH_MS || (kind && d.kind !== kind) || (parcels && !d.doesParcels) || not.includes(d.userId)) continue;
    const k = km(at, { lat: d.lat, lng: d.lng });
    if (k <= MAX_KM) near.push({ d, k });
  }
  for (const x of near.sort((a, b) => a.k - b.k).slice(0, 60)) if (!(await working(ctx, x.d.userId)) && !(await offerFor(ctx, x.d.userId))) return x;
  return null;
}
export async function refundAll(ctx: MutationCtx, j: Job) { await settle(ctx, j.feeRef); if (!j.budgetReleased) await settle(ctx, j.budgetRef); }
async function giveUp(ctx: MutationCtx, j: Job) {
  const ride = j.type === "ride", what = ride ? "no_driver" : "no_helper";
  await refundAll(ctx, j);
  await ctx.db.patch("ttTravelJobs", j._id, { status: what, live: false, offerTo: undefined, offerAt: undefined, endedAt: Date.now(), timeline: step(j, what, "system") });
  await notify(ctx, [j.userId], ride ? "No driver nearby right now" : j.trustedId ? "Your trusted person could not take it" : "No courier nearby right now", j.feeRef ? "Your money is going back to your wallet." : "Try again in a moment.", linkOf(j));
}
/** Offer the job to the next person, look again shortly, or give up and return the money. */
export async function offerNext(ctx: MutationCtx, id: Id<"ttTravelJobs">) {
  const j = await ctx.db.get("ttTravelJobs", id);
  if (j?.status !== "searching") return;
  const again = async (to: Uid | undefined, ms: number) => { const offerAt = Date.now(); await ctx.db.patch("ttTravelJobs", j._id, { offerTo: to, offerAt }); await ctx.scheduler.runAfter(ms, internal.jamii.travel.jobs.moveOn, { id: j._id, offerAt }); };
  if (j.trustedId) {
    if (j.declined.includes(j.trustedId)) return giveUp(ctx, j);
    await again(j.trustedId, TRUSTED_MS);
    return notify(ctx, [j.trustedId], `${nameOf(await ctx.db.get("ttUsers", j.userId))} asks you to run an errand · ${formatKes(j.cents)}`, j.details, linkOf(j));
  }
  if (Date.now() - j.searchFrom >= giveUpMs(j)) return giveUp(ctx, j);
  const x = await nearest(ctx, j.type === "ride" ? KINDS[j.kind ?? "cab"].driver : null, j.from, [...j.declined, j.userId], j.type !== "ride");
  if (!x) return again(undefined, RETRY_MS);
  await again(x.d.userId, OFFER_MS);
  await notify(ctx, [x.d.userId], j.type === "ride" ? `New ${KINDS[j.kind ?? "cab"].label} request · ${formatKes(j.cents)}` : `New ${j.type} job · ${formatKes(j.cents)}`, `${j.from.label} → ${j.to.label} (${j.km} km)`, "/getgo/drive");
}
export async function skip(ctx: MutationCtx, j: Job, who: Uid) { await ctx.db.patch("ttTravelJobs", j._id, { offerTo: undefined, declined: [...j.declined, who].slice(-200) }); await offerNext(ctx, j._id); }

// ---------------- businesses that pay for their staff ----------------
export async function spentBy(ctx: QueryCtx, merchantId: Id<"ttMerchants">, userId: Uid) {
  return (await ctx.db.query("ttTravelJobs").withIndex("by_paidBy_and_month", (q) => q.eq("paidBy", merchantId).eq("month", nairobiDay().slice(0, 7))).take(5000)).filter((j) => j.userId === userId && !["cancelled", "no_driver", "no_helper", "failed"].includes(j.status)).reduce((t, j) => t + j.cents, 0);
}
export async function checkCompany(ctx: QueryCtx, userId: Uid, id: string, cents: number) {
  const mid = ctx.db.normalizeId("ttMerchants", id), m = mid ? await ctx.db.get("ttMerchants", mid) : null, t = m ? await ctx.db.query("ttTravelTeam").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", m._id).eq("userId", userId)).first() : null;
  if (!m || !t?.active) throw fail(403, "This business has not added you to its ride account", "FORBIDDEN");
  if (m.status !== "active" || !m.waasAccount) throw fail(400, `${m.name} has no active Jamii Wallet yet`, "NO_WALLET");
  const spent = await spentBy(ctx, m._id, userId);
  if (spent + cents > t.limitCents) throw fail(400, `This goes over your ${formatKes(t.limitCents)} monthly limit at ${m.name} (${formatKes(spent)} used). Pay yourself instead.`, "OVER_LIMIT");
  return m._id;
}

// ---------------- a new job ----------------
export type NewJob = { type: "ride" | "parcel" | "errand"; from: Place; to: Place; kind?: string; pay?: string; payBy?: string; size?: string; details?: string; recipientName?: string; recipientPhone?: string; budget?: number; trustedId?: string; fee?: number };
export async function create(ctx: MutationCtx, userId: Uid, b: NewJob) {
  const ride = b.type === "ride", d = km(b.from, b.to), u = await ctx.db.get("ttUsers", userId);
  if (!u || u.status !== "active" || u.frozenAt) throw fail(400, "Your account is frozen", "FROZEN");
  const mine = await ctx.db.query("ttTravelJobs").withIndex("by_userId_and_live", (q) => q.eq("userId", userId).eq("live", true)).take(20);
  if (ride && mine.some((x) => x.type === "ride")) throw fail(400, "You already have a ride going. Finish or cancel it first.", "BUSY");
  if (!ride && mine.length >= 10) throw fail(400, "You have 10 jobs going. Wait for one to finish.", "BUSY");
  const tid = b.trustedId ? ctx.db.normalizeId("ttUsers", b.trustedId) : null;
  if (b.trustedId && (!tid || !(await ctx.db.query("ttTravelTrusted").withIndex("by_userId_and_contactId", (q) => q.eq("userId", userId).eq("contactId", tid)).first()))) throw fail(400, "Add this person to your trusted people first", "NOT_TRUSTED");
  const cents = 100 * (ride ? fareFor(b.kind ?? "cab", d) : b.fee && tid ? Math.round(b.fee) : feeFor(b.size ?? "small", d)), paidBy = b.payBy ? await checkCompany(ctx, userId, b.payBy, cents) : undefined, pay = paidBy ? "wallet" : ride ? (b.pay ?? "wallet") : "wallet";
  if (pay === "wallet" && !paidBy && !(await walletOf(ctx, userId))) throw fail(400, ride ? "Open your Jamii Wallet to pay in the app, or choose cash." : "Open your Jamii Wallet — the fee is held safely until delivery.", "NO_WALLET");
  const day = nairobiDay(), id = await ctx.db.insert("ttTravelJobs", {
    type: b.type, ref: (ride ? "RD" : b.type === "errand" ? "ER" : "PC") + randomCode(6), userId, declined: [], kind: b.kind, from: b.from, to: b.to, km: d, cents, pay, status: "holding", live: true, budgetCents: Math.round((b.budget ?? 0) * 100), budgetReleased: false, startCode: randomDigits(4), dropCode: randomDigits(4), wrong: 0,
    details: b.details, size: b.size, recipientName: b.recipientName, recipientPhone: b.recipientPhone, trustedId: tid ?? undefined, paidBy, month: day.slice(0, 7), day, timeline: [{ what: "requested", by: ride ? "rider" : "sender", at: nowIso() }], searchFrom: Date.now(),
  });
  return { id, cents, budgetCents: Math.round((b.budget ?? 0) * 100), pay, paidBy, note: `${ride ? "Ride" : b.type === "errand" ? "Errand" : "Parcel"} to ${b.to.label}` };
}
/** The money is held (or it is a cash ride): start looking. */
export async function begin(ctx: MutationCtx, id: Id<"ttTravelJobs">, h: { ok: boolean; feeRef?: string; budgetRef?: string }) {
  const j = await ctx.db.get("ttTravelJobs", id);
  if (j?.status !== "holding" || !h.ok) { await settle(ctx, h.feeRef); await settle(ctx, h.budgetRef); if (j?.status === "holding") await ctx.db.patch("ttTravelJobs", id, { status: "failed", live: false, endedAt: Date.now() }); return; }
  await ctx.db.patch("ttTravelJobs", id, { status: "searching", feeRef: h.feeRef, budgetRef: h.budgetRef, searchFrom: Date.now() });
  if (j.recipientPhone) await queueCode(ctx, j.recipientPhone, `${nameOf(await ctx.db.get("ttUsers", j.userId))} is sending you a parcel with Jamii (${j.ref}). Give the rider this code ONLY when you receive it: ${j.dropCode}`);
  await offerNext(ctx, id);
}
/** A 4-digit code from the customer. After 5 wrong tries the driver must call the customer or support. */
export async function codeOk(ctx: MutationCtx, j: Job, given: string, right: string) {
  if (j.wrong >= TRIES) throw fail(400, "Too many wrong codes. Contact Jamii support.", "LOCKED");
  if (given === right) { if (j.wrong) await ctx.db.patch("ttTravelJobs", j._id, { wrong: 0 }); return true; }
  await ctx.db.patch("ttTravelJobs", j._id, { wrong: j.wrong + 1 });
  return false;
}
export async function payDriver(ctx: MutationCtx, j: Job, refs: Array<string | undefined>) {
  const w = j.driverId ? await walletOf(ctx, j.driverId) : null;
  if (!w) throw fail(400, "Your Jamii Wallet is not active — you can't be paid", "NO_WALLET");
  for (const r of refs) await settle(ctx, r, w);
}

// ---------------- what each person sees ----------------
export async function view(ctx: QueryCtx, j: Job, me: Uid, appUrl: string) {
  if (![j.userId, j.driverId, j.offerTo].includes(me) || j.status === "failed") return null;
  const mine = j.userId === me, u = await ctx.db.get("ttUsers", j.userId), h = j.driverId ? await ctx.db.get("ttUsers", j.driverId) : null, d = j.driverId ? await driverOf(ctx, j.driverId) : null, live = j.live, taken = j.driverId === me;
  const offerExpiresAt = j.status === "searching" && j.offerTo === me && !j.trustedId && j.offerAt ? new Date(j.offerAt + OFFER_MS).toISOString() : undefined, base = { id: j._id, ref: j.ref, status: j.status, from: j.from, to: j.to, km: j.km, timeline: j.timeline, createdAt: iso(j), offerExpiresAt };
  if (j.type === "ride") return {
    ...base, kind: j.kind, kindLabel: KINDS[j.kind ?? "cab"]?.label, as: mine ? "rider" : "driver", fare: kes(j.cents), pay: j.pay, held: !!j.feeRef, startCode: mine && live ? j.startCode : undefined, rider: mine ? undefined : { name: nameOf(u), phone: live && taken ? u?.phone : undefined },
    driver: d ? { name: nameOf(h), phone: live && mine ? h?.phone : undefined, vehicle: d.vehicle, plate: d.plate, colour: d.colour ?? null, kind: d.kind, rating: d.ratings ? d.rating : null, trips: d.trips, lat: live ? d.lat : undefined, lng: live ? d.lng : undefined, etaMin: live && d.lat !== undefined && d.lng !== undefined && j.status === "accepted" && fresh(d.locAt) ? Math.max(1, Math.round(km({ lat: d.lat, lng: d.lng }, j.from) * 3)) : null, locAt: live && d.locAt ? new Date(d.locAt).toISOString() : null } : null, // Batch 9: no ETA from an old location
    rated: !!j.stars, sos: !!j.sosAt, shareUrl: mine && j.shareToken ? `${appUrl}/trip/${j.shareToken}` : undefined, paidBy: j.paidBy ? (await ctx.db.get("ttMerchants", j.paidBy))?.name : undefined,
  };
  return {
    ...base, kind: j.type, as: mine ? "sender" : "helper", details: j.details ?? "", size: j.size, fee: kes(j.cents), budget: kes(j.budgetCents), budgetReleased: j.budgetReleased, trusted: !!j.trustedId, recipient: { name: j.recipientName ?? null, phone: live && (mine || taken) ? j.recipientPhone : undefined },
    pickupCode: mine && j.status === "accepted" ? j.startCode : undefined, dropCode: mine && j.type === "errand" && live ? j.dropCode : undefined, sender: mine ? undefined : { name: nameOf(u), phone: live && taken ? u?.phone : undefined },
    helper: h ? { name: nameOf(h), phone: live && mine ? h.phone : undefined, vehicle: d?.vehicle, plate: d?.plate, lat: live ? d?.lat : undefined, lng: live ? d?.lng : undefined } : null,
  };
}