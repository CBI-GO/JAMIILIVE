/** Staff, roles and set-up of a business; also vehicles and promotions. Rules from server/src/routes/team.js, services/staff.js, merchantTools.js. */
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { askArgs, created, read, refuse, runRead, runWrite, write } from "../core/area";
import type { Ask, Handlers } from "../core/area";
import { noRealMoney } from "../core/olefi";
import { queueWhatsApp, reawapReady } from "../core/reawap";
import { fail, jsonOr, kes, nairobiDay } from "../kit";
import { inMs, normalizePhone, nowIso, randomCode, randomDigits, sha256Hex } from "../lib";
import { joinBusiness } from "../accounts";
import { ALL_MODULES, ALWAYS, PERMS, TIERS, categoryByKey, categoryForKind, kindFor, modulesFor, rolesFor, tierFor } from "./catalog";

type Merchant = Doc<"ttMerchants">;
type Member = Doc<"ttMerchantMembers">;
export type Role = { key: string; label: string; perms: string[]; scope: string; tiles: string[]; legacy: string; trade: boolean; custom: boolean; ownerOnly: boolean };
const iso = (d: { _creationTime: number }) => new Date(d._creationTime).toISOString();
const phoneOf = (p: string) => { try { return normalizePhone(p); } catch { throw fail(400, "Enter a valid Kenyan phone number, e.g. 0712 345 678", "PHONE_INVALID"); } };

export const catOf = (m: Merchant) => m.bizCategory ?? categoryForKind(m.kind)[0];
const subOf = (m: Merchant) => m.bizSub ?? categoryForKind(m.kind)[1];
export const modulesOf = (m: Merchant) => (m.modules?.length ? m.modules : modulesFor(catOf(m), jsonOr<Record<string, boolean>>(m.setupAnswers, {})));
const LEGACY: Record<string, string> = { owner: "owner", manager: "branch_manager", operator: "cashier", viewer: "viewer" };
const OLD_KEYS: Record<string, string> = { storekeeper: "stock_keeper", buyer: "stock_keeper", hr: "viewer" };
const roleKeyOf = (mm: { role: string; staffRole?: string }, roles: Role[]) => {
  if (mm.role === "owner") return "owner";
  const k = mm.staffRole ?? LEGACY[mm.role] ?? "cashier";
  return roles.some((r) => r.key === k) ? k : (OLD_KEYS[k] ?? LEGACY[mm.role] ?? "cashier");
};

/** Ready-made roles with the owner's changes on top, then the owner's own roles. */
export async function rolesOf(ctx: QueryCtx, m: Merchant): Promise<Role[]> {
  const saved = await ctx.db.query("ttBusinessRoles").withIndex("by_merchantId_and_key", (q) => q.eq("merchantId", m._id)).take(100);
  const base: Role[] = rolesFor(catOf(m)).map((r) => ({ key: r.key, label: r.label, perms: r.perms, scope: r.scope, tiles: r.tiles, legacy: r.legacy, trade: r.trade, custom: false, ownerOnly: !!r.ownerOnly }));
  const out = base.map((r) => { const s = saved.find((x) => x.key === r.key); return s && r.key !== "owner" ? { ...r, label: s.label, perms: s.perms, scope: s.scope, tiles: s.tiles } : r; });
  for (const s of saved) if (!base.some((r) => r.key === s.key)) out.push({ key: s.key, label: s.label, perms: s.perms, scope: s.scope, tiles: s.tiles, legacy: s.legacy, trade: false, custom: s.custom, ownerOnly: false });
  return out;
}
export async function accessOf(ctx: QueryCtx, r: Ask) {
  if (r.viewOnly) return { role: "viewer", label: "Jamii admin (view only)", perms: ["stock_view", "reports", "wallet"], scope: "all", tiles: modulesOf(r.m), staffMode: false, branch: null as string | null };
  const roles = await rolesOf(ctx, r.m);
  const mm = await memberOf(ctx, r.m._id, r.userId);
  if (!mm) throw fail(403, "Not staff here", "FORBIDDEN");
  const role = roles.find((x) => x.key === roleKeyOf(mm, roles)) ?? roles[roles.length - 1];
  const mods = [...modulesOf(r.m), ...ALWAYS];
  const has = (...p: string[]) => p.some((x) => role.perms.includes(x));
  // money and staff screens follow the permissions, whatever the tile list says
  const tiles = (role.tiles.includes("*") ? mods : role.tiles.filter((t) => mods.includes(t))).filter((t) =>
    (t !== "wallet" || has("wallet")) && (t !== "team" || has("staff")) && (t !== "paybills" || has("payout", "payout_prep")) && (t !== "integrations" || role.key === "owner") && (t !== "grow" || has("settings")));
  return { role: role.key, label: role.label, perms: role.perms, scope: role.scope, tiles, staffMode: !["owner", "admin"].includes(role.key), branch: mm.branch ?? null };
}
async function need(ctx: QueryCtx, r: Ask, ...perms: string[]) {
  const a = await accessOf(ctx, r);
  if (!r.viewOnly && !perms.some((p) => a.perms.includes(p))) throw fail(403, `Your role (${a.label}) can't do this`, "FORBIDDEN");
  return a;
}
const memberOf = (ctx: QueryCtx, m: Id<"ttMerchants">, u: Id<"ttUsers">) => ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", m).eq("userId", u)).first();
const members = (ctx: QueryCtx, m: Id<"ttMerchants">) => ctx.db.query("ttMerchantMembers").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", m)).take(500);
export const logActivity = (ctx: MutationCtx, merchantId: Id<"ttMerchants">, userId: Id<"ttUsers"> | undefined, action: string, detail: object = {}) =>
  ctx.db.insert("ttBusinessActivity", { merchantId, userId, action, detail: JSON.stringify(detail) });
