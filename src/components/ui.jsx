import { Children, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import QRCode from 'qrcode';
import { useAuth } from '../auth.jsx';
import Icon, { Logo, LogoMark } from './Icon.jsx';
import { OwnerNav } from './OwnerMode.jsx';
import HeaderIcons from './HeaderIcons.jsx';
import { usePulse } from '../pages/jamiichat/lib.jsx';
import { MiniPlayer } from './Player.jsx';
import { useQuickScan } from './GetPaid.jsx';
import { appTabs, openJamii, useApp } from '../appmode.jsx';
import { api, dropPending, flushPending, pendingSaves } from '../api.js';
import { openAI } from '../pages/ai/lib.jsx';
import { GetAppOffer } from './AppCentre.jsx';
import { DemoLine } from './DemoMode.jsx';
import { useBackClose } from '../lib/backclose.js';

// v13.1: on phones the header and the bottom bar slide away while you scroll down to read, and come back
// the moment you scroll up (or reach the top). One listener for the whole app.
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
let scrollHooked = false;
function hookScroll() {
  if (scrollHooked || typeof window === 'undefined') return;
  scrollHooked = true;
  let last = window.scrollY; let ticking = false;
  const root = document.documentElement;
  const run = () => {
    ticking = false;
    const y = Math.max(0, window.scrollY);
    const dy = y - last;
    if (y < 64) root.classList.remove('bars-hidden');
    else if (dy > 8) root.classList.add('bars-hidden');
    else if (dy < -6) root.classList.remove('bars-hidden');
    if (Math.abs(dy) > 6 || y < 64) last = y;
    root.classList.toggle('scrolled', y > 4);
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(run); } }, { passive: true });
}

/** The header's back arrow works like the phone's Back: it returns to the screen you came from. Only when this
 *  screen was opened directly (a link, a notification, the home screen) does it open the parent page instead —
 *  replacing this step, so the phone's Back never bounces you between the two. */
export function goBack(navigate, back, start = '/') {
  const idx = typeof window !== 'undefined' ? Number(window.history.state?.idx ?? 0) : 0;
  if (idx > 0) navigate(-1);
  else navigate(typeof back === 'string' ? back : start || '/', { replace: true });
}

/** Shown by phone.css only when a page has nothing but a message ("Only the people of this station can do this"): nobody is left without a next step. */
export const Onward = () => <nav className="onward" aria-label="Where to go"><Link className="btn btn-ghost" to="/">Home</Link><Link className="btn btn-ghost" to="/search">Search Jamii</Link><Link className="btn btn-ghost" to="/support">Ask for help</Link></nav>;

export function Page({ title, subtitle, back, action, children, nav = true, icons, bar }) {
  const navigate = useNavigate();
  const { user, activeMerchant } = useAuth();
  const app = useApp(), { pathname } = useLocation(), work = /^\/(merchant|erp|inst|serve|county|coop)(\/|$)/.test(pathname) ? activeMerchant : null;   // the round button shows whose pages these are
  if (app.inApp && pathname === app.start) back = undefined;   // the first page of an app has nowhere to go back to
  const showIcons = icons ?? (nav && !!user);   // v11: messages + bell on every signed-in page
  useEffect(() => { hookScroll(); document.documentElement.classList.remove('bars-hidden'); }, []);
  useEffect(() => { if (user) syncPins(); }, [user]);
  const [help, setHelp] = useState(false), label = plainTitle(title);
  useEffect(() => { if (label) document.title = `${label} | Jamii`; }, [label]);
  useEffect(() => { if (user && label) rememberPage(pathname + location.search, label); }, [pathname, label, user]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className={`page ${nav ? 'has-nav' : ''} ${bar ? 'own-bar' : ''}`}>
      {(title || back) && (
        <header className="topbar">
          {back ? (
            <button className="icon-btn" onClick={() => goBack(navigate, back, app.start)} aria-label="Back"><Icon name="back" size={20} /></button>
          ) : user ? (
            <button type="button" className={`topbar-me ${work ? 'biz' : ''}`} aria-label={`${initials(work ? work.business_name || work.name : user.name)}: switch account`} onClick={() => (user.owner ? navigate('/owner/account') : dispatchEvent(new CustomEvent('tt:accounts')))}><span aria-hidden="true">{initials(work ? work.business_name : user.name)}</span></button>
          ) : app.inApp && !app.brand ? <span className="topbar-logo"><img src={`/pwa/img/${app.id}/icon-192.png`} alt="" width={30} height={30} style={{ borderRadius: 9 }} /></span> : <span className="topbar-logo"><LogoMark size={30} /></span>}
          <div className="topbar-title">
            <span className="topbar-eyebrow">{subtitle || (app.inApp ? app.short : 'jamii')}</span>
            <h1>{title}</h1>
          </div>
          <div className="topbar-action">{action}{showIcons && <HeaderIcons onHelp={label ? () => setHelp(true) : null} />}</div>
        </header>
      )}
      <main className="content"><DemoLine />{nav && <GetAppOffer />}{bar}{children}<Onward /></main>
      {nav && <MiniPlayer />}
      {nav && <BottomNav />}
      {nav && <FloatSearch />}
      {help && <PageHelp title={label} path={pathname} onClose={() => setHelp(false)} />}
    </div>
  );
}

