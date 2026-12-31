// 75. NEW FILE: src/pages/plus/Field.jsx
/**
 * Batch 14 —
 *   /field                   field work for a business: tasks, visits (saved on the phone when offline, sent once), review, summary
 *   /services                a citizen's requests to a public office; /services/r/:ref one request and its history
 *   /services/desk           the office's desk: status, public notes, staff-only notes, assign
 *   /events/:id/invites      the organiser's guest list, links and answers; /rsvp/:token the guest's answer page
 */
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, randomKey } from '../../api.js';
import { Alert, Btn, Field, Page, downloadCsv, useAsync, useDraft, DraftBar } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { Chip, State, Tabs, confirmDo, day, useSave, when, words } from './kit.jsx';

// ================= field work =================
const QKEY = 'tt_field_outbox';
const readQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
const writeQ = (q) => { try { localStorage.setItem(QKEY, JSON.stringify(q.slice(-100))); } catch { /* full */ } };

export function FieldWork() {
  const [params, setParams] = useSearchParams(), tab = params.get('tab') || 'tasks';
  const tasks = useAsync(() => api('/field/tasks'), []), manager = tasks.data?.manager;
  const [waiting, setWaiting] = useState(readQ()), s = useSave();
  // visits typed offline go out when the connection is back; the same offlineId means the server keeps one copy only
  const flush = async () => {
    const q = readQ(); if (!q.length || navigator.onLine === false) return;
    const left = [];
    for (const v of q) { try { await api('/field/visits', { method: 'POST', body: v, key: `fv${v.offlineId}`.slice(0, 80) }); } catch (e) { left.push({ ...v, error: e.message }); } }
    writeQ(left); setWaiting(left);
  };
  useEffect(() => { flush(); addEventListener('online', flush); return () => removeEventListener('online', flush); }, []);
  return (
    <Page title="Field work" subtitle={manager ? 'Tasks, visits and reviews' : 'My tasks and visits'} back="/merchant">
      <Tabs tabs={[['tasks', 'Tasks'], ['visits', 'Visits'], ['summary', 'Summary']]} value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} />
      {waiting.length > 0 && <div className="alert alert-info" role="status">{waiting.length} visit{waiting.length === 1 ? '' : 's'} saved on this phone, waiting for internet. {waiting.some((v) => v.error) && `Problem: ${waiting.find((v) => v.error).error}`} <button type="button" className="link" onClick={flush}>Send now</button></div>}
      <Alert>{s.err}</Alert>
      {tab === 'tasks' && <FieldTasks d={tasks} manager={manager} />}
      {tab === 'visits' && <FieldVisits manager={manager} tasks={tasks.data?.items || []} onQueued={() => setWaiting(readQ())} />}
      {tab === 'summary' && <FieldSummary />}
    </Page>
  );
}

