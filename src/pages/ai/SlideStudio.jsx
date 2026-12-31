// 15. NEW src/pages/ai/SlideStudio.jsx
/**
 * Jamii Slides: make a presentation on the phone, kept on this device. Themes, layouts, text boxes, pictures from your
 * phone (no links), shapes, drag to move, size and colour, speaker notes, slide order, transitions, full-screen
 * presenting with swipe or arrow keys, and save as PowerPoint (.pptx) or PDF. Quick AI can write the outline.
 */
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { download, openAI, shrink } from './lib.jsx';

const KEY = 'tt_slides_v1';
const THEMES = {
  Clean: { bg: '#FFFFFF', fg: '#111827', accent: '#2563EB', font: 'Poppins, sans-serif' },
  Night: { bg: '#0F172A', fg: '#F8FAFC', accent: '#F59E0B', font: 'Poppins, sans-serif' },
  Savanna: { bg: '#FFF7ED', fg: '#431407', accent: '#EA580C', font: 'Georgia, serif' },
  Forest: { bg: '#052E16', fg: '#ECFDF5', accent: '#4ADE80', font: 'Poppins, sans-serif' },
  Jamii: { bg: '#FFF1E6', fg: '#1F2937', accent: '#F97316', font: 'Poppins, sans-serif' },
};
const id = () => Math.random().toString(36).slice(2, 9);
const LAYOUTS = {
  Title: () => [{ id: id(), t: 'text', x: 8, y: 32, w: 84, h: 18, text: 'Your title', size: 9, b: true, al: 'center' }, { id: id(), t: 'text', x: 15, y: 54, w: 70, h: 10, text: 'A short line under it', size: 4.5, al: 'center', muted: true }],
  'Title + points': () => [{ id: id(), t: 'text', x: 6, y: 6, w: 88, h: 14, text: 'Heading', size: 7, b: true }, { id: id(), t: 'text', x: 6, y: 24, w: 88, h: 66, text: '• First point\n• Second point\n• Third point', size: 4.5 }],
  'Picture + text': () => [{ id: id(), t: 'text', x: 6, y: 8, w: 42, h: 14, text: 'Heading', size: 6.5, b: true }, { id: id(), t: 'text', x: 6, y: 26, w: 42, h: 60, text: 'Say what the picture shows.', size: 4.2 }, { id: id(), t: 'box', x: 54, y: 10, w: 40, h: 80, fill: 'accent', r: 4 }],
  Quote: () => [{ id: id(), t: 'text', x: 10, y: 28, w: 80, h: 30, text: '“A great quote goes here.”', size: 7, i: true, al: 'center' }, { id: id(), t: 'text', x: 10, y: 62, w: 80, h: 8, text: '— Name', size: 4, al: 'center', muted: true }],
  Blank: () => [],
};
const newSlide = (layout = 'Title + points') => ({ id: id(), els: LAYOUTS[layout](), notes: '', fx: 'fade' });
const load = () => { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d?.slides?.length) return d; } catch { /* new */ } return { title: 'My presentation', theme: 'Clean', slides: [newSlide('Title'), newSlide()] }; };

