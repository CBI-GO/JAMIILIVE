/** Owner: every dashboard in one place. What is waiting comes first. */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, kes, merchantStore } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { Alert, Page, useAsync } from '../../components/ui.jsx';
import { viewAs } from '../v5/Business5.jsx';

const ADMIN = [
  ['/admin', 'shield', 'Payments and people', 'Totals, alerts, complaints, checks'], ['/admin/centre', 'check', 'Admin Centre', 'Tasks, incidents, feature testing, releases, knowledge base'], ['/admin/glance', 'bag', 'Market and shops', 'Verify shops, ads, example shops'], ['/admin/applications', 'doc', 'Business applications', 'Check papers, approve'],
  ['/admin/businesses', 'store', 'All businesses', 'Wallets, plans, invitations'], ['/admin?tab=agents', 'agent', 'Agents', 'Approve, freeze, commissions'], ['/admin/drivers', 'car', 'Drivers and couriers', 'Approve licences'],
  ['/admin/partners', 'handshake', 'Insurers and lenders', 'Cover, pension, credit'], ['/admin/pilot', 'trend', 'Pilot numbers', 'Share a live link'], ['/admin/v6', 'help', 'Support and approvals', 'Tickets, two-admin approvals'], ['/admin/platform', 'settings', 'Platform tools', 'Posters, incidents, audit'],
];
export default function Dashboards() {
  const { merchants, refresh, has } = useAuth(), nav = useNavigate();
  const a = useAsync(() => api('/admin/overview').catch(() => null), []), g = useAsync(() => api('/market/admin/glance').catch(() => null), []);
  const [q, setQ] = useState(''), [list, setList] = useState(null), [err, setErr] = useState('');
  useEffect(() => { const t = setTimeout(() => api(`/adminbiz${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`).then((r) => setList(r.items || r.businesses || [])).catch((e) => setErr(e.message)), 250); return () => clearTimeout(t); }, [q]);
  const s = a.data?.stats || {}, c = g.data?.counts || {};
  const todo = [[c.business_pending, 'business applications', '/admin/applications'], [c.shops_pending, 'shops to verify', '/admin/glance#pending'], [c.auctioneers_pending, 'auctioneers to verify', '/admin/glance#pending'], [s.agents_pending, 'agents to approve', '/admin?tab=agents'], [s.open_complaints, 'open complaints', '/admin?tab=complaints'], [s.open_alerts, 'risk alerts', '/admin?tab=alerts'], [s.recon_open, 'payments to check', '/admin?tab=recon']].filter(([n]) => Number(n) > 0);
  return (
    <Page title="All dashboards" back="/">
      <div className="dash-kpis">{[[kes(s.volume), 'Paid through Jamii'], [s.paid_count ?? '–', 'Payments'], [s.clients ?? '–', 'Customers'], [s.merchants ?? '–', 'Businesses'], [c.orders_today ?? '–', 'Market orders today']].map(([v, l]) => <div key={l}><b>{v}</b><span>{l}</span></div>)}</div>
      <section className="dash-todo"><h3>Waiting for you</h3>{todo.length ? <div className="dash-chips">{todo.map(([n, l, to]) => <Link key={l} to={to}><b>{n}</b> {l}</Link>)}</div> : <p className="muted">{a.loading || g.loading ? 'Checking…' : 'Nothing is waiting.'}</p>}</section>
      <section><h3 className="section-title">Jamii admin</h3><div className="dash-grid">{ADMIN.map(([to, ic, t, sub]) => <Link key={to} to={to}><span className="dash-ico"><Icon name={ic} size={22} /></span><span className="grow"><b>{t}</b><span className="small muted">{sub}</span></span><Icon name="chevron" size={16} /></Link>)}{has('agent') && <Link to="/agent"><span className="dash-ico"><Icon name="agent" size={22} /></span><span className="grow"><b>My agent desk</b><span className="small muted">Register customers</span></span><Icon name="chevron" size={16} /></Link>}</div></section>
      {merchants?.length > 0 && <section><h3 className="section-title">My businesses</h3><div className="dash-grid">{merchants.map((m) => <button key={m.id} type="button" onClick={async () => { merchantStore.set(m.id); await refresh(); nav(m.org_type === 'county' ? '/county' : '/merchant'); }}><span className="dash-ico"><Icon name={m.org_type === 'county' ? 'county' : 'store'} size={22} /></span><span className="grow"><b>{m.business_name}</b><span className="small muted">{m.role}</span></span><Icon name="chevron" size={16} /></button>)}</div></section>}
      <section><h3 className="section-title">Open any dashboard</h3><p className="small muted">You see what the business, school or county sees. You can look, not change.</p>
        <div className="search-row with-ico"><Icon name="search" size={18} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Business name or phone" aria-label="Find a business" /></div>
        <Alert>{err}</Alert>
        <div className="dash-grid">{(list || []).slice(0, 24).map((m) => <button key={m.id} type="button" onClick={() => viewAs(m)}><span className="dash-ico"><Icon name={m.org_type === 'county' ? 'county' : 'store'} size={22} /></span><span className="grow"><b>{m.business_name}</b><span className="small muted">{[m.org_type === 'county' ? 'County' : m.category, m.status].filter(Boolean).join(' · ')}</span></span><Icon name="eye" size={16} /></button>)}</div>
        {list && !list.length && <p className="muted">No business found.</p>}
      </section>
    </Page>
  );
}