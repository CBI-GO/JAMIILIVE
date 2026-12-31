// 78. NEW FILE: src/pages/plus/School.jsx
/** Batch 6 — /inst/timetable/versions: clashes, teacher and room workload, saved versions, compare and restore. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Page, downloadCsv, useAsync } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { State, Tabs, confirmDo, useSave, when } from './kit.jsx';

export function TimetableVersions() {
  const [tab, setTab] = useState('health');
  const health = useAsync(() => api('/ims/timetable/health'), []);
  const versions = useAsync(() => api('/ims/timetable/versions'), []);
  const [name, setName] = useState(''), [cmp, setCmp] = useState(null), s = useSave();
  const h = health.data, clashN = (h?.clashes.teacher.length || 0) + (h?.clashes.room.length || 0);
  const save = (e) => { e.preventDefault(); s.run('save', async () => { await api('/ims/timetable/versions', { method: 'POST', body: { name } }); setName(''); versions.reload(); }, 'Version saved'); };
  const restore = (v) => confirmDo(`Put back “${v.name}”? Today's timetable is saved first as a version, so you can undo this.`) && s.run(`r${v.id}`, async () => { const r = await api(`/ims/timetable/versions/${v.id}/restore`, { method: 'POST', body: {} }); versions.reload(); health.reload(); return r; }, 'Restored').then((r) => r?.skipped && s.setOk(`Restored ${r.restored} lessons. ${r.skipped} could not come back because their class, period or subject was deleted.`));
  const remove = (v) => confirmDo(`Delete the version “${v.name}”?`) && s.run(`d${v.id}`, async () => { await api(`/ims/timetable/versions/${v.id}`, { method: 'DELETE' }); versions.reload(); });
  const compare = (v) => s.run(`c${v.id}`, async () => setCmp({ v, d: await api(`/ims/timetable/versions/${v.id}/compare`) }));
  return (
    <Page title="Timetable versions" subtitle="School desk" back="/inst/timetable">
      <Tabs tabs={[['health', 'Clashes & workload', clashN || null], ['versions', 'Versions', versions.data?.items.length || null]]} value={tab} onChange={setTab} />
      <Alert>{s.err}</Alert>{s.ok && <div className="alert alert-info" role="status">{s.ok}</div>}
      {tab === 'health' && <State loading={health.loading} error={health.error} onRetry={health.reload}>
        {h && <>
          <section className="card stack" aria-label="Clashes">
            <h3 style={{ margin: 0 }}>{clashN ? `${clashN} clash${clashN === 1 ? '' : 'es'} to fix` : 'No clashes'}</h3>
            {!clashN && <span className="small muted">No teacher or room is booked twice in the same period.</span>}
            {h.clashes.teacher.map((g, i) => <div key={`t${i}`} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}><b style={{ color: '#DC2626' }}>{g[0].teacher || 'A teacher'} has {g.length} classes at {g[0].when}</b><span className="small muted">{g.map((c) => `${c.class} (${c.subject})`).join(' · ')}</span></div>)}
            {h.clashes.room.map((g, i) => <div key={`r${i}`} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch' }}><b style={{ color: '#DC2626' }}>Room {g[0].room} is used {g.length} times at {g[0].when}</b><span className="small muted">{g.map((c) => `${c.class} (${c.subject})`).join(' · ')}</span></div>)}
            {clashN > 0 && <Link to="/inst/timetable" className="btn btn-small btn-primary">Open the timetable to fix them</Link>}
          </section>
          <section className="card stack" aria-label="Lessons per teacher">
            <div className="row wrap"><h3 style={{ margin: 0 }} className="grow">Lessons per week: {h.lessons}</h3>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => downloadCsv('teacher-workload', [['Teacher', (r) => r.name], ['Lessons a week', (r) => r.lessons]], h.teachers)} disabled={!h.teachers.length}>Export (Excel)</button>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => window.print()}>Print</button></div>
            {!h.teachers.length && <span className="small muted">No teacher has lessons yet.</span>}
            {h.teachers.map((t) => <div key={t.id} className="row" style={{ alignItems: 'center', gap: 8 }}><span style={{ width: 160 }} className="small">{t.name}</span><span style={{ height: 10, borderRadius: 6, background: 'var(--app-color, #15803D)', width: `${Math.min(100, (t.lessons / Math.max(...h.teachers.map((x) => x.lessons))) * 100)}%`, minWidth: 6 }} aria-hidden /><b className="small">{t.lessons}</b></div>)}
            {h.rooms.length > 0 && <><b className="small">Rooms</b><div className="row wrap" style={{ gap: 6 }}>{h.rooms.map((r) => <span key={r.room} className="chip">{r.room}: {r.lessons}</span>)}</div></>}
          </section>
        </>}
      </State>}
      {tab === 'versions' && <>
        <form className="card row wrap" onSubmit={save}>
          <input className="input grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Name this version, e.g. Term 1 final" aria-label="Version name" />
          <Btn type="submit" loading={s.busy === 'save'} disabled={name.trim().length < 2}>Save the timetable as it is now</Btn>
        </form>
        <State loading={versions.loading} error={versions.error} empty={!versions.data?.items.length} emptyText="No versions yet. Save one before big changes, so you can always go back." onRetry={versions.reload}>
          <section className="card" style={{ padding: 6 }}>{versions.data?.items.map((v) => (
            <div key={v.id} className="list-row" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="grow"><b>{v.name}</b><span className="small muted" style={{ display: 'block' }}>{v.cells} lessons · {when(v.at)}{v.by ? ` · ${v.by}` : ''}{v.note ? ` · ${v.note}` : ''}</span></span>
              <Btn variant="ghost" className="btn-small" loading={s.busy === `c${v.id}`} onClick={() => compare(v)}>Compare</Btn>
              <Btn variant="ghost" className="btn-small" loading={s.busy === `r${v.id}`} onClick={() => restore(v)}>Restore</Btn>
              <button type="button" className="btn btn-danger-soft btn-small" onClick={() => remove(v)} aria-label={`Delete ${v.name}`}>Delete</button>
            </div>))}</section>
        </State>
      </>}
      {cmp && <Sheet title={`“${cmp.v.name}” compared with today`} onClose={() => setCmp(null)}>
        <div className="stack" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
          {cmp.d.same ? <p>No differences: today's timetable is the same as this version.</p> : <>
            {[['Only in today\'s timetable', cmp.d.added], ['Only in this version', cmp.d.removed]].map(([l, list]) => list.length > 0 && <div key={l}><b>{l} ({list.length})</b>{list.map((c, i) => <div key={i} className="small list-row">{c.when} · {c.class} · {c.subject}{c.teacher ? ` · ${c.teacher}` : ''}{c.room ? ` · ${c.room}` : ''}</div>)}</div>)}
            {cmp.d.changed.length > 0 && <div><b>Changed ({cmp.d.changed.length})</b>{cmp.d.changed.map((c, i) => <div key={i} className="small list-row">{c.after.when} · {c.after.class}: {c.before.subject}{c.before.teacher ? ` (${c.before.teacher})` : ''} → <b>{c.after.subject}</b>{c.after.teacher ? ` (${c.after.teacher})` : ''}</div>)}</div>}
          </>}
        </div>
      </Sheet>}
    </Page>
  );
}