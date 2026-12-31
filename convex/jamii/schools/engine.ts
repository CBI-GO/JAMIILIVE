/** Shared by the school desk (/ims), the parents' page (/portal) and payments: who may do what, people, fees, gate messages, report cards. */
import { v } from "convex/values";
import { internal } from "../../_generated/api";
import { internalAction, internalMutation } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import { fail, jsonOr, kes, nairobiDay } from "../kit";
import { normalizePhone, nowIso, randomCode } from "../lib";
import type { Ask } from "../core/area";
import { parseQr } from "../core/customers";
import { sendWhatsApp } from "../core/reawap";
import { accessOf, catOf } from "../business/team";
import { iso } from "../bills/engine";
import { gradeFor, levelByCode, schemeForCurriculum } from "./edu";

export type Biz = Doc<"ttMerchants">;
export type Person = Doc<"ttSchoolsPeople">;
export type Uid = Id<"ttUsers">;
export type ClassId = Id<"ttSchoolsClasses">;
export type Settings = { term?: string; notifyGate?: boolean; canteenMinBalance?: number; canteenShops?: Array<{ id: string; name: string; till: string }>; motto?: string };
export const settingsOf = (m: Biz) => jsonOr<Settings>(m.imsSettings, {});
const WORD: Record<string, string> = { education: "students", health: "patients", stays: "guests", faith: "members", public: "citizens" };
export const word = (m: Biz) => WORD[catOf(m)] ?? "clients";
export const typeFor = (m: Biz) => word(m).replace(/zens$/, "zen").replace(/s$/, "");
export const termOf = (m: Biz) => { const day = nairobiDay(); return settingsOf(m).term ?? `${day.slice(0, 4)} Term ${Math.min(3, Math.floor((Number(day.slice(5, 7)) - 1) / 4) + 1)}`; };
export const money = (cents: number) => `KES ${kes(cents).toLocaleString("en-KE", { maximumFractionDigits: 2 })}`;
export const hhmm = (at: string) => new Date(at).toLocaleTimeString("en-KE", { hour: "numeric", minute: "2-digit", timeZone: "Africa/Nairobi" });
export const fullTime = (at: string) => new Date(at).toLocaleString("en-KE", { timeZone: "Africa/Nairobi", dateStyle: "medium", timeStyle: "short" });
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** 1 = Monday ... 7 = Sunday, in Nairobi. */
export const weekday = () => ((new Date(`${nairobiDay()}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
export const phoneOf = (p: string) => { try { return normalizePhone(p); } catch { throw fail(400, "Enter a valid phone number, e.g. 0712 345 678", "BAD_PHONE"); } };
export const staffCode = (id: Id<"ttMerchantMembers">) => `TTS1.${id}`;

// ---------------- who may do what ----------------
export type Access = Awaited<ReturnType<typeof accessOf>>;
export const may = (a: Access, ...perms: string[]) => a.role === "owner" || perms.some((p) => a.perms.includes(p));
export async function can(ctx: QueryCtx, r: Ask, ...perms: string[]) { const a = await accessOf(ctx, r); if (!r.viewOnly && !may(a, ...perms)) throw fail(403, `Your role (${a.label}) can't do this`, "FORBIDDEN"); return a; }
const timetableOf = (ctx: QueryCtx, m: Id<"ttMerchants">) => ctx.db.query("ttSchoolsTimetable").withIndex("by_merchantId", (q) => q.eq("merchantId", m)).take(6000);
/** null = the whole school; otherwise only the classes this teacher works with. */
export async function classScope(ctx: QueryCtx, r: Ask, a: Access): Promise<Set<string> | null> {
  if (a.role === "owner" || ["all", "branch"].includes(a.scope) || may(a, "timetable", "people_edit", "fees")) return null;
  const out = new Set<string>();
  for (const c of await classesOf(ctx, r.m._id)) if (c.teacherId === r.userId) out.add(c._id);
  for (const x of await ctx.db.query("ttSchoolsAssignments").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(2000)) if (x.teacherId === r.userId) out.add(x.classId);
  for (const x of await timetableOf(ctx, r.m._id)) if (x.teacherId === r.userId) out.add(x.classId);
  return out;
}
export async function mustTeach(ctx: QueryCtx, r: Ask, a: Access, classId: string, ...or: string[]) { if (or.length && may(a, ...or)) return; const s = await classScope(ctx, r, a); if (s && !s.has(classId)) throw fail(403, "You can only do this for your own classes", "FORBIDDEN"); }

// ---------------- rows ----------------
export const classesOf = (ctx: QueryCtx, m: Id<"ttMerchants">) => ctx.db.query("ttSchoolsClasses").withIndex("by_merchantId", (q) => q.eq("merchantId", m)).take(500);
export const peopleOf = (ctx: QueryCtx, m: Id<"ttMerchants">, status = "active") => ctx.db.query("ttSchoolsPeople").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", m).eq("status", status)).take(6000);
export const classPeople = (ctx: QueryCtx, c: ClassId) => ctx.db.query("ttSchoolsPeople").withIndex("by_classId_and_status", (q) => q.eq("classId", c).eq("status", "active")).take(1000);
export const guardiansOf = (ctx: QueryCtx, p: Id<"ttSchoolsPeople">) => ctx.db.query("ttSchoolsGuardians").withIndex("by_personId", (q) => q.eq("personId", p)).take(10);
export const personIn = async (ctx: QueryCtx, m: Id<"ttMerchants">, id: string) => { const pid = ctx.db.normalizeId("ttSchoolsPeople", id), p = pid ? await ctx.db.get("ttSchoolsPeople", pid) : null; if (p?.merchantId !== m) throw fail(404, "Not found", "NOT_FOUND"); return p; };
export const classIn = async (ctx: QueryCtx, m: Id<"ttMerchants">, id: string) => { const cid = ctx.db.normalizeId("ttSchoolsClasses", id), c = cid ? await ctx.db.get("ttSchoolsClasses", cid) : null; if (c?.merchantId !== m) throw fail(404, "Class not found", "NOT_FOUND"); return c; };
export const subjectIn = async (ctx: QueryCtx, m: Id<"ttMerchants">, id: string) => { const sid = ctx.db.normalizeId("ttSchoolsSubjects", id), s = sid ? await ctx.db.get("ttSchoolsSubjects", sid) : null; if (s?.merchantId !== m) throw fail(404, "Subject not found", "NOT_FOUND"); return s; };
/** By the QR on the ID card, the parent's pocket-money QR, or the admission number. */
export async function personByCode(ctx: QueryCtx, m: Id<"ttMerchants">, raw: string) { const code = raw.trim(), pocket = parseQr(code), d = pocket?.startsWith("D") ? await ctx.db.query("ttClientDependents").withIndex("by_qrCode", (q) => q.eq("qrCode", pocket)).first() : null; if (d) { const k = await ctx.db.query("ttSchoolsPeople").withIndex("by_dependentId", (q) => q.eq("dependentId", d._id)).first(); return k?.merchantId === m ? k : null; } const p = (await ctx.db.query("ttSchoolsPeople").withIndex("by_qr", (q) => q.eq("qr", code.toUpperCase())).first()) ?? (await ctx.db.query("ttSchoolsPeople").withIndex("by_merchantId_and_refKey", (q) => q.eq("merchantId", m).eq("refKey", code.toUpperCase())).first()); return p?.merchantId === m ? p : null; }
/** Names of classes, subjects and staff, each looked up once. */
export function names(ctx: QueryCtx) { const seen = new Map<string, string | null>(); return async (table: "ttSchoolsClasses" | "ttSchoolsSubjects" | "ttUsers" | "ttSchoolsPeople", id?: string) => { if (!id) return null; const old = seen.get(id); if (old !== undefined) return old; const nid = ctx.db.normalizeId(table, id), row = nid ? await ctx.db.get(table, nid as never) as { name: string } | null : null; seen.set(id, row?.name ?? null); return row?.name ?? null; }; }
export const view = (p: Person, className: string | null, o: { money?: boolean; guardians?: number } = {}) => ({ id: p._id, type: p.type, name: p.name, refNo: p.refNo ?? null, classId: p.classId ?? null, className, gender: p.gender ?? null, dob: p.dob ?? null, idNumber: p.idNumber ?? null, phone: p.phone ?? null, photo: p.photoUrl ?? null, kycStatus: p.kycStatus, kyc: jsonOr(p.kyc, {}), qr: p.qr, status: p.status, inside: p.inside, notes: p.notes ?? null, balance: o.money ? kes(p.billed - p.paid) : undefined, guardians: o.guardians, canteen: kes(p.canteen) });
export const refFree = async (ctx: QueryCtx, m: Id<"ttMerchants">, ref: string, not?: string) => { const p = await ctx.db.query("ttSchoolsPeople").withIndex("by_merchantId_and_refKey", (q) => q.eq("merchantId", m).eq("refKey", ref.toUpperCase())).first(); return !p || p._id === not; };

// ---------------- telling parents ----------------
/** Send one message to many phones, a few at a time. */
export const blast = internalAction({ args: { phones: v.array(v.string()), text: v.string() }, handler: async (_ctx, a): Promise<null> => { for (const p of a.phones) await sendWhatsApp(p, a.text); return null; } });
export async function smsAll(ctx: MutationCtx, phones: string[], text: string) { const to = [...new Set(phones)]; for (let i = 0; i < to.length; i += 50) await ctx.scheduler.runAfter(0, internal.jamii.schools.engine.blast, { phones: to.slice(i, i + 50), text }); return to.length; }
export async function tellParents(ctx: MutationCtx, p: Id<"ttSchoolsPeople">, text: string) { return smsAll(ctx, (await guardiansOf(ctx, p)).filter((g) => g.notify).map((g) => g.phone), text); }
/** Shows on the live screens of the school and of the parents. */
export async function act(ctx: MutationCtx, merchantId: Id<"ttMerchants">, a: { personId?: Id<"ttSchoolsPeople">; classId?: ClassId; kind: string; title: string; body?: string | null }) { await ctx.db.insert("ttSchoolsActivity", { merchantId, scope: a.personId ? `p:${a.personId}` : a.classId ? `c:${a.classId}` : "all", personId: a.personId, classId: a.classId, kind: a.kind, title: a.title.slice(0, 160), body: a.body?.slice(0, 500) || undefined }); }
export async function addGuardians(ctx: MutationCtx, m: Biz, p: Person, list: Array<{ name: string; phone: string; relation?: string; notify: boolean }>, appUrl: string) {
  const have = await guardiansOf(ctx, p._id);
  for (const g of list) {
    const phone = phoneOf(g.phone), old = have.find((x) => x.phone === phone), row = { name: g.name, relation: g.relation || undefined, notify: g.notify };
    if (old) { await ctx.db.patch("ttSchoolsGuardians", old._id, row); continue; }
    if (have.length >= 8) throw fail(400, "Up to 8 parents or guardians", "TOO_MANY");
    have.push((await ctx.db.get("ttSchoolsGuardians", await ctx.db.insert("ttSchoolsGuardians", { merchantId: m._id, personId: p._id, phone, ...row, invitedAt: nowIso(), verified: false })))!);
    await smsAll(ctx, [phone], `${m.name}: ${p.name} is now on Jamii. See attendance, fees, results and updates in the ${m.name} portal: ${appUrl}/portal/${m.slug ?? m._id} (sign in with this phone).`);
  }
}

// ---------------- fees ----------------
async function termTotal(ctx: MutationCtx, m: Id<"ttMerchants">, term: string, by: number) { if (!by) return; const t = await ctx.db.query("ttSchoolsTerms").withIndex("by_merchantId_and_term", (q) => q.eq("merchantId", m).eq("term", term)).first(); if (t) await ctx.db.patch("ttSchoolsTerms", t._id, { billed: t.billed + by }); else await ctx.db.insert("ttSchoolsTerms", { merchantId: m, term, billed: by }); }
export async function bill(ctx: MutationCtx, p: Person, b: { term: string; name: string; cents: number; byId?: Uid }) { await ctx.db.insert("ttSchoolsCharges", { merchantId: p.merchantId, personId: p._id, ...b }); await ctx.db.patch("ttSchoolsPeople", p._id, { billed: p.billed + b.cents }); await termTotal(ctx, p.merchantId, b.term, b.cents); }
/** Put one fee on many people. Nobody is billed twice for the same fee. */
async function billItem(ctx: MutationCtx, f: Doc<"ttSchoolsFeeItems">, ids: Array<Id<"ttSchoolsPeople">>, byId?: Uid) {
  let n = 0;
  for (const id of ids) {
    const p = await ctx.db.get("ttSchoolsPeople", id);
    if (p?.status !== "active" || (await ctx.db.query("ttSchoolsCharges").withIndex("by_personId_and_feeItemId", (q) => q.eq("personId", id).eq("feeItemId", f._id)).first())) continue;
    await ctx.db.insert("ttSchoolsCharges", { merchantId: f.merchantId, personId: id, feeItemId: f._id, term: f.term, name: f.name, cents: f.cents, byId });
    await ctx.db.patch("ttSchoolsPeople", id, { billed: p.billed + f.cents }); n++;
  }
  if (n) { const now = await ctx.db.get("ttSchoolsFeeItems", f._id); if (now) await ctx.db.patch("ttSchoolsFeeItems", f._id, { charged: now.charged + n }); await termTotal(ctx, f.merchantId, f.term, n * f.cents); }
  return n;
}
export const billMore = internalMutation({ args: { itemId: v.id("ttSchoolsFeeItems"), ids: v.array(v.id("ttSchoolsPeople")), byId: v.optional(v.id("ttUsers")) }, handler: async (ctx, a): Promise<null> => { const f = await ctx.db.get("ttSchoolsFeeItems", a.itemId); if (f) await billItem(ctx, f, a.ids, a.byId); return null; } });
export async function billEveryone(ctx: MutationCtx, f: Doc<"ttSchoolsFeeItems">, byId: Uid) { const ids = (f.classId ? await classPeople(ctx, f.classId) : await peopleOf(ctx, f.merchantId)).map((p) => p._id); for (let i = 500; i < ids.length; i += 500) await ctx.scheduler.runAfter(i, internal.jamii.schools.engine.billMore, { itemId: f._id, ids: ids.slice(i, i + 500), byId }); await billItem(ctx, f, ids.slice(0, 500), byId); return ids.length; }
/** A new learner, or a move to another class: this term's fees of that class. */
export async function billNew(ctx: MutationCtx, m: Biz, id: Id<"ttSchoolsPeople">, byId: Uid, items?: Array<Doc<"ttSchoolsFeeItems">>) { const p = await ctx.db.get("ttSchoolsPeople", id), term = termOf(m); if (p) for (const f of items ?? (await ctx.db.query("ttSchoolsFeeItems").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(500))) if (f.term === term && (!f.classId || f.classId === p.classId)) await billItem(ctx, f, [id], byId); }
/** Deleting a fee takes it off everyone again. */
export const unbill = internalMutation({
  args: { itemId: v.id("ttSchoolsFeeItems") }, handler: async (ctx, a): Promise<null> => {
    const rows = await ctx.db.query("ttSchoolsCharges").withIndex("by_feeItemId", (q) => q.eq("feeItemId", a.itemId)).take(500); let off = 0;
    for (const c of rows) { const p = await ctx.db.get("ttSchoolsPeople", c.personId); if (p) await ctx.db.patch("ttSchoolsPeople", p._id, { billed: p.billed - c.cents }); await ctx.db.delete("ttSchoolsCharges", c._id); off += c.cents; }
    if (rows.length) await termTotal(ctx, rows[0].merchantId, rows[0].term, -off);
    if (rows.length === 500) await ctx.scheduler.runAfter(0, internal.jamii.schools.engine.unbill, a);
    return null;
  }
});
export async function receipt(ctx: MutationCtx, m: Biz, p: Person, b: { cents: number; method: string; ref: string; note?: string; paymentId?: Id<"ttPayments">; payerPhone?: string; byId?: Uid }) {
  const id = await ctx.db.insert("ttSchoolsReceipts", { merchantId: m._id, personId: p._id, day: nairobiDay(), ...b }), left = Math.max(0, p.billed - p.paid - b.cents), how = b.method === "olefi" ? "M-Pesa" : b.method;
  await ctx.db.patch("ttSchoolsPeople", p._id, { paid: p.paid + b.cents });
  await tellParents(ctx, p._id, `${m.name}: ${money(b.cents)} received for ${p.name} (${how} ${b.ref}). Fee balance ${money(left)}.`);
  await act(ctx, m._id, { personId: p._id, kind: "fees", title: `${money(b.cents)} fees received (${how})`, body: `Balance ${money(left)}` });
  return (await ctx.db.get("ttSchoolsReceipts", id))!;
}
export async function canteen(ctx: MutationCtx, p: Person, b: { kind: "sale" | "topup"; cents: number; items?: string; byId?: Uid; paymentId?: Id<"ttPayments"> }) { const left = p.canteen + (b.kind === "sale" ? -b.cents : b.cents); await ctx.db.insert("ttSchoolsCanteen", { merchantId: p.merchantId, personId: p._id, day: nairobiDay(), ...b }); await ctx.db.patch("ttSchoolsPeople", p._id, { canteen: left }); return left; }
export async function pass(ctx: MutationCtx, p: Person, direction: "in" | "out", b: { gate?: string; byId?: Uid; notified?: number }) { const at = nowIso(); await ctx.db.patch("ttSchoolsPeople", p._id, { inside: direction === "in" }); await ctx.db.insert("ttSchoolsGate", { merchantId: p.merchantId, personId: p._id, direction, gate: b.gate, byId: b.byId, notified: b.notified ?? 0, at, day: nairobiDay() }); return at; }

// ---------------- results ----------------
export async function reportCard(ctx: QueryCtx, p: Person, term: string) {
  const c = p.classId ? await ctx.db.get("ttSchoolsClasses", p.classId) : null, curriculum = c?.curriculum ?? levelByCode(c?.levelCode)?.curriculum ?? "cbc", scheme = schemeForCurriculum(curriculum), name = names(ctx), by = new Map<string, Array<Doc<"ttSchoolsMarks">>>();
  for (const k of await ctx.db.query("ttSchoolsMarks").withIndex("by_personId_and_term_and_subjectId", (q) => q.eq("personId", p._id).eq("term", term)).take(300)) { const s = (await name("ttSchoolsSubjects", k.subjectId)) ?? "Subject"; by.set(s, [...(by.get(s) ?? []), k]); }
  const subjects = [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([subject, xs]) => { const pct = Math.round((xs.reduce((n, x) => n + x.score / x.outOf, 0) / xs.length) * 100), g = gradeFor(pct, scheme); return { subject, pct, grade: g.grade, points: g.points, label: g.label, exams: xs.map((x) => ({ exam: x.exam, score: x.score, outOf: x.outOf, comment: x.comment ?? null })) }; });
  const mean = subjects.length ? Math.round(subjects.reduce((n, x) => n + x.pct, 0) / subjects.length) : null, g = mean === null ? null : gradeFor(mean, scheme);
  return { term, curriculum, scheme, subjects, mean, grade: g?.grade ?? null, label: g?.label ?? null, points: subjects.reduce((n, x) => n + x.points, 0), maxPoints: subjects.length * (g?.top ?? 0) };
}
/** One class's lessons, today or for the whole week. */
export async function lessonsOf(ctx: QueryCtx, m: Id<"ttMerchants">, pick: { classId?: ClassId; teacherId?: Uid; day?: number }) {
  const name = names(ctx), out = [], cells = pick.classId ? await ctx.db.query("ttSchoolsTimetable").withIndex("by_classId_and_periodId", (q) => q.eq("classId", pick.classId!)).take(200) : (await timetableOf(ctx, m)).filter((t) => t.teacherId === pick.teacherId);
  for (const t of cells) { const p = await ctx.db.get("ttSchoolsPeriods", t.periodId), s = await ctx.db.get("ttSchoolsSubjects", t.subjectId); if (p && (!pick.day || p.day === pick.day)) out.push({ day: p.day, idx: p.idx, starts: p.starts, ends: p.ends, kind: p.kind, label: p.label, class: await name("ttSchoolsClasses", t.classId), subject: s?.name ?? null, color: s?.color ?? null, teacher: await name("ttUsers", t.teacherId), room: t.room ?? null, class_id: t.classId, subject_id: t.subjectId, period_id: p._id }); }
  return out.sort((a, b) => a.day - b.day || a.idx - b.idx);
}
export async function homeworkOf(ctx: QueryCtx, classId: ClassId, n: number) { const name = names(ctx), out = []; for (const l of await ctx.db.query("ttSchoolsLessons").withIndex("by_classId_and_onDate", (q) => q.eq("classId", classId)).order("desc").take(80)) { if (out.length >= n) break; if (l.homework) out.push({ on_date: l.onDate, topic: l.topic, homework: l.homework, subject: await name("ttSchoolsSubjects", l.subjectId) }); } return out; }
export async function updatesFor(ctx: QueryCtx, m: Id<"ttMerchants">, classIds: Set<string> | null, n: number) { const name = names(ctx), out = []; for (const u of await ctx.db.query("ttSchoolsUpdates").withIndex("by_merchantId", (q) => q.eq("merchantId", m)).order("desc").take(200)) { if (out.length >= n) break; if (!classIds || !u.classId || classIds.has(u.classId)) out.push({ id: u._id, title: u.title, body: u.body, sms: u.sms, class_id: u.classId ?? null, created_at: iso(u), class: await name("ttSchoolsClasses", u.classId), by: await name("ttUsers", u.byId) }); } return out; }
export const newCode = (prefix: string, n = 10) => prefix + randomCode(n);