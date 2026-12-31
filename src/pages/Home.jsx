/**
 * Home: live TV on top (NTV Kenya is already on), the two pay buttons, the big icon cards, live TV and offers, then your feed.
 * Visitors see the same page; pay buttons ask for their number first.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, kes } from '../api.js';
import { useAuth } from '../auth.jsx';
import { LangToggle, useT } from '../i18n.jsx';
import { DemoStats } from '../components/DemoMode.jsx';
import InvestorWelcome from '../components/InvestorWelcome.jsx';
import { HomeFeed } from '../components/Feed.jsx';
import Icon from '../components/Icon.jsx';
import { InstallCard, InstallTop } from '../components/Install.jsx';
import { loginTo } from '../components/SignIn.jsx';
import Spotlight, { useSpotlight } from '../components/Spotlight.jsx';
import HomeTv from '../components/HomeTv.jsx';
import { Sheet } from '../components/Engage.jsx';
import { Alert, Page, VerifiedTick, pinnedPages, recentPages, syncPins, useAsync } from '../components/ui.jsx';
import { getPrefs } from '../prefs.js';
import { useApp } from '../appmode.jsx';
import { Approvals } from './client/Home5.jsx';
import { WalletPrompt } from './Events.jsx';
import { Notices } from './Join.jsx';
import { NewTicketPrompt } from './Tickets.jsx';

// #84: remember which QR poster brought this person (counted when they sign up)
try { const c = new URLSearchParams(location.search).get('cmp'); if (c) localStorage.setItem('tt_cmp', c); } catch { /* ignore */ }

