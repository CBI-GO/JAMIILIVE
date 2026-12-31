/**
 * v16 Escrow delivery orders: buyer, seller and rider screens.
 * Paid & held in Jamii escrow → packed → on the way (rider) → buyer confirms → split to seller + rider instantly.
 */
import Agree, { useAgree } from '../components/Agree.jsx';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, kes, fmtDate } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Page, feedback, useAsync } from '../components/ui.jsx';
import { Img } from './Market.jsx';
import { ReturnRequest } from './plus/Market.jsx';

const STEPS = [['paid_held', 'Paid · held safely', 'shield'], ['packed', 'Packed', 'bag'], ['on_the_way', 'On the way', 'truck'], ['released', 'Received · paid out', 'check']];
const STATUS = { paid_held: 'Money held safely', packed: 'Being packed', on_the_way: 'On the way', delivered: 'Delivered — confirm', released: 'Completed', disputed: 'In dispute', refunded: 'Refunded' };
const idx = (s) => (s === 'delivered' ? 2.5 : s === 'disputed' ? -1 : STEPS.findIndex((x) => x[0] === s));

export function EscrowCheckout({ total, onDone }) {
  const [addr, setAddr] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''), [ok, setOk] = useAgree('market');
  const go = async () => {
    setBusy(true); setErr('');
    try { const r = await api('/market/orders/checkout', { method: 'POST', body: { address: addr } }); feedback(true); onDone(r); } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(false); }
  };
  return (
    <section className="escrow-box">
      <div className="escrow-head"><span className="escrow-ico"><Icon name="shield" size={22} /></span><div><b>Pay safely — escrow</b><span className="small">Your money waits in Jamii escrow. The seller and the rider are paid only when you say you received it.</span></div></div>
      <ol className="escrow-steps small"><li>Pay now from your wallet — it is <b>held</b>, not sent.</li><li>Rider brings it. Check it at the door.</li><li>Tap <b>I received it</b> → seller and rider are paid at once.</li></ol>
      <input placeholder="Deliver to (estate, street, landmark)" value={addr} onChange={(e) => setAddr(e.target.value)} />
      <Agree ok={ok} set={setOk} to="/terms#market" />
      <Alert>{err}</Alert>
      <Btn className="btn-lg" loading={busy} disabled={!ok || addr.trim().length < 3} onClick={go}><Icon name="shield" size={18} /> Pay {kes(total)} into escrow</Btn>
    </section>
  );
}

export function MyOrders({ sales }) {
  const d = useAsync(() => api(sales ? '/market/orders/sales' : '/market/orders'), [sales]);
  const items = d.data?.items || [];
  return (
    <Page title={sales ? 'Orders to deliver' : 'My orders'} back={sales ? '/market/my' : '/market'}>
      <div className="seg"><Link to="/market/orders" className={!sales ? 'on' : ''}>I bought</Link><Link to="/market/sales" className={sales ? 'on' : ''}>I sold</Link></div>
      {d.error && <Alert>{d.error}</Alert>}
      {items.map((o) => (
        <Link key={o.id} to={`/market/orders/${o.id}`} className="order-row">
          <Img className="order-img" src={o.lines[0]?.image} seed={o.lines[0]?.itemId} alt="" />
          <div className="grow"><b>{sales ? o.buyer?.name : o.shop?.name}</b><span className="small muted">{o.lines.map((l) => `${l.qty}× ${l.title}`).join(', ')}</span><span className={`ord-st ${o.status}`}>{STATUS[o.status] || o.status}</span></div>
          <b>{kes(o.total)}</b>
        </Link>))}
      {d.data && !items.length && <div className="empty-card"><Icon name="bag" size={28} /><b>No orders yet</b></div>}
    </Page>
  );
}

