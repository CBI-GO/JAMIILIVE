import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, kes } from '../api.js';
import { useAuth } from '../auth.jsx';
import { StatusPill } from '../components/ui.jsx';

/**
 * Every Jamii sticker holds a link to this page (/n/<code> or /n?picc_data=..&cmac=..).
 * - Merchant on iPhone with a collection open: the tap opens this page -> we send the prompt.
 * - Anyone else who taps a sticker with their phone: a friendly "this is a Jamii pay sticker" page.
 *   No personal data is shown.
 */
export default function NfcLanding() {
  const { user, has, loading } = useAuth();
  const navigate = useNavigate();
  const [state, setState] = useState({ phase: 'idle' });

  let active = null;
  try {
    const a = JSON.parse(localStorage.getItem('tt_active_session') || 'null');
    if (a && Date.now() - a.at < 8 * 3600 * 1000) active = a;
  } catch { /* ignore */ }

  useEffect(() => {
    if (loading || !user || !has('merchant') || !active || state.phase !== 'idle') return;
    setState({ phase: 'sending' });
    api(`/merchant/sessions/${active.id}/scan`, { method: 'POST', body: { tap: { url: window.location.href } } })
      .then((r) => setState({ phase: 'done', r }))
      .catch((e) => setState({ phase: 'error', error: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user]);

  if (user && has('merchant') && active) {
    const r = state.r; const p = r?.payment;
    return (
      <div className="page"><main className="content">
        <div className="logo-word center" style={{ color: 'var(--forest)' }}>jamii</div>
        {state.phase === 'sending' && <div className="result result-wait">Sending prompt…</div>}
        {state.phase === 'error' && <div className="result result-bad"><b>Not sent</b><span>{state.error}</span></div>}
        {r?.preview && <div className="result result-wait"><b>{r.identity.name}</b><span>Check required — open the collection screen to confirm.</span></div>}
        {p && (
          <div className="result result-wait">
            <div className="row-between"><b>{r.identity?.name}</b><StatusPill status={p.status} /></div>
            <span>{kes(p.amount)} prompt sent — phone ends …{r.identity?.phoneEnd}</span>
          </div>
        )}
        <button className="btn btn-primary btn-lg" onClick={() => navigate(`/merchant/sessions/${active.id}/collect`)}>Back to collecting</button>
      </main></div>
    );
  }

  return (
    <div className="welcome">
      <div className="logo-word">jamii</div>
      <h2 className="welcome-title" style={{ fontSize: 44 }}>This is a Jamii<br /><span className="hl">pay card.</span></h2>
      <p className="welcome-sub">The owner shows it at gates, tills and matatus, then approves the payment on their own phone with their PIN. Scanning or tapping it with your phone can't take money from anyone.</p>
      <div className="role-card"><b>Found a lost card?</b><span>Hand it to any Jamii agent or merchant. The owner can block it in Jamii (Settings) or by calling support.</span></div>
      <div className="welcome-actions">
        <Link to={user ? '/' : '/login'} className="btn btn-primary btn-lg">{user ? 'Open Jamii' : 'Get your own Jamii'}</Link>
      </div>
    </div>
  );
}
