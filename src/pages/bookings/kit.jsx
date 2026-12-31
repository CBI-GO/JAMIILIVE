/** Shared pieces of the Bookings pages: the page with its own bottom menu, the cards, saving, and the free-day calendar. */
import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { api, kes } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { Page, VerifiedTick } from '../../components/ui.jsx';
import { CATS, catOf } from '../../../convex/jamii/book/cats.ts';
import '../services/services.css';
import './bookings.css';

export { CATS, catOf };
export const ZONE = 'Africa/Nairobi', fmt = (t, o) => new Date(t).toLocaleString('en-KE', { timeZone: ZONE, ...o });
export const onDay = (t) => fmt(t, { weekday: 'short', day: 'numeric', month: 'short' }), hm = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: ZONE });
export const isoDay = (add = 0) => new Date(Date.now() + 3 * 3600_000 + add * 864e5).toISOString().slice(0, 10);
export const post = (path, body = {}, method = 'POST') => api(path, { method, body });

const TABS = [['/', 'home', 'Jamii'], ['/bookings', 'sparkle', 'Explore'], ['/bookings/search', 'search', 'Search'], ['/bookings/saved', 'heart', 'Saved'], ['/bookings/mine', 'calendar', 'My bookings']];
const Bar = () => <nav className="bk-bar" aria-label="Bookings">{TABS.map(([to, icon, label]) => <NavLink key={to} to={to} end className={({ isActive }) => (isActive ? 'on' : '')}><Icon name={icon} size={22} /><span>{label}</span></NavLink>)}</nav>;
export function BookPage({ children, back = '/bookings', ...rest }) { return <Page back={back} subtitle="Bookings" bar={<Bar />} {...rest}><div className="bk">{children}</div></Page>; }

/** Save (or "Remind me"). People who are not signed in go to sign in first. */
export function useSave(c) {
  const { user } = useAuth(), nav = useNavigate(), [on, setOn] = useState(!!c.saved); useEffect(() => setOn(!!c.saved), [c.saved, c.id]);
  return [on, async (e) => { e?.preventDefault(); e?.stopPropagation(); if (!user) { nav(`/login?next=${encodeURIComponent(location.pathname + location.search)}`); return; } setOn(!on); try { setOn((await post(`/book/save/${c.id}`)).saved); } catch { setOn(on); } }];
}
export const Heart = ({ c }) => { const [on, go] = useSave(c); return c.id ? <button type="button" className={`bk-heart ${on ? 'on' : ''}`} onClick={go} aria-pressed={on} aria-label={on ? 'Saved' : 'Save'}><Icon name="heart" size={19} /></button> : null; };
export const Stars = ({ n, of, example }) => (n ? <span className="bk-stars"><Icon name="star" size={13} /> {n}{of ? <small>({of}{example ? ' example' : ''})</small> : null}</span> : null);
const Img = ({ src, icon }) => { const [bad, setBad] = useState(false); return src && !bad ? <img src={src} alt="" loading="lazy" onError={() => setBad(true)} /> : <span className="bk-noimg"><Icon name={icon} size={34} /></span>; };
export { Img as BkImg };
/** Several photos to slide through with a finger. */
export function Slides({ images, icon, big }) {
  const [i, setI] = useState(0), ref = useRef(null), go = (n) => ref.current?.scrollTo({ left: ref.current.clientWidth * n, behavior: 'smooth' });
  return <div className={`bk-slides ${big ? 'big' : ''}`}><div ref={ref} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>{(images.length ? images : [null]).map((s, k) => <Img key={s || k} src={s} icon={icon} />)}</div>
    {images.length > 1 && <><span className="bk-dots">{images.map((s, k) => <i key={s} className={k === i ? 'on' : ''} />)}</span>{big && <><button type="button" className="bk-arrow l" disabled={!i} onClick={() => go(i - 1)} aria-label="Photo before"><Icon name="back" size={18} /></button><button type="button" className="bk-arrow r" disabled={i >= images.length - 1} onClick={() => go(i + 1)} aria-label="Next photo"><Icon name="chevron" size={18} /></button></>}</>}</div>;
}
export const priceOf = (c) => (c.cat === 'home' ? c.more?.price || 'Free viewing' : c.from == null ? '' : c.from === 0 ? 'Free' : kes(c.from));
const where = (c) => [c.area, c.county].filter((x, i, a) => x && !(i && a[0]?.includes(x))).join(', ');
/** One card. look: wide, tall, square (picture on top), row (small picture at the side), people (round photo), time (a trip). */
export function Card({ c, look, slides }) {
  const k = catOf(c.cat) || CATS[0], l = look || k.look, meta = <span className="bk-meta">{c.example && <i className="bk-ex">Example</i>}{c.offer && <i className="bk-offer">{c.offer}</i>}{c.open === true && <i className="bk-open">Open now</i>}{c.km != null && <i>{c.km < 1 ? 'Less than 1 km' : `${c.km} km`}</i>}</span>;
  if (l === 'time') return <Link to={c.to} className="bk-trip"><span className="bk-when">{c.when ? <><b>{hm(c.when)}</b><small>{onDay(c.when)}</small></> : <Icon name={k.icon} />}</span><span className="grow"><b>{c.title}</b><small>{c.by}{c.stars ? <> · <Stars n={c.stars} /></> : ''}</small>{c.example && <i className="bk-ex">Example</i>}</span><span className="bk-price"><b>{priceOf(c)}</b><small>{k.unit}</small></span></Link>;
  if (l === 'people' || l === 'row') return <Link to={c.to} className={`bk-row ${l}`}><span className="bk-face"><Img src={c.images[0]} icon={k.icon} /></span><span className="grow"><b>{c.title}{c.verified && <VerifiedTick size={14} />}</b><small>{l === 'people' ? c.by : `${c.by} · ${where(c)}`}</small>{l === 'people' && <small>{where(c)}</small>}<span className="bk-line"><Stars n={c.stars} of={c.reviews} /><b className="bk-from">{priceOf(c)}<small> {c.unit}</small></b></span>{meta}</span><Heart c={c} /></Link>;
  return <Link to={c.to} className={`bk-card ${l}`}><span className="bk-pic">{slides ? <Slides images={c.images} icon={k.icon} /> : <Img src={c.images[0]} icon={k.icon} />}<Heart c={c} />{c.when && <em>{c.cat === 'soon' ? `Arrives ${fmt(c.when, { day: 'numeric', month: 'short' })}` : onDay(c.when)}</em>}</span><span className="bk-body"><b>{c.title}</b><small>{where(c) || c.by}</small>{l === 'wide' && c.facts.length > 0 && <small className="bk-facts">{c.facts.slice(0, 3).join(' · ')}</small>}<span className="bk-line"><b className="bk-from">{priceOf(c)}<small> {c.unit}</small></b><Stars n={c.stars} of={c.reviews} /></span>{meta}</span></Link>;
}
export const Row = ({ title, items, all, look, children, note }) => (items?.length ? <section className="bk-sec"><div className="row-between"><h2>{title}</h2>{all && <Link className="link" to={all}>See all</Link>}</div>{note && <p className="small muted">{note}</p>}{children}<div className={`bk-scroll l-${look || catOf(items[0].cat)?.look}`}>{items.map((c) => <Card key={c.key} c={c} look={look} />)}</div></section> : null);

