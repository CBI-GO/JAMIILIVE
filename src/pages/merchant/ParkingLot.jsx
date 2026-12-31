import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, kes, fmtTime, fmtDate } from '../../api.js';
import TapReader from '../../components/TapReader.jsx';
import { Alert, Btn, Field, Page, QrImage, Stat, StatusPill, feedback, useAsync } from '../../components/ui.jsx';

/**
 * Parking lot attendant screen.
 * ENTRY: scan the driver's Jamii QR (their saved plate) or type the plate.
 * EXIT: scan/type -> Jamii works out the charge -> prompt to the driver's phone -> barrier opens when paid.
 */
export default function ParkingLot() {
  const { id } = useParams();
  const [tab, setTab] = useState('exit');
  const d = useAsync(() => api(`/merchant/lots/${id}`), [id]);
  useEffect(() => { const t = setInterval(d.reload, 10000); return () => clearInterval(t); /* eslint-disable-next-line */ }, [id]);
  const lot = d.data?.lot;
  const occ = d.data?.occupancy;
  return (
    <Page title={lot?.name || 'Parking'} back="/merchant">
      {occ && (
        <div className="stats-row">
          <Stat label="Inside" value={occ.inside} />
          {occ.free != null && <Stat label="Free spaces" value={occ.free} tone={occ.free === 0 ? 'bad' : 'ok'} />}
          <Stat label="Today" value={kes(d.data.today.amount)} tone="ok" />
        </div>
      )}
      <div className="tabs scroll">{['exit', 'entry', 'inside', 'passes', 'validators', 'pay station'].map((x) => <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{x}</button>)}</div>
      {tab === 'entry' && <Entry id={id} onDone={d.reload} />}
      {tab === 'exit' && <Exit id={id} onDone={d.reload} />}
      {tab === 'inside' && (
        <div className="card list">
          {(d.data?.inside || []).map((s) => (
            <div key={s.id} className="list-row">
              <div><b>{s.plate}</b><div className="muted small">in {fmtTime(s.entryAt)} · {s.quote.minutes} min{s.pass ? ' · pass' : ''}{s.status === 'paid' ? ' · paid' : ''}</div></div>
              <span>{s.pass ? 'Pass' : kes(s.quote.amount)}</span>
            </div>
          ))}
          {d.data?.inside?.length === 0 && <p className="muted small">No cars inside.</p>}
        </div>
      )}
      {tab === 'passes' && <Passes id={id} />}
      {tab === 'validators' && <Validators id={id} />}
      {tab === 'pay station' && lot && (
        <div className="till-poster">
          <div className="logo-word">jamii</div>
          <div className="till-title">Pay for parking here</div>
          <div className="qr-wrap"><QrImage value={lot.payStationUrl} size={220} /></div>
          <div className="small">Scan → type your plate → pay → exit within {lot.rates?.exitMinutes ?? 15} min</div>
          <button className="btn btn-ghost" onClick={() => window.print()}>Print</button>
        </div>
      )}
    </Page>
  );
}

function PlateOrScan({ onSubmit, busy, label }) {
  const [plate, setPlate] = useState('');
  return (
    <div className="stack">
      <TapReader onTap={(p) => onSubmit(p)} paused={busy} hint="Driver's Jamii QR or sticker" />
      <form className="row gap" onSubmit={(e) => { e.preventDefault(); if (plate) { onSubmit({ plate }); setPlate(''); } }}>
        <input className="grow plate-input" placeholder="Or type plate" value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} />
        <Btn type="submit" loading={busy}>{label}</Btn>
      </form>
    </div>
  );
}

