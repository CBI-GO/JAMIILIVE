/**
 * Netiplay on the phone: downloads that keep a film inside the app to watch offline (like Vidmate, but only
 * for titles the rights holder allows), "Save to phone" for keeping a copy in the phone's own storage, and
 * small helpers shared by the screens.
 */
import { useEffect, useState } from 'react';
import { download } from '../ai/lib.jsx';
import './netiplay.css';

export const hm = (min) => (!min ? '' : min >= 60 ? `${Math.floor(min / 60)}h ${min % 60 ? `${min % 60}m` : ''}`.trim() : `${min}m`);
export const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? `${h}:` : ''}${h ? String(m).padStart(2, '0') : m}:${String(x).padStart(2, '0')}`; };
export const mb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round((b || 0) / 1e6))} MB`);
export const keyOf = (titleId, episodeId) => (episodeId ? `${titleId}:${episodeId}` : String(titleId));

// ---------------- the offline library (IndexedDB) ----------------
const DB = 'tt_netiplay', STORE = 'files';
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  return dbp;
}
const tx = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction(STORE, mode), s = t.objectStore(STORE), q = f(s); t.oncomplete = () => ok(q?.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error); }); };
export const listFiles = async () => ((await tx('readonly', (s) => s.getAll())) || []).sort((a, b) => b.savedAt - a.savedAt);
export const getFile = (key) => tx('readonly', (s) => s.get(key));
export const dropFile = (key) => tx('readwrite', (s) => s.delete(key));
export async function space() { try { const e = await navigator.storage?.estimate?.(); return e ? { used: e.usage || 0, free: Math.max(0, (e.quota || 0) - (e.usage || 0)) } : null; } catch { return null; } }

// ---------------- the download manager (one for the whole app, so downloads go on while you browse) ----------------
const jobs = new Map();   // key → { key, title, sub, poster, state: 'getting'|'done'|'failed', got, total, error, url }
const subs = new Set();
const tell = () => subs.forEach((f) => f(new Map(jobs)));
export function useDownloads() {
  const [all, setAll] = useState(() => new Map(jobs));
  useEffect(() => { subs.add(setAll); return () => { subs.delete(setAll); }; }, []);
  return all;
}
/**
 * Download a film into the app (watch offline). Shows progress; can be stopped. If the film's server does not let
 * the app read it (no CORS), the job says so and offers "Save with the browser" instead.
 */
export async function startDownload({ key, titleId, episodeId = null, title, sub = '', poster = null, url }) {
  if (!url || jobs.get(key)?.state === 'getting') return;
  try { await navigator.storage?.persist?.(); } catch { /* the phone decides */ }
  const ctrl = new AbortController(), job = { key, title, sub, poster, url, state: 'getting', got: 0, total: 0, error: '', stop: () => ctrl.abort() };
  jobs.set(key, job); tell();
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok || !r.body) throw new Error(`The server said ${r.status}`);
    job.total = Number(r.headers.get('content-length') || 0);
    const reader = r.body.getReader(), parts = [];
    let last = 0;
    for (; ;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); job.got += value.length;
      if (Date.now() - last > 300) { last = Date.now(); tell(); }
    }
    const blob = new Blob(parts, { type: r.headers.get('content-type') || 'video/mp4' });
    await tx('readwrite', (s) => s.put({ key, titleId, episodeId, title, sub, poster, size: blob.size, type: blob.type, blob, savedAt: Date.now() }));
    job.state = 'done'; tell();
    setTimeout(() => { if (jobs.get(key)?.state === 'done') { jobs.delete(key); tell(); } }, 4000);
  } catch (e) {
    job.state = 'failed';
    job.error = e?.name === 'AbortError' ? 'Stopped' : /quota|space/i.test(String(e?.message || e)) ? 'Your phone is out of space. Delete some downloads and try again.' : 'This film could not be kept in the app (its server does not allow it). You can save it with the browser instead.';
    tell();
  }
}
export const forgetJob = (key) => { jobs.delete(key); tell(); };

/** Keep a copy in the phone's own storage (Downloads / Files). */
export async function saveToPhone(key) {
  const f = await getFile(key);
  if (!f) return false;
  const ext = /webm/.test(f.type) ? 'webm' : 'mp4';
  await download(f.blob, `${String(f.title).replace(/[^\p{L}\p{N} ._-]+/gu, '').trim() || 'Netiplay'}${f.sub ? ` ${f.sub.replace(/[^\p{L}\p{N} ._-]+/gu, '')}` : ''}.${ext}`);
  return true;
}

/** Is this title (or episode) kept on this phone? */
export function useKept(key) {
  const [kept, setKept] = useState(false), all = useDownloads();
  useEffect(() => { let on = true; getFile(key).then((f) => on && setKept(!!f)).catch(() => { }); return () => { on = false; }; }, [key, all]);
  return kept;
}

/** A short message at the bottom of the screen ("Downloading…", "Link copied"). */
export function say(text) {
  try {
    document.querySelector('.np-toast')?.remove();
    const d = document.createElement('div'); d.className = 'np-toast'; d.setAttribute('role', 'status'); d.textContent = text;
    document.body.appendChild(d); setTimeout(() => d.remove(), 2600);
  } catch { /* no screen */ }
}