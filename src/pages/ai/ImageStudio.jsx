/**
 * Photo & design editor (like a small Photoshop / Canva / Illustrator, on the phone):
 *   start      create with AI · open photos · blank canvas in ready sizes (post, story, flyer, poster, card…) · templates · saved projects
 *   layers     photos, text, shapes, stickers and drawing — move, resize, rotate, order, opacity, blend, hide, lock, duplicate
 *   photo      light & colour (exposure, contrast, warmth, tint, sharpen, grain, vignette…), 12 looks, crop to a ratio,
 *              rotate, flip, remove background (tap a colour, or automatic), fit / fill
 *   text       fonts, weight, colour, outline, shadow, label background, alignment, letter spacing
 *   AI         "Ask AI" does it for you · "Help" explains how · create a picture · describe / caption · re-make
 *   finish     PNG (see-through), JPEG or WebP at 1× or 2×, save to the phone, keep, post, send in Jamii Chat, save the project
 * Everything is drawn on the device; only the AI buttons use the internet.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { ShareBar } from './Studio.jsx';
import { askHelp, dropProject, listKept, listProjects, loadProject, saveProject, shrink } from './lib.jsx';
import { ADJUST0, CANVAS, COLORS, FONTS, PRESET_NAMES, RATIOS, SLIDERS, STICKERS, filterOf, finish, loadImage, sharpen, uid, withPreset } from './effects.js';

const MAXPX = 2400;
const TEMPLATES = {
  sale: { name: 'Sale poster', canvas: 'instagram_portrait', bg: '#E50914', layers: [
    { type: 'text', text: 'BIG SALE', yR: 0.22, sizeR: 0.16, color: '#FFFFFF', font: 'Arial Black', weight: 900, shadow: true },
    { type: 'shape', shape: 'badge', xR: 0.5, yR: 0.52, wR: 0.5, hR: 0.5, fill: '#FACC15', stroke: '#FFFFFF' },
    { type: 'text', text: '50%\nOFF', yR: 0.52, sizeR: 0.12, color: '#15213B', font: 'Arial Black', weight: 900 },
    { type: 'text', text: 'This weekend only · Pay with Jamii', yR: 0.86, sizeR: 0.04, color: '#FFFFFF', font: 'Poppins', weight: 700 }] },
  event: { name: 'Event flyer', canvas: 'a4_flyer', bg: '#15213B', layers: [
    { type: 'shape', shape: 'rect', xR: 0.5, yR: 0.08, wR: 1, hR: 0.16, fill: '#7C3AED' },
    { type: 'text', text: 'LIVE IN NAIROBI', yR: 0.08, sizeR: 0.07, color: '#FFFFFF', font: 'Impact', weight: 400 },
    { type: 'text', text: 'Saturday 7 PM', yR: 0.62, sizeR: 0.06, color: '#FACC15', font: 'Poppins', weight: 800 },
    { type: 'text', text: 'Tickets on Jamii Events', yR: 0.72, sizeR: 0.04, color: '#FFFFFF', font: 'Poppins', weight: 600 }] },
  card: { name: 'Business card', canvas: 'business_card', bg: '#FFFFFF', layers: [
    { type: 'shape', shape: 'rect', xR: 0.12, yR: 0.5, wR: 0.24, hR: 1, fill: '#F26A12' },
    { type: 'text', text: 'Your Name', xR: 0.62, yR: 0.36, sizeR: 0.08, color: '#15213B', font: 'Poppins', weight: 800 },
    { type: 'text', text: 'Job title · Business', xR: 0.62, yR: 0.52, sizeR: 0.045, color: '#5B6478', font: 'Poppins', weight: 500 },
    { type: 'text', text: '0712 345 678 · you@mail.com', xR: 0.62, yR: 0.7, sizeR: 0.04, color: '#15213B', font: 'Poppins', weight: 600 }] },
  quote: { name: 'Quote', canvas: 'instagram_post', bg: '#0EA371', layers: [
    { type: 'text', text: '“', yR: 0.25, sizeR: 0.3, color: '#FFFFFF', font: 'Georgia', weight: 700 },
    { type: 'text', text: 'Write your words here', yR: 0.5, sizeR: 0.07, color: '#FFFFFF', font: 'Georgia', weight: 700 },
    { type: 'text', text: '— Name', yR: 0.72, sizeR: 0.045, color: '#E7FFF3', font: 'Poppins', weight: 600 }] },
  thumb: { name: 'YouTube thumbnail', canvas: 'youtube_thumbnail', bg: '#111827', layers: [
    { type: 'text', text: 'WATCH THIS', xR: 0.33, yR: 0.4, sizeR: 0.11, color: '#FACC15', font: 'Impact', weight: 400, stroke: '#000000' },
    { type: 'text', text: 'before you buy', xR: 0.33, yR: 0.62, sizeR: 0.06, color: '#FFFFFF', font: 'Poppins', weight: 800, stroke: '#000000' }] },
};

// ---------------- drawing ----------------
const fontOf = (l) => `${l.italic ? 'italic ' : ''}${l.weight || 700} ${l.size}px "${l.font || 'Poppins'}", sans-serif`;
function textBox(ctx, l) {
  ctx.font = fontOf(l);
  const lines = String(l.text || ' ').split('\n'), lh = l.size * (l.lineH || 1.15);
  const w = Math.max(...lines.map((t) => ctx.measureText(t).width + (l.letter || 0) * t.length)) + (l.bg ? l.size * 0.6 : 0);
  return { w: Math.max(10, w), h: lines.length * lh + (l.bg ? l.size * 0.4 : 0), lines, lh };
}
function shapePath(ctx, l) {
  const { w, h } = l, r = Math.min(w, h) * (l.radius ?? 0);
  ctx.beginPath();
  if (l.shape === 'circle') ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (l.shape === 'line' || l.shape === 'arrow') { ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); if (l.shape === 'arrow') { const a = Math.min(h, w * 0.25); ctx.moveTo(w / 2 - a, -a / 1.6); ctx.lineTo(w / 2, 0); ctx.lineTo(w / 2 - a, a / 1.6); } }
  else if (l.shape === 'star' || l.shape === 'badge') {
    const n = l.shape === 'star' ? 5 : 16, inner = l.shape === 'star' ? 0.45 : 0.82;
    for (let i = 0; i < n * 2; i++) { const a = (Math.PI * i) / n - Math.PI / 2, rr = i % 2 ? inner : 1; ctx.lineTo(Math.cos(a) * (w / 2) * rr, Math.sin(a) * (h / 2) * rr); }
    ctx.closePath();
  } else if (r > 0) ctx.roundRect(-w / 2, -h / 2, w, h, r); else ctx.rect(-w / 2, -h / 2, w, h);
}
/** The bounding size of any layer (in picture pixels). */
function sizeOf(ctx, l) {
  if (l.type === 'text') { const b = textBox(ctx, l); return { w: b.w, h: b.h }; }
  if (l.type === 'sticker') return { w: l.size * 1.2, h: l.size * 1.2 };
  if (l.type === 'draw') return { w: 0, h: 0 };
  return { w: l.w, h: l.h };
}

