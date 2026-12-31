// 80. NEW FILE: src/pages/plus/Spaces.jsx
/**
 * Batch 14 + 15 — shared spaces (/spaces, /spaces/:id) for families, teams and projects: members and roles, invitations,
 * tasks, notes, events, shopping lists and emergency contacts. Removing someone ends their access at once.
 */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { State, Tabs, confirmDo, day, useSave, when } from './kit.jsx';

const KINDS = [['task', 'Tasks', '✅'], ['list', 'Shopping & lists', '🛒'], ['event', 'Calendar', '📅'], ['note', 'Notes', '📝'], ['contact', 'Emergency contacts', '🆘']];
const KIND_LABEL = { family: 'Family', team: 'Team', project: 'Project' };

export function Spaces() {
  const d = useAsync(() => api('/spaces'), []), nav = useNavigate(), [f, setF] = useState(null), s = useSave();
  const make = (e) => { e.preventDefault(); s.run('make', async () => { const r = await api('/spaces', { method: 'POST', body: f }); nav(`/spaces/${r.id}`); }); };
  const answer = (x, accept) => s.run(x.id, async () => { await api(`/spaces/${x.id}/join`, { method: 'POST', body: { accept } }); if (accept) nav(`/spaces/${x.id}`); else d.reload(); });
  return (
    <Page title="Shared spaces" subtitle="Family, team and project spaces" back="/">
      {d.data?.invites.map((x) => <div key={x.id} className="alert alert-info row wrap" role="status" style={{ alignItems: 'center' }}><span className="grow">{x.invited_by || 'Someone'} invited you to <b>{x.name}</b> ({KIND_LABEL[x.kind]})</span><Btn className="btn-small" loading={s.busy === x.id} onClick={() => answer(x, true)}>Join</Btn><button type="button" className="btn btn-ghost btn-small" onClick={() => answer(x, false)}>Decline</button></div>)}
      {!f ? <button type="button" className="btn btn-primary" onClick={() => setF({ name: '', kind: 'family', about: '' })}>Make a space</button> : <form className="card stack" onSubmit={make}>
        <div className="row wrap" role="radiogroup" aria-label="Kind">{Object.entries(KIND_LABEL).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={`chip ${f.kind === k ? 'on' : ''}`} onClick={() => setF({ ...f, kind: k })}>{l}</button>)}</div>
        <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} placeholder={f.kind === 'family' ? 'e.g. Kamau family' : 'e.g. Sales team'} required /></Field>
        <Field label="About (optional)"><input value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} maxLength={300} /></Field>
        <div className="row"><Btn type="submit" loading={s.busy === 'make'} disabled={f.name.trim().length < 2}>Make</Btn><button type="button" className="btn btn-ghost" onClick={() => setF(null)}>Cancel</button></div>
        <Alert>{s.err}</Alert>
      </form>}
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="Share tasks, shopping lists, dates, notes and emergency contacts with the people you choose." onRetry={d.reload}>
        <section className="card" style={{ padding: 6 }}>{d.data?.items.map((x) => <Link key={x.id} to={`/spaces/${x.id}`} className="list-row" style={{ color: 'inherit', alignItems: 'center' }}><span className="grow"><b>{x.name}</b><span className="small muted" style={{ display: 'block' }}>{KIND_LABEL[x.kind]} · {x.members} member{x.members === 1 ? '' : 's'} · you are {x.role}</span></span></Link>)}</section>
      </State>
    </Page>
  );
}

