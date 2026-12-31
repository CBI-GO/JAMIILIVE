// src/pages/admin/LeadersAdmin.jsx
/**
 * Admin screens for Leaders and Sounds.
 *   /admin/leaders  offer prizes for a list and period, see winners, mark a prize as given, fill "all time" once
 *   /admin/sounds   sounds people reported: listen, read the reports, keep it or take it down
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import { Alert, Btn, Empty, Field, Page, useAsync } from '../../components/ui.jsx';

const PRIZE_PERIODS = [['day', 'Today'], ['week', 'This week'], ['month', 'This month']];

function PrizeForm({ categories, prizes, onDone }) {
  const [category, setCategory] = useState(categories[0]?.id ?? 'creators'), [period, setPeriod] = useState('week');
  const current = prizes.find((p) => p.category === category && p.period === period);
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const save = async (on) => {
    setBusy(true); setErr(''); setMsg('');
    try {
      await api('/leaders/admin/prizes', { method: 'POST', body: { category, period, text: (text.trim() || current?.text || '').trim(), on } });
      setText(''); setMsg(on ? 'Prize saved. It shows on the Leaders page.' : 'Prize turned off.'); onDone();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <section className="card stack"><h3>Offer a prize</h3>
      <div className="row gap">
        <Field label="List"><select value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Period"><select value={period} onChange={(e) => setPeriod(e.target.value)}>{PRIZE_PERIODS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></Field>
      </div>
      {current && <p className="small muted">Now: “{current.text}” {current.on ? '(on)' : '(off)'}</p>}
      <Field label="Prize"><input placeholder="KSh 5,000 airtime for #1" value={text} maxLength={160} onChange={(e) => setText(e.target.value)} /></Field>
      <Alert>{err}</Alert><Alert kind="ok">{msg}</Alert>
      <div className="row gap">
        <Btn loading={busy} disabled={(text.trim() || current?.text || '').length < 3} onClick={() => save(true)}>Save prize</Btn>
        {current?.on && <Btn variant="ghost" loading={busy} onClick={() => save(false)}>Turn off</Btn>}
      </div>
    </section>
  );
}

function Award({ a, onDone }) {
  const [note, setNote] = useState(a.note ?? ''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const mark = async (rewarded) => {
    setBusy(true); setErr('');
    try { await api(`/leaders/admin/awards/${a.id}/rewarded`, { method: 'POST', body: { rewarded, note: note.trim() } }); onDone(); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <li className="card stack">
      <div className="row gap"><b className="grow">#{a.rank} {a.name}</b><span className="small muted">{a.label}</span></div>
      <span className="small muted">{a.category} · {a.value.toLocaleString()}{a.prize ? ` · Prize: ${a.prize}` : ''}</span>
      {a.rewarded ? (
        <div className="row gap"><span className="small">Prize given{a.note ? `: ${a.note}` : ''}</span><Btn variant="ghost" loading={busy} onClick={() => mark(false)}>Undo</Btn></div>
      ) : (
        <div className="row gap"><input className="grow" placeholder="How you sent it (optional)" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} /><Btn loading={busy} onClick={() => mark(true)}>Mark as given</Btn></div>
      )}
      <Alert>{err}</Alert>
    </li>
  );
}

export default function LeadersAdmin() {
  const cats = useAsync(() => api('/leaders/categories'), []), d = useAsync(() => api('/leaders/admin/awards'), []);
  const [show, setShow] = useState('waiting'), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const backfill = async () => {
    setBusy(true); setMsg('');
    try { const r = await api('/leaders/admin/backfill', { method: 'POST' }); setMsg(`Done. ${r.rows} all-time rows filled.`); } catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  const items = (d.data?.items ?? []).filter((a) => show === 'all' || !a.rewarded);
  return (
    <Page title="Leaders & rewards" back="/admin">
      <Alert>{cats.error || d.error}</Alert>
      {cats.data && d.data && <PrizeForm categories={cats.data.categories} prizes={d.data.prizes} onDone={d.reload} />}
      <section className="stack">
        <div className="row gap"><h3 className="grow">Winners</h3>
          <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)}><option value="waiting">Waiting for a prize</option><option value="all">All</option></select>
        </div>
        {!d.data ? <div className="tc-skel-list"><div /><div /><div /></div>
          : items.length ? <ul className="stack">{items.map((a) => <Award key={a.id} a={a} onDone={d.reload} />)}</ul>
          : <Empty>{show === 'waiting' ? 'Every winner has their prize.' : 'No winners yet.'}</Empty>}
      </section>
      <section className="card stack"><h3>All-time lists</h3>
        <p className="small muted">Fill “all time” from the likes, views, followers and sales Jamii already counted. Run it once after an update.</p>
        <Btn variant="ghost" loading={busy} onClick={backfill}>Fill all-time lists</Btn>
        <Alert kind="ok">{msg}</Alert>
      </section>
    </Page>
  );
}

function ReportedSound({ s, onDone }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const decide = async (keep) => {
    setBusy(true); setErr('');
    try { await api(`/sounds/${s.id}/decide`, { method: 'POST', body: { keep } }); onDone(); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <li className="card stack">
      <div className="row gap"><Link to={`/sounds/${s.id}`} className="grow"><b>{s.title}</b></Link><span className="small muted">{s.status === 'review' ? 'Hidden for review' : 'Still showing'}</span></div>
      <span className="small muted">By {s.by.name}{s.artist ? ` · ${s.artist}` : ''} · {s.uses} videos · added {fmtDate(s.created_at)}</span>
      <audio controls preload="none" src={s.url} className="w-full" />
      <ul className="small">{s.reports.map((r, i) => <li key={i}>“{r}”</li>)}</ul>
      <Alert>{err}</Alert>
      <div className="row gap"><Btn loading={busy} onClick={() => decide(true)}>Keep it</Btn><Btn variant="ghost" loading={busy} onClick={() => decide(false)}>Take it down</Btn></div>
    </li>
  );
}

export function SoundsAdmin() {
  const d = useAsync(() => api('/sounds/admin/review'), []);
  return (
    <Page title="Reported sounds" back="/admin">
      <Alert>{d.error}</Alert>
      {!d.data ? <div className="tc-skel-list"><div /><div /><div /></div>
        : d.data.items.length ? <ul className="stack">{d.data.items.map((s) => <ReportedSound key={s.id} s={s} onDone={d.reload} />)}</ul>
        : <Empty>No reported sounds. Nothing to check.</Empty>}
    </Page>
  );
}