// ---------------- on every page: help for this page, ask Quick AI about it, pin it, recently viewed ----------------
const plainTitle = (t) => (typeof t === 'string' ? t : typeof t?.props?.children === 'string' ? t.props.children : Array.isArray(t?.props?.children) ? t.props.children.filter((c) => typeof c === 'string').join('').trim() : '');
const RKEY = 'tt_recent_pages', PKEY = 'tt_pins';
const readList = (k) => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
const NOT_RECENT = /^\/(login|start|welcome|$)|^\/$/;
function rememberPage(path, title) {
  if (NOT_RECENT.test(path)) return;
  try { localStorage.setItem(RKEY, JSON.stringify([{ path, title, at: Date.now() }, ...readList(RKEY).filter((x) => x.path !== path)].slice(0, 15))); } catch { /* full */ }
}
/** Pages this person opened lately, newest first: [{ path, title, at }]. */
export const recentPages = () => readList(RKEY);
/** Pages pinned with the star, in their order: [{ path, title }]. Kept on the account too, so they follow the person. */
export const pinnedPages = () => readList(PKEY);
export function setPinned(list) {
  try { localStorage.setItem(PKEY, JSON.stringify(list.slice(0, 24))); } catch { /* full */ }
  dispatchEvent(new Event('tt:pins'));
  api('/me/drafts/prefs:pins', { method: 'PUT', body: { data: list.slice(0, 24), at: Date.now() } }).catch(() => { });
}
/** Once per visit: take the account's pins if they are newer (pinned on another device). */
let pinsSynced = false;
export function syncPins() {
  if (pinsSynced) return; pinsSynced = true;
  api('/me/drafts/prefs:pins').then((r) => { const online = r?.draft?.data; if (Array.isArray(online) && JSON.stringify(online) !== JSON.stringify(pinnedPages())) { try { localStorage.setItem(PKEY, JSON.stringify(online)); } catch { /* full */ } dispatchEvent(new Event('tt:pins')); } }).catch(() => { pinsSynced = false; });
}

