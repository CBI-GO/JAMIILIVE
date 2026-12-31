import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { LangToggle } from '../../i18n.jsx';
import PayStatus from '../../components/PayStatus.jsx';
import { Alert, Btn, Field, Onward, QrImage } from '../../components/ui.jsx';

export const money = (n, c = 'KES') => `${c} ${Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`;
export const savedPhone = () => { try { return localStorage.getItem('tt_pay_phone') || ''; } catch { return ''; } };
export const savePhone = (p) => { try { localStorage.setItem('tt_pay_phone', p); } catch { /* ignore */ } };

/** The top of every page that opens from a link or a QR: back (when there is somewhere to go back to), and the logo leads home. */
export function PubHead() {
  const nav = useNavigate(), back = Number(window.history.state?.idx ?? 0) > 0;
  return <header className="pay-head">{back && <button type="button" className="pub-back" onClick={() => nav(-1)} aria-label="Back"><Icon name="back" size={22} /></button>}<Link to="/" className="logo-word" aria-label="Jamii home">jamii</Link><LangToggle /></header>;
}
export function Shell({ title, children }) {
  return (
    <div className="pay-page">
      <PubHead />
      <main className="pay-card">{title && <h2>{title}</h2>}{children}<Onward /></main>
    </div>
  );
}

export function useLoad(path) {
  const [d, setD] = useState({ loading: true });
  useEffect(() => { api(path).then((x) => setD({ data: x })).catch((e) => setD({ error: e.message })); }, [path]);
  return d;
}

// ---------------- County street parking: /p/z/:code ----------------
export function ZonePay() {
  const { code } = useParams();
  const plateQ = new URLSearchParams(useLocation().search).get('plate') || '';
  const d = useLoad(`/pay/zone/${code}`);
  const [f, setF] = useState({ plate: plateQ, phone: savedPhone(), hours: '' });
  const [pay, setPay] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const z = d.data?.zone;
  const hoursOpts = z ? [1, 2, 3, 4].filter((h) => !z.maxHours || h <= z.maxHours) : [];
  const amount = z ? (f.hours && z.rateHour ? Math.min(z.rateDay, z.rateHour * Number(f.hours)) : z.rateDay) : 0;
  const start = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { savePhone(f.phone); setPay(await api(`/pay/zone/${code}`, { method: 'POST', body: { plate: f.plate, phone: f.phone, hours: f.hours ? Number(f.hours) : null } })); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <Shell>
      {d.error && <Alert>{d.error}</Alert>}
      {z && (
        <>
          <div className="pay-merchant"><span className="muted small">{z.county}</span><h2>Parking · {z.name}</h2>
            <span className="small">{z.rateHour ? `${money(z.rateHour, z.currency)}/hour · ` : ''}{money(z.rateDay, z.currency)}/day · charged {z.startHour}:00–{z.endHour}:00</span></div>
          {!d.data.now.chargeable ? <Alert kind="ok">{d.data.now.reason}. No payment needed.</Alert> : pay ? (
            <PayStatus pay={pay} onRetry={() => setPay(null)} successExtra={<Alert kind="ok">You're covered for {f.plate.toUpperCase()}. Keep this page. If you use Jamii, we remind you 10 minutes before it ends.</Alert>} />
          ) : (
            <form className="stack" onSubmit={start}>
              <Field label="Number plate"><input className="plate-input" value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} placeholder="KBX 123A" required /></Field>
              <div className="chips">
                {z.rateHour && hoursOpts.map((h) => <button type="button" key={h} className={`chip ${String(f.hours) === String(h) ? 'on' : ''}`} onClick={() => setF({ ...f, hours: h })}>{h}h · {money(Math.min(z.rateDay, z.rateHour * h), z.currency)}</button>)}
                <button type="button" className={`chip ${!f.hours ? 'on' : ''}`} onClick={() => setF({ ...f, hours: '' })}>Full day · {money(z.rateDay, z.currency)}</button>
              </div>
              <Field label="Your M-Pesa number"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
              <Alert>{err}</Alert>
              <Btn loading={busy} type="submit" className="btn-lg">Pay {money(amount, z.currency)}</Btn>
              <p className="muted small center">Official county parking payment. Never pay cash to anyone on the street.</p>
            </form>
          )}
        </>
      )}
    </Shell>
  );
}

