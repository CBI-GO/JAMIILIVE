/**
 * v11 Jamii Events: feed of all events, create an event, event profile, posts with photos/videos, likes, comments,
 * join / get ticket / "I'm here", follow updates, sponsors (wanted sponsors, guidelines, applications, chat).
 * Paid tickets are paid straight into the organiser's own Jamii Wallet.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, uploadMedia, kes } from '../api.js';
import { useAuth } from '../auth.jsx';
import { PostCard } from '../components/Feed.jsx';
import { Face, Sheet, ShareSheet } from '../components/Engage.jsx';
import Icon from '../components/Icon.jsx';
import { PayWith, Waiting } from '../components/Money.jsx';
import { askSignIn } from '../components/SignIn.jsx';
import { Alert, Btn, DraftBar, Field, Page, VerifiedTick, useAsync, useDraft } from '../components/ui.jsx';
import { refreshBadges } from '../components/HeaderIcons.jsx';
import { shrinkDoc } from './Join.jsx';
import { coverBg, localPicture } from './Market.jsx';
import { ReportButton } from '../components/Report.jsx';

const CAT = { music: 'Music', sports: 'Sports', church: 'Church', business: 'Business', education: 'Education', community: 'Community', party: 'Party', food: 'Food', tech: 'Tech', other: 'Other' };
const fmtWhen = (d) => new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });
const Name = ({ name, verified }) => <span className="who">{name}{verified && <VerifiedTick size={14} />}</span>;
const initials = (n = '') => n.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
const money = (v) => (Number(v) > 0 ? (kes ? kes(v) : `KES ${Number(v).toLocaleString()}`) : 'Free');

// ---------------- one-time "open your Jamii Wallet" prompt on the home screen ----------------
export function WalletPrompt() {
  const [open, setOpen] = useState(() => { try { return !localStorage.getItem('tt_sp_prompt'); } catch { return false; } });
  const close = () => { try { localStorage.setItem('tt_sp_prompt', '1'); } catch { /* ignore */ } setOpen(false); };
  if (!open) return null;
  return (
    <div className="sheet-backdrop" role="dialog" aria-modal="true" aria-labelledby="sp-title">
      <div className="sheet sp-sheet">
        <span className="sp-ico"><Icon name="wallet" size={28} /></span>
        <h2 id="sp-title">Turn on your Jamii Wallet</h2>
        <p>Pay shops and bills with one tap, send and receive money, and sell event tickets — all from your own free Jamii Wallet.</p>
        <ul className="sp-steps"><li>Your ID number</li><li>Photos of your ID</li><li>Jamii checks them → verified ✓</li></ul>
        <Link className="btn btn-primary btn-lg" to="/wallet" onClick={close}>Open my Jamii Wallet</Link>
        <button className="link" onClick={close}>Later — it's in the menu</button>
      </div>
    </div>
  );
}

// ---------------- list ----------------
function EventCard({ e }) {
  const d = new Date(e.starts_at || Date.now());
  const inner = (
    <>
      <div className="ev-cover" style={{ backgroundImage: e.cover_url ? coverBg(e.cover_url, e.id, e.title) : `url("${localPicture(e.id, e.title)}")` }}>
        {e.starts_at && <span className="ev-date"><b>{d.toLocaleDateString('en-KE', { day: 'numeric', timeZone: 'Africa/Nairobi' })}</b>{d.toLocaleDateString('en-KE', { month: 'short', timeZone: 'Africa/Nairobi' })}</span>}
        <span className={`ev-price ${Number(e.price) > 0 ? '' : 'free'}`}>{e.tiers?.length > 1 ? `From ${money(e.price)}` : money(e.price)}</span>
        {e.business && <span className="ev-tag">Business</span>}
        {e.my_status && <span className="ev-tag mine">{e.my_status === 'paid' ? 'Ticket ✓' : e.my_status === 'pending_payment' ? 'Pay to confirm' : 'Going ✓'}</span>}
      </div>
      <div className="ev-body">
        <b className="ev-title">{e.title}</b>
        <span className="small muted">{e.starts_at ? fmtWhen(e.starts_at) : 'Tickets on sale'}{e.venue ? ` · ${e.venue}` : ''}</span>
        <div className="row-between small"><Name name={e.creator_name} verified={e.creator_verified} />{!e.business && <span className="muted">{e.going} going</span>}</div>
      </div>
    </>
  );
  return e.business ? <Link to={e.url} className="ev-card">{inner}</Link> : <Link to={`/events/${e.id}`} className="ev-card">{inner}</Link>;
}

