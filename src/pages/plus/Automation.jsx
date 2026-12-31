// 72. NEW FILE: src/pages/plus/Automation.jsx
/** Batch 15 — Jamii Automation (/automation): rules "when → if → then", test mode, a test run, and the run history. */
import { useState } from 'react';
import { api } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { State, Tabs, confirmDo, useSave, when } from './kit.jsx';

const OPS = { equals: 'is', not_equals: 'is not', contains: 'contains' };
const ACTIONS = { notice: 'Send me a notice', hub_task: 'Add a task to my Hub' };

export function Automation() {
  const [tab, setTab] = useState('rules'), d = useAsync(() => api('/automation'), []), runs = useAsync(() => (tab === 'runs' ? api('/automation/runs') : Promise.resolve(null)), [tab]);
  const [edit, setEdit] = useState(null), [test, setTest] = useState(null), s = useSave();
  const toggle = (r, k) => s.run(r.id, async () => { await api(`/automation/${r.id}`, { method: 'PATCH', body: { [k]: !r[k === 'enabled' ? 'enabled' : 'test_mode'] } }); d.reload(); });
  const del = (r) => confirmDo(`Delete the rule “${r.name}” and its history?`) && s.run(r.id, async () => { await api(`/automation/${r.id}`, { method: 'DELETE' }); d.reload(); });
  const retry = (x) => s.run(x.id, async () => { await api(`/automation/runs/${x.id}/retry`, { method: 'POST', body: {} }); runs.reload(); });
  const trig = (k) => d.data?.triggers.find((t) => t.key === k);
  return (
    <Page title="Automation" subtitle="When this happens, do that — for you only" back="/">
      <Tabs tabs={[['rules', 'Rules'], ['runs', 'History']]} value={tab} onChange={setTab} />
      <Alert>{s.err}</Alert>
      {tab === 'rules' && <>
        <button type="button" className="btn btn-primary btn-small" onClick={() => setEdit({ name: '', trigger: d.data?.triggers[0]?.key || 'daily', conditions: [], action: { kind: 'notice', title: '', body: '' }, testMode: true, enabled: true })} disabled={!d.data}>New rule</button>
        <span className="small muted">Rules start in test mode: they write down what they would do, and send nothing, until you switch test mode off. A rule only ever reaches you (a notice or a Hub task).</span>
        <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="No rules yet. Example: when a buyer asks to return an item because it is damaged, add a task “Call the buyer”." onRetry={d.reload}>
          {d.data?.items.map((r) => <section key={r.id} className="card stack" style={{ gap: 6, opacity: r.enabled ? 1 : 0.6 }}>
            <div className="row wrap" style={{ alignItems: 'center' }}><b className="grow">{r.name}</b>{r.test_mode && <span className="pill">Test mode</span>}{!r.enabled && <span className="pill">Paused</span>}</div>
            <span className="small"><b>When</b> {r.trigger_label}{r.conditions.length ? <> <b>if</b> {r.conditions.map((c) => `${c.field} ${OPS[c.op]} “${c.value}”`).join(' and ')}</> : ''} <b>then</b> {ACTIONS[r.action.kind].toLowerCase()}: “{r.action.title}”</span>
            <span className="small muted">Ran {r.runs} time{r.runs === 1 ? '' : 's'}{r.last_run_at ? ` · last ${when(r.last_run_at)}` : ''}</span>
            <div className="row wrap">
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setEdit({ id: r.id, name: r.name, trigger: r.trigger, conditions: r.conditions, action: { ...r.action, body: r.action.body || '' }, testMode: r.test_mode, enabled: r.enabled })}>Edit</button>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => setTest(r)}>Try it</button>
              <Btn variant="ghost" className="btn-small" loading={s.busy === r.id} onClick={() => toggle(r, 'enabled')}>{r.enabled ? 'Pause' : 'Switch on'}</Btn>
              <Btn variant="ghost" className="btn-small" loading={s.busy === r.id} onClick={() => toggle(r, 'testMode')}>{r.test_mode ? 'Leave test mode' : 'Back to test mode'}</Btn>
              <button type="button" className="btn btn-danger-soft btn-small" onClick={() => del(r)}>Delete</button>
            </div>
          </section>)}
        </State>
      </>}
      {tab === 'runs' && <State loading={runs.loading} error={runs.error} empty={!runs.data?.items.length} emptyText="Nothing has run yet." onRetry={runs.reload}>
        <section className="card" style={{ padding: 6 }}>{runs.data?.items.map((x) => <div key={x.id} className="list-row" style={{ alignItems: 'center', gap: 8 }}>
          <span className="grow"><b>{x.rule}</b>{x.test && <span className="pill" style={{ marginLeft: 6 }}>Test</span>}<span className="small muted" style={{ display: 'block', color: x.ok ? undefined : '#DC2626' }}>{x.detail} · {when(x.at)}</span></span>
          {!x.ok && <Btn variant="ghost" className="btn-small" loading={s.busy === x.id} onClick={() => retry(x)}>Try again</Btn>}
        </div>)}</section>
      </State>}
      {edit && <RuleSheet x={edit} triggers={d.data.triggers} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); d.reload(); }} />}
      {test && <TestSheet r={test} fields={trig(test.trigger)?.fields || []} onClose={() => setTest(null)} />}
    </Page>
  );
}

