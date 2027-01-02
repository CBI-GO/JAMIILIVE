/**
 * v17 Cabs, boda & tuk rides. Book (fare held in Jamii escrow, or cash), watch the driver come on the map, give
 * your 4-digit code when you get in, rate after. Drivers use Travel → Drive.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { copyText, api, kes } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Page, feedback, useAsync } from '../components/ui.jsx';
import { PlacePicker, MiniMap } from '../components/PlacePicker.jsx';
import { ReportButton } from '../components/Report.jsx';
/** "3 min ago": shown instead of an ETA when the driver's location is old (Batch 9: never an invented ETA). */
const seenAgo = (at) => { const m = Math.max(0, Math.round((Date.now() - new Date(at).getTime()) / 60000)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };

const KIND_ICON = { boda: 'bike', tuk: 'car', cab: 'car', comfort: 'car', xl: 'van' };
export const RIDE_STATUS = { searching: 'Finding a driver', accepted: 'Driver on the way', arrived: 'Driver has arrived', on_trip: 'On the trip', completed: 'Arrived', cancelled: 'Cancelled', no_driver: 'No driver found' };
const hm = (d) => new Date(d).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function TravelRides() {
  const nav = useNavigate();
  const [from, setFrom] = useState(null); const [to, setTo] = useState(null);
  const [q, setQ] = useState(null); const [kind, setKind] = useState('boda'); const [pay, setPay] = useState('wallet');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const mine = useAsync(() => api('/rides'), []);
  const accts = useAsync(() => api('/rides/accounts').catch(() => ({ items: [] })), []);
  useEffect(() => {
    setQ(null); setErr('');
    if (!from || !to) return;
    api('/rides/quote', { method: 'POST', body: { from, to } }).then((r) => { setQ(r); if (!r.wallet) setPay('cash'); }).catch((e) => setErr(e.message));
  }, [from, to]);
  const open = (mine.data?.items || []).find((r) => ['searching', 'accepted', 'arrived', 'on_trip'].includes(r.status) && r.as === 'rider');
  const book = async () => {
    setBusy(true); setErr('');
    const body = pay.startsWith('co:') ? { from, to, kind, pay: 'wallet', payBy: pay.slice(3) } : { from, to, kind, pay };
    try { const r = await api('/rides', { method: 'POST', body }); feedback(true); nav(`/getgo/rides/${r.ride.id}`); } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(false); }
  };
  const opt = q?.options.find((o) => o.kind === kind);
  return (
    <Page title="GetGo Cabs" subtitle="Boda, tuk tuk and cabs" back="/getgo" action={<Link to="/getgo/drive" className="btn btn-small">Drive</Link>}>
      {open && <Link to={`/getgo/rides/${open.id}`} className="ride-open"><Icon name="car" size={20} /><span className="grow"><b>{RIDE_STATUS[open.status]}</b><small>{open.from.label} → {open.to.label}</small></span><Icon name="chevron" size={18} /></Link>}
      <section className="ride-book">
        <PlacePicker label="Pick-up" value={from} onPick={setFrom} gps dot="from" />
        <PlacePicker label="Drop-off" value={to} onPick={setTo} dot="to" />
      </section>
      {from && to && <MiniMap from={from} to={to} />}
      <Alert>{err}</Alert>
      {q && <>
        <p className="small muted">{q.km} km · about {q.minutes} min</p>
        <div className="ride-kinds" role="radiogroup" aria-label="Ride type">{q.options.map((o) => (
          <button key={o.kind} type="button" role="radio" aria-checked={kind === o.kind} className={`ride-kind ${kind === o.kind ? 'on' : ''}`} onClick={() => setKind(o.kind)}>
            <span className="rk-ico"><Icon name={KIND_ICON[o.kind]} size={24} /></span>
            <span className="grow"><b>{o.label}</b><small>{o.seats} seat{o.seats > 1 ? 's' : ''} · {o.etaMin ? `${o.etaMin} min away` : 'none nearby now'}</small></span>
            <b className="rk-fare">{kes(o.fare)}</b>
          </button>))}</div>
        <div className="seg">
          <button type="button" className={pay === 'wallet' ? 'on' : ''} disabled={!q.wallet} onClick={() => setPay('wallet')}>Pay in app</button>
          <button type="button" className={pay === 'cash' ? 'on' : ''} onClick={() => setPay('cash')}>Cash</button>
          {(accts.data?.items || []).map((a) => <button key={a.merchantId} type="button" className={pay === 'co:' + a.merchantId ? 'on' : ''} disabled={opt && a.left < opt.fare} onClick={() => setPay('co:' + a.merchantId)}>{a.name}</button>)}
        </div>
        <p className="small muted">{pay.startsWith('co:') ? (() => { const a = accts.data.items.find((x) => 'co:' + x.merchantId === pay); return `${a.name} pays from its own Jamii Wallet (held in escrow until you arrive). ${kes(a.left)} left this month.`; })() : pay === 'wallet' ? 'The fare is held in Jamii escrow and paid to the driver only when you arrive. Cancel before the trip = full refund.' : q.wallet ? 'Pay the driver cash at the end.' : 'Turn on your Jamii Wallet to pay in the app.'}</p>
        <Btn className="btn-lg" loading={busy} disabled={!opt || !!open} onClick={book}>Request {opt?.label} · {opt && kes(opt.fare)}</Btn>
        {opt && !opt.etaMin && <p className="small muted center">No {opt.label.toLowerCase()} is online near you right now. You can still request — we keep looking for 3 minutes.</p>}
      </>}
      {(mine.data?.items || []).length > 0 && <section className="inst-sec"><h3><Icon name="clock" size={18} /> Your trips</h3>
        {mine.data.items.slice(0, 8).map((r) => <Link key={r.id} to={`/getgo/rides/${r.id}`} className="list-row"><span className="small"><b>{r.from.label} → {r.to.label}</b><br /><span className="muted">{hm(r.createdAt)} · {RIDE_STATUS[r.status]}{r.as === 'driver' ? ' · you drove' : ''}</span></span><b>{kes(r.fare)}</b></Link>)}</section>}
    </Page>
  );
}