const CAT_IC = { music: 'mic', sports: 'activity', church: 'heart', business: 'briefcase', education: 'cap', community: 'users', party: 'sparkle', food: 'utensils', tech: 'laptop', other: 'calendar' };
const WHEN = [['', 'Any day'], ['today', 'Today'], ['week', 'This week'], ['weekend', 'Weekend'], ['free', 'Free']];
const dayOf = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
const fits = (e, w) => { if (!w) return true; if (w === 'free') return !(Number(e.price) > 0); if (!e.starts_at) return false; const t = Date.parse(e.starts_at), wd = new Date(t + 3 * 36e5).getUTCDay(); return w === 'today' ? dayOf(t) === dayOf(Date.now()) : w === 'week' ? t < Date.now() + 7 * 864e5 : t < Date.now() + 7 * 864e5 && (wd === 0 || wd === 6 || wd === 5); };
export function EventsHome() {
  const { user } = useAuth(), [sp, setSp] = useSearchParams(), tab = ['feed', 'joined', 'following', 'mine', 'past'].includes(sp.get('tab')) && user ? sp.get('tab') : 'all', [q, setQ] = useState(''), [t, setT] = useState(''), [cat, setCat] = useState(''), [w, setW] = useState('');
  useEffect(() => { const h = setTimeout(() => setT(q.trim()), 280); return () => clearTimeout(h); }, [q]);
  const list = useAsync(() => (tab === 'feed' ? Promise.resolve(null) : api(`/social/events?tab=${tab}${t ? `&q=${encodeURIComponent(t)}` : ''}${cat ? `&category=${cat}` : ''}`)), [tab, t, cat]), items = (list.data?.items || []).filter((e) => fits(e, tab === 'all' ? w : '')), biz = (list.data?.business || []).filter((e) => fits(e, w));
  return (
    <Page title="Events" back="/">
      <section className="evx-new"><div><h2>Having an event?</h2><p>Make a page, sell tickets and check people in at the gate. It takes two minutes.</p><Link to="/events/new" className="btn"><Icon name="plus" size={20} /> Create event</Link></div><span aria-hidden="true"><Icon name="ticket" size={76} /></span></section>
      {user && <div className="so-t evx-t" role="tablist">{[['all', 'Find'], ['joined', 'Going'], ['mine', 'Mine'], ['following', 'Saved'], ['feed', 'Posts']].map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setSp(k === 'all' ? {} : { tab: k }, { replace: true })}>{v}</button>)}</div>}
      {tab === 'feed' ? <Feed /> : <>
        {tab === 'all' && <><div className="pin-top"><label className="brd-q"><Icon name="search" size={19} /><input type="search" placeholder="Event or place" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search events" /></label></div>
          <div className="evx-c" role="group" aria-label="Kind of event">{Object.entries(CAT).map(([k, v]) => <button key={k} type="button" aria-pressed={cat === k} className={cat === k ? 'on' : ''} onClick={() => setCat(cat === k ? '' : k)}><span><Icon name={CAT_IC[k]} size={24} /></span>{v}</button>)}</div>
          <div className="brd-k" role="group" aria-label="When">{WHEN.map(([k, l]) => <button key={k} type="button" aria-pressed={w === k} className={w === k ? 'on' : ''} onClick={() => setW(k)}>{l}</button>)}</div></>}
        {tab === 'joined' && <Link to="/my-events" className="sl-more">My tickets and countdown<Icon name="chevron" size={18} /></Link>}
        {list.error && <Alert>{list.error}</Alert>}
        <div className="ev-grid">{items.map((e) => (tab === 'mine' ? <div key={e.id} className="evx-mine"><EventCard e={{ ...e, my_status: null }} /><div><Link to={`/events/${e.id}/gate`}><Icon name="scan" size={18} />Gate</Link><Link to={`/events/${e.id}/edit`}><Icon name="settings" size={18} />Edit</Link><Link to={`/events/${e.id}/invites`}><Icon name="send" size={18} />Invites</Link><Link to={`/events/${e.id}`}><Icon name="users" size={18} />{e.going}</Link></div></div> : <EventCard key={e.id} e={e} />))}</div>
        {list.data && !items.length && !biz.length && <div className="so-e"><Icon name="calendar" size={32} /><b>{tab === 'mine' ? 'You have not made an event yet' : tab === 'joined' ? 'You are not going to any event yet' : 'No events found'}</b><Link className="btn btn-primary" to={tab === 'joined' ? '/events' : '/events/new'}>{tab === 'joined' ? 'Find events' : 'Create event'}</Link></div>}
        {tab === 'all' && biz.length > 0 && <><h3 className="so-h">From businesses on Jamii</h3><div className="ev-grid">{biz.map((e) => <EventCard key={e.id} e={e} />)}</div></>}
        {tab === 'all' && <Link className="btn btn-primary evx-fab" to="/events/new"><Icon name="plus" size={20} /> Create event</Link>}
      </>}
    </Page>
  );
}