/** One slide drawn at any width (sizes are % of the slide, text size is % of its width). */
function SlideView({ s, theme, sel, onPick, onMove, w, still }) {
  const T = THEMES[theme] || THEMES.Clean, box = useRef(null), drag = useRef(null);
  const down = (e, el) => { if (still) return; e.stopPropagation(); onPick?.(el.id); const r = box.current.getBoundingClientRect(); drag.current = { el, x: e.clientX, y: e.clientY, W: r.width, H: r.height, resize: e.target.dataset.handle }; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { const d = drag.current; if (!d) return; const dx = ((e.clientX - d.x) / d.W) * 100, dy = ((e.clientY - d.y) / d.H) * 100;
    onMove?.(d.el.id, d.resize ? { w: Math.max(5, d.el.w + dx), h: Math.max(4, d.el.h + dy) } : { x: Math.round((d.el.x + dx) * 2) / 2, y: Math.round((d.el.y + dy) * 2) / 2 }, true); };
  const up = () => { if (drag.current) onMove?.(null); drag.current = null; };
  return (
    <div ref={box} className="sl-slide" style={{ width: w, background: s.bg || T.bg, color: T.fg, fontFamily: T.font, backgroundImage: s.img ? `url(${s.img})` : undefined }} onPointerDown={() => onPick?.(null)} onPointerMove={move} onPointerUp={up}>
      {s.els.map((el) => (
        <div key={el.id} className={`sl-el ${sel === el.id ? 'sel' : ''}`} onPointerDown={(e) => down(e, el)}
          style={{ left: `${el.x}%`, top: `${el.y}%`, width: `${el.w}%`, height: `${el.h}%`, fontSize: `calc(${w} * ${(el.size || 4) / 100})`, fontWeight: el.b ? 700 : 400, fontStyle: el.i ? 'italic' : 'normal', textAlign: el.al || 'left', color: el.color || (el.muted ? `${T.fg}AA` : T.fg),
            background: el.t === 'box' ? (el.fill === 'accent' ? T.accent : el.fill) : undefined, borderRadius: el.t === 'box' ? `${el.r || 0}%` : undefined, opacity: el.op ?? 1 }}>
          {el.t === 'text' && <span className="sl-text">{el.text}</span>}
          {el.t === 'img' && <img src={el.src} alt="" draggable={false} style={{ objectFit: el.fit || 'cover', borderRadius: `${el.r || 0}%` }} />}
          {sel === el.id && !still && <span className="sl-handle" data-handle="1" aria-hidden="true" />}
        </div>))}
    </div>
  );
}

export default function SlideStudio() {
  const [deck, setDeck] = useState(load), [at, setAt] = useState(0), [sel, setSel] = useState(null), [show, setShow] = useState(false), [note, setNote] = useState(''), [w, setW] = useState('100%');
  const hist = useRef([]), pic = useRef(null), bgPic = useRef(null), wrap = useRef(null);
  const s = deck.slides[at] || deck.slides[0], el = s.els.find((x) => x.id === sel);
  useEffect(() => { const t = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(deck)); } catch { setNote('This phone is full: save as PowerPoint to keep it'); } }, 400); return () => clearTimeout(t); }, [deck]);
  useEffect(() => { const fit = () => setW(`${Math.min(720, (wrap.current?.clientWidth || 360))}px`); fit(); addEventListener('resize', fit); return () => removeEventListener('resize', fit); }, []);
  const change = (fn, quiet) => setDeck((d) => { if (!quiet) { hist.current.push(d); if (hist.current.length > 50) hist.current.shift(); } const n = structuredClone(d); fn(n, n.slides[at]); return n; });
  const setEl = (p, quiet) => change((_, sl) => { const e = sl.els.find((x) => x.id === sel); if (e) Object.assign(e, p); }, quiet);
  const moving = useRef(false);
  const onMove = (eid, p) => { if (!eid) { moving.current = false; return; } if (!moving.current) { hist.current.push(deck); moving.current = true; } setDeck((d) => { const n = structuredClone(d), e = n.slides[at].els.find((x) => x.id === eid); if (e) Object.assign(e, p); return n; }); };
  const add = (e) => { change((_, sl) => sl.els.push(e)); setSel(e.id); };
  const addPic = async (f, bg) => { if (!f) return; const src = await shrink(f, 1600, 0.85); if (bg) change((_, sl) => { sl.img = src; }); else add({ id: id(), t: 'img', x: 20, y: 20, w: 60, h: 55, src }); };
  const moveSlide = (d) => { const j = at + d; if (j < 0 || j >= deck.slides.length) return; change((n) => { const [x] = n.slides.splice(at, 1); n.slides.splice(j, 0, x); }); setAt(j); };

  // ---------- files ----------
  const T = THEMES[deck.theme] || THEMES.Clean;
  const savePptx = async () => {
    setNote('Making the PowerPoint…'); const { default: PptxGenJS } = await import('pptxgenjs'), p = new PptxGenJS(); p.layout = 'LAYOUT_WIDE'; const W = 13.33, H = 7.5, hex = (c) => (c || '').replace('#', '');
    for (const sl of deck.slides) { const x = p.addSlide(); x.background = sl.img ? { data: sl.img } : { color: hex(sl.bg || T.bg) }; if (sl.notes) x.addNotes(sl.notes);
      for (const e of sl.els) { const pos = { x: (e.x / 100) * W, y: (e.y / 100) * H, w: (e.w / 100) * W, h: (e.h / 100) * H };
        if (e.t === 'text') x.addText(e.text, { ...pos, fontSize: Math.round((e.size || 4) * 0.01 * 960 * 0.75), bold: !!e.b, italic: !!e.i, align: e.al || 'left', color: hex(e.color || T.fg), fontFace: T.font.split(',')[0], valign: 'top' });
        if (e.t === 'box') x.addShape(p.ShapeType.roundRect, { ...pos, fill: { color: hex(e.fill === 'accent' ? T.accent : e.fill) }, rectRadius: (e.r || 0) / 50 });
        if (e.t === 'img') x.addImage({ data: e.src, ...pos, sizing: { type: 'cover', w: pos.w, h: pos.h } }); } }
    const blob = await p.write({ outputType: 'blob' }); await download(blob, `${deck.title || 'Slides'}.pptx`); setNote('Saved to this device');
  };
  const savePdf = async () => {
    setNote('Making the PDF…'); const { jsPDF } = await import('jspdf'), doc = new jsPDF({ orientation: 'landscape', unit: 'px', format: [960, 540] });
    for (const [i, sl] of deck.slides.entries()) { if (i) doc.addPage([960, 540], 'landscape'); const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.fillStyle = sl.bg || T.bg; g.fillRect(0, 0, 1920, 1080);
      const img = (src) => new Promise((ok) => { const m = new Image(); m.onload = () => ok(m); m.onerror = () => ok(null); m.src = src; });
      if (sl.img) { const m = await img(sl.img); if (m) g.drawImage(m, 0, 0, 1920, 1080); }
      for (const e of sl.els) { const X = (e.x / 100) * 1920, Y = (e.y / 100) * 1080, Wd = (e.w / 100) * 1920, Ht = (e.h / 100) * 1080;
        if (e.t === 'box') { g.fillStyle = e.fill === 'accent' ? T.accent : e.fill; g.beginPath(); if (g.roundRect) g.roundRect(X, Y, Wd, Ht, (e.r || 0) * 4); else g.rect(X, Y, Wd, Ht); g.fill(); }
        if (e.t === 'img') { const m = await img(e.src); if (m) { const s2 = Math.max(Wd / m.width, Ht / m.height); g.save(); g.beginPath(); g.rect(X, Y, Wd, Ht); g.clip(); g.drawImage(m, X + (Wd - m.width * s2) / 2, Y + (Ht - m.height * s2) / 2, m.width * s2, m.height * s2); g.restore(); } }
        if (e.t === 'text') { const px = (e.size || 4) * 19.2; g.fillStyle = e.color || (e.muted ? `${T.fg}AA` : T.fg); g.font = `${e.i ? 'italic ' : ''}${e.b ? 700 : 400} ${px}px ${T.font}`; g.textBaseline = 'top'; g.textAlign = e.al || 'left';
          const tx = e.al === 'center' ? X + Wd / 2 : e.al === 'right' ? X + Wd : X; let y = Y;
          for (const para of e.text.split('\n')) { let line = ''; for (const word of para.split(' ')) { const test = line ? `${line} ${word}` : word; if (g.measureText(test).width > Wd && line) { g.fillText(line, tx, y); y += px * 1.25; line = word; } else line = test; } g.fillText(line, tx, y); y += px * 1.25; } } }
      doc.addImage(c.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 960, 540); }
    await download(doc.output('blob'), `${deck.title || 'Slides'}.pdf`); setNote('Saved to this device');
  };
  const aiOutline = () => openAI(`Write a presentation outline for "${deck.title}". Give 8 slides. For each slide: a short heading and 3 short bullet points, then one line of speaker notes.`);

  if (show) return <Present deck={deck} start={at} onClose={(i) => { setShow(false); setAt(i); }} />;
  return (
    <div className="sl">
      <div className="ss-top">
        <input className="ss-title" value={deck.title} onChange={(e) => setDeck((d) => ({ ...d, title: e.target.value }))} aria-label="Presentation name" />
        <button type="button" className="icon-btn" onClick={() => { const d = hist.current.pop(); if (d) setDeck(d); }} aria-label="Undo"><Icon name="back" size={18} /></button>
        <button type="button" className="btn btn-primary btn-small" onClick={() => setShow(true)}><Icon name="play" size={15} /> Present</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={savePptx}>PowerPoint</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={savePdf}>PDF</button>
      </div>
      <div className="ss-tools" role="toolbar" aria-label="Add">
        <button type="button" onClick={() => add({ id: id(), t: 'text', x: 10, y: 40, w: 80, h: 14, text: 'New text', size: 5 })}><Icon name="edit" size={15} /> Text</button>
        <button type="button" onClick={() => pic.current?.click()}><Icon name="image" size={15} /> Picture</button>
        <button type="button" onClick={() => add({ id: id(), t: 'box', x: 30, y: 30, w: 40, h: 30, fill: 'accent', r: 6 })}>▭ Shape</button>
        <button type="button" onClick={() => bgPic.current?.click()}>Background</button>
        <select value={deck.theme} onChange={(e) => change((d) => { d.theme = e.target.value; d.slides.forEach((x) => { delete x.bg; }); })} aria-label="Theme">{Object.keys(THEMES).map((k) => <option key={k}>{k}</option>)}</select>
        <select value={s.fx || 'fade'} onChange={(e) => change((_, sl) => { sl.fx = e.target.value; })} aria-label="Transition">{['none', 'fade', 'slide', 'zoom'].map((k) => <option key={k} value={k}>{k === 'none' ? 'No transition' : `${k[0].toUpperCase()}${k.slice(1)} in`}</option>)}</select>
        <button type="button" onClick={aiOutline}><Icon name="sparkle" size={15} /> Outline with AI</button>
        <input ref={pic} type="file" accept="image/*" hidden onChange={(e) => { addPic(e.target.files?.[0]); e.target.value = ''; }} />
        <input ref={bgPic} type="file" accept="image/*" hidden onChange={(e) => { addPic(e.target.files?.[0], true); e.target.value = ''; }} />
      </div>
      {el && <div className="ss-tools sl-props" role="toolbar" aria-label="Selected item">
        {el.t === 'text' && <>
          <button type="button" className={el.b ? 'on' : ''} onClick={() => setEl({ b: !el.b })} aria-label="Bold"><b>B</b></button>
          <button type="button" className={el.i ? 'on' : ''} onClick={() => setEl({ i: !el.i })} aria-label="Italic"><i>I</i></button>
          {['left', 'center', 'right'].map((al) => <button key={al} type="button" className={el.al === al ? 'on' : ''} onClick={() => setEl({ al })} aria-label={`Align ${al}`}>{al[0].toUpperCase()}</button>)}
          <label className="small">Size <input type="range" min="2" max="14" step="0.25" value={el.size || 4} onChange={(e) => setEl({ size: Number(e.target.value) }, true)} /></label>
        </>}
        <label className="ss-swatch" title="Colour"><span style={{ background: el.t === 'box' ? (el.fill === 'accent' ? T.accent : el.fill) : el.color || T.fg }} /><input type="color" onChange={(e) => setEl(el.t === 'box' ? { fill: e.target.value } : { color: e.target.value })} aria-label="Colour" /></label>
        {el.t !== 'text' && <label className="small">Round <input type="range" min="0" max="50" value={el.r || 0} onChange={(e) => setEl({ r: Number(e.target.value) }, true)} /></label>}
        <label className="small">See-through <input type="range" min="0.1" max="1" step="0.05" value={el.op ?? 1} onChange={(e) => setEl({ op: Number(e.target.value) }, true)} /></label>
        <button type="button" onClick={() => change((_, sl) => { const i = sl.els.findIndex((x) => x.id === sel); const [x] = sl.els.splice(i, 1); sl.els.push(x); })}>To front</button>
        <button type="button" onClick={() => change((_, sl) => { const c = structuredClone(el); c.id = id(); c.x += 3; c.y += 3; sl.els.push(c); })}>Copy</button>
        <button type="button" onClick={() => { change((_, sl) => { sl.els = sl.els.filter((x) => x.id !== sel); }); setSel(null); }} aria-label="Delete"><Icon name="trash" size={15} /></button>
      </div>}
      {el?.t === 'text' && <textarea className="sl-edit" rows={3} value={el.text} onChange={(e) => setEl({ text: e.target.value }, true)} aria-label="Text on the slide" />}
      <div ref={wrap} className="sl-stage"><SlideView s={s} theme={deck.theme} sel={sel} onPick={setSel} onMove={onMove} w={w} /></div>
      <textarea className="sl-notes" rows={2} placeholder="Speaker notes (only you see these when presenting)" value={s.notes} onChange={(e) => change((_, sl) => { sl.notes = e.target.value; }, true)} aria-label="Speaker notes" />
      <div className="sl-strip" aria-label="Slides">
        {deck.slides.map((x, i) => <button key={x.id} type="button" className={i === at ? 'on' : ''} onClick={() => { setAt(i); setSel(null); }} aria-label={`Slide ${i + 1}`}><SlideView s={x} theme={deck.theme} w="112px" still /><span>{i + 1}</span></button>)}
        <details className="sl-new"><summary aria-label="Add a slide">+</summary><div>{Object.keys(LAYOUTS).map((k) => <button key={k} type="button" onClick={(e) => { change((d) => d.slides.splice(at + 1, 0, newSlide(k))); setAt(at + 1); e.currentTarget.closest('details').open = false; }}>{k}</button>)}</div></details>
      </div>
      <div className="row gap wrap">
        <button type="button" className="btn btn-ghost btn-small" onClick={() => moveSlide(-1)} disabled={!at}>◀ Move</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => moveSlide(1)} disabled={at === deck.slides.length - 1}>Move ▶</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => { change((d) => d.slides.splice(at + 1, 0, { ...structuredClone(s), id: id() })); setAt(at + 1); }}>Duplicate</button>
        {deck.slides.length > 1 && <button type="button" className="btn btn-ghost btn-small" onClick={() => { change((d) => d.slides.splice(at, 1)); setAt(Math.max(0, at - 1)); }}>Delete slide</button>}
        <button type="button" className="btn btn-ghost btn-small" onClick={() => { if (confirm('Start a new presentation? Save this one first if you need it.')) { setDeck({ title: 'My presentation', theme: 'Clean', slides: [newSlide('Title')] }); setAt(0); } }}>New</button>
      </div>
      {note && <p className="small muted">{note}</p>}
    </div>
  );
}

