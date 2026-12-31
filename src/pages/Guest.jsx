/**
 * What a person who is not signed in sees: big slides, live TV, then teasers of everything in Jamii that never end.
 * PLAN is the order of the teasers; when it is finished it starts again with the next goods, places, videos and events.
 * Each teaser loads by itself when it comes near. One with nothing to show leaves no hole.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, kes } from '../api.js';
import { LangToggle } from '../i18n.jsx';
import AdSlot from '../components/AdSlot.jsx';
import { nice, Unit } from '../components/Feed.jsx';
import HomeTv from '../components/HomeTv.jsx';
import Icon from '../components/Icon.jsx';
import { InstallTop } from '../components/Install.jsx';
import { loginTo } from '../components/SignIn.jsx';
import { Page } from '../components/ui.jsx';
import { Img } from './Market.jsx';
import { Countdown } from './Tickets.jsx';
import './guest.css';

const memo = new Map();
/** The same list is asked for once in a visit; a failed one is asked again next time. */
const get = (url) => { if (!memo.has(url)) memo.set(url, api(url).catch(() => { memo.delete(url); return null; })); return memo.get(url); };
const cut = (list, n, page) => { const l = list || [], pages = Math.max(1, Math.floor(l.length / n)); return l.slice((page % pages) * n, (page % pages) * n + n); };
const isExample = (x) => !!(x.example || x.is_example || /^Example/.test(x.description || ''));

// ---------------- everything becomes the same small card ----------------
const goods = (x) => ({ id: x.id, to: `/market/item/${x.id}`, img: x.image, title: x.title, sub: nice(x.shop_name), price: kes(x.auction ? x.auction.top_bid ?? x.auction.start_price : x.price), was: x.was_price ? kes(x.was_price) : null, badge: x.off_pct >= 5 ? `-${x.off_pct}%` : null, ends: x.auction?.status === 'live' ? x.auction.ends_at : null, ex: isExample(x) });
const place = (c) => ({ id: c.key, to: c.to, img: c.images?.[0], title: c.title, sub: [c.area, c.county].filter(Boolean)[0] || c.by, price: c.from ? kes(c.from) : c.from === 0 ? 'Free' : null, unit: c.from ? c.unit : null, stars: c.stars, badge: c.offer, ex: c.example });
const event = (e) => ({ id: e.id, to: `/events/${e.id}`, img: e.cover_url, title: e.title, sub: e.venue, day: new Date(e.starts_at), price: e.price > 0 ? kes(e.price) : 'Free', note: e.going > 0 ? `${e.going} going` : null, ex: isExample(e) });
const clip = (v) => ({ id: v.id, to: `/live/v/${v.id}`, img: v.cover_url, title: v.title, sub: nice(v.host_name), play: true, ex: isExample(v) });
const stream = (s) => ({ id: s.id, to: `/live/s/${s.id}`, img: s.cover_url, title: s.title, sub: nice(s.host_name), live: true, note: s.viewers > 0 ? `${s.viewers.toLocaleString('en-KE')} watching` : null, ex: isExample(s) });
const person = (p) => ({ id: p.id, to: `/pros/${p.id}`, img: p.photo, title: nice(p.name), sub: [p.title, p.county].filter(Boolean).join(' · '), price: p.from ? `From ${kes(p.from)}` : null, stars: p.stars, ex: p.example });
const shop = (s) => ({ id: s.id, to: `/market/shop/${s.id}`, img: s.logo_url || s.cover_url, title: nice(s.name), sub: s.area, ex: /\(demo\)/.test(s.name) });

function Card({ x, look }) {
  if (look === 'dates') return <Link to={x.to} className="gx-date"><span className="gx-day"><b>{x.day.toLocaleDateString('en-KE', { day: 'numeric', timeZone: 'Africa/Nairobi' })}</b><small>{x.day.toLocaleDateString('en-KE', { month: 'short', timeZone: 'Africa/Nairobi' })}</small></span><span className="grow"><b>{x.title}</b><small>{x.sub}</small><small>{[x.ex && 'Example', x.price, x.note].filter(Boolean).join(' · ')}</small></span><Img src={x.img} seed={x.id} /></Link>;
  if (look === 'round') return <Link to={x.to} className="gx-round"><Img src={x.img} seed={x.id} /><b>{x.title}</b><small>{x.ex ? 'Example' : x.sub}</small></Link>;
  return <Link to={x.to} className="gx-card"><span className="gx-pic"><Img src={x.img} seed={x.id} />{x.badge && <i className="gx-badge">{x.badge}</i>}{x.live && <i className="gx-badge live">Live</i>}{x.play && <em><Icon name="play" size={20} /></em>}{x.ends && <i className="gx-end"><Icon name="clock" size={13} /> <Countdown to={x.ends} compact done="ending" /></i>}</span>
    <span className="gx-text">{x.price && <b className="gx-price">{x.price}{x.unit && <small> {x.unit}</small>}{x.was && <s>{x.was}</s>}</b>}<b className="gx-title">{x.title}</b><small>{[x.ex && 'Example', x.sub, x.note].filter(Boolean).join(' · ')}{x.stars ? <> · <Icon name="star" size={11} /> {x.stars}</> : null}</small></span></Link>;
}

