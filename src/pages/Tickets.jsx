/**
 * v12 tickets: my upcoming events (with search), the ticket card (congratulations + receipt no. = phone + who paid +
 * date + countdown + QR), pay for a group (find each person's account by phone), and the organiser's gate
 * (scan the ticket QR / their Jamii QR, or type the phone → PAID + receipt → check in).
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, kes } from '../api.js';
import Icon from '../components/Icon.jsx';
import { PayWith } from '../components/Money.jsx';
import QrScanner from '../components/QrScanner.jsx';
import { Alert, Btn, Field, Page, QrImage, VerifiedTick, feedback, useAsync } from '../components/ui.jsx';
import { coverBg, localPicture } from './Market.jsx';

const when = (d) => new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });
const phoneShow = (p) => (p ? `0${String(p).slice(3)}` : '');

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setNow(Date.now()); }, ms); return () => clearInterval(t); }, [ms]);
  return now;
}
export function Countdown({ to, done = 'Happening now 🎉', compact }) {
  const now = useNow();
  let s = Math.floor((new Date(to).getTime() - now) / 1000);
  if (s <= 0) return <span className="countdown live">{done}</span>;
  const d = Math.floor(s / 86400); s -= d * 86400; const h = Math.floor(s / 3600); s -= h * 3600; const m = Math.floor(s / 60); s -= m * 60;
  if (compact) return <span className="countdown">{d ? `${d}d ` : ''}{h}h {m}m{!d ? ` ${s}s` : ''}</span>;
  return (
    <div className="countdown-boxes" role="timer" aria-label="Time left">
      {[[d, 'days'], [h, 'hrs'], [m, 'min'], [s, 'sec']].map(([v, l]) => <span key={l}><b>{String(v).padStart(2, '0')}</b><small>{l}</small></span>)}
    </div>
  );
}

// ---------------- v12.1 full-screen gate pass (same on the holder's phone and the gateman's phone) ----------------
function LiveClock() {
  const now = useNow(1000);
  const d = new Date(now);
  return <div className="gp-clock" aria-live="off"><b>{d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Africa/Nairobi' })}</b>
    <span>{d.toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Nairobi' })}</span></div>;
}
const hm = (d) => (d ? new Date(d).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Africa/Nairobi' }) : '');
export function GatePass({ p, onClose, closeLabel = 'Done' }) {
  const re = p.reentry;
  return (
    <div className={`gate-pass ${re ? 're' : ''}`} role="dialog" aria-modal="true" aria-label="Gate pass">
      <div className="gp-top"><span className="gp-event">{p.title}</span><span className="gp-status">{re ? `RE-ENTRY · #${p.entries}` : 'CHECKED IN ✓'}</span></div>
      <LiveClock />
      <div className="gp-person">
        {p.photo ? <img className="gp-photo" src={p.photo} alt="" /> : <span className="gp-photo gp-initials">{(p.name || '?').split(' ').map((x) => x[0]).join('').slice(0, 2)}</span>}
        <b>{p.name}{p.verified && <VerifiedTick size={18} />}</b>
      </div>
      <div className="gp-receipt"><span>Receipt No.</span><b>{phoneShow(p.receipt)}</b></div>
      <dl className="gp-facts">
        <div><dt>Scanned</dt><dd>{hm(p.scannedAt)}</dd></div>
        {re && <div><dt>First in</dt><dd>{hm(p.firstIn)}</dd></div>}
        <div><dt>Paid</dt><dd>{p.paidAt ? new Date(p.paidAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }) : '—'}{p.free ? ' (free)' : ''}</dd></div>
        <div><dt>Paid by</dt><dd>{p.paidBy}{p.groupCount > 1 ? ` · group of ${p.groupCount}` : ''}</dd></div>
      </dl>
      <button className="btn btn-lg gp-btn" onClick={onClose}>{closeLabel}</button>
    </div>
  );
}

// ---------------- my upcoming events ----------------
export function MyEvents() {
  const [q, setQ] = useState(''); const [past, setPast] = useState(false);
  const d = useAsync(() => api(`/social/my-events?q=${encodeURIComponent(q)}${past ? '&past=1' : ''}`), [q, past]);
  return (
    <Page title="My events" subtitle="Tickets" back="/events">
      <div className="search-row with-ico"><Icon name="search" size={18} /><input type="search" placeholder="Search my events…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search my events" /></div>
      <div className="tabs" role="tablist"><button role="tab" aria-selected={!past} className={!past ? 'on' : ''} onClick={() => setPast(false)}>Upcoming</button><button role="tab" aria-selected={past} className={past ? 'on' : ''} onClick={() => setPast(true)}>Past</button></div>
      {d.error && <Alert>{d.error}</Alert>}
      <div className="stack">
        {(d.data?.items || []).map((e) => (
          <article key={e.id} className="my-ev card">
            <Link to={`/events/${e.id}`} className="my-ev-top">
              <div className="my-ev-img" style={{ backgroundImage: e.cover_url ? coverBg(e.cover_url, e.id, e.title) : `url("${localPicture(e.id, e.title)}")` }} />
              <div className="grow">
                <b className="my-ev-title">{e.title}</b>
                <span className="small muted">{when(e.starts_at)}</span>
                {e.venue && <span className="small muted"><Icon name="pin" size={13} /> {e.venue}</span>}
                <span className="small">{e.mine ? 'You organise this' : `By ${e.organiser}`} · {e.going} going · {e.posts} posts</span>
              </div>
            </Link>
            {!past && <div className="my-ev-bottom"><Countdown to={e.starts_at} compact />
              {e.ticket_id && ['paid', 'free'].includes(e.ticket_status) && <Link className="btn btn-primary btn-sm" to={`/tickets/${e.ticket_id}`}><Icon name="qr" size={16} /> Ticket</Link>}
              {e.mine && <Link className="btn btn-ghost btn-sm" to={`/events/${e.id}/gate`}><Icon name="scan" size={16} /> Gate</Link>}
            </div>}
          </article>
        ))}
        {d.data && !d.data.items.length && <div className="empty-card"><Icon name="ticket" size={28} /><b>{q ? 'Nothing found' : past ? 'No past events yet' : 'No upcoming events'}</b><Link className="btn btn-primary" to="/events">Find events</Link></div>}
      </div>
    </Page>
  );
}

// ---------------- the ticket card ----------------
export function TicketCard({ t }) {
  const self = t.user_id === t.paid_by;
  return (
    <section className="tk-card" aria-label="Ticket">
      <header className="tk-head" style={t.cover_url ? { backgroundImage: `linear-gradient(180deg, rgba(242,106,18,.88), rgba(217,86,10,.95)), url("${t.cover_url}"), url("${localPicture(t.event_id, t.title)}")` } : undefined}>
        <span className="tk-eyebrow">Jamii ticket</span>
        <h2>{t.title}</h2>
        <span>{when(t.starts_at)}{t.venue ? `, ${t.venue}` : ''}</span>{t.tier && <b className="tk-type">{t.tier}</b>}
      </header>
      <div className="tk-body">
        <p className="tk-congrats">🎉 <b>Congratulations{t.holder_name ? `, ${t.holder_name.split(' ')[0][0] + t.holder_name.split(' ')[0].slice(1).toLowerCase()}` : ''}!</b> You're in. Thank you for joining us — from <b>{t.organiser}</b> and the {t.title} team.</p>
        <Countdown to={t.starts_at} />
        <dl className="tk-facts">
          <div><dt>Receipt No.</dt><dd className="mono">{phoneShow(t.phone)}</dd></div>
          <div><dt>Ticket holder</dt><dd>{t.holder_name}</dd></div>
          <div><dt>Paid by</dt><dd>{self ? 'You' : t.paid_by_name}</dd></div>
          <div><dt>Status</dt><dd>{t.checked_in_at ? <span className="status-pill ok">Checked in</span> : t.status === 'paid' ? <span className="status-pill ok">Paid ✓</span> : t.status === 'free' ? <span className="status-pill ok">Free ✓</span> : <span className="status-pill wait">Waiting for payment</span>}</dd></div>
        </dl>
        <div className="tk-tear" aria-hidden="true" />
        {t.qr ? <div className="tk-qr"><QrImage value={t.qr} size={220} dark="#15213B" /><span className="small muted">Show this QR at the gate — or just give your phone number.</span></div>
          : <p className="small muted center">The QR shows on the ticket holder's phone.</p>}
      </div>
    </section>
  );
}
export function TicketPage() {
  const { id } = useParams();
  const d = useAsync(() => api(`/social/tickets/${id}`), [id]);
  const t = d.data?.ticket;
  const [shown, setShown] = useState(() => { try { return Number(sessionStorage.getItem('tt_gp_' + id) || 0); } catch { return 0; } });
  // only while the ticket is open on screen around event time (at the gate): check every 4 s for the scan
  const near = t && Math.abs(new Date(t.starts_at).getTime() - Date.now()) < 12 * 3600e3;
  useEffect(() => {
    if (!near) return undefined;
    const tm = setInterval(() => { if (!document.hidden) d.reload(); }, 4000);
    return () => clearInterval(tm);
  }, [near]);
  const fresh = t?.last_entry_at && Date.now() - new Date(t.last_entry_at).getTime() < 10 * 60e3 && (t.entries || 0) > shown;
  if (fresh) return <GatePass p={{ title: t.title, reentry: t.entries > 1, entries: t.entries, name: t.holder_name, receipt: t.phone, scannedAt: t.last_entry_at, firstIn: t.checked_in_at,
    paidAt: t.created_at, paidBy: t.user_id === t.paid_by ? 'You' : t.paid_by_name, free: t.status === 'free' }}
    onClose={() => { setShown(t.entries); try { sessionStorage.setItem('tt_gp_' + id, String(t.entries)); } catch { /* ignore */ } }} />;
  return (
    <Page title="Your ticket" subtitle="Jamii" back="/my-events">
      {d.error && <Alert>{d.error}</Alert>}
      {t && <><TicketCard t={t} /><div className="row gap"><Link className="btn btn-ghost grow" to={`/events/${t.event_id}`}>Event page & updates</Link><Link className="btn btn-ghost grow" to="/my-events">My events</Link></div>
        {['paid', 'free'].includes(t.status) && !t.checked_in_at && !(t.entries > 0) && <GiveTicket id={id} />}</>}
    </Page>
  );
}

