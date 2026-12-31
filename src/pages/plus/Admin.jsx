// 70. NEW FILE: src/pages/plus/Admin.jsx
/**
 * Batch 15 + 16 —
 *   /activity        my whole account history in one searchable list, with export
 *   /admin/tools     feature switches (with reasons), background jobs (run again), security log search and export,
 *                    notices sent, and appeals from locked or suspended people
 */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Page, downloadCsv, useAsync } from '../../components/ui.jsx';
import { Chip, State, Tabs, useSave, when } from './kit.jsx';

export function Activity() {
  const [area, setArea] = useState(''), [q, setQ] = useState(''), [items, setItems] = useState([]), [next, setNext] = useState(null), [areas, setAreas] = useState({}), [state, setState] = useState({ loading: true, error: '' });
  const load = async (before) => {
    setState({ loading: true, error: '' });
    try {
      const r = await api(`/me/activity?${new URLSearchParams({ ...(area ? { area } : {}), ...(q.trim() ? { q: q.trim() } : {}), ...(before ? { before: String(before) } : {}) })}`);
      setItems((x) => (before ? [...x, ...r.items] : r.items)); setNext(r.next); setAreas(r.areas); setState({ loading: false, error: '' });
    } catch (e) { setState({ loading: false, error: e.message }); }
  };
  useEffect(() => { const t = setTimeout(() => load(), q ? 300 : 0); return () => clearTimeout(t); }, [area, q]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Page title="My activity" subtitle="Everything on your account, in one place" back="/settings">
      <div className="row wrap">
        <input className="input grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search my activity" aria-label="Search my activity" />
        <select value={area} onChange={(e) => setArea(e.target.value)} aria-label="Part of Jamii"><option value="">Everything</option>{Object.entries(areas).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button type="button" className="btn btn-ghost btn-small" disabled={!items.length} onClick={() => downloadCsv('my-jamii-activity', [['When', (x) => when(x.at)], ['Area', (x) => areas[x.area] || x.area], ['What', (x) => x.title], ['Details', (x) => x.body ?? '']], items)}>Export (Excel)</button>
      </div>
      <State loading={state.loading && !items.length} error={state.error} empty={!state.loading && !items.length} emptyText={q || area ? 'Nothing matches.' : 'Nothing yet.'} onRetry={() => load()}>
        <section className="card" style={{ padding: 6 }}>{items.map((x) => {
          const body = <span className="grow"><b>{x.title}</b><span className="small muted" style={{ display: 'block' }}>{areas[x.area] || x.area} · {when(x.at)}{x.body ? ` · ${x.body}` : ''}</span></span>;
          return x.link ? <Link key={x.id} to={x.link} className="list-row" style={{ color: 'inherit' }}>{body}</Link> : <div key={x.id} className="list-row">{body}</div>;
        })}</section>
        {next && <Btn variant="ghost" loading={state.loading} onClick={() => load(next)}>Show older</Btn>}
      </State>
    </Page>
  );
}

export function AdminTools() {
  const [params, setParams] = useSearchParams(), tab = params.get('tab') || 'flags';
  return (
    <Page title="Platform tools" subtitle="Jamii admin" back="/admin">
      <Tabs tabs={[['flags', 'Feature switches'], ['jobs', 'Background jobs'], ['audit', 'Security log'], ['notices', 'Notices'], ['appeals', 'Appeals']]} value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} />
      {tab === 'flags' && <Flags />}{tab === 'jobs' && <Jobs />}{tab === 'audit' && <Audit />}{tab === 'notices' && <Notices />}{tab === 'appeals' && <Appeals />}
    </Page>
  );
}

