/**
 * The first screen of Home, under the TV: the poster to open a business, the moving bar that opens all services,
 * the turning words above the numbers, what is trending, and three reels to start with.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useDemo } from '../components/DemoMode.jsx';
import { nice } from '../components/Feed.jsx';
import Icon from '../components/Icon.jsx';
import { clipUrl, get, Meta, playClip, tagOf, take } from './blocks.jsx';
import './top.css';

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');
/** 0, 1, 2 … and again, while it can be seen. */
function useTurn(n, ms) {
  const [i, setI] = useState(0);
  useEffect(() => { if (n < 2) return undefined; const t = setInterval(() => { if (!document.hidden) setI((x) => (x + 1) % n); }, ms); return () => clearInterval(t); }, [n, ms]);
  return i % Math.max(1, n);
}

// ---------------- the poster ----------------
const Shop = () => <svg className="ht-shop" viewBox="0 0 150 132" aria-hidden="true">
  <rect x="14" y="44" width="122" height="82" rx="6" fill="#FFF7EF" /><rect x="24" y="70" width="40" height="56" rx="4" fill="#15213B" /><circle cx="57" cy="99" r="2.6" fill="#F9B27A" />
  <rect x="74" y="70" width="52" height="36" rx="4" fill="#BFE3EA" /><path d="M80 100l12-14 9 9 7-6 12 11z" fill="#0B7285" opacity=".55" />
  <path d="M10 22h130l8 28H2z" fill="#F26A12" />{[0, 1, 2, 3].map((i) => <path key={i} d={`M${27 + i * 30} 22h15l${3.4 - i * 0.6} 28h-18z`} fill="#fff" />)}
  {[0, 1, 2, 3, 4, 5].map((i) => <path key={i} d={`M${2 + i * 24.35} 50h24.35a12.17 11 0 0 1-24.35 0z`} fill={i % 2 ? '#fff' : '#F26A12'} />)}
  <rect x="38" y="4" width="74" height="22" rx="5" fill="#0B1428" stroke="#F9B27A" strokeWidth="1.6" /><text x="75" y="19.5" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#fff" fontFamily="Poppins, sans-serif">OPEN</text>
</svg>;
/** Also for people who have a business: each business is an account of its own. */
export const StartPoster = () => <Link to="/accounts" className="ht-poster"><span className="ht-say"><b>Create a business.</b><b>Start selling.</b><em>Start now<Icon name="chevron" size={17} /></em></span><Shop /></Link>;

// ---------------- the bar: words walk from right to left, the button opens the rest ----------------
const WALK = [['calendar', 'See upcoming events', '/events'], ['store', 'Create a business', '/accounts'], ['briefcase', 'See jobs available', '/jobs'], ['bolt', 'Pay your bills', '/bills'], ['film', 'Watch films', '/netiplay'], ['package', 'Send a parcel', '/getgo/parcel'], ['gavel', 'Bid on auctions', '/market/auctions']];
export function MoreBar({ open, onOpen }) {
  const run = (again) => WALK.map(([ic, t, to]) => <Link key={to} to={to} tabIndex={again ? -1 : undefined}><Icon name={ic} size={18} />{t}</Link>);
  return <div className="ht-bar"><div className="ht-walk"><div><span>{run()}</span><span aria-hidden="true">{run(true)}</span></div></div>
    <button type="button" aria-expanded={open} onClick={onOpen}>{open ? 'Show less' : 'Show more'}<Icon name="chevron" size={17} className={open ? 'up' : ''} /></button></div>;
}

// ---------------- the turning words ----------------
/** While the owner's sample shops are on show, it says what is done with every business; without them, that all are verified. */
export function Trust() {
  const demo = useDemo(), all = ['Jamii is real.', 'Not a joke.', demo && !demo.demo ? 'We have confirmed! All businesses here are verified.' : 'We check every business before it can sell.', 'Because we are in serious business.'], i = useTurn(all.length, 3400);
  return <section className="ht-trust" aria-label={all.join(' ')}><span className="ht-seal" aria-hidden="true"><Icon name="shieldCheck" size={30} /></span><div className="ht-cube" aria-hidden="true">{all.map((t, k) => <b key={t} className={k === i ? 'on' : k === (i + all.length - 1) % all.length ? 'off' : ''}>{t}</b>)}</div></section>;
}