// ---------------- create / edit ----------------
const localInput = (d) => { if (!d) return ''; const x = new Date(d); const off = x.getTimezoneOffset(); return new Date(x.getTime() - off * 60000).toISOString().slice(0, 16); };
const blankTier = (name = '') => ({ name, price: '', capacity: '' });
export function EventForm() {
  const { id } = useParams(), nav = useNavigate(), { user } = useAuth(), editing = !!id;
  const ex = useAsync(() => (editing ? api(`/social/events/${id}`) : Promise.resolve(null)), [id]), w = useAsync(() => api('/w/home').catch(() => null), []);
  // a new event is kept as a draft while it is written (refresh, lost connection, another device)
  const [f, setF, draft] = useDraft('event:new', { title: '', category: 'community', startsAt: '', endsAt: '', venue: '', description: '', price: '', capacity: '', contactPhone: '', contactEmail: '', coverUrl: '' }, { enabled: !editing });
  const [kind, setKind] = useState('free'), [tiers, setTiers] = useState([blankTier('Regular'), blankTier('VIP')]), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [made, setMade] = useState(null), [share, setShare] = useState(false), input = useRef(null);
  useEffect(() => { const e = ex.data?.event; if (e) setF({ title: e.title, category: e.category, startsAt: localInput(e.starts_at), endsAt: localInput(e.ends_at), venue: e.venue || '', description: e.description || '', price: String(Number(e.price) || ''), capacity: e.capacity ? String(e.capacity) : '', contactPhone: e.contact_phone || '', contactEmail: e.contact_email || '', coverUrl: e.cover_url || '' }); }, [ex.data]);
  const put = (x) => setF((o) => ({ ...o, ...x })), set = (k) => (e) => put({ [k]: e.target.value }), num = (v) => v.replace(/\D/g, ''), walletOn = w.data?.client?.waas_status === 'active', tier = (i, x) => setTiers(tiers.map((y, j) => (j === i ? { ...y, ...x } : y)));
  const cover = async (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; setBusy('cover'); setErr(''); try { const small = await shrinkDoc(file, 1400), blob = await (await fetch(small)).blob(), r = await uploadMedia(new File([blob], 'cover.jpg', { type: 'image/jpeg' })); put({ coverUrl: r.url }); } catch (e2) { setErr(e2.message); } finally { setBusy(''); } };
  const at = (days, hour) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return localInput(d); }, toSat = (6 - new Date().getDay() + 7) % 7 || 7;
  const save = async (e) => {
    e.preventDefault(); setBusy('save'); setErr('');
    try {
      const body = { title: f.title, category: f.category, startsAt: new Date(f.startsAt).toISOString(), endsAt: f.endsAt ? new Date(f.endsAt).toISOString() : '', venue: f.venue, description: f.description, coverUrl: f.coverUrl, capacity: f.capacity ? Number(f.capacity) : null, contactPhone: f.contactPhone, contactEmail: f.contactEmail };
      if (editing) { await api(`/social/events/${id}`, { method: 'PATCH', body }); nav(`/events/${id}`, { replace: true }); return; }
      const l = tiers.filter((x) => x.name.trim() && Number(x.price) > 0); if (kind === 'types' && l.length < 2) throw new Error('Give at least two ticket types, each with a name and a price'); if (kind === 'one' && !(Number(f.price) >= 10)) throw new Error('Type the ticket price');
      const r = await api('/social/events', { method: 'POST', body: { ...body, price: kind === 'one' ? Number(f.price) : 0, tiers: kind === 'types' ? l.map((x) => ({ name: x.name.trim(), price: Number(x.price), capacity: x.capacity ? Number(x.capacity) : null })) : [] } }); draft.clear(); setMade(r.event); window.scrollTo(0, 0);
    } catch (e2) { setErr(e2.message); } finally { setBusy(''); }
  };
  const prices = tiers.map((x) => Number(x.price)).filter((x) => x > 0), shown = { id: id || 'new', title: f.title || 'Name of your event', cover_url: f.coverUrl, starts_at: f.startsAt ? new Date(f.startsAt).toISOString() : null, venue: f.venue || 'Place', going: 0, creator_name: user?.name, price: kind === 'one' ? Number(f.price) : kind === 'types' ? Math.min(...prices, Infinity) % Infinity || 0 : 0, tiers: kind === 'types' ? prices : [] };
  if (made) return <Page title="Your event" back="/events"><section className="evx-ok"><span className="wt-i"><Icon name="check" size={38} /></span><h2>{made.title} is live</h2><p>People can find it now. Send the link to your friends and groups, that is how events fill up.</p><EventCard e={made} /><Btn className="btn-lg" onClick={() => setShare(true)}><Icon name="share" size={20} /> Share it</Btn><Link className="btn btn-ghost btn-lg" to={`/events/${made.id}`}>See the page</Link></section>{share && <ShareSheet title={made.title} text={`${made.title}, ${fmtWhen(made.starts_at)}`} url={`${window.location.origin}/events/${made.id}`} onClose={() => setShare(false)} />}</Page>;
  return (
    <Page title={editing ? 'Edit event' : 'Create event'} back={editing ? `/events/${id}` : '/events'}>
      <form className="evx-f" onSubmit={save}>
        <div className="evx-fm">
          <button type="button" className="cover-pick" style={f.coverUrl ? { backgroundImage: `url("${f.coverUrl}")` } : undefined} onClick={() => input.current?.click()} aria-label="Cover photo">{!f.coverUrl ? <><Icon name="image" size={30} /><span>{busy === 'cover' ? 'Uploading…' : 'Add a poster or photo'}</span></> : <span className="cover-change">{busy === 'cover' ? 'Uploading…' : 'Change photo'}</span>}</button><input ref={input} type="file" accept="image/*" hidden onChange={cover} />
          <section className="pf-f"><h3>What is it?</h3><Field label="Event name"><input value={f.title} onChange={set('title')} required minLength={3} maxLength={100} placeholder="Kilimani Jazz Night" /></Field><div className="evx-c small" role="radiogroup" aria-label="Kind of event">{Object.entries(CAT).map(([k, v]) => <button type="button" role="radio" aria-checked={f.category === k} key={k} className={f.category === k ? 'on' : ''} onClick={() => put({ category: k })}><span><Icon name={CAT_IC[k]} size={22} /></span>{v}</button>)}</div></section>
          <section className="pf-f"><h3>When and where?</h3>{!editing && <div className="wl-q">{[['Today 6 pm', at(0, 18)], ['Tomorrow 6 pm', at(1, 18)], ['Saturday 2 pm', at(toSat, 14)]].map(([l, v]) => <button key={l} type="button" className={f.startsAt === v ? 'on' : ''} onClick={() => put({ startsAt: v })}>{l}</button>)}</div>}<div className="ad-two"><Field label="Starts"><input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} required /></Field><Field label="Ends (optional)"><input type="datetime-local" value={f.endsAt} min={f.startsAt} onChange={set('endsAt')} /></Field></div><Field label="Place"><input value={f.venue} onChange={set('venue')} maxLength={160} placeholder="Building or ground, town" /></Field></section>
          {!editing && <section className="pf-f"><h3>Tickets</h3><div className="wl-ch">{[['free', 'Free', 'People tap Join'], ['one', 'One price', 'The same for everybody'], ['types', 'Ticket types', 'Regular, VIP, students']].map(([k, l, s]) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} disabled={k !== 'free' && !walletOn} onClick={() => setKind(k)}><b>{l}</b><small>{s}</small></button>)}</div>
            {!walletOn && w.data !== null && !w.loading && <Link to="/wallet" className="sl-more">Open your Jamii Wallet to sell tickets<Icon name="chevron" size={18} /></Link>}
            {kind === 'one' && <label className="wl-amt"><span>KES</span><input inputMode="numeric" value={f.price} onChange={(e) => put({ price: num(e.target.value) })} placeholder="500" aria-label="Ticket price" /></label>}
            {kind === 'types' && <div className="evx-tt">{tiers.map((x, i) => <div key={i}><input value={x.name} onChange={(e) => tier(i, { name: e.target.value })} maxLength={30} placeholder="Name" aria-label={`Name of ticket ${i + 1}`} /><input inputMode="numeric" value={x.price} onChange={(e) => tier(i, { price: num(e.target.value) })} placeholder="KES" aria-label={`Price of ticket ${i + 1}`} /><input inputMode="numeric" value={x.capacity} onChange={(e) => tier(i, { capacity: num(e.target.value) })} placeholder="Places" aria-label={`How many of ticket ${i + 1}`} /><button type="button" disabled={tiers.length < 3} onClick={() => setTiers(tiers.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="close" size={17} /></button></div>)}{tiers.length < 6 && <button type="button" className="link" onClick={() => setTiers([...tiers, blankTier()])}>One more ticket type</button>}</div>}
            {kind !== 'free' && <p className="muted small">The money goes straight to your own Jamii Wallet. Prices cannot change after you create the event.</p>}</section>}
          <section className="pf-f"><h3>More about it</h3><Field label="Tell people what to expect"><textarea rows={4} value={f.description} onChange={set('description')} maxLength={3000} placeholder="Who plays, what to bring, parking, age" /></Field><div className="ad-two"><Field label="Places in all (optional)"><input inputMode="numeric" value={f.capacity} onChange={(e) => put({ capacity: num(e.target.value) })} placeholder="No limit" /></Field><Field label="Phone for questions"><input inputMode="tel" value={f.contactPhone} onChange={set('contactPhone')} placeholder={user?.phone ? `0${user.phone.slice(3)}` : ''} /></Field></div><Field label="Email (optional)"><input type="email" value={f.contactEmail} onChange={set('contactEmail')} /></Field></section>
          {!editing && <DraftBar draft={draft} what="event" />}
          <Alert>{err}</Alert><Btn type="submit" className="btn-lg" loading={busy === 'save'} disabled={busy === 'cover'}>{editing ? 'Save' : 'Create event'}</Btn>
        </div>
        <aside className="evx-pv" aria-hidden="true"><b>How people see it</b><div inert=""><EventCard e={shown} /></div></aside>
      </form>
    </Page>
  );
}

