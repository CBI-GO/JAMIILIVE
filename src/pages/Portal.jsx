/**
 * v15 Parent / guardian portal for an institution: phone + OTP (or the Jamii account with that phone).
 * Attendance (gate in/out), fees & paying by M-Pesa (into the institution's own wallet), results, today's lessons,
 * homework, canteen, updates. "Save to My apps" puts it in the menu under My apps.
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, kes, fmtDate, fmtDay } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { PayWith, PinPad, Waiting } from '../components/Money.jsx';
import { Alert, Btn, Field, feedback } from '../components/ui.jsx';
import { Face, Sheet } from '../components/Engage.jsx';
import { AddBrandApp } from '../components/AppCentre.jsx';

const key = (slug) => `tt_portal_${slug}`;
const pget = (slug) => { try { return localStorage.getItem(key(slug)); } catch { return null; } };
const pset = (slug, v) => { try { if (v) localStorage.setItem(key(slug), v); else localStorage.removeItem(key(slug)); } catch { /* ignore */ } };
const papi = (slug, path, opts = {}) => api(`/portal/${slug}${path}`, { ...opts, headers: { ...(opts.headers || {}), 'X-Portal-Token': pget(slug) || '' } });
const hm = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function Portal() {
  const { slug } = useParams();
  const { user } = useAuth();
  const [info, setInfo] = useState(null); const [home, setHome] = useState(null); const [need, setNeed] = useState(false); const [err, setErr] = useState('');
  const load = async () => {
    try { setHome(await papi(slug, '/home')); setNeed(false); }
    catch (e) {
      if (e.code === 'PORTAL_LOGIN' || e.status === 401) {
        if (user) { try { const r = await api(`/portal/${slug}/session`, { method: 'POST' }); pset(slug, r.token); setHome(await papi(slug, '/home')); return; } catch { /* fall back to OTP */ } }
        setNeed(true);
      } else setErr(e.message);
    }
  };
  useEffect(() => { api(`/portal/${slug}/info`).then(setInfo).catch((e) => setErr(e.message)); load(); }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps
  const color = info?.color || '#1D4ED8';
  return (
    <div className="portal" style={{ '--b': color }}>
      <header className="portal-head">
        <span className="portal-logo"><Icon name="cap" size={22} /></span>
        <div className="grow"><b>{info?.name || 'Portal'}</b><span>{info?.motto || 'Parents’ portal'}</span></div>
        {home && <button type="button" className="portal-out" onClick={() => { pset(slug, null); setHome(null); setNeed(true); }}>Sign out</button>}
      </header>
      <main className="portal-main">
        {err && <Alert>{err}</Alert>}
        {need && <PortalLogin slug={slug} name={info?.name} onIn={load} />}
        {home && <PortalHome slug={slug} home={home} reload={load} user={user} />}
        <nav className="portal-links"><Link to={`/portal/${slug}/student`}><Icon name="book" size={16} /> Student portal</Link><Link to={`/portal/${slug}/apply`}><Icon name="idcard" size={16} /> Apply for a place</Link></nav>
        <AddBrandApp kind="s" slug={slug} name={info?.name} className="portal-add" />
        {!home && !need && !err && <div className="lv-skel"><div /><div /></div>}
      </main>
    </div>
  );
}

function PortalLogin({ slug, name, onIn }) {
  const [phone, setPhone] = useState(''); const [code, setCode] = useState(''); const [sent, setSent] = useState(false); const [dev, setDev] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <section className="portal-login">
      <span className="portal-big-ico"><Icon name="family" size={30} /></span>
      <h2>Parents & guardians</h2>
      <p className="small muted">Sign in with the phone number you gave {name || 'the institution'}.</p>
      {!sent ? <>
        <input inputMode="tel" placeholder="07… or 01…" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Btn loading={busy} disabled={phone.length < 9} onClick={() => run(async () => { const r = await api(`/portal/${slug}/otp`, { method: 'POST', body: { phone } }); setDev(r.devCode || ''); setSent(true); })}>Send me a code</Btn>
      </> : <>
        <p className="small">If this number is listed, a code was sent to it by WhatsApp.</p>
        <input className="code-input" inputMode="numeric" maxLength={6} placeholder="••••••" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        {dev && <span className="small muted center">Test mode code: <b>{dev}</b></span>}
        <Btn loading={busy} disabled={code.length < 4} onClick={() => run(async () => { const r = await api(`/portal/${slug}/verify`, { method: 'POST', body: { phone, code } }); pset(slug, r.token); feedback(true); onIn(); })}>Open portal</Btn>
        <button type="button" className="link small" onClick={() => setSent(false)}>Use another number</button>
      </>}
      <Alert>{err}</Alert>
    </section>
  );
}

