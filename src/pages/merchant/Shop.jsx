/** v4 shop tools: table QR, kitchen screen, menu stock & photos, happy hours, bookings, deliveries, queues, cash sales, shifts. */
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, kes, fmtDate, fmtTime } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Btn, Field, Page, QrImage, Stat, useAsync } from '../../components/ui.jsx';
import { Section, useForm, Msg } from '../../components/kit.jsx';

export default function Shop() {
  const sessions = useAsync(() => api('/merchant/sessions'), []);
  const list = (sessions.data?.sessions || []).filter((s) => s.status === 'open');
  return (
    <Page title="Shop tools" back="/merchant">
      <Link className="btn" to="/merchant/kitchen">Open kitchen / orders screen</Link>
      <Shift sessions={list} />
      <CashSale sessions={list} />
      <Tables sessions={list.filter((s) => (s.pricingMode || s.pricing_mode) === 'menu')} />
      <Menu sessions={list.filter((s) => (s.pricingMode || s.pricing_mode) === 'menu')} />
      <Bookings />
      <Deliveries />
      <Queues />
    </Page>
  );
}

function Shift() {
  const d = useAsync(() => api('/merchant/shop/shift'), []);
  const { f, msg, busy, run, bind } = useForm({ float: '0', counted: '' });
  const s = d.data?.shift;
  return (
    <Section title={s ? `Shift open since ${fmtTime(s.opened_at)}` : 'Start my shift'} open={!!s}>
      {!s ? (
        <><Field label="Cash in drawer at start"><input type="number" {...bind('float', 'number')} /></Field>
          <Btn loading={busy} onClick={() => run(async () => { await api('/merchant/shop/shift/open', { method: 'POST', body: { openingFloat: Number(f.float || 0) } }); d.reload(); })}>Open shift</Btn></>
      ) : (
        <>
          <div className="stats"><Stat label="M-Pesa" value={kes(d.data.totals.mobile)} /><Stat label="Cash" value={kes(d.data.totals.cash)} /><Stat label="Cash expected" value={kes(d.data.totals.expectedCash)} /></div>
          <Field label="Cash you counted"><input type="number" {...bind('counted', 'number')} /></Field>
          <Btn loading={busy} onClick={() => run(async () => { const r = await api('/merchant/shop/shift/close', { method: 'POST', body: { cashCounted: Number(f.counted || 0) } }); d.reload(); return r.difference === 0 ? 'Closed. Cash balances.' : `Closed. Cash is ${r.difference < 0 ? 'short' : 'over'} by ${kes(Math.abs(r.difference))}.`; })}>Close shift & cash up</Btn>
        </>
      )}
      <Msg msg={msg} />
    </Section>
  );
}

