/**
 * v8 Open bills: order / get served first, pay after — at the table or at the doctor's door, no cashier queue.
 * Staff: floor (tables, rooms, visits) → bill (people, items, send to kitchen / department) → pay (whole, per person, items, any amount;
 * scan the customer's Jamii QR, phone prompt, cash, card, insurance). Stations: kitchen / bar / lab / pharmacy screens.
 * Guests: scan the table QR → menu → order → follow it → pay their part from their own phone. Patients: visit link in the app.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, kes, fmtDate, openStream, alertStaff } from '../../api.js';
import { useT, LangToggle } from '../../i18n.jsx';
import { Alert, Btn, Field, Page, QrImage, useAsync, feedback, Onward } from '../../components/ui.jsx';
import QrScanner from '../../components/QrScanner.jsx';
import Icon, { Logo } from '../../components/Icon.jsx';
import { Section, useForm, Msg } from '../../components/kit.jsx';
import { savedPhone, savePhone } from '../pay/PublicPages.jsx';
import { printBillSlip, printerConnected, printKot } from '../../printer.js';

const STATUS = { new: 'Not sent', awaiting_payment: 'Pay first', sent: 'Sent', preparing: 'Preparing', ready: 'Ready', done: 'Served', void: 'Removed' };
const ago = (d) => { const m = Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60000)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
function usePoll(fn, ms) { const ref = useRef(fn); ref.current = fn; useEffect(() => { const iv = setInterval(() => ref.current(), ms); return () => clearInterval(iv); }, [ms]); }
/** Instant updates from the server; screens reload when something changes (polling stays as a slow safety net). */
function useLive(onEvent) {
  const ref = useRef(onEvent); ref.current = onEvent;
  useEffect(() => openStream('/bills/live', (e) => ref.current(e)), []);
}
const PRI = { emergency: 'Emergency', urgent: 'Urgent', normal: 'Normal' };
const Chip = ({ s }) => <span className={`st st-${s}`}>{STATUS[s] || s}</span>;
const pointUrl = (qr) => `${location.origin}/table/${qr}`;

