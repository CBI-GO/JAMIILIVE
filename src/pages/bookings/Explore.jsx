/**
 * Bookings.
 *   /bookings             book anything: search, categories, slides, near you, rows, coming soon, everything
 *   /bookings/c/:cat      one category with its own search, tabs, kinds and filters
 *   /bookings/search      search only in bookings
 *   /bookings/saved       what I saved
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Sheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Empty, Field, useAsync } from '../../components/ui.jsx';
import AdSlot from '../../components/AdSlot.jsx';
import { COUNTIES } from '../../../convex/jamii/business/papers.ts';
import { BkImg, BookPage, CATS, Card, Row, Slides, catOf, isoDay, onDay, hm, priceOf, useSave, useSpot } from './kit.jsx';

const TOP = ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Kiambu'], PLACES = [...TOP, ...COUNTIES.filter((c) => !TOP.includes(c))];
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '' && v !== false).map(([k, v]) => [k, String(v)])).toString();
export const CatIcons = ({ on }) => { const ref = useRef(null); useEffect(() => { ref.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); }, [on]); return <nav className="bk-cats" aria-label="What to book" ref={ref}>{CATS.map((c) => <Link key={c.key} to={`/bookings/c/${c.key}`} className={`tone-${c.tone} ${on === c.key ? 'on' : ''}`} replace={!!on}><i><Icon name={c.icon} size={23} /></i><span>{c.short}</span></Link>)}</nav>; };

/** What, where, when, how many. */
function Finder({ start = {}, cat, onGo }) {
  const nav = useNavigate(), [f, setF] = useState({ q: '', county: '', date: '', people: '', ...start }), up = (k) => (e) => setF({ ...f, [k]: e.target.value }), one = JSON.stringify(start);
  useEffect(() => { setF((x) => ({ ...x, ...JSON.parse(one) })); }, [one]);
  const go = (e) => { e.preventDefault(); if (onGo) onGo(f); else nav(`/bookings/search?${qs(f)}`); };
  return <form className="bk-find" onSubmit={go} role="search"><label className="bk-what"><Icon name="search" size={20} /><input type="search" value={f.q} onChange={up('q')} placeholder={cat ? cat.find : 'Book anything'} aria-label="What do you want to book?" enterKeyHint="search" maxLength={60} /></label>
    <label><Icon name="mapPin" size={16} /><select value={f.county} onChange={up('county')} aria-label="Where"><option value="">Anywhere</option>{PLACES.map((c) => <option key={c}>{c}</option>)}</select></label>
    <label className={f.date ? '' : 'none'}><Icon name="calendar" size={16} /><span>{f.date ? onDay(`${f.date}T09:00:00Z`) : 'Any day'}</span><input type="date" min={isoDay()} value={f.date} onChange={up('date')} onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the phone opens it by itself */ } }} aria-label="When" /></label>
    <label><Icon name="users" size={16} /><select value={f.people} onChange={up('people')} aria-label="How many people"><option value="">People</option>{[1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 50, 100, 200, 300].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
    <button type="submit" className="btn btn-primary" aria-label="Search"><Icon name="search" size={20} /><b>Search</b></button></form>;
}
const Skel = () => <div className="bk-skel" aria-hidden="true">{[1, 2, 3, 4].map((i) => <div key={i} />)}</div>;

/** A list that loads more when the end comes near. */
function Endless({ query, look, empty, onData, slides }) {
  const [s, setS] = useState({ items: [], next: 0, key: null, loading: true, err: '', meant: null, total: null }), end = useRef(null), now = useRef(0), cb = useRef(onData); cb.current = onData;
  const load = async (from, fresh) => { const me = ++now.current; setS((x) => ({ ...x, loading: true, err: '', ...(fresh ? { items: [], total: null } : {}) })); try { const r = await api(`/book/list?${query}&from=${from}`); if (me !== now.current) return; setS((x) => ({ items: fresh ? r.items : [...x.items, ...r.items], next: r.next, loading: false, err: '', meant: r.meant, total: r.total })); if (fresh) cb.current?.(r); } catch (e) { if (me === now.current) setS((x) => ({ ...x, loading: false, err: e.message })); } };
  useEffect(() => { load(0, true); }, [query]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!end.current || s.next == null || s.loading || s.err) return undefined; const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) load(s.next); }, { rootMargin: '600px' }); io.observe(end.current); return () => io.disconnect(); }, [s.next, s.loading, s.err]); // eslint-disable-line react-hooks/exhaustive-deps
  return <><Alert>{s.err}</Alert>{s.err && <Btn variant="ghost" onClick={() => load(s.items.length ? s.next : 0, !s.items.length)}>Try again</Btn>}<div className={`bk-grid bkg-${look || 'mix'}`}>{s.items.map((c) => <Card key={c.key} c={c} look={look === 'mix' ? undefined : look} slides={slides} />)}</div>{s.loading && <Skel />}{!s.loading && !s.err && !s.items.length && (empty || <Empty>Nothing found. Try another word, county or day.</Empty>)}<div ref={end} style={{ height: 1 }} /></>;
}

