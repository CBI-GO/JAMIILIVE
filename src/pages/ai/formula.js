// 16. NEW src/pages/ai/formula.js
/**
 * Jamii Sheets formulas, worked out safely (no eval): numbers, text in "quotes", cell refs (A1, $B$2), ranges (A1:C9),
 * + - * / ^ & and comparisons, and the functions people use most (SUM, AVERAGE, MIN, MAX, COUNT, COUNTA, IF, AND, OR,
 * NOT, ROUND, ABS, SQRT, CONCAT, LEN, UPPER, LOWER, TODAY, NOW, SUMIF, COUNTIF, AVERAGEIF, VLOOKUP, IFERROR, PMT, MEDIAN).
 */
export const colName = (i) => { let s = ''; i += 1; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
export const colIndex = (s) => [...s.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
export const ref = (c, r) => `${colName(c)}${r + 1}`;
export const parseRef = (s) => { const m = /^\$?([A-Z]+)\$?(\d+)$/i.exec(s); return m ? { c: colIndex(m[1]), r: Number(m[2]) - 1 } : null; };

class Err extends Error { constructor(code) { super(code); this.code = code; } }
const num = (v) => { if (v === '' || v == null) return 0; if (typeof v === 'boolean') return v ? 1 : 0; const n = Number(v); if (Number.isNaN(n)) throw new Err('#VALUE!'); return n; };
const flat = (a) => a.flat(Infinity);
const nums = (a) => flat(a).filter((v) => v !== '' && v != null && !Number.isNaN(Number(v)) && typeof v !== 'boolean').map(Number);
const test = (crit) => {
  const m = /^(<=|>=|<>|<|>|=)?(.*)$/.exec(String(crit)), op = m[1] || '=', want = m[2], n = Number(want), isN = want !== '' && !Number.isNaN(n);
  return (v) => { const a = isN ? Number(v) : String(v).toLowerCase(), b = isN ? n : want.toLowerCase();
    return op === '=' ? a === b : op === '<>' ? a !== b : op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b; };
};
const FN = {
  SUM: (...a) => nums(a).reduce((x, y) => x + y, 0),
  AVERAGE: (...a) => { const n = nums(a); if (!n.length) throw new Err('#DIV/0!'); return n.reduce((x, y) => x + y, 0) / n.length; },
  MEDIAN: (...a) => { const n = nums(a).sort((x, y) => x - y); if (!n.length) throw new Err('#NUM!'); const h = n.length >> 1; return n.length % 2 ? n[h] : (n[h - 1] + n[h]) / 2; },
  MIN: (...a) => { const n = nums(a); return n.length ? Math.min(...n) : 0; },
  MAX: (...a) => { const n = nums(a); return n.length ? Math.max(...n) : 0; },
  COUNT: (...a) => nums(a).length,
  COUNTA: (...a) => flat(a).filter((v) => v !== '' && v != null).length,
  IF: (c, a = true, b = false) => (c && c !== '0' ? a : b),
  IFERROR: (a, b) => (a instanceof Err ? b : a),
  AND: (...a) => flat(a).every(Boolean), OR: (...a) => flat(a).some(Boolean), NOT: (a) => !a,
  ROUND: (a, d = 0) => { const p = 10 ** num(d); return Math.round(num(a) * p) / p; },
  ABS: (a) => Math.abs(num(a)), SQRT: (a) => Math.sqrt(num(a)), POWER: (a, b) => num(a) ** num(b), MOD: (a, b) => num(a) % num(b),
  CONCAT: (...a) => flat(a).join(''), LEN: (a) => String(a).length, UPPER: (a) => String(a).toUpperCase(), LOWER: (a) => String(a).toLowerCase(), TRIM: (a) => String(a).trim(),
  TODAY: () => new Date().toISOString().slice(0, 10), NOW: () => new Date().toLocaleString(),
  SUMIF: (r, c, s) => { const t = test(c), R = flat(r), S = s ? flat(s) : R; return R.reduce((x, v, i) => x + (t(v) ? num(S[i]) : 0), 0); },
  COUNTIF: (r, c) => { const t = test(c); return flat(r).filter((v) => t(v)).length; },
  AVERAGEIF: (r, c, s) => { const t = test(c), R = flat(r), S = s ? flat(s) : R, v = R.map((x, i) => (t(x) ? num(S[i]) : null)).filter((x) => x != null); if (!v.length) throw new Err('#DIV/0!'); return v.reduce((x, y) => x + y, 0) / v.length; },
  VLOOKUP: (key, table, col, approx = false) => { const row = table.find((r) => (approx ? Number(r[0]) <= Number(key) : String(r[0]).toLowerCase() === String(key).toLowerCase())); if (!row) throw new Err('#N/A'); return row[num(col) - 1] ?? ''; },
  PMT: (rate, n, pv) => { const r = num(rate), N = num(n), P = num(pv); return r ? -(P * r) / (1 - (1 + r) ** -N) : -P / N; },
};

/** Work out one formula. get(c, r) gives the shown value of another cell (already worked out). */
export function evaluate(src, get) {
  const s = src.replace(/^=/, ''); let i = 0;
  const peek = () => { while (s[i] === ' ') i++; return s[i]; };
  const eat = (t) => { peek(); if (s.startsWith(t, i)) { i += t.length; return true; } return false; };
  const expr = () => compare();
  const compare = () => { let a = concat(); for (;;) { const op = ['<=', '>=', '<>', '<', '>', '='].find((o) => eat(o)); if (!op) return a; const b = concat();
    a = op === '=' ? a == b : op === '<>' ? a != b : op === '<' ? a < b : op === '>' ? a > b : op === '<=' ? a <= b : a >= b; } };  
  const concat = () => { let a = add(); while (eat('&')) a = `${a}${add()}`; return a; };
  const add = () => { let a = mul(); for (;;) { if (eat('+')) a = num(a) + num(mul()); else if (eat('-')) a = num(a) - num(mul()); else return a; } };
  const mul = () => { let a = pow(); for (;;) { if (eat('*')) a = num(a) * num(pow()); else if (eat('/')) { const b = num(pow()); if (!b) throw new Err('#DIV/0!'); a = num(a) / b; } else return a; } };
  const pow = () => { let a = unary(); while (eat('^')) a = num(a) ** num(unary()); return a; };
  const unary = () => (eat('-') ? -num(unary()) : eat('+') ? num(unary()) : pct());
  const pct = () => { const a = atom(); return eat('%') ? num(a) / 100 : a; };
  const atom = () => {
    const ch = peek();
    if (ch === '(') { i++; const v = expr(); if (!eat(')')) throw new Err('#ERROR!'); return v; }
    if (ch === '"') { const j = s.indexOf('"', i + 1); if (j < 0) throw new Err('#ERROR!'); const v = s.slice(i + 1, j); i = j + 1; return v; }
    const m = /^(\d+\.?\d*(?:e[+-]?\d+)?|\.\d+)/i.exec(s.slice(i)); if (m) { i += m[0].length; return Number(m[0]); }
    const w = /^(\$?[A-Z]+\$?\d+)(?::(\$?[A-Z]+\$?\d+))?|^([A-Z][A-Z0-9.]*)/i.exec(s.slice(i)); if (!w) throw new Err('#ERROR!');
    i += w[0].length;
    if (w[3]) {
      const name = w[3].toUpperCase();
      if (name === 'TRUE') return true; if (name === 'FALSE') return false;
      if (!FN[name]) throw new Err('#NAME?'); const args = [];
      if (!eat('(')) throw new Err('#ERROR!');
      if (!eat(')')) { do { if (name === 'IFERROR' && !args.length) { try { args.push(expr()); } catch (e) { if (!(e instanceof Err)) throw e; args.push(e); } } else args.push(expr()); } while (eat(',') || eat(';')); if (!eat(')')) throw new Err('#ERROR!'); }
      return FN[name](...args);
    }
    const a = parseRef(w[1]); if (!w[2]) return get(a.c, a.r);
    const b = parseRef(w[2]), rows = [];
    for (let r = Math.min(a.r, b.r); r <= Math.max(a.r, b.r); r++) { const row = []; for (let c = Math.min(a.c, b.c); c <= Math.max(a.c, b.c); c++) row.push(get(c, r)); rows.push(row); }
    return rows;
  };
  try { const v = expr(); if (i < s.length && peek() !== undefined) throw new Err('#ERROR!'); return Array.isArray(v) ? v[0]?.[0] ?? '' : v; }
  catch (e) { if (e instanceof Err) return e.code; if (e?.message === 'CYCLE') return '#REF!'; return '#ERROR!'; }
}

/** All shown values of a sheet: cells = { "A1": { v: "=SUM(B1:B3)" } } → { "A1": 12 }. Loops show #REF!. */
export function computeAll(cells) {
  const out = {}, busy = new Set();
  const get = (c, r) => {
    const k = ref(c, r); if (k in out) return out[k];
    const raw = cells[k]?.v ?? ''; if (typeof raw !== 'string' || !raw.startsWith('=')) { const n = Number(raw); return (out[k] = raw !== '' && !Number.isNaN(n) ? n : raw); }
    if (busy.has(k)) throw new Error('CYCLE');
    busy.add(k); const v = evaluate(raw, get); busy.delete(k); return (out[k] = v);
  };
  for (const k of Object.keys(cells)) { const p = parseRef(k); if (p) get(p.c, p.r); }
  return out;
}