function FieldTasks({ d, manager }) {
  const team = useAsync(() => (manager ? api('/field/team') : Promise.resolve({ items: [] })), [manager]), [f, setF] = useState(null), s = useSave();
  const make = (e) => { e.preventDefault(); s.run('make', async () => { await api('/field/tasks', { method: 'POST', body: { agentId: f.agentId, title: f.title, place: f.place || undefined, due: f.due || undefined, target: f.target ? Number(f.target) : undefined, details: f.details || undefined } }); setF(null); d.reload(); }); };
  const status = (x, st) => s.run(`${x.id}${st}`, async () => { await api(`/field/tasks/${x.id}`, { method: 'PATCH', body: { status: st } }); d.reload(); });
  return <>
    {manager && !f && <button type="button" className="btn btn-primary btn-small" onClick={() => setF({ agentId: '', title: '', place: '', due: '', target: '', details: '' })}>Give a task</button>}
    {f && <form className="card stack" onSubmit={make}>
      <Field label="To"><select value={f.agentId} onChange={(e) => setF({ ...f, agentId: e.target.value })} required><option value="">Choose a person</option>{team.data?.items.map((m) => <option key={m.id} value={m.id}>{m.name} · {m.role}</option>)}</select></Field>
      <Field label="Task"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={140} placeholder="e.g. Visit 10 shops in Kibra" required /></Field>
      <div className="grid-2"><Field label="Where"><input value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} maxLength={200} /></Field><Field label="By"><input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} /></Field></div>
      <div className="grid-2"><Field label="Target (visits)"><input type="number" min={1} value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></Field><Field label="Details"><input value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} maxLength={2000} /></Field></div>
      <div className="row"><Btn type="submit" loading={s.busy === 'make'} disabled={!f.agentId || f.title.trim().length < 2}>Give task</Btn><button type="button" className="btn btn-ghost" onClick={() => setF(null)}>Cancel</button></div>
      <Alert>{s.err}</Alert>
    </form>}
    <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText={manager ? 'No tasks yet. Give your field team their first task.' : 'No tasks for you yet.'} onRetry={d.reload}>
      <section className="card" style={{ padding: 6 }}>{d.data?.items.map((x) => <div key={x.id} className="list-row" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <span className="grow"><b>{x.title}</b><span className="small muted" style={{ display: 'block' }}>{[manager && x.agent, x.place, x.due && `by ${day(x.due)}`, `${x.visits}${x.target ? `/${x.target}` : ''} visits`].filter(Boolean).join(' · ')}</span></span>
        <Chip s={x.status} />
        {x.status === 'open' && <Btn variant="ghost" className="btn-small" loading={s.busy === `${x.id}done`} onClick={() => status(x, 'done')}>Mark done</Btn>}
        {manager && x.status === 'open' && <Btn variant="ghost" className="btn-small" loading={s.busy === `${x.id}cancelled`} onClick={() => confirmDo('Cancel this task?') && status(x, 'cancelled')}>Cancel</Btn>}
      </div>)}</section>
    </State>
  </>;
}

function FieldVisits({ manager, tasks, onQueued }) {
  const [review, setReview] = useState(manager ? 'waiting' : '');
  const d = useAsync(() => api(`/field/visits${review ? `?review=${review}` : ''}`), [review]);
  const [f, setF, draft] = useDraft('field:visit', { taskId: '', place: '', notes: '', count: '' }, { server: false }), [open, setOpen] = useState(false), [pos, setPos] = useState(null), s = useSave();
  const locate = () => navigator.geolocation?.getCurrentPosition((p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => s.setErr('Location is off. You can save the visit without it.'), { enableHighAccuracy: true, timeout: 10000 });
  const send = (e) => {
    e.preventDefault();
    const v = { taskId: f.taskId || undefined, place: f.place, notes: f.notes, count: f.count ? Number(f.count) : undefined, photos: [], ...(pos || {}), offlineId: `fv_${randomKey().slice(0, 24)}` };
    if (navigator.onLine === false) { writeQ([...readQ(), v]); draft.clear(); setF({ taskId: '', place: '', notes: '', count: '' }); setPos(null); setOpen(false); onQueued(); return; }
    const reset = () => { draft.clear(); setF({ taskId: '', place: '', notes: '', count: '' }); setPos(null); setOpen(false); };
    s.run('send', async () => { await api('/field/visits', { method: 'POST', body: v, key: v.offlineId }); reset(); d.reload(); return true; }, 'Visit saved')
      .then((r) => { if (r === null && navigator.onLine === false) { writeQ([...readQ(), v]); reset(); s.setErr(''); onQueued(); } }); // the connection dropped while sending: kept on the phone
  };
  const decide = (x, rv) => { const note = rv === 'rejected' ? window.prompt('Why is this visit not accepted?') : ''; if (rv === 'rejected' && !note) return; s.run(`${x.id}${rv}`, async () => { await api(`/field/visits/${x.id}/review`, { method: 'POST', body: { review: rv, note: note || undefined } }); d.reload(); }); };
  return <>
    {!open ? <button type="button" className="btn btn-primary btn-small" onClick={() => setOpen(true)}>Log a visit</button> : <form className="card stack" onSubmit={send}>
      <DraftBar draft={draft} what="visit" />
      {tasks.filter((t) => t.status === 'open').length > 0 && <Field label="For task"><select value={f.taskId} onChange={(e) => setF({ ...f, taskId: e.target.value })}><option value="">No task</option>{tasks.filter((t) => t.status === 'open').map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></Field>}
      <Field label="Where"><input value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} maxLength={200} placeholder="e.g. Mama Njeri's shop, Kibra" required /></Field>
      <Field label="What happened"><textarea rows={4} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={4000} required /></Field>
      <div className="grid-2"><Field label="How many (optional)"><input type="number" min={0} value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} /></Field>
        <Field label="Location"><button type="button" className="btn btn-ghost btn-small" onClick={locate}>{pos ? `✓ ${pos.lat.toFixed(4)}, ${pos.lng.toFixed(4)}` : 'Add my location'}</button></Field></div>
      <span className="small muted">No internet? Save it anyway: it stays on this phone and is sent once when you are back online.</span>
      <div className="row"><Btn type="submit" loading={s.busy === 'send'} disabled={f.place.trim().length < 2 || f.notes.trim().length < 2}>Save visit</Btn><button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Close</button></div>
      <Alert>{s.err}</Alert>
    </form>}
    {manager && <Tabs tabs={[['waiting', 'To review'], ['approved', 'Approved'], ['rejected', 'Not accepted'], ['', 'All']]} value={review} onChange={setReview} label="Review" />}
    {s.ok && <span className="small" role="status">✓ {s.ok}</span>}
    <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="No visits here." onRetry={d.reload}>
      <section className="card" style={{ padding: 6 }}>{d.data?.items.map((x) => <div key={x.id} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4 }}>
        <div className="row" style={{ alignItems: 'center' }}><b className="grow">{x.place}</b><Chip s={x.review} /></div>
        <span className="small">{x.notes}</span>
        <span className="small muted">{[manager && x.agent, x.task, x.count !== null && `${x.count} counted`, when(x.at), x.lat !== null && 'location saved', x.review_note && `“${x.review_note}”`].filter(Boolean).join(' · ')}</span>
        {manager && x.review === 'waiting' && <div className="row"><Btn className="btn-small" loading={s.busy === `${x.id}approved`} onClick={() => decide(x, 'approved')}>Approve</Btn><Btn variant="ghost" className="btn-small" loading={s.busy === `${x.id}rejected`} onClick={() => decide(x, 'rejected')}>Not accepted</Btn></div>}
      </div>)}</section>
    </State>
  </>;
}