/** What each part of Jamii is for, in a few lines. The longest matching start of the address wins. */
const HELP = [
  ['/tools', ['Every new tool in one place. Business tools show when you work for a business.']],
  ['/my-activity', ['Search everything that happened on your account.', 'Choose a part of Jamii to see only that.', 'Export saves the list for Excel.']],
  ['/cloud', ['Upload files up to 19 MB; uploading again to a file keeps the old version.', 'Share with a phone number or a link, and turn it off any time: access ends at once.', 'Trash keeps files until you delete them for ever.']],
  ['/spaces', ['Make a space for your family, team or project and invite people by phone.', 'Removing someone ends their access straight away.']],
  ['/automation', ['A rule: when something happens, if details match, send yourself a notice or a Hub task.', 'New rules start in test mode and send nothing until you switch it off.']],
  ['/ai/tools', ['Memory is off until you switch it on; paused keeps notes without using them.', 'A deleted memory is gone for good.', 'Saved prompts run with one tap.']],
  ['/getgo/plans', ['Put travel, stays, places and reminders for one trip together.', 'Share a link with family; turning it off hides the plan at once.']],
  ['/erp/stocktake', ['Start a count, type what you find, save as you go, then Finish once.', 'Transfers leave one branch at once and arrive when the other branch receives them.']],
  ['/field', ['Managers give tasks and review visits; agents see only their own.', 'No internet? Save the visit anyway; it is sent once when you are back online.']],
  ['/services', ['Report a problem to a public office and follow every step.', 'You get a notice each time your request changes.']],
  ['/merchant/modules', ['Design a form with the fields you need and choose which staff roles may use it.', 'Every design change is a new version; records are never damaged.']],
  ['/inst/timetable/versions', ['Save a version before big changes; Restore puts it back (today\'s timetable is saved first).', 'Clashes lists teachers or rooms booked twice.']],
  ['/admin/tools', ['A switched-off feature is refused by the server for everyone but admins.', 'Always write why you switched something off.']],
  ['/settings', ['Change your name, email and PIN at the top.', 'Devices signed in: sign out a phone you no longer have.', 'Account activity lists sign-ins, security changes and notices.', 'Recovery codes get you back in if you lose your phone; keep them on paper.']],
  ['/hub', ['Add tasks, reminders and notes in the box at the top.', 'Board view: drag a card, or use its arrows, to move it.', 'Reminders reach you as notices; tasks with a date show in My calendar.']],
  ['/calendar', ['Events you have tickets for, trips you booked, Hub tasks and TV reminders show here.', 'Use the buttons to hide a kind.', '“Add to my phone’s calendar” downloads them for your phone’s own calendar.']],
  ['/live/guide', ['Tap “Remind me” and Jamii tells you 10 minutes before the programme.', 'Search by programme or station; switch between day and week.']],
  ['/live', ['Tap a station to listen or watch.', 'Not playing? Tell us from the station page.', 'The programme guide is at /live/guide.']],
  ['/onea', ['Write a post with the + button; it is kept as a draft while you type.', 'Use #words so people find your post, and @name to call someone.']],
  ['/chat', ['A message that could not go out shows “Not sent” — tap it to try again.', 'Unsent messages come back after you close the app and go when you are online.']],
  ['/market', ['Search or browse; open a shop to see all it sells.', 'Orders are held safely until you confirm you got the item.']],
  ['/bookings', ['Search anything you can book, or tap a kind. Filters narrow it down.', 'You pay from your Jamii Wallet. Jamii holds the money until you have been served.', 'My bookings has your codes: show one when you arrive.']],
  ['/getgo', ['Pick where from, where to and the date, then a seat.', 'My trips shows every booking; it is also in My calendar.']],
  ['/erp', ['Stock that reaches its reorder level alerts the owner, managers and storekeepers once.', 'Every stock change is in the stock history.']],
  ['/inst', ['The timetable warns when a teacher or a room is booked twice.', 'Use Print for a paper copy.']],
  ['/merchant', ['Your business dashboard: sales, till, staff and stock.', 'Use Acting for business in Settings if you work for more than one.']],
  ['/admin/centre', ['Tasks, incidents, feature testing, releases and the knowledge base for the team.', 'Every change is logged with who and when; the person assigned gets a notice.']],
  ['/admin', ['Owner tools. Only Jamii admins see these pages.']],
  ['/ai', ['Ask anything; Quick AI only sees what you may see.', 'Pictures, video and documents open in the Studio.']],
];
const GENERIC = ['Use the search button (or Ctrl+K on a computer) to go anywhere in Jamii.', 'Lost connection? What you type is kept, and saves go once you are back online.'];
function PageHelp({ title, path, onClose }) {
  const tips = (HELP.filter(([p]) => path === p || path.startsWith(p + '/') || path.startsWith(p)).sort((a, b) => b[0].length - a[0].length)[0]?.[1]) || [];
  const [pins, setPins] = useState(pinnedPages), here = path + location.search, pinned = pins.some((x) => x.path === here);
  const togglePin = () => { const next = pinned ? pins.filter((x) => x.path !== here) : [...pins, { path: here, title }]; setPins(next); setPinned(next); };
  const recent = recentPages().filter((x) => x.path !== here).slice(0, 6);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return createPortal(
    <div className="pay-sheet-bg" onClick={onClose} role="presentation">
      <div className="pay-sheet" role="dialog" aria-label={`Help: ${title}`} onClick={(e) => e.stopPropagation()} style={{ maxHeight: '86vh', overflowY: 'auto' }}>
        <span className="pay-sheet-grip" aria-hidden />
        <b style={{ fontSize: 18 }}>{title}</b>
        <ul className="small" style={{ margin: '8px 0', paddingLeft: 18, display: 'grid', gap: 6 }}>{[...tips, ...GENERIC].map((t) => <li key={t}>{t}</li>)}</ul>
        <div className="row wrap" style={{ gap: 8 }}>
          <button type="button" className="btn btn-primary btn-small" onClick={() => { onClose(); openAI(`I am on the "${title}" page of Jamii (${path}). What can I do here, and how do I do it?`); }}><Icon name="sparkle" size={15} /> Ask Quick AI about this page</button>
          <button type="button" className="btn btn-ghost btn-small" aria-pressed={pinned} onClick={togglePin}><Icon name="star" size={15} /> {pinned ? 'Unpin this page' : 'Pin this page'}</button>
          <Link to="/support" className="btn btn-ghost btn-small" onClick={onClose}><Icon name="help" size={15} /> Contact support</Link>
        </div>
        {pins.length > 0 && <><b className="small" style={{ display: 'block', marginTop: 14 }}>Pinned</b><div className="row wrap" style={{ gap: 6, marginTop: 6 }}>{pins.map((x) => <Link key={x.path} to={x.path} className="chip" onClick={onClose}>★ {x.title}</Link>)}</div></>}
        {recent.length > 0 && <><b className="small" style={{ display: 'block', marginTop: 14 }}>Recently viewed</b><div className="row wrap" style={{ gap: 6, marginTop: 6 }}>{recent.map((x) => <Link key={x.path} to={x.path} className="chip" onClick={onClose}>{x.title}</Link>)}</div></>}
      </div>
    </div>, document.body);
}