const Remind = ({ c }) => { const [on, go] = useSave(c); return c.id && c.cat === 'soon' ? <button type="button" className={`chip ${on ? 'on' : ''}`} onClick={go}><Icon name={on ? 'check' : 'bell'} size={15} /> {on ? 'We will remind you' : 'Remind me'}</button> : null; };
/** Tall cards that move by themselves while you look at them. A real video plays without sound. */
function Clip({ c }) {
  const ref = useRef(null), [see, setSee] = useState(false), [i, setI] = useState(0), pics = c.images.slice(0, 4), still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => { const io = new IntersectionObserver(([e]) => { setSee(e.isIntersecting); const v = ref.current?.querySelector('video'); if (v) { if (e.isIntersecting && !still) v.play().catch(() => {}); else v.pause(); } }, { threshold: 0.6 }); io.observe(ref.current); return () => io.disconnect(); }, [still]);
  useEffect(() => { if (!see || still || c.video || pics.length < 2) return undefined; const t = setInterval(() => setI((x) => (x + 1) % pics.length), 2600); return () => clearInterval(t); }, [see, still, c.video, pics.length]);
  return <Link to={c.to} className={`bk-clip ${see ? 'see' : ''}`} ref={ref}>{c.video ? <video src={c.video} poster={pics[0]} muted loop playsInline preload="none" /> : pics.map((p, k) => <span key={p} className={k === i ? 'on' : ''}><BkImg src={p} icon={catOf(c.cat).icon} /></span>)}<span className="bk-clip-t">{c.example && <i className="bk-ex">Example</i>}<b>{c.title}</b><small>{[c.county, priceOf(c)].filter(Boolean).join(' · ')}</small><em>Book</em></span></Link>;
}

export default function Explore() {
  const spot = useSpot(), d = useAsync(() => api(`/book/home${spot.pos ? `?${qs(spot.pos)}` : ''}`), [spot.pos?.lat]), x = d.data, [cat, setCat] = useState('');
  return <BookPage title="Book anything" back="/">
    <Finder /><CatIcons />
    <Alert>{d.error}</Alert>{!x && !d.error && <Skel />}
    {x && <>
      {x.next && <Link to="/bookings/mine" className="bk-next"><Icon name="calendar" size={24} /><span className="grow"><small>Your next booking</small><b>{x.next.title}</b><small>{onDay(x.next.starts_at)}, {hm(x.next.starts_at)}</small></span><Icon name="chevron" size={18} /></Link>}
      {x.top.length > 0 && <div className="bk-hero">{x.top.map((c) => <Link key={c.key} to={c.to}><BkImg src={c.images[0]} icon={catOf(c.cat).icon} /><span>{c.example && <i className="bk-ex">Example</i>}<b>{c.title}</b><small>{[c.county, c.from ? `from ${priceOf(c)} ${c.unit}` : priceOf(c)].filter(Boolean).join(' · ')}</small>{c.offer && <i className="bk-offer">{c.offer}</i>}</span></Link>)}</div>}
      {x.near.length > 0 ? <Row title="Near you" items={x.near} look="square" /> : <button type="button" className="bk-near" onClick={spot.find}><Icon name="pin" size={20} /><span className="grow"><b>See what is near you</b><small>{spot.say || 'Tap to use your location. It is not kept.'}</small></span></button>}
      <Row title="Open now" items={x.open} look="square" />
      <Row title="Offers" items={x.offers} look="square" />
      {x.videos.length > 0 && <section className="bk-sec"><h2>Take a look</h2><div className="bk-scroll">{x.videos.map((c) => <Clip key={c.key} c={c} />)}</div></section>}
      <AdSlot place="market" />
      {CATS.slice(0, 7).map((c) => <Row key={c.key} title={c.label} items={x.rows[c.key]} all={`/bookings/c/${c.key}`} />)}
      {x.soon.length > 0 && <section className="bk-sec"><h2>Coming soon</h2><div className="bk-scroll l-tall">{x.soon.map((c) => <div key={c.key} className="bk-soon"><Card c={c} look="tall" /><Remind c={c} /></div>)}</div></section>}
      {CATS.slice(7, 14).map((c) => <Row key={c.key} title={c.label} items={x.rows[c.key]} all={`/bookings/c/${c.key}`} />)}
      <section className="bk-sec"><h2>Everything</h2><div className="chips scroll"><button type="button" className={`chip ${cat ? '' : 'on'}`} onClick={() => setCat('')}>All</button>{CATS.map((c) => <button key={c.key} type="button" className={`chip ${cat === c.key ? 'on' : ''}`} onClick={() => setCat(c.key)}>{c.short}</button>)}</div><Endless query={qs({ cat, sort: 'top' })} look={cat ? catOf(cat).look : 'square'} /></section>
      <Link to="/merchant/bookings" className="bk-near"><Icon name="store" size={20} /><span className="grow"><b>Do people book with you?</b><small>Put your rooms, tables, cars, classes or halls here. Jamii keeps a small share only when you are paid.</small></span><Icon name="chevron" size={18} /></Link>
    </>}
  </BookPage>;
}

