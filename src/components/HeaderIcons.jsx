/** v11: messages + notification bell in the orange header, with unread badges (one shared poll for the whole app). */
import { useEffect, useState } from 'react';
import MenuDrawer from './MenuDrawer.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import { OwnerMenu } from './OwnerMode.jsx';
import { useAuth } from '../auth.jsx';
import { Link } from 'react-router-dom';
import { api, tokenStore } from '../api.js';
import Icon from './Icon.jsx';
import { usePulse } from '../pages/jamiichat/lib.jsx';
import { useBackClose } from '../lib/backclose.js';

let counts = { messages: 0, notices: 0 };
const subs = new Set();
let timer = null;
async function pull() {
  if (!tokenStore.get() || (typeof document !== 'undefined' && document.hidden)) return; // no polling in the background
  try { counts = await api('/social/unread'); subs.forEach((f) => f(counts)); } catch { /* offline */ }
}
export function refreshBadges() { pull(); }
function useCounts() {
  const [c, setC] = useState(counts);
  useEffect(() => {
    subs.add(setC);
    if (!timer) { pull(); timer = setInterval(pull, 20_000); }
    return () => { subs.delete(setC); if (!subs.size) { clearInterval(timer); timer = null; } };
  }, []);
  return c;
}
const badge = (n) => (n > 0 ? <span className="hdr-badge" aria-hidden="true">{n > 99 ? '99+' : n}</span> : null);

export default function HeaderIcons({ search = true }) {
  const c = useCounts(), chats = usePulse().unread;
  const [menu, setMenu] = useState(false);
  const closeMenu = useBackClose(menu, () => setMenu(false));   // phone Back closes the menu
  const owner = !!useAuth().user?.owner;        // v18.3 owner-only menu, no customer search
  return (
    <>
      {/* v19: Global Search is in the footer, so the header has the wallet instead of the search lens */}
      {search && !owner && <Link to="/money" className="icon-btn hdr-icon hdr-wallet" aria-label="Wallet"><Icon name="wallet" size={20} /></Link>}
      <ThemeToggle />
      <Link to="/chat" className="icon-btn hdr-icon" aria-label={`Jamii Chat${chats ? `, ${chats} unread chats` : ''}`}><Icon name="chat" size={20} />{badge(chats)}</Link>
      <Link to="/notifications" className="icon-btn hdr-icon" aria-label={`Notifications${c.notices ? `, ${c.notices} new` : ''}`}><Icon name="bell" size={20} />{badge(c.notices)}</Link>
      <button type="button" className="icon-btn hdr-icon hdr-menu" onClick={() => setMenu(true)} aria-label="Menu"><Icon name="menu" size={20} /></button>
      {owner ? <OwnerMenu open={menu} onClose={closeMenu} /> : <MenuDrawer open={menu} onClose={closeMenu} />}
    </>
  );
}