// 14. NEW src/pages/ai/SheetStudio.jsx
/**
 * Jamii Sheets: a spreadsheet on the phone, kept on this device. Several sheets (tabs), formulas (=SUM, =IF, =VLOOKUP…),
 * bold / colours / money and % formats, sort, frozen top row, find, undo, charts from a selection, and open or save
 * Excel (.xlsx), CSV and PDF. Opens .xlsx and .csv from your phone's files (no links).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { computeAll, colName, ref, parseRef } from './formula.js';
import { download, openAI } from './lib.jsx';

const KEY = 'tt_sheets_v1';
const blank = (name = 'Sheet 1') => ({ name, cells: {}, rows: 40, cols: 12, widths: {} });
const loadBook = () => { try { const b = JSON.parse(localStorage.getItem(KEY) || 'null'); if (b?.sheets?.length) return b; } catch { /* new */ } return { title: 'My sheet', sheets: [blank()] }; };
const FORMATS = [['', 'Normal'], ['kes', 'KES'], ['pct', '%'], ['n2', '0.00'], ['date', 'Date']];
const show = (v, f) => {
  if (typeof v !== 'number') return v === true ? 'TRUE' : v === false ? 'FALSE' : String(v ?? '');
  if (f === 'kes') return `KES ${v.toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (f === 'pct') return `${(v * 100).toFixed(1)}%`;
  if (f === 'n2') return v.toFixed(2);
  if (f === 'date') return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
  return Number.isInteger(v) ? v.toLocaleString('en-KE') : String(Math.round(v * 1e6) / 1e6);
};
const FUNCS = ['SUM', 'AVERAGE', 'MIN', 'MAX', 'COUNT', 'IF', 'ROUND', 'SUMIF', 'COUNTIF', 'VLOOKUP', 'IFERROR', 'TODAY'];

export default function SheetStudio() {
  const [book, setBook] = useState(loadBook), [at, setAt] = useState(0), [sel, setSel] = useState({ c: 0, r: 0 }), [end, setEnd] = useState(null);
  const [edit, setEdit] = useState(null), [find, setFind] = useState(''), [chart, setChart] = useState(null), [note, setNote] = useState('');
  const undo = useRef([]), redo = useRef([]), fileIn = useRef(null), input = useRef(null);
  const sh = book.sheets[at] || book.sheets[0];
  const vals = useMemo(() => computeAll(sh.cells), [sh.cells]);
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(book)); } catch { setNote('This phone is full: save the sheet as Excel to keep it'); } }, 400); return () => clearTimeout(t); }, [book]);

  const change = (fn) => setBook((b) => { undo.current.push(b); if (undo.current.length > 60) undo.current.shift(); redo.current = []; const n = structuredClone(b); fn(n.sheets[at], n); return n; });
  const back = () => { const b = undo.current.pop(); if (b) { redo.current.push(book); setBook(b); } };
  const again = () => { const b = redo.current.pop(); if (b) { undo.current.push(book); setBook(b); } };
  const area = () => { const e = end || sel; return { c1: Math.min(sel.c, e.c), c2: Math.max(sel.c, e.c), r1: Math.min(sel.r, e.r), r2: Math.max(sel.r, e.r) }; };
  const each = (fn) => { const a = area(); for (let r = a.r1; r <= a.r2; r++) for (let c = a.c1; c <= a.c2; c++) fn(ref(c, r), c, r); };
  const setCell = (k, v) => change((s) => { s.cells[k] = { ...s.cells[k], v }; if (!v && Object.keys(s.cells[k]).length === 1) delete s.cells[k]; });
  const style = (p) => change((s) => each((k) => { s.cells[k] = { ...s.cells[k], ...p }; }));
  const k0 = ref(sel.c, sel.r), cur = sh.cells[k0] || {};
  const commit = (v, move = 'down') => { if (v !== (cur.v ?? '')) setCell(k0, v); setEdit(null); setEnd(null); if (move === 'down') setSel((s) => ({ ...s, r: Math.min(sh.rows - 1, s.r + 1) })); if (move === 'right') setSel((s) => ({ ...s, c: Math.min(sh.cols - 1, s.c + 1) })); };
  const pick = (c, r, e) => { if (edit != null) commit(edit, 'none'); if (e?.shiftKey) setEnd({ c, r }); else { setSel({ c, r }); setEnd(null); } };
  const typeIn = (fn) => { setEdit((x) => { const base = x ?? cur.v ?? ''; return base + (base.startsWith('=') ? '' : '=') + `${fn}(${area().r1 !== area().r2 || area().c1 !== area().c2 ? `${ref(area().c1, area().r1)}:${ref(area().c2, area().r2)}` : ''})`; }); setTimeout(() => input.current?.focus(), 0); };
  const sortBy = (asc) => change((s) => {
    const c = sel.c, rows = []; for (let r = 1; r < s.rows; r++) { const row = {}; let any = false; for (let x = 0; x < s.cols; x++) { const v = s.cells[ref(x, r)]; if (v) { row[x] = v; any = true; } } if (any) rows.push(row); }
    const key = (row) => { const v = row[c]?.v ?? ''; const n = Number(v); return v !== '' && !Number.isNaN(n) ? n : String(v).toLowerCase(); };
    rows.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : 0) * (asc ? 1 : -1); });
    for (let r = 1; r < s.rows; r++) for (let x = 0; x < s.cols; x++) delete s.cells[ref(x, r)];
    rows.forEach((row, i) => Object.entries(row).forEach(([x, v]) => { s.cells[ref(Number(x), i + 1)] = v; }));
  });
  const onKey = (e) => {
    if (edit != null) return;
    const mv = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], Enter: [0, 1], Tab: [1, 0] }[e.key];
    if (mv) { e.preventDefault(); setEnd(null); setSel((s) => ({ c: Math.max(0, Math.min(sh.cols - 1, s.c + mv[0])), r: Math.max(0, Math.min(sh.rows - 1, s.r + mv[1])) })); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); back(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); again(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key === 'b') { e.preventDefault(); style({ b: !cur.b }); return; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); change((s) => each((k) => { delete s.cells[k]; })); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) { setEdit(e.key); setTimeout(() => input.current?.focus(), 0); e.preventDefault(); }
  };
  const copyOut = async () => { const a = area(), lines = []; for (let r = a.r1; r <= a.r2; r++) { const l = []; for (let c = a.c1; c <= a.c2; c++) l.push(show(vals[ref(c, r)], sh.cells[ref(c, r)]?.f)); lines.push(l.join('\t')); } try { await navigator.clipboard.writeText(lines.join('\n')); setNote('Copied'); } catch { setNote('Copy is not allowed here'); } };
  const pasteIn = async () => { try { const t = await navigator.clipboard.readText(); change((s) => t.replace(/\r/g, '').split('\n').forEach((l, i) => l.split('\t').forEach((v, j) => { if (v !== '') s.cells[ref(sel.c + j, sel.r + i)] = { v }; }))); } catch { setNote('Long-press the cell and paste instead'); } };

  // ---------- files ----------
  const csvOf = (s) => { const v = computeAll(s.cells), out = []; let maxR = 0, maxC = 0; Object.keys(s.cells).forEach((k) => { const p = parseRef(k); maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); });
    for (let r = 0; r <= maxR; r++) { const l = []; for (let c = 0; c <= maxC; c++) { const x = String(v[ref(c, r)] ?? ''); l.push(/[",\n]/.test(x) ? `"${x.replace(/"/g, '""')}"` : x); } out.push(l.join(',')); } return out.join('\n'); };
  const saveXlsx = async () => {
    setNote('Making the Excel file…'); const { default: ExcelJS } = await import('exceljs'), wb = new ExcelJS.Workbook();
    for (const s of book.sheets) { const ws = wb.addWorksheet(s.name.slice(0, 31)), v = computeAll(s.cells); ws.views = [{ state: 'frozen', ySplit: 1 }];
      for (const [k, x] of Object.entries(s.cells)) { const cell = ws.getCell(k); cell.value = typeof x.v === 'string' && x.v.startsWith('=') ? { formula: x.v.slice(1), result: typeof v[k] === 'number' ? v[k] : String(v[k] ?? '') } : (typeof v[k] === 'number' ? v[k] : x.v);
        if (x.b || x.i) cell.font = { bold: !!x.b, italic: !!x.i, color: x.color ? { argb: `FF${x.color.slice(1)}` } : undefined };
        if (x.bg) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${x.bg.slice(1)}` } };
        if (x.f) cell.numFmt = { kes: '"KES" #,##0.00', pct: '0.0%', n2: '0.00', date: 'yyyy-mm-dd' }[x.f]; if (x.al) cell.alignment = { horizontal: x.al }; } }
    const buf = await wb.xlsx.writeBuffer(); await download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${book.title || 'Sheet'}.xlsx`); setNote('Saved to this device');
  };
  const savePdf = async () => {
    const { jsPDF } = await import('jspdf'), doc = new jsPDF({ orientation: sh.cols > 6 ? 'landscape' : 'portrait' }), v = vals, W = doc.internal.pageSize.getWidth() - 20;
    let maxR = 0, maxC = 0; Object.keys(sh.cells).forEach((k) => { const p = parseRef(k); maxR = Math.max(maxR, p.r); maxC = Math.max(maxC, p.c); });
    const cw = W / (maxC + 1), H = 7; doc.setFontSize(14); doc.text(book.title || 'Sheet', 10, 12); doc.setFontSize(9); let y = 20;
    for (let r = 0; r <= maxR; r++) { if (y > doc.internal.pageSize.getHeight() - 12) { doc.addPage(); y = 14; }
      for (let c = 0; c <= maxC; c++) { const x = sh.cells[ref(c, r)] || {}; if (x.bg) { doc.setFillColor(x.bg); doc.rect(10 + c * cw, y - 5, cw, H, 'F'); } doc.setFont(undefined, x.b || r === 0 ? 'bold' : 'normal'); doc.text(doc.splitTextToSize(show(v[ref(c, r)], x.f), cw - 2)[0] || '', 11 + c * cw, y); doc.setDrawColor(220); doc.rect(10 + c * cw, y - 5, cw, H); }
      y += H; }
    await download(doc.output('blob'), `${book.title || 'Sheet'}.pdf`);
  };
  const openFile = async (f) => {
    if (!f) return; setNote('Opening…');
    try {
      if (/\.csv$/i.test(f.name)) { const text = await f.text(), s = blank(f.name.replace(/\.csv$/i, '')); let r = 0; for (const line of text.replace(/\r/g, '').split('\n')) { const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []; cells.forEach((x, c) => { const v = x.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"'); if (v) s.cells[ref(c, r)] = { v }; }); r++; } s.rows = Math.max(40, r + 10);
        setBook((b) => ({ ...b, sheets: [...b.sheets, s] })); setAt(book.sheets.length); }
      else { const { default: ExcelJS } = await import('exceljs'), wb = new ExcelJS.Workbook(); await wb.xlsx.load(await f.arrayBuffer()); const add = [];
        wb.eachSheet((ws) => { const s = blank(ws.name); ws.eachRow((row, rn) => row.eachCell((cell, cn) => { const val = cell.value, k = ref(cn - 1, rn - 1); const v = val?.formula ? `=${val.formula}` : val?.richText ? val.richText.map((t) => t.text).join('') : val instanceof Date ? val.toISOString().slice(0, 10) : val?.text ?? val; if (v != null && v !== '') s.cells[k] = { v: String(v), b: cell.font?.bold || undefined }; })); s.rows = Math.max(40, ws.rowCount + 10); s.cols = Math.max(12, ws.columnCount + 2); add.push(s); });
        setBook({ title: f.name.replace(/\.xlsx?$/i, ''), sheets: add.length ? add : [blank()] }); setAt(0); }
      setNote('Opened');
    } catch (e) { setNote(`⚠ That file could not be opened (${e.message})`); }
  };
  const makeChart = (type) => { const a = area(), labels = [], data = []; for (let r = a.r1; r <= a.r2; r++) { labels.push(String(vals[ref(a.c1, r)] ?? '')); data.push(Number(vals[ref(a.c2, r)]) || 0); } if (a.c1 === a.c2 || data.length < 2) { setNote('Select two columns: names, then numbers'); return; } setChart({ type, labels, data }); };

  const a = area();
  const isSel = (c, r) => c >= a.c1 && c <= a.c2 && r >= a.r1 && r <= a.r2;
  const hits = find ? new Set(Object.keys(vals).filter((k) => String(vals[k]).toLowerCase().includes(find.toLowerCase()))) : null;
  return (
    <div className="ss" onKeyDown={onKey}>
      <div className="ss-top">
        <input className="ss-title" value={book.title} onChange={(e) => setBook((b) => ({ ...b, title: e.target.value }))} aria-label="Sheet name" />
        <button type="button" className="icon-btn" onClick={back} aria-label="Undo" disabled={!undo.current.length}><Icon name="back" size={18} /></button>
        <button type="button" className="icon-btn" onClick={again} aria-label="Redo" disabled={!redo.current.length}><Icon name="forward" size={18} /></button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => fileIn.current?.click()}><Icon name="upload" size={15} /> Open</button>
        <button type="button" className="btn btn-primary btn-small" onClick={saveXlsx}>Excel</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => download(new Blob([csvOf(sh)], { type: 'text/csv' }), `${sh.name}.csv`)}>CSV</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={savePdf}>PDF</button>
        <input ref={fileIn} type="file" hidden accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" onChange={(e) => { openFile(e.target.files?.[0]); e.target.value = ''; }} />
      </div>
      <div className="ss-tools" role="toolbar" aria-label="Format">
        <button type="button" className={cur.b ? 'on' : ''} onClick={() => style({ b: !cur.b })} aria-label="Bold"><b>B</b></button>
        <button type="button" className={cur.i ? 'on' : ''} onClick={() => style({ i: !cur.i })} aria-label="Italic"><i>I</i></button>
        <label className="ss-swatch" title="Fill colour"><span style={{ background: cur.bg || '#fff' }} /><input type="color" value={cur.bg || '#ffffff'} onChange={(e) => style({ bg: e.target.value })} aria-label="Fill colour" /></label>
        <label className="ss-swatch" title="Text colour"><span style={{ background: cur.color || '#111' }} /><input type="color" value={cur.color || '#111111'} onChange={(e) => style({ color: e.target.value })} aria-label="Text colour" /></label>
        {['left', 'center', 'right'].map((al) => <button key={al} type="button" className={cur.al === al ? 'on' : ''} onClick={() => style({ al })} aria-label={`Align ${al}`}>{al[0].toUpperCase()}</button>)}
        <select value={cur.f || ''} onChange={(e) => style({ f: e.target.value || undefined })} aria-label="Number format">{FORMATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button type="button" onClick={() => sortBy(true)} aria-label="Sort A to Z">A→Z</button>
        <button type="button" onClick={() => sortBy(false)} aria-label="Sort Z to A">Z→A</button>
        <button type="button" onClick={() => makeChart('bar')} aria-label="Bar chart">📊</button>
        <button type="button" onClick={() => makeChart('pie')} aria-label="Pie chart">◔</button>
        <button type="button" onClick={copyOut} aria-label="Copy"><Icon name="copy" size={15} /></button>
        <button type="button" onClick={pasteIn} aria-label="Paste">📋</button>
        <button type="button" onClick={() => change((s) => { s.rows += 20; })}>+ Rows</button>
        <button type="button" onClick={() => change((s) => { s.cols += 4; })}>+ Cols</button>
        <input className="ss-find" placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Find in sheet" />
      </div>
      <div className="ss-bar">
        <span className="ss-ref">{a.c1 !== a.c2 || a.r1 !== a.r2 ? `${ref(a.c1, a.r1)}:${ref(a.c2, a.r2)}` : k0}</span>
        <span className="ss-fx">fx</span>
        <input ref={input} value={edit ?? cur.v ?? ''} onFocus={() => setEdit(edit ?? cur.v ?? '')} onChange={(e) => setEdit(e.target.value)} aria-label="Cell content"
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(edit ?? ''); } if (e.key === 'Tab') { e.preventDefault(); commit(edit ?? '', 'right'); } if (e.key === 'Escape') setEdit(null); }}
          onBlur={() => { if (edit != null) commit(edit, 'none'); }} />
      </div>
      <div className="ss-fns">{FUNCS.map((f) => <button key={f} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => typeIn(f)}>{f}</button>)}
        <button type="button" onClick={() => openAI(`Help me with a spreadsheet formula. My sheet "${sh.name}" has these headings: ${Array.from({ length: sh.cols }, (_, c) => vals[ref(c, 0)]).filter(Boolean).join(', ')}. `)}>Ask AI</button></div>
      <div className="ss-grid" tabIndex={0} aria-label="Spreadsheet">
        <table>
          <thead><tr><th className="ss-corner" />{Array.from({ length: sh.cols }, (_, c) => <th key={c} className={c >= a.c1 && c <= a.c2 ? 'on' : ''} style={{ minWidth: sh.widths[c] || 84 }}>{colName(c)}</th>)}</tr></thead>
          <tbody>{Array.from({ length: sh.rows }, (_, r) => (
            <tr key={r} className={r === 0 ? 'ss-head' : ''}><th className={r >= a.r1 && r <= a.r2 ? 'on' : ''}>{r + 1}</th>
              {Array.from({ length: sh.cols }, (_, c) => { const k = ref(c, r), x = sh.cells[k], v = vals[k]; const err = typeof v === 'string' && v.startsWith('#');
                return <td key={c} onPointerDown={(e) => pick(c, r, e)} onPointerEnter={(e) => { if (e.buttons === 1) setEnd({ c, r }); }} onDoubleClick={() => { setEdit(x?.v ?? ''); setTimeout(() => input.current?.focus(), 0); }}
                  className={`${isSel(c, r) ? 'sel' : ''} ${sel.c === c && sel.r === r ? 'cur' : ''} ${hits?.has(k) ? 'hit' : ''} ${err ? 'err' : ''}`}
                  style={x ? { fontWeight: x.b ? 700 : undefined, fontStyle: x.i ? 'italic' : undefined, background: x.bg, color: x.color, textAlign: x.al || (typeof v === 'number' ? 'right' : undefined) } : undefined}>{show(v, x?.f)}</td>; })}</tr>))}
          </tbody>
        </table>
      </div>
      <div className="ss-tabs">
        {book.sheets.map((s, i) => <button key={i} type="button" className={i === at ? 'on' : ''} onClick={() => { setAt(i); setSel({ c: 0, r: 0 }); setEnd(null); }} onDoubleClick={() => { const n = prompt('Sheet name', s.name); if (n) setBook((b) => { const x = structuredClone(b); x.sheets[i].name = n; return x; }); }}>{s.name}</button>)}
        <button type="button" onClick={() => { setBook((b) => ({ ...b, sheets: [...b.sheets, blank(`Sheet ${b.sheets.length + 1}`)] })); setAt(book.sheets.length); }} aria-label="Add a sheet">+</button>
        {book.sheets.length > 1 && <button type="button" onClick={() => { if (confirm(`Delete “${sh.name}”?`)) { setBook((b) => ({ ...b, sheets: b.sheets.filter((_, i) => i !== at) })); setAt(0); } }} aria-label="Delete this sheet"><Icon name="trash" size={14} /></button>}
        <button type="button" onClick={() => { if (confirm('Start a new empty sheet? Save this one first if you need it.')) { setBook({ title: 'My sheet', sheets: [blank()] }); setAt(0); undo.current = []; } }}>New</button>
      </div>
      {note && <p className={`small ${note.startsWith('⚠') ? 'bad-text' : 'muted'}`}>{note}</p>}
      {chart && <Chart {...chart} onClose={() => setChart(null)} title={book.title} />}
    </div>
  );
}