/** A photo layer with its look applied, cached until something changes. */
const looks = new Map();
function lookOf(img, l) {
  const key = `${l.id}|${l.src.length}|${l.src.slice(-40)}|${JSON.stringify(l.adjust || {})}`;
  if (looks.has(key)) return looks.get(key);
  const k = Math.min(1, MAXPX / Math.max(img.width, img.height)), W = Math.round(img.width * k), H = Math.round(img.height * k);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.filter = filterOf(l.adjust); x.drawImage(img, 0, 0, W, H); x.filter = 'none';
  finish(x, l.adjust, 0, 0, W, H);
  sharpen(c, (l.adjust || {}).sharpen || 0);
  if (looks.size > 30) looks.delete(looks.keys().next().value);
  looks.set(key, c);
  return c;
}

function drawLayer(ctx, l, imgs) {
  if (l.hidden) return;
  ctx.save();
  ctx.globalAlpha = l.opacity ?? 1;
  ctx.globalCompositeOperation = l.blend || 'source-over';
  if (l.type === 'draw') {
    for (const p of l.paths || []) {
      ctx.save(); ctx.globalCompositeOperation = p.erase ? 'destination-out' : (l.blend || 'source-over');
      ctx.strokeStyle = p.color; ctx.lineWidth = p.width; ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath(); p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (p.pts.length === 1) ctx.lineTo(p.pts[0][0] + 0.1, p.pts[0][1]); ctx.stroke(); ctx.restore();
    }
    ctx.restore(); return;
  }
  ctx.translate(l.x, l.y); ctx.rotate(((l.rot || 0) * Math.PI) / 180); ctx.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
  if (l.type === 'image') {
    const img = imgs.get(l.src);
    if (img) ctx.drawImage(lookOf(img, l), -l.w / 2, -l.h / 2, l.w, l.h);
  } else if (l.type === 'shape') {
    shapePath(ctx, l);
    if (l.shadow) { ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = Math.min(l.w, l.h) * 0.08; ctx.shadowOffsetY = Math.min(l.w, l.h) * 0.03; }
    if (l.fill && l.shape !== 'line' && l.shape !== 'arrow') { ctx.fillStyle = l.fill; ctx.fill(); }
    ctx.shadowColor = 'transparent';
    if (l.stroke || l.shape === 'line' || l.shape === 'arrow') { ctx.strokeStyle = l.stroke || l.fill || '#000'; ctx.lineWidth = l.strokeW || Math.max(3, Math.min(l.w, l.h) * 0.04); ctx.lineCap = 'round'; ctx.stroke(); }
  } else if (l.type === 'sticker') {
    ctx.font = `${l.size}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(l.emoji, 0, 0);
  } else if (l.type === 'text') {
    const b = textBox(ctx, l);
    if (l.bg) { ctx.fillStyle = l.bg; ctx.beginPath(); ctx.roundRect(-b.w / 2, -b.h / 2, b.w, b.h, l.size * 0.25); ctx.fill(); }
    ctx.font = fontOf(l); ctx.textBaseline = 'middle'; ctx.textAlign = l.align || 'center';
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${l.letter || 0}px`;
    const ax = l.align === 'left' ? -b.w / 2 + (l.bg ? l.size * 0.3 : 0) : l.align === 'right' ? b.w / 2 - (l.bg ? l.size * 0.3 : 0) : 0;
    b.lines.forEach((t, i) => {
      const y = -b.h / 2 + (l.bg ? l.size * 0.2 : 0) + b.lh * (i + 0.5);
      if (l.shadow) { ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = l.size * 0.18; ctx.shadowOffsetY = l.size * 0.05; }
      if (l.stroke) { ctx.lineWidth = Math.max(2, l.size * 0.09); ctx.strokeStyle = l.stroke; ctx.lineJoin = 'round'; ctx.strokeText(t, ax, y); }
      ctx.fillStyle = l.color || '#fff'; ctx.fillText(t, ax, y); ctx.shadowColor = 'transparent';
    });
  }
  ctx.restore();
}

export function renderDoc(canvas, doc, imgs, scale = 1, sel = null) {
  canvas.width = Math.max(1, Math.round(doc.w * scale)); canvas.height = Math.max(1, Math.round(doc.h * scale));
  const ctx = canvas.getContext('2d');
  ctx.save(); ctx.scale(scale, scale);
  if (doc.bg) { ctx.fillStyle = doc.bg; ctx.fillRect(0, 0, doc.w, doc.h); }
  for (const l of doc.layers) drawLayer(ctx, l, imgs);
  ctx.restore();
  if (sel) {
    const l = doc.layers.find((x) => x.id === sel);
    if (l && l.type !== 'draw') {
      const { w, h } = sizeOf(ctx, l);
      ctx.save(); ctx.scale(scale, scale); ctx.translate(l.x, l.y); ctx.rotate(((l.rot || 0) * Math.PI) / 180);
      const px = 1 / scale; ctx.lineWidth = 2 * px; ctx.setLineDash([6 * px, 4 * px]); ctx.strokeStyle = '#2563EB'; ctx.strokeRect(-w / 2, -h / 2, w, h); ctx.setLineDash([]);
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2563EB';
      const dot = (x, y) => { ctx.beginPath(); ctx.arc(x, y, 9 * px, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); };
      dot(w / 2, h / 2); ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(0, -h / 2 - 28 * px); ctx.stroke(); dot(0, -h / 2 - 28 * px);
      ctx.restore();
    }
  }
}

