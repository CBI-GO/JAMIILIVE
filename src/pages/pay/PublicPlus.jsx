/** v4 public pages: invoices, bookings, delivery tracking, queues, harambee, events, resale, livestream, permits,
 *  citizen reports, money requests, account lookup, season tickets, rider updates, status page. No login needed. */
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import PayStatus from '../../components/PayStatus.jsx';
import { Alert, Btn, Field, QrImage } from '../../components/ui.jsx';
import { Shell, useLoad, money, savedPhone, savePhone } from './PublicPages.jsx';

const useQ = () => new URLSearchParams(useLocation().search);
const Verified = ({ on }) => (on ? <span className="pill pill-ok" title="Jamii checked this business's documents">✓ Verified</span> : null);

/** Phone + amount form that starts a payment and then shows its status */
function PayForm({ path, amount: fixed, min = 1, max, extra = {}, label = 'Pay', needName, onDone, children, agreeText }) {
  const [f, setF] = useState({ phone: savedPhone(), amount: fixed ?? '', name: '', agree: false });
  const [pay, setPay] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      savePhone(f.phone);
      const r = await api(path, { method: 'POST', body: { phone: f.phone, ...(fixed == null ? { amount: Number(f.amount) } : {}), ...(needName ? { name: f.name } : {}), ...(agreeText ? { agree: f.agree } : {}), ...extra } });
      setPay(r); onDone?.(r);
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  if (pay?.paymentId) return <PayStatus pay={pay} onRetry={() => setPay(null)} />;
  return (
    <form className="stack" onSubmit={go}>
      {children}
      {fixed == null && <Field label="Amount (KES)"><input inputMode="decimal" type="number" min={min} max={max} step="any" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>}
      {needName && <Field label="Your name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} /></Field>}
      <Field label="Your M-Pesa / Airtel number"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="0712 345 678" required /></Field>
      {agreeText && <label className="check"><input type="checkbox" checked={f.agree} onChange={(e) => setF({ ...f, agree: e.target.checked })} required /> <span className="small">{agreeText}</span></label>}
      <Alert>{err}</Alert>
      <Btn loading={busy} type="submit">{label}{fixed != null ? ` ${money(fixed)}` : ''}</Btn>
      <p className="muted small center">You'll get a prompt on your phone. Enter your PIN to pay.</p>
    </form>
  );
}

// ---------------- /p/i/:code invoice ----------------
export function InvoicePay() {
  const { code } = useParams();
  const d = useLoad(`/p2/i/${code}`);
  const i = d.data?.invoice;
  return (
    <Shell>
      {d.error && <Alert>{d.error}</Alert>}
      {i && (
        <>
          <div className="pay-merchant"><span className="muted small">{d.data.merchant.name} <Verified on={d.data.merchant.verified} /></span><h2>{i.title}</h2>
            {i.account && <span className="small">Account {i.account}{i.customer ? ` · ${i.customer}` : ''}</span>}</div>
          <div className="card list">
            {i.lines.map((l, k) => <div key={k} className="list-row"><span>{l.qty > 1 ? `${l.qty} × ` : ''}{l.label}</span><b>{money(l.amount * (l.qty || 1))}</b></div>)}
            <div className="list-row"><span>Paid so far</span><span>{money(i.paid)}</span></div>
            <div className="list-row"><b>Balance</b><b>{money(i.balance)}</b></div>
            {i.dueDate && <div className="muted small">Due {String(i.dueDate).slice(0, 10)}</div>}
          </div>
          {i.status === 'paid' ? <Alert kind="ok">Fully paid. Thank you!</Alert>
            : <PayForm path={`/p2/i/${code}`} max={i.balance} label="Pay" agreeText={i.consent ? `I agree: ${i.consent}` : null}><p className="muted small">You can pay part now and the rest later.</p></PayForm>}
        </>
      )}
    </Shell>
  );
}

// ---------------- /p/b/:till bookings ----------------
export function BookPage() {
  const { till } = useParams();
  const [date, setDate] = useState(new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10));
  const d = useLoad(`/p2/b/${till}?date=${date}`);
  const [pick, setPick] = useState(null);
  const [done, setDone] = useState(null);
  const svc = d.data?.services?.find((s) => s.id === pick?.serviceId);
  return (
    <Shell>
      {d.error && <Alert>{d.error}</Alert>}
      {d.data && (
        <>
          <div className="pay-merchant"><h2>Book at {d.data.merchant.name}</h2><Verified on={d.data.merchant.verified} /></div>
          {done?.confirmed ? <Alert kind="ok">Booked! Ref {done.booking}. Keep this reference.</Alert> : pick?.startsAt ? (
            <>
              <div className="card"><b>{svc?.name}</b><div className="small">{new Date(pick.startsAt).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</div>
                {Number(svc?.deposit) > 0 && <div className="small">Deposit {money(svc.deposit)} now, rest {money(svc.price - svc.deposit)} on the day</div>}</div>
              {Number(svc?.deposit) > 0
                ? <PayForm path={`/p2/b/${till}`} amount={Number(svc.deposit)} needName extra={pick} label="Book & pay deposit" />
                : <BookFree till={till} pick={pick} onDone={setDone} />}
              <Btn variant="ghost" onClick={() => setPick(null)}>Change time</Btn>
            </>
          ) : (
            <div className="stack">
              <Field label="Day"><input type="date" value={date} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setDate(e.target.value)} /></Field>
              {d.data.services.map((s) => (
                <div key={s.id} className="card">
                  <b>{s.name}</b> <span className="muted small">{s.minutes} min · {money(s.price)}</span>
                  <div className="chips">{s.slots.length ? s.slots.map((t) => <button key={t} type="button" className="chip" onClick={() => setPick({ serviceId: s.id, startsAt: t })}>{new Date(t).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}</button>) : <span className="muted small">No free times this day</span>}</div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </Shell>
  );
}
function BookFree({ till, pick, onDone }) {
  const [f, setF] = useState({ phone: savedPhone(), name: '' });
  const [err, setErr] = useState('');
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); try { onDone(await api(`/p2/b/${till}`, { method: 'POST', body: { ...pick, ...f } })); } catch (e2) { setErr(e2.message); } }}>
      <Field label="Your name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
      <Field label="Phone"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
      <Alert>{err}</Alert><Btn type="submit">Confirm booking</Btn>
    </form>
  );
}

// ---------------- /p/track/:code ----------------
const DSTEPS = ['new', 'paid', 'assigned', 'picked', 'on_the_way', 'delivered'];
export function TrackPage() {
  const { code } = useParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    const load = () => api(`/p2/track/${code}`).then(setD).catch((e) => setErr(e.message));
    load(); const iv = setInterval(load, 15000); return () => clearInterval(iv);
  }, [code]);
  const at = d ? DSTEPS.indexOf(d.status) : -1;
  return (
    <Shell title="Your delivery">
      <Alert>{err}</Alert>
      {d && (
        <div className="stack">
          <div className="muted small">{d.business_name} · {d.code}</div>
          <ol className="steps">{['Order received', 'Paid', 'Rider assigned', 'Picked up', 'On the way', 'Delivered'].map((l, k) => <li key={l} className={k <= at ? 'done' : ''}>{l}</li>)}</ol>
          {d.status === 'failed' && <Alert>Delivery could not be completed. The business will call you.</Alert>}
          {d.rider && <div className="card">Rider: <b>{d.rider}</b>{d.rider_phone && <> · <a href={`tel:+${d.rider_phone}`}>Call</a></>}</div>}
          {d.lat && <a className="btn btn-ghost" href={`https://www.openstreetmap.org/?mlat=${d.lat}&mlon=${d.lng}#map=16/${d.lat}/${d.lng}`} target="_blank" rel="noreferrer">See rider on map</a>}
        </div>
      )}
    </Shell>
  );
}

// ---------------- /p/rider/:code ----------------
export function RiderPage() {
  const { code } = useParams();
  const k = useQ().get('k');
  const [msg, setMsg] = useState('');
  const send = async (status) => {
    let pos = {};
    try { pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), no, { timeout: 8000 })); } catch { /* no GPS */ }
    try { await api(`/p2/rider/${code}`, { method: 'POST', body: { k, status, ...pos } }); setMsg(`Updated: ${status.replace(/_/g, ' ')}`); } catch (e) { setMsg(e.message); }
  };
  return (
    <Shell title={`Delivery ${code}`}>
      <div className="stack">
        <Btn onClick={() => send('picked')}>Picked up</Btn>
        <Btn onClick={() => send('on_the_way')}>On the way (share location)</Btn>
        <Btn variant="ghost" onClick={() => send('delivered')}>Delivered</Btn>
        {msg && <Alert kind="ok">{msg}</Alert>}
      </div>
    </Shell>
  );
}