function FieldSummary() {
  const d = useAsync(() => api('/field/summary'), []);
  return <State loading={d.loading} error={d.error} empty={!d.data?.agents.length} emptyText="No visits yet." onRetry={d.reload}>
    <section className="card" style={{ padding: 6, overflowX: 'auto' }}>
      <div className="row" style={{ justifyContent: 'flex-end' }}><button type="button" className="btn btn-ghost btn-small" onClick={() => downloadCsv('field-summary', [['Person', (a) => a.name], ['Today', (a) => a.today], ['7 days', (a) => a.week], ['Approved', (a) => a.approved], ['Waiting', (a) => a.waiting], ['Not accepted', (a) => a.rejected]], d.data.agents)}>Export (Excel)</button></div>
      <table style={{ width: '100%' }}><thead><tr><th style={{ textAlign: 'left' }}>Person</th><th>Today</th><th>7 days</th><th>Approved</th><th>Waiting</th><th>Not accepted</th></tr></thead>
        <tbody>{d.data?.agents.map((a) => <tr key={a.id}><td>{a.name}</td><td style={{ textAlign: 'center' }}>{a.today}</td><td style={{ textAlign: 'center' }}>{a.week}</td><td style={{ textAlign: 'center' }}>{a.approved}</td><td style={{ textAlign: 'center' }}>{a.waiting}</td><td style={{ textAlign: 'center' }}>{a.rejected}</td></tr>)}</tbody></table>
    </section>
  </State>;
}

