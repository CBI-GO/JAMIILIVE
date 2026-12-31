/**
 * Jamii SIM, PRACTICE: how joining with a Jamii SIM or eSIM will work. Only for the owner and the people they choose.
 *   /sim         join step by step, then my SIM: eSIM QR, PUK, block it, everything that happened to it
 *   /sim/care    customer care: a code from the person's second number opens their SIM for 15 minutes
 *   /admin/sim   the owner: who may practise, how far people came, and whether real ID photos may be sent
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Sheet } from '../components/Engage.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Field, Page, QrImage, useAsync } from '../components/ui.jsx';
import { useDo } from './services/kit.jsx';
import './sim.css';

const post = (path, body = {}) => api(path, { method: 'POST', body }), digits = (s) => s.replace(/\D/g, '');
const when = (t) => new Date(t).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** Runs a step, then loads the page's data again (unless quiet). */
function useGo(reload) {
  const g = useDo(), f = (fn, o = {}) => g(fn, { title: 'Your PIN', ...o, done: async (r) => { o.done?.(r); if (!o.quiet) await reload?.(); } });
  f.busy = g.busy; f.ui = g.ui; return f;
}
const Practice = () => <p className="sm-try"><Icon name="info" size={18} /> Practice. It is not a real line and cannot make real calls.</p>;
const WHAT = { made: 'SIM made', codes: 'PUK and QR shown', blocked: 'SIM blocked', unblocked: 'SIM opened again', renewed: 'New codes made', asked: 'Customer care asked for a code', opened: 'Customer care opened this SIM' };
const Log = ({ items }) => <section className="card sm-log"><b>What happened</b>{items.map((l) => <div key={l.id}><span className="grow">{WHAT[l.what]}{l.by && <small> · {l.by}</small>}{l.why && <small className="why">{l.why}</small>}</span><time>{when(l.at)}</time></div>)}</section>;
/** A drawn sample ID card: nobody real. */
const IdCard = ({ p, bad }) => <svg viewBox="0 0 160 100" className={`sm-id ${bad ? 'blur' : ''}`} aria-hidden="true"><rect width="160" height="100" rx="9" fill="#E7F0E4" /><rect width="160" height="18" rx="9" fill="#15803D" /><text x="80" y="13" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#fff">SAMPLE ID CARD</text><rect x="10" y="28" width="38" height="48" rx="4" fill="#C9D9C4" /><circle cx="29" cy="45" r="9" fill="#7A5236" /><path d="M14 76c1-13 7-18 15-18s14 5 15 18z" fill="#334155" /><text x="58" y="42" fontSize="9.5" fontWeight="700" fill="#111827">{p.name}</text><text x="58" y="58" fontSize="9.5" fill="#111827">{p.id}</text><rect x="58" y="68" width="70" height="4" rx="2" fill="#A9BFA3" /><rect x="58" y="77" width="48" height="4" rx="2" fill="#A9BFA3" /></svg>;
const STEPS = ['kind', 'number', 'card', 'id', 'second', 'finish'], TITLE = { kind: 'Get a Jamii SIM', number: 'Choose your number', card: 'Your SIM card', id: 'Check your ID', second: 'Your second number', finish: 'Your account', ready: 'My Jamii SIM' };