// ---------------- background removal on the device ----------------
async function cutColour(src, points, tol) {
  const img = await loadImage(src), k = Math.min(1, MAXPX / Math.max(img.width, img.height));
  const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, W = c.width, H = c.height, seen = new Uint8Array(W * H), t2 = tol * tol * 3;
  for (const [px, py] of points) {
    const sx = Math.max(0, Math.min(W - 1, Math.round(px * W))), sy = Math.max(0, Math.min(H - 1, Math.round(py * H))), si = (sy * W + sx) * 4;
    const r0 = p[si], g0 = p[si + 1], b0 = p[si + 2], stack = [sy * W + sx];
    while (stack.length) {
      const n = stack.pop(); if (seen[n]) continue; seen[n] = 1;
      const i = n * 4, dr = p[i] - r0, dg = p[i + 1] - g0, db = p[i + 2] - b0, dist = dr * dr + dg * dg + db * db;
      if (dist > t2 || p[i + 3] === 0) continue;
      p[i + 3] = dist > t2 * 0.6 ? Math.round(p[i + 3] * ((dist - t2 * 0.6) / (t2 * 0.4))) : 0;   // soft edge
      const xx = n % W, yy = (n - xx) / W;
      if (xx > 0) stack.push(n - 1); if (xx < W - 1) stack.push(n + 1); if (yy > 0) stack.push(n - W); if (yy < H - 1) stack.push(n + W);
    }
  }
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
}
const EDGES = [[0, 0], [0.5, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [0.5, 1], [1, 1], [0.25, 0], [0.75, 0], [0.25, 1], [0.75, 1]];

// ---------------- the editor ----------------
const TOOLS = [['adjust', 'sparkle', 'Adjust'], ['looks', 'image', 'Looks'], ['crop', 'grid', 'Crop'], ['text', 'edit', 'Text'], ['shapes', 'layers', 'Shapes'], ['stickers', 'smile', 'Stickers'], ['draw', 'edit', 'Draw'], ['cutout', 'flip', 'Remove BG'], ['layers', 'layers', 'Layers'], ['ai', 'sparkle', 'AI']];
const BUTTONS = 'Adjust (exposure, contrast, warmth, tint, sharpen, grain, vignette), Looks (filters), Crop (ratios, rotate, flip, fit/fill, canvas size), Text, Shapes, Stickers, Draw (brush, eraser), Remove BG (tap a colour or automatic), Layers (order, opacity, blend, hide, lock, duplicate, delete), AI (Ask AI, describe, caption, create, re-make), Undo/Redo, Export (PNG/JPEG/WebP, 1×/2×), Save project';

export default function ImageStudio() {
  const [sp] = useSearchParams();
  const [doc, setDoc] = useState(null), [sel, setSel] = useState(null), [tool, setTool] = useState('adjust'), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [say, setSay] = useState('');
  const [out, setOut] = useState(null), [projId, setProjId] = useState(null), [, force] = useState(0);
  const past = useRef([]), future = useRef([]), imgs = useRef(new Map()), cv = useRef(null), wrap = useRef(null), drag = useRef(null), brush = useRef({ color: '#E50914', width: 18, erase: false });
  const layer = doc?.layers.find((l) => l.id === sel) || null;
  const photo = layer?.type === 'image' ? layer : doc?.layers.find((l) => l.type === 'image') || null;

  // ---- history ----
  const commit = useCallback((next, keep = true) => { setDoc((cur) => { if (keep && cur) { past.current.push(cur); if (past.current.length > 60) past.current.shift(); future.current = []; } return typeof next === 'function' ? next(cur) : next; }); setOut(null); }, []);
  const undo = () => { if (!past.current.length) return; future.current.push(doc); setDoc(past.current.pop()); setOut(null); };
  const redo = () => { if (!future.current.length) return; past.current.push(doc); setDoc(future.current.pop()); setOut(null); };
  const patch = (id, ch, keep = true) => commit((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? { ...l, ...(typeof ch === 'function' ? ch(l) : ch) } : l)) }), keep);

  const need = useCallback(async (src) => { if (!imgs.current.has(src)) { imgs.current.set(src, await loadImage(src)); force((n) => n + 1); } return imgs.current.get(src); }, []);
  useEffect(() => { if (doc) doc.layers.filter((l) => l.type === 'image' && !imgs.current.has(l.src)).forEach((l) => need(l.src).catch(() => {})); }, [doc, need]);

  // ---- draw on screen ----
  const [boxW, setBoxW] = useState(360);
  useEffect(() => { const el = wrap.current; if (!el) return undefined; const ro = new ResizeObserver(() => setBoxW(el.clientWidth || 360)); ro.observe(el); return () => ro.disconnect(); }, [!!doc]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = doc ? Math.min((Math.min(900, boxW) - 16) / doc.w, Math.min(window.innerHeight * 0.58, 900) / doc.h) : 1;
  useEffect(() => { if (doc && cv.current) renderDoc(cv.current, doc, imgs.current, view * (window.devicePixelRatio > 1 ? 2 : 1), tool === 'draw' ? null : sel); });

  // ---- starting points ----
  const fromImage = async (src, name = 'Photo') => {
    const img = await need(src), k = Math.min(1, MAXPX / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k), id = uid();
    past.current = []; future.current = []; setProjId(null);
    setDoc({ w, h, bg: null, name, layers: [{ id, type: 'image', src, x: w / 2, y: h / 2, w, h, rot: 0, adjust: { ...ADJUST0 }, opacity: 1 }] }); setSel(id); setTool('adjust'); setOut(null);
  };
  const blank = (key, bg = '#FFFFFF') => { const [name, w, h] = CANVAS[key]; past.current = []; future.current = []; setProjId(null); setDoc({ w, h, bg, name, layers: [] }); setSel(null); setTool('text'); setOut(null); };
  const template = (key) => {
    const t = TEMPLATES[key], [, w, h] = CANVAS[t.canvas];
    const layers = t.layers.map((l) => {
      const base = { id: uid(), rot: 0, opacity: 1, x: (l.xR ?? 0.5) * w, y: l.yR * h };
      if (l.type === 'text') return { ...base, type: 'text', text: l.text, size: Math.round(l.sizeR * w), color: l.color, font: l.font, weight: l.weight, shadow: !!l.shadow, stroke: l.stroke || '', align: 'center' };
      return { ...base, type: 'shape', shape: l.shape, w: l.wR * w, h: l.hR * (l.shape === 'badge' ? w : h), fill: l.fill, stroke: l.stroke || '' };
    });
    past.current = []; future.current = []; setProjId(null); setDoc({ w, h, bg: t.bg, name: t.name, layers }); setSel(null); setTool('text'); setOut(null);
  };
  useEffect(() => { const k = sp.get('kept'); if (k) listKept().then((l) => { const x = l.find((y) => String(y.id) === k); if (x) fromImage(URL.createObjectURL(x.blob), x.name); }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- adding things ----
  const add = (l) => { const id = uid(); commit((d) => ({ ...d, layers: [...d.layers, { id, rot: 0, opacity: 1, x: d.w / 2, y: d.h / 2, ...l }] })); setSel(id); return id; };
  const addText = (text = 'Your text') => add({ type: 'text', text, size: Math.round(doc.w * 0.08), color: '#FFFFFF', font: 'Poppins', weight: 800, shadow: true, align: 'center' });
  const addShape = (shape) => add({ type: 'shape', shape, w: doc.w * (shape === 'line' || shape === 'arrow' ? 0.5 : 0.35), h: shape === 'line' || shape === 'arrow' ? doc.w * 0.06 : doc.w * 0.35, fill: shape === 'line' || shape === 'arrow' ? '' : '#F26A12', stroke: shape === 'line' || shape === 'arrow' ? '#FFFFFF' : '', radius: shape === 'rect' ? 0.08 : 0 });
  const addPhoto = async (file) => { const src = await shrink(file, MAXPX, 0.92); const img = await need(src), k = Math.min(1, (doc.w * 0.6) / img.width); add({ type: 'image', src, w: img.width * k, h: img.height * k, adjust: { ...ADJUST0 } }); };
  const drawLayerOf = () => doc.layers.find((l) => l.type === 'draw' && !l.locked) || null;

  // ---- moving things with a finger or the mouse ----
  const toDoc = (e) => { const r = cv.current.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * doc.w, ((e.clientY - r.top) / r.height) * doc.h]; };
  const local = (l, x, y) => { const a = (-(l.rot || 0) * Math.PI) / 180, dx = x - l.x, dy = y - l.y; return [dx * Math.cos(a) - dy * Math.sin(a), dx * Math.sin(a) + dy * Math.cos(a)]; };
  const hit = (x, y) => { const ctx = cv.current.getContext('2d'); for (let i = doc.layers.length - 1; i >= 0; i--) { const l = doc.layers[i]; if (l.hidden || l.locked || l.type === 'draw') continue; const { w, h } = sizeOf(ctx, l), [lx, ly] = local(l, x, y); if (Math.abs(lx) <= w / 2 + 6 && Math.abs(ly) <= h / 2 + 6) return l; } return null; };
  const down = async (e) => {
    if (!doc) return; e.currentTarget.setPointerCapture?.(e.pointerId);
    const [x, y] = toDoc(e);
    if (tool === 'draw') {
      let d = drawLayerOf(); const path = { pts: [[x, y]], color: brush.current.color, width: brush.current.width * (doc.w / 1080), erase: brush.current.erase };
      if (!d) { const id = uid(); commit((cur) => ({ ...cur, layers: [...cur.layers, { id, type: 'draw', paths: [path], opacity: 1 }] })); d = { id }; }
      else patch(d.id, (l) => ({ paths: [...l.paths, path] }));
      drag.current = { mode: 'draw', id: d.id }; return;
    }
    if (tool === 'cutout' && photo) {
      const [lx, ly] = local(photo, x, y), u = (lx + photo.w / 2) / photo.w, v = (ly + photo.h / 2) / photo.h;
      if (u < 0 || u > 1 || v < 0 || v > 1) return;
      setBusy('Removing that colour…'); try { const src = await cutColour(photo.src, [[photo.flipX ? 1 - u : u, photo.flipY ? 1 - v : v]], tolerance.current); await need(src); patch(photo.id, { src }); } finally { setBusy(''); }
      return;
    }
    const l = layer && !layer.locked && layer.type !== 'draw' ? layer : null;
    if (l) {
      const ctx = cv.current.getContext('2d'), { w, h } = sizeOf(ctx, l), [lx, ly] = local(l, x, y), r = 26 / view;
      if (Math.hypot(lx - w / 2, ly - h / 2) < r) { drag.current = { mode: 'size', id: l.id, start: l, x, y, w, h }; past.current.push(doc); return; }
      if (Math.hypot(lx, ly + h / 2 + 28 / view) < r) { drag.current = { mode: 'turn', id: l.id, start: l }; past.current.push(doc); return; }
    }
    const t = hit(x, y);
    setSel(t?.id || null);
    if (t) { drag.current = { mode: 'move', id: t.id, dx: x - t.x, dy: y - t.y }; past.current.push(doc); }
  };
  const move = (e) => {
    const d = drag.current; if (!d || !doc) return;
    const [x, y] = toDoc(e);
    if (d.mode === 'draw') { setDoc((cur) => ({ ...cur, layers: cur.layers.map((l) => (l.id === d.id ? { ...l, paths: l.paths.map((p, i) => (i === l.paths.length - 1 ? { ...p, pts: [...p.pts, [x, y]] } : p)) } : l)) })); return; }
    setDoc((cur) => ({ ...cur, layers: cur.layers.map((l) => {
      if (l.id !== d.id) return l;
      if (d.mode === 'move') { let nx = x - d.dx, ny = y - d.dy; if (Math.abs(nx - cur.w / 2) < cur.w * 0.015) nx = cur.w / 2; if (Math.abs(ny - cur.h / 2) < cur.h * 0.015) ny = cur.h / 2; return { ...l, x: nx, y: ny }; }
      if (d.mode === 'turn') { let a = (Math.atan2(y - l.y, x - l.x) * 180) / Math.PI + 90; for (const s of [0, 90, 180, 270, 360, -90]) if (Math.abs(a - s) < 4) a = s; return { ...l, rot: Math.round(a) }; }
      const [lx, ly] = local(d.start, x, y), k = Math.max(0.05, Math.hypot(lx, ly) / Math.hypot(d.w / 2, d.h / 2));
      if (l.type === 'text') return { ...l, size: Math.max(6, Math.round(d.start.size * k)) };
      if (l.type === 'sticker') return { ...l, size: Math.max(10, Math.round(d.start.size * k)) };
      return e.shiftKey || l.type !== 'shape' ? { ...l, w: d.start.w * k, h: d.start.h * k } : { ...l, w: Math.max(4, Math.abs(lx) * 2), h: Math.max(4, Math.abs(ly) * 2) };
    }) }));
  };
  const up = () => { if (drag.current) { drag.current = null; future.current = []; setOut(null); } };
  const tolerance = useRef(40);
  useEffect(() => {
    const k = (e) => {
      if (!doc || /input|textarea|select/i.test(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); commit((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== sel) })); setSel(null); }
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });

  // ---- whole-picture changes ----
  const crop = (ratio) => commit((d) => {
    const r = RATIOS[ratio]; if (!r) return d;
    let w = d.w, h = d.h; if (w / h > r) w = Math.round(h * r); else h = Math.round(w / r);
    const dx = (w - d.w) / 2, dy = (h - d.h) / 2;
    return { ...d, w, h, layers: d.layers.map((l) => (l.type === 'draw' ? { ...l, paths: l.paths.map((p) => ({ ...p, pts: p.pts.map(([x, y]) => [x + dx, y + dy]) })) } : { ...l, x: l.x + dx, y: l.y + dy })) };
  });
  const resize = (key) => commit((d) => { const [, w, h] = CANVAS[key], kx = w / d.w, ky = h / d.h, k = Math.min(kx, ky); return { ...d, w, h, layers: d.layers.map((l) => (l.type === 'draw' ? { ...l, paths: l.paths.map((p) => ({ ...p, width: p.width * k, pts: p.pts.map(([x, y]) => [x * kx, y * ky]) })) } : { ...l, x: l.x * kx, y: l.y * ky, ...(l.w ? { w: l.w * k, h: l.h * k } : {}), ...(l.size ? { size: l.size * k } : {}) })) }; });
  const turnAll = () => commit((d) => ({ ...d, w: d.h, h: d.w, layers: d.layers.map((l) => (l.type === 'draw' ? { ...l, paths: l.paths.map((p) => ({ ...p, pts: p.pts.map(([x, y]) => [d.h - y, x]) })) } : { ...l, x: d.h - l.y, y: l.x, rot: ((l.rot || 0) + 90) % 360 })) }));
  const fit = (cover) => photo && commit((d) => ({ ...d, layers: d.layers.map((l) => { if (l.id !== photo.id) return l; const k = (cover ? Math.max : Math.min)(d.w / l.w, d.h / l.h); return { ...l, w: l.w * k, h: l.h * k, x: d.w / 2, y: d.h / 2, rot: 0 }; }) }));
  const autoCut = async () => { if (!photo) return; setBusy('Removing the background…'); try { const src = await cutColour(photo.src, EDGES, tolerance.current); await need(src); patch(photo.id, { src }); setSay('Background removed. Tap any leftover colour to remove it too.'); } catch (e) { setErr(e.message); } finally { setBusy(''); } };

  // ---- AI ----
  const summary = () => ({ size: [doc.w, doc.h], background: doc.bg, selected: layer ? { type: layer.type, text: layer.text, adjust: layer.adjust } : null, layers: doc.layers.map((l) => ({ type: l.type, text: l.text?.slice(0, 40), shape: l.shape })) });
  const applyPlan = async (p) => {
    if (p.canvas?.preset && CANVAS[p.canvas.preset]) resize(p.canvas.preset);
    if (p.canvas?.bg) commit((d) => ({ ...d, bg: p.canvas.bg }));
    const target = layer?.type === 'image' ? layer : photo;
    if (p.set && target) patch(target.id, (l) => ({ adjust: { ...(p.set.preset ? withPreset(p.set.preset) : l.adjust), ...Object.fromEntries(Object.entries(p.set).filter(([k]) => k in ADJUST0)) } }));
    if (p.crop && p.crop !== 'free') crop(p.crop);
    if (p.rotate) for (let i = 0; i < Math.round(((p.rotate % 360) + 360) % 360 / 90); i++) turnAll();
    if (p.flip && target) patch(target.id, (l) => (p.flip === 'y' ? { flipY: !l.flipY } : { flipX: !l.flipX }));
    for (const a of p.add || []) {
      const x = (a.x ?? 0.5) * doc.w, y = (a.y ?? 0.5) * doc.h;
      if (a.type === 'text') add({ type: 'text', text: a.text || 'Text', x, y, size: Math.round((a.size ?? 0.07) * doc.w), color: a.color || '#fff', font: a.font || 'Poppins', weight: a.weight || 800, stroke: a.stroke || '', shadow: a.shadow ?? !a.bg, bg: a.bg || '', align: a.align || 'center' });
      if (a.type === 'shape') add({ type: 'shape', shape: a.shape || 'rect', x, y, w: (a.w ?? 0.4) * doc.w, h: (a.h ?? 0.1) * doc.w, fill: a.fill || '#F26A12', stroke: a.stroke || '', radius: a.radius ?? 0 });
      if (a.type === 'sticker') add({ type: 'sticker', emoji: a.emoji || '⭐', x, y, size: Math.round((a.size ?? 0.12) * doc.w) });
    }
    if (p.removeBg) await autoCut();
    if (p.remake) { const r = await api('/ai/image', { method: 'POST', body: { prompt: p.remake, improve: false } }); await need(r.url); if (target) patch(target.id, { src: r.url }); }
  };
  const ask = async (instruction) => { setBusy('Quick AI is working…'); setErr(''); setSay(''); try { const p = await api('/ai/plan', { method: 'POST', body: { instruction, kind: 'image', state: summary() } }); setSay(p.say || 'Done.'); await applyPlan(p); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const help = async (q) => { setBusy('Asking for help…'); setErr(''); try { setSay(await askHelp('image editor', q, BUTTONS)); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const describe = async (what) => {
    if (!doc) return; setBusy('Looking at your picture…'); setErr('');
    try { const c = document.createElement('canvas'); renderDoc(c, doc, imgs.current, Math.min(1, 1024 / Math.max(doc.w, doc.h))); const r = await api('/ai/vision', { method: 'POST', body: { images: [c.toDataURL('image/jpeg', 0.85)], question: what === 'caption' ? 'Write 3 short, catchy social media captions with hashtags for this picture (Kenya).' : 'Describe this picture clearly: what is in it, the mood, any text.' } }); setSay(r.text); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const create = async (prompt, asLayer) => {
    setBusy('Making your picture…'); setErr('');
    try { const r = await api('/ai/image', { method: 'POST', body: { prompt } }); if (asLayer && doc) { const img = await need(r.url), k = Math.min(1, (doc.w * 0.7) / img.width); add({ type: 'image', src: r.url, w: img.width * k, h: img.height * k, adjust: { ...ADJUST0 } }); } else await fromImage(r.url, prompt.slice(0, 40)); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };

  // ---- finishing ----
  const exportAs = async (type = 'image/jpeg', k = 1) => {
    setBusy('Making the file…');
    try {
      const scale = Math.min(k, 4096 / Math.max(doc.w, doc.h)), c = document.createElement('canvas');
      renderDoc(c, type === 'image/jpeg' && !doc.bg ? { ...doc, bg: '#FFFFFF' } : doc, imgs.current, scale);
      const blob = await new Promise((ok) => c.toBlob(ok, type, 0.93));
      setOut({ blob, name: `${(doc.name || 'jamii').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'jamii'}.${type.split('/')[1].replace('jpeg', 'jpg')}` });
    } finally { setBusy(''); }
  };
  const saveProj = async () => {
    setBusy('Saving the project…');
    try { const c = document.createElement('canvas'); renderDoc(c, doc, imgs.current, 240 / Math.max(doc.w, doc.h)); const id = await saveProject({ id: projId, kind: 'image', name: doc.name || 'Design', data: doc, thumb: c.toDataURL('image/jpeg', 0.7) }); setProjId(id); setSay('Project saved on this device. Open it again from the start screen.'); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };

  if (!doc) return <Start onFile={(f) => shrink(f, MAXPX, 0.92).then((s) => fromImage(s, f.name.replace(/\.[^.]+$/, '')))} onBlank={blank} onTemplate={template} onCreate={(p) => create(p, false)} busy={busy} err={err}
    onProject={async (id) => { const p = await loadProject(id); if (!p) return; past.current = []; future.current = []; for (const l of p.data.layers) if (l.type === 'image') await need(l.src).catch(() => {}); setDoc(p.data); setProjId(p.id); setSel(null); }} />;

  return (
    <div className="st-editor ie">
      <div className="st-top">
        <button type="button" className="btn btn-ghost btn-small" onClick={() => { if (!past.current.length || confirm('Leave this picture? Save the project first if you want to come back to it.')) { setDoc(null); setOut(null); } }}><Icon name="back" size={16} /> New</button>
        <button type="button" className="ie-ic" onClick={undo} disabled={!past.current.length} aria-label="Undo"><Icon name="reply" size={18} /></button>
        <button type="button" className="ie-ic" onClick={redo} disabled={!future.current.length} aria-label="Redo"><Icon name="forward" size={18} /></button>
        <span className="grow small muted">{doc.w}×{doc.h}</span>
        <button type="button" className="btn btn-ghost btn-small" onClick={saveProj}><Icon name="archive" size={16} /> Save project</button>
        <button type="button" className="btn btn-primary btn-small" onClick={() => exportAs(doc.layers.some((l) => l.type === 'image') && doc.bg ? 'image/jpeg' : 'image/png')}><Icon name="download" size={16} /> Export</button>
      </div>
      <div className="st-canvas ie-stage" ref={wrap}>
        <canvas ref={cv} style={{ width: doc.w * view, height: doc.h * view, cursor: tool === 'draw' ? 'crosshair' : tool === 'cutout' ? 'cell' : 'default' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      </div>
      {busy && <p className="st-say"><span className="spinner" /> {busy}</p>}
      {say && !busy && <div className="st-say ie-say"><Icon name="sparkle" size={16} /><span className="grow">{say}</span><button type="button" className="ie-ic" onClick={() => setSay('')} aria-label="Close"><Icon name="close" size={14} /></button></div>}
      {err && <p className="bad-text small">{err}</p>}
      <nav className="st-tools ie-tools">{TOOLS.map(([k, ic, l]) => <button key={k} type="button" className={tool === k ? 'on' : ''} onClick={() => setTool(k)}><Icon name={ic} size={18} />{l}</button>)}</nav>
      <section className="card st-panel">
        {tool === 'adjust' && <Adjust target={layer?.type === 'image' ? layer : photo} onChange={(a, keep) => patch((layer?.type === 'image' ? layer : photo).id, (l) => ({ adjust: { ...l.adjust, ...a } }), keep)} />}
        {tool === 'looks' && (photo ? <div className="st-presets">{PRESET_NAMES.map((p) => <button key={p} type="button" onClick={() => patch((layer?.type === 'image' ? layer : photo).id, { adjust: withPreset(p) })}><span className="st-swatch" style={{ filter: filterOf(withPreset(p)) }} />{p}</button>)}</div> : <p className="small muted">Add a photo first (Layers → Add photo).</p>)}
        {tool === 'crop' && <div className="ie-col">
          <div className="ie-row">{Object.keys(RATIOS).filter((r) => r !== 'free').map((r) => <button key={r} type="button" className="ie-chip" onClick={() => crop(r)}>{r}</button>)}</div>
          <div className="ie-row"><button type="button" className="ie-chip" onClick={turnAll}><Icon name="flip" size={14} /> Turn 90°</button>{photo && <><button type="button" className="ie-chip" onClick={() => patch(photo.id, (l) => ({ flipX: !l.flipX }))}>Mirror ↔</button><button type="button" className="ie-chip" onClick={() => patch(photo.id, (l) => ({ flipY: !l.flipY }))}>Flip ↕</button><button type="button" className="ie-chip" onClick={() => fit(false)}>Fit photo</button><button type="button" className="ie-chip" onClick={() => fit(true)}>Fill</button></>}</div>
          <label className="small muted">Canvas size</label>
          <div className="ie-row">{Object.entries(CANVAS).map(([k, [n, w, h]]) => <button key={k} type="button" className="ie-chip" onClick={() => resize(k)}>{n} <small>{w}×{h}</small></button>)}</div>
          <label className="ie-line">Background <input type="color" value={doc.bg || '#ffffff'} onChange={(e) => commit((d) => ({ ...d, bg: e.target.value }))} /><button type="button" className="ie-chip" onClick={() => commit((d) => ({ ...d, bg: null }))}>See-through</button></label>
        </div>}
        {tool === 'text' && <TextPanel l={layer?.type === 'text' ? layer : null} onAdd={() => addText()} onChange={(c, keep) => patch(layer.id, c, keep)} />}
        {tool === 'shapes' && <div className="ie-col">
          <div className="ie-row">{[['rect', 'Box'], ['circle', 'Circle'], ['line', 'Line'], ['arrow', 'Arrow'], ['star', 'Star'], ['badge', 'Badge']].map(([k, n]) => <button key={k} type="button" className="ie-chip" onClick={() => addShape(k)}>{n}</button>)}</div>
          {layer?.type === 'shape' && <>
            <label className="ie-line">Fill <input type="color" value={layer.fill || '#000000'} onChange={(e) => patch(layer.id, { fill: e.target.value }, false)} /><button type="button" className="ie-chip" onClick={() => patch(layer.id, { fill: '' })}>None</button></label>
            <label className="ie-line">Outline <input type="color" value={layer.stroke || '#000000'} onChange={(e) => patch(layer.id, { stroke: e.target.value }, false)} /><button type="button" className="ie-chip" onClick={() => patch(layer.id, { stroke: '' })}>None</button></label>
            <Range label="Outline width" v={layer.strokeW || 0} min={0} max={60} on={(v, k) => patch(layer.id, { strokeW: v }, k)} />
            {layer.shape === 'rect' && <Range label="Round corners" v={Math.round((layer.radius || 0) * 100)} min={0} max={50} on={(v, k) => patch(layer.id, { radius: v / 100 }, k)} />}
            <label className="ie-line"><input type="checkbox" checked={!!layer.shadow} onChange={(e) => patch(layer.id, { shadow: e.target.checked })} /> Shadow</label>
          </>}
        </div>}
        {tool === 'stickers' && <div className="st-stickers">{STICKERS.map((s) => <button key={s} type="button" onClick={() => add({ type: 'sticker', emoji: s, size: Math.round(doc.w * 0.14) })}>{s}</button>)}</div>}
        {tool === 'draw' && <Brush b={brush.current} onChange={(c) => { Object.assign(brush.current, c); force((n) => n + 1); }} onClear={() => { const d = drawLayerOf(); if (d) commit((x) => ({ ...x, layers: x.layers.filter((l) => l.id !== d.id) })); }} />}
        {tool === 'cutout' && <div className="ie-col">
          {photo ? <>
            <button type="button" className="btn btn-primary" onClick={autoCut}><Icon name="sparkle" size={16} /> Remove background automatically</button>
            <p className="small muted">Works best when the background is one colour (a wall, sky, studio). Then tap any colour left over on the picture to remove it too.</p>
            <Range label="How similar the colour must be" v={tolerance.current} min={5} max={120} on={(v) => { tolerance.current = v; force((n) => n + 1); }} />
            <button type="button" className="ie-chip" onClick={() => commit((d) => ({ ...d, bg: '#FFFFFF' }))}>White background</button>
            <label className="ie-line">New background colour <input type="color" value={doc.bg || '#ffffff'} onChange={(e) => commit((d) => ({ ...d, bg: e.target.value }))} /></label>
            <p className="small muted">For a new scene behind the subject, use AI → “Create and add as a layer”, then move it to the back in Layers.</p>
          </> : <p className="small muted">Add a photo first.</p>}
        </div>}
        {tool === 'layers' && <Layers doc={doc} sel={sel} setSel={setSel} commit={commit} onPhoto={addPhoto} />}
        {tool === 'ai' && <AiPanel onAsk={ask} onHelp={help} onDescribe={describe} onCreate={create} hasDoc />}
        {layer && tool !== 'layers' && tool !== 'ai' && <LayerBar l={layer} onChange={(c, k) => patch(layer.id, c, k)} onDup={() => { const id = uid(); commit((d) => ({ ...d, layers: [...d.layers, { ...layer, id, x: layer.x + d.w * 0.03, y: layer.y + d.h * 0.03 }] })); setSel(id); }} onDel={() => { commit((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== layer.id) })); setSel(null); }} />}
      </section>
      {out && <div className="ie-col">
        <div className="ie-row"><span className="small muted">Save as:</span>{[['image/png', 'PNG'], ['image/jpeg', 'JPEG'], ['image/webp', 'WebP']].map(([t, n]) => <button key={t} type="button" className="ie-chip" onClick={() => exportAs(t)}>{n}</button>)}<button type="button" className="ie-chip" onClick={() => exportAs(out.blob.type, 2)}>Sharper (2×)</button><span className="small muted">{(out.blob.size / 1024).toFixed(0)} KB</span></div>
        <ShareBar blob={out.blob} name={out.name} kind="image" prompt={doc.name} onEdit={() => setOut(null)} />
      </div>}
    </div>
  );
}

function Range({ label, v, min, max, step = 1, on }) {
  return <label className="ie-range"><span>{label}<small>{v}</small></span><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value), false)} onPointerUp={(e) => on(Number(e.currentTarget.value), true)} /></label>;
}
function Adjust({ target, onChange }) {
  if (!target) return <p className="small muted">Add a photo (Layers → Add photo) to adjust its light and colour.</p>;
  const a = { ...ADJUST0, ...target.adjust };
  return <div className="st-sliders">
    {SLIDERS.map(([k, n, min, max]) => <Range key={k} label={n} v={a[k]} min={min} max={max} on={(v, keep) => onChange({ [k]: v }, keep)} />)}
    <button type="button" className="ie-chip" onClick={() => onChange({ ...ADJUST0 }, true)}>Reset</button>
  </div>;
}
function TextPanel({ l, onAdd, onChange }) {
  if (!l) return <div className="ie-col"><button type="button" className="btn btn-primary" onClick={onAdd}><Icon name="plus" size={16} /> Add text</button><p className="small muted">Tap text on the picture to change it. Drag to move; the blue dots resize and turn it.</p></div>;
  const s = (k) => (e) => onChange({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }, true);
  return <div className="ie-col">
    <textarea rows={2} value={l.text} onChange={(e) => onChange({ text: e.target.value }, false)} onBlur={(e) => onChange({ text: e.target.value }, true)} />
    <div className="ie-row">
      <select value={l.font} onChange={s('font')}>{FONTS.map((f) => <option key={f} style={{ fontFamily: f }}>{f}</option>)}</select>
      <select value={l.weight} onChange={(e) => onChange({ weight: Number(e.target.value) }, true)}>{[300, 400, 600, 700, 800, 900].map((w) => <option key={w} value={w}>{w === 400 ? 'Regular' : w === 700 ? 'Bold' : w === 900 ? 'Black' : w}</option>)}</select>
      {['left', 'center', 'right'].map((a) => <button key={a} type="button" className={`ie-chip ${l.align === a ? 'on' : ''}`} onClick={() => onChange({ align: a }, true)}>{a}</button>)}
      <button type="button" className={`ie-chip ${l.italic ? 'on' : ''}`} onClick={() => onChange({ italic: !l.italic }, true)}><i>I</i></button>
    </div>
    <div className="ie-row ie-colors">{COLORS.map((c) => <button key={c} type="button" className="ie-dot" style={{ background: c }} onClick={() => onChange({ color: c }, true)} aria-label={c} />)}<input type="color" value={l.color} onChange={s('color')} /></div>
    <label className="ie-line">Outline <input type="color" value={l.stroke || '#000000'} onChange={s('stroke')} /><button type="button" className="ie-chip" onClick={() => onChange({ stroke: '' }, true)}>None</button></label>
    <label className="ie-line">Label behind <input type="color" value={(l.bg || '#000000').slice(0, 7)} onChange={(e) => onChange({ bg: `${e.target.value}CC` }, true)} /><button type="button" className="ie-chip" onClick={() => onChange({ bg: '' }, true)}>None</button></label>
    <label className="ie-line"><input type="checkbox" checked={!!l.shadow} onChange={s('shadow')} /> Shadow</label>
    <Range label="Size" v={Math.round(l.size)} min={8} max={600} on={(v, k) => onChange({ size: v }, k)} />
    <Range label="Letter spacing" v={l.letter || 0} min={-5} max={60} on={(v, k) => onChange({ letter: v }, k)} />
    <Range label="Line height" v={Math.round((l.lineH || 1.15) * 100)} min={70} max={250} on={(v, k) => onChange({ lineH: v / 100 }, k)} />
  </div>;
}
function Brush({ b, onChange, onClear }) {
  return <div className="ie-col">
    <div className="ie-row"><button type="button" className={`ie-chip ${!b.erase ? 'on' : ''}`} onClick={() => onChange({ erase: false })}>Brush</button><button type="button" className={`ie-chip ${b.erase ? 'on' : ''}`} onClick={() => onChange({ erase: true })}>Eraser</button><button type="button" className="ie-chip" onClick={onClear}>Clear drawing</button></div>
    <div className="ie-row ie-colors">{COLORS.map((c) => <button key={c} type="button" className="ie-dot" style={{ background: c }} onClick={() => onChange({ color: c, erase: false })} aria-label={c} />)}<input type="color" value={b.color} onChange={(e) => onChange({ color: e.target.value, erase: false })} /></div>
    <Range label="Brush size" v={b.width} min={2} max={120} on={(v) => onChange({ width: v })} />
    <p className="small muted">Draw with your finger or mouse on the picture.</p>
  </div>;
}
function LayerBar({ l, onChange, onDup, onDel }) {
  return <div className="ie-layerbar">
    <Range label="See-through" v={Math.round((l.opacity ?? 1) * 100)} min={5} max={100} on={(v, k) => onChange({ opacity: v / 100 }, k)} />
    <select value={l.blend || 'source-over'} onChange={(e) => onChange({ blend: e.target.value }, true)} aria-label="Blend">{[['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['soft-light', 'Soft light'], ['darken', 'Darken'], ['lighten', 'Lighten'], ['difference', 'Difference'], ['color', 'Colour'], ['luminosity', 'Brightness']].map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
    <button type="button" className="ie-chip" onClick={onDup}>Duplicate</button><button type="button" className="ie-chip bad-text" onClick={onDel}>Delete</button>
  </div>;
}
function Layers({ doc, sel, setSel, commit, onPhoto }) {
  const move = (i, d) => commit((x) => { const l = [...x.layers], j = i + d; if (j < 0 || j >= l.length) return x; [l[i], l[j]] = [l[j], l[i]]; return { ...x, layers: l }; });
  const tog = (id, k) => commit((x) => ({ ...x, layers: x.layers.map((l) => (l.id === id ? { ...l, [k]: !l[k] } : l)) }));
  return <div className="ie-col">
    <label className="btn btn-primary"><Icon name="image" size={16} /> Add photo<input type="file" accept="image/*" hidden multiple onChange={async (e) => { for (const f of e.target.files) await onPhoto(f); e.target.value = ''; }} /></label>
    {[...doc.layers].map((l, i) => ({ l, i })).reverse().map(({ l, i }) => (
      <div key={l.id} className={`ie-layer ${sel === l.id ? 'on' : ''}`}>
        <button type="button" className="grow" onClick={() => setSel(l.id)}><Icon name={l.type === 'image' ? 'image' : l.type === 'text' ? 'edit' : l.type === 'draw' ? 'edit' : l.type === 'sticker' ? 'smile' : 'layers'} size={16} /> {l.type === 'text' ? l.text.split('\n')[0].slice(0, 24) : l.type === 'sticker' ? l.emoji : l.type === 'shape' ? l.shape : l.type === 'draw' ? 'Drawing' : 'Photo'}</button>
        <button type="button" className="ie-ic" onClick={() => move(i, 1)} aria-label="Bring forward">▲</button>
        <button type="button" className="ie-ic" onClick={() => move(i, -1)} aria-label="Send back">▼</button>
        <button type="button" className="ie-ic" onClick={() => tog(l.id, 'hidden')} aria-label={l.hidden ? 'Show' : 'Hide'}><Icon name={l.hidden ? 'eye' : 'eye'} size={16} />{l.hidden ? '·' : ''}</button>
        <button type="button" className="ie-ic" onClick={() => tog(l.id, 'locked')} aria-label={l.locked ? 'Unlock' : 'Lock'}><Icon name={l.locked ? 'lock' : 'lockSmall'} size={16} /></button>
      </div>))}
    {!doc.layers.length && <p className="small muted">Nothing here yet. Add a photo, text, shapes or stickers.</p>}
  </div>;
}
export function AiPanel({ onAsk, onHelp, onDescribe, onCreate, hasDoc, examples = ['Make it brighter and warmer', 'Add “SALE 50% OFF” at the bottom in yellow', 'Remove the background', 'Make it an Instagram story with a dark background', 'Make it look vintage'] }) {
  const [q, setQ] = useState(''), [p, setP] = useState('');
  return <div className="ie-col">
    <label className="small muted">Tell Quick AI what to change — it does it for you</label>
    <div className="st-ask"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. make the colours pop and add my shop name at the top" onKeyDown={(e) => e.key === 'Enter' && q.trim() && onAsk(q.trim())} /><button type="button" className="btn btn-primary btn-small" disabled={!q.trim()} onClick={() => onAsk(q.trim())}>Do it</button></div>
    <div className="ie-row">{examples.map((x) => <button key={x} type="button" className="ie-chip" onClick={() => onAsk(x)}>{x}</button>)}</div>
    <div className="ie-row"><button type="button" className="ie-chip" disabled={!q.trim()} onClick={() => onHelp(q.trim())}><Icon name="help" size={14} /> How do I do this?</button>{hasDoc && onDescribe && <><button type="button" className="ie-chip" onClick={() => onDescribe('describe')}>Describe it</button><button type="button" className="ie-chip" onClick={() => onDescribe('caption')}>Write captions</button></>}</div>
    {onCreate && <><label className="small muted">Create a new picture with AI</label>
      <div className="st-ask"><input value={p} onChange={(e) => setP(e.target.value)} placeholder="e.g. a sunset over Nairobi skyline, poster style" /><button type="button" className="btn btn-ghost btn-small" disabled={p.trim().length < 3} onClick={() => onCreate(p.trim(), true)}>Add as layer</button></div></>}
  </div>;
}

function Start({ onFile, onBlank, onTemplate, onCreate, onProject, busy, err }) {
  const [p, setP] = useState(''), [projects, setProjects] = useState([]);
  useEffect(() => { listProjects('image').then(setProjects).catch(() => {}); }, []);
  return <div className="st-start">
    <section className="card ie-col">
      <b>Create with AI</b>
      <textarea rows={3} value={p} onChange={(e) => setP(e.target.value)} placeholder="Describe the picture: “a poster for my bakery with fresh mandazi, warm colours”" />
      <button type="button" className="btn btn-primary" disabled={!!busy || p.trim().length < 3} onClick={() => onCreate(p.trim())}>{busy || 'Create picture'}</button>
    </section>
    <label className="btn btn-ghost btn-lg"><Icon name="image" size={18} /> Open a photo<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} /></label>
    {err && <p className="bad-text small">{err}</p>}
    <section className="ie-col"><b>Start from a blank canvas</b><div className="ie-grid">{Object.entries(CANVAS).map(([k, [n, w, h]]) => <button key={k} type="button" className="ie-size" onClick={() => onBlank(k)}><span style={{ aspectRatio: `${w} / ${h}` }} /><b>{n}</b><small>{w}×{h}</small></button>)}</div></section>
    <section className="ie-col"><b>Templates</b><div className="ie-row">{Object.entries(TEMPLATES).map(([k, t]) => <button key={k} type="button" className="ie-chip big" style={{ '--c': t.bg }} onClick={() => onTemplate(k)}><span className="ie-tpl" />{t.name}</button>)}</div></section>
    {projects.length > 0 && <section className="ie-col"><b>Carry on with a saved project</b><div className="ie-grid">{projects.map((x) => <div key={x.id} className="ie-proj"><button type="button" onClick={() => onProject(x.id)}>{x.thumb ? <img src={x.thumb} alt="" /> : <Icon name="image" />}<b>{x.name}</b><small>{new Date(x.at).toLocaleDateString('en-KE')}</small></button><button type="button" className="ie-ic" onClick={async () => { await dropProject(x.id); setProjects(await listProjects('image')); }} aria-label="Delete project"><Icon name="trash" size={14} /></button></div>)}</div></section>}
  </div>;
}