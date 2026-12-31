/**
 * What a person who is not signed in sees: big slides of what is trending, then teasers of everything in Jamii that never end.
 * PLAN is the order; the blocks are in src/home/blocks.jsx. A tap that opens another page asks to join first (GuestGate in App.jsx).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';
import { InstallTop } from '../components/Install.jsx';
import { Page } from '../components/ui.jsx';
import { Endless, get, goods, photoPosts, place, playClip, postTo, stream, TOPIC } from '../home/blocks.jsx';
import { LangToggle } from '../i18n.jsx';
import { Img } from './Market.jsx';
import './guest.css';

const PLAN = [
  'four', 'story:breaking', 'big:trending', 'story:politics', 'small:companies', 'glow', 'posts:trending', 'wire:movies', 'listen', 'auctions', 'trip', 'join',
  'tv', 'wire:comedy', '!number', 'events', 'deals', 'wire:shorts', '!pay', 'story:sports', 'table', 'live', '!go', 'phones', 'wire:entertainment', 'pros', '@ad', 'story:business', 'tour', '!sell', 'shops', 'home', 'wire:drama', '!chat', 'health',
  'cars', 'big:companies', 'wire:world', '!safe', 'style', 'hall', 'story:news', 'farm', 'wire:talks', 'beauty', '!bills', 'land', 'posts:companies', 'homes', '!onea', 'wire:technology', 'more', 'clips', '!together', 'sport', 'wire:farming', 'classes', 'join', '@foot',
];

// ---------------- the big slides ----------------
const HELLO = { id: 'hello', hello: true, title: 'All of Kenya in one app', sub: 'Shop, book, watch, travel, chat and pay.', cta: 'Join free', to: '/login' };
function useSlides() {
  const [s, setS] = useState([HELLO]);
  useEffect(() => {
    let on = true;
    Promise.all([get('/cbi/wire?topic=top&n=6&short=0'), get('/market/home'), get('/book/home'), photoPosts('trending'), photoPosts('companies'), get('/live/home')]).then(([w, m, b, people, shops, l]) => {
      if (!on) return;
      const tv = (c) => c && { id: c.id, img: c.image, title: c.title, by: c.by, who: 'Media', tag: TOPIC[c.topic]?.[0], color: TOPIC[c.topic]?.[1], cta: 'Watch', clip: c }, post = (p) => p && { id: p.id, img: p.pic, title: p.body.length > 90 ? `${p.body.slice(0, 88).replace(/\s+\S*$/, '')}…` : p.body, by: p.by, who: p.who, ex: p.example, tag: p.who === 'Person' ? 'People are talking' : 'From a business', color: p.who === 'Person' ? '#1D5FBF' : '#17713F', cta: 'Open', to: postTo(p) };
      const clips = w?.items || [], auction = [...(m?.auctions || [])].filter((x) => x.auction?.status === 'live').sort((x, y) => (y.auction.top_bid ?? y.auction.start_price) - (x.auction.top_bid ?? x.auction.start_price))[0], person = people.find((p) => p.who === 'Person') || people[0], biz = shops.find((p) => p.id !== person?.id);
      const live = l?.live?.[0], rest = [tv(clips[0]), post(biz), tv(clips[1]), auction && { ...goods(auction), tag: 'Auction', cta: 'Place a bid', color: '#9A6200', who: 'Business' }, tv(clips[2]), post(person), b?.top?.[0] && { ...place(b.top[0]), tag: 'Bookings', cta: 'Book it', color: '#0B7285' }, live && { ...stream(live), tag: 'Live now', cta: 'Watch', color: '#B8276F' }].filter((x) => x?.img);
      const pics = rest.map((x) => ({ id: x.id, img: x.img })), wall = [...pics, ...(m?.trending || []).map((x) => ({ id: x.id, img: x.image }))].slice(0, 9);
      setS([{ ...HELLO, wall }, ...rest]);
    });
    return () => { on = false; };
  }, []);
  return s;
}
function Stage() {
  const slides = useSlides(), [i, setI] = useState(0), [stop, setStop] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches), track = useRef(null), touched = useRef(0), n = slides.length;
  const go = (k) => { const el = track.current; if (el) el.scrollTo({ left: el.clientWidth * k, behavior: 'smooth' }); };
  useEffect(() => { if (stop || n < 2) return undefined; const t = setInterval(() => { if (!document.hidden && Date.now() - touched.current > 6000 && track.current?.getBoundingClientRect().bottom > 120) go((i + 1) % n); }, 5000); return () => clearInterval(t); }, [i, n, stop]);
  const touch = () => { touched.current = Date.now(); };
  return <section className="gx-stage" aria-roledescription="carousel" aria-label="What is on Jamii">
    <div className="gx-track" ref={track} onPointerDown={touch} onWheel={touch} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>{slides.map((s, k) => <article key={s.id} className={`gx-slide ${s.hello ? 'hello' : ''} ${k === i ? 'on' : ''}`} style={{ '--b': s.color }} aria-hidden={k !== i} inert={k !== i}>
      {s.hello ? <div className="gx-wall" aria-hidden="true">{(s.wall || Array.from({ length: 9 }, (_, j) => ({ id: j }))).map((p, j) => <span key={`${p.id}-${j}`}>{p.img && <Img src={p.img} seed={p.id} loading="eager" />}</span>)}</div> : <Img src={s.img} seed={s.id} className="gx-bg" loading={k < 2 ? 'eager' : 'lazy'} />}
      <div className="gx-say">{s.tag && <i>{s.tag}</i>}<h2>{s.title}</h2><p>{[s.ex && 'Example', s.price && `${s.price}${s.unit ? ` ${s.unit}` : ''}`, s.by ? `${s.by} · ${s.who}` : s.sub].filter(Boolean).join(' · ')}</p><span>{s.clip ? <button type="button" className="btn gx-cta" onClick={() => playClip(s.clip)}><Icon name="play" size={17} />{s.cta}</button> : <Link to={s.to} className="btn gx-cta">{s.cta}</Link>}{s.hello && <a href="#look" className="gx-look" onClick={(e) => { e.preventDefault(); document.getElementById('look')?.scrollIntoView({ behavior: 'smooth' }); }}>Look around</a>}</span></div>
    </article>)}</div>
    {n > 1 && <div className="gx-dots">{slides.map((s, k) => <button key={s.id} type="button" className={k === i ? 'on' : ''} onClick={() => { touch(); go(k); }} aria-label={`Slide ${k + 1}`} />)}<button type="button" className="gx-stop" onClick={() => setStop(!stop)} aria-label={stop ? 'Play the slides' : 'Stop the slides'}><Icon name={stop ? 'play' : 'pause'} size={14} /></button></div>}
  </section>;
}

export default function Guest() {
  const [offers, setOffers] = useState(null), join = useMemo(() => `/login${window.location.search}`, []);
  useEffect(() => { get('/phone/offers').then(setOffers); document.documentElement.classList.add('guest-home'); return () => document.documentElement.classList.remove('guest-home'); }, []);
  return <Page title="Jamii" action={<span className="hm-acts"><InstallTop /><LangToggle /></span>}>
    <div className="gx"><Stage /><span id="look" className="gx-at" /><Endless plan={PLAN} offers={offers} /></div>
    <div className="gx-join"><Link to={join} className="btn btn-primary">Join free</Link></div>
  </Page>;
}
