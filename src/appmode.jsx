/**
 * One Jamii, many apps. Jamii shows everything; Ji Chat, Onea, GetGo, Jamii Market, Jamii Live, Netiplay, the editors,
 * Jamii Events, Jamii Business, Jamii School, and every business or school, can also be put on the home screen as an
 * app of its own, with its own name, icon, colour and bottom bar.
 *
 * Each app lives in its own part of the address (/x/<app>/…, see src/lib/app-family.ts), so Android lets every one of
 * them be installed, and each one keeps its OWN sign-in: signing out of one app does not sign out the others.
 * In the browser, the whole of Jamii stays at the normal addresses (/, /market, /chat …).
 */
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, apiUrl } from './api.js';
import { useAuth } from './auth.jsx';
import { FAMILY, appBase, appById, appForPath, baseOf, brandAppOf, brandStart, manifestHref } from './lib/app-family.ts';

export { FAMILY, appBase, appById, appForPath, baseOf };

const KEY = 'tt_app';
const valid = (id) => !!id && (!!appById(id) || !!brandAppOf(id));
const read = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
const write = (id) => { try { if (id && id !== 'jamii') sessionStorage.setItem(KEY, id); else sessionStorage.removeItem(KEY); } catch { /* private mode */ } };

export const isStandalone = () => typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true);
export const isIos = () => typeof navigator !== 'undefined' && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** This window's own part of the address ("/x/chat"), or "" in the whole of Jamii. Fixed for the life of the page. */
export const BASE = typeof location !== 'undefined' ? (baseOf(location.pathname)?.base ?? '') : '';
const BASE_ID = typeof location !== 'undefined' ? (baseOf(location.pathname)?.id ?? null) : null;

/** An address inside this app: "/market" → "/x/onea/market" in the Onea app. For location.assign and plain links. */
export function inApp(path) {
  if (!BASE || typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.startsWith(BASE + '/') || path === BASE) return path;
  return /^\/(api|pwa|auth|_server|assets|icons|fonts|x)(\/|$)/.test(path) ? path : BASE + path;
}

/**
 * An installed app that is at an ordinary address (an old install, or a link that led outside) moves into its own part of
 * the address. Outside it the phone shows the browser's bar with the address on top.
 */
export function moveOldInstall() {
  if (typeof location === 'undefined' || BASE || !isStandalone()) return;
  if (/^\/(api|pwa|auth|_server)(\/|$)/.test(location.pathname)) return;
  const asked = [new URLSearchParams(location.search).get('app')?.toLowerCase(), read(), 'jamii'].find(valid);
  location.replace(`${appBase(asked)}${location.pathname === '/' ? '/' : location.pathname}${location.search}${location.hash}`);
}

/** The app this window is: its part of the address wins; then "?app=" (kept for the window); then what was kept; then Jamii. */
export function appIdNow(search = typeof location !== 'undefined' ? location.search : '') {
  if (BASE_ID) return BASE_ID;
  const asked = new URLSearchParams(search).get('app');
  if (asked && valid(asked.toLowerCase())) { write(asked.toLowerCase()); return asked.toLowerCase(); }
  const kept = read();
  return valid(kept) ? kept : 'jamii';
}

const brandCache = new Map();
/** Name and colour of a business or school app. */
function useBrand(b) {
  const k = b ? `${b.kind}:${b.slug}` : '';
  const [info, setInfo] = useState(() => brandCache.get(k) || null);
  useEffect(() => {
    if (!b || brandCache.has(k)) { setInfo(brandCache.get(k) || null); return; }
    const p = b.kind === 'b' ? api(`/brand/${b.slug}`).then((d) => ({ name: d.name, color: d.branding?.color, logo: d.branding?.logo ? apiUrl(`/brand/${b.slug}/logo`) : null, hasStore: d.hasStore }))
      : api(`/portal/${b.slug}/info`).then((d) => ({ name: d.name, color: d.color, logo: /^https:/.test(d.logo || '') ? d.logo : null }));
    p.then((x) => { brandCache.set(k, x); setInfo(x); }).catch(() => setInfo({ name: b.kind === 'b' ? 'Business' : 'School' }));
  }, [k]); // eslint-disable-line react-hooks/exhaustive-deps
  return info;
}

/**
 * The app this window is, as one object:
 *   { id, name, short, color, start, tabs, icon, brand: { kind, slug } | null, inApp, png }
 */