// ---------------- Season sticker: /p/season/:till ----------------
export function SeasonPay() {
  const { till } = useParams();
  const d = useLoad(`/pay/season/${till}`);
  const [f, setF] = useState({ plate: '', phone: savedPhone(), period: 'monthly' });
  const [pay, setPay] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const prices = d.data?.prices || {};
  const start = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { savePhone(f.phone); setPay(await api(`/pay/season/${till}`, { method: 'POST', body: f })); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Season parking">
      {d.error && <Alert>{d.error}</Alert>}
      {d.data && (pay ? (
        <PayStatus pay={pay} onRetry={() => setPay(null)} successExtra={<a className="btn btn-primary" href={`/p/check/${pay.stickerCode}`}>Show my sticker</a>} />
      ) : (
        <form className="stack" onSubmit={start}>
          <span className="muted">{d.data.county}</span>
          <Field label="Number plate"><input className="plate-input" value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} required /></Field>
          <div className="chips">{['monthly', 'quarterly', 'annual'].filter((p) => prices[p] > 0).map((p) => (
            <button type="button" key={p} className={`chip ${f.period === p ? 'on' : ''}`} onClick={() => setF({ ...f, period: p })}>{p} · {money(prices[p], d.data.currency)}</button>
          ))}</div>
          <Field label="Your M-Pesa number"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg" disabled={!prices[f.period]}>Pay {money(prices[f.period], d.data.currency)}</Btn>
          <p className="muted small">If you already have a sticker, the new period starts when it ends.</p>
        </form>
      ))}
    </Shell>
  );
}

// ---------------- Sticker (print / officer check): /p/check/:code ----------------
export function StickerCheck() {
  const { code } = useParams();
  const d = useLoad(`/pay/sticker/${code}`);
  const s = d.data;
  return (
    <Shell>
      {d.error && <Alert>{d.error}</Alert>}
      {s && (
        <>
          <div className={`verdict ${s.valid ? 'verdict-ok' : 'verdict-bad'}`}><div className="verdict-icon">{s.valid ? '✓' : '✕'}</div>
            <div className="verdict-text"><b>{s.valid ? 'VALID' : 'NOT VALID'}</b><span>{s.plate} · until {String(s.validTo).slice(0, 10)}</span></div></div>
          <div className="sticker">
            <div><div className="logo-word small-logo">jamii</div><b>{s.county}</b><div className="sticker-plate">{s.plate}</div>
              <div className="small">{s.kind === 'county_season' ? 'Season parking' : 'Monthly pass'} · to {String(s.validTo).slice(0, 10)}</div></div>
            <QrImage value={window.location.href} size={120} dark="#000000" />
          </div>
          <Btn variant="ghost" onClick={() => window.print()}>Print sticker</Btn>
        </>
      )}
    </Shell>
  );
}

// ---------------- Penalty: /p/pen/:code ----------------
export function PenaltyPay() {
  const { code } = useParams();
  const d = useLoad(`/pay/penalty/${code}`);
  const [phone, setPhone] = useState(savedPhone());
  const [pay, setPay] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const p = d.data?.penalty;
  const start = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try { savePhone(phone); setPay(await api(`/pay/penalty/${code}`, { method: 'POST', body: { phone } })); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Parking penalty">
      {d.error && <Alert>{d.error}</Alert>}
      {p && (
        <>
          <div className="card stack">
            <b>{p.county}</b>
            <div className="row-between"><span>Vehicle</span><b>{p.plate}</b></div>
            <div className="row-between"><span>Reason</span><span>{p.reason}</span></div>
            {p.zone && <div className="row-between"><span>Zone</span><span>{p.zone}</span></div>}
            <div className="row-between"><span>Issued</span><span>{new Date(p.issuedAt).toLocaleString()}</span></div>
            {p.clamped && <Alert kind="info">Vehicle clamped. Show the paid receipt to the officer to remove the clamp.</Alert>}
            <div className="pay-amount">{money(p.amount, p.currency)}</div>
          </div>
          {p.status !== 'unpaid' ? <Alert kind="ok">This penalty is {p.status}.</Alert> : pay ? <PayStatus pay={pay} onRetry={() => setPay(null)} /> : (
            <form className="stack" onSubmit={start}>
              <Field label="Your M-Pesa number"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
              <Alert>{err}</Alert>
              <Btn loading={busy} type="submit" className="btn-lg">Pay {money(p.amount, p.currency)}</Btn>
            </form>
          )}
        </>
      )}
    </Shell>
  );
}