/** Tap the middle Pay button: show my QR or scan a shop's QR, from any screen */
function PaySheet({ onClose }) {
  const { activeMerchant } = useAuth();
  const q = useQuickScan(), nav = useNavigate();
  // tapping a choice closes the sheet first, then opens the page — so Back from that page returns here, not to a stale QR
  const go = (to) => (e) => { e.preventDefault(); onClose(() => nav(to)); };
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return (
    <div className="pay-sheet-bg" onClick={onClose} role="presentation">
      <div className="pay-sheet" role="dialog" aria-label="Pay" onClick={(e) => e.stopPropagation()}>
        <span className="pay-sheet-grip" aria-hidden />
        {activeMerchant && !activeMerchant.viewOnly && <>
          <span className="pay-sheet-label">Get paid · {activeMerchant.business_name}</span>
          <div className="gp-pair">
            <button type="button" className="qp-btn qp-biz" onClick={() => { q.go().then(() => onClose()); }} disabled={q.busy}><span className="qp-ico"><Icon name="scan" size={26} /></span><span><b>Scan customer</b><small>Type amount · send</small></span></button>
            <Link to="/merchant/paycode" className="qp-btn qp-biz alt" onClick={go('/merchant/paycode')}><span className="qp-ico"><Icon name="qr" size={26} /></span><span><b>My pay code</b><small>They scan you</small></span></Link>
          </div>
          {q.err && <span className="small bad-text">{q.err}</span>}
          <span className="pay-sheet-label">Pay as me</span>
        </>}
        <Link to="/qr" className="qp-btn qp-qr" onClick={go('/qr')}><span className="qp-ico"><Icon name="qr" size={30} /></span><span><b>Show my QR</b><small>Cashier scans · you approve</small></span></Link>
        <Link to="/scan" className="qp-btn qp-scan" onClick={go('/scan')}><span className="qp-ico"><Icon name="scan" size={30} /></span><span><b>Scan to pay</b><small>Shop, till, table, bill</small></span></Link>
        <div className="pay-sheet-more">
          <Link to="/bills" onClick={go('/bills')}><Icon name="bolt" size={18} />Pay bills</Link>
          <Link to="/family" onClick={go('/family')}><Icon name="family" size={18} />Pay-for-me</Link>
          <Link to="/money" onClick={go('/money')}><Icon name="gift" size={18} />Vouchers</Link>
        </div>
      </div>
    </div>
  );
}

/** v17.1 when the footer slides away while scrolling, a search bar takes its place at the bottom. */
function FloatSearch() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  if (user?.owner) return null;
  if (pathname.startsWith('/search')) return null;
  return <Link to="/search" className="float-search" aria-label="Global Search"><Icon name="search" size={18} /><span>Global Search</span></Link>;
}

/** Switching between bottom tabs replaces the history step (like a phone app), so Back never cycles through
 *  every tab you touched — e.g. it no longer drops you on the QR page you passed on the way. */
function useTabReplace(paths) {
  const { pathname } = useLocation();
  return paths.includes(pathname);
}

