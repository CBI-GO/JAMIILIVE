/** v13.1 one radio/podcast player for the whole app: keeps playing while you move between screens. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, tokenStore } from '../api.js';
import Icon from './Icon.jsx';
import { loadHlsJs } from './FloatTv.jsx';

let audio = null, queue = [], sleep = 0, tries = 0, again = 0, rested = 0;
let state = { channel: null, playing: false, loading: false, error: '', sleepAt: 0 };
const subs = new Set();
const emit = () => subs.forEach((f) => f({ ...state }));
const set = (p) => { state = { ...state, ...p }; emit(); };

function el() {
  if (audio || typeof Audio === 'undefined') return audio;
  audio = new Audio();
  audio.preload = 'none';
  audio.addEventListener('playing', () => { tries = 0; set({ playing: true, loading: false, error: '' }); });
  audio.addEventListener('pause', () => { rested = Date.now(); set({ playing: false }); });
  audio.addEventListener('waiting', () => set({ loading: true }));
  // The network dropped for a moment: try again by itself, three times.
  audio.addEventListener('error', () => {
    if (!state.channel) return;
    if (tries < 3) { tries += 1; set({ playing: false, loading: true, error: '' }); clearTimeout(again); again = setTimeout(() => state.channel && start(), tries * 1500); return; }
    set({ playing: false, loading: false, error: 'This station is not answering right now.' });
  });
  return audio;
}
/** Loads the station again, so you always hear what is on now and not what was on before the pause. */
let hls = null;
const play = () => audio.play().catch((e) => { if (e?.name === 'NotAllowedError') set({ loading: false, error: 'Tap play again to start the sound.' }); });
function start() {
  const url = state.channel.stream_url, ch = state.channel.id;
  if (hls) { hls.destroy(); hls = null; }
  // Some stations (Radio Citizen, Inooro) send ".m3u8" streams. iPhones play them; Android and computers need hls.js.
  if (/\.m3u8(\?|$)/i.test(url) && !audio.canPlayType('application/vnd.apple.mpegurl')) {
    audio.removeAttribute('src');
    loadHlsJs().then((Hls) => {
      if (state.channel?.id !== ch) return;
      if (!Hls.isSupported()) { set({ loading: false, error: 'This phone cannot play this station. Open its website instead.' }); return; }
      hls = new Hls({ enableWorker: true, lowLatencyMode: false });
      hls.on(Hls.Events.ERROR, (_e, d) => { if (d.fatal) { hls?.destroy(); hls = null; audio.dispatchEvent(new Event('error')); } });
      hls.loadSource(url); hls.attachMedia(audio); hls.on(Hls.Events.MANIFEST_PARSED, play);
    }).catch(() => set({ loading: false, error: 'This station is not answering right now.' }));
    return;
  }
  audio.src = url;
  play();
}
/** The buttons on the lock screen, the headset and the car. */
function keys() {
  if (!('mediaSession' in navigator)) return;
  const ms = navigator.mediaSession, on = (k, f) => { try { ms.setActionHandler(k, f); } catch { /* old phones */ } };
  try { ms.metadata = new window.MediaMetadata({ title: state.channel.name, artist: 'Jamii Live on Jamii', artwork: [{ src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }] }); } catch { /* old phones */ }
  on('play', () => resume()); on('pause', () => audio.pause()); on('stop', stopPlayer);
  const go = queue.length > 1 ? (n) => () => step(n) : () => null;
  on('nexttrack', go(1)); on('previoustrack', go(-1));
}
function resume() { const live = state.channel.kind === 'radio'; if (!audio.src || (live && Date.now() - rested > 20000)) { set({ loading: true }); start(); } else audio.play().catch(() => { }); }
/** The stations that next and previous go through. */
export const setQueue = (list) => { queue = list; };
export function step(n) { const i = queue.findIndex((c) => c.id === state.channel?.id); if (queue.length > 1) playChannel(queue[(Math.max(i, 0) + n + queue.length) % queue.length]); }