// ================= public services =================
export function Services() {
  const orgs = useAsync(() => api('/services/orgs'), []), mine = useAsync(() => api('/services/requests/mine'), []);
  const [f, setF, draft] = useDraft('services:new', { merchantId: '', category: 'Roads', title: '', details: '', place: '' }), [open, setOpen] = useState(false), [sent, setSent] = useState(''), s = useSave();
  const send = (e) => { e.preventDefault(); s.run('send', async () => { const r = await api('/services/requests', { method: 'POST', body: { ...f, place: f.place || undefined } }); draft.clear(); setF({ merchantId: f.merchantId, category: 'Roads', title: '', details: '', place: '' }); setSent(r.ref); setOpen(false); mine.reload(); }); };
  return (
    <Page title="Public services" subtitle="Report a problem, follow it to the end" back="/">
      {sent && <div className="alert alert-info" role="status">Sent. Your reference is <b>{sent}</b>. You will get a notice each time it changes.</div>}
      {!open ? <button type="button" className="btn btn-primary" onClick={() => setOpen(true)} disabled={!orgs.data?.items.length}>Report a problem</button> : <form className="card stack" onSubmit={send}>
        <DraftBar draft={draft} what="request" />
        <Field label="Office"><select value={f.merchantId} onChange={(e) => setF({ ...f, merchantId: e.target.value })} required><option value="">Choose the office</option>{orgs.data?.items.map((o) => <option key={o.id} value={o.id}>{o.name}{o.location ? ` · ${o.location}` : ''}</option>)}</select></Field>
        <Field label="Kind of problem"><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{orgs.data?.categories.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="In a few words"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={140} placeholder="e.g. Burst water pipe" required /></Field>
        <Field label="Details"><textarea rows={4} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} maxLength={4000} placeholder="What, since when, how bad" required /></Field>
        <Field label="Where"><input value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} maxLength={200} placeholder="Road, estate or landmark" /></Field>
        <div className="row"><Btn type="submit" loading={s.busy === 'send'} disabled={!f.merchantId || f.title.trim().length < 4 || f.details.trim().length < 10}>Send</Btn><button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Close</button></div>
        <Alert>{s.err}</Alert>
      </form>}
      {orgs.data && !orgs.data.items.length && <span className="small muted">No public office takes requests on Jamii yet.</span>}
      <h3 style={{ margin: '6px 4px 0' }}>My requests</h3>
      <State loading={mine.loading} error={mine.error} empty={!mine.data?.items.length} emptyText="Requests you send show here with every step." onRetry={mine.reload}>
        <section className="card" style={{ padding: 6 }}>{mine.data?.items.map((x) => <Link key={x.id} to={`/services/r/${x.ref}`} className="list-row" style={{ color: 'inherit', alignItems: 'center', gap: 8 }}><span className="grow"><b>{x.ref} · {x.title}</b><span className="small muted" style={{ display: 'block' }}>{x.office} · {x.category} · updated {when(x.updated_at)}</span></span><Chip s={x.status} /></Link>)}</section>
      </State>
    </Page>
  );
}

export function ServiceRequest() {
  const { ref } = useParams(), d = useAsync(() => api(`/services/requests/${encodeURIComponent(ref)}`), [ref]), x = d.data?.request;
  return (
    <Page title={x ? `${x.ref}` : 'Request'} subtitle={x?.office || 'Public services'} back="/services">
      <State loading={d.loading} error={d.error} onRetry={d.reload}>{x && <>
        <section className="card stack" style={{ gap: 6 }}><div className="row" style={{ alignItems: 'center' }}><b className="grow">{x.title}</b><Chip s={x.status} /></div><span className="small">{x.details}</span><span className="small muted">{x.category}{x.place ? ` · ${x.place}` : ''} · sent {when(x.created_at)}</span></section>
        <section className="card"><b>What happened</b><ol style={{ margin: '6px 0 0', paddingLeft: 18 }}>{x.history.map((h, i) => <li key={i} className="small"><b>{words(h.status)}</b> · {when(h.at)}{h.note ? ` — ${h.note}` : ''}</li>)}</ol></section>
      </>}</State>
    </Page>
  );
}