const SORT = [['top', 'Best first'], ['new', 'Newest'], ['popular', 'Most booked'], ['near', 'Nearest'], ['low', 'Lowest price'], ['high', 'Highest price']];
function Filters({ f, cat, onSet, onClose, spot }) {
  const [x, setX] = useState(f), up = (o) => setX({ ...x, ...o }), facts = x.facts ? x.facts.split('|') : [];
  return <Sheet title="Filters" onClose={onClose}><div className="stack">
    <div className="grid-2"><Field label="County"><select value={x.county || ''} onChange={(e) => up({ county: e.target.value })}><option value="">All counties</option>{PLACES.map((c) => <option key={c}>{c}</option>)}</select></Field><Field label="Day"><input type="date" min={isoDay()} value={x.date || ''} onChange={(e) => up({ date: e.target.value })} /></Field></div>
    <div className="grid-2"><Field label="From (KES)"><input inputMode="numeric" value={x.min || ''} onChange={(e) => up({ min: e.target.value.replace(/\D/g, '') })} /></Field><Field label="Up to (KES)"><input inputMode="numeric" value={x.max || ''} onChange={(e) => up({ max: e.target.value.replace(/\D/g, '') })} /></Field></div>
    <div className="grid-2"><Field label="People"><input inputMode="numeric" value={x.people || ''} onChange={(e) => up({ people: e.target.value.replace(/\D/g, '').slice(0, 4) })} /></Field><Field label="Order"><select value={x.sort || 'top'} onChange={async (e) => { const v = e.target.value; if (v === 'near' && !spot.pos && !(await spot.find())) return; up({ sort: v }); }}>{SORT.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
    <div className="chips">{[['open', 'Open now'], ['verified', 'Checked by Jamii'], ['offer', 'With an offer']].map(([k, l]) => <button key={k} type="button" className={`chip ${x[k] ? 'on' : ''}`} aria-pressed={!!x[k]} onClick={() => up({ [k]: x[k] ? '' : '1' })}>{l}</button>)}{[4, 4.5].map((n) => <button key={n} type="button" className={`chip ${Number(x.stars) === n ? 'on' : ''}`} onClick={() => up({ stars: Number(x.stars) === n ? '' : n })}>{n} stars and up</button>)}</div>
    {cat?.facts.length > 0 && <><b>Must have</b><div className="chips">{cat.facts.map((v) => <button key={v} type="button" className={`chip ${facts.includes(v) ? 'on' : ''}`} aria-pressed={facts.includes(v)} onClick={() => up({ facts: (facts.includes(v) ? facts.filter((y) => y !== v) : [...facts, v]).join('|') })}>{v}</button>)}</div></>}
    {spot.say && <Alert kind="info">{spot.say}</Alert>}<Btn className="btn-lg" onClick={() => { onSet(x); onClose(); }}>Show</Btn><button type="button" className="link center" onClick={() => { onSet({ q: x.q }); onClose(); }}>Clear all</button></div></Sheet>;
}
const KEYS = ['q', 'exact', 'county', 'date', 'people', 'min', 'max', 'sort', 'facts', 'open', 'verified', 'offer', 'stars', 'sub'], fromUrl = (sp) => Object.fromEntries(KEYS.map((k) => [k, sp.get(k) || '']).filter(([, v]) => v));
const Active = ({ f, set }) => { const l = [['county', f.county], ['date', f.date && onDay(`${f.date}T09:00:00Z`)], ['people', f.people && `${f.people} people`], ['min', f.min && `From KES ${f.min}`], ['max', f.max && `Up to KES ${f.max}`], ['open', f.open && 'Open now'], ['verified', f.verified && 'Checked'], ['stars', f.stars && `${f.stars} stars`], ['facts', f.facts?.replaceAll('|', ', ')]].filter(([, v]) => v); return l.length ? <div className="chips">{l.map(([k, v]) => <button key={k} type="button" className="chip on" onClick={() => set({ ...f, [k]: '' })} aria-label={`Remove ${v}`}>{v} <Icon name="close" size={13} /></button>)}</div> : null; };
const Count = ({ got, f, set }) => (got ? <div className="row-between bk-count"><span className="small muted">{got.total === 1 ? '1 to book' : `${got.total} to book`}</span>{got.meant && <span className="small">Showing “{got.meant}”. <button type="button" className="link small" onClick={() => set({ ...f, exact: '1' })}>Search “{f.q}”</button></span>}</div> : null);

export function Category() {
  const { cat: key } = useParams(), cat = catOf(key), [sp, setSp] = useSearchParams(), f = fromUrl(sp), tab = sp.get('tab') || '', spot = useSpot(), [open, setOpen] = useState(false), [got, setGot] = useState(null);
  const set = (x, t = tab) => setSp(qs({ ...x, tab: t }), { replace: true });
  if (!cat) return <BookPage title="Bookings"><Empty>This category is not here. <Link to="/bookings">See all</Link></Empty></BookPage>;
  const pick = async (t) => { if (t === 'near' && !spot.pos && !(await spot.find())) return; set({ ...f, sort: '', offer: '' }, t); }, q = { ...f, cat: key, ...(tab === 'new' ? { sort: 'new' } : tab === 'popular' ? { sort: 'popular' } : tab === 'near' ? { sort: 'near' } : tab === 'offers' ? { offer: 1 } : {}), ...(spot.pos || {}) };
  const quiet = !tab && !Object.keys(f).some((k) => k !== 'sub'), tops = (got?.items || []).filter((c) => c.offer && c.images.length).slice(0, 5);
  return <BookPage title={cat.label}>
    <CatIcons on={key} />
    <Finder key={key} cat={cat} start={{ q: f.q || '', county: f.county || '', date: f.date || '', people: f.people || '' }} onGo={(x) => set({ ...f, ...x, exact: '' })} />
    <div className="bk-tabs" role="tablist">{[['', 'For you'], ['new', 'New'], ['popular', 'Popular'], ['near', 'Near me'], ['offers', 'Offers'], ['saved', 'Saved']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => pick(k)}>{l}</button>)}<button type="button" className="bk-filter" onClick={() => setOpen(true)}><Icon name="settings" size={16} /> Filters</button></div>
    <div className="chips scroll"><button type="button" className={`chip ${f.sub ? '' : 'on'}`} onClick={() => set({ ...f, sub: '' })}>All</button>{cat.subs.map(([k, l]) => <button key={k} type="button" className={`chip ${f.sub === k ? 'on' : ''}`} onClick={() => set({ ...f, sub: k })}>{l}</button>)}</div>
    {spot.say && <Alert kind="info">{spot.say}</Alert>}<Active f={f} set={set} />
    {key === 'home' && <Alert kind="info">Book a viewing free. Jamii takes no payment for homes and land. Never pay before you see the place and check the owner.</Alert>}
    {key === 'health' && <Alert kind="info">Not for emergencies. In an emergency call 999 or 112.</Alert>}
    {key === 'travel' && <Link to="/getgo" className="bk-near"><Icon name="bus" size={20} /><span className="grow"><b>Search by route and date</b><small>GetGo has every bus, train and flight, and you choose your seat</small></span><Icon name="chevron" size={18} /></Link>}
    {quiet && tops.length > 1 && ['wide', 'tall', 'square'].includes(cat.look) && <div className="bk-hero small">{tops.map((c) => <Link key={c.key} to={c.to}><BkImg src={c.images[1] || c.images[0]} icon={cat.icon} /><span>{c.example && <i className="bk-ex">Example</i>}<b>{c.offer}</b><small>{c.title}</small></span></Link>)}</div>}
    {tab === 'saved' ? <SavedList cat={key} /> : <><Count got={got} f={f} set={set} /><Endless query={qs(q)} look={cat.look} slides={cat.look === 'wide'} onData={setGot} /></>}
    {open && <Filters f={f} cat={cat} spot={spot} onSet={set} onClose={() => setOpen(false)} />}
  </BookPage>;
}

