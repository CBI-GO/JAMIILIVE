/**
 * The one TV of the app. It lives outside the pages, so the picture goes on while you scroll, switch or open another page:
 * big on the station's page, small at the top when you scroll, and small above the footer on every other page.
 * The picture is laid over an empty place ("slot") that the page or the small bar keeps free for it.
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { saveData } from '../prefs.js';
import { Ask } from './Consent.jsx';
import { useConsent } from '../lib/consent.js';
import Icon from './Icon.jsx';
import { stopPlayer, usePlayer } from './Player.jsx';

/** The station's own YouTube live, inside Jamii. */
const origin = () => (typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '');
const ytLive = (id, sound) => `https://www.youtube.com/embed/live_stream?channel=${id}&autoplay=1&mute=${sound ? 0 : 1}&playsinline=1&rel=0&enablejsapi=1${origin()}`;
export const canEmbed = (c) => c?.kind === 'tv' && !!c.youtube_channel_id && !c.members_only;
/** TV that plays inside Jamii: from YouTube, or from the station's own video link. */
export const hasTv = (c) => c?.kind === 'tv' && (canEmbed(c) || !!c.stream_url);

/** One shape for a station and for a person who is live. */
export const tvItem = (c) => ({ id: c.id, to: `/live/c/${c.id}`, name: c.name, short: c.short_name || c.name, color: c.brand_color, tv: true, ...(c.stream_url ? { url: c.stream_url } : {}), ...(canEmbed(c) ? { yt: c.youtube_channel_id } : {}) });
export const streamItem = (s) => ({ id: s.id, to: `/live/s/${s.id}`, name: s.title, short: s.channel_name || s.host_name, color: '#D3192B', cover: s.cover_url, ...(!s.playback_url || /demo\.jamii\.app/.test(s.playback_url) ? { demo: true } : /\/iframe$|cloudflarestream\.com/.test(s.playback_url) ? { frame: s.playback_url } : { url: s.playback_url }) });

let tv = null; const subs = new Set(), slots = [];
let hlsLoader;
/** hls.js comes from Jamii itself, in its own file, only when a station needs it. */
export const loadHlsJs = () => (hlsLoader ||= import('hls.js').then((m) => m.default).catch((e) => { hlsLoader = null; throw e; }));
const set = (x) => { tv = x; subs.forEach((f) => f(x)); };
/** go: start the picture now (true), or wait for a tap (false). Left out: it follows the data saver. */
export const playTv = (item, sound = false, go) => { if (sound) stopPlayer(); if (go === undefined && tv?.item.id === item.id && (tv.sound || !sound) && tv.go) return; set({ item, sound, go: go ?? (sound || !saveData()) }); };
export const soundOn = () => { if (tv) { stopPlayer(); set({ ...tv, sound: true, go: true }); } };
export const closeTv = () => set(null);
const died = (id) => { if (tv?.item.id === id) set({ ...tv, dead: true }); };
export const floatTv = (c) => playTv(tvItem(c), true);
export const tvNow = () => tv;
export function useTv() { const [c, setC] = useState(tv); useEffect(() => { setC(tv); subs.add(setC); return () => { subs.delete(setC); }; }, []); return c; }
/** The page keeps this place free for the picture. small: the picture only opens the page again, it has no buttons. flow: it scrolls with the page (Home). */
export function useSlot(ref, on, small, onTap, flow) {
  useEffect(() => { if (!on || !ref.current) return undefined; const s = { el: ref.current, small, onTap, flow }; slots.push(s); return () => { slots.splice(slots.indexOf(s), 1); }; }, [on, small, ref]); // eslint-disable-line react-hooks/exhaustive-deps
}