// =============================== FLOOR ===============================
export function Floor() {
  const d = useAsync(() => api('/bills'), []);
  usePoll(() => d.reload(), 20000);
  useLive((e) => { d.reload(); if (e.ready) alertStaff('Food ready', 'Something is ready to serve'); });
  useEffect(() => { try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { /* ignore */ } }, []);
  const nav = useNavigate();
  const [opening, setOpening] = useState(null);
  const [branch, setBranch] = useState(() => { try { return localStorage.getItem('tt_branch') || ''; } catch { return ''; } });
  const x = d.data;
  const points = (x?.points || []).filter((p) => !branch || p.branch_id === branch);
  const L = x?.settings?.labels || {};
  const visitMode = ['hospital', 'pharmacy', 'salon', 'garage'].includes(x?.kind);
  const open = async (body) => { const r = await api('/bills/bills', { method: 'POST', body }); nav(`/serve/b/${r.bill.id}`); };
  const calls = [...(x?.points || []).filter((p) => p.call_waiter_at && p.bill_id), ...(x?.bills || []).filter((b) => b.call_waiter_at)];
  return (
    <Page title={visitMode ? `${L.bill || 'Visit'}s` : `${L.points || 'Tables'} & ${(L.bill || 'order').toLowerCase()}s`} back="/merchant" action={<Link to="/serve/setup" className="icon-btn" aria-label="Setup"><Icon name="settings" size={20} /></Link>}>
      {d.error && <Alert>{d.error}</Alert>}
      {x && <div className="stats-row">
        <div className="stat"><div className="stat-value">{(x.points.filter((p) => p.bill_id).length + x.bills.length)}</div><div className="stat-label">Open {(L.bill || 'bill').toLowerCase()}s</div></div>
        <div className="stat stat-ok"><div className="stat-value">{kes(x.today.taken)}</div><div className="stat-label">Paid today</div></div>
        <div className="stat"><div className="stat-value">{x.today.avg_pay_seconds ? `${x.today.avg_pay_seconds}s` : '—'}</div><div className="stat-label">Avg time to pay</div></div>
      </div>}
      {calls.length > 0 && <div className="call-banner"><Icon name="bell" /> <b>Called:</b> {calls.map((c) => <Link key={c.bill_id || c.id} to={`/serve/b/${c.bill_id || c.id}`}>{c.name || c.title || c.code}</Link>)}</div>}
      <div className="row gap wrap">
        {visitMode ? <Btn onClick={() => setOpening('visit')}><Icon name="plus" size={18} /> New {(L.bill || 'visit').toLowerCase()}</Btn>
          : <Btn variant="ghost" onClick={() => open({ kind: 'takeaway', title: 'Takeaway' })}><Icon name="plus" size={18} /> Takeaway</Btn>}
        {(x?.stations || []).map((s) => <Link key={s.id} className="btn btn-ghost" to={`/serve/station/${s.id}`}><span className="dot" style={{ background: s.color }} /> {s.name} screen</Link>)}
        <Link className="btn btn-ghost" to="/serve/report"><Icon name="activity" size={18} /> Report</Link>
        <Link className="btn btn-ghost" to="/serve/eod"><Icon name="wallet" size={18} /> End of day</Link>
      </div>
      {(x?.branches || []).length > 1 && <div className="chips scroll-x">{[['', 'All branches'], ...x.branches.map((b) => [b.id, b.name])].map(([k, l]) =>
        <button key={k || 'all'} className={`chip ${branch === k ? 'on' : ''}`} onClick={() => { setBranch(k); try { localStorage.setItem('tt_branch', k); } catch { /* ignore */ } }}>{l}</button>)}</div>}
      {opening === 'visit' && <NewVisit labels={L} onCancel={() => setOpening(null)} onOpen={open} />}
      {(x?.bills || []).length > 0 && <>
        <h3 className="section-title">{visitMode ? `Open ${(L.bill || 'visit').toLowerCase()}s` : 'Takeaway & others'}</h3>
        <div className="list card">{x.bills.map((b) => (
          <Link key={b.id} to={`/serve/b/${b.id}`} className="list-row">
            <span>{b.queue_no && <span className="queue-no">#{b.queue_no}</span>}<b>{b.title || b.code}</b>{b.priority && b.priority !== 'normal' && <span className={`st pri-${b.priority}`}>{PRI[b.priority]}</span>}<span className="small muted"> · {b.code} · {ago(b.opened_at)}</span>
              {b.awaiting > 0 && <span className="st st-awaiting_payment">{b.awaiting} to pay first</span>}{b.ready > 0 && <span className="st st-ready">{b.ready} ready</span>}</span>
            <span className="small"><b>{kes(Number(b.subtotal) - Number(b.paid))}</b> due</span></Link>))}</div>
      </>}
      {points.length > 0 && <>
        <h3 className="section-title">{L.points || 'Tables'}</h3>
        <div className="floor-grid">{points.map((p) => (
          <button key={p.id} className={`table-tile ${p.bill_id ? 'busy' : ''} ${p.call_waiter_at && p.bill_id ? 'calling' : ''}`}
            onClick={() => (p.bill_id ? nav(`/serve/b/${p.bill_id}`) : open({ pointId: p.id, kind: visitMode ? 'visit' : 'table', title: p.name, guests: 2 }))}>
            <b>{p.name}</b>
            {p.bill_id ? <><span className="small">{kes(Number(p.subtotal) - Number(p.paid))} due · {ago(p.opened_at)}</span>
              <span className="tile-badges">{p.unsent > 0 && <span className="st st-new">{p.unsent} not sent</span>}{p.ready > 0 && <span className="st st-ready">{p.ready} ready</span>}</span></>
              : <span className="small muted">Free · {p.seats} seats</span>}
          </button>))}</div>
      </>}
      {x && !x.points.length && !x.bills.length && <div className="empty">Add your {(L.points || 'tables').toLowerCase()} and {(L.catalog || 'menu').toLowerCase()} in <Link className="link" to="/serve/setup">Setup</Link> — the common items are already there to edit.</div>}
    </Page>
  );
}
function NewVisit({ labels, onOpen, onCancel }) {
  const f = useForm({ title: '', phone: '', sms: true, priority: 'normal' });
  const [scan, setScan] = useState(false);
  return (
    <div className="card stack">
      <b>New {(labels.bill || 'visit').toLowerCase()}</b>
      <span className="small muted">Scan the patient's Jamii QR (name and phone come with it) or type them. If they use Jamii, they get a link to see charges and pay from their phone.</span>
      <div className="chips">{Object.entries(PRI).map(([k, l]) => <button key={k} type="button" className={`chip pri-chip-${k} ${f.f.priority === k ? 'on' : ''}`} onClick={() => f.setF({ ...f.f, priority: k })}>{l}</button>)}</div>
      {scan ? <QrScanner onScan={(qr) => f.run(() => onOpen({ kind: 'visit', qr, smsLink: f.f.sms, priority: f.f.priority }))} /> : <Btn variant="ghost" onClick={() => setScan(true)}><Icon name="scan" size={18} /> Scan patient QR</Btn>}
      <div className="grid-2"><Field label="Name"><input {...f.bind('title')} /></Field><Field label="Phone"><input inputMode="tel" {...f.bind('phone')} /></Field></div>
      <label className="check"><input type="checkbox" {...f.bind('sms', 'checkbox')} /> <span>Send the pay link in Jamii</span></label>
      <div className="row gap"><Btn disabled={!f.f.title} loading={f.busy} onClick={() => f.run(() => onOpen({ kind: 'visit', title: f.f.title, phone: f.f.phone || undefined, smsLink: f.f.sms, priority: f.f.priority }))}>Open</Btn><Btn variant="ghost" onClick={onCancel}>Cancel</Btn></div>
      <Msg msg={f.msg} />
    </div>
  );
}

// =============================== ONE BILL ===============================
export function BillScreen() {
  const { id } = useParams();
  const [v, setV] = useState(null);
  const [err, setErr] = useState('');
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState(false);
  const [slips, setSlips] = useState(false);
  const [target, setTarget] = useState(null);   // person the next items go to
  const nav = useNavigate();
  const load = useCallback(() => api(`/bills/bills/${id}`).then(setV).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 20000);
  useLive((e) => { if (!e.billId || e.billId === id) { load(); if (e.ready && e.billId === id) alertStaff('Ready to serve', ''); } });
  const floor = useAsync(() => api('/bills'), []).data;
  const L = floor?.settings?.labels || {};
  if (!v) return <Page title="…" back="/serve">{err && <Alert>{err}</Alert>}</Page>;
  const b = v.bill;
  const act = async (fn) => { setErr(''); try { const r = await fn(); if (r?.bill) setV(r); else load(); } catch (e) { setErr(e.message); feedback(false); } };
  const groups = [...v.people.map((p) => ({ key: p.id, label: p.label, items: v.items.filter((i) => i.person_id === p.id), owe: v.perPerson.find((x) => x.id === p.id)?.amount })),
    { key: 'shared', label: v.people.length ? 'Shared' : 'Items', items: v.items.filter((i) => !i.person_id), owe: v.shared.amount }].filter((g) => g.items.length || g.key !== 'shared' || !v.people.length);
  const unsent = v.items.filter((i) => i.status === 'new').length;
  return (
    <Page title={`${b.queue_no ? `#${b.queue_no} ` : ''}${b.point_name || b.title || 'Bill'}`} back="/serve" action={<span className="pill">{b.code}</span>}>
      {b.kind === 'visit' && <div className="chips">{Object.entries(PRI).map(([k, l]) => <button key={k} className={`chip pri-chip-${k} ${b.priority === k ? 'on' : ''}`} onClick={() => act(() => api(`/bills/bills/${id}`, { method: 'PATCH', body: { priority: k } }))}>{l}</button>)}</div>}
      {b.call_waiter_at && <div className="call-banner"><Icon name="bell" /> Guest called {ago(b.call_waiter_at)} ago <button className="link" onClick={() => act(() => api(`/bills/bills/${id}`, { method: 'PATCH', body: { callSeen: true } }))}>Seen</button></div>}
      {b.status !== 'open' && <Alert kind="info">This {(L.bill || 'bill').toLowerCase()} is {b.status}.</Alert>}
      <div className="bill-totals card">
        <div><span className="small muted">Total{Number(b.service_percent) ? ` (incl. ${Number(b.service_percent)}% service)` : ''}</span><b className="big-num">{kes(v.total)}</b></div>
        <div className="right"><span className="small">Paid <b className="text-ok">{kes(v.paid)}</b></span>{v.pending > 0 && <span className="small">Waiting {kes(v.pending)}</span>}<span>Due <b>{kes(v.due)}</b></span></div>
      </div>
      <div className="people-bar">
        {v.people.map((p) => <button key={p.id} className={`chip ${target === p.id ? 'on' : ''}`} onClick={() => setTarget(target === p.id ? null : p.id)}>{p.label}</button>)}
        <button className="chip" onClick={() => { const label = prompt(`Name for the new ${(L.person || 'seat').toLowerCase()} (e.g. John, Seat 3)`); if (label) act(() => api(`/bills/bills/${id}/people`, { method: 'POST', body: { label } })); }}><Icon name="plus" size={14} /> {L.person || 'Person'}</button>
      </div>
      {groups.map((g) => (
        <div key={g.key} className="card bill-group">
          <div className="row-between"><b>{g.label}</b>{g.owe > 0 && <span className="small">owes <b>{kes(g.owe)}</b></span>}{g.owe === 0 && g.items.length > 0 && <span className="st st-done">Paid</span>}</div>
          {g.items.map((i) => (
            <div key={i.id} className={`bill-line ${i.status === 'void' ? 'void' : ''}`}>
              <span className="grow"><b>{Number(i.qty) !== 1 ? `${Number(i.qty)} × ` : ''}{i.name}</b>{i.notes && <span className="small muted"> · {i.notes}</span>}
                <span className="line-meta"><Chip s={i.status} />{i.paid && i.status !== 'void' && <span className="st st-done">Paid</span>}{i.station && <span className="small muted">{i.station}</span>}</span></span>
              <span className="nowrap">{kes(Number(i.price) * Number(i.qty))}</span>
              {i.status !== 'void' && !i.paid && <ItemMenu item={i} people={v.people} onAct={(body) => act(() => api(`/bills/items/${i.id}`, { method: 'PATCH', body }))}
                onSplit={(personIds) => act(() => api(`/bills/items/${i.id}/split`, { method: 'POST', body: { personIds } }))} />}
            </div>))}
          {!g.items.length && <span className="small muted">No items yet — tap the name above, then Add.</span>}
        </div>))}
      {b.status === 'open' && <div className="bill-actions">
        <Btn variant="ghost" onClick={() => setAdding(true)}><Icon name="plus" size={18} /> Add{target ? ` for ${v.people.find((p) => p.id === target)?.label}` : ''}</Btn>
        {unsent > 0 && <Btn variant="dark" onClick={() => act(() => api(`/bills/bills/${id}/send`, { method: 'POST' }))}>Send {unsent} to {L.station || 'kitchen'}</Btn>}
        <Btn variant="ghost" disabled={!v.items.some((i) => i.status !== 'void')} onClick={() => setSlips(true)}><Icon name="receipt" size={18} /> {b.kind === 'visit' ? 'Visit slip (QR)' : 'QR receipts'}</Btn>
        <Btn disabled={v.due <= 0} onClick={() => setPaying(true)}><Icon name="qr" size={18} /> Pay {kes(v.due)}</Btn>
      </div>}
      {slips && <SlipsSheet billId={id} v={v} onClose={() => { setSlips(false); load(); }} />}
      {adding && <MenuSheet labels={L} people={v.people} target={target} onClose={() => setAdding(false)}
        onAdd={(items, send) => act(async () => { const r = await api(`/bills/bills/${id}/items`, { method: 'POST', body: { items, send } }); setAdding(false); feedback(true); return r; })} />}
      {paying && <PaySheet v={v} kind={b.kind} canTakeCash={!!floor?.canTakeCash} tipsOn={!!floor?.settings?.tipsOn} onClose={() => { setPaying(false); load(); }} />}
      {v.pays.length > 0 && <details className="card"><summary className="small"><b>Payments ({v.pays.length})</b></summary>
        <div className="stack" style={{ marginTop: 8 }}>{v.pays.map((p) => (
          <div key={p.id} className="list-row small"><span>{fmtDate(p.created_at)} · {p.method.replace('_', ' ')}{p.payer_name ? ` · ${p.payer_name}` : ''}{Number(p.tip) > 0 ? ` · tip ${kes(p.tip)}` : ''}
            <span className={`st st-${p.status === 'paid' ? 'ready' : p.status === 'pending' ? 'preparing' : 'done'}`}>{p.status}{Number(p.refunded) > 0 ? ` · refunded ${kes(p.refunded)}` : ''}</span></span>
            <span className="row gap"><b>{kes(p.amount)}</b>
              {p.status === 'pending' && <button className="link" onClick={() => act(() => api(`/bills/bills/${id}/pays/${p.id}/cancel`, { method: 'POST' }))}>Cancel</button>}
              {p.status === 'paid' && <button className="link" onClick={() => { const reason = prompt('Why refund? (manager)'); if (!reason) return; const a = prompt(`Amount to refund (up to ${Number(p.amount) - Number(p.refunded)})`, String(Number(p.amount) - Number(p.refunded)));
                if (a) act(async () => { const r = await api(`/bills/bills/${id}/pays/${p.id}/refund`, { method: 'POST', body: { reason, amount: Number(a) } }); alert(r.note); return r.view; }); }}>Refund</button>}</span></div>))}</div></details>}
      <details className="card"><summary className="small"><b>More</b></summary>
        <div className="stack" style={{ marginTop: 10 }}>
          <BillLink id={id} />
          <Btn variant="ghost" onClick={() => act(async () => { await api(`/bills/bills/${id}/close`, { method: 'POST', body: v.dueIncludingPending > 0 ? { reason: prompt('Bill is not fully paid. Reason for closing (manager)?') || undefined } : {} }); nav('/serve'); })}>Close {(L.bill || 'bill').toLowerCase()}</Btn>
          <Btn variant="ghost" onClick={() => window.print()}>Print bill</Btn>
        </div>
      </details>
      {err && <Alert>{err}</Alert>}
      <div className="print-area print-bill"><b>{b.point_name || b.title}</b> · {b.code}<br />{v.items.filter((i) => i.status !== 'void').map((i) => <div key={i.id}>{Number(i.qty)} × {i.name} — {kes(Number(i.price) * Number(i.qty))}</div>)}<b>Total {kes(v.total)} · Paid {kes(v.paid)} · Due {kes(v.due)}</b></div>
    </Page>
  );
}
function BillLink({ id }) {
  const [link, setLink] = useState('');
  return link ? <div className="stack center"><QrImage value={link} size={160} /><span className="small mono" style={{ wordBreak: 'break-all' }}>{link}</span><span className="small muted">Customer scans this to see the bill and pay from their phone.</span></div>
    : <Btn variant="ghost" onClick={async () => setLink((await api(`/bills/bills/${id}/link`)).link)}><Icon name="qr" size={18} /> Show bill QR for the customer</Btn>;
}
function ItemMenu({ item, people, onAct, onSplit }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="icon-btn small-btn" aria-label="Item options" onClick={() => setOpen(true)}>⋯</button>;
  return (
    <div className="item-menu">
      {['sent', 'preparing'].includes(item.status) && <button className="chip" onClick={() => onAct({ status: 'ready' })}>Ready</button>}
      {['ready', 'sent', 'preparing'].includes(item.status) && <button className="chip" onClick={() => onAct({ status: 'done' })}>Served</button>}
      {people.length > 0 && <select aria-label="Move to" value={item.person_id || ''} onChange={(e) => onAct({ personId: e.target.value || null })}><option value="">Shared</option>{people.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>}
      {people.length > 1 && <button className="chip" onClick={() => onSplit(people.map((p) => p.id))}>Split between all</button>}
      <button className="chip danger" onClick={() => { const reason = prompt('Why remove it?'); if (reason) onAct({ voidReason: reason }); }}>Remove</button>
      <button className="chip" onClick={() => setOpen(false)}>✕</button>
    </div>
  );
}

// ---------- add items ----------
function MenuSheet({ labels, people, target, onAdd, onClose }) {
  const d = useAsync(() => api('/bills/catalog'), []);
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [cart, setCart] = useState({});   // catalogId -> {qty, notes}
  const [who, setWho] = useState(target || '');
  const [custom, setCustom] = useState({ name: '', price: '' });
  const items = d.data?.items || [];
  const cats = [...new Set(items.map((i) => i.category))];
  const shown = items.filter((i) => (q ? i.name.toLowerCase().includes(q.toLowerCase()) : !cat || i.category === cat));
  const n = Object.values(cart).reduce((s, c) => s + c.qty, 0);
  const total = Object.entries(cart).reduce((s, [k, c]) => s + c.qty * Number(items.find((i) => i.id === k)?.price || 0), 0);
  const list = () => Object.entries(cart).map(([catalogId, c]) => ({ catalogId, qty: c.qty, notes: c.notes || undefined, personId: who || null }));
  return (
    <div className="sheet" role="dialog" aria-label="Add items">
      <div className="sheet-head"><b>Add from {(labels.catalog || 'menu').toLowerCase()}</b><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button></div>
      {people.length > 0 && <select aria-label="For" value={who} onChange={(e) => setWho(e.target.value)}><option value="">For: shared</option>{people.map((p) => <option key={p.id} value={p.id}>For: {p.label}</option>)}</select>}
      <input aria-label="Search" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!q && <div className="chips scroll-x">{['', ...cats].map((c) => <button key={c || 'all'} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c || 'All'}</button>)}</div>}
      <div className="menu-list">{shown.map((i) => {
        const c = cart[i.id];
        return (
          <div key={i.id} className={`menu-row ${!i.available ? 'off' : ''}`}>
            <span className="grow"><b>{i.name}</b><span className="small muted">{kes(i.price)}{i.station ? ` · ${i.station}` : ''}{i.pay_first ? ' · pay first' : ''}{!i.available ? ' · sold out' : ''}</span>
              {c && <input className="note-input" aria-label={`Note for ${i.name}`} placeholder="Note (no onions, well done…)" value={c.notes || ''} onChange={(e) => setCart({ ...cart, [i.id]: { ...c, notes: e.target.value } })} />}</span>
            {c ? <span className="stepper"><button onClick={() => setCart((x) => { const y = { ...x }; if (c.qty <= 1) delete y[i.id]; else y[i.id] = { ...c, qty: c.qty - 1 }; return y; })} aria-label="Less">−</button><b>{c.qty}</b>
              <button onClick={() => setCart({ ...cart, [i.id]: { ...c, qty: c.qty + 1 } })} aria-label="More">+</button></span>
              : <button className="btn btn-ghost add-btn" disabled={!i.available} onClick={() => setCart({ ...cart, [i.id]: { qty: 1 } })}>Add</button>}
          </div>);
      })}</div>
      <details><summary className="small">Something not on the list</summary>
        <div className="row gap"><input placeholder="Name" value={custom.name} onChange={(e) => setCustom({ ...custom, name: e.target.value })} /><input inputMode="decimal" placeholder="Price" value={custom.price} onChange={(e) => setCustom({ ...custom, price: e.target.value })} style={{ maxWidth: 110 }} />
          <Btn variant="ghost" disabled={!custom.name || !(Number(custom.price) >= 0)} onClick={() => onAdd([{ name: custom.name, price: Number(custom.price), qty: 1, personId: who || null }], false)}>Add</Btn></div></details>
      <div className="sheet-foot">
        <Btn variant="ghost" disabled={!n} onClick={() => onAdd(list(), false)}>Add {n || ''} (hold)</Btn>
        <Btn disabled={!n} onClick={() => onAdd(list(), true)}>Send {n || ''} · {kes(total)}</Btn>
      </div>
    </div>
  );
}

// ---------- take payment ----------
function PaySheet({ v, kind, onClose, canTakeCash = true, tipsOn = false }) {
  const [tip, setTip] = useState(0);
  const [mode, setMode] = useState('all');
  const [personId, setPersonId] = useState(v.perPerson.find((p) => p.amount > 0)?.id || '');
  const [picked, setPicked] = useState([]);
  const [amount, setAmount] = useState('');
  const [ways, setWays] = useState(2);
  const [method, setMethod] = useState(null);
  const [phone, setPhone] = useState('');
  const [second, setSecond] = useState(null);
  const [pin, setPin] = useState('');
  const [state, setState] = useState(null);   // {payId, status, customer, amount}
  const [err, setErr] = useState('');
  const unpaid = v.items.filter((i) => !i.paid && i.status !== 'void');
  const svc = 1 + Number(v.bill.service_percent || 0) / 100;
  const amt = mode === 'all' ? v.due : mode === 'person' ? (v.perPerson.find((p) => p.id === personId)?.amount || 0)
    : mode === 'items' ? Math.round(unpaid.filter((i) => picked.includes(i.id)).reduce((s, i) => s + Number(i.price) * Number(i.qty), 0) * svc * 100) / 100
      : mode === 'even' ? Math.ceil((v.due / Math.max(1, ways)) * 100) / 100 : Number(amount) || 0;
  const body = () => ({ tip: tip || undefined, mode: mode === 'even' ? 'amount' : mode, personId: mode === 'person' ? personId : undefined, itemIds: mode === 'items' ? picked : undefined, amount: ['amount', 'even'].includes(mode) ? Math.min(amt, v.due) : undefined });
  usePoll(async () => {
    if (!state?.payId || state.status !== 'pending') return;
    const r = await api(`/bills/bills/${v.bill.id}/pays/${state.payId}`).catch(() => null);
    if (r && r.status !== 'pending') { setState({ ...state, status: r.status, desc: r.result_desc }); feedback(r.status === 'paid'); }
  }, 2500);
  const send = async (extra) => {
    setErr('');
    try {
      const r = await api(`/bills/bills/${v.bill.id}/pay`, { method: 'POST', body: { ...body(), ...extra } });
      setSecond(null); setPin('');
      setState({ payId: r.payId, status: r.status, customer: r.customer, amount: r.amount, awaitingApproval: r.awaitingApproval });
    } catch (e) {
      if (['PIN_QR_REQUIRED', 'PIN_REQUIRED', 'PIN_WRONG'].includes(e.code)) { setSecond({ mode: e.code === 'PIN_WRONG' ? second?.mode : e.code, qr: extra.qr, msg: e.message }); return; }
      setErr(e.message); feedback(false);
    }
  };
  if (state) return (
    <div className="sheet"><div className="sheet-head"><b>Payment</b><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button></div>
      <div className={`verdict ${state.status === 'paid' ? 'verdict-ok' : state.status === 'failed' ? 'verdict-bad' : ''}`}>
        <div className="verdict-icon">{state.status === 'paid' ? '✓' : state.status === 'failed' ? '✕' : <span className="spinner dark" />}</div>
        <div className="verdict-text"><b>{state.status === 'paid' ? `Paid ${kes(state.amount)}` : state.status === 'failed' ? 'Not paid' : `${kes(state.amount)} — waiting`}</b>
          <span>{state.status === 'pending' ? (state.awaitingApproval ? `${state.customer}: waiting for "Allow" in their app` : `${state.customer ? `${state.customer}: ` : ''}check the phone for the prompt`) : state.desc || ''}</span></div>
      </div>
      <div className="row gap"><Btn onClick={() => { setState(null); setMethod(null); setTip(0); }}>{state.status === 'paid' ? 'Next payment' : 'Try another way'}</Btn><Btn variant="ghost" onClick={onClose}>Done</Btn>
        {state.status === 'pending' && <Btn variant="ghost" onClick={async () => { try { await api(`/bills/bills/${v.bill.id}/pays/${state.payId}/cancel`, { method: 'POST' }); setState({ ...state, status: 'failed', desc: 'Cancelled — ask another way' }); } catch (e) { setErr(e.message); } }}>Cancel prompt</Btn>}</div>
    </div>);
  return (
    <div className="sheet" role="dialog" aria-label="Take payment">
      <div className="sheet-head"><b>Take payment · {kes(v.due)} due</b><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button></div>
      <div className="chips scroll-x">{[['all', 'Whole bill'], ...(v.people.length ? [['person', 'Per person']] : []), ['items', 'Pick items'], ['even', 'Split evenly'], ['amount', 'Any amount']].map(([k, l]) =>
        <button key={k} className={`chip ${mode === k ? 'on' : ''}`} onClick={() => setMode(k)}>{l}</button>)}</div>
      {mode === 'person' && <div className="pay-people">{v.perPerson.map((p) => <button key={p.id} disabled={!p.amount} className={`pay-person ${personId === p.id ? 'on' : ''}`} onClick={() => setPersonId(p.id)}><b>{p.label}</b><span>{p.amount ? kes(p.amount) : 'Paid'}</span></button>)}
        {v.shared.amount > 0 && <span className="small muted">Shared items ({kes(v.shared.amount)}) aren't in anyone's part — move them to a person, split them, or use "Any amount".</span>}</div>}
      {mode === 'items' && <div className="menu-list">{unpaid.map((i) => <label key={i.id} className="check"><input type="checkbox" checked={picked.includes(i.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, i.id] : picked.filter((x) => x !== i.id))} /><span>{Number(i.qty) !== 1 ? `${Number(i.qty)} × ` : ''}{i.name} · {kes(Number(i.price) * Number(i.qty))}{i.status === 'awaiting_payment' ? ' · pay first' : ''}</span></label>)}</div>}
      {mode === 'even' && <div className="row gap"><span>Split between</span><span className="stepper"><button onClick={() => setWays(Math.max(2, ways - 1))}>−</button><b>{ways}</b><button onClick={() => setWays(Math.min(20, ways + 1))}>+</button></span><span>people</span></div>}
      {mode === 'amount' && <Field label="Amount (tied to this bill)"><input className="big-input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" /></Field>}
      {tipsOn && <div className="tip-row"><span className="small">Tip for the team</span>{[0, 5, 10].map((pc) => { const t = pc ? Math.round(Math.min(amt, v.due) * pc) / 100 : 0; return <button key={pc} className={`chip ${tip === t ? 'on' : ''}`} onClick={() => setTip(t)}>{pc ? `${pc}% · ${kes(t)}` : 'No tip'}</button>; })}</div>}
      <div className="pay-amount">Ask for <b>{kes(Math.min(amt, v.due) + (tip || 0))}</b>{mode === 'even' && <span className="small muted"> each</span>}{tip > 0 && <span className="small muted"> (incl. tip {kes(tip)})</span>}</div>
      {!method && <div className="pay-methods">
        <button className="pay-method main" disabled={!(amt > 0)} onClick={() => setMethod('scan')}><Icon name="scan" size={26} /><b>Scan customer QR</b><span>Prompt or "Allow" on their phone</span></button>
        <button className="pay-method" disabled={!(amt > 0)} onClick={() => setMethod('phone')}><Icon name="tap" size={22} /><b>Phone number</b><span>M-Pesa prompt</span></button>
        {canTakeCash && <><button className="pay-method" disabled={!(amt > 0)} onClick={() => send({ method: 'cash' })}><Icon name="wallet" size={22} /><b>Cash</b><span>Record it</span></button>
        <button className="pay-method" disabled={!(amt > 0)} onClick={() => send({ method: 'card' })}><Icon name="receipt" size={22} /><b>Card</b><span>Record it</span></button>
        {kind === 'visit' && <button className="pay-method" disabled={!(amt > 0)} onClick={() => send({ method: 'insurance' })}><Icon name="shield" size={22} /><b>Insurance / SHA</b><span>Record it</span></button>}</>}
      </div>}
      {method === 'scan' && !second && <div className="stack"><span className="small">Scan the QR of the person paying {kes(Math.min(amt, v.due))}</span><QrScanner onScan={(qr) => send({ method: 'scan', qr })} />
        <form className="row gap" onSubmit={(e) => { e.preventDefault(); const qr = e.target.code.value.trim(); if (qr) send({ method: 'scan', qr }); }}><input name="code" placeholder="Or type the code (A…/C…/D…)" /><Btn variant="ghost" type="submit">Go</Btn></form>
        <button className="link small" onClick={() => setMethod(null)}>← Other ways</button></div>}
      {second && <div className="stack second-code"><b>{second.mode === 'PIN_QR_REQUIRED' ? '🔑 Now scan the PIN card' : '🔢 Holder types their PIN'}</b><span className="small">{second.msg}</span>
        {second.mode === 'PIN_QR_REQUIRED' ? <QrScanner onScan={(t) => send({ method: 'scan', qr: second.qr, pinQr: t })} />
          : <form className="row gap" onSubmit={(e) => { e.preventDefault(); send({ method: 'scan', qr: second.qr, pin }); }}><input type="password" inputMode="numeric" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} autoFocus /><Btn type="submit" disabled={pin.length < 4}>OK</Btn></form>}
        <button className="link small" onClick={() => setSecond(null)}>Cancel</button></div>}
      {method === 'phone' && <form className="row gap" onSubmit={(e) => { e.preventDefault(); send({ method: 'phone', phone }); }}><input inputMode="tel" autoFocus placeholder="07…" value={phone} onChange={(e) => setPhone(e.target.value)} /><Btn type="submit" disabled={!phone}>Send prompt</Btn></form>}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}

