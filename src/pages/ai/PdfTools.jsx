/**
 * PDF tools, all on the device (nothing is uploaded):
 *   merge · organise pages (turn, delete, reorder) · pick pages into a new PDF · split into single pages
 *   sign or add text anywhere · photos → PDF · PDF → pictures · PDF → Word (editable, or exact look)
 */
import { useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { ShareBar } from './Studio.jsx';
import { download } from './lib.jsx';
import { pagesToDocx, pdfPages, pdfToHtml, toDocx } from './docconvert.js';

const lib = () => import('pdf-lib');
const base = (f) => f.name.replace(/\.[^.]+$/, '');
const pdfBlob = (bytes) => new Blob([bytes], { type: 'application/pdf' });

export default function PdfTools({ onOpenInEditor }) {
  const [tool, setTool] = useState('organise'), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [out, setOut] = useState(null);
  const run = async (label, f) => { setBusy(label); setErr(''); setOut(null); try { await f(); } catch (e) { setErr(e?.message?.includes('encrypted') ? 'This PDF has a password. Remove the password first, then try again.' : e.message || 'Something went wrong'); } finally { setBusy(''); } };
  const T = [['organise', 'Organise pages'], ['merge', 'Merge'], ['sign', 'Sign / add text'], ['images', 'Photos → PDF'], ['topics', 'PDF → pictures'], ['word', 'PDF → Word']];
  return (
    <div className="ie-col">
      <div className="ie-row">{T.map(([k, n]) => <button key={k} type="button" className={`ie-chip ${tool === k ? 'on' : ''}`} onClick={() => { setTool(k); setOut(null); setErr(''); }}>{n}</button>)}</div>
      {tool === 'organise' && <Organise run={run} setOut={setOut} />}
      {tool === 'merge' && <Merge run={run} setOut={setOut} />}
      {tool === 'sign' && <Sign run={run} setOut={setOut} />}
      {tool === 'images' && <Images run={run} setOut={setOut} />}
      {tool === 'topics' && <ToPictures run={run} />}
      {tool === 'word' && <ToWord run={run} setOut={setOut} onOpenInEditor={onOpenInEditor} />}
      {busy && <p className="st-say"><span className="spinner" /> {busy}</p>}
      {err && <p className="bad-text small">{err}</p>}
      {out && <ShareBar blob={out.blob} name={out.name} kind="doc" />}
    </div>
  );
}

function Pick({ label = 'Choose a PDF', multiple, accept = 'application/pdf,.pdf', onFiles }) {
  return <label className="btn btn-primary"><Icon name="doc" size={16} /> {label}<input type="file" accept={accept} multiple={multiple} hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) onFiles(f); }} /></label>;
}