export function SpacePage() {
  const { id } = useParams(), { user } = useAuth(), nav = useNavigate(), d = useAsync(() => api(`/spaces/${id}`), [id]);
  const [tab, setTab] = useState('task'), [edit, setEdit] = useState(null), [phone, setPhone] = useState(''), [showDone, setShowDone] = useState(false), s = useSave();
  const sp = d.data, admin = ['owner', 'admin'].includes(sp?.me.role), owner = sp?.me.role === 'owner';
  const items = (sp?.items || []).filter((x) => x.kind === tab && (showDone || !x.done || !['task', 'list'].includes(tab)));
  const toggle = (x) => s.run(x.id, async () => { await api(`/spaces/${id}/items/${x.id}`, { method: 'PATCH', body: { done: !x.done } }); d.reload(); });
  const invite = (e) => { e.preventDefault(); s.run('inv', async () => { const r = await api(`/spaces/${id}/members`, { method: 'POST', body: { phone } }); setPhone(''); d.reload(); return r; }).then((r) => r && s.setOk(`${r.name} was invited`)); };
  const removeMember = (m) => confirmDo(`Remove ${m.name}? They lose access straight away.`) && s.run(m.id, async () => { await api(`/spaces/${id}/members/${m.id}`, { method: 'DELETE' }); d.reload(); });
  const role = (m, r) => (r !== 'owner' || confirmDo(`Make ${m.name} the owner? You become an admin.`)) && s.run(m.id, async () => { await api(`/spaces/${id}/members/${m.id}`, { method: 'PATCH', body: { role: r } }); d.reload(); });
  const leave = () => confirmDo('Leave this space?') && s.run('leave', async () => { await api(`/spaces/${id}/leave`, { method: 'POST', body: {} }); nav('/spaces', { replace: true }); });
  const remove = () => confirmDo(`Delete “${sp.space.name}” and everything in it, for everyone?`) && s.run('del', async () => { await api(`/spaces/${id}`, { method: 'DELETE' }); nav('/spaces', { replace: true }); });
  return (
    <Page title={sp?.space.name || 'Space'} subtitle={sp ? `${KIND_LABEL[sp.space.kind]} · ${sp.members.filter((m) => m.status === 'active').length} members` : 'Shared space'} back="/spaces">
      <State loading={d.loading && !sp} error={d.error} onRetry={d.reload}>{sp && <>
        <Tabs tabs={[...KINDS.map(([k, l, e]) => [k, `${e} ${l}`, sp.items.filter((x) => x.kind === k && !x.done).length || null]), ['people', '👥 People']]} value={tab} onChange={setTab} />
        <Alert>{s.err}</Alert>{s.ok && <span className="small" role="status">✓ {s.ok}</span>}
        {tab !== 'people' ? <>
          <div className="row wrap"><button type="button" className="btn btn-primary btn-small" onClick={() => setEdit({ kind: tab, title: '', body: '', due: '', assigneeId: '', phone: '' })}>Add</button>{['task', 'list'].includes(tab) && <label className="row small"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done</label>}</div>
          {!items.length && <section className="card small muted">Nothing here yet.</section>}
          {items.length > 0 && <section className="card" style={{ padding: 6 }}>{items.sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')).map((x) => <div key={x.id} className="list-row" style={{ alignItems: 'center', gap: 10, opacity: x.done ? 0.6 : 1 }}>
            {['task', 'list'].includes(x.kind) && <input type="checkbox" checked={x.done} onChange={() => toggle(x)} aria-label={`Done: ${x.title}`} style={{ width: 20, height: 20 }} />}
            <button type="button" className="grow" onClick={() => setEdit({ ...x, body: x.body || '', due: x.due || '', assigneeId: x.assignee_id || '', phone: x.phone || '' })} style={{ textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit' }}>
              <b style={{ textDecoration: x.done ? 'line-through' : 'none' }}>{x.title}</b>
              <span className="small muted" style={{ display: 'block' }}>{[x.due && (x.due.length > 10 ? when(x.due) : day(x.due)), x.assignee && `for ${x.assignee}`, x.body, `by ${x.by}`].filter(Boolean).join(' · ')}</span>
            </button>
            {x.phone && <a href={`tel:${x.phone}`} className="btn btn-primary btn-small">Call</a>}
          </div>)}</section>}
        </> : <>
          {admin && <form className="card row wrap" onSubmit={invite}><input className="input grow" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Invite by phone number" aria-label="Phone number to invite" /><Btn type="submit" loading={s.busy === 'inv'} disabled={phone.replace(/\D/g, '').length < 9}>Invite</Btn></form>}
          <section className="card" style={{ padding: 6 }}>{sp.members.map((m) => <div key={m.id} className="list-row" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="grow"><b>{m.name}{m.id === user?.id ? ' (you)' : ''}</b><span className="small muted" style={{ display: 'block' }}>{m.status === 'invited' ? 'Invited — not joined yet' : m.role}</span></span>
            {owner && m.id !== user?.id && m.status === 'active' && <select value={m.role} onChange={(e) => role(m, e.target.value)} aria-label={`Role of ${m.name}`}><option value="member">Member</option><option value="admin">Admin</option><option value="owner">Owner</option></select>}
            {admin && m.role !== 'owner' && m.id !== user?.id && (owner || m.role !== 'admin') && <Btn variant="danger-soft" className="btn-small" loading={s.busy === m.id} onClick={() => removeMember(m)}>Remove</Btn>}
          </div>)}</section>
          <div className="row wrap">{!owner && <button type="button" className="btn btn-ghost btn-small" onClick={leave}>Leave this space</button>}{owner && <button type="button" className="btn btn-danger-soft btn-small" onClick={remove}>Delete this space</button>}</div>
        </>}
      </>}</State>
      {edit && <ItemSheet x={edit} members={(sp?.members || []).filter((m) => m.status === 'active')} canDelete={edit.id && (edit.by_id === user?.id || admin)} onClose={() => setEdit(null)}
        onSave={(body) => s.run('save', async () => { if (edit.id) await api(`/spaces/${id}/items/${edit.id}`, { method: 'PATCH', body }); else await api(`/spaces/${id}/items`, { method: 'POST', body }); setEdit(null); d.reload(); })}
        onDelete={() => confirmDo(`Delete “${edit.title}”?`) && s.run('del-item', async () => { await api(`/spaces/${id}/items/${edit.id}`, { method: 'DELETE' }); setEdit(null); d.reload(); })} err={s.err} busy={s.busy === 'save'} />}
    </Page>
  );
}

function ItemSheet({ x, members, canDelete, onClose, onSave, onDelete, err, busy }) {
  const [f, setF] = useState(x), set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const label = KINDS.find((k) => k[0] === f.kind)?.[1] || 'Item';
  return <Sheet title={x.id ? x.title : `Add to ${label.toLowerCase()}`} onClose={onClose}>
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave({ kind: f.kind, title: f.title, body: f.body || null, due: f.due || null, assigneeId: f.assigneeId || null, phone: f.phone || null }); }}>
      <Field label={f.kind === 'contact' ? 'Name' : f.kind === 'list' ? 'Item' : 'Title'}><input value={f.title} onChange={set('title')} maxLength={200} required placeholder={f.kind === 'list' ? 'e.g. Milk, 2 packets' : f.kind === 'contact' ? 'e.g. Dr. Achieng' : ''} /></Field>
      {f.kind === 'contact' && <Field label="Phone"><input type="tel" value={f.phone} onChange={set('phone')} maxLength={20} required /></Field>}
      {['task', 'event'].includes(f.kind) && <Field label={f.kind === 'event' ? 'Date and time' : 'Due'}><input type={f.kind === 'event' ? 'datetime-local' : 'date'} value={f.due} onChange={set('due')} /></Field>}
      {f.kind === 'task' && members.length > 1 && <Field label="For"><select value={f.assigneeId} onChange={set('assigneeId')}><option value="">Anyone</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</select></Field>}
      <Field label={f.kind === 'contact' ? 'Who they are (optional)' : 'Details (optional)'}><textarea rows={3} value={f.body} onChange={set('body')} maxLength={4000} /></Field>
      <div className="row"><Btn type="submit" loading={busy} className="grow" disabled={!f.title.trim() || (f.kind === 'contact' && !f.phone.trim())}>Save</Btn>{canDelete && <button type="button" className="btn btn-danger-soft" onClick={onDelete}>Delete</button>}</div>
      <Alert>{err}</Alert>
    </form>
  </Sheet>;
}