// =============================== STATION (kitchen / bar / lab / pharmacy) ===============================
export function Station() {
  const { id } = useParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const seen = useRef(new Set());
  const load = useCallback(() => api(`/bills/stations/${id}/queue`).then((r) => {
    const fresh = r.items.filter((i) => i.status === 'sent' && !seen.current.has(i.id));
    if (seen.current.size && fresh.length) { feedback(true); try { navigator.vibrate?.(200); } catch { /* ignore */ } }
    r.items.forEach((i) => seen.current.add(i.id));
    setD(r);
  }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 20000);
  useLive(() => load());
  const [autoPrint, setAutoPrint] = useState(() => { try { return localStorage.getItem(`tt_kot_${id}`) === '1'; } catch { return false; } });
  const printed = useRef(new Set());
  useEffect(() => {   // print a kitchen ticket for each new order (Bluetooth printer)
    if (!autoPrint || !d || !printerConnected()) return;
    const groups = new Map();
    for (const i of d.items) if (i.status === 'sent' && !printed.current.has(i.id)) { if (!groups.has(i.bill_id)) groups.set(i.bill_id, []); groups.get(i.bill_id).push(i); }
    for (const list of groups.values()) { list.forEach((i) => printed.current.add(i.id)); printKot({ station: d.station.name, point: list[0].point_name || list[0].title || list[0].code, code: list[0].code, waiter: list[0].waiter, items: list }).catch(() => {}); }
  }, [d, autoPrint]);
  const set = async (itemId, status) => { try { await api(`/bills/items/${itemId}`, { method: 'PATCH', body: { status } }); load(); } catch (e) { setErr(e.message); } };
  const byBill = useMemo(() => {
    const m = new Map();
    for (const i of d?.items || []) { if (!m.has(i.bill_id)) m.set(i.bill_id, { ...i, list: [] }); m.get(i.bill_id).list.push(i); }
    return [...m.values()];
  }, [d]);
  return (
    <div className="station">
      <header className="station-head"><Link to="/serve" className="link"><Icon name="back" size={18} /></Link><span className="dot" style={{ background: d?.station.color }} /><b>{d?.station.name || '…'}</b>
        <span className="small">{(d?.items || []).filter((i) => i.status === 'sent').length} new · {(d?.items || []).filter((i) => i.status === 'preparing').length} in progress</span>
        <label className="check small kot-toggle"><input type="checkbox" checked={autoPrint} onChange={(e) => { setAutoPrint(e.target.checked); try { localStorage.setItem(`tt_kot_${id}`, e.target.checked ? '1' : '0'); } catch { /* ignore */ } }} /> Print tickets{autoPrint && !printerConnected() ? ' (connect printer)' : ''}</label></header>
      {err && <Alert>{err}</Alert>}
      <div className="station-grid">{byBill.map((g) => {
        const late = g.list.some((i) => i.sent_at && Date.now() - new Date(i.sent_at).getTime() > 15 * 60000 && i.status !== 'ready');
        return (
          <div key={g.bill_id} className={`ticket ${late ? 'late' : ''} ${g.priority && g.priority !== 'normal' ? `pri-${g.priority}` : ''}`}>
            <div className="ticket-head"><b>{g.queue_no ? `#${g.queue_no} ` : ''}{g.point_name || g.title || g.code}</b><span>{g.priority && g.priority !== 'normal' ? PRI[g.priority] + ' · ' : ''}{g.sent_at ? ago(g.sent_at) : ''}</span></div>
            <span className="small muted">{g.waiter ? `${g.waiter} · ` : ''}{g.code}</span>
            {g.list.map((i) => (
              <div key={i.id} className={`ticket-line s-${i.status}`}>
                <span className="grow"><b>{Number(i.qty)} × {i.name}</b>{i.person && <span className="small"> · {i.person}</span>}{i.notes && <div className="ticket-note">{i.notes}</div>}</span>
                {i.status === 'awaiting_payment' ? <span className="st st-awaiting_payment">Waiting payment</span>
                  : i.status === 'sent' ? <button className="btn btn-ghost" onClick={() => set(i.id, 'preparing')}>Start</button>
                    : i.status === 'preparing' ? <button className="btn" onClick={() => set(i.id, 'ready')}>Ready</button>
                      : <button className="btn btn-ghost" onClick={() => set(i.id, 'done')}>{i.kind === 'visit' ? 'Done' : 'Picked up'}</button>}
              </div>))}
          </div>);
      })}{d && !byBill.length && <div className="empty">Nothing waiting. New orders appear here by themselves.</div>}</div>
    </div>
  );
}

// =============================== SETUP ===============================
export function BillsSetup() {
  const d = useAsync(() => api('/bills/setup'), []);
  const x = d.data;
  const L = x?.settings?.labels || {};
  const s = useForm({});
  const pts = useForm({ names: '', area: '', seats: '4', branchId: '' });
  const st = useForm({ name: '', color: '#F26A12', payFirst: false });
  const ci = useForm({ name: '', category: '', price: '', stationId: '', guestCanOrder: true, erpProductId: '', vatRate: '16' });
  const range = (txt) => txt.split(',').flatMap((part) => { const m = part.trim().match(/^(.*?)(\d+)\s*-\s*(\d+)$/); if (!m) return part.trim() ? [part.trim()] : []; const out = []; for (let n = Number(m[2]); n <= Number(m[3]) && out.length < 200; n++) out.push(`${m[1]}${n}`); return out; });
  if (!x) return <Page title="Setup" back="/serve">{d.error && <Alert>{d.error}</Alert>}</Page>;
  const cats = [...new Set(x.catalog.map((c) => c.category))];
  return (
    <Page title="Setup" back="/serve">
      <Section title="How it works here" open>
        <label className="check"><input type="checkbox" defaultChecked={x.settings.guestOrdering} onChange={(e) => s.run(() => api('/bills/setup/settings', { method: 'PUT', body: { guestOrdering: e.target.checked } }))} /> <span>Guests can order from the {(L.point || 'table').toLowerCase()} QR</span></label>
        <label className="check"><input type="checkbox" defaultChecked={x.settings.guestOrdersNeedWaiter} onChange={(e) => s.run(() => api('/bills/setup/settings', { method: 'PUT', body: { guestOrdersNeedWaiter: e.target.checked } }))} /> <span>A waiter confirms guest orders before the {(L.station || 'kitchen').toLowerCase()} sees them</span></label>
        <label className="check"><input type="checkbox" defaultChecked={x.settings.seatedOnly} onChange={(e) => s.run(() => api('/bills/setup/settings', { method: 'PUT', body: { seatedOnly: e.target.checked } }))} /> <span>Guests order only after a waiter seats them (stops orders from a photo of the QR)</span></label>
        <label className="check"><input type="checkbox" defaultChecked={x.settings.tipsOn} onChange={(e) => s.run(() => api('/bills/setup/settings', { method: 'PUT', body: { tipsOn: e.target.checked } }))} /> <span>Offer tips when paying</span></label>
        <div className="grid-2">
          <Field label="Service charge %"><input type="number" min="0" max="20" defaultValue={x.settings.servicePercent || 0} onBlur={(e) => s.run(() => api('/bills/setup/settings', { method: 'PUT', body: { servicePercent: Number(e.target.value) || 0 } }))} /></Field>
          <Field label="VAT % (in prices)"><input type="number" min="0" max="16" defaultValue={x.settings.vatPercent} onBlur={(e) => s.run(() => api('/bills/setup/settings', { method: 'PUT', body: { vatPercent: Number(e.target.value) || 0 } }))} /></Field>
          <Field label="Catering levy % (in prices)"><input type="number" min="0" max="5" defaultValue={x.settings.levyPercent} onBlur={(e) => s.run(() => api('/bills/setup/settings', { method: 'PUT', body: { levyPercent: Number(e.target.value) || 0 } }))} /></Field>
          {['hospital', 'pharmacy'].includes(x.kind) && <Field label="Keep patient names (days)"><input type="number" min="30" max="3650" defaultValue={x.settings.retentionDays || 730} onBlur={(e) => s.run(() => api('/bills/setup/settings', { method: 'PUT', body: { retentionDays: Number(e.target.value) || 730 } }))} /></Field>}
        </div>
        <Msg msg={s.msg} />
      </Section>
      <Section title={`${L.points || 'Tables'} (${x.points.length})`} open={!x.points.length}>
        <div className="grid-2"><Field label="Names" hint="e.g. T1-T12, Patio 1-6, Room 101-120"><input {...pts.bind('names')} placeholder="T1-T12" /></Field><Field label="Area"><input {...pts.bind('area')} placeholder="Inside, Patio, Ward A" /></Field></div>
        {x.branches.length > 1 && <Field label="Branch"><select {...pts.bind('branchId')}><option value="">—</option>{x.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>}
        <Btn disabled={!pts.f.names} onClick={() => pts.run(async () => { const r = await api('/bills/setup/points', { method: 'POST', body: { names: range(pts.f.names), area: pts.f.area || undefined, seats: Number(pts.f.seats) || 4, branchId: pts.f.branchId || undefined } }); d.reload(); return `Added ${r.added}`; })}>Add</Btn>
        <Msg msg={pts.msg} />
        <div className="qr-sheet print-area">{x.points.map((p) => <div key={p.id} className="table-qr"><Logo size={22} /><QrImage value={pointUrl(p.qr_code)} size={130} /><b>{p.name}</b><span>Scan to see the menu, order & pay</span></div>)}</div>
        {x.points.length > 0 && <Btn variant="ghost" onClick={() => window.print()}>Print table QR cards</Btn>}
      </Section>
      <Section title={`${L.station || 'Station'}s (${x.stations.length})`}>
        {x.stations.map((t) => <div key={t.id} className="list-row"><span><span className="dot" style={{ background: t.color }} /> {t.name}{t.pay_first ? <span className="pill">pay first</span> : ''}</span>
          <button className="link small" onClick={() => st.run(async () => { await api('/bills/setup/stations', { method: 'POST', body: { id: t.id, name: t.name, color: t.color, payFirst: !t.pay_first } }); d.reload(); })}>{t.pay_first ? 'Serve before pay' : 'Pay first'}</button></div>)}
        <div className="row gap"><input aria-label="Name" placeholder="New station (Grill, Dental…)" {...st.bind('name')} /><input aria-label="Colour" type="color" {...st.bind('color')} style={{ width: 52 }} /></div>
        <label className="check"><input type="checkbox" {...st.bind('payFirst', 'checkbox')} /> <span>Items must be paid before this station starts (lab, pharmacy)</span></label>
        <Btn variant="ghost" disabled={!st.f.name} onClick={() => st.run(async () => { await api('/bills/setup/stations', { method: 'POST', body: st.f }); d.reload(); })}>Add station</Btn><Msg msg={st.msg} />
      </Section>
      <Section title={`${L.catalog || 'Menu'} (${x.catalog.length})`} open>
        {cats.map((c) => <div key={c}><b className="small">{c}</b>{x.catalog.filter((i) => i.category === c).map((i) => (
          <div key={i.id} className="list-row"><span>{i.name} <span className="small muted">{i.station || ''}{!i.guest_can_order ? ' · staff only' : ''}</span></span>
            <span className="row gap small">{kes(i.price)}<label className="check"><input type="checkbox" defaultChecked={i.available} onChange={(e) => api(`/bills/setup/catalog/${i.id}/available`, { method: 'PATCH', body: { available: e.target.checked } })} /> on</label></span></div>))}</div>)}
        <div className="grid-2"><Field label="Name"><input {...ci.bind('name')} /></Field><Field label="Price"><input inputMode="decimal" {...ci.bind('price')} /></Field>
          <Field label="Category"><input list="bill-cats" {...ci.bind('category')} placeholder="Mains, Drinks, Lab…" /><datalist id="bill-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></Field>
          <Field label={L.station || 'Station'}><select {...ci.bind('stationId')}><option value="">None</option>{x.stations.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field></div>
        <div className="grid-2"><Field label="VAT"><select {...ci.bind('vatRate')}><option value="16">16%</option><option value="8">8%</option><option value="0">0% / exempt</option></select></Field>
          {x.erpProducts.length > 0 && <Field label="Takes stock from (ERP)"><select {...ci.bind('erpProductId')}><option value="">No stock link</option>{x.erpProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}</div>
        <label className="check"><input type="checkbox" {...ci.bind('guestCanOrder', 'checkbox')} /> <span>Guests can order it themselves</span></label>
        <Btn disabled={!ci.f.name || ci.f.price === '' || !ci.f.category} onClick={() => ci.run(async () => { await api('/bills/setup/catalog', { method: 'POST', body: { name: ci.f.name, category: ci.f.category, price: Number(ci.f.price), stationId: ci.f.stationId || null, guestCanOrder: ci.f.guestCanOrder, erpProductId: ci.f.erpProductId || null, vatRate: Number(ci.f.vatRate) } }); ci.setF({ ...ci.f, name: '', price: '' }); d.reload(); })}>Add item</Btn>
        <Msg msg={ci.msg} />
      </Section>
      <Section title="Who works where">
        <span className="small muted">Staff are added in Business → Staff. Here, choose their screens (waiters see the floor; cooks see the kitchen screen).</span>
        {x.staff.map((u) => <div key={u.id} className="list-row"><span>{u.name || u.phone} <span className="small muted">{u.role}</span>
          {!['owner', 'manager'].includes(u.role) && <label className="check small"><input type="checkbox" defaultChecked={u.bill_cash} onChange={(e) => api(`/bills/setup/staff/${u.id}`, { method: 'PUT', body: { billCash: e.target.checked } })} /> can take cash / card</label>}</span>
          <span className="row gap wrap small">{x.stations.map((t) => <label key={t.id} className="check"><input type="checkbox" defaultChecked={(u.station_ids || []).includes(t.id)} onChange={(e) => {
            const ids = new Set(u.station_ids || []); if (e.target.checked) ids.add(t.id); else ids.delete(t.id); u.station_ids = [...ids];
            api(`/bills/setup/staff/${u.id}`, { method: 'PUT', body: { stationIds: u.station_ids } });
          }} /> {t.name}</label>)}</span></div>)}
      </Section>
    </Page>
  );
}

export function BillsReport() {
  const d = useAsync(() => api('/bills/report'), []);
  const x = d.data;
  return (
    <Page title="Report (7 days)" back="/serve">
      {x && <>
        <div className="stats-row"><div className="stat"><div className="stat-value">{x.totals.bills}</div><div className="stat-label">Bills</div></div>
          <div className="stat stat-ok"><div className="stat-value">{kes(x.totals.taken)}</div><div className="stat-label">Paid</div></div>
          <div className="stat"><div className="stat-value">{x.totals.avg_pay_seconds}s</div><div className="stat-label">Avg time to pay</div></div></div>
        <div className="card"><b>Best sellers</b>{x.items.map((i) => <div key={i.name} className="row-between small"><span>{Number(i.qty)} × {i.name}</span><b>{kes(i.sales)}</b></div>)}</div>
        <div className="card"><b>Staff</b>{x.staff.map((i) => <div key={i.name} className="row-between small"><span>{i.name} · {i.bills} bills</span><b>{kes(i.sales)}</b></div>)}</div>
        <div className="card"><b>Preparation time</b>{x.stations.map((i) => <div key={i.name} className="row-between small"><span>{i.name} · {i.items} items</span><b>{i.avg_minutes} min</b></div>)}</div>
        <div className="card"><b>How people paid</b>{x.methods.map((i) => <div key={i.method} className="row-between small"><span>{i.method.replace('_', ' ')} · {i.n}</span><b>{kes(i.amount)}</b></div>)}</div>
        {x.voids.length > 0 && <div className="card"><b>Removed items</b>{x.voids.map((i, k) => <div key={k} className="row-between small"><span>{i.name} · {i.void_reason} · {i.code}</span><span>{kes(i.value)}</span></div>)}</div>}
      </>}
    </Page>
  );
}

// =============================== PUBLIC: guest at a table / patient with a link ===============================
/** Guest-facing words in English and Kiswahili (have a native speaker review). */
const GW = {
  en: { yourOrder: 'Your order', due: 'Due', payMine: 'Pay mine', payWhole: 'Pay the whole bill', payShare: 'Pay a share (any amount)', allPaid: 'All paid — thank you!', paid: 'Paid',
    upTo: 'Up to', restStays: 'The rest stays on the bill for the others.', pay: 'Pay', checkPhone: 'Check your phone', enterPin: 'Enter your M-Pesa PIN to pay', receiptSms: 'Your receipt is in the Jamii app.',
    notPaid: 'Not paid', tryAgain: 'Try again', mpesaNo: 'M-Pesa number', sendPrompt: 'Send me the prompt', straight: 'The money goes straight to the business. Your receipt is in the Jamii app.',
    yourPart: 'your part', wholeBill: 'the whole bill', menu: 'Menu', all: 'All', add: 'Add', soldOut: 'Sold out', callWaiter: 'Call waiter', waiterComing: 'The waiter is coming',
    yourName: 'Your name (so we know whose it is)', order: 'Order', sentKitchen: 'Sent to the kitchen ✓', waiterConfirm: 'Sent — a waiter will confirm it', back: '← Back',
    total: 'Total', balance: 'Balance', beingPaid: 'Being paid now', payFull: 'Pay full balance', payAhead: 'Pay to go ahead', startsWhenPaid: 'starts as soon as it\'s paid. No need to queue at the cashier.',
    tip: 'Add a tip for the team', noTip: 'No tip', backReceipt: '← Back to the receipt', st: STATUS },
  sw: { yourOrder: 'Oda yako', due: 'Deni', payMine: 'Lipia changu', payWhole: 'Lipa bili yote', payShare: 'Lipa sehemu (kiasi chochote)', allPaid: 'Imelipwa yote — asante!', paid: 'Imelipwa',
    upTo: 'Hadi', restStays: 'Kinachobaki kinabaki kwenye bili kwa wengine.', pay: 'Lipa', checkPhone: 'Angalia simu yako', enterPin: 'Weka PIN yako ya M-Pesa kulipa', receiptSms: 'Risiti yako iko kwenye programu ya Jamii.',
    notPaid: 'Haijalipwa', tryAgain: 'Jaribu tena', mpesaNo: 'Nambari ya M-Pesa', sendPrompt: 'Nitumie ombi la malipo', straight: 'Pesa inaenda moja kwa moja kwa biashara. Risiti iko kwenye programu ya Jamii.',
    yourPart: 'sehemu yako', wholeBill: 'bili yote', menu: 'Menyu', all: 'Zote', add: 'Ongeza', soldOut: 'Imekwisha', callWaiter: 'Mwite mhudumu', waiterComing: 'Mhudumu anakuja',
    yourName: 'Jina lako (tujue ni ya nani)', order: 'Agiza', sentKitchen: 'Imetumwa jikoni ✓', waiterConfirm: 'Imetumwa — mhudumu atathibitisha', back: '← Rudi',
    total: 'Jumla', balance: 'Salio', beingPaid: 'Inalipwa jamii', payFull: 'Lipa salio lote', payAhead: 'Lipa ili uendelee', startsWhenPaid: 'kitaanza mara tu kikilipwa. Hakuna haja ya kupanga foleni kwa keshia.',
    tip: 'Ongeza bakshishi kwa timu', noTip: 'Bila bakshishi', backReceipt: '← Rudi kwenye risiti',
    st: { new: 'Haijatumwa', awaiting_payment: 'Lipa kwanza', sent: 'Imetumwa', preparing: 'Inaandaliwa', ready: 'Tayari', done: 'Imehudumiwa', void: 'Imeondolewa' } },
};
function useG() { const { lang } = useT(); return GW[lang] || GW.en; }
function GuestShell({ shop, title, children }) {
  const color = shop?.branding?.color;
  return (
    <div className="guest" style={color ? { '--shop': color } : undefined}>
      <header className="guest-head"><div><b>{shop?.name}</b>{shop?.verified && <span className="pill pill-ok">✓</span>}<div className="small">{title}</div></div><span className="row gap"><LangToggle className="light" /><Logo size={26} /></span></header>
      <main className="content">{children}</main>
    </div>
  );
}
function GuestBill({ bill, labels, onPay, me }) {
  const g = useG();
  if (!bill) return null;
  const mine = bill.people.find((p) => p.mine);
  const myOwe = mine ? bill.perPerson.find((p) => p.id === mine.id)?.amount || 0 : 0;
  return (
    <div className="card stack">
      <div className="row-between"><b>{g.yourOrder} · {bill.bill.code}</b><span className="small">{g.due} <b>{kes(bill.due)}</b></span></div>
      {bill.items.map((i) => <div key={i.id} className="bill-line"><span className="grow">{i.qty !== 1 ? `${i.qty} × ` : ''}{i.name}<span className="line-meta"><span className={`st st-${i.status}`}>{g.st[i.status] || i.status}</span>{i.paid && <span className="st st-done">{g.paid}</span>}</span></span><span>{kes(i.price * i.qty)}</span></div>)}
      {bill.due > 0 && <div className="stack">
        {mine && myOwe > 0 && <Btn onClick={() => onPay({ mode: 'person', personId: mine.id, me })}>{g.payMine} · {kes(myOwe)}</Btn>}
        <Btn variant={mine && myOwe > 0 ? 'ghost' : 'primary'} onClick={() => onPay({ mode: 'all' })}>{g.payWhole} · {kes(bill.due)}</Btn>
        <ShareInput max={bill.due} onPay={(a) => onPay({ mode: 'amount', amount: a })} />
      </div>}
      {bill.due <= 0 && bill.paid > 0 && <Alert kind="ok">{g.allPaid}</Alert>}
    </div>
  );
}
function GuestPay({ req, endpoint, onDone, tipsOn = false }) {
  const g = useG();
  const [tip, setTip] = useState(0);
  const [phone, setPhone] = useState(savedPhone());
  const [state, setState] = useState(null);
  const [err, setErr] = useState('');
  usePoll(async () => {
    if (state?.status !== 'pending') return;
    const r = await api(`/bills/public/pay-status/${state.payId}`).catch(() => null);
    if (r && r.status !== 'pending') { setState({ ...state, status: r.status, desc: r.result_desc }); if (r.status === 'paid') onDone(); }
  }, 2500);
  if (state) return <div className="card stack center">{state.status === 'pending' ? <><span className="spinner dark" /><b>{g.checkPhone}</b><span className="small">{g.enterPin} {kes(state.amount)}.</span></>
    : state.status === 'paid' ? <><div className="verdict-icon ok">✓</div><b>{g.paid} {kes(state.amount)}</b><span className="small">{g.receiptSms}</span></> : <><b>{g.notPaid}</b><span className="small">{state.desc}</span><Btn onClick={() => setState(null)}>{g.tryAgain}</Btn></>}</div>;
  const base = req.amount || 0;
  return (
    <form className="card stack" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { savePhone(phone); setState(await api(endpoint, { method: 'POST', body: { ...req, phone, tip: tip || undefined } })); } catch (e2) { setErr(e2.message); } }}>
      <b>{g.pay} {req.mode === 'all' ? g.wholeBill : req.mode === 'person' ? g.yourPart : kes(req.amount)}</b>
      {tipsOn && <div className="tip-row"><span className="small">{g.tip}</span>{[0, 50, 100, 200].map((t) => <button type="button" key={t} className={`chip ${tip === t ? 'on' : ''}`} onClick={() => setTip(t)}>{t ? kes(t) : g.noTip}</button>)}</div>}
      <Field label={g.mpesaNo}><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
      <Btn type="submit">{g.sendPrompt}{tip ? ` (+${kes(tip)})` : ''}</Btn><span className="small muted">{g.straight}</span>
      {err && <Alert>{err}</Alert>}
    </form>
  );
}
export function TableGuest() {
  const g = useG();
  const { qr } = useParams();
  const [pos, setPos] = useState(null);
  const key = `tt_me_${qr}`;
  const [me, setMe] = useState(() => { try { return localStorage.getItem(key) || ''; } catch { return ''; } });
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [cart, setCart] = useState({});
  const [cat, setCat] = useState('');
  const [name, setName] = useState(() => { try { return localStorage.getItem('tt_guest_name') || ''; } catch { return ''; } });
  const [pay, setPay] = useState(null);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => api(`/bills/public/t/${qr}${me ? `?me=${me}` : ''}`).then(setD).catch((e) => setErr(e.message)), [qr, me]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 6000);
  const items = d?.catalog || [];
  const cats = [...new Set(items.map((i) => i.category))];
  const n = Object.values(cart).reduce((s, q) => s + q, 0);
  const total = Object.entries(cart).reduce((s, [k, q]) => s + q * Number(items.find((i) => i.id === k)?.price || 0), 0);
  const order = async () => {
    setErr('');
    try {
      let where = pos;
      if (!where && d.settings.askLocation && navigator.geolocation) where = await new Promise((ok) => navigator.geolocation.getCurrentPosition((x) => ok({ lat: x.coords.latitude, lng: x.coords.longitude }), () => ok(null), { timeout: 6000 }));
      if (where) setPos(where);
      const r = await api(`/bills/public/t/${qr}/order`, { method: 'POST', body: { me: me || undefined, name: name || undefined, ...(where || {}), items: Object.entries(cart).map(([catalogId, qty]) => ({ catalogId, qty })) } });
      try { localStorage.setItem(key, r.me); localStorage.setItem('tt_guest_name', name); } catch { /* ignore */ }
      setMe(r.me); setCart({}); setMsg(r.sentToKitchen ? g.sentKitchen : g.waiterConfirm); load();
    } catch (e) { setErr(e.message); }
  };
  if (!d) return <div className="guest"><main className="content">{err ? <><Alert>{err}</Alert><Onward /></> : <span className="spinner dark" />}</main></div>;
  const L = d.settings.labels;
  return (
    <GuestShell shop={d.shop} title={`${L.point || 'Table'} ${d.point.name}`}>
      {msg && <Alert kind="ok">{msg}</Alert>}
      {pay ? <><GuestPay req={pay} endpoint={`/bills/public/t/${qr}/pay`} onDone={load} tipsOn={d.settings.tipsOn} /><button className="link small" onClick={() => setPay(null)}>{g.back}</button></> : <>
        <GuestBill bill={d.bill} labels={L} me={me} onPay={setPay} />
        {d.settings.guestOrdering && items.length > 0 && <>
          <h3 className="section-title">{g.menu}</h3>
          <div className="chips scroll-x">{['', ...cats].map((c) => <button key={c || 'all'} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{c || g.all}</button>)}</div>
          <div className="menu-cards">{items.filter((i) => !cat || i.category === cat).map((i) => (
            <div key={i.id} className={`menu-card ${!i.available ? 'off' : ''}`}>
              {i.photo ? <img src={i.photo} alt="" /> : <div className="menu-ph"><Icon name="store" /></div>}
              <div className="grow"><b>{i.name}</b>{i.description && <span className="small muted">{i.description}</span>}<span className="price">{kes(i.price)}</span></div>
              {!i.available ? <span className="small muted">{g.soldOut}</span> : cart[i.id] ? <span className="stepper"><button onClick={() => setCart((c) => { const y = { ...c }; if (y[i.id] <= 1) delete y[i.id]; else y[i.id]--; return y; })}>−</button><b>{cart[i.id]}</b><button onClick={() => setCart({ ...cart, [i.id]: cart[i.id] + 1 })}>+</button></span>
                : <button className="btn add-btn" onClick={() => setCart({ ...cart, [i.id]: 1 })}>{g.add}</button>}
            </div>))}</div>
        </>}
        <Btn variant="ghost" onClick={async () => { await api(`/bills/public/t/${qr}/call`, { method: 'POST' }); setMsg(g.waiterComing); }}><Icon name="bell" size={18} /> {g.callWaiter}</Btn>
        {n > 0 && <div className="cart-bar">
          {!me && <input aria-label="Your name" placeholder={g.yourName} value={name} onChange={(e) => setName(e.target.value)} />}
          <Btn className="btn-lg" onClick={order}>{g.order} {n} · {kes(total)}</Btn>
        </div>}
      </>}
      {err && <Alert>{err}</Alert>}
    </GuestShell>
  );
}
export function BillGuest() {
  const g = useG();
  const { code } = useParams();
  const k = new URLSearchParams(location.search).get('k') || '';
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [pay, setPay] = useState(null);
  const sp = new URLSearchParams(location.search);
  const scope = sp.get('p') ? `&p=${encodeURIComponent(sp.get('p'))}&pk=${encodeURIComponent(sp.get('pk') || '')}` : '';
  const load = useCallback(() => api(`/bills/public/b/${code}?k=${encodeURIComponent(k)}${scope}`).then(setD).catch((e) => setErr(e.message)), [code, k, scope]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 6000);
  if (!d) return <div className="guest"><main className="content">{err ? <><Alert>{err}</Alert><Onward /></> : <span className="spinner dark" />}</main></div>;
  const L = d.settings.labels;
  if (d.slip) return <SlipGuest d={d} pay={pay} setPay={setPay} endpoint={`/bills/public/b/${code}/pay?k=${encodeURIComponent(k)}${scope}`} onPaid={load} err={err} tipsOn={d.settings.tipsOn} />;
  const waiting = d.bill.items.filter((i) => i.status === 'awaiting_payment');
  return (
    <GuestShell shop={d.shop} title={`${L.bill || 'Bill'} ${d.bill.bill.code}${d.bill.bill.title ? ` · ${d.bill.bill.title}` : ''}`}>
      {waiting.length > 0 && !pay && <div className="card attn stack"><b>{g.payAhead}</b><span className="small">{waiting.map((i) => `${i.name}${i.station ? ` (${i.station})` : ''}`).join(', ')} — {g.startsWhenPaid}</span>
        <Btn onClick={() => setPay({ mode: 'items', itemIds: waiting.map((i) => i.id) })}>Pay {kes(waiting.reduce((s, i) => s + i.price * i.qty, 0) * (1 + d.bill.bill.servicePercent / 100))}</Btn></div>}
      {pay ? <><GuestPay req={pay} endpoint={`/bills/public/b/${code}/pay?k=${encodeURIComponent(k)}`} onDone={load} tipsOn={d.settings.tipsOn} /><button className="link small" onClick={() => setPay(null)}>{g.back}</button></>
        : <GuestBill bill={d.bill} labels={L} onPay={setPay} />}
      {err && <Alert>{err}</Alert>}
    </GuestShell>
  );
}
export { fmtDate };


// =============================== QR RECEIPTS (waiter prints, customer scans to pay full or share) ===============================
function SlipCard({ shop, bill, slip }) {
  return (
    <div className="slip">
      <div className="slip-shop"><b>{shop.name}</b>{shop.location && <span>{shop.location}</span>}</div>
      <div className="slip-row"><b>{bill.title} · {slip.label}</b><span>{bill.code}</span></div>
      {bill.waiter && <span className="slip-small">Served by {bill.waiter}</span>}
      <div className="slip-items">{slip.items.map((i, k) => <div key={k} className={`slip-row ${i.paid ? 'paid' : ''}`}><span>{i.qty} × {i.name}</span><span>{kes(i.amount)}</span></div>)}</div>
      {bill.servicePercent > 0 && <span className="slip-small">Includes {bill.servicePercent}% service</span>}
      {bill.queueNo && <span className="slip-small"><b>Queue no. {bill.queueNo}</b></span>}
      <div className="slip-row total"><span>Total</span><b>{kes(slip.total)}</b></div>
      {(bill.vatPercent || bill.levyPercent) > 0 && (() => { const base = slip.total / (1 + (bill.vatPercent + bill.levyPercent) / 100); return <>
        {bill.vatPercent > 0 && <div className="slip-row slip-small"><span>incl. VAT {bill.vatPercent}%</span><span>{kes(Math.round(base * bill.vatPercent) / 100)}</span></div>}
        {bill.levyPercent > 0 && <div className="slip-row slip-small"><span>incl. Catering levy {bill.levyPercent}%</span><span>{kes(Math.round(base * bill.levyPercent) / 100)}</span></div>}</>; })()}
      <div className="slip-row"><span>Paid</span><span>{kes(slip.total - slip.due)}</span></div>
      <div className="slip-row total"><span>Balance</span><b>{kes(slip.due)}</b></div>
      <QrImage value={slip.link} size={150} dark="#000000" />
      <b className="slip-cta">Scan to pay — full or your share</b>
      <span className="slip-small">M-Pesa or Jamii app · Receipt in the app · Powered by Jamii</span>
    </div>
  );
}
function SlipsSheet({ billId, v, onClose }) {
  const [mode, setMode] = useState(v.people.length ? 'people' : 'whole');
  const [d, setD] = useState(null);
  const [picked, setPicked] = useState([]);
  const [show, setShow] = useState(null);
  const [msg, setMsg] = useState('');
  const load = useCallback(() => api(`/bills/bills/${billId}/slips`).then(setD).catch((e) => setMsg(e.message)), [billId]);
  useEffect(() => { load(); }, [load]);
  const unpaid = v.items.filter((i) => !i.paid && i.status !== 'void');
  const list = !d ? [] : mode === 'whole' ? [d.whole] : d.people.filter((p) => p.items.length);
  const bt = async () => { try { for (const slip of list) await printBillSlip({ shop: d.shop, bill: d.bill, slip }); setMsg(`Printed ${list.length}`); } catch (e) { setMsg(e.message); } };
  if (show) return (
    <div className="sheet slip-show"><div className="sheet-head"><b>{show.label} · {kes(show.due)}</b><button className="icon-btn" onClick={() => setShow(null)} aria-label="Close"><Icon name="close" size={18} /></button></div>
      <div className="stack center"><QrImage value={show.link} size={Math.min(320, window.innerWidth - 60)} /><b>Customer scans to see the receipt and pay</b><span className="small muted">Full or a share. Scan again any time to see the balance.</span></div></div>);
  return (
    <div className="sheet" role="dialog" aria-label="QR receipts">
      <div className="sheet-head"><b>QR receipts</b><button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button></div>
      <div className="chips scroll-x">
        <button className={`chip ${mode === 'whole' ? 'on' : ''}`} onClick={() => setMode('whole')}>One bill for the table</button>
        <button className={`chip ${mode === 'people' ? 'on' : ''}`} onClick={() => setMode('people')}>Each person their own</button>
        <button className={`chip ${mode === 'pick' ? 'on' : ''}`} onClick={() => setMode('pick')}>Pick items → new order</button>
      </div>
      {mode === 'people' && d?.shared && <div className="card attn small">Shared items ({kes(d.shared.amount)}: {d.shared.items.join(', ')}) are on nobody's slip.
        <button className="link" onClick={async () => { try { await api(`/bills/bills/${billId}/separate`, { method: 'POST' }); load(); } catch (e) { setMsg(e.message); } }}>Share them equally</button></div>}
      {mode === 'people' && d && !d.people.length && <span className="small muted">Add people (Seat 1, Ann…) and put each item on its person, or use "Pick items → new order".</span>}
      {mode === 'pick' && <div className="stack">
        <span className="small muted">Tick what goes on this receipt. It becomes the next order (Order 1, 2, 3…) with its own QR.</span>
        <div className="menu-list">{unpaid.map((i) => <label key={i.id} className="check"><input type="checkbox" checked={picked.includes(i.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, i.id] : picked.filter((x) => x !== i.id))} />
          <span>{Number(i.qty) !== 1 ? `${Number(i.qty)} × ` : ''}{i.name} · {kes(Number(i.price) * Number(i.qty))}{i.person_id ? ` · ${v.people.find((p) => p.id === i.person_id)?.label}` : ''}</span></label>)}</div>
        <Btn disabled={!picked.length} onClick={async () => { try { await api(`/bills/bills/${billId}/slip`, { method: 'POST', body: { itemIds: picked } }); setPicked([]); setMode('people'); load(); } catch (e) { setMsg(e.message); } }}>Make order slip ({picked.length})</Btn>
      </div>}
      {mode !== 'pick' && d && <>
        <div className="slips print-slips">{list.map((slip) => <div key={slip.personId || 'whole'} className="slip-wrap"><SlipCard shop={d.shop} bill={d.bill} slip={slip} />
          <button className="link small no-print" onClick={() => setShow(slip)}>Show QR on this phone</button></div>)}</div>
        <div className="sheet-foot"><Btn variant="ghost" disabled={!printerConnected()} onClick={bt} title={printerConnected() ? '' : 'Connect a Bluetooth printer in Business → Printer'}>Bluetooth print</Btn><Btn onClick={() => window.print()}>Print {list.length > 1 ? `${list.length} receipts` : 'receipt'}</Btn></div>
      </>}
      {msg && <Alert kind="info">{msg}</Alert>}
    </div>
  );
}