// ---------------- posts ----------------
export function Composer({ eventId, onPosted, endpoint, placeholder, pages }) {
  const [as, setAs] = useState(''), [kind, setKind] = useState('news');
  const [body, setBody] = useState(''); const [media, setMedia] = useState([]); const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const pick = useRef(null);
  const add = async (e) => {
    const files = [...(e.target.files || [])].slice(0, 6 - media.length); e.target.value = '';
    for (const file of files) {
      setBusy('up'); setErr('');
      try {
        let f = file;
        if (file.type.startsWith('image/') && file.type !== 'image/gif') { const small = await shrinkDoc(file, 1600); f = new File([await (await fetch(small)).blob()], 'photo.jpg', { type: 'image/jpeg' }); }
        const r = await uploadMedia(f); setMedia((m) => [...m, r]);
      } catch (e2) { setErr(e2.message); } finally { setBusy(''); }
    }
  };
  const post = async () => {
    setBusy('post'); setErr('');
    try { await api(endpoint || `/social/events/${eventId}/posts`, { method: 'POST', body: { body, media, ...(as ? { shopId: as, kind } : {}) } }); setBody(''); setMedia([]); onPosted(); }
    catch (e2) { setErr(e2.message); } finally { setBusy(''); }
  };
  return (
    <div className="card composer">
      {pages?.length > 0 && <div className="grid-2"><label className="field"><span className="field-label">Post as</span><select value={as} onChange={(e) => setAs(e.target.value)}><option value="">Me</option>{pages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        {as && <label className="field"><span className="field-label">Type</span><select value={kind} onChange={(e) => setKind(e.target.value)}>{[['news', 'News'], ['offer', 'Offer'], ['notice', 'Notice'], ['hiring', 'Hiring'], ['tip', 'Good to know']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>}</div>}
      <textarea rows={2} placeholder={placeholder || "Share something about this event…"} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} aria-label="Write a post" />
      {media.length > 0 && <div className="media-strip">{media.map((m, i) => <div key={i} className="media-thumb">{m.type === 'video' ? <video src={m.url} muted /> : <img src={m.url} alt="" />}<button type="button" aria-label="Remove" onClick={() => setMedia(media.filter((_, j) => j !== i))}>×</button></div>)}</div>}
      <div className="row-between">
        <div className="row gap">
          <button type="button" className="btn btn-ghost btn-small" onClick={() => pick.current?.click()} disabled={busy === 'up' || media.length >= 6}><Icon name="image" size={18} /> {busy === 'up' ? 'Uploading…' : 'Photo / video'}</button>
          <input ref={pick} type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple hidden onChange={add} />
        </div>
        <Btn className="btn-small" loading={busy === 'post'} disabled={!body.trim() && !media.length} onClick={post}><Icon name="send" size={16} /> Post</Btn>
      </div>
      {err && <Alert>{err}</Alert>}
    </div>
  );
}

function Feed() {
  const [scope, setScope] = useState('all');
  const d = useAsync(() => api(`/social/feed?scope=${scope}`), [scope]);
  const [more, setMore] = useState([]); const [end, setEnd] = useState(false);
  useEffect(() => { setMore([]); setEnd(false); }, [scope]);
  const items = [...(d.data?.items || []), ...more];
  const loadMore = async () => { const last = items[items.length - 1]; if (!last) return; const r = await api(`/social/feed?scope=${scope}&before=${encodeURIComponent(last.created_at)}`); setMore((m) => [...m, ...r.items]); if (r.items.length < 20) setEnd(true); };
  return (
    <div className="stack">
      <div className="chips">{[['all', 'All events'], ['following', 'My events']].map(([k, v]) => <button key={k} className={`chip ${scope === k ? 'on' : ''}`} onClick={() => setScope(k)}>{v}</button>)}</div>
      {d.error && <Alert>{d.error}</Alert>}
      {items.map((p) => <PostCard key={p.id} p={p} showEvent />)}
      {d.data && !items.length && <div className="empty-card"><Icon name="image" size={28} /><b>No posts yet</b><span className="small muted">Join or follow events to see their updates here.</span></div>}
      {items.length >= 20 && !end && <button className="btn btn-ghost" onClick={loadMore}>Show more</button>}
    </div>
  );
}

// ---------------- event profile ----------------
/** Choose the ticket, how many, and pay from the wallet or any number. */
function BuySheet({ e, onClose, onPaid }) {
  const { user } = useAuth(), nav = useNavigate(), types = e.tiers || [], [tier, setTier] = useState(types.find((x) => x.left !== 0)?.id || ''), [me, setMe] = useState(!e.my_status || e.my_status === 'pending_payment'), [friends, setFriends] = useState([]), [job, setJob] = useState(null), one = types.find((x) => x.id === tier)?.price ?? Number(e.price), list = friends.map((p) => p.trim()).filter(Boolean), n = list.length + (me ? 1 : 0), total = one * n;
  const look = async () => { const r = await api(`/social/groups/${job.groupId}`), s = r.group.status === 'pending' && ['FAILED', 'TIMEOUT'].includes(r.group.payment_status) ? 'failed' : r.group.status; return { done: s !== 'pending', ok: s === 'paid', why: r.group.result_desc || 'Nobody answered the prompt.' }; };
  return (
    <Sheet title={job ? e.title : 'Get your ticket'} onClose={onClose}>
      {job ? <div className="stack"><Waiting look={look} okText={n > 1 ? `${n} tickets are paid` : 'You have your ticket'} onOk={onPaid} onBack={() => setJob(null)} />{job.paid !== false && <Btn variant="ghost" onClick={() => nav(me ? `/events/${e.id}/ticket` : '/my-events')}>See my ticket</Btn>}</div> : <div className="stack">
        {types.length > 0 && <div className="evx-ty" role="radiogroup" aria-label="Ticket type">{types.map((x) => <button key={x.id} type="button" role="radio" aria-checked={tier === x.id} disabled={x.left === 0} className={tier === x.id ? 'on' : ''} onClick={() => setTier(x.id)}><span><b>{x.name}</b><small>{x.left === 0 ? 'Sold out' : x.left != null && x.left <= 20 ? `Only ${x.left} left` : 'Available'}</small></span><strong>{money(x.price)}</strong></button>)}</div>}
        <label className="switch-row"><span className="grow"><b>A ticket for me</b><span className="small muted">{user?.name}</span></span><input type="checkbox" checked={me} disabled={e.my_status === 'paid'} onChange={(x) => setMe(x.target.checked)} /></label>
        {friends.map((p, i) => <div key={i} className="row gap"><input className="grow" inputMode="tel" autoFocus={!p} value={p} onChange={(x) => setFriends(friends.map((y, j) => (j === i ? x.target.value : y)))} placeholder="Friend’s number" aria-label={`Number of friend ${i + 1}`} /><button type="button" className="icon-btn" onClick={() => setFriends(friends.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="close" size={18} /></button></div>)}
        {friends.length < 9 && <button type="button" className="link" onClick={() => setFriends([...friends, ''])}>Pay for a friend too</button>}
        <PayWith terms="#events" amount={total} disabled={!n || (types.length > 0 && !tier)} label={n > 1 ? `Pay for ${n}:` : 'Pay'} pay={(how) => api(`/social/events/${e.id}/group-pay`, { method: 'POST', body: { phones: list, includeMe: me, tier: tier || undefined, ...how } })} onDone={setJob} /></div>}
    </Sheet>
  );
}
const gcal = (e) => { const f = (d) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, ''), end = e.ends_at || new Date(Date.parse(e.starts_at) + 3 * 36e5); return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${f(e.starts_at)}/${f(end)}&location=${encodeURIComponent(e.venue || '')}&details=${encodeURIComponent(`${window.location.origin}/events/${e.id}`)}`; };
const until = (d) => { const m = Math.round((Date.parse(d) - Date.now()) / 6e4); return m <= 0 ? null : m < 60 ? `Starts in ${m} min` : m < 1440 ? `Starts in ${Math.round(m / 60)} hours` : `Starts in ${Math.round(m / 1440)} days`; };
export function EventPage() {
  const { id } = useParams(), { user } = useAuth(), nav = useNavigate(), d = useAsync(() => api(`/social/events/${id}`), [id, user?.id]), posts = useAsync(() => api(`/social/events/${id}/posts`).catch(() => ({ items: [] })), [id]), [tab, setTab] = useState('about'), [msg, setMsg] = useState({}), [busy, setBusy] = useState(''), [buy, setBuy] = useState(false), [share, setShare] = useState(false);
  const e = d.data?.event;
  if (!e) return <Page title="Event" back="/events">{d.error ? <Alert>{d.error}</Alert> : <div className="sc sc-wait" aria-hidden="true"><i /><i /><i /></div>}</Page>;
  const owner = d.data.owner, live = d.data.live, mine = e.my_status, going = mine && mine !== 'pending_payment', paid = Number(e.price) > 0, cancelled = e.status === 'cancelled', over = Date.parse(e.ends_at || e.starts_at) + (e.ends_at ? 0 : 12 * 36e5) < Date.now(), day = new Date(e.starts_at), need = (fn) => () => (user ? fn() : askSignIn()), full = e.capacity && e.going >= e.capacity;
  const act = async (k, fn) => { setBusy(k); setMsg({}); try { const out = await fn(); if (out) setMsg({ ok: out }); d.reload(); } catch (x) { setMsg({ err: x.message }); } finally { setBusy(''); } };
  const join = need(() => act('join', async () => { await api(`/social/events/${id}/join`, { method: 'POST' }); return 'You are going. News about the event comes to your bell.'; }));
  const main = cancelled || over ? null : going ? <Link className="btn btn-primary btn-lg" to={`/events/${id}/ticket`}><Icon name="qr" size={20} /> My ticket</Link> : owner ? <Link className="btn btn-primary btn-lg" to={`/events/${id}/gate`}><Icon name="scan" size={20} /> Open the gate</Link> : <Btn className="btn-lg" disabled={!!full || e.is_example} loading={busy === 'join'} onClick={paid ? need(() => setBuy(true)) : join}>{e.is_example ? 'Example event' : full ? 'Full' : paid ? 'Get ticket' : 'Join'}</Btn>;
  return (
    <Page title={e.title} back="/events" action={<button type="button" className="icon-btn" onClick={() => setShare(true)} aria-label="Share"><Icon name="share" size={20} /></button>}>
      <article className="evx">
        <div className="evx-h" style={{ backgroundImage: e.cover_url ? coverBg(e.cover_url, e.id, e.title) : `url("${localPicture(e.id, e.title)}")` }}><span className="evx-d"><b>{day.toLocaleDateString('en-KE', { day: 'numeric', timeZone: 'Africa/Nairobi' })}</b>{day.toLocaleDateString('en-KE', { month: 'short', timeZone: 'Africa/Nairobi' })}</span>{!cancelled && (live ? <span className="evx-s on">Happening now</span> : until(e.starts_at) && <span className="evx-s">{until(e.starts_at)}</span>)}</div>
        <div className="evx-m">
          <h2>{e.title}</h2>{cancelled && <Alert>This event was cancelled.</Alert>}
          <Link to={`/onea/u/${e.creator_user_id}`} className="evx-o"><Face p={{ id: e.creator_user_id, name: e.creator_name }} size={40} /><span><small>Organiser</small><b><Name name={e.creator_name} verified={e.creator_verified} /></b></span></Link>
          <div className="evx-w"><a href={gcal(e)} target="_blank" rel="noreferrer"><Icon name="calendar" size={24} /><span><b>{fmtWhen(e.starts_at)}</b><small>{e.ends_at ? `Ends ${fmtWhen(e.ends_at)}. ` : ''}Add to my calendar</small></span></a>{e.venue && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.venue)}`} target="_blank" rel="noreferrer"><Icon name="mapPin" size={24} /><span><b>{e.venue}</b><small>See the way</small></span></a>}</div>
          {d.data.people?.length > 0 ? <button type="button" className="evx-g" onClick={() => setTab('people')}><span>{d.data.people.slice(0, 5).map((p) => <Face key={p.user_id} p={{ id: p.user_id, name: p.user_name }} size={32} />)}</span><b>{e.going} going</b></button> : e.going > 0 && <p className="evx-g"><b>{e.going} going</b></p>}
          {e.tiers?.length > 0 && !going && !owner && !over && !cancelled && <div className="evx-ty">{e.tiers.map((x) => <button key={x.id} type="button" disabled={x.left === 0 || e.is_example} onClick={need(() => setBuy(true))}><span><b>{x.name}</b><small>{x.left === 0 ? 'Sold out' : x.left != null && x.left <= 20 ? `Only ${x.left} left` : 'Available'}</small></span><strong>{money(x.price)}</strong></button>)}</div>}
          <div className="evx-a">
            <button type="button" aria-pressed={e.following} className={e.following ? 'on' : ''} disabled={busy === 'follow'} onClick={need(() => act('follow', async () => { await api(`/social/events/${id}/follow`, { method: 'POST', body: { on: !e.following } }); }))}><Icon name="star" size={22} />{e.following ? 'Saved' : 'Save'}</button>
            {!owner && <button type="button" disabled={busy === 'chat'} onClick={need(() => act('chat', async () => { const r = await api('/social/chats', { method: 'POST', body: { eventId: id } }); nav(`/messages/${r.id}`); }))}><Icon name="chat" size={22} />Ask</button>}
            {owner && <Link to={`/events/${id}/edit`}><Icon name="settings" size={22} />Edit</Link>}
            {owner && <Link to={`/events/${id}/invites`}><Icon name="send" size={22} />Invitations</Link>}
            {paid && !owner && going && !over && <button type="button" onClick={need(() => setBuy(true))}><Icon name="ticket" size={22} />Buy more</button>}
            <button type="button" onClick={() => setShare(true)}><Icon name="share" size={22} />Share</button>
            {!owner && <ReportButton type="event" id={id} name={e.title} className="" size={22} />}
            {(going || owner) && live && !e.my_here_at && !cancelled && <button type="button" disabled={busy === 'here'} onClick={() => act('here', async () => { await api(`/social/events/${id}/here`, { method: 'POST' }); return 'Welcome! People can see that you are here.'; })}><Icon name="mapPin" size={22} />I am here</button>}</div>
          <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
          <div className="so-t" role="tablist">{[['about', 'About'], ['posts', `Posts${e.posts ? ` (${e.posts})` : ''}`], ['people', 'People'], ['sponsors', 'Sponsors']].map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v}</button>)}</div>
          {tab === 'about' && <section className="evx-b">{e.description ? <p className="pre">{e.description}</p> : <p className="muted">The organiser has not written more yet.</p>}
            {(e.contact_phone || e.contact_email) && <div className="row gap">{e.contact_phone && <a className="btn btn-ghost" href={`tel:+${e.contact_phone}`}><Icon name="phone" size={18} /> Call</a>}{e.contact_email && <a className="btn btn-ghost" href={`mailto:${e.contact_email}`}>Email</a>}</div>}
            {going && !owner && mine !== 'paid' && <button type="button" className="link" onClick={() => act('leave', async () => { await api(`/social/events/${id}/leave`, { method: 'POST' }); return 'You left the event'; })}>I am not going any more</button>}
            {owner && !cancelled && <Btn variant="danger-soft" loading={busy === 'cancel'} onClick={() => window.confirm('Cancel this event? Everyone going will be told.') && act('cancel', async () => { await api(`/social/events/${id}/cancel`, { method: 'POST', body: {} }); return 'Event cancelled'; })}>Cancel the event</Btn>}</section>}
          {tab === 'posts' && <div className="stack">{!cancelled && (owner || mine || e.following) ? <Composer eventId={id} onPosted={() => { posts.reload(); d.reload(); }} /> : <p className="muted center">Join or save the event to post here.</p>}{(posts.data?.items || []).map((p) => <PostCard key={p.id} p={p} onChanged={posts.reload} />)}{posts.data && !posts.data.items.length && <p className="sl-none">No posts yet.</p>}</div>}
          {tab === 'people' && (user ? <People id={id} /> : <p className="sl-none">Sign in to see who is going.</p>)}
          {tab === 'sponsors' && (user ? <Sponsors id={id} owner={owner} cancelled={cancelled} /> : <p className="sl-none">Sign in to see the sponsors.</p>)}
        </div>
      </article>
      {main && <div className="evx-bar"><span>{going ? <b>You are going</b> : owner ? <b>{e.going} going</b> : <><b>{e.tiers?.length > 1 ? `From ${money(e.price)}` : money(e.price)}</b><small>{full ? 'No places left' : e.capacity ? `${Math.max(0, e.capacity - e.going)} places left` : 'Ticket on your phone'}</small></>}</span>{main}</div>}
      {buy && <BuySheet e={e} onClose={() => { setBuy(false); d.reload(); }} onPaid={d.reload} />}
      {share && <ShareSheet title={e.title} text={`${e.title}, ${fmtWhen(e.starts_at)}`} url={`${window.location.origin}/events/${id}`} onClose={() => setShare(false)} />}
    </Page>
  );
}

