// 76. NEW FILE: src/pages/plus/Market.jsx
/**
 * Batch 8 — Jamii Market: questions and answers on an item (shown on the item page), return/cancel requests (order page and
 * /market/returns), recently viewed (/market/recent) and the seller's questions inbox (/market/questions).
 */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { useAuth } from '../../auth.jsx';
import { Chip, State, Tabs, confirmDo, useSave, when, words } from './kit.jsx';

/** On the item page: questions and answers; the seller answers or hides here. Also notes the item as recently viewed. */
export function ItemQuestions({ itemId }) {
  const { user } = useAuth(), d = useAsync(() => api(`/market/items/${itemId}/questions`), [itemId]);
  const [q, setQ] = useState(''), [ans, setAns] = useState({}), s = useSave();
  useEffect(() => { if (user) api(`/market/items/${itemId}/viewed`, { method: 'POST', body: {} }).catch(() => { }); }, [itemId, user]);
  const ask = (e) => { e.preventDefault(); s.run('ask', async () => { await api(`/market/items/${itemId}/questions`, { method: 'POST', body: { question: q } }); setQ(''); d.reload(); }, 'Sent. The seller is told; the answer will show here.'); };
  const answer = (id) => s.run(`a${id}`, async () => { await api(`/market/questions/${id}/answer`, { method: 'POST', body: { answer: ans[id] } }); d.reload(); });
  const hide = (x) => s.run(`h${x.id}`, async () => { await api(`/market/questions/${x.id}/hide`, { method: 'POST', body: { hidden: !x.hidden } }); d.reload(); });
  const items = d.data?.items || [], seller = d.data?.seller;
  return (
    <section className="card stack" id="questions" aria-labelledby="qa-h">
      <h3 id="qa-h" style={{ margin: 0 }}>Questions about this item</h3>
      {!items.length && !d.loading && <span className="small muted">No questions yet.</span>}
      {items.map((x) => <div key={x.id} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4, opacity: x.hidden ? 0.5 : 1 }}>
        <span><b>Q:</b> {x.question} <span className="small muted">— {x.asked_by}, {when(x.at)}</span></span>
        {x.answer ? <span><b>A:</b> {x.answer}</span> : <span className="small muted">{x.mine ? 'Waiting for the seller to answer' : 'Not answered yet'}</span>}
        {seller && <div className="row wrap">
          {!x.answer && <><input className="input grow" value={ans[x.id] || ''} onChange={(e) => setAns({ ...ans, [x.id]: e.target.value })} maxLength={1000} placeholder="Your answer" aria-label="Your answer" /><Btn className="btn-small" loading={s.busy === `a${x.id}`} disabled={!ans[x.id]?.trim()} onClick={() => answer(x.id)}>Answer</Btn></>}
          <button type="button" className="btn btn-ghost btn-small" onClick={() => hide(x)}>{x.hidden ? 'Show' : 'Hide'}</button>
        </div>}
      </div>)}
      {user && !seller && <form className="row wrap" onSubmit={ask}><input className="input grow" value={q} onChange={(e) => setQ(e.target.value)} maxLength={500} placeholder="Ask the seller about size, colour, delivery…" aria-label="Your question" /><Btn type="submit" loading={s.busy === 'ask'} disabled={q.trim().length < 5}>Ask</Btn></form>}
      {s.ok && <span className="small" role="status">✓ {s.ok}</span>}<Alert>{s.err}</Alert>
    </section>
  );
}

const REASONS = [['damaged', 'It arrived damaged'], ['wrong_item', 'Wrong item'], ['not_as_described', 'Not as described'], ['late', 'Taking too long'], ['changed_mind', 'I changed my mind'], ['other', 'Something else']];
/** On the order page (buyer), after it arrives: ask to return. (Before it is sent, the order page already cancels at once.) */
export function ReturnRequest({ orderId, status }) {
  const kind = ['delivered', 'released'].includes(status) ? 'return' : null;
  const [open, setOpen] = useState(false), [f, setF] = useState({ reason: 'damaged', details: '' }), [done, setDone] = useState(false), s = useSave();
  if (!kind) return null;
  const send = (e) => { e.preventDefault(); s.run('go', async () => { await api(`/market/orders/${orderId}/returns`, { method: 'POST', body: { kind, reason: f.reason, details: f.details || undefined } }); setDone(true); setOpen(false); }); };
  return <>
    {done ? <div className="alert alert-info" role="status">Request sent. Follow it in <Link to="/market/returns">My returns</Link>.</div>
      : <button type="button" className="btn btn-ghost btn-small" onClick={() => setOpen(true)}>Ask to return</button>}
    {open && <Sheet title="Ask to return" onClose={() => setOpen(false)}>
      <form className="stack" onSubmit={send}>
        <Field label="Why?"><select value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })}>{REASONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Details (optional)"><textarea rows={3} maxLength={1000} value={f.details} onChange={(e) => setF({ ...f, details: e.target.value })} placeholder="What happened?" /></Field>
        <span className="small muted">The seller answers here. Your money stays held safely until the order is settled; any refund goes back the way you paid.</span>
        <Btn type="submit" loading={s.busy === 'go'}>Send request</Btn><Alert>{s.err}</Alert>
      </form>
    </Sheet>}
  </>;
}