/** After the goods arrive: one review for each item. It can be changed later. */
function RateOrder({ id, lines }) {
  const items = lines.filter((l, i) => lines.findIndex((x) => x.itemId === l.itemId) === i), [r, setR] = useState({}), [msg, setMsg] = useState({}), [busy, setBusy] = useState('');
  const [verified, setVerified] = useState(true);
  useEffect(() => { api(`/market/orders/${id}/reviews`).then((x) => { setVerified(x.verified !== false); setR(Object.fromEntries(x.items.map((y) => [y.itemId, { endorse: y.endorsed, body: y.body, done: true }]))); }).catch(() => {}); }, [id]);
  const set = (k, p) => setR((x) => ({ ...x, [k]: { body: '', ...x[k], ...p, done: false } }));
  const send = async (k) => { setBusy(k); setMsg({}); try { await api(`/market/orders/${id}/review`, { method: 'POST', body: { itemId: k, endorse: !!r[k].endorse && verified, body: r[k].body || undefined } }); setR((x) => ({ ...x, [k]: { ...x[k], done: true } })); feedback(true); } catch (e) { setMsg({ [k]: e.message }); } finally { setBusy(''); } };
  return (
    <section className="card stack"><h3>How was it?</h3>{items.map((l) => { const x = r[l.itemId] || {}; return (
      <div key={l.itemId} className="stack rate"><b>{l.title}</b>
        {!x.done && <>
          {verified ? <label className={`rate-endorse ${x.endorse ? 'on' : ''}`}><input type="checkbox" checked={!!x.endorse} onChange={(e) => set(l.itemId, { endorse: e.target.checked })} /><span><b>✔ Endorse this product</b><span className="small muted">Your name shows among the people who trust it</span></span></label>
            : <span className="small muted">Only verified people can endorse. You can still tell other buyers how it was.</span>}
          <textarea rows={2} maxLength={600} value={x.body || ''} onChange={(e) => set(l.itemId, { body: e.target.value })} placeholder="Tell other buyers how it was" aria-label="Your review" />
          <Btn loading={busy === l.itemId} disabled={!x.endorse && !x.body?.trim()} onClick={() => send(l.itemId)}>{x.endorse ? 'Endorse and send' : 'Send review'}</Btn></>}
        {x.done && <span className="small muted">Thank you.{x.endorse ? ' You endorsed it.' : ''} Your words help other buyers.</span>}<Alert>{msg[l.itemId]}</Alert></div>); })}</section>
  );
}