/** Full screen: swipe, tap the sides, or use arrow keys. Notes and a timer show on the presenter's own phone. */
function Present({ deck, start, onClose }) {
  const [i, setI] = useState(start), [notes, setNotes] = useState(false), [t0] = useState(Date.now()), [, tick] = useState(0), box = useRef(null), sx = useRef(null);
  const go = (d) => setI((x) => Math.max(0, Math.min(deck.slides.length - 1, x + d)));
  useEffect(() => {
    box.current?.requestFullscreen?.().catch(() => {});
    const k = (e) => { if (['ArrowRight', 'PageDown', ' '].includes(e.key)) go(1); if (['ArrowLeft', 'PageUp'].includes(e.key)) go(-1); if (e.key === 'Escape') end(); };
    const t = setInterval(() => tick((n) => n + 1), 1000); addEventListener('keydown', k); return () => { removeEventListener('keydown', k); clearInterval(t); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const end = () => { if (document.fullscreenElement) document.exitFullscreen?.(); onClose(i); };
  const s = deck.slides[i], secs = Math.floor((Date.now() - t0) / 1000);
  return (
    <div ref={box} className="sl-present" onPointerDown={(e) => { sx.current = e.clientX; }} onPointerUp={(e) => { const dx = e.clientX - (sx.current ?? e.clientX); if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); else go(e.clientX > innerWidth / 2 ? 1 : -1); }}>
      <div key={i} className={`sl-fx-${s.fx || 'fade'}`}><SlideView s={s} theme={deck.theme} w="min(100vw, 177.7vh)" still /></div>
      <div className="sl-pbar" onPointerDown={(e) => e.stopPropagation()} onPointerUp={(e) => e.stopPropagation()}>
        <button type="button" onClick={end} aria-label="Stop presenting"><Icon name="close" size={18} /></button>
        <span>{i + 1} / {deck.slides.length} · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}</span>
        {s.notes && <button type="button" onClick={() => setNotes((x) => !x)}>Notes</button>}
      </div>
      {notes && s.notes && <div className="sl-pnotes">{s.notes}</div>}
    </div>
  );
}