/** The bottom bar inside one of the family apps (Onea, GetGo, Jamii Market…): that app's own five places.
 *  The middle Pay button opens the same Pay sheet as in Jamii (show my QR or scan), not straight to the QR. */
function AppNav({ app, tabs, onPay }) {
  const onTab = useTabReplace([app.start, ...tabs.map((t) => t.to), '/apps', '/jamiistore']);
  return (
    <nav className="bottomnav app-nav" aria-label={app.name} style={{ '--app-color': app.color }}>
      <Link to={app.start} replace={onTab} className="nav-logo app-logo" aria-label={`${app.name} home`}><span className="app-logo-ico"><Icon name={app.icon} size={20} /></span><b>{app.short}</b></Link>
      {tabs.map((t) => (t.center && t.to === '/qr' ? (
        <button key="pay" type="button" className="nav-center app-center nav-pay" onClick={onPay} aria-label="JiPay: show my QR or scan">
          <span className="nav-ico"><Icon name={t.icon} /></span><span>{t.label}</span>
        </button>
      ) : (
        <NavLink key={t.to} to={t.to} replace={onTab} end={t.to === app.start} className={({ isActive }) => `${t.center ? 'nav-center app-center' : ''} ${isActive ? 'active' : ''}`.trim()}>
          <span className="nav-ico"><Icon name={t.icon} /></span><span>{t.label}</span>
        </NavLink>
      )))}
      <NavLink to="/jamiistore" replace={onTab} className={({ isActive }) => `nav-wide ${isActive ? 'active' : ''}`}><span className="nav-ico"><Icon name="apps" /></span><span>All apps</span></NavLink>
      <button type="button" className="nav-wide nav-btn" onClick={openJamii}><span className="nav-ico"><Icon name="tap" /></span><span>Open Jamii</span></button>
    </nav>
  );
}

export function BottomNav() {
  const { user, has, activeMerchant, merchants } = useAuth();
  const [sheet, setSheet] = useState(false), chats = usePulse().unread;
  const closeSheet = useBackClose(sheet, () => setSheet(false));   // phone Back closes the Pay sheet
  const app = useApp(), tabs = appTabs(app, has, merchants);
  const fifthTo = has('merchant') ? '/merchant' : '/jamiistore';
  const onTab = useTabReplace(['/', '/live', '/search', '/chat', fifthTo, '/market', '/money', '/activity', '/events', '/settings', '/scan', '/qr', '/jamiistore']);
  const paySheet = sheet && createPortal(<PaySheet onClose={closeSheet} />, document.body);
  if (user?.owner && !app.inApp) return <OwnerNav />;      // v18.3 the owner has their own footer / side menu
  if (tabs?.length) return <>{<AppNav app={app} tabs={tabs} onPay={() => setSheet(true)} />}{paySheet}</>;
  // Phones: the five things people use most, with Pay in the middle. Work tabs follow for staff.
  // Phones: exactly five — Home · Live · (Pay) · Search · My business (or Wallet for people without a business).
  // v17.1: Search replaced Market in the footer (Market is one tap away in Search, Home and the menu).
  // Receipts, wallet and the rest live in the menu drawer (last button on the right of the header).
  // v20: Ji Chat took the place of the search lens. Global Search takes the footer's place while you scroll down, and is in the menu.
  // v19: Apps (JamiiStore) replaced Wallet in the footer — the wallet is now a button in the header
  const fifth = has('merchant') ? { to: '/merchant', label: 'Business', icon: 'store' } : { to: '/jamiistore', label: 'Apps', icon: 'apps' };
  const main = [
    { to: '/', label: 'Home', icon: 'home' },
    { to: '/live', label: 'Live', icon: 'live' },
    { to: '/qr', label: 'JiPay', icon: 'qr', center: true },
    { to: '/chat', label: 'Ji Chat', icon: 'jichat', badge: chats },
    fifth,
  ];
  // Computers (sidebar) show everything
  const wide = [{ to: '/search', label: 'Global Search', icon: 'search' }, { to: '/market', label: 'Jamii Market', icon: 'bag' }, { to: '/money', label: 'Wallet', icon: 'wallet' }];
  if (has('merchant')) wide.push({ to: '/jamiistore', label: 'Jamii Store', icon: 'apps' });
  if (activeMerchant?.org_type === 'county') wide.push({ to: '/county', label: 'County', icon: 'county' });
  if (has('agent')) wide.push({ to: '/agent', label: 'Agent', icon: 'agent' });
  if (has('admin')) wide.push({ to: '/admin', label: 'Admin', icon: 'shield' });
  wide.push({ to: '/activity', label: 'Receipts', icon: 'receipt' }, { to: '/events', label: 'Events', icon: 'calendar' }, { to: '/settings', label: 'Me', icon: 'user' });
  const items = [...main, ...wide.map((w) => ({ ...w, wide: true }))];
  return (
    <nav className="bottomnav" aria-label="Main">
      <Link to="/" replace={onTab} className="nav-logo" aria-label="Jamii home"><Logo size={34} /></Link>
      {items.map((i) => (i.center ? (
        <button key="pay" type="button" className="nav-center nav-pay" onClick={() => setSheet(true)} aria-label="JiPay: show my QR or scan">
          <span className="nav-ico"><Icon name="qr" /></span><span>JiPay</span>
        </button>
      ) : (
        <NavLink key={i.to} to={i.to} replace={onTab} end={i.to === '/'} className={({ isActive }) => [isActive ? 'active' : '', i.wide ? 'nav-wide' : ''].join(' ').trim()}>
          <span className="nav-ico"><Icon name={i.icon} />{i.badge > 0 && <i className="nav-badge" aria-label={`${i.badge} unread chats`}>{i.badge > 99 ? '99+' : i.badge}</i>}</span>
          <span>{i.label}</span>
        </NavLink>
      )))}
      <NavLink to="/scan" replace={onTab} className={({ isActive }) => `nav-wide ${isActive ? 'active' : ''}`}><span className="nav-ico"><Icon name="scan" /></span><span>Scan to pay</span></NavLink>
      {paySheet}
    </nav>
  );
}

