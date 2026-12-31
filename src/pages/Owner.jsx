/** The owner's home and account. Real numbers only; demo data has its own switch. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, kes } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../components/ui.jsx';
import { DemoPanel } from '../components/DemoMode.jsx';
import { nice } from '../components/Feed.jsx';
import { OWNER_TOOLS } from '../components/OwnerMode.jsx';

const nf = (n) => Number(n || 0).toLocaleString('en-KE');

export default function OwnerHome() {
  const { user } = useAuth();
  const d = useAsync(() => api('/market/admin/glance'), []);
  const c = d.data?.counts;
  const todo = c ? [['shops_pending', 'shops to verify', '/admin/glance#pending'], ['auctioneers_pending', 'auctioneers to verify', '/admin/glance#pending'], ['business_pending', 'business applications to check', '/admin/applications'], ['reports', 'reports from people to read', '/moderation'], ['errors', 'things that broke', '/admin/errors']].filter(([k]) => c[k] > 0) : [];
  return (
    <Page title={`Hello, ${nice(user.name).split(' ')[0]}`} subtitle="Jamii owner">
      {d.error && <Alert>{d.error}</Alert>}
      <section className="card owner-hero">
        <div><b>{c ? nf(c.users) : '–'}</b><span>real users</span></div>
        <div><b>{c ? nf(c.users_today) : '–'}</b><span>joined today</span></div>
        <div><b>{c ? nf(c.orders_today) : '–'}</b><span>orders today</span></div>
        <div><b>{c ? kes(c.fees_month) : '–'}</b><span>fees this month</span></div>
      </section>
      <section className="stack owner-todo" aria-label="Waiting for you">
        {todo.map(([k, label, to]) => <Link key={k} to={to} className="owner-row hot"><b>{nf(c[k])}</b><span className="grow">{label}</span><Icon name="chevron" size={16} /></Link>)}
        {c && !todo.length && <div className="owner-row"><Icon name="check" size={18} /><span className="grow">Nothing is waiting for you</span></div>}
      </section>
      <DemoPanel onChange={d.reload} />
      {OWNER_TOOLS.map(([title, list]) => (
        <section key={title}>
          <h3 className="section-title">{title}</h3>
          <div className="owner-tools">{list.map(([to, ic, t, s]) => <Link key={to} to={to} className="owner-tool"><Icon name={ic} size={22} /><b>{t}</b>{s && <span>{s}</span>}</Link>)}</div>
        </section>
      ))}
    </Page>
  );
}

export function OwnerAccount() {
  const { user, logout } = useAuth();
  const [f, setF] = useState({ oldPin: '', newPin: '', again: '' }); const [msg, setMsg] = useState({}); const [busy, setBusy] = useState(false);
  const pin = (k) => ({ type: 'password', inputMode: 'numeric', maxLength: 6, autoComplete: k === 'oldPin' ? 'current-password' : 'new-password', value: f[k], onChange: (e) => setF({ ...f, [k]: e.target.value.replace(/\D/g, '') }) });
  const save = async (e) => {
    e.preventDefault(); setMsg({});
    if (f.newPin !== f.again) return setMsg({ err: 'The two new PINs are not the same.' });
    setBusy(true);
    try { await api('/auth/pin/change', { method: 'POST', body: { oldPin: f.oldPin, newPin: f.newPin } }); setF({ oldPin: '', newPin: '', again: '' }); setMsg({ ok: 'PIN changed' }); } catch (x) { setMsg({ err: x.message }); } finally { setBusy(false); }
  };
  return (
    <Page title="Owner account" subtitle="Jamii owner" back="/owner">
      <section className="card stack"><b>{user.name}</b><span className="muted">0{String(user.phone).slice(3)}</span><span className="small muted">This number and the owner email open the owner account. It has no customer, business or agent role.</span></section>
      <form className="card stack" onSubmit={save}>
        <b>Change PIN</b>
        <Field label="Current PIN"><input {...pin('oldPin')} required /></Field>
        <div className="grid-2"><Field label="New PIN (4 to 6 digits)"><input {...pin('newPin')} required minLength={4} /></Field><Field label="New PIN again"><input {...pin('again')} required minLength={4} /></Field></div>
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
        <Btn type="submit" loading={busy}>Save PIN</Btn>
      </form>
      <Link to="/account-security" className="owner-row"><Icon name="shield" size={18} /><span className="grow">Two-step sign-in (authenticator app)</span><Icon name="chevron" size={16} /></Link>
      <Btn variant="danger-soft" onClick={logout}>Log out</Btn>
    </Page>
  );
}