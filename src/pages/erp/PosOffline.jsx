/** v6 #94 offline till (cash only) + #39 customer-facing display.
 *  Products are cached on this device; cash sales made without network are queued and uploaded later
 *  (the server ignores duplicates by their offline id). */
import { useEffect, useState } from 'react';
import { api, kes } from '../../api.js';
import { Alert, Btn } from '../../components/ui.jsx';

const KEY = 'tt_pos_offline';
const PKEY = 'tt_pos_products';
export const queued = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const saveQ = (q) => { try { localStorage.setItem(KEY, JSON.stringify(q)); } catch { /* full */ } };
export async function cacheProducts() {
  const r = await api('/erp/products?limit=5000');
  try { localStorage.setItem(PKEY, JSON.stringify(r.items.map((p) => ({ id: p.id, name: p.name, price: Number(p.price), sku: p.sku, barcodes: p.barcodes || [] })))); } catch { /* ignore */ }
}
export async function syncOffline() {
  const q = queued();
  if (!q.length) return { saved: 0, skipped: 0 };
  const r = await api('/v6/erp/offline-sync', { method: 'POST', body: { sales: q } });
  saveQ([]);
  return r;
}
/** Live cart for a second screen (customer display) on the same device / browser */
const chan = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('tt_pos') : null;
export const showOnDisplay = (data) => chan?.postMessage(data);

export function OfflineTill({ onClose }) {
  const products = (() => { try { return JSON.parse(localStorage.getItem(PKEY) || '[]'); } catch { return []; } })();
  const [q, setQ] = useState('');
  const [cart, setCart] = useState([]);
  const [cash, setCash] = useState('');
  const [n, setN] = useState(queued().length);
  const [msg, setMsg] = useState('');
  const hits = q.length < 2 ? [] : products.filter((p) => p.barcodes.includes(q) || p.sku === q.toUpperCase() || p.name.toLowerCase().includes(q.toLowerCase())).slice(0, 8);
  const total = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const add = (p) => { setCart((c) => { const i = c.findIndex((x) => x.productId === p.id); if (i >= 0) { const n2 = [...c]; n2[i] = { ...n2[i], qty: n2[i].qty + 1 }; return n2; } return [...c, { productId: p.id, name: p.name, price: p.price, qty: 1 }]; }); setQ(''); };
  useEffect(() => { showOnDisplay({ lines: cart, total }); }, [cart, total]);
  return (
    <div className="card stack">
      <b>Offline till — cash only</b>
      <span className="small muted">{products.length} products saved on this device · {n} sales waiting to upload. Prices and offers are re-checked when they upload.</span>
      {!products.length && <Alert>No products saved on this device yet. Open the till once with network.</Alert>}
      <form onSubmit={(e) => { e.preventDefault(); if (hits[0]) add(hits[0]); }}><input className="big-input" autoFocus aria-label="Scan or search" value={q} onChange={(e) => setQ(e.target.value)} /></form>
      {hits.map((p) => <button key={p.id} className="list-row" onClick={() => add(p)}><span>{p.name}</span><span>{kes(p.price)}</span></button>)}
      {cart.map((i) => <div key={i.productId} className="list-row"><span>{i.qty} × {i.name}</span><span>{kes(i.qty * i.price)}</span></div>)}
      <div className="pos-total"><span>Total</span><b>{kes(total)}</b></div>
      <input aria-label="Cash received" inputMode="decimal" placeholder="Cash received" value={cash} onChange={(e) => setCash(e.target.value)} />
      {Number(cash) > total && <span>Change: <b>{kes(Number(cash) - total)}</b></span>}
      <div className="row gap">
        <Btn disabled={!cart.length || Number(cash) < total} onClick={() => { const qd = [...queued(), { offlineId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: new Date().toISOString(), items: cart.map((i) => ({ productId: i.productId, qty: i.qty })), cash: Number(cash) }]; saveQ(qd); setN(qd.length); setCart([]); setCash(''); setMsg('Saved on this phone'); }}>Save cash sale</Btn>
        <Btn variant="ghost" onClick={async () => { try { const r = await syncOffline(); setN(0); setMsg(`Uploaded ${r.saved} (${r.skipped} already in)`); } catch (e) { setMsg(`Still offline: ${e.message}`); } }}>Upload now</Btn>
        <Btn variant="ghost" onClick={onClose}>Back</Btn>
      </div>
      {msg && <Alert kind="info">{msg}</Alert>}
    </div>
  );
}

/** Open /erp/display on a second screen or tablet facing the customer */
export function CustomerDisplay() {
  const [d, setD] = useState({ lines: [], total: 0 });
  useEffect(() => { if (!chan) return undefined; const h = (e) => setD(e.data); chan.addEventListener('message', h); return () => chan.removeEventListener('message', h); }, []);
  return (
    <div className="kiosk">
      <h1>{d.paid ? 'Thank you!' : 'Your basket'}</h1>
      <div className="kiosk-result" style={{ minWidth: 320 }}>
        {d.lines.map((l, k) => <div key={k} className="row between small"><span>{l.qty} × {l.name}</span><span>{kes(l.qty * l.price)}</span></div>)}
        <b>{kes(d.total)}</b>
      </div>
      <p>Pay with your Jamii QR — no PIN typing, receipt by WhatsApp.</p>
    </div>
  );
}
