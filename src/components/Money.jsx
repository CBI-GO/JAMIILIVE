/**
 * Money parts used all over the app.
 *   MoneyList   rows of wallet activity (person, business, admin)
 *   PayWith     my wallet, my number or another number; asks for the PIN when it is needed
 *   PinPad      big keys for a PIN        Waiting   waits until it is paid
 */
import Agree, { useAgree } from './Agree.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, kes } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';
import { Alert, Btn, Field, feedback, useAsync } from './ui.jsx';

const ICON = { topup: 'plus', received: 'plus', request: 'plus', payment: 'bag', send: 'send', bill: 'bolt', refund: 'receipt', hold: 'lock', check: 'shield', unmatched: 'help' };
export const STATE = { success: 'Done', pending: 'Waiting', failed: 'Not paid' };
export function MoneyRow({ x, to, admin }) {
  const who = admin ? [x.from, x.from_phone].filter(Boolean).join(' · ') : x.incoming ? x.from : null;
  return (
    <Link to={to || `/receipt/${x.id}`} className={`money-row ${x.status}`}>
      <span className="money-ico"><Icon name={ICON[x.kind] || 'receipt'} size={20} /></span>
      <span className="grow"><b>{x.title}</b><span className="small muted">{[x.type, who, fmtDate(x.done_at || x.created_at)].filter(Boolean).join(' · ')}</span>{x.status === 'failed' && x.why && <span className="small bad-text">{x.why}</span>}</span>
      <span className="right"><b className={x.status === 'success' && x.incoming ? 'money-in' : ''}>{x.status === 'success' ? (x.incoming ? '+' : '−') : ''}{kes(x.amount)}</b>{x.status !== 'success' && <span className={`pill pill-${x.status === 'pending' ? 'wait' : 'bad'}`}>{STATE[x.status]}</span>}</span>
    </Link>
  );
}
/** path: an endpoint that answers { items, next }. Pages with `before`. */
export default function MoneyList({ path, empty, admin, link, refresh = 0 }) {
  const sep = path.includes('?') ? '&' : '?', first = useAsync(() => api(path), [path, refresh]), [more, setMore] = useState({ for: '', items: [], next: undefined }), [busy, setBusy] = useState(false);
  const key = `${path}|${refresh}`, extra = more.for === key ? more : { items: [], next: undefined }, items = [...(first.data?.items || []), ...extra.items], next = extra.next === undefined ? first.data?.next : extra.next;
  const load = async () => { setBusy(true); try { const r = await api(`${path}${sep}before=${next}`); setMore({ for: key, items: [...extra.items, ...r.items], next: r.next }); } catch { /* try again */ } finally { setBusy(false); } };
  return (
    <div className="money-list">
      {first.error && <Alert>{first.error}</Alert>}
      {first.loading && !first.data && <p className="muted small">Loading…</p>}
      {first.data && !items.length && <p className="muted">{empty || 'Nothing here yet.'}</p>}
      {items.map((x) => <MoneyRow key={x.id} x={x} admin={admin} to={link?.(x)} />)}
      {next && <Btn variant="ghost" loading={busy} onClick={load}>Show older</Btn>}
    </div>
  );
}

// ---------------- pay with: my wallet, my number, or another number ----------------
export const local = (p) => (p || '').replace(/^254/, '0');
const guess = (p) => { const n = (p || '').replace(/\D/g, '').replace(/^(254|0)/, ''); return /^(73|78|10|75[0-6]|762)/.test(n) ? '63903' : /^77/.test(n) ? '63907' : '63902'; };
const goodPhone = (p) => /^(254|0)?[17]\d{8}(0[2-9]|10)?$/.test((p || '').replace(/\D/g, ''));
const last = () => { try { return localStorage.getItem('tt_other_phone') || ''; } catch { return ''; } };
const keep = (p) => { try { localStorage.setItem('tt_other_phone', p); } catch { /* private mode */ } };