// ---------------- /p/q/:code queue & /qd/:code TV display ----------------
export function QueuePage() {
  const { code } = useParams();
  const q = useQ();
  const [tid, setTid] = useState(q.get('t') || localStorage.getItem(`tt_q_${code}`) || '');
  const [d, setD] = useState(null);
  const [joined, setJoined] = useState(null), [bad, setBad] = useState('');
  useEffect(() => {
    const load = () => api(`/p2/q/${code}${tid ? `?t=${tid}` : ''}`).then((x) => { setD(x); setBad(''); }).catch((e) => setBad(e.message));
    load(); const iv = setInterval(load, 10000); return () => clearInterval(iv);
  }, [code, tid]);
  const onJoin = (r) => { setJoined(r); if (r.ticketId) { setTid(r.ticketId); try { localStorage.setItem(`tt_q_${code}`, r.ticketId); } catch { /* ignore */ } } };
  return (
    <Shell>
      {!d && <Alert>{bad}</Alert>}
      {d && (
        <div className="stack">
          <div className="pay-merchant"><span className="muted small">{d.merchant} <Verified on={d.verified} /></span><h2>{d.name}</h2>
            <span className="small">{d.waiting} waiting{d.avgMinutes ? ` · about ${d.avgMinutes} min each` : ''}</span></div>
          <div className="card center"><span className="muted small">Now serving</span><div className="big-num">{d.serving[0]?.number || '—'}</div>{d.serving[0]?.counter && <span>{d.serving[0].counter}</span>}</div>
          {d.mine ? (
            <div className="card center"><span className="muted small">Your number</span><div className="big-num">{d.mine.number}</div>
              {d.mine.status === 'called' ? <Alert kind="ok">It's your turn{d.mine.counter ? ` at ${d.mine.counter}` : ''}! Please go now.</Alert>
                : d.mine.status === 'unpaid' ? <span className="small">Waiting for your payment…</span>
                : d.mine.status === 'waiting' ? <span>{d.mine.ahead} ahead of you. Keep this page open; the Jamii app tells you when you're 3rd.</span> : <span className="muted">{d.mine.status}</span>}</div>
          ) : joined?.paymentId ? <PayStatus pay={joined} onRetry={() => setJoined(null)} /> : d.active ? (
            Number(d.fee) > 0
              ? <PayForm path={`/p2/q/${code}`} amount={Number(d.fee)} label="Join queue — pay" onDone={onJoin} />
              : <JoinFree code={code} onDone={onJoin} />
          ) : <Alert>This queue is closed.</Alert>}
        </div>
      )}
    </Shell>
  );
}
function JoinFree({ code, onDone }) {
  const [phone, setPhone] = useState(savedPhone());
  const [err, setErr] = useState('');
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); try { savePhone(phone); onDone(await api(`/p2/q/${code}`, { method: 'POST', body: { phone } })); } catch (e2) { setErr(e2.message); } }}>
      <Field label="Your phone (the Jamii app tells you when it's nearly your turn)"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
      <Alert>{err}</Alert><Btn type="submit">Get a number</Btn>
    </form>
  );
}
export function QueueDisplay() {
  const { code } = useParams();
  const [d, setD] = useState(null);
  useEffect(() => { const load = () => api(`/p2/q/${code}`).then(setD).catch(() => {}); load(); const iv = setInterval(load, 5000); return () => clearInterval(iv); }, [code]);
  return (
    <div className="tv">
      <h1>{d?.name}</h1>
      <div className="tv-grid">{(d?.serving || []).map((s, k) => <div key={k} className={`tv-num ${k === 0 ? 'now' : ''}`}><b>{s.number}</b><span>{s.counter || ''}</span></div>)}</div>
      <div className="tv-foot"><QrImage value={`${location.origin}/p/q/${code}`} size={140} /><span>Scan to get a number on your phone · {d?.waiting ?? 0} waiting</span></div>
    </div>
  );
}

