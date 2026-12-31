/**
 * Video editor (like CapCut, on the phone):
 *   clips      videos and photos on a timeline — trim, split at the playhead, speed 0.25×–4×, volume, reorder,
 *              duplicate, delete; photos get a gentle zoom (Ken Burns) and a length you choose
 *   look       12 filters per clip or for all, transitions (fade, slide, zoom, wipe), 9:16 · 1:1 · 4:5 · 16:9,
 *              blurred or coloured background, fit or fill
 *   on top     text with fonts, colours, labels and animations (fade, pop, slide, typewriter), stickers, both timed;
 *              lyrics and subtitles: paste the lines (or open an .srt / .lrc file) and they are timed for you
 *   sound      a Jamii sound (≤30 s, repeats to the end of the video) or music from the phone (volume, start point,
 *              fade in/out, repeat), voice-over recorded over the video, quieter music while the voice speaks,
 *              mute the clips' own sound
 *   quick      "Photos + music" makes a slideshow in one go; record with the camera; make a clip with AI
 *   AI         "Ask AI" does it for you, "Help" explains how
 *   finish     export 720p or 1080p (MP4 where the phone supports it, else WebM), save, keep, post, send; save the project
 * Everything is put together on the device; only the AI buttons use the internet.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SoundPicker } from '../Sounds.jsx';
import { api } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { ShareBar } from './Studio.jsx';
import { askHelp, dropProject, listProjects, loadProject, saveProject } from './lib.jsx';
import { COLORS, FONTS, PRESET_NAMES, STICKERS, filterOf, finish, uid, withPreset } from './effects.js';

const SHAPES = { '9:16': [720, 1280], '1:1': [960, 960], '4:5': [864, 1080], '16:9': [1280, 720] };
const HD = { '9:16': [1080, 1920], '1:1': [1080, 1080], '4:5': [1080, 1350], '16:9': [1920, 1080] };
const TR = 0.6;   // transition length (s)
const lenOf = (c) => (c.kind === 'image' ? c.dur : Math.max(0.1, (c.outP - c.inP) / c.speed));
const mime = () => ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}.${Math.floor((s % 1) * 10)}`;
const BUTTONS = 'Clips (add videos/photos, trim, split at playhead, speed, volume, filter, transition, move, duplicate, delete), Text (timed, fonts, colours, label, animation), Stickers, Audio (music, start point, fades, voice-over, mute clips), Canvas (9:16, 1:1, 4:5, 16:9, blurred or colour background, fit/fill), Photos + music slideshow, Record, AI clip, Ask AI, Export 720p/1080p, Save project';

function videoMeta(src) {
  return new Promise((ok, no) => {
    const v = document.createElement('video'); v.preload = 'auto'; v.muted = true; v.playsInline = true; v.src = src;
    v.onloadedmetadata = () => { v.currentTime = Math.min(0.2, (v.duration || 1) / 3); };
    v.onseeked = () => { const c = document.createElement('canvas'), k = 160 / Math.max(v.videoWidth, v.videoHeight, 1); c.width = Math.max(1, v.videoWidth * k); c.height = Math.max(1, v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); ok({ dur: v.duration || 1, thumb: c.toDataURL('image/jpeg', 0.6) }); };
    v.onerror = () => no(new Error('That video could not be opened on this phone'));
  });
}
const imageOf = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That photo could not be opened')); i.src = src; });
const audioDur = (src) => new Promise((ok) => { const a = new Audio(); a.preload = 'metadata'; a.onloadedmetadata = () => ok(a.duration || 0); a.onerror = () => ok(0); a.src = src; });

export default function VideoStudio() {
  const [P, setP] = useState(null), [T, setT] = useState(0), [playing, setPlaying] = useState(false), [sel, setSel] = useState(null), [tab, setTab] = useState('clips');
  const [busy, setBusy] = useState(''), [err, setErr] = useState(''), [say, setSay] = useState(''), [out, setOut] = useState(null), [prog, setProg] = useState(null), [pps, setPps] = useState(36), [projId, setProjId] = useState(null), [rec, setRec] = useState(null), [, force] = useState(0);
  const [pick, setPick] = useState(false), [lyr, setLyr] = useState(false), [q] = useSearchParams(), took = useRef(false);
  const cv = useRef(null), els = useRef(new Map()), audio = useRef({}), graph = useRef(null), raf = useRef(0), clockRef = useRef({ t0: 0, T: 0 }), past = useRef([]), future = useRef([]), exporting = useRef(null), Pref = useRef(null);
  Pref.current = P;
  const total = P ? P.clips.reduce((a, c) => a + lenOf(c), 0) : 0;
  const starts = P ? P.clips.reduce((a, c, i) => [...a, i ? a[i - 1] + lenOf(P.clips[i - 1]) : 0], []) : [];
  const clipAt = useCallback((t, p = Pref.current) => { let s = 0; for (let i = 0; i < p.clips.length; i++) { const L = lenOf(p.clips[i]); if (t < s + L || i === p.clips.length - 1) return { i, local: Math.max(0, Math.min(L, t - s)), start: s }; s += L; } return null; }, []);
  const clip = P?.clips.find((c) => c.id === sel) || null, text = P?.texts.find((x) => x.id === sel) || null, stick = P?.stickers.find((x) => x.id === sel) || null;

  // ---- history ----
  const commit = (fn, keep = true) => { setP((cur) => { if (keep && cur) { past.current.push(cur); if (past.current.length > 50) past.current.shift(); future.current = []; } return fn(cur); }); setOut(null); };
  const undo = () => { if (past.current.length) { future.current.push(P); setP(past.current.pop()); } };
  const redo = () => { if (future.current.length) { past.current.push(P); setP(future.current.pop()); } };
  const patchClip = (id, ch, keep = true) => commit((p) => ({ ...p, clips: p.clips.map((c) => (c.id === id ? { ...c, ...ch } : c)) }), keep);
  const patchList = (list, id, ch, keep = true) => commit((p) => ({ ...p, [list]: p[list].map((x) => (x.id === id ? { ...x, ...ch } : x)) }), keep);

  // ---- media elements (one per clip) and the sound mixer ----
  const elOf = (c) => {
    if (els.current.has(c.id)) return els.current.get(c.id);
    let el;
    if (c.kind === 'image') { el = new Image(); el.src = c.src; }
    else { el = document.createElement('video'); el.src = c.src; el.preload = 'auto'; el.playsInline = true; el.crossOrigin = 'anonymous'; el.addEventListener('seeked', () => { if (!clockRef.current.playing) draw(clockRef.current.T); }); }
    els.current.set(c.id, el); return el;
  };
  const mix = () => {
    if (graph.current) return graph.current;
    const ac = new (window.AudioContext || window.webkitAudioContext)(), dest = ac.createMediaStreamDestination();
    graph.current = { ac, dest, nodes: new Map() }; return graph.current;
  };
  const gainOf = (el) => {
    const g = mix(); if (g.nodes.has(el)) return g.nodes.get(el);
    const src = g.ac.createMediaElementSource(el), gain = g.ac.createGain(); src.connect(gain); gain.connect(g.ac.destination); gain.connect(g.dest);
    g.nodes.set(el, gain); return gain;
  };

  // ---- drawing one moment ----
  const draw = useCallback((t) => {
    const p = Pref.current, c = cv.current; if (!p || !c) return;
    const ctx = c.getContext('2d'), W = c.width, H = c.height;
    ctx.save(); ctx.fillStyle = p.bg === 'blur' ? '#000' : p.bg; ctx.fillRect(0, 0, W, H); ctx.restore();
    if (!p.clips.length) return;
    const at = clipAt(t, p); if (!at) return;
    const frame = (cl, local, o = {}) => {
      const el = els.current.get(cl.id); if (!el) return;
      const sw = el.videoWidth || el.naturalWidth || el.width, sh = el.videoHeight || el.naturalHeight || el.height; if (!sw || !sh) return;
      const L = lenOf(cl), zoom = (cl.kind === 'image' && cl.motion ? 1 + 0.12 * (local / L) : 1) * (o.scale || 1);
      const fill = p.fit === 'fill', k = (fill ? Math.max : Math.min)(W / sw, H / sh) * zoom, dw = sw * k, dh = sh * k, dx = (W - dw) / 2 + (o.dx || 0), dy = (H - dh) / 2;
      ctx.save(); ctx.globalAlpha = o.alpha ?? 1;
      if (o.clipW != null) { ctx.beginPath(); ctx.rect(0, 0, o.clipW, H); ctx.clip(); }
      if (p.bg === 'blur' && !fill) { const kb = Math.max(W / sw, H / sh) * 1.1; ctx.filter = 'blur(28px) brightness(0.65)'; ctx.drawImage(el, (W - sw * kb) / 2 + (o.dx || 0), (H - sh * kb) / 2, sw * kb, sh * kb); }
      ctx.filter = filterOf(withPreset(cl.filter)); ctx.drawImage(el, dx, dy, dw, dh); ctx.filter = 'none';
      finish(ctx, withPreset(cl.filter), Math.max(0, dx), Math.max(0, dy), Math.min(W, dw), Math.min(H, dh));
      ctx.restore();
    };
    const cur = p.clips[at.i];
    if (at.i > 0 && cur.transition && cur.transition !== 'none' && at.local < TR) {
      const prev = p.clips[at.i - 1], q = at.local / TR;
      if (cur.transition === 'fade') { frame(prev, lenOf(prev), { alpha: 1 - q }); frame(cur, at.local, { alpha: q }); }
      else if (cur.transition === 'slide') { frame(prev, lenOf(prev), { dx: -q * W }); frame(cur, at.local, { dx: (1 - q) * W }); }
      else if (cur.transition === 'zoom') { frame(prev, lenOf(prev), { alpha: 1 - q, scale: 1 + q * 0.3 }); frame(cur, at.local, { alpha: q, scale: 1.3 - 0.3 * q }); }
      else { frame(prev, lenOf(prev)); frame(cur, at.local, { clipW: q * W }); }
    } else frame(cur, at.local);
    // text and stickers on top
    for (const x of [...p.texts, ...p.stickers]) {
      if (t < x.from || t >= x.to) continue;
      const age = t - x.from, left = x.to - t, anim = x.anim || 'fade';
      let alpha = 1, scale = 1, dy = 0, chars = Infinity;
      if (anim === 'fade') alpha = Math.min(1, age / 0.3, left / 0.3);
      if (anim === 'pop') { scale = age < 0.25 ? 0.6 + 0.4 * (age / 0.25) + Math.sin((age / 0.25) * Math.PI) * 0.12 : 1; alpha = Math.min(1, left / 0.2); }
      if (anim === 'slide') { dy = age < 0.35 ? (1 - age / 0.35) * H * 0.08 : 0; alpha = Math.min(1, age / 0.35, left / 0.2); }
      if (anim === 'typewriter' && x.text) chars = Math.floor((age / Math.max(0.5, Math.min(2, (x.to - x.from) / 2))) * x.text.length);
      ctx.save(); ctx.globalAlpha = Math.max(0, alpha); ctx.translate(x.x * W, x.y * H + dy); ctx.scale(scale, scale); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const fs = x.size * W;
      if (x.emoji) { ctx.font = `${fs}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; ctx.fillText(x.emoji, 0, 0); ctx.restore(); continue; }
      ctx.font = `${x.weight || 800} ${fs}px "${x.font || 'Poppins'}", sans-serif`;
      const lines = x.text.slice(0, chars).split('\n'), lh = fs * 1.2, w = Math.max(...x.text.split('\n').map((l) => ctx.measureText(l).width)) + fs * 0.7, h = x.text.split('\n').length * lh + fs * 0.4;
      if (x.bg) { ctx.fillStyle = x.bg; ctx.beginPath(); ctx.roundRect(-w / 2, -h / 2, w, h, fs * 0.25); ctx.fill(); }
      lines.forEach((l, i) => { const y = -h / 2 + fs * 0.2 + lh * (i + 0.5); if (!x.bg) { ctx.lineWidth = fs * 0.1; ctx.strokeStyle = 'rgba(0,0,0,.75)'; ctx.lineJoin = 'round'; ctx.strokeText(l, 0, y); } ctx.fillStyle = x.color || '#fff'; ctx.fillText(l, 0, y); });
      ctx.restore();
    }
  }, [clipAt]);

  // ---- keeping every clip, the music and the voice in step with the clock ----
  const sync = useCallback((t, play) => {
    const p = Pref.current; if (!p) return;
    const at = clipAt(t, p);
    p.clips.forEach((c, i) => {
      const el = elOf(c); if (c.kind === 'image') return;
      const isCur = at && i === at.i, isPrev = at && i === at.i - 1 && at.local < TR && p.clips[at.i].transition !== 'none';
      if (isCur) {
        const pos = c.inP + at.local * c.speed;
        el.playbackRate = c.speed; if (graph.current) gainOf(el).gain.value = p.mute ? 0 : c.volume; else el.volume = p.mute ? 0 : Math.min(1, c.volume);
        if (play) { if (el.paused) { el.currentTime = pos; el.play().catch(() => {}); } else if (Math.abs(el.currentTime - pos) > 0.35) el.currentTime = pos; }
        else { el.pause(); if (Math.abs(el.currentTime - pos) > 0.04) el.currentTime = pos; }
      } else {
        if (!el.paused) el.pause();
        if (isPrev && Math.abs(el.currentTime - (c.outP - 0.05)) > 0.1) el.currentTime = Math.max(c.inP, c.outP - 0.05);
      }
    });
    for (const [k, a] of Object.entries({ music: p.music, voice: p.voice })) {
      const el = audio.current[k]; if (!el || !a) continue;
      // a Jamii sound (at most 30 s) — or any song with "repeat" on — starts again until the video ends
      const loops = k === 'music' && a.loop && el.duration > 1, raw = k === 'music' ? t + (a.offset || 0) : t - (a.at || 0), pos = loops ? raw % el.duration : raw, within = pos >= 0 && (loops || pos < (el.duration || 1e9)) && (k === 'voice' || t < total);
      let vol = a.volume ?? 1;
      if (k === 'music') { if (a.fadeIn && t < 1.5) vol *= t / 1.5; if (a.fadeOut && total - t < 2) vol *= Math.max(0, (total - t) / 2); const v2 = p.voice; if (a.duck && v2 && t >= (v2.at || 0) && t < (v2.at || 0) + (v2.dur || 0)) vol *= 0.35; }
      if (graph.current) gainOf(el).gain.value = vol; else el.volume = Math.min(1, vol);
      if (play && within) { if (el.paused) { el.currentTime = pos; el.play().catch(() => {}); } else if (Math.abs(el.currentTime - pos) > 0.35) el.currentTime = pos; }
      else { el.pause(); if (within) el.currentTime = pos; }
    }
  }, [clipAt, total]); // eslint-disable-line react-hooks/exhaustive-deps

  const stop = useCallback(() => { cancelAnimationFrame(raf.current); clockRef.current.playing = false; setPlaying(false); sync(clockRef.current.T, false); }, [sync]);
  const loop = useCallback(() => {
    const now = performance.now(), t = (now - clockRef.current.t0) / 1000;
    if (t >= total) {
      clockRef.current.T = total; setT(total); draw(Math.max(0, total - 0.01)); stop();
      if (exporting.current) exporting.current.done(); return;
    }
    clockRef.current.T = t; sync(t, true); draw(t);
    if (Math.floor(t * 10) !== Math.floor(clockRef.current.shown * 10)) { clockRef.current.shown = t; setT(t); if (exporting.current) setProg(t / total); }
    raf.current = requestAnimationFrame(loop);
  }, [total, draw, sync, stop]);
  const play = () => {
    if (!P?.clips.length) return;
    mix(); graph.current.ac.resume?.();
    P.clips.forEach((c) => { const el = elOf(c); if (c.kind !== 'image') gainOf(el); });
    Object.values(audio.current).forEach((el) => el && gainOf(el));
    let start = clockRef.current.T >= total - 0.05 ? 0 : clockRef.current.T;
    clockRef.current.t0 = performance.now() - start * 1000; clockRef.current.playing = true; clockRef.current.shown = start; setPlaying(true);
    raf.current = requestAnimationFrame(loop);
  };
  const seek = (t) => { const x = Math.max(0, Math.min(total, t)); clockRef.current.T = x; setT(x); if (playing) clockRef.current.t0 = performance.now() - x * 1000; else { sync(x, false); draw(x); } };
  useEffect(() => () => { cancelAnimationFrame(raf.current); els.current.forEach((el) => el.pause?.()); Object.values(audio.current).forEach((a) => a?.pause()); graph.current?.ac.close?.(); }, []);

  // canvas size follows the shape; redraw whenever the project changes
  useEffect(() => { if (!P || !cv.current || exporting.current) return; const [w, h] = SHAPES[P.ratio]; if (cv.current.width !== w || cv.current.height !== h) { cv.current.width = w; cv.current.height = h; } if (!playing) { sync(clockRef.current.T, false); draw(clockRef.current.T); } }, [P, playing, draw, sync]);
  useEffect(() => { if (!P) return; for (const k of ['music', 'voice']) { const a = P[k], el = audio.current[k]; if (a && (!el || el.dataset.src !== a.src)) { el?.pause(); const n = new Audio(a.src); n.preload = 'auto'; n.dataset.src = a.src; n.crossOrigin = 'anonymous'; audio.current[k] = n; } if (!a && el) { el.pause(); audio.current[k] = null; } } }, [P?.music?.src, P?.voice?.src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = (e) => { if (!P || /input|textarea|select/i.test(e.target.tagName)) return; if (e.key === ' ') { e.preventDefault(); if (playing) stop(); else play(); } if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); });

  // ---- coming from elsewhere: "Use this sound" (?sound=<id>) and "Edit before posting" (files handed over) ----
  useEffect(() => {
    if (took.current) return; took.current = true;
    const handed = window.__ttEditFiles; window.__ttEditFiles = null;
    (async () => {
      if (handed?.files?.length) { newProject(handed.ratio || '9:16'); await addFiles(handed.files); if (handed.caption) setSay(handed.caption); }
      const sid = q.get('sound'); if (sid) { try { const r = await api(`/sounds/${encodeURIComponent(sid)}`); await useJamiiSound(r.sound); } catch (e) { setErr(e.message); } }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- adding media ----
  /** A Jamii sound under the whole video (it repeats when the video is longer than the sound). */
  const useJamiiSound = async (s) => {
    setPick(false); setBusy('Adding the sound…'); setErr('');
    try {
      const blob = await (await fetch(s.url)).blob();
      if (!Pref.current) newProject();
      commit((p) => ({ ...(p || Pref.current), music: { src: URL.createObjectURL(blob), blob, name: `${s.title} · ${s.by?.name || ''}`.replace(/ · $/, ''), volume: 0.9, offset: 0, fadeIn: false, fadeOut: true, loop: true, duck: true, soundId: s.id } }));
      setTab('audio');
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  /** Lyrics or subtitles: one line per caption, timed from `from` (seconds each, or spread over the video), or from an .srt / .lrc file. */
  const addLines = ({ lines, from = 0, each = 0, style = 'caption' }) => {
    const L = lines.filter((x) => x.text.trim()); if (!L.length) return;
    const span = Math.max(1, total - from), per = each || Math.max(1.2, span / L.length), look = { caption: { y: 0.82, size: 0.058, bg: '#000000AA', anim: 'fade', color: '#FFFFFF' }, karaoke: { y: 0.72, size: 0.07, bg: '', anim: 'typewriter', color: '#FACC15' }, big: { y: 0.5, size: 0.09, bg: '', anim: 'pop', color: '#FFFFFF' } }[style];
    commit((p) => ({ ...p, texts: [...p.texts, ...L.map((x, i) => { const a = x.from ?? from + i * per, b = x.to ?? (L[i + 1]?.from ?? a + per); return { id: uid(), text: x.text.trim(), from: Math.max(0, a), to: Math.max(a + 0.4, b), x: 0.5, font: 'Poppins', weight: 800, lyric: true, ...look }; })] }));
    setLyr(false); setTab('text');
  };
  const newProject = (ratio = '9:16') => { past.current = []; future.current = []; setProjId(null); setP({ name: 'My video', ratio, bg: 'blur', fit: 'fit', clips: [], texts: [], stickers: [], music: null, voice: null, mute: false }); setT(0); clockRef.current.T = 0; };
  const toClip = async (file, o = {}) => {
    const src = URL.createObjectURL(file);
    if (file.type.startsWith('image/')) { await imageOf(src); return { id: uid(), kind: 'image', src, blob: file, name: file.name || 'Photo', dur: o.dur || 3, motion: true, filter: 'none', transition: o.transition || 'fade', volume: 1, speed: 1, thumb: src }; }
    const m = await videoMeta(src);
    return { id: uid(), kind: 'video', src, blob: file, name: file.name || 'Video', srcDur: m.dur, inP: 0, outP: m.dur, speed: 1, volume: 1, filter: 'none', transition: o.transition || 'none', thumb: m.thumb };
  };
  const addFiles = async (files, o) => {
    setBusy('Adding…'); setErr('');
    try { const list = []; for (const f of files) list.push(await toClip(f, o)); if (!Pref.current) newProject(); commit((p) => ({ ...(p || Pref.current), clips: [...(p || Pref.current).clips, ...list] })); setSel(list[0]?.id || null); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const slideshow = async (photos, song) => {
    setBusy('Making your slideshow…');
    try {
      const songSrc = song ? URL.createObjectURL(song) : null, sd = songSrc ? await audioDur(songSrc) : 0;
      const each = Math.max(2, Math.min(5, sd ? sd / photos.length : 3));
      const list = []; for (const f of photos) list.push(await toClip(f, { dur: each, transition: 'fade' }));
      list[0].transition = 'none';
      past.current = []; future.current = [];
      setP({ name: 'Slideshow', ratio: '9:16', bg: 'blur', fit: 'fit', clips: list, texts: [], stickers: [], music: songSrc ? { src: songSrc, blob: song, name: song.name, volume: 0.9, offset: 0, fadeIn: true, fadeOut: true } : null, voice: null, mute: false });
      setSay(`Slideshow ready: ${photos.length} photos${song ? ' with your song' : ''}. Press play.`); seek(0);
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const record = async (kind) => {
    if (rec) { rec.r.stop(); return; }
    try {
      const st = await navigator.mediaDevices.getUserMedia(kind === 'camera' ? { video: { facingMode: 'user', width: { ideal: 1280 } }, audio: true } : { audio: true });
      const r = new MediaRecorder(st, kind === 'camera' && mime() ? { mimeType: mime() } : undefined), parts = [], at = clockRef.current.T;
      r.ondataavailable = (e) => e.data.size && parts.push(e.data);
      r.onstop = async () => {
        st.getTracks().forEach((x) => x.stop()); setRec(null);
        const blob = new Blob(parts, { type: (r.mimeType || (kind === 'camera' ? 'video/webm' : 'audio/webm')).split(';')[0] });
        if (kind === 'camera') await addFiles([new File([blob], 'Camera', { type: blob.type })]);
        else { stop(); commit((p) => ({ ...p, voice: { src: URL.createObjectURL(blob), blob, name: 'My voice', volume: 1, at, dur: Math.max(0.5, clockRef.current.T - at) } })); setSay('Voice-over added. It plays from where you started recording.'); }
      };
      r.start(); setRec({ r, kind });
      if (kind === 'voice' && P?.clips.length) play();
    } catch { setErr(kind === 'camera' ? 'Allow the camera and microphone to record.' : 'Allow the microphone to record your voice.'); }
  };

  // ---- editing clips ----
  const split = () => {
    const at = clipAt(clockRef.current.T); if (!at) return;
    const c = P.clips[at.i]; if (at.local < 0.15 || lenOf(c) - at.local < 0.15) return setSay('Move the playhead inside a clip to split it.');
    const a = { ...c }, b = { ...c, id: uid(), transition: 'none' };
    if (c.kind === 'image') { a.dur = at.local; b.dur = c.dur - at.local; } else { const pos = c.inP + at.local * c.speed; a.outP = pos; b.inP = pos; }
    commit((p) => ({ ...p, clips: [...p.clips.slice(0, at.i), a, b, ...p.clips.slice(at.i + 1)] })); setSel(b.id);
  };
  const moveClip = (d) => commit((p) => { const i = p.clips.findIndex((c) => c.id === sel), j = i + d; if (i < 0 || j < 0 || j >= p.clips.length) return p; const l = [...p.clips]; [l[i], l[j]] = [l[j], l[i]]; return { ...p, clips: l }; });
  const dupClip = () => commit((p) => { const i = p.clips.findIndex((c) => c.id === sel); return { ...p, clips: [...p.clips.slice(0, i + 1), { ...p.clips[i], id: uid() }, ...p.clips.slice(i + 1)] }; });
  const delSel = () => { commit((p) => ({ ...p, clips: p.clips.filter((c) => c.id !== sel), texts: p.texts.filter((x) => x.id !== sel), stickers: p.stickers.filter((x) => x.id !== sel) })); setSel(null); };
  const addText = (o = {}) => { const id = uid(), t = clockRef.current.T; commit((p) => ({ ...p, texts: [...p.texts, { id, text: 'Your text', from: t, to: Math.min(Math.max(total, t + 3), t + 3), x: 0.5, y: 0.8, size: 0.075, color: '#FFFFFF', bg: '', font: 'Poppins', weight: 800, anim: 'pop', ...o }] })); setSel(id); setTab('text'); };
  const addSticker = (emoji) => { const id = uid(), t = clockRef.current.T; commit((p) => ({ ...p, stickers: [...p.stickers, { id, emoji, from: t, to: t + 3, x: 0.75, y: 0.2, size: 0.16, anim: 'pop' }] })); setSel(id); };

  // ---- AI ----
  const aiClip = async (prompt, seconds = 5) => {
    setBusy('Quick AI is making your clip (1–3 minutes)…'); setErr('');
    try {
      const shape = (P?.ratio || '9:16') === '16:9' ? '16_9' : (P?.ratio || '9:16') === '9:16' ? '9_16' : '1_1';
      let j = await api('/ai/video', { method: 'POST', body: { prompt, seconds, shape } });
      for (let n = 0; n < 90 && j.status === 'working'; n++) { await new Promise((r) => setTimeout(r, 4000)); j = await api(`/ai/video/${j.id}`); }
      if (j.status !== 'done') throw new Error(j.error || 'The AI clip could not be made. Try again.');
      const blob = await (await fetch(j.url)).blob();
      await addFiles([new File([blob], `AI: ${prompt.slice(0, 30)}`, { type: blob.type || 'video/mp4' })]);
      setSay('Your AI clip is on the timeline.');
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const ask = async (instruction) => {
    setBusy('Quick AI is working…'); setErr(''); setSay('');
    try {
      const state = { ratio: P.ratio, bg: P.bg, length: Math.round(total), clips: P.clips.map((c) => ({ kind: c.kind, len: +lenOf(c).toFixed(1), speed: c.speed, filter: c.filter, transition: c.transition })), selected: clip ? P.clips.indexOf(clip) : null, texts: P.texts.map((x) => ({ text: x.text, from: +x.from.toFixed(1), to: +x.to.toFixed(1) })), music: !!P.music };
      const p = await api('/ai/plan', { method: 'POST', body: { instruction, kind: 'video', state } });
      setSay(p.say || 'Done.');
      commit((cur) => {
        let n = { ...cur };
        if (p.set?.ratio && SHAPES[p.set.ratio]) n.ratio = p.set.ratio;
        if (p.set?.bg) n.bg = p.set.bg;
        const fix = (c, o) => ({ ...c, ...(o.speed ? { speed: Math.max(0.25, Math.min(4, Number(o.speed))) } : {}), ...(o.volume != null ? { volume: Number(o.volume) } : {}), ...(o.filter ? { filter: PRESET_NAMES.includes(o.filter) ? o.filter : 'none' } : {}), ...(o.transition ? { transition: o.transition } : {}),
          ...(c.kind === 'video' && o.trimStart != null ? { inP: Math.max(0, Math.min(c.outP - 0.2, Number(o.trimStart))) } : {}), ...(c.kind === 'video' && o.trimEnd != null ? { outP: Math.max(c.inP + 0.2, Math.min(c.srcDur, Number(o.trimEnd))) } : {}) });
        if (p.allClips) n.clips = n.clips.map((c, i) => fix(c, i === 0 ? { ...p.allClips, transition: undefined } : p.allClips));
        if (p.clip) n.clips = n.clips.map((c) => (c.id === (clip?.id || n.clips[0]?.id) ? fix(c, p.clip) : c));
        for (const a of p.add || []) {
          const base = { id: uid(), from: Number(a.from ?? 0), to: Number(a.to ?? Math.min(total || 3, (a.from ?? 0) + 3)), x: a.x ?? 0.5, y: a.y ?? 0.8, size: a.size ?? 0.075, anim: a.anim || 'pop' };
          if (a.type === 'sticker') n.stickers = [...n.stickers, { ...base, emoji: a.emoji || '⭐', size: a.size ?? 0.16 }];
          else n.texts = [...n.texts, { ...base, text: a.text || 'Text', color: a.color || '#FFFFFF', bg: a.bg || '', font: 'Poppins', weight: 800 }];
        }
        if (p.music && n.music) n.music = { ...n.music, ...(p.music.volume != null ? { volume: Number(p.music.volume) } : {}), ...(p.music.fadeIn != null ? { fadeIn: !!p.music.fadeIn } : {}), ...(p.music.fadeOut != null ? { fadeOut: !!p.music.fadeOut } : {}) };
        return n;
      });
      if (p.generate) await aiClip(p.generate);
    } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const help = async (q) => { setBusy('Asking for help…'); setErr(''); try { setSay(await askHelp('video editor', q, BUTTONS)); } catch (e) { setErr(e.message); } finally { setBusy(''); } };

  // ---- export (plays the whole video once, in real time, and records it) ----
  const doExport = async (hd) => {
    if (!P?.clips.length) return;
    stop(); setOut(null); setErr('');
    const c = cv.current, [w, h] = (hd ? HD : SHAPES)[P.ratio];
    c.width = w; c.height = h;
    mix(); await graph.current.ac.resume?.();
    P.clips.forEach((x) => { if (x.kind !== 'image') gainOf(elOf(x)); }); Object.values(audio.current).forEach((el) => el && gainOf(el));
    const stream = new MediaStream([...c.captureStream(30).getVideoTracks(), ...graph.current.dest.stream.getAudioTracks()]);
    const type = mime(), r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: hd ? 8_000_000 : 4_000_000, audioBitsPerSecond: 160_000 }), parts = [];
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const done = new Promise((ok) => { r.onstop = ok; });
    exporting.current = { done: () => setTimeout(() => r.state !== 'inactive' && r.stop(), 250) };
    setProg(0); r.start(500); clockRef.current.T = 0; play();
    await done;
    exporting.current = null; setProg(null);
    const blob = new Blob(parts, { type: (r.mimeType || 'video/webm').split(';')[0] });
    const [pw, ph] = SHAPES[P.ratio]; c.width = pw; c.height = ph; draw(clockRef.current.T);
    setOut({ blob, name: `${(P.name || 'jamii-video').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'jamii-video'}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}` });
  };
  const saveProj = async () => {
    setBusy('Saving the project…');
    try { const data = { ...P, clips: P.clips.map(({ src: _s, ...c }) => c), music: P.music && { ...P.music, src: undefined }, voice: P.voice && { ...P.voice, src: undefined } }; const id = await saveProject({ id: projId, kind: 'video', name: P.name, data, thumb: P.clips[0]?.thumb?.startsWith('data:') ? P.clips[0].thumb : null }); setProjId(id); setSay('Project saved on this device.'); }
    catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  const openProj = async (id) => {
    const x = await loadProject(id); if (!x) return;
    const d = x.data, url = (b) => (b ? URL.createObjectURL(b) : null);
    els.current.clear(); past.current = []; future.current = [];
    setP({ ...d, clips: d.clips.map((c) => ({ ...c, src: url(c.blob), thumb: c.kind === 'image' ? url(c.blob) : c.thumb })), music: d.music && { ...d.music, src: url(d.music.blob) }, voice: d.voice && { ...d.voice, src: url(d.voice.blob) } });
    setProjId(x.id); seek(0);
  };

  if (!P) return <VStart onNew={newProject} onFiles={(f) => addFiles(f)} onSlides={slideshow} onAi={aiClip} onCamera={() => { newProject(); record('camera'); }} onProject={openProj} busy={busy} err={err} />;
  const at = clipAt(T) || { i: 0 };
  return (
    <div className="st-editor ve">
      <div className="st-top">
        <button type="button" className="btn btn-ghost btn-small" onClick={() => { if (!P.clips.length || confirm('Leave this video? Save the project first if you want to come back to it.')) { stop(); els.current.clear(); setP(null); setOut(null); } }}><Icon name="back" size={16} /> New</button>
        <button type="button" className="ie-ic" onClick={undo} disabled={!past.current.length} aria-label="Undo"><Icon name="reply" size={18} /></button>
        <button type="button" className="ie-ic" onClick={redo} disabled={!future.current.length} aria-label="Redo"><Icon name="forward" size={18} /></button>
        <input className="ve-name" value={P.name} onChange={(e) => setP({ ...P, name: e.target.value })} aria-label="Video name" />
        <button type="button" className="btn btn-ghost btn-small" onClick={saveProj}><Icon name="archive" size={16} /> Save project</button>
      </div>
      <div className="ve-stage" style={{ aspectRatio: SHAPES[P.ratio].join(' / ') }}>
        <canvas ref={cv} width={SHAPES[P.ratio][0]} height={SHAPES[P.ratio][1]} onClick={() => (playing ? stop() : play())} />
        {!P.clips.length && <span className="ve-empty">Add videos or photos to start</span>}
      </div>
      <div className="ve-bar">
        <button type="button" className="ve-play" onClick={() => (playing ? stop() : play())} disabled={!P.clips.length || !!prog} aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} size={22} /></button>
        <span className="ve-time">{clock(T)} / {clock(total)}</span>
        <span className="grow" />
        <button type="button" className="ie-chip" onClick={split} disabled={!P.clips.length}>✂ Split</button>
        <label className="ve-zoom" title="Zoom the timeline"><Icon name="search" size={14} /><input type="range" min={12} max={120} value={pps} onChange={(e) => setPps(Number(e.target.value))} /></label>
      </div>
      <div className="ve-tl" onClick={(e) => { if (e.target.closest('.ve-item')) return; const r = e.currentTarget.getBoundingClientRect(); seek((e.clientX - r.left + e.currentTarget.scrollLeft - 8) / pps); }}>
        <div className="ve-tl-in" style={{ width: Math.max(total * pps + 120, 300) }}>
          <div className="ve-ruler">{Array.from({ length: Math.ceil(total) + 1 }, (_, s) => (s % (pps < 24 ? 5 : pps < 50 ? 2 : 1) === 0 ? <span key={s} style={{ left: s * pps }}>{s}s</span> : null))}</div>
          <div className="ve-track">{P.clips.map((c, i) => <button key={c.id} type="button" className={`ve-item ve-clip ${sel === c.id ? 'on' : ''}`} style={{ left: starts[i] * pps, width: Math.max(18, lenOf(c) * pps - 2), backgroundImage: c.thumb ? `url("${c.thumb}")` : undefined }} onClick={() => { setSel(c.id); setTab('clips'); seek(starts[i] + 0.01); }}>{c.transition !== 'none' && i > 0 && <i className="ve-tr" title={c.transition}>⧖</i>}<span>{c.kind === 'image' ? '🖼' : c.speed !== 1 ? `${c.speed}×` : ''} {lenOf(c).toFixed(1)}s</span></button>)}
            <label className="ve-add" style={{ left: total * pps + 4 }}><Icon name="plus" size={18} /><input type="file" accept="video/*,image/*" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); }} /></label></div>
          <div className="ve-track sm">{[...P.texts, ...P.stickers].map((x) => <button key={x.id} type="button" className={`ve-item ve-txt ${sel === x.id ? 'on' : ''}`} style={{ left: x.from * pps, width: Math.max(16, (x.to - x.from) * pps - 2) }} onClick={() => { setSel(x.id); setTab(x.emoji ? 'stickers' : 'text'); }}>{x.emoji || x.text.split('\n')[0]}</button>)}</div>
          <div className="ve-track sm">{P.music && <span className="ve-item ve-aud" style={{ left: 0, width: total * pps }}>♪ {P.music.name}</span>}{P.voice && <span className="ve-item ve-voice" style={{ left: P.voice.at * pps, width: Math.max(30, 60) }}>🎙 Voice</span>}</div>
          <i className="ve-head" style={{ left: T * pps }} />
        </div>
      </div>
      {busy && <p className="st-say"><span className="spinner" /> {busy}</p>}
      {prog != null && <div className="ve-export"><b>Making your video… {Math.round(prog * 100)}%</b><span className="st-progress"><i style={{ width: `${prog * 100}%` }} /></span><small className="muted">It plays once from start to end while it records. Keep this screen open.</small></div>}
      {say && !busy && <div className="st-say ie-say"><Icon name="sparkle" size={16} /><span className="grow">{say}</span><button type="button" className="ie-ic" onClick={() => setSay('')} aria-label="Close"><Icon name="close" size={14} /></button></div>}
      {err && <p className="bad-text small">{err}</p>}
      <nav className="st-tools">{[['clips', 'video', 'Clips'], ['text', 'edit', 'Text'], ['stickers', 'smile', 'Stickers'], ['audio', 'headphones', 'Audio'], ['canvas', 'grid', 'Canvas'], ['ai', 'sparkle', 'AI'], ['export', 'download', 'Export']].map(([k, ic, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Icon name={ic} size={18} />{l}</button>)}</nav>
      <section className="card st-panel">
        {tab === 'clips' && (clip ? <ClipPanel c={clip} set={(ch, k) => patchClip(clip.id, ch, k)} onSplit={split} onMove={moveClip} onDup={dupClip} onDel={delSel} onAll={(ch) => commit((p) => ({ ...p, clips: p.clips.map((x, i) => ({ ...x, ...ch, ...(i === 0 && ch.transition ? { transition: 'none' } : {}) })) }))} first={P.clips[0]?.id === clip.id} />
          : <div className="ie-col"><label className="btn btn-primary"><Icon name="plus" size={16} /> Add videos or photos<input type="file" accept="video/*,image/*" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); }} /></label>
            <button type="button" className="btn btn-ghost" onClick={() => record('camera')}><Icon name="camera" size={16} /> {rec?.kind === 'camera' ? 'Stop recording' : 'Record with the camera'}</button>
            <p className="small muted">Tap a clip on the timeline to trim, split, change speed, add a filter or a transition. Clip {at.i + 1} of {P.clips.length} is under the playhead.</p></div>)}
        {tab === 'text' && (text ? <TextPanel x={text} T={T} set={(ch, k) => patchList('texts', text.id, ch, k)} onDel={delSel} /> : <div className="ie-col"><button type="button" className="btn btn-primary" onClick={() => addText()}><Icon name="plus" size={16} /> Add text at {clock(T)}</button><button type="button" className="btn btn-ghost" onClick={() => setLyr(true)} disabled={!total}><span aria-hidden>🎤</span> Lyrics or subtitles</button><div className="ie-row">{[['Title', { text: 'MY TITLE', y: 0.2, size: 0.11, anim: 'pop' }], ['Caption', { text: 'Your caption', y: 0.82, size: 0.06, bg: '#000000AA', anim: 'fade' }], ['Price', { text: 'KES 999', y: 0.65, size: 0.1, color: '#FACC15', anim: 'pop' }], ['Call to action', { text: 'Order on Jamii 👇', y: 0.88, size: 0.065, bg: '#F26A12', anim: 'slide' }], ['Typing', { text: 'Type your story…', y: 0.5, anim: 'typewriter' }]].map(([n, o]) => <button key={n} type="button" className="ie-chip" onClick={() => addText(o)}>{n}</button>)}</div><p className="small muted">Text shows from the playhead for 3 seconds. Tap its bar on the timeline to change it.</p></div>)}
        {tab === 'stickers' && <div className="ie-col">{stick && <><Range label="Size" v={Math.round(stick.size * 100)} min={4} max={60} on={(v, k) => patchList('stickers', stick.id, { size: v / 100 }, k)} /><Pos x={stick} set={(ch) => patchList('stickers', stick.id, ch)} /><Times x={stick} T={T} total={total} set={(ch, k) => patchList('stickers', stick.id, ch, k)} /><button type="button" className="ie-chip bad-text" onClick={delSel}>Delete sticker</button></>}<div className="st-stickers">{STICKERS.map((s) => <button key={s} type="button" onClick={() => addSticker(s)}>{s}</button>)}</div></div>}
        {tab === 'audio' && <div className="ie-col">
          {P.music ? <><b>♪ {P.music.name}</b><Range label="Music volume" v={Math.round(P.music.volume * 100)} min={0} max={150} on={(v, k) => commit((p) => ({ ...p, music: { ...p.music, volume: v / 100 } }), k)} /><Range label="Start the song at (s)" v={Math.round(P.music.offset || 0)} min={0} max={240} on={(v, k) => commit((p) => ({ ...p, music: { ...p.music, offset: v } }), k)} />
            <div className="ie-row"><label className="ie-line"><input type="checkbox" checked={!!P.music.fadeIn} onChange={(e) => commit((p) => ({ ...p, music: { ...p.music, fadeIn: e.target.checked } }))} /> Fade in</label><label className="ie-line"><input type="checkbox" checked={!!P.music.fadeOut} onChange={(e) => commit((p) => ({ ...p, music: { ...p.music, fadeOut: e.target.checked } }))} /> Fade out</label><button type="button" className="ie-chip bad-text" onClick={() => commit((p) => ({ ...p, music: null }))}>Remove music</button></div></>
            : <><button type="button" className="btn btn-primary" onClick={() => setPick(true)}><span aria-hidden>♪</span> Add a Jamii sound</button><label className="btn btn-ghost"><Icon name="headphones" size={16} /> Add music from your phone<input type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) commit((p) => ({ ...p, music: { src: URL.createObjectURL(f), blob: f, name: f.name.replace(/\.[^.]+$/, ''), volume: 0.8, offset: 0, fadeIn: true, fadeOut: true, loop: false, duck: true } })); }} /></label></>}
          {P.music && <div className="ie-row"><label className="ie-line"><input type="checkbox" checked={!!P.music.loop} onChange={(e) => commit((p) => ({ ...p, music: { ...p.music, loop: e.target.checked } }))} /> Repeat until the video ends</label><label className="ie-line"><input type="checkbox" checked={!!P.music.duck} onChange={(e) => commit((p) => ({ ...p, music: { ...p.music, duck: e.target.checked } }))} /> Quieter while the voice-over speaks</label>{!P.music.soundId && <button type="button" className="ie-chip" onClick={() => setPick(true)}>Use a Jamii sound instead</button>}</div>}
          {P.music?.soundId && <p className="small muted">♪ This Jamii sound is named under your video, and people can use it too.</p>}
          <button type="button" className="btn btn-ghost" onClick={() => record('voice')}><Icon name="mic" size={16} /> {rec?.kind === 'voice' ? 'Stop recording' : `Record a voice-over from ${clock(T)}`}</button>
          {P.voice && <><Range label="Voice volume" v={Math.round(P.voice.volume * 100)} min={0} max={200} on={(v, k) => commit((p) => ({ ...p, voice: { ...p.voice, volume: v / 100 } }), k)} /><button type="button" className="ie-chip bad-text" onClick={() => commit((p) => ({ ...p, voice: null }))}>Remove voice-over</button></>}
          <label className="ie-line"><input type="checkbox" checked={P.mute} onChange={(e) => commit((p) => ({ ...p, mute: e.target.checked }))} /> Mute the clips’ own sound</label>
          <p className="small muted">Use music you own or have the right to use. Songs with copyright can get your post taken down.</p>
        </div>}
        {tab === 'canvas' && <div className="ie-col">
          <div className="ie-row">{Object.keys(SHAPES).map((r) => <button key={r} type="button" className={`ie-chip ${P.ratio === r ? 'on' : ''}`} onClick={() => commit((p) => ({ ...p, ratio: r }))}>{r} <small>{{ '9:16': 'TikTok · Reels · Status', '1:1': 'Square post', '4:5': 'Instagram', '16:9': 'YouTube' }[r]}</small></button>)}</div>
          <div className="ie-row"><button type="button" className={`ie-chip ${P.fit !== 'fill' ? 'on' : ''}`} onClick={() => commit((p) => ({ ...p, fit: 'fit' }))}>Fit (whole picture)</button><button type="button" className={`ie-chip ${P.fit === 'fill' ? 'on' : ''}`} onClick={() => commit((p) => ({ ...p, fit: 'fill' }))}>Fill (crop edges)</button></div>
          <div className="ie-row"><button type="button" className={`ie-chip ${P.bg === 'blur' ? 'on' : ''}`} onClick={() => commit((p) => ({ ...p, bg: 'blur' }))}>Blurred background</button>{COLORS.slice(0, 8).map((c) => <button key={c} type="button" className="ie-dot" style={{ background: c }} onClick={() => commit((p) => ({ ...p, bg: c }))} aria-label={c} />)}</div>
        </div>}
        {tab === 'ai' && <VAi onAsk={ask} onHelp={help} onClip={aiClip} />}
        {tab === 'export' && <div className="ie-col">
          <p className="small muted">Length {clock(total)}. Your video plays once while it is made{mime().includes('mp4') ? ' (MP4)' : ' (WebM — plays on Android, computers and in Jamii)'}.</p>
          <div className="ie-row"><button type="button" className="btn btn-primary" disabled={!P.clips.length || prog != null} onClick={() => doExport(false)}>Export 720p</button><button type="button" className="btn btn-ghost" disabled={!P.clips.length || prog != null} onClick={() => doExport(true)}>Export 1080p (sharper, bigger)</button></div>
        </div>}
      </section>
      {pick && <SoundPicker onPick={useJamiiSound} onClose={() => setPick(false)} />}
      {lyr && <LyricsSheet T={T} total={total} onAdd={addLines} onClose={() => setLyr(false)} />}
      {out && <><video className="st-result" src={URL.createObjectURL(out.blob)} controls playsInline /><ShareBar blob={out.blob} name={out.name} kind="video" prompt={P.name} onEdit={() => setOut(null)} soundId={P.music?.soundId} caption={say && !say.startsWith('⚠') ? '' : ''} /></>}
    </div>
  );
}