function Kind({ go }) {
  const [adult, setAdult] = useState(false), pick = (kind) => go(() => post('/sim/start', { kind, adult: true }));
  return <><label className="su-to sm-check"><input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} /><span>I am 18 or older</span></label>
    <button type="button" className="sm-kind" disabled={!adult || go.busy} onClick={() => pick('esim')}><Icon name="phone" size={26} /><span className="grow"><b>New eSIM</b><small>Nothing to put in the phone. Scan a QR code.</small></span><Icon name="chevron" size={20} /></button>
    <button type="button" className="sm-kind" disabled={!adult || go.busy} onClick={() => pick('card')}><Icon name="idcard" size={26} /><span className="grow"><b>I have a Jamii SIM card</b><small>From a shop or an agent. We match it with you.</small></span><Icon name="chevron" size={20} /></button></>;
}
function Choose({ d, go }) {
  const [want, setWant] = useState(''), [res, setRes] = useState(null), [pick, setPick] = useState(d.ideas[0]), ideas = res && !res.free ? res.ideas : d.ideas, left = res?.left ?? d.sim.left;
  const look = () => go(() => post('/sim/try', { tail: want }), { done: (r) => { setRes(r); setPick(r.free ? { tail: r.tail, show: r.show } : r.ideas[0]); }, quiet: true });
  return <><section className="sm-card" aria-live="polite"><small>Jamii SIM</small><b>{pick?.show || `${d.series} ••• •••`}</b></section>
    <form className="sm-find" onSubmit={(e) => { e.preventDefault(); look(); }}><Field label="The last 6 digits you want" hint={`${left} ${left === 1 ? 'try' : 'tries'} left today`}><input inputMode="numeric" value={want} maxLength={6} onChange={(e) => setWant(digits(e.target.value))} placeholder="123456" /></Field><Btn type="submit" variant="ghost" disabled={want.length !== 6 || left < 1} loading={go.busy}>Look</Btn></form>
    {res && <Alert kind={res.free ? 'ok' : 'info'}>{res.free ? `${res.show} is free` : `${res.show} belongs to somebody. These are free:`}</Alert>}
    {!res?.free && <div className="sm-ideas" role="radiogroup" aria-label="Free numbers">{ideas.map((i) => <button key={i.tail} type="button" role="radio" aria-checked={pick?.tail === i.tail} className={pick?.tail === i.tail ? 'on' : ''} onClick={() => setPick(i)}>{i.show}</button>)}</div>}
    <Btn className="btn-lg" disabled={!pick} loading={go.busy} onClick={() => go(() => post('/sim/number', { tail: pick.tail }))}>Take {pick?.show}</Btn></>;
}
function Card({ d, go }) {
  const [card, setCard] = useState(''), [cam, setCam] = useState(false), can = 'BarcodeDetector' in window;
  return <><p className="sm-lead">Type the long number printed on the SIM card{can ? ', or scan its lines' : ''}.</p><Field label="Card number" hint="18 to 20 digits, starts with 89254"><input inputMode="numeric" value={card} maxLength={26} onChange={(e) => setCard(digits(e.target.value).replace(/(\d{4})(?=\d)/g, '$1 '))} /></Field>
    {can && <Btn variant="ghost" onClick={() => setCam(true)}><Icon name="scan" size={20} /> Scan the card</Btn>}<button type="button" className="link" onClick={() => setCard(d.practiceCard.replace(/(\d{4})(?=\d)/g, '$1 '))}>Use a practice card</button>
    <Btn className="btn-lg" disabled={digits(card).length < 18} loading={go.busy} onClick={() => go(() => post('/sim/card', { card }))}>Match the card</Btn>{cam && <ScanCard onClose={() => setCam(false)} onFound={(n) => { setCard(n); setCam(false); }} />}</>;
}
function ScanCard({ onFound, onClose }) {
  const v = useRef(null), [err, setErr] = useState('');
  useEffect(() => { let stream, on = true, t; (async () => { try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); if (!on) { stream.getTracks().forEach((x) => x.stop()); return; } v.current.srcObject = stream; await v.current.play(); const bd = new window.BarcodeDetector({ formats: ['code_128', 'code_39', 'itf', 'qr_code', 'data_matrix'] }); const tick = async () => { if (!on) return; const hit = (await bd.detect(v.current).catch(() => [])).map((x) => digits(x.rawValue)).find((n) => n.length >= 18 && n.length <= 20); if (hit) onFound(hit); else t = setTimeout(tick, 300); }; tick(); } catch { setErr('The camera did not open. Type the number.'); } })(); return () => { on = false; clearTimeout(t); stream?.getTracks().forEach((x) => x.stop()); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Sheet title="Scan the card" onClose={onClose}><Alert>{err}</Alert><video ref={v} playsInline muted className="sm-cam" /></Sheet>;
}
function IdCheck({ d, go }) {
  const [pick, setPick] = useState(d.samples[0].key);
  return <><p className="sm-lead">The real check takes a photo of both sides of your ID and a selfie. Here you use a sample person. The camera stays off and no photo is saved.</p>
    <div className="sm-ids" role="radiogroup" aria-label="Sample person">{d.samples.map((p) => <button key={p.key} type="button" role="radio" aria-checked={pick === p.key} className={pick === p.key ? 'on' : ''} onClick={() => setPick(p.key)}><IdCard p={p} bad={p.key === 'blurred'} /><small>{{ good: 'A good photo', blurred: 'A photo that is not clear', young: 'A person under 18' }[p.key]}</small></button>)}</div>
    <Btn className="btn-lg" loading={go.busy} onClick={() => go(() => post('/sim/id', { sample: pick }))}>Send for the check</Btn></>;
}
function Second({ d, go }) {
  const [n, setN] = useState(d.ownProved ? d.own : ''), [sent, setSent] = useState(null), [code, setCode] = useState('');
  const start = () => go(() => post('/sim/second/start', { number: n }), { done: (r) => { if (!r.done) { setSent(r); setCode(r.devCode || ''); } } });
  return <><p className="sm-lead">If you lose the phone, customer care sends a code here, so only you can get help with your SIM.</p>
    {!sent ? <><Field label="Another number of yours, with WhatsApp"><input inputMode="tel" value={n} onChange={(e) => setN(e.target.value.slice(0, 16))} /></Field><Btn className="btn-lg" disabled={digits(n).length < 9} loading={go.busy} onClick={start}>Continue</Btn></>
      : <><Field label={`Code sent to ${n} on WhatsApp`} hint={sent.devCode ? 'Test mode: the code is filled in for you.' : undefined}><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(digits(e.target.value))} autoFocus /></Field><Btn className="btn-lg" disabled={code.length !== 6} loading={go.busy} onClick={() => go(() => post('/sim/second/confirm', { number: n, code }))}>Confirm</Btn><button type="button" className="link" onClick={() => setSent(null)}>Use another number</button></>}</>;
}
function Finish({ d, go }) {
  const [name, setName] = useState(''), { refresh } = useAuth();
  const end = () => go(async () => { if (!d.username) await api('/auth/profile', { method: 'PATCH', body: { username: name.trim() } }); if (!d.wallet) await post('/w/wallet/start'); await post('/sim/finish'); await refresh(); });
  return <><section className="card sm-sum"><div><span>Number</span><b>{d.sim.number}</b></div><div><span>Name</span><b>{d.sim.name}</b></div><div><span>ID</span><b>{d.sim.idMask}</b></div><div><span>Second number</span><b>{d.sim.second}</b></div>{d.sim.card && <div><span>SIM card</span><b>{d.sim.card}</b></div>}{d.username && <div><span>Username</span><b>@{d.username}</b></div>}<div><span>Jamii Wallet</span><b>{d.wallet ? 'Open' : 'Opens now, free'}</b></div></section>
    {!d.username && <Field label="Choose a username"><input value={name} onChange={(e) => setName(e.target.value)} minLength={3} maxLength={24} /></Field>}<Btn className="btn-lg" disabled={!d.username && name.trim().length < 3} loading={go.busy} onClick={end}>Make my SIM</Btn></>;
}
function Ready({ d, go }) {
  const [x, setX] = useState(null), [ask, setAsk] = useState(false), s = d.sim, show = () => go((pin) => post('/sim/secret', { pin }), { pay: 'Show the PUK and QR code of your SIM', done: setX });
  return <><section className={`sm-card ${s.blocked ? 'off' : ''}`}><small>{s.kind === 'esim' ? 'Jamii eSIM' : `Jamii SIM ${s.card}`}</small><b>{s.number}</b><span>{s.name} · ID {s.idMask}</span><em>{s.blocked ? 'Blocked' : 'Practice'}</em></section>
    {s.blocked ? <Alert>This SIM is blocked. Customer care can open it with a code sent to {s.second}.</Alert> : x ? <section className="card sm-codes">{x.lpa && <><QrImage value={x.lpa} size={200} /><small>Practice QR. On a real eSIM: Settings, Mobile network, Add eSIM, scan.</small></>}<div><span>PUK</span><b>{x.puk.slice(0, 4)} {x.puk.slice(4)}</b></div><small>You need it if you type the SIM PIN wrong three times. Tell nobody.</small><Btn variant="ghost" onClick={() => setX(null)}>Hide</Btn></section> : <Btn loading={go.busy} onClick={show}>{s.kind === 'esim' ? 'Show my QR code and PUK' : 'Show my PUK'}</Btn>}
    <section className="card sm-sum"><div><span>Second number</span><b>{s.second}</b></div><div><span>Since</span><b>{when(s.at)}</b></div></section>
    {!s.blocked && <button type="button" className="sm-block" onClick={() => setAsk(true)}><Icon name="lock" size={20} /> Lost or stolen? Block this SIM</button>}<Log items={d.log} />
    {ask && <Sheet title="Block this SIM?" onClose={() => setAsk(false)}><div className="stack"><p>It stops at once. Only customer care can open it again, with a code sent to {s.second}.</p><Btn variant="danger" loading={go.busy} onClick={() => go(() => post('/sim/block'), { done: () => { setAsk(false); setX(null); } })}>Block it</Btn></div></Sheet>}</>;
}
export default function Sim() {
  const a = useAsync(() => api('/sim/me'), []), d = a.data, go = useGo(a.reload), step = d?.step, list = STEPS.filter((s) => s !== 'card' || d?.sim?.kind === 'card'), n = list.indexOf(step), Body = { kind: Kind, number: Choose, card: Card, id: IdCheck, second: Second, finish: Finish, ready: Ready }[step];
  useEffect(() => { scrollTo(0, 0); }, [step]);
  if (!d) return <Page title="Jamii SIM" back="/">{a.error ? <Alert>{a.error}</Alert> : <span className="spinner" />}</Page>;
  if (!d.allowed) return <Page title="Jamii SIM" back="/"><div className="sim-page"><section className="card stack"><b>Coming later</b><span>Jamii SIM opens when our phone company is connected. You can have a free number that rings in Ji Chat today.</span><Link className="btn btn-primary" to="/chat/number">Get a free number</Link></section></div></Page>;
  return <Page title={TITLE[step]} subtitle={n >= 0 ? `Step ${n + 1} of ${list.length}` : 'Jamii SIM'} back="/"><div className="sim-page">{n >= 0 && <i className="sm-bar"><u style={{ width: `${((n + 1) / list.length) * 100}%` }} /></i>}<Practice />
    <Body key={step} d={d} go={go} />{go.ui}{d.sim && <button type="button" className="link" onClick={() => { if (window.confirm('Delete this practice and start again?')) go(() => post('/sim/again')); }}>Start again</button>}</div></Page>;
}