// ---------------- the teasers ----------------
const market = (title, look, n, category) => ({ title, all: category ? `/market/browse?category=${category}` : '/market/browse', look, load: async (p) => { const r = await get(`/market/items?sort=popular&${category ? `category=${category}&` : ''}offset=0`), all = [...(r?.items || [])]; if (!category && r?.total > 30) { const o = Math.floor((p * n) / 30) * 30 % (Math.floor(r.total / 30) * 30 || 30); if (o) return cut((await get(`/market/items?sort=popular&offset=${o}`))?.items, n, p).map(goods); } return cut(all, n, p).map(goods); } });
const book = (title, cat, look, n) => ({ title, all: `/bookings/c/${cat}`, look, load: async (p) => cut((await get(`/book/list?cat=${cat}&from=0`))?.items, n, p).map(place) });
const T = {
  deals: { title: 'Hot deals today', hot: true, all: '/market', look: 'mosaic', load: async (p) => { const d = (await get('/market/home'))?.deals; return cut(d, 5, p).map(goods); } },
  goods: market('People are buying', 'rail', 8), more: market('Picked for you', 'grid', 6), phones: market('Phones', 'rail', 8, 'phones'), home: market('For your home', 'grid', 6, 'home'), style: market('Fashion', 'rail', 8, 'fashion'), farm: market('Fresh from the farm', 'rail', 8, 'farm'), cars: market('Cars and bikes', 'wide', 6, 'vehicles'), land: market('Land and plots', 'wide', 6, 'land'),
  auctions: { title: 'Auctions ending soon', hot: true, all: '/market/auctions', look: 'rail', load: async (p) => cut([...((await get('/market/auctions'))?.items || [])].filter((x) => x.auction?.status === 'live').sort((a, b) => new Date(a.auction.ends_at) - new Date(b.auction.ends_at)), 8, p).map(goods) },
  shops: { title: 'Shops to follow', all: '/market', look: 'round', load: async (p) => cut((await get('/market/home'))?.shops, 12, p).map(shop) },
  stay: book('Sleep somewhere new', 'stay', 'wide', 6), table: book('Eat out tonight', 'table', 'rail', 8), tour: book('See Kenya', 'tour', 'wide', 6), beauty: book('Look good', 'beauty', 'rail', 8), health: book('See a doctor', 'health', 'rail', 8), hall: book('Places for your party', 'hall', 'wide', 6), homes: book('Homes to view', 'home', 'grid', 6), sport: book('Play and train', 'sport', 'rail', 8), classes: book('Learn something', 'class', 'rail', 8),
  events: { title: 'Going out', all: '/events', look: 'dates', load: async (p) => cut((await get('/social/events'))?.items, 4, p).map(event) },
  live: { title: 'Live right now', hot: true, all: '/live', look: 'tall', load: async (p) => cut((await get('/live/home'))?.live, 6, p).map(stream) },
  clips: { title: 'Watch', all: '/onea/reels', look: 'tall', load: async (p) => cut((await get('/live/home'))?.videos, 8, p).map(clip) },
  pros: { title: 'Find a professional', all: '/pros', look: 'round', load: async (p) => cut((await get('/pros'))?.items, 10, p).map(person) },
};
const BANNERS = {
  number: ['#0B6B4F', 'call', 'Your own free number', null, 'Get my number', '/chat/number'],
  pay: ['#15213B', 'qr', 'Pay with your phone', 'The cashier scans your QR. You approve. Done.', 'Open my wallet', '/wallet'],
  chat: ['#6B3FC4', 'message', 'Chat and call free', 'Messages, video calls, groups and voicemail in Ji Chat.', 'Open Ji Chat', '/chat'],
  go: ['#0B7285', 'bus', 'Where to?', 'Buses, SGR, flights, cabs and boda. Choose your seat here.', 'Plan a trip', '/getgo'],
  sell: ['#C2410C', 'store', 'Sell to all of Kenya', 'Open your shop with photos and prices. Get paid to your Jamii Wallet.', 'Start a business', '/business/apply'],
  safe: ['#17713F', 'shieldCheck', 'Pay only when it arrives', 'Your money is held safely until you say the item is with you.', 'Shop safely', '/market'],
  bills: ['#9A6200', 'bolt', 'All your bills, one place', 'Power, water, TV and school fees, with a reminder before they are due.', 'Pay a bill', '/bills'],
  parcel: ['#1D5FBF', 'package', 'Send a parcel today', 'A rider picks it up. You follow it on the map.', 'Send a parcel', '/getgo/parcel'],
  netiplay: ['#A61B1B', 'film', 'Movie night', 'Films and shows to watch now or download for later.', 'Open Netiplay', '/netiplay'],
  onea: ['#1D5FBF', 'users', 'Meet your people', 'Friends, groups, schools and pages in Onea.', 'Look around', '/onea'],
  together: ['#B8276F', 'collect', 'Collect money together', 'A wedding, a harambee, a chama. Everybody sees who gave.', 'Start collecting', '/collect'],
  family: ['#C2410C', 'family', 'Family pays, you approve', 'Give family a card and say yes to each payment.', 'Set it up', '/family'],
};
const PRIVATE = new Set(['/wallet', '/chat/number', '/chat', '/bills', '/collect', '/family', '/business/apply']);
const PLAN = ['deals', '!number', 'stay', 'live', 'auctions', '!pay', 'events', 'goods', '!go', 'clips', 'table', '@post', 'phones', '!safe', 'pros', 'tour', '!sell', 'shops', 'home', '@ad', '!chat', 'health', 'cars', '!netiplay', 'style', 'hall', 'events', '!parcel', 'farm', 'beauty', '@post', '!bills', 'land', 'homes', '!onea', 'more', 'clips', '!together', 'sport', 'classes', '!family', 'goods', '@foot'];

