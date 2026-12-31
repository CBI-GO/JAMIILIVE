import { useEffect, useState } from 'react';
import { getPrefs, unlock } from '../prefs.js';

/** Covers the app until the owner unlocks with fingerprint / face / phone PIN (only if they switched the lock on). Re-locks after 2 minutes in the background. */
export default function AppLock({ children }) {
  const [locked, setLocked] = useState(() => getPrefs().lock);
  const [err, setErr] = useState('');
  const isPublic = /^\/(p|t|n|v|o|c|qd|events|watch|status|b|s)(\/|$)/.test(location.pathname);
  useEffect(() => {
    let hiddenAt = 0;
    const onVis = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (getPrefs().lock && hiddenAt && Date.now() - hiddenAt > 120000) setLocked(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  if (!locked || isPublic) return children;
  const go = async () => { setErr(''); try { await unlock(); setLocked(false); } catch { setErr('Not unlocked. Try again.'); } };
  return (
    <div className="lock-screen">
      <div className="splash-logo">jamii</div>
      <button className="btn" onClick={go} autoFocus>Unlock</button>
      {err && <p role="alert">{err}</p>}
    </div>
  );
}