const RECENT = 'bk_recent', recent = () => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]'); } catch { return []; } }, WANT = ['Beach hotel', 'Lawyer', 'Braids', 'Car with driver', 'Football pitch', 'Safari', 'Dentist', 'Wedding tent', 'Driving lessons', 'Plumber'];
export function SearchPage() {
  const [sp, setSp] = useSearchParams(), f = fromUrl(sp), cat = sp.get('cat') || '', spot = useSpot(), [got, setGot] = useState(null), [open, setOpen] = useState(false), asked = Object.keys(f).length > 0, set = (x, c = cat) => setSp(qs({ ...x, cat: c }), { replace: true });
  useEffect(() => { if (f.q) try { localStorage.setItem(RECENT, JSON.stringify([f.q, ...recent().filter((x) => x !== f.q)].slice(0, 8))); } catch { /* full */ } }, [f.q]);
  return <BookPage title="Search bookings"><Finder start={{ q: f.q || '', county: f.county || '', date: f.date || '', people: f.people || '' }} onGo={(x) => set({ ...f, ...x, exact: '' })} />
    {!asked ? <>{recent().length > 0 && <section className="bk-sec"><h2>You searched before</h2><div className="chips">{recent().map((q) => <button key={q} type="button" className="chip" onClick={() => set({ q })}><Icon name="clock" size={14} /> {q}</button>)}</div></section>}<section className="bk-sec"><h2>Try</h2><div className="chips">{WANT.map((q) => <button key={q} type="button" className="chip" onClick={() => set({ q })}>{q}</button>)}</div></section><section className="bk-sec"><h2>Or choose what to book</h2><div className="bk-all">{CATS.map((c) => <Link key={c.key} to={`/bookings/c/${c.key}`} className={`tone-${c.tone}`}><i><Icon name={c.icon} size={22} /></i><b>{c.label}</b></Link>)}</div></section></>
      : <><div className="chips scroll"><button type="button" className="chip" onClick={() => setOpen(true)}><Icon name="settings" size={15} /> Filters</button><button type="button" className={`chip ${cat ? '' : 'on'}`} onClick={() => set(f, '')}>All</button>{CATS.filter((c) => !got?.counts || cat || got.counts[c.key]).map((c) => <button key={c.key} type="button" className={`chip ${cat === c.key ? 'on' : ''}`} onClick={() => set(f, c.key)}>{c.short}{!cat && got?.counts?.[c.key] ? ` ${got.counts[c.key]}` : ''}</button>)}</div><Active f={f} set={set} /><Count got={got} f={f} set={set} /><Endless query={qs({ ...f, cat, ...(spot.pos || {}) })} look="row" onData={setGot} /></>}
    {open && <Filters f={f} cat={catOf(cat)} spot={spot} onSet={set} onClose={() => setOpen(false)} />}
  </BookPage>;
}
function SavedList({ cat }) { const d = useAsync(() => api('/book/saved'), []), l = (d.data?.items || []).filter((c) => !cat || c.cat === cat); return <><Alert>{d.error}</Alert>{d.loading && !d.data && <Skel />}{d.data && !l.length && <Empty>Tap the heart on anything you like. It stays here.</Empty>}<div className="bk-grid bkg-row">{l.map((c) => <Card key={c.key} c={c} look="row" />)}</div></>; }
export const Saved = () => <BookPage title="Saved"><SavedList /></BookPage>;
export { Slides };
