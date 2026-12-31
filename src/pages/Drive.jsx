/**
 * v17 Driver & courier mode (Travel → Drive): register your boda / tuk / cab, go online (your phone shares its
 * location while online), take ride and parcel offers, start trips with the passenger's code, get paid straight
 * into your own Jamii Wallet.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, kes } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Page, feedback, useAsync } from '../components/ui.jsx';
import { MiniMap, PlacePicker } from '../components/PlacePicker.jsx';
import { myLocation } from '../components/places.js';
import { RIDE_STATUS } from './TravelRides.jsx';

function Countdown({ until }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, []);
  const s = Math.max(0, Math.round((new Date(until) - Date.now()) / 1000));
  return <span className="offer-count">{s}s</span>;
}

export default function Drive() {
  const d = useAsync(() => api('/rides/driver/me'), []);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [code, setCode] = useState(''); const [spot, setSpot] = useState(null);
  const x = d.data; const drv = x?.driver;
  const gpsOk = useRef(true);
  // poll for offers; while online, share location every 15 s
  useEffect(() => { if (!drv) return undefined; const t = setInterval(d.reload, drv.online ? 3000 : 15000); return () => clearInterval(t); }, [drv?.online, !!drv]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!drv?.online) return undefined;
    const send = async () => { const p = await myLocation(); gpsOk.current = !!p; if (p) api('/rides/driver/location', { method: 'POST', body: { lat: p.lat, lng: p.lng } }).catch(() => {}); };
    send(); const t = setInterval(send, 15000); return () => clearInterval(t);
  }, [drv?.online]);
  const run = async (k, fn) => { setBusy(k); setErr(''); try { await fn(); feedback(true); setCode(''); d.reload(); } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(''); } };
  const goOnline = (on) => run('on', async () => {
    let p = on ? (spot || await myLocation()) : null;
    if (on && !p) throw new Error('Turn on location, or pick where you are below.');
    await api('/rides/driver/online', { method: 'POST', body: { on, lat: p?.lat, lng: p?.lng } });
  });
  if (!x) return <Page title="Drive" back="/getgo/rides">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /></div>}</Page>;
  if (!drv) return <DriverSignup wallet={x.wallet} onDone={d.reload} />;
  const ride = x.current; const offer = x.offer; const job = x.job;
  return (
    <Page title="Drive" subtitle={`${drv.vehicle} · ${drv.plate}`} back="/getgo/rides">
      {drv.status === 'pending' && <Alert kind="info">Your licence and ID are being checked. You get a notice here when you can go online.</Alert>}
      {drv.status === 'suspended' && <Alert>Your driver account is suspended. Contact Jamii support.</Alert>}
      <section className={`drive-switch ${drv.online ? 'on' : ''}`}>
        <div className="grow"><b>{drv.online ? 'You are online' : 'You are offline'}</b><small>{drv.online ? 'You get ride and parcel offers near you' : 'Go online to get trips'}</small></div>
        <Btn variant={drv.online ? 'ghost' : 'primary'} loading={busy === 'on'} disabled={drv.status !== 'active' || !!ride} onClick={() => goOnline(!drv.online)}>{drv.online ? 'Go offline' : 'Go online'}</Btn>
      </section>
      {!drv.online && drv.status === 'active' && <PlacePicker label="I am at (if location is off)" value={spot} onPick={setSpot} gps dot="from" />}
      <section className="inst-money"><div className="im-card ok"><span>Trips today</span><b>{x.today.n}</b></div><div className="im-card"><span>Earned today</span><b>{kes(x.today.kes)}</b></div><div className="im-card"><span>Rating</span><b>★ {Number(drv.rating).toFixed(1)}</b></div></section>
      <Alert>{err}</Alert>
      {offer && <section className="offer-card">
        <div className="row-between"><b>New {offer.kindLabel} request</b><Countdown until={offer.offerExpiresAt} /></div>
        <MiniMap from={offer.from} to={offer.to} />
        <span className="small"><Icon name="mapPin" size={13} /> {offer.from.label}</span><span className="small"><Icon name="flag" size={13} /> {offer.to.label} · {offer.km} km</span>
        <b className="offer-fare">{kes(offer.fare)} <small>{offer.pay === 'wallet' ? 'paid to your wallet' : 'cash'}</small></b>
        <div className="row gap"><Btn className="grow" loading={busy === 'a'} onClick={() => run('a', () => api(`/rides/${offer.id}/accept`, { method: 'POST' }))}>Accept</Btn><button type="button" className="btn btn-ghost" onClick={() => run('d', () => api(`/rides/${offer.id}/decline`, { method: 'POST' }))}>Decline</button></div>
      </section>}
      {ride && <section className="inst-sec stack">
        <div className="row-between"><h3>{RIDE_STATUS[ride.status]}</h3><b>{kes(ride.fare)}</b></div>
        <MiniMap from={ride.from} to={ride.to} driver={{ lat: ride.driver?.lat, lng: ride.driver?.lng }} />
        <div className="list-row"><span className="small"><b>{ride.rider?.name}</b> · {ride.from.label} → {ride.to.label}</span>{ride.rider?.phone && <a className="btn btn-small" href={`tel:+${ride.rider.phone}`}><Icon name="call" size={14} /> Call</a>}</div>
        {ride.status === 'accepted' && <Btn loading={busy === 'ar'} onClick={() => run('ar', () => api(`/rides/${ride.id}/arrived`, { method: 'POST' }))}>I have arrived</Btn>}
        {['accepted', 'arrived'].includes(ride.status) && <><input className="code-input" inputMode="numeric" maxLength={4} placeholder="••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Passenger's code" />
          <Btn disabled={code.length !== 4} loading={busy === 'st'} onClick={() => run('st', () => api(`/rides/${ride.id}/start`, { method: 'POST', body: { code } }))}>Start trip with passenger's code</Btn>
          <button type="button" className="link small danger" onClick={() => run('c', () => api(`/rides/${ride.id}/cancel`, { method: 'POST', body: {} }))}>I can't make it (pass to another driver)</button></>}
        {ride.status === 'on_trip' && <Btn className="btn-lg" loading={busy === 'cp'} onClick={() => run('cp', () => api(`/rides/${ride.id}/complete`, { method: 'POST' }))}>End trip · {ride.pay === 'wallet' ? 'get paid' : `collect ${kes(ride.fare)} cash`}</Btn>}
      </section>}
      {job && <JobCard job={job} busy={busy} run={run} code={code} setCode={setCode} />}
      {!offer && !ride && !job && drv.online && <div className="empty-card"><span className="spinner" /><b>Waiting for trips…</b><span className="small">Keep this screen open. Offers last 20 seconds.</span></div>}
      <Link className="list-row" to="/getgo/drive/history"><span><Icon name="clock" size={16} /> Trips & earnings</span><Icon name="chevron" size={16} /></Link>
      <Link className="list-row" to="/cover"><span><Icon name="shield" size={16} /> Insurance & pension from KES 20 a day</span><Icon name="chevron" size={16} /></Link>
      <Link className="list-row" to="/credit"><span><Icon name="trend" size={16} /> My credit score (bike & stock loans)</span><Icon name="chevron" size={16} /></Link>
      <InviteDrivers />
    </Page>
  );
}

function JobCard({ job, busy, run, code, setCode }) {
  return (
    <section className="inst-sec stack">
      <div className="row-between"><h3>{job.kind === 'errand' ? 'Errand' : 'Parcel'} · {job.ref}</h3><b>{kes(job.fee)}</b></div>
      {job.status === 'searching' && job.offerExpiresAt && <Countdown until={job.offerExpiresAt} />}
      <span className="small">{job.details}{job.size ? ` · ${job.size}` : ''}</span>
      <span className="small"><Icon name="mapPin" size={13} /> {job.from.label}</span><span className="small"><Icon name="flag" size={13} /> {job.to.label}{job.recipient?.name ? ` · for ${job.recipient.name}` : ''}</span>
      {job.budget > 0 && <span className="small">Shopping budget {kes(job.budget)} {job.budgetReleased ? '(sent to your wallet)' : '(paid to you on delivery, or earlier by the sender)'}</span>}
      {job.status === 'searching' && <div className="row gap"><Btn className="grow" loading={busy === 'ja'} onClick={() => run('ja', () => api(`/parcels/${job.id}/accept`, { method: 'POST' }))}>Accept</Btn><button type="button" className="btn btn-ghost" onClick={() => run('jd', () => api(`/parcels/${job.id}/decline`, { method: 'POST' }))}>Decline</button></div>}
      {['accepted', 'picked'].includes(job.status) && <>
        <input className="code-input" inputMode="numeric" maxLength={4} placeholder="••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Code" />
        {job.status === 'accepted' ? <Btn disabled={code.length !== 4} loading={busy === 'jp'} onClick={() => run('jp', () => api(`/parcels/${job.id}/pickup`, { method: 'POST', body: { code } }))}>Picked up (sender's code)</Btn>
          : <Btn disabled={code.length !== 4} loading={busy === 'jv'} onClick={() => run('jv', () => api(`/parcels/${job.id}/deliver`, { method: 'POST', body: { code } }))}>Delivered ({job.kind === 'parcel' ? "receiver's" : "sender's"} code) · get paid</Btn>}
      </>}
    </section>
  );
}

/** v18 driver referrals: invite riders and drivers; a driver you invite earns you a reward after their 10th trip (paid by Jamii). */
function InviteDrivers() {
  const d = useAsync(() => api('/client/referral'), []);
  const [msg, setMsg] = useState('');
  const r = d.data; if (!r) return null;
  const share = async () => {
    const text = `Drive with Jamii and get paid straight to your Jamii Wallet. Use my invite code ${r.code} when you register: ${r.link}`;
    if (navigator.share) await navigator.share({ title: 'Drive with Jamii', text }).catch(() => {});
    else { await navigator.clipboard?.writeText(text).catch(() => {}); setMsg('Copied — send it on WhatsApp.'); }
  };
  return <section className="invite-card"><div className="grow"><b>Invite drivers, earn KES 300</b><small>Paid when they finish 10 trips. Riders you invite earn you KES {r.reward} after their first trip or payment.</small>
    <span className="invite-code">{r.code}</span><small className="muted">{r.invited} invited · {r.joined} qualified · KES {Number(r.due) + Number(r.paid)} earned</small>{msg && <small className="ok-text">{msg}</small>}</div>
    <Btn className="btn-small" onClick={share}>Share</Btn></section>;
}