/** v18 Share my trip: a link family can open without the app; optionally WhatsApp it to trusted people. */
function ShareTrip({ ride }) {
  const [url, setUrl] = useState(ride.shareUrl || ''); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const go = async (sms) => {
    setBusy(true); setMsg('');
    try {
      const r = await api(`/rides/${ride.id}/share`, { method: 'POST', body: { sms } }); setUrl(r.url);
      if (sms) setMsg(r.sent ? `Sent to ${r.sent} trusted ${r.sent > 1 ? 'people' : 'person'}.` : 'Add trusted people in Parcels → Trusted people first.');
      else if (navigator.share) await navigator.share({ title: 'Follow my Jamii trip', text: `I'm on a Jamii ${ride.kindLabel} to ${ride.to.label}. Follow my trip:`, url: r.url }).catch(() => {});
      else { await copyText(r.url).catch(() => {}); setMsg('Link copied — paste it in a message.'); }
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  };
  return <section className="share-trip"><Icon name="navigation" size={18} /><div className="grow"><b>Share my trip</b><small>{url ? url.replace(/^https?:\/\//, '') : 'Family can follow your driver, plate and route — no app needed'}</small>{msg && <small className="ok-text">{msg}</small>}</div>
    <div className="share-btns"><button type="button" className="btn btn-small" disabled={busy} onClick={() => go(false)}>Share</button><button type="button" className="btn btn-small btn-ghost" disabled={busy} onClick={() => go(true)}>Tell family in Jamii</button></div></section>;
}

/** Public page: family follows the trip (no login). */
export function TripShared() {
  const { token } = useParams();
  const d = useAsync(() => api(`/trip/${token}`), [token]);
  const t = d.data;
  useEffect(() => { if (!t || !['searching', 'accepted', 'arrived', 'on_trip'].includes(t.status)) return undefined; const i = setInterval(d.reload, 5000); return () => clearInterval(i); }, [t?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t) return <Page title="Shared trip" nav={false} icons={false}>{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  return (
    <Page title={`${t.rider}'s trip`} subtitle={`Jamii · ${t.kind}`} nav={false} icons={false}>
      <MiniMap from={t.from} to={t.to} driver={t.driver?.lat ? t.driver : null} />
      <section className={`ride-status st-${t.status}`}><div><b>{RIDE_STATUS[t.status]}</b><small>{t.from.label} → {t.to.label} · {t.km} km</small></div></section>
      {t.sos && <Alert>{t.rider} pressed SOS on this trip. Call them now; Jamii support has been alerted.</Alert>}
      {t.driver && <section className="rider-card"><span className="rider-ico"><Icon name="car" size={22} /></span>
        <div className="grow"><b>{t.driver.name}</b><span className="small muted">{t.driver.rating ? `★ ${t.driver.rating.toFixed(1)}` : 'New driver'}</span><span className="plate">{t.driver.plate}</span><span className="small">{t.driver.colour ? t.driver.colour + ' ' : ''}{t.driver.vehicle}</span></div></section>}
      <p className="small muted center">This page updates by itself and stops 30 minutes after the trip ends. Ref {t.ref}</p>
    </Page>
  );
}

export function RideTrack() {
  const { id } = useParams();
  const d = useAsync(() => api(`/rides/${id}`), [id]);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [stars, setStars] = useState(0); const [why, setWhy] = useState(''); const [ask, setAsk] = useState(false);
  const r = d.data?.ride;
  const live = r && ['searching', 'accepted', 'arrived', 'on_trip'].includes(r.status);
  useEffect(() => { if (!live) return undefined; const t = setInterval(d.reload, 3000); return () => clearInterval(t); }, [live]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (k, path, body) => { setBusy(k); setErr(''); try { await api(`/rides/${id}/${path}`, { method: 'POST', body }); feedback(true); d.reload(); } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(''); } };
  if (!r) return <Page title="Ride" back="/getgo/rides">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  return (
    <Page title={RIDE_STATUS[r.status]} subtitle={`${r.kindLabel} · ${r.ref}`} back="/getgo/rides">
      <MiniMap from={r.from} to={r.to} driver={r.driver} />
      <section className={`ride-status st-${r.status}`}>
        {r.status === 'searching' && <><span className="spinner" /><div><b>Looking for the nearest driver…</b><small>We ask one driver at a time, nearest first.</small></div></>}
        {r.status === 'accepted' && <div><b>{r.driver?.etaMin ? `About ${r.driver.etaMin} min away` : 'On the way'}</b><small>Wait at {r.from.label}{!r.driver?.etaMin && r.driver?.locAt ? ` · driver's location last updated ${seenAgo(r.driver.locAt)}` : ''}</small></div>}
        {r.status === 'arrived' && <div><b>Your driver is here</b><small>Check the number plate before you get in</small></div>}
        {r.status === 'on_trip' && <div><b>On the way to {r.to.label}</b><small>{r.km} km</small></div>}
        {r.status === 'completed' && <div><b>You have arrived</b><small>{r.pay === 'wallet' ? `${kes(r.fare)} paid to the driver from escrow` : `Pay ${kes(r.fare)} cash`}</small></div>}
        {r.status === 'no_driver' && <div><b>No driver nearby right now</b><small>{r.held ? 'Your money is back in your wallet.' : ''}</small></div>}
      </section>
      {r.startCode && ['accepted', 'arrived'].includes(r.status) && <section className="deliv-code"><span className="small">Your ride code — say it when you get in</span><b>{r.startCode.split('').join(' ')}</b></section>}
      {r.driver && <section className="rider-card"><span className="rider-ico"><Icon name={KIND_ICON[r.kind]} size={22} /></span>
        <div className="grow"><b>{r.driver.name}</b><span className="small muted">{r.driver.rating ? `★ ${r.driver.rating.toFixed(1)}` : 'New driver'} · {r.driver.trips} trips</span><span className="plate">{r.driver.plate}</span><span className="small">{r.driver.colour ? r.driver.colour + ' ' : ''}{r.driver.vehicle}</span></div>
        {r.driver.phone && <a className="btn btn-small" href={`tel:+${r.driver.phone}`}><Icon name="call" size={14} /> Call</a>}</section>}
      <section className="inst-sec"><div className="list-row"><span className="small"><Icon name="mapPin" size={13} /> {r.from.label}</span></div><div className="list-row"><span className="small"><Icon name="flag" size={13} /> {r.to.label}</span></div>
        <div className="list-row"><span className="small">{r.paidBy ? `Paid by ${r.paidBy} (held in escrow)` : r.pay === 'wallet' ? 'Paid in app (held in escrow)' : 'Cash'}</span><b>{kes(r.fare)}</b></div></section>
      <Alert>{err}</Alert>
      {live && r.as === 'rider' && <div className="stack">
        {['searching', 'accepted', 'arrived'].includes(r.status) && (!ask ? <button type="button" className="btn btn-ghost" onClick={() => setAsk(true)}>Cancel ride</button>
          : <div className="stack"><input placeholder="Why? (optional)" value={why} onChange={(e) => setWhy(e.target.value)} /><Btn variant="danger" loading={busy === 'x'} onClick={() => act('x', 'cancel', { reason: why })}>Cancel{r.held ? ' and refund' : ''}</Btn></div>)}
        <ShareTrip ride={r} />
        <button type="button" className="btn sos-btn" disabled={busy === 's' || r.sos} onClick={() => act('s', 'sos', {})}><Icon name="alert" size={18} /> {r.sos ? 'SOS sent' : 'SOS — I need help'}</button>
      </div>}
      {r.status === 'completed' && r.as === 'rider' && !r.rated && <section className="inst-sec stack"><h3>Rate your driver</h3>
        <div className="stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={n <= stars ? 'on' : ''} onClick={() => setStars(n)} aria-label={`${n} stars`}>★</button>)}</div>
        <input placeholder="Comment (optional)" value={why} onChange={(e) => setWhy(e.target.value)} />
        <Btn disabled={!stars} loading={busy === 'r'} onClick={() => act('r', 'rate', { stars, comment: why || undefined })}>Send rating</Btn></section>}
      {['completed', 'cancelled', 'no_driver'].includes(r.status) && <Link className="btn btn-primary" to="/getgo/rides">Book another ride</Link>}
      {r.driver && r.as === 'rider' && <ReportButton type="ride" id={id} name={`${r.driver.name}, ${r.driver.plate}`} label="Report the driver" />}
    </Page>
  );
}