/** Lyrics or subtitles: type or paste the lines, or open an .srt or .lrc file (times are read from it). */
const srtTime = (t) => { const m = /(\d+):(\d+):(\d+)[,.](\d+)/.exec(t); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / 1000 : null; };
export function parseTimed(text) {
  if (/-->/.test(text)) return text.split(/\r?\n\r?\n/).map((b) => { const ls = b.trim().split(/\r?\n/), i = ls.findIndex((l) => l.includes('-->')); if (i < 0) return null; const [a, z] = ls[i].split('-->'); return { from: srtTime(a), to: srtTime(z), text: ls.slice(i + 1).join('\n') }; }).filter((x) => x && x.text && x.from != null);
  if (/^\[\d+:\d+/m.test(text)) return text.split(/\r?\n/).map((l) => { const m = /^\[(\d+):(\d+(?:\.\d+)?)\](.*)$/.exec(l.trim()); return m ? { from: +m[1] * 60 + +m[2], text: m[3] } : null; }).filter((x) => x && x.text.trim());
  return null;
}
function LyricsSheet({ T, total, onAdd, onClose }) {
  const [txt, setTxt] = useState(''), [from, setFrom] = useState(Math.round(T * 10) / 10), [each, setEach] = useState(0), [style, setStyle] = useState('caption'), [err, setErr] = useState('');
  const timed = parseTimed(txt), lines = timed || txt.split(/\r?\n/).map((t) => ({ text: t }));
  return <div className="pay-sheet-bg" onClick={onClose} role="presentation"><div className="pay-sheet" role="dialog" aria-label="Lyrics or subtitles" onClick={(e) => e.stopPropagation()}>
    <span className="pay-sheet-grip" aria-hidden /><b className="sheet-title">Lyrics or subtitles</b>
    <p className="small muted" style={{ margin: 0 }}>One line per caption. Or open an .srt or .lrc file — its times are used.</p>
    <textarea rows={6} value={txt} onChange={(e) => setTxt(e.target.value)} placeholder={'Line one of the song\nLine two…'} />
    <label className="btn btn-ghost btn-small"><Icon name="doc" size={14} /> Open .srt / .lrc<input type="file" accept=".srt,.lrc,.vtt,.txt,text/plain" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { const t = await f.text(); setTxt(t); if (!parseTimed(t)) setErr('No times found in the file, so the lines are spread over the video.'); } }} /></label>
    {!timed && <div className="ie-row"><label className="ie-line">Start at (s) <input type="number" min={0} step="0.1" value={from} onChange={(e) => setFrom(Math.max(0, Number(e.target.value)))} /></label><label className="ie-line">Seconds per line <input type="number" min={0} step="0.5" value={each} onChange={(e) => setEach(Math.max(0, Number(e.target.value)))} placeholder="auto" /></label></div>}
    <div className="ie-row">{[['caption', 'Subtitles'], ['karaoke', 'Karaoke'], ['big', 'Big words']].map(([k, n]) => <button key={k} type="button" className={`ie-chip ${style === k ? 'on' : ''}`} onClick={() => setStyle(k)}>{n}</button>)}</div>
    {err && <p className="small muted">{err}</p>}
    <span className="small muted">{lines.filter((l) => l.text.trim()).length} line(s){!timed && !each ? `, spread over ${Math.round(Math.max(1, total - from))} s` : ''}</span>
    <button type="button" className="btn btn-primary btn-lg" disabled={!lines.some((l) => l.text.trim())} onClick={() => onAdd({ lines, from, each, style })}>Add to the video</button>
    <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
  </div></div>;
}