const TILES = {
  live: ['/live', 'live', 'pink', 'Jamii Live', 'TV, radio, stations and broadcasts'], market: ['/market', 'bag', 'orange', 'Jamii Market', 'Shops, products, orders and deals'],
  social: ['/onea', 'users', 'blue', 'Onea', 'Friends, posts, reels and groups'], events: ['/events', 'calendar', 'violet', 'Jamii Events', 'Tickets and experiences'],
  travel: ['/getgo', 'bus', 'teal', 'GetGo', 'Buses, SGR, flights, cabs and boda'], parcel: ['/getgo/parcel', 'package', 'amber', 'GetGo Parcel', 'Send parcels, or someone on an errand'],
  bills: ['/bills', 'bolt', 'amber', 'Pay bills', 'Power, water, TV, school fees'], business: ['/business/apply', 'store', 'green', 'Start a business', 'Get paid by QR'],
  auctions: ['/market/auctions', 'gavel', 'violet', 'Jamii Market Auctions', 'Bid on live auctions'], wallet: ['/wallet', 'wallet', 'teal', 'Jamii Wallet', 'Add money, pay and see receipts'],
  collect: ['/collect', 'collect', 'pink', 'Collect money', 'Group, event, harambee'], family: ['/family', 'family', 'orange', 'Pay-for-me', 'Family and kids. You approve'],
  jobs: ['/jobs', 'briefcase', 'slate', 'Jobs', 'Work near you'], profiles: ['/profiles', 'user', 'blue', 'Professional profiles', 'CVs, connections and jobs'],
  cover: ['/cover', 'shield', 'green', 'Insurance', 'Cover for you and your things'], more: ['/more', 'apps', 'slate', 'All services', 'Everything in Jamii'],
  netiplay: ['/netiplay', 'film', 'red', 'Netiplay', 'Films and shows, watch or download'],
};
const FIRST = ['live', 'market', 'travel', 'events', 'bills', 'business', 'social', 'netiplay', 'parcel', 'auctions', 'wallet', 'collect', 'family', 'jobs', 'profiles', 'cover', 'more'];
/** The big icon cards. What this person uses most comes first; the rest keeps its place, so the eye finds it again. */
function Tiles({ learned, biz, guest, facts }) {
  const [all, setAll] = useState(false), keys = [...(learned || []).filter((k) => TILES[k] && k !== 'business').slice(0, 2), ...FIRST].filter((k, i, a) => a.indexOf(k) === i);
  return <>
    <nav className="big-tiles" aria-label="Services">{(all ? keys : keys.slice(0, 8)).map((k) => {
      const mine = k === 'business' && biz, [to, ic, tone, label, sub] = mine ? ['/merchant', 'store', 'green', 'My business', 'Sales, till, stock and staff'] : TILES[k];
      return <Link key={k} to={guest && k === 'more' ? '/search' : to} className={`big-tile tone-${tone}`}><span className="big-ico" aria-hidden="true"><Icon name={ic} /></span>{k === 'live' && <span className="tile-live">Live</span>}<b>{label}</b><span>{facts[k] || sub}</span></Link>;
    })}</nav>
    <button type="button" className="tiles-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show less' : 'More services'}</button>
  </>;
}
/** Short true facts for the cards, from what is on Jamii right now. */
const factsOf = (fy, st) => {
  const off = Math.max(0, ...(fy?.items || []).map((x) => x.off_pct || 0)), e = fy?.events?.[0], tv = (st || []).filter((c) => c.kind === 'tv').length, rd = (st || []).filter((c) => c.kind === 'radio').length;
  return { live: tv && rd ? `${tv} TV and ${rd} radio stations` : null, market: off >= 5 ? `Deals up to ${off}% off` : null, events: e ? `Next: ${e.title}` : null };
};
/** The two big pay buttons. Visitors are asked for their number first. */
function QuickPay({ guest, bal }) {
  const to = (p) => (guest ? loginTo(p) : p), ref = useRef(null), [pin, setPin] = useState(false);
  // when the big buttons leave the top, a slim pair stays there
  useEffect(() => { const io = new IntersectionObserver(([e]) => setPin(!e.isIntersecting && e.boundingClientRect.top < 60), { rootMargin: '-64px 0px 0px 0px' }); io.observe(ref.current); return () => io.disconnect(); }, []);
  return <>
    <nav className={`pay-pin ${pin ? 'on' : ''}`} aria-label="Pay" inert={!pin}><Link to={to('/qr')} className="qr"><Icon name="qr" size={20} />Show my QR</Link><Link to={to('/scan')}><Icon name="scan" size={20} />Scan to pay</Link></nav>
    <section className="quick-pay" aria-label="Pay" ref={ref}>
      <Link to={to('/qr')} className="qp-btn qp-qr"><span className="qp-ico"><Icon name="qr" size={30} /></span><span><b>Show my QR</b><small>Cashier scans, you approve</small></span></Link>
      <Link to={to('/scan')} className="qp-btn qp-scan"><span className="qp-ico"><Icon name="scan" size={30} /></span><span><b>Scan to pay</b><small>Shop, till, table, bill</small></span></Link>
      <Link to={to('/wallet')} className="qp-bal"><Icon name="wallet" size={18} /> {bal != null ? <>Jamii Wallet <b>{kes(bal)}</b></> : 'Pay by M-Pesa or Jamii Wallet'}<Icon name="chevron" size={14} /></Link>
    </section>
  </>;
}
function Member() {
  const app = useApp(), navTo = useNavigate();
  // Settings → "First page when Jamii opens": go there once per visit (the whole of Jamii only; an app keeps its own first page)
  useEffect(() => { const to = getPrefs().landing; let seen = true; try { seen = !!sessionStorage.getItem('tt_landed'); sessionStorage.setItem('tt_landed', '1'); } catch { /* private mode */ } if (to && to !== '/' && !seen && !app.inApp) navTo(to, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const { user, has } = useAuth(), nav = useNavigate(), home = useAsync(() => api('/w/home'), []), fy = useAsync(() => api('/foryou').catch(() => null), []), sp = useSpotlight(), [approvals, setApprovals] = useState([]);
  useEffect(() => { if (home.data) setApprovals(home.data.approvals || []); }, [home.data]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) api('/w/approvals').then((r) => setApprovals(r.items)).catch(() => { }); }, 4000); return () => clearInterval(t); }, []);
  const c = home.data?.client, first = user?.name?.split(' ')[0] || '', hour = new Date().getHours(), bills = home.data?.bills || [];
  return (
    <Page title={<span className="home-name" title={user?.name}>{first ? first[0] + first.slice(1).toLowerCase() : 'Welcome'} {user?.verified && <VerifiedTick size={18} />}</span>} subtitle={hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}>
      <Approvals items={approvals} onDone={() => { home.reload(); api('/w/approvals').then((r) => setApprovals(r.items)).catch(() => { }); }} />
      <HomeTv />
      <QuickPay bal={c?.waas_status === 'active' ? home.data?.balance : null} />
      <MyDashboard uid={user?.id} />
      {user?.unread > 0 && <Notices key={approvals?.length || 0} />}
      {has('admin') && <Link to="/dashboards" className="owner-link"><Icon name="grid" size={20} /><span className="grow"><b>All dashboards</b><span className="small">Admin, businesses, agents and counties</span></span><Icon name="chevron" size={18} /></Link>}
      {home.error && <Alert>{home.error}</Alert>}
      {c && !c.prompts_enabled && <Alert kind="info">Payment prompts are off, so shops cannot send you a payment request. Turn them on in Settings.</Alert>}
      <Tiles learned={fy.data?.tiles} biz={has('merchant')} facts={factsOf(fy.data, sp.stations)} />
      <Spotlight items={sp.items} loading={sp.loading} pics={fy.data?.items} seller={has('merchant')} />
      <DemoStats />
      <NewTicketPrompt />
      {bills.length > 0 && <section className="card hm-bills"><div className="section-head"><h3>Your bills</h3><Link to="/bills" className="link small">All bills</Link></div>
        {bills.slice(0, 3).map((b) => <button key={b.id} className="bill-row" onClick={() => nav(`/bills?pay=${b.id}`)}><span className="bill-ico"><Icon name={b.kind === 'utility' ? 'bolt' : b.kind === 'jamii' ? 'store' : 'receipt'} size={20} /></span><span className="grow"><b>{b.nickname}</b><span className="small muted">{b.kind === 'jamii' ? b.business_name : b.account_ref}</span></span><span className="amt">{b.last_amount || b.default_amount ? kes(b.last_amount || b.default_amount) : 'Pay'}</span><Icon name="chevron" size={18} /></button>)}</section>}
      <HomeFeed slots={{ 4: <InstallCard />, 9: c && c.waas_status !== 'active' ? <WalletPrompt /> : null }} />
    </Page>
  );
}