export function SimCare() {
  const [f, setF] = useState({ number: '', why: '' }), [ask, setAsk] = useState(null), [code, setCode] = useState(''), [x, setX] = useState(null), go = useGo(), load = async (id) => setX(await api(`/sim/care/${id}`));
  const act = (a) => go(async () => { await post(`/sim/care/${x.id}/do`, { act: a }); if (a === 'end') { setX(null); setAsk(null); setCode(''); setF({ number: '', why: '' }); } else await load(x.id); });
  return <Page title="Customer care" subtitle="Jamii SIM" back="/"><div className="sim-page"><Practice />
    {x ? <><section className={`sm-card ${x.blocked ? 'off' : ''}`}><small>{x.kind === 'esim' ? 'Jamii eSIM' : 'Jamii SIM card'}</small><b>{x.number}</b><span>{x.name} · ID {x.idMask}</span><em>{x.blocked ? 'Blocked' : 'Working'}</em></section><section className="card sm-sum"><div><span>Reason</span><b>{x.why}</b></div><div><span>Second number</span><b>{x.second}</b></div><div><span>This visit ends</span><b>{when(x.until)}</b></div></section>
      <div className="sm-acts">{x.blocked ? <Btn loading={go.busy} onClick={() => act('unblock')}>Open the SIM again</Btn> : <><Btn loading={go.busy} onClick={() => act('renew')}>Make new codes</Btn><Btn variant="danger" loading={go.busy} onClick={() => act('block')}>Block the SIM</Btn></>}<Btn variant="ghost" onClick={() => act('end')}>End the visit</Btn></div>{go.ui}<Log items={x.log} /></>
      : !ask ? <form className="card stack" onSubmit={(e) => { e.preventDefault(); go(() => post('/sim/care/ask', f), { done: (r) => { setAsk(r); setCode(r.devCode || ''); } }); }}><Field label="The person’s Jamii number or second number"><input inputMode="tel" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value.slice(0, 16) })} required /></Field><Field label="Why did they call?" hint="They will see this"><input value={f.why} onChange={(e) => setF({ ...f, why: e.target.value })} minLength={5} maxLength={200} required /></Field>{go.ui}<Btn type="submit" loading={go.busy}>Send them a code</Btn></form>
        : <section className="card stack"><p>A code went to {ask.show} on WhatsApp. Ask the person to read it to you.</p><Field label="Their code" hint={ask.devCode ? 'Test mode: the code is filled in for you.' : undefined}><input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(digits(e.target.value))} /></Field>{go.ui}<Btn disabled={code.length !== 6} loading={go.busy} onClick={() => go(async () => { await post('/sim/care/open', { id: ask.id, code }); await load(ask.id); })}>Open their SIM</Btn><button type="button" className="link" onClick={() => setAsk(null)}>Back</button></section>}
  </div></Page>;
}

