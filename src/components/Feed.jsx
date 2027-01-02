/**
 * v16 Endless "For you" feed — videos, TV & radio, live, products, shops, events, people, jobs and trips mixed and
 * ranked by what this person likes, follows, watches, saves and searches. Loads the next page as you near the end.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate } from 'react-router-dom';
import { placePhoto } from '../categories.js';
import { api, kes } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Face, num, ShareSheet, Sheet } from './Engage.jsx';
import { hasTv, Picture, tvItem } from './FloatTv.jsx';
import AdSlot from './AdSlot.jsx';
import { Gate } from './Consent.jsx';
import { askWhy } from './Why.jsx';
import Icon from './Icon.jsx';
import { Mark } from './Player.jsx';
import { askSignIn } from './SignIn.jsx';
import { VerifiedTick } from './ui.jsx';
import { Img, ItemCard } from '../pages/Market.jsx';
import { ReportButton, openReport } from './Report.jsx';

export function useEndless(endpoint) {
  const [items, setItems] = useState([]); const [page, setPage] = useState(0); const [busy, setBusy] = useState(false); const [end, setEnd] = useState(false); const [err, setErr] = useState('');
  const seen = useRef(new Set());
  const more = useCallback(async () => {
    if (busy || end) return;
    setBusy(true);
    try {
      const r = await api(`${endpoint}${endpoint.includes('?') ? '&' : '?'}page=${page}`);
      const fresh = (r.items || []).filter((x) => !seen.current.has(x.key));
      fresh.forEach((x) => seen.current.add(x.key));
      setItems((a) => [...a, ...fresh]); setPage((p) => p + 1);
      if (!r.items?.length) setEnd(true);
    } catch (e) { setErr(e.message); setEnd(true); } finally { setBusy(false); }
  }, [endpoint, page, busy, end]);
  return { items, more, busy, end, err };
}
function Sentinel({ onSee }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) onSee(); }, { rootMargin: '600px' });
    io.observe(el); return () => io.disconnect();
  }, [onSee]);
  return <div ref={ref} className="feed-sentinel" aria-hidden />;
}
const n = (x) => (x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `${(x / 1e3).toFixed(1)}K` : String(x || 0));
const Why = ({ w, again }) => (w || again ? <span className="feed-why">{again ? 'Seen before · ' : ''}{w || 'Popular now'}</span> : null);

function FeedCard({ it }) {
  const d = it.data;
  switch (it.type) {
    case 'video': return (
      <Link to={`/live/v/${d.id}`} className="feed-card fc-video"><div className="fc-media"><Img src={d.cover_url} seed={d.id} alt="" /><span className="fc-play"><Icon name="play" size={22} /></span></div>
        <div className="fc-body"><Why w={it.why} again={it.again} /><b>{d.title}</b><span className="small muted">{d.host_name} · {n(d.views)} views</span></div></Link>);
    case 'tv': return (
      <Link to={`/live/c/${d.id}`} className="feed-card fc-tv"><Mark c={d} size={56} /><div className="fc-body"><Why w={it.why} again={it.again} /><b>{d.name}</b><span className="small muted">{d.kind === 'tv' ? 'TV' : d.kind === 'radio' ? 'Radio' : 'Podcast'}{d.country === 'KE' ? ' · Kenya' : ''} · {d.category}</span></div><span className="fc-go"><Icon name="play" size={18} /></span></Link>);
    case 'live': return (
      <Link to={`/live/s/${d.id}`} className="feed-card fc-video"><div className="fc-media"><Img src={d.cover_url} seed={d.id} alt="" /><span className="fc-live">● LIVE · {n(d.viewers)}</span></div>
        <div className="fc-body"><Why w={it.why} /><b>{d.title}</b><span className="small muted">{d.host_name}</span></div></Link>);
    case 'item': return <div className="feed-card fc-item"><Why w={it.why} again={it.again} /><ItemCard it={d} /></div>;
    case 'shop': return (
      <Link to={`/market/shop/${d.id}`} className="feed-card fc-shop"><div className="fc-cover"><Img src={d.cover_url} seed={d.id + 'c'} alt="" /></div>
        <div className="fc-shop-row"><span className="fc-logo"><Img src={d.logo_url} seed={d.id} alt="" /></span><div className="grow"><Why w={it.why} /><b>{d.name}</b><span className="small muted">{d.category}{d.area ? ` · ${d.area}` : ''}</span></div><span className="btn btn-small">Visit</span></div></Link>);
    case 'event': return (
      <Link to={`/events/${d.id}`} className="feed-card fc-event"><div className="fc-media"><Img src={d.cover_url} seed={d.id} alt="" /><span className="fc-date"><b>{new Date(d.starts_at).getDate()}</b>{new Date(d.starts_at).toLocaleDateString('en-KE', { month: 'short' })}</span></div>
        <div className="fc-body"><Why w={it.why} /><b>{d.title}</b><span className="small muted">{d.venue} · {new Date(d.starts_at).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit' })}</span><span className="btn btn-small">{Number(d.price) > 0 ? `Tickets from ${kes(d.price)}` : 'Free — get a ticket'}</span></div></Link>);
    case 'person': return (
      <Link to={`/profiles/${d.id}`} className="feed-card fc-person"><Face p={{ id: d.id, name: d.name, photo: d.photo_url }} size={52} /><div className="fc-body"><Why w="People you may know" /><b>{d.name}{d.verified ? ' ✓' : ''}</b><span className="small muted">{d.headline || 'On Jamii Profiles'}</span></div><span className="btn btn-small">Connect</span></Link>);
    case 'job': return (
      <Link to={`/jobs/${d.id}`} className="feed-card fc-job"><span className="fc-logo"><Img src={d.logo_url} seed={d.shop_id} alt="" /></span><div className="fc-body"><Why w="Jobs near you" /><b>{d.title}</b><span className="small muted">{d.company} · {d.location}</span></div><Icon name="chevron" size={18} /></Link>);
    case 'trip': return (
      <Link to={`/getgo/trip/${d.id}`} className="feed-card fc-trip" style={{ '--c': d.color || '#0E7490' }}>{placePhoto(d.to_town, 160, 160) ? <span className="fc-trip-ico" style={{ backgroundImage: `url("${placePhoto(d.to_town, 160, 160)}")`, backgroundSize: 'cover', backgroundPosition: 'center' }} aria-hidden="true" /> : <span className="fc-trip-ico"><Icon name={d.kind === 'train' ? 'train' : d.kind === 'bus' ? 'bus' : 'van'} size={24} /></span>}
        <div className="fc-body"><Why w="GetGo Travel" /><b>{d.from_town} → {d.to_town}</b><span className="small muted">{d.operator} · {new Date(d.departs_at).toLocaleString('en-KE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span></div><b className="fc-price">{kes(d.price)}</b></Link>);
    default: return null;
  }
}

/** The endless list. grid=true lays items two per row (Market). */
export default function Feed({ endpoint = '/feed', title = 'For you', grid = false, sub = 'Picked from what you like, follow and search' }) {
  const f = useEndless(endpoint);
  useEffect(() => { f.more(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className={`feed ${grid ? 'grid' : ''}`} aria-label={title}>
      <div className="feed-head"><h3><Icon name="sparkle" size={18} /> {title}</h3><span className="small muted">{sub}</span></div>
      <div className="feed-list">{f.items.map((it) => <FeedCard key={it.key} it={it} />)}</div>
      {f.busy && <div className="feed-loading"><span className="spinner" /> Loading more…</div>}
      {!f.end && <Sentinel onSee={f.more} />}
      {f.err && <span className="small muted center">{f.err}</span>}
    </section>
  );
}

// =====================================================================================================
// The home and social feed: posts, products, events, videos, TV, jobs, trips, rows and adverts.
// Used by Home, Onea, Jamii Live and Events. The server decides the order (social/feedManager.ts).
// =====================================================================================================

/** JOHN KAMAU becomes John Kamau. A name that is already mixed stays as it is. */
export const nice = (name) => { const t = String(name || '').replace(/ \(demo\)$/, ''); return t && t === t.toUpperCase() && /[A-Z]{3}/.test(t) ? t.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, (m) => m.toUpperCase()) : t; };
export const ago = (d) => { const s = (Date.now() - new Date(d).getTime()) / 1000; if (s < 60) return 'now'; if (s < 3600) return `${Math.floor(s / 60)}m`; if (s < 86400) return `${Math.floor(s / 3600)}h`; if (s < 604800) return `${Math.floor(s / 86400)}d`; return new Date(d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }); };
/** The same short mark as short() on the server (social/feedManager.ts), to say which cards were seen. */
export const short = (k) => { let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const many = (count, one, more) => `${num(count)} ${count === 1 ? one : more}`;
const call = (path, body = {}, method = 'POST') => api(path, { method, body });
const day = (d, o) => new Date(d).toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', ...o });
const when = (d) => new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Nairobi' });

// ---------------- follow ----------------
const followed = new Map(), followSubs = new Set();
/** [is followed, change it]. Every card of the same person or page changes together. */
export function useFollow(kind, id, first) {
  const { user } = useAuth(), key = `${kind}:${id}`, [, draw] = useState(0);
  useEffect(() => { const f = (k) => k === key && draw((x) => x + 1); followSubs.add(f); return () => { followSubs.delete(f); }; }, [key]);
  const on = followed.has(key) ? followed.get(key) : !!first, put = (v) => { followed.set(key, v); followSubs.forEach((f) => f(key)); };
  const toggle = async () => { if (!user) { askSignIn(); return; } put(!on); try { const r = await call(`/engage/${kind}/${id}/follow`, { on: !on }); put(!!r.following); } catch { put(on); } };
  return [on, toggle];
}
export function Follow({ kind, id, on: first, big }) {
  const [on, toggle] = useFollow(kind, id, first);
  return <button type="button" className={big ? `btn btn-small ${on ? 'btn-ghost on' : 'btn-primary'}` : `sc-follow ${on ? 'on' : ''}`} aria-pressed={on} onClick={toggle}>{on ? 'Following' : 'Follow'}</button>;
}

// ---------------- pictures and video ----------------
function Shots({ list, seed, onDouble, children }) {
  const track = useRef(null), [at, setAt] = useState(0), lots = list.length > 1;
  const go = (n) => track.current?.scrollTo({ left: (at + n) * track.current.clientWidth, behavior: 'smooth' });
  return (
    <div className={`sc-shots ${lots ? 'many' : ''}`} onDoubleClick={onDouble}>
      <div className="sc-track" tabIndex={0} role="group" aria-label="Pictures" ref={track} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>{list.map((u, i) => <Img key={i} src={u} alt="" seed={`${seed}${i}`} />)}</div>
      {lots && <><span className="sc-count">{at + 1}/{list.length}</span><span className="sc-dots" aria-hidden="true">{list.map((u, i) => <i key={i} className={i === at ? 'on' : ''} />)}</span>
        {at > 0 && <button type="button" className="sc-arrow l" onClick={() => go(-1)} aria-label="Photo before"><Icon name="back" size={18} /></button>}{at < list.length - 1 && <button type="button" className="sc-arrow r" onClick={() => go(1)} aria-label="Next photo"><Icon name="chevron" size={18} /></button>}</>}
      {children}
    </div>
  );
}
let sound = false; const soundSubs = new Set();
const useSound = () => { const [s, setS] = useState(sound); useEffect(() => { soundSubs.add(setS); return () => { soundSubs.delete(setS); }; }, []); return [s, () => { sound = !sound; soundSubs.forEach((f) => f(sound)); }]; };
const saving = () => typeof navigator !== 'undefined' && !!navigator.connection?.saveData;
const ytId = (src) => { try { const u = new URL(src); if (u.hostname.includes("youtube.com")) return u.searchParams.get("v") || (u.pathname.startsWith("/embed/") ? u.pathname.split("/")[2] : null); if (u.hostname === "youtu.be") return u.pathname.slice(1); } catch { /* not a URL */ } return null; };
const ytEmbed = (src, autoplay = false) => { const id = ytId(src); return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0&playsinline=1${autoplay ? "&autoplay=1&mute=1" : ""}` : null; };
/**
 * Full screen from any feed: every video on the page registers itself (in the order it is shown), so tapping one
 * opens the swipe player at that video, and swiping up goes on through the others — like Reels.
 */
const onPage = new Map();
function useOnPage(key, clip) { useEffect(() => { if (!key || !clip) return undefined; onPage.set(key, clip); return () => { onPage.delete(key); }; }, [key, clip]); }
function pageClips(key) {
  const keys = [...document.querySelectorAll('[data-clip-key]')].map((el) => el.getAttribute('data-clip-key')), list = [], seen = new Set();
  for (const k of keys) { const c = onPage.get(k); if (c && !seen.has(c.key)) { seen.add(c.key); list.push(c); } }
  if (!list.some((c) => c.key === key) && onPage.get(key)) list.unshift(onPage.get(key));
  return { list, start: Math.max(0, list.findIndex((c) => c.key === key)) };
}
/** A video that plays without sound while it is on the screen, and stops when you scroll on. Tap: full screen, swipe for the next. */
function Clip({ src, poster, onDouble, postId, clip }) {
  const v = useRef(null), lastWatch = useRef(0), lastReport = useRef(0), [on, setOn] = useState(false), [bad, setBad] = useState(false), [loud, flip] = useSound(), [full, setFull] = useState(null), taps = useRef(0);
  useOnPage(clip?.key, clip);
  useEffect(() => {
    const el = v.current; if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => { if (e.intersectionRatio > 0.6 && !saving()) el.play().catch(() => { }); else if (e.intersectionRatio < 0.3) el.pause(); }, { threshold: [0, 0.3, 0.65] });
    io.observe(el); return () => io.disconnect();
  }, [bad]);
  useEffect(() => { if (v.current) v.current.muted = !loud; }, [loud]);
  const embed = ytEmbed(src, true);
  if (embed) return <div className="sc-clip yt-clip" onDoubleClick={onDouble}><Gate from="YouTube"><iframe referrerPolicy="strict-origin-when-cross-origin" title="YouTube video" src={embed} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen /></Gate></div>;
  if (bad) return <div className="sc-clip"><div className="sc-bad" style={poster ? { backgroundImage: `url("${poster}")` } : undefined}><span>This video is not available</span></div></div>;
  const open = () => { if (!clip) { v.current?.paused ? v.current.play().catch(() => { }) : v.current?.pause(); return; } v.current?.pause(); setFull(pageClips(clip.key)); };
  // one tap: full screen; two quick taps: like (onDouble)
  const tap = () => { const now = Date.now(); if (now - taps.current < 300) { taps.current = 0; return; } taps.current = now; setTimeout(() => { if (taps.current === now) open(); }, 310); };
  return (
    <div className="sc-clip" onDoubleClick={onDouble} data-clip-key={clip?.key}>
      <video ref={v} src={src} poster={poster || undefined} muted={!loud} loop playsInline preload="none" onPlay={() => { setOn(true); lastWatch.current = v.current?.currentTime || 0; }} onPause={() => setOn(false)} onTimeUpdate={() => { const now = v.current?.currentTime || 0; if (postId && now - lastReport.current >= 10) { const delta = Math.max(0, Math.floor(now - lastWatch.current)); lastReport.current = now; lastWatch.current = now; if (delta) api(`/social/posts/${postId}/view`, { method: "POST", body: { watchSeconds: delta } }).catch(() => { }); } }} onError={() => setBad(true)} />
      <button type="button" className="sc-tap" aria-label={clip ? 'Watch full screen' : on ? 'Stop' : 'Play'} onClick={tap}>{!on && <span className="sc-play"><Icon name="play" size={26} /></span>}</button>
      {clip && <span className="sc-full" aria-hidden><Icon name="screen" size={14} /> Full</span>}
      {clip?.sound && <Link className="sc-snd" to={`/sounds/${clip.sound.id}`} onClick={(e) => e.stopPropagation()}>♪ {clip.sound.title} · {nice(clip.sound.by)}</Link>}
      <button type="button" className="sc-sound" onClick={flip} aria-pressed={loud}><Icon name="volume" size={16} />{loud ? 'Sound on' : 'Sound off'}</button>
      {full && <ClipsPlayer list={full.list} start={full.start} onClose={() => setFull(null)} />}
    </div>
  );
}

const FEEL = { like: ['👍', 'Like'], love: ['❤️', 'Love'], haha: ['😂', 'Haha'], wow: ['😮', 'Wow'], sad: ['😢', 'Sad'], angry: ['😡', 'Angry'] };
const KINDS = { news: ['megaphone', 'News'], offer: ['tag', 'Offer'], notice: ['bell', 'Notice'], hiring: ['briefcase', 'We are hiring'], tip: ['sparkle', 'Good to know'] };
/** Words with #tags and links. Long texts open with "more". */
function Words({ text, cut = 220, className = 'sc-text' }) {
  const [all, setAll] = useState(false); if (!text) return null;
  const long = text.length > cut && !all, t = long ? `${text.slice(0, cut).trimEnd()}… ` : text;
  return <p className={className}>{t.split(/(#[\p{L}\p{N}_]{2,40}|https?:\/\/[^\s]+)/gu).map((x, i) => (x.startsWith('#') ? <Link key={i} className="htag" to={`/onea/t/${encodeURIComponent(x.slice(1).toLowerCase())}`}>{x}</Link> : /^https?:/.test(x) ? <a key={i} href={x} target="_blank" rel="noopener noreferrer nofollow">{x}</a> : x))}{long && <button type="button" className="link" onClick={() => setAll(true)}>more</button>}</p>;
}
function More({ children }) {
  const [open, setOpen] = useState(false), box = useRef(null);
  useEffect(() => { if (!open) return undefined; const f = (e) => { if (!box.current?.contains(e.target)) setOpen(false); }; document.addEventListener('pointerdown', f); return () => document.removeEventListener('pointerdown', f); }, [open]);
  return <div className="sc-menu" ref={box}><button type="button" className="sc-more" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="More"><Icon name="dots" size={20} /></button>{open && <div className="post-menu" role="menu" onClick={() => setOpen(false)}>{children}</div>}</div>;
}
function Head({ to, who, name, ok, sub, example, why, follow, menu, paid }) {
  return (
    <header className="sc-h"><Link to={to} aria-label={nice(name)}><Face p={who} size={42} /></Link>
      <div className="sc-who"><span className="sc-name"><Link to={to}>{nice(name)}</Link>{ok && <VerifiedTick size={15} />}{follow && <><span aria-hidden="true">·</span>{follow}</>}</span>
        <span className="sc-sub">{example && <span className="sc-ex">Example</span>}<span>{[why, sub].filter(Boolean).join(' · ')}</span></span>{paid && <span className="sc-sub sc-paid">Paid partnership with <Link to={paid.to}>{paid.name}</Link></span>}</div>
      {menu}</header>
  );
}
/** The dots of a card that is not a post: why it is here, and less like it. */
const WhyMenu = ({ t, id, onHide }) => <More><button type="button" onClick={() => askWhy({ t, id, onHide })}><Icon name="help" size={18} />Why am I seeing this?</button></More>;
/** Counts an advert once: when it was really on the screen, and when it is opened. */
const counted = new Set();
function Advert({ id, children }) {
  const ref = useRef(null), hit = (what) => { if (!counted.has(what + id)) { counted.add(what + id); api(`/social/ad/${id}/${what}`, { method: 'POST' }).catch(() => { }); } };
  useEffect(() => { const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); hit('seen'); } }, { threshold: 0.6 }); if (ref.current) io.observe(ref.current); return () => io.disconnect(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} onClickCapture={(e) => { if (e.target.closest('a')) hit('tap'); }}>{children}</div>;
}
/** Tap to like. Hold, or use the small arrow keys, to choose another feeling. */
function LikeButton({ mood, onMood }) {
  const [pop, setPop] = useState(false), timer = useRef(0), held = useRef(false);
  const down = () => { held.current = false; timer.current = setTimeout(() => { held.current = true; setPop(true); }, 380); }, up = () => clearTimeout(timer.current);
  return (
    <span className="md" onMouseLeave={() => setPop(false)}>
      {pop && <span className="md-pop" role="menu">{Object.entries(FEEL).map(([k, [e, t]]) => <button key={k} type="button" className={mood === k ? 'on' : ''} aria-label={t} onClick={() => { setPop(false); onMood(k); }}>{e}</button>)}</span>}
      <button type="button" className={`sc-act like ${mood === 'like' ? 'on' : ''} ${mood ? `m-${mood}` : ''}`} aria-pressed={!!mood} onPointerDown={down} onPointerUp={up} onPointerLeave={up} onContextMenu={(e) => e.preventDefault()} onClick={() => { if (held.current) return; onMood(mood || 'like'); }}>
        {mood && mood !== 'like' ? <span className="md-f">{FEEL[mood][0]}</span> : <Icon name="heart" size={22} />}{mood ? FEEL[mood][1] : 'Like'}</button>
    </span>
  );
}
function Vote({ p }) {
  const { user } = useAuth(), [v, setV] = useState(p.poll), [err, setErr] = useState(''), open = v.mine == null && !v.over;
  const pick = async (choice) => { if (!user) { askSignIn(); return; } try { setV({ ...v, ...(await call(`/social/posts/${p.id}/vote`, { choice })) }); } catch (e) { setErr(e.message); } };
  return <div className="pol">{v.options.map((o, i) => { const pc = v.total ? Math.round((o.n / v.total) * 100) : 0; return open ? <button key={i} type="button" onClick={() => pick(i)}>{o.text}</button> : <div key={i} className={v.mine === i ? 'me' : ''}><i style={{ width: `${pc}%` }} /><span>{v.mine === i && <Icon name="check" size={16} />}{o.text}</span><b>{pc}%</b></div>; })}<small>{many(v.total, 'vote', 'votes')}{v.over ? ', closed' : `, closes ${day(v.ends_at, { day: 'numeric', month: 'short' })}`}</small>{err && <small role="alert">{err}</small>}</div>;
}
/** Comments and answers under a post. */
function Talk({ post, onCount }) {
  const { user } = useAuth(), [d, setD] = useState(null), [text, setText] = useState(''), [to, setTo] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), path = `/social/posts/${post.id}/comments`;
  const load = useCallback(() => api(path).then(setD).catch((e) => setErr(e.message)), [path]); useEffect(() => { load(); }, [load]);
  const act = async (fn) => { if (!user) { askSignIn(); return; } setErr(''); try { await fn(); await load(); } catch (e) { setErr(e.message); } };
  const send = async (e) => { e.preventDefault(); if (!text.trim()) return; setBusy(true); await act(async () => { await call(path, { body: text.trim(), ...(to ? { parentId: to.id } : {}) }); setText(''); setTo(null); onCount(1); }); setBusy(false); };
  const list = d?.items || [], top = [...list.filter((c) => !c.parent_id)].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const one = (c, kid) => (
    <div key={c.id} className={`tk ${kid ? 'kid' : ''}`}><Face p={{ id: c.user_id, name: c.name, photo: c.photo }} size={kid ? 28 : 34} />
      <div><span className="tk-b"><b><Link to={`/onea/u/${c.user_id}`}>{nice(c.name)}</Link>{c.author && <i>Writer</i>}{c.pinned && <i>Pinned</i>}</b><span>{c.body}{c.edited && <small className="muted"> (edited)</small>}</span></span>
        <span className="tk-a"><small>{ago(c.created_at)}</small><button type="button" className={c.liked ? 'on' : ''} onClick={() => act(() => call(`/social/comments/${c.id}/like`))}>Like</button><button type="button" onClick={() => setTo(c)}>Answer</button>{c.user_id !== user?.id && <button type="button" onClick={() => openReport({ type: 'comment', id: c.id, name: c.body })}>Report</button>}{c.likes > 0 && <em>{num(c.likes)} ♥</em>}{c.user_id === user?.id && <button type="button" onClick={() => { const body = window.prompt('Change your comment', c.body); if (body !== null && body.trim() && body.trim() !== c.body) act(() => api(`/social/comments/${c.id}`, { method: 'PATCH', body: { body: body.trim() } })); }}>Edit</button>}{(c.user_id === user?.id || d.mine) && <button type="button" onClick={() => act(async () => { await call(`/social/comments/${c.id}`, undefined, 'DELETE'); onCount(-1); })}>Remove</button>}</span>
        {!kid && list.filter((x) => x.parent_id === c.id).map((x) => one(x, true))}</div></div>
  );
  return (
    <div className="tks">{!d && !err && <small className="muted">Loading comments</small>}{d && !list.length && <small className="muted">No comments yet. Write the first one.</small>}<div className="tks-l">{top.map((c) => one(c))}</div>{err && <small role="alert" className="bad-text">{err}</small>}
      <form onSubmit={send}>{to && <p>Answer to {nice(to.name)} <button type="button" onClick={() => setTo(null)} aria-label="Cancel the answer"><Icon name="close" size={14} /></button></p>}<input value={text} maxLength={1000} onFocus={() => !user && askSignIn()} onChange={(e) => setText(e.target.value)} placeholder="Write a comment" aria-label="Write a comment" /><button type="submit" className="btn btn-primary" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" size={18} /></button></form></div>
  );
}
/** The post that somebody shared, inside their own post. */
const Original = ({ o }) => { const img = o.media.filter((m) => m.type !== 'video'), v = o.media.find((m) => m.type === 'video'); return <div className="og">{v ? <Clip src={v.url} poster={img[0]?.url} /> : img.length > 0 && <Shots list={img.map((m) => m.url)} seed={o.id} />}<Link className="og-t" to={`/onea/p/${o.id}`}><span><Face p={{ id: o.user_id, name: o.user_name, photo: o.user_photo }} size={30} /><b>{nice(o.user_name)}</b><small>{ago(o.shown_at || o.created_at)}</small></span>{o.body && <p>{o.body.slice(0, 220)}</p>}</Link></div>; };

/** One post with everything people can do with it. */
export function PostCard({ p, ad, why, following, onChanged, showEvent, open }) {
  const { user, has } = useAuth(), [s, setS] = useState({ mood: p.mood ?? (p.liked ? 'like' : null), likes: p.likes, moods: p.moods || {}, comments: p.comments, shares: p.shares || 0, saved: !!p.saved }), [talk, setTalk] = useState(!!open), [share, setShare] = useState(false), [pop, setPop] = useState(0), [gone, setGone] = useState(''), [note, setNote] = useState('');
  useEffect(() => { if (user && p.id && !p.example) api(`/social/posts/${p.id}/view`, { method: 'POST', body: { watchSeconds: 0 } }).catch(() => { }); }, [p.id, user?.id]);
  const mine = p.user_id === user?.id && !p.example, to = p.page ? `/market/shop/${p.page.id}` : p.station ? `/live/c/${p.station.id}` : `/onea/u/${p.user_id}`, f = p.page ? ['shop', p.page.id] : p.station ? ['ch', p.station.id] : ['u', p.user_id];
  const video = p.media.find((m) => m.type === 'video'), pics = p.media.filter((m) => m.type === 'image' || (m.type !== 'video' && m.type !== 'poster')).map((m) => m.url), poster = p.media.find((m) => m.type !== 'video')?.url, url = `${location.origin}/social/p/${p.id}`, at = p.shown_at || p.created_at;
  const need = (fn) => async () => { if (!user) { askSignIn(); return; } setNote(''); try { await fn(); } catch (e) { setNote(e.message); } };
  const mood = (k) => need(async () => { const r = await call(`/social/posts/${p.id}/like`, { mood: k }); setS((o) => ({ ...o, mood: r.mood, likes: r.likes, moods: r.moods })); })();
  const twice = () => { setPop((x) => x + 1); if (!s.mood) mood('love'); };
  if (gone) return <p className="sc-gone sc">{gone}</p>;
  const menu = <More>
    <button type="button" onClick={() => setShare(true)}><Icon name="share" size={18} />Share</button>
    <button type="button" onClick={() => askWhy({ t: ad ? 'boost' : 'post', id: ad || p.id, onHide: setGone })}><Icon name="help" size={18} />{ad ? 'Why this advert?' : 'Why am I seeing this?'}</button>
    {!mine && user && !ad && <button type="button" onClick={need(async () => { await call('/feed/notes', { list: [{ t: 'post', id: p.id, a: 'hide' }] }); setGone('You will see less like this.'); })}><Icon name="close" size={18} />Show less like this</button>}
    {p.open && !mine && <button type="button" onClick={need(async () => { await call('/social/posts', { repostOf: p.id }); setNote('It is on your page now.'); })}><Icon name="swap" size={18} />Post it on my page</button>}
    {mine && !p.page && !p.group && <button type="button" onClick={need(async () => { const r = await call(`/social/posts/${p.id}/pin`); setNote(r.pinned ? 'This post stays on top of your page.' : 'It is not on top any more.'); })}><Icon name="pin" size={18} />{p.pinned ? 'Take from the top' : 'Keep on top of my page'}</button>}
    {(mine || has('admin')) && <button type="button" onClick={need(async () => { if (!window.confirm('Remove this post?')) return; await call(`/social/posts/${p.id}`, undefined, 'DELETE'); setGone('The post is removed.'); onChanged?.(); })}><Icon name="close" size={18} />Remove</button>}
    {!mine && <ReportButton type="post" id={p.id} name={p.body?.slice(0, 90)} className="" size={18} />}
  </More>;
  const sub = [p.pinned && 'Pinned', ago(at), p.place, p.feeling && `feeling ${p.feeling}`, p.group?.name, p.audience === 'followers' && 'Followers only'].filter(Boolean).join(' · ');
  const head = <Head to={to} who={{ id: f[1], name: p.user_name, photo: p.user_photo }} name={p.user_name} ok={p.user_verified} sub={sub} why={why} example={p.example} menu={menu} follow={!mine && following !== undefined && !following ? <Follow kind={f[0]} id={f[1]} on={following} /> : null} />;
  const k = KINDS[p.kind], card = !video && !pics.length && !p.poll && !p.original && p.body && p.body.length < 260, own = ['notice', 'tip', 'offer'].includes(p.kind) && !video && pics.length < 2;
  const body = own ? <div className={`pp-card k-${p.kind}`}><span className="pp-k"><Icon name={k[0]} size={18} />{k[1]}</span><p>{p.body}</p>{pics[0] && <Img src={pics[0]} alt="" seed={p.id} />}</div>
    : card ? <div className={`pp-card c${parseInt(short(p.id), 36) % 6}`}>{k && <span className="pp-k"><Icon name={k[0]} size={18} />{k[1]}</span>}<p className={p.body.length > 120 ? 'long' : ''}>{p.body}</p></div>
      : <>{!video && <Words text={p.body} />}{video ? <div className="sc-media"><Clip src={video.url} poster={poster} onDouble={twice} postId={p.id} clip={clipOfPost(p)} />{p.body && <p className="reel-t">{p.body.slice(0, 130)}</p>}</div> : pics.length > 0 && <div className="sc-media"><Shots list={pics} seed={p.id} onDouble={twice} /></div>}</>;
  const faces = Object.entries(s.moods).filter(([, x]) => x > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
  return (
    <article className={`sc is-post ${video ? 'reel' : ''}`} style={{ position: 'relative' }}>
      {head}{body}{pop > 0 && <span key={pop} className="sc-pop" aria-hidden="true"><Icon name="heart" size={96} /></span>}
      {p.poll && <Vote p={p} />}{p.original && <Original o={p.original} />}{p.repost && !p.original && <p className="og-x">The first post is not here any more.</p>}
      {showEvent && p.event_id && <Link className="sc-cta wide" to={`/events/${p.event_id}`}>{p.event_title || 'Open the event'}</Link>}
      {p.kind === 'hiring' && <Link className="sc-cta wide" to={to}>See the job</Link>}
      {(s.likes > 0 || s.comments > 0 || s.shares > 0) && <div className="sc-n"><span>{faces.map(([m]) => <i key={m}>{FEEL[m]?.[0]}</i>)}{s.likes > 0 && ` ${num(s.likes)}`}</span><span>{s.comments > 0 && <button type="button" onClick={() => setTalk(!talk)}>{many(s.comments, 'comment', 'comments')}</button>}{s.shares > 0 && ` · ${many(s.shares, 'share', 'shares')}`}</span></div>}
      <div className="sc-acts f4"><LikeButton mood={s.mood} onMood={mood} /><button type="button" className="sc-act" aria-expanded={talk} onClick={() => setTalk(!talk)}><Icon name="comment" size={21} />Comment</button><button type="button" className="sc-act" onClick={() => setShare(true)}><Icon name="share" size={21} />Share</button><button type="button" className={`sc-act sv ${s.saved ? 'on' : ''}`} aria-pressed={s.saved} aria-label={s.saved ? 'Saved' : 'Save for later'} onClick={need(async () => { const r = await call('/social/save', { kind: 'post', id: p.id, on: !s.saved }); setS((o) => ({ ...o, saved: r.saved ?? !o.saved })); })}><Icon name="star" size={21} /></button></div>
      {note && <p className="sc-cap" role="status">{note}</p>}
      {talk && <Talk post={p} onCount={(x) => setS((o) => ({ ...o, comments: Math.max(0, o.comments + x) }))} />}
      {share && <ShareSheet title={nice(p.user_name)} text={p.body?.slice(0, 120) || 'A post on Jamii'} url={url} onClose={() => setShare(false)} onShared={() => call(`/social/posts/${p.id}/share`).then((r) => setS((o) => ({ ...o, shares: r.shares ?? o.shares }))).catch(() => { })} />}
    </article>
  );
}

// ---------------- products, auctions, homes, services ----------------
function useSaved(id, first) { const { user } = useAuth(), [on, setOn] = useState(!!first); return [on, async (e) => { e.preventDefault(); e.stopPropagation(); if (!user) { askSignIn(); return; } try { setOn((await call(`/market/items/${id}/save`)).saved); } catch { /* stays as it was */ } }]; }
const SaveHeart = ({ id }) => { const [on, flip] = useSaved(id); return <button type="button" className={`pc-save ${on ? 'on' : ''}`} onClick={flip} aria-pressed={on} aria-label={on ? 'Saved' : 'Save'}><Icon name="heart" size={20} /></button>; };
/** The time that is left, every second. */
function Clock({ to, small }) {
  const [now, setNow] = useState(() => Date.now()); useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, Math.floor((new Date(to).getTime() - now) / 1000)), two = (x) => String(x).padStart(2, '0'), d = Math.floor(left / 86400), h = Math.floor((left % 86400) / 3600), m = Math.floor((left % 3600) / 60), x = left % 60, parts = d ? [[d, 'days'], [h, 'hours'], [m, 'min']] : [[h, 'hours'], [m, 'min'], [x, 'sec']];
  if (!left) return <div className={`clk over ${small ? 'small' : ''}`}>The time is up</div>;
  if (small) return <span className={`clk small ${left < 3600 ? 'hurry' : ''}`}>{d ? `${d}d ${h}h` : `${two(h)}:${two(m)}:${two(x)}`}</span>;
  return <div className={`clk ${left < 3600 ? 'hurry' : ''}`}><small>{left < 3600 ? 'Last hour' : 'Ends in'}</small>{parts.map(([v, t]) => <span key={t}><b>{two(v)}</b><small>{t}</small></span>)}</div>;
}
const per = (d) => (d.price_unit ? <small> {d.price_unit}</small> : null);
const Seller = ({ d, label, to }) => <div className="pc-foot"><Link className="pc-shop" to={`/market/shop/${d.shop_id}`}><Face p={{ id: d.shop_id, name: d.shop_name, photo: d.shop_logo }} size={34} /><span><b>{nice(d.shop_name)}{d.shop_verified && <VerifiedTick size={13} />}</b><small>{[d.example && 'Example', d.area].filter(Boolean).join(' · ')}</small></span></Link><Link className="sc-cta fill" to={to}>{label}</Link></div>;
function ItemUnit({ d }) {
  const to = `/market/item/${d.id}`, a = d.auction, pics = d.images?.length ? d.images : [d.image];
  if (a) return <article className="sc pc au"><div className="pc-pic"><Link to={to}><Shots list={pics.slice(0, 1)} seed={d.id} /></Link></div>{a.status === 'live' ? <Clock to={a.ends_at} /> : <div className="clk"><small>Starts {when(a.starts_at)}</small></div>}<div className="pc-main"><Link className="pc-title" to={to}>{d.title}</Link><div className="au-bid"><span><small>{a.top_bid ? 'Highest bid' : 'Starts at'}</small><b>{kes(a.top_bid ?? a.start_price)}</b></span><span><small>Bids</small><b>{num(a.bids)}</b></span></div></div><Seller d={d} label="Bid" to={to} /></article>;
  if (d.kind === 'rental') return <article className="sc pc ho"><div className="pc-pic"><Link to={to}><Shots list={pics} seed={d.id}><span className="ho-t"><b>{kes(d.price)}{per(d)}</b><span>{d.title}</span>{d.area && <span><Icon name="mapPin" size={14} /> {d.area}</span>}</span></Shots></Link><SaveHeart id={d.id} /></div><Seller d={d} label="See it" to={to} /></article>;
  if (d.kind === 'service') return <article className="sc pc sv"><Link className="sv-in" to={to}><Img src={d.image} alt="" seed={d.id} /><span><small>Service</small><b>{d.title}</b><span className="sv-p">{kes(d.price)}{per(d)}</span>{d.rating && <small><Icon name="star" size={14} className="gold" /> {d.rating} ({num(d.reviews)})</small>}</span></Link><Seller d={d} label="Book" to={to} /></article>;
  return (
    <article className="sc pc"><div className="pc-pic"><Link to={to}><Shots list={pics} seed={d.id} /></Link>{d.off_pct >= 5 ? <span className="pc-off">-{d.off_pct}%</span> : d.condition === 'used' && <span className="pc-off dark">Second hand</span>}<SaveHeart id={d.id} /></div>
      <div className="pc-main"><span className="pc-price"><b>{kes(d.price)}</b>{d.was_price && <s>{kes(d.was_price)}</s>}{per(d)}</span><Link className="pc-title" to={to}>{d.title}</Link>
        <span className="pc-facts">{d.endorsements > 0 && <span className="pc-endorsed"><Icon name="verified" size={15} /> Endorsed by <b>{num(d.endorsements)}</b></span>}{d.sold > 0 && <span>{num(d.sold)} sold</span>}{d.stock > 0 && d.stock <= 3 && <span>Only {d.stock} left</span>}{d.distance_km != null && <span>{d.distance_km} km away</span>}</span></div>
      <Seller d={d} label={d.example ? 'Look' : 'Buy'} to={to} /></article>
  );
}

// ---------------- events, jobs, trips, TV, video ----------------
const DayBox = ({ d }) => <span className="ev-day"><small>{day(d, { month: 'short' })}</small><b>{day(d, { day: 'numeric' })}</b><small>{day(d, { weekday: 'short' })}</small></span>;
const entry = (d) => (d.price > 0 ? `From ${kes(d.price)}` : 'Free');
function EventUnit({ d }) {
  const [share, setShare] = useState(false), to = `/events/${d.id}`;
  return (
    <article className="sc ev"><Link className="ev-pic" to={to}><Img src={d.cover_url} alt="" seed={d.id} /><span className="ev-when">{entry(d)}</span></Link><div className="ev-cut" aria-hidden="true" />
      <Link className="ev-t" to={to}><DayBox d={d.starts_at} /><span><b>{d.title}</b><small>{[new Date(d.starts_at).toLocaleTimeString('en-KE', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Nairobi' }), d.venue].filter(Boolean).join(', ')}</small><small>{[d.example && 'Example', d.host && `By ${nice(d.host)}`].filter(Boolean).join(' · ')}</small></span></Link>
      <div className="sc-acts">{d.going > 0 && <span className="sc-going"><Icon name="users" size={17} />{many(d.going, 'person is going', 'people are going')}</span>}<button type="button" className="sc-act" onClick={() => setShare(true)} aria-label="Share"><Icon name="share" size={20} /></button><Link className="sc-cta fill" to={to}>{d.price > 0 ? 'Get a ticket' : 'Join'}</Link></div>
      {share && <ShareSheet title={d.title} text={d.title} url={`${location.origin}${to}`} onClose={() => setShare(false)} />}</article>
  );
}
const JOB = { full_time: 'Full time', part_time: 'Part time', contract: 'Contract', internship: 'Internship', gig: 'One job' };
const JobUnit = ({ d }) => <article className="sc jb"><Link className="jb-in" to={`/jobs/${d.id}`}><span className="jb-top"><Icon name="briefcase" size={17} />{nice(d.company)}{d.example && <span className="sc-ex">Example</span>}</span><b>{d.title}</b><span className="jb-facts"><span>{JOB[d.job_type] || d.job_type}</span>{d.location && <span><Icon name="mapPin" size={15} /> {d.location}</span>}</span>{d.pay && <span className="jb-pay">{d.pay}</span>}</Link></article>;
const TRIP = { bus: 'bus', shuttle: 'van', matatu: 'van', train: 'train', ferry: 'ship', flight: 'plane' };
const TripUnit = ({ d }) => <article className="sc tp" style={{ '--b': d.color || '#0F766E' }}><Link to={`/getgo/trip/${d.id}`}><div className="tp-way"><span><small>From</small><b>{d.from_town}</b></span><i><Icon name={TRIP[d.kind] || 'bus'} size={22} /></i><span><small>To</small><b>{d.to_town}</b></span></div><div className="tp-end"><span><b>{kes(d.price)}</b><br /><small>{d.operator}, {when(d.departs_at)}</small></span><span className="sc-cta fill">Choose a seat</span></div></Link></article>;
function VideoUnit({ u, d }) {
  const { user } = useAuth(), to = `/live/v/${d.id}`, who = d.channel_id ? `/live/c/${d.channel_id}` : `/onea/u/${d.user_id}`, direct = /^https:.*\.(mp4|webm|mov)(\?|$)/i.test(d.media_url || ''), [like, setLike] = useState({ on: false, n: d.likes }), [share, setShare] = useState(false), name = d.channel_name || d.host_name;
  return (
    <article className="sc is-post reel" style={{ position: 'relative' }}><Head to={who} who={{ id: d.channel_id || d.user_id, name, photo: d.channel_logo || d.host_photo }} name={name} ok={d.host_verified} sub={`${num(d.views)} views`} why={u.why} menu={<WhyMenu t="video" id={d.id} />} example={d.example} follow={<Follow kind={d.channel_id ? 'ch' : 'u'} id={d.channel_id || d.user_id} on={d.following} />} />
      <div className="sc-media">{direct ? <Clip src={d.media_url} poster={d.cover_url} clip={clipOfVideo(d)} /> : <Link className="sc-poster" to={to}><Img src={d.cover_url} alt="" seed={d.id} /><span className="sc-play"><Icon name="play" size={26} /></span></Link>}<Link className="reel-t" to={to}>{d.title}</Link></div>
      <div className="sc-acts"><button type="button" className={`sc-act like ${like.on ? 'on' : ''}`} aria-pressed={like.on} onClick={async () => { if (!user) { askSignIn(); return; } try { const r = await call(`/live/videos/${d.id}/like`); setLike({ on: r.liked, n: r.likes }); } catch { /* stays */ } }}><Icon name="heart" size={22} />{like.n > 0 && num(like.n)}</button><Link className="sc-act" to={to}><Icon name="comment" size={21} />Comment</Link><button type="button" className="sc-act" onClick={() => setShare(true)}><Icon name="share" size={21} />Share</button></div>
      {share && <ShareSheet title={d.title} text={d.title} url={`${location.origin}${to}`} onClose={() => setShare(false)} />}</article>
  );
}
const LiveUnit = ({ u, d }) => { const to = `/live/s/${d.id}`, name = d.channel_name || d.host_name; return <article className="sc is-post reel" style={{ position: 'relative' }}><Head to={to} who={{ id: d.user_id, name, photo: d.channel_logo }} name={name} ok={d.host_verified} sub={`Live, ${num(d.viewers)} watching`} why={u.why} example={d.example} menu={<WhyMenu t="live" id={d.id} />} /><div className="sc-media"><Link className="sc-poster" to={to}><Img src={d.cover_url} alt="" seed={d.id} /><span className="sc-play"><Icon name="play" size={26} /></span></Link><Link className="reel-t" to={to}>{d.title}</Link></div><div className="sc-acts"><Link className="sc-cta fill" to={to}>Watch live</Link></div></article>; };
function TvUnit({ u, d }) {
  const [on, setOn] = useState(false), to = `/live/c/${d.id}`;
  return <article className="sc"><Head to={to} who={{ id: d.id, name: d.name, photo: d.logo_url }} name={d.name} ok sub="TV, live now" why={u.why} menu={<WhyMenu t="tv" id={d.id} />} follow={<Follow kind="ch" id={d.id} on={d.following} />} /><div className="sc-media sc-tv" style={{ '--b': d.brand_color || '#15213B', position: 'relative' }}>{on && hasTv({ kind: 'tv', ...d }) ? <Picture t={{ item: tvItem({ kind: 'tv', ...d }), sound: true }} /> : <button type="button" onClick={() => setOn(true)} aria-label={`Watch ${d.name}`}><Mark c={d} size={64} /><span className="sc-play"><Icon name="play" size={26} /></span></button>}</div><div className="sc-acts"><Link className="sc-cta fill" to={to}>Open the station</Link></div></article>;
}

// ---------------- rows ----------------
const ItemSmall = ({ x }) => <Link className="rw-item" to={`/market/item/${x.id}`}><Img src={x.image} alt="" seed={x.id} />{x.off_pct >= 5 && <span className="pc-off">-{x.off_pct}%</span>}<b>{kes(x.auction ? x.auction.top_bid ?? x.auction.start_price : x.price)}</b><small>{x.title}</small></Link>;
const Tile = ({ x, big }) => <Link className={`tl ${big ? 'big' : ''}`} to={`/market/item/${x.id}`}><Img src={x.image} alt="" seed={x.id} />{x.off_pct >= 5 && <span className="pc-off">-{x.off_pct}%</span>}<span className="tl-t"><b>{kes(x.price)}</b><span>{x.title}</span><small>{nice(x.shop_name)}</small></span></Link>;
const PageSmall = ({ x }) => { const [on, flip] = useFollow('shop', x.id, x.following); return <article className="rw-page"><Link to={`/market/shop/${x.id}`}><Img className="rw-cover" src={x.cover_url} alt="" seed={`${x.id}c`} /><Face p={{ id: x.id, name: x.name, photo: x.logo_url }} size={54} /><b>{nice(x.name)}</b><small>{x.followers > 0 ? many(x.followers, 'follower', 'followers') : x.area || 'On Jamii'}</small></Link><button type="button" className={`btn ${on ? 'on' : ''}`} onClick={flip} aria-pressed={on}>{on ? 'Following' : 'Follow'}</button></article>; };
const PersonSmall = ({ x }) => { const [on, flip] = useFollow('u', x.id, x.following); return <article className="rw-page ppl"><Link to={`/onea/u/${x.id}`}><Face p={x} size={74} /><b>{nice(x.name)}</b><small>{x.headline || 'On Jamii'}</small></Link><button type="button" className={`btn ${on ? 'on' : ''}`} onClick={flip} aria-pressed={on}>{on ? 'Following' : 'Follow'}</button></article>; };
const PostSmall = ({ x }) => { const pic = x.media.find((m) => m.type !== 'video')?.url; return <Link className={`rw-post ${pic ? 'pic' : ''}`} to={`/onea/p/${x.id}`}>{pic && <Img src={pic} alt="" seed={x.id} />}<span className="rw-post-t"><span>{x.body || 'A photo'}</span><small>{nice(x.user_name)}{x.likes > 0 && `, ${many(x.likes, 'like', 'likes')}`}</small></span></Link>; };
const Trend = ({ items }) => { const [a, ...b] = items; return <><Link className="hr" to={a.to}><Img src={a.image} alt="" seed={a.id} /><i>1</i><span className="hr-t"><small>{a.kind}</small><b>{a.title}</b><span>{[nice(a.by), a.sub].filter(Boolean).join(', ')}</span></span></Link><ol className="rw-rank">{b.map((x, i) => <li key={x.id}><Link to={x.to}><i>{i + 2}</i><span className="grow"><b>{x.title}</b><small>{[x.kind, x.sub].filter(Boolean).join(', ')}</small></span>{x.image && <Img src={x.image} alt="" seed={x.id} />}</Link></li>)}</ol></>; };
function Reels({ items }) { const [at, setAt] = useState(-1); return <><div className="rw-track">{items.map((x, i) => <button key={x.key || x.id} type="button" className="rw-reel" style={{ border: 0, padding: 0, textAlign: 'left' }} onClick={() => setAt(i)}><Img src={x.cover ?? x.cover_url} alt="" seed={x.id} /><Icon name="play" size={20} /><span><b>{x.title}</b><small>{nice(x.name ?? x.channel_name ?? x.host_name)}</small></span></button>)}</div>{at >= 0 && <ClipsPlayer list={items} start={at} onClose={() => setAt(-1)} />}</>; }
function Row({ d }) {
  const l = d.items || [], track = (fn) => <div className="rw-track">{l.map(fn)}</div>; if (!l.length) return null;
  const inside = {
    hero: () => <Trend items={l} />, pages: () => track((x) => <PageSmall key={x.id} x={x} />), people: () => track((x) => <PersonSmall key={x.id} x={x} />), posts: () => track((x) => <PostSmall key={x.id} x={x} />), reels: () => <Reels items={l} />,
    grid: () => <div className="gr">{l.slice(0, 4).map((x) => <Tile key={x.id} x={x} />)}</div>, mosaic: () => <div className="gr mo">{l.slice(0, 5).map((x, i) => <Tile key={x.id} x={x} big={i === 0} />)}</div>,
    deals: () => track((x) => <Link key={x.id} className="dl" to={`/market/item/${x.id}`}><Img src={x.image} alt="" seed={x.id} /><span className="dl-t"><span>{x.title}</span><b>{kes(x.price)}</b>{x.was_price && <><s>{kes(x.was_price)}</s><small>You save {kes(x.was_price - x.price)}</small></>}</span></Link>),
    auctions: () => track((x) => <Link key={x.id} className="dl ac" to={`/market/item/${x.id}`}><Img src={x.image} alt="" seed={x.id} />{x.auction?.status === 'live' && <Clock to={x.auction.ends_at} small />}<span className="dl-t"><span>{x.title}</span><b>{kes(x.auction?.top_bid ?? x.auction?.start_price ?? x.price)}</b><small>{many(x.auction?.bids || 0, 'bid', 'bids')}</small></span></Link>),
    homes: () => track((x) => <Link key={x.id} className="dl" to={`/market/item/${x.id}`}><Img src={x.image} alt="" seed={x.id} /><span className="dl-t"><span>{x.title}</span><b>{kes(x.price)}</b><small>{x.area || x.price_unit}</small></span></Link>),
    events: () => track((x) => <Link key={x.id} className="hm-ev" to={`/events/${x.id}`}><Img src={x.cover_url} alt="" seed={x.id} /><span className="hm-ev-day"><b>{day(x.starts_at, { day: 'numeric' })}</b>{day(x.starts_at, { month: 'short' })}</span><span className="hm-ev-t"><b>{x.title}</b><span>{x.venue}</span></span></Link>),
    agenda: () => <div className="ag">{l.slice(0, 5).map((x) => <Link key={x.id} to={`/events/${x.id}`}><DayBox d={x.starts_at} /><span className="grow"><b>{x.title}</b><small>{[x.venue, entry(x)].filter(Boolean).join(', ')}</small></span><Img src={x.cover_url} alt="" seed={x.id} /></Link>)}</div>,
    jobs: () => track((x) => <Link key={x.id} className="rw-job" to={`/jobs/${x.id}`}><span className="rw-bus" style={{ background: '#15213B' }}><Icon name="briefcase" size={18} /></span><b>{x.title}</b><small>{nice(x.company)}</small>{x.pay && <span className="rw-pay">{x.pay}</span>}</Link>),
    trips: () => track((x) => <Link key={x.id} className="rw-job" to={`/getgo/trip/${x.id}`}><span className="rw-bus" style={{ '--b': x.color || '#0F766E', background: x.color || '#0F766E' }}><Icon name={TRIP[x.kind] || 'bus'} size={18} /></span><b>{x.from_town} to {x.to_town}</b><small>{when(x.departs_at)}</small><span className="rw-pay">{kes(x.price)}</span></Link>),
    groups: () => track((x) => <Link key={x.id} className="rw-grp" to={`/onea/g/${x.id}`}><Img src={x.cover_url} alt="" seed={x.id} /><span><b>{x.name}</b><small>{many(x.members, 'member', 'members')}</small></span></Link>),
    videos: () => track((x) => <Link key={x.id} className="rw-reel" to={`/live/v/${x.id}`}><Img src={x.cover_url} alt="" seed={x.id} /><Icon name="play" size={20} /><span><b>{x.title}</b><small>{num(x.views)} views</small></span></Link>),
  }[d.look] || (() => track((x) => <ItemSmall key={x.id} x={x} />));
  return <section className={`sc rw ${d.look === 'hero' ? 'rw-rank' : ''}`}><div className="rw-h"><div><h3>{d.title}</h3>{d.sub && <small>{d.sub}</small>}</div>{d.to && <Link className="link small" to={d.to}>See all</Link>}</div>{inside()}</section>;
}

// ---------------- one card of the feed, whatever it is ----------------
function Boost({ d }) {
  const [gone, setGone] = useState(''); if (gone) return <p className="sc-gone sc">{gone}</p>;
  const go = /^https:/.test(d.to) ? { href: d.to, target: '_blank', rel: 'noopener noreferrer' } : null, inner = <>{d.image && <Img src={d.image} alt="" seed={d.id} />}<span className="bst-t"><span><b>{d.title}</b>{d.text && <small>{d.text}</small>}{d.price != null && <em>{kes(d.price)}{d.was > d.price && <s>{kes(d.was)}</s>}</em>}</span><i style={{ fontStyle: 'normal', display: 'inline-grid', placeItems: 'center' }}>{d.button}</i></span></>;
  return <article className="sc bst"><Head to={d.by.to} who={d.by} name={d.by.name} ok={d.by.verified} sub="Advert" example={d.example} menu={<WhyMenu t="boost" id={d.id} onHide={setGone} />} />{go ? <a className="bst-in" {...go}>{inner}</a> : <Link className="bst-in" to={d.to}>{inner}</Link>}</article>;
}
export function Unit({ u }) {
  const d = u.data; if (!d) return null;
  switch (u.type) {
    case 'post': return <PostCard p={d} why={u.why} following={!!d.following} showEvent={!!d.event_id} />;
    case 'item': return <ItemUnit d={d} />;
    case 'event': return <EventUnit d={d} />;
    case 'video': return <VideoUnit u={u} d={d} />;
    case 'live': return <LiveUnit u={u} d={d} />;
    case 'tv': return <TvUnit u={u} d={d} />;
    case 'job': return <JobUnit d={d} />;
    case 'trip': return <TripUnit d={d} />;
    case 'row': return <Row d={d} />;
    case 'head': return <h2 className="fd-head">{d.title}</h2>;
    case 'boost': return <Advert id={d.id}>{d.post ? <PostCard p={d.post} ad={d.id} why="Advert" /> : <Boost d={d} />}</Advert>;
    case 'ad': return <Link className="sc sc-ad" to={d.to}><Img src={d.image} alt="" seed={d.id} /><span className="sc-ad-t"><b>{d.title}</b><small>{d.sub || 'Advert'}</small></span></Link>;
    case 'promo': return <section className="sc sc-promo" style={{ '--b': d.color || '#15213B' }}><b>{d.title}</b><span>{d.sub || d.text}</span><Link className="sc-cta" to={d.to}>{d.cta || d.button || 'Open'}</Link></section>;
    case 'note': return <Link className="sc sc-note" to={d.to}><span><Icon name={d.icon || 'bell'} size={24} /></span><span className="grow"><b>{d.title}</b><small>{d.sub}</small></span><Icon name="chevron" size={18} /></Link>;
    default: return null;
  }
}

// ---------------- the feed on Home ----------------
const TABS = [['all', 'For you'], ['following', 'Following'], ['trending', 'Trending'], ['videos', 'Videos'], ['companies', 'Companies'], ['schools', 'Schools'], ['events', 'Events'], ['market', 'Market'], ['jobs', 'Jobs']];
const SEEN = 'tt_feed_seen', seenList = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch { return []; } };
const sawIt = (key) => { const k = short(key), l = seenList(); if (!l.includes(k)) try { localStorage.setItem(SEEN, JSON.stringify([...l, k].slice(-260))); } catch { /* private mode */ } };
function Seen({ k, children }) { const ref = useRef(null); useEffect(() => { let t = 0; const io = new IntersectionObserver(([e]) => { clearTimeout(t); if (e.isIntersecting) t = setTimeout(() => { sawIt(k); io.disconnect(); }, 1200); }, { threshold: 0.4 }); if (ref.current) io.observe(ref.current); return () => { clearTimeout(t); io.disconnect(); }; }, [k]); return <div ref={ref} className="sc-wrap">{children}</div>; }
function Side() {
  const { user } = useAuth(), [wide] = useState(() => window.matchMedia?.('(min-width: 1100px)').matches), [d, setD] = useState(null); useEffect(() => { if (wide) api('/feed/side').then(setD).catch(() => { }); }, [wide, user?.id]);
  if (!d) return null;
  return <aside className="fd-side">{d.trending.length > 1 && <section className="sc rw rw-rank"><div className="rw-h"><h3>Trending now</h3></div><ol className="rw-rank">{d.trending.map((x, i) => <li key={x.id}><Link to={x.to}><i>{i + 1}</i><span className="grow"><b>{x.title}</b><small>{[x.kind, x.sub].filter(Boolean).join(', ')}</small></span></Link></li>)}</ol></section>}
    {d.pages.length > 0 && <section className="sc fd-pages"><h3>Pages to follow</h3>{d.pages.map((s) => <div key={s.id}><Link to={`/market/shop/${s.id}`}><Face p={{ id: s.id, name: s.name, photo: s.logo_url }} size={40} /><span><b>{nice(s.name)}</b><small>{s.area || 'On Jamii'}</small></span></Link><Follow kind="shop" id={s.id} on={s.following} /></div>)}</section>}</aside>;
}
/** slots: { 4: something } stands after the fourth card. */
export function HomeFeed({ slots = {}, foot, first = 'all' }) {
  const { user } = useAuth(), [tab, setTab] = useState(first), [s, setS] = useState({ items: [], page: 0, end: false }), [busy, setBusy] = useState(false), [err, setErr] = useState(''), seed = useRef(Math.floor(Math.random() * 9e5)), old = useRef(''), run = useRef(0), end = useRef(null);
  const more = useCallback(async (from) => {
    const mine = ++run.current; setBusy(true); setErr(''); if (!from.page) old.current = seenList().slice(-200).join('.');
    try { const r = await api(`/feed/home?tab=${tab}&page=${from.page}&s=${seed.current}${old.current ? `&seen=${old.current}` : ''}`); if (mine !== run.current) return; const have = new Set(from.items.map((x) => x.key)); setS({ items: [...from.items, ...r.items.filter((x) => !have.has(x.key))], page: from.page + 1, end: r.end }); } catch (e) { if (mine === run.current) setErr(e.message); } finally { if (mine === run.current) setBusy(false); }
  }, [tab]);
  useEffect(() => { setS({ items: [], page: 0, end: false }); more({ items: [], page: 0 }); }, [more, user?.id]);
  useEffect(() => { if (busy || s.end || err || !s.page || !end.current) return undefined; const io = new IntersectionObserver(([e]) => e.isIntersecting && more(s), { rootMargin: '1200px' }); io.observe(end.current); return () => io.disconnect(); }, [busy, s, err, more]);
  const out = []; s.items.forEach((u, i) => { if (i % 12 === 6) out.push(<AdSlot key={`ad${i}`} place="feed" />); out.push(<Seen key={u.key} k={u.key}><Unit u={u} /></Seen>); if (tab === 'all' && slots[i + 1]) out.push(<div key={`slot${i}`}>{slots[i + 1]}</div>); });
  return (
    <section className="fd" aria-label="Feed"><div className="fd-main">
      <div className="fd-tabs" role="tablist" aria-label="What to show">{TABS.filter(([k]) => k !== 'following' || user).map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { if (tab !== k) { run.current++; setTab(k); } }}>{t}</button>)}</div>
      {out}
      {tab === 'all' && s.end && Object.entries(slots).filter(([k]) => Number(k) > s.items.length).map(([k, x]) => <div key={k}>{x}</div>)}
      {busy && [0, 1].map((i) => <div key={i} className="sc sc-wait" aria-hidden="true"><i /><i /><i /></div>)}
      {err && <div className="sc sc-end"><b>The feed did not load</b><p>{err}</p><button type="button" className="btn btn-primary" onClick={() => more(s)}>Try again</button></div>}
      {s.end && !busy && <div className="sc sc-end"><b>{s.items.length ? 'You have seen everything here' : tab === 'following' ? 'Follow people and pages' : 'Nothing here yet'}</b><p>{s.items.length ? 'Come back later for more.' : tab === 'following' ? 'What they post comes here.' : 'Come back soon.'}</p></div>}
      <div ref={end} />{foot}
    </div><Side /></section>
  );
}

// ---------------- full-screen clips ----------------
/** Videos from Live and posts with a video, in one shape for the player. */
/** A post (as GET /social/posts returns it) for the full-screen player; null when it has no video. */
export function clipOfPost(p) {
  const v = p?.media?.find((m) => m.type === 'video'); if (!v) return null;
  return { key: `p${p.id}`, kind: 'post', id: p.id, title: p.body || '', src: v.url, cover: p.media.find((m) => m.type !== 'video')?.url || null, name: nice(p.user_name), verified: p.user_verified,
    who: { id: p.page?.id || p.user_id, name: nice(p.user_name), photo: p.user_photo }, profile: p.page ? `/market/shop/${p.page.id}` : `/onea/u/${p.user_id}`, to: `/onea/p/${p.id}`,
    likes: p.likes, liked: p.liked, saved: p.saved, comments: p.comments, views: p.views || 0, example: p.example, mine: false, follow: { kind: p.page ? 'shop' : 'u', id: p.page?.id || p.user_id, on: false },
    sound: p.sound || null, noDownload: !!p.no_download, credit: p.video_of || null, repostOf: p.video_of ? { video: p.video_of.id } : { post: p.original?.id || p.id } };
}
/** A Jamii Live video for the full-screen player; null when it cannot play here. */
export function clipOfVideo(v) {
  if (!v || v.kind === 'podcast' || !/^https:.*\.(mp4|webm|mov)(\?|$)/i.test(v.media_url || '')) return null;
  return { key: `v${v.id}`, kind: 'v', id: v.id, title: v.title, src: v.media_url, cover: v.cover_url, name: nice(v.channel_name || v.host_name), verified: v.host_verified,
    who: { id: v.channel_id || v.user_id, name: v.channel_name || v.host_name, photo: v.channel_logo || v.host_photo }, profile: v.channel_id ? `/live/c/${v.channel_id}` : `/onea/u/${v.user_id}`, to: `/live/v/${v.id}`,
    likes: v.likes, liked: false, views: v.views, example: !!v.example, follow: { kind: v.channel_id ? 'ch' : 'u', id: v.channel_id || v.user_id, on: false },
    sound: v.sound || null, noDownload: !!v.no_download, repostOf: { video: v.id } };
}
export const asClips = (videos = [], posts = []) => [
  ...posts.map((c) => ({ sound: c.sound || null, noDownload: !!c.no_download, repostOf: { post: c.id }, key: `p${c.id}`, kind: 'post', id: c.id, title: c.title, src: c.media_url, cover: c.cover_url, name: nice(c.name), who: { id: c.page_id || c.user_id, name: nice(c.name), photo: c.photo }, profile: c.page_id ? `/market/shop/${c.page_id}` : `/onea/u/${c.user_id}`, to: `/onea/p/${c.id}`, likes: c.likes, liked: c.liked, views: 0, example: c.example, follow: { kind: c.page_id ? 'shop' : 'u', id: c.page_id || c.user_id, on: false } })),
  ...videos.filter((v) => v.kind !== 'podcast' && /^https:.*\.(mp4|webm|mov)(\?|$)/i.test(v.media_url || '')).map((v) => ({ sound: v.sound || null, noDownload: !!v.no_download, repostOf: { video: v.id }, key: `v${v.id}`, kind: 'v', id: v.id, title: v.title, src: v.media_url, cover: v.cover_url, name: nice(v.channel_name || v.host_name), verified: v.host_verified, who: { id: v.channel_id || v.user_id, name: v.channel_name || v.host_name, photo: v.channel_logo }, profile: v.channel_id ? `/live/c/${v.channel_id}` : `/onea/u/${v.user_id}`, to: `/live/v/${v.id}`, likes: v.likes, liked: false, views: v.views, example: !!v.example, follow: { kind: v.channel_id ? 'ch' : 'u', id: v.channel_id || v.user_id, on: false } })),
];
/**
 * Save a video to the phone with a small "Jamii · @name" mark and the sound's name, like Reels and TikTok downloads.
 * It plays once (silently) while it is saved. If the phone cannot do it, the plain file is saved instead.
 */
const recType = () => ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
const fileName = (x, ext) => `${(nice(x.name) || 'jamii').replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'jamii'} - Jamii.${ext}`;
async function plainSave(x) { const b = await (await fetch(x.src)).blob(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fileName(x, b.type.includes('webm') ? 'webm' : 'mp4'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
export async function saveVideo(x, onProgress) {
  const type = recType();
  if (!type || !HTMLCanvasElement.prototype.captureStream) return plainSave(x);
  const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.src = x.src; v.playsInline = true; v.preload = 'auto';
  await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = no; });
  const W = v.videoWidth || 720, H = v.videoHeight || 1280, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  let ac, rec;
  try {
    ac = new AudioContext(); const srcNode = ac.createMediaElementSource(v), dest = ac.createMediaStreamDestination(); srcNode.connect(dest);
    const stream = new MediaStream([...c.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]), parts = [];
    rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 5_000_000 }); rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const fs = Math.round(Math.min(W, H) * 0.038), mark = `Jamii · ${nice(x.name)}`, snd = x.sound ? `♪ ${x.sound.title}` : '';
    const draw = () => {
      g.drawImage(v, 0, 0, W, H); g.font = `700 ${fs}px Poppins, Arial, sans-serif`; g.textBaseline = 'bottom'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = fs * 0.4; g.fillStyle = 'rgba(255,255,255,.92)';
      const y = (v.currentTime % 8 < 4) ? H * 0.12 : H * 0.92; g.fillText(mark, fs, y); if (snd) { g.font = `500 ${Math.round(fs * 0.8)}px Poppins, Arial, sans-serif`; g.fillText(snd, fs, y + fs * 1.1 > H ? y - fs * 1.2 : y + fs * 1.1); }
      g.shadowBlur = 0; onProgress?.(v.duration ? v.currentTime / v.duration : 0); if (!v.ended) requestAnimationFrame(draw);
    };
    const done = new Promise((ok) => { rec.onstop = ok; });
    rec.start(500); await v.play(); draw();
    await new Promise((ok) => { v.onended = ok; });
    rec.stop(); await done;
    const blob = new Blob(parts, { type: type.split(';')[0] }), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileName(x, type.includes('mp4') ? 'mp4' : 'webm'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  } catch { await plainSave(x); }
  finally { try { ac?.close(); } catch { /* closed */ } }
}

const REEL_PREFS = 'tt_reel_prefs';
const reelPrefs = () => { try { return { speed: 1, auto: false, captions: false, ...JSON.parse(localStorage.getItem(REEL_PREFS) || '{}') }; } catch { return { speed: 1, auto: false, captions: false }; } };
const setReelPrefs = (p) => { try { localStorage.setItem(REEL_PREFS, JSON.stringify(p)); } catch { /* private mode */ } };
const fmtT = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function One({ x, on, near, onEnd, onGone }) {
  const [prefs, setPrefs] = useState(reelPrefs), [more, setMore] = useState(false), [fast, setFast] = useState(false), [len, setLen] = useState(0), hold = useRef(null), held = useRef(false);
  const [reposted, setReposted] = useState(false);
  const { user } = useAuth(), v = useRef(null), [loud, flip] = useSound(), [stop, setStop] = useState(false), [at, setAt] = useState(0), [bad, setBad] = useState(false), [all, setAll] = useState(false), [like, setLike] = useState({ on: !!x.liked, n: x.likes || 0 }), [saved, setSaved] = useState(!!x.saved), [share, setShare] = useState(false), [pop, setPop] = useState(0), [fol, toggle] = useFollow(x.follow?.kind, x.follow?.id, x.follow?.on), tap = useRef(0);
  useEffect(() => { const el = v.current; if (!el) return; if (on && !stop) el.play().catch(() => setStop(true)); else el.pause(); }, [on, stop, near]);
  useEffect(() => { if (v.current) v.current.muted = !loud; }, [loud, near]);
  useEffect(() => { if (v.current) v.current.playbackRate = fast ? 2 : prefs.speed; }, [prefs.speed, fast, near]);
  useEffect(() => { if (!on || x.kind === 'ad') return undefined; const t = setTimeout(() => call(`/social/reels/${x.kind === 'post' ? 'post' : 'v'}/${x.id}/seen`).catch(() => { }), 2500); return () => clearTimeout(t); }, [on, x.kind, x.id]);
  if (x.kind === 'ad') return <section className="cp-one">{x.ad.image && <div className="rl-v"><Img src={x.ad.image} alt="" seed={x.id} /></div>}<div className="cp-t"><div className="cp-who"><span>{nice(x.ad.by?.name)}</span><small>Advert</small></div><p>{x.ad.title}</p><Link className="swp-open" to={x.ad.to}>{x.ad.button}</Link></div></section>;
  const need = (fn) => async () => { if (!user) { askSignIn(); return; } try { await fn(); } catch { /* stays */ } };
  const heart = need(async () => { const r = await call(x.kind === 'post' ? `/social/posts/${x.id}/like` : `/live/videos/${x.id}/like`, x.kind === 'post' && !like.on ? { mood: 'love' } : {}); setLike({ on: r.liked, n: r.likes }); });
  const press = () => { if (held.current) { held.current = false; return; } const now = Date.now(); if (now - tap.current < 320) { tap.current = 0; setStop(false); setPop((p) => p + 1); if (!like.on) heart(); return; } tap.current = now; setStop((s) => !s); };
  return (
    <section className="cp-one">
      <div className="rl-v" onClick={press} role="presentation" onPointerDown={() => { clearTimeout(hold.current); hold.current = setTimeout(() => { held.current = true; setFast(true); }, 420); }} onPointerUp={() => { clearTimeout(hold.current); setFast(false); }} onPointerLeave={() => { clearTimeout(hold.current); setFast(false); }} onContextMenu={(e) => e.preventDefault()}>{x.cover && <span className="rl-bg" style={{ backgroundImage: `url("${x.cover}")` }} />}{ytEmbed(x.src, true) ? <iframe referrerPolicy="strict-origin-when-cross-origin" className="rl-yt" title="YouTube reel" src={ytEmbed(x.src, true)} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen /> : near && !bad ? <video ref={v} src={x.src} poster={x.cover || undefined} muted={!loud} loop={!prefs.auto} playsInline preload={on ? 'auto' : 'metadata'} onTimeUpdate={(e) => setAt(e.currentTarget.currentTime / (e.currentTarget.duration || 1))} onLoadedMetadata={(e) => setLen(e.currentTarget.duration || 0)} onEnded={() => onEnd?.()} onError={() => setBad(true)} /> : <Img src={x.cover} alt="" seed={x.id} />}{stop && <span className="rl-p" style={{ display: 'grid', placeItems: 'center' }}><Icon name="play" size={34} /></span>}{bad && <span className="rl-s">This video is not available</span>}<i className="rl-l" style={{ width: `${at * 100}%` }} /></div>
      {pop > 0 && <span key={pop} className="sc-pop" aria-hidden="true"><Icon name="heart" size={110} /></span>}
      {fast && <span className="rl-fast">2× speed</span>}
      {prefs.captions && x.title && <span className="rl-cap">{x.title}</span>}
      {len > 0 && on && <input className="rl-scrub" type="range" min={0} max={1000} value={Math.round(at * 1000)} aria-label={`Position ${fmtT(at * len)} of ${fmtT(len)}`} onChange={(e) => { if (v.current) v.current.currentTime = (e.target.value / 1000) * len; }} />}
      <button type="button" className="rl-q" onClick={flip} aria-pressed={loud}><Icon name="volume" size={18} /> {loud ? 'Sound on' : 'Sound off'}</button>
      {x.sound && <Link className="rl-snd" to={`/sounds/${x.sound.id}`}><span className="rl-disc" aria-hidden>♪</span><span className="rl-snd-t">{x.sound.title} · {nice(x.sound.by)}</span></Link>}
      {x.credit && <Link className="rl-credit" to={x.credit.link}>Shared from {nice(x.credit.by)}</Link>}
      <div className="cp-t"><div className="cp-who"><Link to={x.profile}><Face p={x.who} size={40} /><span><b>{nice(x.name)}</b>{x.example && <small>Example</small>}</span></Link>{!x.mine && x.follow && <button type="button" className={`swp-f ${fol ? 'on' : ''}`} onClick={toggle} aria-pressed={fol}>{fol ? 'Following' : 'Follow'}</button>}</div>{x.title && <p className={all ? 'all' : ''} onClick={() => setAll(!all)}>{x.title}</p>}{x.views > 0 && <small className="rl-views"><Icon name="eye" size={13} /> {num(x.views)} views{prefs.speed !== 1 ? ` · ${prefs.speed}×` : ''}</small>}</div>
      <div className="cp-acts"><button type="button" className={like.on ? 'on' : ''} onClick={heart} aria-pressed={like.on} aria-label="Like"><Icon name="heart" size={30} /><span>{like.n > 0 ? num(like.n) : 'Like'}</span></button><Link to={x.to} aria-label="Comments"><Icon name="comment" size={29} /><span>{x.comments > 0 ? num(x.comments) : 'Talk'}</span></Link><button type="button" className={`sv ${saved ? 'on' : ''}`} aria-pressed={saved} onClick={need(async () => { await call('/social/save', { kind: x.kind === 'post' ? 'post' : 'v', id: x.id, on: !saved }); setSaved(!saved); })}><Icon name="star" size={29} /><span>{saved ? 'Saved' : 'Save'}</span></button><button type="button" onClick={() => setShare(true)}><Icon name="share" size={28} /><span>Share</span></button>{!x.mine && x.repostOf && <button type="button" className={reposted ? 'on' : ''} onClick={need(async () => { if (reposted) return; await call('/social/posts', x.repostOf.video ? { repostVideoOf: x.repostOf.video } : { repostOf: x.repostOf.post }); setReposted(true); })} aria-label="Repost on my page"><Icon name="swap" size={27} /><span>{reposted ? 'Reposted' : 'Repost'}</span></button>}{x.sound && <Link to={`/ai/studio/video?sound=${x.sound.id}`} aria-label="Use this sound"><span className="rl-use" aria-hidden>♪</span><span>Use sound</span></Link>}<button type="button" onClick={() => setMore(true)} aria-label="More"><Icon name="dots" size={28} /><span>More</span></button></div>
      {share && <ShareSheet title={nice(x.name)} text={x.title || 'A video on Jamii'} url={`${location.origin}${x.to}`} onClose={() => setShare(false)} />}
      {more && <ReelMore x={x} prefs={prefs} setPrefs={(p) => { setPrefs(p); setReelPrefs(p); }} onClose={() => setMore(false)} onGone={onGone} />}
    </section>
  );
}
/** The ⋯ of a reel: speed, captions, auto-scroll, download, tip the creator, not interested, hide the creator, report. */
function ReelMore({ x, prefs, setPrefs, onClose, onGone }) {
  const { user } = useAuth(), nav = useNavigate(), [msg, setMsg] = useState(''), [saving, setSaving] = useState(null);
  const need = (fn) => async () => { if (!user) { askSignIn(); return; } try { await fn(); } catch (e) { setMsg(e.message); } };
  const direct = /^https:.*\.(mp4|webm|mov)(\?|$)/i.test(x.src || ''), person = x.follow?.kind === 'u' && x.who?.id && x.who.id !== user?.id;
  return <Sheet title="Reel" onClose={onClose}>
    <div className="rl-more">
      <b className="small">Playback speed</b>
      <div className="chips">{[0.5, 1, 1.5, 2].map((n) => <button key={n} type="button" className={`chip ${prefs.speed === n ? 'on' : ''}`} onClick={() => setPrefs({ ...prefs, speed: n })}>{n}×</button>)}</div>
      <label className="check"><input type="checkbox" checked={prefs.captions} onChange={(e) => setPrefs({ ...prefs, captions: e.target.checked })} /> Show captions on the video</label>
      <label className="check"><input type="checkbox" checked={prefs.auto} onChange={(e) => setPrefs({ ...prefs, auto: e.target.checked })} /> Auto-scroll to the next reel when one ends</label>
      <p className="small muted">Tip: press and hold a reel to watch at 2× speed.</p>
      <div className="tc-sheet-acts">
        {person && <button type="button" onClick={need(async () => { onClose(); nav(`/chat/with/${x.who.id}?money=1`); })}><Icon name="gift" />Tip {nice(x.name).split(' ')[0]} in Ji Chat</button>}
        {person && <button type="button" onClick={need(async () => { onClose(); nav(`/chat/with/${x.who.id}`); })}><Icon name="message" />Message {nice(x.name).split(' ')[0]}</button>}
        {direct && (!x.noDownload || x.mine) && <button type="button" disabled={saving != null} onClick={async () => { setSaving(0); try { await saveVideo(x, (p) => setSaving(p)); setMsg('Saved to your phone, with the creator named.'); } catch { setMsg('The video could not be saved. Try again.'); } setSaving(null); }}><Icon name="upload" className="down" />{saving != null ? `Saving… ${Math.round(saving * 100)}%` : 'Save video to my phone'}</button>}
        {direct && x.noDownload && !x.mine && <p className="small muted" style={{ margin: 0 }}>The creator does not allow saving this video.</p>}
        <button type="button" onClick={need(async () => { await call('/social/reels/nope', { key: x.key?.split('~')[0], on: true }); setMsg('We will show fewer reels like this.'); onGone?.(x.key); })}><Icon name="eye" />Not interested</button>
        {person && <button type="button" onClick={need(async () => { await call('/social/reels/nope', { creator: x.who.id, on: true }); setMsg(`Reels from ${nice(x.name)} are hidden.`); onGone?.(x.key, x.who.id); })}><Icon name="close" />Hide reels from {nice(x.name).split(' ')[0]}</button>}
        {(x.kind === 'post' || x.kind === 'v') && !x.mine && <ReportButton type={x.kind === 'v' ? 'video' : 'post'} id={x.id} name={x.title} className="bad" size={24} onOpen={onClose} />}
      </div>
      {msg && <p className="small ok-text">{msg}</p>}
    </div>
  </Sheet>;
}

/** Swipe up for the next clip. page: it is a page of its own (Reels), with the footer of the app under it. */
export function ClipsPlayer({ list, start = 0, onClose, onMore, top, page }) {
  const box = useRef(null), [at, setAt] = useState(start);
  useEffect(() => { const el = box.current; if (el) el.scrollTop = start * el.clientHeight; const k = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); el?.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * el.clientHeight, behavior: 'smooth' }); } }; addEventListener('keydown', k); const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { removeEventListener('keydown', k); document.body.style.overflow = o; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (at >= list.length - 3) onMore?.(); }, [at, list.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const [gone, setGone] = useState([]), shown = list.filter((x) => !gone.some((g) => g === x.key || (g.who && x.who?.id === g.who)));
  const next = () => { const el = box.current; el?.scrollBy({ top: el.clientHeight, behavior: 'smooth' }); };
  return createPortal(<div className={`cp ${page ? 'pg' : ''}`} role="dialog" aria-label="Videos"><div className="cp-list" ref={box} tabIndex={-1} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollTop / Math.max(1, e.currentTarget.clientHeight)))}>{shown.map((x, i) => <One key={x.key || x.id} x={x} on={i === at} near={Math.abs(i - at) < 2} onEnd={next} onGone={(key, who) => { setGone((g) => [...g, who ? { who } : key]); }} />)}</div>{top}<button type="button" className="cp-x" onClick={onClose} aria-label="Close"><Icon name="close" size={24} /></button></div>, document.body);
}