function Organise({ run, setOut }) {
  const [file, setFile] = useState(null), [pages, setPages] = useState([]), [picked, setPicked] = useState(new Set());
  const open = (f) => run('Opening the PDF…', async () => { const buf = await f[0].arrayBuffer(); const thumbs = await pdfPages(buf, 0.35); setFile({ f: f[0], buf }); setPages(thumbs.map((t) => ({ ...t, src: t.n - 1, rot: 0 }))); setPicked(new Set()); });
  const mv = (i, d) => setPages((p) => { const l = [...p], j = i + d; if (j < 0 || j >= l.length) return p;[l[i], l[j]] = [l[j], l[i]]; return l; });
  const build = async (list) => {
    const { PDFDocument, degrees } = await lib(), src = await PDFDocument.load(file.buf), doc = await PDFDocument.create();
    const copied = await doc.copyPages(src, list.map((p) => p.src));
    copied.forEach((pg, i) => { pg.setRotation(degrees((pg.getRotation().angle + list[i].rot) % 360)); doc.addPage(pg); });
    return doc.save();
  };
  if (!file) return <><Pick onFiles={open} /><p className="small muted">Turn, delete or reorder pages, pick some pages into a new PDF, or split it into single pages.</p></>;
  return <div className="ie-col">
    <b>{file.f.name} · {pages.length} pages</b>
    <div className="pdf-grid">{pages.map((p, i) => (
      <div key={`${p.src}-${i}`} className={`pdf-pg ${picked.has(p.src) ? 'on' : ''}`}>
        <button type="button" onClick={() => setPicked((s) => { const n = new Set(s); if (n.has(p.src)) n.delete(p.src); else n.add(p.src); return n; })}><img src={p.url} alt={`Page ${p.n}`} style={{ transform: `rotate(${p.rot}deg)${p.rot % 180 ? ` scale(${(p.w / p.h).toFixed(3)})` : ''}` }} /><small>{i + 1}</small></button>
        <div className="pdf-acts">
          <button type="button" onClick={() => mv(i, -1)} aria-label="Move left">◀</button>
          <button type="button" onClick={() => setPages((l) => l.map((x, k) => (k === i ? { ...x, rot: (x.rot + 90) % 360 } : x)))} aria-label="Turn">⟳</button>
          <button type="button" onClick={() => setPages((l) => l.filter((_, k) => k !== i))} aria-label="Delete page">✕</button>
          <button type="button" onClick={() => mv(i, 1)} aria-label="Move right">▶</button>
        </div>
      </div>))}</div>
    <div className="ie-row">
      <button type="button" className="btn btn-primary" disabled={!pages.length} onClick={() => run('Saving…', async () => setOut({ blob: pdfBlob(await build(pages)), name: `${base(file.f)} (edited).pdf` }))}>Save the PDF</button>
      <button type="button" className="btn btn-ghost" disabled={!picked.size} onClick={() => run('Making a PDF of the chosen pages…', async () => setOut({ blob: pdfBlob(await build(pages.filter((p) => picked.has(p.src)))), name: `${base(file.f)} (pages).pdf` }))}>New PDF of {picked.size || 'chosen'} pages</button>
      <button type="button" className="btn btn-ghost" onClick={() => run('Splitting…', async () => { for (const [i, p] of pages.entries()) await download(pdfBlob(await build([p])), `${base(file.f)} page ${i + 1}.pdf`); })}>Split into single pages</button>
      <button type="button" className="ie-chip" onClick={() => setFile(null)}>Another PDF</button>
    </div>
    <p className="small muted">Tap pages to choose them. ◀ ▶ move a page, ⟳ turns it, ✕ deletes it.</p>
  </div>;
}

function Merge({ run, setOut }) {
  const [files, setFiles] = useState([]);
  const mv = (i, d) => setFiles((p) => { const l = [...p], j = i + d; if (j < 0 || j >= l.length) return p;[l[i], l[j]] = [l[j], l[i]]; return l; });
  return <div className="ie-col">
    <Pick label="Add PDFs" multiple onFiles={(f) => setFiles((x) => [...x, ...f])} />
    {files.map((f, i) => <div key={`${f.name}-${i}`} className="ie-layer"><span className="grow"><Icon name="doc" size={16} /> {f.name}</span><button type="button" className="ie-ic" onClick={() => mv(i, -1)}>▲</button><button type="button" className="ie-ic" onClick={() => mv(i, 1)}>▼</button><button type="button" className="ie-ic" onClick={() => setFiles((x) => x.filter((_, k) => k !== i))}>✕</button></div>)}
    <button type="button" className="btn btn-primary" disabled={files.length < 2} onClick={() => run('Joining the PDFs…', async () => {
      const { PDFDocument } = await lib(), doc = await PDFDocument.create();
      for (const f of files) { const src = await PDFDocument.load(await f.arrayBuffer()); (await doc.copyPages(src, src.getPageIndices())).forEach((p) => doc.addPage(p)); }
      setOut({ blob: pdfBlob(await doc.save()), name: 'Merged.pdf' });
    })}>Merge {files.length} PDFs</button>
  </div>;
}

