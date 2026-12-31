import { apiUrl as server } from './lib/api-url.ts';
import { movesMoney, termsFirst } from './lib/agreed.js';

const BASE = server();
/** Full address of an API path, for <img> and <link>. */
export const apiUrl = (path) => `${BASE}/api${path}`;

/**
 * Each Jamii app keeps its OWN sign-in. The whole of Jamii (in the browser, or the Jamii app) uses "tt_token";
 * an app opened in its own part of the address (/x/chat/…, /x/b-mama-mboga/…) uses "tt_token:chat", "tt_token:b-mama-mboga".
 * Signing out of one app signs out only that app; the others stay signed in.
 */
const SEG = (() => { try { return (/^\/x\/([a-z0-9-]{1,90})(?=\/|$)/i.exec(location.pathname)?.[1] || '').toLowerCase(); } catch { return ''; } })();
/** The storage name for this app: "tt_token" in the whole of Jamii, "tt_token:onea" in Onea. */
export const appKey = (name) => (SEG && SEG !== 'jamii' ? `${name}:${SEG}` : name);
const keep = (name) => ({
  get: () => { try { return localStorage.getItem(appKey(name)); } catch { return null; } },
  set: (v) => { try { v ? localStorage.setItem(appKey(name), v) : localStorage.removeItem(appKey(name)); } catch { /* private mode */ } },
});
export const tokenStore = keep('tt_token');
export const merchantStore = keep('tt_merchant');

export class ApiError extends Error {
  constructor(message, code, status) { super(message); this.code = code; this.status = status; }
}

let onUnauthorized = () => { };
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

// ---------------- this device (Settings → Devices, installed apps) ----------------
/** A random id kept on this device. Every Jamii app on one Android phone shares it; on iPhone each home-screen app has its own. */
export function deviceId() {
  try { let id = localStorage.getItem('tt_device'); if (!id) { id = `d${randomKey().slice(0, 22)}`; localStorage.setItem('tt_device', id); } return id; } catch { return ''; }
}
/** "Android - Chrome", "iPhone - Safari", "Windows - Edge": what Settings shows for this device. */
export function deviceName() {
  if (typeof navigator === 'undefined') return '';
  const ua = navigator.userAgent || '';
  const os = /iphone/i.test(ua) ? 'iPhone' : /ipad/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'iPad' : /android/i.test(ua) ? 'Android' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : /cros/i.test(ua) ? 'Chromebook' : /linux/i.test(ua) ? 'Linux' : 'Device';
  const br = /edg\//i.test(ua) ? 'Edge' : /samsungbrowser/i.test(ua) ? 'Samsung Internet' : /opr\/|opera/i.test(ua) ? 'Opera' : /firefox|fxios/i.test(ua) ? 'Firefox' : /crios|chrome/i.test(ua) ? 'Chrome' : /safari/i.test(ua) ? 'Safari' : 'Browser';
  const home = typeof matchMedia !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);
  return `${os} - ${br}${home ? ' app' : ''}`; // plain ASCII: header values cannot carry every character
}
const appNow = () => { if (SEG) return SEG.replace(/^([bs])-/, '$1:'); try { return sessionStorage.getItem('tt_app') || 'jamii'; } catch { return 'jamii'; } };
/** Random key for Idempotency-Key and draft ids. */
export function randomKey() {
  try { return crypto.randomUUID().replace(/-/g, ''); } catch { return `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`; }
}

// ---------------- connection state (the offline bar listens to "tt:net") ----------------
const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const netEvent = (detail) => { try { dispatchEvent(new CustomEvent('tt:net', { detail })); } catch { /* no window */ } };

/** The same save already on its way (a double tap): share it instead of sending it twice. */
const inFlight = new Map();
const WRITE = (m) => !['GET', 'HEAD'].includes(m);
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Call the Jamii API. Saves (POST/PUT/PATCH/DELETE) carry an Idempotency-Key, so if the answer is lost and the
 * request is sent again (automatic retry, the offline queue), the server saves once and gives the first answer.
 *   timeout   ms: give up and say so instead of waiting for ever
 *   queue     true: when offline, keep it on this device and send it when the connection is back (returns { queued: true })
 *   key       a fixed Idempotency-Key (a draft id, a chat message id) so retries from anywhere count as one save
 */
