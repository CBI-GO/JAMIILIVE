/** Payment requests to allow, full-screen QR, scan to pay, bills, wallet and collecting money. Home itself is in pages/Home.jsx. */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, kes, fmtDate } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import QrScanner from '../../components/QrScanner.jsx';
import TapReader from '../../components/TapReader.jsx';
import { PayWith } from '../../components/Money.jsx';
import { Alert, Btn, Field, Page, QrImage, useAsync, VerifiedTick } from '../../components/ui.jsx';
import { useForm, Msg, Section } from '../../components/kit.jsx';
import Icon from '../../components/Icon.jsx';

function usePoll(fn, ms, deps = []) {
  useEffect(() => { const iv = setInterval(fn, ms); return () => clearInterval(iv); }, deps); // eslint-disable-line react-hooks/exhaustive-deps
}

/** A shop asks for money: pay from my wallet, or send the prompt to my number or another number. */
export function Approvals({ items, onDone }) {
  const [msg, setMsg] = useState(null);
  useEffect(() => { if (!msg) return undefined; const t = setTimeout(() => setMsg(null), 9000); return () => clearTimeout(t); }, [msg]);
  if (!items?.length && !msg) return null;
  const answer = (a, body) => api(`/w/approvals/${a.id}`, { method: 'POST', body });
  return (
    <div className="approvals" aria-live="assertive">
      {items?.map((a) => (
        <section key={a.id} className="apv">
          <header><span className="apv-i"><Icon name="store" size={24} /></span><span><b>{a.business_name}{a.verified && <VerifiedTick size={15} />}</b><small>{a.for_name ? `${a.for_name} is paying here` : 'asks you to pay'}</small></span><strong>{kes(a.amount)}</strong></header>
          <PayWith amount={a.amount} pay={(how) => (how.payWith === 'wallet' ? answer(a, { decision: 'allow', pin: how.pin }) : answer(a, { decision: 'mpesa', payPhone: how.payPhone, network: how.network }))} onDone={(r, k) => { setMsg(k === 'wallet' ? `Paying ${a.business_name} from your wallet` : `Check the phone and enter the PIN to pay ${a.business_name}`); onDone?.(); }} />
          <button type="button" className="link apv-no" onClick={async () => { try { await answer(a, { decision: 'decline' }); } catch { /* already answered */ } onDone?.(); }}>No, do not pay</button>
        </section>))}
      {msg && <p className="apv-m" role="status"><Icon name="check" size={18} />{msg}</p>}
    </div>
  );
}

/** Full-screen QR for the cashier to scan (also shows "Allow" requests on top). */
export function QrFull() {
  const d = useAsync(() => api('/client/profile'), []);
  const [approvals, setApprovals] = useState([]);
  usePoll(() => api('/w/approvals').then((r) => setApprovals(r.items)).catch(() => { }), 3000);
  useEffect(() => { let lock; navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => { }); return () => lock?.release?.(); }, []);
  const c = d.data?.client;
  return (
    <div className="qr-full">
      <Link to="/" className="qr-close" aria-label="Close"><Icon name="close" size={22} /></Link>
      <Approvals items={approvals} onDone={() => { }} />
      {c && <>
        <div className="qr-who">{d.data.user?.name || 'My Jamii QR'}</div>
        <div className="qr-card-white">
          <QrImage value={c.qrPayload} size={Math.min(300, (typeof window !== 'undefined' ? window.innerWidth : 360) - 90)} dark="#15213B" />
          <div className="qr-code-text">{c.qrCode.replace(/(.{4})/g, '$1 ').trim()}</div>
        </div>
        <div className="qr-steps"><span><b>1</b> Cashier scans</span><span><b>2</b> You approve</span><span><b>3</b> Receipt in the app</span></div>
        {!c.promptsEnabled ? <div className="qr-choose"><b>How do you want to pay?</b><button type="button" className="btn btn-primary" onClick={() => api('/client/settings', { method: 'PATCH', body: { promptsEnabled: true } }).then(d.reload).catch(() => { })}>Prompt my number</button><Link className="btn" to="/wallet">Create a Jamii Wallet</Link></div>
          : (c.waas_status || c.waasStatus) === "active" ? <p>You can pay from your wallet or with an M-Pesa prompt.</p> : <p>You get an M-Pesa prompt on your number. <Link to="/wallet">Create a Jamii Wallet</Link> to pay faster.</p>}
      </>}
    </div>
  );
}

