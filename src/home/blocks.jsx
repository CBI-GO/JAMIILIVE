/**
 * The blocks that Home, the guest page and every home style are built from. One block = one word in a list (see PLAN in Guest.jsx
 * and styles.js):  deals, stay, events …  a row of teasers     !pay           a coloured banner
 *                  story:politics         a big clip and two about the same     wire:movies   a row of clips
 *                  big:trending           photo posts, large     small:companies  two small posts     posts:trending  whole posts
 *                  tv, join, @ad, @foot
 * Each block loads by itself when it comes near. One with nothing to show leaves no hole.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api, kes } from '../api.js';
import { useAuth } from '../auth.jsx';
import AdSlot from '../components/AdSlot.jsx';
import { ShareSheet } from '../components/Engage.jsx';
import { Gate } from '../components/Consent.jsx';
import { ago, nice, Unit } from '../components/Feed.jsx';
import { closeTv } from '../components/FloatTv.jsx';
import HomeTv from '../components/HomeTv.jsx';
import Icon from '../components/Icon.jsx';
import { stopPlayer } from '../components/Player.jsx';
import { askSignIn, loginTo } from '../components/SignIn.jsx';
import { Img } from '../pages/Market.jsx';
import { Countdown } from '../pages/Tickets.jsx';
import '../pages/guest.css';

const memo = new Map();
/** The same list is asked for once in a visit; a failed one is asked again next time. */
export const get = (url) => { if (!memo.has(url)) memo.set(url, api(url).catch(() => { memo.delete(url); return null; })); return memo.get(url); };
const cut = (list, n, page) => { const l = list || [], pages = Math.max(1, Math.floor(l.length / n)); return l.slice((page % pages) * n, (page % pages) * n + n); };
const isExample = (x) => !!(x.example || x.is_example || /^Example/.test(x.description || ''));