/** /market/returns — my requests as a buyer, and requests on my sales as a seller. */
export function MarketReturns() {
  const [params, setParams] = useSearchParams(), as = params.get('as') === 'seller' ? 'seller' : 'buyer';
  const d = useAsync(() => api(`/market/returns?as=${as}`), [as]), s = useSave(), [note, setNote] = useState({});
  const move = (x, status) => (status !== 'withdrawn' || confirmDo('Withdraw this request?')) && s.run(`${x.id}${status}`, async () => { await api(`/market/returns/${x.id}/status`, { method: 'POST', body: { status, note: note[x.id] || undefined } }); d.reload(); });
  const NEXT = as === 'seller' ? { requested: [['accepted', 'Accept'], ['rejected', 'Decline']], accepted: [['received', 'Item came back'], ['closed', 'Close']], received: [['closed', 'Close']] } : { requested: [['withdrawn', 'Withdraw']], accepted: [['withdrawn', 'Withdraw']] };
  return (
    <Page title="Returns & cancellations" subtitle="Jamii Market" back="/market/orders">
      <Tabs tabs={[['buyer', 'My requests'], ['seller', 'On my sales']]} value={as} onChange={(k) => setParams({ as: k }, { replace: true })} />
      <Alert>{s.err}</Alert>
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText={as === 'seller' ? 'No buyer has asked to return or cancel.' : 'You have not asked to return or cancel anything. Open an order to do it.'} onRetry={d.reload}>
        {d.data?.items.map((x) => <section key={x.id} className="card stack" style={{ gap: 6 }}>
          <div className="row wrap" style={{ alignItems: 'center' }}><b className="grow">{x.kind === 'cancel' ? 'Cancel' : 'Return'} · order <Link to={`/market/orders/${x.order_id}`}>{x.order_code}</Link></b><Chip s={x.status} /></div>
          <span className="small muted">{x.items} · {x.shop}{as === 'seller' && x.buyer ? ` · buyer ${x.buyer}` : ''}</span>
          <span className="small">Reason: <b>{words(x.reason)}</b>{x.details ? ` — ${x.details}` : ''}</span>
          <ol className="small muted" style={{ margin: 0, paddingLeft: 18 }}>{x.history.map((h, i) => <li key={i}>{words(h.status)} · {when(h.at)}{h.by ? ` · ${h.by}` : ''}{h.note ? ` — ${h.note}` : ''}</li>)}</ol>
          {NEXT[x.status] && <div className="row wrap">
            <input className="input grow" value={note[x.id] || ''} onChange={(e) => setNote({ ...note, [x.id]: e.target.value })} maxLength={500} placeholder="Note for the other side (optional)" aria-label="Note" />
            {NEXT[x.status].map(([k, l]) => <Btn key={k} variant={k === 'rejected' || k === 'withdrawn' ? 'ghost' : 'primary'} className="btn-small" loading={s.busy === `${x.id}${k}`} onClick={() => move(x, k)}>{l}</Btn>)}
          </div>}
        </section>)}
      </State>
    </Page>
  );
}

/** /market/recent — items I looked at lately. */
export function MarketRecent() {
  const d = useAsync(() => api('/market/recent'), []), s = useSave();
  const clear = () => confirmDo('Clear the list of items you viewed?') && s.run('c', async () => { await api('/market/recent', { method: 'DELETE' }); d.reload(); });
  return (
    <Page title="Recently viewed" subtitle="Jamii Market" back="/market" action={d.data?.items.length ? <button type="button" className="btn btn-ghost btn-small" onClick={clear}>Clear</button> : null}>
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="Items you open in the market show here." onRetry={d.reload}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>{d.data?.items.map((x) => <Link key={x.id} to={`/market/item/${x.id}`} className="card" style={{ color: 'inherit', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {x.image ? <img src={x.image} alt="" style={{ width: '100%', aspectRatio: '1', objectFit: 'cover', borderRadius: 10 }} loading="lazy" /> : <div style={{ aspectRatio: '1', background: 'var(--soft, #f3f4f6)', borderRadius: 10 }} />}
          <b className="small">{x.title}</b><span className="small">KES {Number(x.price).toLocaleString('en-KE')}</span>{x.status !== 'active' && <span className="small muted">{words(x.status)}</span>}
        </Link>)}</div>
      </State>
    </Page>
  );
}

/** /market/questions — the seller's questions inbox, unanswered first. */
export function SellerQuestions() {
  const d = useAsync(() => api('/market/seller/questions'), []);
  return (
    <Page title="Buyers' questions" subtitle={d.data ? `${d.data.waiting} waiting` : 'Jamii Market'} back="/market/my">
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="No questions yet." onRetry={d.reload}>
        <section className="card" style={{ padding: 6 }}>{d.data?.items.map((x) => <Link key={x.id} to={`/market/item/${x.item?.id}#questions`} className="list-row" style={{ color: 'inherit', alignItems: 'center', gap: 8 }}>
          <span className="grow"><b>{x.question}</b><span className="small muted" style={{ display: 'block' }}>{x.item?.title} · {x.shop} · {when(x.at)}</span></span>{x.answer ? <Chip s="done" /> : <Chip s="waiting" />}
        </Link>)}</section>
      </State>
    </Page>
  );
}