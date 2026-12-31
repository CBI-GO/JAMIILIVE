import { useState } from 'react';
import { api, kes, fmtDate } from '../../api.js';
import { Alert, Btn, Field, useAsync } from '../../components/ui.jsx';

const RECON_TEXT = {
  money_without_success: 'Money received, but no successful Jamii payment',
  success_without_money: 'Jamii says paid, but no money record found',
  amount_mismatch: 'Amount differs',
  auto_fixed: 'Fixed automatically (callback was lost; money had arrived)',
};

/** Tiny CSV parser (handles quotes) */
function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export function Recon() {
  const d = useAsync(() => api('/admin/recon'), []);
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const [range, setRange] = useState({ from: day, to: new Date().toISOString().slice(0, 10) });
  const [csv, setCsv] = useState(null);
  const [map, setMap] = useState({ code: '', reference: '', amount: '' });
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);

  const iso = (dt, end) => new Date(`${dt}T${end ? '23:59:59' : '00:00:00'}+03:00`).toISOString();
  const runIpn = async () => {
    setBusy(true); setMsg({});
    try { const r = await api('/admin/recon/ipn', { method: 'POST', body: { from: iso(range.from), to: iso(range.to, true) } }); setMsg({ ok: r.note || `Checked ${r.checked}: ${r.ok} ok, ${r.fixed} fixed, ${r.unmatched} unmatched, ${r.mismatch} mismatched, ${r.successWithoutMoney} missing money` }); d.reload(); }
    catch (e) { setMsg({ err: e.message }); } finally { setBusy(false); }
  };
  const onFile = async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    const rows = parseCsv(await f.text());
    const header = rows[0] || [];
    const guess = (re) => header.find((h) => re.test(h)) || '';
    setCsv({ header, rows: rows.slice(1) });
    setMap({ code: guess(/receipt|trans.*(id|code)|transaction/i), reference: guess(/ref|account|bill/i), amount: guess(/amount|paid in|credit/i) });
  };
  const runStatement = async () => {
    setBusy(true); setMsg({});
    try {
      const ix = (h) => csv.header.indexOf(h);
      const rows = csv.rows.map((r) => ({
        code: map.code ? r[ix(map.code)]?.trim() : undefined,
        reference: map.reference ? r[ix(map.reference)]?.trim() : undefined,
        amount: Number(String(r[ix(map.amount)] || '').replace(/[^0-9.]/g, '')),
      })).filter((r) => r.amount > 0);
      const res = await api('/admin/recon/statement', { method: 'POST', body: { rows, from: iso(range.from), to: iso(range.to, true) } });
      setMsg({ ok: `Statement: ${res.checked} rows · ${res.ok} ok · ${res.fixed} fixed · ${res.unmatched} unmatched · ${res.mismatch} mismatched · ${res.successWithoutMoney} Jamii payments missing from statement` });
      setCsv(null); d.reload();
    } catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  const resolve = async (id) => { await api(`/admin/recon/items/${id}/resolve`, { method: 'POST' }); d.reload(); };

  return (
    <div className="stack">
      <div className="card stack">
        <b>Check Olefi against Jamii</b>
        <span className="muted small">Runs automatically every night at 2am using Olefi IPNs. You can also run it now, or upload a Olefi statement (CSV).</span>
        <div className="grid-2">
          <Field label="From"><input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
          <Field label="To"><input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
        </div>
        <Btn loading={busy} onClick={runIpn}>Run IPN check</Btn>
        <label className="btn btn-ghost">Upload Olefi statement CSV<input type="file" accept=".csv,text/csv" hidden onChange={onFile} /></label>
        {csv && (
          <div className="stack">
            <span className="small">{csv.rows.length} rows. Which columns are which?</span>
            {['code', 'reference', 'amount'].map((k) => (
              <Field key={k} label={k === 'code' ? 'Receipt / transaction code' : k === 'reference' ? 'Account reference' : 'Amount received'}>
                <select value={map[k]} onChange={(e) => setMap({ ...map, [k]: e.target.value })}>
                  <option value="">— none —</option>{csv.header.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </Field>
            ))}
            <Btn loading={busy} onClick={runStatement} disabled={!map.amount || !(map.code || map.reference)}>Check statement</Btn>
          </div>
        )}
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      </div>
      <b>Needs attention ({d.data?.items?.length || 0})</b>
      {(d.data?.items || []).map((i) => (
        <div key={i.id} className={`card stack ${i.kind === 'auto_fixed' ? '' : 'card-attn'}`}>
          <b className="small">{RECON_TEXT[i.kind] || i.kind}</b>
          <span className="small">{i.reference} · {kes(i.amount)} {i.business_name ? `· ${i.business_name}` : ''} {i.payment_status ? `· Jamii: ${i.payment_status}` : ''}</span>
          {i.details?.reason && <span className="muted small">{i.details.reason}</span>}
          <Btn variant="ghost" onClick={() => resolve(i.id)}>Mark checked</Btn>
        </div>
      ))}
      <b>Recent runs</b>
      <div className="card list">{(d.data?.runs || []).map((r) => (
        <div key={r.id} className="list-row small"><span>{r.kind} · {fmtDate(r.created_at)}</span><span className="muted">{r.summary?.note || `${r.summary?.checked ?? 0} checked`}</span></div>
      ))}</div>
    </div>
  );
}

export function Complaints() {
  const [kind, setKind] = useState('complaint');
  const d = useAsync(() => api(`/admin/feedback?kind=${kind}`), [kind]);
  const [reply, setReply] = useState({});
  const resolve = async (id) => { await api(`/admin/feedback/${id}/resolve`, { method: 'POST', body: { response: reply[id] || undefined } }); d.reload(); };
  return (
    <div className="stack">
      <div className="tabs"><button className={kind === 'complaint' ? 'on' : ''} onClick={() => setKind('complaint')}>Complaints</button><button className={kind === 'review' ? 'on' : ''} onClick={() => setKind('review')}>Reviews</button></div>
      {(d.data?.feedback || []).map((f) => (
        <div key={f.id} className={`card stack ${f.status === 'open' && f.kind === 'complaint' ? 'card-attn' : ''}`}>
          <div className="row-between"><b>{f.business_name || '—'}</b><span className="muted small">{fmtDate(f.created_at)}</span></div>
          {f.rating && <span>{'★'.repeat(f.rating)}{'☆'.repeat(5 - f.rating)}</span>}
          {f.message && <span>{f.message}</span>}
          <span className="muted small">{f.client_name} · {f.client_phone} {f.ticket_no ? `· ${f.ticket_no}` : ''} {f.amount ? `· ${kes(f.amount)}` : ''}</span>
          {f.response && <span className="small"><b>Reply:</b> {f.response}</span>}
          {f.kind === 'complaint' && f.status === 'open' && (
            <div className="row gap"><input className="grow" placeholder="Reply to the customer in Jamii (optional)" value={reply[f.id] || ''} onChange={(e) => setReply({ ...reply, [f.id]: e.target.value })} />
              <Btn variant="ghost" onClick={() => resolve(f.id)}>Resolve</Btn></div>
          )}
        </div>
      ))}
      {d.data?.feedback?.length === 0 && <p className="muted center">Nothing here.</p>}
    </div>
  );
}

export function Onboarding() {
  const d = useAsync(() => api('/admin/onboarding'), []);
  const set = async (id, status) => { await api(`/admin/onboarding/${id}`, { method: 'PATCH', body: { status } }); d.reload(); };
  return (
    <div className="stack">
      <p className="muted small">Businesses that asked for help opening a Jamii Wallet. Call them and help them finish the steps.</p>
      {(d.data?.requests || []).map((o) => (
        <div key={o.id} className="card stack">
          <div className="row-between"><b>{o.business_name}</b><span className={`pill pill-${o.status === 'done' ? 'ok' : o.status === 'new' ? 'wait' : 'muted'}`}>{o.status}</span></div>
          <span className="small">{o.name} · {o.phone} · {o.details?.location || ''} {o.details?.kraPin ? `· KRA ${o.details.kraPin}` : ''}</span>
          <div className="row gap">
            {o.status !== 'contacted' && <Btn variant="ghost" onClick={() => set(o.id, 'contacted')}>Contacted</Btn>}
            {o.status !== 'done' && <Btn variant="ghost" onClick={() => set(o.id, 'done')}>Done</Btn>}
          </div>
        </div>
      ))}
      {d.data?.requests?.length === 0 && <p className="muted center">No requests.</p>}
    </div>
  );
}

export function Rewards() {
  const d = useAsync(() => api('/admin/rewards'), []);
  const [msg, setMsg] = useState({});
  const pay = async (r) => {
    if (!confirm(`Send ${kes(r.due)} to ${r.name} (${r.phone}) by M-Pesa?`)) return;
    try { const x = await api('/admin/rewards/pay', { method: 'POST', body: { userId: r.id, kind: r.kind } }); setMsg({ ok: `Sent ${kes(x.amount)} · ${x.reference}` }); d.reload(); }
    catch (e) { setMsg({ err: e.message }); }
  };
  return (
    <div className="stack">
      <p className="muted small">Agent commissions and referral rewards unlock after the new customer's first real payment. Pay them straight to M-Pesa (Olefi B2C from the Jamii account).</p>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <div className="card list">
        {(d.data?.rewards || []).map((r) => (
          <div key={r.id + r.kind} className="list-row">
            <div><div>{r.name}</div><div className="muted small">{r.phone} · {r.kind}</div></div>
            <div className="right"><b>{kes(r.due)}</b><button className="link small" onClick={() => pay(r)}>Pay by M-Pesa</button></div>
          </div>
        ))}
        {d.data?.rewards?.length === 0 && <p className="muted small">Nothing due.</p>}
      </div>
    </div>
  );
}
// ---------------- Admin Centre: tasks, incidents, feature tests, releases and the knowledge base ----------------
const CENTRE = [
  ['task', 'Tasks', 'Work for developers and admins: who, by when, how urgent.'],
  ['incident', 'Incidents', 'Outages, broken modules and failed operations, from report to closed.'],
  ['test', 'Feature testing', 'Each feature against its acceptance checks. A page existing is not “done”.'],
  ['release', 'Releases', 'What went live, when, its notes, and whether it was rolled back.'],
  ['kb', 'Knowledge base', 'How things work, internal instructions and troubleshooting guides.'],
];
const STATUS_TONE = { done: 'ok', closed: 'ok', fixed: 'ok', passed_testing: 'ok', released: 'ok', deployed: 'ok', published: 'ok', failed_testing: 'bad', blocked: 'bad', open: 'bad', rolled_back: 'bad', needs_maintenance: 'wait', investigating: 'wait', doing: 'wait', in_development: 'wait', awaiting_testing: 'wait' };
const nice = (s) => String(s || '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const PRIORITY = ['—', 'Low', 'Medium', 'High'];

/** One place for the team's own work. Every change is logged with who and when; assignees get a notice. */
export function AdminCentre() {
  const kind0 = new URLSearchParams(location.search).get('kind');
  const [kind, setKind] = useState(CENTRE.some(([k]) => k === kind0) ? kind0 : 'task');
  const d = useAsync(() => api(`/admin/centre?kind=${kind}`), [kind]);
  const [q, setQ] = useState(''), [status, setStatus] = useState(''), [edit, setEdit] = useState(null), [err, setErr] = useState('');
  const items = (d.data?.items || []).filter((x) => (!status || x.status === status) && (!q.trim() || `${x.title} ${x.body} ${x.area || ''} ${x.version || ''}`.toLowerCase().includes(q.trim().toLowerCase())));
  const statuses = d.data?.statuses || [];
  const exportCsv = () => {
    const rows = [['Title', 'Status', 'Priority', 'Area', 'Version', 'Assignee', 'Due', 'Updated'], ...items.map((x) => [x.title, nice(x.status), PRIORITY[x.priority] || '', x.area || '', x.version || '', x.assignee || '', x.due || '', x.updated_at])];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `jamii-${kind}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  };
  return (
    <div className="stack">
      <div className="chips scroll" role="tablist">{CENTRE.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={kind === k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => { setKind(k); setStatus(''); }}>{l}</button>)}</div>
      <p className="small muted">{CENTRE.find(([k]) => k === kind)?.[2]}</p>
      <section className="card row wrap" style={{ gap: 8 }}>
        <input className="input grow" type="search" style={{ minWidth: 160 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option>{statuses.map((s) => <option key={s} value={s}>{nice(s)}</option>)}</select>
        <button type="button" className="btn btn-ghost btn-small" onClick={exportCsv} disabled={!items.length}>Export CSV</button>
        <Btn className="btn-small" onClick={() => setEdit({ kind, title: '', body: '', status: statuses[0], priority: 0, area: '', version: '', assignee_id: '', due: '' })}>New</Btn>
      </section>
      {kind === 'test' && d.data && <section className="card row wrap" style={{ gap: 12 }}>{statuses.map((s) => <span key={s} className="small"><b>{(d.data.items || []).filter((x) => x.status === s).length}</b> {nice(s)}</span>)}</section>}
      <Alert>{d.error || err}</Alert>
      {d.loading && <p className="small muted">Loading…</p>}
      {!d.loading && !items.length && <section className="card center small muted">Nothing here yet.</section>}
      {items.map((x) => (
        <button key={x.id} type="button" className="card" onClick={() => setEdit(x)} style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center' }}>
          <span className="grow"><b>{x.title}</b><span className="small muted" style={{ display: 'block' }}>{[x.area, x.version && `v${x.version}`, x.assignee && `→ ${x.assignee}`, x.due && `due ${x.due}`, `updated ${fmtDate(x.updated_at)}`].filter(Boolean).join(' · ')}</span></span>
          {x.priority > 0 && <span className="small">{PRIORITY[x.priority]}</span>}
          <span className={`pill pill-${STATUS_TONE[x.status] || 'muted'}`}>{nice(x.status)}</span>
        </button>
      ))}
      {edit && <CentreEditor x={edit} statuses={statuses} admins={d.data?.admins || []} onClose={() => setEdit(null)} onDone={() => { setEdit(null); d.reload(); }} onError={setErr} />}
    </div>
  );
}

function CentreEditor({ x, statuses, admins, onClose, onDone, onError }) {
  const [f, setF] = useState({ title: x.title, body: x.body, status: x.status, priority: x.priority || 0, area: x.area || '', version: x.version || '', assigneeId: x.assignee_id || '', due: x.due || '', note: '' });
  const [busy, setBusy] = useState(false), set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault(); setBusy(true); onError('');
    const body = { kind: x.kind, title: f.title.trim(), body: f.body, status: f.status, priority: Number(f.priority), area: f.area || null, version: f.version || null, assigneeId: f.assigneeId || null, due: f.due || null, ...(f.note.trim() ? { note: f.note.trim() } : {}) };
    try { await api(x.id ? `/admin/centre/${x.id}` : '/admin/centre', { method: x.id ? 'PATCH' : 'POST', body }); onDone(); } catch (z) { onError(z.message); setBusy(false); }
  };
  const del = async () => { if (!window.confirm(`Delete “${x.title}”? This cannot be undone.`)) return; try { await api(`/admin/centre/${x.id}`, { method: 'DELETE' }); onDone(); } catch (z) { onError(z.message); } };
  return (
    <div className="pay-sheet-bg" onClick={onClose} role="presentation">
      <form className="pay-sheet eg-sheet stack" role="dialog" aria-label={x.id ? 'Edit' : 'New'} onClick={(e) => e.stopPropagation()} onSubmit={save} style={{ gap: 10, maxHeight: '86vh', overflowY: 'auto' }}>
        <b>{x.id ? 'Edit' : 'New'} · {CENTRE.find(([k]) => k === x.kind)?.[1]}</b>
        <Field label="Title"><input value={f.title} onChange={set('title')} required minLength={2} maxLength={200} /></Field>
        <Field label={x.kind === 'kb' ? 'Article' : x.kind === 'test' ? 'Acceptance checks and evidence' : x.kind === 'release' ? 'Release notes and rollback steps' : 'Details'}><textarea rows={x.kind === 'kb' ? 10 : 5} value={f.body} onChange={set('body')} /></Field>
        <div className="grid-2"><Field label="Status"><select value={f.status} onChange={set('status')}>{statuses.map((s) => <option key={s} value={s}>{nice(s)}</option>)}</select></Field>
          <Field label="Priority"><select value={f.priority} onChange={set('priority')}>{PRIORITY.map((p, i) => <option key={p} value={i}>{p}</option>)}</select></Field></div>
        <div className="grid-2"><Field label="Area / page"><input value={f.area} onChange={set('area')} maxLength={60} placeholder="e.g. POS, /live/guide" /></Field>
          {x.kind === 'release' ? <Field label="Version"><input value={f.version} onChange={set('version')} maxLength={30} placeholder="19.1" /></Field> : <Field label="Due"><input type="date" value={f.due} onChange={set('due')} /></Field>}</div>
        {x.kind !== 'kb' && <Field label="Assigned to"><select value={f.assigneeId} onChange={set('assigneeId')}><option value="">Nobody</option>{admins.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field>}
        {x.id && <Field label="Add a note to the history (optional)"><input value={f.note} onChange={set('note')} maxLength={1000} placeholder="What changed, what you found" /></Field>}
        <div className="row wrap"><Btn type="submit" loading={busy} className="grow">Save</Btn><button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>{x.id && <button type="button" className="btn btn-danger-soft" onClick={del}>Delete</button>}</div>
        {x.log?.length > 0 && <div className="stack" style={{ gap: 4 }}><b className="small">History</b>{[...x.log].reverse().map((l, i) => <span key={i} className="small muted">{fmtDate(l.at)} · {l.by || 'Someone'}: {l.text}</span>)}</div>}
      </form>
    </div>
  );
}