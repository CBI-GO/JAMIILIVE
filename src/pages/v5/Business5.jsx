/** v5 business side: own Jamii Wallet (withdraw with WhatsApp code), bills to pay, branded app page,
 *  and the Jamii admin screens to register businesses / supermarkets / counties with KYC and Gmail logins. */
import { ReportButton } from '../../components/Report.jsx';
import MoneyList from '../../components/Money.jsx';
import { AddBrandApp } from '../../components/AppCentre.jsx';
import { useEffect, useState } from 'react';
import { CATEGORY_LIST } from '../../categories.js';
import Icon from '../../components/Icon.jsx';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, apiUrl, kes, fmtDate, merchantStore } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Field, Page, QrImage, Stat, useAsync } from '../../components/ui.jsx';
import { useForm, Msg, Section } from '../../components/kit.jsx';
import { inApp } from '../../appmode.jsx';

// ---------------- /b/:slug — the business's own branded app ----------------
export function BrandHome() {
  const { slug } = useParams();
  const nav = useNavigate();
  const { user, merchants } = useAuth();
  const d = useAsync(() => api(`/brand/${slug}`), [slug]);
  const b = d.data;
  useEffect(() => {
    if (!b) return;
    document.title = b.name;
    // the page's manifest (this business as its own app) is set by AppHead in src/appmode.jsx
    if (b.branding?.color) document.documentElement.style.setProperty('--brand', b.branding.color);
  }, [b, slug]);
  const mine = merchants?.find((m) => m.slug === slug);
  const go = () => { if (mine) { merchantStore.set(mine.id); nav(mine.kind === 'supermarket' || mine.kind === 'business' ? '/erp' : mine.org_type === 'county' ? '/county' : '/merchant'); } };
  useEffect(() => { if (user && mine) go(); }, [user, mine]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="brand-page" style={{ '--brand': b?.branding?.color || 'var(--forest)' }}>
      {d.error && <Alert>{d.error}</Alert>}
      {b && (
        <div className="brand-card">
          {b.branding?.logo ? <img src={apiUrl(`/brand/${slug}/logo`)} alt="" height={72} /> : <div className="brand-mark">{b.name.slice(0, 1)}</div>}
          <h1>{b.name} {b.verified && <span className="pill pill-ok">✓</span>}</h1>
          {b.branding?.tagline && <p>{b.branding.tagline}</p>}
          {user && !mine && <Alert>You're signed in as {user.name}, who is not staff here.</Alert>}
          {!user && <><p className="small">Staff: sign in with the Google account your administrator registered.</p><Link to={`/login?next=/b/${slug}`} className="btn btn-primary">Sign in with Google</Link></>}
          {b.hasStore && <Link className="btn btn-ghost" to={`/s/${slug}`}>Shop online</Link>}
          <Link className="btn btn-ghost" to={`/p/m/${b.till}`}>Pay {b.name}</Link>
          <Link className="btn btn-ghost" to={`/chat/to-business?slug=${slug}`}>Chat with {b.name} on Ji Chat</Link>
          {!mine && <ReportButton type="business" id={slug} name={b.name} label="Report this business" />}
          <AddBrandApp kind="b" slug={slug} name={b.name} />
          <Link to="/" className="muted small brand-by">Powered by Jamii · go to Jamii home</Link>
        </div>
      )}
    </div>
  );
}

// ---------------- business wallet ----------------
export function BusinessWallet() {
  const d = useAsync(() => api('/merchant/balance'), []);
  const { f, msg, busy, run, bind } = useForm({ amount: '', receiver: '', code: '', step: 'form' });
  const x = d.data;
  return (
    <Page title="Wallet" back="/merchant">
      {x && (
        <>
          <div className="card center"><span className="muted small">{x.settlementMode === 'WAAS' ? `Your Jamii Wallet ${x.account || '(being opened)'}` : 'Your own Jamii Wallet'}</span>
            <div className="big-num">{x.walletBalance != null ? kes(x.walletBalance) : '—'}</div>
            <span className="small">Today {kes(x.today)} · all time {kes(x.collected)}</span></div>
          <p className="muted small">Every prompt you send is paid into this wallet. Jamii's fee comes as a monthly bill in "Bills to pay".</p>
          {x.settlementMode === 'WAAS' && x.account && (
            <div className="card stack">
              <b>Withdraw</b>
              <div className="row gap"><Field label="Amount"><input type="number" {...bind('amount', 'number')} /></Field><Field label="To phone (empty = your payout number)"><input inputMode="tel" {...bind('receiver')} placeholder={x.payoutAccount || ''} /></Field></div>
              {f.step === 'code' && <Field label="Code we sent to your phone"><input inputMode="numeric" {...bind('code')} /></Field>}
              <Btn loading={busy} onClick={() => run(async () => {
                if (f.step === 'form') { const r = await api('/merchant/payouts/otp', { method: 'POST' }); bind('step').onChange({ target: { value: 'code' } }); return `Code sent${r.devCode ? ` (test: ${r.devCode})` : ''}`; }
                await api('/merchant/payouts', { method: 'POST', body: { amount: Number(f.amount), receiver: f.receiver || undefined, code: f.code } }); d.reload(); return 'Sent';
              })}>{f.step === 'form' ? 'Continue' : 'Withdraw'}</Btn>
              <Msg msg={msg} />
            </div>
          )}
          <section><div className="section-head"><h3>Who paid</h3></div><MoneyList path="/merchant/money" empty="Every payment shows here with the payer's name." /></section>
          <Section title="Withdrawals">
            <div className="list">{(x.transfers || []).map((t) => <div key={t.id} className="list-row"><span className="small">{fmtDate(t.created_at)} → {t.receiver}</span><span>{kes(t.amount)} <span className="pill">{t.status}</span></span></div>)}</div>
          </Section>
          <Link className="btn btn-ghost" to="/merchant/bills">Bills to pay</Link>
        </>
      )}
    </Page>
  );
}

export function BusinessBills() {
  const d = useAsync(() => api('/mw/bills'), []);
  const [code, setCode] = useState('');
  const [dev, setDev] = useState('');
  const pay = useForm({});
  const send = useForm({ toTill: '', title: '', amount: '', dueDate: '' });
  const add = useForm({ nickname: '', kind: 'paybill', paybill: '', accountRef: '', serviceCode: 'KPLC_POSTPAID' });
  const [amt, setAmt] = useState({});
  const getCode = async () => { const r = await api('/mw/bills/otp', { method: 'POST' }); if (r.devCode) setDev(r.devCode); };
  const x = d.data;
  return (
    <Page title="Bills to pay" back="/merchant">
      <p className="small">Bills are paid from your own Jamii Wallet. Each payment needs a code sent to your phone.</p>
      <div className="row gap"><Btn variant="ghost" onClick={getCode}>Get code</Btn><input aria-label="Code" inputMode="numeric" placeholder="WhatsApp code" value={code} onChange={(e) => setCode(e.target.value)} /></div>
      {dev && <span className="muted small">Test code: {dev}</span>}
      <Section title="Sent to you" open badge={(x?.inbox || []).filter((i) => i.status !== 'paid').length || null}>
        {(x?.inbox || []).map((i) => (
          <div key={i.code} className="list-row"><div>{i.title}<div className="small muted">{i.from_name} {i.verified ? '✓' : ''} · {i.code}{i.due_date ? ` · due ${String(i.due_date).slice(0, 10)}` : ''}</div></div>
            {i.status === 'paid' ? <span className="pill pill-ok">paid</span> : <span className="row gap"><input aria-label="Amount" type="number" style={{ width: 90 }} value={amt[i.code] ?? Number(i.total) - Number(i.paid)} onChange={(e) => setAmt({ ...amt, [i.code]: e.target.value })} />
              <Btn className="btn-small" onClick={() => pay.run(async () => { await api(`/mw/bills/inbox/${i.code}/pay`, { method: 'POST', body: { amount: Number(amt[i.code] ?? Number(i.total) - Number(i.paid)), code } }); d.reload(); return 'Paying…'; })}>Pay</Btn></span>}
          </div>
        ))}
      </Section>
      <Section title="Saved bills (rent, KPLC, suppliers' paybills)">
        {(x?.saved || []).map((b) => <div key={b.id} className="list-row"><span>{b.nickname}<span className="small muted"> {b.paybill || b.service_code} {b.account_ref || ''}</span></span>
          <span className="row gap"><input aria-label="Amount" type="number" style={{ width: 90 }} value={amt[b.id] ?? (b.default_amount || '')} onChange={(e) => setAmt({ ...amt, [b.id]: e.target.value })} />
            <Btn className="btn-small" onClick={() => pay.run(async () => { await api(`/mw/bills/${b.id}/pay`, { method: 'POST', body: { amount: Number(amt[b.id]), code } }); d.reload(); return 'Paying…'; })}>Pay</Btn></span></div>)}
        <div className="row gap"><input aria-label="Name" placeholder="Name" {...add.bind('nickname')} /><select aria-label="Type" {...add.bind('kind')}><option value="paybill">Paybill</option><option value="till">Till</option><option value="utility">KPLC / water</option></select></div>
        {add.f.kind === 'utility' ? <select aria-label="Service" {...add.bind('serviceCode')}>{(x?.utilities || []).map((u) => <option key={u.code} value={u.code}>{u.name}</option>)}</select>
          : <input aria-label="Number" placeholder="Paybill / till number" {...add.bind('paybill')} />}
        <input aria-label="Account" placeholder="Account / meter" {...add.bind('accountRef')} />
        <Btn variant="ghost" onClick={() => add.run(async () => { await api('/mw/bills', { method: 'POST', body: { nickname: add.f.nickname, kind: add.f.kind, paybill: add.f.kind !== 'utility' ? add.f.paybill : undefined, serviceCode: add.f.kind === 'utility' ? add.f.serviceCode : undefined, accountRef: add.f.accountRef || undefined } }); d.reload(); })}>Save bill</Btn>
        <Msg msg={add.msg} />
      </Section>
      <Msg msg={pay.msg} />
      <Section title="Send a bill to another Jamii business">
        <div className="row gap"><input aria-label="Their till code" placeholder="Their till code (M…)" {...send.bind('toTill')} /><input aria-label="Amount" type="number" placeholder="Amount" {...send.bind('amount', 'number')} /></div>
        <input aria-label="What for" placeholder="What for" {...send.bind('title')} />
        <Btn variant="ghost" onClick={() => send.run(async () => { const r = await api('/mw/bills/send', { method: 'POST', body: { toTill: send.f.toTill, title: send.f.title, amount: Number(send.f.amount), dueDate: send.f.dueDate || undefined } }); return `Sent (${r.code})`; })}>Send bill</Btn>
        <Msg msg={send.msg} />
      </Section>
      <Section title="History">
        <div className="list">{(x?.history || []).map((h, k) => <div key={k} className="list-row"><span className="small">{fmtDate(h.created_at)} · {h.target} {h.account_ref || ''}</span><span>{kes(h.amount)} <span className="pill">{h.status}</span></span></div>)}</div>
      </Section>
    </Page>
  );
}

// ---------------- Admin: businesses ----------------
const KYC_LABEL = { none: 'Not started', details_saved: 'Add the papers', kyc_submitted: 'Papers to approve', approved: 'Approved', rejected: 'Rejected', personal: 'Personal' };
export function AdminBusinesses() {
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const d = useAsync(() => api(`/adminbiz?${new URLSearchParams(Object.entries({ kind, q }).filter(([, v]) => v))}`), [kind, q]);
  const [creating, setCreating] = useState(false);
  return (
    <Page title="Businesses" back="/admin">
      <p className="small">Every business here has its own Jamii Wallet, and what customers pay goes into it. Admins can see the money but never move it.</p>
      <div className="chips">{[['', 'All'], ...CATEGORY_LIST, ['temporary', 'Customer collections']].map(([k, l]) => <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{l}</button>)}</div>
      <input aria-label="Search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
      {creating ? <NewBusiness groups={d.data?.groups || []} onDone={() => { setCreating(false); d.reload(); }} /> : <Btn onClick={() => setCreating(true)}>+ Register a business</Btn>}
      <div className="list">{(d.data?.items || []).map((m) => (
        <Link key={m.id} to={`/admin/businesses/${m.id}`} className="list-row"><div>{m.business_name} <span className="pill">{m.kind}</span><div className="small muted">{m.owner_name} · {m.owner_phone}{m.logins ? ` · ${m.logins}` : ''}</div></div>
          <div className="small" style={{ textAlign: 'right' }}><span className={`pill ${m.status === 'active' ? 'pill-ok' : ''}`}>{m.status}</span><div>{KYC_LABEL[m.kyc_status] || m.kyc_status}</div><div>{kes(m.month_sales)} this month</div></div></Link>
      ))}</div>
    </Page>
  );
}
function NewBusiness({ groups, onDone }) {
  const { f, msg, busy, run, bind } = useForm({ kind: 'supermarket', businessName: '', location: '', ownerName: '', ownerPhone: '', ownerEmail: '', kraPin: '', registrationNumber: '', slug: '', color: '#F26A12', groupId: '' });
  return (
    <div className="card stack">
      <b>Register a business</b>
      <Field label="Category (sets their dashboard)"><select {...bind('kind')}>{CATEGORY_LIST.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      <Field label="Business name"><input {...bind('businessName')} /></Field>
      <div className="row gap"><Field label="Location"><input {...bind('location')} /></Field><Field label="KRA PIN"><input {...bind('kraPin')} /></Field></div>
      <Field label="Registration no."><input {...bind('registrationNumber')} /></Field>
      <div className="row gap"><Field label="Owner name"><input {...bind('ownerName')} /></Field><Field label="Owner phone"><input inputMode="tel" {...bind('ownerPhone')} /></Field></div>
      <Field label="Owner Gmail (signs in with Google)"><input type="email" {...bind('ownerEmail')} placeholder="owner@gmail.com" /></Field>
      <div className="row gap"><Field label="App address /b/…"><input {...bind('slug')} placeholder="mbagathi-mart" /></Field><Field label="Brand colour"><input type="color" {...bind('color')} /></Field></div>
      {groups.length > 0 && <Field label="Company group"><select {...bind('groupId')}><option value="">None</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>}
      <Btn loading={busy} onClick={() => run(async () => {
        const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v !== ''));
        const r = await api('/adminbiz', { method: 'POST', body }); onDone(); return r.next;
      })}>Register</Btn>
      <Msg msg={msg} />
    </div>
  );
}
const fileToData = (file) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); });
export function AdminBusiness() {
  const { id } = useParams();
  const d = useAsync(() => api(`/adminbiz/${id}`), [id]);
  const s1 = useForm({ registrationNumber: '', kraPin: '', directorName: '', directorIdNumber: '' });
  const docs = useForm({});
  const inv = useForm({ email: '', phone: '', role: 'manager', erpRole: 'cashier' });
  const st = useForm({});
  const x = d.data;
  if (!x) return <Page title="Business" back="/admin/businesses">{d.error && <Alert>{d.error}</Alert>}</Page>;
  const m = x.merchant;
  return (
    <Page title={m.business_name} back="/admin/businesses" action={<button className="btn btn-ghost" onClick={() => viewAs(m)}><Icon name="eye" size={18} /> View dashboard</button>}>
      <div className="stats"><Stat label="Wallet (view only)" value={x.walletBalance != null ? kes(x.walletBalance) : '—'} /><Stat label="Today" value={kes(x.sales.today)} /><Stat label="This month" value={kes(x.sales.month)} /></div>
      <div className="card small">{m.kind} · {m.status} · KYC: <b>{KYC_LABEL[m.kyc_status] || m.kyc_status}</b> · wallet {m.waas_account || 'not yet'} · till {m.till_code}{m.slug ? <> · app <a className="link" href={`/b/${m.slug}`}>/b/{m.slug}</a></> : ''}</div>
      <div className="row gap">
        {m.status !== 'active' && <Btn onClick={() => st.run(async () => { await api(`/adminbiz/${id}`, { method: 'PATCH', body: { status: 'active' } }); d.reload(); return 'Active'; })}>Activate</Btn>}
        {m.status === 'active' && <Btn variant="danger" onClick={() => st.run(async () => { if (!confirm('Suspend? They stop collecting; their wallet money stays theirs.')) return 'Cancelled'; await api(`/adminbiz/${id}`, { method: 'PATCH', body: { status: 'suspended' } }); d.reload(); return 'Suspended'; })}>Suspend</Btn>}
      </div>
      <Msg msg={st.msg} />

      {m.settlement_mode === 'WAAS' && m.kyc_status !== 'approved' && (
        <Section title="Open their Jamii Wallet (KYC)" open>
          <ol className="steps">{['Business details', 'Upload the papers', 'An admin approves them'].map((l, k) => <li key={l} className={['details_saved', 'kyc_submitted', 'approved'].indexOf(m.kyc_status) >= k ? 'done' : ''}>{l}</li>)}</ol>
          {['none', 'rejected'].includes(m.kyc_status) && <>
            <div className="row gap"><Field label="Registration no."><input {...s1.bind('registrationNumber')} /></Field><Field label="KRA PIN"><input {...s1.bind('kraPin')} /></Field></div>
            <div className="row gap"><Field label="Director name"><input {...s1.bind('directorName')} /></Field><Field label="Director ID no."><input inputMode="numeric" {...s1.bind('directorIdNumber')} /></Field></div>
            <Btn loading={s1.busy} onClick={() => s1.run(async () => { const r = await api(`/adminbiz/${id}/wallet/signup`, { method: 'POST', body: s1.f }); d.reload(); return r.message; })}>Open the wallet</Btn>
            <Msg msg={s1.msg} />
          </>}
          {m.kyc_status === 'details_saved' && <div className="stack">
            {[['businessKraPin', 'Business KRA PIN certificate'], ['businessRegistrationCertificate', 'Registration certificate'], ['directorIdCardFront', 'Director ID (front)'], ['directorIdCardBack', 'Director ID (back)'], ['directorKraPin', 'Director KRA PIN']].map(([k, l]) => (
              <label key={k} className="row between"><span className="small">{l} {docs.f[k] ? '✓' : ''}</span><input type="file" accept="image/jpeg,image/png,application/pdf" onChange={async (e) => docs.setF({ ...docs.f, [k]: await fileToData(e.target.files[0]) })} /></label>
            ))}
            <Btn loading={docs.busy} disabled={Object.keys(docs.f).length < 5} onClick={() => docs.run(async () => { const r = await api(`/adminbiz/${id}/wallet/kyc`, { method: 'POST', body: docs.f }); d.reload(); return r.message; })}>Save the papers</Btn>
            <Msg msg={docs.msg} />
          </div>}
          {m.kyc_status === 'kyc_submitted' && <Link className="btn btn-primary" to="/admin/olefi?tab=papers">Look at the papers</Link>}
        </Section>
      )}

      <Section title="Gmail logins" open>
        <div className="list">{x.invites.map((i) => <div key={i.id} className="list-row"><span>{i.email}<span className="small muted"> · {i.role}/{i.erp_role} · {i.accepted_at ? 'signed in' : 'not yet'}</span></span>
          <button className="link small" onClick={async () => { await api(`/adminbiz/${id}/invites/${i.id}`, { method: 'DELETE' }); d.reload(); }}>Remove</button></div>)}</div>
        <div className="row gap"><input aria-label="Gmail" type="email" placeholder="name@gmail.com" {...inv.bind('email')} /><input aria-label="Phone" inputMode="tel" placeholder="Phone" {...inv.bind('phone')} /></div>
        <div className="row gap"><select aria-label="Role" {...inv.bind('role')}><option value="owner">Owner</option><option value="manager">Manager</option><option value="operator">Staff</option></select>
          <select aria-label="ERP role" {...inv.bind('erpRole')}>{['admin', 'supervisor', 'cashier', 'storekeeper', 'buyer', 'accountant', 'hr'].map((r) => <option key={r}>{r}</option>)}</select>
          <Btn onClick={() => inv.run(async () => { await api(`/adminbiz/${id}/invites`, { method: 'POST', body: inv.f }); d.reload(); return 'Invited — they sign in with Google'; })}>Add</Btn></div>
        <Msg msg={inv.msg} />
      </Section>
      <Section title="Staff">
        <div className="list">{x.staff.map((s, k) => <div key={k} className="list-row"><span>{s.name}<span className="small muted"> {s.email || s.phone}</span></span><span className="small">{s.role} / {s.erp_role || '—'}</span></div>)}</div>
      </Section>
      {m.slug && <Section title="Their app"><QrImage value={`${location.origin}/b/${m.slug}`} size={140} /><span className="small">Staff open this and "Add to Home screen" — it installs with the business's name and colour.</span></Section>}
    </Page>
  );
}

/** v8: the Jamii owner opens any business dashboard read-only (no money can move, nothing can be changed). */
export function viewAs(m) {
  try { sessionStorage.setItem('tt_view_as', JSON.stringify({ id: m.id, business_name: m.business_name, kind: m.kind, org_type: m.org_type, role: 'viewer', viewOnly: true })); } catch { /* ignore */ }
  merchantStore.set(m.id);
  window.location.href = inApp('/merchant');
}