const isHls = (u) => /\.m3u8(?:$|[?#])/i.test(u || '');
/** Stations that did not play on this phone in the last 20 minutes go to the end of the list. */
const OFF = 'tt_tv_off', offs = () => { try { return JSON.parse(localStorage.getItem(OFF)) || {}; } catch { return {}; } };
const markOff = (id, off) => { try { const o = offs(); if (off) o[id] = Date.now(); else if (!o[id]) return; else delete o[id]; localStorage.setItem(OFF, JSON.stringify(o)); } catch { /* private mode */ } };
export const wasOff = (id) => Date.now() - (offs()[id] || 0) < 20 * 60_000;
/** Stations with their own live link first, then those on YouTube (only live at times), then what just failed here, then what does not play in Jamii. */
export const tvOrder = (list) => { const v = (c) => (!hasTv(c) ? 9 : wasOff(c.id) ? 4 : c.stream_url ? 0 : 2) + (c.country === 'KE' ? 0 : 1); return [...list].sort((a, b) => v(a) - v(b)); };

/** The station's own video link. onOff: it does not answer, or it stopped and does not come back. */
function Video({ x, sound, onOn, onOff }) {
  const v = useRef(null), [busy, setBusy] = useState(true), calls = useRef({}); calls.current = { onOn, onOff };
  // a phone that does not allow sound without a tap plays it silently; any other reason is not about the sound
  const go = useRef(() => { const el = v.current; el?.play?.().catch((e) => { if (e?.name === 'NotAllowedError' && v.current) { v.current.muted = true; v.current.play().catch(() => { }); } }); }).current;
  useEffect(() => { if (!v.current) return; v.current.muted = !sound; if (v.current.readyState) go(); }, [sound]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = v.current; let gone = false, player = null, tries = 0, timer = 0, slow = 0;
    const dead = () => { if (gone) return; gone = true; clearTimeout(timer); clearTimeout(slow); player?.destroy(); player = null; calls.current.onOff?.(); };
    const wait = () => { clearTimeout(slow); slow = setTimeout(dead, 20_000); };
    const again = (f) => { tries += 1; if (tries > 3) { dead(); return; } setBusy(true); clearTimeout(timer); timer = setTimeout(() => { if (!gone) f(); }, 1500 * tries); };
    const plain = () => { el.onerror = () => again(() => { el.load(); go(); }); el.src = x.url; go(); };
    const playing = () => { tries = 0; clearTimeout(slow); setBusy(false); calls.current.onOn?.(); }, stuck = () => { setBusy(true); wait(); };
    el.addEventListener('playing', playing); el.addEventListener('waiting', stuck); const paused = () => { clearTimeout(slow); setBusy(false); }; el.addEventListener('pause', paused); wait();
    // iPhones and Safari play these links by themselves; Android and computers need hls.js.
    const apple = /iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent) && !/Chrome|Firefox|Edg/.test(navigator.userAgent);
    if (!isHls(x.url) || (apple && el.canPlayType('application/vnd.apple.mpegurl'))) plain();
    else loadHlsJs().then((Hls) => {
      if (gone) return; if (!Hls.isSupported()) { plain(); return; }
      const start = () => {
        player?.destroy(); player = new Hls({ enableWorker: true, lowLatencyMode: false, backBufferLength: 30, capLevelToPlayerSize: true, manifestLoadingMaxRetry: 1 });
        player.on(Hls.Events.MANIFEST_PARSED, go);
        player.on(Hls.Events.ERROR, (_e, d) => { if (!d.fatal || gone) return; if (d.type === Hls.ErrorTypes.MEDIA_ERROR && tries < 2) { tries += 1; player.recoverMediaError(); go(); } else again(start); });
        player.loadSource(x.url); player.attachMedia(el);
      };
      start();
    }).catch(() => { if (!gone) plain(); });
    return () => { gone = true; clearTimeout(timer); clearTimeout(slow); el.onerror = null; el.removeEventListener('playing', playing); el.removeEventListener('waiting', stuck); el.removeEventListener('pause', paused); player?.destroy(); el.removeAttribute('src'); el.load(); };
  }, [x.id, x.url]); // eslint-disable-line react-hooks/exhaustive-deps
  const full = () => { const el = v.current; if (!el) return; if (document.fullscreenElement) document.exitFullscreen?.(); else if (el.requestFullscreen) el.requestFullscreen(); else el.webkitEnterFullscreen?.(); };
  const pip = async () => { try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await v.current?.requestPictureInPicture?.(); } catch { /* not on this phone */ } };
  const cast = async () => { const el = v.current; try { if (el?.remote?.prompt) await el.remote.prompt(); else el?.webkitShowPlaybackTargetPicker?.(); } catch { /* no TV near, or closed */ } };
  return <><video ref={v} autoPlay muted={!sound} controls={sound} playsInline controlsList="nodownload" x-webkit-airplay="allow" poster={x.poster} />
    {busy && <span className="tvp-reconnecting" role="status">Connecting…</span>}
    <div className="tvp-media-actions"><button type="button" onClick={full} aria-label="Full screen"><Icon name="expand" size={18} /></button><button type="button" onClick={pip} aria-label="Small window over other apps"><Icon name="layers" size={18} /></button><button type="button" onClick={cast} aria-label="Show on a TV near you"><Icon name="tv" size={18} /></button></div></>;
}

/** The station's live on YouTube. YouTube tells us when there is no live or it may not be shown here. */
function YouTube({ x, sound, onOn, onOff }) {
  const f = useRef(null), calls = useRef({}); calls.current = { onOn, onOff };
  useEffect(() => {
    let heard = false, ended = false; const off = () => { if (!ended) { ended = true; calls.current.onOff?.(); } };
    const say = () => f.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'jamii', channel: 'widget' }), 'https://www.youtube.com');
    const hear = (e) => {
      if (e.origin !== 'https://www.youtube.com' || e.source !== f.current?.contentWindow) return; heard = true;
      let m; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      const st = m?.event === 'onStateChange' ? m.info : m?.info?.playerState;
      if (m?.event === 'onError' || m?.info?.errorCode) off(); else if (st === 1) calls.current.onOn?.(); else if (st === 0) off();
    };
    addEventListener('message', hear); const iv = setInterval(() => { if (heard) clearInterval(iv); else say(); }, 500), t = setTimeout(() => { if (!heard) off(); }, 20_000);
    return () => { removeEventListener('message', hear); clearInterval(iv); clearTimeout(t); };
  }, [x.yt, sound]);
  return <iframe ref={f} key={x.id + sound} src={ytLive(x.yt, sound)} title={`${x.name} live`} referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />;
}

/** The picture itself: the station's own link first, then YouTube. onDead: neither plays. */
export function Picture(p) {
  const c = useConsent(), x = p.t.item, others = !!(x.tv || x.yt || x.frame);
  return others && !c.video ? <Ask from={x.url || !x.yt ? x.name : 'YouTube'} small={p.small} /> : <Screen {...p} />;
}
function Screen({ t, onDead }) {
  const { item: x, sound } = t, ways = [x.url && 'url', x.yt && 'yt', x.frame && 'frame'].filter(Boolean), [n, setN] = useState(0), [dead, setDead] = useState(false);
  const off = () => { if (n + 1 < ways.length) setN(n + 1); else { if (x.tv) markOff(x.id, true); setDead(true); onDead?.(); } }, on = () => { if (x.tv) markOff(x.id, false); };
  if (dead) return <div className="tvp-off" role="status"><b>{x.tv ? `${x.name} is not on air here now` : 'This video does not play now'}</b><span><button type="button" onClick={() => { setN(0); setDead(false); }}>Try again</button>{x.yt && <a href={`https://www.youtube.com/channel/${x.yt}/live`} target="_blank" rel="noopener noreferrer">Open on YouTube</a>}</span></div>;
  if (ways[n] === 'url') return <Video key={x.id} x={x} sound={sound} onOn={on} onOff={off} />;
  if (ways[n] === 'yt') return <YouTube key={x.id} x={x} sound={sound} onOn={on} onOff={off} />;
  if (ways[n] === 'frame') return <iframe referrerPolicy="strict-origin-when-cross-origin" key={x.id + sound} src={`${x.frame}${x.frame.includes('?') ? '&' : '?'}autoplay=true&muted=${!sound}`} title={x.name} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />;
  return <div className="tvp-demo" style={x.cover ? { backgroundImage: `url("${x.cover}")` } : undefined}><span>Test broadcast</span></div>;
}

export default function FloatTv() {
  const t = useTv(), p = usePlayer(), nav = useNavigate(), { pathname } = useLocation(), box = useRef(null), inner = useRef(null), bar = useRef(null), base = useRef(0);
  const [small, setSmall] = useState(false), [away, setAway] = useState(false), home = pathname === '/', here = !!t && (pathname === t.item.to || home), swipe = pathname === '/live/swipe';
  // The radio and the TV never speak together.
  useEffect(() => { if (p.playing && tv?.sound) closeTv(); }, [p.playing]);
  // A silent picture is not worth your bundles on another page.
  useEffect(() => { if (tv && pathname !== tv.item.to && !tv.sound) closeTv(); }, [pathname]);
  useSlot(bar, !!t && (!here || away) && !swipe && !(home && !t.sound), true, () => { if (!here || home) nav(t.item.to); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  useEffect(() => {
    if (!t) return undefined; let id = 0, last = '';
    const step = () => {
      id = requestAnimationFrame(step); const el = box.current, wide = innerWidth >= 1000, page = slots.find((s) => !bar.current?.contains(s.el) && s.el !== bar.current); if (!el) return;
      if (page && (wide || page.flow)) { const gone = page.el.getBoundingClientRect().bottom < 110; setAway(gone); } else setAway(false);
      const s = slots[slots.length - 1]; if (!s) { if (last !== 'none') { el.style.visibility = 'hidden'; last = 'none'; } return; }
      const r = s.el.getBoundingClientRect(), float = (!wide && !s.flow) || s.el === bar.current, top = float ? r.top : r.top + scrollY, left = float ? r.left : r.left + scrollX, k = [float, top, left, r.width, r.height, s.small].join();
      if (k === last) return; last = k; setSmall(!!s.small);
      if (!s.small || !base.current) base.current = s.small ? Math.min(innerWidth, 480) : r.width;
      Object.assign(el.style, { visibility: r.width ? 'visible' : 'hidden', position: float ? 'fixed' : 'absolute', top: `${top}px`, left: `${left}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: getComputedStyle(s.el).borderRadius, zIndex: s.el === bar.current ? 13 : 5 });
      const w = base.current, scale = Math.max(r.width / w, r.height / (w * 9 / 16)); Object.assign(inner.current.style, { width: `${w}px`, height: `${(w * 9) / 16}px`, transform: `scale(${scale})` });
    };
    step(); return () => cancelAnimationFrame(id);
  }, [t]);
  if (!t || swipe) return null;
  const tap = () => slots[slots.length - 1]?.onTap?.();
  return <>
    {(!here || (away && !(home && !t.sound))) && <section className="tvm" aria-label={`${t.item.name}, small screen`}>
      <div className="tvm-pic" ref={bar} />
      <button type="button" className="tvm-t" onClick={tap}><b>{t.item.name}</b><small><i />Live, tap to open</small></button>
      <button type="button" className="tvm-x" onClick={closeTv} aria-label="Close TV"><Icon name="close" size={20} /></button>
    </section>}
    <div className={`tvp ${home || small ? 'plain' : ''}`} ref={box} style={{ visibility: 'hidden', '--b': t.item.color || '#F26A12' }}>
      <div className="tvp-in" ref={inner}><span className="tvp-name" aria-hidden>{t.item.short}</span>{t.go && <Picture key={t.item.id} t={t} small={small} onDead={() => died(t.item.id)} />}</div>
      {small ? <button type="button" className="tvp-tap" onClick={tap} aria-label="Make the screen big" />
        : !t.go ? <button type="button" className="stg-go" onClick={soundOn}><span><Icon name="play" size={26} /></span>Watch {t.item.short} live<small>TV uses a lot of data</small></button>
          : !t.sound && !t.dead && !t.item.demo && <button type="button" className="stg-sound" onClick={soundOn}><Icon name="volume" size={17} /> Tap for sound</button>}
    </div>
  </>;
}