// ---------------- Private lot pay station: /p/lot/:id ----------------
export function LotPay() {
  const { id } = useParams();
  const [plate, setPlate] = useState('');
  const [phone, setPhone] = useState(savedPhone());
  const [info, setInfo] = useState(null);
  const [pay, setPay] = useState(null);
  const [mode, setMode] = useState('pay');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/pay/lot/${id}`).then(setInfo).catch((e) => setErr(e.message)); }, [id]);
  const lookup = async (e) => {
    e.preventDefault(); setErr('');
    try { setInfo(await api(`/pay/lot/${id}?plate=${encodeURIComponent(plate)}`)); } catch (e2) { setErr(e2.message); }
  };
  const start = async (pass) => {
    setErr(''); setBusy(true);
    try {
      savePhone(phone);
      const r = await api(`/pay/lot/${id}`, { method: 'POST', body: { plate, phone, pass } });
      if (r.amount === 0) setErr(r.message); else setPay(r);
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  const lot = info?.lot;
  const st = info?.stay;
  return (
    <Shell>
      {lot && <div className="pay-merchant"><span className="muted small">{lot.owner}</span><h2>{lot.name}</h2>
        <span className="small">First hour {money(lot.rates?.firstHour, lot.currency)} · then {money(lot.rates?.perHour, lot.currency)}/h{lot.rates?.dailyMax ? ` · max ${money(lot.rates.dailyMax, lot.currency)}/day` : ''} · first {lot.rates?.graceMinutes ?? 15} min free</span>
        {info.occupancy?.free != null && <span className="small">{info.occupancy.free} spaces free</span>}</div>}
      <div className="tabs"><button className={mode === 'pay' ? 'on' : ''} onClick={() => setMode('pay')}>Pay to exit</button>{lot?.rates?.monthlyPass > 0 && <button className={mode === 'pass' ? 'on' : ''} onClick={() => setMode('pass')}>Monthly pass</button>}</div>
      {pay ? <PayStatus pay={pay} onRetry={() => setPay(null)} successExtra={mode === 'pay' ? <Alert kind="ok">Paid. Exit within {lot?.rates?.exitMinutes ?? 15} minutes — the attendant will see it.</Alert> : null} /> : (
        <>
          <form className="row gap" onSubmit={lookup}>
            <input className="grow plate-input" value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} placeholder="Number plate" required />
            {mode === 'pay' && <Btn type="submit" variant="ghost">Check</Btn>}
          </form>
          {mode === 'pay' && st && (
            <div className="card stack">
              <div className="row-between"><span>In since</span><span>{new Date(st.entryAt).toLocaleTimeString()}</span></div>
              <div className="row-between"><span>Time</span><span>{st.quote.minutes} min{st.quote.validated ? ` (−${st.quote.validated} validated)` : ''}</span></div>
              <div className="pay-amount">{st.pass ? 'Monthly pass ✓' : money(st.quote.amount, lot.currency)}</div>
            </div>
          )}
          {(mode === 'pass' || (st && st.quote.amount > 0)) && (
            <div className="stack">
              <Field label="Your M-Pesa number"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
              <Btn loading={busy} className="btn-lg" onClick={() => start(mode === 'pass')} disabled={!plate || !phone}>
                {mode === 'pass' ? `Buy monthly pass ${money(lot?.rates?.monthlyPass, lot?.currency)}` : `Pay ${money(st.quote.amount, lot.currency)}`}
              </Btn>
            </div>
          )}
          <Alert>{err}</Alert>
        </>
      )}
    </Shell>
  );
}

// ---------------- Shop validation: /v/:code ----------------
export function ValidatorPage() {
  const { code } = useParams();
  const d = useLoad(`/pay/validator/${code}`);
  const [plate, setPlate] = useState('');
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault(); setBusy(true); setMsg({});
    try { const r = await api(`/pay/validator/${code}`, { method: 'POST', body: { plate } }); setMsg({ ok: `${r.plate}: ${r.minutes} minutes of free parking added` }); setPlate(''); }
    catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  return (
    <Shell title="Validate parking">
      {d.error && <Alert>{d.error}</Alert>}
      {d.data && (
        <form className="stack" onSubmit={go}>
          <span className="muted">{d.data.name} · {d.data.lot} · {d.data.minutes} min per customer</span>
          <Field label="Customer's number plate"><input className="plate-input" value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} required /></Field>
          <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg">Validate</Btn>
        </form>
      )}
    </Shell>
  );
}

// ---------------- Officer badge: /o/:code ----------------
export function OfficerBadge() {
  const { code } = useParams();
  const d = useLoad(`/pay/officer/${code}`);
  const o = d.data;
  return (
    <Shell>
      {o && (o.valid ? (
        <div className="stack center">
          {o.photo ? <img src={o.photo} alt="" className="face" style={{ width: 120, height: 120, alignSelf: 'center' }} /> : null}
          <div className="verdict verdict-ok"><div className="verdict-icon">✓</div><div className="verdict-text"><b>{o.name}</b><span>{o.county} · {o.role}</span></div></div>
          <Alert kind="info">{o.note}</Alert>
        </div>
      ) : (
        <div className="verdict verdict-bad"><div className="verdict-icon">✕</div><div className="verdict-text"><b>Not a valid badge</b><span>{o.reason}</span></div></div>
      ))}
    </Shell>
  );
}