function Entry({ id, onDone }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [choose, setChoose] = useState(null);
  const go = async (body) => {
    setBusy(true);
    try {
      const r = await api(`/merchant/lots/${id}/entry`, { method: 'POST', body });
      if (r.needPlate) { setChoose({ ...r, body }); feedback(true); }
      else { feedback(true); setRes({ ok: `${r.stay.plate} in at ${fmtTime(r.stay.entryAt)}${r.stay.pass ? ' · monthly pass' : ''}${r.clientName ? ` · ${r.clientName}` : ''}` }); setChoose(null); onDone(); }
    } catch (e) { feedback(false); setRes({ err: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      {choose && (
        <div className="card stack">
          <b>{choose.clientName}: which car?</b>
          <div className="chips">{choose.plates.map((p) => <button key={p} className="chip" onClick={() => go({ ...choose.body, plate: p })}>{p}</button>)}</div>
          <span className="muted small">Or type the plate below.</span>
        </div>
      )}
      <PlateOrScan onSubmit={(b) => go(choose?.body && b.plate ? { ...choose.body, plate: b.plate } : b)} busy={busy} label="Record entry" />
      <Alert kind="ok">{res?.ok}</Alert><Alert>{res?.err}</Alert>
    </div>
  );
}

function Exit({ id, onDone }) {
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState(null);   // { stay, knownCustomer }
  const [phone, setPhone] = useState('');
  const [pay, setPay] = useState(null);
  const [msg, setMsg] = useState({});
  const reset = () => { setQ(null); setPay(null); setPhone(''); };

  const quote = async (body) => {
    setBusy(true); setMsg({});
    try {
      const r = await api(`/merchant/lots/${id}/exit/quote`, { method: 'POST', body });
      if (r.needPlate) { setMsg({ err: `${r.clientName} has ${r.plates.length} cars: type the plate` }); return; }
      if (r.exited) { feedback(true); setMsg({ ok: `${r.stay.plate}: nothing to pay${r.stay.pass ? ' (pass)' : ''} — OPEN BARRIER` }); onDone(); return; }
      setQ(r);
    } catch (e) { feedback(false); setMsg({ err: e.message }); } finally { setBusy(false); }
  };
  const prompt = async () => {
    setBusy(true); setMsg({});
    try {
      const r = await api(`/merchant/lots/${id}/exit/pay`, { method: 'POST', body: { stayId: q.stay.id, phone: phone || undefined, code: q.knownCustomer?.code } });
      setPay(r.payment);
    } catch (e) { setMsg({ err: e.message }); } finally { setBusy(false); }
  };
  // poll until paid, then open the barrier
  useEffect(() => {
    if (!pay || !q) return undefined;
    const t = setInterval(async () => {
      const r = await api(`/merchant/lots/${id}/exit/confirm`, { method: 'POST', body: { stayId: q.stay.id } }).catch(() => null);
      if (r?.exited) { clearInterval(t); feedback(true); setMsg({ ok: `${q.stay.plate}: PAID — OPEN BARRIER` }); reset(); onDone(); }
    }, 2500);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pay]);
  const force = async () => {
    if (!confirm('Let this car out WITHOUT payment? This is recorded.')) return;
    try { await api(`/merchant/lots/${id}/exit/confirm`, { method: 'POST', body: { stayId: q.stay.id, force: true } }); setMsg({ ok: 'Let out (recorded)' }); reset(); onDone(); }
    catch (e) { setMsg({ err: e.message }); }
  };

  return (
    <div className="stack">
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      {!q ? <PlateOrScan onSubmit={quote} busy={busy} label="Check out" /> : (
        <div className="card stack">
          <div className="row-between"><b className="plate-big">{q.stay.plate}</b><span className="muted small">in {fmtTime(q.stay.entryAt)}</span></div>
          <div className="row-between"><span>{q.stay.quote.minutes} min{q.stay.quote.validated ? ` (−${q.stay.quote.validated} validated)` : ''}</span><b className="big-num">{kes(q.stay.quote.amount)}</b></div>
          {pay ? (
            <div className="result result-wait"><div className="row-between"><b>Prompt sent</b><StatusPill status="PENDING" /></div><span>Waiting for the driver's PIN… the barrier opens automatically.</span></div>
          ) : (
            <>
              {q.knownCustomer ? <span className="small">Prompt goes to {q.knownCustomer.name}</span> : (
                <Field label="Driver's M-Pesa number"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
              )}
              <Btn loading={busy} className="btn-lg" onClick={prompt} disabled={!q.knownCustomer && !phone}>Send {kes(q.stay.quote.amount)} prompt</Btn>
            </>
          )}
          <div className="row gap"><button className="link" onClick={reset}>Cancel</button><button className="link danger" onClick={force}>Let out without paying</button></div>
        </div>
      )}
    </div>
  );
}

function Passes({ id }) {
  const d = useAsync(() => api(`/merchant/lots/${id}/passes`), [id]);
  const [f, setF] = useState({ plate: '', phone: '', months: 1, free: false });
  const [msg, setMsg] = useState({});
  const add = async (e) => {
    e.preventDefault(); setMsg({});
    try { await api(`/merchant/lots/${id}/passes`, { method: 'POST', body: { ...f, months: Number(f.months) } }); setMsg({ ok: f.free ? 'Free pass issued' : 'Payment prompt sent' }); d.reload(); }
    catch (e2) { setMsg({ err: e2.message }); }
  };
  return (
    <div className="stack">
      <form className="card stack" onSubmit={add}>
        <b>Issue monthly pass</b>
        <div className="grid-2">
          <Field label="Plate"><input className="plate-input" value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} required /></Field>
          <Field label="Phone"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
        </div>
        <Field label="Months"><input type="number" min="1" max="12" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value })} /></Field>
        <label className="check"><input type="checkbox" checked={f.free} onChange={(e) => setF({ ...f, free: e.target.checked })} /><span>Free (tenant / staff) — no payment</span></label>
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
        <Btn type="submit">Issue</Btn>
      </form>
      <div className="card list">
        {(d.data?.passes || []).map((p) => (
          <div key={p.id} className="list-row"><div><b>{p.plate}</b><div className="muted small">{p.name || ''} · to {String(p.valid_to).slice(0, 10)}</div></div><span className={`pill pill-${p.status === 'active' ? 'ok' : 'wait'}`}>{p.status}</span></div>
        ))}
      </div>
    </div>
  );
}

