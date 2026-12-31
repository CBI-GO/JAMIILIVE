/**
 * The floating Ji Chat button inside the family apps (the main app has Ji Chat in the footer), just above the bottom bar (Quick AI sits right above it).
 * Shows unread chats. Slides away while you scroll down, with the bottom bar; Quick AI stays.
 */
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { useApp } from '../../appmode.jsx';
import { getPrefs } from '../../prefs.js';
import { usePulse } from './lib.jsx';

export default function ChatFab() {
  const { user } = useAuth(), { pathname } = useLocation(), app = useApp(), n = usePulse().unread;
  if (!user || user.owner || !app.inApp || app.id === 'chat' || getPrefs().quick === false) return null;
  if (/^\/(chat|messages|merchant\/chat|netiplay\/watch|ai\/studio|login|jamiistore\/[^/]+$)/.test(pathname)) return null;
  return (
    <Link to="/chat" className="chat-fab" aria-label={`Ji Chat${n ? `, ${n} unread chats` : ''}`}>
      <Icon name="message" size={22} />
      {n > 0 && <span className="chat-fab-n">{n > 99 ? '99+' : n}</span>}
    </Link>
  );
}