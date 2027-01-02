/**
 * Demo data.
 *  DemoStats: 10,000 members, shops, events and so on, with the words "sample numbers". Only while it is on.
 *  DemoPanel: the owner's switch. On loads everything in small steps; off takes everything out of the database again.
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Alert } from './ui.jsx';
import { useLocation } from 'react-router-dom';

const CHANGED = 'jamii-demo-changed';
const nf = (n) => Number(n || 0).toLocaleString('en-KE');

let status = null; const subs = new Set();
const loadStatus = () => api('/discover/status').then((r) => { status = r; subs.forEach((f) => f(r)); }).catch(() => { });
/** One question to the server for the whole app, asked again every 2 minutes. */
export function useDemo() {
  const [s, setS] = useState(status);
  useEffect(() => {
    subs.add(setS); if (!status) loadStatus();
    const t = setInterval(() => { if (!document.hidden) loadStatus(); }, 120_000); addEventListener(CHANGED, loadStatus);
    return () => { subs.delete(setS); clearInterval(t); removeEventListener(CHANGED, loadStatus); };
  }, []);
  return s;
}

/** Law and honesty: nobody may take an example person, shop or price for a real one. Shown where such things are, for as long as the demo is on. */
const SHOWN = /^\/($|welcome|start|explore|onea|market|getgo|events|live|bookings|pros|jobs|netiplay|news|search|podcasts|tickets|jamiistore|offers|b\/|shop)/;
export function DemoLine() {
  const s = useDemo(), { pathname } = useLocation();
  return s?.demo && SHOWN.test(pathname) ? <p className="demo-line" role="note">Jamii is being tested. Many people, shops, posts and prices here are examples, not real.</p> : null;
}

export function DemoStats() {
  const s = useDemo(); if (!s?.demo) return null;
  const tiles = [['members', 'members'], ['shops', 'shops'], ['items', 'things to buy'], ['events', 'events'], ['videos', 'videos'], ['jobs', 'jobs']].filter(([k]) => s[k] > 0);
  return (
    <section className="demo-stats" aria-label="Sample numbers">
      {tiles.map(([k, label]) => <div key={k}><b>{nf(s[k])}</b><span>{label}</span></div>)}
      <small>Sample numbers, shown while demo data is on</small>
    </section>
  );
}

const LABEL = {
  people: 'people', profiles: 'profiles', posts: 'posts', comments: 'comments', pages: 'company pages', groups: 'groups', stories: 'stories', shops: 'shops', products: 'products and services', auctions: 'auctions', jobs: 'jobs', ads: 'market adverts', events: 'events',
  channels: 'podcasts', videos: 'videos and episodes', live: 'live shows', travelCompanies: 'travel companies', trips: 'trips', businesses: 'businesses on the map', offers: 'offers', supermarketItems: 'supermarket items', pupils: 'pupils', farmers: 'farmers', drivers: 'drivers', insuranceAndPension: 'insurance and pension plans', lenders: 'lenders',
};

export function DemoPanel({ onChange }) {
  const [d, setD] = useState(null), [busy, setBusy] = useState(''), [msg, setMsg] = useState({}), [more, setMore] = useState(false);
  const load = useCallback(() => api('/market/admin/demo').then((r) => { setD(r); return r; }).catch((e) => setMsg({ err: e.message })), []);
  useEffect(() => { load(); }, [load]);
  const on = !!d?.on;
  const remove = async () => { let r; do { r = await api('/market/admin/demo', { method: 'DELETE' }); } while (!r.done); return r.message; };
  const turn = async () => {
    if (on && !window.confirm('Turn demo data off? Every sample person, shop and post is taken out. Real people and shops stay. You can turn it on again at any time.')) return;
    setMsg({});
    try {
      let ok;
      if (on) { setBusy('Taking the demo out'); ok = await remove(); }
      else {
        if (d.old) { setBusy('Taking out the older examples'); await remove(); }
        const todo = d.areas.filter((a) => !d.steps.includes(a.key));
        for (const [i, a] of todo.entries()) { setBusy(`Loading ${i + 1} of ${todo.length}: ${a.label}`); await api('/market/admin/demo', { method: 'POST', body: { step: a.key } }); }
        ok = (await api('/market/admin/demo/mode', { method: 'POST', body: { on: true } })).message;
      }
      setMsg({ ok });
    } catch (e) { setMsg({ err: `${e.message}. Tap the switch again to carry on where it stopped.` }); } finally { await load(); setBusy(''); dispatchEvent(new Event(CHANGED)); onChange?.(); }
  };
  const list = Object.entries(d?.counts || {});
  return (
    <section className="card stack demo-panel" id="demo">
      <div className="demo-switch-row">
        <div className="grow"><b>Demo data</b><span className="small muted" role="status">{busy || (!d ? 'Checking' : on ? 'On for everyone' : d.steps.length ? 'Not finished. Tap the switch to carry on' : 'Off. Only real people and shops show')}</span></div>
        <button type="button" role="switch" aria-checked={on} aria-label="Demo data" className={`demo-switch ${on ? 'on' : ''}`} disabled={!d || !!busy} onClick={turn}><i /></button>
      </div>
      <p className="small muted">Makes Jamii look like it has {nf(d?.members || 10000)} members, with at least 10 of everything. While it is on, Home says “Sample numbers” and sample things cannot be bought. In Bookings you can try to book an example, and no money moves. A small line at the top of these pages tells people that many people and shops are examples. Turn it off before you open Jamii for real customers. Your own numbers on this page count real people only.</p>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      {on && list.length > 0 && <button type="button" className="link small demo-more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Hide what is loaded' : 'See what is loaded'}</button>}
      {on && more && <ul className="demo-counts">{list.map(([k, v]) => <li key={k}><b>{nf(v)}</b> {LABEL[k] || k}</li>)}</ul>}
    </section>
  );
}