async function tierOf(ctx: QueryCtx, m: Merchant) {
  const staff = (await members(ctx, m._id)).length;
  const auto = tierFor(staff, catOf(m));
  const key = m.tierOverride ?? auto;
  return { ...TIERS.find((t) => t.key === key), key, auto, staff };
}
const roleOut = (x: Role, n = 0) => ({ key: x.key, label: x.label, perms: x.perms, scope: x.scope, tiles: x.tiles, trade: x.trade, custom: x.custom, ownerOnly: x.ownerOnly, members: n });
async function rolesOut(ctx: QueryCtx, m: Merchant) {
  const roles = await rolesOf(ctx, m);
  const n = new Map<string, number>();
  for (const mm of await members(ctx, m._id)) { const k = roleKeyOf(mm, roles); n.set(k, (n.get(k) ?? 0) + 1); }
  return roles.map((x) => roleOut(x, n.get(x.key) ?? 0));
}

// ---------------- invites ----------------
type Invite = Doc<"ttBusinessStaffInvites">;
const TRIES = 5;
const isExpired = (i: Invite) => i.status === "expired" || (i.status === "accepted" && !!i.keyExpiresAt && i.keyExpiresAt < nowIso());
const inviteOut = (i: Invite, label?: string) => ({
  id: i._id, name: i.name, phone: i.phone, email: i.email ?? null, role: i.staffRole, roleLabel: label ?? i.staffRole, branch: i.branch ?? null, status: isExpired(i) ? "expired" : i.status, expired: isExpired(i), expiresAt: i.expiresAt,
  triesLeft: Math.max(0, TRIES - i.attempts), startExpiresAt: i.keyExpiresAt ?? null, declinedReason: i.declinedReason ?? null, opened: !!i.openedAt, consentAt: i.consentAt ?? null, consentVia: i.consentAt ? "admin_code" : null, createdAt: iso(i),
});
const hash = (kind: string, id: string, code: string) => sha256Hex(`${kind}:${id}:${code.toUpperCase().replace(/[^A-Z0-9]/g, "")}`);
/** Codes go to the staff member only: by WhatsApp, and as a notice if they already use Jamii. In test mode without WhatsApp the screen shows them. */
async function tellStaff(ctx: MutationCtx, phone: string, title: string, body: string) {
  await queueWhatsApp(ctx, phone, `Jamii: ${title}. ${body}`);
  const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();
  if (u) await ctx.db.insert("ttNotices", { userId: u._id, title, body, link: "/" });
}
const show = (extra: object) => (!reawapReady() && noRealMoney() ? extra : {});
async function sendCode(ctx: MutationCtx, m: Merchant, i: Invite, label: string) {
  const code = randomDigits(6);
  await ctx.db.patch("ttBusinessStaffInvites", i._id, { codeHash: await hash("staff", i._id, code), attempts: 0, sends: i.sends + 1, sentAt: nowIso(), expiresAt: inMs(15 * 60_000) });
  await tellStaff(ctx, i.phone, `${m.name} wants to add you as ${label}`, `To accept, give this code to the admin: ${code} (15 minutes). You will then get a private Start key. Never share that one, not even with the admin.`);
  return show({ devCode: code });
}
async function sendKey(ctx: MutationCtx, m: Merchant, i: Invite, label: string) {
  const key = randomCode(8);
  await ctx.db.patch("ttBusinessStaffInvites", i._id, { keyHash: await hash("start", i._id, key), keyExpiresAt: inMs(24 * 3600_000), keySends: i.keySends + 1, keyAttempts: 0 });
  await tellStaff(ctx, i.phone, `${m.name} confirmed you as ${label}`, `Your private Start key: ${key.slice(0, 4)}-${key.slice(4)}. Open Jamii and tap the prompt to start. Expires in 24 hours. Never share it.`);
  return show({ devStartKey: key });
}
async function inviteIn(ctx: QueryCtx, r: Ask) {
  const id = ctx.db.normalizeId("ttBusinessStaffInvites", r.params.id);
  const i = id ? await ctx.db.get("ttBusinessStaffInvites", id) : null;
  if (!i || i.merchantId !== r.m._id) throw fail(400, "Invite not found", "NOT_FOUND");
  return i;
}
const WORDS: Record<string, string> = {
  pay: "take payments", refund: "refunds and voids", stock_view: "see items and stock", stock_edit: "change stock and prices", reports: "see reports", wallet: "see the wallet balance", payout: "move money to the business’s own bank or wallet",
  payout_prep: "prepare payouts for the owner", staff: "manage staff", post: "post on Jamii Market and Jamii Live", settings: "change business settings", people: "see students / patients / clients", people_edit: "add and edit students / clients",
  kyc: "check ID documents (KYC)", fees: "collect fees & see balances", fees_manage: "set fees and charges", cash: "record cash received", expenses: "record expenses", timetable: "make the timetable", lessons: "log lessons", marks: "enter marks",
  gate: "check people in and out at the gate", canteen: "sell at the canteen", announce: "send updates to parents", payroll: "prepare payroll", shifts: "set shifts",
};
/** An offer for the signed-in person: it must be for their own phone, accepted and not expired. */
async function offer(ctx: QueryCtx, r: Ask) {
  const id = ctx.db.normalizeId("ttBusinessStaffInvites", r.params.id);
  const i = id ? await ctx.db.get("ttBusinessStaffInvites", id) : null;
  if (!i || i.phone !== r.user.phone) throw fail(400, "Offer not found", "NOT_FOUND");
  if (i.status !== "accepted") throw fail(400, i.status === "joined" ? "You already started this job" : i.status === "declined" ? "You declined this offer" : "This offer is no longer open", "OFFER_CLOSED");
  if (isExpired(i)) throw fail(400, "This offer expired. Ask the admin to add you again.", "OFFER_EXPIRED");
  const m = await ctx.db.get("ttMerchants", i.merchantId);
  if (!m) throw fail(400, "Offer not found", "NOT_FOUND");
  const role = (await rolesOf(ctx, m)).find((x) => x.key === i.staffRole);
  return { i, m, role, label: role?.label ?? i.staffRole };
}
const tellInviter = (ctx: MutationCtx, i: Invite, title: string, body: string) => ctx.db.insert("ttNotices", { userId: i.invitedBy, title, body, link: "/merchant/team" });