// ---------------- everything becomes the same small card ----------------
export const goods = (x) => ({ id: x.id, to: `/market/item/${x.id}`, img: x.image, title: x.title, sub: nice(x.shop_name), price: kes(x.auction ? x.auction.top_bid ?? x.auction.start_price : x.price), was: x.was_price ? kes(x.was_price) : null, badge: x.off_pct >= 5 ? `-${x.off_pct}%` : null, ends: x.auction?.status === 'live' ? x.auction.ends_at : null, ex: isExample(x) });
export const place = (c) => ({ id: c.key, to: c.to, img: c.images?.[0], title: c.title, sub: [c.area, c.county].filter(Boolean)[0] || c.by, price: c.from ? kes(c.from) : c.from === 0 ? 'Free' : null, unit: c.from ? c.unit : null, stars: c.stars, badge: c.offer, ex: c.example });
export const event = (e) => ({ id: e.id, to: `/events/${e.id}`, img: e.cover_url, title: e.title, sub: e.venue, day: new Date(e.starts_at), price: e.price > 0 ? kes(e.price) : 'Free', note: e.going > 0 ? `${e.going} going` : null, ex: isExample(e) });
const clip = (v) => ({ id: v.id, to: `/live/v/${v.id}`, img: v.cover_url, title: v.title, sub: nice(v.host_name), play: true, ex: isExample(v) });
export const stream = (s) => ({ id: s.id, to: `/live/s/${s.id}`, img: s.cover_url, title: s.title, sub: nice(s.host_name), live: true, note: s.viewers > 0 ? `${s.viewers.toLocaleString('en-KE')} watching` : null, ex: isExample(s) });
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
  four: { title: 'Trending auctions', hot: true, all: '/market/auctions', look: 'grid four', load: async (p) => { const l = [...((await get('/market/auctions'))?.items || [])].filter((x) => x.auction?.status === 'live'), worth = (x) => (x.auction.top_bid ?? x.auction.start_price ?? 0) * (1 + (x.auction.bids || 0) / 10), top = l.sort((a, b) => worth(b) - worth(a)), seen = new Set(); return cut(top.filter((x) => !seen.has(x.title) && seen.add(x.title)), 4, p).map(goods); } },
  glow: { title: 'Hot products', hot: true, all: '/market', look: 'rail glow', load: async (p) => cut([...((await get('/market/home'))?.deals || []), ...((await get('/market/home'))?.trending || [])].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i), 8, p).map(goods) },
  shops: { title: 'Shops to follow', all: '/market', look: 'round', load: async (p) => cut((await get('/market/home'))?.shops, 12, p).map(shop) },
  trip: { ...book('Book your trip now', 'stay', 'wide', 6), cta: ['Book your trip', '/bookings'] }, stay: book('Sleep somewhere new', 'stay', 'wide', 6), table: book('Eat out tonight', 'table', 'rail', 8), tour: book('See Kenya', 'tour', 'wide', 6), beauty: book('Look good', 'beauty', 'rail', 8), health: book('See a doctor', 'health', 'rail', 8), hall: book('Places for your party', 'hall', 'wide', 6), homes: book('Homes to view', 'home', 'grid', 6), sport: book('Play and train', 'sport', 'rail', 8), classes: book('Learn something', 'class', 'rail', 8),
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
  sell: ['#C2410C', 'store', 'Sell to all of Kenya', 'Open your shop with photos and prices. Get paid to your Jamii Wallet.', 'Start a business', '/accounts'],
  safe: ['#17713F', 'shieldCheck', 'Pay only when it arrives', 'Your money is held safely until you say the item is with you.', 'Shop safely', '/market'],
  bills: ['#9A6200', 'bolt', 'All your bills, one place', 'Power, water, TV and school fees, with a reminder before they are due.', 'Pay a bill', '/bills'],
  parcel: ['#1D5FBF', 'package', 'Send a parcel today', 'A rider picks it up. You follow it on the map.', 'Send a parcel', '/getgo/parcel'],
  netiplay: ['#A61B1B', 'film', 'Movie night', 'Films and shows to watch now or download for later.', 'Open Netiplay', '/netiplay'],
  onea: ['#1D5FBF', 'users', 'Meet your people', 'Friends, groups, schools and pages in Onea.', 'Look around', '/onea'],
  together: ['#B8276F', 'collect', 'Collect money together', 'A wedding, a harambee, a chama. Everybody sees who gave.', 'Start collecting', '/collect'],
  family: ['#C2410C', 'family', 'Family pays, you approve', 'Give family a card and say yes to each payment.', 'Set it up', '/family'],
};

function Teaser({ k, page }) {
  const t = T[k], [items, setItems] = useState(null);
  useEffect(() => { let on = true; t.load(page).then((r) => { if (on) setItems(r); }).catch(() => { if (on) setItems([]); }); return () => { on = false; }; }, [t, page]);
  if (items && !items.length) return null;
  return <section className="gx-sec"><div className="gx-h"><h2>{t.hot && <Icon name="fire" size={21} />}{t.title}</h2><Link to={t.all}>See more</Link></div>
    <div className={`gx-l ${t.look}`}>{items ? items.map((x) => <Card key={x.id} x={x} look={t.look} />) : [1, 2, 3, 4].map((i) => <i key={i} className="gx-wait" />)}</div>{t.cta && items && <Link to={t.cta[1]} className="btn btn-primary gx-cta2">{t.cta[0]}</Link>}</section>;
}
function Banner({ k, offers }) {
  const [color, icon, title, sub, cta, to] = BANNERS[k], line = k === 'number' ? `Choose a number that looks like yours, from ${offers?.series || '0910'}. Calls in Ji Chat are free.` : sub;
  return <Link to={to} className={`gx-ban b-${k}`} style={{ '--b': color }}><span className="grow"><b>{title}</b><small>{line}</small><em>{cta}</em></span>
    {k === 'number' ? <span className="gx-sim" aria-hidden="true"><small>Ji Chat</small><b>{offers?.series || '0910'}</b><b>••• •••</b></span> : <span className="gx-ico" aria-hidden="true"><Icon name={icon} size={54} /></span>}</Link>;
}
const Foot = () => <footer className="gx-foot"><Link to="/terms">Terms</Link><Link to="/privacy">Privacy</Link><Link to="/cookies">Cookies</Link><Link to="/refunds">Refunds</Link><Link to="/copyright">Copyright</Link><Link to="/accessibility">Accessibility</Link><Link to="/company">Who we are</Link><Link to="/legal/ask">Legal request</Link><Link to="/security">Security</Link><Link to="/status">Status</Link></footer>;


