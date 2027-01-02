/** v13.3 the menu drawer: opened from the last button on the right of the header, on every screen. */
import ThemeToggle from './ThemeToggle.jsx';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { api, merchantStore } from '../api.js';
import Icon from './Icon.jsx';
import { InstallRow } from './Install.jsx';
import { openStartChooser, startName } from './StartPage.jsx';
import { getPrefs } from '../prefs.js';
import { FAMILY, openJamii, useApp } from '../appmode.jsx';

const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export default function MenuDrawer({ open, onClose, onHelp }) {
  const { user, has, activeMerchant, logout, merchants, refresh } = useAuth();
  const nav = useNavigate(), app = useApp();
  const [apps, setApps] = useState([]);
  useEffect(() => { if (open && user) api('/apps').then((r) => setApps(r.items || [])).catch(() => {}); }, [open, user]);
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    document.documentElement.classList.add('drawer-open');
    return () => { removeEventListener('keydown', k); document.documentElement.classList.remove('drawer-open'); };
  }, [open, onClose]);
  if (!open) return null;
  const go = (to) => onClose(() => nav(to));   // close first (so Back stays in order), then go
  const money = [
    ['/money', 'wallet', 'Wallet & vouchers', 'Balance, points, vouchers'],
    ['/activity', 'receipt', 'Receipts', 'Every payment & ticket'],
    ['/bills', 'bolt', 'Pay bills', 'KPLC, water, school fees'],
    ['/family', 'family', 'Pay-for-me', 'Family & kids'],
    ['/collect', 'collect', 'Collect money', 'Group, harambee'],
    ['/cover', 'shield', 'Insurance & pension', 'From KES 20 a day'],
    ['/credit', 'trend', 'Credit score', 'Share with lenders for loans'],
    ['/farmer', 'leaf', 'My farm', 'Co-op deliveries & payments'],
  ];
  const discover = [
    ['/leaders', 'trend', 'Leaders'], ['/sounds', 'headphones', 'Sounds'], ['/onea', 'users', 'Onea'], ['/netiplay', 'film', 'Netiplay'], ['/following', 'heart', 'Following'], ['/my-events', 'ticket', 'My tickets'], ['/events', 'calendar', 'Events'], ['/profiles', 'users', 'Jamii Profiles'],
    ['/jobs', 'briefcase', 'Jobs'], ['/map', 'store', 'Shops near me'], ['/live/studio', 'broadcast', 'Go live'],
  ];
  const work = [];
  if (has('merchant')) work.push(['/erp/pos', 'scan', 'Till (POS)']);
  if (activeMerchant?.org_type === 'county') work.push(['/county', 'county', 'County']);
  if (has('agent')) work.push(['/agent', 'agent', 'Agent']);
  if (has('moderator') || has('admin')) work.push(['/moderation', 'flag', 'Reports']);
  if (has('admin')) work.push(['/dashboards', 'grid', 'All dashboards'], ['/admin', 'shield', 'Admin']);
  return createPortal(
    <div className="drawer-bg" onClick={onClose} role="presentation">
      <aside className="drawer" role="dialog" aria-label="Menu" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <button type="button" className="drawer-me" onClick={() => go('/settings')}>
            <span className="drawer-ava">{initials(user?.name)}</span>
            <span className="grow"><b>{user?.name || 'My account'}</b><span className="small">{user?.phone ? '+' + String(user.phone).replace(/^\+/, '') : 'Settings & privacy'}</span></span>
          </button>
          <button type="button" className="drawer-x" onClick={onClose} aria-label="Close menu"><Icon name="close" size={20} /></button>
        </div>
        <div className="drawer-body">
          <div className="drawer-quick">
            <button type="button" onClick={() => go('/money')}><Icon name="wallet" size={21} /><span>Wallet</span></button>
            <button type="button" onClick={() => go('/search')}><Icon name="search" size={21} /><span>Global Search</span></button>
            <ThemeToggle className="" label />
          </div>
          {app.inApp && app.menu?.length > 0 && <div className="drawer-group">
            <span className="drawer-label">In {app.short}</span>
            <div className="drawer-grid">{app.menu.filter((m) => !m.role || has(m.role)).map((m) => <button key={m.to} type="button" onClick={() => go(m.to)}><span className="drawer-ico" style={{ color: app.color }}><Icon name={m.icon} size={20} /></span>{m.label}</button>)}</div>
          </div>}
          {app.inApp && <div className="drawer-group">
            <span className="drawer-label">Pay & wallet</span>
            <div className="drawer-grid">{[['/scan', 'scan', 'Scan to pay'], ['/qr', 'qr', 'My QR'], ['/money', 'wallet', 'Wallet'], ['/activity', 'receipt', 'Receipts']].map(([to, ic, t]) => <button key={to} type="button" onClick={() => go(to)}><span className="drawer-ico"><Icon name={ic} size={20} /></span>{t}</button>)}</div>
          </div>}
          {!app.inApp && <div className="drawer-group">
            <span className="drawer-label">Money</span>
            {money.map(([to, ic, t, s]) => (
              <button key={to} type="button" className="drawer-row" onClick={() => go(to)}><span className="drawer-ico"><Icon name={ic} size={20} /></span><span className="grow"><b>{t}</b><span className="small muted">{s}</span></span><Icon name="chevron" size={16} /></button>
            ))}
          </div>}
          {(merchants?.length > 0 || work.length > 0) && <div className="drawer-group">
            <span className="drawer-label">My work</span>
            {(merchants || []).map((m) => (
              <button key={m.id} type="button" className={`drawer-row work ${activeMerchant?.id === m.id ? 'on' : ''}`} onClick={async () => { merchantStore.set(m.id); await refresh?.(); go('/merchant'); }}>
                <span className="drawer-biz" style={{ '--b': m.branding?.color || '#15213B' }}>{initials(m.business_name)}</span>
                <span className="grow"><b>{m.business_name}</b><span className="small muted">{m.staff_role_label || ({ owner: 'Owner', manager: 'Manager', operator: 'Staff' }[m.role] || m.role)}{m.member_status === 'paused' ? ' · paused' : ''}</span></span>
                {activeMerchant?.id === m.id ? <span className="drawer-on">Open</span> : <Icon name="chevron" size={16} />}
              </button>))}
            {work.length > 0 && <div className="drawer-grid">{work.map(([to, ic, t]) => <button key={to} type="button" onClick={() => go(to)}><span className="drawer-ico"><Icon name={ic} size={20} /></span>{t}</button>)}</div>}
          </div>}
          {apps.length > 0 && <div className="drawer-group">
            <span className="drawer-label">My apps</span>
            <div className="drawer-apps">{apps.map((a) => (
              <button key={a.id} type="button" onClick={() => go(`/portal/${a.slug || a.id}`)}>
                <span className="drawer-app-ico" style={{ '--b': a.branding?.color || '#2563EB' }}><Icon name="cap" size={22} /></span><span>{a.name}</span><small>Portal</small>
              </button>))}</div>
          </div>}
          <div className="drawer-group">
            <span className="drawer-label">Jamii apps</span>
            {app.inApp && <button type="button" className="drawer-row" onClick={() => { onClose(); openJamii(); }}><span className="drawer-ico"><Icon name="tap" size={20} /></span><span className="grow"><b>Open the whole of Jamii</b><span className="small muted">Everything, with the same PIN</span></span><Icon name="chevron" size={16} /></button>}
            <div className="drawer-apps">{FAMILY.filter((a) => a.id !== app.id && a.id !== 'jamii' && (!a.role || has(a.role))).map((a) => (
              <button key={a.id} type="button" onClick={() => { onClose(); location.assign(`${a.start}?app=${a.id}`); }}>
                <img className="drawer-app-png" src={`/pwa/img/${a.id}/icon-192.png`} alt="" width={44} height={44} /><span>{a.short}</span>
              </button>))}
              <button type="button" onClick={() => go('/apps')}><span className="drawer-app-ico" style={{ '--b': '#15213B' }}><Icon name="apps" size={22} /></span><span>All apps</span><small>Home screen</small></button>
            </div>
          </div>
          <div className="drawer-group">
            <span className="drawer-label">Discover</span>
            <div className="drawer-grid">{discover.map(([to, ic, t]) => <button key={to} type="button" onClick={() => go(to)}><span className="drawer-ico"><Icon name={ic} size={20} /></span>{t}</button>)}</div>
          </div>
          <div className="drawer-group">
            <InstallRow />
            {!app.inApp && <button type="button" className="drawer-row slim" onClick={() => go('/my-home')}><span className="drawer-ico plain"><Icon name="grid" size={18} /></span><span className="grow"><b>Change my Home</b><span className="small muted">What you like and how it looks</span></span><Icon name="chevron" size={16} /></button>}
            {!app.inApp && <button type="button" className="drawer-row slim" onClick={() => onClose(openStartChooser)}><span className="drawer-ico plain"><Icon name="home" size={18} /></span><span className="grow"><b>First page</b><span className="small muted">Opens on {startName(getPrefs().landing)}</span></span><Icon name="chevron" size={16} /></button>}
            {onHelp && <button type="button" className="drawer-row slim" onClick={() => onClose(onHelp)}><span className="drawer-ico plain"><Icon name="help" size={18} /></span><span className="grow"><b>Help and pin this page</b></span><Icon name="chevron" size={16} /></button>}
            {[['/more', 'menu', 'All services'], ['/safety', 'shield', 'Safety & privacy'], ['/settings', 'user', 'Settings'], ['/support', 'help', 'Help'], ['/legal', 'shieldCheck', 'Terms, privacy and your rights']].map(([to, ic, t]) => (
              <button key={to} type="button" className="drawer-row slim" onClick={() => go(to)}><span className="drawer-ico plain"><Icon name={ic} size={18} /></span><span className="grow"><b>{t}</b></span><Icon name="chevron" size={16} /></button>
            ))}
            <button type="button" className="drawer-row slim danger" onClick={() => { onClose(); logout?.(); }}><span className="drawer-ico plain"><Icon name="back" size={18} /></span><span className="grow"><b>Log out</b></span></button>
          </div>
        </div>
      </aside>
    </div>,
    document.body,
  );
}