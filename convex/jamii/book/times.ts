/** What is still free. Days and hours are Nairobi time (UTC+3, no summer time). */
import type { Doc } from "../../_generated/dataModel";
import type { Mode } from "./cats";

export const DAY = 864e5, MIN = 60_000, OFF = 3 * 3600_000;
export const dayOf = (ms: number) => new Date(ms + OFF).toISOString().slice(0, 10);
export const zero = (day: string) => Date.parse(`${day}T00:00:00+03:00`);
export const weekday = (day: string) => new Date(zero(day) + OFF).getUTCDay();
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
type Item = Pick<Doc<"ttBookItems">, "hours" | "ahead" | "closed" | "arrives">;
type Option = Doc<"ttBookItems">["options"][number];
export type Taken = { optionId: string; startsAt: number; endsAt: number; qty: number; people: number };
export type FreeDay = { day: string; left?: number; times?: Array<{ at: number; left: number }> };

const used = (list: Taken[], from: number, to: number, by: "qty" | "people") => list.reduce((n, b) => (b.startsAt < to && b.endsAt > from ? n + b[by] : n), 0);
/** A stay is from 14:00 to 10:00 on the last day; a hired car or hall is for whole days. */
export const span = (mode: Mode, day: string, days: number) => (mode === "night" ? { startsAt: zero(day) + 14 * 60 * MIN, endsAt: zero(day) + days * DAY + 10 * 60 * MIN } : { startsAt: zero(day) + 8 * 60 * MIN, endsAt: zero(day) + days * DAY });

export function freeFor(mode: Mode, item: Item, o: Option, taken: Taken[], now: number): FreeDay[] {
  const mine = taken.filter((t) => t.optionId === o.id), out: FreeDay[] = [];
  if (mode === "reserve") { const sold = mine.reduce((n, b) => n + b.qty, 0); return item.arrives && zero(item.arrives) > now ? [{ day: item.arrives, left: Math.max(0, o.qty - sold) }] : []; }
  for (let i = mode === "day" ? 1 : 0; i <= item.ahead; i++) {
    const day = dayOf(now + i * DAY), z = zero(day), shut = item.closed.includes(day);
    if (mode === "night" || mode === "day") { const s = span(mode, day, 1), late = mode === "night" && i === 0 && now > z + 21 * 60 * MIN; out.push({ day, left: shut || late ? 0 : Math.max(0, o.qty - used(mine, s.startsAt, s.endsAt, "qty")) }); continue; }
    if (shut) continue;
    const len = (o.minutes ?? 60) * MIN, times: Array<{ at: number; left: number }> = [];
    if (mode === "session") { const at = z + mins(o.time ?? "09:00") * MIN; if ((o.days ?? []).includes(weekday(day)) && at > now + 60 * MIN) times.push({ at, left: Math.max(0, o.qty - used(mine.filter((b) => b.startsAt === at), at, at + 1, "people")) }); }
    else for (const h of item.hours.filter((x) => x.day === weekday(day))) for (let t = z + mins(h.from) * MIN; t + len <= z + mins(h.to) * MIN; t += Math.max(15, Math.min(60, o.minutes ?? 60)) * MIN) if (t >= now + 60 * MIN) { const left = o.qty - used(mine, t, t + len, "qty"); if (left > 0) times.push({ at: t, left }); }
    if (times.length) out.push({ day, times });
  }
  return out;
}
export const openNow = (hours: Item["hours"], now: number) => { const d = dayOf(now), t = (now - zero(d)) / MIN; return hours.some((h) => h.day === weekday(d) && t >= mins(h.from) && t < mins(h.to)); };