function DriverSignup({ wallet, onDone }) {
  const [f, setF] = useState({ kind: 'boda', vehicle: '', plate: '', colour: '', licenceNo: '', idNumber: '', doesParcels: true, inviteCode: new URLSearchParams(location.search).get('ref') || '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async () => { setBusy(true); setErr(''); try { await api('/rides/driver/register', { method: 'POST', body: { ...f, inviteCode: f.inviteCode || undefined } }); feedback(true); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Page title="Drive with Jamii" subtitle="Boda, tuk tuk or cab" back="/getgo/rides">
      <section className="ride-hero"><div className="ride-hero-art"><Icon name="steeringWheel" size={34} /></div><div><b>No commission on your trips</b><p>Passengers pay into Jamii escrow; the fare goes straight to your own wallet when the trip ends.</p></div></section>
      {!wallet && <Alert>Open your free Jamii Wallet first (Wallet → Turn on). You are paid straight into it.</Alert>}
      <section className="inst-sec stack">
        <div className="seg">{[['boda', 'Boda'], ['tuk', 'Tuk tuk'], ['cab', 'Cab']].map(([k, l]) => <button key={k} type="button" className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}>{l}</button>)}</div>
        <input placeholder={f.kind === 'boda' ? 'Motorbike e.g. TVS Star' : f.kind === 'tuk' ? 'e.g. Bajaj RE' : 'Car e.g. Toyota Axio'} value={f.vehicle} onChange={set('vehicle')} />
        <div className="grid-2"><input placeholder="Number plate" value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} /><input placeholder="Colour" value={f.colour} onChange={set('colour')} /></div>
        <div className="grid-2"><input placeholder="Driving licence no." value={f.licenceNo} onChange={set('licenceNo')} /><input placeholder="National ID no." inputMode="numeric" value={f.idNumber} onChange={set('idNumber')} /></div>
        <input placeholder="Invite code (optional)" value={f.inviteCode} onChange={(e) => setF({ ...f, inviteCode: e.target.value.toUpperCase() })} maxLength={12} />
        <label className="perm"><input type="checkbox" checked={f.doesParcels} onChange={(e) => setF({ ...f, doesParcels: e.target.checked })} /><span>Also take parcel and errand jobs</span></label>
        <Alert>{err}</Alert>
        <Btn className="btn-lg" loading={busy} disabled={!wallet || f.vehicle.length < 2 || f.plate.length < 5 || f.licenceNo.length < 4 || f.idNumber.length < 6} onClick={send}>Register</Btn>
        <span className="small muted">Jamii checks your licence and ID before your first trip.</span>
      </section>
    </Page>
  );
}