function Sign({ run, setOut }) {
  const [file, setFile] = useState(null), [pages, setPages] = useState([]), [pg, setPg] = useState(0), [marks, setMarks] = useState([]), [mode, setMode] = useState('sign'), [txt, setTxt] = useState(''), [size, setSize] = useState(0.25), [sig, setSig] = useState('');
  const pad = useRef(null), drawing = useRef(false);
  const open = (f) => run('Opening the PDF…', async () => { const buf = await f[0].arrayBuffer(); setFile({ f: f[0], buf }); setPages(await pdfPages(buf, 1)); setMarks([]); setPg(0); });
  const padDown = (e) => { drawing.current = true; const c = pad.current, r = c.getBoundingClientRect(), x = c.getContext('2d'); x.lineWidth = 3; x.lineCap = 'round'; x.strokeStyle = '#0B2A6B'; x.beginPath(); x.moveTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height); };
  const padMove = (e) => { if (!drawing.current) return; const c = pad.current, r = c.getBoundingClientRect(), x = c.getContext('2d'); x.lineTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height); x.stroke(); };
  const padUp = () => { if (!drawing.current) return; drawing.current = false; setSig(pad.current.toDataURL('image/png')); };
  const place = (e) => {
    const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (mode === 'sign' && sig) setMarks((m) => [...m, { page: pg, x, y, kind: 'sign', src: sig, w: size }]);
    if (mode === 'text' && txt.trim()) setMarks((m) => [...m, { page: pg, x, y, kind: 'text', text: txt.trim(), w: size }]);
    if (mode === 'date') setMarks((m) => [...m, { page: pg, x, y, kind: 'text', text: new Date().toLocaleDateString('en-KE'), w: size }]);
  };
  const save = () => run('Adding to the PDF…', async () => {
    const { PDFDocument, StandardFonts, rgb } = await lib(), doc = await PDFDocument.load(file.buf), font = await doc.embedFont(StandardFonts.Helvetica);
    for (const m of marks) {
      const p = doc.getPage(m.page), { width: W, height: H } = p.getSize();
      if (m.kind === 'sign') { const img = await doc.embedPng(m.src), w = W * m.w, h = w * (img.height / img.width); p.drawImage(img, { x: m.x * W - w / 2, y: H - m.y * H - h / 2, width: w, height: h }); }
      else { const s = Math.max(8, W * m.w * 0.12); p.drawText(m.text.replace(/[^\u0000-\u00ff]/g, ''), { x: m.x * W - font.widthOfTextAtSize(m.text, s) / 2, y: H - m.y * H - s / 3, size: s, font, color: rgb(0.05, 0.1, 0.25) }); }
    }
    setOut({ blob: pdfBlob(await doc.save()), name: `${base(file.f)} (signed).pdf` });
  });
  if (!file) return <><Pick onFiles={open} /><p className="small muted">Sign a contract or form, or add your name, a date or any text where it is needed.</p></>;
  const p = pages[pg];
  return <div className="ie-col">
    <div className="ie-row">{[['sign', 'Signature'], ['text', 'Text'], ['date', 'Today’s date']].map(([k, n]) => <button key={k} type="button" className={`ie-chip ${mode === k ? 'on' : ''}`} onClick={() => setMode(k)}>{n}</button>)}</div>
    {mode === 'sign' && <div className="pdf-pad"><canvas ref={pad} width={600} height={200} onPointerDown={padDown} onPointerMove={padMove} onPointerUp={padUp} onPointerLeave={padUp} /><button type="button" className="ie-chip" onClick={() => { pad.current.getContext('2d').clearRect(0, 0, 600, 200); setSig(''); }}>Clear</button><small className="muted">Sign in the box with your finger, then tap the page where it goes.</small></div>}
    {mode === 'text' && <input value={txt} onChange={(e) => setTxt(e.target.value)} placeholder="Type the text, then tap the page where it goes" />}
    <label className="ie-range"><span>Size<small>{Math.round(size * 100)}%</small></span><input type="range" min={5} max={60} value={size * 100} onChange={(e) => setSize(Number(e.target.value) / 100)} /></label>
    <div className="ie-row"><button type="button" className="ie-chip" disabled={pg === 0} onClick={() => setPg(pg - 1)}>◀ Page</button><span className="small">Page {pg + 1} of {pages.length}</span><button type="button" className="ie-chip" disabled={pg >= pages.length - 1} onClick={() => setPg(pg + 1)}>Page ▶</button>{marks.length > 0 && <button type="button" className="ie-chip" onClick={() => setMarks((m) => m.slice(0, -1))}>Undo last</button>}</div>
    {p && <div className="pdf-place" onClick={place} role="presentation" style={{ aspectRatio: `${p.w} / ${p.h}` }}>
      <img src={p.url} alt={`Page ${pg + 1}`} />
      {marks.filter((m) => m.page === pg).map((m, i) => m.kind === 'sign' ? <img key={i} className="pdf-mark" src={m.src} alt="" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, width: `${m.w * 100}%` }} /> : <span key={i} className="pdf-mark txt" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, fontSize: `${m.w * 12}cqw` }}>{m.text}</span>)}
    </div>}
    <button type="button" className="btn btn-primary" disabled={!marks.length} onClick={save}>Save the signed PDF</button>
  </div>;
}

