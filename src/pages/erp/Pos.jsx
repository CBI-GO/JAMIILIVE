/** v5 POS till: barcode (USB/Bluetooth scanner or camera), search, promotions applied automatically, customer by Jamii QR,
 *  pay by Jamii QR / M-Pesa prompt / cash / card / credit / points, split tender, park & recall, void, returns, receipt, Z report. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { api, kes, fmtTime } from '../../api.js';
import { printReceipt, printerConnected , kickDrawer } from '../../printer.js';
import { OfflineTill, cacheProducts, syncOffline, queued, showOnDisplay } from './PosOffline.jsx';
import { sayAmount } from '../../prefs.js';
import QrScanner from '../../components/QrScanner.jsx';
import { Alert, Btn, Field, feedback } from '../../components/ui.jsx';

export default function Pos() {
  const [till, setTill] = useState(null);
  const [tills, setTills] = useState([]);
  const [v, setV] = useState(null);           // sale view
  const [cart, setCart] = useState([]);       // [{productId, name, qty, price}]
  const [scan, setScan] = useState('');
  const [found, setFound] = useState([]);
  const [msg, setMsg] = useState('');
  const [mode, setMode] = useState(null);     // null | 'qr' | 'cust' | 'cash' | 'phone' | 'close' | 'parked'
  const [busy, setBusy] = useState(false);
  const scanRef = useRef(null);
  const load = useCallback(async () => {
    const r = await api('/erp/till'); setTill(r);
    if (!r.session) setTills((await api('/erp/tills')).items);
  }, []);
  const [offline, setOffline] = useState(typeof navigator !== 'undefined' && !navigator.onLine);
  useEffect(() => { load().then(() => cacheProducts().catch(() => {})).catch((e) => { setMsg(e.message); if (!navigator.onLine) setOffline(true); }); }, [load]);
  useEffect(() => {   // upload queued offline sales when the network comes back
    const on = () => syncOffline().then((r) => r.saved && setMsg(`Uploaded ${r.saved} offline sales`)).catch(() => {});
    const off = () => setOffline(true);
    window.addEventListener('online', on); window.addEventListener('offline', off); if (navigator.onLine && queued().length) on();
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  useEffect(() => { if (v) showOnDisplay({ lines: (v.lines || []).map((l) => ({ name: l.name, qty: Number(l.qty), price: Number(l.line_total) / Number(l.qty) })), total: Number(v.sale?.total || 0), paid: v.sale?.status === 'paid' }); }, [v]);
  useEffect(() => { scanRef.current?.focus(); }, [v, mode]);

  const newSale = async () => { const r = await api('/erp/sales', { method: 'POST' }); setV(r); setCart([]); setMsg(''); return r; };
  const sync = async (items, sale = v) => {
    const s = sale || await newSale();
    const r = await api(`/erp/sales/${s.sale.id}/lines`, { method: 'PUT', body: { items: items.map((i) => ({ productId: i.productId, qty: i.qty })) } });
    setV(r);
  };
  const add = async (p, qty = 1) => {
    const next = [...cart];
    const i = next.findIndex((x) => x.productId === p.id);
    if (i >= 0) next[i] = { ...next[i], qty: next[i].qty + qty }; else next.push({ productId: p.id, name: p.name, qty, price: Number(p.price) });
    setCart(next); feedback(true);
    try { await sync(next); } catch (e) { setMsg(e.message); }
  };
  const onScanCode = async (e) => {
    e?.preventDefault();
    const code = scan.trim(); if (!code) return;
    setScan('');
    // weighed items: "2.5*SKU" or quantity prefix "3*barcode"
    const m = code.match(/^(\d+(?:\.\d+)?)\*(.+)$/);
    try { const r = await api(`/erp/lookup/${encodeURIComponent(m ? m[2] : code)}`); await add(r.product, (m ? Number(m[1]) : 1) * Number(r.product.pack_qty || 1)); }
    catch { const r = await api(`/erp/products?q=${encodeURIComponent(code)}&limit=8`).catch(() => ({ items: [] })); setFound(r.items); if (!r.items.length) { feedback(false); setMsg(`Not found: ${code}`); } }
  };
  const setQty = async (productId, qty) => {
    const next = cart.map((c) => (c.productId === productId ? { ...c, qty } : c)).filter((c) => c.qty > 0);
    setCart(next); try { await sync(next); } catch (e) { setMsg(e.message); }
  };
  const refresh = async () => { if (v) setV(await api(`/erp/sales/${v.sale.id}`)); };
  // poll while waiting for a Jamii payment
  useEffect(() => {
    if (v?.sale?.status !== 'awaiting_payment') return undefined;
    const iv = setInterval(async () => {
      const r = await api(`/erp/sales/${v.sale.id}`); setV(r);
      if (r.sale.status === 'paid') { feedback(true); sayAmount(r.sale.total); setMode(null); }
      if (r.sale.status === 'open' && r.tenders.some((t) => t.status === 'failed')) { feedback(false); setMsg('Payment failed or cancelled — try again or take cash'); }
    }, 2000);
    return () => clearInterval(iv);
  }, [v?.sale?.id, v?.sale?.status]);

  const act = async (fn) => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { setMsg(e.message); feedback(false); } finally { setBusy(false); } };
  const [second, setSecond] = useState(null);   // pay-for-me QR without a phone: { mode, body, msg }
  const [pin, setPin] = useState('');
  const jamii = (body) => act(async () => {
    try {
      const r = await api(`/erp/sales/${v.sale.id}/jamii`, { method: 'POST', body }); setV(r); setMode(null); setSecond(null); setPin('');
      setMsg(r.awaitingApproval ? `${r.customerName}: waiting for "Allow" in their app…` : `Prompt sent to ${r.customerName || 'customer'}…`);
    } catch (e) {
      if (['PIN_QR_REQUIRED', 'PIN_REQUIRED', 'PIN_WRONG'].includes(e.code)) {
        const m = e.code === 'PIN_WRONG' ? second?.mode : e.code;
        setSecond({ mode: m, body: { qr: body.qr, phone: body.phone, amount: body.amount }, msg: e.message, wrong: e.code === 'PIN_WRONG' }); setMode('second'); setPin('');
        return;
      }
      throw e;
    }
  });
  const tender = (method, amount) => act(async () => { const r = await api(`/erp/sales/${v.sale.id}/tender`, { method: 'POST', body: { method, amount } }); setV(r); setMode(null); if (method === 'cash') kickDrawer().catch(() => {}); if (r.sale.status === 'paid') { feedback(true); sayAmount(r.sale.total); } });
  const printIt = async () => {
    const r = await api(`/erp/receipts/${v.sale.id}`);
    if (printerConnected()) {
      await printReceipt({ merchant: r.shop.name, location: r.shop.header, session: `Receipt ${r.sale.receipt_no} · ${r.cashier || ''}`,
        payment: { lines: r.lines.map((l) => ({ qty: Number(l.qty), label: l.name, amount: Number(l.line_total) / Number(l.qty) })), amount: r.sale.total, currency: 'KES',
          transactionCode: r.tenders.map((t) => t.method).join('+'), clientName: r.customer?.name || '' }, paidAt: new Date(r.sale.completed_at).toLocaleString('en-KE') }).catch(() => window.print());
    }
    else window.print();
  };

  if (offline) return <div className="pos stack"><OfflineTill onClose={() => { setOffline(false); load().catch((e) => setMsg(e.message)); }} /></div>;
  if (!till) return <div className="pos">{msg && <Alert>{msg}</Alert>}</div>;
  if (!till.session) return (
    <div className="pos pos-open stack">
      <Link to="/erp" className="link"><Icon name="back" size={18} /> Back</Link>
      <h2>Open a till</h2>
      {tills.map((t) => <TillOpen key={t.id} t={t} onOpen={load} />)}
      {!tills.length && <><p className="muted">No tills yet. The owner or an admin adds the first one.</p><Link className="btn btn-primary" to="/erp/settings">Add a till</Link></>}
      <Alert>{msg}</Alert>
    </div>
  );
  const s = v?.sale;
  const paid = s?.status === 'paid';
  return (
    <div className="pos">
      <header className="pos-head">
        <Link to="/erp" className="link">← ERP</Link><b>{till.session.till_name}</b>
        <span className="small">{till.report.sales} sales · {kes(till.report.total)}</span>
        <button className="link" onClick={async () => { setMode('parked'); }}>Parked</button>
        <button className="link" onClick={() => setOffline(true)}>Offline till{queued().length ? ` (${queued().length})` : ''}</button>
        <a className="link" href="/erp/display" target="_blank" rel="noreferrer">Customer screen</a>
        <button className="link" onClick={() => kickDrawer().then((ok) => setMsg(ok ? 'Drawer opened' : 'Connect the receipt printer first'))}>Drawer</button>
        <button className="link" onClick={() => setMode('close')}>Close till</button>
      </header>
      <div className="pos-body">
        <section className="pos-cart">
          <form onSubmit={onScanCode} className="row gap">
            <input ref={scanRef} className="big-input" aria-label="Scan barcode or type name" placeholder="Scan barcode or type name / SKU (2*code for 2)" value={scan} onChange={(e) => setScan(e.target.value)} disabled={paid} autoComplete="off" />
            <button type="button" className="btn btn-ghost" onClick={() => setMode(mode === 'cam' ? null : 'cam')} aria-label="Scan with camera">📷</button>
          </form>
          {mode === 'cam' && <QrScanner cooldownMs={1500} onScan={async (code) => { try { const r = await api(`/erp/lookup/${encodeURIComponent(code)}`); await add(r.product); } catch { feedback(false); } }} />}
          {found.length > 0 && <div className="list">{found.map((p) => <button key={p.id} className="list-row" onClick={() => { add(p); setFound([]); }}><span>{p.name}</span><span>{kes(p.price)} · {Number(p.qty)} in stock</span></button>)}</div>}
          <table className="table pos-lines">
            <tbody>{(v?.lines || []).map((l) => (
              <tr key={l.id}><td>{l.name}{l.promo && <div className="small text-ok">{l.promo} −{kes(l.discount)}</div>}</td>
                <td className="qty">{paid ? Number(l.qty) : <span className="row gap"><button className="step" onClick={() => setQty(l.product_id, Number(l.qty) - 1)} aria-label="Less">−</button>{Number(l.qty)}<button className="step" onClick={() => setQty(l.product_id, Number(l.qty) + 1)} aria-label="More">+</button></span>}</td>
                <td className="num">{kes(l.line_total)}</td></tr>
            ))}</tbody>
          </table>
          {!v?.lines?.length && <p className="muted center">Scan the first item</p>}
        </section>
        <aside className="pos-pay">
          {v?.customer && <div className="small">Customer: <b>{v.customer.name}</b> · {v.customer.points} pts{Number(v.customer.credit_limit) > 0 ? ` · credit ${kes(v.customer.balance)}/${kes(v.customer.credit_limit)}` : ''}</div>}
          <div className="pos-total"><span>Total</span><b>{kes(s?.total || 0)}</b></div>
          {s && Number(s.discount) > 0 && <div className="small">You saved {kes(s.discount)} · VAT {kes(s.vat)}</div>}
          {s && !paid && Number(s.total) > 0 && <div className="small">Due <b>{kes(v.due)}</b></div>}
          {v?.tenders?.length > 0 && <div className="small">{v.tenders.map((t, k) => <div key={k}>{t.method.replace('_', ' ')} {kes(t.amount)} · {t.status}</div>)}</div>}
          {paid ? (
            <div className="stack">
              <div className="verdict verdict-ok"><div className="verdict-icon">✓</div><div className="verdict-text"><b>Paid</b><span>{s.receipt_no}{Number(s.change) > 0 ? ` · change ${kes(s.change)}` : ''}</span></div></div>
              <Btn onClick={printIt}>Print receipt</Btn>
              {v.customer?.phone && <Btn variant="ghost" onClick={() => act(async () => { await api(`/erp/receipts/${s.id}/reawap`, { method: 'POST' }); setMsg('Receipt sent in Jamii'); })}>Send receipt in Jamii</Btn>}
              <Btn className="btn-lg" onClick={() => { setV(null); setCart([]); }}>Next customer</Btn>
            </div>
          ) : s && Number(s.total) > 0 && s.status !== 'awaiting_payment' ? (
            <div className="pay-grid">
              <button className="btn btn-lg" disabled={busy} onClick={() => setMode('qr')}>Jamii QR</button>
              <button className="btn" disabled={busy} onClick={() => setMode('phone')}>M-Pesa prompt</button>
              <button className="btn" disabled={busy} onClick={() => setMode('cash')}>Cash</button>
              <button className="btn btn-ghost" disabled={busy} onClick={() => tender('card', v.due)}>Card</button>
              {v.customer && Number(v.customer.credit_limit) > 0 && <button className="btn btn-ghost" disabled={busy} onClick={() => tender('credit', v.due)}>On account</button>}
              {v.customer && v.customer.points > 0 && <button className="btn btn-ghost" disabled={busy} onClick={() => tender('points', Math.min(v.due, v.customer.points))}>Use points</button>}
              <button className="btn btn-ghost" disabled={busy} onClick={() => setMode('cust')}>Customer</button>
              <button className="btn btn-ghost" disabled={busy} onClick={() => act(async () => { await api(`/erp/sales/${s.id}/park`, { method: 'POST', body: {} }); setV(null); setCart([]); setMsg('Parked'); })}>Park</button>
              <button className="link" disabled={busy} onClick={() => { const reason = prompt('Why void this sale? (supervisor)'); if (reason) act(async () => { await api(`/erp/sales/${s.id}/void`, { method: 'POST', body: { reason } }); setV(null); setCart([]); }); }}>Void</button>
            </div>
          ) : s?.status === 'awaiting_payment' ? (
            <div className="stack center"><div className="spinner dark" /><span>Waiting for payment…</span>
              <button className="link" onClick={() => act(async () => setV(await api(`/erp/sales/${s.id}/cancel-pending`, { method: 'POST' })))}>Cancel & choose another way</button></div>
          ) : null}
          {mode === 'second' && second && <div className="card stack"><b>{second.mode === 'PIN_QR_REQUIRED' ? '🔑 Scan the PIN card' : '🔢 Customer types their PIN'}</b>
            <span className={second.wrong ? 'text-bad small' : 'small'}>{second.msg}</span>
            {second.mode === 'PIN_QR_REQUIRED' ? <QrScanner onScan={(t) => jamii({ ...second.body, pinQr: t })} />
              : <form className="row gap" onSubmit={(e) => { e.preventDefault(); jamii({ ...second.body, pin }); }}><input className="big-input" type="password" inputMode="numeric" maxLength={6} aria-label="PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoFocus /><Btn type="submit" disabled={pin.length < 4}>OK</Btn></form>}
            <Btn variant="ghost" onClick={() => { setSecond(null); setMode(null); }}>Cancel</Btn></div>}
          {mode === 'qr' && <div className="card"><b>Scan the customer's Jamii QR or card</b><QrScanner onScan={(qr) => jamii({ qr })} /><Btn variant="ghost" onClick={() => setMode(null)}>Cancel</Btn></div>}
          {mode === 'cust' && <div className="card"><b>Scan customer QR for points</b><QrScanner onScan={(qr) => act(async () => { setV(await api(`/erp/sales/${s.id}/customer`, { method: 'POST', body: { qr } })); setMode(null); })} /><Btn variant="ghost" onClick={() => setMode(null)}>Cancel</Btn></div>}
          {mode === 'phone' && <PhoneTender onPay={(phone) => jamii({ phone })} onCancel={() => setMode(null)} />}
          {mode === 'cash' && <CashTender due={v.due} onPay={(amt) => tender('cash', amt)} onCancel={() => setMode(null)} />}
          {mode === 'parked' && <Parked onRecall={async (id) => { const r = await api(`/erp/sales/${id}/recall`, { method: 'POST' }); setV(r); setCart(r.lines.map((l) => ({ productId: l.product_id, name: l.name, qty: Number(l.qty), price: Number(l.unit_price) }))); setMode(null); }} onCancel={() => setMode(null)} />}
          {mode === 'close' && <CloseTill report={till.report} float={till.session.opening_float} onClosed={() => { setMode(null); load(); setV(null); }} onCancel={() => setMode(null)} />}
          {msg && <Alert kind={/sent|waiting|Parked|WhatsApp/i.test(msg) ? 'info' : 'error'}>{msg}</Alert>}
        </aside>
      </div>
      {paid && <PrintableReceipt saleId={s.id} />}
    </div>
  );
}

function TillOpen({ t, onOpen }) {
  const [f, setF] = useState('0');
  const [err, setErr] = useState('');
  return <div className="card row between"><span>{t.name} <span className="small muted">{t.branch}{t.open_session ? ' · in use' : ''}</span></span>
    <span className="row gap"><input aria-label="Opening float" type="number" style={{ width: 90 }} value={f} onChange={(e) => setF(e.target.value)} disabled={!!t.open_session} />
      <Btn disabled={!!t.open_session} onClick={async () => { try { await api(`/erp/tills/${t.id}/open`, { method: 'POST', body: { openingFloat: Number(f) } }); onOpen(); } catch (e) { setErr(e.message); } }}>Open</Btn></span>{err && <Alert>{err}</Alert>}</div>;
}
function PhoneTender({ onPay, onCancel }) {
  const [p, setP] = useState('');
  return <div className="card stack"><Field label="Customer's M-Pesa number"><input inputMode="tel" autoFocus value={p} onChange={(e) => setP(e.target.value)} /></Field><div className="row gap"><Btn onClick={() => onPay(p)}>Send prompt</Btn><Btn variant="ghost" onClick={onCancel}>Cancel</Btn></div></div>;
}
function CashTender({ due, onPay, onCancel }) {
  const [a, setA] = useState(String(due));
  const notes = [50, 100, 200, 500, 1000].filter((n) => n >= due).slice(0, 3);
  return <div className="card stack"><Field label="Cash received"><input className="big-input" type="number" autoFocus value={a} onChange={(e) => setA(e.target.value)} /></Field>
    <div className="chips">{[due, ...notes, Math.ceil(due / 1000) * 1000].filter((v, i, arr) => v >= due && arr.indexOf(v) === i).map((n) => <button key={n} className="chip" onClick={() => setA(String(n))}>{kes(n)}</button>)}</div>
    {Number(a) > due && <b>Change {kes(Number(a) - due)}</b>}
    <div className="row gap"><Btn onClick={() => onPay(Number(a))}>Take cash</Btn><Btn variant="ghost" onClick={onCancel}>Cancel</Btn></div></div>;
}
function Parked({ onRecall, onCancel }) {
  const [items, setItems] = useState(null);
  useEffect(() => { api('/erp/sales/parked').then((r) => setItems(r.items)); }, []);
  return <div className="card list"><b>Parked sales</b>{(items || []).map((p) => <button key={p.id} className="list-row" onClick={() => onRecall(p.id)}><span>{p.receipt_no} {p.note || ''}</span><span>{kes(p.total)} · {fmtTime(p.created_at)}</span></button>)}<Btn variant="ghost" onClick={onCancel}>Close</Btn></div>;
}
function CloseTill({ report, float, onClosed, onCancel }) {
  const [c, setC] = useState('');
  const [z, setZ] = useState(null);
  const [err, setErr] = useState('');
  if (z) return <div className="card stack z-report"><b>Z report</b>{z.byMethod.map((m) => <div key={m.method} className="row between"><span>{m.method}</span><span>{kes(m.amount)}</span></div>)}
    <div className="row between"><span>Expected cash</span><b>{kes(z.expectedCash)}</b></div><div className="row between"><span>Counted</span><b>{kes(z.cashCounted)}</b></div>
    <div className={`row between ${z.difference ? 'text-bad' : 'text-ok'}`}><span>Difference</span><b>{kes(z.difference)}</b></div><Btn onClick={() => window.print()}>Print</Btn><Btn variant="ghost" onClick={onClosed}>Done</Btn></div>;
  return <div className="card stack"><b>Close till</b><div className="small">{report.sales} sales · {kes(report.total)} · float {kes(float)} · cash taken {kes(report.cashIn)}</div>
    <Field label="Cash counted in drawer"><input type="number" autoFocus value={c} onChange={(e) => setC(e.target.value)} /></Field>
    <div className="row gap"><Btn onClick={async () => { try { setZ((await api('/erp/till/close', { method: 'POST', body: { cashCounted: Number(c) } })).zReport); } catch (e) { setErr(e.message); } }}>Close & print Z</Btn><Btn variant="ghost" onClick={onCancel}>Cancel</Btn></div>{err && <Alert>{err}</Alert>}</div>;
}
function PrintableReceipt({ saleId }) {
  const [r, setR] = useState(null);
  useEffect(() => { api(`/erp/receipts/${saleId}`).then(setR).catch(() => {}); }, [saleId]);
  if (!r) return null;
  return (
    <div className="print-receipt">
      <b>{r.shop.name}</b>{r.shop.header && <div>{r.shop.header}</div>}{r.shop.kraPin && <div>PIN {r.shop.kraPin}</div>}
      <div>{r.sale.receipt_no} · {new Date(r.sale.completed_at).toLocaleString('en-KE')} · {r.cashier}</div><hr />
      {r.lines.map((l) => <div key={l.id} className="row between"><span>{Number(l.qty)} x {l.name}</span><span>{Number(l.line_total).toFixed(2)}</span></div>)}<hr />
      <div className="row between"><b>TOTAL</b><b>{Number(r.sale.total).toFixed(2)}</b></div><div className="row between"><span>VAT incl.</span><span>{Number(r.sale.vat).toFixed(2)}</span></div>
      {r.tenders.filter((t) => t.status === 'done').map((t, k) => <div key={k} className="row between"><span>{t.method}</span><span>{Number(t.amount).toFixed(2)}</span></div>)}
      {Number(r.sale.change) > 0 && <div className="row between"><span>Change</span><span>{Number(r.sale.change).toFixed(2)}</span></div>}
      {r.sale.points_earned > 0 && <div>Points earned: {r.sale.points_earned}</div>}
      <div>{r.shop.footer || 'Thank you!'}</div>
    </div>
  );
}
