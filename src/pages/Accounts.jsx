/**
 * My accounts: Jamii Home (me), and one account for each business.
 *   /accounts             all of them, and "Add an account" with the nine types
 *   /accounts/setup/:id   four short steps for one type; saved after each step
 *   /admin/accounts       the owner: how many of each type, and where people stop
 * AccountSwitch is the switch at the top of every page: tap the round button.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, merchantStore, uploadMedia } from '../api.js';
import { useAuth } from '../auth.jsx';
import { TOOLS } from '../categories.js';
import { Sheet } from '../components/Engage.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Field, Page, VerifiedTick, useAsync } from '../components/ui.jsx';
import { STYLES, styleOf } from '../home/styles.js';
import Agree from '../components/Agree.jsx';
import { PaperRow } from './Join.jsx';
import './accounts.css';

const TYPES = STYLES.filter((s) => s.work), STEP = ['What it is', 'Where it is', 'Its tools', 'Papers'];
/** What opens only after Jamii has checked the papers, in the words of each type. */
const SELLS = { creator: 'Get paid by fans and clients', shop: 'Sell in the shop and online', food: 'Take paid orders and bookings', transport: 'Collect fares and sell seats', school: 'Collect fees', health: 'Bill patients', pro: 'Take paid appointments', media: 'Sell adverts and tickets', public: 'Collect money from people' };
const state = (b) => (b.status === 'active' ? ['Open', 'ok'] : b.back ? ['Change something', 'bad'] : b.status === 'pending' ? ['Being checked', 'wait'] : ['Closed by Jamii', 'bad']);
const Face = ({ type, size = 46 }) => { const s = styleOf(type); return <span className="ac-face" style={{ '--b': s.color, width: size, height: size }}><Icon name={s.icon} size={Math.round(size * 0.5)} /></span>; };
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

/** What works today, and what waits for the check. */
export function OpenLocked({ type, missing = [] }) {
  return <div className="ac-locks"><div><h4>Works now</h4><ul>{['Add products, prices and staff', 'Its own wallet: pay bills and suppliers', 'Ji Chat, status and adverts'].map((t) => <li key={t}><Icon name="check" size={18} />{t}</li>)}</ul></div>
    <div className="shut"><h4>Opens after the check</h4><ul>{[SELLS[type] || SELLS.shop, 'Its QR codes and payment links'].map((t) => <li key={t}><Icon name="lock" size={18} />{t}</li>)}</ul>{missing.length > 0 && <small>Still needed: {missing.join(', ')}</small>}</div></div>;
}

