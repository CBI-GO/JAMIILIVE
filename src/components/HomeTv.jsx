/**
 * The TV on top of Home: a real screen with a station already playing (those with their own live link first), without sound until you tap.
 * Tap another station and the screen changes here. The picture stops when you scroll past it, unless the sound is on: then it
 * goes on in the small screen above the footer. It uses the one TV of the app (FloatTv.jsx), so two never play together.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getPrefs } from '../prefs.js';
import { closeTv, hasTv, tvOrder, wasOff, playTv, soundOn, tvItem, tvNow, useSlot, useTv } from './FloatTv.jsx';
import Icon from './Icon.jsx';
import { IN_PREVIEW } from './StartPage.jsx';
import { useLive, usePlayer } from './Player.jsx';

const KEY = 'tt_home_tv', saved = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
/** Asked to save data (in Settings, by the phone, or on a very slow line): the picture waits for a tap. */
const waits = () => { const n = navigator.connection; return IN_PREVIEW || getPrefs().saver === 'on' || !!n?.saveData || /(^|-)2g$/.test(n?.effectiveType || ''); };
const plain = (c) => c.name.replace(/ (Kenya|English)$/, '');
export const freeTv = (h) => (h?.tv || []).filter((c) => hasTv(c) && c.short_name !== 'DEMO');

export default function HomeTv() {
  const { h, error } = useLive(), t = useTv(), radio = usePlayer(), nav = useNavigate(), screen = useRef(null), chips = useRef(null);
  const [id, setId] = useState(saved), [tick, setTick] = useState(0), skipped = useRef(new Set()), mine = useRef(false);
  // the order is made once per visit, so the row does not jump while you look at it
  const list = useMemo(() => tvOrder(freeTv(h)), [h, tick]);
  const c = list.find((x) => x.id === id && !(wasOff(x.id) && !mine.current)) || list[0], on = !!c && t?.item.id === c.id;
  useSlot(screen, on, false, undefined, true);
  // it starts by itself, silently, while the screen can be seen; a silent picture nobody sees stops, to save data
  useEffect(() => {
    if (!c || !screen.current) return undefined;
    const io = new IntersectionObserver(([e]) => {
      const now = tvNow();
      if (e.isIntersecting) { if (!now && !radio.playing) playTv(tvItem(c), false, !waits()); }
      else if (now && !now.sound) closeTv();
    }, { threshold: 0.35 });
    io.observe(screen.current); return () => io.disconnect();
  }, [c?.id, radio.playing]); // eslint-disable-line react-hooks/exhaustive-deps
  // the station it chose by itself is not on air: show the next one that may be; what you chose yourself stays, with a message
  useEffect(() => {
    if (!t?.dead || mine.current) return; skipped.current.add(t.item.id); const next = list.find((x) => !skipped.current.has(x.id));
    if (next) { setId(next.id); setTick((n) => n + 1); playTv(tvItem(next), !!t.sound, true); }
  }, [t?.item.id, t?.dead]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error || (h && !c)) return null;
  if (!c) return <section className="htv htv-skel" aria-hidden><div /></section>;
  const pick = (x) => { mine.current = true; setId(x.id); try { localStorage.setItem(KEY, x.id); } catch { /* private mode */ } playTv(tvItem(x), !!tvNow()?.sound, true); };
  const step = (n) => { const next = list[(list.indexOf(c) + n + list.length) % list.length]; pick(next); chips.current?.querySelector(`[data-id="${next.id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); };
  const full = () => { playTv(tvItem(c), true); nav(`/live/swipe?only=tv&at=${c.id}`); };   // whole screen: swipe up for the next TV station
  return (
    <section className="htv" aria-label="Live TV" style={{ '--b': c.brand_color || '#F26A12' }}>
      <div className="htv-set">
        <div className="htv-screen" ref={screen}>
          {!on && <button type="button" className="htv-play" onClick={() => playTv(tvItem(c), true)}><span><Icon name="play" size={28} /></span>Watch {plain(c)}</button>}
        </div>
        <div className="htv-bar">
          <span className="htv-now"><em><i />{on && t.dead ? 'OFF' : 'LIVE'}</em><span><b>{c.name}</b><small>{c.now?.title || c.about?.split('.')[0] || 'Live TV'}</small></span></span>
          <span className="htv-keys">
            <button type="button" onClick={() => step(-1)} aria-label="Station before"><Icon name="chevron" size={18} className="flip" /></button>
            <button type="button" className={on && t.sound ? 'on' : ''} onClick={() => (on && t.sound ? playTv(tvItem(c), false, true) : on ? soundOn() : playTv(tvItem(c), true))} aria-label={on && t.sound ? 'Sound off' : 'Sound on'} aria-pressed={!!(on && t.sound)}><Icon name={on && t.sound ? 'volume' : 'volumeOff'} size={18} /></button>
            <button type="button" onClick={full} aria-label={`${c.name} on the whole screen`}><Icon name="expand" size={18} /></button>
            <button type="button" onClick={() => step(1)} aria-label="Next station"><Icon name="chevron" size={18} /></button>
          </span>
        </div>
      </div>
      <div className="htv-chips" ref={chips} role="group" aria-label="Free TV stations">{list.map((x) => (
        <button key={x.id} type="button" data-id={x.id} className={x.id === c.id ? 'on' : ''} aria-pressed={x.id === c.id} onClick={() => pick(x)} style={{ '--b': x.brand_color || '#F26A12' }}>
          <span>{x.logo_url ? <img src={x.logo_url} alt="" /> : (x.short_name || x.name).slice(0, 5)}</span><small>{plain(x)}</small></button>))}</div>
      <Link to="/live" className="htv-all"><Icon name="tv" size={22} /><span>Open your favourite<b>TV, radio, podcasts and channels</b></span><Icon name="chevron" size={20} /></Link>
    </section>
  );
}
