import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, kes, fmtDate } from '../../api.js';
import { Sheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import { PinPad } from '../../components/Money.jsx';
import PhotoCapture from '../../components/PhotoCapture.jsx';
import { Alert, Btn, Field, Page, QrImage, useAsync } from '../../components/ui.jsx';
import { Shell } from '../pay/PublicPages.jsx';

/**
 * Pay-for-me QRs. Make a QR for someone else (wife, student, parent, worker): whoever uses it, the PAYMENT PROMPT goes to the
 * payer (you, or another number that accepts), within the limits you set. Nothing is stored on the QR — every payment is the
 * payer's own approval, paid straight into the shop's own wallet.
 * For someone without a phone (a student), add a second code: a PIN card (second QR kept apart) or a PIN they type at the till.
 */
const REL = { spouse: 'Wife / husband', child: 'Child', student: 'Student', parent: 'Parent / elderly', worker: 'Worker / house help', other: 'Other' };
const pct = (a, b) => (b ? Math.min(100, Math.round((a / b) * 100)) : 0);

export default function Family() {
  const d = useAsync(() => api('/payfor'), []);
  const [adding, setAdding] = useState(null);
  const [show, setShow] = useState(null);
  const [full, setFull] = useState(null);
  const x = d.data;
  if (full) return <div className="qr-full" onClick={() => setFull(null)}><b>{full.name}</b><QrImage value={full.qrPayload} size={Math.min(340, window.innerWidth - 40)} /><span>Paid by {full.from} · tap to close</span></div>;
  return (
    <Page title="Pay for me" back="/wallet">
      {!adding && <section className="pf-top"><h2>Give somebody a QR. You pay, inside your limits.</h2><p>A shop scans it and the payment comes to you. Choose the shops, the hours and a PIN. You can stop it any time.</p>
        <div className="pf-new">{PRESETS.map((x) => <button key={x.relation} type="button" onClick={() => setAdding(x)}><span className={`pw-i ${x.tone}`}><Icon name={x.icon} size={24} /></span><b>{x.title}</b><small>{x.sub}</small></button>)}</div></section>}
      {d.error && <Alert>{d.error}</Alert>}

      {(x?.forMe || []).length > 0 && <>
        <h3 className="section-title">QRs for me</h3>
        {x.forMe.map((q) => (
          <div key={q.id} className="card stack">
            <div className="row-between"><div><b>{q.name}</b><div className="small muted">From {q.from} · up to {kes(q.maxPerTxn)} a payment</div></div>
              <Btn onClick={() => setFull(q)}>Show QR</Btn></div>
            {q.monthlyLimit && <Budget used={q.spentMonth} limit={q.monthlyLimit} />}
          </div>))}
      </>}

      {(x?.paying || []).length > 0 && <>
        <h3 className="section-title">QRs you pay for</h3>
        {x.paying.map((q) => <PayingCard key={q.id} q={q} onChange={d.reload} />)}
      </>}

      {!adding && (x?.items || []).length > 0 && <h3 className="section-title">QRs I made</h3>}
      {!adding && (x?.items || []).map((q) => (
        <div key={q.id} className="card stack">
          <div className="row-between">
            <div className="ident">{q.photo ? <img src={q.photo} alt="" className="face" /> : <div className="face face-empty">{q.name[0]}</div>}
              <div><b>{q.name}</b> <span className="small muted">{REL[q.relation] || q.relation}</span>
                <div className="small">{q.payer.self ? 'Prompts come to you' : q.payer.status === 'accepted' ? `Paid by ${q.payer.name || q.payer.phone}` : q.payer.status === 'pending' ? `Waiting for ${q.payer.phone} to accept` : `${q.payer.phone} ${q.payer.status} — choose a payer`}
                  {q.secureMode !== 'none' && <span className="pill">{q.secureMode === 'pin_qr' ? '2 cards' : 'PIN'}</span>}{q.status === 'paused' && <span className="pill">paused</span>}</div></div></div>
            <button className="link" onClick={() => setShow(show === q.id ? null : q.id)}>{show === q.id ? 'Close' : 'Open'}</button>
          </div>
          <Budget used={q.spentMonth} limit={q.monthlyLimit} today={q.spentToday} daily={q.dailyLimit} />
          <Rules q={q} />
          {show === q.id && <Detail q={q} onChange={d.reload} direct={x?.nopinEnabled} />}
        </div>
      ))}
      {x && !(x.items || []).length && !adding && <p className="muted small">You have not made one yet. Choose a person above.</p>}
      {adding && <QrForm key={adding.relation} preset={adding} onDone={() => { setAdding(null); d.reload(); }} onCancel={() => setAdding(null)} direct={x?.nopinEnabled} />}
    </Page>
  );
}

/** What the payer allowed, in short labels. */
function Rules({ q }) {
  const l = [q.autoUpTo > 0 && ['zap', `Pays by itself up to ${kes(q.autoUpTo)}`], q.secureMode !== 'none' && ['lock', q.secureMode === 'pin' ? 'PIN' : 'PIN card'], q.onlyAt?.length > 0 && ['store', q.onlyAt.map((m) => m.name).join(', ')], q.hours && ['clock', `${q.hours.from} to ${q.hours.to}`], q.schoolDays && ['calendar', 'Monday to Friday'], q.note && ['comment', q.note]].filter(Boolean);
  return l.length > 0 && <ul className="pf-r">{l.map(([ic, t]) => <li key={t}><Icon name={ic} size={15} />{t}</li>)}</ul>;
}
/** Let the QR pay from my wallet without asking me, up to an amount. Needs my own PIN. */
function Auto({ q, path, method, onDone, direct }) {
  const [n, setN] = useState(q.autoUpTo || 0), [ask, setAsk] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async (myPin) => { setBusy(true); setErr(''); try { await api(path, { method, body: { autoUpTo: n, myPin } }); setAsk(false); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  if (q.secureMode === 'none') return <p className="muted small">Give the QR a PIN to let small amounts be paid without asking you.</p>;
  return <div className="pf-a"><b>Pay without asking me</b><div className="wl-q">{[0, 50, 100, 200, 500, 1000].filter((x) => x <= q.maxPerTxn || x === 0).map((x) => <button key={x} type="button" className={n === x ? 'on' : ''} onClick={() => setN(x)}>{x ? `Up to ${x}` : 'Always ask'}</button>)}</div>{!ask && <Alert>{err}</Alert>}{n !== (q.autoUpTo || 0) && <Btn loading={busy} onClick={() => (n ? setAsk(true) : save())}>Save</Btn>}{ask && <Sheet title="Your PIN" onClose={() => setAsk(false)}><PinPad sub={`${q.name} pays up to ${kes(n)} from your wallet without asking you`} err={err} busy={busy} onPin={save} onCancel={() => setAsk(false)} /></Sheet>}</div>;
}

function Budget({ used, limit, today, daily }) {
  return (
    <div className="small stack" style={{ gap: 4 }}>
      {limit ? <><div className="progress"><span style={{ width: `${pct(used, limit)}%`, background: pct(used, limit) >= 80 ? '#C0392B' : undefined }} /></div>
        <span>{kes(used)} of {kes(limit)} this month · {kes(Math.max(0, limit - used))} left</span></> : <span>{kes(used)} this month (no monthly limit)</span>}
      {daily != null && <span className="muted">Today {kes(today || 0)} of {kes(daily)}</span>}
    </div>
  );
}

function PayingCard({ q, onChange }) {
  const [err, setErr] = useState('');
  const answer = async (accept) => { try { await api(`/payfor/public/${q.token}`, { method: 'POST', body: { accept } }); onChange(); } catch (e) { setErr(e.message); } };
  return (
    <div className="card stack">
      <div><b>{q.name}</b> <span className="small muted">for {q.from}</span></div>
      <span className="small">Up to {kes(q.maxPerTxn)} per payment · {kes(q.dailyLimit)} a day{q.monthlyLimit ? ` · ${kes(q.monthlyLimit)} a month` : ''}{q.expiresOn ? ` · until ${String(q.expiresOn).slice(0, 10)}` : ''}</span>
      <span className="small">You'll be asked by {q.approveMode === 'app' ? '"Allow" in this app (your own Jamii Wallet)' : 'M-Pesa prompt (your PIN)'} each time.</span>
      {q.payer.status === 'pending' ? <div className="row gap"><Btn onClick={() => answer(true)}>Accept</Btn><Btn variant="ghost" onClick={() => answer(false)}>Decline</Btn></div>
        : <><Budget used={q.spentMonth} limit={q.monthlyLimit} today={q.spentToday} daily={q.dailyLimit} /><History id={q.id} />
          <Rules q={q} /><Auto q={q} path={`/payfor/paying/${q.id}/auto`} method="POST" onDone={onChange} direct />
          <Btn variant="danger-soft" onClick={async () => { if (confirm(`Stop paying for "${q.name}"? It stops working until ${q.from} chooses another payer.`)) { await api(`/payfor/paying/${q.id}/stop`, { method: 'POST' }); onChange(); } }}>Stop paying for this QR</Btn></>}
      <Alert>{err}</Alert>
    </div>
  );
}

function History({ id }) {
  const [open, setOpen] = useState(false);
  const h = useAsync(() => (open ? api(`/payfor/${id}/payments`) : Promise.resolve(null)), [open, id]);
  return (
    <details onToggle={(e) => setOpen(e.target.open)}><summary className="small">Payments</summary>
      <div className="receipt">{(h.data?.items || []).map((p) => <div key={p.id} className="row-between small"><span>{p.business_name} · {fmtDate(p.created_at)}</span><span className={p.status === 'SUCCESS' ? '' : 'muted'}>{kes(p.paid_amount || p.amount)} {p.status !== 'SUCCESS' && p.status.toLowerCase()}</span></div>)}
        {h.data && !h.data.items.length && <span className="muted small">No payments yet.</span>}</div>
    </details>
  );
}

function Detail({ q, onChange, direct }) {
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState('');
  const run = async (fn) => { setErr(''); try { await fn(); onChange(); } catch (e) { setErr(e.message); } };
  const patch = (body) => run(() => api(`/payfor/${q.id}`, { method: 'PATCH', body }));
  if (editing) return <QrForm q={q} onDone={() => { setEditing(false); onChange(); }} onCancel={() => setEditing(false)} direct={direct} />;
  return (
    <div className="stack">
      <div className="print-area stack">
        <div className="family-card">
          <div><div className="logo-word small-logo">jamii</div><b>{q.name}</b><div className="small">Pay card · {q.qrCode.slice(-4)}</div>
            <div className="small">Max {kes(q.maxPerTxn)} a payment</div></div>
          <QrImage value={q.qrPayload} size={120} />
        </div>
        {q.pinCard && <div className="family-card pin-card">
          <div><div className="logo-word small-logo">jamii</div><b>PIN card</b><div className="small">{q.name} · keep apart from the pay card</div></div>
          <QrImage value={q.pinCard} size={110} dark="#7A1F3D" />
        </div>}
      </div>
      <span className="muted small">{q.secureMode === 'pin_qr' ? 'Print both. The holder keeps them apart (e.g. pay card in the bag, PIN card with the teacher or in a pocket). The shop scans the pay card, then the PIN card.'
        : q.secureMode === 'pin' ? 'At the till the shop scans the card, then the holder types their PIN on the shop\'s phone.' : 'Print it, or the holder opens it in their own Jamii app if you added their number.'}</span>
      <div className="row gap wrap">
        <Btn variant="ghost" onClick={() => window.print()}>Print</Btn>
        <Btn variant="ghost" onClick={() => setEditing(true)}>Change limits & who pays</Btn>
        <Btn variant="ghost" onClick={() => patch({ status: q.status === 'paused' ? 'active' : 'paused' })}>{q.status === 'paused' ? 'Resume' : 'Pause'}</Btn>
      </div>
      <div className="row gap wrap">
        <Btn variant="ghost" onClick={() => confirm('Lost the pay card? Make a new one — the old one stops working.') && run(() => api(`/payfor/${q.id}/new-card`, { method: 'POST', body: { which: 'pay' } }))}>New pay card</Btn>
        {q.pinCard && <Btn variant="ghost" onClick={() => confirm('Make a new PIN card? The old PIN card stops working.') && run(() => api(`/payfor/${q.id}/new-card`, { method: 'POST', body: { which: 'pin' } }))}>New PIN card</Btn>}
        {!q.payer.self && q.payer.status !== 'accepted' && <Btn variant="ghost" onClick={() => run(() => api(`/payfor/${q.id}/resend-invite`, { method: 'POST' }))}>Send invite again</Btn>}
        <Btn variant="danger-soft" onClick={() => confirm(`Delete "${q.name}" QR?`) && run(() => api(`/payfor/${q.id}`, { method: 'DELETE' }))}>Delete</Btn>
      </div>
      {q.lockedUntil && new Date(q.lockedUntil) > new Date() && <Alert>Locked after 5 wrong PINs until {fmtDate(q.lockedUntil)}. Making a new PIN card unlocks it.</Alert>}
      {q.payer.self && <Auto key={q.autoUpTo} q={q} path={`/payfor/${q.id}`} method="PATCH" onDone={onChange} direct={direct} />}
      <History id={q.id} />
      <Alert>{err}</Alert>
    </div>
  );
}

const PRESETS = [
  { relation: 'student', icon: 'cap', tone: 'o', title: 'School child', sub: 'Canteen, with a PIN', secureMode: 'pin', maxPerTxn: 150, dailyLimit: 200, schoolDays: true, hours: { from: '07:00', to: '17:00' } },
  { relation: 'spouse', icon: 'heart', tone: 'r', title: 'Wife or husband', sub: 'Shopping, you say yes', maxPerTxn: 3000, dailyLimit: 5000, monthlyLimit: 20000 },
  { relation: 'parent', icon: 'family', tone: 'g', title: 'Parent', sub: 'Medicine and food', maxPerTxn: 2000, dailyLimit: 3000 },
  { relation: 'worker', icon: 'briefcase', tone: 'v', title: 'Worker', sub: 'Fuel, shopping for the house', maxPerTxn: 1000, dailyLimit: 2000 },
];
/** Find shops by name, so nobody has to type till codes. */
export function ShopPick({ value, onChange }) {
  const [q, setQ] = useState(''), [found, setFound] = useState([]);
  useEffect(() => { const t = q.trim(); if (t.length < 2) { setFound([]); return undefined; } const h = setTimeout(() => api(`/w/billers?q=${encodeURIComponent(t)}`).then((r) => setFound(r.items)).catch(() => {}), 280); return () => clearTimeout(h); }, [q]);
  return <div className="pf-s">{value.length > 0 && <div className="pf-sl">{value.map((s) => <button key={s.id} type="button" onClick={() => onChange(value.filter((x) => x.id !== s.id))} aria-label={`Remove ${s.name}`}>{s.name}<Icon name="close" size={15} /></button>)}</div>}
    <label className="brd-q"><Icon name="search" size={19} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="School, canteen or shop" aria-label="Find a shop" /></label>
    {found.filter((m) => !value.some((s) => s.id === m.id)).slice(0, 6).map((m) => <button key={m.id} type="button" className="pf-sf" onClick={() => { onChange([...value, { id: m.id, name: m.business_name }]); setQ(''); }}><Icon name="store" size={19} /><span>{m.business_name}</span><b>Add</b></button>)}</div>;
}
function QrForm({ q, preset, onDone, onCancel, direct }) {
  const editing = !!q, p = preset || {};
  const [f, setF] = useState(() => ({
    name: q?.name || '', relation: q?.relation || p.relation || 'spouse', payer: q ? (q.payer.self ? 'me' : 'other') : 'me', payerPhone: '', holderPhone: q?.holderPhone || '',
    maxPerTxn: q?.maxPerTxn ?? p.maxPerTxn ?? 1000, dailyLimit: q?.dailyLimit ?? p.dailyLimit ?? 3000, monthlyLimit: q?.monthlyLimit ?? p.monthlyLimit ?? '', expiresOn: q?.expiresOn ? String(q.expiresOn).slice(0, 10) : '',
    approveMode: q?.approveMode || (direct ? 'app' : 'prompt'), secureMode: q?.secureMode || p.secureMode || 'none', pin: '', attendanceSms: q?.attendanceSms ?? false, schoolDays: q ? q.schoolDays : !!p.schoolDays, timed: q ? !!q.hours : !!p.hours, from: q?.hours?.from || p.hours?.from || '07:00', to: q?.hours?.to || p.hours?.to || '17:00', note: q?.note || '',
  }));
  const [shops, setShops] = useState(() => (q?.onlyAt || []).map((m) => ({ id: m.id, name: m.name }))), [photo, setPhoto] = useState(''), [consent, setConsent] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [more, setMore] = useState(editing);
  const put = (x) => setF((o) => ({ ...o, ...x })), set = (k) => (e) => put({ [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }), noPhone = ['child', 'student'].includes(f.relation), child = noPhone;
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const body = { name: f.name, relation: f.relation, holderPhone: f.holderPhone || null, maxPerTxn: Number(f.maxPerTxn), dailyLimit: Number(f.dailyLimit), monthlyLimit: f.monthlyLimit ? Number(f.monthlyLimit) : null, expiresOn: f.expiresOn || null, approveMode: f.approveMode, secureMode: f.secureMode, pin: f.secureMode === 'pin' && f.pin ? f.pin : undefined,
        onlyShops: shops.map((s) => s.id), attendanceSms: f.attendanceSms, schoolDays: f.schoolDays, hours: f.timed ? { from: f.from, to: f.to } : null, note: f.note, photo: photo || undefined, photoConsent: photo ? consent : undefined };
      if (f.payer === 'me') body.payerPhone = null; else if (f.payerPhone) body.payerPhone = f.payerPhone; else if (!editing) throw new Error('Type the number of the person who pays');
      await (editing ? api(`/payfor/${q.id}`, { method: 'PATCH', body }) : api('/payfor', { method: 'POST', body })); onDone();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  const step = (title, children, sub) => <section className="pf-f"><h3>{title}</h3>{sub && <p>{sub}</p>}{children}</section>;
  return (
    <form className="pf-form" onSubmit={save}>
      <header><h2>{editing ? `Change ${q.name}` : p.title || 'New QR'}</h2><button type="button" className="link" onClick={onCancel}>Cancel</button></header>
      {step(child ? 'The child' : 'The person', <><Field label="Name on the QR"><input value={f.name} onChange={set('name')} placeholder={child ? 'Brian, Grade 5' : 'Mary'} required minLength={2} /></Field><Field label={child ? 'Phone (leave it empty if the child has none)' : 'Phone'} hint="They see the QR in their own app."><input inputMode="tel" value={f.holderPhone} onChange={set('holderPhone')} placeholder="0712 345 678" /></Field></>)}
      {step('How much?', <div className="pf-l">{[['maxPerTxn', 'One payment'], ['dailyLimit', 'One day'], ['monthlyLimit', 'One month']].map(([k, l]) => <label key={k}><span>{l}</span><input type="number" inputMode="numeric" min="1" value={f[k]} onChange={set(k)} placeholder="No limit" required={k !== 'monthlyLimit'} /></label>)}</div>)}
      {step('Where?', <ShopPick value={shops} onChange={setShops} />, shops.length ? 'Works only at these places.' : `Empty means any Jamii shop. ${child ? 'Add the school or its canteen to allow only that.' : ''}`)}
      {step('PIN', <><div className="wl-ch">{[['pin', 'The holder types a PIN', 'You choose it and tell them'], ['pin_qr', 'Two cards', 'The shop scans a second card'], ['none', 'No PIN', child ? 'Anyone who finds the card can use it' : 'Your yes is the protection']].map(([k, l, s]) => <button key={k} type="button" role="radio" aria-checked={f.secureMode === k} className={f.secureMode === k ? 'on' : ''} onClick={() => put({ secureMode: k })}><b>{l}</b><small>{s}</small></button>)}</div>
        {f.secureMode === 'pin' && <Field label={editing && q.secureMode === 'pin' ? 'New PIN (leave it empty to keep the old one)' : `PIN for ${f.name.split(/[ ,]/)[0] || 'them'}`} hint="4 numbers. Not your own PIN."><input className="otp-input" inputMode="numeric" maxLength={6} minLength={4} value={f.pin} onChange={(e) => put({ pin: e.target.value.replace(/\D/g, '') })} required={!(editing && q.secureMode === 'pin')} /></Field>}</>)}
      <button type="button" className="sl-more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Fewer choices' : 'Hours, who pays, photo and more'}</button>
      {more && <>
        {step('When?', <><label className="switch-row"><span className="grow"><b>Only between two times</b></span><input type="checkbox" checked={f.timed} onChange={set('timed')} /></label>{f.timed && <div className="ad-two"><Field label="From"><input type="time" value={f.from} onChange={set('from')} /></Field><Field label="To"><input type="time" value={f.to} onChange={set('to')} /></Field></div>}<label className="switch-row"><span className="grow"><b>Monday to Friday only</b></span><input type="checkbox" checked={f.schoolDays} onChange={set('schoolDays')} /></label><Field label="Stops working on"><input type="date" value={f.expiresOn} onChange={set('expiresOn')} /></Field></>)}
        {step('Who pays?', <><div className="wl-ch">{[['me', 'I pay', 'The prompt comes to me'], ['other', 'Another number', 'They get a WhatsApp message and must agree']].map(([k, l, s]) => <button key={k} type="button" role="radio" aria-checked={f.payer === k} className={f.payer === k ? 'on' : ''} onClick={() => put({ payer: k })}><b>{l}</b><small>{s}</small></button>)}</div>{f.payer === 'other' && <Field label={editing && !q.payer.self ? `Now ${q.payer.phone}. Type a number to change it` : 'Number of the person who pays'}><input inputMode="tel" value={f.payerPhone} onChange={set('payerPhone')} placeholder="0712 345 678" /></Field>}
          <Field label="How is the payer asked?"><select value={f.approveMode} onChange={set('approveMode')}><option value="prompt">M-Pesa prompt each time</option><option value="app">In the Jamii app (wallet or prompt)</option></select></Field></>)}
        {step('For the cashier', <><Field label="Note the cashier sees"><input value={f.note} onChange={set('note')} maxLength={80} placeholder="No soda. Allergic to nuts." /></Field>{!editing && <><PhotoCapture value={photo} onChange={setPhoto} />{photo && <label className="check small"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} /><span>I agree that staff see this photo when they scan the card.</span></label>}</>}{noPhone && <label className="check"><input type="checkbox" checked={f.attendanceSms} onChange={set('attendanceSms')} /><span>WhatsApp me when they check in at the school gate</span></label>}</>)}
      </>}
      <Alert>{err}</Alert><Btn loading={busy} type="submit" className="btn-lg" disabled={!!photo && !consent}>{editing ? 'Save' : 'Make the QR'}</Btn>
    </form>
  );
}

/** The payer's WhatsApp link: /p/pay-for/:token */
export function PayForInvite() {
  const { token } = useParams();
  const d = useAsync(() => api(`/payfor/public/${token}`), [token]);
  const [name, setName] = useState('');
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  const x = d.data;
  const answer = async (accept) => { try { setDone((await api(`/payfor/public/${token}`, { method: 'POST', body: { accept, name: name || undefined } })).status); } catch (e) { setErr(e.message); } };
  if (done) return <Shell title={done === 'accepted' ? 'Accepted' : 'Declined'}><Alert kind={done === 'accepted' ? 'ok' : 'info'}>{done === 'accepted' ? `Done. When "${x.name}" pays, you'll get the prompt. Stop any time in the Jamii app → Family.` : 'Declined. You won\'t get any prompts.'}</Alert><Link className="btn btn-ghost" to="/login">Open Jamii</Link></Shell>;
  return (
    <Shell title="Pay for someone's QR?">
      {d.error && <Alert>{d.error}</Alert>}
      {x && <div className="stack">
        <p><b>{x.from}</b> asks you to pay when <b>{x.name}</b> ({REL[x.relation] || x.relation}) pays with a Jamii QR.</p>
        <div className="receipt small">
          <div className="row-between"><span>Most per payment</span><b>{kes(x.maxPerTxn)}</b></div>
          <div className="row-between"><span>Most per day</span><b>{kes(x.dailyLimit)}</b></div>
          {x.monthlyLimit && <div className="row-between"><span>Most per month</span><b>{kes(x.monthlyLimit)}</b></div>}
          {x.expiresOn && <div className="row-between"><span>Until</span><b>{String(x.expiresOn).slice(0, 10)}</b></div>}
          <div className="row-between"><span>You approve by</span><b>{x.approveMode === 'app' ? 'Allow in Jamii' : 'M-Pesa PIN'}</b></div>
          {x.secureMode !== 'none' && <div className="row-between"><span>Card protection</span><b>{x.secureMode === 'pin_qr' ? 'PIN card' : 'PIN'}</b></div>}
        </div>
        <p className="small">Nothing is taken without your approval each time, and the money goes straight to the shop. You can stop any time.</p>
        {x.status === 'pending' ? <>
          <Field label="Your name (optional)"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <div className="row gap"><Btn className="grow" onClick={() => answer(true)}>Accept</Btn><Btn variant="ghost" onClick={() => answer(false)}>Decline</Btn></div>
        </> : <Alert kind="info">Already {x.status}.</Alert>}
        <Alert>{err}</Alert>
      </div>}
    </Shell>
  );
}