/** The member being changed, after the rules about who may change whom. */
async function target(ctx: QueryCtx, r: Ask): Promise<{ mm: Member; me: string; roles: Role[] }> {
  const me = await need(ctx, r, "staff");
  const uid = ctx.db.normalizeId("ttUsers", r.params.userId);
  const mm = uid ? await memberOf(ctx, r.m._id, uid) : null;
  if (!mm) throw fail(400, "Not staff here", "NOT_FOUND");
  if (mm.role === "owner") throw fail(403, "The owner’s access can’t be changed", "FORBIDDEN");
  if (mm.userId === r.userId) throw fail(400, "Ask another admin to change your own access", "FORBIDDEN");
  if (me.scope === "branch" && me.branch && mm.branch !== me.branch) throw fail(403, "This person works at another branch", "FORBIDDEN");
  const roles = await rolesOf(ctx, r.m);
  if (me.role !== "owner" && roles.find((x) => x.key === roleKeyOf(mm, roles))?.ownerOnly) throw fail(403, "Only the owner can change an Admin", "FORBIDDEN");
  return { mm, me: me.role, roles };
}
/** Nobody can hand out a permission they don't have themselves; only the owner gives payouts. */
function mayGive(me: { role: string; perms: string[] }, perms: string[], had: string[] = []) {
  if (me.role === "owner") return;
  const extra = perms.filter((p) => !had.includes(p));
  if (extra.includes("payout")) throw fail(403, "Only the owner can give the payout permission", "FORBIDDEN");
  if (extra.some((p) => !me.perms.includes(p))) throw fail(403, "You can't give a permission you don't have", "FORBIDDEN");
}
const roleBody = z.object({ label: z.string().trim().min(2).max(40), perms: z.array(z.enum(PERMS as [string, ...string[]])).max(PERMS.length), scope: z.enum(["all", "branch", "shift", "own"]).default("own"), tiles: z.array(z.string().max(30)).max(40) });

// ---------------- vehicles ----------------
const vehicleBody = z.object({ plate: z.string().trim().toUpperCase().min(3).max(12), route: z.string().trim().max(80).optional(), ownerName: z.string().trim().max(80).optional(), ownerPhone: z.string().optional(), conductorPhone: z.string().optional(), active: z.boolean().optional() });
async function conductor(ctx: QueryCtx, m: Merchant, phone?: string) {
  if (!phone) return undefined;
  const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phoneOf(phone))).first();
  if (!u || !(await memberOf(ctx, m._id, u._id))) throw fail(400, "Add the conductor as staff first (Staff screen), then assign them", "NOT_FOUND");
  return u._id;
}
const vehicleOut = async (ctx: QueryCtx, x: Doc<"ttBusinessVehicles">) => ({
  id: x._id, plate: x.plate, route: x.route ?? null, owner_name: x.ownerName ?? null, owner_phone: x.ownerPhone ?? null, conductor_user_id: x.conductorId ?? null, conductor_name: x.conductorId ? (await ctx.db.get("ttUsers", x.conductorId))?.name ?? null : null, active: x.active, created_at: iso(x),
});
async function vehicleIn(ctx: QueryCtx, r: Ask) {
  const id = ctx.db.normalizeId("ttBusinessVehicles", r.params.id);
  const x = id ? await ctx.db.get("ttBusinessVehicles", id) : null;
  if (!x || x.merchantId !== r.m._id) throw fail(404, "Vehicle not found", "NOT_FOUND");
  return x;
}
const paidFor = async (ctx: QueryCtx, id: Id<"ttBusinessVehicles">) => {
  const out: Doc<"ttPayments">[] = [];
  for (const c of await ctx.db.query("ttCollections").withIndex("by_vehicleId", (q) => q.eq("vehicleId", id)).order("desc").take(60)) {
    if (c.isTraining) continue;
    out.push(...(await ctx.db.query("ttPayments").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).order("desc").take(400)).filter((p) => p.status === "SUCCESS"));
  }
  return out;
};