function Images({ run, setOut }) {
  const [files, setFiles] = useState([]), [fit, setFit] = useState('a4');
  return <div className="ie-col">
    <Pick label="Choose photos" multiple accept="image/*" onFiles={(f) => setFiles((x) => [...x, ...f])} />
    {files.length > 0 && <div className="pdf-grid">{files.map((f, i) => <div key={i} className="pdf-pg"><img src={URL.createObjectURL(f)} alt="" /><div className="pdf-acts"><button type="button" onClick={() => setFiles((x) => x.filter((_, k) => k !== i))}>✕</button></div></div>)}</div>}
    <div className="ie-row"><button type="button" className={`ie-chip ${fit === 'a4' ? 'on' : ''}`} onClick={() => setFit('a4')}>A4 pages</button><button type="button" className={`ie-chip ${fit === 'photo' ? 'on' : ''}`} onClick={() => setFit('photo')}>Page = photo size</button></div>
    <button type="button" className="btn btn-primary" disabled={!files.length} onClick={() => run('Making the PDF…', async () => {
      const { PDFDocument } = await lib(), doc = await PDFDocument.create();
      for (const f of files) {
        const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = URL.createObjectURL(f); });
        const c = document.createElement('canvas'), k = Math.min(1, 2400 / Math.max(img.width, img.height)); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const jpg = await doc.embedJpg(Uint8Array.from(atob(c.toDataURL('image/jpeg', 0.9).split(',')[1]), (ch) => ch.charCodeAt(0)));
        if (fit === 'photo') { const p = doc.addPage([jpg.width * 0.75, jpg.height * 0.75]); p.drawImage(jpg, { x: 0, y: 0, width: jpg.width * 0.75, height: jpg.height * 0.75 }); }
        else { const p = doc.addPage([595.28, 841.89]), m = 28, s = Math.min((595.28 - 2 * m) / jpg.width, (841.89 - 2 * m) / jpg.height); p.drawImage(jpg, { x: (595.28 - jpg.width * s) / 2, y: (841.89 - jpg.height * s) / 2, width: jpg.width * s, height: jpg.height * s }); }
      }
      setOut({ blob: pdfBlob(await doc.save()), name: 'Photos.pdf' });
    })}>Make a PDF of {files.length} photo{files.length === 1 ? '' : 's'}</button>
  </div>;
}

function ToPictures({ run }) {
  return <div className="ie-col">
    <Pick onFiles={(f) => run('Turning pages into pictures…', async () => { const pages = await pdfPages(await f[0].arrayBuffer(), 2); for (const p of pages) await download(await (await fetch(p.url)).blob(), `${base(f[0])} page ${p.n}.jpg`); })} />
    <p className="small muted">Every page is saved as a picture (JPG) on your phone — handy for WhatsApp status or Onea.</p>
  </div>;
}

function ToWord({ run, setOut, onOpenInEditor }) {
  return <div className="ie-col">
    <Pick label="Choose a PDF to edit as Word" onFiles={(f) => run('Reading the PDF…', async () => onOpenInEditor({ name: base(f[0]), html: await pdfToHtml(await f[0].arrayBuffer()) }))} />
    <p className="small muted"><b>Editable:</b> the words, headings and lists come into the document editor, where you can change them and save as Word or PDF.</p>
    <Pick label="PDF → Word (exact look)" onFiles={(f) => run('Copying every page…', async () => setOut({ blob: await pagesToDocx(await pdfPages(await f[0].arrayBuffer(), 2)), name: `${base(f[0])}.docx` }))} />
    <p className="small muted"><b>Exact look:</b> each page becomes a picture in the Word file — best for designed pages and forms.</p>
    <Pick label="PDF → Word (editable, straight to a file)" onFiles={(f) => run('Converting…', async () => setOut({ blob: await toDocx(await pdfToHtml(await f[0].arrayBuffer()), { title: base(f[0]) }), name: `${base(f[0])}.docx` }))} />
  </div>;
}