// ---------------- /p/h/:code harambee ----------------
export function HarambeePage() {
  const { code } = useParams();
  const d = useLoad(`/p2/h/${code}`);
  const c = d.data;
  const pct = c?.goal ? Math.min(100, Math.round((Number(c.raised) / Number(c.goal)) * 100)) : null;
  return (
    <Shell>
      {d.error && <Alert>{d.error}</Alert>}
      {c && (
        <div className="stack">
          <div className="pay-merchant"><span className="muted small">{c.organiser} <Verified on={c.verified} /></span><h2>{c.title}</h2></div>
          {c.story && <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{c.story}</p>}
          <div className="card"><div className="big-num">{money(c.raised)}</div><span className="muted small">raised from {c.givers} people{c.goal ? ` of ${money(c.goal)}` : ''}</span>
            {pct != null && <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>}</div>
          {c.active ? <PayForm path={`/p2/h/${code}`} min={10} label="Give" needName /> : <Alert>This harambee has closed. Thank you!</Alert>}
          {c.donors.length > 0 && <div className="card list">{c.donors.map((x, k) => <div key={k} className="list-row"><span>{x.name}</span><b>{money(x.amount)}</b></div>)}</div>}
        </div>
      )}
    </Shell>
  );
}

// ---------------- /events directory & resale ----------------
export function EventsDirectory() {
  const [q, setQ] = useState('');
  const [items, setItems] = useState(null);
  useEffect(() => { const t = setTimeout(() => api(`/p2/events${q ? `?q=${encodeURIComponent(q)}` : ''}`).then((x) => setItems(x.items)).catch(() => setItems([])), 250); return () => clearTimeout(t); }, [q]);
  return (
    <Shell title="Events on Jamii">
      <input placeholder="Search events or town" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search events" />
      <div className="stack">
        {(items || []).map((e) => (
          <div key={e.id} className="card">
            <b>{e.name}</b> {e.age_restricted && <span className="pill">18+</span>}
            <div className="small muted">{e.business_name} <Verified on={e.verified} />{e.location ? ` · ${e.location}` : ''}{e.starts_at ? ` · ${new Date(e.starts_at).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}</div>
            <div className="row gap"><Link className="btn btn-small" to={`/p/s/${e.id}`}>Buy tickets</Link>{Number(e.resale) > 0 && <Link className="btn btn-small btn-ghost" to={`/p/resale/${e.id}`}>{e.resale} resale</Link>}</div>
          </div>
        ))}
        {items && !items.length && <p className="muted center">No events found.</p>}
      </div>
    </Shell>
  );
}
export function ResalePage() {
  const { sessionId } = useParams();
  const d = useLoad(`/p2/resale/${sessionId}`);
  const [buy, setBuy] = useState(null);
  return (
    <Shell title="Resale tickets">
      <p className="muted small">Tickets from other fans, never above the original price. The ticket moves to your phone number when you pay.</p>
      {buy ? <><ResaleBuy listing={buy} /><Btn variant="ghost" onClick={() => setBuy(null)}>Back</Btn></> : (
        <div className="card list">{(d.data?.items || []).map((x) => <div key={x.id} className="list-row"><span>{x.label}{x.seat_label ? ` · seat ${x.seat_label}` : ''}</span><Btn className="btn-small" onClick={() => setBuy(x)}>{money(x.price)}</Btn></div>)}
          {d.data && !d.data.items.length && <p className="muted">None available right now.</p>}</div>
      )}
    </Shell>
  );
}

function ResaleBuy({ listing }) {
  const [phone, setPhone] = useState(savedPhone());
  const [state, setState] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (state !== 'waiting') return undefined;
    const iv = setInterval(() => api(`/p2/resale-status/${listing.id}`).then((x) => { if (x.status === 'sold') setState('sold'); if (x.status === 'listed') { setState(null); setErr('Payment not completed. Try again.'); } }).catch(() => {}), 3000);
    return () => clearInterval(iv);
  }, [state, listing.id]);
  if (state === 'sold') return <Alert kind="ok">The ticket is yours — show your Jamii QR at the gate. The money went straight to the seller's wallet.</Alert>;
  if (state === 'waiting') return <div className="stack center"><div className="spinner dark" /><p>Check your phone and enter your M-Pesa PIN.</p></div>;
  return (
    <form className="stack" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { savePhone(phone); await api(`/p2/resale/${listing.id}`, { method: 'POST', body: { phone } }); setState('waiting'); } catch (e2) { setErr(e2.message); } }}>
      <Field label="Your M-Pesa number"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
      <Alert>{err}</Alert><Btn type="submit">Buy for {money(listing.price)}</Btn>
      <p className="muted small center">The seller is paid as soon as your payment arrives.</p>
    </form>
  );
}

// ---------------- /watch ----------------
export function WatchPage() {
  const c = useQ().get('c');
  const d = useLoad(`/p2/watch?c=${encodeURIComponent(c || '')}`);
  return (
    <Shell title={d.data?.event || 'Livestream'}>
      {d.error && <Alert>{d.error}</Alert>}
      {d.data && <div className="stack"><p className="small">Ticket {d.data.ticket}. Please don't share this link.</p><a className="btn" href={d.data.streamUrl} target="_blank" rel="noreferrer">Watch now</a></div>}
    </Shell>
  );
}

// ---------------- /p/permit/:code ----------------
export function PermitVerify() {
  const { code } = useParams();
  const d = useLoad(`/p2/permit/${code}`);
  const p = d.data;
  return (
    <Shell>
      {d.error && <div className="verdict verdict-bad"><div className="verdict-icon">✕</div><div className="verdict-text"><b>Not found</b><span>{d.error}</span></div></div>}
      {p && (
        <div className="stack permit">
          <div className={`verdict ${p.valid ? 'verdict-ok' : 'verdict-bad'}`}><div className="verdict-icon">{p.valid ? '✓' : '✕'}</div><div className="verdict-text"><b>{p.status}</b><span>{p.label}</span></div></div>
          <div className="card list">
            <div className="list-row"><span>Holder</span><b>{p.holder}</b></div>
            <div className="list-row"><span>Issued by</span><span>{p.issuer}</span></div>
            <div className="list-row"><span>Number</span><span>{p.code}</span></div>
            <div className="list-row"><span>Valid</span><span>{String(p.validFrom).slice(0, 10)} → {String(p.validTo).slice(0, 10)}</span></div>
            {Object.entries(p.details || {}).filter(([k]) => k !== 'revokedReason').map(([k, v]) => <div key={k} className="list-row"><span>{k}</span><span>{String(v)}</span></div>)}
          </div>
          <div className="center"><QrImage value={location.href} size={160} /></div>
          <Btn variant="ghost" className="no-print" onClick={() => window.print()}>Print</Btn>
        </div>
      )}
    </Shell>
  );
}

// ---------------- /p/report/:till citizen report ----------------
export function CitizenReport() {
  const { till } = useParams();
  const officer = useQ().get('o') || '';
  const [f, setF] = useState({ kind: 'bribe', message: '', officerCode: officer, location: '', anonymous: true, phone: '' });
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  if (done) return <Shell title="Report sent"><Alert kind="ok">{done}</Alert></Shell>;
  return (
    <Shell title="Report a problem">
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); setErr(''); try { setDone((await api(`/p2/report/${till}`, { method: 'POST', body: { ...f, phone: f.phone || undefined } })).note); } catch (e2) { setErr(e2.message); } }}>
        <p className="muted small">Goes straight to the compliance office. You can stay anonymous.</p>
        <Field label="What happened?"><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
          <option value="bribe">Asked for a bribe</option><option value="extortion">Threats / extortion</option><option value="fake_officer">Fake officer</option><option value="rude">Rude or unfair</option><option value="other">Other</option></select></Field>
        <Field label="Details"><textarea rows={4} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} minLength={10} required /></Field>
        <Field label="Officer number (on their badge), if known"><input value={f.officerCode} onChange={(e) => setF({ ...f, officerCode: e.target.value.toUpperCase() })} /></Field>
        <Field label="Where?"><input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
        <label className="check"><input type="checkbox" checked={f.anonymous} onChange={(e) => setF({ ...f, anonymous: e.target.checked })} /> <span>Keep me anonymous</span></label>
        {!f.anonymous && <Field label="Phone (so they can call you back)"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>}
        <Alert>{err}</Alert><Btn type="submit">Send report</Btn>
      </form>
    </Shell>
  );
}

// ---------------- /p/ask/:code ----------------
export function AskPage() {
  const { code } = useParams();
  const d = useLoad(`/p2/ask/${code}`);
  const [pay, setPay] = useState(null);
  const [msg, setMsg] = useState('');
  const [status, setStatus] = useState(null);
  useEffect(() => {
    if (!pay) return undefined;
    const iv = setInterval(() => api(`/p2/ask/${code}`).then((x) => { setStatus(x.status); if (x.status !== 'open') clearInterval(iv); }).catch(() => {}), 3000);
    return () => clearInterval(iv);
  }, [pay, code]);
  const r = d.data;
  return (
    <Shell>
      {d.error && <Alert>{d.error}</Alert>}
      {r && (pay ? (status === 'paid' ? <Alert kind="ok">Paid. The money went straight to {r.from}'s Jamii Wallet.</Alert>
        : <div className="stack center"><div className="spinner dark" /><p>Check your phone and enter your M-Pesa PIN.</p></div>) : (
        <div className="stack center">
          <h2>{r.from} asks for {money(r.amount)}</h2>{r.note && <p>"{r.note}"</p>}
          {r.status !== 'open' ? <Alert kind="ok">This request is {r.status}.</Alert> : msg ? <Alert kind="ok">{msg}</Alert> : (
            <>
              <p className="muted small">A prompt goes to {r.payer}. The money goes straight into {r.from}'s own Jamii Wallet.</p>
              <Btn onClick={async () => { try { setPay(await api(`/p2/ask/${code}`, { method: 'POST', body: {} })); } catch (e) { setMsg(e.message); } }}>Pay {money(r.amount)}</Btn>
              <Btn variant="ghost" onClick={async () => { await api(`/p2/ask/${code}`, { method: 'POST', body: { decline: true } }); setMsg('Declined. They will not be told why.'); }}>Decline</Btn>
            </>
          )}
        </div>
      ))}
    </Shell>
  );
}

// ---------------- /p/plot/:till account lookup ----------------
export function AccountLookup() {
  const { till } = useParams();
  const q = useQ();
  const [f, setF] = useState({ ref: q.get('ref') || '', kind: q.get('kind') || 'plot' });
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');
  const look = async (e) => { e?.preventDefault(); setErr(''); try { setR(await api(`/p2/plot/${till}?ref=${encodeURIComponent(f.ref)}&kind=${f.kind}`)); } catch (e2) { setErr(e2.message); setR(null); } };
  return (
    <Shell title="Pay a bill">
      <form className="stack" onSubmit={look}>
        <Field label="Bill type"><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
          <option value="plot">Land rates (plot number)</option><option value="stall">Market stall</option><option value="household">Garbage / household</option><option value="water">Water account</option>
          <option value="student">School fees (admission no.)</option><option value="patient">Hospital (patient no.)</option><option value="member">Member / chama</option></select></Field>
        <Field label="Account number"><input value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value.toUpperCase() })} required /></Field>
        <Alert>{err}</Alert><Btn type="submit">Find</Btn>
      </form>
      {r && (
        <div className="stack">
          <div className="card"><b>{r.account.reference}</b> · {r.account.name}{r.account.group ? ` · ${r.account.group}` : ''}<div className="big-num">{money(r.balance)}</div><span className="muted small">balance with {r.merchant.name}</span></div>
          {r.invoices.map((i) => <Link key={i.code} className="card link-card" to={`/p/i/${i.code}`}><b>{i.title}</b><span className="small">{money(i.total - i.paid)} due{i.due_date ? ` by ${String(i.due_date).slice(0, 10)}` : ''} →</span></Link>)}
          {!r.invoices.length && <Alert kind="ok">Nothing due. You're up to date.</Alert>}
        </div>
      )}
    </Shell>
  );
}

// ---------------- /p/season-ticket/:id ----------------
export function SeasonTicketPage() {
  const { id } = useParams();
  const d = useLoad(`/p2/season-ticket/${id}`);
  const s = d.data;
  return (
    <Shell>
      {d.error && <Alert>{d.error}</Alert>}
      {s && (
        <div className="stack">
          <div className="pay-merchant"><span className="muted small">{s.organiser} <Verified on={s.verified} /></span><h2>Season ticket · {s.name}</h2></div>
          <div className="card list">{s.events.map((e, k) => <div key={k} className="list-row"><span>{e.name}</span><span className="small">{e.starts_at ? new Date(e.starts_at).toLocaleDateString('en-KE') : ''}</span></div>)}</div>
          <p className="small">One payment covers every event in the season. Show your Jamii QR or card at the gate.</p>
          <PayForm path={`/p2/season-ticket/${id}`} amount={Number(s.price)} label="Buy season ticket" needName />
        </div>
      )}
    </Shell>
  );
}

// ---------------- /status ----------------
export function StatusPage() {
  const d = useLoad('/platform/status');
  const dot = { operational: '🟢', degraded: '🟡', down: '🔴' };
  return (
    <Shell title="Jamii status">
      {d.data && (
        <div className="stack">
          <div className="card list">{d.data.components.map((c) => <div key={c.name} className="list-row"><span>{c.name}</span><span>{dot[c.status]} {c.status}</span></div>)}</div>
          {d.data.incidents.map((i, k) => <div key={k} className="card"><b>{i.title}</b> <span className="pill">{i.status}</span><p className="small">{i.body}</p><span className="muted small">{new Date(i.created_at).toLocaleString('en-KE')}</span></div>)}
          {!d.data.incidents.length && <Alert kind="ok">No incidents in the last 7 days.</Alert>}
          <span className="muted small">Checked {new Date(d.data.checkedAt).toLocaleTimeString('en-KE')}</span>
        </div>
      )}
    </Shell>
  );
}

// ---------------- /p/card-done (return from card checkout) ----------------
export function CardDone() {
  return <Shell title="Card payment"><Alert kind="ok">Thanks! If your card payment went through, your receipt is in the Jamii app in a moment.</Alert><Link className="btn btn-ghost" to="/">Open Jamii</Link></Shell>;
}