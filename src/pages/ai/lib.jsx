/**
 * Quick AI shared parts: chat history kept on this device, "My creations" (pictures, videos and documents you made,
 * kept on this device in IndexedDB), a small Markdown renderer, shrinking photos before sending, downloads, and posting.
 */
import { api, uploadMedia } from '../../api.js';
import './ai.css';

// ---------------- open Quick AI from anywhere ----------------
/** openAI('Write a caption for…') opens the Quick AI panel with that question. */
export const openAI = (prompt = '', o = {}) => dispatchEvent(new CustomEvent('tt:ai', { detail: { prompt, ...o } }));

// ---------------- chat history on this device ----------------
const HKEY = (uid) => `tt_ai_threads_${uid || 'me'}`;
export function loadThreads(uid) { try { return JSON.parse(localStorage.getItem(HKEY(uid)) || '[]'); } catch { return []; } }
export function saveThreads(uid, list) {
  // keep it small: 30 chats, 60 messages each, no big pictures
  const slim = list.slice(0, 30).map((t) => ({ ...t, messages: t.messages.slice(-60).map((m) => ({ ...m, images: (m.images || []).filter((x) => x.length < 120_000) })) }));
  try { localStorage.setItem(HKEY(uid), JSON.stringify(slim)); } catch { try { localStorage.setItem(HKEY(uid), JSON.stringify(slim.slice(0, 8))); } catch { /* full */ } }
}

// ---------------- pictures ----------------
/** A photo shrunk to at most `max` pixels on its longest side, as a JPEG data URL. */
export function shrink(fileOrUrl, max = 1280, quality = 0.85) {
  return new Promise((ok, bad) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => { const s = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', quality)); };
    img.onerror = () => bad(new Error('That picture could not be opened'));
    img.src = typeof fileOrUrl === 'string' ? fileOrUrl : URL.createObjectURL(fileOrUrl);
  });
}
export const blobOf = async (url) => (await fetch(url)).blob();
/** Save to this phone or computer (Downloads / Files / Photos, depending on the device). */
export async function download(urlOrBlob, name) {
  const blob = typeof urlOrBlob === 'string' ? await blobOf(urlOrBlob) : urlOrBlob;
  const file = new File([blob], name, { type: blob.type });
  if (/android|iphone|ipad/i.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch { /* cancelled: download instead */ } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ---------------- My creations (on this device) ----------------
const DB = 'tt_creations', STORE = 'items';
const db = () => new Promise((ok, bad) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error); });
const tx = async (mode, fn) => { const d = await db(); return new Promise((ok, bad) => { const t = d.transaction(STORE, mode), s = t.objectStore(STORE), r = fn(s); t.oncomplete = () => ok(r?.result); t.onerror = () => bad(t.error); }); };
/** kind: image | video | document */
export async function keep({ kind, name, blob, prompt }) {
  const item = { id: `${Date.now()}${Math.random().toString(36).slice(2, 6)}`, kind, name, blob, prompt: prompt || '', at: Date.now(), size: blob.size, type: blob.type };
  await tx('readwrite', (s) => s.put(item)); return item;
}
export const listKept = async () => ((await tx('readonly', (s) => s.getAll())) || []).sort((a, b) => b.at - a.at);
export const dropKept = (id) => tx('readwrite', (s) => s.delete(id));

// ---------------- sharing what you made ----------------
/** Post a picture or video to Onea (or a story). Returns the post. */
/** Post a picture or video. soundId: the Jamii sound under the video (named on the post); noDownload: people may not save it. */
export async function postMedia({ blob, text, where = 'onea', soundId, noDownload }) {
  const file = new File([blob], blob.type.startsWith('video') ? (blob.type.includes('webm') ? 'video.webm' : 'video.mp4') : 'photo.jpg', { type: blob.type || 'image/jpeg' });
  const up = await uploadMedia(file);
  if (where === 'story') return api('/social/stories', { method: 'POST', body: { kind: up.type === 'video' ? 'video' : 'photo', url: up.url } });
  return api('/social/posts', { method: 'POST', body: { body: text || undefined, media: [{ type: up.type === 'video' ? 'video' : 'image', url: up.url }], soundId: soundId || undefined, noDownload: noDownload || undefined } });
}