function Flags() {
  const d = useAsync(() => api('/admin/flags'), []), [note, setNote] = useState({}), s = useSave();
  const save = (f, on, audience) => s.run(f.key, async () => { await api(`/admin/flags/${f.key}`, { method: 'PUT', body: { on, audience, note: note[f.key] || undefined } }); setNote({ ...note, [f.key]: '' }); d.reload(); });
  return <State loading={d.loading} error={d.error} onRetry={d.reload}>
    <span className="small muted">Switching a part off stops it on the server for everyone except admins (so you can still test it). Write why, so the team knows when to switch it back.</span>
    <Alert>{s.err}</Alert>
    {d.data?.items.map((f) => <section key={f.key} className="card stack" style={{ gap: 6 }}>
      <div className="row wrap" style={{ alignItems: 'center' }}><b className="grow">{f.label}</b><Chip s={f.on ? (f.audience === 'everyone' ? 'ok' : 'check') : 'down'} /><span className="small muted">{f.on ? (f.audience === 'everyone' ? 'On for everyone' : `On for ${f.audience} only`) : 'Off'}</span></div>
      {f.note && <span className="small">Reason: {f.note}</span>}
      <div className="row wrap">
        <input className="input grow" value={note[f.key] || ''} onChange={(e) => setNote({ ...note, [f.key]: e.target.value })} maxLength={500} placeholder="Why are you changing this?" aria-label={`Reason for ${f.label}`} />
        {f.on ? <Btn variant="danger-soft" className="btn-small" loading={s.busy === f.key} disabled={!note[f.key]?.trim()} onClick={() => save(f, false, 'everyone')}>Switch off</Btn> : <Btn className="btn-small" loading={s.busy === f.key} onClick={() => save(f, true, 'everyone')}>Switch on</Btn>}
        {f.on && f.audience === 'everyone' && <Btn variant="ghost" className="btn-small" loading={s.busy === f.key} disabled={!note[f.key]?.trim()} onClick={() => save(f, true, 'admins')}>Admins only</Btn>}
      </div>
      {f.history.length > 0 && <details><summary className="small">History ({f.history.length})</summary>{f.history.map((h, i) => <div key={i} className="small muted">{when(h.at)} · {h.by || 'Admin'} · {h.on ? `on (${h.audience})` : 'off'}{h.note ? ` — ${h.note}` : ''}</div>)}</details>}
    </section>)}
  </State>;
}

function Jobs() {
  const d = useAsync(() => api('/admin/jobs'), []), s = useSave();
  const run = (j) => s.run(j.job, async () => { const r = await api(`/admin/jobs/${j.job}/run`, { method: 'POST', body: {} }); d.reload(); return r; }, 'Done');
  return <State loading={d.loading} error={d.error} onRetry={d.reload}>
    <Alert>{s.err}</Alert>{s.ok && <span className="small" role="status">✓ {s.ok}</span>}
    {d.data?.items.map((j) => <section key={j.job} className="card stack" style={{ gap: 6 }}>
      <div className="row wrap" style={{ alignItems: 'center' }}><b className="grow">{j.label}</b>{j.last ? <Chip s={j.last.ok ? 'ok' : 'down'} /> : <Chip s="pending" />}<Btn variant="ghost" className="btn-small" loading={s.busy === j.job} onClick={() => run(j)}>Run now</Btn></div>
      <span className="small muted">{j.last ? `Last run ${when(j.last.at)} · ${j.last.detail} · ${j.last.ms} ms` : 'Has not run yet (or had nothing to do)'}{j.failures ? ` · ${j.failures} recent failures` : ''}</span>
    </section>)}
  </State>;
}