/** "Pay a share": type any amount up to the balance (quick buttons for half, 500, 1000). */
function ShareInput({ max, onPay }) {
  const g = useG();
  const [open, setOpen] = useState(false);
  const [a, setA] = useState('');
  if (!open) return <button className="link small" onClick={() => setOpen(true)}>{g.payShare}</button>;
  const n = Number(a);
  return (
    <div className="share-box">
      <div className="chips">{[Math.round(max / 2), 500, 1000, 2000].filter((x, i, arr) => x > 0 && x < max && arr.indexOf(x) === i).map((x) => <button key={x} className="chip" onClick={() => setA(String(x))}>{kes(x)}</button>)}</div>
      <div className="row gap"><input className="big-input" inputMode="decimal" placeholder="Amount" value={a} onChange={(e) => setA(e.target.value)} autoFocus />
        <Btn disabled={!(n > 0 && n <= max)} onClick={() => onPay(n)}>{g.pay}</Btn></div>
      <span className="small muted">{g.upTo} {kes(max)}. {g.restStays}</span>
    </div>
  );
}
/** A printed QR receipt for one person / order: their items, total, paid and balance; pay all or a share. */
function SlipGuest({ d, pay, setPay, endpoint, onPaid, err, tipsOn }) {
  const g = useG();
  const sc = d.slip.scope;
  return (
    <GuestShell shop={d.shop} title={`${d.bill.bill.point || d.bill.bill.title || 'Bill'} · ${sc.label}`}>
      {pay ? <><GuestPay req={pay} endpoint={endpoint} onDone={onPaid} tipsOn={tipsOn} /><button className="link small" onClick={() => { setPay(null); onPaid(); }}>{g.backReceipt}</button></> : <>
        <div className="card stack receipt-card">
          <div className="row-between"><b>{sc.label}</b><span className="small muted">{d.bill.bill.code}</span></div>
          {d.slip.items.map((i) => <div key={i.id} className="bill-line"><span className="grow">{i.qty !== 1 ? `${i.qty} × ` : ''}{i.name}<span className="line-meta">{i.paid && <span className="st st-done">Paid</span>}</span></span><span>{kes(i.price * i.qty)}</span></div>)}
          <div className="row-between"><span>{g.total}</span><b>{kes(sc.total)}</b></div>
          <div className="row-between"><span>{g.paid}</span><span className="text-ok">{kes(sc.paid)}</span></div>
          {sc.pending > 0 && <div className="row-between small"><span>{g.beingPaid}</span><span>{kes(sc.pending)}</span></div>}
          <div className="row-between balance"><span>{g.balance}</span><b>{kes(sc.due)}</b></div>
        </div>
        {sc.due > 0 ? <div className="stack">
          <Btn className="btn-lg" onClick={() => setPay({ mode: 'person' })}>{g.payFull} · {kes(sc.due)}</Btn>
          <ShareInput max={sc.due} onPay={(a) => setPay({ mode: 'amount', amount: a })} />
        </div> : <Alert kind="ok">{g.allPaid}</Alert>}
      </>}
      {err && <Alert>{err}</Alert>}
    </GuestShell>
  );
}