function PortalHome({ slug, home, reload, user }) {
  const [i, setI] = useState(0);
  const k = home.children[i];
  const [installed, setInstalled] = useState(false); const [pay, setPay] = useState(null);
  useEffect(() => { if (user) api('/apps').then((r) => setInstalled(r.items.some((a) => a.id === home.institution.id))).catch(() => {}); }, [user, home.institution.id]);
  const install = async () => { await api(`/apps/${home.institution.id}`, { method: 'POST' }); setInstalled(true); feedback(true); };
  if (!home.children.length) return <div className="empty-card"><Icon name="family" size={28} /><b>No children linked to this phone</b><span className="small">Ask the institution to add your number.</span></div>;
  const owing = Math.max(0, k.balance);
  return (<>
    {user && !installed && <button type="button" className="portal-install" onClick={install}><Icon name="apps" size={20} /><span className="grow"><b>Save to My apps</b><small>Open {home.institution.name} from your Jamii menu any time</small></span><Icon name="plus" size={18} /></button>}
    {user && installed && <div className="portal-installed"><Icon name="check" size={16} /> Saved under My apps in your menu</div>}
    {!user && <div className="portal-installed muted"><Icon name="apps" size={16} /> Tip: add this page to your home screen, or sign in to Jamii to keep it under My apps.</div>}
    {home.children.length > 1 && <div className="chips scroll">{home.children.map((c, j) => <button key={c.id} type="button" className={`chip ${i === j ? 'on' : ''}`} onClick={() => setI(j)}>{c.name.split(' ')[0]}</button>)}</div>}
    <section className="kid-card">
      <span className="kid-face">{k.photo ? <img src={k.photo} alt="" /> : <Face p={k} size={64} />}</span>
      <div className="grow"><b>{k.name}</b><span>{[k.className, k.refNo].filter(Boolean).join(' · ')}</span>
        <span className={`kid-now ${k.inside ? 'in' : ''}`}>{k.lastGate ? `${k.lastGate.direction === 'in' ? 'At school since' : 'Left at'} ${hm(k.lastGate.at)}${new Date(k.lastGate.at).toDateString() !== new Date().toDateString() ? ` · ${fmtDate(k.lastGate.at)}` : ''}` : 'No gate scan yet'}</span></div>
    </section>
    <section className="portal-fees">
      <div><span>Fee balance · {home.term}</span><b>{kes(owing)}</b>{k.balance < 0 && <small>{kes(-k.balance)} paid ahead</small>}</div>
      <button type="button" className="btn btn-lg" onClick={() => setPay({ purpose: 'fees', amount: owing || '' })}><Icon name="cash" size={18} /> Pay fees</button>
    </section>
    <div className="portal-grid">
      <div className="pg-card"><Icon name="chart" size={20} /><b>{k.report.mean != null ? `${k.report.mean}%` : '—'}</b><span>{k.report.grade ? `Mean grade ${k.report.grade}` : 'No results yet'}</span></div>
      <div className="pg-card"><Icon name="door" size={20} /><b>{k.attendance.filter((a) => a.arrived).length}/{Math.max(k.attendance.length, 1)}</b><span>days in (2 weeks)</span></div>
      <button type="button" className="pg-card" onClick={() => setPay({ purpose: 'canteen', amount: 500 })}><Icon name="coffee" size={20} /><b>{kes(k.canteen)}</b><span>Canteen · top up</span></button>
    </div>
    {k.today.length > 0 && <section className="inst-sec"><h3><Icon name="calendar" size={18} /> Today’s lessons</h3><div className="day-strip">{k.today.map((t, j) => <div key={j} className="day-chip" style={{ '--s': t.color || 'var(--b)' }}><span className="small">{String(t.starts).slice(0, 5)}</span><b>{t.subject}</b><span className="small">{t.teacher}</span></div>)}</div></section>}
    {k.report.subjects.length > 0 && <section className="report"><div className="report-mean"><b>{k.report.mean}%</b><span className={`grade g${k.report.grade}`}>{k.report.grade}</span><small>{k.report.term}</small></div>
      {k.report.subjects.map((s) => <div key={s.subject} className="rep-row"><span className="grow">{s.subject}</span><span className="rep-bar"><i style={{ width: `${s.pct}%` }} /></span><b>{s.pct}</b><span className={`grade g${s.grade}`}>{s.grade}</span></div>)}</section>}
    {k.homework.length > 0 && <section className="inst-sec"><h3><Icon name="book" size={18} /> Homework</h3>{k.homework.map((h, j) => <div key={j} className="upd"><b>{h.subject || 'Homework'} · {fmtDay(h.on_date)}</b><span className="small">{h.homework}</span><span className="small muted">Topic: {h.topic}</span></div>)}</section>}
    <section className="inst-sec"><h3><Icon name="door" size={18} /> Attendance</h3>
      <div className="att-list">{k.attendance.map((a) => <div key={a.day} className="att-row"><span>{fmtDay(a.day)}</span><span className="ok-text">{a.arrived ? `In ${hm(a.arrived)}` : '—'}</span><span>{a.left ? `Out ${hm(a.left)}` : ''}</span></div>)}{!k.attendance.length && <span className="small muted">No scans yet.</span>}</div></section>
    <PortalLive slug={slug} />
    <PocketMoney slug={slug} kid={k} user={user} />
    {home.updates.length > 0 && <section className="inst-sec"><h3><Icon name="megaphone" size={18} /> Updates</h3>{home.updates.map((u) => <div key={u.id} className="upd"><b>{u.title}</b><span className="small">{u.body}</span><span className="small muted">{u.class || 'All parents'} · {fmtDate(u.created_at)}</span></div>)}</section>}
    {k.receipts.length > 0 && <section className="inst-sec"><h3><Icon name="receipt" size={18} /> Payments</h3>{k.receipts.map((r, j) => <div key={j} className="list-row"><span className="small">{fmtDate(r.created_at)} · {r.method === 'olefi' ? 'M-Pesa' : r.method} {r.ref}</span><b className="ok-text">{kes(r.amount)}</b></div>)}</section>}
    {pay && <PaySheet slug={slug} kid={k} user={user} phone={home.phone} init={pay} onClose={() => setPay(null)} onPaid={() => { setPay(null); reload(); }} />}
    <p className="small muted center">Payments go straight to {home.institution.name}’s own Jamii Wallet. <Link to="/">Jamii</Link></p>
  </>);
}

