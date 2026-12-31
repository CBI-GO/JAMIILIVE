/** The owner's view of CBI: what people like (totals only), how adverts do, the stations it reads, and two settings. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { ago } from '../../components/Feed.jsx';
import { Alert, Page, useAsync } from '../../components/ui.jsx';
import { styleOf } from '../../home/styles.js';
import '../../components/why.css';
import '../myhome.css';

const Bars = ({ l }) => { const top = Math.max(1, ...l.map((x) => x.n)); return <div className="cb-bars">{l.slice(0, 10).map((x) => <div key={x.id}><span>{x.name || x.id}</span><i><u style={{ width: `${(x.n / top) * 100}%` }} /></i><em>{x.n}</em></div>)}</div>; };
const word = (a) => (a.seen < 100 ? 'Too early to say' : a.good >= 60 ? 'Doing well' : a.good >= 25 ? 'Normal' : 'Few people open it');
export default function CbiAdmin() {
  const d = useAsync(() => api('/cbi/admin'), []), [err, setErr] = useState(''), x = d.data, seen = x?.ads.reduce((n, a) => n + a.seen, 0) || 0, taps = x?.ads.reduce((n, a) => n + a.taps, 0) || 0;
  const set = async (body) => { setErr(''); try { await api('/cbi/admin', { method: 'PUT', body }); await d.reload(); } catch (e) { setErr(e.message); } };
  return <Page title="CBI" subtitle="Admin" back="/admin"><div className="mh"><Alert>{err || d.error}</Alert>{!x && !d.error && <span className="spinner" />}{x && <>
    <div className="cb-nums"><span><b>{x.people}</b><small>chose their Home</small></span><span><b>{seen}</b><small>adverts seen</small></span><span><b>{seen ? `${Math.round((taps / seen) * 1000) / 10}%` : '0%'}</b><small>opened</small></span></div>
    <section className="card stack"><h3>What people like</h3>{x.likes.length ? <Bars l={x.likes} /> : <p className="muted">This shows when 5 or more people like the same thing. You never see one person.</p>}</section>
    {x.picks.length > 0 && <section className="card stack"><h3>What they chose</h3><Bars l={x.picks} /></section>}
    {x.styles.length > 0 && <section className="card stack"><h3>Home styles</h3><Bars l={x.styles.map((s) => ({ ...s, name: styleOf(s.id).name }))} /></section>}
    <section className="card stack"><h3>Rules</h3>
      <label className="sw"><span>One advert, one person<small>The most times in one day</small></span><select value={x.rules.cap} onChange={(e) => set({ cap: Number(e.target.value) })} aria-label="The most times in one day">{[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{n === 1 ? 'Once' : `${n} times`}</option>)}</select></label>
      <label className="sw"><span>Something new<small>So nobody sees only one subject</small></span><select value={x.rules.every} onChange={(e) => set({ every: Number(e.target.value) })} aria-label="Something new">{[4, 6, 8, 10, 15, 20].map((n) => <option key={n} value={n}>Every {n} cards</option>)}</select></label></section>
    <section className="card"><h3>Adverts running</h3>{!x.ads.length && <p className="muted">No adverts are running. <Link to="/admin/adverts">See what waits</Link></p>}{x.ads.map((a, i) => <div key={i} className="cb-row"><span><b>{a.title}</b><small>{a.place} · seen {a.seen} · opened {a.taps}{a.hidden > 0 && ` · hidden by ${a.hidden}`}</small></span><small>{word(a)}</small></div>)}</section>
    <section className="card"><h3>Stations it reads</h3><p className="muted">{x.clips_at ? `Last look: ${ago(x.clips_at)}.` : 'It has not looked yet.'} Switch one off and its clips are gone at once.</p>{x.sources.map((s) => <label key={s.id} className="sw cb-row"><span>{s.name}<small>{s.clips ? `${s.clips} ${s.clips === 1 ? 'clip' : 'clips'}, newest ${ago(s.last)}` : 'No new clips'}</small></span><input type="checkbox" checked={s.on} onChange={(e) => set({ source: { id: s.id, on: e.target.checked } })} aria-label={s.name} /></label>)}</section></>}</div></Page>;
}
