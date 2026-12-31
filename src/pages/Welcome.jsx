import { Navigate, Link } from 'react-router-dom';
import { Logo } from '../components/Icon.jsx';
import { useAuth } from '../auth.jsx';
import { useT, LangToggle } from '../i18n.jsx';
import { LinkBtn } from '../components/ui.jsx';

// v4 #84: remember which QR poster brought this person (counted when they sign up)
try { const c = new URLSearchParams(location.search).get('cmp'); if (c) localStorage.setItem('tt_cmp', c); } catch { /* ignore */ }

export default function Welcome() {
  const { user } = useAuth();
  const { t } = useT();
  if (user) return <Navigate to="/" replace />;
  const [a, b, c] = t('tagline').split(' ');
  return (
    <div className="welcome">
      <div className="row-between"><Logo size={36} light /><LangToggle className="light" /></div>
      <div className="welcome-hero">
        <h2 className="welcome-title">{a}<br />{b}<br /><span className="hl">{c}</span></h2>
        <p className="welcome-sub">{t('welcomeSub')}</p>
      </div>
      <div className="welcome-cards">
        <div className="role-card"><b>{t('paying')}</b><span>{t('payingSub')}</span></div>
        <div className="role-card"><b>{t('collecting')}</b><span>{t('collectingSub')}</span></div>
        <div className="role-card"><b>{t('agent')}</b><span>{t('agentSub')}</span></div>
      </div>
      <div className="welcome-actions">
        <LinkBtn to={`/login${window.location.search}`} className="btn-lg">{t('getStarted')}</LinkBtn>
        <Link to="/explore" className="btn btn-ghost" style={{ textAlign: 'center' }}>Browse shops, events and people first</Link>
        <p className="muted small center">{t('poweredBy')}</p>
      </div>
    </div>
  );
}