function Teaser({ k, page }) {
  const t = T[k], [items, setItems] = useState(null);
  useEffect(() => { let on = true; t.load(page).then((r) => { if (on) setItems(r); }).catch(() => { if (on) setItems([]); }); return () => { on = false; }; }, [t, page]);
  if (items && !items.length) return null;
  return <section className="gx-sec"><div className="gx-h"><h2>{t.hot && <Icon name="fire" size={21} />}{t.title}</h2><Link to={t.all}>See all</Link></div>
    <div className={`gx-l ${t.look}`}>{items ? items.map((x) => <Card key={x.id} x={x} look={t.look} />) : [1, 2, 3, 4].map((i) => <i key={i} className="gx-wait" />)}</div></section>;
}
function Banner({ k, offers }) {
  const [color, icon, title, sub, cta, to] = BANNERS[k], line = k === 'number' ? `Choose a number that looks like yours, from ${offers?.series || '0910'}. Calls in Ji Chat are free.` : sub;
  return <Link to={PRIVATE.has(to) ? loginTo(to) : to} className={`gx-ban b-${k}`} style={{ '--b': color }}><span className="grow"><b>{title}</b><small>{line}</small><em>{cta}</em></span>
    {k === 'number' ? <span className="gx-sim" aria-hidden="true"><small>Ji Chat</small><b>{offers?.series || '0910'}</b><b>••• •••</b></span> : <span className="gx-ico" aria-hidden="true"><Icon name={icon} size={54} /></span>}</Link>;
}
function Posts({ page }) {
  const [u, setU] = useState([]);
  useEffect(() => { let on = true; get('/feed/home?tab=companies&page=0&s=7').then((r) => { if (on) setU(cut((r?.items || []).filter((x) => x.type === 'post'), 2, page)); }); return () => { on = false; }; }, [page]);
  return u.length ? <section className="gx-sec"><div className="gx-h"><h2>On Onea</h2><Link to="/onea">See all</Link></div><div className="gx-posts">{u.map((x) => <Unit key={x.key} u={x} />)}</div></section> : null;
}
const Foot = () => <footer className="gx-foot"><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/security">Security</Link><Link to="/status">Status</Link></footer>;

/** Teasers without an end: three more each time the bottom comes near. */
function Endless({ offers }) {
  const [n, setN] = useState(4), end = useRef(null);
  useEffect(() => { const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setN((x) => x + 3); }, { rootMargin: '900px' }); io.observe(end.current); return () => io.disconnect(); }, [n]);
  return <>{Array.from({ length: n }, (_, i) => {
    const k = PLAN[i % PLAN.length], round = Math.floor(i / PLAN.length), before = PLAN.slice(0, i % PLAN.length).filter((x) => x === k).length, times = PLAN.filter((x) => x === k).length, page = round * times + before;
    return k[0] === '!' ? <Banner key={i} k={k.slice(1)} offers={offers} /> : k === '@post' ? <Posts key={i} page={page} /> : k === '@ad' ? <AdSlot key={i} place="home" /> : k === '@foot' ? <Foot key={i} /> : <Teaser key={i} k={k} page={page} />;
  })}<div ref={end} className="gx-more" aria-hidden="true"><span className="spinner" /></div></>;
}

