// 27. NEW FILE: convex/jamii/plus/school.ts
/**
 * Batch 6 — timetable versions, comparison, restore, clashes and teacher workload (school desk, /inst/timetable).
 *   GET    /ims/timetable/versions                 saved versions, newest first
 *   POST   /ims/timetable/versions                 save the timetable as it is now, with a name
 *   GET    /ims/timetable/versions/:id/compare     what is different from today's timetable (or ?with=<other version>)
 *   POST   /ims/timetable/versions/:id/restore     put a version back (today's timetable is saved first, so it can be undone)
 *   DELETE /ims/timetable/versions/:id
 *   GET    /ims/timetable/health                   clashes (teacher, room, class) and lessons per teacher and room
 * Only staff whose role has "timetable" may save, restore or delete; anyone on the desk may look.
 */
import { v } from "convex/values";
import { z } from "zod";
import { internalMutation, internalQuery } from "../../_generated/server";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { Id } from "../../_generated/dataModel";
import type { Ask, Handlers } from "../core/area";
import { askArgs, created, read, runRead, runWrite, write } from "../core/area";
import { fail, jsonOr } from "../kit";
import * as E from "../schools/engine";
import { gated, logActivity, rowOf } from "./common";

type Cell = { classId: string; periodId: string; subjectId: string; teacherId: string | null; room: string | null; locked: boolean };
const MAX_VERSIONS = 40;
const key = (c: { classId: string; periodId: string }) => `${c.classId}|${c.periodId}`;

async function currentCells(ctx: QueryCtx, m: Id<"ttMerchants">): Promise<Cell[]> {
  return (await ctx.db.query("ttSchoolsTimetable").withIndex("by_merchantId", (q) => q.eq("merchantId", m)).take(6000))
    .map((t) => ({ classId: t.classId, periodId: t.periodId, subjectId: t.subjectId, teacherId: t.teacherId ?? null, room: t.room ?? null, locked: t.locked }));
}
const cellsOfVersion = (cells: string) => jsonOr<Cell[]>(cells, []);

/** Cells added, removed and changed between two timetables, with readable names. */
export function diffCells(before: Cell[], after: Cell[]) {
  const a = new Map(before.map((c) => [key(c), c])), b = new Map(after.map((c) => [key(c), c]));
  const added: Cell[] = [], removed: Cell[] = [], changed: Array<{ before: Cell; after: Cell }> = [];
  for (const [k, c] of b) { const o = a.get(k); if (!o) added.push(c); else if (o.subjectId !== c.subjectId || o.teacherId !== c.teacherId || o.room !== c.room) changed.push({ before: o, after: c }); }
  for (const [k, c] of a) if (!b.has(k)) removed.push(c);
  return { added, removed, changed };
}

/** Teacher, room and class double-bookings in a set of cells. */
export function clashesOf(cells: Cell[]) {
  const by = (f: (c: Cell) => string | null) => { const m = new Map<string, Cell[]>(); for (const c of cells) { const k = f(c); if (k) m.set(k, [...(m.get(k) ?? []), c]); } return [...m.values()].filter((x) => x.length > 1); };
  return {
    teacher: by((c) => (c.teacherId ? `${c.teacherId}|${c.periodId}` : null)),
    room: by((c) => (c.room ? `${c.room.trim().toLowerCase()}|${c.periodId}` : null)),
  };
}

async function namer(ctx: QueryCtx, m: Id<"ttMerchants">) {
  const name = E.names(ctx), periods = new Map((await ctx.db.query("ttSchoolsPeriods").withIndex("by_merchantId_and_day_and_idx", (q) => q.eq("merchantId", m)).take(500)).map((p) => [p._id as string, p]));
  const DAY = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return async (c: Cell) => {
    const p = periods.get(c.periodId);
    return { class: await name("ttSchoolsClasses", c.classId), subject: await name("ttSchoolsSubjects", c.subjectId), teacher: await name("ttUsers", c.teacherId ?? undefined), room: c.room, when: p ? `${DAY[p.day] ?? p.day} ${p.starts}` : "Removed period", class_id: c.classId, period_id: c.periodId };
  };
}

async function saveVersion(ctx: MutationCtx, r: Ask, name: string, note?: string) {
  const cells = await currentCells(ctx, r.m._id);
  const all = await ctx.db.query("ttTimetableVersions").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("asc").take(MAX_VERSIONS + 5);
  // keep the newest MAX_VERSIONS: the oldest goes first
  for (const old of all.slice(0, Math.max(0, all.length - MAX_VERSIONS + 1))) await ctx.db.delete("ttTimetableVersions", old._id);
  return ctx.db.insert("ttTimetableVersions", { merchantId: r.m._id, name, note, cells: JSON.stringify(cells), cellCount: cells.length, byId: r.userId });
}

const versionIn = async (ctx: QueryCtx, r: Ask, id: string) => { const x = await rowOf(ctx, "ttTimetableVersions", id, "That version"); if (x.merchantId !== r.m._id) throw fail(404, "That version was not found", "NOT_FOUND"); return x; };

