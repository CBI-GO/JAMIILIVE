// 85. NEW FILE: src/pages/plus/kit.jsx
/** Small shared pieces for the Batch 5–16 screens: tabs, states, confirm, downloads, feature switches, dates. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, apiUrl, deviceId, merchantStore, tokenStore } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Alert, Onward } from '../../components/ui.jsx';

/** Tabs that remember nothing and work by keyboard (arrow keys move between them). */
export function Tabs({ tabs, value, onChange, label = 'Sections' }) {
  const keys = tabs.map((t) => t[0]);
  const move = (e) => { const i = keys.indexOf(value); if (e.key === 'ArrowRight') onChange(keys[(i + 1) % keys.length]); if (e.key === 'ArrowLeft') onChange(keys[(i - 1 + keys.length) % keys.length]); };
  return (
    <div className="row wrap" role="tablist" aria-label={label} onKeyDown={move} style={{ gap: 6 }}>
      {tabs.map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={value === k} tabIndex={value === k ? 0 : -1} className={`btn btn-small ${value === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => onChange(k)}>{l}{n ? <span className="pill" style={{ marginLeft: 6 }}>{n}</span> : null}</button>)}
    </div>
  );
}

/** Loading, error and empty states for a list, in one place. */
export function State({ loading, error, empty, emptyText, onRetry, children }) {
  if (error) return <div className="stack"><Alert>{error}</Alert>{onRetry && <button type="button" className="btn btn-ghost btn-small" onClick={onRetry}>Try again</button>}<Onward /></div>;
  if (loading) return <div className="lv-skel" aria-busy="true" aria-label="Loading"><div /><div /></div>;
  if (empty) return <section className="card stack center"><Icon name="info" size={24} /><span className="small muted">{emptyText}</span></section>;
  return children;
}

/** Run a save, show "Saving…", report the error inline, and say whether the work was saved. */
export function useSave() {
  const [busy, setBusy] = useState(''), [err, setErr] = useState(''), [ok, setOk] = useState('');
  const run = async (key, fn, done) => {
    setBusy(key); setErr(''); setOk('');
    try { const r = await fn(); if (done) setOk(done); return r; }
    catch (e) { setErr(e.message || 'Not saved. Try again.'); return null; }
    finally { setBusy(''); }
  };
  return { busy, err, ok, run, setErr, setOk };
}

export const confirmDo = (text) => window.confirm(text);

/** Download a file from the API with the person's sign-in (shows the server's own message when it is refused). */
export async function download(path, filename) {
  const headers = { 'X-Device-Id': deviceId() }; const t = tokenStore.get(), m = merchantStore.get();
  if (t) headers.Authorization = `Bearer ${t}`; if (m) headers['X-Merchant-Id'] = m;
  const res = await fetch(apiUrl(path), { headers });
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'Download failed. Try again.'); }
  const blob = await res.blob(), url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  return blob;
}
/** A blob URL for previewing a file (image, PDF, text) without saving it. */
export async function blobUrl(path) {
  const headers = {}; const t = tokenStore.get(); if (t) headers.Authorization = `Bearer ${t}`;
  const res = await fetch(apiUrl(path), { headers });
  if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'Could not open the file'); }
  return URL.createObjectURL(await res.blob());
}

/** Parts of Jamii an admin switched off for me (the server refuses them too). */
let flagsCache = null;
export function useFlags() {
  const [off, setOff] = useState(flagsCache || []);
  useEffect(() => { if (flagsCache) return; api('/flags/me').then((r) => { flagsCache = r.off || []; setOff(flagsCache); }).catch(() => { }); }, []);
  return (key) => !off.includes(key);
}

export const when = (d) => (d ? new Date(d).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
export const day = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00`).toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' }) : '');
export const size = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${Math.round(b / 1024)} KB` : `${b} B`);
export const words = (s) => String(s || '').replace(/_/g, ' ');
export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** A simple status chip with a colour for the usual words. */
export function Chip({ s }) {
  const tone = { ok: '#15803D', approved: '#15803D', resolved: '#15803D', received: '#15803D', yes: '#15803D', done: '#15803D', finished: '#15803D', accepted: '#15803D', check: '#D97706', waiting: '#D97706', maybe: '#D97706', in_progress: '#2563EB', in_transit: '#2563EB', open: '#2563EB', requested: '#2563EB', pending: '#6B7280', down: '#DC2626', rejected: '#DC2626', no: '#DC2626', cancelled: '#6B7280', closed: '#6B7280', withdrawn: '#6B7280' }[s];
  return <span className="pill" style={tone ? { background: `${tone}1A`, color: tone } : undefined}>{words(s)}</span>;
}

export function Row({ title, sub, right, onClick, to }) {
  const body = <><span className="grow" style={{ minWidth: 0 }}><b style={{ display: 'block' }}>{title}</b>{sub && <span className="small muted">{sub}</span>}</span>{right}</>;
  if (onClick) return <button type="button" className="list-row" onClick={onClick} style={{ width: '100%', textAlign: 'left', background: 'none', border: 0, cursor: 'pointer', color: 'inherit', alignItems: 'center', gap: 10 }}>{body}</button>;
  if (to) return <Link className="list-row" to={to} style={{ alignItems: 'center', gap: 10, color: 'inherit' }}>{body}</Link>;
  return <div className="list-row" style={{ alignItems: 'center', gap: 10 }}>{body}</div>;
}