// ---------------- My dashboard: widgets the person chooses and orders; the layout follows them to other devices ----------------
const WIDGETS = [['pinned', 'Pinned pages', 'star'], ['hub', 'My tasks', 'check'], ['upcoming', 'Coming up', 'calendar'], ['drafts', 'Unfinished work', 'doc'], ['recent', 'Recently viewed', 'clock']];
const DEFAULT_LAYOUT = WIDGETS.map(([k]) => ({ k, on: true }));
const LKEY = 'tt_home_layout';
const DRAFT_PAGES = { 'post:me': ['Onea post', '/onea'], 'profile:cv': ['Profile edit', '/profiles/me/edit'], 'merchant:onboard': ['Business request', '/merchant/join'], 'event:new': ['New event', '/events/new'] };
const readLayout = () => { try { const l = JSON.parse(localStorage.getItem(LKEY) || 'null'); if (Array.isArray(l)) return [...l.filter((x) => WIDGETS.some(([k]) => k === x.k)), ...DEFAULT_LAYOUT.filter((d) => !l.some((x) => x.k === d.k))]; } catch { /* ignore */ } return DEFAULT_LAYOUT; };
/** "Make Home yours" pops up once: the first time somebody comes back to Jamii, not on the first visit. */
const comesBack = () => {
  try {
    const seen = localStorage.getItem('tt_home_seen'), visit = sessionStorage.getItem('tt_home_visit'); sessionStorage.setItem('tt_home_visit', '1');
    if (!seen) { localStorage.setItem('tt_home_seen', 'first'); return false; }
    if (seen !== 'first' || visit) return false;
    localStorage.setItem('tt_home_seen', 'asked'); return !localStorage.getItem(LKEY);
  } catch { return false; }
};
function MyDashboard({ uid }) {
  const [layout, setLayout] = useState(readLayout), [edit, setEdit] = useState(comesBack), [q, setQ] = useSearchParams(), [pins, setPins] = useState(pinnedPages);
  const hub = useAsync(() => api('/hub').catch(() => null), []), ev = useAsync(() => api('/social/my-events').catch(() => null), []);
  useEffect(() => { syncPins(); const on = () => setPins(pinnedPages()); addEventListener('tt:pins', on); return () => removeEventListener('tt:pins', on); }, []);
  // the account's layout wins if it is newer (arranged on another device)
  useEffect(() => { api('/me/drafts/home:layout').then((r) => { const l = r?.draft?.data; if (Array.isArray(l)) { try { localStorage.setItem(LKEY, JSON.stringify(l)); } catch { /* full */ } setLayout(readLayout()); } }).catch(() => { }); }, []);
  // the menu: Arrange Home
  useEffect(() => { if (q.get('arrange')) { setEdit(true); setQ({}, { replace: true }); } }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (l) => { setLayout(l); try { localStorage.setItem(LKEY, JSON.stringify(l)); } catch { /* full */ } api('/me/drafts/home:layout', { method: 'PUT', body: { data: l, at: Date.now() } }).catch(() => { }); };
  const move = (i, d) => { const l = [...layout], j = i + d; if (j < 0 || j >= l.length) return;[l[i], l[j]] = [l[j], l[i]]; save(l); };
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const tasks = (hub.data?.items || []).filter((x) => x.kind !== 'note' && x.status !== 'done').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || b.priority - a.priority).slice(0, 4);
  const upcoming = [...(ev.data?.items || []).filter((e) => e.starts_at && Date.parse(e.starts_at) > Date.now()).map((e) => ({ id: e.id, title: e.title, at: e.starts_at, to: `/events/${e.id}` })),
  ...(hub.data?.items || []).filter((x) => x.due && x.status !== 'done' && x.kind === 'reminder').map((x) => ({ id: x.id, title: x.title, at: `${x.due.length > 10 ? x.due : `${x.due}T08:00`}:00+03:00`, to: `/hub?item=${x.id}` }))]
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 3);
  const drafts = Object.keys(localStorage).filter((k) => k.startsWith(`tt_draft:${uid || 'me'}:`)).map((k) => k.split(':').slice(2).join(':')).filter((k) => DRAFT_PAGES[k]);
  const recent = recentPages().slice(0, 6);
  const body = {
    pinned: pins.length ? <div className="row wrap" style={{ gap: 6 }}>{pins.map((x) => <Link key={x.path} to={x.path} className="chip">★ {x.title}</Link>)}</div> : <span className="small muted">On any page, open the menu and tap “Help and pin this page”.</span>,
    hub: tasks.length ? <div className="stack" style={{ gap: 4 }}>{tasks.map((x) => <Link key={x.id} to={`/hub?item=${x.id}`} className="list-row" style={{ color: 'inherit' }}><span className="grow">{x.title}</span>{x.due && <span className="small" style={{ color: x.due.slice(0, 10) < today ? '#DC2626' : undefined }}>{x.due.slice(0, 10) === today ? 'Today' : x.due.slice(0, 10) < today ? 'Overdue' : new Date(`${x.due.slice(0, 10)}T12:00:00+03:00`).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}</span>}</Link>)}</div> : <span className="small muted">No open tasks. <Link to="/hub" className="link">Add one in the Hub</Link>.</span>,
    upcoming: upcoming.length ? <div className="stack" style={{ gap: 4 }}>{upcoming.map((x) => <Link key={x.id} to={x.to} className="list-row" style={{ color: 'inherit' }}><span className="grow">{x.title}</span><span className="small muted">{new Date(x.at).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></Link>)}</div> : <span className="small muted">Nothing coming up. <Link to="/calendar" className="link">Open My calendar</Link>.</span>,
    drafts: drafts.length ? <div className="row wrap" style={{ gap: 6 }}>{drafts.map((k) => <Link key={k} to={DRAFT_PAGES[k][1]} className="chip">✎ {DRAFT_PAGES[k][0]}</Link>)}</div> : <span className="small muted">No unfinished forms.</span>,
    recent: recent.length ? <div className="row wrap" style={{ gap: 6 }}>{recent.map((x) => <Link key={x.path} to={x.path} className="chip">{x.title}</Link>)}</div> : <span className="small muted">Pages you open show here.</span>,
  };
  const links = { hub: '/hub', upcoming: '/calendar' };
  return (
    <section className="card stack" aria-label="My dashboard" style={{ gap: 12 }}>
      <b>My dashboard</b>
      {edit && <Sheet title="Make Home yours" onClose={() => setEdit(false)}><div className="stack" style={{ gap: 6 }}>
        <span className="small muted">Choose what you want to see on Home, and the order.</span><div className="stack" style={{ gap: 6 }}>
        {layout.map((w, i) => {
          const [, l, ic] = WIDGETS.find(([k]) => k === w.k); return (
            <div key={w.k} className="list-row" style={{ alignItems: 'center' }}>
              <label className="row grow" style={{ gap: 10 }}><input type="checkbox" checked={w.on} onChange={() => save(layout.map((x) => (x.k === w.k ? { ...x, on: !x.on } : x)))} /> <Icon name={ic} size={16} /> {l}</label>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${l} up`}>↑</button>
              <button type="button" className="btn btn-ghost btn-small" onClick={() => move(i, 1)} disabled={i === layout.length - 1} aria-label={`Move ${l} down`}>↓</button>
            </div>);
        })}
        <button type="button" className="btn btn-ghost btn-small" onClick={() => save(DEFAULT_LAYOUT)}>Reset to the usual layout</button>
        <span className="small muted">Your layout is kept on your account, so it is the same on your other devices. Change it any time from the menu: Arrange Home.</span>
        <button type="button" className="btn btn-primary" onClick={() => setEdit(false)}>Done</button>
      </div></div></Sheet>}
      {layout.filter((w) => w.on).map((w) => {
        const [, l, ic] = WIDGETS.find(([k]) => k === w.k); return (
          <div key={w.k} className="stack" style={{ gap: 6 }}>
            <div className="row between"><span className="small dash-h"><Icon name={ic} size={14} /> {l}</span>{links[w.k] && <Link to={links[w.k]} className="link small">See all</Link>}</div>
            {body[w.k]}
          </div>);
      })}
      {!layout.some((w) => w.on) && <span className="small muted">All widgets are hidden. Show some from the menu: Arrange Home.</span>}
    </section>
  );
}

function Visitor() {
  const { t } = useT(), sp = useSpotlight(), fy = useAsync(() => api('/foryou').catch(() => null), []);
  const join = (
    <section className="hm-join"><h2>{t('tagline')}</h2><p>{t('welcomeSub')}</p>
      <div className="hm-roles">{[['qr', t('paying'), t('payingSub')], ['store', t('collecting'), t('collectingSub')], ['agent', t('agent'), t('agentSub')]].map(([ic, a, b]) => <div key={a}><span><Icon name={ic} size={24} /></span><b>{a}</b><p>{b}</p></div>)}</div>
      <Link to={`/login${location.search}`} className="btn btn-primary btn-lg">{t('getStarted')}</Link><span className="small">{t('poweredBy')}</span></section>
  );
  return (
    <Page title="Jamii" action={<span className="hm-acts"><InstallTop /><LangToggle /></span>}>
      <HomeTv />
      <InvestorWelcome />
      <QuickPay guest />
      <InstallCard />
      <Tiles guest facts={factsOf(fy.data, sp.stations)} />
      <Spotlight items={sp.items} loading={sp.loading} pics={fy.data?.items} guest />
      <DemoStats />
      <HomeFeed slots={{ 8: join }} foot={<footer className="hm-foot"><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/security">Security</Link><Link to="/status">Status</Link></footer>} />
    </Page>
  );
}
export default function Home() { const { user } = useAuth(); return user ? <Member /> : <Visitor />; }