/**
 * v9 after sign-up: "Personal or Business?" and the business KYC form (save and finish later, submit,
 * wait for Jamii to verify; meanwhile keep using Jamii as a customer). Jamii admins review at /admin/applications.
 */
import Agree from '../components/Agree.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, fmtDate, merchantStore } from '../api.js';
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
/** Where each county sells its permit. Counties not listed here: ask at the sub-county trade office or Huduma Centre. */
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);
function PaperRow({ p, has, f, set, locked, onSaved }) {
  const n = { permit: 'permitNumber', licence: 'licenceNumber', licence2: 'licence2Number' }[p.key], u = { permit: 'permitUntil', licence: 'licenceUntil', licence2: 'licence2Until' }[p.key];
  return <div className="stack paper-row"><DocPhoto k={p.key} label={p.label} required={p.must} has={has} locked={locked} onSaved={onSaved} />
    {n && has && <div className="grid-2"><Field label="Number"><input value={f[n] || ''} onChange={set(n)} maxLength={60} /></Field><Field label="Ends on"><input type="date" min={today()} value={f[u] || ''} onChange={set(u)} /></Field></div>}
    {p.by && !has && <span className="small muted">Given by: {p.by}</span>}
    {p.key === 'permit' && !has && <details className="small"><summary>I don’t have a permit yet</summary><p>Your county sells it, on its own website or at its trade office or a Huduma Centre. You usually need your registration certificate, KRA PIN and where the business is. {f.county === 'Nairobi' && <a className="link" href="https://epayments.nairobi.go.ke" target="_blank" rel="noopener noreferrer">Open the Nairobi site</a>} Send this form now and add the permit later: the business opens today, and starts selling when Jamii has checked it.</p></details>}
  </div>;
}

