/**
 * The first page: what a person sees when Jamii opens. Jamii's own Home, or one of the main parts (Jamii Live, Onea, Wallet…).
 * Somebody who comes back is asked once: pick a page, look at it, use it. "Later" asks again on another day; "Don't show this again"
 * never does. It can be changed any time in Settings or in the menu. The choice is kept on the account for the other devices.
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useApp } from '../appmode.jsx';
import { useAuth } from '../auth.jsx';
import { getPrefs, setPrefs } from '../prefs.js';
import { Sheet } from './Engage.jsx';
import Icon from './Icon.jsx';

const ASK = 'tt_start_ask', DAY = 864e5, KEY = '/me/drafts/home:start';
/** This page is only a small picture of Jamii inside the chooser: nothing starts by itself there. */
export const IN_PREVIEW = window.self !== window.top;
export const START_PAGES = [
  ['/', 'home', 'orange', 'Jamii', 'The usual Home: TV, pay, all services'], ['/live', 'live', 'pink', 'Jamii Live', 'TV, radio and people live'],
  ['/market', 'bag', 'orange', 'Jamii Market', 'Shops and offers'], ['/events', 'calendar', 'violet', 'Jamii Events', 'What is on, and tickets'],
  ['/merchant', 'store', 'green', 'Business', 'Your till, sales and staff', 'merchant'], ['/wallet', 'wallet', 'teal', 'Jamii Wallet', 'Balance, pay and receipts'],
  ['/onea', 'users', 'blue', 'Onea', 'Friends, posts and reels'], ['/chat', 'message', 'orange', 'Ji Chat', 'Your messages and calls'],
  ['/bookings', 'calendar', 'orange', 'Bookings', 'Hotels, tables, doctors and more'], ['/getgo', 'bus', 'teal', 'GetGo', 'Buses, cabs and parcels'], ['/netiplay', 'film', 'red', 'Netiplay', 'Films and shows'],
  ['/hub', 'check', 'slate', 'Jamii Hub', 'Tasks and reminders'], ['/calendar', 'calendar', 'blue', 'My calendar', 'Everything with a date'],
  ['/erp', 'grid', 'green', 'Shop & stock', 'Products, stock and books', 'merchant'], ['/inst', 'cap', 'violet', 'School', 'Classes, fees and marks', 'merchant'],
];
export const startName = (p) => START_PAGES.find(([x]) => x === p)?.[3] || 'Jamii';
export const openStartChooser = () => dispatchEvent(new Event('tt:start-page'));

// a visit that begins on another page (a shared link) is not sent to the first page later on
const visit = (k) => { try { return sessionStorage.getItem(k); } catch { return '1'; } }, mark = (k, v = '1') => { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } };
if (window.location.pathname !== '/') mark('tt_landed');
/** Has this device used Jamii on an earlier visit? Worked out once per visit. */
const cameBack = (() => {
  try {
    if (!sessionStorage.getItem('tt_home_visit')) { mark('tt_home_visit', localStorage.getItem('tt_home_seen') ? 'back' : 'first'); localStorage.setItem('tt_home_seen', '1'); }
    return sessionStorage.getItem('tt_home_visit') === 'back';
  } catch { return false; }
})();
const asked = () => { try { return JSON.parse(localStorage.getItem(ASK) || '{}') || {}; } catch { return {}; } };
const remember = (x) => { try { localStorage.setItem(ASK, JSON.stringify({ ...asked(), ...x })); } catch { /* private mode */ } };

/** Home asks this before it draws: the page to go to instead, once per visit. Marks the visit when told to. */
export const firstPage = (has) => {
  const p = START_PAGES.find(([x]) => x === getPrefs().landing);
  return !IN_PREVIEW && p && p[0] !== '/' && (!p[5] || has(p[5])) && !visit('tt_landed') ? p[0] : null;
};
export const markLanded = () => mark('tt_landed');