export function useApp() {
  const loc = useLocation();
  const id = useMemo(() => appIdNow(loc.search), [loc.search]); // eslint-disable-line react-hooks/exhaustive-deps
  const b = brandAppOf(id), info = useBrand(b);
  return useMemo(() => {
    if (b) {
      const start = brandStart(b.kind, b.slug), name = info?.name || (b.kind === 'b' ? 'Business' : 'School');
      const tabs = b.kind === 'b'
        ? [{ to: start, label: 'Home', icon: 'store' }, { to: `/s/${b.slug}`, label: 'Shop', icon: 'bag' }, { to: '/qr', label: 'Pay', icon: 'qr', center: true }, { to: '/activity', label: 'Receipts', icon: 'receipt' }, { to: '/settings', label: 'Me', icon: 'user' }]
        : [];
      return { id, name, short: name, color: info?.color || (b.kind === 'b' ? '#15803D' : '#2563EB'), start, tabs, icon: b.kind === 'b' ? 'store' : 'cap', brand: b, inApp: true, png: info?.logo || '/icons/apple-touch-icon.png' };
    }
    const a = appById(id) || appById('jamii');
    return { ...a, brand: null, inApp: a.id !== 'jamii', png: a.id === 'jamii' ? '/icons/apple-touch-icon.png' : `/pwa/img/${a.id}/apple-180.png` };
  }, [id, info]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Leave the app you are in and open the whole of Jamii in this window. */
export function openJamii() { write(null); location.assign(isStandalone() ? '/x/jamii/?app=jamii' : '/'); }

/**
 * Install an app onto the home screen (Chrome, Edge, Samsung Internet, Android and computers).
 * The browser only offers an app on a page inside that app's own part of the address. So: on that page, its own
 * Install box opens at once; anywhere else the app's page opens first (with "Install" ready on it).
 * Returns "accepted" / "dismissed", or "open" when the app's page was opened instead (or on iPhone, with the steps).
 */
export async function installApp(id) {
  if (isStandalone() && appIdNow() === id) return 'accepted';
  const here = BASE && BASE === appBase(id), e = here ? window.__ttInstall : null;
  if (!e || isIos()) { getApp(id); return 'open'; }
  try { await e.prompt(); const r = await e.userChoice; window.__ttInstall = null; return r?.outcome || 'dismissed'; }
  catch { getApp(id); return 'open'; }
}

/** Open an app on its own page, ready to put on the home screen (a full page load, so the browser reads its manifest). */
export function getApp(id) {
  if (!appById(id) && !brandAppOf(id)) return;
  location.assign(`${appBase(id)}/?app=${encodeURIComponent(id)}&install=1`);
}

const setMeta = (name, content) => { let m = document.querySelector(`meta[name="${name}"]`); if (!m) { m = document.createElement('meta'); m.setAttribute('name', name); document.head.appendChild(m); } m.setAttribute('content', content); };
const setLink = (rel, href) => { let l = document.querySelector(`link[rel="${rel}"]`); if (!l) { l = document.createElement('link'); l.setAttribute('rel', rel); document.head.appendChild(l); } if (l.getAttribute('href') !== href) l.setAttribute('href', href); };

/**
 * Keeps the page's manifest, colour and home-screen name in step with the app this window is.
 * Business and school pages offer their own app to visitors, even inside the whole of Jamii.
 */
export function AppHead() {
  const app = useApp(), { pathname } = useLocation();
  useEffect(() => {
    // Only the app whose page this is can be installed from it (its scope must contain the page)
    setLink('manifest', manifestHref(BASE_ID || 'jamii'));
    setMeta('theme-color', app.color);
    setMeta('apple-mobile-web-app-title', app.short || app.name);
    setLink('apple-touch-icon', app.png);
    document.documentElement.dataset.app = app.brand ? app.brand.kind : app.id;
    document.documentElement.style.setProperty('--app-color', app.color);
  }, [app, pathname]);
  // An installed app says so (once a day per app per device), so the App Centre and Settings can show "Installed · Open"
  const { user } = useAuth();
  useEffect(() => {
    if (!user || !isStandalone()) return;
    const k = `tt_opened:${app.id}`, today = new Date().toISOString().slice(0, 10);
    try { if (localStorage.getItem(k) === today) return; } catch { return; }
    api('/me/apps/opened', { method: 'POST', body: { app: app.id } }).then(() => { try { localStorage.setItem(k, today); } catch { /* full */ } }).catch(() => { });
  }, [user?.id, app.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // A home-screen app opened from "?app=…&install=1" should not offer itself again
  useEffect(() => {
    if (!isStandalone()) return;
    const u = new URL(location.href);
    if (u.searchParams.has('install')) { u.searchParams.delete('install'); history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash); }
  }, [pathname]);
  return null;
}

/** "/" inside an app opens that app's own first page. */
export function AppHome({ children }) {
  const app = useApp();
  return app.inApp && app.start !== '/' ? <Navigate to={app.start} replace /> : children;
}

/** The bottom bar of the app this window is (null for the whole of Jamii). Tabs that need a role show only to people with it. */
export function appTabs(app, has, merchants) {
  // staff of a business, in that business's own app, get the business tabs
  if (app.brand?.kind === 'b' && merchants?.some((m) => m.slug === app.brand.slug)) return appById('business').tabs;
  if (!app.inApp || !app.tabs?.length) return null;
  return app.tabs.filter((t) => !t.role || has(t.role));
}