// ---------------- the big slides ----------------
const HELLO = { id: 'hello', hello: true, title: 'All of Kenya in one app', sub: 'Shop, book, watch, travel, chat and pay.', cta: 'Join free', to: '/login' };
function useSlides() {
  const [s, setS] = useState([HELLO]);
  useEffect(() => {
    let on = true;
    Promise.all([get('/market/home'), get('/book/home'), get('/social/events'), get('/live/home')]).then(([m, b, e, l]) => {
      if (!on) return;
      const add = (x, tag, cta, color) => (x?.img ? [{ ...x, tag, cta, color }] : []), deal = [...(m?.deals || [])].sort((a, c) => (c.off_pct || 0) - (a.off_pct || 0))[0], auction = (m?.auctions || []).find((x) => x.auction?.status === 'live'), next = [...(e?.items || [])].filter((x) => x.cover_url).sort((a, c) => c.going - a.going)[0];
      const rest = [
        ...add(deal && goods(deal), deal?.off_pct >= 5 ? `${deal.off_pct}% off` : 'Hot deal', 'See it', '#C2410C'), ...add(b?.top?.[0] && place(b.top[0]), 'Bookings', 'Book it', '#0B7285'), ...add(l?.live?.[0] && stream(l.live[0]), 'Live now', 'Watch', '#B8276F'),
        ...add(next && event(next), 'Going out', 'Get a ticket', '#6B3FC4'), ...add(auction && goods(auction), 'Auction', 'Place a bid', '#9A6200'), ...add(b?.top?.[1] && place(b.top[1]), 'Bookings', 'Book it', '#17713F'),
      ];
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
      <div className="gx-say">{s.tag && <i>{s.tag}</i>}<h2>{s.title}</h2><p>{[s.ex && 'Example', s.price && `${s.price}${s.unit ? ` ${s.unit}` : ''}`, s.sub].filter(Boolean).join(' · ')}</p><span><Link to={s.to} className="btn gx-cta">{s.cta}</Link>{s.hello && <a href="#look" className="gx-look" onClick={(e) => { e.preventDefault(); document.getElementById('look')?.scrollIntoView({ behavior: 'smooth' }); }}>Look around</a>}</span></div>
    </article>)}</div>
    {n > 1 && <div className="gx-dots">{slides.map((s, k) => <button key={s.id} type="button" className={k === i ? 'on' : ''} onClick={() => { touch(); go(k); }} aria-label={`Slide ${k + 1}`} />)}<button type="button" className="gx-stop" onClick={() => setStop(!stop)} aria-label={stop ? 'Play the slides' : 'Stop the slides'}><Icon name={stop ? 'play' : 'pause'} size={14} /></button></div>}
  </section>;
}

const JUMP = [['/market', 'bag', '#C2410C', 'Market'], ['/bookings', 'calendar', '#0B7285', 'Bookings'], ['/live', 'live', '#B8276F', 'Live TV'], ['/events', 'ticket', '#6B3FC4', 'Events'], ['/getgo', 'bus', '#17713F', 'Travel'], ['/onea', 'users', '#1D5FBF', 'Onea'], ['/netiplay', 'film', '#A61B1B', 'Movies'], ['/pros', 'briefcase', '#475569', 'Experts'], ['/market/auctions', 'gavel', '#9A6200', 'Auctions'], ['/search', 'apps', '#15213B', 'Everything']];
export default function Guest() {
  const [offers, setOffers] = useState(null), join = useMemo(() => `/login${window.location.search}`, []);
  useEffect(() => { get('/phone/offers').then(setOffers); document.documentElement.classList.add('guest-home'); return () => document.documentElement.classList.remove('guest-home'); }, []);
  return <Page title="Jamii" action={<span className="hm-acts"><InstallTop /><LangToggle /></span>}>
    <div className="gx">
      <Stage />
      <nav className="gx-jump" aria-label="Services" id="look">{JUMP.map(([to, ic, c, l]) => <Link key={to} to={to} style={{ '--b': c }}><span><Icon name={ic} size={24} /></span>{l}</Link>)}</nav>
      <HomeTv />
      <Endless offers={offers} />
    </div>
    <div className="gx-join"><Link to="/search" aria-label="Search Jamii"><Icon name="search" size={20} /></Link><Link to={join} className="btn btn-primary">Join free</Link></div>
  </Page>;
}