// ---------------- Markdown (simple, safe: no HTML from the AI) ----------------
const inline = (s, key) => {
  const out = []; let rest = s, i = 0;
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[(\d+)\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)|https?:\/\/[^\s)]+)/;
  while (rest) {
    const m = rest.match(re);
    if (!m) { out.push(rest); break; }
    if (m.index) out.push(rest.slice(0, m.index));
    const t = m[0], k = `${key}-${i++}`;
    if (t.startsWith('**')) out.push(<b key={k}>{t.slice(2, -2)}</b>);
    else if (t.startsWith('`')) out.push(<code key={k}>{t.slice(1, -1)}</code>);
    else if (t.startsWith('*')) out.push(<i key={k}>{t.slice(1, -1)}</i>);
    else if (m[2]) out.push(<sup key={k} className="ai-cite" data-n={m[2]}>{m[2]}</sup>);
    else if (m[3]) out.push(<a key={k} href={m[4]} target={m[4].startsWith('/') ? undefined : '_blank'} rel="noopener noreferrer">{m[3]}</a>);
    else out.push(<a key={k} href={t} target="_blank" rel="noopener noreferrer">{t.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}</a>);
    rest = rest.slice(m.index + t.length);
  }
  return out;
};
export function Markdown({ text }) {
  const lines = String(text || '').split('\n'), out = []; let list = null, table = null;
  const flush = () => { if (list) { out.push(list.ordered ? <ol key={`l${out.length}`}>{list.items}</ol> : <ul key={`l${out.length}`}>{list.items}</ul>); list = null; } if (table) { out.push(<div key={`t${out.length}`} className="ai-table"><table><tbody>{table.map((r, i) => <tr key={i}>{r.map((c, j) => (i === 0 ? <th key={j}>{inline(c, `th${i}${j}`)}</th> : <td key={j}>{inline(c, `td${i}${j}`)}</td>))}</tr>)}</tbody></table></div>); table = null; } };
  lines.forEach((ln, i) => {
    const l = ln.trimEnd();
    if (/^\s*\|.*\|\s*$/.test(l)) { if (/^\s*\|[\s:|-]+\|\s*$/.test(l)) return; (table ||= []).push(l.trim().slice(1, -1).split('|').map((c) => c.trim())); return; }
    const b = l.match(/^\s*[-*•]\s+(.*)/), n = l.match(/^\s*\d+[.)]\s+(.*)/);
    if (b || n) { if (!list || list.ordered !== !!n) { flush(); list = { ordered: !!n, items: [] }; } list.items.push(<li key={i}>{inline((b || n)[1], `li${i}`)}</li>); return; }
    flush();
    const h = l.match(/^(#{1,4})\s+(.*)/);
    if (h) out.push(<p key={i} className={`ai-h h${h[1].length}`}>{inline(h[2], `h${i}`)}</p>);
    else if (l.trim()) out.push(<p key={i}>{inline(l, `p${i}`)}</p>);
  });
  flush();
  return <div className="ai-md">{out}</div>;
}
// ---------------- projects: unfinished edits kept on this device, to carry on later ----------------
const PDB = 'tt_projects', PST = 'projects';
let pdb = null;
const projDb = () => (pdb ||= new Promise((ok, no) => { const r = indexedDB.open(PDB, 1); r.onupgradeneeded = () => r.result.createObjectStore(PST, { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }));
const ptx = async (mode, f) => { const d = await projDb(); return new Promise((ok, no) => { const t = d.transaction(PST, mode), q = f(t.objectStore(PST)); t.oncomplete = () => ok(q?.result); t.onerror = () => no(t.error); }); };
/** Save (or update) a project: { id?, kind: 'image'|'video'|'doc', name, data, thumb? }. Blobs inside `data` are kept as they are. */
export async function saveProject(p) { const id = p.id || `${p.kind}-${Date.now().toString(36)}`; await ptx('readwrite', (s) => s.put({ ...p, id, at: Date.now() })); return id; }
export const listProjects = async (kind) => ((await ptx('readonly', (s) => s.getAll())) || []).filter((p) => !kind || p.kind === kind).sort((a, b) => b.at - a.at);
export const loadProject = (id) => ptx('readonly', (s) => s.get(id));
export const dropProject = (id) => ptx('readwrite', (s) => s.delete(id));

/** Ask the AI helper how to do something in an editor ("how do I remove the background?"). */
export async function askHelp(tool, question, buttons) {
  const { api } = await import('../../api.js');
  return (await api('/ai/plan', { method: 'POST', body: { kind: 'help', tool, instruction: question, state: { buttons } } })).say;
}