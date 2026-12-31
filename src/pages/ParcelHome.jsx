/**
 * v17 Parcels & trusted errands. Send a parcel with the nearest courier, or ask one of YOUR trusted people to run an
 * errand. The fee (and an errand's shopping budget) is held in Jamii escrow and paid only on delivery, proven by a
 * code: the receiver's code for parcels, yours for errands.
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, kes } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Page, feedback, useAsync } from '../components/ui.jsx';
import { PlacePicker, MiniMap } from '../components/PlacePicker.jsx';

const ST = { searching: 'Finding someone', accepted: 'On the way to pick up', picked: 'On the way to deliver', delivered: 'Delivered', cancelled: 'Cancelled', no_helper: 'Nobody available' };

export default function ParcelHome() {
  const nav = useNavigate();
  const [kind, setKind] = useState('parcel');
  const [from, setFrom] = useState(null); const [to, setTo] = useState(null);
  const [f, setF] = useState({ details: '', size: 'small', recipientName: '', recipientPhone: '', budget: '', trustedId: '', fee: '' });
  const [q, setQ] = useState(null); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const trusted = useAsync(() => api('/parcels/trusted'), []);
  const mine = useAsync(() => api('/parcels'), []);
  const accts = useAsync(() => api('/rides/accounts').catch(() => ({ items: [] })), []); const [payBy, setPayBy] = useState('');
  const [addPhone, setAddPhone] = useState(''); const [addLabel, setAddLabel] = useState(''); const [tMsg, setTMsg] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { setQ(null); if (from && to) api('/parcels/quote', { method: 'POST', body: { from, to, size: f.size } }).then(setQ).catch(() => {}); }, [from, to, f.size]);
  const useTrusted = kind === 'errand' && f.trustedId;
  const send = async () => {
    setBusy(true); setErr('');
    try {
      const body = { kind, from, to, details: f.details, size: f.size, recipientName: f.recipientName || undefined, recipientPhone: f.recipientPhone || undefined,
        budget: kind === 'errand' ? Number(f.budget || 0) : 0, trustedId: useTrusted ? f.trustedId : undefined, fee: useTrusted && f.fee ? Number(f.fee) : undefined, payBy: payBy && !(kind === 'errand' && Number(f.budget || 0) > 0) ? payBy : undefined };
      const r = await api('/parcels', { method: 'POST', body }); feedback(true); nav(`/getgo/parcel/${r.job.id}`);
    } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(false); }
  };
  const addTrusted = async () => { setTMsg(''); try { const r = await api('/parcels/trusted', { method: 'POST', body: { phone: addPhone, label: addLabel || undefined } }); setTMsg(`${r.name} added`); setAddPhone(''); setAddLabel(''); trusted.reload(); } catch (e) { setTMsg(e.message); } };
  const fee = useTrusted ? Number(f.fee || 0) : q?.fee || 0;
  const ok = from && to && f.details.trim().length >= 3 && (kind === 'errand' || f.recipientPhone.length >= 9) && (!useTrusted || fee >= 50);
  const open = (mine.data?.items || []).filter((j) => ['searching', 'accepted', 'picked'].includes(j.status));
  return (
    <Page title="GetGo Parcel" subtitle="Send it, or ask someone you trust" back="/" action={<Link to="/getgo/drive" className="btn btn-small">Deliver</Link>}>
      {open.map((j) => <Link key={j.id} to={`/getgo/parcel/${j.id}`} className="ride-open"><Icon name="package" size={20} /><span className="grow"><b>{ST[j.status]}</b><small>{j.ref} · {j.as === 'helper' ? 'you are helping' : j.details}</small></span><Icon name="chevron" size={18} /></Link>)}
      <div className="seg"><button type="button" className={kind === 'parcel' ? 'on' : ''} onClick={() => setKind('parcel')}><Icon name="package" size={16} /> Send a parcel</button><button type="button" className={kind === 'errand' ? 'on' : ''} onClick={() => setKind('errand')}><Icon name="shieldCheck" size={16} /> Errand</button></div>
      <section className="ride-book">
        <PlacePicker label={kind === 'parcel' ? 'Pick up from' : 'Where to do it'} value={from} onPick={setFrom} gps dot="from" />
        <PlacePicker label={kind === 'parcel' ? 'Deliver to' : 'Bring it to'} value={to} onPick={setTo} dot="to" />
      </section>
      {from && to && <MiniMap from={from} to={to} height={140} />}
      <section className="inst-sec stack">
        <textarea rows={2} placeholder={kind === 'parcel' ? 'What is it? e.g. a box of books, documents' : 'What should they do? e.g. buy 2 kg sugar, bread and milk'} value={f.details} onChange={set('details')} />
        {kind === 'parcel' && <>
          <div className="seg seg-sm">{['small', 'medium', 'large'].map((s) => <button key={s} type="button" className={f.size === s ? 'on' : ''} onClick={() => setF({ ...f, size: s })}>{s === 'small' ? 'Small (envelope)' : s === 'medium' ? 'Medium (box)' : 'Large'}</button>)}</div>
          <div className="grid-2"><input placeholder="Receiver's name" value={f.recipientName} onChange={set('recipientName')} /><input placeholder="Receiver's phone" inputMode="tel" value={f.recipientPhone} onChange={set('recipientPhone')} /></div>
          <span className="small muted">The receiver gets a code by WhatsApp. The courier is paid only when they give it.</span>
        </>}
        {kind === 'errand' && <>
          <input type="number" min="0" placeholder="Shopping budget, KES (optional)" value={f.budget} onChange={set('budget')} />
          <b className="small">Who should do it?</b>
          <div className="trusted-list">
            <button type="button" className={`trusted-it ${!f.trustedId ? 'on' : ''}`} onClick={() => setF({ ...f, trustedId: '' })}><Icon name="bike" size={18} /><span>Nearest courier</span></button>
            {(trusted.data?.items || []).map((t) => <button key={t.id} type="button" className={`trusted-it ${f.trustedId === t.id ? 'on' : ''}`} onClick={() => setF({ ...f, trustedId: t.id })}><Icon name="shieldCheck" size={18} /><span>{t.name}{t.label ? ` · ${t.label}` : ''}</span></button>)}
          </div>
          {useTrusted && <input type="number" min="50" placeholder="What you'll pay them, KES" value={f.fee} onChange={set('fee')} />}
          <details className="small"><summary className="link">Add a trusted person</summary><div className="stack" style={{ marginTop: 8 }}>
            <div className="grid-2"><input placeholder="Their Jamii phone" inputMode="tel" value={addPhone} onChange={(e) => setAddPhone(e.target.value)} /><input placeholder="e.g. Sister" value={addLabel} onChange={(e) => setAddLabel(e.target.value)} /></div>
            <button type="button" className="btn btn-small" disabled={addPhone.length < 9} onClick={addTrusted}>Add</button>{tMsg && <span className="small">{tMsg}</span>}</div></details>
          <span className="small muted">You get a code. They are paid only when you give it to them at the end.</span>
        </>}
      </section>
      {(accts.data?.items || []).length > 0 && <div className="seg"><button type="button" className={!payBy ? 'on' : ''} onClick={() => setPayBy('')}>I pay</button>
        {accts.data.items.map((a) => <button key={a.merchantId} type="button" className={payBy === a.merchantId ? 'on' : ''} onClick={() => setPayBy(a.merchantId)}>{a.name} pays</button>)}</div>}
      <Alert>{err}</Alert>
      {(q || useTrusted) && <div className="pay-bar sticky"><div><span className="small muted">{q ? `${q.km} km · ${useTrusted ? 'your trusted person' : q.couriersNear ? `courier ${q.etaMin} min away` : 'no courier online now'}` : ''}</span>
        <b>{kes(fee + (kind === 'errand' ? Number(f.budget || 0) : 0))}</b></div><Btn className="btn-lg" loading={busy} disabled={!ok} onClick={send}>Pay into escrow</Btn></div>}
      <p className="small muted center">Held by Jamii escrow until delivery. Cancel before pick-up = full refund. Jamii never holds your money.</p>
      {(mine.data?.items || []).length > 0 && <section className="inst-sec"><h3>History</h3>{mine.data.items.slice(0, 10).map((j) => <Link key={j.id} to={`/getgo/parcel/${j.id}`} className="list-row"><span className="small"><b>{j.kind === 'errand' ? 'Errand' : 'Parcel'} {j.ref}</b> · {ST[j.status]}{j.as === 'helper' ? ' · you helped' : ''}</span><b>{kes(j.fee)}</b></Link>)}</section>}
    </Page>
  );
}

export function ParcelTrack() {
  const { id } = useParams();
  const d = useAsync(() => api(`/parcels/${id}`), [id]);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [code, setCode] = useState('');
  const j = d.data?.job; const live = j && ['searching', 'accepted', 'picked'].includes(j.status);
  useEffect(() => { if (!live) return undefined; const t = setInterval(d.reload, 4000); return () => clearInterval(t); }, [live]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (k, path, body = {}) => { setBusy(k); setErr(''); try { await api(`/parcels/${id}/${path}`, { method: 'POST', body }); feedback(true); setCode(''); d.reload(); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  if (!j) return <Page title="Parcel" back="/getgo/parcel">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /></div>}</Page>;
  return (
    <Page title={ST[j.status]} subtitle={`${j.kind === 'errand' ? 'Errand' : 'Parcel'} · ${j.ref}`} back="/getgo/parcel">
      <MiniMap from={j.from} to={j.to} driver={j.helper} height={150} />
      <section className="inst-sec stack"><b>{j.details}</b>
        <span className="small"><Icon name="mapPin" size={13} /> {j.from.label}</span><span className="small"><Icon name="flag" size={13} /> {j.to.label}{j.recipient?.name ? ` · for ${j.recipient.name}` : ''}</span>
        <div className="list-row"><span className="small">Fee (held in escrow)</span><b>{kes(j.fee)}</b></div>
        {j.budget > 0 && <div className="list-row"><span className="small">Shopping budget {j.budgetReleased ? '· sent' : '· held'}</span><b>{kes(j.budget)}</b></div>}</section>
      {j.pickupCode && <section className="deliv-code"><span className="small">Pick-up code — give it to {j.helper?.name || 'the helper'} when they collect</span><b>{j.pickupCode.split('').join(' ')}</b></section>}
      {j.dropCode && j.status === 'picked' && <section className="deliv-code"><span className="small">Done? Give this code only when the errand is complete</span><b>{j.dropCode.split('').join(' ')}</b></section>}
      {j.helper && <section className="rider-card"><span className="rider-ico"><Icon name={j.trusted ? 'shieldCheck' : 'bike'} size={22} /></span><div className="grow"><b>{j.helper.name}</b>{j.helper.plate && <span className="plate">{j.helper.plate}</span>}</div>{j.helper.phone && <a className="btn btn-small" href={`tel:+${j.helper.phone}`}><Icon name="call" size={14} /> Call</a>}</section>}
      {j.status === 'searching' && <div className="pay-wait"><span className="spinner" /><b>{j.trusted ? 'Waiting for your trusted person to accept' : 'Looking for the nearest courier'}</b></div>}
      <Alert>{err}</Alert>
      {j.as === 'sender' && j.budget > 0 && !j.budgetReleased && ['accepted', 'picked'].includes(j.status) && <Btn variant="ghost" loading={busy === 'b'} onClick={() => act('b', 'release-budget')}>Send the {kes(j.budget)} budget now (so they can buy)</Btn>}
      {j.as === 'sender' && ['searching', 'accepted'].includes(j.status) && <button type="button" className="btn btn-ghost" disabled={busy === 'x'} onClick={() => act('x', 'cancel')}>Cancel and refund</button>}
      {j.as === 'helper' && ['accepted', 'picked'].includes(j.status) && <section className="inst-sec stack">
        <input className="code-input" inputMode="numeric" maxLength={4} placeholder="••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} aria-label="Code" />
        <Btn disabled={code.length !== 4} loading={busy === 'c'} onClick={() => act('c', j.status === 'accepted' ? 'pickup' : 'deliver', { code })}>{j.status === 'accepted' ? "Started / picked up (sender's code)" : `Done (${j.kind === 'parcel' ? "receiver's" : "sender's"} code) · get paid`}</Btn>
        {j.status === 'accepted' && <button type="button" className="link small danger" onClick={() => act('x', 'cancel')}>I can't do it</button>}</section>}
      {j.as === 'helper' && j.status === 'searching' && <div className="row gap"><Btn className="grow" loading={busy === 'a'} onClick={() => act('a', 'accept')}>Accept · {kes(j.fee)}</Btn><button type="button" className="btn btn-ghost" onClick={() => act('d', 'decline')}>No</button></div>}
      <section className="inst-sec"><h3>History</h3>{(j.timeline || []).map((t, i) => <div key={i} className="list-row"><span className="small">{ST[t.what] || t.what.replace('_', ' ')} · {t.by}</span><span className="small muted">{new Date(t.at).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })}</span></div>)}</section>
    </Page>
  );
}