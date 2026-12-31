/** Fills every class's lesson slots from "who teaches what", never giving a teacher two classes at once. */
export type Slot = { id: string; day: number; idx: number; kind: string };
export type Cell = { classId: string; periodId: string; subjectId: string; teacherId?: string };
export type Need = { classId: string; subjectId: string; teacherId?: string; perWeek: number; subject: string };
const HEAVY = ["math", "english", "kiswahili", "chemistry", "physics"];

export function generate(periods: Slot[], needs: Need[], existing: Cell[]): { cells: Cell[]; unplaced: Need[] } {
  const slots = periods.filter((p) => p.kind === "lesson"), byId = new Map(periods.map((p) => [p.id, p])), before = new Map(periods.map((p) => [`${p.day}|${p.idx + 1}`, p.id])), days = [...new Set(slots.map((p) => p.day))];
  const taken = new Map<string, string>(), busy = new Set<string>(), perDay = new Map<string, number>(), have = new Map<string, number>(), load = new Map<string, number>(), add = (m: Map<string, number>, k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
  const put = (c: Cell) => { taken.set(`${c.classId}|${c.periodId}`, c.subjectId); if (c.teacherId) busy.add(`${c.teacherId}|${c.periodId}`); add(perDay, `${c.classId}|${c.subjectId}|${byId.get(c.periodId)?.day}`); add(have, `${c.classId}|${c.subjectId}`); };
  existing.forEach(put);
  for (const a of needs) if (a.teacherId) add(load, a.teacherId, a.perWeek);
  // hardest first: the busiest teachers, then subjects with the most lessons
  const todo = needs.flatMap((a) => Array.from({ length: Math.max(0, a.perWeek - (have.get(`${a.classId}|${a.subjectId}`) ?? 0)) }, () => a)).sort((x, y) => (load.get(y.teacherId ?? "") ?? 0) - (load.get(x.teacherId ?? "") ?? 0) || y.perWeek - x.perWeek);
  const cells: Cell[] = [], unplaced: Need[] = []; let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (const a of todo) {
    let best: Slot | null = null, top = -Infinity;
    for (const p of slots) {
      const today = perDay.get(`${a.classId}|${a.subjectId}|${p.day}`) ?? 0;
      if (today >= 2 || taken.has(`${a.classId}|${p.id}`) || (a.teacherId && busy.has(`${a.teacherId}|${p.id}`))) continue;
      let score = -today * 10 + days.indexOf(p.day) * 0.01 + rnd() * 0.5;
      if (taken.get(`${a.classId}|${before.get(`${p.day}|${p.idx}`)}`) === a.subjectId) score -= 4; // not twice in a row
      if (HEAVY.some((w) => a.subject.toLowerCase().includes(w))) score -= p.idx * 0.6; // heavy subjects early
      if (score > top) { top = score; best = p; }
    }
    if (!best) { unplaced.push(a); continue; }
    const c = { classId: a.classId, periodId: best.id, subjectId: a.subjectId, teacherId: a.teacherId }; cells.push(c); put(c);
  }
  return { cells, unplaced };
}