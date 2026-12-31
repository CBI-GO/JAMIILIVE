/** v5 public supermarket shop: /s/:slug — browse, basket, pay with M-Pesa prompt (or Jamii Wallet Allow), track the order. */
import { useMemo, useState } from 'react';
import { AddBrandApp } from '../../components/AppCentre.jsx';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, kes } from '../../api.js';
import PayStatus from '../../components/PayStatus.jsx';
import { Alert, Btn, Field, useAsync } from '../../components/ui.jsx';
import { Shell, savedPhone, savePhone } from '../pay/PublicPages.jsx';

export default function Store() {
  const { slug } = useParams();
  const [branch, setBranch] = useState('');
  const d = useAsync(() => api(`/store/${slug}${branch ? `?branch=${branch}` : ''}`), [slug, branch]);
  const [q, setQ] = useState('');
  const [cart, setCart] = useState({});
  const [step, setStep] = useState('shop');
  const [f, setF] = useState({ phone: savedPhone(), name: '', fulfilment: 'pickup', address: '' });
  const [pay, setPay] = useState(null);
  const [err, setErr] = useState('');
  const x = d.data;
  const items = useMemo(() => (x?.products || []).filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())), [x, q]);
  const lines = Object.entries(cart).filter(([, n]) => n > 0).map(([id, n]) => ({ p: x.products.find((pp) => pp.id === id), n })).filter((l) => l.p);
  const sub = lines.reduce((s, l) => s + l.n * Number(l.p.price), 0);
  const fee = f.fulfilment === 'delivery' ? x?.store.deliveryFee || 0 : 0;
  const color = x?.store.branding?.color;
  return (
    <div style={color ? { '--forest': color } : undefined}>
      <Shell>
        {d.error && <Alert>{d.error}</Alert>}
        {x && (
          <div className="stack">
            <div className="pay-merchant"><h2>{x.store.name} {x.store.verified && <span className="pill pill-ok">✓</span>}</h2>
              <AddBrandApp kind="b" slug={slug} name={x.store.name} />
              <Link className="btn btn-ghost btn-small" to={`/chat/to-business?slug=${slug}`}>Chat with the shop</Link>
              {x.branches.length > 1 && <select aria-label="Branch" value={branch || x.branchId} onChange={(e) => { setBranch(e.target.value); setCart({}); }}>{x.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}</div>
            {pay ? <PayStatus pay={pay} onRetry={() => setPay(null)} successExtra={<Alert kind="ok">Order {pay.orderNo} placed. The Jamii app tells you when it's ready. <a className="link" href={pay.trackUrl}>Track</a></Alert>} /> : step === 'shop' ? (
              <>
                <input aria-label="Search" placeholder="Search products" value={q} onChange={(e) => setQ(e.target.value)} />
                <div className="store-grid">{items.slice(0, 200).map((p) => (
                  <div key={p.id} className="store-item">
                    {p.image ? <img src={p.image} alt="" /> : <div className="ph" />}
                    <b>{p.name}</b><span className="small">{kes(p.price)} / {p.unit}</span>
                    <div className="row gap"><button className="step" aria-label="Less" onClick={() => setCart({ ...cart, [p.id]: Math.max(0, (cart[p.id] || 0) - 1) })}>−</button>
                      <span>{cart[p.id] || 0}</span><button className="step" aria-label="More" disabled={(cart[p.id] || 0) >= Number(p.qty)} onClick={() => setCart({ ...cart, [p.id]: (cart[p.id] || 0) + 1 })}>+</button></div>
                  </div>
                ))}</div>
                {lines.length > 0 && <div className="store-bar"><span>{lines.reduce((s, l) => s + l.n, 0)} items · {kes(sub)}</span><Btn onClick={() => setStep('checkout')}>Checkout</Btn></div>}
              </>
            ) : (
              <div className="stack">
                <div className="card list">{lines.map((l) => <div key={l.p.id} className="list-row"><span>{l.n} × {l.p.name}</span><span>{kes(l.n * l.p.price)}</span></div>)}
                  {fee > 0 && <div className="list-row"><span>Delivery</span><span>{kes(fee)}</span></div>}<div className="list-row"><b>Total</b><b>{kes(sub + fee)}</b></div>
                  <span className="muted small">Promotions are applied at checkout, so you may pay less.</span></div>
                <div className="chips"><button className={`chip ${f.fulfilment === 'pickup' ? 'on' : ''}`} onClick={() => setF({ ...f, fulfilment: 'pickup' })}>Pick up</button><button className={`chip ${f.fulfilment === 'delivery' ? 'on' : ''}`} onClick={() => setF({ ...f, fulfilment: 'delivery' })}>Deliver{x.store.deliveryFee ? ` (+${kes(x.store.deliveryFee)})` : ''}</button></div>
                {f.fulfilment === 'delivery' && <Field label="Address / landmark"><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>}
                <Field label="Your name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Field label="M-Pesa number"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
                <Alert>{err}</Alert>
                <Btn onClick={async () => {
                  setErr('');
                  try { savePhone(f.phone); const r = await api(`/store/${slug}/order`, { method: 'POST', body: { branchId: branch || x.branchId, phone: f.phone, name: f.name || undefined, fulfilment: f.fulfilment, address: f.address || undefined, items: lines.map((l) => ({ productId: l.p.id, qty: l.n })) } }); setPay(r); }
                  catch (e) { setErr(e.message); }
                }}>Pay & order</Btn>
                <Btn variant="ghost" onClick={() => setStep('shop')}>Back</Btn>
              </div>
            )}
          </div>
        )}
      </Shell>
    </div>
  );
}

export function OrderTrack() {
  const { slug, no } = useParams();
  const k = new URLSearchParams(useLocation().search).get('k');
  const d = useAsync(() => api(`/store/${slug}/o/${no}?k=${encodeURIComponent(k || '')}`), [slug, no]);
  const o = d.data;
  const steps = ['awaiting_payment', 'paid', 'picking', 'ready', 'out_for_delivery', 'completed'];
  return (
    <Shell title={`Order ${no}`}>
      {d.error && <Alert>{d.error}</Alert>}
      {o && <><div className="small">{o.shop} · {o.fulfilment} · {kes(o.total)}</div>
        <ol className="steps">{['Waiting for payment', 'Paid', 'Packing', 'Ready', 'On the way', 'Done'].map((l, i) => <li key={l} className={steps.indexOf(o.status) >= i ? 'done' : ''}>{l}</li>)}</ol>
        <ul className="small">{o.lines.map((l, i) => <li key={i}>{Number(l.qty)} × {l.name}</li>)}</ul></>}
    </Shell>
  );
}