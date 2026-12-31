// 83. NEW FILE: src/pages/plus/Travel.jsx
/**
 * Batch 9 — GetGo trip plans (/getgo/plans, /getgo/plans/:id), the shared view of a plan (/plan/:token, no sign-in needed),
 * and saved places and parcel recipients (/getgo/places).
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync, useDraft, DraftBar } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { State, Tabs, confirmDo, day, newId, useSave, when } from './kit.jsx';

const KINDS = [['travel', '🚌 Travel'], ['stay', '🏨 Stay'], ['place', '📍 Place to visit'], ['reminder', '⏰ Reminder'], ['document', '📄 Document'], ['note', '📝 Note']];
const kindLabel = (k) => KINDS.find((x) => x[0] === k)?.[1] || k;

export function TripPlans() {
  const d = useAsync(() => api('/getgo/plans'), []), nav = useNavigate();
  const [f, setF] = useState({ title: '', from: '', to: '', startDate: '', endDate: '' }), [open, setOpen] = useState(false), s = useSave();
  const make = (e) => { e.preventDefault(); s.run('make', async () => { const r = await api('/getgo/plans', { method: 'POST', body: { title: f.title, from: f.from || null, to: f.to || null, startDate: f.startDate || null, endDate: f.endDate || null } }); nav(`/getgo/plans/${r.plan.id}`); }); };
  return (
    <Page title="Trip plans" subtitle="GetGo" back="/getgo">
      {!open ? <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>Plan a trip</button> : (
        <form className="card stack" onSubmit={make}>
          <Field label="Trip name"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={80} placeholder="e.g. Mombasa for Christmas" required /></Field>
          <div className="grid-2"><Field label="From"><input value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} maxLength={80} placeholder="Nairobi" /></Field><Field label="To"><input value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} maxLength={80} placeholder="Mombasa" /></Field></div>
          <div className="grid-2"><Field label="Leaving"><input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field><Field label="Coming back"><input type="date" value={f.endDate} min={f.startDate || undefined} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field></div>
          <div className="row"><Btn type="submit" loading={s.busy === 'make'} disabled={f.title.trim().length < 2}>Make the plan</Btn><button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button></div>
          <Alert>{s.err}</Alert>
        </form>
      )}
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="Keep travel, stays, places, reminders and documents for a trip in one plan, and share it with family." onRetry={d.reload}>
        <section className="card" style={{ padding: 6 }}>{d.data?.items.map((p) => <Link key={p.id} to={`/getgo/plans/${p.id}`} className="list-row" style={{ color: 'inherit', alignItems: 'center', gap: 8 }}>
          <span className="grow"><b>{p.title}</b><span className="small muted" style={{ display: 'block' }}>{[p.from && p.to ? `${p.from} → ${p.to}` : p.to || p.from, p.start_date && `${day(p.start_date)}${p.end_date ? ` – ${day(p.end_date)}` : ''}`, `${p.items.length} step${p.items.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}</span></span>
        </Link>)}</section>
      </State>
      <Link to="/getgo/places" className="btn btn-ghost btn-small">Saved places and parcel recipients</Link>
    </Page>
  );
}

export function TripPlan() {
  const { id } = useParams(), nav = useNavigate(), d = useAsync(() => api(`/getgo/plans/${id}`), [id]);
  const [items, setItems, draft] = useDraft(`trip:${id}`, null, { server: false });
  const [edit, setEdit] = useState(null), [link, setLink] = useState(''), s = useSave();
  const plan = d.data?.plan;
  useEffect(() => { if (plan) draft.setBase(plan.items); }, [plan]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = items || plan?.items || [];
  const dirty = plan && items && JSON.stringify(items) !== JSON.stringify(plan.items);
  const save = (next = list) => s.run('save', async () => { const r = await api(`/getgo/plans/${id}`, { method: 'PATCH', body: { items: next } }); draft.clear(); draft.setBase(r.plan.items); await d.reload(); }, 'Saved');
  const toggle = (x) => { const next = list.map((i) => (i.id === x.id ? { ...i, done: !i.done } : i)); setItems(next); save(next); };
  const share = () => s.run('share', async () => { const r = await api(`/getgo/plans/${id}/shares`, { method: 'POST', body: { label: 'Shared link' } }); setLink(r.url); d.reload(); });
  const revoke = (sh) => confirmDo('Turn this link off? Anyone who has it will no longer see the plan.') && s.run(`r${sh.id}`, async () => { await api(`/getgo/plans/${id}/shares/${sh.id}`, { method: 'DELETE' }); d.reload(); });
  const remove = () => confirmDo(`Delete the plan “${plan.title}”? Shared links stop working.`) && s.run('del', async () => { await api(`/getgo/plans/${id}`, { method: 'DELETE' }); nav('/getgo/plans', { replace: true }); });
  const byDay = list.reduce((m, i) => { const k = i.day || ''; (m[k] = m[k] || []).push(i); return m; }, {});
  return (
    <Page title={plan?.title || 'Trip plan'} subtitle={plan ? [plan.from && plan.to ? `${plan.from} → ${plan.to}` : plan.to, plan.start_date && day(plan.start_date)].filter(Boolean).join(' · ') || 'GetGo' : 'GetGo'} back="/getgo/plans">
      <State loading={d.loading && !plan} error={d.error} onRetry={d.reload}>{plan && <>
        <DraftBar draft={draft} what="change to this plan" />
        <div className="row wrap">
          <button type="button" className="btn btn-primary btn-small" onClick={() => setEdit({ id: newId(), kind: 'travel', title: '', day: plan.start_date || '', time: '', note: '', link: '' })}>Add a step</button>
          {dirty && <Btn className="btn-small" loading={s.busy === 'save'} onClick={() => save()}>Save changes</Btn>}
          <Link className="btn btn-ghost btn-small" to="/getgo">Find travel</Link><Link className="btn btn-ghost btn-small" to="/getgo/stays">Find a stay</Link>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => window.print()}>Print</button>
        </div>
        <Alert>{s.err}</Alert>{s.ok && !dirty && <span className="small" role="status">✓ {s.ok}</span>}
        {!list.length && <section className="card small muted">Add your bus or flight, where you will stay, places to see, and reminders like “carry ID”.</section>}
        {Object.keys(byDay).sort((a, b) => (a || '9999').localeCompare(b || '9999')).map((k) => <section key={k || 'none'} className="card" style={{ padding: 6 }}>
          <b style={{ display: 'block', padding: '6px 10px' }}>{k ? day(k) : 'Any day'}</b>
          {byDay[k].map((x) => <div key={x.id} className="list-row" style={{ alignItems: 'center', gap: 10, opacity: x.done ? 0.6 : 1 }}>
            <input type="checkbox" checked={!!x.done} onChange={() => toggle(x)} aria-label={`Done: ${x.title}`} style={{ width: 20, height: 20 }} />
            <button type="button" className="grow" onClick={() => setEdit(x)} style={{ textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit' }}>
              <b style={{ textDecoration: x.done ? 'line-through' : 'none' }}>{x.time ? `${x.time} · ` : ''}{x.title}</b><span className="small muted" style={{ display: 'block' }}>{kindLabel(x.kind)}{x.note ? ` · ${x.note}` : ''}</span>
            </button>
            {x.link && (x.link.startsWith('/') ? <Link to={x.link} className="btn btn-ghost btn-small">Open</Link> : <a href={x.link} target="_blank" rel="noreferrer noopener" className="btn btn-ghost btn-small">Open</a>)}
          </div>)}
        </section>)}
        <section className="card stack">
          <b>Share this plan</b>
          <span className="small muted">People with the link can see the steps (not your documents' details) without signing in. Turn a link off at any time.</span>
          <Btn variant="ghost" className="btn-small" loading={s.busy === 'share'} onClick={share}>Make a share link</Btn>
          {link && <div className="row wrap"><input className="input grow" readOnly value={link} aria-label="Share link" onFocus={(e) => e.target.select()} /><button type="button" className="btn btn-small btn-primary" onClick={() => navigator.share ? navigator.share({ title: plan.title, url: link }).catch(() => { }) : navigator.clipboard?.writeText(link)}>Share</button></div>}
          {d.data.shares.map((sh) => <div key={sh.id} className="row small" style={{ alignItems: 'center' }}><span className="grow">{sh.label || 'Link'} · made {when(sh.created_at)} · opened {sh.opened} time{sh.opened === 1 ? '' : 's'}</span>{sh.revoked ? <span className="muted">Off</span> : <button type="button" className="btn btn-ghost btn-small" onClick={() => revoke(sh)}>Turn off</button>}</div>)}
        </section>
        <button type="button" className="btn btn-danger-soft btn-small" onClick={remove}>Delete this plan</button>
      </>}</State>
      {edit && <StepSheet x={edit} isNew={!list.some((i) => i.id === edit.id)} onClose={() => setEdit(null)}
        onSave={(x) => { const next = list.some((i) => i.id === x.id) ? list.map((i) => (i.id === x.id ? x : i)) : [...list, x]; setItems(next); setEdit(null); save(next); }}
        onDelete={(x) => { const next = list.filter((i) => i.id !== x.id); setItems(next); setEdit(null); save(next); }} />}
    </Page>
  );
}

function StepSheet({ x, isNew, onClose, onSave, onDelete }) {
  const [f, setF] = useState({ ...x, day: x.day || '', time: x.time || '', note: x.note || '', link: x.link || '' }), set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const linkOk = !f.link || f.link.startsWith('/') || /^https:\/\//i.test(f.link);
  return <Sheet title={isNew ? 'Add a step' : 'Step'} onClose={onClose}>
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave({ ...f, day: f.day || null, time: f.time || null, note: f.note || null, link: f.link || null }); }}>
      <div className="row wrap" role="radiogroup" aria-label="Kind">{KINDS.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={`chip ${f.kind === k ? 'on' : ''}`} onClick={() => setF({ ...f, kind: k })}>{l}</button>)}</div>
      <Field label="What"><input value={f.title} onChange={set('title')} maxLength={140} placeholder="e.g. SGR Madaraka Express 8:00" required /></Field>
      <div className="grid-2"><Field label="Day"><input type="date" value={f.day} onChange={set('day')} /></Field><Field label="Time"><input type="time" value={f.time} onChange={set('time')} /></Field></div>
      <Field label="Notes"><textarea rows={3} maxLength={1000} value={f.note} onChange={set('note')} placeholder={f.kind === 'document' ? 'e.g. ticket number (others never see this)' : ''} /></Field>
      <Field label="Link (optional)" hint="A Jamii page like /tickets/…, or an https address"><input value={f.link} onChange={set('link')} maxLength={400} /></Field>
      {!linkOk && <Alert>Links must start with / or https://</Alert>}
      <div className="row"><Btn type="submit" disabled={!f.title.trim() || !linkOk} className="grow">Save</Btn>{!isNew && <button type="button" className="btn btn-danger-soft" onClick={() => onDelete(x)}>Delete</button>}</div>
    </form>
  </Sheet>;
}

/** /plan/:token — a plan someone shared. Works without signing in; disappears the moment the link is turned off. */
export function SharedTrip() {
  const { token } = useParams(), d = useAsync(() => api(`/getgo/shared/${encodeURIComponent(token)}`), [token]);
  const p = d.data?.plan;
  return (
    <Page title={p?.title || 'Shared trip'} subtitle={d.data ? `Shared by ${d.data.shared_by}` : 'GetGo'} back="/" nav={false}>
      <State loading={d.loading} error={d.error}>{p && <>
        <section className="card small">{[p.from && p.to ? `${p.from} → ${p.to}` : p.to, p.start_date && `${day(p.start_date)}${p.end_date ? ` – ${day(p.end_date)}` : ''}`].filter(Boolean).join(' · ')}</section>
        <section className="card" style={{ padding: 6 }}>{p.items.map((x) => <div key={x.id} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}><b>{x.day ? `${day(x.day)} ` : ''}{x.time || ''} {x.title}{x.done ? ' ✓' : ''}</b><span className="small muted">{kindLabel(x.kind)}{x.note ? ` · ${x.note}` : ''}</span></div>)}{!p.items.length && <p className="small muted">No steps yet.</p>}</section>
        <Link to="/getgo" className="btn btn-primary">Plan your own trip on GetGo</Link>
      </>}</State>
    </Page>
  );
}

