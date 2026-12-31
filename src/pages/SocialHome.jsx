/**
 * JAMII SOCIAL: one place for everybody who can post: people, shops, companies, schools, clubs and stations.
 *   Feed     stories on top, then posts with reels, people, pages and groups between them       /social
 *   Reels    every video on the whole screen, swipe up for the next                              /social/reels
 *   People   who to follow, requests, connections                                                 /social/people
 *   Groups   open and closed groups with their own posts                                          /social/groups, /social/g/:id
 *   Pages    companies, schools, shops and clubs                                                  /social/pages
 *   Saved    what you kept for later       /social/saved          Adverts   show your post to more people   /social/ads
 * A person's page (/social/u/:id) has posts, reels, photos and the CV together. The order of the feed is made in convex/jamii/social/feedManager.ts.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CollectButton } from './plus/Social.jsx';
import { api, uploadMedia } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Face, num, Sheet } from '../components/Engage.jsx';
import { ago, ClipsPlayer, Follow, nice, PostCard, short, Unit } from '../components/Feed.jsx';
import Icon from '../components/Icon.jsx';
import { askSignIn } from '../components/SignIn.jsx';
import { Alert, Btn, DraftBar, Field, Page, goBack, useAsync, useDraft, VerifiedTick } from '../components/ui.jsx';
import { shrinkDoc } from './Join.jsx';
import { Img } from './Market.jsx';

// ---------------- the menu of Onea ----------------
const PLACES = [['/onea', 'home', 'Feed'], ['/onea/reels', 'play', 'Reels'], ['/onea/people', 'users', 'People'], ['/onea/groups', 'layers', 'Groups'], ['/onea/pages', 'store', 'Pages']];
const MORE = [['/onea/studio', 'edit', 'Creator Studio'], ['/onea/saved', 'star', 'Saved'], ['/onea/ads', 'megaphone', 'Adverts'], ['/events', 'calendar', 'Events'], ['/jobs', 'briefcase', 'Jobs'], ['/live', 'broadcast', 'Jamii Live'], ['/market', 'bag', 'Market'], ['/messages', 'chat', 'Messages']];
function Menu() {
  const { user, has } = useAuth(), item = ([to, icon, label]) => <NavLink key={to} to={to} end className={({ isActive }) => (isActive ? 'on' : '')}><Icon name={icon} size={22} /><span>{label}</span></NavLink>;
  return <nav className="so-m" aria-label="Onea">{user && <NavLink to={`/onea/u/${user.id}`} className={({ isActive }) => `me ${isActive ? 'on' : ''}`}><Face p={{ id: user.id, name: user.name }} size={24} /><span>My page</span></NavLink>}{PLACES.map(item)}<div className="so-more">{MORE.map(item)}{has('admin') && item(['/onea/moderation', 'shield-check', 'Moderation'])}</div></nav>;
}
/** The frame of every page here: menu, the page, and on a computer what is talked about. */
function Frame({ title, children, back = '/onea', action, side = true }) {
  const [wide] = useState(() => matchMedia('(min-width: 1180px)').matches), [tags, setTags] = useState([]), [pages, setPages] = useState([]);
  useEffect(() => { if (wide && side) { api('/social/talk').then((r) => setTags(r.tags.slice(0, 8))).catch(() => { }); api('/feed/side').then((r) => setPages(r.pages)).catch(() => { }); } }, [wide, side]);
  return <Page title={title} back={back} action={action}><div className={`so ${side ? '' : 'noside'}`}><Menu /><div className="so-b">{children}</div>{side && wide && <aside className="so-s">{tags.length > 0 && <section><h3>People talk about</h3>{tags.map((t) => <Link key={t} to={`/onea/t/${encodeURIComponent(t)}`}>#{t}</Link>)}</section>}{pages.length > 0 && <section><h3>Pages to follow</h3>{pages.map((s) => <div key={s.id}><Link to={`/market/shop/${s.id}?tab=posts`}><Face p={{ id: s.id, name: s.name, photo: s.logo_url }} size={34} /><span><b>{s.name}</b>{s.example && <small>Example</small>}</span></Link><Follow kind="shop" id={s.id} on={s.following} /></div>)}</section>}</aside>}</div></Page>;
}
const Empty = ({ icon = 'users', title, children }) => <div className="so-e"><Icon name={icon} size={30} /><b>{title}</b>{children}</div>;

/** Photos get small before they are sent, so posting is quick on mobile data. */
async function upload(file) {
  let f = file; if (file.type.startsWith('image/') && file.type !== 'image/gif') { const small = await shrinkDoc(file, 1600); f = new File([await (await fetch(small)).blob()], 'photo.jpg', { type: 'image/jpeg' }); } return uploadMedia(f);
}

// ---------------- write a post ----------------
const FEELINGS = ['happy', 'proud', 'thankful', 'excited', 'tired', 'loved', 'hopeful', 'sad', 'hungry', 'blessed'];
export function Create({ group, onClose, onDone, start }) {
  const { user } = useAuth(), my = useAsync(() => (group ? Promise.resolve(null) : api('/market/my/shops').catch(() => null)), []), pages = (my.data?.shops || my.data?.items || []).filter((s) => s.status === 'verified');
  // the post being written is kept as a draft: a refresh, a lost connection or closing the sheet does not lose it
  const [d, setD, draft] = useDraft(`post:${group ? `g${group.id}` : 'me'}`.toLowerCase(), { f: { body: '', audience: 'public', as: '', kind: 'news' }, media: [], poll: ['', ''] });
  const f = d.f, media = d.media, poll = d.poll, part2 = (k) => (v) => setD((o) => ({ ...o, [k]: typeof v === 'function' ? v(o[k]) : v }));
  const setF = part2('f'), setMedia = part2('media'), setPoll = part2('poll');
  const [part, setPart] = useState(start || ''), [busy, setBusy] = useState(''), [err, setErr] = useState(''), pick = useRef(null), put = (x) => setF((o) => ({ ...o, ...x }));
  useEffect(() => { if (start === 'photo') pick.current?.click(); }, [start]);
  // a chosen video waits here, so the person can first edit it in Jamii Video (cut, sound, lyrics, filters) or post it as it is
  const [videos, setVideos] = useState([]), navTo = useNavigate();
  const sendUp = async (files) => { for (const x of files) { setBusy('up'); setErr(''); try { const r = await upload(x); setMedia((m) => [...m, r]); } catch (z) { setErr(z.message); } finally { setBusy(''); } } };
  const add = async (e) => { const files = [...(e.target.files || [])].slice(0, 6 - media.length - videos.length); e.target.value = ''; setVideos((v) => [...v, ...files.filter((x) => x.type.startsWith('video/'))]); await sendUp(files.filter((x) => !x.type.startsWith('video/'))); };
  const editVideos = () => { window.__ttEditFiles = { files: videos, caption: f.body.trim() }; window.__ttEditCaption = f.body.trim(); setVideos([]); onClose(); navTo('/ai/studio/video'); };
  const answers = poll.map((x) => x.trim()).filter(Boolean), ready = (f.body.trim() || media.length || answers.length >= 2) && !videos.length;
  const send = async () => { setBusy('send'); setErr(''); try { await api('/social/posts', { method: 'POST', body: { body: f.body.trim() || undefined, media, feeling: f.feeling || undefined, place: f.place?.trim() || undefined, ...(group ? { groupId: group.id } : f.as ? { shopId: f.as, kind: f.kind } : { audience: f.audience }), ...(answers.length >= 2 ? { poll: { options: answers, days: 3 } } : {}) } }); draft.clear(); onDone?.(); onClose(); } catch (z) { setErr(z.message); } finally { setBusy(''); } };
  return (
    <Sheet title={group ? `Post in ${group.name}` : 'New post'} onClose={onClose}>
      <div className="cr">
        {!group && <div className="cr-who"><Face p={{ id: user?.id, name: user?.name }} size={42} /><div>{pages.length > 0 ? <select value={f.as} onChange={(e) => put({ as: e.target.value })} aria-label="Post as"><option value="">{nice(user?.name)}</option>{pages.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select> : <b>{nice(user?.name)}</b>}
          {f.as ? <select value={f.kind} onChange={(e) => put({ kind: e.target.value })} aria-label="Kind of post">{[['news', 'News'], ['offer', 'Offer'], ['notice', 'Notice'], ['hiring', 'We are hiring'], ['tip', 'Good to know']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : <select value={f.audience} onChange={(e) => put({ audience: e.target.value })} aria-label="Who sees it"><option value="public">Everybody sees it</option><option value="followers">Only my followers</option></select>}</div></div>}
        <textarea rows={4} value={f.body} onChange={(e) => put({ body: e.target.value })} maxLength={2000} placeholder="What is new? Use #words so people find it, and @name to call somebody." aria-label="Your post" autoFocus />
        {(f.feeling || f.place) && <p className="cr-f">{f.feeling && `Feels ${f.feeling}`}{f.feeling && f.place ? ', ' : ''}{f.place && `at ${f.place}`}</p>}
        {media.length > 0 && <div className="cr-m">{media.map((m, i) => <div key={m.url}>{m.type === 'video' ? <video src={m.url} muted /> : <img src={m.url} alt="" />}<button type="button" onClick={() => setMedia(media.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="close" size={15} /></button></div>)}</div>}
        {videos.length > 0 && <div className="cr-ed"><Icon name="video" size={20} /><span className="grow"><b>{videos.length === 1 ? videos[0].name : `${videos.length} videos`}</b><span className="small muted">Edit first: cut, add a sound, lyrics, text, filters and transitions</span></span>
          <div className="cr-ed-acts"><button type="button" className="btn btn-primary btn-small" onClick={editVideos}><Icon name="edit" size={14} /> Edit in Jamii Video</button><button type="button" className="btn btn-ghost btn-small" disabled={!!busy} onClick={async () => { const v = videos; setVideos([]); await sendUp(v); }}>Post as it is</button><button type="button" className="link small" onClick={() => setVideos([])}>Remove</button></div></div>}
        {part === 'feeling' && <div className="cr-p">{FEELINGS.map((x) => <button key={x} type="button" className={f.feeling === x ? 'on' : ''} onClick={() => { put({ feeling: f.feeling === x ? '' : x }); setPart(''); }}>{x}</button>)}</div>}
        {part === 'place' && <input value={f.place || ''} onChange={(e) => put({ place: e.target.value })} maxLength={60} placeholder="Where are you?" aria-label="Place" autoFocus />}
        {part === 'poll' && <div className="cr-v">{poll.map((x, i) => <input key={i} value={x} maxLength={60} placeholder={`Answer ${i + 1}`} aria-label={`Answer ${i + 1}`} onChange={(e) => setPoll(poll.map((y, j) => (j === i ? e.target.value : y)))} />)}{poll.length < 6 && <button type="button" className="link" onClick={() => setPoll([...poll, ''])}>One more answer</button>}<small className="muted">People can vote for 3 days. Write the question above.</small></div>}
        <div className="cr-t"><button type="button" onClick={() => pick.current?.click()} disabled={media.length >= 6 || !!busy}><Icon name="image" size={21} />{busy === 'up' ? 'Uploading' : 'Photo or video'}</button><button type="button" aria-pressed={part === 'feeling'} onClick={() => setPart(part === 'feeling' ? '' : 'feeling')}><Icon name="heart" size={21} />Feeling</button><button type="button" aria-pressed={part === 'place'} onClick={() => setPart(part === 'place' ? '' : 'place')}><Icon name="mapPin" size={21} />Place</button><button type="button" aria-pressed={part === 'poll'} onClick={() => setPart(part === 'poll' ? '' : 'poll')}><Icon name="chart" size={21} />Vote</button></div>
        <input ref={pick} type="file" accept="image/*,video/mp4,video/webm,video/quicktime" multiple hidden onChange={add} />
        <DraftBar draft={draft} what="post" />
        <Alert>{err}</Alert><Btn className="btn-lg" loading={busy === 'send'} disabled={!ready || busy === 'up'} onClick={send}>Post</Btn>
      </div>
    </Sheet>
  );
}

// ---------------- stories ----------------
const COLOURS = ['orange', 'violet', 'green', 'blue', 'rose', 'night'];
function NewStory({ onClose, onDone }) {
  const [words, setWords] = useState(''), [colour, setColour] = useState('orange'), [file, setFile] = useState(null), [busy, setBusy] = useState(''), [err, setErr] = useState(''), pick = useRef(null);
  const add = async (e) => { const x = e.target.files?.[0]; e.target.value = ''; if (!x) return; setBusy('up'); setErr(''); try { setFile(await upload(x)); } catch (z) { setErr(z.message); } finally { setBusy(''); } };
  const send = async () => { setBusy('send'); setErr(''); try { await api('/social/stories', { method: 'POST', body: { kind: file ? (file.type === 'video' ? 'video' : 'photo') : 'words', url: file?.url, words: words.trim() || undefined, colour } }); onDone(); onClose(); } catch (z) { setErr(z.message); } finally { setBusy(''); } };
  return (
    <Sheet title="New story" onClose={onClose}>
      <div className={`ns c-${file ? 'night' : colour}`}>{file && (file.type === 'video' ? <video src={file.url} autoPlay muted loop playsInline /> : <img src={file.url} alt="" />)}<textarea value={words} onChange={(e) => setWords(e.target.value)} maxLength={300} placeholder={file ? 'Add a few words' : 'Write something'} aria-label="Words of the story" /></div>
      {!file && <div className="ns-c">{COLOURS.map((c) => <button key={c} type="button" className={`c-${c} ${c === colour ? 'on' : ''}`} onClick={() => setColour(c)} aria-label={`Colour ${c}`} />)}</div>}
      <input ref={pick} type="file" accept="image/*,video/mp4,video/webm,video/quicktime" hidden onChange={add} />
      <Btn variant="ghost" loading={busy === 'up'} onClick={() => (file ? setFile(null) : pick.current?.click())}>{file ? 'Use words only' : 'Add a photo or video'}</Btn>
      <p className="muted small">Your followers and connections see it for 24 hours. Then it goes away by itself.</p>
      <Alert>{err}</Alert><Btn className="btn-lg" loading={busy === 'send'} disabled={busy === 'up' || (!file && !words.trim())} onClick={send}>Share my story</Btn>
    </Sheet>
  );
}
/** One person after the other. Tap right: next. Tap left: back. Hold: stop. */
function StoryView({ list, start, onClose, onChanged }) {
  const { user } = useAuth(), nav = useNavigate(), [g, setG] = useState(start), [i, setI] = useState(() => Math.max(0, list[start].items.findIndex((x) => !x.seen))), [stop, setStop] = useState(false), [pc, setPc] = useState(0), [hearts, setHearts] = useState({}), [text, setText] = useState(''), [note, setNote] = useState(''), [who, setWho] = useState(null), held = useRef(0), vid = useRef(null);
  const s = list[g], x = s.items[i], heart = hearts[x.id] ?? x.heart, go = useCallback((n) => { setPc(0); setNote(''); if (i + n >= 0 && i + n < s.items.length) setI(i + n); else if (g + n >= 0 && g + n < list.length) { setG(g + n); setI(n > 0 ? 0 : list[g + n].items.length - 1); } else if (n > 0) onClose(); }, [g, i, s, list, onClose]);
  useEffect(() => { if (user) api(`/social/stories/${x.id}/seen`, { method: 'POST', body: {} }).catch(() => { }); x.seen = true; }, [x.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (stop || who) { vid.current?.pause(); return undefined; } vid.current?.play().catch(() => { }); if (x.kind === 'video') return undefined; const t = setInterval(() => setPc((p) => p + 2), 110); return () => clearInterval(t); }, [x.id, stop, who, x.kind]);
  useEffect(() => { if (pc >= 100) go(1); }, [pc, go]);
  useEffect(() => { const k = (e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); }; addEventListener('keydown', k); const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { removeEventListener('keydown', k); document.body.style.overflow = o; }; }, [go, onClose]);
  const love = async () => { if (!user) { askSignIn(); return; } setHearts({ ...hearts, [x.id]: !heart }); x.heart = !heart; await api(`/social/stories/${x.id}/seen`, { method: 'POST', body: { heart: !heart } }).catch(() => { }); };
  const answer = async (e) => { e.preventDefault(); const body = text.trim(); if (!body) return; if (!user) { askSignIn(); return; } try { const r = await api('/chat/direct', { method: 'POST', body: { userId: s.who.id } }); await api(`/chat/${r.id}/messages`, { method: 'POST', body: { kind: 'text', body: `About your story${x.words ? ` "${x.words.slice(0, 60)}"` : ''}: ${body}` } }); setText(''); setStop(false); setNote('Sent'); } catch (z) { setNote(z.message); } };
  const zone = (n) => ({ onPointerDown: () => { held.current = Date.now(); setStop(true); }, onPointerUp: () => { const quick = Date.now() - held.current < 260; setStop(false); if (quick) go(n); }, onPointerCancel: () => setStop(false), onContextMenu: (e) => e.preventDefault() });
  return createPortal(
    <div className="sv2" role="dialog" aria-modal="true" aria-label={`Story of ${s.who.name}`}>
      <div className={`sv2-in c-${x.url ? 'night' : x.colour || 'orange'}`}>
        {x.url && <span className="rl-bg" style={{ backgroundImage: `url("${x.url}")` }} />}
        {x.kind === 'video' ? <video key={x.id} ref={vid} src={x.url} autoPlay playsInline onTimeUpdate={(e) => setPc(Math.min(99, (e.currentTarget.currentTime / (e.currentTarget.duration || 1)) * 100))} onEnded={() => go(1)} onError={() => go(1)} /> : x.url && <img key={x.id} src={x.url} alt={x.words || ''} />}
        {x.words && <p className={x.url ? 'low' : ''}>{x.words}</p>}
        <button type="button" className="sv2-z l" {...zone(-1)} aria-label="Story before" /><button type="button" className="sv2-z r" {...zone(1)} aria-label="Next story" />
        <div className="sv2-b">{s.items.map((y, k) => <i key={y.id}><i style={{ width: `${k < i ? 100 : k === i ? Math.min(100, pc) : 0}%` }} /></i>)}</div>
        <header><Link to={s.who.to}><Face p={s.who} size={38} /><span><b>{s.mine ? 'My story' : nice(s.who.name)}</b><small>{s.example ? 'Example' : ago(x.at)}</small></span></Link><button type="button" onClick={onClose} aria-label="Close"><Icon name="close" size={24} /></button></header>
        <footer>{s.mine ? <><button type="button" className="sv2-n" onClick={async () => { const r = await api(`/social/stories/${x.id}/views`).catch(() => ({ items: [] })); setWho(r.items); }}><Icon name="eye" size={20} />{x.views || 0} looked</button><button type="button" className="sv2-n" onClick={async () => { if (!window.confirm('Remove this story?')) return; await api(`/social/stories/${x.id}`, { method: 'DELETE' }); onChanged(); onClose(); }}>Remove</button></>
          : <>{!s.example && s.key.startsWith('u:') && <form onSubmit={answer}><input value={text} onFocus={() => setStop(true)} onBlur={() => setStop(false)} onChange={(e) => setText(e.target.value)} maxLength={400} placeholder={`Write to ${nice(s.who.name).split(' ')[0]}`} aria-label="Answer" /></form>}{note && <span role="status">{note}</span>}<button type="button" className={`sv2-h ${heart ? 'on' : ''}`} onClick={love} aria-pressed={heart} aria-label="Love this story"><Icon name="heart" size={28} /></button>{!s.key.startsWith('u:') && <button type="button" className="sv2-n" onClick={() => nav(s.who.to)}>Open the page</button>}</>}</footer>
      </div>
      {who && <Sheet title={`${who.length} looked`} onClose={() => setWho(null)}><div className="so-l">{who.map((u) => <Link key={u.id} to={`/onea/u/${u.id}`}><Face p={u} size={40} /><b>{nice(u.name)}</b>{u.heart && <Icon name="heart" size={18} />}</Link>)}{!who.length && <p className="sl-none">Nobody yet.</p>}</div></Sheet>}
    </div>, document.body);
}
export function Stories() {
  const { user } = useAuth(), d = useAsync(() => api('/social/stories'), [user?.id]), [open, setOpen] = useState(-1), [add, setAdd] = useState(false), list = d.data?.items || [], mine = list[0]?.mine;
  return (
    <section className="sty" aria-label="Stories">
      <button type="button" className="st-c new" onClick={() => (user ? setAdd(true) : askSignIn())}><span className="st-f"><Face p={{ id: user?.id || 'x', name: user?.name || 'You' }} size={54} /><i><Icon name="plus" size={16} /></i></span><b>{mine ? 'Add more' : 'My story'}</b></button>
      {list.map((s, k) => { const x = s.items.find((y) => !y.seen) || s.items[0]; return <button key={s.key} type="button" className={`st-c ${s.items.some((y) => !y.seen) ? 'fresh' : ''} ${x.url ? '' : `c-${x.colour || 'orange'}`}`} onClick={() => setOpen(k)} aria-label={`Story of ${s.who.name}`}>{x.url && x.kind === 'photo' && <Img src={x.url} alt="" seed={x.id} />}{x.kind === 'video' && <video src={x.url} muted playsInline preload="metadata" />}{!x.url && <em>{x.words}</em>}<span className="st-f"><Face p={s.who} size={40} /></span><b>{s.mine ? 'My story' : nice(s.who.name)}</b></button>; })}
      {open >= 0 && list[open] && <StoryView list={list} start={open} onClose={() => { setOpen(-1); d.reload(); }} onChanged={d.reload} />}
      {add && <NewStory onClose={() => setAdd(false)} onDone={d.reload} />}
    </section>
  );
}

// ---------------- the feed ----------------
const SEEN = 'tt_feed_seen';
const seen = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch { return []; } };
const saw = (key) => { const k = short(key), l = seen(); if (!l.includes(k)) try { localStorage.setItem(SEEN, JSON.stringify([...l, k].slice(-260))); } catch { /* private mode */ } };
function Seen({ k, children }) {
  const ref = useRef(null);
  useEffect(() => { let t = 0; const io = new IntersectionObserver(([e]) => { clearTimeout(t); if (e.isIntersecting) t = setTimeout(() => saw(k), 1200); }, { threshold: 0.5 }); io.observe(ref.current); return () => { clearTimeout(t); io.disconnect(); }; }, [k]);
  return <div ref={ref} className="sc-wrap">{children}</div>;
}
/** Loads the next part before you reach the end. */
function useMore(load, key) {
  const [s, setS] = useState({ key, items: [], page: 0, end: false }), [busy, setBusy] = useState(false), [err, setErr] = useState(''), foot = useRef(null), run = useRef(0), cur = s.key === key ? s : { key, items: [], page: 0, end: false };
  const more = async () => { const me = ++run.current; setBusy(true); setErr(''); try { const r = await load(cur.page, cur.items); if (me !== run.current) return; const have = new Set(cur.items.map((x) => x.key || x.id)); setS({ key, items: [...cur.items, ...r.items.filter((x) => !have.has(x.key || x.id))], page: cur.page + 1, end: r.end }); } catch (e) { if (me === run.current) setErr(e.message); } finally { if (me === run.current) setBusy(false); } };
  useEffect(() => { if (busy || cur.end || err || !foot.current) return undefined; const io = new IntersectionObserver(([e]) => e.isIntersecting && more(), { rootMargin: '1200px' }); io.observe(foot.current); return () => io.disconnect(); }); // runs after each change, so the newest "more" is used
  return { items: cur.items, end: cur.end, busy, err, again: () => setErr(''), foot, reset: () => { run.current++; setBusy(false); setS({ key: '', items: [], page: 0, end: false }); } };
}
const Wait = () => <>{[0, 1].map((i) => <div key={i} className="sc sc-wait" aria-hidden="true"><i /><i /><i /></div>)}</>;
const Posts = ({ path, empty, onChanged }) => { const l = useMore(async (n, have) => { const last = have.at(-1), r = await api(`${path}${last ? `?before=${encodeURIComponent(last.created_at)}` : ''}`); return { items: r.items, end: r.items.length < 20 }; }, path); return <div className="fd"><div className="fd-main">{l.items.map((p) => <PostCard key={p.id} p={p} onChanged={onChanged} />)}{l.busy && <Wait />}{l.err && <Alert>{l.err}</Alert>}{l.end && !l.items.length && empty}<div ref={l.foot} /></div></div>; };

export default function SocialHome() {
  const { user } = useAuth(), [sp, setSp] = useSearchParams(), tab = ['following', 'latest'].includes(sp.get('tab')) ? sp.get('tab') : 'all', [seed, setSeed] = useState(() => Math.floor(Math.random() * 9e5)), [make, setMake] = useState(null), open = (x) => (user ? setMake(x) : askSignIn());
  const l = useMore(async (n) => { const old = n === 0 ? seen().slice(-200).join('.') : first.current; first.current = old; return api(`/social/now?tab=${tab}&page=${n}&s=${seed}${old ? `&seen=${old}` : ''}`); }, `${tab}:${seed}:${user?.id || ''}`), first = useRef('');
  const fresh = () => { window.scrollTo({ top: 0 }); setSeed(Math.floor(Math.random() * 9e5)); };
  return (
    <Frame title="Onea" back="/">
      <div className="fd"><div className="fd-main">
        <div className="so-new sc"><div><Face p={{ id: user?.id || 'x', name: user?.name || 'You' }} size={44} /><button type="button" onClick={() => open('')}>What is new with you?</button></div><div className="so-new-b"><button type="button" onClick={() => open('photo')}><Icon name="image" size={20} />Photo</button><button type="button" onClick={() => open('photo')}><Icon name="video" size={20} />Reel</button><button type="button" onClick={() => open('poll')}><Icon name="chart" size={20} />Vote</button><Link to="/live/studio"><Icon name="broadcast" size={20} />Live</Link></div></div>
        <Stories key={`s${seed}`} />
        <div className="so-t" role="tablist" aria-label="Feed">{[['all', 'For you'], ['following', 'Following'], ['latest', 'Newest']].map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { if (tab === k) fresh(); else setSp(k === 'all' ? {} : { tab: k }, { replace: true }); }}>{t}</button>)}</div>
        {l.items.map((u) => <Seen key={u.key} k={u.key}><Unit u={u} /></Seen>)}
        {l.busy && <Wait />}
        {l.err && <div className="sc sc-end"><b>The feed did not load</b><p>{l.err}</p><Btn onClick={l.again}>Try again</Btn></div>}
        {l.end && !l.busy && <div className="sc sc-end">{tab === 'following' && !l.items.some((u) => u.type === 'post') ? <><b>{user ? 'Follow people and pages' : 'Sign in to follow people and pages'}</b><p>What they post comes here.</p>{user ? <Link className="btn btn-primary" to="/onea/people">Find people</Link> : <Btn onClick={askSignIn}>Sign in</Btn>}</> : <><b>{l.items.length ? 'You have seen everything here' : 'Nobody posted yet'}</b><p>{l.items.length ? 'Come back later, or start again from the top.' : 'Be the first.'}</p><Btn onClick={l.items.length ? fresh : () => open('')}>{l.items.length ? 'Start again' : 'Write a post'}</Btn></>}</div>}
        <div ref={l.foot} />
      </div></div>
      {make !== null && <Create start={make} onClose={() => setMake(null)} onDone={fresh} />}
    </Frame>
  );
}

// ---------------- reels ----------------
export function SocialReels() {
  const nav = useNavigate(), { user } = useAuth(), [sp] = useSearchParams(), at = sp.get('at'), [tab, setTab] = useState('all'), [s, setS] = useState({ items: [], next: 0 }), [err, setErr] = useState(''), [make, setMake] = useState(false), seed = useRef(Math.floor(Math.random() * 9e5)), busy = useRef(false), turn = useRef(0);
  const more = useCallback(async () => {
    if (busy.current || s.next === null) return; busy.current = true;
    try { const r = await api(`/social/reels?tab=${tab}&page=${s.next}&s=${seed.current}`); setS((o) => { let items = r.items.map((x) => ({ ...x, key: turn.current ? `${x.key}~${turn.current}` : x.key })); if (!o.items.length && at) { const k = items.findIndex((x) => x.key === at); if (k > 0) items = [items[k], ...items.filter((_, j) => j !== k)]; } const all = [...o.items, ...items.filter((x) => !o.items.some((y) => y.key === x.key))]; if (r.next === null && all.length) { turn.current += 1; seed.current += 1; } return { items: all, next: r.next === null ? (all.length ? 0 : null) : r.next }; }); } catch (e) { setErr(e.message); } finally { busy.current = false; }
  }, [s.next, tab, at]);
  useEffect(() => { if (!s.items.length && s.next === 0) more(); }, [s, more]);
  useEffect(() => { document.title = 'Reels · Jamii'; }, []);
  const top = <div className="rl-t"><button type="button" className={tab === 'all' ? 'on' : ''} onClick={() => { if (tab !== 'all') { setTab('all'); setS({ items: [], next: 0 }); } }}>For you</button><button type="button" className={tab === 'following' ? 'on' : ''} onClick={() => { if (!user) { askSignIn(); return; } if (tab !== 'following') { setTab('following'); setS({ items: [], next: 0 }); } }}>Following</button><button type="button" className="rl-new" onClick={() => (user ? setMake(true) : askSignIn())} aria-label="Post a reel"><Icon name="plus" size={22} /></button></div>;
  if (s.items.length) return <><ClipsPlayer key={tab} list={s.items} onMore={more} top={top} page onClose={() => goBack(nav, '/onea')} />{make && <Create start="photo" onClose={() => setMake(false)} />}</>;
  return <Frame title="Reels">{err ? <Alert>{err}</Alert> : s.next === null ? <Empty icon="play" title={tab === 'following' ? 'No reels from people you follow' : 'No reels yet'}><Btn onClick={() => (tab === 'following' ? (setTab('all'), setS({ items: [], next: 0 })) : user ? setMake(true) : askSignIn())}>{tab === 'following' ? 'See all reels' : 'Post the first one'}</Btn></Empty> : <Wait />}{make && <Create start="photo" onClose={() => setMake(false)} />}</Frame>;
}

// ---------------- people ----------------
export function SocialPeople() {
  const d = useAsync(() => api('/social/suggest'), []), c = useAsync(() => api('/profiles/connections'), []), [q, setQ] = useState(''), [found, setFound] = useState(null), [err, setErr] = useState('');
  useEffect(() => { const t = q.trim(); if (t.length < 2) { setFound(null); return undefined; } const h = setTimeout(() => api(`/profiles/search?q=${encodeURIComponent(t)}`).then((r) => setFound(r.people)).catch((e) => setErr(e.message)), 280); return () => clearTimeout(h); }, [q]);
  const answer = async (id, accept) => { try { await api(`/profiles/u/${id}/respond`, { method: 'POST', body: { accept } }); c.reload(); } catch (e) { setErr(e.message); } };
  const line = (p, right) => <div key={p.user_id || p.id}><Link to={`/onea/u/${p.user_id || p.id}`}><Face p={{ id: p.user_id || p.id, name: p.name, photo: p.photo_url ?? p.photo }} size={50} /><span><b>{nice(p.name)}{p.verified && <VerifiedTick size={14} />}</b><small>{p.headline || (p.followers > 0 ? `${num(p.followers)} followers` : p.location || 'On Jamii')}</small></span></Link>{right}</div>;
  return (
    <Frame title="People">
      <label className="brd-q"><Icon name="search" size={19} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, skill or town" aria-label="Find people" /></label>
      <Alert>{err}</Alert>
      {found ? <div className="so-l">{found.map((p) => line(p, <Follow kind="u" id={p.user_id} big />))}{!found.length && <p className="sl-none">Nobody found for “{q}”.</p>}</div> : <>
        {c.data?.received.length > 0 && <section><h3 className="so-h">They want to connect</h3><div className="so-l">{c.data.received.map((p) => line(p, <span className="row gap"><Btn className="btn-small" onClick={() => answer(p.user_id, true)}>Accept</Btn><Btn variant="ghost" className="btn-small" onClick={() => answer(p.user_id, false)}>No</Btn></span>))}</div></section>}
        <section><h3 className="so-h">People you may know</h3><div className="so-l">{(d.data?.items || []).map((p) => line(p, <Follow kind="u" id={p.id} big />))}{d.data && !d.data.items.length && <p className="sl-none">Nobody new right now.</p>}{d.loading && !d.data && <Wait />}</div></section>
        {c.data?.connected.length > 0 && <section><h3 className="so-h">My connections ({c.data.connected.length})</h3><div className="so-l">{c.data.connected.map((p) => line(p))}</div></section>}
        <Link to="/profiles" className="sl-more">All profiles and CVs<Icon name="chevron" size={18} /></Link></>}
    </Frame>
  );
}

// ---------------- groups ----------------
const GROUP_KINDS = [['community', 'Community'], ['sports', 'Sport'], ['farm', 'Farming'], ['food', 'Food'], ['education', 'Learning'], ['business', 'Business and work'], ['music', 'Music'], ['church', 'Church'], ['other', 'Other']];
function NewGroup({ onClose }) {
  const nav = useNavigate(), [f, setF] = useState({ name: '', about: '', category: 'community', area: '', closed: false }), [busy, setBusy] = useState(''), [err, setErr] = useState(''), put = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const photo = async (e) => { const x = e.target.files?.[0]; if (!x) return; setBusy('up'); try { const r = await upload(x); setF((o) => ({ ...o, coverUrl: r.url })); } catch (z) { setErr(z.message); } finally { setBusy(''); } };
  const send = async (e) => { e.preventDefault(); setBusy('send'); setErr(''); try { const r = await api('/social/g', { method: 'POST', body: f }); nav(`/onea/g/${r.id}`); } catch (z) { setErr(z.message); setBusy(''); } };
  return <Sheet title="New group" onClose={onClose}><form className="stack" onSubmit={send}><Field label="Name"><input value={f.name} onChange={put('name')} required minLength={3} maxLength={60} placeholder="Runners of Karen" /></Field><Field label="What is it for?"><textarea rows={2} value={f.about} onChange={put('about')} maxLength={500} /></Field><Field label="Kind"><select value={f.category} onChange={put('category')}>{GROUP_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Field label="Town (you can leave it empty)"><input value={f.area} onChange={put('area')} maxLength={60} /></Field>
    <label className="btn btn-ghost ad-photo">{f.coverUrl && <img src={f.coverUrl} alt="" />}{busy === 'up' ? 'Uploading…' : f.coverUrl ? 'Change the photo' : 'Add a photo'}<input type="file" accept="image/*" hidden onChange={photo} /></label>
    <label className="switch-row"><span className="grow"><b>Closed group</b><span className="small muted">You say yes to each new member, and only members see the posts. This cannot be opened later.</span></span><input type="checkbox" checked={f.closed} onChange={(e) => setF({ ...f, closed: e.target.checked })} /></label><Alert>{err}</Alert><Btn className="btn-lg" loading={busy === 'send'} disabled={busy === 'up'}>Make the group</Btn></form></Sheet>;
}
const GroupCard = ({ g }) => <Link to={`/onea/g/${g.id}`} className="gp"><Img src={g.cover_url} alt="" seed={g.id} /><span><b>{g.name}</b><small>{num(g.members)} {g.members === 1 ? 'member' : 'members'}{g.closed ? ', closed' : ''}{g.example ? ', example' : ''}</small>{g.about && <p>{g.about}</p>}</span></Link>;
export function SocialGroups() {
  const { user } = useAuth(), d = useAsync(() => api('/social/g'), [user?.id]), [add, setAdd] = useState(false), x = d.data;
  return <Frame title="Groups" action={<button type="button" className="btn" onClick={() => (user ? setAdd(true) : askSignIn())}><Icon name="plus" size={16} /> New</button>}>{d.error && <Alert>{d.error}</Alert>}{!x && !d.error && <Wait />}{x?.mine.length > 0 && <section><h3 className="so-h">My groups</h3><div className="gps">{x.mine.map((g) => <GroupCard key={g.id} g={g} />)}</div></section>}{x && <section><h3 className="so-h">Groups to join</h3><div className="gps">{x.others.map((g) => <GroupCard key={g.id} g={g} />)}</div>{!x.others.length && <p className="sl-none">No other groups yet. Make one for your team, your church or your street.</p>}</section>}{add && <NewGroup onClose={() => setAdd(false)} />}</Frame>;
}
export function SocialGroup() {
  const { id } = useParams(), { user } = useAuth(), nav = useNavigate(), d = useAsync(() => api(`/social/g/${id}`), [id, user?.id]), [tab, setTab] = useState('posts'), [make, setMake] = useState(false), [n, setN] = useState(0), [err, setErr] = useState(''), x = d.data, g = x?.group;
  if (!g) return <Frame title="Group" back="/onea/groups">{d.error ? <Alert>{d.error}</Alert> : <Wait />}</Frame>;
  const run = async (path, body, method = 'POST') => { setErr(''); try { await api(`/social/g/${id}${path}`, { method, body }); await d.reload(); setN(n + 1); } catch (e) { setErr(e.message); } }, inside = g.status === 'in';
  return (
    <Frame title={g.name} back="/onea/groups">
      <section className="gh"><Img src={g.cover_url} alt="" seed={g.id} /><div><h2>{g.name}</h2><p>{g.closed ? 'Closed group' : 'Open group'}, {num(g.members)} {g.members === 1 ? 'member' : 'members'}{g.area ? `, ${g.area}` : ''}</p>{g.about && <p>{g.about}</p>}
        <div className="row gap">{inside ? <Btn onClick={() => setMake(true)}><Icon name="plus" size={18} /> Write a post</Btn> : <Btn disabled={g.status === 'asked'} onClick={() => (user ? run('/join', { on: true }) : askSignIn())}>{g.status === 'asked' ? 'Waiting for a yes' : g.closed ? 'Ask to join' : 'Join the group'}</Btn>}{g.status && g.role !== 'owner' && <Btn variant="ghost" onClick={() => window.confirm('Leave this group?') && run('/join', { on: false })}>Leave</Btn>}</div></div></section>
      <Alert>{err}</Alert>
      <div className="so-t" role="tablist">{[['posts', 'Posts'], ['people', 'Members'], ...(x.boss ? [['asked', `Asking${x.asked.length ? ` (${x.asked.length})` : ''}`]] : [])].map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}</div>
      {tab === 'posts' && (g.closed && !inside ? <Empty icon="lock" title="Only members see the posts" /> : <Posts key={n} path={`/social/g/${id}/posts`} empty={<Empty icon="chat" title="No posts yet">{inside && <Btn onClick={() => setMake(true)}>Write the first one</Btn>}</Empty>} />)}
      {tab !== 'posts' && <div className="so-l">{(tab === 'people' ? x.members : x.asked).map((u) => <div key={u.id}><Link to={`/onea/u/${u.id}`}><Face p={u} size={46} /><span><b>{nice(u.name)}{u.verified && <VerifiedTick size={14} />}</b><small>{tab === 'asked' ? 'Wants to join' : { owner: 'Owner', helper: 'Helper', member: 'Member' }[u.role]}</small></span></Link>{x.boss && u.role !== 'owner' && (tab === 'asked' ? <span className="row gap"><Btn className="btn-small" onClick={() => run(`/people/${u.id}`, { what: 'yes' })}>Yes</Btn><Btn variant="ghost" className="btn-small" onClick={() => run(`/people/${u.id}`, { what: 'no' })}>No</Btn></span> : <span className="row gap">{g.role === 'owner' && <Btn variant="ghost" className="btn-small" onClick={() => run(`/people/${u.id}`, { what: u.role === 'helper' ? 'member' : 'helper' })}>{u.role === 'helper' ? 'Not a helper' : 'Make helper'}</Btn>}<Btn variant="ghost" className="btn-small" onClick={() => window.confirm('Remove this person?') && run(`/people/${u.id}`, { what: 'out' })}>Remove</Btn></span>)}</div>)}{tab === 'asked' && !x.asked.length && <p className="sl-none">Nobody is waiting.</p>}{tab === 'people' && !x.members.length && <p className="sl-none">Only members see who is in.</p>}</div>}
      {g.role === 'owner' && tab === 'people' && <button type="button" className="link bad-text" onClick={async () => { if (!window.confirm('Close this group for ever? All its posts go away.')) return; await api(`/social/g/${id}`, { method: 'DELETE' }); nav('/onea/groups'); }}>Close this group</button>}
      {make && <Create group={g} onClose={() => setMake(false)} onDone={() => { setN(n + 1); d.reload(); }} />}
    </Frame>
  );
}

// ---------------- pages ----------------
export function SocialPages() {
  const { user } = useAuth(), [kind, setKind] = useState('all'), [q, setQ] = useState(''), [t, setT] = useState(''), d = useAsync(() => api(`/social/pages?kind=${kind}${t ? `&q=${encodeURIComponent(t)}` : ''}`), [kind, t, user?.id]);
  useEffect(() => { const h = setTimeout(() => setT(q.trim()), 280); return () => clearTimeout(h); }, [q]);
  return (
    <Frame title="Pages" action={<Link to="/market/my" className="btn"><Icon name="plus" size={16} /> New</Link>}>
      <label className="brd-q"><Icon name="search" size={19} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Company, school or shop" aria-label="Find a page" /></label>
      <div className="brd-k" role="tablist">{[['all', 'All'], ['companies', 'Companies'], ['schools', 'Schools'], ['shops', 'Shops'], ['clubs', 'Clubs and groups']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}</div>
      {d.error && <Alert>{d.error}</Alert>}{!d.data && !d.error && <Wait />}
      <div className="pgs">{(d.data?.items || []).map((s) => <article key={s.id}><Link to={`/market/shop/${s.id}?tab=posts`}><Img src={s.cover_url} alt="" seed={s.id} /><Face p={{ id: s.id, name: s.name, photo: s.logo_url }} size={58} /><b>{s.name}{s.verified && <VerifiedTick size={15} />}</b><small>{[s.area, s.followers > 0 && `${num(s.followers)} followers`, s.example && 'Example'].filter(Boolean).join(', ')}</small></Link><Follow kind="shop" id={s.id} on={s.following} big /></article>)}</div>
      {d.data && !d.data.items.length && <Empty icon="store" title="No page found" />}
    </Frame>
  );
}

// ---------------- saved, and posts with a #word ----------------
export function SocialSaved() {
  const d = useAsync(() => api('/social/saved'), []), x = d.data;
  return <Frame title="Saved">{d.error && <Alert>{d.error}</Alert>}{!x && !d.error && <Wait />}{x?.videos.length > 0 && <section><h3 className="so-h">Videos</h3><div className="pr-r">{x.videos.map((v) => <Link key={v.id} to={`/live/v/${v.id}`}><Img src={v.cover_url} alt="" seed={v.id} /><span><Icon name="play" size={14} />{num(v.views)}</span></Link>)}</div></section>}{x?.posts.length > 0 && <div className="fd"><div className="fd-main">{x.posts.map((p) => <PostCard key={p.id} p={p} showEvent />)}</div></div>}{x && !x.posts.length && !x.videos.length && <Empty icon="star" title="Nothing saved yet"><p>Tap the star under a post or a reel. Only you see this list.</p></Empty>}</Frame>;
}
export function SocialTag() { const { tag } = useParams(); return <Frame title={`#${tag}`}><Posts path={`/social/tags/${encodeURIComponent(tag)}`} empty={<Empty icon="search" title={`No posts with #${tag}`} />} /></Frame>; }


// ---------------- Creator Studio: drafts, scheduling, discovery and performance ----------------
export function SocialStudio() {
  const [body, setBody] = useState(''), [status, setStatus] = useState('published'), [scheduledAt, setScheduledAt] = useState(''), [language, setLanguage] = useState('en'), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState(''), [search, setSearch] = useState(''), [results, setResults] = useState(null), [analytics, setAnalytics] = useState(null), [studio, setStudio] = useState(null), [trending, setTrending] = useState([]);
  const load = useCallback(async () => { const [a, s, t] = await Promise.all([api('/social/analytics'), api('/social/studio'), api('/social/topics/trending')]); setAnalytics(a); setStudio(s); setTrending(t.items || []); }, []);
  useEffect(() => { load().catch(e => setErr(e.message)); }, [load]);
  const save = async (e) => { e.preventDefault(); setBusy(true); setErr(''); setOk(''); try { const r = await api('/social/studio/posts', { method: 'POST', body: { body, status, language, scheduledAt: status === 'scheduled' ? new Date(scheduledAt).toISOString() : undefined } }); setOk(r.reviewSuggested ? 'Potential spam pattern detected; saved as draft for review.' : status === 'scheduled' ? 'Post scheduled.' : status === 'draft' ? 'Draft saved.' : 'Post published.'); setBody(''); setScheduledAt(''); await load(); } catch (z) { setErr(z.message); } finally { setBusy(false); } };
  const find = async (e) => { e.preventDefault(); if (!search.trim()) return; try { setResults(await api(`/social/search?q=${encodeURIComponent(search.trim())}`)); } catch (z) { setErr(z.message); } };
  const act = async (p, patch) => { try { await api(`/social/studio/posts/${p.id}`, { method: 'PATCH', body: patch }); await load(); } catch (z) { setErr(z.message); } };
  return <Frame title="Creator Studio" back="/onea">
    <div className="card stack"><h3>Publish and schedule</h3><form className="stack" onSubmit={save}><textarea value={body} onChange={e => setBody(e.target.value)} maxLength={2000} rows={5} placeholder="Share an update. Add #hashtags to help people discover it." /><div className="row wrap"><select value={status} onChange={e => setStatus(e.target.value)}><option value="published">Publish now</option><option value="draft">Save draft</option><option value="scheduled">Schedule post</option></select><select value={language} onChange={e => setLanguage(e.target.value)}><option value="en">English</option><option value="sw">Kiswahili</option><option value="ki">Kikuyu</option><option value="luo">Dholuo</option><option value="kln">Kalenjin</option><option value="kam">Kikamba</option><option value="luy">Luhya</option><option value="so">Somali</option></select></div>{status === 'scheduled' && <label>Publish date and time<input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} required /></label>}<button className="btn btn-primary" disabled={busy || !body.trim() || (status === 'scheduled' && !scheduledAt)}>{busy ? 'Saving…' : status === 'published' ? 'Publish' : status === 'draft' ? 'Save draft' : 'Schedule post'}</button></form>{err && <Alert>{err}</Alert>}{ok && <p role="status">{ok}</p>}</div>
    <section className="card stack"><h3>Drafts and scheduled posts</h3>{(studio?.posts || []).filter(p => p.status !== 'published').map(p => <article key={p.id} className="stack"><b>{p.status === 'scheduled' ? 'Scheduled' : 'Draft'} · {p.scheduled_at ? new Date(p.scheduled_at).toLocaleString() : new Date(p.created_at).toLocaleDateString()}</b><p>{p.body || 'Media post'}</p><div className="row wrap"><button onClick={() => act(p, { status: 'published' })}>Publish now</button>{p.status === 'scheduled' && <button onClick={() => act(p, { status: 'draft' })}>Move to drafts</button>}<button onClick={async () => { await api(`/social/studio/posts/${p.id}`, { method: 'DELETE' }); load(); }}>Delete</button></div></article>)}{studio && !studio.posts.some(p => p.status !== 'published') && <p>No drafts or scheduled posts.</p>}</section>
    <section className="card stack"><h3>Creator and business analytics</h3><div className="row wrap" style={{ gap: 18 }}><span className="stack" style={{ gap: 2 }}><b style={{ fontSize: 22 }}>{analytics?.totals?.posts || 0}</b><span className="small muted">posts</span></span><span className="stack" style={{ gap: 2 }}><b style={{ fontSize: 22 }}>{Number(analytics?.totals?.reach || 0).toLocaleString()}</b><span className="small muted">people reached</span></span><span className="stack" style={{ gap: 2 }}><b style={{ fontSize: 22 }}>{Math.round(Number(analytics?.totals?.watch_seconds || 0) / 60)}</b><span className="small muted">minutes watched</span></span></div><p>Per-post performance is based on views recorded by supported app clients.</p>{(analytics?.posts || []).slice(0, 8).map(p => <p key={p.id}>{p.title} · {p.reach_count} reach · {Math.round(p.watch_seconds / 60)} min watch time</p>)}</section>
    <section className="card stack"><h3>Search posts, people and stations</h3><form className="row" onSubmit={find}><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search words or hashtags" /><button>Search</button></form>{results?.posts?.map(p => <p key={p.id}><Link to={`/onea/p/${p.id}`}>{p.body || 'Media post'}</Link> · {p.user_name}</p>)}{results?.people?.map(p => <p key={p.id}><Link to={`/onea/u/${p.id}`}>{p.name}{p.verified ? ' ✓' : ''}</Link></p>)}</section>
    <section className="card stack"><h3>Organise saved posts</h3><BookmarkCollectionForm /></section>
    <section className="card stack"><h3>Trending topics</h3><div className="row wrap">{trending.map(t => <span key={t.slug}><Link to={`/onea/t/${t.slug}`}>#{t.label} · {t.posts}</Link> <button type="button" onClick={async () => { try { await api(`/social/topics/${encodeURIComponent(t.slug)}/subscribe`, { method: 'POST', body: {} }); setOk(`Following #${t.label}`); } catch (e) { setErr(e.message); } }}>Follow topic</button></span>)}</div></section>
    <section className="card stack"><h3>Translate your post</h3><TranslationForm /></section>
    <section className="card stack"><h3>Organisation verification</h3><p>Submit an organisation request for review. Verification is not automatic.</p><OrgVerificationForm /></section>
    <section className="card stack"><h3>Scheduled announcements</h3><AnnouncementForm /></section>
    <section className="card stack"><h3>Content reporting and appeals</h3><p>Use the post menu to report content. You can submit a copyright or impersonation report using the reporting form.</p><ReportForm /><AppealForm /></section>
  </Frame>;
}
export function SocialModeration() {
  const [data, setData] = useState(null), [err, setErr] = useState('');
  const load = useCallback(() => api('/social/moderation').then(setData).catch(e => setErr(e.message)), []); useEffect(() => { load(); }, [load]);
  const resolve = async (id, status) => { try { await api(`/social/moderation/reports/${id}/resolve`, { method: 'POST', body: { status } }); load(); } catch (e) { setErr(e.message); } };
  const restrict = async (id) => { const reason = window.prompt('Reason for restriction?'); if (!reason) return; try { await api(`/social/moderation/accounts/${id}/restrict`, { method: 'POST', body: { hours: 24, reason } }); alert('Account restricted for 24 hours.'); } catch (e) { setErr(e.message); } };
  return <Frame title="Content moderation" back="/onea" side={false}><section className="card stack"><h3>Open reports</h3>{err && <Alert>{err}</Alert>}{(data?.reports || []).map(r => <article key={r.id} className="stack"><b>{r.target_type} · {r.reason}</b><small>Reported by {r.reporter} · {new Date(r.created_at).toLocaleString()}</small>{r.details && <p>{r.details}</p>}<div className="row"><button onClick={() => resolve(r.id, 'resolved')}>Resolve</button><button onClick={() => resolve(r.id, 'dismissed')}>Dismiss</button>{r.target_type === 'account' && <button onClick={() => restrict(r.target_id)}>Restrict account 24h</button>}</div></article>)}{data && !data.reports.length && <p>No open reports.</p>}</section><section className="card stack"><h3>Appeals</h3>{(data?.appeals || []).map(a => <article key={a.id}><b>{a.user_name}</b><p>{a.reason}</p><div className="row"><button onClick={async () => { await api(`/social/moderation/appeals/${a.id}/resolve`, { method: 'POST', body: { status: 'resolved' } }); load(); }}>Resolve appeal</button><button onClick={async () => { await api(`/social/moderation/appeals/${a.id}/resolve`, { method: 'POST', body: { status: 'dismissed' } }); load(); }}>Dismiss</button></div></article>)}{data && !data.appeals.length && <p>No open appeals.</p>}</section><section className="card stack"><h3>Organisation verification requests</h3>{(data?.organisations || []).map(o => <article key={o.id}><b>{o.organisation_name}</b><p>{o.website}</p><small>Submitted by {o.user_name}</small><div className="row"><button onClick={async () => { await api(`/social/moderation/organisations/${o.id}/review`, { method: 'POST', body: { status: 'approved' } }); load(); }}>Approve request</button><button onClick={async () => { await api(`/social/moderation/organisations/${o.id}/review`, { method: 'POST', body: { status: 'rejected' } }); load(); }}>Reject</button></div></article>)}{data && !data.organisations.length && <p>No pending requests.</p>}</section></Frame>;
}

function BookmarkCollectionForm() { const [postId, setPostId] = useState(''), [collection, setCollection] = useState('Saved'), [msg, setMsg] = useState(''); return <form className="stack" onSubmit={async e => { e.preventDefault(); try { await api(`/social/posts/${postId}/save`, { method: 'POST', body: { collection } }); setMsg(`Saved in ${collection}.`); } catch (x) { setMsg(x.message); } }}><input required value={postId} onChange={e => setPostId(e.target.value)} placeholder="Post ID" /><input required maxLength={60} value={collection} onChange={e => setCollection(e.target.value)} placeholder="Collection name e.g. Business ideas" /><button>Save to collection</button>{msg && <small>{msg}</small>}</form> }

function TranslationForm() { const [postId, setPostId] = useState(''), [language, setLanguage] = useState('sw'), [text, setText] = useState(''), [msg, setMsg] = useState(''); return <form className="stack" onSubmit={async e => { e.preventDefault(); try { await api(`/social/posts/${postId}/translate`, { method: 'POST', body: { language, text } }); setMsg('Translation saved.'); setText(''); } catch (x) { setMsg(x.message); } }}><input required value={postId} onChange={e => setPostId(e.target.value)} placeholder="Your post ID" /><select value={language} onChange={e => setLanguage(e.target.value)}><option value="sw">Kiswahili</option><option value="en">English</option><option value="ki">Kikuyu</option><option value="luo">Dholuo</option><option value="kln">Kalenjin</option><option value="kam">Kikamba</option><option value="luy">Luhya</option><option value="so">Somali</option></select><textarea required value={text} onChange={e => setText(e.target.value)} placeholder="Enter the translation" /><button>Save translation</button>{msg && <small>{msg}</small>}</form> }

function OrgVerificationForm() { const [name, setName] = useState(''), [website, setWebsite] = useState(''), [ref, setRef] = useState(''), [msg, setMsg] = useState(''); return <form className="stack" onSubmit={async e => { e.preventDefault(); try { await api('/social/org-verification', { method: 'POST', body: { organisationName: name, website, registrationReference: ref } }); setMsg('Verification request submitted for review.'); } catch (x) { setMsg(x.message); } }}><input required value={name} onChange={e => setName(e.target.value)} placeholder="Registered organisation name" /><input value={website} onChange={e => setWebsite(e.target.value)} placeholder="Website (optional)" /><input value={ref} onChange={e => setRef(e.target.value)} placeholder="Registration reference (optional)" /><button>Submit verification request</button>{msg && <small>{msg}</small>}</form> }
function AnnouncementForm() { const [body, setBody] = useState(''), [when, setWhen] = useState(''), [msg, setMsg] = useState(''); return <form className="stack" onSubmit={async e => { e.preventDefault(); try { await api('/social/announcements', { method: 'POST', body: { body, scheduledAt: when ? new Date(when).toISOString() : undefined } }); setMsg('Announcement saved.'); setBody(''); } catch (x) { setMsg(x.message); } }}><textarea required value={body} onChange={e => setBody(e.target.value)} placeholder="Announcement" /><label>Schedule (leave blank to publish now)<input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} /></label><button>Save announcement</button>{msg && <small>{msg}</small>}</form> }
function ReportForm() { const [type, setType] = useState('copyright'), [id, setId] = useState(''), [reason, setReason] = useState(''), [msg, setMsg] = useState(''); return <form className="stack" onSubmit={async e => { e.preventDefault(); try { await api('/social/reports', { method: 'POST', body: { targetType: type, targetId: id, reason } }); setMsg('Report submitted.'); } catch (x) { setMsg(x.message); } }}><select value={type} onChange={e => setType(e.target.value)}><option value="copyright">Copyright</option><option value="impersonation">Impersonation</option><option value="post">Post</option><option value="account">Account</option></select><input required value={id} onChange={e => setId(e.target.value)} placeholder="Post or account ID" /><input required value={reason} onChange={e => setReason(e.target.value)} placeholder="Reason" /><button>Submit report</button>{msg && <small>{msg}</small>}</form> }
function AppealForm() { const [postId, setPostId] = useState(''), [reason, setReason] = useState(''), [msg, setMsg] = useState(''); return <form className="stack" onSubmit={async e => { e.preventDefault(); try { await api('/social/appeals', { method: 'POST', body: { postId: postId || undefined, reason } }); setMsg('Appeal submitted for review.'); } catch (x) { setMsg(x.message); } }}><input value={postId} onChange={e => setPostId(e.target.value)} placeholder="Affected post ID (optional)" /><textarea required minLength={10} value={reason} onChange={e => setReason(e.target.value)} placeholder="Explain your appeal" /><button>Submit appeal</button>{msg && <small>{msg}</small>}</form> }

// ---------------- the advert manager, for everybody who sells ----------------
const AD_WORD = { asked: 'Jamii is looking at it', on: 'On', off: 'Off' };
export function SocialAds() {
  const [sp] = useSearchParams(), from = sp.get('post'), d = useAsync(() => api('/social/ads'), []), c = useAsync(() => api('/social/ads/choose'), []), [f, setF] = useState({ kind: 'post', id: from || '', button: 'Open', days: 7 }), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [ok, setOk] = useState(''), put = (x) => setF((o) => ({ ...o, ...x }));
  const list = { post: c.data?.posts, item: c.data?.items, page: c.data?.pages, event: c.data?.events }[f.kind];
  const send = async (e) => { e.preventDefault(); setBusy('send'); setErr(''); setOk(''); try { const r = await api('/social/ads', { method: 'POST', body: { ...f, days: Number(f.days), id: f.id || undefined } }); setOk(r.status === 'on' ? 'Your advert is on.' : 'Sent. You get a message when Jamii says yes.'); setF({ kind: f.kind, id: '', button: 'Open', days: 7 }); d.reload(); } catch (z) { setErr(z.message); } finally { setBusy(''); } };
  const photo = async (e) => { const x = e.target.files?.[0]; if (!x) return; setBusy('up'); try { const r = await upload(x); put({ imageUrl: r.url }); } catch (z) { setErr(z.message); } finally { setBusy(''); } };
  return (
    <Frame title="Advert manager">
      <form className="card stack" onSubmit={send}>
        <b className="so-h">Show it to more people</b>
        <div className="brd-k flat">{[['post', 'A post'], ['item', 'A product'], ['page', 'My page'], ['event', 'An event'], ['link', 'A website']].map(([k, l]) => <button key={k} type="button" className={f.kind === k ? 'on' : ''} onClick={() => put({ kind: k, id: '' })}>{l}</button>)}</div>
        {f.kind !== 'link' && (list?.length ? <div className="ad-c">{list.map((x) => <button key={x.id} type="button" className={f.id === x.id ? 'on' : ''} aria-pressed={f.id === x.id} onClick={() => put({ id: x.id })}>{x.image ? <img src={x.image} alt="" loading="lazy" /> : <span><Icon name={f.kind === 'event' ? 'calendar' : 'comment'} size={22} /></span>}<b>{x.title}</b></button>)}</div> : c.data && <p className="sl-none">{{ post: 'You have no post that everybody may see. Write one first.', item: 'You have no product in a verified shop.', page: 'You have no verified page.', event: 'You have no event that is coming up.' }[f.kind]}</p>)}
        {f.kind === 'link' && <><Field label="Title"><input value={f.title || ''} onChange={(e) => put({ title: e.target.value })} maxLength={80} required /></Field><Field label="Website"><input value={f.link || ''} onChange={(e) => put({ link: e.target.value })} inputMode="url" placeholder="https://" required /></Field><label className="btn btn-ghost ad-photo">{f.imageUrl && <img src={f.imageUrl} alt="" />}{busy === 'up' ? 'Uploading…' : f.imageUrl ? 'Change the photo' : 'Add a photo'}<input type="file" accept="image/*" hidden onChange={photo} /></label></>}
        {f.kind !== 'post' && <Field label="A few words"><input value={f.text || ''} onChange={(e) => put({ text: e.target.value })} maxLength={200} placeholder="Free delivery this week" /></Field>}
        <div className="ad-two"><Field label="Town"><input value={f.area || ''} onChange={(e) => put({ area: e.target.value })} maxLength={40} placeholder="All Kenya" /></Field><Field label="How long"><select value={f.days} onChange={(e) => put({ days: e.target.value })}>{[[1, '1 day'], [3, '3 days'], [7, '1 week'], [14, '2 weeks'], [30, '1 month']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
        {f.kind !== 'post' && <Field label="Button"><select value={f.button} onChange={(e) => put({ button: e.target.value })}>{['Open', 'Buy now', 'Follow', 'Call', 'Book', 'Learn more', 'Get a ticket'].map((x) => <option key={x}>{x}</option>)}</select></Field>}
        <Alert>{err}</Alert>{ok && <Alert kind="ok">{ok}</Alert>}<Btn className="btn-lg" loading={busy === 'send'} disabled={busy === 'up' || (f.kind !== 'link' && !f.id)}>Ask Jamii to show it</Btn><p className="muted small">Jamii looks at every advert before it shows. Everybody sees the word “Advert” on it.</p>
      </form>
      <h3 className="so-h">My adverts</h3>
      {d.data && !d.data.items.length && <p className="sl-none">You have no adverts yet.</p>}
      {(d.data?.items || []).map((a) => <article key={a.id} className="card dsk-ad">{a.image && <img src={a.image} alt="" />}<div><b>{a.title}</b><small>{a.status === 'on' && a.ends_at && Date.parse(a.ends_at) < Date.now() ? 'Finished' : AD_WORD[a.status]}{a.status === 'on' && a.ends_at && Date.parse(a.ends_at) > Date.now() ? `, until ${new Date(a.ends_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'long' })}` : ''}</small><div className="ad-n"><span><b>{num(a.shown)}</b>saw it</span><span><b>{num(a.taps)}</b>tapped</span><span><b>{a.shown ? `${Math.round((a.taps / a.shown) * 1000) / 10}%` : '0%'}</b>of people</span></div>{a.status !== 'off' && <div className="row gap"><Btn variant="ghost" className="btn-small" onClick={async () => { await api(`/social/ads/${a.id}/stop`, { method: 'POST' }); d.reload(); }}>Stop it</Btn></div>}</div></article>)}
    </Frame>
  );
}

// ---------------- one person: posts, reels, photos and the CV ----------------
const LIST = ({ title, l }) => l?.length > 0 && <section><h3 className="so-h">{title}</h3><ol className="cvl">{l.map((e, k) => <li key={k}><b>{e.title || e.school}</b><span>{[e.org || e.course, [e.from, e.to].filter(Boolean).join(' to ')].filter(Boolean).join(', ')}</span>{e.note && <p>{e.note}</p>}</li>)}</ol></section>;
function About({ id, x }) {
  const d = useAsync(() => (x.can_cv ? api(`/profiles/u/${id}`) : Promise.resolve(null)), [id]), p = d.data?.profile;
  if (!x.can_cv) return <Empty icon="lock" title="This CV is private"><p>Connect first to see it.</p></Empty>;
  if (!p) return d.error ? <Alert>{d.error}</Alert> : <Wait />;
  return <div className="cv">{p.about && <section><h3 className="so-h">About</h3><p className="pre">{p.about}</p></section>}<LIST title="Work" l={p.experience} /><LIST title="School" l={p.education} />{p.skills.length > 0 && <section><h3 className="so-h">Skills</h3><div className="cr-p">{p.skills.map((s) => <span key={s}>{s}</span>)}</div></section>}{p.certificates?.length > 0 && <section><h3 className="so-h">Certificates</h3><ol className="cvl">{p.certificates.map((c, k) => <li key={k}><b>{c.name}</b><span>{[c.issuer, c.year].filter(Boolean).join(', ')}</span></li>)}</ol></section>}{d.data.trustedBy.length > 0 && <section><h3 className="so-h">Businesses that trust {nice(x.person.name).split(' ')[0]}</h3><p>{d.data.trustedBy.map((e) => e.shop_name).join(', ')}</p></section>}<Link to={`/profiles/${id}`} className="sl-more">{x.me ? 'My CV, endorsements and network' : 'Full CV, endorse and network'}<Icon name="chevron" size={18} /></Link></div>;
}
export function SocialPerson() {
  const { id } = useParams(), { user } = useAuth(), nav = useNavigate(), d = useAsync(() => api(`/social/u/${id}`), [id, user?.id]), [tab, setTab] = useState('posts'), [clip, setClip] = useState(-1), [make, setMake] = useState(false), [err, setErr] = useState(''), [n, setN] = useState(0), x = d.data?.person?.id === id ? d.data : null;
  useEffect(() => { setTab('posts'); window.scrollTo(0, 0); }, [id]);
  if (!x) return <Frame title="Page">{d.error ? <Empty icon="lock" title={d.error}>{!user && <Btn onClick={askSignIn}>Sign in</Btn>}</Empty> : <Wait />}</Frame>;
  const p = x.person, need = (fn) => async () => { if (!user) { askSignIn(); return; } setErr(''); try { await fn(); } catch (e) { setErr(e.message); } }, name = nice(p.name), reels = x.reels.map((r) => ({ key: `p${r.id}`, kind: 'post', id: r.id, title: r.title, cover: r.cover, src: r.src, name: p.name, verified: p.verified, who: p, profile: `/onea/u/${id}`, to: `/onea/p/${r.id}`, likes: r.likes, views: r.views, example: r.example, mine: x.me, follow: { kind: 'u', id, on: x.following } }));
  return (
    <Frame title={name}>
      <section className="pr"><div className="pr-c">{p.cover ? <Img src={p.cover} alt="" seed={p.id} /> : <i />}</div><div className="pr-f"><Face p={p} size={104} /></div>
        <h2>{name}{p.verified && <VerifiedTick size={20} />}</h2>{(p.username || p.example) && <small>{[p.username && `@${p.username}`, p.example && 'example person, not real'].filter(Boolean).join(', ')}</small>}{p.headline && <p>{p.headline}</p>}{p.location && <span className="pr-l"><Icon name="mapPin" size={16} />{p.location}</span>}{p.open_to_work && <span className="pr-w">Open to work</span>}
        <div className="pr-n"><span><b>{num(x.stats.posts)}</b>posts</span><span><b>{num(x.stats.followers)}</b>followers</span><span><b>{num(x.stats.likes)}</b>likes</span><span><b>{num(x.stats.connections)}</b>connections</span></div>
        <div className="pr-b">{x.me ? <><Btn onClick={() => setMake(true)}><Icon name="plus" size={18} /> New post</Btn><Link className="btn btn-ghost" to="/profiles/me/edit">Change my page</Link></> : <><Follow kind="u" id={id} on={x.following} big />
          <Btn variant="ghost" disabled={x.state === 'sent'} onClick={need(async () => { if (x.state === 'connected') { nav(`/profiles/${id}`); return; } await api(`/profiles/u/${id}/connect`, { method: 'POST' }); d.reload(); })}>{{ none: 'Connect', sent: 'Asked', received: 'Say yes', connected: 'Connected' }[x.state]}</Btn>
          {!p.example && <Btn variant="ghost" onClick={need(async () => { const r = await api('/chat/direct', { method: 'POST', body: { userId: id } }); nav(`/chat/${r.id}`); })}>Message</Btn>}</>}</div></section>
      <Alert>{err}</Alert>
      {x.shops.length > 0 && <div className="pr-s">{x.shops.map((s) => <Link key={s.id} to={`/market/shop/${s.id}`}><Face p={{ id: s.id, name: s.name, photo: s.logo_url }} size={34} /><b>{s.name}</b><small>Shop</small></Link>)}</div>}
      <div className="so-t" role="tablist">{[['posts', 'Posts'], ['reels', 'Reels'], ['photos', 'Photos'], ['about', 'About']].map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}</div>
      {tab === 'posts' && (x.posts.length ? <><div className="fd"><div className="fd-main">{x.posts.map((y) => <PostCard key={y.id} p={y} onChanged={d.reload} />)}</div></div>{x.stats.posts > x.posts.length && <Older key={n} id={id} have={x.posts} />}</> : <Empty icon="comment" title={x.me ? 'You have not posted yet' : `${name} has not posted yet`}>{x.me && <Btn onClick={() => setMake(true)}>Write your first post</Btn>}</Empty>)}
      {tab === 'reels' && (reels.length ? <div className="pr-r">{reels.map((r, k) => <button key={r.key} type="button" onClick={() => setClip(k)} aria-label={r.title || 'Reel'}><Img src={r.cover} alt="" seed={r.id} /><span><Icon name="play" size={14} />{num(r.views)}</span></button>)}</div> : <Empty icon="play" title="No reels yet" />)}
      {tab === 'photos' && (x.photos.length ? <div className="pr-r sq">{x.photos.map((m) => <Link key={m.url} to={`/onea/p/${m.post}`}><Img src={m.url} alt="" seed={m.url} /></Link>)}</div> : <Empty icon="image" title="No photos yet" />)}
      {tab === 'about' && <About id={id} x={x} />}
      {clip >= 0 && <ClipsPlayer list={reels} start={clip} onClose={() => setClip(-1)} />}
      {make && <Create onClose={() => setMake(false)} onDone={() => { d.reload(); setN(n + 1); }} />}
    </Frame>
  );
}
/** Older posts of a person, below the first ones. */
function Older({ id, have }) {
  const [l, setL] = useState([]), [busy, setBusy] = useState(false), [end, setEnd] = useState(false), ids = new Set(have.map((p) => p.id)), oldest = [...have, ...l].reduce((m, p) => (p.created_at < m ? p.created_at : m), '9');
  const more = async () => { setBusy(true); try { const r = await api(`/social/people/${id}/posts?before=${encodeURIComponent(oldest)}`); setL([...l, ...r.items.filter((p) => !ids.has(p.id))]); setEnd(r.items.length < 20); } catch { setEnd(true); } finally { setBusy(false); } };
  return <><div className="fd"><div className="fd-main">{l.map((p) => <PostCard key={p.id} p={p} />)}</div></div>{!end && <button type="button" className="sl-more" disabled={busy} onClick={more}>{busy ? 'Loading…' : 'Older posts'}</button>}</>;
}

export function SocialPost() {
  const { id } = useParams(), d = useAsync(() => api(`/social/posts/${id}`), [id]);
  return <Frame title="Post">{d.error && <Alert>{d.error}</Alert>}{!d.data && !d.error && <Wait />}{d.data && <div className="fd"><div className="fd-main"><PostCard key={id} p={d.data.post} showEvent open /><CollectButton target={`post:${id}`} /></div></div>}</Frame>;
}