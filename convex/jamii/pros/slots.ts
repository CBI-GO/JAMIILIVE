/** Free times of a business. Days and hours are Nairobi time (UTC+3, no summer time). */
export const DAY_MS = 864e5;
const OFF = 3 * 3600_000, MIN = 60_000;
export const dayOf = (ms: number) => new Date(ms + OFF).toISOString().slice(0, 10);
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
export type Plan = { hours: Array<{ day: number; from: string; to: string }>; gap: number; ahead: number };
/** Start times that fit whole inside the opening hours, at least one hour from now, not touching another booking (plus the rest between them). */
export function slotsFor(p: Plan, minutes: number, taken: Array<{ startsAt: number; endsAt: number }>, now: number) {
  const out: Array<{ day: string; times: number[] }> = [], gap = p.gap * MIN, step = Math.max(15, Math.min(60, minutes)) * MIN;
  for (let i = 0; i <= p.ahead; i++) {
    const day = dayOf(now + i * DAY_MS), zero = Date.parse(`${day}T00:00:00+03:00`), wd = new Date(zero + OFF).getUTCDay(), times = new Set<number>();
    for (const h of p.hours.filter((x) => x.day === wd))
      for (let t = zero + mins(h.from) * MIN; t + minutes * MIN <= zero + mins(h.to) * MIN; t += step)
        if (t >= now + 60 * MIN && !taken.some((b) => t < b.endsAt + gap && t + minutes * MIN + gap > b.startsAt)) times.add(t);
    if (times.size) out.push({ day, times: [...times].sort((a, b) => a - b) });
  }
  return out;
}