/** channel: { id, name, short_name, brand_color, stream_url, kind }. The same station again: pause or go on. */
export function playChannel(channel) {
  const a = el(); if (!a || !channel?.stream_url) return;
  if (state.channel?.id === channel.id) { togglePlayer(); return; }
  clearTimeout(again); tries = 0;
  set({ channel, loading: true, playing: false, error: '' });
  start(); keys();
}
export function stopPlayer() { clearTimeout(again); setSleep(0); if (hls) { hls.destroy(); hls = null; } set({ channel: null, playing: false, loading: false, error: '' }); if (audio) { audio.pause(); audio.removeAttribute('src'); audio.load(); } }
export function togglePlayer() { const a = el(); if (!a || !state.channel) return; if (!a.paused || state.loading) { clearTimeout(again); a.pause(); set({ playing: false, loading: false }); } else { tries = 0; resume(); } }
/** Stops by itself after some minutes; 0 turns it off. */
export function setSleep(min) { clearTimeout(sleep); if (min) sleep = setTimeout(stopPlayer, min * 60000); if (min || state.sleepAt) set({ sleepAt: min ? Date.now() + min * 60000 : 0 }); }

export const playerNow = () => state;
export function usePlayer() {
  const [s, setS] = useState(state);
  useEffect(() => { subs.add(setS); return () => subs.delete(setS); }, []);
  return s;
}

export function Mark({ c, size = 44, round }) {
  const name = c?.short_name || String(c?.name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 3);
  return (
    <span className={`ch-mark ${round ? 'round' : ''}`} style={{ width: size, height: size, '--b': c?.brand_color || '#F26A12', fontSize: Math.max(10, size * (name.length > 3 ? 0.24 : 0.3)) }} aria-hidden>
      {name}
    </span>
  );
}

/** The bar above the bottom navigation while something plays */
export function MiniPlayer() {
  const s = usePlayer();
  if (!s.channel) return null;
  return (
    <div className={`mini-player ${s.playing ? 'on' : ''}`} role="region" aria-label="Now playing">
      <Link to={`/live/c/${s.channel.id}`} className="mini-id"><Mark c={s.channel} size={38} round /><span className="grow"><b>{s.channel.name}</b><span className="small">{s.error || (s.loading ? 'Connecting…' : s.playing ? 'Live now' : 'Paused')}</span></span></Link>
      {s.error && s.channel.website && <a className="mini-site" href={s.channel.website} target="_blank" rel="noopener noreferrer">Open its site</a>}
      <span className="mini-eq" aria-hidden><i /><i /><i /></span>
      <button type="button" className="mini-btn" onClick={togglePlayer} aria-label={s.playing ? 'Pause' : 'Play'}><Icon name={s.playing ? 'pause' : 'play'} size={18} /></button>
      <button type="button" className="mini-x" onClick={stopPlayer} aria-label="Stop"><Icon name="close" size={16} /></button>
    </div>
  );
}

/** Small shared things of Jamii Live: the Switch button in the footer, and the list of everything that is live (asked once a minute, not on every page). */

const box = (first) => { let v = first; const subs = new Set(); return { get: () => v, set: (x) => { if (x === v) return; v = x; subs.forEach((f) => f(v)); }, use: () => { const [s, setS] = useState(v); useEffect(() => { setS(v); subs.add(setS); return () => { subs.delete(setS); }; }, []); return s; } }; };
/** Holds { open } while a live page is open and its screen is small: then the Pay button of the footer is the Switch button. */
export const switcher = box(null);

const list = box(null); let at = 0, busy = null, who = '';
const ready = (x) => { const on = x.on_now || {}, stars = new Set((x.following || []).map((c) => c.id)), mark = (l) => (l || []).map((c) => ({ ...c, followed: stars.has(c.id), now: on[c.id] || null })); return { ...x, tv: mark(x.tv), radio: mark(x.radio), podcasts: mark(x.podcasts), following: mark(x.following) }; };
export const loadLive = (fresh) => {
  const me = tokenStore.get() || ''; if (me !== who) { who = me; list.set(null); at = 0; }
  if (!fresh && list.get() && Date.now() - at < 60_000) return Promise.resolve(list.get());
  busy ||= api('/live/home').then((x) => { at = Date.now(); list.set(ready(x)); return list.get(); }).finally(() => { busy = null; });
  return busy;
};
/** Everything that is live: { tv, radio, podcasts, live, upcoming, clips, ads, following }. */
export function useLive() { const d = list.use(), [error, setError] = useState(''); useEffect(() => { loadLive().catch((e) => setError(e.message)); }, []); return { h: d, error }; }