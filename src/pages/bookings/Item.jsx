/**
 *   /bookings/i/:id     one place: photos, choices, free days, the price, the rules, map, reviews, then book and pay
 *   /bookings/by/:id    the business: everything it offers, reviews, chat, follow, report
 */
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { kes, api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Agree from '../../components/Agree.jsx';
import { Sheet, ShareSheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import { ReportButton } from '../../components/Report.jsx';
import { Alert, Btn, Empty, Field, VerifiedTick, useAsync } from '../../components/ui.jsx';
import { useDo } from '../services/kit.jsx';
import { BkImg, BookPage, Card, FreeDays, Heart, Row, Slides, Stars, catOf, fmt, hm, onDay, post, priceOf } from './kit.jsx';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const long = (m) => (m >= 1440 ? `${Math.round(m / 1440) + (m % 1440 ? 1 : 0)} days` : m >= 720 ? 'Whole day' : m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
const Reviews = ({ list, stars, n, example }) => <section className="card stack"><div className="row-between"><h3>Reviews</h3><Stars n={stars} of={n} /></div>{example && <small className="muted">These are example reviews for an example business.</small>}{!list.length && <span className="small muted">No reviews yet. Only people who booked and went can write one.</span>}{list.slice(0, 12).map((r) => <div key={r.id} className="bk-review"><b>{r.name}</b> <span className="bk-stars">{Array.from({ length: r.stars }, (_, i) => <Icon key={i} name="star" size={12} />)}</span><p>{r.text}</p>{r.reply && <p className="bk-reply"><b>The business:</b> {r.reply}</p>}</div>)}</section>;
const useChat = () => { const { user } = useAuth(), nav = useNavigate(); return async (owner) => { if (!user) { nav(`/login?next=${encodeURIComponent(location.pathname)}`); return; } nav(`/chat/${(await post('/chat/direct', { userId: owner })).id}`); }; };

export function ItemPage() {
  const { id } = useParams(), { user } = useAuth(), nav = useNavigate(), d = useAsync(() => api(`/book/item/${id}`), [id]), [open, setOpen] = useState(null), [share, setShare] = useState(false), chat = useChat(), x = d.data;
  if (!x || x.id !== id) return <BookPage title="Bookings">{d.error ? <Alert>{d.error}</Alert> : <div className="bk-skel"><div /><div /></div>}</BookPage>;
  const k = catOf(x.cat), view = x.mode === 'view', go = (o) => (user ? setOpen(o || x.options[0]) : nav(`/login?next=${encodeURIComponent(`/bookings/i/${id}`)}`)), extra = (k.more || []).filter(([m]) => x.more[m]), verb = view ? 'Book a viewing' : x.mode === 'reserve' ? 'Reserve' : 'Book';
  return <BookPage title={k.short} back={`/bookings/c/${x.cat}`} action={<button type="button" className="icon-btn" onClick={() => setShare(true)} aria-label="Share"><Icon name="share" size={19} /></button>}>
    <div className="bk-top"><Slides images={x.images} icon={k.icon} big /><Heart c={x} />{x.example && <span className="bk-exbar">Example: you can try booking it. No money moves.</span>}</div>
    {x.video && <video className="bk-video" src={x.video} controls playsInline preload="none" poster={x.images[0]} />}
    <section className="bk-head"><small>{[x.sub_name, x.area, x.county].filter((v, i, a) => v && a.indexOf(v) === i).join(' · ')}</small><h2>{x.title}</h2><span className="bk-line"><Stars n={x.stars} of={x.reviews} />{x.open === true && <i className="bk-open">Open now</i>}{x.offer && <i className="bk-offer">{x.offer}</i>}{x.arrives && <i className="bk-offer">Arrives {fmt(`${x.arrives}T09:00:00Z`, { day: 'numeric', month: 'long' })}</i>}</span>
      <Link to={`/bookings/by/${x.by_id}`} className="bk-by"><span className="bk-face"><BkImg src={x.images[1] || x.images[0]} icon="store" /></span><span className="grow"><b>{x.by} {x.verified && <VerifiedTick size={15} />}</b><small>See everything they offer</small></span><Icon name="chevron" size={18} /></Link></section>
    {x.mine && <Alert kind="info">This is your own listing. {!x.live && 'Only you see it now: it opens when it is on and Jamii has checked the business.'} <Link to="/merchant/bookings?tab=items">Change it</Link></Alert>}
    {extra.length > 0 && <div className="bk-more">{extra.map(([m, l]) => <span key={m}><small>{l}</small><b>{x.more[m]}</b></span>)}</div>}
    <section className="card stack"><h3>{view ? 'See it yourself' : x.mode === 'night' ? 'Choose a room' : 'Choose'}</h3><div className="bk-opts">{x.options.map((o) => <button key={o.id} type="button" onClick={() => go(o)} disabled={x.mine}><span className="grow"><b>{o.name}</b><small>{[o.about, o.people > 1 && !view && x.mode !== 'reserve' && `up to ${o.people} people`, o.minutes && !view && long(o.minutes), o.time && `${o.days.map((n) => DAYS[n].slice(0, 3)).join(', ')} at ${o.time}`].filter(Boolean).join(' · ')}</small></span><span className="bk-price"><b>{view ? 'Free' : o.price ? kes(o.price) : 'Free'}</b><em>{verb}</em></span></button>)}</div>{x.deposit && <small className="muted">You pay {x.deposit}% now and the rest when it is ready. If it does not come, the deposit comes back.</small>}</section>
    {x.about && <section className="card stack"><h3>About</h3><p className="bk-text">{x.about}</p>{x.facts.length > 0 && <div className="bk-ticks">{x.facts.map((f) => <span key={f}><Icon name="check" size={15} /> {f}</span>)}</div>}</section>}
    {x.hours.length > 0 && <section className="card stack"><h3>{view ? 'Viewing hours' : 'Open'}</h3>{[1, 2, 3, 4, 5, 6, 0].map((n) => { const h = x.hours.filter((y) => y.day === n); return <div key={n} className="row-between small"><span>{DAYS[n]}</span><b>{h.length ? h.map((y) => `${y.from} to ${y.to}`).join(', ') : 'Closed'}</b></div>; })}</section>}
    <section className="card stack"><h3>Rules</h3><ul className="bk-rules">{x.rule && !view && x.from > 0 && x.rule.map((r) => <li key={r}>{r}</li>)}{(view || x.from === 0) && <li>Free to book and free to cancel.</li>}{x.house && <li>{x.house}</li>}</ul></section>
    {x.lat != null && <a className="bk-near" href={`https://www.google.com/maps/dir/?api=1&destination=${x.lat},${x.lng}`} target="_blank" rel="noopener noreferrer"><Icon name="mapPin" size={20} /><span className="grow"><b>{[x.area, x.county].filter((v, i, a) => v && a.indexOf(v) === i).join(', ') || 'On the map'}</b><small>Open the way there in the map</small></span><Icon name="chevron" size={18} /></a>}
    <Reviews list={x.reviews_list} stars={x.stars} n={x.reviews} example={x.example} />
    <Row title="More like this" items={x.like} all={`/bookings/c/${x.cat}`} />
    <div className="bk-foot">{x.owner_id && !x.mine && <Btn variant="ghost" onClick={() => chat(x.owner_id)}><Icon name="message" size={17} /> Ask a question</Btn>}{!x.mine && !x.example && <ReportButton type="business" id={x.by_id} name={x.by} label="Report this business" />}</div>
    {!x.mine && x.options.length > 0 && <div className="bk-buy"><span><b>{priceOf(x)}</b><small>{x.unit}</small></span><Btn onClick={() => go()}>{verb}</Btn></div>}
    {open && <BookSheet x={x} start={open} onClose={() => setOpen(null)} />}{share && <ShareSheet title={x.title} text={`${x.title} on Jamii`} url={location.href} onClose={() => setShare(false)} />}
  </BookPage>;
}

const Count = ({ label, n, set, max, min = 1 }) => <div className="row-between bk-n"><b>{label}</b><div className="qty"><button type="button" disabled={n <= min} onClick={() => set(n - 1)} aria-label="Less">−</button><span>{n}</span><button type="button" disabled={n >= max} onClick={() => set(n + 1)} aria-label="More">+</button></div></div>;
/** Choose, see the whole price and the rules, agree, pay. */
function BookSheet({ x, start, onClose }) {
  const nav = useNavigate(), [o, setO] = useState(start), free = useAsync(() => api(`/book/item/${x.id}/free?option=${o.id}`), [o.id]), mode = x.mode, range = mode === 'night' ? 'night' : mode === 'day' ? 'day' : null, [v, setV] = useState({}), [at, setAt] = useState(null), [f, setF] = useState({ people: 1, qty: 1, hours: 1, note: '', place: '' }), [ok, setOk] = useState(false), go = useDo();
  const days = free.data?.days || [], day = days.find((d) => d.day === v.day), slot = !range && mode !== 'reserve', time = day?.times?.find((t) => t.at === at), ready = mode === 'reserve' ? !!days.length : range ? !!v.day && v.n > 0 : !!time;
  const most = mode === 'session' ? Math.min(20, time?.left || 1) : o.people * (mode === 'night' ? f.qty : 1), c = { option: o.id, ...(range ? { day: v.day, n: v.n } : slot ? { at, n: x.cat === 'sport' ? f.hours : 1 } : {}), people: Math.min(f.people, most), qty: f.qty };
  const qt = useAsync(() => (ready ? api(`/book/item/${x.id}/quote?${new URLSearchParams(Object.entries(c).filter(([, y]) => y != null).map(([k, y]) => [k, String(y)]))}`) : Promise.resolve(null)), [ready, JSON.stringify(c)]), p = ready ? qt.data : null, fresh = () => { setOk(false); };
  const pay = () => go((pin) => post(`/book/item/${x.id}/book`, { ...c, note: f.note || undefined, place: f.place || undefined, agree: ok, version: p.terms.version, pay: p.now, pin }), { pay: `${kes(p.now)} for ${x.title}. Jamii holds it until you have been served.`, done: (r) => nav(`/bookings/mine?new=${r.id}`) }).then((r) => { if (!r) { qt.reload(); setOk(false); } });
  const terms = p && [p.terms.text, p.terms.extra, p.terms.house && `Rules of ${p.business}: ${p.terms.house}`].filter(Boolean).join('\n\n');
  return <Sheet title={x.title} onClose={onClose}><div className="stack bk-book">
    {x.options.length > 1 && <div className="chips">{x.options.map((y) => <button key={y.id} type="button" className={`chip ${y.id === o.id ? 'on' : ''}`} onClick={() => { setO(y); setV({}); setAt(null); fresh(); }}>{y.name}</button>)}</div>}
    <Alert>{free.error}</Alert>{free.loading && !free.data && <div className="bk-skel"><div /></div>}
    {free.data && !days.length && <Empty>{mode === 'reserve' ? 'This one is no longer open.' : 'No free days now. Ask the business in a message.'}</Empty>}
    {range && days.length > 0 && <><b>{!v.day ? (range === 'night' ? 'When do you arrive?' : 'Which day?') : !v.done ? (range === 'night' ? 'When do you leave?' : 'Last day? Tap it, or go on for one day') : `${onDay(`${v.day}T09:00:00Z`)}, ${v.n} ${range === 'night' ? (v.n === 1 ? 'night' : 'nights') : v.n === 1 ? 'day' : 'days'}`}</b><FreeDays days={days} range={range} value={v} qty={mode === 'night' ? f.qty : 1} onPick={(d, n, done) => { setV({ day: d, n, done }); fresh(); }} /></>}
    {slot && days.length > 0 && <><b>Which day?</b><div className="sv-days">{days.slice(0, 40).map((d) => <button key={d.day} type="button" className={d.day === v.day ? 'on' : ''} onClick={() => { setV({ day: d.day }); setAt(d.times.length === 1 ? d.times[0].at : null); fresh(); }}><small>{fmt(d.times[0].at, { weekday: 'short' })}</small><b>{fmt(d.times[0].at, { day: 'numeric', month: 'short' })}</b></button>)}</div>
      {day && <><b>What time?</b><div className="sv-times">{day.times.map((t) => <button key={t.at} type="button" disabled={!t.left} className={t.at === at ? 'on' : ''} onClick={() => { setAt(t.at); fresh(); }}>{hm(t.at)}{mode === 'session' && <small> {t.left ? `${t.left} left` : 'full'}</small>}</button>)}</div></>}</>}
    {ready && <>{mode === 'night' && o.qty > 1 && <Count label="Rooms" n={f.qty} set={(qty) => setF({ ...f, qty })} max={Math.min(10, o.qty)} />}{mode === 'reserve' && <Count label="How many" n={f.qty} set={(qty) => setF({ ...f, qty })} max={Math.min(20, days[0]?.left || 1)} />}{x.cat === 'sport' && <Count label="Hours" n={f.hours} set={(hours) => setF({ ...f, hours })} max={6} />}{mode !== 'reserve' && x.cat !== 'fix' && most > 1 && <Count label="People" n={Math.min(f.people, most)} set={(people) => setF({ ...f, people })} max={most} />}
      {x.cat === 'fix' && <Field label="Where should they come?"><input value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} maxLength={160} placeholder="Estate, road, house number" /></Field>}
      <Field label="Anything they should know? (optional)"><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={500} /></Field></>}
    {ready && qt.error && <Alert>{qt.error}</Alert>}
    {p && <div className="bk-sum"><div><span>{p.option}</span><span>{p.line}</span></div><div><span>{mode === 'reserve' ? 'Arrives' : 'Starts'}</span><span>{onDay(p.starts_at)}{mode === 'reserve' ? '' : `, ${hm(p.starts_at)}`}</span></div>{p.rest > 0 && <div><span>When it is ready</span><span>{kes(p.rest)}</span></div>}<div className="t"><b>{p.rest > 0 ? 'You pay now' : 'Total'}</b><b>{p.now ? kes(p.now) : 'Free'}</b></div></div>}
    {p && <Agree ok={ok} set={setOk} to="/terms#bookings" lines={p.rule} more={terms} />}
    {p?.example && <Alert kind="info">This is an example. You can try it: no money moves and nobody is waiting for you.</Alert>}
    {go.ui}<Btn className="btn-lg" loading={go.busy} disabled={!p || !ok || qt.loading || (x.cat === 'fix' && !f.place.trim())} onClick={pay}>{!p ? 'Choose first' : p.now && !p.example ? `Pay ${kes(p.now)} and book` : 'Book'}</Btn>
    {p?.now > 0 && !p.example && <small className="muted center">From your Jamii Wallet. We hold the money and pay the business after the service.</small>}
  </div></Sheet>;
}

export function BusinessPage() {
  const { id } = useParams(), { user } = useAuth(), nav = useNavigate(), d = useAsync(() => api(`/book/by/${id}`), [id]), [f, setF] = useState(null), [share, setShare] = useState(false), [cat, setCat] = useState(''), chat = useChat(), x = d.data;
  if (!x) return <BookPage title="Business">{d.error ? <Alert>{d.error}</Alert> : <div className="bk-skel"><div /><div /></div>}</BookPage>;
  const on = f ?? x.following, follow = async () => { if (!user) { nav(`/login?next=${encodeURIComponent(location.pathname)}`); return; } setF(!on); try { setF((await post(`/book/by/${id}/follow`)).following); } catch { setF(on); } }, cats = [...new Set(x.items.map((i) => i.cat))], items = x.items.filter((i) => !cat || i.cat === cat);
  return <BookPage title={x.name} action={<button type="button" className="icon-btn" onClick={() => setShare(true)} aria-label="Share"><Icon name="share" size={19} /></button>}>
    <section className="bk-biz"><div className="bk-cover"><BkImg src={x.cover} icon="store" /></div><span className="bk-face big"><BkImg src={x.logo} icon="store" /></span><h2>{x.name} {x.verified && <VerifiedTick size={18} />}</h2><small>{[x.kind, x.area || x.county].filter(Boolean).join(' · ')}</small>{x.example && <i className="bk-ex">Example business</i>}
      <div className="bk-more"><span><b>{x.stars ?? '-'}</b><small>{x.reviews ? `${x.reviews} reviews` : 'No reviews yet'}</small></span><span><b>{x.booked}</b><small>Bookings</small></span><span><b>{x.followers + (on && !x.following ? 1 : !on && x.following ? -1 : 0)}</b><small>Followers</small></span></div>
      <div className="bk-acts">{!x.mine && <Btn onClick={follow} variant={on ? 'ghost' : 'primary'}>{on ? 'Following' : 'Follow'}</Btn>}{x.owner_id && !x.mine && <Btn variant="ghost" onClick={() => chat(x.owner_id)}><Icon name="message" size={17} /> Chat</Btn>}{x.shop_id && <Link className="btn btn-ghost" to={`/market/shop/${x.shop_id}`}>Shop</Link>}{x.slug && <Link className="btn btn-ghost" to={`/b/${x.slug}`}>Page</Link>}{x.pro_id && <Link className="btn btn-primary" to={`/pros/${x.pro_id}`}>Book a meeting</Link>}{x.mine && <Link className="btn btn-primary" to="/merchant/bookings">Open my bookings desk</Link>}</div></section>
    {x.items.length > 0 && <section className="bk-sec"><h2>What you can book</h2>{cats.length > 1 && <div className="chips scroll"><button type="button" className={`chip ${cat ? '' : 'on'}`} onClick={() => setCat('')}>All</button>{cats.map((c) => <button key={c} type="button" className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{catOf(c)?.short}</button>)}</div>}<div className="bk-grid bkg-row">{items.map((c) => <Card key={c.key} c={c} look="row" />)}</div></section>}
    <Reviews list={x.reviews_list} stars={x.stars} n={x.reviews} example={x.example} />{!x.mine && !x.example && <ReportButton type="business" id={x.id} name={x.name} label="Report this business" />}
    {share && <ShareSheet title={x.name} text={`${x.name} on Jamii`} url={location.href} onClose={() => setShare(false)} />}
  </BookPage>;
}