function Preview({ path, name }) {
  const [ready, setReady] = useState(false), box = useRef(null), [k, setK] = useState(0.5);
  useEffect(() => { const fit = () => setK((box.current?.clientWidth || 195) / 390); fit(); addEventListener('resize', fit); return () => removeEventListener('resize', fit); }, []);
  return <div className="stp-phone"><div className="stp-glass" ref={box}>
    {!ready && <span className="stp-wait"><i className="spinner" />Opening {name}</span>}
    <iframe key={path} src={path} title={`Preview of ${name}`} tabIndex={-1} onLoad={() => setReady(true)} style={{ transform: `scale(${k})` }} />
  </div></div>;
}

function Chooser({ onClose, prompted }) {
  const { has } = useAuth(), nav = useNavigate(), now = getPrefs().landing || '/', [pick, setPick] = useState(null);
  const list = START_PAGES.filter((p) => !p[5] || has(p[5])), sel = list.find((p) => p[0] === pick);
  const use = () => {
    setPrefs({ landing: pick }); remember({ done: true }); mark('tt_landed');
    api(KEY, { method: 'PUT', body: { data: pick, at: Date.now() } }).catch(() => { });   // the other devices; this one has it already
    onClose(); nav(pick);
  };
  const later = () => { if (prompted) remember({ at: Date.now() }); onClose(); };
  return <Sheet title={sel ? `This is ${sel[3]}` : 'What should open first?'} onClose={later}>
    <div className="stp">
      <ol className="stp-steps" aria-label="Steps"><li className="on">1. Choose</li><li className={sel ? 'on' : ''}>2. Look and use</li></ol>
      {sel ? <>
        <Preview path={sel[0]} name={sel[3]} />
        <p className="small muted center">Each time you open Jamii you will start here. Home is still in the footer.</p>
        <button type="button" className="btn btn-primary" onClick={use}>{sel[0] === '/' ? 'Use the usual Jamii Home' : `Start with ${sel[3]}`}</button>
        <button type="button" className="btn btn-ghost" onClick={() => setPick(null)}>Choose another</button>
      </> : <>
        <p className="small muted">Pick the part you use most. Tap one to see it.</p>
        <div className="stp-grid">{list.map(([p, ic, tone, l, sub]) => <button key={p} type="button" className={`stp-card tone-${tone} ${p === now ? 'on' : ''}`} onClick={() => setPick(p)}>
          <span className="stp-ico"><Icon name={ic} size={21} /></span><span><b>{l}</b><small>{sub}</small></span>{p === now && <em>Now</em>}</button>)}</div>
        {prompted && <div className="stp-end"><button type="button" className="btn btn-ghost" onClick={later}>Later</button><button type="button" className="btn btn-ghost" onClick={() => { remember({ never: true }); onClose(); }}>Don't show this again</button></div>}
        {prompted && <p className="small muted center">You can always set it in Settings.</p>}
      </>}
    </div>
  </Sheet>;
}

/** Stands once in the app: opens the chooser when asked, and by itself for somebody who comes back. */
export default function StartPageHost() {
  const { user, locked } = useAuth(), app = useApp(), { pathname } = useLocation(), [open, setOpen] = useState(null);
  useEffect(() => { const on = () => setOpen('asked'); addEventListener('tt:start-page', on); return () => removeEventListener('tt:start-page', on); }, []);
  useEffect(() => {
    if (!user || user.owner || locked || app.inApp || IN_PREVIEW || pathname !== '/' || !cameBack) return undefined;
    const a = asked(); if (a.done || a.never || getPrefs().landing !== '/' || Date.now() - (a.at || 0) < DAY) return undefined;
    let t, off = false;
    // chosen on another device already? then use that, and do not ask
    api(KEY).then((r) => r?.draft?.data).catch(() => null).then((p) => {
      if (off) return;
      if (START_PAGES.some(([x]) => x === p)) { setPrefs({ landing: p }); remember({ done: true }); return; }
      t = setTimeout(() => { if (!document.querySelector('[role="dialog"], [aria-modal="true"]')) setOpen('prompt'); }, 1200);
    });
    return () => { off = true; clearTimeout(t); };
  }, [user?.id, locked, app.inApp, pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  return open && user ? <Chooser prompted={open === 'prompt'} onClose={() => setOpen(null)} /> : null;
}