export function OrderPage() {
  const { id } = useParams();
  const d = useAsync(() => api(`/market/orders/${id}`), [id]);
  useEffect(() => { const t = setInterval(() => d.reload(), 5000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [rider, setRider] = useState({ name: '', phone: '', plate: '' }); const [code, setCode] = useState(''); const [why, setWhy] = useState(''); const [disp, setDisp] = useState(false);
  const o = d.data?.order; const as = d.data?.as;
  const run = async (k, path, body) => { setBusy(k); setErr(''); try { await api(`/market/orders/${id}/${path}`, { method: 'POST', body }); feedback(true); d.reload(); } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(''); } };
  if (!o) return <Page title="Order" back="/market/orders">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  const i = idx(o.status); const open = ['paid_held', 'packed', 'on_the_way', 'delivered'].includes(o.status);
  return (
    <Page title={`Order ${o.ref}`} subtitle={as === 'seller' ? `to ${o.buyer?.name}` : o.shop?.name} back={as === 'seller' ? '/market/sales' : '/market/orders'}>
      <section className={`ord-hero ${o.status}`}>
        <span className="small">{STATUS[o.status]}</span><b>{kes(o.total)}</b>
        <span className="small">{o.status === 'released' ? `Seller got ${kes(o.split?.paidSeller || 0)} · rider got ${kes(o.split?.paidRider || o.deliveryFee)}` : o.status === 'refunded' ? 'Money back in the buyer’s wallet' : 'Held by Jamii escrow — nobody has been paid yet'}</span>
      </section>
      {o.status !== 'disputed' && o.status !== 'refunded' && <div className="ord-steps">{STEPS.map(([k, l, ic], j) => <div key={k} className={`ord-step ${i >= j ? 'done' : ''} ${Math.ceil(i) === j ? 'now' : ''}`}><span><Icon name={ic} size={16} /></span><small>{l}</small></div>)}</div>}
      {o.dispute && <Alert>Dispute: {o.dispute}</Alert>}
      {as === 'buyer' && open && o.deliveryCode && <section className="deliv-code"><span className="small">Your delivery code — give it to the rider only after you check the goods</span><b>{o.deliveryCode.split('').join(' ')}</b></section>}
      {o.rider && <section className="rider-card"><span className="rider-ico"><Icon name="truck" size={22} /></span><div className="grow"><b>{o.rider.name}</b><span className="small muted">Rider{o.rider.plate ? ` · ${o.rider.plate}` : ''}</span></div>
        <a className="btn btn-small" href={`tel:+${o.rider.phone}`}><Icon name="call" size={14} /> Call</a></section>}
      <section className="inst-sec">{o.lines.map((l, k) => <div key={k} className="cart-line"><Img className="cart-img" src={l.image} seed={l.itemId} alt="" /><div className="grow"><b>{l.title}</b>{l.choice && <span className="small">{l.choice}</span>}<span className="small muted">{l.qty} × {kes(l.price)}</span></div><b>{kes(l.qty * l.price)}</b></div>)}
        <div className="list-row"><span className="small">Delivery (paid to the rider)</span><b>{kes(o.deliveryFee)}</b></div>
        <div className="list-row"><span className="small"><Icon name="pin" size={12} /> {o.delivery}</span></div></section>
      {as === 'buyer' && o.status === 'released' && <RateOrder id={id} lines={o.lines} />}
      {as === 'buyer' && <ReturnRequest orderId={id} status={o.status} />}
      <Alert>{err}</Alert>
      {as === 'buyer' && open && <div className="stack">
        <Btn className="btn-lg" loading={busy === 'c'} disabled={o.status === 'paid_held' || o.status === 'packed'} onClick={() => run('c', 'confirm', {})}><Icon name="check" size={18} /> I received it — pay seller & rider</Btn>
        {['paid_held', 'packed'].includes(o.status) && <button type="button" className="btn btn-ghost" onClick={() => run('x', 'cancel', {})}>Cancel order (full refund)</button>}
        {!disp ? <button type="button" className="link danger small" onClick={() => setDisp(true)}>Something wrong? Open a dispute</button>
          : <div className="stack"><textarea rows={3} placeholder="What is wrong? (at least 10 characters)" value={why} onChange={(e) => setWhy(e.target.value)} /><Btn variant="danger" disabled={why.trim().length < 10} loading={busy === 'd'} onClick={() => run('d', 'dispute', { reason: why })}>Open dispute — keep money held</Btn></div>}
      </div>}
      {as === 'seller' && open && <div className="stack">
        {o.status === 'paid_held' && <Btn loading={busy === 'p'} onClick={() => run('p', 'pack', {})}><Icon name="bag" size={16} /> Mark packed</Btn>}
        {['paid_held', 'packed'].includes(o.status) && <section className="inst-sec stack"><h3><Icon name="truck" size={18} /> Hand to a rider</h3>
          <input placeholder="Rider name" value={rider.name} onChange={(e) => setRider({ ...rider, name: e.target.value })} />
          <div className="grid-2"><input placeholder="Rider phone" inputMode="tel" value={rider.phone} onChange={(e) => setRider({ ...rider, phone: e.target.value })} /><input placeholder="Plate (optional)" value={rider.plate} onChange={(e) => setRider({ ...rider, plate: e.target.value.toUpperCase() })} /></div>
          <Btn loading={busy === 'r'} disabled={rider.name.length < 2 || rider.phone.length < 9} onClick={() => run('r', 'dispatch', rider)}>Send with rider</Btn>
          <span className="small muted">The rider’s fee ({kes(o.deliveryFee)}) is paid to their own wallet when the buyer confirms.</span></section>}
        <button type="button" className="btn btn-ghost" onClick={() => run('x', 'cancel', {})}>Cancel & refund buyer</button>
      </div>}
      {(as === 'rider' || as === 'seller') && o.status === 'on_the_way' && <section className="inst-sec stack"><h3>At the door</h3>
        <input className="code-input" inputMode="numeric" maxLength={4} placeholder="••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Buyer's code" />
        <Btn loading={busy === 'k'} disabled={code.length !== 4} onClick={() => run('k', 'confirm', { code })}>Confirm with buyer’s code</Btn>
        <button type="button" className="link small" onClick={() => run('dl', 'delivered', {})}>Buyer not answering? Mark delivered (auto-pays in 48 h unless they dispute)</button></section>}
      <section className="inst-sec"><h3>History</h3>{(o.timeline || []).map((t, j) => <div key={j} className="list-row"><span className="small">{STATUS[t.what] || t.what} · {t.by}</span><span className="small muted">{fmtDate(t.at)}</span></div>)}</section>
    </Page>
  );
}

/** v16 receipts sent by shops' own tills (supermarkets, chemists) — kept in the buyer's app */
export function StoreReceipts() {
  const d = useAsync(() => api('/store-receipts'), []);
  const [open, setOpen] = useState(null);
  return (
    <Page title="Shop receipts" subtitle="From supermarkets & chemists that send e-receipts" back="/money">
      {d.error && <Alert>{d.error}</Alert>}
      {(d.data?.items || []).map((r) => (
        <button key={r.id} type="button" className={`srcpt ${open === r.id ? 'open' : ''}`} onClick={() => setOpen(open === r.id ? null : r.id)}>
          <span className="srcpt-top"><span className="srcpt-logo" style={{ background: r.branding?.color || '#334155' }}>{r.shop.slice(0, 2).toUpperCase()}</span><span className="grow"><b>{r.shop}</b><span className="small muted">{fmtDate(r.created_at)} · {r.ref}{r.paid_with ? ` · ${r.paid_with}` : ''}</span></span><b>{kes(r.total)}</b></span>
          {open === r.id && <span className="srcpt-lines">{(r.lines || []).map((l, j) => <span key={j}><i>{l.qty}× {l.title}</i><b>{kes(l.qty * l.price)}</b></span>)}<span className="tot"><i>Total</i><b>{kes(r.total)}</b></span></span>}
        </button>))}
      {d.data && !d.data.items.length && <div className="empty-card"><Icon name="receipt" size={28} /><b>No shop receipts yet</b><span className="small">When a supermarket using Jamii e-receipts serves you, the receipt appears here.</span></div>}
    </Page>
  );
}