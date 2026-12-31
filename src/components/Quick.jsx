/**
 * v16 Quick: the person's own shortcuts. A small floating button appears once you scroll past the top of a page
 * (it never covers the Pay button), and the first chip of the "At a glance" strip opens the same sheet.
 * Long-tap "Edit" to add, remove or reorder; installed apps (e.g. a school portal) can be pinned too.
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { getPrefs } from '../prefs.js';
import { useDrag } from './drag.js';
import Icon from './Icon.jsx';
import { feedback } from './ui.jsx';

export const QUICK_ALL = {
  scan: { label: 'Scan to pay', icon: 'scan', to: '/scan', tone: '#16A34A' },
  myqr: { label: 'My QR', icon: 'qr', to: '/qr', tone: '#111827' },
  send: { label: 'Send money', icon: 'send', to: '/money', tone: '#2563EB' },
  bills: { label: 'Pay bills', icon: 'bolt', to: '/bills', tone: '#F59E0B' },
  travel: { label: 'GetGo', icon: 'bus', to: '/getgo', tone: '#0E7490' },
  tickets: { label: 'My tickets', icon: 'ticket', to: '/my-events', tone: '#7C3AED' },
  trips: { label: 'My trips', icon: 'route', to: '/getgo/trips', tone: '#0891B2' },
  ride: { label: 'GetGo Cabs', icon: 'car', to: '/getgo/rides', tone: '#2563EB' },
  parcel: { label: 'GetGo Parcel', icon: 'package', to: '/getgo/parcel', tone: '#EA580C' },
  drive: { label: 'Drive', icon: 'steeringWheel', to: '/getgo/drive', tone: '#0F766E' },
  social: { label: 'Onea', icon: 'users', to: '/onea', tone: '#1D4ED8' },
  cover: { label: 'Insurance', icon: 'shield', to: '/cover', tone: '#15803D' },
  credit: { label: 'Credit score', icon: 'trend', to: '/credit', tone: '#7C3AED' },
  farm: { label: 'My farm', icon: 'leaf', to: '/farmer', tone: '#4D7C0F' },
  wallet: { label: 'Wallet', icon: 'wallet', to: '/money', tone: '#0F766E' },
  family: { label: 'Pay-for-me', icon: 'family', to: '/family', tone: '#DB2777' },
  orders: { label: 'My orders', icon: 'bag', to: '/market/orders', tone: '#EA580C' },
  receipts: { label: 'Receipts', icon: 'receipt', to: '/receipts', tone: '#475569' },
  live: { label: 'Jamii Live', icon: 'live', to: '/live', tone: '#E11D48' },
  market: { label: 'Jamii Market', icon: 'bag', to: '/market', tone: '#F26A12' },
  events: { label: 'Events', icon: 'calendar', to: '/events', tone: '#334155' },
  collect: { label: 'Collect money', icon: 'collect', to: '/collect', tone: '#6D28D9' },
  business: { label: 'My business', icon: 'store', to: '/merchant', tone: '#4F46E5' },
  getpaid: { label: 'Get paid', icon: 'qr', to: '/merchant/paycode', tone: '#15803D' },
  jobs: { label: 'Jobs', icon: 'briefcase', to: '/jobs', tone: '#64748B' },
};
let cache = null;
export function useQuick() {
  const [q, setQ] = useState(cache);
  useEffect(() => { api('/me/quick').then((r) => { cache = r; setQ(r); }).catch(() => {}); }, []);
  const save = async (items) => { const next = { ...(q || {}), items, custom: true }; cache = next; setQ(next); await api('/me/quick', { method: 'PUT', body: { items } }); feedback(true); };
  return [q, save];
}
const toItem = (k, apps) => {
  if (k.startsWith('app:')) { const a = (apps || []).find((x) => x.key === k); return a ? { key: k, label: a.name, icon: 'cap', to: `/portal/${k.slice(4)}`, tone: a.color || '#1D4ED8' } : null; }
  return QUICK_ALL[k] ? { key: k, ...QUICK_ALL[k] } : null;
};

export function QuickSheet({ onClose }) {
  const [q, save] = useQuick(); const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const items = (q?.items || []).map((k) => toItem(k, q?.apps)).filter(Boolean);
  const keys = items.map((i) => i.key);
  const more = [...Object.keys(QUICK_ALL), ...(q?.apps || []).map((a) => a.key)].filter((k) => !keys.includes(k)).map((k) => toItem(k, q?.apps)).filter(Boolean);
  const move = (i, d) => { const k = [...keys]; const j = i + d; if (j < 0 || j >= k.length) return; [k[i], k[j]] = [k[j], k[i]]; save(k); };
  return createPortal(
    <div className="pay-sheet-bg" onClick={onClose} role="presentation">
      <div className="pay-sheet quick-sheet" role="dialog" aria-label="Quick" onClick={(e) => e.stopPropagation()}>
        <span className="pay-sheet-grip" aria-hidden />
        <div className="row-between"><b className="quick-title"><Icon name="zap" size={18} /> Quick</b><button type="button" className="link small" onClick={() => setEdit(!edit)}>{edit ? 'Done' : 'Edit'}</button></div>
        <div className="quick-grid">{items.map((it, i) => (
          <div key={it.key} className={`quick-it ${edit ? 'edit' : ''}`}>
            <button type="button" onClick={() => { if (!edit) { onClose(); nav(it.to); } }} style={{ '--t': it.tone }}><span className="quick-ico"><Icon name={it.icon} size={22} /></span><span>{it.label}</span></button>
            {edit && <span className="quick-ctl"><button type="button" aria-label="Move left" onClick={() => move(i, -1)}>‹</button><button type="button" aria-label="Remove" className="x" onClick={() => save(keys.filter((k) => k !== it.key))}>−</button><button type="button" aria-label="Move right" onClick={() => move(i, 1)}>›</button></span>}
          </div>))}</div>
        {edit && <><span className="pay-sheet-label">Add a shortcut</span>
          <div className="quick-grid add">{more.map((it) => <button key={it.key} type="button" className="quick-add" onClick={() => save([...keys, it.key])} style={{ '--t': it.tone }}><span className="quick-ico"><Icon name={it.icon} size={20} /></span><span>{it.label}</span><i>+</i></button>)}</div>
          <span className="small muted">Apps you save (like a school portal) appear here to add.</span></>}
      </div>
    </div>, document.body);
}

/** Floating Quick button on every page. Drag it where you like; it stays there. Settings can turn it off. */
const BUSY = /^\/(erp\/pos|messages\/|qr$|serve\/|live\/(s|studio)|market\/(item|cart)|travel\/rides\/|events\/.+\/gate|merchant\/(collect|gate))/; // pages with their own buttons at the bottom
export function QuickFab() {
  const [open, setOpen] = useState(false); const d = useDrag('tt_quick_pos'); const { pathname } = useLocation();
  if (!getPrefs().quick || BUSY.test(pathname)) return null;
  return <>
    {createPortal(<button type="button" ref={d.ref} style={d.style} {...d.handlers} className="qf" aria-label="Quick shortcuts. Use the arrow keys to move this button." onClick={() => { if (!d.moved()) setOpen(true); }}><Icon name="zap" size={22} /></button>, document.body)}
    {open && <QuickSheet onClose={() => setOpen(false)} />}
  </>;
}