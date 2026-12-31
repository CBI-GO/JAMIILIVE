/**
 * v9 after sign-up: "Personal or Business?" and the business KYC form (save and finish later, submit,
 * wait for Jamii to verify; meanwhile keep using Jamii as a customer). Jamii admins review at /admin/applications.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, fmtDate } from '../api.js';
import { useAuth } from '../auth.jsx';
import { CATEGORY_LIST } from '../categories.js';
import Icon from '../components/Icon.jsx';
import { OpenWallet } from './client/WalletHome.jsx';
import { Alert, Btn, Field, Page, VerifiedTick, useAsync } from '../components/ui.jsx';

// ---------------- /start — Personal or Business ----------------
export function AccountChoice() {
  const { user, refresh } = useAuth(), nav = useNavigate(), want = new URLSearchParams(useLocation().search).get('next') || '/', next = want.startsWith('/') && !want.startsWith('//') ? want : '/', [busy, setBusy] = useState(false), w = useAsync(() => api('/w/home'), []);
  const c = w.data?.client, on = c?.waas_status === 'active', go = (to) => nav(to, { replace: true });
  const business = async () => { setBusy(true); try { await api('/auth/profile', { method: 'PATCH', body: { accountType: 'business' } }); await refresh(); } catch { /* still go on */ } go('/business/apply'); };
  return (
    <Page title="You are in" nav={false}>
      <div className="welcome-card">
        <span className="small">Welcome</span>
        <b className="welcome-name">{user?.verifiedName || user?.name} {user?.verified && <VerifiedTick size={22} />}</b>
        {user?.username && <span className="small">Other people see <b>{user.username}</b></span>}
      </div>
      {on ? <section className="card stack"><h3>Your wallet is open</h3><p>Add money now, or pay with M-Pesa prompts.</p><Link className="btn btn-primary btn-lg" to="/wallet?add=1">Add money</Link><button type="button" className="link" onClick={() => go(next)}>Continue</button></section>
        : c && <OpenWallet onDone={w.reload} onLater={() => go(next)} />}
      <button type="button" className="more-row as-btn" disabled={busy} onClick={business}><span className="more-ico"><Icon name="store" /></span><span><b>I have a business</b><span className="small muted">Get paid by QR. Takes a few minutes.</span></span><Icon name="chevron" size={18} /></button>
    </Page>
  );
}

// ---------------- document photo (bigger than the face photo: 1100 px JPEG) ----------------
export function shrinkDoc(file, max = 1100) {
  return new Promise((resolve, reject) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      let q = 0.75, out = c.toDataURL('image/jpeg', q);
      while (out.length > 520_000 && q > 0.35) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
      resolve(out);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that photo')); };
    img.src = url;
  });
}
function DocPhoto({ k, label, has, onSaved, locked, required }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const pick = async (e) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    setBusy(true); setErr('');
    try { const dataUrl = await shrinkDoc(file); const r = await api(`/apply/doc/${k}`, { method: 'PUT', body: { dataUrl } }); onSaved(r.application); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <div className={`doc-row ${has ? 'done' : ''}`}>
      <span className="doc-ico">{has ? <Icon name="check" size={18} /> : <Icon name="camera" size={18} />}</span>
      <div className="doc-text"><b>{label}{required && ' *'}</b><span className="small muted">{has ? 'Added' : 'Photo, clear and readable'}</span>{err && <span className="small text-bad">{err}</span>}</div>
      {!locked && <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => input.current?.click()}>{busy ? '…' : has ? 'Change' : 'Add'}</button>}
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
    </div>
  );
}
const DOCS = [['id_front', 'Your ID — front', true], ['id_back', 'Your ID — back'], ['kra_pin', 'KRA PIN certificate'], ['registration', 'Business registration (if registered)'], ['permit', 'Single business permit']];