/** Scan a shop's Pay-me QR / table QR / payment link with the camera */
export function ScanToPay() {
  const nav = useNavigate();
  const [err, setErr] = useState(''), [code, setCode] = useState('');
  const typed = (e) => {
    e.preventDefault(); const c = code.trim();
    try { const u = new URL(c); if (u.origin === location.origin || /jamii/i.test(u.host)) { nav(u.pathname.replace(/^\/x\/[^/]+/, '') + u.search); return; } } catch { /* a code, not a link */ }
    const k = c.replace(/[^a-z0-9]/gi, '').toUpperCase(); if (k.length < 5) { setErr('Type the whole code. It is written under the QR.'); return; } nav(`/p/m/${k}`);
  };
  return (
    <Page title="Scan to pay" back="/">
      <TapReader hint="Hold your phone to the shop's Jamii sticker, or scan its QR" onTap={(p) => {
        const text = p.qr || p.tap?.url || p.tap?.text || '';
        try {
          const u = new URL(text, location.origin);
          if (u.origin === location.origin || /jamii/i.test(u.host)) { nav(u.pathname + u.search); return; }
        } catch { /* not a URL */ }
        setErr('That is not a Jamii pay QR. Ask the shop for their Jamii QR.');
      }} />
      <Alert>{err}</Alert>
      <form className="card stack" onSubmit={typed}><Field label="Or type the code under the shop’s QR"><input value={code} onChange={(e) => { setCode(e.target.value); setErr(''); }} placeholder="e.g. M3YB E2D5 J2" autoCapitalize="characters" autoComplete="off" maxLength={300} /></Field><Btn type="submit" disabled={!code.trim()}>Go to payment</Btn></form>
      <Link className="link center" to="/qr">Show my QR instead</Link>
    </Page>
  );
}

