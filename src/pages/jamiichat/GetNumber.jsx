/**
 * /chat/number: a free number of your own, call credit and minutes.
 * Without a number: type any SIM number → prove it once → choose an ending → done.
 * With one: the number, what is left, and what can be bought. Nothing is sold while calls to normal phones are closed.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, kes } from '../../api.js';
import Agree, { useAgree } from '../../components/Agree.jsx';
import { ShareSheet, Sheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { useDo } from '../services/kit.jsx';
import './phone.css';

const post = (path, body = {}) => api(path, { method: 'POST', body }), digits = (s) => s.replace(/\D/g, ''), newKey = () => `k-${crypto.randomUUID()}`;
const days = (n) => (n === 1 ? '1 day' : `${n} days`);

function Choose({ d, onDone, onBack }) {
  const [sim, setSim] = useState(d.number?.sim || d.sim), [x, setX] = useState(null), [want, setWant] = useState(''), [pick, setPick] = useState(null), [sent, setSent] = useState(null), [code, setCode] = useState(''), go = useDo(), run = useRef(0);
  const ready = digits(sim).length >= 9;
  useEffect(() => { // new ideas while the person types
    const me = ++run.current; if (!ready) { setX(null); return undefined; }
    const t = setTimeout(() => api(`/phone/ideas?sim=${encodeURIComponent(sim)}&want=${want}`).then((r) => { if (me === run.current) { setX(r); setPick((p) => r.ideas.find((i) => i.tail === p?.tail) || r.ideas[0] || null); } }).catch((e) => { if (me === run.current) setX({ error: e.message, ideas: [] }); }), 250);
    return () => clearTimeout(t);
  }, [sim, want, ready]);
  const take = () => go(() => post('/phone/number', { sim, tail: pick.tail }), { done: (r) => onDone(r.show) });
  const next = () => (x.proved ? take() : go(() => post('/phone/link/start', { number: sim }), { done: (r) => { setSent(r); setCode(r.devCode || ''); } }));
  const prove = () => go(async () => { await post('/phone/link/confirm', { number: sim, code }); return post('/phone/number', { sim, tail: pick.tail }); }, { done: (r) => onDone(r.show) });
  return <div className="nb">
    <section className="nb-sim" aria-live="polite"><small>Ji Chat</small><b>{pick?.show || `${d.series} ••• •••`}</b><span>Free. Rings in Ji Chat.</span></section>
    {!sent ? <section className="card stack">
      <Field label="Your number now" hint="Safaricom, Airtel, Telkom or any other Kenyan SIM. It keeps working as before."><input inputMode="tel" autoComplete="tel" value={sim} onChange={(e) => setSim(e.target.value.replace(/[^\d+\s]/g, '').slice(0, 16))} /></Field>
      {x?.error && <Alert>{x.error}</Alert>}
      {x && !x.error && <><b>Choose your new number</b><div className="nb-ideas" role="radiogroup" aria-label="Your new number">{x.ideas.map((i) => <button key={i.tail} type="button" role="radio" aria-checked={pick?.tail === i.tail} className={pick?.tail === i.tail ? 'on' : ''} onClick={() => setPick(i)}>{i.show}</button>)}</div>
        {!x.ideas.length && <p className="muted">{x.taken ? 'Somebody has this one. Try another ending.' : 'No free number with this ending.'}</p>}
        <Field label="Or choose the last digits"><input inputMode="numeric" value={want} maxLength={6} onChange={(e) => setWant(digits(e.target.value).slice(0, 6))} placeholder="e.g. 2027" /></Field></>}
      {go.ui}<Btn loading={go.busy} disabled={!pick || !x || !!x.error} onClick={next}>{x && !x.proved ? 'Send me a code' : `Take ${pick?.show || 'this number'}`}</Btn>{x && !x.proved && !x.error && <small className="muted">We send a code to the WhatsApp of {x.sim}, so nobody else can use your number.</small>}
      {(!d.open || d.practice) && <small className="muted">It works with everybody on Jamii today. Normal phones open later.</small>}
      {onBack && <button type="button" className="link" onClick={onBack}>Keep the number I have</button>}
    </section> : <section className="card stack">
      <Field label={`Code sent to ${x.sim} on WhatsApp`} hint={sent.devCode ? 'Test mode: the code is filled in for you.' : undefined}><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(digits(e.target.value))} autoFocus /></Field>
      {go.ui}<Btn loading={go.busy} disabled={code.length !== 6} onClick={prove}>Take {pick.show}</Btn><button type="button" className="link" onClick={() => { setSent(null); go.clear(); }}>Use another number</button></section>}
  </div>;
}

const Closed = ({ d, go }) => <section className="card nb-soon"><Icon name="clock" size={22} /><span className="grow"><b>Normal phones: opening soon</b><small className="muted">Today your number works free with everybody on Jamii. Calling and being called by normal phones starts when our phone company is connected; it may give us other first digits than {d.series}, but your last 6 stay. We sell nothing before that.</small></span>
  <Btn variant={d.want ? 'ghost' : 'primary'} loading={go.busy} onClick={() => go(() => post('/phone/want', { on: !d.want }))}>{d.want ? 'We will tell you' : 'Tell me'}</Btn></section>;

export default function GetNumber() {
  const a = useAsync(() => api('/phone/shop'), []), d = a.data, [change, setChange] = useState(false), [share, setShare] = useState(false), [load, setLoad] = useState(null), [buy, setBuy] = useState(null), [ok, setOk] = useState(''), go = useDo(a.reload), pay = useDo(a.reload), [agreed, setAgreed] = useAgree('pay');
  if (!d) return <Page title="My number" subtitle="Ji Chat" back="/chat/calls">{a.error ? <Alert>{a.error}</Alert> : <div className="tc-skel-list"><div /><div /></div>}</Page>;
  if (!d.number || change) return <Page title={change ? 'Change my number' : 'Get a free number'} subtitle="Ji Chat" back="/chat/calls"><Choose d={d} onBack={change ? () => setChange(false) : null} onDone={(show) => { setChange(false); setOk(`${show} is yours`); a.reload(); }} /></Page>;
  const link = `${window.location.origin}/chat/dial?n=${encodeURIComponent(d.number.show)}`, dead = !d.open;
  const needs = !d.wallet ? <Alert kind="info">Open your Jamii Wallet first. <Link to="/wallet">Open it</Link></Alert> : !d.verified ? <Alert kind="info">Verify your name first, so you can call normal phones. <Link to="/wallet">Verify</Link></Alert> : null;
  const doLoad = () => pay((pin) => post('/phone/credit/load', { amount: Number(load.amount), key: load.key, pin }), { pay: `Load ${kes(Number(load.amount))} call credit from your wallet`, done: () => { setOk(`${kes(Number(load.amount))} call credit is ready`); setLoad(null); a.reload(); } });
  const doBuy = () => pay((pin) => post('/phone/packs/buy', { id: buy.p.id, key: buy.key, to: buy.other ? buy.to : undefined, pin }), { pay: `${kes(buy.p.price)} for ${buy.p.same} minutes`, done: (r) => { setOk(buy.other ? `Minutes sent to ${r.name || buy.to}` : `${buy.p.same} minutes are ready`); setBuy(null); a.reload(); } });
  return <Page title="My number" subtitle="Ji Chat" back="/chat/calls"><div className="nb">
    <section className="nb-sim"><small>Ji Chat</small><b>{d.number.show}</b><span>{d.number.sim ? `Made from ${d.number.sim}` : 'Free. Rings in Ji Chat.'}</span></section>
    <div className="nb-acts"><button type="button" onClick={async () => { try { await navigator.clipboard.writeText(digits(d.number.show)); setOk('Number copied'); } catch { setShare(true); } }}><Icon name="copy" size={20} />Copy</button><button type="button" onClick={() => setShare(true)}><Icon name="share" size={20} />Share</button><Link to="/chat/dial"><Icon name="call" size={20} />Call</Link><Link to="/chat/numbers"><Icon name="mic" size={20} />Voicemail</Link></div>
    <Alert kind="ok">{ok}</Alert>{go.ui}
    {dead && <Closed d={d} go={go} />}{d.practice && <p className="small muted">Practice: test money only, and no real phone rings.</p>}
    <section className="nb-left"><div><small>Call credit</small><b>{kes(d.credit)}</b>{!dead && <Btn variant="ghost" onClick={() => { setOk(''); setLoad({ amount: '50', key: newKey() }); }}>Load credit</Btn>}{d.credit > 0 && <button type="button" className="link" onClick={() => go(() => post('/phone/credit/back'), { done: (r) => { setOk(`${kes(r.back)} is back in your wallet`); a.reload(); } })}>Move it back to my wallet</button>}</div>
      <div><small>Minutes</small>{d.bundles.length ? d.bundles.map((b) => <span key={b.id}><b>{b.same} min</b><small>to {d.network}, or {b.other} to other networks. Until {new Date(b.until).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></span>) : <b>0 min</b>}</div></section>
    <section className="stack"><h3>Minutes</h3>{d.packs.map((p) => <button key={p.id} type="button" className="nb-pack" disabled={dead} onClick={() => { setOk(''); setBuy({ p, other: false, to: '', key: newKey() }); }}><span className="nb-price">{kes(p.price)}</span><span className="grow"><b>{p.same} min to {d.network}</b><small>{p.other > 0 ? `or ${p.other} min to other networks` : `${d.network} only`} · {days(p.days)}</small></span><em>{dead ? 'Soon' : 'Buy'}</em></button>)}<small className="muted">Calls use your minutes first, then call credit. You pay by the second. No monthly fee.</small></section>
    <button type="button" className="link" onClick={() => { setOk(''); setChange(true); }}>Change my number</button>
  </div>
    {share && <ShareSheet title="My Ji Chat number" text={`Call me free on Ji Chat: ${d.number.show}`} url={link} onClose={() => setShare(false)} />}
    {load && <Sheet title="Load call credit" onClose={() => { setLoad(null); pay.clear(); }}><div className="stack ph-set">{needs}<div className="nb-ideas">{['20', '50', '100', '250', '500', '1000'].map((n) => <button key={n} type="button" className={load.amount === n ? 'on' : ''} onClick={() => setLoad({ ...load, amount: n })}>{kes(Number(n))}</button>)}</div>
      <Field label="Another amount (KES)" hint={`In your wallet: ${kes(d.balance)}`}><input inputMode="numeric" value={load.amount} onChange={(e) => setLoad({ ...load, amount: digits(e.target.value).slice(0, 4) })} /></Field>{Number(load.amount) > d.balance && <Link to="/wallet" className="link">Add money to my wallet</Link>}<Agree ok={agreed} set={setAgreed} to="/terms#wallet" />{pay.ui}<Btn loading={pay.busy} disabled={!!needs || Number(load.amount) < 5 || !agreed} onClick={doLoad}>Load {kes(Number(load.amount) || 0)}</Btn><small className="muted">What you do not use can go back to your wallet at any time.</small></div></Sheet>}
    {buy && <Sheet title={`${buy.p.same} minutes, ${kes(buy.p.price)}`} onClose={() => { setBuy(null); pay.clear(); }}><div className="stack ph-set">{!buy.other && needs}<p>{buy.p.same} minutes to {d.network}{buy.p.other > 0 ? `, or ${buy.p.other} minutes to other networks. You can mix them.` : '.'} Use them within {days(buy.p.days)}; after that they end.</p>
      <div className="chips"><button type="button" className={`chip ${buy.other ? '' : 'on'}`} onClick={() => setBuy({ ...buy, other: false })}>For me</button><button type="button" className={`chip ${buy.other ? 'on' : ''}`} onClick={() => setBuy({ ...buy, other: true })}>For somebody else</button></div>
      {buy.other && <Field label="Their number" hint="Their Jamii number, or the SIM number they use on Jamii."><input inputMode="tel" value={buy.to} onChange={(e) => setBuy({ ...buy, to: e.target.value.slice(0, 16) })} placeholder={`${d.series} 123 456`} /></Field>}
      {buy.p.price > d.balance && <Alert kind="info">Your wallet has {kes(d.balance)}. <Link to="/wallet">Add money</Link></Alert>}<Agree ok={agreed} set={setAgreed} to="/terms#wallet" />{pay.ui}<Btn loading={pay.busy} disabled={!!(buy.other ? !d.wallet || digits(buy.to).length < 9 : needs) || !agreed} onClick={doBuy}>Pay {kes(buy.p.price)}</Btn></div></Sheet>}
  </Page>;
}