const COLORS = ['#2563EB', '#16A34A', '#F59E0B', '#DB2777', '#7C3AED', '#0891B2', '#DC2626', '#65A30D'];
function Chart({ type, labels, data, onClose, title }) {
  const max = Math.max(1, ...data.map(Math.abs)), total = data.reduce((x, y) => x + Math.max(0, y), 0) || 1, svg = useRef(null);
  const save = async () => { const s = new XMLSerializer().serializeToString(svg.current); await download(new Blob([s], { type: 'image/svg+xml' }), `${title || 'chart'}.svg`); };
  let angle = -Math.PI / 2;
  return (
    <div className="card stack ss-chart">
      <div className="row-between"><b>Chart</b><span className="row gap"><button type="button" className="btn btn-ghost btn-small" onClick={save}>Save picture</button><button type="button" className="icon-btn" onClick={onClose} aria-label="Close chart"><Icon name="close" size={16} /></button></span></div>
      <svg ref={svg} viewBox="0 0 320 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label={`${type} chart`}>
        <rect width="320" height="200" fill="#fff" />
        {type === 'bar' ? data.map((v, i) => { const w = 280 / data.length, h = (Math.abs(v) / max) * 150; return <g key={i}><rect x={24 + i * w + 4} y={170 - h} width={w - 8} height={h} rx="3" fill={COLORS[i % COLORS.length]} /><text x={24 + i * w + w / 2} y="186" fontSize="9" textAnchor="middle" fill="#374151">{labels[i].slice(0, 8)}</text><text x={24 + i * w + w / 2} y={166 - h} fontSize="9" textAnchor="middle" fill="#111">{v.toLocaleString()}</text></g>; })
          : data.map((v, i) => { const part = Math.max(0, v) / total, a0 = angle, a1 = angle + part * Math.PI * 2; angle = a1; const big = part > 0.5 ? 1 : 0, p = (t) => [100 + 80 * Math.cos(t), 100 + 80 * Math.sin(t)];
            return <g key={i}><path d={`M100 100 L${p(a0).join(' ')} A80 80 0 ${big} 1 ${p(a1).join(' ')}Z`} fill={COLORS[i % COLORS.length]} /><rect x="200" y={20 + i * 18} width="10" height="10" fill={COLORS[i % COLORS.length]} /><text x="214" y={29 + i * 18} fontSize="10" fill="#111">{labels[i].slice(0, 12)} {(part * 100).toFixed(0)}%</text></g>; })}
      </svg>
    </div>
  );
}