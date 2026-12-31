/**
 * v16 Travel: buses, VIP coaches, shuttles, 14-seater matatus, trains and ferries in one place.
 * Search → pick a departure → choose seats on the map (yellow = free) → pay the operator by M-Pesa → QR ticket.
 * Operators: fleet, trips, manifest and boarding scanner (/travel/manage).
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, kes } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Field, Page, QrImage, feedback, useAsync } from '../components/ui.jsx';
import { VehicleArt, SeatMap } from '../components/Vehicles.jsx';
import QrScanner from '../components/QrScanner.jsx';
import { placePhoto } from '../categories.js';
import { ReportButton } from '../components/Report.jsx';

/** A real photo of a town as a background, darkened so white words stay readable. */
const townBg = (town, w, h) => { const u = placePhoto(town, w, h); return u ? { backgroundImage: `linear-gradient(180deg, rgba(0,0,0,.05), rgba(0,0,0,.6)), url("${u}")`, backgroundSize: 'cover', backgroundPosition: 'center', color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,.5)' } : undefined; };

const KINDS = [['all', 'All', 'route'], ['bus', 'Bus & coach', 'bus'], ['shuttle', 'Shuttle', 'van'], ['matatu', 'Matatu 14', 'van'], ['train', 'SGR & Trains', 'train'], ['flight', 'Flights', 'plane'], ['ferry', 'Ferry', 'ship']];
const TIMES = [['any', 'Any time'], ['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['night', 'Night']];
const hm = (d) => new Date(d).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false });
const day = (d) => new Date(d).toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' });
const dur = (a, b) => { if (!a || !b) return ''; const m = Math.round((new Date(b) - new Date(a)) / 60000); return m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m} min`; };
const iso = (off) => { const d = new Date(); d.setDate(d.getDate() + off); return d.toISOString().slice(0, 10); };
const KIND_ICON = { bus: 'bus', shuttle: 'van', matatu: 'van', train: 'train', ferry: 'ship', flight: 'plane' };

export function TravelHome() {
  const [sp, setSp] = useSearchParams();
  const [f, setF] = useState({ from: sp.get('from') || 'Nairobi', to: sp.get('to') || 'Mombasa', date: sp.get('date') || iso(0), kind: sp.get('kind') || 'all', time: 'any', sort: 'time' });
  const towns = useAsync(() => api('/travel/towns'), []);
  const q = `from=${encodeURIComponent(f.from)}&to=${encodeURIComponent(f.to)}&date=${f.date}&kind=${f.kind}&time=${f.time}&sort=${f.sort}`;
  const d = useAsync(() => api(`/travel/search?${q}`), [q]);
  useEffect(() => { setSp({ from: f.from, to: f.to, date: f.date, kind: f.kind }, { replace: true }); }, [f.from, f.to, f.date, f.kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (v) => setF({ ...f, [k]: v });
  const items = d.data?.items || [];
  return (
    <Page title="GetGo" subtitle="Travel, rides and parcels in one place" back="/" action={<Link to="/getgo/trips" className="icon-btn" aria-label="My trips"><Icon name="ticket" size={20} /></Link>}>
      <section className="travel-service-grid" aria-label="Travel services">
        <button type="button" className={`travel-service-card travel-service-bus ${['all', 'bus', 'shuttle', 'matatu'].includes(f.kind) ? 'on' : ''}`} onClick={() => setF({ ...f, kind: 'all' })}><span className="travel-service-art"><Icon name="bus" size={30} /></span><b>Buses & Matatus</b><small>Coaches, shuttles and seat booking</small></button>
        <button type="button" className={`travel-service-card travel-service-sgr ${f.kind === 'train' ? 'on' : ''}`} onClick={() => setF({ ...f, kind: 'train' })}><span className="travel-service-art"><Icon name="train" size={30} /></span><b>SGR & Trains</b><small>Rail journeys and departures</small></button>
        <button type="button" className={`travel-service-card travel-service-flight ${f.kind === 'flight' ? 'on' : ''}`} onClick={() => setF({ ...f, kind: 'flight' })}><span className="travel-service-art"><Icon name="plane" size={30} /></span><b>Flights</b><small>Domestic flights, pick your seat</small></button>
        <Link to="/getgo/rides" className="travel-service-card travel-service-cab"><span className="travel-service-art"><Icon name="car" size={30} /></span><b>GetGo Cabs, Boda & Rides</b><small>City trips, airport transfers and local pickups</small></Link>
        <Link to="/getgo/stays" className="travel-service-card travel-service-stay"><span className="travel-service-art"><Icon name="house" size={30} /></span><b>Stays & hotels</b><small>Book a room and chat with the hotel</small></Link>
        <Link to="/getgo/stays?type=car" className="travel-service-card travel-service-car"><span className="travel-service-art"><Icon name="car" size={30} /></span><b>Car hire</b><small>Self-drive or with a driver</small></Link>
        <Link to="/getgo/parcel" className="travel-service-card travel-service-errand"><span className="travel-service-art"><Icon name="package" size={30} /></span><b>GetGo Parcel & Errands</b><small>Courier or a trusted person</small></Link>
      </section>
      <section className="trv-search">
        <div className="trv-route">
          <label><span>From</span><input list="tv-towns" value={f.from} onChange={(e) => set('from')(e.target.value)} /></label>
          <button type="button" className="trv-swap" aria-label="Swap" onClick={() => setF({ ...f, from: f.to, to: f.from })}><Icon name="swap" size={18} /></button>
          <label><span>To</span><input list="tv-towns" value={f.to} onChange={(e) => set('to')(e.target.value)} /></label>
          <datalist id="tv-towns">{(towns.data?.items || []).map((t) => <option key={t} value={t} />)}</datalist>
        </div>
        <div className="trv-dates">{[0, 1, 2, 3].map((o) => { const v = iso(o); return <button key={v} type="button" className={f.date === v ? 'on' : ''} onClick={() => set('date')(v)}><b>{o === 0 ? 'Today' : o === 1 ? 'Tomorrow' : new Date(v).toLocaleDateString('en-KE', { weekday: 'short' })}</b><span>{new Date(v).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}</span></button>; })}
          <label className="trv-date-pick"><Icon name="calendar" size={16} /><input type="date" value={f.date} min={iso(0)} onChange={(e) => set('date')(e.target.value)} aria-label="Pick a date" /></label></div>
      </section>
      <div className="trv-kinds">{KINDS.map(([k, l, ic]) => <button key={k} type="button" className={f.kind === k ? 'on' : ''} onClick={() => set('kind')(k)}><Icon name={ic} size={20} /><span>{l}</span></button>)}</div>
      <div className="chips scroll">{TIMES.map(([k, l]) => <button key={k} type="button" className={`chip ${f.time === k ? 'on' : ''}`} onClick={() => set('time')(k)}>{l}</button>)}
        <select className="chip-select" value={f.sort} onChange={(e) => set('sort')(e.target.value)} aria-label="Sort"><option value="time">Earliest</option><option value="price">Cheapest</option><option value="seats">Most seats</option><option value="rating">Top rated</option></select></div>
      {d.error && <Alert>{d.error}</Alert>}
      <div className="trv-count small muted">{d.data ? `${items.length} departures · ${f.from} → ${f.to} · ${day(f.date)}` : 'Searching…'}</div>
      <div className="trv-list">{items.map((t) => <TripCard key={t.id} t={t} />)}</div>
      {d.data && !items.length && <div className="empty-card"><Icon name="bus" size={30} /><b>No departures for this search</b><span className="small">{f.date === iso(0) ? 'Today’s buses on this route have left.' : 'Try another day or vehicle type.'}</span>
        <button type="button" className="btn btn-primary" onClick={() => { const n = new Date(f.date); n.setDate(n.getDate() + 1); setF({ ...f, date: n.toISOString().slice(0, 10), time: 'any', kind: f.kind }); }}>See the next day</button></div>}
      {towns.data?.popular?.length > 0 && <section className="inst-sec"><h3><Icon name="route" size={18} /> Popular routes</h3>
        <div className="trv-pop">{towns.data.popular.map((p) => <button key={p.from + p.to} type="button" style={townBg(p.to, 480, 260) && { ...townBg(p.to, 480, 260), minHeight: 92, justifyContent: 'flex-end' }} onClick={() => setF({ ...f, from: p.from, to: p.to, kind: 'all' })}><b>{p.from} → {p.to}</b><span>from {kes(p.from_price)} · {p.trips} trips</span></button>)}</div></section>}
    </Page>
  );
}

function TripCard({ t }) {
  const v = t.vehicle || {};
  const pct = t.capacity ? Math.round((t.taken / t.capacity) * 100) : 0;
  return (
    <Link to={`/getgo/trip/${t.id}`} className="trv-card" style={{ '--c': t.operator.color || '#0E7490' }}>
      {placePhoto(t.to) && <div aria-hidden="true" style={{ ...townBg(t.to, 720, 220), height: 84, borderRadius: 12, margin: '0 0 10px', display: 'flex', alignItems: 'flex-end', padding: '8px 12px', fontWeight: 700 }}>{t.to}</div>}
      <div className="trv-card-top">
        <span className="trv-op"><i>{t.operator.short || t.operator.name.slice(0, 2)}</i><b>{t.operator.name}</b>{t.operator.verified && <Icon name="check" size={13} />}</span>
        <span className="trv-rate">★ {t.operator.rating.toFixed(1)}</span>
      </div>
      <div className="trv-times">
        <div><b>{hm(t.departsAt)}</b><span>{t.from}</span></div>
        <div className="trv-line"><span>{dur(t.departsAt, t.arrivesAt)}</span><i /><Icon name={KIND_ICON[t.operator.kind] || 'bus'} size={16} /></div>
        <div className="r"><b>{t.arrivesAt ? hm(t.arrivesAt) : '—'}</b><span>{t.to}</span></div>
      </div>
      <div className="trv-veh"><VehicleArt layout={v.layout} color={t.operator.color} name={v.model} /><div className="grow"><b>{v.model}</b><span className="small muted">{v.layoutName}{v.plate ? ` · ${v.plate}` : ''}</span>
        <span className="trv-amen">{(v.amenities || []).slice(0, 4).map((a) => <i key={a}>{a}</i>)}</span></div></div>
      <div className="trv-card-bot">
        <div className="trv-seats"><span className="trv-bar"><i style={{ width: `${pct}%` }} /></span>
          <span className={t.seatsLeft <= 5 ? 'hot' : ''}>{t.leavesWhenFull ? `${t.taken}/${t.capacity} on board · leaves when full` : `${t.seatsLeft} seats left`}</span></div>
        <div className="trv-price"><span>from</span><b>{kes(t.price)}</b>{t.vipPrice && <small>VIP {kes(t.vipPrice)}</small>}</div>
      </div>
    </Link>
  );
}

export function TripPage() {
  const { id } = useParams(); const nav = useNavigate();
  const d = useAsync(() => api(`/travel/trips/${id}`), [id]);
  const [picked, setPicked] = useState([]); const [names, setNames] = useState({}); const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const t = d.data?.trip; const layout = d.data?.layout;
  const vipOf = useMemo(() => Object.fromEntries((layout?.rows || []).flat().filter((c) => c && c.s).map((c) => [c.s, !!c.vip])), [layout]);
  if (!t) return <Page title="Trip" back="/getgo">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  const ferry = !layout?.rows?.length;
  const seats = ferry ? Array.from({ length: count }, (_, i) => String(i + 1)) : picked;
  const total = seats.reduce((n, s) => n + (vipOf[s] && t.vipPrice ? t.vipPrice : t.price), 0);
  const book = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api(`/travel/trips/${t.id}/book`, { method: 'POST', body: { seats, passengers: seats.map((s) => ({ name: names[s] || 'Passenger' })) } });
      feedback(true); nav(`/getgo/ticket/${r.booking.code}${r.paymentId ? `?pay=${r.paymentId}` : ''}`);
    } catch (e) { setErr(e.message); feedback(false); if (e.code === 'SEAT_TAKEN') { setPicked([]); d.reload(); } } finally { setBusy(false); }
  };
  const v = t.vehicle || {};
  return (
    <Page title={`${t.from} → ${t.to}`} subtitle={`${day(t.departsAt)} · ${hm(t.departsAt)}`} back="/getgo">
      <section className="trv-hero" style={{ '--c': t.operator.color || '#0E7490' }}>
        <VehicleArt layout={v.layout} color={t.operator.color} name={v.model} className="big" />
        <div className="trv-hero-txt"><Link to={`/getgo/op/${t.operator.id}`} className="trv-op light"><i>{t.operator.short}</i><b>{t.operator.name}</b><Icon name="chevron" size={14} /></Link>
          <span className="small">{v.model} · {v.layoutName}{v.plate ? ` · ${v.plate}` : ''}</span>
          <div className="trv-times light"><div><b>{hm(t.departsAt)}</b><span>{t.from}</span></div><div className="trv-line"><span>{dur(t.departsAt, t.arrivesAt)}</span><i /></div><div className="r"><b>{t.arrivesAt ? hm(t.arrivesAt) : '—'}</b><span>{t.to}</span></div></div></div>
      </section>
      {t.leavesWhenFull && <Alert kind="info">This matatu leaves when full — {t.taken} of {t.capacity} seats taken now.</Alert>}
      <div className="vseat-legend"><span><i className="free" /> Free</span><span><i className="picked" /> Yours</span><span><i className="taken" /> Taken</span>{t.vipPrice && <span><i className="vipk" /> VIP {kes(t.vipPrice)}</span>}</div>
      {ferry ? <div className="row gap center"><span>Tickets</span><div className="qty"><button type="button" onClick={() => setCount(Math.max(1, count - 1))}>−</button><span>{count}</span><button type="button" onClick={() => setCount(Math.min(10, count + 1))}>+</button></div></div>
        : <SeatMap layout={layout} taken={d.data.taken} picked={picked} onPick={setPicked} />}
      {seats.length > 0 && !ferry && <section className="inst-sec"><h3><Icon name="users" size={18} /> Who is travelling?</h3>
        {seats.map((s) => <div key={s} className="row gap"><span className="vseat-tag">{s}{vipOf[s] ? ' VIP' : ''}</span><input className="grow" placeholder="Passenger name" value={names[s] || ''} onChange={(e) => setNames({ ...names, [s]: e.target.value })} /></div>)}</section>}
      <Alert>{err}</Alert>
      <div className="pay-bar sticky"><div><span className="small muted">{seats.length ? `${seats.length} seat${seats.length > 1 ? 's' : ''}: ${ferry ? 'open seating' : seats.join(', ')}` : 'Tap the yellow seats'}</span><b>{kes(total)}</b></div>
        <Btn className="btn-lg" loading={busy} disabled={!seats.length} onClick={book}>Pay & book</Btn></div>
      <p className="small muted center">You pay {t.operator.name} directly by M-Pesa or Jamii Pay. Seats are held for {d.data.holdMinutes} minutes while you pay.</p>
      <ReportButton type="trip" id={id} name={`${t.operator.name}, ${t.from} to ${t.to}`} label="Report this trip" />
    </Page>
  );
}

export function OperatorPage() {
  const { id } = useParams();
  const d = useAsync(() => api(`/travel/operators/${id}`), [id]);
  const o = d.data?.operator;
  if (!o) return <Page title="Company" back="/getgo">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /></div>}</Page>;
  return (
    <Page title={o.name} subtitle={`★ ${o.rating.toFixed(1)} · ${o.tripsDone.toLocaleString()} trips`} back="/getgo">
      <section className="op-hero" style={{ '--c': o.color || '#0E7490' }}>
        <span className="op-logo">{o.short}</span>
        <div><b>{o.name}</b><span>{o.about}</span>{o.verified && <span className="op-ver"><Icon name="check" size={12} /> Verified by Jamii</span>}</div>
      </section>
      <div className="row gap">{o.phone && <a className="btn btn-ghost grow" href={`tel:+${String(o.phone).replace(/^0/, '254')}`}><Icon name="call" size={16} /> Call</a>}<Link className="btn btn-primary grow" to="/getgo">Book a seat</Link></div>
      {o.offices?.length > 0 && <section className="inst-sec"><h3><Icon name="pin" size={18} /> Offices</h3>{o.offices.map((x) => <span key={x} className="small">{x}</span>)}</section>}
      <section className="inst-sec"><h3><Icon name="bus" size={18} /> Fleet</h3>
        <div className="fleet">{d.data.fleet.map((v) => <div key={v.id} className="fleet-card"><VehicleArt layout={v.layout} color={o.color} name={v.model} /><b>{v.model}</b><span className="small muted">{v.seats} seats · {v.plate}</span><span className="trv-amen">{(v.amenities || []).map((a) => <i key={a}>{a}</i>)}</span></div>)}</div></section>
      <section className="inst-sec"><h3><Icon name="route" size={18} /> Routes</h3>
        {d.data.routes.map((r) => <Link key={r.from + r.to} to={`/getgo?from=${encodeURIComponent(r.from)}&to=${encodeURIComponent(r.to)}`} className="list-row"><span><b>{r.from} → {r.to}</b> <span className="small muted">· {r.trips} trips</span></span><b>from {kes(r.price)}</b></Link>)}</section>
      <section className="inst-sec"><h3><Icon name="clock" size={18} /> Next departures</h3><div className="trv-list">{d.data.next.slice(0, 6).map((t) => <TripCard key={t.id} t={t} />)}</div></section>
      <ReportButton type="operator" id={id} name={o.name} label="Report this company" />
    </Page>
  );
}

export function MyTrips() {
  const d = useAsync(() => api('/travel/bookings'), []);
  const up = (d.data?.items || []).filter((b) => new Date(b.trip.departsAt) > Date.now() - 6 * 3600e3);
  const past = (d.data?.items || []).filter((b) => !up.includes(b));
  return (
    <Page title="My trips" back="/getgo">
      {d.error && <Alert>{d.error}</Alert>}
      {up.map((b) => <TicketCard key={b.id} b={b} />)}
      {d.data && !up.length && <div className="empty-card"><Icon name="ticket" size={28} /><b>No upcoming trips</b><Link className="btn btn-primary" to="/getgo">Find a seat</Link></div>}
      {past.length > 0 && <section className="inst-sec"><h3>Past trips</h3>{past.map((b) => <Link key={b.id} to={`/getgo/ticket/${b.code}`} className="list-row"><span className="small">{day(b.trip.departsAt)} · {b.trip.from} → {b.trip.to}</span><b>{kes(b.amount)}</b></Link>)}</section>}
    </Page>
  );
}
function TicketCard({ b, big }) {
  const t = b.trip;
  return (
    <Link to={`/getgo/ticket/${b.code}`} className={`trv-ticket ${big ? 'big' : ''}`} style={{ '--c': t.operator.color || '#0E7490' }}>
      <div className="tvt-top"><span className="trv-op light"><i>{t.operator.short}</i><b>{t.operator.name}</b></span><span className={`tvt-st ${b.status}`}>{b.status === 'paid' ? 'Paid' : b.status === 'boarded' ? 'Boarded' : b.status === 'pending' ? 'Waiting for payment' : b.status}</span></div>
      <div className="trv-times light"><div><b>{hm(t.departsAt)}</b><span>{t.from}</span></div><div className="trv-line"><span>{day(t.departsAt)}</span><i /></div><div className="r"><b>{t.arrivesAt ? hm(t.arrivesAt) : '—'}</b><span>{t.to}</span></div></div>
      <div className="tvt-bot"><div><span>Seats</span><b>{b.seats.join(', ')}</b></div><div><span>Vehicle</span><b>{t.vehicle?.plate || t.vehicle?.model}</b></div><div><span>Paid</span><b>{kes(b.amount)}</b></div></div>
      {big && b.status !== 'pending' && <div className="tvt-qr"><QrImage value={`JAMIITRAVEL:${b.code}`} size={200} /><b>{b.code}</b><span>Show this to the conductor</span></div>}
    </Link>
  );
}
export function TicketPage() {
  const { code } = useParams(); const [sp] = useSearchParams();
  const d = useAsync(() => api(`/travel/bookings/${code}`), [code]);
  useEffect(() => { if (d.data?.booking?.status !== 'pending') return undefined; const t = setInterval(d.reload, 2500); return () => clearInterval(t); }, [d.data, sp]); // eslint-disable-line react-hooks/exhaustive-deps
  const b = d.data?.booking;
  return (
    <Page title="Ticket" back="/getgo/trips">
      {d.error && <Alert>{d.error}</Alert>}
      {b?.status === 'pending' && <div className="pay-wait"><span className="spinner" /><b>Check your phone</b><span className="small">Enter your M-Pesa PIN to pay {kes(b.amount)}. Your seats are held.</span></div>}
      {b && <TicketCard b={b} big />}
    </Page>
  );
}

// ---------------------------------------------------------------- operator (transport business)
export function TravelManage() {
  const d = useAsync(() => api('/travel/op'), []);
  const [sheet, setSheet] = useState(null); const [scan, setScan] = useState(false); const [res, setRes] = useState(null);
  const [f, setF] = useState({ vehicleId: '', from: 'Nairobi', to: '', departsAt: '', price: '', repeatDays: 1, leavesWhenFull: false });
  const [v, setV] = useState({ model: 'Toyota Hiace', layout: 'hiace14', plate: '' });
  const [err, setErr] = useState('');
  const x = d.data;
  const board = async (code) => { setScan(false); try { const r = await api('/travel/op/board', { method: 'POST', body: { code } }); setRes({ ok: true, ...r }); feedback(true); } catch (e) { setRes({ ok: false, error: e.message }); feedback(false); } };
  return (
    <Page title="Trips & fleet" subtitle={x?.operator?.name} back="/merchant">
      {x && <section className="inst-money"><div className="im-card ok"><span>Tickets today</span><b>{x.sales.tickets}</b></div><div className="im-card"><span>Sales today</span><b>{kes(x.sales.today)}</b></div><div className="im-card"><span>Vehicles</span><b>{x.fleet.length}</b></div></section>}
      <button type="button" className="btn btn-primary btn-lg" onClick={() => { setRes(null); setScan(true); }}><Icon name="scan" size={20} /> Board passengers (scan ticket)</button>
      {scan && <div className="gate-scan"><QrScanner onScan={board} /></div>}
      {res && <div className={`gate-result ${res.ok ? 'in' : 'bad'}`}><Icon name={res.ok ? 'check' : 'close'} size={30} /><div className="grow"><b>{res.ok ? `Seat ${res.seats.join(', ')} — board` : res.error}</b>{res.ok && <span className="small">{res.route} · {(res.passengers || []).map((p) => p.name).join(', ')}</span>}</div></div>}
      <div className="row gap"><button type="button" className="btn btn-ghost grow" onClick={() => setSheet('vehicle')}><Icon name="plus" size={16} /> Vehicle</button><button type="button" className="btn btn-ghost grow" disabled={!x?.fleet.length} onClick={() => setSheet('trip')}><Icon name="plus" size={16} /> Trip</button></div>
      {x && <section className="inst-sec"><h3>Fleet</h3><div className="fleet">{x.fleet.map((fv) => <div key={fv.id} className="fleet-card"><VehicleArt layout={fv.layout} color={x.operator.color} /><b>{fv.model}</b><span className="small muted">{fv.seats} seats · {fv.plate}</span></div>)}</div></section>}
      {x && <div className="trv-list">{x.trips.map((t) => <TripCard key={t.id} t={t} />)}</div>}
      {sheet === 'vehicle' && <div className="pay-sheet-bg" onClick={() => setSheet(null)} role="presentation"><div className="pay-sheet" role="dialog" onClick={(e) => e.stopPropagation()}><b>Add a vehicle</b>
        <input placeholder="Model e.g. Toyota Hiace" value={v.model} onChange={(e) => setV({ ...v, model: e.target.value })} />
        <select value={v.layout} onChange={(e) => setV({ ...v, layout: e.target.value })}>{x.layouts.map((l) => <option key={l.key} value={l.key}>{l.name} — {l.seats} seats</option>)}</select>
        <VehicleArt layout={v.layout} color={x.operator.color} />
        <input placeholder="Number plate" value={v.plate} onChange={(e) => setV({ ...v, plate: e.target.value.toUpperCase() })} />
        <Alert>{err}</Alert><Btn onClick={async () => { try { await api('/travel/op/vehicles', { method: 'POST', body: v }); setSheet(null); d.reload(); } catch (e) { setErr(e.message); } }}>Save</Btn></div></div>}
      {sheet === 'trip' && <div className="pay-sheet-bg" onClick={() => setSheet(null)} role="presentation"><div className="pay-sheet" role="dialog" onClick={(e) => e.stopPropagation()}><b>Add trips</b>
        <select value={f.vehicleId} onChange={(e) => setF({ ...f, vehicleId: e.target.value })}><option value="">Vehicle</option>{x.fleet.map((fv) => <option key={fv.id} value={fv.id}>{fv.model} · {fv.plate}</option>)}</select>
        <div className="grid-2"><input placeholder="From" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /><input placeholder="To" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></div>
        <Field label="Departs"><input type="datetime-local" value={f.departsAt} onChange={(e) => setF({ ...f, departsAt: e.target.value })} /></Field>
        <div className="grid-2"><input type="number" placeholder="Fare (KES)" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /><input type="number" min={1} max={30} value={f.repeatDays} onChange={(e) => setF({ ...f, repeatDays: Number(e.target.value) })} aria-label="Repeat for days" /></div>
        <label className="perm"><input type="checkbox" checked={f.leavesWhenFull} onChange={(e) => setF({ ...f, leavesWhenFull: e.target.checked })} /><span>Leaves when full (matatu)</span></label>
        <Alert>{err}</Alert><Btn onClick={async () => { try { await api('/travel/op/trips', { method: 'POST', body: { ...f, price: Number(f.price), departsAt: new Date(f.departsAt).toISOString() } }); setSheet(null); d.reload(); } catch (e) { setErr(e.message); } }}>Save trips</Btn></div></div>}
    </Page>
  );
}
/**
 * GetGo Stays and Car hire (/getgo/stays, /getgo/stays?type=car): hotels, lodges, guest houses and car-hire businesses
 * on Jamii, nearest first. Book a date (the business's own booking page), chat with them in Ji Chat, or open their page.
 */
const STAY_KINDS = /hotel|lodge|guest ?house|airbnb|stay|resort|camp|hostel|motel|apartment|bnb/i, CAR_KINDS = /car ?hire|rental|self.?drive|chauffeur|transport hire|rent a car/i;
export function GetGoStays() {
  const [sp, setSp] = useSearchParams(), type = sp.get('type') === 'car' ? 'car' : 'stay', [q, setQ] = useState(''), [pos, setPos] = useState(null);
  useEffect(() => { navigator.geolocation?.getCurrentPosition((p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => { }, { timeout: 8000 }); }, []);
  const d = useAsync(() => api(`/v6/map${pos ? `?lat=${pos.lat}&lng=${pos.lng}` : ''}`), [pos?.lat]);
  const re = type === 'car' ? CAR_KINDS : STAY_KINDS;
  const items = (d.data?.items || []).filter((m) => (type === 'stay' ? m.kind === 'hotel' || re.test(`${m.category || ''} ${m.business_name}`) : re.test(`${m.kind} ${m.category || ''} ${m.business_name}`)) && (!q || `${m.business_name} ${m.location || ''}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <Page title={type === 'car' ? 'Car hire' : 'Stays & hotels'} subtitle="GetGo" back="/getgo">
      <div className="chips">{[['stay', 'Stays & hotels', 'house'], ['car', 'Car hire', 'car']].map(([k, l, ic]) => <button key={k} type="button" className={`chip ${type === k ? 'on' : ''}`} onClick={() => setSp(k === 'car' ? { type: 'car' } : {})}><Icon name={ic} size={16} /> {l}</button>)}</div>
      <input className="tc-search" placeholder={type === 'car' ? 'Town or company' : 'Town, area or hotel'} value={q} onChange={(e) => setQ(e.target.value)} />
      {d.error && <Alert>{d.error}</Alert>}
      {!d.data && !d.error && <div className="tc-skel-list"><div /><div /><div /></div>}
      {d.data && !items.length && <div className="empty-card"><Icon name={type === 'car' ? 'car' : 'house'} size={30} /><b>{type === 'car' ? 'No car-hire companies here yet' : 'No stays here yet'}</b><span className="small">Businesses join Jamii Business and appear here with their booking page.</span><Link to="/business/apply" className="btn btn-ghost">List my {type === 'car' ? 'cars' : 'rooms'}</Link></div>}
      <div className="stack">{items.map((m) => <section key={`${m.slug}${m.till_code}`} className="card stay-card">
        <div className="row-between"><div><b>{m.business_name} {m.verified && <Icon name="verified" size={14} />}</b><div className="small muted">{[m.category, m.location].filter(Boolean).join(' · ')}</div></div><Icon name={type === 'car' ? 'car' : 'house'} size={22} /></div>
        <div className="row gap">
          {m.till_code && <Link className="btn btn-primary btn-small grow" to={`/p/b/${m.till_code}`}><Icon name="calendar" size={15} /> {type === 'car' ? 'Book a car' : 'Book a room'}</Link>}
          {m.slug && <Link className="btn btn-ghost btn-small grow" to={`/chat/to-business?slug=${m.slug}`}><Icon name="message" size={15} /> Chat</Link>}
          {m.slug && <Link className="btn btn-ghost btn-small" to={`/b/${m.slug}`}>Page</Link>}
        </div>
      </section>)}</div>
    </Page>
  );
}