export function SimAdmin() {
  const a = useAsync(() => api('/sim/admin'), []), d = a.data, [who, setWho] = useState(''), [odpc, setOdpc] = useState(''), go = useGo(a.reload), ids = useGo(a.reload);
  if (!d) return <Page title="Jamii SIM" subtitle="Admin" back="/admin">{a.error ? <Alert>{a.error}</Alert> : <span className="spinner" />}</Page>;
  return <Page title="Jamii SIM" subtitle="Admin" back="/admin"><div className="sim-page"><Practice /><div className="sm-acts"><Link className="btn btn-primary" to="/sim">Try it myself</Link><Link className="btn btn-ghost" to="/sim/care">Customer care</Link></div>
    <section className="card stack"><b>Who may practise</b><form className="sm-find" onSubmit={(e) => { e.preventDefault(); go(() => post('/sim/testers', { who }), { done: () => setWho('') }); }}><Field label="Phone number or username"><input value={who} onChange={(e) => setWho(e.target.value)} required minLength={3} /></Field><Btn type="submit" loading={go.busy}>Add</Btn></form>{go.ui}
      {d.testers.map((t) => <div key={t.id} className="sm-who"><span className="grow"><b>{t.name}</b><small>{t.phone}</small></span><button type="button" className="link" onClick={() => go(() => post('/sim/testers', { who: t.id, off: true }))}>Remove</button></div>)}{!d.testers.length && <small className="muted">Only you for now.</small>}</section>
    <section className="card sm-log"><b>How far people came</b>{d.sims.map((s) => <div key={s.id}><span className="grow">{s.who}<small> · {s.number || 'no number yet'}</small></span><span className={`pill pill-${s.blocked ? 'bad' : s.step === 'ready' ? 'ok' : 'wait'}`}>{s.blocked ? 'Blocked' : s.step === 'ready' ? 'Ready' : `At: ${TITLE[s.step].toLowerCase()}`}</span></div>)}{!d.sims.length && <small className="muted">Nobody started.</small>}</section>
    <section className="card stack"><b>Real ID photos: {d.odpc ? 'open' : 'closed'}</b><span>{d.odpc ? `Registration ${d.odpc}. People can send their ID and a selfie to be verified. The photos are deleted when you answer; only the name and an ID like 1*****78 stay.` : 'Nobody can send ID photos. Open this only after Jamii is registered with the data protection office (ODPC).'}</span>
      {d.odpc ? <Btn variant="ghost" loading={ids.busy} onClick={() => ids(() => post('/sim/photos', { odpc: null }))}>Close it</Btn> : <form className="sm-find" onSubmit={(e) => { e.preventDefault(); ids(() => post('/sim/photos', { odpc }), { done: () => setOdpc('') }); }}><Field label="ODPC registration number"><input value={odpc} onChange={(e) => setOdpc(e.target.value)} minLength={5} maxLength={60} required /></Field><Btn type="submit" variant="ghost" loading={ids.busy}>Open</Btn></form>}{ids.ui}</section></div></Page>;
}