function Range({ label, v, min, max, step = 1, on }) {
  return <label className="ie-range"><span>{label}<small>{v}</small></span><input type="range" min={min} max={max} step={step} value={v} onChange={(e) => on(Number(e.target.value), false)} onPointerUp={(e) => on(Number(e.currentTarget.value), true)} /></label>;
}
function Times({ x, T, total, set }) {
  return <div className="ie-row"><label className="ie-line">From <input type="number" step="0.1" min={0} value={x.from.toFixed(1)} onChange={(e) => set({ from: Math.max(0, Number(e.target.value)) }, true)} /></label><label className="ie-line">To <input type="number" step="0.1" min={0} value={x.to.toFixed(1)} onChange={(e) => set({ to: Math.max(x.from + 0.2, Number(e.target.value)) }, true)} /></label><button type="button" className="ie-chip" onClick={() => set({ from: T }, true)}>Start here</button><button type="button" className="ie-chip" onClick={() => set({ to: Math.max(x.from + 0.2, T) }, true)}>End here</button><button type="button" className="ie-chip" onClick={() => set({ from: 0, to: total }, true)}>Whole video</button></div>;
}
function Pos({ x, set }) {
  return <div className="ie-row">{[['Top', 0.15], ['Middle', 0.5], ['Bottom', 0.85]].map(([n, y]) => <button key={n} type="button" className="ie-chip" onClick={() => set({ y })}>{n}</button>)}{[['Left', 0.25], ['Centre', 0.5], ['Right', 0.75]].map(([n, xx]) => <button key={n} type="button" className="ie-chip" onClick={() => set({ x: xx })}>{n}</button>)}</div>;
}
function TextPanel({ x, T, set, onDel }) {
  return <div className="ie-col">
    <textarea rows={2} value={x.text} onChange={(e) => set({ text: e.target.value }, false)} onBlur={(e) => set({ text: e.target.value }, true)} />
    <div className="ie-row"><select value={x.font} onChange={(e) => set({ font: e.target.value })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</select>
      <select value={x.anim} onChange={(e) => set({ anim: e.target.value })}>{[['none', 'No animation'], ['fade', 'Fade'], ['pop', 'Pop'], ['slide', 'Slide up'], ['typewriter', 'Typewriter']].map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></div>
    <div className="ie-row ie-colors">{COLORS.map((c) => <button key={c} type="button" className="ie-dot" style={{ background: c }} onClick={() => set({ color: c })} aria-label={c} />)}</div>
    <label className="ie-line">Label behind <input type="color" value={(x.bg || '#000000').slice(0, 7)} onChange={(e) => set({ bg: `${e.target.value}CC` })} /><button type="button" className="ie-chip" onClick={() => set({ bg: '' })}>None</button></label>
    <Range label="Size" v={Math.round(x.size * 1000)} min={20} max={250} on={(v, k) => set({ size: v / 1000 }, k)} />
    <Pos x={x} set={set} />
    <Times x={x} T={T} total={1e9} set={set} />
    <button type="button" className="ie-chip bad-text" onClick={onDel}>Delete text</button>
  </div>;
}
function ClipPanel({ c, set, onSplit, onMove, onDup, onDel, onAll, first }) {
  return <div className="ie-col">
    <b className="small">{c.kind === 'image' ? 'Photo' : 'Video'} · {c.name}</b>
    {c.kind === 'video' ? <>
      <Range label="Start (trim the beginning)" v={+c.inP.toFixed(1)} min={0} max={+(c.outP - 0.2).toFixed(1)} step={0.1} on={(v, k) => set({ inP: v }, k)} />
      <Range label="End (trim the end)" v={+c.outP.toFixed(1)} min={+(c.inP + 0.2).toFixed(1)} max={+c.srcDur.toFixed(1)} step={0.1} on={(v, k) => set({ outP: v }, k)} />
      <div className="ie-row"><span className="small muted">Speed</span>{[0.25, 0.5, 1, 1.5, 2, 3, 4].map((s) => <button key={s} type="button" className={`ie-chip ${c.speed === s ? 'on' : ''}`} onClick={() => set({ speed: s })}>{s}×</button>)}</div>
      <Range label="Clip volume" v={Math.round(c.volume * 100)} min={0} max={200} on={(v, k) => set({ volume: v / 100 }, k)} />
    </> : <>
      <Range label="Show for (seconds)" v={c.dur} min={0.5} max={15} step={0.5} on={(v, k) => set({ dur: v }, k)} />
      <label className="ie-line"><input type="checkbox" checked={!!c.motion} onChange={(e) => set({ motion: e.target.checked })} /> Slow zoom (Ken Burns)</label>
    </>}
    <div className="st-presets">{PRESET_NAMES.map((p) => <button key={p} type="button" className={c.filter === p ? 'on' : ''} onClick={() => set({ filter: p })}><span className="st-swatch" style={{ filter: filterOf(withPreset(p)) }} />{p}</button>)}</div>
    {!first && <div className="ie-row"><span className="small muted">Transition in</span>{['none', 'fade', 'slide', 'zoom', 'wipe'].map((t) => <button key={t} type="button" className={`ie-chip ${c.transition === t ? 'on' : ''}`} onClick={() => set({ transition: t })}>{t}</button>)}</div>}
    <div className="ie-row"><button type="button" className="ie-chip" onClick={() => onAll({ filter: c.filter })}>Same filter on all</button><button type="button" className="ie-chip" onClick={() => onAll({ transition: c.transition === 'none' ? 'fade' : c.transition })}>Same transition on all</button></div>
    <div className="ie-row"><button type="button" className="ie-chip" onClick={onSplit}>✂ Split here</button><button type="button" className="ie-chip" onClick={() => onMove(-1)}>◀ Move</button><button type="button" className="ie-chip" onClick={() => onMove(1)}>Move ▶</button><button type="button" className="ie-chip" onClick={onDup}>Duplicate</button><button type="button" className="ie-chip bad-text" onClick={onDel}>Delete</button></div>
  </div>;
}
function VAi({ onAsk, onHelp, onClip }) {
  const [q, setQ] = useState(''), [p, setP] = useState(''), [s, setS] = useState(5);
  return <div className="ie-col">
    <label className="small muted">Tell Quick AI what to change — it does it for you</label>
    <div className="st-ask"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. add a title, fade between clips and make it faster" onKeyDown={(e) => e.key === 'Enter' && q.trim() && onAsk(q.trim())} /><button type="button" className="btn btn-primary btn-small" disabled={!q.trim()} onClick={() => onAsk(q.trim())}>Do it</button></div>
    <div className="ie-row">{['Make it a vertical reel with a blurred background', 'Add a fade between every clip', 'Speed up the whole video 1.5×', 'Add a big title “GRAND OPENING” for the first 3 seconds', 'Give everything a warm film look'].map((x) => <button key={x} type="button" className="ie-chip" onClick={() => onAsk(x)}>{x}</button>)}</div>
    <button type="button" className="ie-chip" disabled={!q.trim()} onClick={() => onHelp(q.trim())}><Icon name="help" size={14} /> How do I do this?</button>
    <label className="small muted">Make a new clip with AI (added to the timeline)</label>
    <div className="st-ask"><input value={p} onChange={(e) => setP(e.target.value)} placeholder="e.g. drone shot over Diani beach at sunrise" /><select value={s} onChange={(e) => setS(Number(e.target.value))}>{[3, 5, 8].map((n) => <option key={n} value={n}>{n}s</option>)}</select><button type="button" className="btn btn-ghost btn-small" disabled={p.trim().length < 3} onClick={() => onClip(p.trim(), s)}>Make</button></div>
  </div>;
}
function VStart({ onNew, onFiles, onSlides, onAi, onCamera, onProject, busy, err }) {
  const [photos, setPhotos] = useState([]), [p, setP] = useState(''), [projects, setProjects] = useState([]);
  useEffect(() => { listProjects('video').then(setProjects).catch(() => {}); }, []);
  return <div className="st-start">
    <label className="btn btn-primary btn-lg"><Icon name="video" size={18} /> New video from my videos & photos<input type="file" accept="video/*,image/*" multiple hidden onChange={(e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) { onNew(); onFiles(f); } }} /></label>
    <section className="card ie-col">
      <b>Photos + music → video</b><span className="small muted">Pick photos, then a song. Jamii makes a slideshow with zooms and fades, timed to the song.</span>
      <label className="btn btn-ghost"><Icon name="image" size={16} /> {photos.length ? `${photos.length} photos chosen` : 'Choose photos'}<input type="file" accept="image/*" multiple hidden onChange={(e) => { setPhotos([...e.target.files]); e.target.value = ''; }} /></label>
      {photos.length > 0 && <div className="ie-row"><label className="btn btn-primary"><Icon name="headphones" size={16} /> Choose the song<input type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; onSlides(photos, f || null); }} /></label><button type="button" className="btn btn-ghost" onClick={() => onSlides(photos, null)}>No music</button></div>}
    </section>
    <button type="button" className="btn btn-ghost btn-lg" onClick={onCamera}><Icon name="camera" size={18} /> Record with the camera</button>
    <section className="card ie-col"><b>Make a clip with AI</b><textarea rows={2} value={p} onChange={(e) => setP(e.target.value)} placeholder="e.g. a matatu driving through Nairobi at night, neon lights" /><button type="button" className="btn btn-ghost" disabled={!!busy || p.trim().length < 3} onClick={() => { onNew(); onAi(p.trim()); }}>{busy || 'Make it'}</button></section>
    <div className="ie-row"><span className="small muted">Empty project:</span>{Object.keys(SHAPES).map((r) => <button key={r} type="button" className="ie-chip" onClick={() => onNew(r)}>{r}</button>)}</div>
    {err && <p className="bad-text small">{err}</p>}
    {projects.length > 0 && <section className="ie-col"><b>Carry on with a saved project</b><div className="ie-grid">{projects.map((x) => <div key={x.id} className="ie-proj"><button type="button" onClick={() => onProject(x.id)}>{x.thumb ? <img src={x.thumb} alt="" /> : <Icon name="video" />}<b>{x.name}</b><small>{new Date(x.at).toLocaleDateString('en-KE')}</small></button><button type="button" className="ie-ic" onClick={async () => { await dropProject(x.id); setProjects(await listProjects('video')); }} aria-label="Delete project"><Icon name="trash" size={14} /></button></div>)}</div></section>}
  </div>;
}