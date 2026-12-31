/**
 * The sliding strip on top of Home and the landing page: live TV, streams, radio, items, events, videos, shops, ads.
 * The server ranks it by what the person follows and watches, plus what is trending. Slides that are always skipped go to the back.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Icon from './Icon.jsx';
import { playChannel, usePlayer } from './Player.jsx';
import { canEmbed, floatTv, ytLive } from './FloatTv.jsx';
import { Img } from '../pages/Market.jsx';

const ICON = { tv: 'tv', radio: 'radio', live: 'broadcast', item: 'bag', event: 'calendar', video: 'play', shop: 'store', ad: 'megaphone', invite: 'sparkle' };
const NAME = { tv: 'Live TV', radio: 'Radio', live: 'Live now', item: 'Jamii Market', event: 'Event', video: 'Video', shop: 'Shop', ad: 'Ad', invite: 'Jamii' };
const KEY = 'tt_strip';
const seen = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { return {}; } };
const note = (k, by) => { const s = seen(); s[k] = Math.max(-6, Math.min(9, (s[k] || 0) + by)); try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(s).slice(-120)))); } catch { /* private mode */ } };
const skipped = () => Object.entries(seen()).filter(([, n]) => n >= 4).map(([k]) => k).slice(-60).join(',');
export const useSpotlight = () => {
  const [d, setD] = useState({ items: [], stations: [], loading: true });
  const load = useCallback(() => { const s = skipped(); api(`/spotlight${s ? `?skip=${encodeURIComponent(s)}` : ''}`).then((r) => setD({ ...r, loading: false })).catch((e) => setD({ items: [], stations: [], loading: false, error: e.message })); }, []);
  useEffect(load, [load]);
  return { ...d, reload: load };
};