export function Btn({ children, variant = 'primary', loading, className = '', ...rest }) {
  return (
    <button className={`btn btn-${variant} ${className}`} disabled={loading || rest.disabled} {...rest}>
      {loading ? <span className="spinner" /> : children}
    </button>
  );
}

export const LinkBtn = ({ to, children, variant = 'primary', className = '' }) => (
  <Link to={to} className={`btn btn-${variant} ${className}`}>{children}</Link>
);

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export const Alert = ({ kind = 'error', children }) => (Children.toArray(children).some((c) => c !== '') ? <div className={`alert alert-${kind}`}>{children}</div> : null);

const STATUS_LABEL = { SUCCESS: 'Paid', FAILED: 'Failed', TIMEOUT: 'No response', PENDING: 'Waiting…' };
export function StatusPill({ status }) {
  const cls = status === 'SUCCESS' ? 'ok' : ['FAILED', 'TIMEOUT'].includes(status) ? 'bad' : 'wait';
  return <span className={`pill pill-${cls}`}>{STATUS_LABEL[status] || status}</span>;
}

export function QrImage({ value, size = 260, dark = '#0E3B2E' }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!value) return;
    QRCode.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark, light: '#FFFFFF' } })
      .then(setSrc).catch(() => setSrc(''));
  }, [value, size, dark]);
  return src ? <img src={src} width={size} height={size} alt="QR code" className="qr-img" /> : <div style={{ width: size, height: size }} className="qr-img skeleton" />;
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

export function Stat({ label, value, tone }) {
  return (
    <div className={`stat ${tone ? 'stat-' + tone : ''}`}>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

export function useAsync(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: null });
  const run = async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try { setState({ loading: false, data: await fn(), error: null }); }
    catch (e) { setState({ loading: false, data: null, error: e.message }); }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { run(); }, deps);
  return { ...state, reload: run };
}