// ---------------- /business/apply — business KYC ----------------
export function BusinessApply() {
  const { user, merchants } = useAuth();
  const nav = useNavigate();
  const d = useAsync(() => api('/apply'), []);
  const [app, setApp] = useState(null);
  const cat = useAsync(() => api('/biz/catalog').catch(() => null), []);
  const [f, setF] = useState({ businessName: '', kind: '', bizCategory: '', bizSub: '', location: '', kraPin: '', registrationNumber: '', email: '', businessPhone: '', ownerIdNumber: '', description: '' });
  const [msg, setMsg] = useState({}); const [busy, setBusy] = useState('');
  useEffect(() => { const a = d.data?.application; if (a) { setApp(a); if (a.status !== 'approved' && a.status !== 'rejected') setF((x) => ({ ...x, ...a.data })); } else if (d.data) setF((x) => ({ ...x, email: user?.email || '' })); }, [d.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const clean = () => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== '' && v != null));
  const save = async (leave) => {
    setBusy(leave ? 'skip' : 'save'); setMsg({});
    try { const r = await api('/apply', { method: 'PUT', body: { data: clean() } }); setApp(r.application);
      if (leave) nav('/', { replace: true }); else setMsg({ ok: 'Saved. You can finish later from More → Open a business.' }); }
    catch (e) { setMsg({ err: e.message }); } finally { setBusy(''); }
  };
  const submit = async () => {
    setBusy('submit'); setMsg({});
    try { await api('/apply', { method: 'PUT', body: { data: clean() } }); const r = await api('/apply/submit', { method: 'POST' }); setApp(r.application); window.scrollTo?.(0, 0); }
    catch (e) { setMsg({ err: e.message }); } finally { setBusy(''); }
  };
  if (d.loading) return <Page title="Open a business" back="/more"><p className="muted">Loading…</p></Page>;
  const status = app?.status;
  const locked = status === 'submitted';
  const done = (app?.docs) || {};

  if (status === 'submitted') return (
    <Page title="Open a business" back="/">
      <div className="status-card wait">
        <span className="status-ico"><Icon name="clock" size={26} /></span>
        <b>{app.data.businessName} — waiting for Jamii</b>
        <span>We are checking your details. You will get a WhatsApp message and a notice here when it is verified. Sent {fmtDate(app.submittedAt)}.</span>
      </div>
      <p className="lead">Meanwhile, keep using Jamii as a customer.</p>
      <Link className="btn btn-primary btn-lg" to="/">Continue as customer</Link>
    </Page>
  );
  if (status === 'approved') return (
    <Page title="Open a business" back="/">
      <div className="status-card ok">
        <span className="status-ico"><VerifiedTick size={28} /></span>
        <b>{app.data.businessName} is verified</b>
        <span>Jamii is opening its own Jamii Wallet. As the owner you sign in with your PIN, then Google ({app.data.email}).</span>
      </div>
      {merchants?.length > 0 && <Link className="btn btn-primary btn-lg" to="/merchant">Open my business</Link>}
      <button className="link" onClick={() => setApp(null)}>Apply for another business</button>
    </Page>
  );
  return (
    <Page title="Open a business" back="/more">
      {!user?.verified && <Alert kind="info">Your name has no tick yet. Send your ID photos in <Link className="link" to="/wallet">Jamii Wallet</Link>.</Alert>}
      {app?.reviewNote && <Alert>{status === 'rejected' ? 'Not approved: ' : 'Jamii asked you to change: '}{app.reviewNote}</Alert>}
      <p className="lead">Tell us about your business. Jamii checks it, then your customers pay straight into the business's own Jamii Wallet.</p>
      <section className="card stack">
        <b>Business</b>
        <Field label="Business name *"><input value={f.businessName} onChange={set('businessName')} maxLength={100} /></Field>
        {cat.data?.categories ? <>
          <Field label="Type of business *" hint="Picks your screens and ready-made staff roles">
            <select value={f.bizCategory || ''} onChange={(e) => setF({ ...f, bizCategory: e.target.value, bizSub: '', kind: '' })}><option value="">Choose…</option>{cat.data.categories.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
          </Field>
          {f.bizCategory && <Field label="Which kind? *">
            <div className="chips pick">{cat.data.categories.find((c) => c.key === f.bizCategory)?.subs.map((s2) => <button key={s2.key} type="button" className={`chip ${f.bizSub === s2.key ? 'on' : ''}`} onClick={() => setF({ ...f, bizSub: s2.key })}>{s2.label}</button>)}</div>
          </Field>}
        </> : <Field label="Type of business *">
          <select value={f.kind} onChange={set('kind')}><option value="">Choose…</option>{CATEGORY_LIST.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        </Field>}
        <Field label="Location (town, street, building) *"><input value={f.location} onChange={set('location')} maxLength={120} /></Field>
        <div className="grid-2">
          <Field label="KRA PIN"><input value={f.kraPin} onChange={set('kraPin')} maxLength={20} placeholder="A001234567Z" /></Field>
          <Field label="Registration no. (if any)"><input value={f.registrationNumber} onChange={set('registrationNumber')} maxLength={40} placeholder="BN-…" /></Field>
        </div>
        <Field label="Business email (Gmail) *" hint="When verified, this Google account becomes your second sign-in step as the owner."><input type="email" value={f.email} onChange={set('email')} maxLength={120} placeholder="mybusiness@gmail.com" /></Field>
        <Field label="Business phone (if different)"><input inputMode="tel" value={f.businessPhone} onChange={set('businessPhone')} maxLength={16} /></Field>
        <Field label="What do you sell? (optional)"><textarea rows={2} value={f.description} onChange={set('description')} maxLength={400} /></Field>
      </section>
      <section className="card stack">
        <b>Owner</b>
        <div className="row gap small"><span>{user?.verifiedName || user?.name}</span>{user?.verified && <VerifiedTick />}<span className="muted">{user?.phone}</span></div>
        <Field label="Your ID number *"><input inputMode="numeric" value={f.ownerIdNumber} onChange={set('ownerIdNumber')} maxLength={20} /></Field>
      </section>
      <section className="card stack">
        <b>Documents</b>
        {DOCS.map(([k, label, req]) => <DocPhoto key={k} k={k} label={label} required={req} has={!!done[k]} locked={locked} onSaved={setApp} />)}
      </section>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <Btn className="btn-lg" loading={busy === 'submit'} onClick={submit}>Submit for verification</Btn>
      <div className="row gap wrap-row">
        <Btn variant="ghost" loading={busy === 'save'} onClick={() => save(false)}>Save</Btn>
        <Btn variant="ghost" loading={busy === 'skip'} onClick={() => save(true)}>Skip for now</Btn>
      </div>
      <p className="small muted">* needed to submit. Everything you type is saved when you tap Save or Skip — finish any time.</p>
    </Page>
  );
}

// ---------------- /admin/applications — Jamii verifies ----------------
export function AdminApplications() {
  const [status, setStatus] = useState('submitted');
  const list = useAsync(() => api(`/admin-apply?status=${status}`), [status]);
  return (
    <Page title="Business applications" back="/admin">
      <div className="tabs scroll">{['submitted', 'draft', 'approved', 'rejected', 'all'].map((s) => <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>{s === 'submitted' ? 'To verify' : s}</button>)}</div>
      {list.error && <Alert>{list.error}</Alert>}
      {(list.data?.items || []).map((a) => (
        <Link key={a.id} to={`/admin/applications/${a.id}`} className="card list-card">
          <div className="row-between"><b>{a.data.businessName || '(no name yet)'}</b><span className={`pill pill-${a.status === 'approved' ? 'ok' : a.status === 'submitted' ? 'wait' : 'muted'}`}>{a.status}</span></div>
          <div className="small muted">{a.data.kind || '—'} · {a.data.location || '—'}</div>
          <div className="small row gap">{a.verified_name || a.name} {a.verified && <VerifiedTick size={15} />} · {a.phone} · {(a.doc_keys || []).length} photos</div>
        </Link>
      ))}
      {list.data && !list.data.items.length && <p className="muted">Nothing here.</p>}
    </Page>
  );
}
export function AdminApplication() {
  const { id } = useParams();
  const nav = useNavigate();
  const d = useAsync(() => api(`/admin-apply/${id}`), [id]);
  const [note, setNote] = useState(''); const [msg, setMsg] = useState({}); const [busy, setBusy] = useState('');
  const a = d.data?.application;
  const act = async (kind) => {
    setBusy(kind); setMsg({});
    try {
      if (kind === 'approve') { const r = await api(`/admin-apply/${id}/approve`, { method: 'POST' }); setMsg({ ok: 'Approved. ' + r.next }); d.reload(); }
      else { await api(`/admin-apply/${id}/return`, { method: 'POST', body: { note, reject: kind === 'reject' } }); nav('/admin/applications'); }
    } catch (e) { setMsg({ err: e.message }); } finally { setBusy(''); }
  };
  if (!a) return <Page title="Application" back="/admin/applications">{d.error ? <Alert>{d.error}</Alert> : <p className="muted">Loading…</p>}</Page>;
  const x = a.data || {};
  return (
    <Page title={x.businessName || 'Application'} back="/admin/applications">
      <section className="card stack">
        <div className="row-between"><b>Applicant</b><span className={`pill pill-${a.status === 'approved' ? 'ok' : 'wait'}`}>{a.status}</span></div>
        <div className="row gap">{a.verified_name || a.name} {a.verified && <VerifiedTick />} <span className="muted small">{a.phone}</span></div>
        <dl className="kv">
          {[['Type', x.kind], ['Location', x.location], ['KRA PIN', x.kraPin], ['Registration', x.registrationNumber], ['Email (Google step)', x.email], ['Business phone', x.businessPhone], ['Owner ID no.', x.ownerIdNumber], ['Sells', x.description]]
            .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}
        </dl>
      </section>
      <section className="card stack">
        <b>Documents</b>
        <div className="doc-grid">{Object.entries(a.docs || {}).map(([k, v]) => <figure key={k}><img src={v} alt={k} /><figcaption className="small">{k.replace('_', ' ')}</figcaption></figure>)}</div>
        {!Object.keys(a.docs || {}).length && <p className="muted small">No photos.</p>}
      </section>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      {a.status === 'submitted' && <>
        <Btn className="btn-lg" loading={busy === 'approve'} onClick={() => act('approve')}>Approve and create the business</Btn>
        <Field label="Note to the applicant"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Please add a clearer photo of your ID" /></Field>
        <div className="row gap wrap-row">
          <Btn variant="ghost" loading={busy === 'return'} disabled={note.trim().length < 3} onClick={() => act('return')}>Send back for changes</Btn>
          <Btn variant="danger-soft" loading={busy === 'reject'} disabled={note.trim().length < 3} onClick={() => act('reject')}>Reject</Btn>
        </div>
      </>}
      {a.merchant_id && <Link className="btn btn-ghost" to={`/admin/businesses/${a.merchant_id}`}>Open the business (wallet, logins)</Link>}
    </Page>
  );
}

// ---------------- notices on the home screen ("Your business is verified") ----------------
export function Notices() {
  const { refresh } = useAuth();
  const d = useAsync(() => api('/auth/notices'), []);
  const items = (d.data?.items || []).filter((n) => !n.read_at).slice(0, 3);
  if (!items.length) return null;
  const close = async () => { await api('/auth/notices/read', { method: 'POST' }).catch(() => {}); refresh(); };
  return (
    <div className="notices">
      {items.map((n) => (
        <div key={n.id} className="notice-card" role="status">
          <span className="notice-ico"><Icon name="bell" size={18} /></span>
          <div><b>{n.title}</b>{n.body && <div className="small">{n.body}</div>}</div>
          {n.link && <Link className="link small" to={n.link} onClick={close}>Open</Link>}
        </div>
      ))}
      <button className="link small" onClick={close}>Dismiss</button>
    </div>
  );
}

// ---------------- Jamii Wallet KYC: selfie + ID front + ID back, checked by a Jamii admin ----------------
export function KycPhotos({ onSubmit, onSkip, submitLabel = 'Send' }) {
  const [docs, setDocs] = useState({ photo: '', front: '', back: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const refs = { photo: useRef(null), front: useRef(null), back: useRef(null) };
  const pick = (k) => async (e) => {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    try { const d = await shrinkDoc(file, 900); setDocs((x) => ({ ...x, [k]: d })); } catch (e2) { setErr(e2.message); }
  };
  const rows = [['photo', 'A selfie (your face, clear)', 'user'], ['front', 'ID — front', 'environment'], ['back', 'ID — back', 'environment']];
  const ready = docs.photo && docs.front && docs.back;
  return (
    <div className="stack">
      <div className="card stack">
        {rows.map(([k, label, cam]) => (
          <div key={k} className={`doc-row ${docs[k] ? 'done' : ''}`}>
            {docs[k] ? <img className="doc-thumb" src={docs[k]} alt="" /> : <span className="doc-ico"><Icon name="camera" size={18} /></span>}
            <div className="doc-text"><b>{label}</b><span className="small muted">{docs[k] ? 'Added' : 'Take a photo'}</span></div>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => refs[k].current?.click()}>{docs[k] ? 'Retake' : 'Add'}</button>
            <input ref={refs[k]} type="file" accept="image/*" capture={cam} hidden onChange={pick(k)} />
          </div>
        ))}
      </div>
      <p className="small muted">Only Jamii staff who check IDs can see these photos.</p>
      {err && <Alert>{err}</Alert>}
      <Btn className="btn-lg" loading={busy} disabled={!ready} onClick={async () => { setBusy(true); setErr(''); try { await onSubmit(docs); } catch (e) { setErr(e.message); } finally { setBusy(false); } }}>{submitLabel}</Btn>
      {onSkip && <button type="button" className="link" onClick={onSkip}>Skip for now — verify later in Wallet</button>}
    </div>
  );
}