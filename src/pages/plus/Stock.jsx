// 81. NEW FILE: src/pages/plus/Stock.jsx
/**
 * Batch 7 — /erp/stocktake: stock-taking sessions, two-step transfers between branches, and what each till role may do.
 * /erp/stocktake/:id: the counting sheet (search or scan, type the count; saves as you go; finish once).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Field, Page, downloadCsv, useAsync } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { Chip, State, Tabs, confirmDo, useSave, when } from './kit.jsx';

export function StockTools() {
  const [params, setParams] = useSearchParams(), tab = params.get('tab') || 'counts';
  const setTab = (t) => setParams({ tab: t }, { replace: true });
  return (
    <Page title="Stock counts & transfers" subtitle="Jamii ERP" back="/erp">
      <Tabs tabs={[['counts', 'Stock-takes'], ['transfers', 'Transfers'], ['roles', 'Who can do what']]} value={tab} onChange={setTab} />
      {tab === 'counts' && <Counts />}
      {tab === 'transfers' && <Transfers />}
      {tab === 'roles' && <Roles />}
    </Page>
  );
}

function Counts() {
  const d = useAsync(() => api('/erp/stocktakes'), []), nav = useNavigate();
  const [f, setF] = useState({ name: '', branchId: '' }), [open, setOpen] = useState(false), s = useSave();
  const start = (e) => { e.preventDefault(); s.run('start', async () => { const r = await api('/erp/stocktakes', { method: 'POST', body: { name: f.name, branchId: f.branchId || undefined } }); nav(`/erp/stocktake/${r.id}`); }); };
  return <>
    {!open ? <button type="button" className="btn btn-primary" onClick={() => setOpen(true)}>Start a stock-take</button> : (
      <form className="card stack" onSubmit={start}>
        <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={80} placeholder="e.g. December full count" required /></Field>
        {d.data?.branches.length > 1 && <Field label="Branch"><select value={f.branchId} onChange={(e) => setF({ ...f, branchId: e.target.value })}><option value="">Main branch</option>{d.data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>}
        <span className="small muted">Jamii notes how much stock the system shows now for every active product. You type what you count; differences go into stock when you finish.</span>
        <div className="row"><Btn type="submit" loading={s.busy === 'start'} disabled={f.name.trim().length < 2}>Start counting</Btn><button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>Cancel</button></div>
        <Alert>{s.err}</Alert>
      </form>
    )}
    <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="No stock-takes yet." onRetry={d.reload}>
      <section className="card" style={{ padding: 6 }}>{d.data?.items.map((x) => (
        <Link key={x.id} to={`/erp/stocktake/${x.id}`} className="list-row" style={{ alignItems: 'center', gap: 10, color: 'inherit' }}>
          <span className="grow"><b>{x.name}</b><span className="small muted" style={{ display: 'block' }}>{x.branch} · {x.counted}/{x.products} counted · {x.differences} differences · {when(x.created_at)}{x.by ? ` · ${x.by}` : ''}</span></span>
          <Chip s={x.status} />
        </Link>))}</section>
    </State>
  </>;
}

export function StockTake() {
  const { id } = useParams(), d = useAsync(() => api(`/erp/stocktakes/${id}`), [id]);
  const [q, setQ] = useState(''), [counts, setCounts] = useState({}), [only, setOnly] = useState('all'), [result, setResult] = useState(null), s = useSave(), box = useRef(null);
  const take = d.data?.take, openTake = take?.status === 'open';
  useEffect(() => { if (take) setCounts(Object.fromEntries(take.lines.map((l) => [l.product_id, l.counted ?? '']))); }, [take]);
  const dirty = useMemo(() => (take ? take.lines.filter((l) => String(counts[l.product_id] ?? '') !== String(l.counted ?? '')) : []), [take, counts]);
  const t = q.trim().toLowerCase();
  const shown = (take?.lines || []).filter((l) => (!t || l.name.toLowerCase().includes(t) || l.sku.toLowerCase().startsWith(t)) && (only === 'all' || (only === 'left' ? counts[l.product_id] === '' : counts[l.product_id] !== '' && Number(counts[l.product_id]) !== l.expected)));
  const save = () => s.run('save', async () => { await api(`/erp/stocktakes/${id}/count`, { method: 'PUT', body: { lines: dirty.map((l) => ({ productId: l.product_id, counted: counts[l.product_id] === '' ? null : Number(counts[l.product_id]) })) } }); await d.reload(); }, 'Counts saved');
  // a scanned barcode or SKU that matches exactly one product jumps to it
  const onScan = (e) => { if (e.key === 'Enter' && shown.length === 1) { e.preventDefault(); document.getElementById(`c-${shown[0].product_id}`)?.focus(); } };
  const finish = () => {
    if (dirty.length) { s.setErr('Save your counts first'); return; }
    if (!confirmDo(`Finish “${take.name}”? ${take.differences} product${take.differences === 1 ? '' : 's'} will change in stock. This cannot be undone.`)) return;
    s.run('finish', async () => { setResult(await api(`/erp/stocktakes/${id}/finish`, { method: 'POST', body: {} })); d.reload(); });
  };
  const cancel = () => confirmDo('Cancel this stock-take? Nothing changes in stock.') && s.run('cancel', async () => { await api(`/erp/stocktakes/${id}/cancel`, { method: 'POST', body: {} }); d.reload(); });
  return (
    <Page title={take?.name || 'Stock-take'} subtitle={take ? `${take.branch} · ${take.status}` : 'Stock-take'} back="/erp/stocktake">
      <State loading={d.loading && !take} error={d.error} onRetry={d.reload}>{take && <>
        <section className="card row wrap" style={{ gap: 14 }}>
          <span className="small"><b style={{ fontSize: 20 }}>{take.counted}</b>/{take.products} counted</span>
          <span className="small"><b style={{ fontSize: 20 }}>{take.differences}</b> differences</span>
          <span className="grow" />
          <button type="button" className="btn btn-ghost btn-small" onClick={() => downloadCsv(`stock-take-${take.name}`, [['Product', (l) => l.name], ['SKU', (l) => l.sku], ['System', (l) => l.expected], ['Counted', (l) => l.counted ?? ''], ['Difference', (l) => l.difference ?? ''], ['Counted by', (l) => l.counted_by ?? ''], ['When', (l) => when(l.counted_at)]], take.lines)}>Export (Excel)</button>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => window.print()}>Print</button>
        </section>
        {result && <div className="alert alert-info" role="status">Finished: {result.adjusted} products changed (loss KES {result.lossValue}, gain KES {result.gainValue}). {result.not_counted ? `${result.not_counted} were not counted and did not change.` : ''}</div>}
        {openTake && <section className="card stack" style={{ position: 'sticky', top: 64, zIndex: 2 }}>
          <div className="row wrap">
            <input ref={box} className="input grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onScan} placeholder="Search or scan a barcode / SKU" aria-label="Search products" autoFocus />
            <select value={only} onChange={(e) => setOnly(e.target.value)} aria-label="Show"><option value="all">All</option><option value="left">Not counted yet</option><option value="diff">Differences</option></select>
          </div>
          <div className="row wrap">
            <Btn loading={s.busy === 'save'} disabled={!dirty.length} onClick={save}>Save {dirty.length || ''} count{dirty.length === 1 ? '' : 's'}</Btn>
            <Btn variant="ghost" loading={s.busy === 'finish'} onClick={finish}>Finish and update stock</Btn>
            <button type="button" className="btn btn-danger-soft btn-small" onClick={cancel}>Cancel stock-take</button>
          </div>
          {dirty.length > 0 && <span className="small muted" role="status">{dirty.length} not saved yet</span>}
          <Alert>{s.err}</Alert>{s.ok && !dirty.length && <span className="small" role="status">✓ {s.ok}</span>}
        </section>}
        <section className="card" style={{ padding: 6, overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={{ textAlign: 'left' }}>Product</th><th>System{openTake ? ' (at start)' : ''}</th><th>Counted</th><th>Difference</th></tr></thead>
            <tbody>{shown.slice(0, 500).map((l) => {
              const c = counts[l.product_id], diff = c === '' || c === undefined ? null : Number(c) - l.expected;
              return <tr key={l.product_id} style={{ borderTop: '1px solid var(--line, #eee)' }}>
                <td><b>{l.name}</b><span className="small muted" style={{ display: 'block' }}>{l.sku}{l.counted_by ? ` · counted by ${l.counted_by}` : ''}{openTake && l.now !== l.expected ? ` · now ${l.now} (sales since the start)` : ''}</span></td>
                <td style={{ textAlign: 'center' }}>{l.expected}</td>
                <td style={{ textAlign: 'center' }}>{openTake ? <input id={`c-${l.product_id}`} type="number" inputMode="decimal" min={0} step="any" value={c ?? ''} onChange={(e) => setCounts({ ...counts, [l.product_id]: e.target.value })} readOnly={s.busy === 'save' || s.busy === 'finish'} aria-label={`Counted ${l.name}`} style={{ width: 90 }} /> : l.counted ?? '—'}</td>
                <td style={{ textAlign: 'center', color: diff ? (diff < 0 ? '#DC2626' : '#15803D') : undefined }}><b>{diff === null ? '' : diff > 0 ? `+${diff}` : diff}</b></td>
              </tr>;
            })}</tbody>
          </table>
          {shown.length > 500 && <p className="small muted">Showing 500 of {shown.length}. Search to find the rest.</p>}
          {!shown.length && <p className="small muted" style={{ padding: 10 }}>Nothing matches.</p>}
        </section>
      </>}</State>
    </Page>
  );
}

function Transfers() {
  const d = useAsync(() => api('/erp/transfers'), []), [send, setSend] = useState(false), [recv, setRecv] = useState(null), s = useSave();
  const cancel = (x) => confirmDo(`Cancel transfer ${x.ref}? The stock goes back to ${x.from}.`) && s.run(`x${x.id}`, async () => { await api(`/erp/transfers/${x.id}/cancel`, { method: 'POST', body: {} }); d.reload(); });
  return <>
    <button type="button" className="btn btn-primary" onClick={() => setSend(true)} disabled={(d.data?.branches.length || 0) < 2}>Send stock to another branch</button>
    {(d.data?.branches.length || 0) < 2 && !d.loading && <span className="small muted">Add a second branch first (ERP → Settings).</span>}
    <Alert>{s.err}</Alert>
    <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="No transfers yet." onRetry={d.reload}>
      <section className="card" style={{ padding: 6 }}>{d.data?.items.map((x) => (
        <div key={x.id} className="list-row" style={{ alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="grow"><b>{x.ref}: {x.from} → {x.to}</b><span className="small muted" style={{ display: 'block' }}>{x.lines.map((l) => `${l.qty} × ${l.name}${l.got !== null && l.got < l.qty ? ` (got ${l.got})` : ''}`).join(', ')} · sent {when(x.created_at)}{x.dispatched_by ? ` by ${x.dispatched_by}` : ''}{x.received_by ? ` · ${x.status === 'cancelled' ? 'cancelled' : 'received'} by ${x.received_by}` : ''}</span></span>
          <Chip s={x.status} />
          {x.status === 'in_transit' && <><button type="button" className="btn btn-small btn-primary" onClick={() => setRecv(x)}>Receive</button><Btn variant="ghost" className="btn-small" loading={s.busy === `x${x.id}`} onClick={() => cancel(x)}>Cancel</Btn></>}
        </div>))}</section>
    </State>
    {send && <SendSheet branches={d.data.branches} onClose={() => setSend(false)} onDone={() => { setSend(false); d.reload(); }} />}
    {recv && <ReceiveSheet x={recv} onClose={() => setRecv(null)} onDone={() => { setRecv(null); d.reload(); }} />}
  </>;
}

function SendSheet({ branches, onClose, onDone }) {
  const [from, setFrom] = useState(branches[0]?.id || ''), [to, setTo] = useState(branches[1]?.id || ''), [q, setQ] = useState(''), [found, setFound] = useState([]), [lines, setLines] = useState([]), [note, setNote] = useState(''), s = useSave();
  useEffect(() => { const t = setTimeout(() => { if (q.trim().length >= 2) api(`/erp/products?q=${encodeURIComponent(q.trim())}&branchId=${from}&limit=20`).then((r) => setFound(r.items)).catch(() => setFound([])); else setFound([]); }, 250); return () => clearTimeout(t); }, [q, from]);
  const add = (p) => { if (!lines.some((l) => l.id === p.id)) setLines([...lines, { id: p.id, name: p.name, have: p.qty, qty: 1 }]); setQ(''); setFound([]); };
  const go = () => s.run('go', async () => { await api('/erp/transfers', { method: 'POST', body: { fromBranchId: from, toBranchId: to, note: note || undefined, lines: lines.map((l) => ({ productId: l.id, qty: Number(l.qty) })) } }); onDone(); });
  return <Sheet title="Send stock" onClose={onClose}>
    <div className="stack" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
      <div className="grid-2"><Field label="From"><select value={from} onChange={(e) => { setFrom(e.target.value); setLines([]); }}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field><Field label="To"><select value={to} onChange={(e) => setTo(e.target.value)}>{branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field></div>
      <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a product by name, SKU or barcode" aria-label="Find a product" />
      {found.map((p) => <button key={p.id} type="button" className="list-row" onClick={() => add(p)} style={{ background: 'none', border: 0, textAlign: 'left', cursor: 'pointer', color: 'inherit' }}>{p.name} <span className="small muted">· {p.qty} in stock</span></button>)}
      {lines.map((l, i) => <div key={l.id} className="row" style={{ alignItems: 'center' }}><span className="grow small"><b>{l.name}</b> · {l.have} here</span><input type="number" min={0.01} step="any" value={l.qty} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))} aria-label={`Quantity of ${l.name}`} style={{ width: 90 }} /><button type="button" className="btn btn-ghost btn-small" onClick={() => setLines(lines.filter((_, j) => j !== i))} aria-label={`Remove ${l.name}`}>✕</button></div>)}
      <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. Sent with Peter, KDA 123A" /></Field>
      <span className="small muted">The stock leaves {branches.find((b) => b.id === from)?.name} now and shows as “on the road” until the other branch receives it.</span>
      <Btn loading={s.busy === 'go'} disabled={!lines.length || from === to || lines.some((l) => !(Number(l.qty) > 0))} onClick={go}>Send</Btn>
      <Alert>{s.err || (from === to ? 'Choose two different branches' : '')}</Alert>
    </div>
  </Sheet>;
}

function ReceiveSheet({ x, onClose, onDone }) {
  const [got, setGot] = useState(Object.fromEntries(x.lines.map((l) => [l.product_id, l.qty]))), s = useSave();
  const go = () => s.run('go', async () => { const r = await api(`/erp/transfers/${x.id}/receive`, { method: 'POST', body: { lines: x.lines.map((l) => ({ productId: l.product_id, got: Number(got[l.product_id]) })) } }); if (r.short.length) alert(`Received. Missing: ${r.short.map((m) => `${m.missing} × ${m.name}`).join(', ')}. The missing stock was written off (KES ${r.shortValue}).`); onDone(); });
  return <Sheet title={`Receive ${x.ref}`} onClose={onClose}>
    <div className="stack">
      <span className="small muted">Count what arrived. If something is missing, type the number that really came.</span>
      {x.lines.map((l) => <div key={l.product_id} className="row" style={{ alignItems: 'center' }}><span className="grow small"><b>{l.name}</b> · sent {l.qty}</span><input type="number" min={0} max={l.qty} step="any" value={got[l.product_id]} onChange={(e) => setGot({ ...got, [l.product_id]: e.target.value })} aria-label={`Received ${l.name}`} style={{ width: 90 }} /></div>)}
      <Btn loading={s.busy === 'go'} onClick={go}>Confirm received at {x.to}</Btn>
      <Alert>{s.err}</Alert>
    </div>
  </Sheet>;
}

function Roles() {
  const d = useAsync(() => api('/erp/roles/preview'), []);
  return <State loading={d.loading} error={d.error} onRetry={d.reload}>{d.data && <>
    <p className="small muted">This is read from the same rules the server checks, so it always matches what each role can really do. Your role: <b>{d.data.me}</b>.</p>
    {d.data.roles.map((r) => <section key={r.role} className="card stack" style={{ gap: 6 }}>
      <b style={{ textTransform: 'capitalize' }}>{r.role}{r.role === d.data.me ? ' (you)' : ''}</b>
      <div className="row wrap" style={{ gap: 6 }}>{r.can.length ? r.can.map((c) => <span key={c.area} className="chip on">✓ {c.label}</span>) : <span className="small muted">Can look only</span>}</div>
      {r.limits && <span className="small muted">Limits: discount up to {r.limits.max_discount_percent}% · {r.limits.can_void ? 'can' : 'cannot'} void · refunds up to KES {r.limits.max_refund}</span>}
    </section>)}
  </>}</State>;
}