/** Give the ticket to someone else: they get a new QR in their Jamii, and this one stops working. */
function GiveTicket({ id }) {
  const nav = useNavigate(), [open, setOpen] = useState(false), [phone, setPhone] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  if (!open) return <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}><Icon name="send" size={16} /> Give this ticket to someone</button>;
  const go = async () => { setBusy(true); setMsg(''); try { const r = await api(`/social/tickets/${id}/transfer`, { method: 'POST', body: { phone } }); alert(`The ticket is now ${r.to}'s. Your QR code no longer works.`); nav('/my-events', { replace: true }); } catch (e) { setMsg(e.message); } setBusy(false); };
  return <section className="card stack"><b>Give this ticket away</b><span className="small muted">Type their Jamii phone number. They get a new QR code and yours stops working. You cannot undo this.</span>
    <input inputMode="tel" placeholder="0712 345 678" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="Their phone number" />
    {msg && <span className="small bad-text">{msg}</span>}
    <div className="row gap"><button type="button" className="btn btn-ghost grow" onClick={() => setOpen(false)}>Cancel</button><button type="button" className="btn btn-primary grow" disabled={busy || phone.replace(/\D/g, '').length < 9} onClick={go}>Give ticket</button></div></section>;
}
export function MyEventTicket() {
  const { id } = useParams(); const nav = useNavigate();
  const d = useAsync(() => api(`/social/events/${id}/my-ticket`), [id]);
  useEffect(() => { if (d.data?.ticket) nav(`/tickets/${d.data.ticket.id}`, { replace: true }); }, [d.data]);
  return <Page title="Ticket" back={`/events/${id}`}>{d.data && !d.data.ticket && <Alert kind="info">You don't have a ticket for this event yet.</Alert>}{d.error && <Alert>{d.error}</Alert>}</Page>;
}

// ---------------- pay for a group ----------------
export function GroupPay() {
  const { id } = useParams(); const nav = useNavigate();
  const ev = useAsync(() => api(`/social/events/${id}`), [id]);
  const [me, setMe] = useState(true);
  const [phones, setPhones] = useState(['']);
  const [people, setPeople] = useState(null);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const [group, setGroup] = useState(null), [tier, setTier] = useState('');
  const e = ev.data?.event;
  const list = phones.map((p) => p.trim()).filter(Boolean);
  const count = list.length + (me ? 1 : 0);
  const check = async () => {
    setBusy('check'); setErr('');
    try { const r = await api(`/social/events/${id}/group/lookup`, { method: 'POST', body: { phones: list } }); setPeople(r.people); }
    catch (x) { setErr(x.message); } finally { setBusy(''); }
  };
  const one = e?.tiers?.length ? e.tiers.find((x) => x.id === tier)?.price || 0 : Number(e?.price || 0);
  useEffect(() => {
    if (!group || group.status !== 'pending') return undefined;
    const t = setInterval(async () => {
      try { const r = await api(`/social/groups/${group.id}`); const st = r.group.status === 'pending' && ['FAILED', 'TIMEOUT'].includes(r.group.payment_status) ? 'failed' : r.group.status; if (st !== 'pending') { setGroup({ ...group, status: st, tickets: r.tickets, why: r.group.result_desc }); feedback(st === 'paid'); } } catch { /* keep trying */ }
    }, 2500);
    return () => clearInterval(t);
  }, [group]);
  if (!e) return <Page title="Pay for a group" back={`/events/${id}`}>{ev.error && <Alert>{ev.error}</Alert>}</Page>;
  const allFound = people && people.length === list.length && people.every((p) => p.found && !p.hasTicket);
  return (
    <Page title="Pay for a group" subtitle={e.title} back={`/events/${id}`}>
      {group?.status === 'paid' ? (
        <section className="card stack center">
          <span className="big-check"><Icon name="check" size={36} /></span>
          <h2>Paid — {group.tickets?.length} tickets 🎉</h2>
          <p className="muted">Everyone got a ticket card on their phone: the event name, their receipt number (their phone) and that you paid.</p>
          <div className="stack">{(group.tickets || []).map((t) => <div key={t.id} className="person-row"><span className="avatar sm">{(t.holder_name || '?')[0]}</span><b className="grow">{t.holder_name}</b><span className="small mono">{phoneShow(t.phone)}</span></div>)}</div>
          <Link className="btn btn-primary" to="/my-events">My events</Link>
        </section>
      ) : group ? (
        <section className="card stack center">
          {group.status === 'failed' ? <><Alert>{group.why || 'The payment did not go through.'}</Alert><Btn onClick={() => setGroup(null)}>Try again</Btn></>
            : <><div className="spinner" aria-hidden="true" /><h3>Check your phone</h3><p className="muted">Enter your PIN to pay {kes(group.amount)} to the organiser's Jamii Wallet.</p></>}
        </section>
      ) : <>
        <section className="card stack">
          <p className="small muted">Add the phone numbers of the people you're paying for. Each person needs a Jamii account — we'll find it and send their ticket straight to them.</p>
          <label className="check"><input type="checkbox" checked={me} onChange={(x) => setMe(x.target.checked)} /> <span>Include me</span></label>
          {phones.map((p, i) => (
            <div key={i} className="row gap">
              <input inputMode="tel" aria-label={`Phone ${i + 1}`} placeholder="07XX XXX XXX" value={p} onChange={(x) => { const n = [...phones]; n[i] = x.target.value; setPhones(n); setPeople(null); }} />
              {phones.length > 1 && <button className="icon-btn" aria-label="Remove" onClick={() => { setPhones(phones.filter((_, j) => j !== i)); setPeople(null); }}><Icon name="close" size={18} /></button>}
            </div>
          ))}
          {phones.length < 9 && <button className="link" onClick={() => setPhones([...phones, ''])}>+ Add another person</button>}
          {list.length > 0 && <Btn variant="ghost" loading={busy === 'check'} onClick={check}>Find their accounts</Btn>}
        </section>
        {people && <section className="card stack">
          {people.map((p) => (
            <div key={p.phone} className={`person-row ${p.found && !p.hasTicket ? '' : 'bad'}`}>
              <span className="avatar sm">{p.found ? (p.name || '?')[0] : '?'}</span>
              <div className="grow"><b>{p.found ? p.name : 'No Jamii account'}</b>{p.verified && <VerifiedTick size={14} />}<div className="small muted">{phoneShow(p.phone)}{p.hasTicket ? ' · already has a ticket' : ''}</div></div>
              {p.found && !p.hasTicket ? <Icon name="check" size={18} /> : <Icon name="close" size={18} />}
            </div>
          ))}
          {!allFound && <p className="small muted">Remove numbers without an account (ask them to sign up on Jamii first).</p>}
        </section>}
        <Alert>{err}</Alert>
        {e.tiers?.length > 0 && <div className="evx-ty" role="radiogroup" aria-label="Ticket type">{e.tiers.map((x) => <button key={x.id} type="button" role="radio" aria-checked={tier === x.id} disabled={x.left === 0} className={tier === x.id ? 'on' : ''} onClick={() => setTier(x.id)}><span><b>{x.name}</b>{x.left === 0 && <small>Sold out</small>}</span><strong>{kes(x.price)}</strong></button>)}</div>}
        <section className="card"><PayWith terms="#events" amount={count * one} disabled={!count || (list.length > 0 && !allFound)} label={`Pay for ${count}:`} pay={(how) => api(`/social/events/${id}/group-pay`, { method: 'POST', body: { phones: list, includeMe: me, tier: tier || undefined, ...how } })} onDone={(r) => setGroup({ id: r.groupId, status: 'pending', amount: r.amount })} /></section>
      </>}
    </Page>
  );
}

// ---------------- gate (organiser / gateman): scan = check in → full-screen pass → Pass ----------------
export function Gate() {
  const { id } = useParams();
  const g = useAsync(() => api(`/social/events/${id}/gate`), [id]);
  const [mode, setMode] = useState('scan');
  const [phone, setPhone] = useState('');
  const [res, setRes] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const scan = async (body) => {
    setBusy(true); setErr('');
    try { const r = await api(`/social/events/${id}/gate/lookup`, { method: 'POST', body }); setRes(r); feedback(r.found && r.valid); if (r.valid) g.reload(); }
    catch (x) { setErr(x.message); feedback(false); } finally { setBusy(false); }
  };
  const t = res?.ticket;
  return (
    <Page title="Gate pass" subtitle={g.data?.event?.title || 'Event'} back={`/events/${id}`}>
      {g.error && <Alert>{g.error}</Alert>}
      {g.data && <div className="gate-count"><b>{g.data.inside}</b><span>inside of {g.data.tickets} tickets</span></div>}
      <div className="tabs" role="tablist"><button role="tab" aria-selected={mode === 'scan'} className={mode === 'scan' ? 'on' : ''} onClick={() => setMode('scan')}>Scan QR</button><button role="tab" aria-selected={mode === 'phone'} className={mode === 'phone' ? 'on' : ''} onClick={() => setMode('phone')}>Phone number</button></div>
      {mode === 'scan' ? <div className="gate-scan"><QrScanner onScan={(text) => scan({ code: text })} /></div>
        : <section className="card stack"><Field label="Their phone number"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07XX XXX XXX" /></Field><Btn loading={busy} onClick={() => scan({ phone })}>Check in</Btn></section>}
      <p className="small muted center">Scanning checks the person in. Their phone shows the same pass with a live clock and receipt number — match them, then tap Pass.</p>
      <Alert>{err}</Alert>
      {res && res.valid && <GatePass p={{ title: g.data?.event?.title || t.title, reentry: res.reentry, entries: t.entries, name: t.holder_name, photo: res.photo, verified: res.verified, receipt: res.receiptNo,
        scannedAt: res.scannedAt, firstIn: t.checked_in_at, paidAt: res.paidAt, paidBy: t.user_id === t.paid_by ? 'Self' : t.paid_by_name, groupCount: res.groupCount, free: t.status === 'free' }}
        closeLabel="Pass ✓ — next" onClose={() => { setRes(null); setPhone(''); }} />}
      {res && !res.valid && (
        <section className="gate-result bad" aria-live="assertive">
          <Icon name="close" size={34} /><h2>{res.found ? 'NOT PAID' : 'No ticket'}</h2>{t && <p className="gate-name">{t.holder_name}</p>}<p>{res.message}</p>
          <button className="link" onClick={() => { setRes(null); setPhone(''); }}>Next person</button>
        </section>
      )}
      {(g.data?.recent || []).length > 0 && <section className="card stack"><b>Just checked in</b>{g.data.recent.map((x) => <div key={x.id} className="person-row"><span className="avatar sm">{x.holder_name[0]}</span><span className="grow">{x.holder_name}</span><span className="small muted">{new Date(x.checked_in_at).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}{x.entries > 1 ? ` · ${x.entries}×` : ''}</span></div>)}</section>}
    </Page>
  );
}

/** Home-screen pop-up: "You've got a ticket" (someone paid for you, or you paid). Shown once — opening marks it seen. */
export function NewTicketPrompt() {
  const nav = useNavigate();
  const [t, setT] = useState(null);
  useEffect(() => { api('/social/tickets-new').then((r) => setT(r.items?.[0] || null)).catch(() => {}); }, []);
  if (!t) return null;
  const self = t.user_id === t.paid_by;
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-labelledby="tk-title">
      <div className="sheet ticket-pop">
        <div className="ticket-pop-head" style={t.cover_url ? { backgroundImage: `linear-gradient(180deg, rgba(242,106,18,.85), rgba(217,86,10,.95)), url("${t.cover_url}"), url("${localPicture(t.event_id, t.title)}")` } : undefined}>
          <span>🎉 Congratulations!</span><h2 id="tk-title">{t.title}</h2><span>{when(t.starts_at)}</span>
        </div>
        <p>{self ? 'Your ticket is paid.' : <><b>{t.paid_by_name}</b> paid for your ticket.</>} Thank you for joining — from <b>{t.organiser}</b>.</p>
        <div className="tk-facts row-facts"><div><dt>Receipt No.</dt><dd className="mono">{phoneShow(t.phone)}</dd></div><div><dt>Starts in</dt><dd><Countdown to={t.starts_at} compact /></dd></div></div>
        <Btn className="btn-lg" onClick={() => nav(`/tickets/${t.id}`)}>Open my ticket</Btn>
        <button className="link" onClick={() => { api(`/social/tickets/${t.id}`).catch(() => {}); setT(null); }}>Later</button>
      </div>
    </div>
  );
}