export function DriveHistory() {
  const d = useAsync(() => api('/rides/driver/history'), []);
  return (
    <Page title="Trips & earnings" back="/getgo/drive">
      {d.data && <section className="inst-money"><div className="im-card ok"><span>Trips (7 days)</span><b>{d.data.week.trips}</b></div><div className="im-card"><span>To your wallet</span><b>{kes(d.data.week.wallet)}</b></div><div className="im-card"><span>Cash</span><b>{kes(d.data.week.cash)}</b></div></section>}
      {(d.data?.items || []).map((r) => <Link key={r.id} to={`/getgo/rides/${r.id}`} className="list-row"><span className="small"><b>{r.from.label} → {r.to.label}</b><br /><span className="muted">{new Date(r.createdAt).toLocaleString('en-KE')} · {RIDE_STATUS[r.status]}</span></span><b>{kes(r.fare)}</b></Link>)}
      {d.data && !d.data.items.length && <div className="empty-card"><b>No trips yet</b></div>}
    </Page>
  );
}

/** Admin: check and approve drivers / couriers before their first trip. */
export function AdminDrivers() {
  const d = useAsync(() => api('/admin/rides/drivers'), []);
  const [err, setErr] = useState('');
  const set = async (id, status) => { setErr(''); try { await api(`/admin/rides/drivers/${id}`, { method: 'POST', body: { status } }); feedback(true); d.reload(); } catch (e) { setErr(e.message); } };
  return (
    <Page title="Drivers & couriers" subtitle="Check licence and ID, then approve" back="/admin">
      <Alert>{err}</Alert>
      {(d.data?.items || []).map((x) => <section key={x.user_id} className="inst-sec stack">
        <div className="row-between"><b>{x.name}</b><span className={`pill ${x.status === 'active' ? 'ok' : x.status === 'pending' ? 'warn' : 'bad'}`}>{x.status}</span></div>
        <span className="small">{x.kind} · {x.vehicle} · <b>{x.plate}</b>{x.colour ? ` · ${x.colour}` : ''}</span>
        <span className="small muted">Phone {x.phone} · licence {x.licence_no} · ID {x.id_number} · {x.trips} trips · ★ {Number(x.rating).toFixed(1)}{x.online ? ' · online' : ''}</span>
        <div className="row gap">{x.status !== 'active' && <button type="button" className="btn btn-small" onClick={() => set(x.user_id, 'active')}>Approve</button>}{x.status !== 'suspended' && <button type="button" className="btn btn-small btn-ghost" onClick={() => set(x.user_id, 'suspended')}>Suspend</button>}</div>
      </section>)}
      {d.data && !d.data.items.length && <div className="empty-card"><b>No drivers yet</b></div>}
    </Page>
  );
}