function Profile({ p, onChange }) {
  const { refresh } = useAuth(), [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(''), left = p.steps.filter((s) => !s.done);
  const run = async (k, fn) => { setBusy(k); setErr(''); try { await fn(); onChange(); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const photo = (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run('photo', async () => { const { url } = await uploadMedia(f); await api('/profiles/me', { method: 'PUT', body: { photoUrl: url } }); }); };
  if (!left.length) return null;
  return <section className="card stack ac-prof"><b>{p.ready ? 'Finish your profile' : 'Your own profile comes first'}</b><i className="ac-bar"><u style={{ width: `${((p.steps.length - left.length) / p.steps.length) * 100}%` }} /></i>
    {p.steps.map((s) => <div key={s.key} className={`ac-step ${s.done ? 'done' : ''}`}><Icon name={s.done ? 'check' : 'user'} size={18} /><span className="grow">{s.label}{!s.must && !s.done && <small> (good to have)</small>}</span>
      {!s.done && s.key === 'likes' && <Link className="btn btn-ghost btn-small" to="/my-home?next=/accounts">Choose</Link>}{!s.done && s.key === 'photo' && <label className="btn btn-ghost btn-small">{busy === 'photo' ? 'Uploading…' : 'Add'}<input type="file" accept="image/*" hidden onChange={photo} /></label>}
      {!s.done && s.key === 'phone' && <Link className="btn btn-ghost btn-small" to="/settings">Confirm</Link>}</div>)}
    {left.some((s) => s.key === 'username') && <form className="row gap" onSubmit={(e) => { e.preventDefault(); run('name', async () => { await api('/auth/profile', { method: 'PATCH', body: { username: name.trim() } }); await refresh(); }); }}><input className="grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="Choose a username" aria-label="Username" minLength={3} maxLength={24} required /><Btn type="submit" loading={busy === 'name'}>Save</Btn></form>}
    <Alert>{err}</Alert></section>;
}

export default function Accounts() {
  const { user, refresh } = useAuth(), nav = useNavigate(), d = useAsync(() => api('/accounts'), []), [busy, setBusy] = useState(''), [err, setErr] = useState(''), x = d.data;
  const start = async (type) => { setBusy(type); setErr(''); try { const r = await api('/accounts', { method: 'POST', body: { type } }); nav(`/accounts/setup/${r.id}`); } catch (e) { setErr(e.message); scrollTo(0, 0); } finally { setBusy(''); } };
  const open = async (b) => { merchantStore.set(b.id); await refresh(); nav('/merchant'); };
  const drop = async (s) => { if (!window.confirm('Delete what you started?')) return; try { await api(`/accounts/${s.id}`, { method: 'DELETE' }); d.reload(); } catch (e) { setErr(e.message); } };
  return <Page title="My accounts" subtitle="Jamii" back="/"><div className="ac"><Alert>{err || d.error}</Alert>
    <button type="button" className="ac-row" onClick={() => nav('/')}><span className="ac-face me">{initials(user?.name)}</span><span className="grow"><b>{user?.verifiedName || user?.name} {user?.verified && <VerifiedTick size={16} />}</b><small>Jamii Home. Your own money and chats</small></span><Icon name="chevron" size={18} /></button>
    {!x && !d.error && <span className="spinner" />}
    {x && <Profile p={x.profile} onChange={d.reload} />}
    {x?.businesses.map((b) => { const [t, tone] = state(b); return <button key={b.id} type="button" className="ac-row" onClick={() => (b.back ? nav(`/accounts/setup/${b.back.id}`) : open(b))}><Face type={b.type} /><span className="grow"><b>{b.name}</b><small>{b.back?.note || b.what}</small></span><span className={`pill pill-${tone}`}>{t}</span></button>; })}
    {x?.started.map((s) => <div key={s.id} className="ac-row"><Face type={s.type} /><button type="button" className="grow ac-go" onClick={() => nav(`/accounts/setup/${s.id}`)}><b>{s.name || styleOf(s.type).name}</b><small>Step {s.step} of {x.steps}. Tap to go on</small></button><button type="button" className="icon-plain" aria-label="Delete" onClick={() => drop(s)}><Icon name="trash" size={18} /></button></div>)}
    <h3 id="add">Add an account</h3><p className="ac-lead">Each business is its own account. Its QR codes pay into its own wallet, never into yours.</p>
    <div className="ac-types">{TYPES.map((s) => <button key={s.id} type="button" disabled={!x || !!busy} onClick={() => start(s.id)}><Face type={s.id} size={48} /><b>{s.name}</b><small>{s.sub}</small>{busy === s.id && <span className="spinner" />}</button>)}</div>
  </div></Page>;
}

export function Setup() {
  const { id } = useParams(), { user, refresh } = useAuth(), nav = useNavigate(), d = useAsync(() => api(`/apply?id=${id}`), [id]), cat = useAsync(() => api('/biz/catalog'), []), [app, setApp] = useState(null), [f, setF] = useState(null), [step, setStep] = useState(1), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [agreed, setAgreed] = useState(false);
  useEffect(() => { const a = d.data?.application; if (a && !f) { setApp(a); setF({ businessName: '', location: '', county: '', kraPin: '', registrationNumber: '', businessPhone: '', ownerIdNumber: '', description: '', setupAnswers: {}, ...a.data, email: a.data.email || user?.email || '' }); setStep(a.merchantId ? 4 : Math.min(4, a.data.step || 1)); } }, [d.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const type = f?.type || 'shop', kinds = useAsync(() => (f ? api(`/accounts/kinds/${type}`) : Promise.resolve(null)), [!!f, type]), papers = useAsync(() => (f?.bizCategory && step === 4 ? api(`/biz/papers?cat=${f.bizCategory}&sub=${f.bizSub || ''}`) : Promise.resolve(null)), [f?.bizCategory, f?.bizSub, step]);
  const c = useMemo(() => cat.data?.categories.find((k) => k.key === f?.bizCategory), [cat.data, f?.bizCategory]), s = styleOf(type), set = (k) => (e) => setF({ ...f, [k]: e.target.value }), go = (n) => { setStep(n); setErr(''); scrollTo(0, 0); };
  if (!f) return <Page title="New account" back="/accounts">{d.error ? <Alert>{d.error}</Alert> : <span className="spinner" />}</Page>;
  if (app.status === 'submitted' || app.status === 'approved') { const yes = app.status === 'approved'; return <Page title={app.data.businessName} subtitle={s.name} back="/accounts"><div className="ac"><div className="ac-done"><Face type={type} size={72} /><b>{yes ? 'Open and checked' : 'It is open. Jamii is checking the papers'}</b><span>{yes ? 'It can sell and receive money.' : 'You will get a notice when it may sell.'}</span></div>{!yes && <OpenLocked type={type} />}
    <Btn className="btn-lg" onClick={async () => { merchantStore.set(app.merchantId); await refresh(); nav('/merchant'); }}>Open {app.data.businessName}</Btn><Link className="btn btn-ghost" to="/accounts">My accounts</Link></div></Page>; }
  if (app.status === 'rejected') return <Page title="Not approved" back="/accounts"><Alert>{app.reviewNote}</Alert></Page>;
  const need = step === 1 ? [!f.bizSub && 'the kind', (f.businessName || '').trim().length < 2 && 'the name'] : step === 2 ? [!f.county && 'the county', !(f.location || '').trim() && 'the place', !/^\S+@\S+\.\S+$/.test(f.email || '') && 'an email'] : [];
  const save = async (n) => { const { step: _old, ...rest } = f, data = Object.fromEntries(Object.entries({ ...rest, step: Math.max(n, f.step || 1) }).filter(([, v]) => v != null && v !== '')); const r = await api('/apply', { method: 'PUT', body: { id, data } }); setApp(r.application); setF((y) => ({ ...y, step: data.step })); };
  const next = async () => { const gone = need.filter(Boolean); if (gone.length) { setErr(`Please add ${gone.join(' and ')}`); return; } setBusy(true); try { await save(step + 1); go(step + 1); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const send = async () => { setBusy(true); setErr(''); try { await save(4); const r = await api('/apply/submit', { method: 'POST', body: { id } }); setApp(r.application); await refresh(); scrollTo(0, 0); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const pickCat = (k) => setF({ ...f, bizCategory: k.key, bizSub: k.subs.length === 1 ? k.subs[0].key : '', setupAnswers: {} }), all = kinds.data?.kinds || [], mine = all.find((k) => k.key === f.bizCategory);
  return <Page title={s.name} subtitle={`Step ${step} of 4`} back="/accounts" nav={false}><div className="ac">
    <ol className="ac-steps" aria-label="Steps">{STEP.map((t, i) => <li key={t} className={i + 1 < step ? 'done' : i + 1 === step ? 'on' : ''}><button type="button" disabled={i + 1 >= step} onClick={() => go(i + 1)}>{t}</button></li>)}</ol>
    {app.reviewNote && <Alert>Jamii asked you to change: {app.reviewNote}</Alert>}
    {step === 1 && <>{all.length > 1 && <><h3>What kind?</h3><div className="chips pick">{all.map((k) => <button key={k.key} type="button" className={`chip ${f.bizCategory === k.key ? 'on' : ''}`} aria-pressed={f.bizCategory === k.key} onClick={() => pickCat(k)}>{k.label}</button>)}</div></>}
      {mine && mine.subs.length > 1 && <><h3>{all.length > 1 ? 'Which one?' : 'What kind?'}</h3>{mine.subs.length > 9 ? <select value={f.bizSub || ''} onChange={set('bizSub')} aria-label="Kind"><option value="">Choose…</option>{mine.subs.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select> : <div className="chips pick">{mine.subs.map((k) => <button key={k.key} type="button" className={`chip ${f.bizSub === k.key ? 'on' : ''}`} aria-pressed={f.bizSub === k.key} onClick={() => setF({ ...f, bizSub: k.key })}>{k.label}</button>)}</div>}</>}
      <Field label="Its name" hint="People see this name when they pay"><input value={f.businessName} onChange={set('businessName')} maxLength={100} /></Field></>}
    {step === 2 && <><Field label="County"><select value={f.county} onChange={set('county')}><option value="">Choose…</option>{(d.data?.counties || []).map((k) => <option key={k}>{k}</option>)}</select></Field>
      <Field label="Town, street, building"><input value={f.location} onChange={set('location')} maxLength={120} /></Field><Field label="Phone (if it has its own)"><input inputMode="tel" value={f.businessPhone} onChange={set('businessPhone')} maxLength={16} /></Field>
      <Field label="Email" hint="Letters from Jamii go here. It can be your own"><input type="email" value={f.email} onChange={set('email')} maxLength={120} /></Field></>}
    {step === 3 && <>{c?.questions.length > 0 && <section className="card ac-qs">{c.questions.map((k) => <label key={k.key} className="su-to"><input type="checkbox" checked={!!f.setupAnswers?.[k.key]} onChange={(e) => setF({ ...f, setupAnswers: { ...f.setupAnswers, [k.key]: e.target.checked } })} /><span>{k.label}</span></label>)}</section>}
      <h3>You get these tools</h3><div className="ac-tools">{[...new Set([...(c?.modules || []), ...(c?.questions || []).filter((k) => f.setupAnswers?.[k.key]).map((k) => k.module), 'team', 'wallet'])].map((k) => TOOLS[k] && <span key={k}><Icon name={TOOLS[k].icon} size={20} />{TOOLS[k].label}</span>)}</div>
      <Field label="What do you do or sell? (optional)"><textarea rows={3} value={f.description} onChange={set('description')} maxLength={400} /></Field></>}
    {step === 4 && <><p className="ac-lead">Papers with * are needed before it can sell. You can send now and add the others later.</p>
      <section className="card stack"><b>You</b><Field label="Your ID number"><input inputMode="numeric" value={f.ownerIdNumber} onChange={set('ownerIdNumber')} maxLength={20} /></Field></section>
      <section className="card stack"><b>Papers</b>{papers.data ? papers.data.papers.map((p) => <PaperRow key={p.key} p={p} appId={id} has={!!app.docs?.[p.key]} f={f} set={set} onSaved={setApp} />) : <span className="spinner" />}</section>
      <section className="card stack"><b>Numbers</b><div className="grid-2"><Field label="KRA PIN"><input value={f.kraPin} onChange={set('kraPin')} maxLength={20} placeholder="A001234567Z" /></Field><Field label="Registration number"><input value={f.registrationNumber} onChange={set('registrationNumber')} maxLength={40} /></Field></div></section>
      <Agree ok={agreed} set={setAgreed} to="/terms#business">I may act for this business, what I wrote is true, and I agree to the</Agree></>}
    <Alert>{err}</Alert>
    <div className="ac-end">{step > 1 && <Btn variant="ghost" onClick={() => go(step - 1)}>Back</Btn>}{step < 4 ? <Btn loading={busy} onClick={next}>Continue</Btn> : <Btn loading={busy} disabled={!agreed} onClick={send}>Open it</Btn>}</div><small className="muted center">Saved after every step. You can leave and come back.</small>
  </div></Page>;
}

/** The switch at the top: me, or one of my businesses. Opened by the round button of every page. */
export const openAccounts = () => dispatchEvent(new CustomEvent('tt:accounts'));
export function AccountSwitch() {
  const { user, merchants, activeMerchant, refresh } = useAuth(), nav = useNavigate(), [on, setOn] = useState(false), [d, setD] = useState(null);
  useEffect(() => { const f = () => { setOn(true); api('/accounts').then(setD).catch(() => { }); }; addEventListener('tt:accounts', f); return () => removeEventListener('tt:accounts', f); }, []);
  if (!on || !user) return null;
  const biz = atWork(location.pathname) ? activeMerchant?.id : null, go = async (to, m) => { setOn(false); if (m) { merchantStore.set(m); await refresh(); } nav(to); }, more = (m) => d?.businesses.find((b) => b.id === m.id);
  return <Sheet title="Switch account" onClose={() => setOn(false)}><div className="ac sheet">
    <button type="button" className={`ac-row ${biz ? '' : 'on'}`} onClick={() => go('/')}><span className="ac-face me">{initials(user.name)}</span><span className="grow"><b>{user.verifiedName || user.name}</b><small>Me, Jamii Home</small></span>{!biz && <Icon name="check" size={20} />}</button>
    {merchants.map((m) => { const b = more(m), [t, tone] = state(b || { status: m.status }); return <button key={m.id} type="button" className={`ac-row ${biz === m.id ? 'on' : ''}`} onClick={() => go('/merchant', m.id)}>{b ? <Face type={b.type} /> : <span className="ac-face">{initials(m.business_name)}</span>}<span className="grow"><b>{m.business_name}</b><small>{b?.what || 'Business'}</small></span>{biz === m.id ? <Icon name="check" size={20} /> : m.status !== 'active' && <span className={`pill pill-${tone}`}>{t}</span>}</button>; })}
    {d?.started.map((s) => <button key={s.id} type="button" className="ac-row" onClick={() => go(`/accounts/setup/${s.id}`)}><Face type={s.type} /><span className="grow"><b>{s.name || styleOf(s.type).name}</b><small>Step {s.step} of {d.steps}</small></span><Icon name="chevron" size={18} /></button>)}
    <button type="button" className="ac-row" onClick={() => go('/accounts')}><span className="ac-face add"><Icon name="plus" size={22} /></span><span className="grow"><b>Add an account</b><small>Shop, school, transport and more</small></span></button>
    <button type="button" className="ac-row" onClick={() => go('/settings')}><span className="ac-face add"><Icon name="settings" size={22} /></span><span className="grow"><b>Settings</b><small>Your profile, PIN and privacy</small></span></button></div></Sheet>;
}
/** True on the pages of a business. */
export const atWork = (path) => /^\/(merchant|erp|inst|serve|county|coop)(\/|$)/.test(path);

export function AccountsAdmin() {
  const d = useAsync(() => api('/admin/accounts'), []), x = d.data, sum = (k) => x.types.reduce((n, t) => n + t[k], 0);
  return <Page title="Accounts" subtitle="Admin" back="/admin"><div className="ac wide"><Alert>{d.error}</Alert>{!x && !d.error && <span className="spinner" />}
    {x && <><div className="stats-row">{[['Open', 'open'], ['To check', 'checking'], ['Not sent yet', 'started']].map(([t, k]) => <div key={k} className="ac-stat"><b>{sum(k)}</b><small>{t}</small></div>)}</div>{sum('checking') > 0 && <Link className="btn btn-primary" to="/admin/applications">Check papers</Link>}
      <div className="ac-table"><table><thead><tr><th>Type</th><th>Open</th><th>To check</th><th>Sent back</th><th>Not sent</th>{STEP.map((s) => <th key={s}>Stopped at: {s.toLowerCase()}</th>)}</tr></thead><tbody>{x.types.map((t) => <tr key={t.type}><th>{styleOf(t.type).name}</th><td>{t.open}</td><td>{t.checking}</td><td>{t.sentBack}</td><td>{t.started}</td>{t.stop.map((n, i) => <td key={i} className={n && n === Math.max(...t.stop) ? 'hot' : ''}>{n}</td>)}</tr>)}</tbody></table></div>
      <h3>Started, not finished</h3>{x.last.length ? x.last.map((a) => <div key={a.id} className="ac-row"><Face type={a.type} /><span className="grow"><b>{a.name || styleOf(a.type).name}</b><small>{a.by?.name} · {a.sentBack ? 'sent back to change' : `stopped at: ${STEP[a.step - 1].toLowerCase()}`}</small></span>{a.by && <a className="btn btn-ghost btn-small" href={`tel:+${a.by.phone}`}>Call</a>}</div>) : <p className="muted">Nobody stopped halfway.</p>}</>}
  </div></Page>;
}