/** /getgo/places — saved places (home, work…) and parcel recipients (name, phone, address). */
export function SavedPlaces() {
  const [tab, setTab] = useState('place'), d = useAsync(() => api(`/getgo/places?kind=${tab}`), [tab]), [edit, setEdit] = useState(null), s = useSave();
  const save = (f) => s.run('save', async () => { if (f.id) await api(`/getgo/places/${f.id}`, { method: 'PATCH', body: f }); else await api('/getgo/places', { method: 'POST', body: { ...f, kind: tab } }); setEdit(null); d.reload(); });
  const remove = (x) => confirmDo(`Delete “${x.label}”?`) && s.run('del', async () => { await api(`/getgo/places/${x.id}`, { method: 'DELETE' }); setEdit(null); d.reload(); });
  return (
    <Page title="Saved places" subtitle="GetGo" back="/getgo">
      <Tabs tabs={[['place', 'My places'], ['recipient', 'Parcel recipients']]} value={tab} onChange={setTab} />
      <button type="button" className="btn btn-primary btn-small" onClick={() => setEdit({ label: '', address: '', name: '', phone: '', note: '' })}>{tab === 'place' ? 'Add a place' : 'Add a recipient'}</button>
      <Alert>{s.err}</Alert>
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText={tab === 'place' ? 'Save Home, Work or School to book rides and deliveries faster.' : 'Save the people you send parcels to: name, phone and address.'} onRetry={d.reload}>
        <section className="card" style={{ padding: 6 }}>{d.data?.items.map((x) => <button key={x.id} type="button" className="list-row" onClick={() => setEdit(x)} style={{ width: '100%', textAlign: 'left', background: 'none', border: 0, cursor: 'pointer', color: 'inherit' }}>
          <span className="grow"><b>{x.label}{x.name ? ` · ${x.name}` : ''}</b><span className="small muted" style={{ display: 'block' }}>{x.address}{x.phone ? ` · ${x.phone}` : ''}</span></span>
        </button>)}</section>
      </State>
      {edit && <Sheet title={edit.id ? edit.label : tab === 'place' ? 'New place' : 'New recipient'} onClose={() => setEdit(null)}>
        <PlaceForm x={edit} recipient={tab === 'recipient'} busy={s.busy === 'save'} onSave={save} onDelete={edit.id ? () => remove(edit) : null} err={s.err} />
      </Sheet>}
    </Page>
  );
}
function PlaceForm({ x, recipient, busy, onSave, onDelete, err }) {
  const [f, setF] = useState({ id: x.id, label: x.label || '', address: x.address || '', name: x.name || '', phone: x.phone || '', note: x.note || '' }), set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave({ ...f, name: f.name || null, phone: f.phone || null, note: f.note || null }); }}>
    <Field label="Name for it"><input value={f.label} onChange={set('label')} maxLength={60} placeholder={recipient ? 'e.g. Mum in Nakuru' : 'e.g. Home'} required /></Field>
    {recipient && <div className="grid-2"><Field label="Recipient's name"><input value={f.name} onChange={set('name')} maxLength={80} /></Field><Field label="Phone"><input type="tel" value={f.phone} onChange={set('phone')} maxLength={20} placeholder="0712 345 678" required /></Field></div>}
    <Field label="Address or landmark"><textarea rows={2} value={f.address} onChange={set('address')} maxLength={300} placeholder="e.g. Kilimani, Argwings Kodhek Rd, next to the petrol station" required /></Field>
    <Field label="Directions for the rider (optional)"><input value={f.note} onChange={set('note')} maxLength={300} /></Field>
    <div className="row"><Btn type="submit" loading={busy} className="grow">Save</Btn>{onDelete && <button type="button" className="btn btn-danger-soft" onClick={onDelete}>Delete</button>}</div>
    <Alert>{err}</Alert>
  </form>;
}