// ---------------- Bills ----------------
export function Bills() {
  const d = useAsync(() => api('/w/home'), []);
  const hist = useAsync(() => api('/w/bills/history'), []);
  const params = new URLSearchParams(location.search);
  const [payId, setPayId] = useState(params.get('pay'));
  const [adding, setAdding] = useState(false);
  const bills = d.data?.bills || [];
  return (
    <Page title="Pay bills" back="/">
      {bills.map((b) => (
        <div key={b.id} className={`card bill ${payId === b.id ? 'open' : ''}`}>
          <button className="row between bill-head" onClick={() => setPayId(payId === b.id ? null : b.id)}>
            <span><b>{b.nickname}</b><div className="small muted">{b.kind === 'jamii' ? b.business_name : b.kind === 'utility' ? (d.data.utilities.find((u) => u.code === b.service_code)?.name || b.service_code) : `${b.kind} ${b.paybill}`}{b.account_ref ? ` · ${b.account_ref}` : ''}</div></span>
            <span className="small muted nowrap">{b.last_paid_at ? `Paid ${fmtDate(b.last_paid_at)}` : 'Pay'} <Icon name="chevron" size={16} /></span>
          </button>
          {payId === b.id && <PayBill bill={b} onDone={() => { d.reload(); hist.reload(); }} />}
        </div>
      ))}
      {!bills.length && !adding && <p className="muted center">Save your bills once — school fees, rent, KPLC, water, DStv, land rates — then pay in one tap.</p>}
      {adding ? <AddBill utilities={d.data?.utilities || []} onDone={() => { setAdding(false); d.reload(); }} /> : <Btn onClick={() => setAdding(true)}>+ Add a bill</Btn>}
      <Section title="Recent bill payments">
        <div className="list">{(hist.data?.items || []).map((h) => <div key={h.id} className="list-row"><div>{h.target}{h.account_ref ? ` · ${h.account_ref}` : ''}<div className="small muted">{fmtDate(h.created_at)} · {h.source}{h.result_desc ? ` · ${h.result_desc}` : ''}</div></div><span>{kes(h.amount)} <span className={`pill ${h.status === 'paid' ? 'pill-ok' : h.status === 'failed' ? 'pill-bad' : ''}`}>{h.status}</span></span></div>)}</div>
      </Section>
    </Page>
  );
}
function PayBill({ bill, onDone }) {
  const [amount, setAmount] = useState(String(bill.last_amount || bill.default_amount || ''));
  const [msg, setMsg] = useState({});
  return (
    <div className="stack" style={{ marginTop: 10 }}>
      <input className="big-input" aria-label="Amount" inputMode="decimal" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" />
      <PayWith amount={Number(amount)} start={bill.pay_source === 'mpesa' ? 'me' : undefined} pay={(how) => api(`/w/bills/${bill.id}/pay`, { method: 'POST', body: { amount: Number(amount), source: how.payWith === 'wallet' ? 'wallet' : 'mpesa', payPhone: how.payPhone, network: how.network, pin: how.pin } })}
        onDone={(r, k) => { setMsg({ ok: k === 'wallet' ? 'Paying. The receipt comes here.' : 'Check the phone and enter the PIN. The bill is paid as soon as you do.' }); onDone(); }} />
      <Msg msg={msg} />
      <button className="link small" onClick={async () => { if (confirm('Remove this saved bill?')) { await api(`/w/bills/${bill.id}`, { method: 'DELETE' }); onDone(); } }}>Remove</button>
    </div>
  );
}
function AddBill({ utilities, onDone }) {
  const { f, setF, msg, busy, run, bind } = useForm({ nickname: '', kind: 'utility', serviceCode: utilities[0]?.code || 'KPLC_PREPAID', accountRef: '', paybill: '', defaultAmount: '', merchantId: '', q: '' });
  const [found, setFound] = useState([]);
  useEffect(() => { if (f.kind !== 'jamii' || f.q.length < 2) return undefined; const t = setTimeout(() => api(`/w/billers?q=${encodeURIComponent(f.q)}`).then((r) => setFound(r.items)).catch(() => { }), 300); return () => clearTimeout(t); }, [f.q, f.kind]);
  return (
    <div className="card stack">
      <b>New bill</b>
      <div className="chips">{[['utility', 'KPLC / water / TV'], ['jamii', 'School, county, landlord on Jamii'], ['paybill', 'Paybill'], ['till', 'Till']].map(([k, l]) => <button key={k} className={`chip ${f.kind === k ? 'on' : ''}`} onClick={() => setF({ ...f, kind: k })}>{l}</button>)}</div>
      {f.kind === 'utility' && <Field label="Service"><select {...bind('serviceCode')}>{utilities.map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</select></Field>}
      {f.kind === 'jamii' && <>
        <Field label="Search the business"><input {...bind('q')} placeholder="e.g. Sunrise Academy, Nairobi County" /></Field>
        <div className="list">{found.map((m) => <button key={m.id} className={`list-row ${f.merchantId === m.id ? 'on' : ''}`} onClick={() => setF({ ...f, merchantId: m.id, nickname: f.nickname || m.business_name })}><span>{m.business_name} {m.verified && '✓'}</span><span className="small">{f.merchantId === m.id ? 'Selected' : m.kind}</span></button>)}</div>
      </>}
      {['paybill', 'till'].includes(f.kind) && <Field label={f.kind === 'till' ? 'Till number' : 'Paybill number'}><input inputMode="numeric" {...bind('paybill')} /></Field>}
      {f.kind !== 'till' && <Field label={f.kind === 'utility' ? 'Meter / account / phone number' : 'Account number (admission no., plot no., house no.)'}><input {...bind('accountRef')} /></Field>}
      <Field label="Name it"><input {...bind('nickname')} placeholder="e.g. Home tokens, Brian's fees" /></Field>
      <Field label="Usual amount (optional)"><input type="number" {...bind('defaultAmount', 'number')} /></Field>
      <Btn loading={busy} onClick={() => run(async () => {
        await api('/w/bills', {
          method: 'POST', body: {
            nickname: f.nickname, kind: f.kind, serviceCode: f.kind === 'utility' ? f.serviceCode : undefined, merchantId: f.merchantId || undefined,
            accountRef: f.accountRef || undefined, paybill: f.paybill || undefined, defaultAmount: f.defaultAmount ? Number(f.defaultAmount) : undefined
          }
        });
        onDone();
      })}>Save bill</Btn>
      <Msg msg={msg} />
    </div>
  );
}

// ---------------- Wallet ----------------
// ---------------- Temporary collections ----------------
export function Collect() {
  const d = useAsync(() => api('/w/home'), []);
  const { f, msg, busy, run, bind } = useForm({ title: '', amount: '', endsOn: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10), description: '' });
  const [made, setMade] = useState(null);
  const walletOn = d.data?.client?.waas_status === 'active';
  return (
    <Page title="Collect money" back="/">
      <p className="small">For a group trip, a funeral, a birthday, a chama top-up. People scan your QR or open your link and pay. Money goes straight into your own Jamii Wallet.</p>
      {!walletOn && d.data && <Alert kind="info">Open your free wallet first: <Link to="/wallet" className="link">Wallet</Link></Alert>}
      {(d.data?.collections || []).map((c) => (
        <div key={c.id} className="card stack">
          <div className="row between"><b>{c.title}</b><span className={`pill ${c.status === 'active' ? 'pill-ok' : ''}`}>{c.status}</span></div>
          <div className="small">{kes(c.raised)} from {c.payers} people · ends {fmtDate(c.expires_at)}</div>
          {c.status === 'active' && <><QrImage value={`${d.data.collectionBase}${c.till_code}?s=${c.session_id}`} size={150} />
            <div className="row gap"><a className="btn btn-ghost btn-small" href={`https://wa.me/?text=${encodeURIComponent(`${c.title}: pay here ${d.data.collectionBase}${c.till_code}?s=${c.session_id}`)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>
              <button className="link small" onClick={async () => { await api(`/w/collections/${c.id}/close`, { method: 'POST' }); d.reload(); }}>Close</button></div></>}
          <CollectionPayers id={c.id} />
        </div>
      ))}
      {walletOn && (
        <div className="card stack">
          <b>New collection</b>
          <Field label="What for?"><input {...bind('title')} placeholder="e.g. Class of 2015 reunion" /></Field>
          <div className="row gap"><Field label="Amount each (empty = any)"><input type="number" {...bind('amount', 'number')} /></Field><Field label="Ends"><input type="date" {...bind('endsOn')} /></Field></div>
          <Btn loading={busy} onClick={() => run(async () => { const r = await api('/w/collections', { method: 'POST', body: { title: f.title, amount: f.amount ? Number(f.amount) : null, endsOn: f.endsOn, description: f.description || undefined } }); setMade(r); d.reload(); return 'Ready to share'; })}>Create</Btn>
          {made && <input aria-label="Link" readOnly value={made.url} onFocus={(e) => e.target.select()} />}
          <Msg msg={msg} />
        </div>
      )}
    </Page>
  );
}
function CollectionPayers({ id }) {
  const [open, setOpen] = useState(false);
  const d = useAsync(() => (open ? api(`/w/collections/${id}`) : Promise.resolve(null)), [open]);
  return <details onToggle={(e) => setOpen(e.target.open)}><summary className="small">Who paid</summary>
    <div className="list">{(d.data?.payers || []).map((p, k) => <div key={k} className="list-row"><span className="small">{p.name || p.phone}</span><span>{kes(p.paid_amount)}</span></div>)}</div></details>;
}

export function CollectionLink() { const { id } = useParams(); return <Link to={`/collect#${id}`}>Open</Link>; }