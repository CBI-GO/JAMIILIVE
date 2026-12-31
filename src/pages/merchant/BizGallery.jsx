/**
 * v16 Business gallery: tap any of the 16 business categories to see the admin dashboard that kind of business gets —
 * its numbers, its tools and its staff roles. For testing and for showing customers what Jamii does for their trade.
 * Your own business (when set up) shows live numbers from /team/dashboard.
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, kes } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Page, useAsync } from '../../components/ui.jsx';
import { TOOLS } from '../../categories.js';

const LOOK = {
  retail: ['#EA580C', 'bag'], food: ['#DC2626', 'utensils'], stays: ['#7C3AED', 'door'], health: ['#0891B2', 'heart'],
  education: ['#1D4ED8', 'cap'], transport: ['#0E7490', 'bus'], auto: ['#475569', 'car'], beauty: ['#DB2777', 'sparkle'],
  events: ['#9333EA', 'ticket'], professional: ['#334155', 'briefcase'], property: ['#0F766E', 'store'], agri: ['#15803D', 'leaf'],
  faith: ['#B45309', 'gift'], trades: ['#A16207', 'wrench'], online: ['#4F46E5', 'laptop'], public: ['#1E40AF', 'county'],
};
// Sample numbers so every dashboard can be previewed before a real business exists
const KPI = {
  retail: [['Sales today', 84250, 'kes'], ['Receipts', 312], ['Low stock', 9, 'warn'], ['Escrow orders', 6]],
  food: [['Sales today', 61400, 'kes'], ['Open tables', 11], ['Kitchen queue', 7, 'warn'], ['Tips today', 3200, 'kes']],
  stays: [['Rooms in use', '38 / 52'], ['Check-ins today', 14], ['Folio balance', 218000, 'kes'], ['Housekeeping', 6, 'warn']],
  health: [['Patients today', 126], ['Waiting', 18, 'warn'], ['Pharmacy sales', 47300, 'kes'], ['SHA claims', 32]],
  education: [['Learners', 1240], ['In school now', 1186], ['Absent today', 23, 'warn'], ['Fees today', 412500, 'kes']],
  transport: [['Trips today', 46], ['Tickets sold', 1384], ['Seats left', 212], ['Fares today', 1268000, 'kes']],
  auto: [['Cars in bay', 9], ['Jobs done', 14], ['Parts sold', 58400, 'kes'], ['Awaiting pay', 3, 'warn']],
  beauty: [['Bookings today', 27], ['Walk-ins', 8], ['Sales', 38900, 'kes'], ['Stylists in', 6]],
  events: [['Tickets sold', 2480], ['Checked in', 1912], ['Gate rate', '64/min'], ['Sales', 3720000, 'kes']],
  professional: [['Open invoices', 18], ['Paid this week', 486000, 'kes'], ['Clients', 72], ['Overdue', 4, 'warn']],
  property: [['Units', 148], ['Rent collected', 2140000, 'kes'], ['Arrears', 11, 'warn'], ['Viewings', 5]],
  agri: [['Farmers', 860], ['Kg delivered', '12,480'], ['Paid out', 640000, 'kes'], ['Inputs sold', 92]],
  faith: [['Givers this week', 412], ['Tithes & offerings', 286000, 'kes'], ['Harambee', 74, '%'], ['Members', 1320]],
  trades: [['Jobs open', 12], ['Quotes sent', 7], ['Paid today', 41200, 'kes'], ['Late', 2, 'warn']],
  online: [['Orders today', 96], ['In escrow', 184000, 'kes'], ['Out for delivery', 21], ['Returns', 2, 'warn']],
  public: [['Payments today', 2318], ['Collected', 4870000, 'kes'], ['Permits issued', 146], ['Enforcement', 37]],
};
const EXTRA = {
  education: [['/inst', 'cap', 'School dashboard', 'Learners, roll call, fees, gate, live feed'], ['/inst/rollcall', 'check', 'Roll call', 'Absent → parent WhatsApp'], ['/inst/gate', 'door', 'Gate', 'ID, pick-up, leave-out, visitors'], ['/inst/admissions', 'idcard', 'Admissions', 'Online applications']],
  transport: [['/getgo/manage', 'bus', 'Trips & fleet', 'Seat maps, manifests, boarding scan'], ['/getgo', 'route', 'See it as a passenger', 'Search & book a seat']],
  events: [['/events/new', 'ticket', 'Sell tickets', 'Tiers, seats, gate scan'], ['/events', 'calendar', 'Events feed', 'What buyers see']],
  retail: [['/settings/integrations', 'layers', 'Stock sync & e-receipts', 'POS → app inventory, receipts to buyers'], ['/market/sales', 'truck', 'Escrow deliveries', 'Pack, rider, buyer confirms']],
  online: [['/market/sales', 'truck', 'Escrow deliveries', 'Pack, rider, buyer confirms'], ['/settings/integrations', 'layers', 'Inventory API', 'Sync your catalogue']],
};
const fmt = (v, u) => (u === 'kes' ? kes(v) : u === '%' ? `${v}%` : typeof v === 'number' ? v.toLocaleString() : v);

function useCatalog() {
  return useAsync(() => (window.__CAT__ ? Promise.resolve(window.__CAT__) : api('/biz/catalog')), []);
}

export function BizGallery() {
  const c = useCatalog();
  const cats = c.data?.categories || [];
  return (
    <Page title="Business dashboards" subtitle="Tap a category to open its admin dashboard" back="/merchant">
      <div className="bg-grid">{cats.map((k) => { const [col, ic] = LOOK[k.key] || ['#334155', 'store']; return (
        <Link key={k.key} to={`/biz/gallery/${k.key}`} className="bg-tile" style={{ '--c': col }}>
          <span className="bg-ico"><Icon name={ic} size={24} /></span><b>{k.label}</b><span className="small">{k.subs.length} types · {k.modules.length} tools</span>
        </Link>); })}</div>
    </Page>
  );
}

export function CategoryDashboard() {
  const { cat } = useParams();
  const c = useCatalog();
  const mine = useAsync(() => api('/team/dashboard').catch(() => null), []);
  const k = (c.data?.categories || []).find((x) => x.key === cat);
  const [sub, setSub] = useState('');
  if (!k) return <Page title="Dashboard" back="/biz/gallery"><div className="lv-skel"><div /><div /></div></Page>;
  const [col, ic] = LOOK[k.key] || ['#334155', 'store'];
  const live = mine.data && mine.data.category === k.key;
  const kpis = live ? [['Sales today', mine.data.payments.today, 'kes'], ['Payments', mine.data.payments.today_n], ['This week', mine.data.payments.week, 'kes'],
    ...(mine.data.people != null ? [['Learners', mine.data.people], ['In school', mine.data.inside], ['Absent', mine.data.absent, 'warn']] : []),
    ...(mine.data.trips_today != null ? [['Trips today', mine.data.trips_today], ['Tickets', mine.data.tickets_today]] : []),
    ['Escrow open', mine.data.orders_open || 0]] : KPI[k.key] || [];
  const s = k.subs.find((x) => x.key === sub) || k.subs[0];
  const tools = [...k.modules, ...(k.questions || []).map((q) => q.module)].filter((m, i, a) => a.indexOf(m) === i).map((m) => TOOLS[m] && { key: m, ...TOOLS[m] }).filter(Boolean);
  return (
    <Page title={k.label} subtitle={live ? 'Your business · live' : 'Preview · sample numbers'} back="/biz/gallery">
      <section className="cd-hero" style={{ '--c': col }}>
        <span className="cd-ico"><Icon name={ic} size={28} /></span>
        <div className="grow"><b>{s.label}</b><span>{k.subs.length} kinds of {k.label.toLowerCase()} · {(k.roles || []).length} staff roles</span></div>
      </section>
      <div className="chips scroll">{k.subs.map((x) => <button key={x.key} type="button" className={`chip ${s.key === x.key ? 'on' : ''}`} onClick={() => setSub(x.key)}>{x.label}</button>)}</div>
      <section className="cd-kpis">{kpis.map(([l, v, u]) => <div key={l} className={`im-card ${u === 'warn' ? 'warn' : ''}`}><span>{l}</span><b>{fmt(v, u)}</b></div>)}</section>
      <section className="cd-actions">
        <Link to="/merchant/paycode" className="cd-act pay"><Icon name="qr" size={22} /><b>Show my code</b><span>Get paid</span></Link>
        <Link to="/scan" className="cd-act scan"><Icon name="scan" size={22} /><b>Scan client</b><span>Charge a QR</span></Link>
      </section>
      {EXTRA[k.key] && <section className="inst-sec"><h3><Icon name="star" size={18} /> Made for {k.label.toLowerCase()}</h3>
        <div className="cd-extra">{EXTRA[k.key].map(([to, i2, l, d]) => <Link key={to + l} to={to} className="cd-x" style={{ '--c': col }}><Icon name={i2} size={20} /><b>{l}</b><span className="small muted">{d}</span></Link>)}</div></section>}
      <section className="inst-sec"><h3><Icon name="grid" size={18} /> Tools switched on</h3>
        <div className="big-tiles small">{tools.map((t) => <Link key={t.key} to={t.to} className={`big-tile tone-${t.tone}`}><span className="big-ico"><Icon name={t.icon} /></span><b>{t.label}</b><span>{t.sub}</span></Link>)}</div></section>
      <section className="inst-sec"><h3><Icon name="users" size={18} /> Staff roles</h3>
        <div className="cd-roles">{(k.roles || []).map((r) => <span key={r.key} className="cd-role"><b>{r.label}</b><small>{r.perms.length} permissions</small></span>)}</div></section>
      {(k.questions || []).length > 0 && <section className="inst-sec"><h3>Set-up asks</h3>{k.questions.map((q) => <div key={q.key} className="list-row"><span className="small">{q.label}</span><span className="small muted">adds {TOOLS[q.module]?.label || q.module}</span></div>)}</section>}
      <Link to="/merchant/setup" className="btn btn-primary btn-lg">Use this for my business</Link>
    </Page>
  );
}