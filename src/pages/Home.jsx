/**
 * Home: live TV on top (NTV Kenya is already on), the two pay buttons, the big icon cards, live TV and offers, then your feed.
 * Visitors see the same page; pay buttons ask for their number first.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api, kes } from '../api.js';
import { useAuth } from '../auth.jsx';
import { LangToggle, useT } from '../i18n.jsx';
import { DemoStats } from '../components/DemoMode.jsx';
import InvestorWelcome from '../components/InvestorWelcome.jsx';
import AdSlot from '../components/AdSlot.jsx';
import { HomeFeed } from '../components/Feed.jsx';
import Icon from '../components/Icon.jsx';
import { InstallTop } from '../components/Install.jsx';
import { loginTo } from '../components/SignIn.jsx';
import Spotlight, { useSpotlight } from '../components/Spotlight.jsx';
import HomeTv from '../components/HomeTv.jsx';
import { firstPage, markLanded } from '../components/StartPage.jsx';
import { Alert, Page, VerifiedTick, useAsync } from '../components/ui.jsx';
import { useApp } from '../appmode.jsx';
import { Approvals } from './client/Home5.jsx';
import { WalletPrompt } from './Events.jsx';
import { Notices } from './Join.jsx';
import { NewTicketPrompt } from './Tickets.jsx';

// #84: remember which QR poster brought this person (counted when they sign up)
try { const c = new URLSearchParams(location.search).get('cmp'); if (c) localStorage.setItem('tt_cmp', c); } catch { /* ignore */ }

const TILES = {
  live: ['/live', 'live', 'pink', 'Jamii Live', 'TV, radio, stations and broadcasts'], market: ['/market', 'bag', 'orange', 'Jamii Market', 'Shops, products, orders and deals'],
  social: ['/onea', 'users', 'blue', 'Onea', 'Friends, posts, reels and groups'], events: ['/events', 'ticket', 'violet', 'Jamii Events', 'Tickets and experiences'],
  bookings: ['/bookings', 'calendar', 'orange', 'Bookings', 'Hotels, tables, doctors, tours, classes'],
  travel: ['/getgo', 'bus', 'teal', 'GetGo', 'Buses, SGR, flights, cabs and boda'], parcel: ['/getgo/parcel', 'package', 'amber', 'GetGo Parcel', 'Send parcels, or someone on an errand'],
  bills: ['/bills', 'bolt', 'amber', 'Pay bills', 'Power, water, TV, school fees'], business: ['/business/apply', 'store', 'green', 'Start a business', 'Get paid by QR'],
  auctions: ['/market/auctions', 'gavel', 'violet', 'Jamii Market Auctions', 'Bid on live auctions'], wallet: ['/wallet', 'wallet', 'teal', 'Jamii Wallet', 'Add money, pay and see receipts'],
  collect: ['/collect', 'collect', 'pink', 'Collect money', 'Group, event, harambee'], family: ['/family', 'family', 'orange', 'Pay-for-me', 'Family and kids. You approve'],
  jobs: ['/jobs', 'briefcase', 'slate', 'Jobs', 'Work near you'], profiles: ['/profiles', 'user', 'blue', 'Professional profiles', 'CVs, connections and jobs'],
  cover: ['/cover', 'shield', 'green', 'Insurance', 'Cover for you and your things'], more: ['/more', 'apps', 'slate', 'All services', 'Everything in Jamii'],
  netiplay: ['/netiplay', 'film', 'red', 'Netiplay', 'Films and shows, watch or download'],
};
const FIRST = ['live', 'market', 'bookings', 'travel', 'events', 'bills', 'business', 'social', 'netiplay', 'parcel', 'auctions', 'wallet', 'collect', 'family', 'jobs', 'profiles', 'cover', 'more'];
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
  const { user, has } = useAuth(), nav = useNavigate(), home = useAsync(() => api('/w/home'), []), fy = useAsync(() => api('/foryou').catch(() => null), []), sp = useSpotlight(), [approvals, setApprovals] = useState([]);
  useEffect(() => { if (home.data) setApprovals(home.data.approvals || []); }, [home.data]);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) api('/w/approvals').then((r) => setApprovals(r.items)).catch(() => { }); }, 4000); return () => clearInterval(t); }, []);
  const c = home.data?.client, first = user?.name?.split(' ')[0] || '', hour = new Date().getHours(), bills = home.data?.bills || [];
  return (
    <Page title={<span className="home-name" title={user?.name}>{first ? first[0] + first.slice(1).toLowerCase() : 'Welcome'} {user?.verified && <VerifiedTick size={18} />}</span>} subtitle={hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}>
      <Approvals items={approvals} onDone={() => { home.reload(); api('/w/approvals').then((r) => setApprovals(r.items)).catch(() => { }); }} />
      <HomeTv />
      <QuickPay bal={c?.waas_status === 'active' ? home.data?.balance : null} />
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
      <HomeFeed slots={{ 5: <AdSlot place="home" />, 9: c && c.waas_status !== 'active' ? <WalletPrompt /> : null }} />
    </Page>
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
      <Tiles guest facts={factsOf(fy.data, sp.stations)} />
      <Spotlight items={sp.items} loading={sp.loading} pics={fy.data?.items} guest />
      <DemoStats />
      <HomeFeed slots={{ 5: <AdSlot place="home" />, 8: join }} foot={<footer className="hm-foot"><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/security">Security</Link><Link to="/status">Status</Link></footer>} />
    </Page>
  );
}
/** A person who chose another first page (components/StartPage.jsx) goes there when Jamii opens; the Home button still opens Home. */
function Start() {
  const app = useApp(), { has } = useAuth(), [to] = useState(() => (app.inApp ? null : firstPage(has)));
  useEffect(markLanded, []);
  return to ? <Navigate to={to} replace /> : <Member />;
}
export default function Home() { const { user } = useAuth(); return user ? <Start /> : <Visitor />; }