function People({ id }) {
  const d = useAsync(() => api(`/social/events/${id}/people`), [id]);
  return (
    <section className="card stack">
      {(d.data?.items || []).map((p) => <div key={p.user_id} className="row-between person"><div className="row gap"><span className="avatar-sm">{initials(p.user_name)}</span><Name name={p.user_name} verified={p.user_verified} /></div><span className="small muted">{p.here_at ? 'Here ✓' : p.status === 'paid' ? 'Ticket' : p.status === 'pending_payment' ? 'Paying' : 'Going'}</span></div>)}
      {d.data && !d.data.items.length && <p className="muted small">Nobody yet — be the first.</p>}
    </section>
  );
}

// ---------------- sponsors ----------------
function Sponsors({ id, owner, cancelled }) {
  const nav = useNavigate();
  const d = useAsync(() => api(`/social/events/${id}/sponsors`), [id]);
  const [mode, setMode] = useState('');
  const s = d.data;
  if (!s) return d.error ? <Alert>{d.error}</Alert> : <p className="muted">Loading…</p>;
  if (owner && (mode === 'edit' || (!s.enabled && mode !== 'view'))) return <SponsorSettings id={id} s={s} onSaved={() => { setMode('view'); d.reload(); }} />;
  return (
    <div className="stack">
      {!s.enabled && <section className="card stack center"><Icon name="handshake" size={28} /><b>Not looking for sponsors</b>{owner && <Btn onClick={() => setMode('edit')}>Look for sponsors</Btn>}</section>}
      {s.enabled && <>
        <section className="card stack">
          <div className="row-between"><b>Sponsors wanted</b>{owner && <button className="link small" onClick={() => setMode('edit')}>Edit</button>}</div>
          {s.slots.map((x) => <div key={x.id} className="slot"><div className="row-between"><b>{x.title}</b>{x.amount ? <span className="small">{money(x.amount)}</span> : null}</div>{x.description && <span className="small">{x.description}</span>}{x.perks && <span className="small muted">You get: {x.perks}</span>}<span className="small muted">{x.taken}/{x.quantity} taken</span></div>)}
          {!s.slots.length && <span className="small muted">Any kind of support is welcome.</span>}
        </section>
        {s.guidelines && <section className="card stack"><b>Sponsor guidelines</b><p className="pre small">{s.guidelines}</p></section>}
        {s.contact && (s.contact.phone || s.contact.email) && <section className="card stack small"><b>Organiser contact</b>{s.contact.phone && <a className="link" href={`tel:+${s.contact.phone}`}>+{s.contact.phone}</a>}{s.contact.email && <a className="link" href={`mailto:${s.contact.email}`}>{s.contact.email}</a>}</section>}
        {!owner && s.mine && <section className="card stack"><div className="row-between"><b>Your application</b><span className={`pill pill-${s.mine.status === 'accepted' ? 'ok' : 'wait'}`}>{s.mine.status}</span></div><span className="small">{s.mine.org_name}: {s.mine.offer}</span>{s.mine.note && <span className="small muted">Organiser: {s.mine.note}</span>}{s.mine.conversation_id && <Link className="btn btn-ghost" to={`/messages/${s.mine.conversation_id}`}><Icon name="chat" size={16} /> Chat with organiser</Link>}</section>}
        {!owner && !cancelled && (!s.mine || s.mine.status !== 'pending') && (mode === 'apply' ? <SponsorApply id={id} slots={s.slots} onDone={(r) => { d.reload(); setMode(''); if (r?.conversationId) nav(`/messages/${r.conversationId}`); }} /> : <Btn className="btn-lg" onClick={() => setMode('apply')}><Icon name="handshake" size={18} /> Apply to sponsor</Btn>)}
        {owner && <SponsorApplications id={id} items={s.applications} onChanged={d.reload} />}
      </>}
    </div>
  );
}

