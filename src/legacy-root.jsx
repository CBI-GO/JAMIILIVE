// Jamii's own app (same as src/main.jsx, without creating a second React root).
import { useEffect } from 'react';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { AuthProvider } from './auth.jsx';
import App from './App.jsx';
import AppLock from './components/AppLock.jsx';
import { BASE, inApp, moveOldInstall } from './appmode.jsx';
import { applyPrefs } from './prefs.js';
import './styles.css';
import './polish.css';
import './apps.css';
import './v20.css';

applyPrefs();
moveOldInstall();
// "/x/jamii" is outside the installed app and "/x/jamii/" is inside it: without the last slash the phone shows the browser's bar.
if (BASE && location.pathname === BASE) history.replaceState(history.state, '', `${BASE}/${location.search}${location.hash}`);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(() => { });
}

/**
 * Inside an app's own part of the address (/x/onea/…), a plain <a href="/market"> must stay inside the app too:
 * it is sent through the router as /x/onea/market (links to other sites, downloads and new tabs are left alone).
 */
function KeepLinksInApp() {
  const nav = useNavigate();
  useEffect(() => {
    if (!BASE) return undefined;
    const click = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      const href = a?.getAttribute('href');
      if (!a || !href || !href.startsWith('/') || href.startsWith('//') || a.target === '_blank' || a.hasAttribute('download')) return;
      const to = inApp(href);
      if (to === href) return;
      e.preventDefault();
      nav(to.slice(BASE.length) || '/');
    };
    document.addEventListener('click', click);
    return () => document.removeEventListener('click', click);
  }, [nav]);
  return null;
}

export default function LegacyRoot() {
  return (
    <BrowserRouter basename={BASE ? `${BASE}/` : undefined}>
      <KeepLinksInApp />
      <AuthProvider>
        <AppLock><App /></AppLock>
      </AuthProvider>
    </BrowserRouter>
  );
}