export function ServiceDesk() {
  const [params, setParams] = useSearchParams(), status = params.get('status') || '', mine = params.get('mine') === '1', [q, setQ] = useState('');
  const d = useAsync(() => api(`/services/desk?${new URLSearchParams({ ...(status ? { status } : {}), ...(mine ? { mine: '1' } : {}), ...(q.trim() ? { q: q.trim() } : {}) })}`), [status, mine, q]);
  const [open, setOpen] = useState(null);
  const set = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  return (
    <Page title="Requests desk" subtitle="Public services" back="/merchant">
      <div className="row wrap">
        <input className="input grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by reference, words or place" aria-label="Search requests" />
        <select value={status} onChange={(e) => set('status', e.target.value)} aria-label="Status"><option value="">All</option>{['received', 'in_progress', 'resolved', 'closed', 'rejected'].map((x) => <option key={x} value={x}>{words(x)}{d.data?.counts?.[x] ? ` (${d.data.counts[x]})` : ''}</option>)}</select>
        <label className="row small"><input type="checkbox" checked={mine} onChange={(e) => set('mine', e.target.checked ? '1' : '')} /> Given to me</label>
        <button type="button" className="btn btn-ghost btn-small" disabled={!d.data?.items.length} onClick={() => downloadCsv('requests', [['Reference', (x) => x.ref], ['Title', (x) => x.title], ['Category', (x) => x.category], ['Place', (x) => x.place ?? ''], ['Status', (x) => x.status], ['Citizen', (x) => x.citizen ?? ''], ['Assigned', (x) => x.assignee ?? ''], ['Sent', (x) => when(x.created_at)]], d.data.items)}>Export (Excel)</button>
      </div>
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="No requests here." onRetry={d.reload}>
        <section className="card" style={{ padding: 6 }}>{d.data?.items.map((x) => <button key={x.id} type="button" className="list-row" onClick={() => setOpen(x)} style={{ width: '100%', textAlign: 'left', background: 'none', border: 0, cursor: 'pointer', color: 'inherit', alignItems: 'center', gap: 8 }}>
          <span className="grow"><b>{x.ref} · {x.title}</b><span className="small muted" style={{ display: 'block' }}>{x.category}{x.place ? ` · ${x.place}` : ''} · {x.citizen} · {when(x.updated_at)}{x.assignee ? ` · ${x.assignee}` : ''}</span></span><Chip s={x.status} />
        </button>)}</section>
      </State>
      {open && <DeskSheet x={open} onClose={() => setOpen(null)} onChanged={() => { d.reload(); setOpen(null); }} />}
    </Page>
  );
}
function DeskSheet({ x, onClose, onChanged }) {
  const [st, setSt] = useState(x.status), [note, setNote] = useState(''), [staff, setStaff] = useState(''), s = useSave();
  const team = useAsync(() => api('/field/team').catch(() => ({ items: [] })), []);
  const save = () => s.run('st', async () => { await api(`/services/desk/${x.id}/status`, { method: 'POST', body: { status: st, note: note || undefined } }); onChanged(); });
  const addNote = () => s.run('note', async () => { await api(`/services/desk/${x.id}/note`, { method: 'POST', body: { text: staff } }); onChanged(); });
  const assign = (userId) => s.run('as', async () => { await api(`/services/desk/${x.id}/assign`, { method: 'POST', body: { userId: userId || null } }); onChanged(); });
  const closed = ['closed', 'rejected'].includes(x.status);
  return <Sheet title={`${x.ref} · ${x.title}`} onClose={onClose}>
    <div className="stack" style={{ maxHeight: '75vh', overflowY: 'auto' }}>
      <span className="small">{x.details}</span>
      <ol className="small muted" style={{ margin: 0, paddingLeft: 18 }}>{x.history.map((h, i) => <li key={i}>{words(h.status)} · {when(h.at)}{h.note ? ` — ${h.note}` : ''}</li>)}</ol>
      {!closed && <><Field label="Status"><select value={st} onChange={(e) => setSt(e.target.value)}>{['received', 'in_progress', 'resolved', 'closed', 'rejected'].map((k) => <option key={k} value={k}>{words(k)}</option>)}</select></Field>
        <Field label="Message to the citizen" hint="The citizen sees this"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
        <Btn loading={s.busy === 'st'} disabled={st === x.status && !note.trim()} onClick={save}>Update and tell the citizen</Btn></>}
      <div className="alert alert-info stack" style={{ gap: 4 }}><b>Staff notes — never shown to the citizen</b>
        {x.staff_notes.map((n, i) => <span key={i} className="small">{n.text} <span className="muted">— {n.by}, {when(n.at)}</span></span>)}
        <div className="row"><input className="input grow" value={staff} onChange={(e) => setStaff(e.target.value)} maxLength={2000} placeholder="Note for the team" aria-label="Staff note" /><Btn className="btn-small" loading={s.busy === 'note'} disabled={!staff.trim()} onClick={addNote}>Add</Btn></div>
      </div>
      {team.data?.items.length > 0 && <Field label="Give to"><select value={x.assignee_id || ''} onChange={(e) => assign(e.target.value)}><option value="">Nobody</option>{team.data.items.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>}
      <Alert>{s.err}</Alert>
    </div>
  </Sheet>;
}

// ================= event invitations =================
export function EventInvites() {
  const { id } = useParams(), d = useAsync(() => api(`/events/${id}/invites`), [id]);
  const [rows, setRows] = useState(''), [cat, setCat] = useState('Guest'), [links, setLinks] = useState([]), [filter, setFilter] = useState(''), s = useSave();
  const add = (e) => {
    e.preventDefault();
    // one guest per line: "Name, phone, seat"
    const guests = rows.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((x) => x[0]?.length >= 2).map(([name, phone, seat]) => ({ name, phone: phone || undefined, seat: seat || undefined, category: cat || 'Guest' }));
    if (!guests.length) { s.setErr('Write at least one guest name'); return; }
    s.run('add', async () => { const r = await api(`/events/${id}/invites`, { method: 'POST', body: { guests } }); setLinks(r.items); setRows(''); d.reload(); });
  };
  const relink = (x) => s.run(x.id, async () => { const r = await api(`/events/${id}/invites/${x.id}/link`, { method: 'POST', body: {} }); setLinks([{ id: x.id, name: x.name, url: r.url }]); });
  const del = (x) => confirmDo(`Remove ${x.name} from the guest list?`) && s.run(x.id, async () => { await api(`/events/${id}/invites/${x.id}`, { method: 'DELETE' }); d.reload(); });
  const shareText = (l) => `You are invited to ${d.data?.event.title}. Please answer here: ${l.url}`;
  const shown = (d.data?.items || []).filter((x) => !filter || x.rsvp === filter || x.category === filter);
  return (
    <Page title="Invitations" subtitle={d.data?.event.title || 'Event'} back={`/events/${id}`}>
      <State loading={d.loading && !d.data} error={d.error} onRetry={d.reload}>{d.data && <>
        <section className="card row wrap" style={{ gap: 14 }}>
          {[['Invited', d.data.summary.invited], ['Coming', d.data.summary.yes], ['Maybe', d.data.summary.maybe], ['Not coming', d.data.summary.no], ['No answer', d.data.summary.pending], ['People coming', d.data.summary.people_coming]].map(([l, n]) => <span key={l} className="small"><b style={{ fontSize: 20 }}>{n}</b> {l}</span>)}
        </section>
        <form className="card stack" onSubmit={add}>
          <Field label="Add guests" hint="One per line: name, phone (optional), seat (optional)"><textarea rows={4} value={rows} onChange={(e) => setRows(e.target.value)} placeholder={'Aunt Rose, 0712 345 678, Table 1\nPeter Otieno'} /></Field>
          <Field label="Guest category"><input value={cat} onChange={(e) => setCat(e.target.value)} maxLength={30} list="inv-cats" /><datalist id="inv-cats">{[...new Set(['Guest', 'Family', 'VIP', 'Speaker', 'Press', ...Object.keys(d.data.categories)])].map((c) => <option key={c} value={c} />)}</datalist></Field>
          <Btn type="submit" loading={s.busy === 'add'} disabled={!rows.trim()}>Add and make links</Btn>
        </form>
        <Alert>{s.err}</Alert>
        {links.length > 0 && <section className="card stack"><b>Send each guest their own link (shown only now)</b>{links.map((l) => <div key={l.id} className="row wrap" style={{ alignItems: 'center' }}><span className="grow small"><b>{l.name}</b> · {l.url}</span>
          <a className="btn btn-small btn-primary" href={`https://wa.me/?text=${encodeURIComponent(shareText(l))}`} target="_blank" rel="noreferrer noopener">WhatsApp</a>
          <a className="btn btn-small btn-ghost" href={`sms:?&body=${encodeURIComponent(shareText(l))}`}>SMS</a>
          <button type="button" className="btn btn-small btn-ghost" onClick={() => navigator.clipboard?.writeText(shareText(l))}>Copy</button></div>)}</section>}
        <div className="row wrap">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Show"><option value="">Everyone</option>{['yes', 'maybe', 'no', 'pending'].map((k) => <option key={k} value={k}>{words(k)}</option>)}{Object.keys(d.data.categories).map((c) => <option key={c} value={c}>{c}</option>)}</select>
          <button type="button" className="btn btn-ghost btn-small" disabled={!shown.length} onClick={() => downloadCsv('guest-list', [['Name', (x) => x.name], ['Phone', (x) => x.phone ?? ''], ['Category', (x) => x.category], ['Seat', (x) => x.seat ?? ''], ['Answer', (x) => x.rsvp], ['Extra guests', (x) => x.guests], ['Note', (x) => x.note ?? '']], shown)}>Export (Excel)</button>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => window.print()}>Print</button>
        </div>
        <section className="card" style={{ padding: 6 }}>{shown.map((x) => <div key={x.id} className="list-row" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="grow"><b>{x.name}</b><span className="small muted" style={{ display: 'block' }}>{[x.category, x.seat && `seat ${x.seat}`, x.phone, x.guests ? `+${x.guests}` : '', x.note && `“${x.note}”`, x.responded_at && `answered ${when(x.responded_at)}`].filter(Boolean).join(' · ')}</span></span>
          <Chip s={x.rsvp} /><Btn variant="ghost" className="btn-small" loading={s.busy === x.id} onClick={() => relink(x)}>New link</Btn><button type="button" className="btn btn-danger-soft btn-small" onClick={() => del(x)} aria-label={`Remove ${x.name}`}>✕</button>
        </div>)}{!shown.length && <p className="small muted" style={{ padding: 10 }}>No guests here yet.</p>}</section>
      </>}</State>
    </Page>
  );
}