function RuleSheet({ x, triggers, onClose, onSaved }) {
  const [f, setF] = useState(x), s = useSave(), fields = triggers.find((t) => t.key === f.trigger)?.fields || [];
  const setCond = (i, k, v) => setF({ ...f, conditions: f.conditions.map((c, j) => (j === i ? { ...c, [k]: v } : c)) });
  const save = (e) => { e.preventDefault(); s.run('save', async () => { const body = { name: f.name, trigger: f.trigger, conditions: f.conditions.filter((c) => c.value.trim()), action: { kind: f.action.kind, title: f.action.title, body: f.action.body || undefined }, testMode: f.testMode, enabled: f.enabled }; if (x.id) await api(`/automation/${x.id}`, { method: 'PATCH', body }); else await api('/automation', { method: 'POST', body }); onSaved(); }); };
  return <Sheet title={x.id ? 'Edit rule' : 'New rule'} onClose={onClose}>
    <form className="stack" onSubmit={save} style={{ maxHeight: '75vh', overflowY: 'auto' }}>
      <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} placeholder="e.g. Damaged returns" required /></Field>
      <Field label="When"><select value={f.trigger} onChange={(e) => setF({ ...f, trigger: e.target.value, conditions: [] })}>{triggers.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></Field>
      <b className="small">If (optional)</b>
      {f.conditions.map((c, i) => <div key={i} className="row wrap"><select value={c.field} onChange={(e) => setCond(i, 'field', e.target.value)} aria-label="Detail">{fields.map((k) => <option key={k} value={k}>{k}</option>)}</select><select value={c.op} onChange={(e) => setCond(i, 'op', e.target.value)} aria-label="Test">{Object.entries(OPS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select><input className="input grow" value={c.value} onChange={(e) => setCond(i, 'value', e.target.value)} maxLength={100} aria-label="Value" /><button type="button" className="btn btn-ghost btn-small" onClick={() => setF({ ...f, conditions: f.conditions.filter((_, j) => j !== i) })} aria-label="Remove condition">✕</button></div>)}
      {f.conditions.length < 5 && fields.length > 0 && <button type="button" className="btn btn-ghost btn-small" onClick={() => setF({ ...f, conditions: [...f.conditions, { field: fields[0], op: 'equals', value: '' }] })}>Add a condition</button>}
      <Field label="Then"><select value={f.action.kind} onChange={(e) => setF({ ...f, action: { ...f.action, kind: e.target.value } })}>{Object.entries(ACTIONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Saying" hint={`You can use ${fields.map((k) => `{${k}}`).join(', ')}`}><input value={f.action.title} onChange={(e) => setF({ ...f, action: { ...f.action, title: e.target.value } })} maxLength={140} placeholder="e.g. Call the buyer about the {reason} item" required /></Field>
      <Field label="More detail (optional)"><input value={f.action.body} onChange={(e) => setF({ ...f, action: { ...f.action, body: e.target.value } })} maxLength={300} /></Field>
      <label className="row small"><input type="checkbox" checked={f.testMode} onChange={(e) => setF({ ...f, testMode: e.target.checked })} /> Test mode (only write down what it would do)</label>
      <Btn type="submit" loading={s.busy === 'save'} disabled={f.name.trim().length < 2 || !f.action.title.trim()}>Save rule</Btn>
      <Alert>{s.err}</Alert>
    </form>
  </Sheet>;
}

function TestSheet({ r, fields, onClose }) {
  const [data, setData] = useState(Object.fromEntries(fields.map((k) => [k, '']))), [res, setRes] = useState(null), s = useSave();
  const go = () => s.run('t', async () => setRes(await api(`/automation/${r.id}/test`, { method: 'POST', body: { data } })));
  return <Sheet title={`Try “${r.name}”`} onClose={onClose}>
    <div className="stack">
      <span className="small muted">Type example details. Nothing real is sent; the run is marked as a test in the history.</span>
      {fields.map((k) => <Field key={k} label={k}><input value={data[k]} onChange={(e) => setData({ ...data, [k]: e.target.value })} maxLength={200} /></Field>)}
      <Btn loading={s.busy === 't'} onClick={go}>Try</Btn>
      {res && <div className="alert alert-info" role="status">{res.matched ? res.detail : 'The conditions did not match, so nothing would happen.'}</div>}
      <Alert>{s.err}</Alert>
    </div>
  </Sheet>;
}