/** Spelling help for the search: a word nobody uses is changed to the nearest word that is used in Jamii ("mombsa" → "mombasa"). */
export const wordsOf = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((w) => w.length > 1);

/** How many letters differ (two swapped neighbours count as one); stops early above max. */
export function apart(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let two: number[] = [], one = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i]; let least = i;
    for (let j = 1; j <= b.length; j++) {
      let n = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, two[j - 2] + 1);
      row.push(n); least = Math.min(least, n);
    }
    if (least > max) return max + 1;
    two = one; one = row;
  }
  return one[b.length];
}
/** The question with its wrong words put right, or null when every word is known (or nothing is near). */
export function spell(q: string, known: Map<string, number>): string | null {
  let changed = false; const all = [...known.keys()];
  const out = wordsOf(q).map((w) => {
    if (w.length < 4 || /\d/.test(w) || all.some((k) => k.startsWith(w) || (w.length > 4 && k.includes(w)))) return w;
    const max = w.length > 5 ? 2 : 1; let best = w, at = max + 1, used = 0;
    for (const [k, n] of known) { if (k.length < 4 || k[0] !== w[0]) continue; const d = apart(w, k, max); if (d < at || (d === at && d <= max && n > used)) { best = k; at = d; used = n; } }
    if (at <= max && best !== w) changed = true; return at <= max ? best : w;
  });
  return changed ? out.join(" ") : null;
}
/** All the words must be there, in any order. */
export const matcher = (q: string) => { const ws = q.toLowerCase().split(/\s+/).filter(Boolean); return (...x: Array<string | null | undefined>) => { const t = x.filter(Boolean).join(" ").toLowerCase(); return ws.every((w) => t.includes(w)); }; };