// ---------------- clips of the stations (they always play in YouTube's own player) ----------------
export const TOPIC = { top: ['Trending', '#C2410C'], breaking: ['Breaking', '#C81E1E'], foryou: ['For you', '#C2410C'], news: ['News', '#1D5FBF'], politics: ['Politics', '#8A1538'], business: ['Business', '#17713F'], sports: ['Sports', '#0B7285'], entertainment: ['Entertainment', '#B8276F'], comedy: ['Comedy', '#9A6200'], drama: ['Drama', '#6B3FC4'], movies: ['Movies', '#A61B1B'], education: ['Education', '#1D5FBF'], technology: ['Technology', '#475569'], farming: ['Farming', '#17713F'], health: ['Health', '#0B7285'], faith: ['Faith', '#6B3FC4'], world: ['World', '#15213B'], talks: ['Talks', '#9A6200'] };
const RAILS = { politics: 'Politics today', sports: 'Sports', comedy: 'Laugh a little', drama: 'Drama', movies: 'New movies and trailers', entertainment: 'Entertainment', business: 'Money and business', world: 'Around the world', talks: 'Talks and ideas', education: 'Learn something new', technology: 'Technology', farming: 'Farming', news: 'News today', health: 'Health news', faith: 'Faith', foryou: 'Picked for you', top: 'Trending videos' };
export const clipUrl = (topic, n, page, short = '0') => `/cbi/wire?topic=${topic}&n=${n}&page=${page}${short ? `&short=${short}` : ''}`;
const plays = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${Math.round(n / 1000)}K` : n);
/** "Breaking" is only said while it is new. */
export const tagOf = (c) => (['news', 'politics', 'world', 'business'].includes(c.topic) && Date.now() - c.at < 3 * 36e5 ? ['Breaking', '#C81E1E'] : TOPIC[c.topic] || TOPIC.top);
const saw = (user, id, what) => { if (user) api(`/cbi/clip/${id}/saw`, { method: 'POST', body: { what } }).catch(() => { }); };
/** Opens a clip on the whole screen. list: what comes when you swipe up (the row it stood in); without one, more like it. */
export const playClip = (c, list) => { solo(c.id); dispatchEvent(new CustomEvent('tt:clip', { detail: { c, list: list || [] } })); };
const Frame = ({ id, title }) => <Gate from="YouTube"><iframe src={`https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1&autoplay=1`} title={title} referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></Gate>;
export const Meta = ({ c }) => <small>{[c.by, ago(c.at), c.views > 0 && `${plays(c.views)} views`].filter(Boolean).join(' · ')}</small>;
export function ClipCard({ c, look = '', list }) {
  const [t, color] = tagOf(c);
  return <button type="button" className={`gx-clip ${look}`} onClick={() => playClip(c, list)}><span className="gx-pic"><img src={c.image} alt="" loading="lazy" /><i className="gx-badge" style={{ background: color }}>{t}</i><em><Icon name="play" size={18} /></em></span><span className="gx-text"><b className="gx-title">{c.title}</b><Meta c={c} /></span></button>;
}
/** One clip, what it is, what to do with it, and more like it. Used in the sheet and on its own page (for shared links). */
export function ClipView({ c, more, onPick }) {
  const { user } = useAuth(), [share, setShare] = useState(false), [note, setNote] = useState('');
  useEffect(() => { setNote(''); saw(user, c.id, 'open'); const t = setTimeout(() => saw(user, c.id, 'watch'), 25000); return () => clearTimeout(t); }, [c.id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const say = (what, text) => { if (!user) { askSignIn(); return; } saw(user, c.id, what); setNote(text); };
  return <div className="yc">
    <div className="yc-video"><Frame key={c.id} id={c.id} title={c.title} /></div>
    <div className="yc-say"><h2>{c.title}</h2><Meta c={c} />{c.text && <p>{c.text}</p>}
      <div className="yc-acts"><button type="button" onClick={() => say('like', 'You will see more like this.')}><Icon name="heart" size={18} />More like this</button><button type="button" onClick={() => say('hide', 'You will see less like this.')}><Icon name="close" size={18} />Less like this</button><button type="button" onClick={() => setShare(true)}><Icon name="share" size={18} />Share</button></div>
      {note && <p className="yc-note" role="status">{note}</p>}
      {!user && <Link className="btn btn-primary yc-join" to={loginTo('/')}>Join free to see more</Link>}
      {more?.length > 0 && <><h3>More like this</h3><div className="yc-more">{more.slice(0, user ? 12 : 4).map((x) => <button key={x.id} type="button" onClick={() => onPick(x)}><img src={x.image} alt="" loading="lazy" /><span><b>{x.title}</b><Meta c={x} /></span></button>)}</div></>}
    </div>
    {share && <ShareSheet title={c.title} text={`${c.title} · ${c.by}`} url={`${location.origin}/news/v/${c.id}`} onClose={() => setShare(false)} />}
  </div>;
}
export function useClip(id) {
  const [d, setD] = useState(null);
  useEffect(() => { let on = true; setD(null); if (id) api(`/cbi/clip/${id}`).then((r) => on && setD(r)).catch((e) => on && setD({ error: e.message })); return () => { on = false; }; }, [id]);
  return d;
}
/** One clip of the full-screen player. Only the one in front plays; the YouTube picture is never covered, so swipe on the words or use Next. */
function Reel({ c, on, near, onNext, last }) {
  const { user } = useAuth(), [share, setShare] = useState(false), [note, setNote] = useState('');
  useEffect(() => { if (!on) return undefined; saw(user, c.id, 'open'); const t = setTimeout(() => saw(user, c.id, 'watch'), 25000); return () => clearTimeout(t); }, [on, c.id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const say = (what, text) => { if (!user) { askSignIn(); return; } saw(user, c.id, what); setNote(text); }, [t, color] = tagOf(c);
  return <article className={`cs-one ${c.short ? 'tall' : ''}`}>
    <div className="cs-v">{on ? <Frame id={c.id} title={c.title} /> : near && <img src={c.image} alt="" />}</div>
    <div className="cs-t"><i style={{ background: color }}>{t}</i><h2>{c.title}</h2><Meta c={c} />{!c.short && c.text && <p>{c.text}</p>}{note && <p role="status">{note}</p>}
      <div className="cs-a"><button type="button" onClick={() => say('like', 'You will see more like this.')} aria-label="More like this"><Icon name="heart" size={22} /></button><button type="button" onClick={() => say('hide', 'You will see less like this.')} aria-label="Less like this"><Icon name="thumbDown" size={22} /></button><button type="button" onClick={() => setShare(true)} aria-label="Share"><Icon name="share" size={22} /></button>{!last && <button type="button" className="cs-next" onClick={onNext}>Next<Icon name="chevron" size={18} /></button>}</div></div>
    {share && <ShareSheet title={c.title} text={`${c.title} · ${c.by}`} url={`${location.origin}/news/v/${c.id}`} onClose={() => setShare(false)} />}
  </article>;
}
/** Stands once in the app: clips on the whole screen, swipe up for the next one of the same subject. It never ends while there is more. */
export function ClipHost() {
  const [q, setQ] = useState(null), [l, setL] = useState([]), [at, setAt] = useState(0), box = useRef(null), idle = useRef(0), asked = useRef(0), open = !!q;
  const add = (more) => setL((o) => [...o, ...more.filter((x) => x && !o.some((y) => y.id === x.id))]);
  useEffect(() => { const on = (e) => { const { c, list } = e.detail, k = list.findIndex((x) => x.id === c.id); asked.current = 0; setAt(0); setL(k < 0 ? [c, ...list] : [...list.slice(k), ...list.slice(0, k)]); setQ(c); }; addEventListener('tt:clip', on); return () => removeEventListener('tt:clip', on); }, []);
  // near the end: first what is like the one that was opened, then the next pages of its subject
  useEffect(() => { if (!q || at < l.length - 3 || asked.current > 12) return; const n = asked.current++; get(n ? clipUrl(q.topic, 10, n - 1, q.short ? '1' : '0') : `/cbi/clip/${q.id}`).then((r) => { const m = (n ? r?.items : r?.more) || []; if (m.length) add(m.filter((x) => !!x.short === !!q.short)); }); }, [q, at, l.length]);
  // the phone's Back button closes it and stays on the page
  useEffect(() => {
    if (!open) return undefined;
    const close = () => setQ(null), key = (e) => { const b = box.current; if (e.key === 'Escape') history.back(); if (b && /^Arrow(Down|Up)$/.test(e.key)) { e.preventDefault(); b.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * b.clientHeight, behavior: 'smooth' }); } }, root = document.documentElement; root.style.overflow = 'hidden'; box.current?.focus();
    history.pushState({ ...history.state, clip: 1 }, ''); addEventListener('keydown', key); addEventListener('popstate', close);
    return () => { root.style.overflow = ''; clearTimeout(idle.current); removeEventListener('keydown', key); removeEventListener('popstate', close); };
  }, [open]);
  if (!q) return null;
  const onScroll = () => { clearTimeout(idle.current); idle.current = setTimeout(() => { const b = box.current; if (b) setAt(Math.round(b.scrollTop / b.clientHeight)); }, 160); };
  return createPortal(<div className="cs" role="dialog" aria-modal="true" aria-label="Videos" onClick={(e) => { if (e.target.closest('a')) setQ(null); }}>
    <div className="cs-l" ref={box} tabIndex={-1} onScroll={onScroll}>{l.map((c, i) => <Reel key={c.id} c={c} on={i === at} near={Math.abs(i - at) < 3} last={i === l.length - 1} onNext={() => box.current?.scrollBy({ top: box.current.clientHeight, behavior: 'smooth' })} />)}</div>
    <button type="button" className="cs-x" aria-label="Close" onClick={() => history.back()}><Icon name="close" size={22} /></button></div>, document.body);
}
/** A clip is shown once on a page: the first block that takes it keeps it. */
const taken = new Map();
const free = (l, by) => l.filter((c) => (taken.get(c.id) ?? by) === by);
export const take = (l, by) => { for (const c of l) taken.set(c.id, by); return l; };
/** Only one picture plays at a time: a clip that starts stops the TV, the radio and the other clips. */
const solo = (id) => { closeTv(); stopPlayer(); dispatchEvent(new CustomEvent('tt:solo', { detail: id })); };
/** A big clip that plays right here, and two small ones about the same. */
function Story({ topic, page }) {
  const [c, setC] = useState(null), [two, setTwo] = useState([]), [on, setOn] = useState(false), { user } = useAuth();
  const box = useRef(null);
  useEffect(() => { let live = true; const by = `${topic}:${page}`; setOn(false); get(clipUrl(topic, 8, Math.floor(page / 3))).then((r) => { const l = free(r?.items || [], by), x = l.find((y) => taken.get(y.id) === by) || l[0]; if (!live || !x) return; take([x], by); setC(x); get(`/cbi/clip/${x.id}`).then((m) => live && setTwo(take(free((m?.more || []).filter((y) => !y.short), `${by}+`).slice(0, 2), `${by}+`))); }); return () => { live = false; }; }, [topic, page]);
  // it stops when another one starts, and when you scroll past it
  useEffect(() => {
    if (!on || !box.current) return undefined; const other = (e) => e.detail !== c.id && setOn(false), io = new IntersectionObserver(([e]) => { if (!e.isIntersecting) setOn(false); }, { threshold: 0.25 });
    addEventListener('tt:solo', other); io.observe(box.current); return () => { removeEventListener('tt:solo', other); io.disconnect(); };
  }, [on, c]);
  if (!c) return null; const [t, color] = tagOf(c);
  return <section className="gx-sec"><article className="gx-story"><div className="gx-story-v" ref={box}>{on ? <Frame id={c.id} title={c.title} /> : <button type="button" onClick={() => { solo(c.id); setOn(true); saw(user, c.id, 'open'); }} aria-label={`Play: ${c.title}`}><img src={c.image} alt="" loading="lazy" /><span className={`gx-tag ${t === 'Breaking' ? 'new' : ''}`} style={{ '--b': color }}>{t}</span><em><Icon name="play" size={26} /></em></button>}</div>
    <div className="gx-story-t"><h2>{c.title}</h2><Meta c={c} /></div></article>
    {two.length > 1 && <div className="gx-two">{two.map((x) => <ClipCard key={x.id} c={x} look="mini" />)}</div>}</section>;
}
function Wire({ topic, page }) {
  const [l, setL] = useState(null), short = topic === 'shorts';
  useEffect(() => { let on = true; get(clipUrl(short ? 'foryou' : topic, 8, page, short ? '1' : '0')).then((r) => { if (!on) return; const by = `${topic}-${page}`; setL(take(free(r?.items || [], by), by)); }); return () => { on = false; }; }, [topic, page, short]);
  if (l && l.length < 2) return null;
  return <section className="gx-sec"><div className="gx-h"><h2>{short ? 'Short videos' : RAILS[topic]}</h2><Link to={['news', 'politics', 'world'].includes(topic) ? '/news' : topic === 'movies' || topic === 'drama' ? '/netiplay' : topic === 'talks' ? '/podcasts' : '/live'}>See more</Link></div><div className={`gx-l ${short ? 'tall' : 'wide'}`}>{l ? l.map((c) => <ClipCard key={c.id} c={c} list={l} look={short ? 'gx-card' : ''} />) : [1, 2, 3].map((i) => <i key={i} className="gx-wait" />)}</div></section>;
}

// ---------------- posts from the feed ----------------
const kindOf = (p) => (p.station ? 'Media' : p.page ? 'Business' : 'Person');
const picOf = (p) => p.media?.find((m) => m.type !== 'video')?.url;
export const postTo = (p) => `/onea/p/${p.id}`;
/** Posts with the most likes. The feed's own "trending" is mostly events, so these are picked out of the first pages of the whole feed. */
async function postUnits(tab) {
  const own = tab === 'companies', l = (await Promise.all([0, 1, 2].slice(0, own ? 2 : 3).map((p) => get(`/feed/home?tab=${own ? tab : 'all'}&page=${p}&s=7`)))).flatMap((r) => r?.items || []).filter((x) => x.type === 'post'), seen = new Set();
  return l.filter((x) => !seen.has(x.data.id) && seen.add(x.data.id)).sort((a, b) => (own ? 0 : (b.data.likes || 0) - (a.data.likes || 0)));
}
export const photoPosts = async (tab) => (await postUnits(tab)).filter((x) => picOf(x.data)).map((x) => ({ ...x.data, pic: picOf(x.data), by: nice(x.data.user_name), who: kindOf(x.data), video: x.data.media.some((m) => m.type === 'video') }));
function Photos({ tab, page, big }) {
  const [l, setL] = useState(null);
  useEffect(() => { let on = true; photoPosts(tab).then((r) => on && setL(cut(r, big ? 5 : 2, page))); return () => { on = false; }; }, [tab, page, big]);
  if (l && !l.length) return null;
  return <section className="gx-sec"><div className="gx-h"><h2>{big ? 'Everybody is talking about' : 'From businesses'}</h2><Link to="/onea">See more</Link></div><div className={big ? 'gx-l wide' : 'gx-two'}>{l ? l.map((p) => <Link key={p.id} to={postTo(p)} className={`gx-post ${big ? 'big' : ''}`}><Img src={p.pic} seed={p.id} />{p.video && <em><Icon name="play" size={18} /></em>}<span><i>{p.who}</i><b>{p.body}</b><small>{[p.example && 'Example', p.by, p.likes > 0 && `${p.likes} likes`].filter(Boolean).join(' · ')}</small></span></Link>) : [1, 2].map((i) => <i key={i} className="gx-wait" />)}</div></section>;
}
function Posts({ tab, page }) {
  const [u, setU] = useState([]);
  useEffect(() => { let on = true; postUnits(tab).then((l) => { if (on) setU(cut(l, 2, page)); }); return () => { on = false; }; }, [tab, page]);
  return u.length ? <section className="gx-sec"><div className="gx-h"><h2>Trending posts</h2><Link to="/onea">See more</Link></div><div className="gx-posts">{u.map((x) => <Unit key={x.key} u={x} />)}</div></section> : null;
}
function Listen({ page }) {
  const [l, setL] = useState(null);
  useEffect(() => { let on = true; get('/live/podcasts').then((r) => on && setL(cut([...(r?.episodes || []).map((v) => ({ id: v.id, to: `/live/v/${v.id}`, img: v.cover_url, title: v.title, sub: v.channel_name || v.host_name })), ...(r?.shows || []).map((c) => ({ id: c.id, to: `/live/c/${c.id}`, img: c.logo_url || c.logo, title: c.name, sub: c.about }))], 8, page))); return () => { on = false; }; }, [page]);
  if (l && !l.length) return null;
  return <section className="gx-sec"><div className="gx-h"><h2>Podcasts</h2><Link to="/podcasts">See more</Link></div><div className="gx-l pods">{l ? l.map((x) => <Link key={x.id} to={x.to} className="gx-pod" style={{ '--h': parseInt(String(x.id).slice(-3), 36) % 360 }}>{x.img ? <Img src={x.img} seed={x.id} /> : <Icon name="headphones" size={30} />}<b>{x.title}</b><small>{x.sub}</small></Link>) : [1, 2, 3].map((i) => <i key={i} className="gx-wait" />)}</div></section>;
}
const FOUR = [['bag', 'Buy and sell'], ['calendar', 'Book'], ['message', 'Chat and call'], ['qr', 'Pay']];
const JoinNow = () => <section className="gx-joinnow"><h2>Jamii, changing the world</h2><div>{FOUR.map(([ic, t]) => <span key={t}><i><Icon name={ic} size={26} /></i>{t}</span>)}</div><Link to={loginTo('/')} className="btn">Join now</Link></section>;

/** Draws one word of a plan. page: how many times this block was already shown. */
export function Block({ k, page = 0, offers }) {
  const [a, b] = k.split(':');
  if (k[0] === '!') return <Banner k={k.slice(1)} offers={offers} />;
  if (k === '@ad') return <AdSlot place="home" />; if (k === '@foot') return <Foot />; if (k === 'join') return <JoinNow />; if (k === 'tv') return <HomeTv />; if (k === 'listen') return <Listen page={page} />;
  if (a === 'story') return <Story topic={b} page={page} />; if (a === 'wire') return <Wire topic={b} page={page} />;
  if (a === 'big' || a === 'small') return <Photos tab={b} page={page} big={a === 'big'} />; if (a === 'posts') return <Posts tab={b} page={page} />;
  return T[k] ? <Teaser k={k} page={page} /> : null;
}
/** A plan without an end: three more blocks each time the bottom comes near; after the last one it starts again with the next goods, places and clips. */
export function Endless({ plan, offers }) {
  const [n, setN] = useState(5), end = useRef(null);
  useEffect(() => { const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setN((x) => x + 3); }, { rootMargin: '900px' }); io.observe(end.current); return () => io.disconnect(); }, [n]);
  return <>{Array.from({ length: n }, (_, i) => {
    const at = i % plan.length, k = plan[at], page = Math.floor(i / plan.length) * plan.filter((x) => x === k).length + plan.slice(0, at).filter((x) => x === k).length;
    return <Block key={i} k={k} page={page} offers={offers} />;
  })}<div ref={end} className="gx-more" aria-hidden="true"><span className="spinner" /></div></>;
}
