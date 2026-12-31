// 77. NEW FILE: src/pages/plus/Modules.jsx
/**
 * Batch 15 — Custom Module Builder: /merchant/modules (list, design a new one) and /merchant/modules/:id (records with
 * search, add, edit, delete and export; for managers also the design, who may see and edit, and versions with rollback).
 */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Field, Page, downloadCsv, useAsync } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { State, Tabs, confirmDo, useSave, when } from './kit.jsx';

const TYPE_LABEL = { text: 'Short text', longtext: 'Long text', number: 'Number', date: 'Date', select: 'Choice', checkbox: 'Yes / no', phone: 'Phone', email: 'Email' };
const keyOf = (label) => label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').replace(/^(\d)/, 'f_$1').slice(0, 30) || 'field';

export function Modules() {
  const d = useAsync(() => api('/modules'), []), nav = useNavigate(), [f, setF] = useState(null), s = useSave();
  const make = (fields) => s.run('make', async () => { const r = await api('/modules', { method: 'POST', body: { name: f.name, about: f.about || undefined, fields, viewRoles: f.roles ? f.roles.split(',').map((x) => x.trim()).filter(Boolean) : [], editRoles: f.roles ? f.roles.split(',').map((x) => x.trim()).filter(Boolean) : [] } }); nav(`/merchant/modules/${r.id}`); });
  return (
    <Page title="Custom modules" subtitle="Your own forms and records" back="/merchant">
      {d.data?.manager && !f && <button type="button" className="btn btn-primary" onClick={() => setF({ name: '', about: '', roles: '' })}>Design a module</button>}
      {f && <section className="card stack">
        <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} placeholder="e.g. Patient visits, Repairs, Site inspections" /></Field>
        <Field label="About (optional)"><input value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} maxLength={300} /></Field>
        <Field label="Staff roles who may use it" hint="Comma separated role names, e.g. nurse, cashier — or “all”. Owners and managers always can."><input value={f.roles} onChange={(e) => setF({ ...f, roles: e.target.value })} maxLength={300} /></Field>
        <Designer initial={[{ key: 'name', label: 'Name', type: 'text', required: true }]} busy={s.busy === 'make'} onSave={make} saveText="Make the module" disabled={f.name.trim().length < 2} />
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setF(null)}>Cancel</button>
        <Alert>{s.err}</Alert>
      </section>}
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText={d.data?.manager ? 'Design your own records: a form with the fields you need, who may see it, and every change kept.' : 'No modules are shared with your role yet.'} onRetry={d.reload}>
        <section className="card" style={{ padding: 6 }}>{d.data?.items.map((m) => <Link key={m.id} to={`/merchant/modules/${m.id}`} className="list-row" style={{ color: 'inherit', alignItems: 'center' }}><span className="grow"><b>{m.name}</b><span className="small muted" style={{ display: 'block' }}>{m.fields.filter((x) => !x.removed).length} fields · version {m.version}{m.status === 'archived' ? ' · archived' : ''}{m.can_edit ? '' : ' · view only'}</span></span></Link>)}</section>
      </State>
    </Page>
  );
}