// =============================== END OF DAY & CASH-UP ===============================
export function EndOfDay() {
  const [date, setDate] = useState(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10));
  const d = useAsync(() => api(`/bills/eod?date=${date}`), [date]);
  const f = useForm({ counted: '' });
  const x = d.data;
  const mine = x?.staff?.[0];
  return (
    <Page title="End of day" back="/serve">
      <input aria-label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      {x && x.openBills > 0 && <Alert kind="info">{x.openBills} bill(s) still open — close or hand them over before cash-up.</Alert>}
      {x && <div className="card"><table className="table small"><thead><tr><th>Staff</th><th className="num">Cash</th><th className="num">Card</th><th className="num">Jamii</th><th className="num">Tips</th></tr></thead>
        <tbody>{x.staff.map((r) => <tr key={r.user_id || r.name}><td>{r.name} <span className="muted">· {r.bills}</span></td><td className="num">{kes(r.cash)}</td><td className="num">{kes(r.card)}</td><td className="num">{kes(r.jamii)}</td><td className="num">{kes(r.tips)}</td></tr>)}</tbody></table>
        {x.voids.n > 0 && <span className="small muted">{x.voids.n} item(s) removed today ({kes(x.voids.value)})</span>}</div>}
      {x && !x.all && <div className="card stack"><b>My cash-up</b><span className="small">Cash I should hand in: <b>{kes(mine?.cash || 0)}</b></span>
        <Field label="Cash I counted"><input inputMode="decimal" {...f.bind('counted')} /></Field>
        <Btn disabled={f.f.counted === ''} onClick={() => f.run(async () => { const r = await api('/bills/cashup', { method: 'POST', body: { cashCounted: Number(f.f.counted), date } }); d.reload(); return Number(r.cashup.difference) === 0 ? 'Balanced ✓' : `Difference ${kes(r.cashup.difference)} — your manager will check`; })}>Submit cash-up</Btn><Msg msg={f.msg} /></div>}
      {x && x.cashups.length > 0 && <div className="card"><b>Cash-ups</b>{x.cashups.map((c) => (
        <div key={c.id} className="list-row small"><span>{c.name} · expected {kes(c.cash_expected)} · counted {kes(c.cash_counted)}{c.note ? ` · ${c.note}` : ''}</span>
          <span className={Number(c.difference) < 0 ? 'text-bad' : Number(c.difference) > 0 ? '' : 'text-ok'}>{Number(c.difference) === 0 ? 'OK' : kes(c.difference)}
            {x.all && !c.checked_at && <button className="link" onClick={async () => { await api(`/bills/cashups/${c.id}/check`, { method: 'POST' }); d.reload(); }}> Check</button>}{c.checked_at && ' ✓'}</span></div>))}</div>}
      <Btn variant="ghost" onClick={() => window.print()}>Print</Btn>
    </Page>
  );
}