export const handlers: Handlers = gated("school", {
  "GET /ims/timetable/versions": read("staff", async (ctx, r) => {
    const name = E.names(ctx), rows = await ctx.db.query("ttTimetableVersions").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).order("desc").take(MAX_VERSIONS);
    return { items: await Promise.all(rows.map(async (x) => ({ id: x._id, name: x.name, note: x.note ?? null, cells: x.cellCount, by: await name("ttUsers", x.byId), at: new Date(x._creationTime).toISOString() }))) };
  }),
  "POST /ims/timetable/versions": write("staff", async (ctx, r) => {
    await E.can(ctx, r, "timetable");
    const b = r.body(z.object({ name: z.string().trim().min(2, "Give the version a name").max(60), note: z.string().trim().max(300).optional() }));
    const id = await saveVersion(ctx, r, b.name, b.note || undefined);
    await logActivity(ctx, { userId: r.userId, merchantId: r.m._id, area: "school", title: `Timetable version saved: ${b.name}`, link: "/inst/timetable/versions" });
    return created({ id });
  }),
  "GET /ims/timetable/versions/:id/compare": read("staff", async (ctx, r) => {
    const x = await versionIn(ctx, r, r.params.id), other = r.query(z.object({ with: z.string().max(64).optional() })).with;
    const theirs = other && other !== "current" ? cellsOfVersion((await versionIn(ctx, r, other)).cells) : await currentCells(ctx, r.m._id);
    const d = diffCells(cellsOfVersion(x.cells), theirs), nm = await namer(ctx, r.m._id);
    return {
      version: x.name, against: other && other !== "current" ? "version" : "current",
      added: await Promise.all(d.added.map(nm)), removed: await Promise.all(d.removed.map(nm)),
      changed: await Promise.all(d.changed.map(async (c) => ({ before: await nm(c.before), after: await nm(c.after) }))),
      same: !d.added.length && !d.removed.length && !d.changed.length,
    };
  }),
  "POST /ims/timetable/versions/:id/restore": write("staff", async (ctx, r) => {
    await E.can(ctx, r, "timetable");
    const x = await versionIn(ctx, r, r.params.id), cells = cellsOfVersion(x.cells);
    await saveVersion(ctx, r, `Before restoring “${x.name}”`.slice(0, 60), "Saved automatically, so the restore can be undone");
    for (const t of await ctx.db.query("ttSchoolsTimetable").withIndex("by_merchantId", (q) => q.eq("merchantId", r.m._id)).take(6000)) await ctx.db.delete("ttSchoolsTimetable", t._id);
    let restored = 0; const skipped: string[] = [];
    for (const c of cells) {
      const classId = ctx.db.normalizeId("ttSchoolsClasses", c.classId), periodId = ctx.db.normalizeId("ttSchoolsPeriods", c.periodId), subjectId = ctx.db.normalizeId("ttSchoolsSubjects", c.subjectId);
      const [k, p, s] = await Promise.all([classId ? ctx.db.get("ttSchoolsClasses", classId) : null, periodId ? ctx.db.get("ttSchoolsPeriods", periodId) : null, subjectId ? ctx.db.get("ttSchoolsSubjects", subjectId) : null]);
      if (!k || !p || !s || k.merchantId !== r.m._id || p.merchantId !== r.m._id || s.merchantId !== r.m._id) { skipped.push(k?.name ?? "A class that was deleted"); continue; }
      const teacherId = c.teacherId ? ctx.db.normalizeId("ttUsers", c.teacherId) ?? undefined : undefined;
      await ctx.db.insert("ttSchoolsTimetable", { merchantId: r.m._id, classId: k._id, periodId: p._id, subjectId: s._id, teacherId, room: c.room ?? undefined, locked: c.locked });
      restored++;
    }
    await logActivity(ctx, { userId: r.userId, merchantId: r.m._id, area: "school", title: `Timetable restored from “${x.name}”`, link: "/inst/timetable" });
    return { restored, skipped: skipped.length, skipped_classes: [...new Set(skipped)].slice(0, 20) };
  }),
  "DELETE /ims/timetable/versions/:id": write("staff", async (ctx, r) => {
    await E.can(ctx, r, "timetable");
    await ctx.db.delete("ttTimetableVersions", (await versionIn(ctx, r, r.params.id))._id);
    return { ok: true };
  }),
  "GET /ims/timetable/health": read("staff", async (ctx, r) => {
    const cells = await currentCells(ctx, r.m._id), c = clashesOf(cells), nm = await namer(ctx, r.m._id), name = E.names(ctx);
    const per = (f: (x: Cell) => string | null) => { const m = new Map<string, number>(); for (const x of cells) { const k = f(x); if (k) m.set(k, (m.get(k) ?? 0) + 1); } return m; };
    const teachers = await Promise.all([...per((x) => x.teacherId)].map(async ([id, n]) => ({ id, name: (await name("ttUsers", id)) ?? "Unknown", lessons: n })));
    const rooms = [...per((x) => x.room?.trim() || null)].map(([room, n]) => ({ room, lessons: n }));
    return {
      lessons: cells.length,
      clashes: { teacher: await Promise.all(c.teacher.map((g) => Promise.all(g.map(nm)))), room: await Promise.all(c.room.map((g) => Promise.all(g.map(nm)))) },
      teachers: teachers.sort((a, b) => b.lessons - a.lessons), rooms: rooms.sort((a, b) => b.lessons - a.lessons),
    };
  }),
});

export const get = internalQuery({ args: askArgs, returns: v.string(), handler: (ctx, a) => runRead(handlers, ctx, a) });
export const post = internalMutation({ args: askArgs, returns: v.string(), handler: (ctx, a) => runWrite(handlers, ctx, a) });