function SponsorSettings({ id, s, onSaved }) {
  const [f, setF] = useState({ enabled: true, guidelines: s.guidelines || '', contactPhone: s.contact?.phone || '', contactEmail: s.contact?.email || '' });
  const [slots, setSlots] = useState(s.slots.length ? s.slots.map((x) => ({ id: x.id, title: x.title, description: x.description || '', amount: x.amount ? String(Number(x.amount)) : '', quantity: String(x.quantity), perks: x.perks || '' })) : [{ title: 'Main sponsor', description: '', amount: '', quantity: '1', perks: '' }]);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const upd = (i, k) => (e) => setSlots(slots.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)));
  const save = async (enabled) => {
    setBusy(true); setErr('');
    try {
      await api(`/social/events/${id}/sponsors`, {
        method: 'PUT', body: {
          enabled, guidelines: f.guidelines, contactPhone: f.contactPhone, contactEmail: f.contactEmail,
          slots: slots.filter((x) => x.title.trim()).map((x) => ({ id: x.id || undefined, title: x.title, description: x.description, amount: x.amount ? Number(x.amount) : null, quantity: Number(x.quantity) || 1, perks: x.perks }))
        }
      });
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <section className="card stack">
      <b>Sponsors you want</b>
      {slots.map((x, i) => (
        <div key={i} className="slot-edit stack">
          <div className="row gap"><input aria-label="Sponsor type" placeholder="e.g. Main sponsor, Drinks partner" value={x.title} onChange={upd(i, 'title')} /><button type="button" className="icon-btn ghost" aria-label="Remove" onClick={() => setSlots(slots.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button></div>
          <div className="grid-2"><input aria-label="Amount wanted" inputMode="numeric" placeholder="Amount (KES, optional)" value={x.amount} onChange={(e) => setSlots(slots.map((y, j) => (j === i ? { ...y, amount: e.target.value.replace(/\D/g, '') } : y)))} /><input aria-label="How many" inputMode="numeric" placeholder="How many" value={x.quantity} onChange={(e) => setSlots(slots.map((y, j) => (j === i ? { ...y, quantity: e.target.value.replace(/\D/g, '') } : y)))} /></div>
          <input aria-label="What you need" placeholder="What you need (money, drinks, sound, venue…)" value={x.description} onChange={upd(i, 'description')} />
          <input aria-label="What they get" placeholder="What they get (logo on poster, stand, mentions…)" value={x.perks} onChange={upd(i, 'perks')} />
        </div>
      ))}
      <button type="button" className="btn btn-ghost btn-small" onClick={() => setSlots([...slots, { title: '', description: '', amount: '', quantity: '1', perks: '' }])}><Icon name="plus" size={16} /> Add sponsor type</button>
      <Field label="Sponsor guidelines" hint="Rules, brands you accept, deadlines, how payment or goods are handled."><textarea rows={4} value={f.guidelines} onChange={(e) => setF({ ...f, guidelines: e.target.value })} maxLength={4000} /></Field>
      <div className="grid-2">
        <Field label="Contact phone"><input inputMode="tel" value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} /></Field>
        <Field label="Contact email"><input type="email" value={f.contactEmail} onChange={(e) => setF({ ...f, contactEmail: e.target.value })} /></Field>
      </div>
      <Alert>{err}</Alert>
      <Btn loading={busy} onClick={() => save(true)}>Save and show to sponsors</Btn>
      {s.enabled && <button className="link small" onClick={() => save(false)}>Stop looking for sponsors</button>}
    </section>
  );
}

function SponsorApply({ id, slots, onDone }) {
  const { user } = useAuth();
  const [f, setF] = useState({ slotId: slots[0]?.id || '', orgName: '', contactName: user?.name || '', phone: user?.phone ? `0${String(user.phone).slice(3)}` : '', email: user?.email || '', offer: '', amount: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await api(`/social/events/${id}/sponsors/apply`, { method: 'POST', body: { ...f, slotId: f.slotId || null, amount: f.amount ? Number(f.amount) : null } }); refreshBadges(); onDone(r); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <form className="card stack" onSubmit={send}>
      <b>Apply to sponsor</b>
      {slots.length > 0 && <Field label="Sponsor type"><select value={f.slotId} onChange={set('slotId')}>{slots.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}<option value="">Other support</option></select></Field>}
      <Field label="Business / organisation *"><input value={f.orgName} onChange={set('orgName')} required minLength={2} /></Field>
      <div className="grid-2"><Field label="Contact person *"><input value={f.contactName} onChange={set('contactName')} required /></Field><Field label="Phone *"><input inputMode="tel" value={f.phone} onChange={set('phone')} required /></Field></div>
      <Field label="Email"><input type="email" value={f.email} onChange={set('email')} /></Field>
      <Field label="What you offer *"><textarea rows={3} value={f.offer} onChange={set('offer')} required minLength={5} placeholder="Money, drinks, sound system, venue, media…" /></Field>
      <Field label="Value (KES, optional)"><input inputMode="numeric" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value.replace(/\D/g, '') })} /></Field>
      <Alert>{err}</Alert>
      <Btn type="submit" loading={busy}>Send application</Btn>
      <span className="small muted">The organiser gets your details and a chat opens in Messages.</span>
    </form>
  );
}

