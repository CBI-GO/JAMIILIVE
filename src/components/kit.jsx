/** Small shared helpers for the v4 tool screens. */
import { useState } from 'react';
import { kes } from '../api.js';

export function Section({ title, children, open = false, badge }) {
  return <details className="card" open={open}><summary><b>{title}</b>{badge != null && <span className="pill" style={{ marginLeft: 8 }}>{badge}</span>}</summary><div className="stack" style={{ marginTop: 12 }}>{children}</div></details>;
}
export function useForm(init) {
  const [f, setF] = useState(init);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setMsg({}); try { const r = await fn(); setMsg({ ok: r || 'Done' }); } catch (e) { setMsg({ err: e.message }); } finally { setBusy(false); } };
  const bind = (k, type = 'text') => ({ value: f[k] ?? '', type, onChange: (e) => setF({ ...f, [k]: type === 'checkbox' ? e.target.checked : e.target.value }), ...(type === 'checkbox' ? { checked: !!f[k] } : {}) });
  return { f, setF, msg, busy, run, bind };
}
/** Single-series horizontal bars (one hue, value labels in text ink, hover title per bar). */
export function Bars({ rows, label, value, fmt = kes, max }) {
  const top = max || Math.max(1, ...rows.map((r) => Number(value(r)) || 0));
  return (
    <div className="bars" role="table">
      {rows.map((r, k) => {
        const v = Number(value(r)) || 0;
        return (
          <div key={k} className="bar-row" role="row" title={`${label(r)}: ${fmt(v)}`}>
            <span className="bar-label" role="cell">{label(r)}</span>
            <span className="bar-track"><span className="bar-fill" style={{ width: `${Math.max(1, (v / top) * 100)}%` }} /></span>
            <span className="bar-val" role="cell">{fmt(v)}</span>
          </div>
        );
      })}
    </div>
  );
}
export const Msg = ({ msg }) => (<>{msg.ok && <div className="alert alert-ok">{msg.ok}</div>}{msg.err && <div className="alert alert-error">{msg.err}</div>}</>);

/**
 * v6 generic list + create form, used for the many small business tools.
 * fields: [{ name, label, type: 'text'|'number'|'date'|'tel'|'select'|'textarea'|'checkbox'|'json', options: [[value,label]], required }]
 */
import { api } from '../api.js';
import { useAsync } from './ui.jsx';
export function Crud({ title, list, itemsKey = 'items', columns, create, actions = [], open = false, empty = 'Nothing yet.', after }) {
  const d = useAsync(() => (list ? api(list) : Promise.resolve({ [itemsKey]: [] })), [list]);
  const init = Object.fromEntries((create?.fields || []).map((f) => [f.name, f.default ?? (f.type === 'checkbox' ? false : f.type === 'multi' ? [] : '')]));
  const { f, setF, msg, busy, run, bind } = useForm(init);
  const items = d.data?.[itemsKey] || [];
  const body = () => {
    const out = {};
    for (const fl of create.fields) {
      let v = f[fl.name];
      if (v === '' || v == null || (Array.isArray(v) && !v.length && fl.type !== 'multi')) continue;
      if (fl.type === 'number') v = Number(v);
      if (fl.type === 'json') { try { v = JSON.parse(v); } catch { throw new Error(`${fl.label}: not valid`); } }
      if (fl.type === 'list') v = String(v).split(',').map((x) => x.trim()).filter(Boolean);
      out[fl.name] = v;
    }
    return create.transform ? create.transform(out) : out;
  };
  return (
    <Section title={title} open={open} badge={items.length || null}>
      {d.error && <div className="alert alert-error">{d.error}</div>}
      {columns && <div className="list">{items.map((it, k) => (
        <div key={it.id || k} className="list-row"><div style={{ minWidth: 0 }}>{columns[0].render(it)}{columns[1] && <div className="small muted">{columns[1].render(it)}</div>}</div>
          <div className="row gap small" style={{ flexShrink: 0 }}>{columns[2] && columns[2].render(it)}{actions.filter((a) => !a.show || a.show(it)).map((a) => <button key={a.label} className="link" onClick={() => run(async () => { const r = await a.onClick(it); d.reload(); return r || 'Done'; })}>{a.label}</button>)}</div></div>
      ))}{d.data && !items.length && <p className="muted small">{empty}</p>}</div>}
      {after?.(d.data, d.reload)}
      {create && (
        <details><summary className="small">{create.label || 'Add'}</summary>
          <div className="stack" style={{ marginTop: 8 }}>
            {create.fields.map((fl) => (
              fl.type === 'multi' ? (
                <fieldset key={fl.name} className="field multi-pick"><span className="field-label">{fl.label} ({(f[fl.name] || []).length} chosen)</span>
                  <div className="multi-list">{fl.options.map(([v, l]) => <label key={v} className="check"><input type="checkbox" checked={(f[fl.name] || []).includes(v)}
                    onChange={(e) => setF({ ...f, [fl.name]: e.target.checked ? [...(f[fl.name] || []), v] : (f[fl.name] || []).filter((x) => x !== v) })} /> <span>{l}</span></label>)}</div>
                  {!fl.options.length && <span className="muted small">{fl.empty || 'Nothing to choose yet.'}</span>}</fieldset>
              ) : <label key={fl.name} className={fl.type === 'checkbox' ? 'check' : 'field'}>
                {fl.type === 'checkbox' ? <><input type="checkbox" {...bind(fl.name, 'checkbox')} /> <span>{fl.label}</span></> : <>
                  <span className="field-label">{fl.label}</span>
                  {fl.type === 'select' ? <select {...bind(fl.name)}><option value="">Choose…</option>{fl.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                    : fl.type === 'textarea' || fl.type === 'json' ? <textarea rows={fl.rows || 3} {...bind(fl.name)} placeholder={fl.placeholder} />
                    : <input type={fl.type === 'list' ? 'text' : fl.type || 'text'} inputMode={fl.type === 'tel' ? 'tel' : undefined} {...bind(fl.name)} placeholder={fl.placeholder} />}</>}
              </label>
            ))}
            <button className="btn" disabled={busy} onClick={() => run(async () => { const r = await api(create.path, { method: create.method || 'POST', body: body() }); d.reload(); setF(init); return create.done ? create.done(r) : 'Saved'; })}>{create.button || 'Save'}</button>
          </div>
        </details>
      )}
      <Msg msg={msg} />
    </Section>
  );
}