export function api(path, opts = {}) {
  const method = opts.method || 'GET';
  if (!WRITE(method) || opts.raw) return send(path, opts);
  const sig = `${method} ${path} ${opts.body === undefined ? '' : JSON.stringify(opts.body)}`;
  if (inFlight.has(sig)) return inFlight.get(sig);
  const go = () => send(path, { ...opts, key: opts.key || randomKey() });
  const p = (movesMoney(method, path) ? termsFirst().then((yes) => { if (!yes) throw new ApiError('Nothing was paid. To pay, first agree to the Terms and Conditions.', 'TERMS', 400); return go(); }) : go()).finally(() => inFlight.delete(sig));
  inFlight.set(sig, p);
  return p;
}

async function send(path, { method = 'GET', body, raw, headers: extra, timeout, queue, key } = {}) {
  const headers = { Accept: 'application/json', ...(extra || {}) };
  const t = tokenStore.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  const m = merchantStore.get();
  if (m) headers['X-Merchant-Id'] = m;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const dev = deviceId(); if (dev) { headers['X-Device-Id'] = dev; headers['X-Device'] = deviceName(); headers['X-App'] = appNow(); }
  if (key) headers['Idempotency-Key'] = key;
  const write = WRITE(method);
  if (write && queue && isOffline()) { enqueue({ path, method, body, key }); return { queued: true }; }
  let res;
  // a save whose answer got lost is sent again (same key, so it is saved once); reads are left to the screen
  for (let attempt = 0; ; attempt++) {
    const ctrl = timeout ? new AbortController() : null, timer = ctrl ? setTimeout(() => ctrl.abort(), timeout) : null;
    try {
      res = await fetch(`${BASE}/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl?.signal });
      if (write && key && res.status === 409 && attempt < 3) { await wait(1500 * (attempt + 1)); continue; } // the first try is still saving
      break;
    } catch (e) {
      if (e?.name === 'AbortError') throw new ApiError(write ? 'This is taking too long. It may still save — check before trying again.' : 'This is taking too long. Try again, or ask a shorter question.', 'TIMEOUT', 408);
      if (write && key && attempt < 2 && !isOffline()) { await wait(800 * (attempt + 1)); continue; }
      if (isOffline()) {
        netEvent({ offline: true });
        if (write && queue) { enqueue({ path, method, body, key }); return { queued: true }; }
        throw new ApiError(write ? 'Not saved: you are offline. Your work is still here — try again when you are connected.' : 'No internet connection. Check your network and try again.', 'NETWORK');
      }
      throw new ApiError(write ? 'Not saved: Jamii could not be reached. Your work is still here — try again in a moment.' : 'Could not reach Jamii right now. Try again in a moment.', 'SERVER_UNREACHABLE');
    } finally { if (timer) clearTimeout(timer); }
  }
  if (raw) return res;
  const json = await res.json().catch(() => ({}));
  if (res.status === 423) window.dispatchEvent(new Event('tt:locked')); // left alone for 5 minutes: PIN again
  if (res.status === 401 && json.code !== 'PORTAL_LOGIN' && !path.startsWith('/portal/')) {
    if (t) onUnauthorized(); else if (method !== 'GET') window.dispatchEvent(new Event('tt:signin')); // a visitor tried to do something
  }
  if (!res.ok) {
    const gateway = res.status === 502 || res.status === 503 || res.status === 504 || res.status === 524;
    const msg = json.error || (gateway ? (path.startsWith('/ai/') ? 'The AI took too long to answer. Try again, or ask a shorter question.' : write ? 'Not saved: Jamii is busy. Try again in a moment.' : 'Jamii is busy. Try again in a moment.') : `Request failed (${res.status})`);
    throw new ApiError(msg, json.code, res.status);
  }
  return json;
}

// ---------------- saves waiting for the connection (Continuity) ----------------
const QKEY = 'tt_outbox';
const readQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
const writeQ = (q) => { try { localStorage.setItem(QKEY, JSON.stringify(q.slice(-50))); } catch { /* full */ } netEvent({ pending: q.length }); };
function enqueue(op) { const q = readQ(); if (!q.some((x) => x.key === op.key)) q.push({ ...op, at: Date.now(), tries: 0 }); writeQ(q); }
/** Saves waiting to be sent: [{ path, method, key, at, tries, error? }]. */
export const pendingSaves = () => readQ();
/** Forget a waiting save (the person chose Discard). */
export const dropPending = (key) => writeQ(readQ().filter((x) => x.key !== key));
let flushing = false;
/** Send the waiting saves, oldest first, each once (same key). A save the server refuses stays with its reason until discarded. */
export async function flushPending() {
  if (flushing || isOffline()) return;
  flushing = true;
  try {
    for (const op of readQ()) {
      if (op.error) continue;
      try { await send(op.path, { method: op.method, body: op.body, key: op.key }); writeQ(readQ().filter((x) => x.key !== op.key)); }
      catch (e) {
        if (e.code === 'NETWORK' || e.code === 'SERVER_UNREACHABLE' || e.code === 'TIMEOUT') break; // still no connection: later
        writeQ(readQ().map((x) => (x.key === op.key ? { ...x, tries: x.tries + 1, error: e.message } : x)));
      }
    }
  } finally { flushing = false; }
}
if (typeof window !== 'undefined') {
  addEventListener('online', () => { netEvent({ offline: false }); flushPending(); });
  addEventListener('offline', () => netEvent({ offline: true }));
  setTimeout(flushPending, 3000);
}

export async function downloadFile(path, filename) {
  const res = await api(path, { raw: true });
  if (!res.ok) throw new ApiError('Download failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const kes = (n) => 'KES ' + Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 });
export const fmtTime = (d) => (d ? new Date(d).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '');
export const fmtDate = (d) => (d ? new Date(d).toLocaleString('en-KE', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
export const NETWORKS = { '63902': 'M-Pesa', '63903': 'Airtel Money', '63907': 'T-Kash', '0': 'Jamii Wallet' };

/**
 * v8.2 live updates: reads a Server-Sent Events stream with the normal login headers (EventSource can't send them).
 * Calls onEvent(data) for each message; reconnects with back-off. Returns a function that stops it.
 */
export function openStream(path, onEvent) {
  let stopped = false, ctrl = null, wait = 1000, since = null;
  const run = async () => {
    while (!stopped) {
      try {
        ctrl = new AbortController();
        const headers = { Accept: 'text/event-stream' };
        const t = tokenStore.get(); if (t) headers.Authorization = `Bearer ${t}`;
        const m = merchantStore.get(); if (m) headers['X-Merchant-Id'] = m;
        const sep = path.includes('?') ? '&' : '?';
        const res = await fetch(`${BASE}/api${path}${since !== null ? `${sep}since=${since}` : ''}`, { headers, signal: ctrl.signal });
        if (!res.ok) throw new Error('stream');
        if ((res.headers.get('content-type') || '').includes('application/json')) {
          // Convex keeps no open connection — ask for changes every 3 seconds
          const j = await res.json();
          if (since !== null) for (const e of j.events || []) onEvent(e);
          since = j.since ?? since ?? 0; wait = 1000;
          await new Promise((ok) => setTimeout(ok, document.hidden ? 15000 : 3000)); // slower when the screen is in the background
          continue;
        }
        if (!res.body) throw new Error('stream');
        wait = 1000;
        const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
        for (; ;) {
          const { value, done } = await reader.read(); if (done) break;
          buf += dec.decode(value, { stream: true });
          let i; while ((i = buf.indexOf('\n\n')) >= 0) {
            const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
            const line = chunk.split('\n').find((l) => l.startsWith('data: '));
            if (line) { try { onEvent(JSON.parse(line.slice(6))); } catch { /* ignore */ } }
          }
        }
      } catch { /* network drop or stopped */ }
      if (stopped) break;
      await new Promise((ok) => setTimeout(ok, wait)); wait = Math.min(wait * 2, 30000);
    }
  };
  run();
  return () => { stopped = true; ctrl?.abort(); };
}
/** Short sound + vibration + system notification (if allowed) — e.g. "food is ready". */
export function alertStaff(title, body) {
  try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.([120, 60, 120]); } catch { /* ignore */ }
  try {
    const A = window.AudioContext || window.webkitAudioContext; const ctx = new A(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.15, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    o.start(); o.stop(ctx.currentTime + 0.5);
  } catch { /* ignore */ }
  try { if ('Notification' in window && Notification.permission === 'granted' && document.hidden) new Notification(title, { body, icon: '/icons/icon-192.png' }); } catch { /* ignore */ }
}

/** Phones sometimes give no type for a video or voice note: work it out from the name. */
const EXT_TYPE = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', mkv: 'video/x-matroska', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp3: 'audio/mpeg', m4a: 'audio/x-m4a', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', zip: 'application/zip', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const typeOf = (file) => (file.type && file.type !== 'application/octet-stream' ? file.type : EXT_TYPE[String(file.name || '').split('.').pop().toLowerCase()] || file.type || 'application/octet-stream');
const LIMIT = { video: 500, image: 30, audio: 100, file: 100 };
const kindOf = (t) => (t.startsWith('video/') ? 'video' : t.startsWith('image/') ? 'image' : t.startsWith('audio/') ? 'audio' : 'file');

/**
 * Upload a photo, video, voice note or file. Returns { url, type: 'image'|'video'|'audio'|'file', mime, size, name }.
 * Up to 15 MB goes in one request; bigger files (videos up to 500 MB) go straight to storage.
 * onProgress(0…1) is called while a big file uploads.
 */
/** Upload progress for the whole app (src/components/UploadBar.jsx shows it). */
const tell = (name, pct, done = false) => { try { dispatchEvent(new CustomEvent('tt:upload', { detail: { name, pct, done } })); } catch { /* no window */ } };
export async function uploadMedia(file, onProgress) {
  if (file.size > 15 * 1024 * 1024) tell(file.name || 'file', 0);
  try { return await sendMedia(file, (p) => { onProgress?.(p); if (file.size > 15 * 1024 * 1024) tell(file.name || 'file', p); }); }
  finally { if (file.size > 15 * 1024 * 1024) tell(file.name || 'file', 1, true); }
}
async function sendMedia(file, onProgress) {
  const type = typeOf(file), kind = kindOf(type), max = LIMIT[kind] * 1024 * 1024;
  if (file.size > max) throw new ApiError(`That file is too big (max ${LIMIT[kind]} MB)${kind === 'video' ? '. Trim it in Jamii Video first.' : ''}`, 'TOO_BIG');
  const t = tokenStore.get(), auth = t ? { Authorization: `Bearer ${t}` } : {};
  if (file.size <= 15 * 1024 * 1024) {
    let res;
    try { res = await fetch(`${BASE}/api/media`, { method: 'POST', headers: { 'Content-Type': type, ...auth }, body: file }); }
    catch { throw new ApiError(navigator.onLine === false ? 'No internet connection. Check your network and try again.' : 'The upload stopped. Try again.', 'NETWORK'); }
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(j.error || 'Upload failed', j.code, res.status);
    onProgress?.(1);
    return { url: j.url, type: j.type || kind, mime: j.mime || type, size: j.size || file.size, name: file.name };
  }
  // big file: one-time address, send it there with progress, then check it
  const { url } = await api('/media/upload-url', { method: 'POST' });
  const storageId = await new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', url); x.setRequestHeader('Content-Type', type);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.min(0.99, e.loaded / e.total));
    x.onload = () => { try { const j = JSON.parse(x.responseText); if (x.status < 300 && j.storageId) ok(j.storageId); else no(new ApiError('The upload failed. Try again.', 'UPLOAD')); } catch { no(new ApiError('The upload failed. Try again.', 'UPLOAD')); } };
    x.onerror = () => no(new ApiError('The upload stopped. Check your internet and try again.', 'NETWORK'));
    x.send(file);
  });
  const j = await api('/media/finish', { method: 'POST', body: { storageId, type } });
  onProgress?.(1);
  return { url: j.url, type: j.type || kind, mime: j.mime || type, size: j.size || file.size, name: file.name };
}

/** Copy words. Also works on old phones and where the browser refuses the clipboard. Says so on the screen. */
export async function copyText(text) {
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
    try { ok = document.execCommand('copy'); } catch { /* told below */ } t.remove();
  }
  const n = document.createElement('div'); n.className = 'copy-say'; n.setAttribute('role', 'status'); n.textContent = ok ? 'Copied' : `Copy this: ${text}`; document.body.append(n); setTimeout(() => n.remove(), ok ? 1800 : 9000);
  return ok;
}

/** Any file, straight to storage: { storageId, name, mime, size }. Used for the files of an email. */
export async function uploadRaw(file, onProgress) {
  const { url } = await api('/media/upload-url', { method: 'POST' }), type = file.type || 'application/octet-stream';
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open('POST', url); x.setRequestHeader('Content-Type', type);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => { try { const j = JSON.parse(x.responseText); if (x.status < 300 && j.storageId) return ok({ storageId: j.storageId, name: file.name || 'file', mime: type, size: file.size }); } catch { /* below */ } no(new ApiError('The upload failed. Try again.', 'UPLOAD')); };
    x.onerror = () => no(new ApiError('The upload stopped. Check your internet and try again.', 'NETWORK')); x.send(file);
  });
}

/** v15 a date-only value (YYYY-MM-DD) shown without a time and without time-zone shifts */
export const fmtDay = (d) => { if (!d) return ''; const s = String(d).slice(0, 10); const x = new Date(`${s}T12:00:00`); return isNaN(x) ? s : x.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' }); };