export function Rsvp() {
  const { token } = useParams(), d = useAsync(() => api(`/rsvp/${encodeURIComponent(token)}`), [token]);
  const [guests, setGuests] = useState(0), [note, setNote] = useState(''), [done, setDone] = useState(''), s = useSave();
  useEffect(() => { if (d.data) { setGuests(d.data.invite.guests); setNote(d.data.invite.note || ''); } }, [d.data]);
  const answer = (rsvp) => s.run(rsvp, async () => { await api(`/rsvp/${encodeURIComponent(token)}`, { method: 'POST', body: { rsvp, guests: Number(guests) || 0, note: note || undefined } }); setDone(rsvp); d.reload(); });
  const e = d.data?.event, inv = d.data?.invite, closed = e && (e.status !== 'active' || new Date(e.starts_at) < new Date());
  return (
    <Page title={e?.title || 'Invitation'} subtitle="You are invited" back="/" nav={false}>
      <State loading={d.loading} error={d.error}>{e && <>
        {e.cover && <img src={e.cover} alt="" style={{ width: '100%', maxHeight: 260, objectFit: 'cover', borderRadius: 14 }} />}
        <section className="card stack" style={{ gap: 6 }}>
          <b style={{ fontSize: 18 }}>Dear {inv.name},</b>
          <span>{when(e.starts_at)}{e.venue ? ` · ${e.venue}` : ''}</span>
          <span className="small muted">{inv.category}{inv.seat ? ` · your seat: ${inv.seat}` : ''}</span>
        </section>
        {closed ? <div className="alert alert-info">Answers are closed for this event.</div> : <section className="card stack">
          <b>Will you come?</b>
          <Field label="People coming with you"><input type="number" min={0} max={10} value={guests} onChange={(ev) => setGuests(ev.target.value)} /></Field>
          <Field label="Message for the host (optional)"><input value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={300} /></Field>
          <div className="row wrap">{[['yes', 'Yes, I will come'], ['maybe', 'Maybe'], ['no', 'Sorry, I cannot']].map(([k, l]) => <Btn key={k} variant={inv.rsvp === k ? 'primary' : 'ghost'} loading={s.busy === k} onClick={() => answer(k)}>{l}</Btn>)}</div>
          {(done || inv.rsvp !== 'pending') && <span className="small" role="status">✓ Your answer: <b>{words(done || inv.rsvp)}</b>. You can change it until the event starts.</span>}
          <Alert>{s.err}</Alert>
        </section>}
      </>}</State>
    </Page>
  );
}