// ---------------- what Jamii can do: always in the strip, so it is never only TV ----------------
const FEATURES = [
  { key: 'f:market', scene: 'market', color: '#E2560B', tag: 'Jamii Market', title: 'Shop from verified sellers', sub: 'Your money is held until you receive the item.', to: '/market', cta: 'Start shopping' },
  { key: 'f:travel', scene: 'travel', color: '#0E7C86', tag: 'GetGo Travel', title: 'Bus, SGR, flights and cabs', sub: 'Choose your seat and pay from your phone.', to: '/getgo', cta: 'Book a trip' },
  { key: 'f:pay', scene: 'pay', color: '#15213B', tag: 'Pay', title: 'Pay with your QR', sub: 'The cashier scans, you approve.', to: '/qr', cta: 'Show my QR' },
  { key: 'f:events', scene: 'events', color: '#6D28D9', tag: 'Events', title: 'Find your next plan', sub: 'Concerts, matches and meetups. Your ticket stays on your phone.', to: '/events', cta: 'See events' },
  { key: 'f:shop', scene: 'shop', color: '#15803D', tag: 'For sellers', title: 'Open your own shop', sub: 'Add photos, set prices and get paid.', to: '/market/my', cta: 'Open a shop', seller: true },
  { key: 'f:bills', scene: 'bills', color: '#B4530A', tag: 'Bills', title: 'All your bills in one place', sub: 'Power, water, TV and school fees.', to: '/bills', cta: 'Pay a bill' },
  { key: 'f:parcel', scene: 'parcel', color: '#1D4ED8', tag: 'GetGo Parcel', title: 'Send a parcel today', sub: 'Follow the rider until it arrives.', to: '/getgo/parcel', cta: 'Send a parcel' },
];
const HELLO = { key: 'f:hello', scene: 'pay', color: '#15213B', title: 'One Jamii. Everything connected.', sub: 'Pay, shop, watch and travel.', to: '/login', cta: 'Get started', hello: true };
/** At most three TV slides and one radio. What people sell, show and stream goes between the features of Jamii. */
export function mixSlides(items, { guest, seller } = {}) {
  const tv = items.filter((s) => s.type === 'tv').slice(0, 3), radio = items.filter((s) => s.type === 'radio').slice(0, 1), real = items.filter((s) => !['tv', 'radio', 'invite'].includes(s.type)).slice(0, 6);
  const skip = seen(), feats = FEATURES.filter((f) => !(f.seller && seller) && !(guest && f.scene === 'pay')).sort((a, b) => ((skip[a.key] || 0) >= 4) - ((skip[b.key] || 0) >= 4)), out = guest ? [HELLO] : [];
  for (let i = 0; out.length < 10 && i < 8; i++) for (const list of [real, feats, i % 2 ? radio : tv]) { const s = list.shift(); if (s && out.length < 10) out.push(s); }
  return out;
}
const Scene = ({ s, pics }) => {
  if (s.mark || s.type === 'tv') return <div className="scene" aria-hidden="true"><span className="sc-set"><b>{s.mark || 'TV'}</b></span></div>;
  switch (s.scene || s.type) {
    case 'market': case 'item': return <div className="scene" aria-hidden="true">{[['bag', 'KES 1,200'], ['headphones', 'KES 850'], ['gift', 'KES 2,400']].map(([ic, p], i) => <span key={i} className="sc-p">{pics?.[i] ? <><Img src={pics[i].image} alt="" seed={pics[i].id} label={pics[i].title} /><b>KES {Number(pics[i].price).toLocaleString('en-KE')}</b></> : <><span><Icon name={ic} size={44} /></span><b>{p}</b></>}</span>)}</div>;
    case 'travel': return <div className="scene" aria-hidden="true"><i className="sc-road" /><i className="sc-pin a" /><i className="sc-pin b" /><span className="sc-bus"><Icon name="bus" size={34} /></span><b className="sc-town a">Nairobi</b><b className="sc-town b">Mombasa</b></div>;
    case 'parcel': return <div className="scene" aria-hidden="true"><i className="sc-road" /><i className="sc-pin a" /><i className="sc-pin b" /><span className="sc-bus"><Icon name="package" size={34} /></span><b className="sc-town a">You</b><b className="sc-town b">Your friend</b></div>;
    case 'events': case 'event': return <div className="scene" aria-hidden="true"><span className="sc-tick"><b>Your seat is ready</b><small>Show at the gate</small><Icon name="qr" size={36} /></span></div>;
    case 'shop': return <div className="scene" aria-hidden="true"><i className="sc-awn" /><span className="sc-shop"><Icon name="bag" size={34} /><Icon name="tag" size={34} /><Icon name="gift" size={34} /></span></div>;
    case 'bills': return <div className="scene" aria-hidden="true">{[['bolt', 'Power'], ['tv', 'TV'], ['doc', 'School fees']].map(([ic, l]) => <span key={l} className="sc-bill"><Icon name={ic} size={20} />{l}<i><Icon name="check" size={14} /></i></span>)}</div>;
    case 'pay': return <div className="scene" aria-hidden="true"><span className="sc-phone"><Icon name="qr" size={84} /><b>KES 250</b></span><span className="sc-ok"><Icon name="check" size={16} />Paid</span></div>;
    case 'radio': return <div className="scene" aria-hidden="true"><span className="sc-eq">{[40, 72, 55, 95, 64, 82, 48].map((h, i) => <i key={i} style={{ '--h': `${h}%` }} />)}</span></div>;
    default: return <div className="scene" aria-hidden="true"><span className="sc-set"><Icon name={ICON[s.type] || 'sparkle'} size={52} /></span></div>;
  }
};