/** Fees or canteen money: from the wallet, or a prompt on any number. */
function PaySheet({ slug, kid, init, user, phone, onClose, onPaid }) {
  const [amt, setAmt] = useState(String(init.amount || '')), [job, setJob] = useState(null), [other, setOther] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const pay = (how) => papi(slug, '/pay', { method: 'POST', body: { personId: kid.id, amount: Number(amt), purpose: init.purpose, ...how } });
  const visitor = async () => { setBusy(true); setErr(''); try { setJob(await pay({ payWith: 'phone', payPhone: other || phone })); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const look = async () => { const s = await papi(slug, `/pay/${job.paymentId}`); return { done: ['SUCCESS', 'FAILED', 'CANCELLED', 'TIMEOUT'].includes(s.status), ok: s.status === 'SUCCESS', why: s.resultDesc || 'Not paid' }; };
  return (
    <Sheet title={`${init.purpose === 'canteen' ? 'Canteen money' : 'School fees'} for ${kid.name.split(' ')[0]}`} onClose={onClose}>
      {job ? <Waiting look={look} okText={`${kes(amt)} paid`} onOk={() => setTimeout(onPaid, 1800)} onBack={() => setJob(null)} /> : <div className="stack">
        <label className="wl-amt"><span>KES</span><input type="number" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} aria-label="Amount" style={{ width: `${Math.max(1, amt.length) + 0.4}ch` }} /></label>
        {user?.phone === phone ? <PayWith amount={Number(amt)} pay={pay} onDone={setJob} /> : <><Field label="Number that gets the prompt"><input inputMode="tel" value={other} onChange={(e) => setOther(e.target.value)} placeholder={`0${String(phone).slice(3)}`} /></Field><Alert>{err}</Alert><Btn className="btn-lg" loading={busy} disabled={!(Number(amt) > 0)} onClick={visitor}>Send the prompt</Btn></>}</div>}
    </Sheet>
  );
}

// ---------------------------------------------------------------- v16: live timeline, pocket money, admissions form, student portal
const LIVE_IC = { gate: 'door', attendance: 'check', marks: 'chart', receipt: 'cash', canteen: 'coffee', exeat: 'key', achievement: 'star', discipline: 'shield', health: 'heart', library: 'book', homework: 'book', update: 'megaphone', pocket: 'wallet' };
export function PortalLive({ slug }) {
  const [items, setItems] = useState([]); const [fresh, setFresh] = useState(0);
  useEffect(() => {
    let on = true; let last = 0;
    const tick = async () => { try { const r = await papi(slug, `/live?since=${last}`); if (!on) return; if (r.items.length) { if (last) setFresh((n) => n + r.items.length); last = r.last; setItems((a) => [...r.items, ...a].slice(0, 80)); } } catch { /* ignore */ } };
    tick(); const t = setInterval(tick, 8000); return () => { on = false; clearInterval(t); };
  }, [slug]);
  if (!items.length) return null;
  return (
    <section className="inst-sec"><h3><span className="live-pip" /> Live from school {fresh > 0 && <span className="pill ok">{fresh} new</span>}</h3>
      <div className="tl">{items.slice(0, 12).map((x) => <div key={x.id} className={`tl-it k-${x.kind}`}><span className="tl-ico"><Icon name={LIVE_IC[x.kind] || 'bolt'} size={15} /></span><div className="grow"><b>{x.child ? `${x.child.split(' ')[0]}: ` : ''}{x.title}</b>{x.body && <span className="small muted">{x.body}</span>}<span className="small muted">{fmtDate(x.at)} · {hm(x.at)}</span></div></div>)}</div>
    </section>
  );
}
/** The parent gives the child a QR and a PIN. The school card works too: the cashier scans either, then the child types the PIN. */
export function PocketMoney({ slug, kid, user }) {
  const [d, setD] = useState(null), [f, setF] = useState({ dailyLimit: 200, maxPerTxn: 100, onlyHere: true, pin: '', note: '', timed: false, from: '09:00', to: '16:00', schoolDays: true, autoUpTo: 0 }), [err, setErr] = useState(''), [open, setOpen] = useState(false), [ask, setAsk] = useState(false), [pinErr, setPinErr] = useState(''), [busy, setBusy] = useState(false), first = kid.name.split(' ')[0], put = (x) => setF((o) => ({ ...o, ...x }));
  const load = () => { if (user) api(`/portal/${slug}/pocket/${kid.id}`).then((r) => { setD(r); if (r.card) put({ dailyLimit: r.card.dailyLimit, maxPerTxn: r.card.maxPerTxn, onlyHere: r.card.onlyHere, note: r.card.note || '', timed: !!r.card.hours, from: r.card.hours?.from || '09:00', to: r.card.hours?.to || '16:00', schoolDays: r.card.schoolDays, autoUpTo: r.card.autoUpTo }); }).catch((e) => setErr(e.message)); };
  useEffect(load, [slug, kid.id, user]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!user) return <section className="inst-sec pocket"><h3><Icon name="wallet" size={18} /> Pocket money</h3><p>Sign in to Jamii with this phone. Then give {first} a PIN for the canteen, and choose how much and when.</p><Link className="btn btn-small" to="/login">Sign in</Link></section>;
  const c = d?.card, save = async (extra = {}, myPin) => {
    setBusy(true); setErr(''); setPinErr('');
    try { await api(`/portal/${slug}/pocket/${kid.id}`, { method: 'POST', body: { dailyLimit: Number(f.dailyLimit), maxPerTxn: Number(f.maxPerTxn), onlyHere: f.onlyHere, note: f.note, schoolDays: f.schoolDays, hours: f.timed ? { from: f.from, to: f.to } : null, pin: f.pin || undefined, ...(f.autoUpTo !== (c?.autoUpTo || 0) ? { autoUpTo: f.autoUpTo, myPin } : {}), ...extra } }); feedback(true); setOpen(false); setAsk(false); put({ pin: '' }); load(); }
    catch (e) { if (e.code === 'MY_PIN') setAsk(true); else if (e.code === 'MY_PIN_WRONG' || e.code === 'PIN_LOCKED') setPinErr(e.message); else { setAsk(false); setErr(e.message); } } finally { setBusy(false); }
  };
  const edit = open || (d && !c);
  return (
    <section className="inst-sec pocket">
      <div className="row-between"><h3><Icon name="wallet" size={18} /> Pocket money</h3>{c && <span className={`pill ${c.status === 'active' ? 'ok' : 'warn'}`}>{c.status === 'active' ? 'On' : 'Paused'}</span>}</div>
      {c && !edit && <>
        <div className="pocket-card"><QrMini value={c.qr} /><div className="grow"><b>{first} spent {kes(d.spentToday)} today</b><div className="progress"><span style={{ width: `${Math.min(100, (d.spentToday / c.dailyLimit) * 100)}%` }} /></div><span className="small">of {kes(c.dailyLimit)} a day, {kes(c.maxPerTxn)} each time</span></div></div>
        <ul className="pf-r"><li><Icon name="lock" size={15} />{c.hasPin ? 'PIN is set' : 'No PIN yet'}</li><li><Icon name="store" size={15} />{c.onlyHere ? ['Only at school', ...(c.shops || [])].join(', ') : 'Any Jamii shop'}</li>{c.autoUpTo > 0 && <li><Icon name="zap" size={15} />Pays by itself up to {kes(c.autoUpTo)}</li>}{c.hours && <li><Icon name="clock" size={15} />{c.hours.from} to {c.hours.to}</li>}{c.note && <li><Icon name="comment" size={15} />{c.note}</li>}</ul>
        {c.locked && <Alert>Locked after 5 wrong PINs. Give {first} a new PIN to open it now.</Alert>}
        {!c.hasPin && <Alert kind="info">Give {first} a PIN, so nobody else can use the card.</Alert>}
        {d.recent.slice(0, 4).map((r, j) => <div key={j} className="list-row"><span className="small">{r.place}, {fmtDate(r.created_at)}{r.status !== 'SUCCESS' && ', not paid'}</span><b>{kes(r.amount)}</b></div>)}
        <div className="row gap"><button type="button" className="btn btn-ghost grow" onClick={() => setOpen(true)}>PIN and limits</button><button type="button" className="btn btn-ghost grow" onClick={() => save({ status: c.status === 'active' ? 'paused' : 'active' })}>{c.status === 'active' ? 'Pause' : 'Turn on'}</button></div></>}
      {edit && <div className="pf-form in">
        {!c && <p>The cashier scans {first}’s school card, then {first} types the PIN you give here. Money comes first from the canteen account, then from you.</p>}
        <section className="pf-f"><h3>PIN for {first}</h3><input className="otp-input" inputMode="numeric" maxLength={6} value={f.pin} onChange={(e) => put({ pin: e.target.value.replace(/\D/g, '') })} placeholder={c?.hasPin ? 'Same as now' : '4 numbers'} aria-label="PIN for the child" /></section>
        <section className="pf-f"><h3>How much?</h3><div className="pf-l two">{[['maxPerTxn', 'Each time'], ['dailyLimit', 'One day']].map(([k, l]) => <label key={k}><span>{l}</span><input type="number" inputMode="numeric" value={f[k]} onChange={(e) => put({ [k]: e.target.value })} /></label>)}</div></section>
        <section className="pf-f"><h3>Pay without asking me</h3><div className="wl-q">{[0, 50, 100, 200, 500].filter((x) => x === 0 || x <= Number(f.maxPerTxn)).map((x) => <button key={x} type="button" className={f.autoUpTo === x ? 'on' : ''} onClick={() => put({ autoUpTo: x })}>{x ? `Up to ${x}` : 'Ask me'}</button>)}</div>{f.autoUpTo > 0 && !d?.wallet && <Alert kind="info">This comes from your Jamii Wallet. <Link to="/wallet" className="link">Open it first</Link></Alert>}</section>
        <section className="pf-f"><h3>Where and when?</h3><label className="switch-row"><span className="grow"><b>Only at this school</b><span className="small muted">{c?.shops?.length ? `And ${c.shops.join(', ')}` : 'The canteen here'}</span></span><input type="checkbox" checked={f.onlyHere} onChange={(e) => put({ onlyHere: e.target.checked })} /></label><label className="switch-row"><span className="grow"><b>Monday to Friday</b></span><input type="checkbox" checked={f.schoolDays} onChange={(e) => put({ schoolDays: e.target.checked })} /></label><label className="switch-row"><span className="grow"><b>Only between two times</b></span><input type="checkbox" checked={f.timed} onChange={(e) => put({ timed: e.target.checked })} /></label>{f.timed && <div className="ad-two"><Field label="From"><input type="time" value={f.from} onChange={(e) => put({ from: e.target.value })} /></Field><Field label="To"><input type="time" value={f.to} onChange={(e) => put({ to: e.target.value })} /></Field></div>}</section>
        <Field label="Note for the cashier"><input value={f.note} maxLength={80} onChange={(e) => put({ note: e.target.value })} placeholder="No soda. Allergic to nuts." /></Field>
        <Alert>{err}</Alert><div className="row gap"><Btn className="grow" loading={busy} disabled={f.pin.length > 0 && f.pin.length < 4} onClick={() => save()}>{c ? 'Save' : 'Turn on pocket money'}</Btn>{c && <Btn variant="ghost" onClick={() => { setOpen(false); load(); }}>Cancel</Btn>}</div></div>}
      {!edit && <Alert>{err}</Alert>}
      {ask && <Sheet title="Your own PIN" onClose={() => setAsk(false)}><PinPad sub={`${first} can spend up to ${kes(f.autoUpTo)} each time from your wallet without asking you`} err={pinErr} busy={busy} onPin={(x) => save({}, x)} onCancel={() => setAsk(false)} /></Sheet>}
    </section>
  );
}
function QrMini({ value }) {
  const [src, setSrc] = useState('');
  useEffect(() => { import('qrcode').then((q) => q.toDataURL(value, { margin: 1, width: 220 })).then(setSrc).catch(() => {}); }, [value]);
  return src ? <img className="pocket-qr" src={src} alt="Pocket money QR" /> : <span className="pocket-qr" />;
}

export function PortalApply() {
  const { slug } = useParams();
  const [info, setInfo] = useState(null); const [f, setF] = useState({ name: '', dob: '', gender: '', level: '', birthCert: '', previousSchool: '', parentName: '', parentPhone: '', relation: 'Parent', note: '' });
  const [done, setDone] = useState(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { api(`/portal/${slug}/info`).then(setInfo).catch((e) => setErr(e.message)); }, [slug]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async () => { setBusy(true); setErr(''); try { const b = { ...f }; if (!b.gender) delete b.gender; setDone(await api(`/portal/${slug}/apply`, { method: 'POST', body: b })); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <div className="portal" style={{ '--b': info?.color || '#1D4ED8' }}>
      <header className="portal-head"><span className="portal-logo"><Icon name="cap" size={22} /></span><div className="grow"><b>{info?.name || 'School'}</b><span>Apply for a place</span></div></header>
      <main className="portal-main">
        {done ? <div className="empty-card"><Icon name="check" size={30} /><b>Application sent</b><span className="small">Reference {done.ref}. Keep it: the school will answer you.</span></div> : <section className="inst-sec stack">
          <h3>Learner</h3>
          <input placeholder="Full name" value={f.name} onChange={set('name')} />
          <div className="grid-2"><label className="small">Date of birth<input type="date" value={f.dob} onChange={set('dob')} /></label><label className="small">Gender<select value={f.gender} onChange={set('gender')}><option value="">—</option><option value="F">Girl</option><option value="M">Boy</option></select></label></div>
          <select value={f.level} onChange={set('level')}><option value="">Class applying for</option>{(info?.levels || ['PP1', 'PP2', 'Grade 1', 'Grade 4', 'Grade 7', 'Grade 10', 'Form 3']).map((l) => <option key={l} value={l}>{l}</option>)}</select>
          <input placeholder="Birth certificate entry no." value={f.birthCert} onChange={set('birthCert')} />
          <input placeholder="Previous school (if any)" value={f.previousSchool} onChange={set('previousSchool')} />
          <h3>Parent / guardian</h3>
          <input placeholder="Full name" value={f.parentName} onChange={set('parentName')} />
          <input placeholder="Phone (07…)" inputMode="tel" value={f.parentPhone} onChange={set('parentPhone')} />
          <textarea rows={3} placeholder="Anything the school should know (optional)" value={f.note} onChange={set('note')} />
          <Alert>{err}</Alert>
          <Btn className="btn-lg" loading={busy} disabled={f.name.length < 3 || !f.level || f.parentName.length < 3 || f.parentPhone.length < 9} onClick={send}>Send application</Btn>
          <span className="small muted">Your details go only to {info?.name || 'the school'} (Data Protection Act, 2019).</span></section>}
      </main>
    </div>
  );
}

export function PortalStudent() {
  const { slug } = useParams();
  const tk = `tt_student_${slug}`;
  const [tok, setTok] = useState(() => { try { return localStorage.getItem(tk); } catch { return null; } });
  const [d, setD] = useState(null); const [f, setF] = useState({ refNo: '', pin: '' }); const [err, setErr] = useState('');
  useEffect(() => { if (!tok) return; api(`/portal/${slug}/student`, { headers: { 'X-Portal-Token': tok } }).then(setD).catch(() => { setTok(null); }); }, [tok, slug]);
  const login = async () => { setErr(''); try { const r = await api(`/portal/${slug}/student-login`, { method: 'POST', body: f }); try { localStorage.setItem(tk, r.token); } catch { /* ignore */ } setTok(r.token); } catch (e) { setErr(e.message); } };
  const out = () => { try { localStorage.removeItem(tk); } catch { /* ignore */ } setTok(null); setD(null); };
  const days = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return (
    <div className="portal student" style={{ '--b': d?.institution?.color || '#7C3AED' }}>
      <header className="portal-head"><span className="portal-logo"><Icon name="book" size={22} /></span><div className="grow"><b>{d?.institution?.name || 'Student portal'}</b><span>{d ? d.me.name : 'Sign in with your number and PIN'}</span></div>{d && <button type="button" className="portal-out" onClick={out}>Sign out</button>}</header>
      <main className="portal-main">
        {!tok && <section className="inst-sec stack"><h3>Student sign-in</h3><input placeholder="Admission number" value={f.refNo} onChange={(e) => setF({ ...f, refNo: e.target.value })} /><input placeholder="PIN" inputMode="numeric" type="password" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '') })} /><Alert>{err}</Alert><Btn onClick={login} disabled={!f.refNo || f.pin.length < 4}>Sign in</Btn><span className="small muted">Your PIN is from your class teacher.</span></section>}
        {d && <>
          <section className="kid-card"><span className="kid-face"><Face p={{ id: d.me.id, name: d.me.name }} size={60} /></span><div className="grow"><b>{d.me.name}</b><span>{[d.me.className, d.me.refNo].filter(Boolean).join(' · ')}</span><span className="small">{d.term}</span></div></section>
          {d.report?.subjects?.length > 0 && <section className="inst-sec"><h3><Icon name="chart" size={18} /> My results</h3>
            <div className="rc-head"><b>{d.report.mean}%</b><span>{d.report.label || d.report.grade}{d.report.points != null ? ` · ${d.report.points} pts` : ''}</span></div>
            {d.report.subjects.map((s) => <div key={s.subject} className="list-row"><span className="small">{s.subject}</span><b>{s.pct}% · {s.grade}</b></div>)}</section>}
          <section className="inst-sec"><h3><Icon name="calendar" size={18} /> Today</h3><div className="day-strip">{d.timetable.filter((t) => t.day === d.today).map((t, j) => <div key={j} className="day-chip" style={{ '--s': t.color || 'var(--b)' }}><span className="small">{String(t.starts).slice(0, 5)}</span><b>{t.subject}</b><span className="small">{t.teacher}{t.room ? ` · ${t.room}` : ''}</span></div>)}</div>
            <details><summary className="small link">Whole week</summary>{[1, 2, 3, 4, 5].map((dd) => <div key={dd} className="list-row"><b className="small">{days[dd]}</b><span className="small muted">{d.timetable.filter((t) => t.day === dd).map((t) => t.subject).join(' · ')}</span></div>)}</details></section>
          {d.homework.length > 0 && <section className="inst-sec"><h3><Icon name="book" size={18} /> Homework</h3>{d.homework.map((h, j) => <div key={j} className="upd"><b>{h.subject || 'Homework'} · {fmtDay(h.on_date)}</b><span className="small">{h.homework}</span></div>)}</section>}
          {d.loans.length > 0 && <section className="inst-sec"><h3><Icon name="book" size={18} /> Library books</h3>{d.loans.map((l, j) => <div key={j} className="list-row"><span className="small">{l.title}</span><span className={`small ${!l.returned_at && new Date(l.due_on) < new Date() ? 'bad-text' : 'muted'}`}>{l.returned_at ? 'Returned' : `Due ${fmtDay(l.due_on)}`}</span></div>)}</section>}
          {d.updates.length > 0 && <section className="inst-sec"><h3><Icon name="megaphone" size={18} /> Notices</h3>{d.updates.map((u, j) => <div key={j} className="upd"><b>{u.title}</b><span className="small">{u.body}</span></div>)}</section>}
        </>}
      </main>
    </div>
  );
}