// ---------------- list tools: sort, export to Excel (CSV) and print, for any list page ----------------
/** Download rows as a CSV file that opens in Excel. cols: [[header, (row) => value], …] */
export function downloadCsv(name, cols, rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\ufeff' + [cols.map(([h]) => cell(h)).join(','), ...rows.map((r) => cols.map(([, f]) => cell(f(r))).join(','))].join('\r\n'); // BOM: Excel reads Kiswahili and accents right
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `${name}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
/** Sort a list by one of `sorts` ([[key, label, (a, b) => n], …]); the choice is remembered per list on this device. */
export function useSorted(list, sorts, id) {
  const [sort, setSortRaw] = useState(() => { try { return localStorage.getItem(`tt_sort:${id}`) || sorts[0][0]; } catch { return sorts[0][0]; } });
  const setSort = (k) => { setSortRaw(k); try { localStorage.setItem(`tt_sort:${id}`, k); } catch { /* private mode */ } };
  const f = (sorts.find(([k]) => k === sort) || sorts[0])[2];
  return { sorted: [...(list || [])].sort(f), sort, setSort };
}
/** The bar above a list: how many, sort by, Export (CSV) and Print. */
export function ListTools({ count, sorts, sort, setSort, onExport, what = 'items' }) {
  return (
    <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
      <span className="small muted grow">{count} {what}</span>
      {sorts?.length > 1 && <label className="row small" style={{ gap: 6 }}>Sort <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">{sorts.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}
      {onExport && <button type="button" className="btn btn-ghost btn-small" onClick={onExport} disabled={!count}>Export (Excel)</button>}
      <button type="button" className="btn btn-ghost btn-small" onClick={() => window.print()}>Print</button>
    </div>
  );
}

// ---------------- drafts: long forms survive refresh, a lost connection and another device ----------------
const DKEY = (uid, key) => `tt_draft:${uid || 'me'}:${key}`;
const readLocal = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * useDraft(key, initial): like useState, but every change is kept on this device at once and online after a short
 * pause (so it follows the person to another device). A draft found when the screen opens is offered, not forced:
 *   const [f, setF, draft] = useDraft('post:me', { body: '' });
 *   <DraftBar draft={draft} />   shows Saving / Saved / Kept on this phone, and Restore / Discard
 *   draft.clear()                after the real save, so the draft is not offered again
 * opts.server = false keeps it on this device only (small, private or fast-changing things).
 */
export function useDraft(key, initial, { server = true, enabled = true } = {}) {
  const { user } = useAuth(), uid = user?.id, k = DKEY(uid, key);
  const [value, setValueRaw] = useState(initial), [status, setStatus] = useState(''), [found, setFound] = useState(null);
  const base = useRef(initial), timer = useRef(null), touched = useRef(false), at = useRef(0);
  // what is waiting from last time: the newer of this device and the server
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true; touched.current = false; base.current = initial;
    const local = readLocal(k);
    if (local?.data !== undefined && !same(local.data, initial)) setFound(local);
    if (server && user) api(`/me/drafts/${encodeURIComponent(key)}`).then((r) => {
      if (!alive || touched.current || !r?.draft || same(r.draft.data, initial)) return;
      setFound((f) => (!f || r.draft.at > f.at ? { data: r.draft.data, at: r.draft.at, online: true } : f));
    }).catch(() => { });
    return () => { alive = false; };
  }, [k, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  const pushOnline = useCallback((data, when) => {
    if (!server || !user) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (navigator.onLine === false) { setStatus('local'); return; }
      setStatus('saving');
      api(`/me/drafts/${encodeURIComponent(key)}`, { method: 'PUT', body: { data, at: when }, key: `draft${when}${key.replace(/[^a-z0-9]/gi, '')}`.slice(0, 80) })
        .then(() => setStatus('saved')).catch(() => setStatus('local'));
    }, 1500);
  }, [server, user, key]);
  const cur = useRef(initial);
  cur.current = value;
  const setValue = useCallback((next) => {
    const v = typeof next === 'function' ? next(cur.current) : next;
    cur.current = v; touched.current = true; setValueRaw(v);
    if (!enabled) return;
    at.current = Date.now();
    if (same(v, base.current)) { try { localStorage.removeItem(k); } catch { /* ignore */ } setStatus(''); return; }
    try { localStorage.setItem(k, JSON.stringify({ data: v, at: at.current })); setStatus(server && user && navigator.onLine !== false ? 'saving' : 'local'); } catch { setStatus('failed'); }
    pushOnline(v, at.current);
  }, [k, enabled, server, user, pushOnline]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // a screen that loads its starting values later (an edit form) tells the draft what "unchanged" looks like
  const setBase = useCallback((v) => { base.current = v; cur.current = v; setValueRaw(v); }, []);
  const clear = useCallback(() => {
    clearTimeout(timer.current); setStatus(''); setFound(null);
    try { localStorage.removeItem(k); } catch { /* ignore */ }
    if (server && user) api(`/me/drafts/${encodeURIComponent(key)}`, { method: 'DELETE' }).catch(() => { });
  }, [k, key, server, user]);
  const restore = useCallback(() => { if (found) { setValue(found.data); setFound(null); } }, [found, setValue]);
  const discard = useCallback(() => { setFound(null); if (!touched.current) clear(); }, [clear]);
  return [value, setValue, { status, found, restore, discard, clear, setBase }];
}

/** The draft's state, in words: and the Restore / Discard offer when unsent work was found. */
export function DraftBar({ draft, what = 'draft' }) {
  if (!draft) return null;
  const { status, found, restore, discard } = draft;
  if (found) return (
    <div className="alert alert-info" role="status" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span className="grow">You have an unsent {what} from {new Date(found.at).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</span>
      <button type="button" className="btn btn-primary btn-small" onClick={restore}>Restore</button>
      <button type="button" className="btn btn-ghost btn-small" onClick={discard}>Discard</button>
    </div>
  );
  const text = { saving: 'Saving draft…', saved: 'Draft saved', local: 'Draft kept on this device — it goes online when you are connected', failed: 'Could not keep a draft on this device' }[status];
  return text ? <span className="small muted" role="status" aria-live="polite">{status === 'saved' ? '✓ ' : ''}{text}</span> : null;
}

/**
 * The connection bar: shown while offline, and while saves made offline wait to be sent.
 * Failed waiting saves keep their reason with Retry and Discard, so nothing is lost silently.
 */
export function OfflineBar() {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const [waiting, setWaiting] = useState(() => pendingSaves());
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = (e) => { if (typeof e.detail?.offline === 'boolean') setOffline(e.detail.offline); setWaiting(pendingSaves()); };
    const up = () => setOffline(false), down = () => setOffline(true);
    addEventListener('tt:net', on); addEventListener('online', up); addEventListener('offline', down);
    return () => { removeEventListener('tt:net', on); removeEventListener('online', up); removeEventListener('offline', down); };
  }, []);
  const failed = waiting.filter((x) => x.error);
  if (!offline && !waiting.length) return null;
  const style = { position: 'fixed', left: 12, right: 12, bottom: 'calc(76px + env(safe-area-inset-bottom, 0px))', zIndex: 60, margin: '0 auto', maxWidth: 560, boxShadow: '0 6px 24px rgba(0,0,0,.18)' };
  return (
    <div className={`alert ${failed.length ? 'alert-error' : 'alert-info'}`} role="status" aria-live="polite" style={style}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="grow">{offline ? <b>You are offline.</b> : null} {waiting.length ? `${waiting.length} save${waiting.length > 1 ? 's' : ''} waiting to be sent${failed.length ? ` · ${failed.length} need${failed.length > 1 ? '' : 's'} you` : ''}.` : 'What you type is kept on this device.'}</span>
        {!offline && waiting.length > 0 && <button type="button" className="btn btn-ghost btn-small" onClick={() => { const q = pendingSaves().map((x) => ({ ...x, error: undefined })); try { localStorage.setItem('tt_outbox', JSON.stringify(q)); } catch { /* full */ } flushPending().then(() => setWaiting(pendingSaves())); }}>Retry</button>}
        {failed.length > 0 && <button type="button" className="btn btn-ghost btn-small" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Details'}</button>}
      </div>
      {open && failed.map((x) => <div key={x.key} className="small" style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}><span className="grow">{x.error}</span><button type="button" className="btn btn-ghost btn-small" onClick={() => { dropPending(x.key); setWaiting(pendingSaves()); }}>Discard</button></div>)}
    </div>
  );
}

/** Feedback on scan: short vibration + beep (ok) or double buzz (error) */
let audioCtx;
export function feedback(ok = true) {
  try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ok ? 60 : [80, 60, 80]); } catch { /* ignore */ }
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
    o.frequency.value = ok ? 1046 : 220; o.type = ok ? 'sine' : 'square';
    g.gain.setValueAtTime(0.12, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.18);
    o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + 0.2);
  } catch { /* ignore */ }
}

/** Blue tick: a Jamii admin checked the name against the person's ID. */
export function VerifiedTick({ size = 18, title = 'Verified by Jamii' }) {
  return (
    <svg className="verified-tick" width={size} height={size} viewBox="0 0 24 24" role="img" aria-label={title}>
      <title>{title}</title>
      <path fill="#1D9BF0" d="M12 1.5l2.6 1.9 3.2-.2 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.2L12 22.5l-2.6-1.9-3.2.2-1-3-2.6-1.9 1-3-1-3 2.6-1.9 1-3 3.2.2z" />
      <path d="M7.5 12.3l3 3 6-6.3" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}