function Slide({ s, on, first, play, setPlay, pics }) {
  const p = usePlayer(), radio = s.type === 'radio', onAir = radio && p.channel?.id === s.channel?.id && p.playing, playing = play === s.key, tv = s.type === 'tv' && canEmbed(s.channel), tag = s.tag || NAME[s.type], live = s.badge === 'LIVE', used = () => note(s.key, -6);
  return (
    <article className={`sp-slide t-${s.type || s.scene} ${on ? 'on' : ''} ${s.image ? 'photo' : ''} ${s.hello ? 'hi' : ''}`} style={{ '--b': s.color || '#15213B' }} aria-label={s.title}>
      {s.image ? <Img src={s.image} alt="" seed={s.key} label={s.title} loading={first ? 'eager' : 'lazy'} className="sp-img" /> : <Scene s={radio ? { ...s, mark: null } : s} pics={pics} />}
      {playing && tv && <iframe referrerPolicy="strict-origin-when-cross-origin" src={ytLive(s.channel.youtube_channel_id, true)} title={s.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />}
      {!playing && <>
        {!s.hello && <span className="sp-tags"><span className={`sp-tag ${live ? 'live' : ''}`}>{live ? (tv ? 'Live TV' : 'Live') : tag}</span>{s.badge && !live && s.badge !== tag && <span className="sp-tag alt">{s.badge}</span>}</span>}
        <div className="sp-text">
          <h2><Link to={s.to} onClick={used}>{s.title}</Link></h2>
          <p>{s.why || s.sub}</p>
          <span className="sp-act">
            {tv ? <button type="button" className="sp-btn" onClick={() => { used(); setPlay(s.key); api(`/live/channels/${s.channel.id}/play`, { method: 'POST' }).catch(() => { }); }}><Icon name="play" size={16} />{s.cta}</button>
              : radio ? <button type="button" className="sp-btn" onClick={() => { used(); playChannel(s.channel); }}><Icon name={onAir ? 'pause' : 'play'} size={16} />{onAir ? 'Pause' : s.cta}</button>
                : <Link className="sp-btn" to={s.to} onClick={used}>{s.cta}</Link>}
            {tv && <button type="button" className="sp-btn ghost" onClick={() => { used(); floatTv(s.channel); }}>Small window</button>}
          </span>
        </div>
      </>}
      {playing && <button type="button" className="sp-stop" onClick={() => setPlay(null)}><Icon name="close" size={16} /> Stop</button>}
    </article>
  );
}

export default function Spotlight({ items, loading, pics, guest, seller }) {
  const ref = useRef(null), [i, setI] = useState(0), [hold, setHold] = useState(false), [auto, setAuto] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches), [play, setPlay] = useState(null);
  const list = useMemo(() => mixSlides(items, { guest, seller }), [items, guest, seller]), n = list.length;
  const go = useCallback((k) => { const el = ref.current, c = el?.children[(k + n) % n]; if (c) el.scrollTo({ left: c.offsetLeft - el.children[0].offsetLeft, behavior: 'smooth' }); }, [n]);
  useEffect(() => { if (!auto || hold || play || n < 2) return undefined; const t = setTimeout(() => { if (!document.hidden) go(i + 1); }, 6000); return () => clearTimeout(t); }, [auto, hold, play, i, n, go]);
  useEffect(() => { const s = list[i]; if (!s) return undefined; const t = setTimeout(() => note(s.key, 1), 1200); return () => clearTimeout(t); }, [i, list]);
  useEffect(() => { setPlay(null); }, [i]);
  if (loading && !items.length) return <div className="sp sp-wait" aria-hidden="true"><i /><i /></div>;
  const where = (e) => { const el = e.currentTarget, step = el.children[1] ? el.children[1].offsetLeft - el.children[0].offsetLeft : 1, k = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 ? n - 1 : Math.round(el.scrollLeft / step); if (k !== i) setI(k); };
  return (
    <section className={`sp ${play ? 'playing' : ''}`} aria-roledescription="carousel" aria-label="Today on Jamii" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)} onFocus={() => setHold(true)} onBlur={() => setHold(false)} onTouchStart={() => setHold(true)} onTouchEnd={() => setTimeout(() => setHold(false), 4000)}>
      <div className="sp-track" ref={ref} onScroll={where}>{list.map((s, k) => <Slide key={s.key} s={s} on={k === i} first={k < 2} play={play} setPlay={setPlay} pics={pics} />)}</div>
      <div className="sp-ctl">
        <button type="button" className="sp-nav side" onClick={() => go(i - 1)} aria-label="Previous"><Icon name="back" size={18} /></button>
        <span className="sp-dots" aria-hidden="true">{list.map((s, k) => <i key={s.key} className={k === i ? 'on' : ''} />)}</span>
        <button type="button" className="sp-nav" onClick={() => setAuto(!auto)} aria-label={auto ? 'Stop sliding' : 'Start sliding'}><Icon name={auto ? 'pause' : 'play'} size={14} /></button>
        <button type="button" className="sp-nav side" onClick={() => go(i + 1)} aria-label="Next"><Icon name="chevron" size={18} /></button>
      </div>
    </section>
  );
}