function SponsorApplications({ id, items, onChanged }) {
  const [busy, setBusy] = useState('');
  const decide = async (a, status) => { setBusy(a.id + status); try { await api(`/social/events/${id}/sponsors/applications/${a.id}`, { method: 'POST', body: { status } }); onChanged(); } finally { setBusy(''); } };
  return (
    <section className="card stack">
      <b>Applications ({items.length})</b>
      {items.map((a) => (
        <div key={a.id} className="app-row stack">
          <div className="row-between"><b>{a.org_name}</b><span className={`pill pill-${a.status === 'accepted' ? 'ok' : a.status === 'declined' ? 'muted' : 'wait'}`}>{a.status}</span></div>
          <span className="small">{a.slot_title ? `${a.slot_title} · ` : ''}{a.offer}{a.amount ? ` · ${money(a.amount)}` : ''}</span>
          <span className="small muted">{a.contact_name} · <a className="link" href={`tel:+${a.phone}`}>+{a.phone}</a>{a.email ? <> · <a className="link" href={`mailto:${a.email}`}>{a.email}</a></> : null}</span>
          <div className="row gap wrap-row">
            {a.conversation_id && <Link className="btn btn-ghost btn-small" to={`/messages/${a.conversation_id}`}><Icon name="chat" size={14} /> Chat</Link>}
            {a.status === 'pending' && <><Btn className="btn-small" loading={busy === a.id + 'accepted'} onClick={() => decide(a, 'accepted')}>Accept</Btn><Btn variant="ghost" className="btn-small" loading={busy === a.id + 'declined'} onClick={() => decide(a, 'declined')}>Decline</Btn></>}
          </div>
        </div>
      ))}
      {!items.length && <span className="small muted">No applications yet. Share your event so sponsors find it.</span>}
    </section>
  );
}
// ---------------- My calendar: events, trips and programme reminders in one place ----------------
const CAL_KEY = 'tt_cal_sources';
const SOURCES = [['events', 'Events & tickets', 'calendar'], ['trips', 'Trips', 'bus'], ['shows', 'TV & radio reminders', 'clock'], ['hub', 'Hub tasks & reminders', 'check']];
const todayKE = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const dayKE = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
const timeKE = (iso) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' });
const icsTime = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (x) => String(x || '').replace(/[\\,;]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');

/**
 * Each part of Jamii stays in charge of its own dates: this page only reads them (as the signed-in person),
 * so a changed event or trip shows here at once and nothing is copied. "Add to my phone's calendar" downloads them.
 */
export function MyCalendar() {
  const [on, setOn] = useState(() => { try { return JSON.parse(localStorage.getItem(CAL_KEY)) || ['events', 'trips', 'shows', 'hub']; } catch { return ['events', 'trips', 'shows', 'hub']; } });
  const events = useAsync(() => api('/social/my-events'), []), trips = useAsync(() => api('/travel/bookings'), []), shows = useAsync(() => api(`/radio/guide?date=${todayKE()}&view=week`), []), hub = useAsync(() => api('/hub'), []);
  const toggle = (k) => { const next = on.includes(k) ? on.filter((x) => x !== k) : [...on, k]; setOn(next); try { localStorage.setItem(CAL_KEY, JSON.stringify(next)); } catch { /* private mode */ } };
  const now = Date.now(), soon = now + 60 * 864e5;
  const rows = [
    ...(on.includes('events') ? (events.data?.items || []).filter((e) => e.starts_at).map((e) => ({ id: `e${e.id}`, src: 'events', at: e.starts_at, end: e.ends_at, title: e.title, sub: [e.venue, e.ticket_status === 'paid' ? 'You have a ticket' : e.mine ? 'Your event' : null].filter(Boolean).join(' · '), to: `/events/${e.id}` })) : []),
    ...(on.includes('trips') ? (trips.data?.items || []).filter((b) => b.trip?.departsAt).map((b) => ({ id: `t${b.id}`, src: 'trips', at: b.trip.departsAt, end: b.trip.arrivesAt, title: `${b.trip.from} → ${b.trip.to}`, sub: [b.trip.operator?.name, `Booking ${b.code}`, b.status === 'pending' ? 'not paid yet' : null].filter(Boolean).join(' · '), to: '/getgo/trips' })) : []),
    ...(on.includes('shows') ? (shows.data?.items || []).filter((p) => p.is_reminder).map((p) => ({ id: `p${p.id}`, src: 'shows', at: p.starts_at, end: p.ends_at, title: p.title, sub: `${p.channel_name} · reminder 10 min before`, to: `/live/c/${p.channel_id}` })) : []),
    ...(on.includes('hub') ? (hub.data?.items || []).filter((x) => x.due && x.status !== 'done' && x.kind !== 'note').map((x) => ({ id: `h${x.id}`, src: 'hub', at: new Date(Date.parse(`${x.due.length > 10 ? x.due : `${x.due}T08:00`}:00+03:00`)).toISOString(), title: x.title, sub: [x.kind === 'reminder' ? 'Reminder' : 'Task', x.repeat !== 'none' ? `repeats ${x.repeat}` : null, x.folder].filter(Boolean).join(' · '), to: `/hub?item=${x.id}` })) : []),
  ].filter((x) => { const t = Date.parse(x.at); return (x.src === 'hub' ? t >= now - 30 * 864e5 : t >= now - 6 * 36e5) && t <= soon; }).sort((a, b) => a.at.localeCompare(b.at));
  const days = []; for (const r of rows) { const d = dayKE(r.at); if (days.at(-1)?.d !== d) days.push({ d, items: [] }); days.at(-1).items.push(r); }
  const loading = events.loading || trips.loading || shows.loading || hub.loading, errors = [events.error, trips.error, shows.error, hub.error].filter(Boolean);
  const exportIcs = () => {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Jamii//My calendar//EN', 'CALSCALE:GREGORIAN',
      ...rows.flatMap((r) => ['BEGIN:VEVENT', `UID:${r.id}@jamii`, `DTSTAMP:${icsTime(new Date().toISOString())}`, `DTSTART:${icsTime(r.at)}`, `DTEND:${icsTime(r.end || new Date(Date.parse(r.at) + 36e5).toISOString())}`, `SUMMARY:${icsText(r.title)}`, `DESCRIPTION:${icsText(r.sub)}`, `URL:${location.origin}${r.to}`, 'END:VEVENT']), 'END:VCALENDAR'];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' })); a.download = 'jamii-calendar.ics'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const label = (d) => { const t = todayKE(); if (d === t) return 'Today'; const tm = new Date(`${t}T12:00:00+03:00`); tm.setDate(tm.getDate() + 1); return d === dayKE(tm.toISOString()) ? 'Tomorrow' : new Date(`${d}T12:00:00+03:00`).toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long' }); };
  return (
    <Page title="My calendar" subtitle="Events, trips, tasks and reminders · next 60 days" back={-1}>
      <section className="card stack">
        <div className="row wrap" role="group" aria-label="Show">{SOURCES.map(([k, l, ic]) => <button key={k} type="button" aria-pressed={on.includes(k)} className={`btn btn-small ${on.includes(k) ? 'btn-primary' : 'btn-ghost'}`} onClick={() => toggle(k)}><Icon name={ic} size={14} /> {l}</button>)}</div>
        {rows.length > 0 && <button type="button" className="btn btn-ghost btn-small" onClick={exportIcs}><Icon name="calendar" size={14} /> Add these to my phone’s calendar (.ics)</button>}
      </section>
      {errors.length > 0 && <Alert>Some dates could not load: {errors.join(' · ')}</Alert>}
      {loading && !rows.length && <p className="small muted">Loading your dates…</p>}
      {!loading && !rows.length && <section className="card stack center"><b>Nothing coming up</b><span className="small muted">Tickets you buy, trips you book and programmes you ask to be reminded about show here.</span><div className="row wrap center-row"><Link className="btn btn-ghost btn-small" to="/events">Find events</Link><Link className="btn btn-ghost btn-small" to="/getgo">Book a trip</Link><Link className="btn btn-ghost btn-small" to="/live/guide">Programme guide</Link></div></section>}
      {days.map((g) => (
        <section key={g.d} className="card stack" style={{ gap: 6 }}>
          <b>{label(g.d)}</b>
          {g.items.map((r) => <Link key={r.id} to={r.to} className="list-row" style={{ color: 'inherit', alignItems: 'center' }}>
            <span style={{ minWidth: 52 }} className="small"><b>{timeKE(r.at)}</b></span>
            <span className="grow"><b>{r.title}</b>{r.sub && <span className="small muted" style={{ display: 'block' }}>{r.sub}</span>}</span>
            <Icon name={SOURCES.find((x) => x[0] === r.src)?.[2] || 'calendar'} size={16} />
          </Link>)}
        </section>
      ))}
    </Page>
  );
}