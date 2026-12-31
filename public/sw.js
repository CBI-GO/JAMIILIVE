// Jamii works like an installed app: it opens fast and shows the last screen when the network is poor.
// Money, sign-in and personal answers are never stored here.
const PAGES = 'jamii-pages-v5', FILES = 'jamii-files-v5', MAX = 160;
const START = ['/', '/icon.svg', '/manifest.webmanifest', '/icons/icon-192.png'];
const OFFLINE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Jamii</title><body style="font:16px system-ui;display:grid;place-items:center;min-height:90vh;text-align:center;padding:24px;color:#161B26;background:#FFF8F2"><div><h1 style="font-size:22px">You are offline</h1><p>Check your internet, then try again.</p><button onclick="location.reload()" style="font:inherit;font-weight:700;padding:12px 24px;border:0;border-radius:12px;background:#F26A12;color:#fff">Try again</button></div>';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(PAGES).then((c) => Promise.allSettled(START.map((u) => c.add(u))))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== PAGES && x !== FILES).map((x) => caches.delete(x)))).then(() => self.clients.claim())); });
const trim = async (c) => { const k = await c.keys(); if (k.length > MAX) await Promise.all(k.slice(0, k.length - MAX).map((r) => c.delete(r))); };
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  // Only our own pages and files. Never the API, sign-in, server functions, or parts of a video.
  if (r.method !== 'GET' || u.origin !== location.origin || r.headers.has('range') || /^\/(api|auth|_server|pwa)/.test(u.pathname)) return;
  if (r.mode === 'navigate') {
    // Each app keeps its own first page (/ for Jamii, /x/onea/ for Onea …), so an installed app opens itself offline
    const app = (/^\/x\/[a-z0-9-]{1,90}(?=\/|$)/i.exec(u.pathname) || [''])[0], home = app ? `${app}/` : '/';
    e.respondWith(fetch(r).then((res) => { if (res.ok && (u.pathname === home || u.pathname === app || u.pathname === '/')) { const copy = res.clone(); e.waitUntil(caches.open(PAGES).then((c) => c.put(home, copy))); } return res; })
      .catch(async () => (await caches.match(home)) || (await caches.match('/')) || new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
    return;
  }
  // Built files have a new name after every update, so a saved one is always right.
  if (/^\/(assets|icons|fonts|apps)\//.test(u.pathname)) e.respondWith(caches.match(r).then((hit) => hit || fetch(r).then((res) => { if (res.ok) { const copy = res.clone(); e.waitUntil(caches.open(FILES).then(async (c) => { await c.put(r, copy); await trim(c); })); } return res; })));
});
// Push notifications (convex/jamii/core/pushSend.ts). The icon shows which Jamii app the notice is about;
// tapping it opens that page in an open Jamii window, or a new one.
const APP_OF = [[/^\/(chat|messages)/, 'chat'], [/^\/(onea|profiles|jobs|following)/, 'onea'], [/^\/(getgo|trip\/|bus\/)/, 'getgo'], [/^\/(market|receipts)/, 'market'], [/^\/(live|watch)/, 'live'],
  [/^\/(events|my-events|tickets)/, 'events'], [/^\/merchant\/chat/, 'business'], [/^\/(merchant|erp|serve|inst|county)/, 'business'], [/^\/(school|portal)/, 'school']];
const iconFor = (link) => { const a = APP_OF.find(([re]) => re.test(link || '')); return a ? `/pwa/img/${a[1]}/icon-192.png` : '/icons/icon-192.png'; };
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Jamii', body: e.data ? e.data.text() : '' }; }
  const link = typeof d.link === 'string' && d.link.startsWith('/') ? d.link : '/notifications';
  e.waitUntil(self.registration.showNotification(d.title || 'Jamii', { body: d.body || '', icon: iconFor(link), badge: '/icons/icon-192.png', tag: d.tag, renotify: !!d.tag, requireInteraction: /^call:/.test(d.tag || ''), vibrate: /^call:/.test(d.tag || '') ? [400, 200, 400, 200, 400] : [120], data: { link } }));
});
// An installed app lives under /x/<app>/. A page outside it gets the browser's bar with the address on top, so a notice
// opens inside the app of the open window, or inside Jamii when none is open (that address works in a browser too).
const BASE = (url) => (/^\/x\/[a-z0-9-]{1,90}(?=\/|$)/i.exec(new URL(url).pathname) || [''])[0];
const inside = (base, link) => (!base || /^\/(x|api|pwa|auth)(\/|$)/.test(link) ? link : base + link);
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const link = e.notification.data?.link || '/notifications';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => {
    const open = all.filter((c) => 'focus' in c), w = open.find((c) => BASE(c.url)) || open[0], fresh = inside('/x/jamii', link);
    if (w) return w.focus().then((c) => (c && 'navigate' in c ? c.navigate(inside(BASE(w.url), link)) : null)).catch(() => self.clients.openWindow(fresh));
    return self.clients.openWindow(fresh);
  }));
});