// this part can stand inside another form: Enter must not send that form
const noEnter = (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); };
/** Big number keys. Used for my own PIN, and for a child's PIN on the cashier's phone. */
export function PinPad({ title = 'Enter your Jamii PIN', sub, err, busy, onPin, onCancel, min = 4 }) {
  const [pin, setPin] = useState(''), add = (n) => setPin((p) => (p + n).slice(0, 6));
  useEffect(() => { if (err) setPin(''); }, [err]);
  useEffect(() => { const k = (e) => { if (e.target.tagName === 'INPUT') return; if (/^\d$/.test(e.key)) add(e.key); if (e.key === 'Backspace') setPin((p) => p.slice(0, -1)); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, []);
  return (
    <div className="pinp" role="group" aria-label={title}>
      <b className="pinp-t">{title}</b>{sub && <p>{sub}</p>}
      <div className={`pinp-d ${err ? 'bad' : ''}`} aria-label={`${pin.length} numbers typed`}>{Array.from({ length: Math.max(min, pin.length) }, (_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}</div>
      <p className="pinp-e" role="alert">{err}</p>
      <div className="pinp-k">{[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => <button key={n} type="button" onClick={() => add(String(n))}>{n}</button>)}<button type="button" className="s" onClick={() => (pin ? setPin(pin.slice(0, -1)) : onCancel?.())}>{pin ? 'Clear' : 'Cancel'}</button><button type="button" onClick={() => add('0')}>0</button><button type="button" className="ok" disabled={pin.length < min || busy} onClick={() => onPin(pin)}>{busy ? <span className="spinner" /> : 'OK'}</button></div>
    </div>
  );
}

/** Network of another number: chosen by the number, and can be changed. */
function Other({ phone, setPhone, net, setNet }) {
  return <div className="pw-o"><input inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" aria-label="Number that gets the prompt" /><div className="pw-n" role="radiogroup" aria-label="Network">{[['63902', 'M-Pesa'], ['63903', 'Airtel Money'], ['63907', 'T-Kash']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={net === k} className={net === k ? 'on' : ''} onClick={() => setNet(k)}>{l}</button>)}</div></div>;
}
/** Who gets the prompt: me or another number. `value` = { payPhone, network } or {} for my own number. */
export function WhichNumber({ mine, onChange }) {
  const [other, setOther] = useState(false), [phone, setP] = useState(last), [net, setN] = useState(() => guess(last())), tell = (o, p, n) => onChange(o ? { payPhone: p, network: n, ok: goodPhone(p) } : { ok: true });
  return <div className="pw"><button type="button" role="radio" aria-checked={!other} className={`pw-c ${other ? '' : 'on'}`} onClick={() => { setOther(false); tell(false); }}><span className="pw-i g"><Icon name="phone" size={21} /></span><span><b>My number</b><small>{local(mine)}</small></span><i /></button>
    <button type="button" role="radio" aria-checked={other} className={`pw-c ${other ? 'on' : ''}`} onClick={() => { setOther(true); tell(true, phone, net); }}><span className="pw-i v"><Icon name="users" size={21} /></span><span><b>Another number</b><small>They enter their own M-Pesa PIN</small></span><i /></button>
    {other && <Other phone={phone} setPhone={(p) => { setP(p); setN(guess(p)); tell(true, p, guess(p)); }} net={net} setNet={(n) => { setN(n); tell(true, phone, n); }} />}</div>;
}
/**
 * The same choice everywhere money is paid. `pay(how)` sends it: how = { payWith: 'wallet' | 'phone', payPhone, network, pin }.
 * Asks for the PIN only when the server wants it, and says how much is missing when the wallet is short.
 */
export function PayWith({ amount, pay, onDone, label, disabled, start, terms = '' }) {
  const [agreed, setAgreed] = useAgree('pay');
  const { user } = useAuth(), home = useAsync(() => api('/w/home'), []), c = home.data?.client, has = home.data?.balance, open = c?.waas_status === 'active', short = open && has != null && amount > 0 && has < amount ? Math.ceil((amount - has) * 100) / 100 : 0;
  const [pick, setPick] = useState(start || null), [phone, setPhone] = useState(last), [net, setNet] = useState(() => guess(last())), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ask, setAsk] = useState(false), [pinErr, setPinErr] = useState('');
  const now = pick || (home.data ? (open && !short && c.pay_source !== 'mpesa' ? 'wallet' : 'me') : 'me'), mine = c?.pay_phone || c?.phone || user?.phone, choose = (k) => { setPick(k); setErr(''); };
  const go = async (pin) => {
    setBusy(true); setErr(''); setPinErr('');
    try {
      if (now === 'other') keep(phone);
      const r = await pay(now === 'wallet' ? { payWith: 'wallet', pin } : now === 'other' ? { payWith: 'phone', payPhone: phone, network: net } : { payWith: 'phone', payPhone: local(mine) });
      setAsk(false); onDone?.(r, now);
    } catch (e) {
      if (e.code === 'MY_PIN') setAsk(true); else if (e.code === 'MY_PIN_WRONG' || e.code === 'PIN_LOCKED') { setAsk(true); setPinErr(e.message); } else { setAsk(false); if (e.code === 'LOW_BALANCE') { home.reload(); setPick('me'); } setErr(e.code === 'LOW_BALANCE' ? `${e.message} Choose a number to get the prompt, or add money.` : e.message); }
    } finally { setBusy(false); }
  };
  if (ask) return <PinPad sub={amount > 0 ? `To pay ${kes(amount)} from your wallet` : null} err={pinErr} busy={busy} onPin={go} onCancel={() => setAsk(false)} />;
  const card = (k, icon, tone, title, sub, off) => <button type="button" role="radio" aria-checked={now === k} disabled={off} className={`pw-c ${now === k ? 'on' : ''}`} onClick={() => choose(k)}><span className={`pw-i ${tone}`}><Icon name={icon} size={21} /></span><span><b>{title}</b><small>{sub}</small></span><i /></button>;
  return (
    <div className="pw" role="radiogroup" aria-label="Pay with" onKeyDown={noEnter}>
      {open ? card('wallet', 'wallet', 'o', 'Jamii Wallet', has == null ? 'Your balance does not show now' : short ? `You have ${kes(has)}. ${kes(short)} is missing` : `You have ${kes(has)}`, !!short)
        : home.data && <Link to="/wallet" className="pw-c"><span className="pw-i o"><Icon name="wallet" size={21} /></span><span><b>Jamii Wallet</b><small>Open it free and pay in one tap</small></span><Icon name="chevron" size={18} /></Link>}
      {short > 0 && <Link to={`/wallet?add=${Math.ceil(short)}`} className="pw-add">Add {kes(Math.ceil(short))} to my wallet</Link>}
      {card('me', 'phone', 'g', c?.pay_phone ? 'My prompt number' : 'My number', `Prompt on ${local(mine)}`)}
      {card('other', 'users', 'v', 'Another number', 'Somebody else gets the prompt and pays')}
      {now === 'other' && <Other phone={phone} setPhone={(p) => { setPhone(p); setNet(guess(p)); }} net={net} setNet={setNet} />}
      <Agree ok={agreed} set={setAgreed} to={`/terms${terms || '#wallet'}`} />
      <Alert>{err}</Alert>
      <Btn type="button" className="btn-lg" loading={busy} disabled={disabled || !agreed || !(amount > 0) || (now === 'other' && !goodPhone(phone))} onClick={() => go()}>{label || 'Pay'} {amount > 0 ? kes(amount) : ''}</Btn>
    </div>
  );
}
/** Waits for the end of something: `look()` gives { done, ok, why }. */
export function Waiting({ look, text, onOk, onBack, okText = 'Paid' }) {
  const [x, setX] = useState(null), fn = useRef(look), ok = useRef(onOk); fn.current = look; ok.current = onOk;
  useEffect(() => { let stop = false, n = 0, t = 0; const tick = async () => { try { const r = await fn.current(); if (stop) return; if (r.done) { setX(r); feedback(r.ok); if (r.ok) ok.current?.(r); return; } } catch { /* try again */ } if (!stop && ++n < 110) t = setTimeout(tick, 2000); else if (!stop) setX({ done: true, ok: false, why: 'No answer yet. Look in Activity in a few minutes.' }); }; t = setTimeout(tick, 1200); return () => { stop = true; clearTimeout(t); }; }, []);
  if (!x) return <div className="wt" role="status"><span className="spinner" /><b>{text || 'Check the phone and enter the PIN'}</b><small>This screen changes by itself.</small></div>;
  return <div className={`wt ${x.ok ? 'ok' : 'bad'}`} role="status"><span className="wt-i"><Icon name={x.ok ? 'check' : 'close'} size={34} /></span><b>{x.ok ? okText : 'Not paid'}</b>{!x.ok && <small>{x.why}</small>}{!x.ok && onBack && <Btn onClick={onBack}>Try again</Btn>}</div>;
}
export const paymentEnd = (id) => async () => { const p = (await api(`/w/payments/${id}`)).payment; return { done: ['SUCCESS', 'FAILED', 'TIMEOUT'].includes(p.status), ok: p.status === 'SUCCESS', why: p.result_desc || 'Nobody answered the prompt.' }; };