// ---------------- /business/apply — business KYC ----------------
export function BusinessApply() {
  const { user, merchants, refresh } = useAuth();
  const nav = useNavigate();
  const d = useAsync(() => api('/apply'), []);
  const [app, setApp] = useState(null);
  const cat = useAsync(() => api('/biz/catalog').catch(() => null), []);
  const [f, setF] = useState({ businessName: '', kind: '', bizCategory: '', bizSub: '', location: '', kraPin: '', registrationNumber: '', email: '', businessPhone: '', ownerIdNumber: '', description: '', county: '' });
  const papers = useAsync(() => (f.bizCategory ? api(`/biz/papers?cat=${f.bizCategory}${f.bizSub ? `&sub=${f.bizSub}` : ''}`) : Promise.resolve({ papers: [{ key: 'id_front', label: 'Your ID, front', must: true }] })), [f.bizCategory, f.bizSub]);
  const [msg, setMsg] = useState({}); const [busy, setBusy] = useState(''), [agreed, setAgreed] = useState(false);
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
        <b>{app.data.businessName} is open. Jamii is checking it</b>
        <span>Sent {fmtDate(app.submittedAt)}. You will get a notice when it is verified.</span>
      </div>
      <dl className="kv can-do"><div><dt>Now</dt><dd>Add products, prices and staff. Fill its wallet and pay bills, suppliers and adverts.</dd></div><div><dt>After the check</dt><dd>Sell online and receive money.</dd></div></dl>
      <button type="button" className="btn btn-primary btn-lg" onClick={async () => { merchantStore.set(app.merchantId); await refresh(); nav('/merchant'); }}>Open my business</button>
      <Link className="btn btn-ghost" to="/merchant/papers">Add missing papers</Link>
    </Page>
  );
  if (status === 'approved') return (
    <Page title="Open a business" back="/">
      <div className="status-card ok">
        <span className="status-ico"><VerifiedTick size={28} /></span>
        <b>{app.data.businessName} is verified</b>
        <span>It can sell online and receive money.</span>
      </div>
      {merchants?.length > 0 && <Link className="btn btn-primary btn-lg" to="/merchant">Open my business</Link>}
      <button className="link" onClick={() => setApp(null)}>Apply for another business</button>
    </Page>
  );
  return (
    <Page title="Open a business" back="/more">
      {!user?.verified && <Alert kind="info">Your name has no tick yet. Send your ID photos in <Link className="link" to="/wallet">Jamii Wallet</Link>.</Alert>}
      {app?.reviewNote && <Alert>{status === 'rejected' ? 'Not approved: ' : 'Jamii asked you to change: '}{app.reviewNote}</Alert>}
      <p className="lead">Your business opens today with its own Jamii Wallet. It starts selling when Jamii has checked the papers.</p>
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
        <Field label="County *"><select value={f.county || ''} onChange={set('county')}><option value="">Choose…</option>{(d.data?.counties || []).map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Town, street, building *"><input value={f.location} onChange={set('location')} maxLength={120} /></Field>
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
        <b>Papers</b>
        <p className="small muted">{f.bizCategory ? 'These are the papers for your type of business.' : 'Choose the type of business to see its papers.'} Those with * must be in before Jamii can say yes. You can send the form without them and add them later.</p>
        {(papers.data?.papers || []).map((p) => <PaperRow key={p.key} p={p} has={!!done[p.key]} f={f} set={set} locked={locked} onSaved={setApp} />)}
      </section>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <Agree ok={agreed} set={setAgreed} to="/terms#business">I may act for this business, what I wrote is true, and I agree to the</Agree>
      <Btn className="btn-lg" loading={busy === 'submit'} disabled={!agreed} onClick={submit}>Open my business</Btn>
      <div className="row gap wrap-row">
        <Btn variant="ghost" loading={busy === 'save'} onClick={() => save(false)}>Save</Btn>
        <Btn variant="ghost" loading={busy === 'skip'} onClick={() => save(true)}>Skip for now</Btn>
      </div>
      <p className="small muted">To send the form you need your ID photo and the lines with *. Save keeps what you typed.</p>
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
      {status === 'submitted' && <RenewedPapers />}
      {(list.data?.items || []).map((a) => (
        <Link key={a.id} to={`/admin/applications/${a.id}`} className="card list-card">
          <div className="row-between"><b>{a.data.businessName || '(no name yet)'}</b><span className={`pill pill-${a.status === 'approved' ? 'ok' : a.status === 'submitted' ? 'wait' : 'muted'}`}>{a.status}</span></div>
          <div className="small muted">{[a.data.bizSub || a.data.kind, a.data.location, a.data.county].filter(Boolean).join(' · ') || '—'}</div>
          <div className="small row gap">{a.verified_name || a.name} {a.verified && <VerifiedTick size={15} />} · {a.phone} · {(a.doc_keys || []).length} photos</div>
        </Link>
      ))}
      {list.data && !list.data.items.length && <p className="muted">Nothing here.</p>}
    </Page>
  );
}
/** New or renewed papers of businesses that are already open. */
function RenewedPapers() {
  const d = useAsync(() => api('/admin/papers'), []), [see, setSee] = useState(null), [why, setWhy] = useState(''), [err, setErr] = useState('');
  if (!d.data?.items.length) return null;
  const run = async (fn) => { setErr(''); try { await fn(); } catch (e) { setErr(e.message); } };
  const decide = (p, ok) => run(async () => { await api(`/admin/papers/${p.id}/decide`, { method: 'POST', body: { ok, note: why || undefined } }); setSee(null); setWhy(''); d.reload(); });
  return <section className="card stack"><b>Renewed papers to check</b><Alert>{err}</Alert>{d.data.items.map((p) => <div key={p.id} className="stack"><div className="row-between"><span><b>{p.business}</b><span className="small muted"> · {p.label}{p.expires_on ? ` · ends ${p.expires_on}` : ''}</span></span><button type="button" className="link" onClick={() => run(async () => setSee({ id: p.id, ...(await api(`/admin/papers/${p.id}/see`, { method: 'POST' })) }))}>Look</button></div>
    {see?.id === p.id && <><img className="paper-big" src={see.dataUrl} alt={p.label} />{p.by && <span className="small">Check it with {p.by}{p.number ? `. Number: ${p.number}` : ''}</span>}<Field label="Note (needed if you say no)"><input value={why} onChange={(e) => setWhy(e.target.value)} /></Field><div className="row gap"><Btn onClick={() => decide(p, true)}>Accept</Btn><Btn variant="ghost" onClick={() => decide(p, false)}>Not accepted</Btn></div></>}</div>)}</section>;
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
      if (kind === 'approve' || kind === 'anyway') { const r = await api(`/admin-apply/${id}/approve`, { method: 'POST', body: { anyway: kind === 'anyway' } }); setMsg({ ok: 'Approved. ' + r.next }); d.reload(); }
      else { await api(`/admin-apply/${id}/return`, { method: 'POST', body: { note, reject: kind === 'reject' } }); nav('/admin/applications'); }
    } catch (e) { setMsg({ err: e.message, missing: e.code === 'PAPERS_MISSING' }); } finally { setBusy(''); }
  };
  const papers = useAsync(() => (a?.data?.bizCategory ? api(`/biz/papers?cat=${a.data.bizCategory}&sub=${a.data.bizSub || ''}`) : Promise.resolve(null)), [a?.data?.bizCategory, a?.data?.bizSub]);
  if (!a) return <Page title="Application" back="/admin/applications">{d.error ? <Alert>{d.error}</Alert> : <p className="muted">Loading…</p>}</Page>;
  const x = a.data || {};
  return (
    <Page title={x.businessName || 'Application'} back="/admin/applications">
      <section className="card stack">
        <div className="row-between"><b>Applicant</b><span className={`pill pill-${a.status === 'approved' ? 'ok' : 'wait'}`}>{a.status}</span></div>
        <div className="row gap">{a.verified_name || a.name} {a.verified && <VerifiedTick />} <span className="muted small">{a.phone}</span></div>
        <dl className="kv">
          {[['Type', [x.bizCategory, x.bizSub].filter(Boolean).join(' / ') || x.kind], ['County', x.county], ['Location', x.location], ['Permit', [x.permitNumber, x.permitUntil && `ends ${x.permitUntil}`].filter(Boolean).join(', ')], ['Licence', [x.licenceNumber, x.licenceUntil && `ends ${x.licenceUntil}`].filter(Boolean).join(', ')], ['KRA PIN', x.kraPin], ['Registration', x.registrationNumber], ['Email (Google step)', x.email], ['Business phone', x.businessPhone], ['Owner ID no.', x.ownerIdNumber], ['Sells', x.description]]
            .map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}
        </dl>
      </section>
      <section className="card stack">
        <b>Papers</b>
        {(papers.data?.papers || []).map((p) => <div key={p.key} className="row-between small"><span>{p.label}{p.by && <span className="muted"> · check with {p.by}</span>}</span><span className={`pill pill-${a.docs?.[p.key] ? 'ok' : p.must ? 'bad' : 'muted'}`}>{a.docs?.[p.key] ? 'added' : p.must ? 'missing' : 'not added'}</span></div>)}
        <div className="doc-grid">{Object.entries(a.docs || {}).map(([k, v]) => <figure key={k}><img src={v} alt={k} /><figcaption className="small">{(papers.data?.papers || []).find((p) => p.key === k)?.label || k.replace('_', ' ')}</figcaption></figure>)}</div>
        {!Object.keys(a.docs || {}).length && <p className="muted small">No photos.</p>}
      </section>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      {a.status === 'submitted' && <>
        <Btn className="btn-lg" loading={busy === 'approve'} onClick={() => act('approve')}>Approve: it can start selling</Btn>
        {msg.missing && <Btn variant="ghost" loading={busy === 'anyway'} onClick={() => act('anyway')}>Approve without the missing papers</Btn>}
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
// ---------------- /merchant/papers ----------------
export function BusinessPapers() {
  const d = useAsync(() => api('/merchant/papers'), []), [open, setOpen] = useState(null), [f, setF] = useState({}), [err, setErr] = useState(''), [busy, setBusy] = useState(false), input = useRef(null), x = d.data;
  const start = (p) => { setErr(''); setF({ number: p.has?.number || '', expiresOn: '' }); setOpen(p.key); };
  const save = async (p) => { setBusy(true); setErr(''); try { await api(`/merchant/papers/${p.key}`, { method: 'PUT', body: { dataUrl: f.photo, number: f.number || undefined, expiresOn: f.expiresOn || undefined } }); setOpen(null); setF({}); d.reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const say = (h) => { if (!h) return ['Missing', 'muted']; const left = h.expires_on ? Math.round((Date.parse(h.expires_on) - Date.parse(today())) / 864e5) : 999; if (h.status === 'no') return ['Not accepted', 'bad']; if (left < 0) return ['Ended', 'bad']; if (h.status === 'check') return ['Being checked', 'wait']; return left <= 30 ? [`Ends in ${left} days`, 'wait'] : ['OK', 'ok']; };
  return <Page title="Business papers" back="/merchant">
    <Alert>{d.error}</Alert>
    {x && <>{x.status === 'pending' && <Alert kind="info">You can start selling when Jamii has checked the papers marked *.</Alert>}{x.review && x.status === 'pending' && <Alert>{x.review}</Alert>}
      <section className="card stack">{x.papers.map((p) => { const [t, tone] = say(p.has); return <div key={p.key} className="stack paper-row"><div className="row-between"><span><b>{p.label}{p.must && ' *'}</b><span className="small muted">{p.has?.number ? ` ${p.has.number}` : ''}{p.has?.expires_on ? ` · ends ${p.has.expires_on}` : ''}</span>{p.by && !p.has && <span className="small muted"> · {p.by}</span>}</span><span className={`pill pill-${tone}`}>{t}</span></div>
        {p.has?.note && <span className="small text-bad">{p.has.note}</span>}
        {x.canAdd && (open !== p.key ? <button type="button" className="link small" onClick={() => start(p)}>{p.has ? 'Add a new one' : 'Add'}</button>
          : <div className="stack">{f.photo ? <img className="paper-big" src={f.photo} alt="" /> : <button type="button" className="btn btn-ghost" onClick={() => input.current?.click()}><Icon name="camera" size={18} /> Take or choose a photo</button>}
            <input ref={input} type="file" accept="image/*" hidden onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; try { const photo = await shrinkDoc(file); setF((y) => ({ ...y, photo })); } catch (e2) { setErr(e2.message); } }} />
            {(p.expires || p.key === 'registration') && <div className="grid-2"><Field label="Number"><input value={f.number || ''} onChange={(e) => setF({ ...f, number: e.target.value })} /></Field>{p.expires && <Field label="Ends on"><input type="date" min={today()} value={f.expiresOn || ''} onChange={(e) => setF({ ...f, expiresOn: e.target.value })} /></Field>}</div>}
            <Alert>{err}</Alert><div className="row gap"><Btn loading={busy} disabled={!f.photo || (p.expires && !f.expiresOn)} onClick={() => save(p)}>Send</Btn><Btn variant="ghost" onClick={() => setOpen(null)}>Cancel</Btn></div></div>)}</div>; })}</section>
      {!x.canAdd && <p className="small muted">Only the owner can add papers here. If Jamii opened this business for you, send the papers to Jamii support.</p>}</>}
  </Page>;
}