// ---------------- trending ----------------
const HEADS = ["What's trending", "What's hot", 'Kenya is watching'];
const SUBJECTS = [['top', 'Top'], ['news', 'News'], ['politics', 'Politics'], ['world', 'International'], ['sports', 'Sports'], ['entertainment', 'Celebrities'], ['business', 'Business'], ['comedy', 'Comedy']];
/** Top: number one of each area, so it is never four times the same story. */
async function load(topic) {
  if (topic !== 'top') return (await get(clipUrl(topic, 8, 0)))?.items || [];
  const l = (await get(clipUrl('top', 16, 0)))?.items || [], one = l.filter((c, i) => l.findIndex((x) => x.topic === c.topic) === i);
  return [...one, ...l.filter((c) => !one.includes(c))];
}
export function Trending() {
  const [topic, setTopic] = useState('top'), [l, setL] = useState(null), [i, setI] = useState(0), row = useRef(null), box = useRef(null), held = useRef(0), head = useTurn(HEADS.length, 4200), four = (l || []).slice(0, 4);
  useEffect(() => { let on = true; setL(null); setI(0); load(topic).then((r) => { if (on) { setL(r); take(r.slice(0, 4), 'trend'); row.current?.scrollTo(0, 0); } }).catch(() => on && setL([])); return () => { on = false; }; }, [topic]);
  const show = (k, smooth = true) => { const b = row.current; if (b) b.scrollTo({ left: k * b.clientWidth, behavior: smooth ? 'smooth' : 'auto' }); };
  // the next one comes by itself, while it is seen and nobody is touching it
  useEffect(() => {
    if (four.length < 2 || still()) return undefined; let seen = false; const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }, { threshold: 0.4 }); io.observe(box.current);
    const t = setInterval(() => { const b = row.current; if (b && seen && !document.hidden && Date.now() - held.current > 9000) show((Math.round(b.scrollLeft / b.clientWidth) + 1) % four.length); }, 5500);
    return () => { clearInterval(t); io.disconnect(); };
  }, [l]); // eslint-disable-line react-hooks/exhaustive-deps
  if (topic === 'top' && l && !l.length) return null;
  const hold = () => { held.current = Date.now(); };
  return <section className="ht-trend" ref={box} aria-label="What is trending">
    <div className="ht-turn"><Icon name="fire" size={24} /><h2 aria-label="What is trending">{HEADS.map((t, k) => <b key={t} aria-hidden="true" className={k === head ? 'on' : k === (head + HEADS.length - 1) % HEADS.length ? 'off' : ''}>{t}</b>)}</h2><Link to="/news">See all</Link></div>
    <div className="ht-subj" role="group" aria-label="Subject">{SUBJECTS.map(([k, t]) => <button key={k} type="button" aria-pressed={topic === k} className={topic === k ? 'on' : ''} onClick={() => setTopic(k)}>{t}</button>)}</div>
    {l && !l.length ? <p className="ht-none">Nothing new here right now.</p> : <>
      <div className="ht-main" ref={row} onPointerDown={hold} onTouchMove={hold} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>{l ? four.map((c, k) => { const [t, color] = tagOf(c); return <button key={c.id} type="button" onClick={() => playClip(c, l)} aria-label={`Play: ${c.title}`}><img src={c.image} alt="" loading={k ? 'lazy' : undefined} /><i style={{ background: color }}>{t}</i><em><Icon name="play" size={28} /></em><span><strong>{k + 1}</strong><span><b>{c.title}</b><Meta c={c} /></span></span></button>; }) : <i className="ht-wait" />}</div>
      <div className="ht-small">{l ? four.map((c, k) => <button key={c.id} type="button" className={k === i ? 'on' : ''} onClick={() => playClip(c, l)}><span><img src={c.image} alt="" loading="lazy" /><em><Icon name="play" size={14} /></em></span><b>{c.title}</b></button>) : [1, 2, 3, 4].map((k) => <i key={k} className="ht-wait" />)}</div></>}
  </section>;
}

// ---------------- three reels to start with ----------------
export function HomeReels() {
  const nav = useNavigate(), [l, setL] = useState(null);
  useEffect(() => { let on = true; api('/social/reels?page=0&s=1').then((r) => on && setL(r.items.filter((x) => x.kind !== 'ad').sort((a, b) => b.views + b.likes * 5 - a.views - a.likes * 5))).catch(() => on && setL([])); return () => { on = false; }; }, []);
  if (l && l.length < 3) return null;
  return <section className="ht-reels" aria-label="Trending reels"><div className="ht-h"><h2><Icon name="play" size={20} />Trending reels</h2><Link to="/onea/reels">Swipe all</Link></div>
    <div>{l ? l.slice(0, 3).map((x) => <button key={x.key} type="button" onClick={() => nav(`/onea/reels?at=${x.key}`, { state: { first: x } })} aria-label={`Play: ${x.title || nice(x.name)}`}>{x.cover ? <img src={x.cover} alt="" loading="lazy" /> : <video src={`${x.src}#t=0.5`} muted playsInline preload="metadata" tabIndex={-1} />}<em><Icon name="play" size={20} /></em><span><b>{x.title || nice(x.name)}</b><small>{[x.example && 'Example', nice(x.name)].filter(Boolean).join(' · ')}</small></span></button>) : [1, 2, 3].map((k) => <i key={k} className="ht-wait" />)}</div></section>;
}
