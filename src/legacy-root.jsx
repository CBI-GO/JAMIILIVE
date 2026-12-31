// Jamii's own app (same as src/main.jsx, without creating a second React root).
import { useEffect } from 'react';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import { AuthProvider } from './auth.jsx';
import App from './App.jsx';
import AppLock from './components/AppLock.jsx';
import { BASE, inApp, isStandalone, moveOldInstall } from './appmode.jsx';
import { applyPrefs } from './prefs.js';
import './styles.css';
import './polish.css';
import './apps.css';
import './v20.css';
import './phone.css';

applyPrefs();
// Jamii holds still like an installed app: two fingers do not zoom the page (viewport in __root.tsx, touch-action in phone.css, and this for iPhones,
// which skip the viewport rule). Bigger words: Settings, Text size. A phone that forces zoom for people with low vision still can: then the bars step aside.
for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, (e) => e.preventDefault(), { passive: false });
window.visualViewport?.addEventListener('resize', () => document.documentElement.classList.toggle('zoomed', window.visualViewport.scale > 1.05));
moveOldInstall();
// "/x/jamii" is outside the installed app and "/x/jamii/" is inside it: without the last slash the phone shows the browser's bar.
if (BASE && location.pathname === BASE) history.replaceState(history.state, '', `${BASE}/${location.search}${location.hash}`);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(() => { });
}

/**
 * Inside an app's own part of the address (/x/onea/…), a plain <a href="/market"> must stay inside the app too:
 * it is sent through the router as /x/onea/market (links to other sites and downloads are left alone). A full address of
 * our own site counts too, and in an installed app also a "new tab": a new tab is a browser page with the address on top.
 */
function KeepLinksInApp() {
  const nav = useNavigate();
  useEffect(() => {
    if (!BASE) return undefined;
    const click = (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      const raw = a?.getAttribute('href'), href = raw?.startsWith(`${location.origin}/`) ? raw.slice(location.origin.length) : raw;
      if (!a || !href || !href.startsWith('/') || href.startsWith('//') || (a.target === '_blank' && !isStandalone()) || a.hasAttribute('download')) return;
      const to = inApp(href);
      if (to === href && !(a.target === '_blank' && to.startsWith(`${BASE}/`))) return;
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