export const handlers: Handlers = {
  "GET /team/me": read("staff", async (ctx, r) => {
    const c = categoryByKey(catOf(r.m));
    return {
      ...(await accessOf(ctx, r)), tier: await tierOf(ctx, r.m), modules: modulesOf(r.m),
      business: {
        id: r.m._id, name: r.m.name, kind: r.m.kind, branding: jsonOr<object>(r.m.branding, {}), category: c.key, categoryLabel: c.label, sub: subOf(r.m), subLabel: c.subs.find((s) => s.key === subOf(r.m))?.label ?? null, icon: c.icon, setupDone: !!r.m.bizCategory,
        orgKind: r.m.orgKind ?? null, institution: ["education", "health"].includes(c.key) || r.m.orgKind === "institution", slug: r.m.slug ?? r.m._id,
      },
    };
  }),
  "GET /team/dashboard": read("staff", async (ctx, r) => {
    const today = nairobiDay();
    const rows = (await ctx.db.query("ttPayments").withIndex("by_merchantId_and_day", (q) => q.eq("merchantId", r.m._id).gte("day", nairobiDay(Date.now() - 6 * 864e5))).take(8000)).filter((p) => p.status === "SUCCESS" && !p.isTraining);
    const now = rows.filter((p) => p.day === today);
    const sum = (x: typeof rows) => kes(x.reduce((t, p) => t + p.amountCents, 0));
    return { category: catOf(r.m), sub: subOf(r.m), payments: { today: sum(now), today_n: now.length, week: sum(rows) }, orders_open: 0, held: 0 };
  }),
  "GET /team/setup": read("staff", async (ctx, r) => ({
    orgKind: r.m.orgKind ?? null, category: catOf(r.m), sub: subOf(r.m), answers: jsonOr<object>(r.m.setupAnswers, {}), modules: modulesOf(r.m), customModules: !!r.m.modules?.length, tier: await tierOf(ctx, r.m), tierOverride: r.m.tierOverride ?? null, setupDone: !!r.m.bizCategory,
  })),
  "PUT /team/setup": write("staff", async (ctx, r) => {
    const me = await need(ctx, r, "settings");
    const b = r.body(z.object({
      orgKind: z.enum(["business", "institution", "ngo", "public_company", "government"]).optional(), category: z.string().max(30), sub: z.string().max(30), answers: z.record(z.boolean()).default({}),
      modules: z.array(z.enum(ALL_MODULES as [string, ...string[]])).max(40).nullable().optional(), tier: z.enum(TIERS.map((x) => x.key) as [string, ...string[]]).nullable().optional(),
    }));
    const c = categoryByKey(b.category);
    if (c.key !== b.category) throw fail(400, "Unknown category", "VALIDATION");
    if (!c.subs.some((s) => s.key === b.sub)) throw fail(400, "Pick a sub-category", "VALIDATION");
    if (catOf(r.m) !== b.category && me.role !== "owner" && r.m.bizCategory) throw fail(403, "Only the owner can change the type of business", "FORBIDDEN");
    const kind = kindFor(b.category, b.sub);
    // being a county gives county powers, so only Jamii can make or unmake one
    if ((kind === "county") !== (r.m.kind === "county")) throw fail(403, "Ask Jamii to change a business to or from a county", "FORBIDDEN");
    await ctx.db.patch("ttMerchants", r.m._id, {
      bizCategory: b.category, bizSub: b.sub, setupAnswers: JSON.stringify(b.answers), modules: b.modules ?? undefined, kind, tierOverride: b.tier === undefined ? r.m.tierOverride : (b.tier ?? undefined), orgKind: b.orgKind ?? r.m.orgKind,
    });
    await logActivity(ctx, r.m._id, r.userId, "business.setup", { category: b.category, sub: b.sub });
    const defaults = modulesFor(b.category, b.answers);
    return { ok: true, modules: b.modules?.length ? b.modules : defaults, defaults };
  }),

  "GET /team": read("staff", async (ctx, r) => {
    const me = await need(ctx, r, "staff");
    const roles = await rolesOut(ctx, r.m);
    const plain = await rolesOf(ctx, r.m);
    const label = new Map(roles.map((x) => [x.key, x.label]));
    const out = [];
    for (const mm of await members(ctx, r.m._id)) {
      if (me.scope === "branch" && me.branch && mm.branch !== me.branch && mm.userId !== r.userId) continue;
      const u = await ctx.db.get("ttUsers", mm.userId);
      const last = await ctx.db.query("ttBusinessActivity").withIndex("by_merchantId_and_userId", (q) => q.eq("merchantId", r.m._id).eq("userId", mm.userId)).order("desc").first();
      const key = roleKeyOf(mm, plain);
      out.push({
        id: mm.userId, name: u?.name ?? null, phone: u?.phone ?? null, email: u?.email ?? u?.googleEmail ?? null, role: key, roleLabel: label.get(key) ?? key, branch: mm.branch ?? null, status: mm.status, consentAt: mm.consentAt ?? null, addedAt: iso(mm),
        lastActive: last ? iso(last) : null, owner: mm.role === "owner", me: mm.userId === r.userId,
      });
    }
    const recent = Date.now() - 14 * 864e5;
    const invites = (await ctx.db.query("ttBusinessStaffInvites").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(300)).filter((i) => (["pending", "accepted"].includes(i.status) && !isExpired(i)) || ((i.status === "declined" || isExpired(i)) && i._creationTime > recent));
    return { members: out.sort((a, b) => Number(b.owner) - Number(a.owner)), invites: invites.map((i) => inviteOut(i, label.get(i.staffRole))), roles, tier: await tierOf(ctx, r.m), myRole: me.role };
  }),
  "POST /team/invites": write("staff", async (ctx, r) => {
    const me = await need(ctx, r, "staff");
    const b = r.body(z.object({ phone: z.string().trim().min(9, "Enter their phone number").max(20), name: z.string().trim().min(2).max(80), email: z.string().trim().email().max(120).optional().or(z.literal("")), role: z.string().max(40), branch: z.string().trim().max(60).optional() }));
    const phone = phoneOf(b.phone);
    const role = (await rolesOf(ctx, r.m)).find((x) => x.key === b.role);
    if (!role) throw fail(400, "Pick a role", "VALIDATION");
    if (role.key === "owner") throw fail(400, "A business has one owner. Give them Admin instead.", "VALIDATION");
    if (role.ownerOnly && me.role !== "owner") throw fail(403, "Only the owner can give the Admin role", "FORBIDDEN");
    mayGive(me, role.perms);
    const u = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first();
    if (u && (await memberOf(ctx, r.m._id, u._id))) throw fail(400, "This phone is already staff here", "ALREADY_STAFF");
    const all = await ctx.db.query("ttBusinessStaffInvites").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(300);
    if (all.some((i) => i.phone === phone && ["pending", "accepted"].includes(i.status) && !isExpired(i))) throw fail(400, "There is already an invite for this phone. Resend or cancel it.", "ALREADY_INVITED");
    if (all.filter((i) => i._creationTime > Date.now() - 864e5).length >= 200) throw fail(400, "Too many invites today. Try again tomorrow.", "LIMIT");
    const id = await ctx.db.insert("ttBusinessStaffInvites", {
      merchantId: r.m._id, name: b.name, phone, email: b.email?.toLowerCase() || undefined, staffRole: role.key, branch: b.branch || (me.scope === "branch" ? (me.branch ?? undefined) : undefined), status: "pending", expiresAt: nowIso(), attempts: 0, sends: 0, sentAt: nowIso(),
      keyAttempts: 0, keySends: 0, invitedBy: r.userId,
    });
    const i = await ctx.db.get("ttBusinessStaffInvites", id);
    if (!i) throw fail(500, "Could not save", "SERVER_ERROR");
    const dev = await sendCode(ctx, r.m, i, role.label);
    await logActivity(ctx, r.m._id, r.userId, "staff.invite", { phone: phone.slice(-4), name: b.name, role: role.key });
    return created({ invite: inviteOut((await ctx.db.get("ttBusinessStaffInvites", id)) ?? i, role.label), ...dev });
  }),
  "POST /team/invites/:id/confirm": write("staff", async (ctx, r) => {
    await need(ctx, r, "staff");
    const { code } = r.body(z.object({ code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") }));
    const i = await inviteIn(ctx, r);
    if (["accepted", "joined"].includes(i.status)) return { ok: true, startSent: false, invite: inviteOut(i) };
    if (i.status !== "pending") throw fail(400, "This invite was cancelled", "CANCELLED");
    if (i.expiresAt < nowIso()) throw fail(400, "Code expired. Tap Resend to send a new one.", "OTP_EXPIRED");
    if (i.attempts >= TRIES) throw fail(400, "Too many wrong codes. Tap Resend to send a new one.", "OTP_LOCKED");
    if (i.codeHash !== (await hash("staff", i._id, code))) {
      await ctx.db.patch("ttBusinessStaffInvites", i._id, { attempts: i.attempts + 1 });
      return refuse(400, `Wrong code. ${TRIES - i.attempts - 1} tries left.`, "OTP_INVALID");
    }
    await ctx.db.patch("ttBusinessStaffInvites", i._id, { status: "accepted", consentAt: nowIso(), codeHash: undefined });
    const label = (await rolesOf(ctx, r.m)).find((x) => x.key === i.staffRole)?.label ?? i.staffRole;
    const dev = await sendKey(ctx, r.m, i, label);
    await logActivity(ctx, r.m._id, r.userId, "staff.confirm", { name: i.name });
    return { ok: true, startSent: true, invite: inviteOut((await ctx.db.get("ttBusinessStaffInvites", i._id)) ?? i, label), ...dev };
  }),
  "POST /team/invites/:id/resend": write("staff", async (ctx, r) => {
    await need(ctx, r, "staff");
    const i = await inviteIn(ctx, r);
    if (i.status !== "pending") throw fail(400, "Invite not found", "NOT_FOUND");
    if (i.sends >= 5) throw fail(400, "Code sent 5 times already. Cancel and add them again later.", "LIMIT");
    if (i.sentAt > new Date(Date.now() - 30_000).toISOString()) throw fail(400, "Wait 30 seconds before sending again", "OTP_THROTTLED");
    const dev = await sendCode(ctx, r.m, i, (await rolesOf(ctx, r.m)).find((x) => x.key === i.staffRole)?.label ?? i.staffRole);
    return { ok: true, ...dev };
  }),
  "DELETE /team/invites/:id": write("staff", async (ctx, r) => {
    await need(ctx, r, "staff");
    const i = await inviteIn(ctx, r);
    if (i.status !== "joined") {
      await ctx.db.patch("ttBusinessStaffInvites", i._id, { status: "cancelled", keyHash: undefined, codeHash: undefined });
      await logActivity(ctx, r.m._id, r.userId, "staff.invite_cancel", { name: i.name });
    }
    return { ok: true };
  }),
  "PATCH /team/members/:userId": write("staff", async (ctx, r) => {
    const b = r.body(z.object({ role: z.string().max(40).optional(), branch: z.string().trim().max(60).nullable().optional(), status: z.enum(["active", "paused"]).optional() }));
    const { mm, me, roles } = await target(ctx, r);
    const role = b.role ? roles.find((x) => x.key === b.role) : undefined;
    if (b.role && (!role || role.key === "owner")) throw fail(400, "Pick a role", "VALIDATION");
    if (role?.ownerOnly && me !== "owner") throw fail(403, "Only the owner can give the Admin role", "FORBIDDEN");
    if (role) mayGive(await accessOf(ctx, r), role.perms);
    await ctx.db.patch("ttMerchantMembers", mm._id, { staffRole: role?.key ?? mm.staffRole, role: role?.legacy ?? mm.role, branch: b.branch === undefined ? mm.branch : b.branch || undefined, status: b.status ?? mm.status });
    await logActivity(ctx, r.m._id, r.userId, b.status === "paused" ? "staff.pause" : b.status === "active" ? "staff.resume" : "staff.change", { user: mm.userId, ...b });
    return { ok: true };
  }),
  "DELETE /team/members/:userId": write("staff", async (ctx, r) => {
    const { mm } = await target(ctx, r);
    await ctx.db.delete("ttMerchantMembers", mm._id);
    await logActivity(ctx, r.m._id, r.userId, "staff.remove", { user: mm.userId });
    return { ok: true };
  }),
  "POST /team/leave": write("staff", async (ctx, r) => {
    if (r.role === "owner") throw fail(400, "The owner can’t leave. Hand the business over through Jamii support.", "OWNER");
    const mm = await memberOf(ctx, r.m._id, r.userId);
    if (mm) await ctx.db.delete("ttMerchantMembers", mm._id);
    await logActivity(ctx, r.m._id, r.userId, "staff.leave");
    return { ok: true };
  }),

  "GET /team/roles": read("staff", async (ctx, r) => ({ roles: await rolesOut(ctx, r.m), perms: PERMS, modules: modulesOf(r.m) })),
  "POST /team/roles": write("staff", async (ctx, r) => {
    const me = await need(ctx, r, "settings");
    const b = r.body(roleBody.extend({ from: z.string().max(40).optional() }));
    mayGive(me, b.perms);
    const roles = await rolesOf(ctx, r.m);
    if (roles.filter((x) => x.custom).length >= 30) throw fail(400, "Up to 30 roles of your own", "LIMIT");
    const from = roles.find((x) => x.key === b.from);
    const key = `c_${b.label.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 30)}_${randomCode(4).toLowerCase()}`;
    const row = { label: b.label, perms: b.perms, scope: b.scope, tiles: b.tiles, legacy: b.perms.includes("staff") && from?.legacy !== "operator" ? "manager" : "operator", custom: true };
    await ctx.db.insert("ttBusinessRoles", { merchantId: r.m._id, key, ...row });
    await logActivity(ctx, r.m._id, r.userId, "role.create", { key, label: b.label });
    return created({ role: roleOut({ key, trade: false, ownerOnly: false, ...row }) });
  }),
  "PATCH /team/roles/:key": write("staff", async (ctx, r) => {
    const me = await need(ctx, r, "settings");
    const b = r.body(roleBody.partial());
    const role = (await rolesOf(ctx, r.m)).find((x) => x.key === r.params.key);
    if (!role) throw fail(400, "Role not found", "NOT_FOUND");
    if (role.key === "owner") throw fail(403, "The Owner role always has everything", "FORBIDDEN");
    if (role.ownerOnly && me.role !== "owner") throw fail(403, "Only the owner can change the Admin role", "FORBIDDEN");
    if (role.key === me.role) throw fail(403, "You can't change your own role", "FORBIDDEN");
    if (b.perms) mayGive(me, b.perms, role.perms);
    const row = { label: b.label ?? role.label, perms: b.perms ?? role.perms, scope: b.scope ?? role.scope, tiles: b.tiles ?? role.tiles, legacy: role.legacy, custom: role.custom };
    const old = await ctx.db.query("ttBusinessRoles").withIndex("by_merchantId_and_key", (q) => q.eq("merchantId", r.m._id).eq("key", role.key)).first();
    if (old) await ctx.db.patch("ttBusinessRoles", old._id, row);
    else await ctx.db.insert("ttBusinessRoles", { merchantId: r.m._id, key: role.key, ...row });
    await logActivity(ctx, r.m._id, r.userId, "role.change", { key: role.key });
    return { role: roleOut({ ...role, ...row }) };
  }),
  "DELETE /team/roles/:key": write("staff", async (ctx, r) => {
    await need(ctx, r, "settings");
    const old = await ctx.db.query("ttBusinessRoles").withIndex("by_merchantId_and_key", (q) => q.eq("merchantId", r.m._id).eq("key", r.params.key)).first();
    if (!old?.custom) throw fail(400, "Ready-made roles can be edited but not deleted", "FORBIDDEN");
    const used = (await members(ctx, r.m._id)).filter((mm) => mm.staffRole === old.key).length;
    if (used) throw fail(400, `${used} staff have this role. Move them to another role first.`, "IN_USE");
    await ctx.db.delete("ttBusinessRoles", old._id);
    return { ok: true };
  }),
  "GET /team/activity": read("staff", async (ctx, r) => {
    const me = await need(ctx, r, "staff", "reports");
    if (!me.perms.includes("staff") && me.scope !== "all") throw fail(403, "Not allowed", "FORBIDDEN");
    const items = [];
    for (const a of await ctx.db.query("ttBusinessActivity").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(100)) items.push({ id: a._id, action: a.action, detail: jsonOr<object>(a.detail, {}), created_at: iso(a), name: a.userId ? (await ctx.db.get("ttUsers", a.userId))?.name ?? null : null });
    return { items };
  }),

  // ---------------- the staff member's side ----------------
  "GET /staff/offers": read("user", async (ctx, r) => {
    const offers = [];
    for (const i of await ctx.db.query("ttBusinessStaffInvites").withIndex("by_phone_and_status", (q) => q.eq("phone", r.user.phone).eq("status", "accepted")).take(20)) {
      if (isExpired(i)) continue;
      const m = await ctx.db.get("ttMerchants", i.merchantId);
      if (!m) continue;
      const role = (await rolesOf(ctx, m)).find((x) => x.key === i.staffRole);
      offers.push({
        id: i._id, business: m.name, color: jsonOr<{ color?: string }>(m.branding, {}).color ?? null, kind: m.kind, role: i.staffRole, roleLabel: role?.label ?? i.staffRole, branch: i.branch ?? null, can: (role?.perms ?? []).map((p) => WORDS[p]).filter(Boolean),
        scope: role?.scope ?? "own", screens: role?.tiles.includes("*") ? ["everything the business uses"] : (role?.tiles ?? []), invitedBy: (await ctx.db.get("ttUsers", i.invitedBy))?.name ?? null, name: i.name, expiresAt: i.keyExpiresAt ?? null, sends: i.keySends, opened: !!i.openedAt, agreed: false,
      });
    }
    return { offers };
  }),
  "POST /staff/offers/:id/open": write("user", async (ctx, r) => { const { i } = await offer(ctx, r); if (!i.openedAt) await ctx.db.patch("ttBusinessStaffInvites", i._id, { openedAt: nowIso() }); return { ok: true }; }),
  "POST /staff/offers/:id/decline": write("user", async (ctx, r) => {
    const { reason } = r.body(z.object({ reason: z.string().trim().min(10).max(600) }));
    if (reason.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length < 10) throw fail(400, "Write at least 10 words so the business knows why", "REASON_SHORT");
    const { i, m } = await offer(ctx, r);
    await ctx.db.patch("ttBusinessStaffInvites", i._id, { status: "declined", declinedReason: reason, keyHash: undefined });
    await tellInviter(ctx, i, `${i.name} declined the job`, reason.slice(0, 200));
    await logActivity(ctx, m._id, r.userId, "staff.decline", { name: i.name });
    return { ok: true, business: m.name };
  }),
  "POST /staff/offers/:id/resend-key": write("user", async (ctx, r) => {
    const { i, m, label } = await offer(ctx, r);
    if (i.keySends >= 4) throw fail(400, "Start key sent 4 times already. Ask the admin to add you again.", "LIMIT");
    return { ok: true, ...(await sendKey(ctx, m, i, label)) };
  }),
  "POST /staff/offers/:id/activate": write("user", async (ctx, r) => {
    const { startKey } = r.body(z.object({ startKey: z.string().trim().min(6).max(12), agree: z.literal(true, { errorMap: () => ({ message: "Agree to the terms first" }) }) }));
    const { i, m, role } = await offer(ctx, r);
    if (i.keyAttempts >= TRIES) throw fail(400, 'Too many wrong keys. Tap "Send a new key".', "OTP_LOCKED");
    if (!i.keyHash || i.keyHash !== (await hash("start", i._id, startKey))) {
      await ctx.db.patch("ttBusinessStaffInvites", i._id, { keyAttempts: i.keyAttempts + 1 });
      return refuse(400, `Wrong Start key. ${TRIES - i.keyAttempts - 1} tries left.`, "OTP_INVALID");
    }
    await joinBusiness(ctx, m._id, r.userId, role?.legacy ?? "operator", i.staffRole);
    const mm = await memberOf(ctx, m._id, r.userId);
    if (mm) await ctx.db.patch("ttMerchantMembers", mm._id, { branch: i.branch, status: "active", consentAt: i.consentAt });
    await ctx.db.patch("ttBusinessStaffInvites", i._id, { status: "joined", keyHash: undefined });
    await tellInviter(ctx, i, `${i.name} started work`, `${i.name} activated their account at ${m.name}.`);
    await logActivity(ctx, m._id, r.userId, "staff.joined", { name: i.name, role: i.staffRole });
    return { ok: true, merchantId: m._id, business: m.name };
  }),

  // ---------------- vehicles (matatu / SACCO) ----------------
  "GET /merchant/tools/vehicles": read("staff", async (ctx, r) => {
    const vehicles = [];
    for (const x of await ctx.db.query("ttBusinessVehicles").withIndex("by_merchantId_and_plate", (q) => q.eq("merchantId", r.m._id)).take(100)) {
      let today = 0;
      for (const c of await ctx.db.query("ttCollections").withIndex("by_vehicleId", (q) => q.eq("vehicleId", x._id)).order("desc").take(5))
        if (!c.isTraining) today += (await ctx.db.query("ttPayments").withIndex("by_collectionId", (q) => q.eq("collectionId", c._id)).order("desc").take(200)).filter((p) => p.status === "SUCCESS" && p.day === nairobiDay()).reduce((t, p) => t + (p.paidCents ?? p.amountCents), 0);
      vehicles.push({ ...(await vehicleOut(ctx, x)), today: kes(today) });
    }
    return { vehicles: vehicles.sort((a, b) => Number(b.active) - Number(a.active)) };
  }),
  "POST /merchant/tools/vehicles": write("manage", async (ctx, r) => {
    const b = r.body(vehicleBody);
    const all = await ctx.db.query("ttBusinessVehicles").withIndex("by_merchantId_and_plate", (q) => q.eq("merchantId", r.m._id)).take(101);
    if (all.some((x) => x.plate === b.plate)) throw fail(400, "That vehicle is already here", "EXISTS");
    if (all.length >= 100) throw fail(400, "Up to 100 vehicles", "LIMIT");
    const id = await ctx.db.insert("ttBusinessVehicles", { merchantId: r.m._id, plate: b.plate, route: b.route || undefined, ownerName: b.ownerName || undefined, ownerPhone: b.ownerPhone ? phoneOf(b.ownerPhone) : undefined, conductorId: await conductor(ctx, r.m, b.conductorPhone), active: true });
    const x = await ctx.db.get("ttBusinessVehicles", id);
    return created({ vehicle: x && (await vehicleOut(ctx, x)) });
  }),
  "PATCH /merchant/tools/vehicles/:id": write("manage", async (ctx, r) => {
    const b = r.body(vehicleBody.partial());
    const x = await vehicleIn(ctx, r);
    await ctx.db.patch("ttBusinessVehicles", x._id, {
      route: b.route ?? x.route, ownerName: b.ownerName ?? x.ownerName, ownerPhone: b.ownerPhone ? phoneOf(b.ownerPhone) : x.ownerPhone, conductorId: (await conductor(ctx, r.m, b.conductorPhone)) ?? x.conductorId, active: b.active ?? x.active,
    });
    const now = await ctx.db.get("ttBusinessVehicles", x._id);
    return { vehicle: now && (await vehicleOut(ctx, now)) };
  }),
  "GET /merchant/tools/vehicles/:id/report": read("staff", async (ctx, r) => {
    const x = await vehicleIn(ctx, r);
    const days = new Map<string, { payments: number; passengers: number; cents: number }>();
    for (const p of await paidFor(ctx, x._id)) { const d = days.get(p.day) ?? { payments: 0, passengers: 0, cents: 0 }; d.payments++; d.passengers += p.quantity; d.cents += p.paidCents ?? p.amountCents; days.set(p.day, d); }
    return { vehicle: await vehicleOut(ctx, x), days: [...days].sort((a, b) => b[0].localeCompare(a[0])).slice(0, 60).map(([day, d]) => ({ day, payments: d.payments, passengers: d.passengers, amount: kes(d.cents) })) };
  }),

  // ---------------- promotions (opted-in customers only) ----------------
  "GET /merchant/tools/promos": read("staff", async (ctx, r) => ({
    subscribers: (await ctx.db.query("ttMerchantSubscribers").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(5000)).length,
    campaigns: (await ctx.db.query("ttBusinessPromos").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(50)).map((p) => ({ id: p._id, message: p.message, recipients: p.recipients, created_at: iso(p) })),
  })),
  "POST /merchant/tools/promos": write("manage", async (ctx, r) => {
    const { message } = r.body(z.object({ message: z.string().trim().min(5).max(250) }));
    if (r.m.status !== "active") throw fail(403, `Merchant account is ${r.m.status}. Wait for approval.`, "FORBIDDEN");
    const last = await ctx.db.query("ttBusinessPromos").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").first();
    if (last && last._creationTime > Date.now() - 864e5) throw fail(400, "You can send one promotion per day", "LIMIT");
    const subs = await ctx.db.query("ttMerchantSubscribers").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(900); // one transaction can queue about 1,000 messages
    for (const s of subs) {
      const u = await ctx.db.get("ttUsers", s.userId);
      if (u?.status !== "active") continue;
      await ctx.db.insert("ttNotices", { userId: u._id, title: r.m.name, body: message });
      await queueWhatsApp(ctx, u.phone, `${r.m.name}: ${message}\nStop offers: Jamii > Settings.`);
    }
    const id = await ctx.db.insert("ttBusinessPromos", { merchantId: r.m._id, message, recipients: subs.length, createdBy: r.userId });
    return created({ campaign: { id, message, recipients: subs.length, created_at: nowIso() } });
  }),
};
export const get = internalQuery({ args: askArgs, handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, handler: (ctx, a) => runWrite(handlers, ctx, a) });