function Audit() {
  const [q, setQ] = useState(''), [action, setAction] = useState(''), [items, setItems] = useState([]), [next, setNext] = useState(null), [st, setSt] = useState({ loading: true, error: '' });
  const load = async (before) => {
    setSt({ loading: true, error: '' });
    try { const r = await api(`/admin/audit?${new URLSearchParams({ ...(q.trim() ? { q: q.trim() } : {}), ...(action ? { action } : {}), ...(before ? { before: String(before) } : {}) })}`); setItems((x) => (before ? [...x, ...r.items] : r.items)); setNext(r.next); setSt({ loading: false, error: '' }); }
    catch (e) { setSt({ loading: false, error: e.message }); }
  };
  useEffect(() => { const t = setTimeout(() => load(), 300); return () => clearTimeout(t); }, [q, action]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <div className="row wrap">
      <input className="input grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search phone, name, id or details" aria-label="Search the security log" />
      <select value={action} onChange={(e) => setAction(e.target.value)} aria-label="Kind"><option value="">All kinds</option>{['auth.', 'admin.', 'client.', 'google.', 'media.', 'parental.'].map((a) => <option key={a} value={a}>{a.replace('.', '')}</option>)}</select>
      <button type="button" className="btn btn-ghost btn-small" disabled={!items.length} onClick={() => downloadCsv('jamii-security-log', [['When', (x) => x.at], ['Action', (x) => x.action], ['Person', (x) => x.user ?? ''], ['Phone', (x) => x.phone ?? ''], ['Entity', (x) => `${x.entity}:${x.entity_id}`], ['Details', (x) => x.meta ?? '']], items)}>Export (Excel)</button>
    </div>
    <State loading={st.loading && !items.length} error={st.error} empty={!st.loading && !items.length} emptyText="Nothing matches." onRetry={() => load()}>
      <section className="card" style={{ padding: 6 }}>{items.map((x) => <div key={x.id} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}><span><b>{x.action}</b> <span className="small muted">· {when(x.at)}</span></span><span className="small muted">{[x.user, x.phone, `${x.entity}:${x.entity_id}`, x.meta].filter(Boolean).join(' · ')}</span></div>)}</section>
      {next && <Btn variant="ghost" loading={st.loading} onClick={() => load(next)}>Show older</Btn>}
    </State>
  </>;
}

function Notices() {
  const d = useAsync(() => api('/admin/notices-stats'), []);
  return <State loading={d.loading} error={d.error} onRetry={d.reload}>{d.data && <>
    <section className="card row wrap" style={{ gap: 14 }}><span className="small"><b style={{ fontSize: 20 }}>{d.data.day}</b> last 24 hours</span><span className="small"><b style={{ fontSize: 20 }}>{d.data.week}</b> last 7 days</span><span className="small"><b style={{ fontSize: 20 }}>{d.data.unread_week}</b> not opened yet</span></section>
    <section className="card" style={{ padding: 6 }}><b style={{ display: 'block', padding: 8 }}>Most sent this week</b>{d.data.top.map((t) => <div key={t.title} className="list-row"><span className="grow">{t.title}</span><b>{t.n}</b></div>)}</section>
    {d.data.capped && <span className="small muted">Counted from the latest 5,000 notices.</span>}
  </>}</State>;
}

function Appeals() {
  const [status, setStatus] = useState('open'), d = useAsync(() => api(`/admin/appeals?status=${status}`), [status]), [reply, setReply] = useState({}), s = useSave();
  const answer = (x, st) => s.run(x.id + st, async () => { await api(`/admin/appeals/${x.id}`, { method: 'POST', body: { status: st, reply: reply[x.id] || undefined } }); d.reload(); });
  return <>
    <Tabs tabs={[['open', 'Open'], ['answered', 'Answered'], ['closed', 'Closed']]} value={status} onChange={setStatus} label="Status" />
    <Alert>{s.err}</Alert>
    <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="No appeals here." onRetry={d.reload}>
      {d.data?.items.map((x) => <section key={x.id} className="card stack" style={{ gap: 6 }}>
        <div className="row wrap"><b className="grow"><a href={`tel:+${x.phone}`}>+{x.phone}</a></b><span className="small muted">Account: {x.account} · {when(x.at)}</span></div>
        <span className="small" style={{ whiteSpace: 'pre-wrap' }}>{x.message}</span>
        {x.reply && <span className="small muted">Reply: {x.reply}</span>}
        {x.status !== 'closed' && <div className="row wrap"><input className="input grow" value={reply[x.id] || ''} onChange={(e) => setReply({ ...reply, [x.id]: e.target.value })} maxLength={1000} placeholder="Reply (shown to the person if they have an account)" aria-label="Reply" />
          <Btn className="btn-small" loading={s.busy === `${x.id}answered`} onClick={() => answer(x, 'answered')}>Answered</Btn><Btn variant="ghost" className="btn-small" loading={s.busy === `${x.id}closed`} onClick={() => answer(x, 'closed')}>Close</Btn></div>}
      </section>)}
    </State>
  </>;
}