function CashSale({ sessions }) {
  const { f, msg, busy, run, bind } = useForm({ sessionId: '', amount: '', note: '' });
  return (
    <Section title="Record a cash sale">
      <p className="small">Keeps your daily total complete. Cash is never counted in your Jamii balance.</p>
      <Field label="Collection"><select {...bind('sessionId')}><option value="">Choose…</option>{sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <div className="row gap"><input aria-label="Amount" type="number" placeholder="Amount" {...bind('amount', 'number')} /><input aria-label="Note" placeholder="Note" {...bind('note')} /></div>
      <Btn loading={busy} onClick={() => run(async () => { await api('/merchant/shop/cash', { method: 'POST', body: { sessionId: f.sessionId, amount: Number(f.amount), note: f.note || undefined } }); return `Cash ${kes(f.amount)} recorded`; })}>Save</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function Tables({ sessions }) {
  const d = useAsync(() => api('/merchant/shop/tables'), []);
  const { f, msg, busy, run, bind } = useForm({ sessionId: '', labels: 'T1, T2, T3, T4' });
  return (
    <Section title="Table QR ordering" badge={d.data?.items.length}>
      <p className="small">Customers scan the QR on the table, pick from the menu and pay. The order appears on the kitchen screen with the table number.</p>
      <Field label="Menu"><select {...bind('sessionId')}><option value="">Choose a menu collection…</option>{sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <Field label="Table names (comma separated)"><input {...bind('labels')} /></Field>
      <Btn loading={busy} onClick={() => run(async () => { await api('/merchant/shop/tables', { method: 'POST', body: { sessionId: f.sessionId, labels: f.labels.split(',').map((x) => x.trim()).filter(Boolean) } }); d.reload(); })}>Add tables</Btn>
      <Msg msg={msg} />
      <div className="qr-grid print-area">{(d.data?.items || []).map((t) => {
        const url = `${location.origin}/p/m/${d.data.till}?s=${t.session_id}&table=${encodeURIComponent(t.label)}`;
        return <div key={t.id} className="qr-tile"><QrImage value={url} size={130} /><b>Table {t.label}</b><span className="small">Scan to order & pay</span></div>;
      })}</div>
      {d.data?.items.length > 0 && <Btn variant="ghost" onClick={() => window.print()}>Print table QRs</Btn>}
    </Section>
  );
}

function Menu({ sessions }) {
  const [sid, setSid] = useAsyncState();
  const s = sessions.find((x) => x.id === sid);
  const det = useAsync(() => (sid ? api(`/merchant/sessions/${sid}`) : Promise.resolve(null)), [sid]);
  const items = det.data?.session?.items || s?.items || [];
  const { msg, run } = useForm({});
  const patch = (itemId, body) => run(async () => { await api(`/merchant/shop/sessions/${sid}/item/${itemId}`, { method: 'PATCH', body }); det.reload(); return 'Saved'; });
  const photo = (itemId, file) => {
    if (!file) return;
    const img = new Image(); const r = new FileReader();
    r.onload = () => { img.onload = () => { const c = document.createElement('canvas'); const k = Math.min(1, 320 / img.width); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); patch(itemId, { image: c.toDataURL('image/jpeg', 0.7) }); }; img.src = r.result; };
    r.readAsDataURL(file);
  };
  const hh = useForm({ from: '17:00', to: '19:00', percentOff: '20', weekdays: true });
  return (
    <Section title="Menu: stock, photos, happy hour">
      <select aria-label="Menu" value={sid} onChange={(e) => setSid(e.target.value)}><option value="">Choose a menu…</option>{sessions.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      {items.map((it) => (
        <div key={it.id} className="menu-edit">
          {it.image ? <img src={it.image} alt="" width={48} height={48} /> : <span className="ph" />}
          <div className="grow"><b>{it.label}</b> <span className="small">{kes(it.amount)}</span>
            <div className="row gap small">
              <label className="check"><input type="checkbox" checked={it.available !== false} onChange={(e) => patch(it.id, { available: e.target.checked })} /> Available</label>
              <input aria-label="Stock" type="number" min={0} placeholder="Stock" defaultValue={it.stock ?? ''} onBlur={(e) => patch(it.id, { stock: e.target.value === '' ? null : Number(e.target.value), lowStock: e.target.value === '' ? null : Math.max(1, Math.round(Number(e.target.value) * 0.1)) })} style={{ width: 80 }} />
              <label className="btn btn-small btn-ghost">Photo<input type="file" accept="image/*" hidden onChange={(e) => photo(it.id, e.target.files[0])} /></label>
            </div></div>
        </div>
      ))}
      {sid && (
        <div className="card stack">
          <b>Happy hour</b>
          <div className="row gap"><input aria-label="From" type="time" {...hh.bind('from')} /><input aria-label="To" type="time" {...hh.bind('to')} /><input aria-label="Percent off" type="number" {...hh.bind('percentOff', 'number')} style={{ width: 70 }} />% off</div>
          <label className="check"><input type="checkbox" {...hh.bind('weekdays', 'checkbox')} /> Weekdays only</label>
          <div className="row gap">
            <Btn onClick={() => hh.run(async () => { await api(`/merchant/shop/sessions/${sid}/happy-hours`, { method: 'PUT', body: { hours: [{ days: hh.f.weekdays ? [1, 2, 3, 4, 5] : [], from: hh.f.from, to: hh.f.to, percentOff: Number(hh.f.percentOff) }] } }); return 'Happy hour saved'; })}>Save</Btn>
            <Btn variant="ghost" onClick={() => hh.run(async () => { await api(`/merchant/shop/sessions/${sid}/happy-hours`, { method: 'PUT', body: { hours: [] } }); return 'Happy hour off'; })}>Turn off</Btn>
          </div>
          <Msg msg={hh.msg} />
        </div>
      )}
      <Msg msg={msg} />
    </Section>
  );
}
function useAsyncState() { const f = useForm({ v: '' }); return [f.f.v, (v) => f.setF({ v })]; }

function Bookings() {
  const d = useAsync(() => api('/merchant/shop/services'), []);
  const { user } = useAuth();
  const { f, msg, busy, run, bind } = useForm({ name: '', minutes: '60', price: '', deposit: '0', openHour: '8', closeHour: '18', capacity: '1' });
  void user;
  return (
    <Section title="Bookings & appointments" badge={d.data?.bookings.length}>
      <div className="list">{(d.data?.bookings || []).map((b) => (
        <div key={b.code} className="list-row"><div><b>{fmtDate(b.starts_at)}</b> {b.service}<div className="small muted">{b.name} · {b.phone}</div></div>
          <span><span className={`pill ${b.status === 'confirmed' ? 'pill-ok' : ''}`}>{b.status}</span>
            {b.status === 'confirmed' && <><button className="link" onClick={() => run(async () => { await api(`/merchant/shop/bookings/${b.code}/done`, { method: 'POST' }); d.reload(); })}>Done</button> <button className="link" onClick={() => run(async () => { await api(`/merchant/shop/bookings/${b.code}/no_show`, { method: 'POST' }); d.reload(); })}>No-show</button></>}</span></div>
      ))}</div>
      <b>Add a service</b>
      <Field label="Name"><input {...bind('name')} placeholder="e.g. Haircut, Car wash, Consultation" /></Field>
      <div className="row gap"><Field label="Minutes"><input type="number" {...bind('minutes', 'number')} /></Field><Field label="Price"><input type="number" {...bind('price', 'number')} /></Field><Field label="Deposit"><input type="number" {...bind('deposit', 'number')} /></Field></div>
      <div className="row gap"><Field label="Opens"><input type="number" min={0} max={23} {...bind('openHour', 'number')} /></Field><Field label="Closes"><input type="number" min={1} max={24} {...bind('closeHour', 'number')} /></Field><Field label="At once"><input type="number" min={1} {...bind('capacity', 'number')} /></Field></div>
      <Btn loading={busy} onClick={() => run(async () => { const r = await api('/merchant/shop/services', { method: 'POST', body: { name: f.name, minutes: Number(f.minutes), price: Number(f.price), deposit: Number(f.deposit), openHour: Number(f.openHour), closeHour: Number(f.closeHour), days: [1, 2, 3, 4, 5, 6], capacity: Number(f.capacity) } }); d.reload(); return `Saved. Share your booking page: ${r.url}`; })}>Add service</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function Deliveries() {
  const d = useAsync(() => api('/merchant/shop/deliveries'), []);
  const { f, msg, busy, run, bind } = useForm({ customerName: '', phone: '', address: '', riderPhone: '' });
  return (
    <Section title="Deliveries" badge={d.data?.items.filter((x) => x.status !== 'delivered').length}>
      <div className="list">{(d.data?.items || []).map((x) => <div key={x.id} className="list-row"><div><b>{x.code}</b> {x.customer_name || x.phone}<div className="small muted">{x.address}{x.rider ? ` · ${x.rider}` : ''}</div></div><span className="pill">{x.status.replace(/_/g, ' ')}</span></div>)}</div>
      <Field label="Customer phone"><input inputMode="tel" {...bind('phone')} /></Field>
      <Field label="Address / landmark"><input {...bind('address')} /></Field>
      <Field label="Rider phone (a staff member)"><input inputMode="tel" {...bind('riderPhone')} /></Field>
      <Btn loading={busy} onClick={() => run(async () => { await api('/merchant/shop/deliveries', { method: 'POST', body: { phone: f.phone, address: f.address, customerName: f.customerName || undefined, riderPhone: f.riderPhone || undefined } }); d.reload(); return 'Customer got a tracking link; rider got an update link'; })}>Create delivery</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function Queues() {
  const d = useAsync(() => api('/merchant/shop/queues'), []);
  const { f, msg, busy, run, bind } = useForm({ name: '', prefix: 'A', fee: '0', counter: 'Counter 1' });
  return (
    <Section title="Virtual queue" badge={d.data?.items.length}>
      <p className="small">Customers scan a QR, get a number and leave. The Jamii app tells them when 3 people are ahead and when it's their turn. Put the display on a TV.</p>
      {(d.data?.items || []).map((q) => (
        <div key={q.id} className="card stack">
          <div className="row between"><b>{q.name}</b><span>{q.waiting} waiting</span></div>
          <div className="row gap"><input aria-label="Counter" {...bind('counter')} style={{ width: 120 }} />
            <Btn onClick={() => run(async () => { const r = await api(`/merchant/shop/queues/${q.id}/next`, { method: 'POST', body: { counter: f.counter } }); d.reload(); return r.called ? `Called ${r.called.number}` : 'Nobody waiting'; })}>Call next</Btn></div>
          <div className="row gap small"><a className="link" href={`/qd/${q.code}`} target="_blank" rel="noreferrer">TV display</a><a className="link" href={`/p/q/${q.code}`} target="_blank" rel="noreferrer">Customer page</a></div>
          <QrImage value={`${location.origin}/p/q/${q.code}`} size={120} />
        </div>
      ))}
      <div className="row gap"><input aria-label="Queue name" placeholder="Queue name" {...bind('name')} /><input aria-label="Prefix" {...bind('prefix')} style={{ width: 50 }} /><input aria-label="Fee" type="number" placeholder="Fee" {...bind('fee', 'number')} style={{ width: 80 }} /></div>
      <Btn loading={busy} onClick={() => run(async () => { await api('/merchant/shop/queues', { method: 'POST', body: { name: f.name, prefix: f.prefix, fee: Number(f.fee || 0) } }); d.reload(); })}>Create queue</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

/** /merchant/kitchen — big, auto-refreshing order screen */
export function Kitchen() {
  const d = useAsync(() => api('/merchant/shop/kitchen'), []);
  const { run } = useForm({});
  useAutoReload(d.reload, 8000);
  const next = { new: 'preparing', preparing: 'ready', ready: 'served' };
  const cols = [['new', 'New'], ['preparing', 'Preparing'], ['ready', 'Ready']];
  return (
    <div className="kitchen">
      <header className="row between"><Link to="/merchant/shop">← Back</Link><b>Orders</b><span className="small">{fmtTime(new Date())}</span></header>
      <div className="kitchen-cols">{cols.map(([k, label]) => (
        <section key={k}><h3>{label}</h3>{(d.data?.orders || []).filter((o) => o.order_status === k).map((o) => (
          <button key={o.id} className={`order-card ${k}`} onClick={() => run(async () => { await api(`/merchant/shop/kitchen/${o.id}`, { method: 'POST', body: { status: next[k] } }); d.reload(); })}>
            <div className="row between"><b>{o.table_label ? `Table ${o.table_label}` : o.ticket_no}</b><span className="small">{fmtTime(o.completed_at)}</span></div>
            <ul>{(o.lines || []).map((l, j) => <li key={j}>{l.qty} × {l.label}</li>)}</ul>
            <span className="small">Tap → {next[k]}</span>
          </button>
        ))}{d.data && !(d.data.orders || []).some((o) => o.order_status === k) && <p className="kitchen-none">{k === 'new' ? 'No new orders. They come here by themselves.' : 'None'}</p>}</section>
      ))}</div>
    </div>
  );
}
function useAutoReload(fn, ms) { useEffect(() => { const iv = setInterval(fn, ms); return () => clearInterval(iv); }, []); } // eslint-disable-line react-hooks/exhaustive-deps