/** Where the person is, only after they tap "Near me". */
export function useSpot() {
  const [pos, setPos] = useState(() => { try { return JSON.parse(sessionStorage.getItem('bk_pos')); } catch { return null; } }), [say, setSay] = useState('');
  return { pos, say, find: () => new Promise((ok) => { setSay('Finding where you are'); if (!navigator.geolocation) { setSay('This phone does not share its place. Choose the county.'); ok(null); return; } navigator.geolocation.getCurrentPosition((p) => { const x = { lat: Math.round(p.coords.latitude * 1000) / 1000, lng: Math.round(p.coords.longitude * 1000) / 1000 }; setPos(x); setSay(''); try { sessionStorage.setItem('bk_pos', JSON.stringify(x)); } catch { /* full */ } ok(x); }, () => { setSay('We could not see where you are. Allow location, or choose the county.'); ok(null); }, { timeout: 9000 }); }) };
}

/** Free days, five weeks at a time, so a stay can cross two months. range: pick the first and the last day. onPick(first day, how many, done). */
export function FreeDays({ days, range, value, onPick, qty = 1 }) {
  const next = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10), gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5), name = (d, o) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-KE', { timeZone: 'UTC', ...o });
  const left = Object.fromEntries(days.map((d) => [d.day, d.left])), first = next(days[0].day, -((new Date(`${days[0].day}T00:00:00Z`).getUTCDay() + 6) % 7)), last = days[days.length - 1].day, [page, setPage] = useState(() => Math.max(0, Math.floor(gap(first, days.find((d) => d.left >= qty)?.day || first) / 35))), from = next(first, page * 35), to = next(from, 34);
  const n = value.n || 0, end = value.day && n ? next(value.day, range === 'night' ? n : n - 1) : null, freeTo = (a, b) => { for (let d = a; d < b; d = next(d, 1)) if (!(left[d] >= qty)) return false; return true; };
  const pick = (d) => { if (value.day && d > value.day && !value.done) { const k = gap(value.day, d) + (range === 'night' ? 0 : 1); if (freeTo(value.day, next(value.day, k))) { onPick(value.day, k, true); return; } } onPick(d, 1, false); };
  return <div className="bk-cal"><div className="row-between"><button type="button" className="icon-btn" disabled={!page} onClick={() => setPage(page - 1)} aria-label="Earlier"><Icon name="back" size={17} /></button><b>{from.slice(0, 7) === to.slice(0, 7) ? name(from, { month: 'long', year: 'numeric' }) : `${name(from, { month: 'short' })} to ${name(to, { month: 'short', year: 'numeric' })}`}</b><button type="button" className="icon-btn" disabled={to >= last} onClick={() => setPage(page + 1)} aria-label="Later"><Icon name="chevron" size={17} /></button></div>
    <div className="bk-week">{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <small key={d}>{d}</small>)}{Array.from({ length: 35 }, (_, i) => next(from, i)).map((d, i) => { const leaving = range === 'night' && value.day && !value.done && d > value.day && freeTo(value.day, d), free = left[d] >= qty, on = d === value.day || d === end, mid = value.day && end && d > value.day && d < end; return <button key={d} type="button" disabled={!free && !leaving} aria-pressed={!!on} aria-label={name(d, { day: 'numeric', month: 'long' })} className={`${on ? 'on' : ''} ${mid ? 'mid' : ''}`} onClick={() => pick(d)}>{(d.endsWith('-01') || !i) && <i>{name(d, { month: 'short' })}</i>}{Number(d.slice(8))}</button>; })}</div></div>;
}