function Validators({ id }) {
  const d = useAsync(() => api(`/merchant/lots/${id}/validators`), [id]);
  const [f, setF] = useState({ name: '', minutes: 60, monthlyLimit: '' });
  const add = async (e) => {
    e.preventDefault();
    await api(`/merchant/lots/${id}/validators`, { method: 'POST', body: { name: f.name, minutes: Number(f.minutes), monthlyLimit: Number(f.monthlyLimit) || undefined } });
    setF({ name: '', minutes: 60, monthlyLimit: '' }); d.reload();
  };
  const toggle = async (vid) => { await api(`/merchant/lots/${id}/validators/${vid}/toggle`, { method: 'POST' }); d.reload(); };
  return (
    <div className="stack">
      <span className="muted small">Give each shop its own private link. Their staff type a customer's plate and that car gets free minutes (e.g. first hour paid by the shop).</span>
      {(d.data?.validators || []).map((v) => (
        <div key={v.id} className="card stack small">
          <div className="row-between"><b>{v.name}</b><span>{v.minutes} min · {v.used_this_month}{v.monthly_limit ? `/${v.monthly_limit}` : ''} this month</span></div>
          <code className="code-block">{v.url}</code>
          <div className="row gap"><button className="link" onClick={() => navigator.clipboard?.writeText(v.url)}>Copy link</button><button className="link" onClick={() => toggle(v.id)}>{v.active ? 'Disable' : 'Enable'}</button></div>
        </div>
      ))}
      <form className="card stack" onSubmit={add}>
        <Field label="Shop name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <div className="grid-2">
          <Field label="Free minutes"><input type="number" min="10" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></Field>
          <Field label="Max per month"><input type="number" min="1" value={f.monthlyLimit} onChange={(e) => setF({ ...f, monthlyLimit: e.target.value })} /></Field>
        </div>
        <Btn type="submit" variant="ghost">Add shop</Btn>
      </form>
    </div>
  );
}

export { fmtDate };