/** Add, rename, reorder and remove fields. Keys of fields already saved never change. */
function Designer({ initial, busy, onSave, saveText, disabled, locked = [] }) {
  const [fields, setFields] = useState(initial.filter((x) => !x.removed)), [err, setErr] = useState('');
  const set = (i, k, v) => setFields(fields.map((x, j) => (j === i ? { ...x, [k]: v, ...(k === 'label' && !locked.includes(x.key) && !x.saved ? { key: keyOf(v) } : {}) } : x)));
  const move = (i, by) => { const n = [...fields]; const [x] = n.splice(i, 1); n.splice(i + by, 0, x); setFields(n); };
  const save = () => {
    const keys = fields.map((x) => x.key);
    if (new Set(keys).size !== keys.length) { setErr('Two fields have the same name. Change one of them.'); return; }
    if (fields.some((x) => x.type === 'select' && !(x.options || []).length)) { setErr('Give every choice field some choices'); return; }
    setErr(''); onSave(fields.map(({ saved: _s, ...x }) => ({ ...x, options: x.type === 'select' ? x.options : undefined })));
  };
  return <div className="stack" style={{ gap: 8 }}>
    <b className="small">Fields</b>
    {fields.map((x, i) => <div key={i} className="card stack" style={{ gap: 6, padding: 10 }}>
      <div className="row wrap">
        <input className="input grow" value={x.label} onChange={(e) => set(i, 'label', e.target.value)} maxLength={60} placeholder="Field name" aria-label="Field name" />
        <select value={x.type} onChange={(e) => set(i, 'type', e.target.value)} disabled={locked.includes(x.key) && !['text', 'longtext'].includes(x.type)} aria-label="Field type">{Object.entries(TYPE_LABEL).map(([k, l]) => <option key={k} value={k} disabled={locked.includes(x.key) && !(['text', 'longtext'].includes(x.type) && ['text', 'longtext'].includes(k))}>{l}</option>)}</select>
        <label className="row small"><input type="checkbox" checked={!!x.required} onChange={(e) => set(i, 'required', e.target.checked)} /> Required</label>
        <button type="button" className="btn btn-ghost btn-small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
        <button type="button" className="btn btn-ghost btn-small" disabled={i === fields.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
        <button type="button" className="btn btn-danger-soft btn-small" disabled={fields.length === 1} onClick={() => setFields(fields.filter((_, j) => j !== i))} aria-label={`Remove ${x.label}`}>✕</button>
      </div>
      {x.type === 'select' && <input className="input" value={(x.options || []).join(', ')} onChange={(e) => set(i, 'options', e.target.value.split(',').map((o) => o.trim()).filter(Boolean).slice(0, 50))} placeholder="Choices, separated by commas" aria-label="Choices" />}
      {locked.includes(x.key) && <span className="small muted">Saved records use this field, so its type is fixed. Removing it hides it; its values are kept.</span>}
    </div>)}
    {fields.length < 40 && <button type="button" className="btn btn-ghost btn-small" onClick={() => setFields([...fields, { key: `field_${fields.length + 1}`, label: '', type: 'text', required: false }])}>Add a field</button>}
    <Btn loading={busy} disabled={disabled || fields.some((x) => !x.label.trim())} onClick={save}>{saveText}</Btn>
    <Alert>{err}</Alert>
  </div>;
}

export function ModulePage() {
  const { id } = useParams(), d = useAsync(() => api(`/modules/${id}`), [id]), [tab, setTab] = useState('records'), [q, setQ] = useState('');
  const recs = useAsync(() => api(`/modules/${id}/records${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`), [id, q]);
  const [edit, setEdit] = useState(null), s = useSave();
  const m = d.data?.module, fields = (m?.fields || []).filter((x) => !x.removed);
  const fmt = (f, v) => (v === undefined || v === null || v === '' ? '' : f.type === 'checkbox' ? (v ? 'Yes' : 'No') : String(v));
  const saveRecord = (data) => s.run('rec', async () => { if (edit.id) await api(`/modules/${id}/records/${edit.id}`, { method: 'PATCH', body: { data } }); else await api(`/modules/${id}/records`, { method: 'POST', body: { data } }); setEdit(null); recs.reload(); });
  const delRecord = () => confirmDo('Delete this record?') && s.run('del', async () => { await api(`/modules/${id}/records/${edit.id}`, { method: 'DELETE' }); setEdit(null); recs.reload(); });
  const saveFields = (next) => s.run('design', async () => { await api(`/modules/${id}/fields`, { method: 'PUT', body: { fields: next } }); d.reload(); recs.reload(); }, 'New version saved');
  const rollback = (v) => confirmDo(`Go back to the design of version ${v}? This becomes a new version; no records are changed.`) && s.run(`v${v}`, async () => { await api(`/modules/${id}/rollback`, { method: 'POST', body: { version: v } }); d.reload(); }, 'Rolled back');
  const archive = () => s.run('arch', async () => { await api(`/modules/${id}`, { method: 'PATCH', body: { status: m.status === 'active' ? 'archived' : 'active' } }); d.reload(); });
  return (
    <Page title={m?.name || 'Module'} subtitle={m ? `Version ${m.version}${m.status === 'archived' ? ' · archived' : ''}` : 'Custom module'} back="/merchant/modules">
      <State loading={d.loading && !m} error={d.error} onRetry={d.reload}>{m && <>
        {m.can_manage && <Tabs tabs={[['records', 'Records'], ['design', 'Design'], ['versions', 'Versions']]} value={tab} onChange={setTab} />}
        <Alert>{s.err}</Alert>{s.ok && <span className="small" role="status">✓ {s.ok}</span>}
        {tab === 'records' && <>
          <div className="row wrap">
            {m.can_edit && m.status === 'active' && <button type="button" className="btn btn-primary btn-small" onClick={() => setEdit({ data: {} })}>Add a record</button>}
            <input className="input grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search records" aria-label="Search records" />
            <button type="button" className="btn btn-ghost btn-small" disabled={!recs.data?.items.length} onClick={() => downloadCsv(m.name, [...fields.map((f) => [f.label, (r) => fmt(f, r.data[f.key])]), ['Updated', (r) => when(r.updated_at)], ['By', (r) => r.by ?? '']], recs.data.items)}>Export (Excel)</button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => window.print()}>Print</button>
          </div>
          <State loading={recs.loading} error={recs.error} empty={!recs.data?.items.length} emptyText="No records yet." onRetry={recs.reload}>
            <section className="card" style={{ padding: 6, overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{fields.slice(0, 6).map((f) => <th key={f.key} style={{ textAlign: 'left' }}>{f.label}</th>)}<th style={{ textAlign: 'left' }}>Updated</th></tr></thead>
              <tbody>{recs.data?.items.map((r) => <tr key={r.id} onClick={() => setEdit(r)} style={{ cursor: 'pointer', borderTop: '1px solid var(--line, #eee)' }} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEdit(r)}>{fields.slice(0, 6).map((f) => <td key={f.key}>{fmt(f, r.data[f.key])}</td>)}<td className="small muted">{when(r.updated_at)}</td></tr>)}</tbody>
            </table>{recs.data?.total > recs.data?.items.length && <p className="small muted">Showing {recs.data.items.length} of {recs.data.total}. Search to find the rest.</p>}</section>
          </State>
        </>}
        {tab === 'design' && <section className="card stack">
          <span className="small muted">Saving makes a new version. Records keep every value: removed fields are only hidden, and a field's type cannot change once records use it.</span>
          <Designer key={m.version} initial={m.fields.map((x) => ({ ...x, saved: true }))} locked={m.fields.map((x) => x.key)} busy={s.busy === 'design'} onSave={saveFields} saveText="Save as a new version" />
          <Field label="Staff roles who may see and add records" hint="Comma separated, or “all”"><RolesInput m={m} onSaved={d.reload} /></Field>
          <Btn variant="ghost" className="btn-small" loading={s.busy === 'arch'} onClick={archive}>{m.status === 'active' ? 'Archive (keep, stop new records)' : 'Make active again'}</Btn>
        </section>}
        {tab === 'versions' && <section className="card" style={{ padding: 6 }}>{d.data.versions.map((v) => <div key={v.version} className="list-row" style={{ alignItems: 'center', gap: 8 }}><span className="grow"><b>Version {v.version}</b>{v.version === m.version ? ' (now)' : ''}<span className="small muted" style={{ display: 'block' }}>{v.fields} fields · {when(v.at)}{v.by ? ` · ${v.by}` : ''}{v.note ? ` · ${v.note}` : ''}</span></span>{v.version !== m.version && <Btn variant="ghost" className="btn-small" loading={s.busy === `v${v.version}`} onClick={() => rollback(v.version)}>Roll back to this</Btn>}</div>)}</section>}
      </>}</State>
      {edit && <RecordSheet fields={fields} x={edit} canEdit={m.can_edit && m.status === 'active'} busy={s.busy === 'rec'} err={s.err} onClose={() => setEdit(null)} onSave={saveRecord} onDelete={edit.id ? delRecord : null} />}
    </Page>
  );
}

function RolesInput({ m, onSaved }) {
  const [v, setV] = useState(m.edit_roles.join(', ')), s = useSave();
  const save = () => s.run('r', async () => { const roles = v.split(',').map((x) => x.trim()).filter(Boolean); await api(`/modules/${m.id}`, { method: 'PATCH', body: { viewRoles: roles, editRoles: roles } }); onSaved(); });
  return <div className="row"><input className="input grow" value={v} onChange={(e) => setV(e.target.value)} maxLength={300} /><Btn className="btn-small" loading={s.busy === 'r'} onClick={save}>Save</Btn>{s.err && <span className="small bad-text">{s.err}</span>}</div>;
}

function RecordSheet({ fields, x, canEdit, busy, err, onClose, onSave, onDelete }) {
  const [data, setData] = useState({ ...x.data }), set = (k, v) => setData({ ...data, [k]: v });
  const input = (f) => {
    const v = data[f.key] ?? '', common = { id: `f-${f.key}`, disabled: !canEdit, required: f.required && f.type !== 'checkbox' };
    if (f.type === 'longtext') return <textarea {...common} rows={3} value={v} onChange={(e) => set(f.key, e.target.value)} maxLength={10000} />;
    if (f.type === 'select') return <select {...common} value={v} onChange={(e) => set(f.key, e.target.value)}><option value="">—</option>{f.options.map((o) => <option key={o}>{o}</option>)}</select>;
    if (f.type === 'checkbox') return <input id={common.id} disabled={common.disabled} type="checkbox" checked={!!data[f.key]} onChange={(e) => set(f.key, e.target.checked)} />;
    return <input {...common} type={{ number: 'number', date: 'date', phone: 'tel', email: 'email' }[f.type] || 'text'} step={f.type === 'number' ? 'any' : undefined} value={v} onChange={(e) => set(f.key, e.target.value)} maxLength={300} />;
  };
  return <Sheet title={x.id ? 'Record' : 'New record'} onClose={onClose}>
    <form className="stack" onSubmit={(e) => { e.preventDefault(); onSave(Object.fromEntries(fields.map((f) => [f.key, data[f.key] === '' ? null : data[f.key] ?? null]))); }} style={{ maxHeight: '75vh', overflowY: 'auto' }}>
      {fields.map((f) => <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`}>{input(f)}</Field>)}
      {x.by && <span className="small muted">Last changed by {x.by}, {when(x.updated_at)}</span>}
      {canEdit && <div className="row"><Btn type="submit" loading={busy} className="grow">Save</Btn>{onDelete && <button type="button" className="btn btn-danger-soft" onClick={onDelete}>Delete</button>}</div>}
      <Alert>{err}</Alert>
    </form>
  </Sheet>;
}