/**
 * Owner account (OWNER_PHONE + OWNER_EMAIL): the app shows only owner screens.
 *  OwnerGate — customer, business and agent screens send the owner to /owner. Public pages and "look at what users see" pages stay open.
 *  OwnerNav  — the owner's footer (phone) and side menu (computer).   OwnerMenu — the menu drawer with every owner tool.
 * Ordinary accounts are not affected: everything here depends on user.owner, which only the server can set.
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Link, Navigate, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import Icon, { Logo } from './Icon.jsx';
import ThemeToggle from './ThemeToggle.jsx';

const ID = '[0-9a-z-]{20,40}';
const ALLOWED = [
  /^\/(owner|admin|moderation|dashboards|account-security|notifications|messages|login|auth|welcome|explore|discover|terms|privacy|legal|status|security|developers|pilot|map|compare)(\/|$)/,
  /^\/(p|n|t|v|o|b|s|qd|table|bill|trip|credit-report|portal|watch|price|supplier|revenue|bus|sticker)(\/|$)/,          // public links anyone can open
  /^\/(chat|sim)(\/|$)/,
  /^\/(news|podcasts|pros|bookings|market\/ads)(\/|$)/,                                                                                           // their own chats and calls
  new RegExp(`^/(market(/(browse|auctions|(item|shop)/${ID}))?|events(/${ID})?|jobs(/${ID})?|profiles(/${ID})?|(social|onea)(/(reels|groups|pages|people|[upg]/${ID}|t/[^/]+))?|sounds(/${ID})?|netiplay(/t/${ID})?|live(/(all|swipe|videos|[cvsu]/${ID}))?|(travel|getgo)(/(trip|op)/${ID})?|search)/?$`),  // checking what users see
];
const BUSINESS = /^\/(merchant|erp|inst|county|serve|coop|settings\/integrations)(\/|$)/;                                // only while viewing a business (read-only)

export function OwnerGate({ children }) {
  const { user, viewAs } = useAuth(); const { pathname } = useLocation();
  if (user?.owner && !ALLOWED.some((r) => r.test(pathname)) && !(viewAs && BUSINESS.test(pathname))) return <Navigate to="/owner" replace />;
  return children;
}

export const OWNER_TOOLS = [
  ['Watch', [['/admin/glance', 'trend', 'At a glance', 'Live numbers and new shops'], ['/dashboards', 'grid', 'All dashboards', 'Every dashboard in one place'], ['/admin/pilot', 'chart', 'Pilot dashboard', 'Share with partners and investors'], ['/admin/platform', 'shield', 'Fraud and audit', 'Risk, records, team access'], ['/moderation', 'flag', 'Reports', 'What people reported, and your moderators'], ['/admin/errors', 'alert', 'Error alerts', 'Screens that broke'], ['/admin/mail', 'mail', 'Chat Mail', 'Connect the mail host, addresses'], ['/admin/calls', 'call', 'Calls to phones', 'Prices and phone companies']]],
  ['Approve', [['/admin/accounts', 'users', 'Accounts', 'Each type, and where people stop'], ['/admin/applications', 'doc', 'Business applications', 'Check KYC and approve'], ['/admin/drivers', 'car', 'Drivers and couriers', 'Check and approve'], ['/admin/partners', 'handshake', 'Insurers and lenders', 'Add and manage partners'], ['/admin/adverts', 'megaphone', 'Adverts', 'Approve, prices, problems'], ['/admin/bookings', 'calendar', 'Bookings', 'Rules, fees, terms, problems'], ['/admin/press', 'doc', 'Press cards', 'Check reporters']]],
  ['Run', [['/admin/sim', 'phone', 'Jamii SIM', 'Practise joining, customer care, ID photos'], ['/admin', 'settings', 'Admin desk', 'Payments, agents, cards, complaints'], ['/admin/businesses', 'store', 'Businesses', 'Register and look inside'], ['/admin/v6', 'help', 'Support', 'Tickets, terms, approvals'], ['/admin/feed', 'list', 'Feed manager', 'Order of the home feed, and adverts'], ['/admin/olefi', 'wallet', 'Jamii Pay', 'Is it working, and who paid what']]],
  ['See what users see', [['/market', 'bag', 'Jamii Market'], ['/bookings', 'calendar', 'Bookings'], ['/events', 'ticket', 'Events'], ['/live', 'live', 'Live'], ['/onea', 'users', 'Onea'], ['/getgo', 'bus', 'GetGo'], ['/jobs', 'briefcase', 'Jobs']]],
];

export function OwnerNav() {
  const items = [['/owner', 'home', 'Owner'], ['/admin/glance', 'trend', 'Numbers'], ['/admin/businesses', 'store', 'Businesses'], ['/admin/applications', 'doc', 'Approvals'], ['/owner/account', 'user', 'Account']];
  const wide = [['/admin', 'settings', 'Admin desk'], ['/admin/v6', 'help', 'Support'], ['/admin/pilot', 'chart', 'Pilot'], ['/admin/platform', 'shield', 'Fraud and audit']];
  return (
    <nav className="bottomnav owner-nav" aria-label="Owner">
      <Link to="/owner" className="nav-logo" aria-label="Owner home"><Logo size={34} /></Link>
      {[...items, ...wide.map((w) => [...w, true])].map(([to, ic, label, isWide]) => (
        <NavLink key={to} to={to} end={to === '/owner' || to === '/admin'} className={({ isActive }) => [isActive ? 'active' : '', isWide ? 'nav-wide' : ''].join(' ').trim()}><span className="nav-ico"><Icon name={ic} /></span><span>{label}</span></NavLink>
      ))}
    </nav>
  );
}

export function OwnerMenu({ open, onClose }) {
  const { user, logout } = useAuth(); const nav = useNavigate();
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k); document.documentElement.classList.add('drawer-open');
    return () => { removeEventListener('keydown', k); document.documentElement.classList.remove('drawer-open'); };
  }, [open, onClose]);
  if (!open) return null;
  const go = (to) => onClose(() => nav(to));   // close first (so Back stays in order), then go
  return createPortal(
    <div className="drawer-bg" onClick={onClose} role="presentation">
      <aside className="drawer" role="dialog" aria-label="Owner menu" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <button type="button" className="drawer-me" onClick={() => go('/owner/account')}><span className="drawer-ava"><Icon name="key" size={20} /></span><span className="grow"><b>{user?.name}</b><span className="small">Jamii owner</span></span></button>
          <ThemeToggle className="drawer-x" />
          <button type="button" className="drawer-x" onClick={onClose} aria-label="Close menu"><Icon name="close" size={20} /></button>
        </div>
        <div className="drawer-body">
          {OWNER_TOOLS.map(([title, list]) => <div key={title} className="drawer-group"><span className="drawer-label">{title}</span>
            {list[0].length > 3 ? list.map(([to, ic, t, s]) => <button key={to} type="button" className="drawer-row" onClick={() => go(to)}><span className="drawer-ico"><Icon name={ic} size={20} /></span><span className="grow"><b>{t}</b><span className="small muted">{s}</span></span><Icon name="chevron" size={16} /></button>)
              : <div className="drawer-grid">{list.map(([to, ic, t]) => <button key={to} type="button" onClick={() => go(to)}><span className="drawer-ico"><Icon name={ic} size={20} /></span>{t}</button>)}</div>}</div>)}
          <div className="drawer-group">
            <button type="button" className="drawer-row slim danger" onClick={() => { onClose(); logout(); }}><span className="drawer-ico plain"><Icon name="back" size={18} /></span><span className="grow"><b>Log out</b></span></button>
          </div>
        </div>
      </aside>
    </div>, document.body);
}