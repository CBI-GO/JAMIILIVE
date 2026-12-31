// 23. NEW FILE: convex/jamii/plus/field.ts
/**
 * Batch 14 — field work for a business's agents, public-service requests, and event invitations with RSVP.
 *
 * Field (business staff):
 *   GET /field/team · GET/POST /field/tasks · PATCH /field/tasks/:id · GET/POST /field/visits · POST /field/visits/:id/review · GET /field/summary
 *   Managers give tasks and review visits; an agent sees and changes only their own. A visit saved offline carries an
 *   offlineId, so sending it again (after reconnecting) never makes a second visit.
 * Public services (citizens and the office's staff):
 *   GET /services/orgs · POST /services/requests · GET /services/requests/mine · GET /services/requests/:ref
 *   GET /services/desk · POST /services/desk/:id/status · POST /services/desk/:id/note · POST /services/desk/:id/assign
 *   Staff notes are kept apart from the public history and are never sent to the citizen.
 * Event invitations (the event's organiser) and RSVP (the guest, by link, no sign-in):
 *   GET/POST /events/:id/invites · PATCH/DELETE /events/:id/invites/:inviteId · POST /events/:id/invites/:inviteId/link
 *   GET /rsvp/:token · POST /rsvp/:token
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail } from "../kit";
import { normalizePhone, randomCode, randomToken, sha256Hex } from "../lib";
import { catOf } from "../business/team";
import { clip, emit, gated, isManager, logActivity, rowOf, tell } from "./common";

const ID = z.string().min(5).max(64);
const DAY = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date");
const PHOTOS = z.array(z.string().regex(/^https:\/\//i, "Photos must be uploaded first").max(500)).max(6).default([]);
const nameOf = async (ctx: QueryCtx, id: Id<"ttUsers"> | undefined) => (id ? (await ctx.db.get("ttUsers", id))?.name ?? null : null);
const kenyaDay = (ms = Date.now()) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);

async function memberIn(ctx: QueryCtx, merchantId: Id<"ttMerchants">, userId: string) {
  const uid = ctx.db.normalizeId("ttUsers", userId);
  const m = uid ? await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", merchantId).eq("userId", uid)).first() : null;
  if (!m || m.status !== "active") throw fail(400, "That person is not active staff here", "NOT_STAFF");
  return m;
}

// ---------------- field ----------------
const taskOut = async (ctx: QueryCtx, x: Doc<"ttFieldTasks">) => ({
  id: x._id, title: x.title, details: x.details ?? null, place: x.place ?? null, due: x.due ?? null, target: x.target ?? null, status: x.status,
  agent_id: x.agentId, agent: await nameOf(ctx, x.agentId), visits: (await ctx.db.query("ttFieldVisits").withIndex("by_taskId", (q) => q.eq("taskId", x._id)).take(500)).length,
  updated_at: new Date(x.updatedAt).toISOString(),
});
const visitOut = async (ctx: QueryCtx, x: Doc<"ttFieldVisits">) => ({
  id: x._id, task_id: x.taskId ?? null, task: x.taskId ? (await ctx.db.get("ttFieldTasks", x.taskId))?.title ?? null : null, agent_id: x.agentId, agent: await nameOf(ctx, x.agentId),
  place: x.place, notes: x.notes, photos: x.photos, lat: x.lat ?? null, lng: x.lng ?? null, count: x.count ?? null, review: x.review, review_note: x.reviewNote ?? null,
  reviewed_by: await nameOf(ctx, x.reviewedBy), at: new Date(x._creationTime).toISOString(),
});
const taskIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttFieldTasks", id, "That task"); if (x.merchantId !== r.m._id || (!isManager(r.role) && x.agentId !== r.userId)) throw fail(404, "That task was not found", "NOT_FOUND"); return x; };

// ---------------- public services ----------------
const PUBLIC_STATUSES = ["received", "in_progress", "resolved", "closed", "rejected"];
const reqPublic = async (ctx: QueryCtx, x: Doc<"ttServiceRequests">) => ({
  id: x._id, ref: x.ref, office: (await ctx.db.get("ttMerchants", x.merchantId))?.name ?? null, category: x.category, title: x.title, details: x.details, place: x.place ?? null, photos: x.photos,
  status: x.status, history: x.history.map((h) => ({ at: new Date(h.at).toISOString(), status: h.status, note: h.note ?? null })), created_at: new Date(x._creationTime).toISOString(), updated_at: new Date(x.updatedAt).toISOString(),
});
const reqStaff = async (ctx: QueryCtx, x: Doc<"ttServiceRequests">) => ({
  ...(await reqPublic(ctx, x)), citizen: await nameOf(ctx, x.citizenId), assignee_id: x.assigneeId ?? null, assignee: await nameOf(ctx, x.assigneeId),
  staff_notes: await Promise.all(x.staffNotes.map(async (n) => ({ at: new Date(n.at).toISOString(), by: await nameOf(ctx, n.by), text: n.text }))),
});
const deskIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttServiceRequests", id, "That request"); if (x.merchantId !== r.m._id) throw fail(404, "That request was not found", "NOT_FOUND"); return x; };
const isPublicOffice = (m: Doc<"ttMerchants">) => m.status === "active" && catOf(m) === "public";

// ---------------- invitations ----------------
const eventMine = async (ctx: QueryCtx, r: Ask, id: string) => { const e = await rowOf(ctx, "ttEventsEvents", id, "That event"); if (e.creatorId !== r.userId) throw fail(403, "Only the event's organiser can manage invitations", "FORBIDDEN"); return e; };
const inviteOut = (x: Doc<"ttEventInvites">) => ({ id: x._id, name: x.name, phone: x.phone ?? null, category: x.category, seat: x.seat ?? null, rsvp: x.rsvp, guests: x.guests, note: x.note ?? null, responded_at: x.respondedAt ? new Date(x.respondedAt).toISOString() : null });
const inviteToken = async () => { const token = randomToken(18); return { token, tokenHash: await sha256Hex(`rsvp:${token}`) }; };
const byToken = (ctx: QueryCtx, tokenHash: string) => ctx.db.query("ttEventInvites").withIndex("by_tokenHash", (q) => q.eq("tokenHash", tokenHash)).first();

export const handlers: Handlers = gated("field", {
  // ================= field work =================
  "GET /field/team": read("manage", async (ctx, r) => {
    const out = [];
    for (const m of await ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", r.m._id)).take(500)) if (m.status === "active") out.push({ id: m.userId, name: await nameOf(ctx, m.userId), role: m.staffRole ?? m.role });
    return { items: out };
  }),
  "GET /field/tasks": read("staff", async (ctx, r) => {
    const f = r.query(z.object({ status: z.enum(["open", "done", "cancelled"]).optional(), agent: ID.optional() }));
    const rows = isManager(r.role)
      ? await ctx.db.query("ttFieldTasks").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(500)
      : (await ctx.db.query("ttFieldTasks").withIndex("by_agentId", (q) => q.eq("agentId", r.userId)).order("desc").take(500)).filter((x) => x.merchantId === r.m._id);
    return { items: await Promise.all(rows.filter((x) => (!f.status || x.status === f.status) && (!f.agent || x.agentId === f.agent)).map((x) => taskOut(ctx, x))), manager: isManager(r.role) };
  }),
  "POST /field/tasks": write("manage", async (ctx, r) => {
    const b = r.body(z.object({ agentId: ID, title: z.string().trim().min(2, "Write the task").max(140), details: z.string().trim().max(2000).optional(), place: z.string().trim().max(200).optional(), due: DAY.optional(), target: z.number().int().min(1).max(10_000).optional() }));
    const m = await memberIn(ctx, r.m._id, b.agentId);
    const id = await ctx.db.insert("ttFieldTasks", { merchantId: r.m._id, agentId: m.userId, title: b.title, details: b.details || undefined, place: b.place || undefined, due: b.due, target: b.target, status: "open", createdBy: r.userId, updatedAt: Date.now() });
    if (m.userId !== r.userId) await tell(ctx, m.userId, `New field task: ${b.title}`, b.place ? `At ${b.place}${b.due ? `, by ${b.due}` : ""}` : b.due ? `By ${b.due}` : undefined, "/field");
    await emit(ctx, m.userId, "field.task", `task:${id}`, { title: b.title, place: b.place ?? "" });
    return created({ task: await taskOut(ctx, (await ctx.db.get("ttFieldTasks", id))!) });
  }),
  "PATCH /field/tasks/:id": write("staff", async (ctx, r) => {
    const x = await taskIn(ctx, r, r.params.id), mgr = isManager(r.role);
    const b = r.body(z.object({ status: z.enum(["open", "done", "cancelled"]).optional(), title: z.string().trim().min(2).max(140).optional(), details: z.string().trim().max(2000).optional(), place: z.string().trim().max(200).optional(), due: DAY.nullable().optional(), target: z.number().int().min(1).max(10_000).nullable().optional(), agentId: ID.optional() }));
    if (!mgr && (b.title || b.details !== undefined || b.place !== undefined || b.due !== undefined || b.target !== undefined || b.agentId || b.status === "cancelled")) throw fail(403, "Only a manager can change the task. You can mark it done.", "FORBIDDEN");
    const agentId = b.agentId ? (await memberIn(ctx, r.m._id, b.agentId)).userId : x.agentId;
    await ctx.db.patch("ttFieldTasks", x._id, {
      ...(b.status ? { status: b.status } : {}), ...(b.title ? { title: b.title } : {}), ...(b.details !== undefined ? { details: b.details || undefined } : {}), ...(b.place !== undefined ? { place: b.place || undefined } : {}),
      ...(b.due !== undefined ? { due: b.due ?? undefined } : {}), ...(b.target !== undefined ? { target: b.target ?? undefined } : {}), agentId, updatedAt: Date.now(),
    });
    if (b.status === "done" && !mgr) await tell(ctx, x.createdBy, `Task done: ${x.title}`, `By ${(await nameOf(ctx, r.userId)) ?? "your agent"}`, "/field");
    return { task: await taskOut(ctx, (await ctx.db.get("ttFieldTasks", x._id))!) };
  }),
  "GET /field/visits": read("staff", async (ctx, r) => {
    const f = r.query(z.object({ review: z.enum(["waiting", "approved", "rejected"]).optional(), agent: ID.optional(), task: ID.optional() }));
    const rows = isManager(r.role)
      ? await ctx.db.query("ttFieldVisits").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(500)
      : (await ctx.db.query("ttFieldVisits").withIndex("by_agentId", (q) => q.eq("agentId", r.userId)).order("desc").take(500)).filter((x) => x.merchantId === r.m._id);
    return { items: await Promise.all(rows.filter((x) => (!f.review || x.review === f.review) && (!f.agent || x.agentId === f.agent) && (!f.task || x.taskId === f.task)).slice(0, 300).map((x) => visitOut(ctx, x))) };
  }),
  "POST /field/visits": write("staff", async (ctx, r) => {
    const b = r.body(z.object({ taskId: ID.optional(), place: z.string().trim().min(2, "Where was the visit?").max(200), notes: z.string().trim().min(2, "Write what happened").max(4000), photos: PHOTOS, lat: z.number().min(-90).max(90).optional(), lng: z.number().min(-180).max(180).optional(), count: z.number().int().min(0).max(100_000).optional(), offlineId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/).optional() }));
    if (b.offlineId) {
      const again = await ctx.db.query("ttFieldVisits").withIndex("by_agentId_and_offlineId", (q) => q.eq("agentId", r.userId).eq("offlineId", b.offlineId)).first();
      if (again) return { visit: await visitOut(ctx, again), duplicate: true };
    }
    let taskId: Id<"ttFieldTasks"> | undefined;
    if (b.taskId) { const t = await taskIn(ctx, r, b.taskId); if (t.agentId !== r.userId) throw fail(403, "That task is someone else's", "FORBIDDEN"); if (t.status !== "open") throw fail(400, "That task is closed", "TASK_CLOSED"); taskId = t._id; }
    const id = await ctx.db.insert("ttFieldVisits", { merchantId: r.m._id, taskId, agentId: r.userId, place: b.place, notes: b.notes, photos: b.photos, lat: b.lat, lng: b.lng, count: b.count, review: "waiting", offlineId: b.offlineId });
    await logActivity(ctx, { userId: r.userId, merchantId: r.m._id, area: "field", title: `Visit logged: ${b.place}`, link: "/field" });
    return created({ visit: await visitOut(ctx, (await ctx.db.get("ttFieldVisits", id))!) });
  }),
  "POST /field/visits/:id/review": write("manage", async (ctx, r) => {
    const x = await rowOf(ctx, "ttFieldVisits", r.params.id, "That visit");
    if (x.merchantId !== r.m._id) throw fail(404, "That visit was not found", "NOT_FOUND");
    if (x.agentId === r.userId && r.role !== "owner") throw fail(403, "Someone else must review your own visit", "OWN_VISIT");
    const b = r.body(z.object({ review: z.enum(["approved", "rejected"]), note: z.string().trim().max(500).optional() }));
    if (b.review === "rejected" && !b.note) throw fail(400, "Say why the visit is not accepted", "NOTE_REQUIRED");
    await ctx.db.patch("ttFieldVisits", x._id, { review: b.review, reviewNote: b.note || undefined, reviewedBy: r.userId, reviewedAt: Date.now() });
    await tell(ctx, x.agentId, `Visit ${b.review}: ${clip(x.place, 60)}`, b.note, "/field");
    return { ok: true };
  }),
  "GET /field/summary": read("staff", async (ctx, r) => {
    const today = kenyaDay(), weekAgo = Date.now() - 7 * 864e5;
    const visits = isManager(r.role) ? await ctx.db.query("ttFieldVisits").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(3000) : (await ctx.db.query("ttFieldVisits").withIndex("by_agentId", (q) => q.eq("agentId", r.userId)).order("desc").take(3000)).filter((x) => x.merchantId === r.m._id);
    const per = new Map<string, { today: number; week: number; approved: number; waiting: number; rejected: number }>();
    for (const x of visits) {
      const s = per.get(x.agentId) ?? { today: 0, week: 0, approved: 0, waiting: 0, rejected: 0 };
      if (kenyaDay(x._creationTime) === today) s.today++;
      if (x._creationTime > weekAgo) s.week++;
      s[x.review as "approved" | "waiting" | "rejected"]++;
      per.set(x.agentId, s);
    }
    return { agents: await Promise.all([...per].map(async ([id, s]) => ({ id, name: await nameOf(ctx, id as Id<"ttUsers">), ...s }))) };
  }),

  // ================= public-service requests =================
  "GET /services/orgs": read("guest", async (ctx) => {
    const out = [];
    for (const m of await ctx.db.query("ttMerchants").take(3000)) if (isPublicOffice(m)) out.push({ id: m._id, name: m.name, location: m.location ?? null });
    return { items: out.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 300), categories: ["Roads", "Water", "Waste", "Health", "Lighting", "Permits", "Markets", "Security", "Other"] };
  }),
  "POST /services/requests": write("user", async (ctx, r) => {
    const b = r.body(z.object({ merchantId: ID, category: z.string().trim().min(2).max(40), title: z.string().trim().min(4, "Say what the problem is").max(140), details: z.string().trim().min(10, "Describe it in a few words more").max(4000), place: z.string().trim().max(200).optional(), photos: PHOTOS }));
    const office = await rowOf(ctx, "ttMerchants", b.merchantId, "That office");
    if (!isPublicOffice(office)) throw fail(400, "That office does not take requests on Jamii", "NOT_PUBLIC");
    const mine = (await ctx.db.query("ttServiceRequests").withIndex("by_citizenId", (q) => q.eq("citizenId", r.userId)).order("desc").take(20)).filter((x) => x._creationTime > Date.now() - 864e5);
    if (mine.length >= 10) throw fail(429, "You sent many requests today. Try again tomorrow.", "TOO_MANY");
    const ref = `SR-${randomCode(6)}`;
    const id = await ctx.db.insert("ttServiceRequests", { merchantId: office._id, citizenId: r.userId, ref, category: b.category, title: b.title, details: b.details, place: b.place || undefined, photos: b.photos, status: "received", history: [{ at: Date.now(), status: "received", note: "Request received" }], staffNotes: [], updatedAt: Date.now() });
    await tell(ctx, office.ownerId, `New request ${ref}: ${clip(b.title, 80)}`, b.category, "/services/desk");
    await logActivity(ctx, { userId: r.userId, area: "services", title: `Request ${ref} sent to ${office.name}`, link: `/services/r/${ref}` });
    return created({ id, ref });
  }),
  "GET /services/requests/mine": read("user", async (ctx, r) => ({ items: await Promise.all((await ctx.db.query("ttServiceRequests").withIndex("by_citizenId", (q) => q.eq("citizenId", r.userId)).order("desc").take(200)).map((x) => reqPublic(ctx, x))) })),
  "GET /services/requests/:ref": read("user", async (ctx, r) => {
    const x = await ctx.db.query("ttServiceRequests").withIndex("by_ref", (q) => q.eq("ref", r.params.ref.toUpperCase())).first();
    if (!x || x.citizenId !== r.userId) throw fail(404, "That request was not found", "NOT_FOUND");
    return { request: await reqPublic(ctx, x) };
  }),
  "GET /services/desk": read("staff", async (ctx, r) => {
    const f = r.query(z.object({ status: z.enum(PUBLIC_STATUSES as [string, ...string[]]).optional(), q: z.string().trim().max(60).optional(), mine: z.enum(["1"]).optional() }));
    const t = f.q?.toLowerCase();
    const rows = (await ctx.db.query("ttServiceRequests").withIndex("by_merchantId_and_updatedAt", (q) => q.eq("merchantId", r.m._id)).order("desc").take(1000))
      .filter((x) => (!f.status || x.status === f.status) && (!f.mine || x.assigneeId === r.userId) && (!t || `${x.ref} ${x.title} ${x.category} ${x.place ?? ""}`.toLowerCase().includes(t)));
    const counts: Record<string, number> = {}; for (const x of rows) counts[x.status] = (counts[x.status] ?? 0) + 1;
    return { items: await Promise.all(rows.slice(0, 300).map((x) => reqStaff(ctx, x))), counts };
  }),
  "POST /services/desk/:id/status": write("staff", async (ctx, r) => {
    const x = await deskIn(ctx, r, r.params.id), b = r.body(z.object({ status: z.enum(PUBLIC_STATUSES as [string, ...string[]]), note: z.string().trim().max(1000).optional() }));
    if (x.status === b.status && !b.note) return { ok: true };
    if (["closed", "rejected"].includes(x.status)) throw fail(400, "This request is closed", "CLOSED");
    if (b.status === "rejected" && !b.note) throw fail(400, "Tell the citizen why", "NOTE_REQUIRED");
    await ctx.db.patch("ttServiceRequests", x._id, { status: b.status, history: [...x.history, { at: Date.now(), by: r.userId, status: b.status, note: b.note || undefined }].slice(-100), updatedAt: Date.now() });
    await tell(ctx, x.citizenId, `Request ${x.ref}: ${b.status.replace(/_/g, " ")}`, b.note, `/services/r/${x.ref}`);
    await emit(ctx, x.citizenId, "service.update", `sr:${x._id}:${x.history.length}`, { status: b.status, category: x.category, ref: x.ref });
    return { ok: true };
  }),
  "POST /services/desk/:id/note": write("staff", async (ctx, r) => {
    const x = await deskIn(ctx, r, r.params.id), { text } = r.body(z.object({ text: z.string().trim().min(1).max(2000) }));
    await ctx.db.patch("ttServiceRequests", x._id, { staffNotes: [...x.staffNotes, { at: Date.now(), by: r.userId, text }].slice(-200), updatedAt: Date.now() });
    return { ok: true };
  }),
  "POST /services/desk/:id/assign": write("manage", async (ctx, r) => {
    const x = await deskIn(ctx, r, r.params.id), { userId } = r.body(z.object({ userId: ID.nullable() }));
    const m = userId ? await memberIn(ctx, r.m._id, userId) : null;
    await ctx.db.patch("ttServiceRequests", x._id, { assigneeId: m?.userId, updatedAt: Date.now() });
    if (m && m.userId !== r.userId) await tell(ctx, m.userId, `Request ${x.ref} given to you`, x.title, "/services/desk?mine=1");
    return { ok: true };
  }),

  // ================= event invitations and RSVP =================
  "GET /events/:id/invites": read("user", async (ctx, r) => {
    const e = await eventMine(ctx, r, r.params.id), rows = await ctx.db.query("ttEventInvites").withIndex("by_eventId", (q) => q.eq("eventId", e._id)).take(2000);
    const sum = { invited: rows.length, yes: 0, no: 0, maybe: 0, pending: 0, people_coming: 0 }, cats: Record<string, number> = {};
    for (const x of rows) { sum[x.rsvp as "yes" | "no" | "maybe" | "pending"]++; if (x.rsvp === "yes") sum.people_coming += 1 + x.guests; cats[x.category] = (cats[x.category] ?? 0) + 1; }
    return { event: { id: e._id, title: e.title, starts_at: e.startsAt }, summary: sum, categories: cats, items: rows.sort((a, b) => a.name.localeCompare(b.name)).map(inviteOut) };
  }),
  "POST /events/:id/invites": write("user", async (ctx, r) => {
    const e = await eventMine(ctx, r, r.params.id), b = r.body(z.object({ guests: z.array(z.object({ name: z.string().trim().min(2).max(80), phone: z.string().trim().max(20).optional(), category: z.string().trim().max(30).default("Guest"), seat: z.string().trim().max(20).optional() })).min(1).max(200) }));
    if ((await ctx.db.query("ttEventInvites").withIndex("by_eventId", (q) => q.eq("eventId", e._id)).take(2001)).length + b.guests.length > 2000) throw fail(400, "Up to 2,000 invitations per event", "TOO_MANY");
    const out = [];
    for (const g of b.guests) {
      let phone: string | undefined; if (g.phone) { try { phone = normalizePhone(g.phone); } catch { throw fail(400, `Check the phone number for ${g.name}`, "BAD_PHONE"); } }
      const t = await inviteToken();
      const id = await ctx.db.insert("ttEventInvites", { eventId: e._id, name: g.name, phone, category: g.category || "Guest", seat: g.seat || undefined, tokenHash: t.tokenHash, rsvp: "pending", guests: 0, byId: r.userId });
      out.push({ id, name: g.name, url: `${r.appUrl}/rsvp/${t.token}` });
    }
    return created({ items: out, note: "Send each guest their own link. The links are shown only now; you can make a new link for a guest later." });
  }),
  "PATCH /events/:id/invites/:inviteId": write("user", async (ctx, r) => {
    const e = await eventMine(ctx, r, r.params.id), x = await rowOf(ctx, "ttEventInvites", r.params.inviteId, "That invitation");
    if (x.eventId !== e._id) throw fail(404, "That invitation was not found", "NOT_FOUND");
    const b = r.body(z.object({ name: z.string().trim().min(2).max(80).optional(), category: z.string().trim().max(30).optional(), seat: z.string().trim().max(20).nullable().optional() }));
    await ctx.db.patch("ttEventInvites", x._id, { ...(b.name ? { name: b.name } : {}), ...(b.category ? { category: b.category } : {}), ...(b.seat !== undefined ? { seat: b.seat || undefined } : {}) });
    return { ok: true };
  }),
  "DELETE /events/:id/invites/:inviteId": write("user", async (ctx, r) => {
    const e = await eventMine(ctx, r, r.params.id), x = await rowOf(ctx, "ttEventInvites", r.params.inviteId, "That invitation");
    if (x.eventId !== e._id) throw fail(404, "That invitation was not found", "NOT_FOUND");
    await ctx.db.delete("ttEventInvites", x._id);
    return { ok: true };
  }),
  "POST /events/:id/invites/:inviteId/link": write("user", async (ctx, r) => {
    const e = await eventMine(ctx, r, r.params.id), x = await rowOf(ctx, "ttEventInvites", r.params.inviteId, "That invitation");
    if (x.eventId !== e._id) throw fail(404, "That invitation was not found", "NOT_FOUND");
    const t = await inviteToken();
    await ctx.db.patch("ttEventInvites", x._id, { tokenHash: t.tokenHash }); // the old link stops working
    return { url: `${r.appUrl}/rsvp/${t.token}` };
  }),
  "GET /rsvp/:token": read("public", async (ctx, r) => {
    const x = await byToken(ctx, await sha256Hex(`rsvp:${r.params.token}`));
    if (!x) throw fail(404, "This invitation link is not valid any more. Ask the organiser for a new one.", "BAD_LINK");
    const e = await ctx.db.get("ttEventsEvents", x.eventId);
    if (!e) throw fail(404, "This event was removed", "BAD_LINK");
    return { event: { title: e.title, starts_at: e.startsAt, venue: e.venue ?? null, cover: e.coverUrl ?? null, status: e.status, over: e.overAt < new Date().toISOString() }, invite: { name: x.name, category: x.category, seat: x.seat ?? null, rsvp: x.rsvp, guests: x.guests, note: x.note ?? null } };
  }),
  "POST /rsvp/:token": write("public", async (ctx, r) => answer(ctx, r)),
});

async function answer(ctx: MutationCtx, r: Ask) {
  const x = await byToken(ctx, await sha256Hex(`rsvp:${r.params.token}`));
  if (!x) throw fail(404, "This invitation link is not valid any more. Ask the organiser for a new one.", "BAD_LINK");
  const e = await ctx.db.get("ttEventsEvents", x.eventId);
  if (!e || e.status !== "active") throw fail(400, "This event is not taking answers", "EVENT_CLOSED");
  if (e.startsAt < new Date().toISOString()) throw fail(400, "The event has started; answers are closed", "EVENT_STARTED");
  const b = r.body(z.object({ rsvp: z.enum(["yes", "no", "maybe"]), guests: z.number().int().min(0).max(10).default(0), note: z.string().trim().max(300).optional() }));
  await ctx.db.patch("ttEventInvites", x._id, { rsvp: b.rsvp, guests: b.rsvp === "yes" ? b.guests : 0, note: b.note || undefined, respondedAt: Date.now() });
  if (b.rsvp !== x.rsvp) {
    await tell(ctx, e.creatorId, `${x.name}: ${b.rsvp === "yes" ? "coming" : b.rsvp === "no" ? "not coming" : "maybe"}${b.rsvp === "yes" && b.guests ? ` (+${b.guests})` : ""}`, e.title, `/events/${e._id}/invites`);
    await emit(ctx, e.creatorId, "event.rsvp", `rsvp:${x._id}:${b.rsvp}`, { rsvp: b.rsvp, event: e.title, category: x.category });
  }
  return { ok: true, rsvp: b.rsvp };
}

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });