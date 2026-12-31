/**
 * The one TV of the app. It lives outside the pages, so the picture goes on while you scroll, switch or open another page:
 * big on the station's page, small at the top when you scroll, and small above the footer on every other page.
 * The picture is laid over an empty place ("slot") that the page or the small bar keeps free for it.
 */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { saveData } from '../prefs.js';
import Icon from './Icon.jsx';
import { stopPlayer, usePlayer } from './Player.jsx';

/** The station's own YouTube live, inside Jamii. */
const origin = () => (typeof window !== 'undefined' ? `&origin=${encodeURIComponent(window.location.origin)}` : '');
export const ytLive = (id, sound) => `https://www.youtube.com/embed/live_stream?channel=${id}&autoplay=1&mute=${sound ? 0 : 1}&playsinline=1&rel=0${origin()}`;
export const canEmbed = (c) => c?.kind === 'tv' && !!c.youtube_channel_id && !c.members_only;
/** TV that plays inside Jamii: from YouTube, or from the station's own video link. */
export const hasTv = (c) => c?.kind === 'tv' && (canEmbed(c) || !!c.stream_url);

/** One shape for a station and for a person who is live. */
export const tvItem = (c) => ({ id: c.id, to: `/live/c/${c.id}`, name: c.name, short: c.short_name || c.name, color: c.brand_color, ...(c.stream_url ? { url: c.stream_url } : { yt: c.youtube_channel_id }) });
export const streamItem = (s) => ({ id: s.id, to: `/live/s/${s.id}`, name: s.title, short: s.channel_name || s.host_name, color: '#D3192B', cover: s.cover_url, ...(!s.playback_url || /demo\.jamii\.app/.test(s.playback_url) ? { demo: true } : /\/iframe$|cloudflarestream\.com/.test(s.playback_url) ? { frame: s.playback_url } : { url: s.playback_url }) });

let tv = null; const subs = new Set(), slots = [];
let hlsLoader;
export function loadHlsJs() {
  if (window.Hls) return Promise.resolve(window.Hls);
  if (hlsLoader) return hlsLoader;
  hlsLoader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.6.15/dist/hls.min.js';
    script.async = true; script.onload = () => window.Hls ? resolve(window.Hls) : reject(new Error('HLS.js did not initialise'));
    script.onerror = () => reject(new Error('HLS.js could not be loaded')); document.head.appendChild(script);
  });
  return hlsLoader;
}
const set = (x) => { tv = x; subs.forEach((f) => f(x)); };
/** go: start the picture now (true), or wait for a tap (false). Left out: it follows the data saver. */
export const playTv = (item, sound = false, go) => { if (sound) stopPlayer(); if (go === undefined && tv?.item.id === item.id && (tv.sound || !sound) && tv.go) return; set({ item, sound, go: go ?? (sound || !saveData()) }); };
export const soundOn = () => { if (tv) { stopPlayer(); set({ ...tv, sound: true, go: true }); } };
export const closeTv = () => set(null);
export const floatTv = (c) => playTv(tvItem(c), true);
export const tvNow = () => tv;
export function useTv() { const [c, setC] = useState(tv); useEffect(() => { setC(tv); subs.add(setC); return () => { subs.delete(setC); }; }, []); return c; }
/** The page keeps this place free for the picture. small: the picture only opens the page again, it has no buttons. flow: it scrolls with the page (Home). */
export function useSlot(ref, on, small, onTap, flow) {
  useEffect(() => { if (!on || !ref.current) return undefined; const s = { el: ref.current, small, onTap, flow }; slots.push(s); return () => { slots.splice(slots.indexOf(s), 1); }; }, [on, small, ref]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The picture itself. */
export function Picture({ t }) {
  const { item: x, sound } = t, v = useRef(null), retries = useRef(0), hls = useRef(null);
  const [retrying, setRetrying] = useState(false);
  useEffect(() => { retries.current = 0; setRetrying(false); if (v.current) { v.current.muted = !sound; v.current.play?.().catch(() => { if (v.current) { v.current.muted = true; v.current.play().catch(() => { }); } }); } }, [sound, x.id]);
  useEffect(() => {
    const el = v.current; if (!el || !x.url || !/\.m3u8(?:$|[?#])/i.test(x.url)) return undefined;
    let cancelled = false;
    const attach = async () => {
      try { const Hls = await loadHlsJs(); if (cancelled || !v.current) return;
        if (el.canPlayType('application/vnd.apple.mpegurl')) { el.src = x.url; el.play?.().catch(() => {}); return; }
        if (Hls.isSupported()) { const player = new Hls({ enableWorker: true, lowLatencyMode: true, backBufferLength: 30, manifestLoadingMaxRetry: 4, levelLoadingMaxRetry: 4 }); hls.current = player; player.loadSource(x.url); player.attachMedia(el); player.on(Hls.Events.MANIFEST_PARSED, () => el.play?.().catch(() => {})); player.on(Hls.Events.ERROR, (_event, data) => { if (data.fatal) { if (data.type === Hls.ErrorTypes.NETWORK_ERROR) player.startLoad(); else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) player.recoverMediaError(); else player.destroy(); } }); }
        else { el.src = x.url; el.play?.().catch(() => {}); }
      } catch { if (!cancelled && v.current) { el.src = x.url; el.play?.().catch(() => {}); } }
    }; attach(); return () => { cancelled = true; hls.current?.destroy(); hls.current = null; };
  }, [x.id, x.url]);
  const reconnect = () => {
    const el = v.current; if (!el || retries.current >= 5) return;
    retries.current += 1; setRetrying(true);
    window.setTimeout(() => { if (!v.current) return; const current = v.current; current.load(); current.play?.().then(() => setRetrying(false)).catch(() => { if (retries.current < 5) reconnect(); else setRetrying(false); }); }, Math.min(1500 * (2 ** (retries.current - 1)), 12000));
  };
  const fullscreen = () => { const el = v.current; if (!el) return; if (document.fullscreenElement) document.exitFullscreen?.(); else el.requestFullscreen?.(); };
  const pip = async () => { const el = v.current; if (!el) return; try { if (document.pictureInPictureElement) await document.exitPictureInPicture?.(); else await el.requestPictureInPicture?.(); } catch { /* Browser or platform does not support PiP. */ } };
  const cast = async () => { const el = v.current; try { if (el?.remote?.prompt) await el.remote.prompt(); else if (el?.webkitShowPlaybackTargetPicker) el.webkitShowPlaybackTargetPicker(); } catch { /* Casting is unavailable or cancelled. */ } };
  if (x.yt) return <iframe key={x.id + sound} src={ytLive(x.yt, sound)} title={`${x.name} live`} referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />;
  if (x.frame) return <iframe referrerPolicy="strict-origin-when-cross-origin" key={x.id + sound} src={`${x.frame}${x.frame.includes('?') ? '&' : '?'}autoplay=true&muted=${!sound}`} title={x.name} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen />;
  if (x.url) return <><video ref={v} key={x.id} src={/\.m3u8(?:$|[?#])/i.test(x.url) ? undefined : x.url} autoPlay muted={!sound} controls playsInline controlsList="nodownload" disablePictureInPicture={false} onError={reconnect} x-webkit-airplay="allow" />{retrying && <span className="tvp-reconnecting" role="status">Reconnecting…</span>}<div className="tvp-media-actions"><button type="button" onClick={fullscreen} aria-label="Full screen">Full screen</button><button type="button" onClick={pip} aria-label="Picture in picture">PiP</button><button type="button" onClick={cast} aria-label="Cast or AirPlay">Cast / AirPlay</button></div></> ;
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
      Object.assign(el.style, { visibility: r.width ? 'visible' : 'hidden', position: float ? 'fixed' : 'absolute', top: `${top}px`, left: `${left}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: getComputedStyle(s.el).borderRadius, zIndex: s.el === bar.current ? 13 : 4 });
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
    <div className="tvp" ref={box} style={{ visibility: 'hidden', '--b': t.item.color || '#F26A12' }}>
      <div className="tvp-in" ref={inner}><span className="tvp-name" aria-hidden>{t.item.short}</span>{t.go && <Picture t={t} />}</div>
      {small ? <button type="button" className="tvp-tap" onClick={tap} aria-label="Make the screen big" />
        : !t.go ? <button type="button" className="stg-go" onClick={soundOn}><span><Icon name="play" size={26} /></span>Watch {t.item.short} live<small>TV uses a lot of data</small></button>
          : !t.sound && !t.item.demo && <button type="button" className="stg-sound" onClick={soundOn}><Icon name="volume" size={17} /> Tap for sound</button>}
    </div>
  </>;
}