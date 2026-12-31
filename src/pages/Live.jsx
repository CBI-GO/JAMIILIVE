/**
 * v13 Jamii Live: TV, radio, podcasts, videos, people going live, and events streamed live — with chat, follows and shares.
 * No money moves here. Video goes from the phone straight to the streaming provider (Cloudflare Stream);
 * without the provider set up the studio runs in test mode (camera preview only).
 */
import { LeaderBadges } from './Leaders.jsx';
import { OnAir, RateCard } from './Media.jsx';
import { useEffect, useRef, useState, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, uploadMedia } from '../api.js';
import { useAuth } from '../auth.jsx';
import Engage, { Comments, ShareSheet, Face, Sheet, num } from '../components/Engage.jsx';
import { nice, useFollow, Unit, ClipsPlayer, asClips, PostCard } from '../components/Feed.jsx';
import { streamItem, closeTv, hasTv, playTv, soundOn, tvItem, tvNow, tvOrder, wasOff, useSlot, useTv, Picture } from '../components/FloatTv.jsx';
import AdSlot from '../components/AdSlot.jsx';
import Icon from '../components/Icon.jsx';
import RadioListeningPanel from '../components/RadioListeningPanel.jsx';
import { Mark, useLive, switcher, playChannel, playerNow, setSleep, usePlayer, loadLive, setQueue, stopPlayer } from '../components/Player.jsx';
import { askSignIn } from '../components/SignIn.jsx';
import { Alert, Btn, Field, Page, VerifiedTick, feedback, goBack, useAsync } from '../components/ui.jsx';
import { saveData } from '../prefs.js';
import { Img } from './Market.jsx';
import { ReportButton } from '../components/Report.jsx';

export const LIVE_CATS = { news: 'News', music: 'Music', sports: 'Sports', faith: 'Faith', comedy: 'Comedy', business: 'Business', kids: 'Kids', education: 'Learn', lifestyle: 'Lifestyle', events: 'Events', other: 'Other' };
const dur = (s) => { s = Number(s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
const ago = (d) => { const s = (Date.now() - new Date(d).getTime()) / 1000; if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (s < 86400) return Math.floor(s / 3600) + 'h'; return Math.floor(s / 86400) + 'd'; };
const isDemoUrl = (u) => !u || /demo\.jamii\.app/.test(u);
const isHls = (u) => /\.m3u8(\?|$)/.test(u || '');

function LiveBadge({ viewers, small }) {
  return <span className={`lv-badge ${small ? 'sm' : ''}`}><i />LIVE{viewers != null && <b><Icon name="eye" size={small ? 11 : 13} />{num(viewers)}</b>}</span>;
}
function Avatar({ name, src, size = 34 }) {
  const ini = String(name || '?').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return src ? <Img className="lv-ava" src={src} alt="" style={{ width: size, height: size }} /> : <span className="lv-ava ini" style={{ width: size, height: size }}>{ini}</span>;
}

/** The screen: a real player when there is a stream, otherwise an animated demo screen (so nothing ever looks broken). */
function Screen({ url, cover, title, live, kind = 'video', playing = true, onToggle }) {
  if (url && !isDemoUrl(url)) {
    if (/\/iframe$/.test(url) || /cloudflarestream\.com/.test(url)) return <div className="lv-screen"><iframe referrerPolicy="strict-origin-when-cross-origin" src={url + (url.includes('?') ? '&' : '?') + 'autoplay=true'} title={title} allow="autoplay; fullscreen; picture-in-picture" allowFullScreen /></div>;
    if (kind === 'audio') return <div className="lv-screen audio"><Img src={cover} alt="" className="lv-cover" /><div className="lv-eq on"><i /><i /><i /><i /><i /></div><audio src={url} controls autoPlay /></div>;
    return <div className="lv-screen"><video src={url} poster={cover || undefined} controls autoPlay={live} playsInline {...(isHls(url) ? {} : {})} /></div>;
  }
  return (
    <div className={`lv-screen demo ${kind}`} onClick={onToggle}>
      <Img src={cover} alt="" className="lv-cover" />
      <div className="lv-shade" />
      {live && <LiveBadge />}
      <div className={`lv-eq ${playing ? 'on' : ''}`} aria-hidden><i /><i /><i /><i /><i /></div>
      {!live && <button type="button" className="lv-play" aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} size={26} /></button>}
      <span className="lv-demo-note">Demo broadcast</span>
    </div>
  );
}

function StreamCard({ s, wide }) {
  return (
    <Link to={`/live/s/${s.id}`} className={`lv-card ${wide ? 'wide' : ''}`}>
      <div className="lv-thumb"><Img src={s.cover_url} alt={s.title} seed={s.id} /><LiveBadge viewers={s.viewers} small /></div>
      <div className="lv-meta"><Avatar name={s.channel_name || s.host_name} src={s.channel_logo} size={30} />
        <div className="grow"><b className="lv-title">{s.title}</b><span className="small muted">{s.channel_name || s.host_name}{s.host_verified && !s.channel_name && <VerifiedTick size={12} />}{s.event_title ? ' · ' + s.event_title : ''}</span></div></div>
    </Link>
  );
}
function VideoCard({ v, wide }) {
  return (
    <Link to={`/live/v/${v.id}`} className={`lv-card ${wide ? 'wide' : ''}`}>
      <div className="lv-thumb"><Img src={v.cover_url} alt={v.title} seed={v.id} />{v.duration_s ? <span className="lv-dur">{dur(v.duration_s)}</span> : null}{v.kind === 'replay' && <span className="lv-tag">Replay</span>}</div>
      <div className="lv-meta"><Avatar name={v.channel_name || v.host_name} src={v.channel_logo} size={30} />
        <div className="grow"><b className="lv-title">{v.title}</b><span className="small muted">{v.channel_name || v.host_name} · {num(v.views)} views · {ago(v.created_at)}</span></div></div>
    </Link>
  );
}
function Chat({ items, onSend, mine, onHide, live }) {
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const end = useRef(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'nearest' }); }, [items.length]);
  const send = async (e) => { e.preventDefault(); if (!text.trim()) return; setBusy(true); setErr(''); try { await onSend(text.trim()); setText(''); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <section className="lv-chat">
      <div className="lv-chat-head"><b>{live ? 'Live chat' : 'Comments'}</b><span className="small muted">{items.length}</span></div>
      <div className="lv-chat-list">
        {!items.length && <p className="small muted center">Be the first to say something 👋</p>}
        {items.map((c) => (
          <div key={c.id} className="lv-msg"><Avatar name={c.name} size={26} /><div className="grow"><b>{c.name}</b> <span>{c.body}</span></div>
            {mine && <button className="link small" onClick={() => onHide(c.id)}>Hide</button>}</div>
        ))}
        <div ref={end} />
      </div>
      <Alert>{err}</Alert>
      {live && <div className="lv-quick">{['🔥', '👏', '😂', '🙏', 'Hello 👋', 'How much?'].map((t) => <button key={t} type="button" onClick={() => onSend(t).catch((x) => setErr(x.message))}>{t}</button>)}</div>}
      <form className="lv-chat-input" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder={live ? 'Say something…' : 'Add a comment…'} maxLength={300} aria-label="Message" />
        <button className="btn btn-primary btn-small" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" size={16} /></button>
      </form>
    </section>
  );
}

/** Hearts that fly up over the picture: yours at once, and the ones other people send. */
function Hearts({ id, likes, liked, can }) {
  const { user } = useAuth();
  const [fly, setFly] = useState([]); const on = useRef(liked), seen = useRef(likes), n = useRef(0);
  const add = (k) => { const l = Array.from({ length: Math.min(k, 8) }, () => ({ k: n.current++, x: Math.round(Math.random() * 60 - 30), d: Math.random() * 0.5, c: ['#FF4D6D', '#FF8A2A', '#FFD166', '#F472B6'][n.current % 4] })); setFly((f) => [...f, ...l].slice(-24)); };
  useEffect(() => { if (likes > seen.current) add(likes - seen.current); seen.current = likes; }, [likes]);
  const tap = () => { if (!user) { askSignIn(); return; } add(3); if (!on.current) { on.current = true; seen.current += 1; api(`/live/streams/${id}/like`, { method: 'POST' }).catch(() => { on.current = false; }); } };
  return <div className="lv-hearts">{fly.map((h) => <i key={h.k} style={{ '--x': `${h.x}px`, '--d': `${h.d}s`, color: h.c }} onAnimationEnd={() => setFly((f) => f.filter((y) => y.k !== h.k))}><Icon name="heart" size={26} /></i>)}{can && <button type="button" onClick={tap} aria-label="Send a heart"><Icon name="heart" size={24} /></button>}</div>;
}

export function LiveWatch() {
  const { id } = useParams();
  const d = useAsync(() => api(`/live/streams/${id}`), [id]);
  const [comments, setComments] = useState([]); const [viewers, setViewers] = useState(null); const [likes, setLikes] = useState(0);
  const [status, setStatus] = useState(''); const nav = useNavigate(), { h } = useLive();
  useEffect(() => { window.scrollTo(0, 0); }, [id]);
  const last = useRef(null);
  const s = d.data?.stream;
  useEffect(() => {
    if (!d.data) return;
    setComments(d.data.comments); setViewers(s.viewers); setLikes(s.likes); setStatus(s.status);
    last.current = d.data.comments.at(-1)?.created_at || null;
  }, [d.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!s) return undefined;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const r = await api(`/live/streams/${id}/ping`, { method: 'POST', body: { after: last.current } });
        setViewers(r.viewers); setLikes(r.likes); setStatus(r.status);
        if (r.comments.length) { setComments((x) => [...x, ...r.comments.filter((c) => !x.some((y) => y.id === c.id))]); last.current = r.comments.at(-1).created_at; }
      } catch { /* keep watching */ }
    };
    tick(); const t = setInterval(tick, 5000); return () => clearInterval(t);
  }, [s?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <Page title="Live" back="/live">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  const send = async (body) => { const r = await api(`/live/streams/${id}/comments`, { method: 'POST', body: { body } }); setComments((x) => [...x, r.comment]); last.current = r.comment.created_at; };
  const hide = async (cid) => { await api(`/live/comments/${cid}/hide`, { method: 'POST' }); setComments((x) => x.filter((c) => c.id !== cid)); };
  return (
    <Page title={nice(s.channel_name || s.host_name)} subtitle={status === 'live' ? 'Live now' : status === 'ended' ? 'Ended' : 'Starting soon'} back="/live">
      <div className="sl ls">
        <div className="ls-main">
          <LiveStage item={status === 'live' ? streamItem(s) : null} name={s.title} mark={<Avatar name={s.channel_name || s.host_name} src={s.channel_logo} size={42} />} sub={status === 'live' ? `${num(viewers)} watching` : status === 'ended' ? 'This live has ended' : 'Starting soon'} onMove={(h?.live.length || 0) > 1 ? (n) => { const k = h.live.findIndex((x) => x.id === id), l = h.live.length; nav(`/live/s/${h.live[(Math.max(k, 0) + n + l) % l].id}`, { replace: true }); } : undefined}
            off={<div className="stg-off"><b>{status === 'ended' ? 'This live has ended' : 'This live has not started yet'}</b>{s.replay_video_id && <Link to={`/live/v/${s.replay_video_id}`} className="btn btn-primary btn-small">Watch the replay</Link>}</div>} />
          <Actions like={{ on: d.data.liked, n: likes, path: `/live/streams/${id}/like` }} follow={{ kind: s.channel_id ? 'ch' : 'u', id: s.channel_id || s.user_id, on: d.data.followingHost, mine: d.data.mine }} share={{ title: s.title, text: `Live now on Jamii Live: ${s.title}`, path: `/live/s/${id}` }} report={{ type: 'live', id, name: s.title }} more={d.data.mine ? <Link to="/live/studio"><Icon name="broadcast" size={19} />Studio</Link> : <Link to={`/live/swipe?at=${id}`}><Icon name="layers" size={19} />Swipe mode</Link>} />
          {s.event_id && <Link className="ls-desk live" to={`/events/${s.event_id}`}><Icon name="calendar" size={20} /><span><b>{s.event_title}</b><small>See the event and the tickets</small></span><Icon name="chevron" size={18} /></Link>}
          <Ads list={d.data.ads || []} />
        </div>
        <div className="ls-chat"><div className="lv-watch-pic bare"><Hearts id={id} likes={likes} liked={d.data.liked} can={status === 'live' && !d.data.mine} /></div><Chat items={comments} onSend={send} live={status === 'live'} mine={d.data.mine} onHide={hide} /></div>
        <Link className="lv-host" to={s.channel_id ? `/live/c/${s.channel_id}` : `/live/u/${s.user_id}`}>
          <Avatar name={s.channel_name || s.host_name} src={s.channel_logo} size={42} />
          <div className="grow"><b>{nice(s.channel_name || s.host_name)}{s.host_verified && <VerifiedTick size={14} />}</b><span className="small muted">{LIVE_CATS[s.category] || 'Live'}</span></div><Icon name="chevron" size={18} /></Link>
        {(d.data.shops || []).map((x) => <Link key={x.id} className="ls-desk" to={`/market/shop/${x.id}`}><Icon name="bag" size={20} /><span><b>{x.name}</b><small>Buy from the shop of this live</small></span><Icon name="chevron" size={18} /></Link>)}
        {(d.data.more || []).length > 0 && <section className="sl-sec"><div className="sl-h"><h3>More live now</h3><Link to="/live/all" className="sl-all">All stations</Link></div><div className="sl-rail">{d.data.more.map((x) => <PersonLive key={x.id} s={x} />)}</div></section>}
        <Endless key={id} title="Keep watching" />
      </div>
    </Page>
  );
}

export function LiveVideo() {
  const { id } = useParams();
  const nav = useNavigate();
  const d = useAsync(() => api(`/live/videos/${id}`), [id]);
  const [comments, setComments] = useState([]); const [playing, setPlaying] = useState(true); const [shareOpen, setShareOpen] = useState(false);
  useEffect(() => { if (d.data) { setComments([...d.data.comments].reverse()); } }, [d.data]);
  const v = d.data?.video;
  // Batch 12: resume where you stopped (?t= from "Continue watching"), and keep the place every 15 s for your other devices
  const { user } = useAuth(), [sp] = useSearchParams(), startAt = Number(sp.get('t')) || 0;
  useEffect(() => {
    if (!v) return undefined;
    const el = document.querySelector('.lv-watch video, .lv-watch audio');
    if (!el) return undefined;
    const seek = () => { if (startAt > 0 && (!el.duration || startAt < el.duration - 5)) el.currentTime = startAt; };
    if (el.readyState >= 1) seek(); else el.addEventListener('loadedmetadata', seek, { once: true });
    let last = -99;
    const save = (force) => { if (!user || !el.duration || !Number.isFinite(el.duration)) return; if (!force && Math.abs(el.currentTime - last) < 15) return; last = el.currentTime; api(`/live/videos/${id}/progress`, { method: 'POST', body: { at: el.currentTime, dur: el.duration } }).catch(() => { }); };
    const tick = () => save(false), stop = () => save(true);
    el.addEventListener('timeupdate', tick); el.addEventListener('pause', stop);
    return () => { el.removeEventListener('loadedmetadata', seek); el.removeEventListener('timeupdate', tick); el.removeEventListener('pause', stop); };
  }, [v?.id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <Page title="Video" back="/live">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  const send = async (body) => { const r = await api(`/live/videos/${id}/comments`, { method: 'POST', body: { body } }); setComments((x) => [...x, r.comment]); };
  const remove = async () => { if (!window.confirm('Remove this video?')) return; await api(`/live/videos/${id}`, { method: 'DELETE' }); nav('/live/studio'); };
  return (
    <Page title={v.channel_name || v.host_name} subtitle={v.kind === 'podcast' ? 'Podcast' : v.kind === 'replay' ? 'Replay' : 'Video'} back={v.channel_id ? `/live/c/${v.channel_id}` : '/live'} nav={false}>
      <div className="lv-watch">
        <Screen url={v.media_url} cover={v.cover_url} title={v.title} kind={v.kind === 'podcast' ? 'audio' : 'video'} playing={playing} onToggle={() => setPlaying(!playing)} />
        <h2 className="lv-h">{v.title}</h2>
        <div className="lv-stats small muted">{num(v.views)} views · {ago(v.created_at)} ago{v.duration_s ? ' · ' + dur(v.duration_s) : ''}</div>
        {d.data.mine && <div className="lv-actions"><button onClick={() => setShareOpen(true)}><Icon name="share" size={18} />Share</button><button onClick={remove}><Icon name="close" size={18} />Remove</button></div>}
        <Link className="lv-host" to={v.channel_id ? `/live/c/${v.channel_id}` : `/live/u/${v.user_id}`}>
          <Avatar name={v.channel_name || v.host_name} src={v.channel_logo} size={42} />
          <div className="grow"><b>{v.channel_name || v.host_name}{v.host_verified && <VerifiedTick size={14} />}</b><span className="small muted">{v.channel_name ? 'Channel' : 'Creator'} · see all videos</span></div>
          <Icon name="chevron" size={18} />
        </Link>
        {!d.data.mine && <Engage kind={v.channel_id ? 'ch' : 'u'} id={v.channel_id || v.user_id} name={v.title} shareText={`Watch “${v.title}” on Jamii Live`} comments={false} compact report={{ type: 'video', id }} />}
        {v.description && <p className="lv-desc">{v.description}</p>}
        <Chat items={comments} onSend={send} />
        {shareOpen && <ShareSheet title={v.title} text={`Watch “${v.title}” on Jamii Live`} url={location.href} onClose={() => setShareOpen(false)} />}
        {d.data.more.length > 0 && <section className="lv-row"><div className="lv-row-head"><h3>More like this</h3></div><div className="lv-grid">{d.data.more.map((x) => <VideoCard key={x.id} v={x} wide />)}</div></section>}
      </div>
    </Page>
  );
}

export function LiveChannel() {
  const { id } = useParams();
  const d = useAsync(() => api(`/live/channels/${id}`), [id]);
  const c = d.data?.channel;
  if (!c) return <Page title="Channel" back="/live">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  const kind = c.kind === 'radio' ? 'Radio' : c.kind === 'tv' ? 'TV channel' : c.kind === 'podcast' ? 'Podcast' : 'Channel';
  return (
    <Page title={c.name} subtitle={`${kind} · ${c.country === 'INTL' ? 'International' : 'Kenya'}`} back="/live">
      <section className="radio-hero" style={{ '--b': c.brand_color || '#F26A12' }}>
        {c.logo_url ? <Img src={c.logo_url} alt="" seed={c.id} className="radio-hero-logo" /> : <Mark c={c} size={112} round />}
        {(c.listen_url || c.website) && <button className="btn btn-lg radio-play" onClick={() => openOut(c)}><Icon name="link" size={18} /> Listen</button>}
      </section>
      <div className="lv-chan-id flat">
        <Mark c={c} size={52} round={c.kind !== 'tv'} />
        <div className="grow"><h2>{c.name} {c.verified && <VerifiedTick size={16} title="Listed broadcaster" />}</h2><span className="small muted">{kind} · {LIVE_CATS[c.category] || ''}{c.country === 'INTL' ? ' · International' : ' · Kenya'}</span></div>
      </div>
      {c.about && <p className="lv-desc">{c.about}</p>}
      <Link to={`/live/guide?station=${encodeURIComponent(c.name)}`} className="card lv-post-link"><span className="lv-round"><Icon name="calendar" size={17} /></span><div className="grow"><b>Programme schedule</b><span className="small muted">Current, next, daily and weekly programmes</span></div><Icon name="chevron" size={18} /></Link>
      {c.kind === 'radio' && <RadioListeningPanel channel={c} programmes={d.data.programmes || []} presenters={d.data.presenters || []} nowPlaying={d.data.nowPlaying} episodes={d.data.episodes || []} />}
      <LeaderBadges kind="ch" id={c.id} />
      <Engage kind="ch" id={c.id} name={c.name} shareText={`Watch ${c.name} live on Jamii Live`} comments={false} />
      {d.data.live && <Link className="card lv-post-link" to={`/live/s/${d.data.live.id}`}><i className="lv-pulse" /><div className="grow"><b>Live now</b><span className="small muted">{d.data.live.title}</span></div><Icon name="chevron" size={18} /></Link>}
      {c.website && <a className="card lv-post-link" href={c.website} target="_blank" rel="noopener noreferrer"><span className="lv-round"><Icon name="link" size={16} /></span><div className="grow"><b>Official website</b><span className="small muted">{c.website.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}</span></div></a>}
      {d.data.episodes.length > 0 && (
        <section className="lv-row"><div className="lv-row-head"><h3>{c.kind === 'podcast' ? 'Episodes' : 'Shows & clips'}</h3></div>
          <div className="lv-eps">{d.data.episodes.map((v, i) => (
            <Link key={v.id} to={`/live/v/${v.id}`} className="lv-ep"><span className="lv-ep-no">{d.data.episodes.length - i}</span><Img src={v.cover_url} alt="" seed={v.id} />
              <div className="grow"><b>{v.title}</b><span className="small muted">{dur(v.duration_s)} · {num(v.views)} plays · {ago(v.created_at)} ago</span></div><span className="lv-round"><Icon name="play" size={14} /></span></Link>))}</div></section>
      )}
      <Comments kind="ch" id={c.id} />
      {c.kind === 'tv' && <p className="small muted center">Plays the station’s own official live stream. Jamii does not host or change it.</p>}
    </Page>
  );
}

// Publish the camera to the provider with WHIP (WebRTC). Returns a stop function.
async function publishWhip(media, url) {
  const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }], bundlePolicy: 'max-bundle' });
  media.getTracks().forEach((t) => pc.addTransceiver(t, { direction: 'sendonly' }));
  const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
  await new Promise((ok) => { if (pc.iceGatheringState === 'complete') ok(); else { const t = setTimeout(ok, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } }); } });
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/sdp' }, body: pc.localDescription.sdp });
  if (!r.ok) { pc.close(); throw new Error('Could not reach the streaming service'); }
  await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() });
  const loc = r.headers.get('Location');
  return () => { pc.close(); if (loc) fetch(new URL(loc, url), { method: 'DELETE' }).catch(() => { }); };
}

export function LiveStudio() {
  const { user } = useAuth();
  const [sp] = useSearchParams();
  const mine = useAsync(() => api('/live/mine'), []);
  const [f, setF] = useState({ title: '', category: 'lifestyle', eventId: sp.get('event') || '' });
  const [s, setS] = useState(null); const [test, setTest] = useState(false); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [cam, setCam] = useState(null); const [facing, setFacing] = useState('user'); const [watch, setWatch] = useState({ viewers: 0, comments: [] });
  const video = useRef(null); const stopPub = useRef(null);
  const open = (mine.data?.streams || []).find((x) => x.status === 'ready' || x.status === 'live');
  useEffect(() => { if (open && !s) setS(open); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (video.current && cam) video.current.srcObject = cam; }, [cam]);
  useEffect(() => () => { cam?.getTracks().forEach((t) => t.stop()); stopPub.current?.(); }, [cam]);
  useEffect(() => {
    if (s?.status !== 'live') return undefined;
    const tick = async () => { try { const r = await api(`/live/streams/${s.id}/ping`, { method: 'POST', body: {} }); setWatch((w) => ({ viewers: r.viewers, comments: [...w.comments, ...r.comments.filter((c) => !w.comments.some((y) => y.id === c.id))].slice(-30) })); } catch { /* keep going */ } };
    tick(); const t = setInterval(tick, 5000);
    return () => clearInterval(t);
  }, [s?.id, s?.status]);
  const startCam = async (face = facing) => {
    setErr('');
    try { cam?.getTracks().forEach((t) => t.stop()); const m = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true }); setCam(m); }
    catch { setErr('Allow the camera and microphone to go live. You can also stream from OBS with the RTMP details below.'); }
  };
  const create = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await api('/live/streams', { method: 'POST', body: { title: f.title, category: f.category, eventId: f.eventId || undefined } }); setS(r.stream); setTest(r.testMode); await startCam(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const goLive = async () => {
    setBusy(true); setErr('');
    try {
      if (s.whip_url && cam) stopPub.current = await publishWhip(cam, s.whip_url);
      const r = await api(`/live/streams/${s.id}/start`, { method: 'POST' }); setS(r.stream); feedback(true);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const end = async () => {
    if (!window.confirm('End your live?')) return;
    setBusy(true);
    try { stopPub.current?.(); stopPub.current = null; cam?.getTracks().forEach((t) => t.stop()); setCam(null); const r = await api(`/live/streams/${s.id}/end`, { method: 'POST' }); setS(null); mine.reload(); if (r.replayId) setErr(''); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const ready = mine.data?.streamingReady;
  return (
    <Page title="Live studio" subtitle={user?.name || 'Jamii Live'} back="/live">
      {!s && (
        <>
          <div className="lv-studio-hero"><span className="lv-round big"><Icon name="broadcast" size={26} /></span><div><b>Go live from your phone</b><span className="small">Your followers get a “Live now” alert. Comments and new followers show as you stream.</span></div></div>
          {mine.data && !ready && <div className="alert alert-info">Test mode: you'll see your camera preview, but nothing is broadcast until Jamii switches on streaming.</div>}
          <form className="card stack" onSubmit={create}>
            <Field label="Title"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. New stock just arrived — live tour" maxLength={120} required minLength={3} /></Field>
            <Field label="Category"><div className="chips">{Object.entries(LIVE_CATS).map(([k, t]) => <button type="button" key={k} className={`chip ${f.category === k ? 'on' : ''}`} onClick={() => setF({ ...f, category: k })}>{t}</button>)}</div></Field>
            {(mine.data?.events || []).length > 0 && <Field label="Stream one of your events (optional)"><select value={f.eventId} onChange={(e) => setF({ ...f, eventId: e.target.value, title: f.title || (mine.data.events.find((x) => x.id === e.target.value)?.title || '') })}><option value="">— Not an event —</option>{mine.data.events.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field>}
            <Alert>{err}</Alert>
            <Btn className="btn-lg" loading={busy} disabled={f.title.trim().length < 3}><Icon name="video" size={18} /> Set up my live</Btn>
          </form>
          <Link to="/live/post" className="card lv-post-link"><span className="lv-round"><Icon name="upload" size={18} /></span><div className="grow"><b>Post a video or podcast</b><span className="small muted">Upload from your phone or paste a link</span></div><Icon name="chevron" size={18} /></Link>
        </>
      )}
      {s && (
        <div className="lv-studio">
          <div className={`lv-cam ${s.status === 'live' ? 'is-live' : ''}`}>
            {cam ? <video ref={video} autoPlay muted playsInline className={facing === 'user' ? 'mirror' : ''} /> : <div className="lv-cam-off"><Icon name="camera" size={34} /><button className="btn btn-primary btn-small" onClick={() => startCam()}>Turn on camera</button></div>}
            {s.status === 'live' ? <LiveBadge viewers={watch.viewers} /> : <span className="lv-ready">Preview — not live yet</span>}
            {cam && <button className="lv-flip" onClick={() => { const n = facing === 'user' ? 'environment' : 'user'; setFacing(n); startCam(n); }} aria-label="Switch camera"><Icon name="camera" size={18} /></button>}
            {s.status === 'live' && watch.comments.length > 0 && <div className="lv-cam-chat">{watch.comments.slice(-4).map((c) => <span key={c.id}><b>{c.name}</b> {c.body}</span>)}</div>}
          </div>
          <h2 className="lv-h">{s.title}</h2>
          {(test || s.provider === 'mock') && <div className="alert alert-info small">Test mode — viewers won't see your camera yet.</div>}
          <Alert>{err}</Alert>
          {s.status !== 'live' ? <Btn className="btn-lg lv-golive" loading={busy} onClick={goLive}><i className="lv-pulse" /> Go live</Btn>
            : <div className="row gap"><Link className="btn btn-ghost grow" to={`/live/s/${s.id}`}>Open viewer page</Link><Btn variant="danger-soft" loading={busy} onClick={end}>End live</Btn></div>}
          {s.status !== 'live' && <button className="link" onClick={end}>Cancel</button>}
          <details className="card"><summary><b>Stream from a computer (OBS)</b></summary>
            <dl className="kv small"><div><dt>Server</dt><dd className="mono">{s.rtmp_url || '—'}</dd></div><div><dt>Stream key</dt><dd className="mono">{s.stream_key || '—'}</dd></div></dl>
            <p className="small muted">Keep the key secret — anyone with it can stream as you.</p></details>
        </div>
      )}
      {(mine.data?.videos || []).length > 0 && (
        <section className="lv-row"><div className="lv-row-head"><h3>My videos</h3><span className="small muted">{num(mine.data.followers)} followers</span></div>
          <div className="lv-grid">{mine.data.videos.filter((v) => v.status === 'active').map((v) => <VideoCard key={v.id} v={{ ...v, host_name: 'You' }} wide />)}</div></section>
      )}
    </Page>
  );
}

export function LivePost() {
  const nav = useNavigate();
  const [f, setF] = useState({ title: '', description: '', kind: 'video', category: 'lifestyle', mediaUrl: '', coverUrl: '' });
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [name, setName] = useState('');
  const file = useRef(null); const cover = useRef(null);
  const pick = async (e, key) => {
    const x = e.target.files?.[0]; e.target.value = ''; if (!x) return;
    setBusy(key); setErr('');
    try { const r = await uploadMedia(x); setF((v) => ({ ...v, [key]: r.url })); if (key === 'mediaUrl') setName(x.name); }
    catch (er) { setErr(er.message); } finally { setBusy(''); }
  };
  const submit = async (e) => {
    e.preventDefault(); setBusy('post'); setErr('');
    try { const r = await api('/live/videos', { method: 'POST', body: { ...f, coverUrl: f.coverUrl || undefined } }); feedback(true); nav(`/live/v/${r.video.id}`); }
    catch (x) { setErr(x.message); setBusy(''); }
  };
  return (
    <Page title="Post a video" subtitle="Jamii Live" back="/live/studio">
      <form className="stack" onSubmit={submit}>
        <div className="seg">{[['video', 'Video'], ['podcast', 'Podcast / audio']].map(([k, t]) => <button type="button" key={k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}>{t}</button>)}</div>
        <button type="button" className={`lv-drop ${f.mediaUrl ? 'done' : ''}`} onClick={() => file.current?.click()}>
          <Icon name={f.mediaUrl ? 'check' : 'upload'} size={28} />
          <b>{busy === 'mediaUrl' ? 'Uploading…' : f.mediaUrl ? name || 'File ready' : `Choose a ${f.kind === 'podcast' ? 'recording' : 'video'} from your phone`}</b>
          <span className="small muted">Videos up to 500 MB, from your phone</span>
        </button>
        <input ref={file} type="file" accept={f.kind === 'podcast' ? 'audio/*,video/mp4' : 'video/*'} hidden onChange={(e) => pick(e, 'mediaUrl')} />
        <Field label="Title"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={3} maxLength={120} placeholder="What is it about?" /></Field>
        <Field label="Description (optional)"><textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={2000} /></Field>
        <Field label="Category"><div className="chips">{Object.entries(LIVE_CATS).map(([k, t]) => <button type="button" key={k} className={`chip ${f.category === k ? 'on' : ''}`} onClick={() => setF({ ...f, category: k })}>{t}</button>)}</div></Field>
        <button type="button" className="card lv-post-link" onClick={() => cover.current?.click()}>
          {f.coverUrl ? <Img src={f.coverUrl} alt="" className="lv-cover-thumb" /> : <span className="lv-round"><Icon name="image" size={18} /></span>}
          <div className="grow"><b>{busy === 'coverUrl' ? 'Uploading…' : f.coverUrl ? 'Cover photo added' : 'Add a cover photo'}</b><span className="small muted">Optional — makes your video stand out</span></div></button>
        <input ref={cover} type="file" accept="image/*" hidden onChange={(e) => pick(e, 'coverUrl')} />
        <Alert>{err}</Alert>
        <Btn className="btn-lg" loading={busy === 'post'} disabled={!f.mediaUrl || f.title.trim().length < 3}>Post</Btn>
        <p className="small muted center">Only post what you made or have the right to share.</p>
      </form>
    </Page>
  );
}

// ---------- v13.4: a person's page on Jamii Live ----------
export function LiveCreator() {
  const { id } = useParams();
  const d = useAsync(() => api(`/live/creators/${id}`), [id]);
  const [sort, setSort] = useState('new');
  const x = d.data;
  if (!x) return <Page title="Profile" back={-1}>{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  const u = x.creator;
  const vids = [...x.videos].sort((a, b) => (sort === 'popular' ? b.views - a.views : new Date(b.created_at) - new Date(a.created_at)));
  return (
    <Page title={u.name} subtitle="Jamii Live · creator" back={-1}>
      <section className="cr-head">
        <div className="cr-cover" />
        <div className="cr-id">
          <Face p={u} size={86} />
          <div className="grow"><h2>{u.name} {u.verified && <VerifiedTick size={16} />}</h2>{u.headline && <span className="small muted">{u.headline}</span>}{u.location && <span className="small muted"> · {u.location}</span>}</div>
        </div>
        <div className="cr-stats">
          <div><b>{num(x.stats.followers)}</b><span>followers</span></div>
          <div><b>{num(x.videos.length)}</b><span>videos</span></div>
          <div><b>{num(x.stats.views)}</b><span>views</span></div>
        </div>
      </section>
      {!x.mine ? <Engage kind="u" id={u.id} name={u.name} shareText={`${u.name} on Jamii Live`} comments={false} /> : <div className="row gap"><Link className="btn btn-primary grow" to="/live/studio"><Icon name="broadcast" size={18} /> Go live</Link><Link className="btn btn-ghost grow" to="/live/post"><Icon name="upload" size={18} /> Post video</Link></div>}
      {x.live && <StreamCard s={x.live} wide />}
      <Link to={`/profiles/${u.id}`} className="card lv-post-link"><span className="lv-round"><Icon name="briefcase" size={16} /></span><div className="grow"><b>CV & endorsements</b><span className="small muted">Jamii Profiles</span></div><Icon name="chevron" size={18} /></Link>
      {x.videos.length > 0 && (
        <section className="lv-row">
          <div className="lv-row-head"><h3><Icon name="video" size={18} />Videos</h3><div className="seg mini">{[['new', 'New'], ['popular', 'Popular']].map(([k, t]) => <button key={k} type="button" className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{t}</button>)}</div></div>
          <div className="vid-grid">{vids.map((v) => <VideoTile key={v.id} v={v} />)}</div>
        </section>
      )}
      <Comments kind="u" id={u.id} title="Wall" />
    </Page>
  );
}

/** A compact video tile for grids (3:4 poster like short-video apps) */
export function VideoTile({ v }) {
  return (
    <Link to={`/live/v/${v.id}`} className="vid-tile">
      <Img src={v.cover_url} alt={v.title} seed={v.id} />
      <span className="vid-tile-shade" />
      {v.duration_s ? <span className="lv-dur">{dur(v.duration_s)}</span> : null}
      <span className="vid-tile-views"><Icon name="play" size={11} />{num(v.views)}</span>
      <b>{v.title}</b>
    </Link>
  );
}

/** Videos screen: Trending · New · Following · Most viewed, with categories */
export function VideosBrowse({ initialSort = 'trending' }) {
  const [sort, setSort] = useState(initialSort);
  const [cat, setCat] = useState('');
  const [items, setItems] = useState(null);
  const [next, setNext] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setItems(null);
    api(`/live/videos?sort=${sort}${cat ? `&cat=${cat}` : ''}`).then((r) => { setItems(r.items); setNext(r.next); }).catch(() => setItems([]));
  }, [sort, cat]);
  const more = async () => { setBusy(true); try { const r = await api(`/live/videos?sort=${sort}${cat ? `&cat=${cat}` : ''}&offset=${next}`); setItems((x) => [...x, ...r.items]); setNext(r.next); } finally { setBusy(false); } };
  const first = items?.[0];
  return (
    <section className="vb">
      <div className="vb-sorts" role="tablist">{[['trending', 'Trending', 'fire'], ['new', 'New', 'sparkle'], ['following', 'Following', 'users'], ['top', 'Most viewed', 'eye']].map(([k, t, ic]) => (
        <button key={k} role="tab" aria-selected={sort === k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}><Icon name={ic} size={15} />{t}</button>))}</div>
      <div className="lv-cats">{['', ...Object.keys(LIVE_CATS)].map((k) => <button key={k || 'all'} className={cat === k ? 'on' : ''} onClick={() => setCat(k)}>{k ? LIVE_CATS[k] : 'All'}</button>)}</div>
      {!items && <div className="lv-skel"><div /><div /></div>}
      {items && !items.length && <div className="empty-card"><Icon name={sort === 'following' ? 'users' : 'video'} size={28} /><b>{sort === 'following' ? 'Follow creators and channels to see their videos here' : 'No videos yet'}</b></div>}
      {first && <VideoCard v={first} wide />}
      {items && items.length > 1 && <div className="vid-grid">{items.slice(1).map((v) => <VideoTile key={v.id} v={v} />)}</div>}
      {next != null && <button type="button" className="btn btn-ghost" disabled={busy} onClick={more}>{busy ? 'Loading…' : 'Show more'}</button>}
    </section>
  );
}

/** Everything I follow: channels, people, shops */
export function Following() {
  const d = useAsync(() => api('/engage/me/following'), []);
  const [tab, setTab] = useState('channels');
  const x = d.data;
  return (
    <Page title="Following" subtitle="Channels · people · shops" back={-1}>
      <div className="seg">{[['channels', 'Channels'], ['people', 'People'], ['shops', 'Shops']].map(([k, t]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}{x ? ` · ${x[k].length}` : ''}</button>)}</div>
      {d.error && <Alert>{d.error}</Alert>}
      {x && !x[tab].length && <div className="empty-card"><Icon name="users" size={28} /><b>You don’t follow any {tab} yet</b><Link className="link" to={tab === 'shops' ? '/market' : '/live'}>Find some →</Link></div>}
      <div className="sr-list">
        {x && tab === 'channels' && x.channels.map((c) => <Link key={c.id} to={`/live/c/${c.id}`} className="sr-row"><Mark c={c} size={44} round={c.kind !== 'tv'} /><span className="grow"><b>{c.name}</b><span className="small muted">{c.kind === 'tv' ? 'TV' : c.kind === 'radio' ? 'Radio' : 'Podcast'} · {c.country === 'INTL' ? 'International' : 'Kenya'}</span></span><Icon name="chevron" size={16} /></Link>)}
        {x && tab === 'people' && x.people.map((p) => <Link key={p.id} to={`/live/u/${p.id}`} className="sr-row"><Face p={p} size={44} /><span className="grow"><b>{p.name}{p.verified && <VerifiedTick size={12} />}</b><span className="small muted">Creator</span></span><Icon name="chevron" size={16} /></Link>)}
        {x && tab === 'shops' && x.shops.map((s) => <Link key={s.id} to={`/market/shop/${s.id}`} className="sr-row"><Img src={s.logo_url} alt="" seed={s.id} className="sr-thumb round" /><span className="grow"><b>{s.name}</b><span className="small muted">{s.category}{s.area ? ' · ' + s.area : ''}</span></span><Icon name="chevron" size={16} /></Link>)}
      </div>
    </Page>
  );
}

/**
 * The screen at the top of a live page, for TV, radio and people who are live.
 * The TV picture comes from FloatTv.jsx and the radio from Player.jsx, so both go on when you leave the page.
 */

// ---------------- what this phone remembers: the last station and the ones before it ----------------
const KEY = 'tt_live';
export const remembered = () => { try { return { recent: [], ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { recent: [] }; } };
export const remember = (id) => { try { localStorage.setItem(KEY, JSON.stringify({ recent: [id, ...remembered().recent.filter((x) => x !== id)].slice(0, 12) })); } catch { /* private mode */ } };

/** Tells the server what was opened (so the lists fit you better). */
export const opened = (c) => { api(`/live/channels/${c.id}/play`, { method: 'POST' }).catch(() => { }); };
export const openOut = (c) => { opened(c); window.open(c.listen_url || c.website, '_blank', 'noopener'); };
/** Plays inside Jamii: TV with an open YouTube live, or radio with its own sound link. */
export const playsHere = (c) => hasTv(c) || !!c?.stream_url;

// ---------------- radio: the place on the FM dial ----------------
const FM = { C105: 105.2, KISS: 100.3, H96: 96.0, R47: 103.0, BBC: 93.9 };
export const fmOf = (c) => { const m = /(\d{2,3}\.\d)\b/.exec(c?.name || ''); return m ? Number(m[1]) : FM[c?.short_name] || null; };
export const plain = (c) => String(c?.name || '').replace(/\s+\d{2,3}\.\d$/, '');

export function Star({ c, className = 'stg-key' }) {
  const [on, toggle] = useFollow('ch', c.id, c.followed);
  return <button type="button" className={`${className} ${on ? 'starred' : ''}`} onClick={toggle} aria-pressed={on} aria-label={on ? `Remove ${c.name} from my stations` : `Add ${c.name} to my stations`}><Icon name="star" size={19} /></button>;
}

const hm = (t) => new Date(t).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false });
export function SleepSheet({ onClose }) {
  const { sleepAt } = usePlayer();
  return (
    <Sheet title="Sleep timer" onClose={onClose}>
      <p className="small muted">The radio stops by itself, so your bundles are safe when you fall asleep.</p>
      <div className="stg-sleep">{[15, 30, 45, 60, 90].map((m) => <button key={m} type="button" onClick={() => { setSleep(m); onClose(); }}><b>{m}</b> minutes</button>)}{sleepAt > 0 && <button type="button" className="off" onClick={() => { setSleep(0); onClose(); }}>Turn off (stops at {hm(sleepAt)})</button>}</div>
    </Sheet>
  );
}

function RadioScreen({ c }) {
  const p = usePlayer(), mine = p.channel?.id === c.id, on = mine && p.playing, fm = fmOf(c);
  return (
    <div className={`stg-radio ${on ? 'on' : ''}`}>
      <div className="stg-fm">{fm ? <><b>{fm.toFixed(1)}</b><span>FM</span></> : <b>{c.short_name}</b>}</div>
      <div className="stg-wave" aria-hidden>{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</div>
      {c.stream_url
        ? <button type="button" className="stg-play" onClick={() => { if (!mine) opened(c); playChannel(c); }} aria-label={on ? `Pause ${c.name}` : `Play ${c.name}`}>{mine && p.loading ? <span className="spinner" /> : <Icon name={on ? 'pause' : 'play'} size={30} />}</button>
        : <button type="button" className="btn btn-small stg-site" onClick={() => openOut(c)}><Icon name="external" size={15} /> Listen on its website</button>}
      <p role="status">{mine && p.error ? p.error : mine && p.loading ? 'Connecting…' : on ? 'Playing. You can leave this page or lock the phone.' : c.stream_url ? 'Tap play to listen here' : 'This station has not given its sound link yet'}</p>
    </div>
  );
}

/** Opens a station: the sound starts with your tap, then its page opens. */
export function openStation(c, nav, replace) {
  if (c.stream_url && c.kind === 'radio') { if (playerNow().channel?.id !== c.id) playChannel(c); else if (!playerNow().playing) playChannel(c); } else if (hasTv(c)) playTv(tvItem(c), true);
  nav(`/live/c/${c.id}`, { replace });
}

/**
 * The screen of a live page. It stays at the top; when you scroll it becomes a small strip and the Pay button becomes Switch.
 * c: a TV or radio station; item: what the TV shows (a station or a person who is live); sub: the line under the name.
 */
export function LiveStage({ c, item, name, sub, mark, onMove, off, over }) {
  const radio = c?.kind === 'radio', p = usePlayer(), t = useTv(), [past, setPast] = useState(false), [open, setOpen] = useState(false), small = past || (open && innerWidth < 1000 && innerHeight > 560), pic = useRef(null), hold = useRef(null), x0 = useRef(null), nav = useNavigate();
  const on = !!item && t?.item.id === item.id, live = radio && p.channel?.id === c.id && p.playing, up = () => window.scrollTo({ top: 0, behavior: 'smooth' });
  useSlot(pic, on, small, up);
  // Open by a link: the picture starts without sound. Opened by a tap: it already plays with sound.
  useEffect(() => { if (item && tvNow()?.item.id !== item.id) { if (playerNow().playing) return; playTv(item); } }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPast(false); const f = () => { const wide = innerWidth >= 1000; setPast((was) => !wide && innerHeight > 560 && (was ? scrollY > 24 : scrollY > 110)); }; f(); addEventListener('scroll', f, { passive: true }); addEventListener('resize', f); return () => { removeEventListener('scroll', f); removeEventListener('resize', f); }; }, [c?.id, item?.id]);
  useEffect(() => { switcher.set(small ? { open: () => setOpen(true) } : null); }, [small]); useEffect(() => () => switcher.set(null), []);
  // The page keeps the place of the big screen, so nothing jumps when the screen gets small.
  useLayoutEffect(() => { if (!small && hold.current) { const f = () => { hold.current.style.height = ''; hold.current.style.height = `${hold.current.firstElementChild.offsetHeight}px`; }; f(); addEventListener('resize', f); return () => removeEventListener('resize', f); } return undefined; }, [small, c?.id, item?.id, on]);
  const swipe = onMove ? { onTouchStart: (e) => { x0.current = e.touches[0].clientX; }, onTouchEnd: (e) => { const d = e.changedTouches[0].clientX - (x0.current ?? e.changedTouches[0].clientX); x0.current = null; if (Math.abs(d) > 55) onMove(d < 0 ? 1 : -1); } } : {};
  const sound = radio && c.stream_url ? () => { if (!live) opened(c); playChannel(c); } : item && !item.demo && (on ? (t.sound ? closeTv : soundOn) : () => playTv(item, true)), playing = live || (on && t.sound && t.go);
  return (
    <div className="stg-hold" ref={hold}>
      <section className={`stg ${radio ? 'is-radio' : 'is-tv'} ${small ? 'is-small' : ''} ${radio && p.channel?.id === c.id ? 'is-mine' : ''}`} style={{ '--b': c?.brand_color || item?.color || '#F26A12' }} aria-label={`Now on: ${name}`}>
        <div className="stg-screen" ref={pic} onClick={small && !on ? up : undefined}>
          <span className="stg-name" aria-hidden>{!radio && (c?.short_name || '')}</span>
          {radio ? small ? <span className="stg-mini-fm">{fmOf(c)?.toFixed(1) || c.short_name}</span> : <RadioScreen key={c.id} c={c} /> : !item ? !small && off : !on && <button type="button" className="stg-go" onClick={() => playTv(item, true)}><span><Icon name="play" size={small ? 18 : 26} /></span>{!small && <>Watch live</>}</button>}
          {!small && over}
        </div>
        <div className="stg-bar" {...swipe}>
          {onMove && !small && <button type="button" className="stg-key back" onClick={() => onMove(-1)} aria-label="Station before"><Icon name="chevron" size={22} /></button>}
          <div className="stg-id" onClick={small ? up : undefined}>{!small && mark}<span><b>{name}</b><small><i />{sub}</small></span></div>
          {small && sound && <button type="button" className="stg-key" onClick={sound} aria-label={playing ? 'Stop' : 'Play with sound'}><Icon name={playing ? (radio ? 'pause' : 'close') : radio ? 'play' : 'volume'} size={21} /></button>}
          {!small && <button type="button" className="stg-switch" onClick={() => setOpen(true)}><Icon name="tv" size={17} />Switch</button>}
          {onMove && <button type="button" className="stg-key" onClick={() => onMove(1)} aria-label="Next station"><Icon name="chevron" size={22} /></button>}
        </div>
      </section>
      {open && <LiveSwitch cur={c?.id || item?.id} onClose={() => setOpen(false)} onPick={(x) => { setOpen(false); openStation(x, nav, true); }} />}
    </div>
  );
}

/** All TV and radio as screens. As a page (/live/all, "View more") and as a sheet that slides over what you watch (the Switch button). */

/** A station as a small screen: TV as a TV, radio with its place on the dial. */
export function StationScreen({ c, cur, onPick }) {
  const p = usePlayer(), t = useTv(), radio = c.kind === 'radio', fm = radio && fmOf(c), on = cur === c.id || (radio ? p.channel?.id === c.id && p.playing : t?.item.id === c.id);
  return (
    <button type="button" className={`lscr ${radio ? 'is-fm' : 'is-tele'} ${on ? 'on' : ''}`} style={{ '--b': c.brand_color || '#F26A12' }} onClick={() => onPick(c)} aria-label={`${c.name}${c.now ? `, now ${c.now.title}` : ''}`}>
      {c.cover_url && <Img src={c.cover_url} alt="" seed={c.id} />}
      {playsHere(c) && <span className="lscr-live">{on ? <span className="sl-bars"><i /><i /><i /></span> : <i />}{!radio && !on && !c.stream_url && playsHere(c) ? (wasOff(c.id) ? 'Off air' : 'YouTube') : 'Live'}</span>}
      {!playsHere(c) && <span className="lscr-out">{c.members_only ? 'On YouTube' : 'Website'}</span>}
      <span className="lscr-big">{radio ? <>{fm ? fm.toFixed(1) : c.short_name}{fm ? <small>FM</small> : null}</> : c.short_name || c.name}</span>
      <span className="lscr-t"><b>{plain(c)}</b><small>{c.now ? `${c.now.title}, until ${c.now.to}` : c.about}</small></span>
    </button>
  );
}

const when = (t) => new Date(t).toLocaleString('en-KE', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
/** Wide cards to slide: people and events that are live, what starts soon, and podcasts. */
export function TopLive({ h, onGo }) {
  return <div className="sl-rail tops">
    {h.live.slice(0, 8).map((s) => <Link key={s.id} to={`/live/s/${s.id}`} className="top" onClick={onGo}><Img src={s.cover_url} alt="" seed={s.id} /><span className="sl-onair"><i />Live</span>{s.viewers > 0 && <span className="sl-eyes"><Icon name="eye" size={14} />{num(s.viewers)}</span>}<span className="top-t"><b>{s.title}</b><small>{s.event_title || nice(s.channel_name || s.host_name)}</small></span></Link>)}
    {h.upcoming.slice(0, 5).map((e) => <Link key={e.id} to={`/events/${e.id}`} className="top" onClick={onGo}><Img src={e.cover_url} alt="" seed={e.id} /><span className="top-k">{when(e.starts_at)}</span><span className="top-t"><b>{e.title}</b><small>{e.venue || 'Live event'}</small></span></Link>)}
    {h.podcasts.slice(0, 6).map((c) => <Link key={c.id} to={`/live/c/${c.id}`} className="top pod" style={{ '--b': c.brand_color || '#7C3AED' }} onClick={onGo}><Icon name="headphones" size={26} /><span className="top-k">Podcast</span><span className="top-t"><b>{c.name}</b><small>{c.about}</small></span></Link>)}
  </div>;
}

const KINDS = [['all', 'All'], ['mine', 'My stations'], ['tv', 'Kenyan TV'], ['radio', 'Radio'], ['world', 'World'], ['people', 'People live']];
export function Board({ h, cur, onPick, onGo, start = 'all' }) {
  const [kind, setKind] = useState(start), [q, setQ] = useState('');
  const ke = (c) => c.country === 'KE', first = (l) => [...l].sort((a, b) => playsHere(b) - playsHere(a)), tv = useMemo(() => tvOrder(h.tv.filter((c) => ke(c) && c.short_name !== 'DEMO')), [h]), radio = useMemo(() => first(h.radio.filter(ke)), [h]), world = useMemo(() => [...tvOrder(h.tv.filter((c) => !ke(c))), ...first(h.radio.filter((c) => !ke(c)))], [h]);
  const t = q.trim().toLowerCase(), hit = (c) => `${c.name} ${c.short_name} ${c.about} ${c.category} ${c.now?.title || ''} ${c.now?.host || ''}`.toLowerCase().includes(t), grid = (l) => <div className="lscrs">{l.map((c) => <StationScreen key={c.id} c={c} cur={cur} onPick={onPick} />)}</div>;
  const mine = h.following.filter((c) => c.kind !== 'podcast'), part = (title, l) => l.length > 0 && <section className="sl-sec" key={title}><div className="sl-h"><h3>{title}</h3></div>{grid(l)}</section>, found = t.length > 1 ? [...tv, ...radio, ...world].filter(hit) : null;
  return <>
    <TopLive h={h} onGo={onGo} />
    <div className="pin-top"><label className="brd-q"><Icon name="search" size={19} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a station or a programme" aria-label="Find a station or a programme" /></label></div>
    {!found && <div className="brd-k" role="tablist">{KINDS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}</div>}
    {found ? found.length ? grid(found) : <p className="sl-none">No station matches “{q}”.</p> : <>
      {kind === 'all' && <>{part('My stations', mine)}{part('Kenyan TV', tv)}{part('Kenyan radio', radio)}{part('World', world)}</>}
      {kind === 'mine' && (mine.length ? grid(mine) : <p className="sl-none">Follow a station and it stays here.</p>)}
      {kind === 'tv' && <>{part('Kenyan TV', tv)}{part('World TV', world.filter((c) => c.kind === 'tv'))}</>}{kind === 'radio' && grid(radio)}{kind === 'world' && grid(world)}
      {kind === 'people' && (h.live.length ? <div className="sl-people">{h.live.map((s) => <PersonLive key={s.id} s={s} onGo={onGo} />)}</div> : <p className="sl-none">Nobody is live now. <Link to="/live/studio">You can be the first</Link></p>)}
    </>}
  </>;
}

/** A person who is live: tall like a phone, name and viewers on the picture. */
export function PersonLive({ s, onGo }) {
  return (
    <Link to={`/live/s/${s.id}`} className="sl-person" onClick={onGo}>
      <Img src={s.cover_url} alt="" seed={s.id} />
      <span className="sl-onair"><i />Live</span>{s.viewers > 0 && <span className="sl-eyes"><Icon name="eye" size={14} />{num(s.viewers)}</span>}
      <span className="sl-person-t"><b>{s.title}</b><span><Face p={{ id: s.user_id, name: s.channel_name || s.host_name, photo: s.channel_logo }} size={26} />{nice(s.channel_name || s.host_name)}</span></span>
    </Link>
  );
}

/** The sheet under the small screen: you go on watching while you look for something else. */
export function LiveSwitch({ cur, onPick, onClose }) {
  const { h } = useLive();
  useEffect(() => { loadLive().catch(() => { }); const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); document.documentElement.classList.add('switching'); return () => { removeEventListener('keydown', k); document.documentElement.classList.remove('switching'); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div className="lsw" role="dialog" aria-modal="true" aria-label="Switch station">
      <header><h2>Switch</h2><Link to="/live/swipe" className="lsw-up" onClick={onClose}><Icon name="chevron" size={17} />Swipe mode</Link><button type="button" onClick={onClose} aria-label="Close"><Icon name="close" size={21} /></button></header>
      <div className="lsw-in sl">{h ? <Board h={h} cur={cur} onPick={onPick} onGo={onClose} /> : <div className="stg-skel"><div /><div /><div /></div>}</div>
    </div>, document.body);
}

/** The pieces under the screen of a live page: buttons, what is on, adverts that call the seller, chat, programmes and presenters. */

// ---------------- like, follow, chat, share ----------------
/** like: { on, n, path }; follow: { kind, id, on, n }; more: extra buttons */
export function Actions({ like, follow, share, onChat, more, report }) {
  const { user } = useAuth(), [on, setOn] = useState(like.on), [n, setN] = useState(like.n || 0), [fol, toggle] = useFollow(follow.kind, follow.id, follow.on), [open, setOpen] = useState(false), [pop, setPop] = useState(0);
  useEffect(() => { setOn(like.on); setN(like.n || 0); }, [like.path, like.on, like.n]);
  const tap = async () => { if (!user) { askSignIn(); return; } setOn(!on); setN(n + (on ? -1 : 1)); if (!on) setPop(pop + 1); try { const r = await api(like.path, { method: 'POST' }); setOn(r.liked); setN(r.likes); } catch { setOn(on); setN(n); } };
  const fans = Math.max(0, (follow.n || 0) + (fol === !!follow.on ? 0 : fol ? 1 : -1));
  return (
    <div className="la">
      {!follow.mine && <button type="button" className={`la-f ${fol ? 'on' : ''}`} onClick={() => { toggle(); if (user) setTimeout(() => loadLive(true).catch(() => { }), 900); }} aria-pressed={fol}><Icon name={fol ? 'check' : 'plus'} size={18} />{fol ? 'Following' : 'Follow'}{fans > 0 && <i>{num(fans)}</i>}</button>}
      <button type="button" className={`la-l ${on ? 'on' : ''}`} onClick={tap} aria-pressed={on} aria-label="Like"><Icon key={pop} name="heart" size={20} />{n > 0 ? num(n) : 'Like'}</button>
      {onChat && <button type="button" onClick={onChat}><Icon name="comment" size={19} />Chat</button>}
      <button type="button" onClick={() => setOpen(true)}><Icon name="share" size={19} />Share</button>
      {more}
      {report && !follow.mine && <ReportButton {...report} className="" size={19} />}
      {open && <ShareSheet title={share.title} text={share.text} url={`${location.origin}${share.path}`} onClose={() => setOpen(false)} />}
    </div>
  );
}

// ---------------- adverts ----------------
const told = new Set();
const buy = (a) => (a.action === 'call' ? { href: `tel:+${a.phone}`, icon: 'phone', label: 'Call to buy' } : a.action === 'whatsapp' ? { href: `https://wa.me/${a.phone}?text=${encodeURIComponent(`Hello, I saw "${a.title}" on ${a.station} (Jamii). Is it available?`)}`, icon: 'chat', label: 'WhatsApp the seller', out: true } : a.action === 'shop' ? { to: a.to, icon: 'bag', label: 'Open the shop' } : { href: a.link, icon: 'external', label: 'Open the website', out: true });
/** An advert of the station. One tap connects you to the seller. */
export function Ad({ a, wide }) {
  const box = useRef(null), b = buy(a), line = a.action === 'call' || a.action === 'whatsapp', Tag = b.to ? Link : 'a';
  useEffect(() => { if (told.has(a.id) || !box.current) return undefined; const io = new IntersectionObserver(([e]) => { if (e.isIntersecting && !told.has(a.id)) { told.add(a.id); api(`/live/ads/${a.id}/seen`, { method: 'POST' }).catch(() => { }); } }, { threshold: 0.6 }); io.observe(box.current); return () => io.disconnect(); }, [a.id]);
  return (
    <article className={`lad ${wide ? 'wide' : ''}`} ref={box}>
      <div className="lad-in">{a.image && <img src={a.image} alt="" loading="lazy" onError={(e) => { e.currentTarget.hidden = true; }} />}<div><small>Advert on {a.station}</small><b>{a.title}</b>{a.price && <em>{a.price}</em>}{a.text && <p>{a.text}</p>}</div></div>
      <Tag {...(b.to ? { to: b.to } : { href: b.href, ...(b.out ? { target: '_blank', rel: 'noopener noreferrer' } : {}) })} className={`lad-go ${line && !a.open_now ? 'shut' : ''}`} onClick={() => api(`/live/ads/${a.id}/tap`, { method: 'POST' }).catch(() => { })}>
        <Icon name={b.icon} size={20} /><span>{b.label}{line && a.opens && <small>{a.open_now ? `Lines are open until ${a.closes}` : `Lines open at ${a.opens}`}</small>}</span>{line && a.open_now && <i className="lad-dot" aria-hidden />}
      </Tag>
    </article>
  );
}
export function Ads({ list, foot }) {
  if (!list.length && !foot) return null;
  return <section className="sl-sec"><div className="sl-h"><h3>{list.length ? 'Offers on air' : 'Sell on this station'}</h3>{foot}</div>{list.length > 0 && <div className="sl-rail lads">{list.map((a) => <Ad key={a.id} a={a} />)}</div>}</section>;
}
/** The form for an advert: a seller asks, or the station adds it. */
export function AdSheet({ c, mine, onClose, onDone }) {
  const [f, setF] = useState({ action: 'call' }), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [sent, setSent] = useState(false), [shops, setShops] = useState([]), put = (k) => (e) => setF({ ...f, [k]: e.target.value });
  useEffect(() => { api('/profiles/me').then((x) => setShops((x.shops || []).filter((s) => s.status === 'verified'))).catch(() => { }); }, []);
  const photo = async (e) => { const x = e.target.files?.[0]; if (!x) return; setBusy('photo'); setErr(''); try { const r = await uploadMedia(x); setF((y) => ({ ...y, imageUrl: r.url })); } catch (z) { setErr(z.message); } finally { setBusy(''); } };
  const send = async (e) => { e.preventDefault(); setBusy('send'); setErr(''); try { await api(`/live/stations/${c.id}/ads`, { method: 'POST', body: f }); if (mine) { onDone?.(); onClose(); } else setSent(true); } catch (x) { setErr(x.message); } finally { setBusy(''); } };
  return (
    <Sheet title={mine ? 'New advert' : `Advertise on ${c.name}`} onClose={onClose}>
      {sent ? <div className="stack"><p><b>Your advert was sent.</b> {c.name} looks at it first. You get a message when it is on. Agree the price with the station.</p><Btn onClick={onClose}>Done</Btn></div> : (
        <form className="stack" onSubmit={send}>
          {!mine && <RateCard id={c.id} />}
          <Field label="What do you sell?"><input value={f.title || ''} onChange={put('title')} required minLength={3} maxLength={80} placeholder="Fresh roses to your door" /></Field>
          <Field label="Price (you can leave it empty)"><input value={f.price || ''} onChange={put('price')} maxLength={30} placeholder="KSh 1,200" /></Field>
          <Field label="A few words"><textarea rows={2} value={f.text || ''} onChange={put('text')} maxLength={240} /></Field>
          <label className="btn btn-ghost ad-photo">{f.imageUrl ? <img src={f.imageUrl} alt="" /> : <Icon name="image" size={18} />}{busy === 'photo' ? 'Uploading…' : f.imageUrl ? 'Change the photo' : 'Add a photo'}<input type="file" accept="image/*" hidden onChange={photo} /></label>
          <Field label="When somebody taps"><select value={f.action} onChange={put('action')}><option value="call">Call me</option><option value="whatsapp">WhatsApp me</option>{shops.length > 0 && <option value="shop">Open my shop</option>}<option value="link">Open a website</option></select></Field>
          {(f.action === 'call' || f.action === 'whatsapp') && <><Field label="Phone number"><input value={f.phone || ''} onChange={put('phone')} inputMode="tel" required placeholder="0712 345 678" /></Field><div className="ad-two"><Field label="Lines open"><input type="time" value={f.opens || ''} onChange={put('opens')} /></Field><Field label="Lines close"><input type="time" value={f.closes || ''} onChange={put('closes')} /></Field></div></>}
          {f.action === 'shop' && <Field label="Shop"><select value={f.shopId || ''} onChange={put('shopId')} required><option value="">Choose</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>}
          {f.action === 'link' && <Field label="Website"><input value={f.link || ''} onChange={put('link')} inputMode="url" required placeholder="https://" /></Field>}
          <Field label="Last day (you can leave it empty)"><input type="date" value={f.endsOn || ''} onChange={put('endsOn')} /></Field>
          <Alert>{err}</Alert><Btn className="btn-lg" loading={busy === 'send'} disabled={busy === 'photo'}>{mine ? 'Put it on air' : 'Send to the station'}</Btn>
        </form>)}
    </Sheet>
  );
}

// ---------------- chat of a station ----------------
export const QUICK = ['🔥', '👏', '😂', '🙏', 'Hello 👋', 'Watching from Nairobi'];
export function StationChat({ c, first, count, boxRef }) {
  const { user } = useAuth(), [items, setItems] = useState(first), [all, setAll] = useState(false), [text, setText] = useState(''), [err, setErr] = useState(''), last = useRef(null), list = useRef(null);
  useEffect(() => { setItems(first); last.current = first.at(-1)?.created_at || null; }, [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (l) => { if (!l.length) return; last.current = l.at(-1).created_at; setItems((x) => [...x, ...l.filter((y) => !x.some((z) => z.id === y.id))].slice(-200)); };
  useEffect(() => { const ask = () => { if (!document.hidden) api(`/live/stations/${c.id}/chat${last.current ? `?after=${encodeURIComponent(last.current)}` : ''}`).then((r) => add(r.items)).catch(() => { }); }; const t = setInterval(ask, 5000); return () => clearInterval(t); }, [c.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; }, [items.length, all]);
  const send = async (body) => { if (!user) { askSignIn(); return; } setErr(''); try { const r = await api(`/engage/ch/${c.id}/comments`, { method: 'POST', body: { body } }); add([r.comment]); setText(''); } catch (x) { setErr(x.message); } };
  const show = all ? items : items.slice(-4);
  return (
    <section className="lch" ref={boxRef}>
      <div className="sl-h"><h3>Live chat</h3>{items.length > 4 && <button type="button" className="sl-all" onClick={() => setAll(!all)}>{all ? 'Show less' : `See all ${Math.max(count, items.length)}`}</button>}</div>
      <div className={`lch-l ${all ? 'all' : ''}`} ref={list} aria-live="polite">{!items.length && <p className="sl-none">Nobody has written yet. Say hello to the others.</p>}{show.map((m) => <div key={m.id}><Face p={{ id: m.user_id, name: m.name, photo: m.photo }} size={30} /><p><b>{nice(m.name)}</b> {m.body}</p></div>)}</div>
      <div className="lv-quick">{QUICK.map((q) => <button key={q} type="button" onClick={() => send(q)}>{q}</button>)}</div>
      {err && <span className="small bad-text" role="alert">{err}</span>}
      <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) send(text.trim()); }}><input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder={`Write to ${c.short_name || c.name}`} aria-label="Message" /><button className="btn btn-primary" disabled={!text.trim()} aria-label="Send"><Icon name="send" size={18} /></button></form>
    </section>
  );
}

// ---------------- programmes and presenters ----------------
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const clock = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' });
/** What is on now and what comes after it. */
export function OnNow({ programs, today }) {
  const now = programs.find((p) => p.on_now), t = clock(), next = programs.filter((p) => p.days.includes(today) && p.from > t).sort((a, b) => a.from.localeCompare(b.from))[0];
  if (!now && !next) return null;
  const m = (x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)), len = now ? (m(now.to) - m(now.from) + 1440) % 1440 : 1, done = now ? ((m(t) - m(now.from) + 1440) % 1440) / len : 0;
  return <section className="onn">{now && <div><small>On now</small><b>{now.title}</b><span>{now.host ? `${now.host}, ` : ''}until {now.to}</span><i><i style={{ width: `${Math.min(100, done * 100)}%` }} /></i></div>}{next && <div><small>Next at {next.from}</small><b>{next.title}</b>{next.host && <span>{next.host}</span>}</div>}</section>;
}
export function Programs({ programs, today, onRemove }) {
  const [day, setDay] = useState(today), l = programs.filter((p) => p.days.includes(day)), t = clock();
  return (
    <div className="prg">
      <div className="brd-k">{[0, 1, 2, 3, 4, 5, 6].map((k) => (today + k) % 7).map((d, k) => <button key={d} type="button" className={day === d ? 'on' : ''} onClick={() => setDay(d)}>{k === 0 ? 'Today' : k === 1 ? 'Tomorrow' : DAYS[d]}</button>)}</div>
      {!l.length && <p className="sl-none">Nothing is listed for this day.</p>}
      <ol>{l.map((p) => { const over = day === today && !p.on_now && p.to > p.from && p.to <= t; return <li key={p.id} className={p.on_now && day === today ? 'on' : over ? 'over' : ''}><time>{p.from}</time><div><b>{p.title}</b>{(p.host || p.about) && <span>{[p.host, p.about].filter(Boolean).join('. ')}</span>}</div>{p.on_now && day === today && <em>On now</em>}{onRemove && <button type="button" onClick={() => onRemove(p)} aria-label={`Remove ${p.title}`}><Icon name="close" size={17} /></button>}</li>; })}</ol>
    </div>
  );
}
export const Presenters = ({ list, onRemove }) => <div className="sl-rail prs">{list.map((p) => <div key={p.id}><Face p={{ id: p.id, name: p.name, photo: p.photo }} size={104} /><b>{p.name}</b>{p.role && <small>{p.role}</small>}{onRemove && <button type="button" className="sl-all" onClick={() => onRemove(p)}>Remove</button>}</div>)}</div>;

// ---------------- the page never ends ----------------
/** Videos first, then everything that is trending, loaded while you scroll. */
export function Endless({ title }) {
  const [s, setS] = useState(() => ({ items: [], page: 0, tab: 'videos', seed: Math.floor(Math.random() * 9e5) })), [busy, setBusy] = useState(false), [end, setEnd] = useState(false), foot = useRef(null);
  const more = async () => {
    setBusy(true);
    try {
      const r = await api(`/feed/home?tab=${s.tab}&page=${s.page}&s=${s.seed}`), have = new Set(s.items.map((x) => x.key)), l = r.items.filter((x) => !have.has(x.key) && x.type !== 'tv'), last = r.end || !r.items.length;
      if (last && s.tab === 'trending') setEnd(true);
      setS({ ...s, items: [...s.items, ...l], ...(last ? { tab: 'trending', page: 0 } : { page: s.page + 1 }) });
    } catch { setEnd(true); } finally { setBusy(false); }
  };
  useEffect(() => { if (busy || end || !foot.current) return undefined; const io = new IntersectionObserver(([e]) => e.isIntersecting && more(), { rootMargin: '900px' }); io.observe(foot.current); return () => io.disconnect(); }, [busy, end, s.page, s.tab]); // eslint-disable-line react-hooks/exhaustive-deps
  return <section className="sl-sec">{s.items.length > 0 && <div className="sl-h"><h3>{title}</h3></div>}<div className="fd sl-feed"><div className="fd-main">{s.items.map((u) => <div key={u.key} className="sc-wrap"><Unit u={u} /></div>)}</div></div>{busy && <div className="sc sc-wait" aria-hidden="true"><i /><i /><i /></div>}<div ref={foot} /></section>;
}

/** A real FM dial: slide it and the needle stops on the stations, where they are on an ordinary radio. */

const LOW = 88, HIGH = 108, MHZ = 92; // 92 px for each MHz
const at = (f) => (f - LOW) * MHZ;

export function RadioDial({ list, onPlay }) {
  const p = usePlayer(), box = useRef(null), wait = useRef(0);
  const st = useMemo(() => list.map((c) => ({ c, f: fmOf(c) })).filter((x) => x.f).sort((a, b) => a.f - b.f), [list]);
  const [i, setI] = useState(() => { const k = st.findIndex((x) => x.c.id === p.channel?.id); return k >= 0 ? k : Math.max(0, st.findIndex((x) => x.c.id === (list.find((c) => c.stream_url) || list[0])?.id)); });
  const go = (k, smooth = true) => { const n = (k + st.length) % st.length; setI(n); box.current?.scrollTo({ left: at(st[n].f), behavior: smooth ? 'smooth' : 'instant' }); };
  useEffect(() => { if (st.length) box.current?.scrollTo({ left: at(st[i].f), behavior: 'instant' }); }, [st]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const k = st.findIndex((x) => x.c.id === p.channel?.id); if (k >= 0 && k !== i) go(k); }, [p.channel?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(wait.current), []);
  if (!st.length) return null;
  const near = () => { const f = LOW + box.current.scrollLeft / MHZ; let k = 0; st.forEach((x, n) => { if (Math.abs(x.f - f) < Math.abs(st[k].f - f)) k = n; }); return k; };
  // After the finger stops, the needle goes to the closest station.
  const onScroll = () => { clearTimeout(wait.current); wait.current = setTimeout(() => { if (!box.current) return; const k = near(); setI(k); if (Math.abs(box.current.scrollLeft - at(st[k].f)) > 2) box.current.scrollTo({ left: at(st[k].f), behavior: 'smooth' }); }, 140); };
  const { c, f } = st[i], on = p.channel?.id === c.id && p.playing;
  const play = () => { if (!c.stream_url) { openOut(c); return; } if (p.channel?.id !== c.id) opened(c); playChannel(c); onPlay?.(c); };
  return (
    <section className="dial" style={{ '--b': c.brand_color || '#F26A12' }} aria-label="Radio dial">
      <Link to={`/live/c/${c.id}`} className="dial-now"><Mark c={c} size={58} round /><div><b>{plain(c)}</b><small>{c.about}</small></div><span className="dial-f">{f.toFixed(1)}</span></Link>
      <div className="dial-win">
        <div className="dial-band" ref={box} onScroll={onScroll} tabIndex={0} role="slider" aria-label="FM" aria-valuemin={LOW} aria-valuemax={HIGH} aria-valuenow={f} aria-valuetext={`${f} FM, ${plain(c)}`}
          onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); go(i + d); } }}>
          <div className="dial-in" style={{ width: (HIGH - LOW) * MHZ, '--mhz': `${MHZ}px` }}>
            {Array.from({ length: HIGH - LOW + 1 }, (_, n) => <span key={n} className="dial-n" style={{ left: n * MHZ }}>{LOW + n}</span>)}
            {st.map((x, n) => <button key={x.c.id} type="button" tabIndex={-1} className={`dial-s ${n === i ? 'on' : ''} ${x.c.stream_url ? '' : 'out'}`} style={{ left: at(x.f), '--s': x.c.brand_color || '#F26A12' }} onClick={() => go(n)} aria-label={x.c.name} />)}
          </div>
        </div>
        <i className="dial-needle" aria-hidden />
      </div>
      <div className="dial-keys">
        <button type="button" className="stg-key back" onClick={() => go(i - 1)} aria-label="Station before"><Icon name="chevron" size={22} /></button>
        <button type="button" className="dial-play" onClick={play}>{<Icon name={!c.stream_url ? 'external' : on ? 'pause' : 'play'} size={20} />}{!c.stream_url ? 'Open its website' : on ? 'Pause' : 'Listen'}</button>
        <button type="button" className="stg-key" onClick={() => go(i + 1)} aria-label="Station after"><Icon name="chevron" size={22} /></button>
      </div>
    </section>
  );
}

/**
 * Jamii Live, the first page. In this order: my stations, TV that is live now (four screens at a time, slide for the next four) with View more,
 * live events and people, radio, offers on air, podcasts, clips, and then videos without end. In the morning the radio comes before the people.
 */

const hourNow = () => Number(new Date().toLocaleString('en-GB', { timeZone: 'Africa/Nairobi', hour: '2-digit', hour12: false }));
const Head = ({ title, note, more }) => <div className="sl-h"><div><h3>{title}</h3>{note && <p>{note}</p>}</div>{more}</div>;
const More = ({ to, children }) => <Link to={to} className="sl-more">{children}<Icon name="chevron" size={18} /></Link>;

/** Four screens at a time; slide for the next four. */
function Fours({ list, onPick }) {
  const box = useRef(null), [i, setI] = useState(0), pages = []; for (let k = 0; k < list.length; k += 4) pages.push(list.slice(k, k + 4));
  return <>
    <div className="four" ref={box} onScroll={() => { const b = box.current; setI(Math.round(b.scrollLeft / b.clientWidth)); }}>{pages.map((l, k) => <div key={k} className="four-p">{l.map((c) => <StationScreen key={c.id} c={c} onPick={onPick} />)}</div>)}</div>
    {pages.length > 1 && <div className="four-d">{pages.map((_, k) => <button key={k} type="button" className={k === i ? 'on' : ''} onClick={() => box.current.scrollTo({ left: k * box.current.clientWidth, behavior: 'smooth' })} aria-label={`Screens ${k * 4 + 1} to ${k * 4 + 4}`} />)}</div>}
  </>;
}

/** "in 2 h 14 min", counted on the phone */
function Until({ t }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const x = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(x); }, []);
  const m = Math.round((new Date(t) - now) / 60000);
  return m <= 0 ? 'Starting now' : m < 60 ? `In ${m} min` : m < 1440 ? `In ${Math.floor(m / 60)} h ${m % 60} min` : `In ${Math.floor(m / 1440)} day${m < 2880 ? '' : 's'}`;
}
const ClipTile = ({ c, onClick }) => <button type="button" className="sl-clip" onClick={onClick}><Img src={c.cover} alt="" seed={c.key} /><Icon name="play" size={26} /><span><b>{c.title || nice(c.name)}</b><small>{nice(c.name)}{c.views > 0 ? `, ${num(c.views)} views` : ''}</small></span></button>;

export function LiveHome() {
  const { user } = useAuth(), { h, error } = useLive(), p = usePlayer(), tv = useTv(), nav = useNavigate(), [clip, setClip] = useState(-1);
  useEffect(() => { loadLive().then((x) => setQueue(x.radio.filter((c) => c.stream_url))).catch(() => { }); }, []);
  if (!h) return <Page title="Jamii Live" back="/">{error ? <Alert>{error}</Alert> : <div className="stg-skel flat"><div /><div /><div /><div /></div>}</Page>;
  const all = [...h.tv, ...h.radio], pick = (c) => openStation(c, nav), hour = hourNow(), morning = hour >= 5 && hour < 10, clips = asClips(h.videos, h.clips);
  const follow = h.following.filter((c) => c.kind !== 'podcast'), recent = remembered().recent.map((id) => all.find((c) => c.id === id)).filter((c) => c && !follow.some((f) => f.id === c.id)), mine = [...follow, ...recent].slice(0, 12), start = mine.length ? mine : all.filter(playsHere).slice(0, 8);
  const screens = tvOrder(h.tv.filter((c) => c.short_name !== 'DEMO')), now = tv?.item.id || (p.playing && p.channel?.id);
  const tvPart = <section key="tv" className="sl-sec"><Head title="Live TV now" /><Fours list={screens} onPick={pick} /><More to="/live/all">View more TV and radio</More></section>;
  const radioPart = <section key="radio" className="sl-sec"><Head title={morning ? 'Morning radio' : 'Radio'} /><RadioDial list={h.radio} /></section>;
  const people = <section key="people" className="sl-sec"><Head title="Live events and people" note={h.live.length ? '' : 'Nobody is live at this moment.'} /><div className="sl-rail">{h.live.slice(0, 10).map((s) => <PersonLive key={s.id} s={s} />)}<Link to="/live/studio" className="sl-golive"><span><Icon name="broadcast" size={28} /></span><b>Go live</b><small>Show your shop, your match, your service</small></Link></div></section>;
  return (
    <Page title="Jamii Live" back="/" action={user && <Link to="/live/studio" className="btn"><Icon name="broadcast" size={16} /> Go live</Link>}>
      <div className="sl home">
        <section className="sl-sec"><Link to="/live/guide" className="ls-desk"><Icon name="calendar" size={20} /><span><b>TV & radio programme guide</b><small>Current shows, what is next, daily and weekly schedules</small></span><Icon name="chevron" size={18} /></Link></section>
        <section className="sl-sec"><Head title={mine.length ? 'My stations' : 'Start with a station'} more={<Link to="/live/swipe" className="sl-swipe"><Icon name="layers" size={17} />Swipe mode</Link>} />
          <div className="sl-mine">{start.map((c) => <button key={c.id} type="button" className={now === c.id ? 'on' : ''} onClick={() => pick(c)}><span style={{ '--b': c.brand_color || '#F26A12' }}><Mark c={c} size={62} round />{follow.includes(c) && <i><Icon name="check" size={11} /></i>}</span>{c.short_name && plain(c).length > 11 ? c.short_name : plain(c)}</button>)}</div>
          {!follow.length && <p className="sl-tip">{user ? 'Follow a station on its page and it stays here.' : 'Sign in and follow a station to keep it here.'}</p>}</section>
        {morning ? [tvPart, radioPart, people] : [tvPart, people, radioPart]}
        {h.upcoming.length > 0 && <section className="sl-sec"><Head title="Events coming live" /><div className="sl-soon">{h.upcoming.slice(0, 4).map((e) => <Link key={e.id} to={`/events/${e.id}`}><Img src={e.cover_url} alt="" seed={e.id} /><span><em><Until t={e.starts_at} /></em><b>{e.title}</b><small>{new Date(e.starts_at).toLocaleString('en-KE', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}{e.venue ? `, ${e.venue}` : ''}</small></span></Link>)}</div></section>}
        {h.ads.length > 0 && <section className="sl-sec"><Head title="Offers on air" note="From the stations. One tap connects you to the seller." /><div className="sl-rail lads">{h.ads.map((a) => <Ad key={a.id} a={a} />)}</div></section>}
        <AdSlot place="live" />
        <section className="sl-sec"><Link to="/news" className="ls-desk"><Icon name="doc" size={20} /><span><b>News</b><small>Stories and live reports from the media houses</small></span><Icon name="chevron" size={18} /></Link></section>
        {h.podcasts.length > 0 && <section className="sl-sec"><Head title="Podcasts" more={<Link to="/podcasts" className="sl-all">All podcasts</Link>} /><div className="sl-rail">{h.podcasts.map((c) => <Link key={c.id} to={`/live/c/${c.id}`} className="sl-pod" style={{ '--b': c.brand_color || '#F26A12' }}><Icon name="headphones" size={22} /><b>{c.name}</b><small>{LIVE_CATS[c.category] || 'Podcast'}</small></Link>)}</div></section>}
        {clips.length > 0 && <section className="sl-sec"><Head title="Clips" more={<Link to="/live/post" className="sl-all">Post yours</Link>} /><div className="sl-rail">{clips.slice(0, 14).map((c, n) => <ClipTile key={c.key} c={c} onClick={() => setClip(n)} />)}</div></section>}
        <Endless title="Keep watching" />
        {clip >= 0 && <ClipsPlayer list={clips} start={clip} onClose={() => setClip(-1)} />}
      </div>
    </Page>
  );
}

/**
 * The page of one TV or radio station: the screen on top (small when you scroll), like / follow / chat, adverts that call the seller,
 * then posts, programmes, presenters, clips and other stations. Here too: /live/all, every station as a screen.
 */

/** Stations to go through with the arrows: the same kind, only those that play here. */
export const around = (h, c, n) => { const l = (c.kind === 'radio' ? h.radio : [...h.tv].sort((a, b) => !!b.stream_url - !!a.stream_url)).filter(playsHere), i = l.findIndex((x) => x.id === c.id); return l.length > 1 ? l[(i + n + l.length) % l.length] : null; };
const clockOf = (t) => new Date(t).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false });

function Posts({ c, first }) {
  const [l, setL] = useState(first), [busy, setBusy] = useState(false), [end, setEnd] = useState(first.length < 10);
  const more = async () => { setBusy(true); try { const r = await api(`/live/stations/${c.id}/posts?before=${encodeURIComponent(l.at(-1).created_at)}`); setL([...l, ...r.items]); setEnd(r.items.length < 10); } finally { setBusy(false); } };
  return <div className="fd"><div className="fd-main">{l.map((p) => <PostCard key={p.id} p={p} />)}{!end && <button type="button" className="sl-more" disabled={busy} onClick={more}>{busy ? 'Loading…' : 'Older posts'}</button>}</div></div>;
}

/** "Not playing?": a listener tells Jamii a station is broken (once a day per person); the owner's desk is told. */
function BrokenReport({ id, name }) {
  const { user } = useAuth(), [open, setOpen] = useState(false), [problem, setProblem] = useState('wont_load'), [state, setState] = useState(''), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true); try { await api(`/radio/stations/${id}/broken`, { method: 'POST', body: { problem } }); setState('Thanks — we’ve told the Jamii team. Try again in a few minutes.'); setOpen(false); } catch (e) { setState(e.message); } finally { setBusy(false); } };
  return (
    <section className="sl-sec small" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      {state ? <span className="muted" role="status">{state}</span> : !open ? <button type="button" className="link" onClick={() => (user ? setOpen(true) : askSignIn())}>Is {name} not playing? Tell us</button> : <>
        <select value={problem} onChange={(e) => setProblem(e.target.value)} aria-label="What is wrong">
          {[['wont_load', 'It won’t start'], ['no_sound', 'No sound'], ['keeps_stopping', 'It keeps stopping'], ['wrong_station', 'Wrong station plays'], ['other', 'Something else']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
        <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={send}>{busy ? 'Sending…' : 'Send'}</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setOpen(false)}>Cancel</button>
      </>}
    </section>
  );
}

export function LiveStation() {
  const { id } = useParams(), nav = useNavigate(), { user } = useAuth(), d = useAsync(() => api(`/live/stations/${id}`), [id]), { h } = useLive(), p = usePlayer(), tv = useTv();
  const [sheet, setSheet] = useState(''), chat = useRef(null), x = d.data?.channel.id === id ? d.data : null, c = x?.channel || [...(h?.tv || []), ...(h?.radio || [])].find((s) => s.id === id);
  useEffect(() => { window.scrollTo(0, 0); remember(id); setSheet(''); }, [id]);
  useEffect(() => { if (c && hasTv(c)) opened(c); }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (h) setQueue(h.radio.filter((s) => s.stream_url)); }, [h]);
  // Next on the lock screen or the headset: the page follows the radio.
  const was = useRef(null); useEffect(() => { const now = p.channel?.id; if (was.current === id && now && now !== id && c?.kind === 'radio') nav(`/live/c/${now}`, { replace: true }); was.current = now; }, [p.channel?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (d.error && !c) return <Page title="Station" back="/live"><Alert>{d.error}</Alert></Page>;
  if (!c) return <Page title="Jamii Live" back="/live"><div className="stg-skel"><div /><div /><div /></div></Page>;
  if (c.kind !== 'tv' && c.kind !== 'radio') return <LiveChannel />;
  const radio = c.kind === 'radio', off = <div className="stg-off"><b>{c.members_only ? `${c.name} live on YouTube is for paying members` : `${c.name} plays on its own website`}</b><button type="button" className="btn btn-primary btn-small" onClick={() => openOut(c)}><Icon name="external" size={15} /> {c.members_only ? 'Open on YouTube' : 'Open the website'}</button></div>;
  const go = (n) => { const next = h && around(h, c, n); if (next) openStation(next, nav, true); }, others = h ? [...(radio ? h.radio : h.tv), ...(radio ? h.tv : h.radio)].filter((s) => s.id !== id).sort((a, b) => playsHere(b) - playsHere(a)).slice(0, 6) : [];
  const sell = <button type="button" className="sl-all" onClick={() => (user ? setSheet('ad') : askSignIn())}>Advertise here</button>, offers = x?.ads || [], sleeping = p.sleepAt > 0 && p.channel?.id === c.id;
  return (
    <Page title={plain(c)} subtitle={radio ? 'Radio' : 'TV'} back="/live">
      <div className="sl ls">
        <div className="ls-main">
          <LiveStage c={c} item={hasTv(c) ? tvItem(c) : null} off={off} name={plain(c)} mark={<Mark c={c} size={42} round={radio} />} onMove={go} sub={x?.programs.find((y) => y.on_now)?.title || c.now?.title || (radio ? 'Live radio' : 'Live TV')} />
          {x && <Actions like={{ on: x.liked, n: x.likes, path: `/live/stations/${id}/like` }} follow={{ kind: 'ch', id, on: x.following, n: x.followers, mine: user && c.owner_user_id === user.id }} share={{ title: c.name, text: `${radio ? 'Listen to' : 'Watch'} ${c.name} live on Jamii Live`, path: `/live/c/${id}` }} report={{ type: 'station', id, name: c.name }} onChat={() => chat.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}
            more={<>{radio && c.stream_url && <button type="button" onClick={() => setSheet('sleep')}><Icon name="clock" size={19} />{sleeping ? `Stops ${clockOf(p.sleepAt)}` : 'Sleep timer'}</button>}<Link to={`/live/swipe?at=${id}`}><Icon name="layers" size={19} />Swipe mode</Link>{c.youtube_channel_id && !c.members_only && tv && <button type="button" onClick={() => openOut(c)}><Icon name="external" size={19} />No picture? YouTube</button>}</>} />}
          {radio && x && <RadioListeningPanel channel={x.channel} nowPlaying={x.nowPlaying} />}
          {x && <OnNow programs={x.programs} today={x.today} />}
          {x && <OnAir id={id} name={plain(c)} />}
          {x && <Ads list={offers} foot={sell} />}
          {d.loading && !x && <div className="stg-skel"><div /><div /></div>}
        </div>
        {x && <div className="ls-chat"><StationChat key={id} c={c} first={x.chat} count={x.comments} boxRef={chat} /></div>}
        {x && <>
          {x.mine && <Link to={`/live/c/${id}/room`} className="ls-desk"><Icon name="broadcast" size={20} /><span><b>Control room</b><small>Call-ins, song requests, polls, comments, rate card</small></span><Icon name="chevron" size={18} /></Link>}
          {x.mine && <Link to={`/live/c/${id}/desk`} className="ls-desk"><Icon name="settings" size={20} /><span><b>Run this station</b><small>Posts, programmes, presenters, adverts and the sound link</small></span><Icon name="chevron" size={18} /></Link>}
          {x.live && <Link className="ls-desk live" to={`/live/s/${x.live.id}`}><Icon name="broadcast" size={20} /><span><b>{x.live.title}</b><small>Another live of this station</small></span><Icon name="chevron" size={18} /></Link>}
          {x.posts.length > 0 && <section className="sl-sec"><div className="sl-h"><h3>Recent posts</h3></div><Posts key={id} c={c} first={x.posts} /></section>}
          {offers.length > 1 && x.posts.length > 0 && <Ad a={offers[1]} wide />}
          {x.programs.length > 0 && <section className="sl-sec"><div className="sl-h"><h3>Programmes</h3></div><Programs key={id} programs={x.programs} today={x.today} /></section>}
          {x.presenters.length > 0 && <section className="sl-sec"><div className="sl-h"><h3>Presenters</h3></div><Presenters list={x.presenters} /></section>}
          {x.clips.length > 0 && <section className="sl-sec"><div className="sl-h"><h3>Clips</h3></div><div className="sl-rail">{x.clips.map((v) => <VideoTile key={v.id} v={v} />)}</div></section>}
          <section className="ls-about"><p>{c.about}</p>{c.website && <a href={c.website} target="_blank" rel="noopener noreferrer">{c.website.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}</a>}{!x.mine && <p className="muted">Do you work at {plain(c)}? <Link to="/support">Ask Jamii to give you this page</Link></p>}{!radio && !x.example && <p className="muted">The picture is the station’s own live. Jamii does not host or change it.</p>}</section>
          {!x.mine && <BrokenReport id={id} name={plain(c)} />}
          {others.length > 0 && <section className="sl-sec"><div className="sl-h"><h3>More live now</h3><Link to="/live/all" className="sl-all">All stations</Link></div><div className="lscrs">{others.map((s) => <StationScreen key={s.id} c={s} onPick={(y) => openStation(y, nav, true)} />)}</div></section>}
          <Endless key={id} title="Keep watching" />
        </>}
      </div>
      {sheet === 'sleep' && <SleepSheet onClose={() => setSheet('')} />}
      {sheet === 'ad' && <AdSheet c={c} mine={x?.mine} onClose={() => setSheet('')} onDone={d.reload} />}
    </Page>
  );
}

/** "View more": every TV and radio as a screen, then videos without end. */
export function LiveAll() {
  const [sp] = useSearchParams(), start = sp.get('kind') === 'tv' ? 'tv' : 'all', nav = useNavigate(), { h, error } = useLive(); useEffect(() => { window.scrollTo(0, 0); loadLive().catch(() => { }); }, []);
  return <Page title={start === 'tv' ? 'Free TV stations' : 'All stations'} subtitle="Jamii Live" back="/live">{h ? <div className="sl"><Board h={h} start={start} onPick={(c) => openStation(c, nav)} /><Endless title="Keep watching" /></div> : error ? <Alert>{error}</Alert> : <div className="stg-skel"><div /><div /><div /></div>}</Page>;
}

/**
 * Swipe mode: one live fills the screen, swipe up for the next. People who are live, TV, radio and clips follow each other and it never ends.
 * Only the card in front of you plays. Swipe beside the TV picture: the picture itself belongs to the YouTube player.
 */

/** People first, then TV, radio and clips in turns, so two of a kind seldom follow each other. */
const mix = (h) => {
  const q = [h.live.map((s) => ({ k: `s${s.id}`, type: 'stream', s })), tvOrder(h.tv.filter(playsHere)).map((c) => ({ k: c.id, type: 'tv', c })), h.radio.filter(playsHere).map((c) => ({ k: c.id, type: 'radio', c })), asClips(h.videos, h.clips).map((v) => ({ k: v.key, type: 'clip', v }))], out = [];
  while (q.some((l) => l.length)) for (const l of q) if (l.length) out.push(l.shift());
  return out;
};

function Heart({ path, on: first, n: count, kind }) {
  const { user } = useAuth(), [on, setOn] = useState(!!first), [n, setN] = useState(count || 0); useEffect(() => { setOn(!!first); setN(count || 0); }, [first, count]);
  const tap = async () => { if (!user) { askSignIn(); return; } setOn(!on); setN(n + (on ? -1 : 1)); try { const r = await api(path, { method: 'POST' }); setOn(r.liked); setN(r.likes); } catch { setOn(on); setN(n); } };
  return <button type="button" className={on ? 'on' : ''} onClick={tap} aria-pressed={on} aria-label={`Like this ${kind}`}><Icon name="heart" size={28} />{n > 0 && num(n)}</button>;
}
function Plus({ kind, id, on: first }) { const [on, toggle] = useFollow(kind, id, first); return <button type="button" className={`swp-f ${on ? 'on' : ''}`} onClick={toggle} aria-pressed={on}>{on ? 'Following' : 'Follow'}</button>; }

function Card({ x, on, sound, setSound }) {
  const nav = useNavigate(), p = usePlayer(), [more, setMore] = useState(null), [share, setShare] = useState(false), c = x.c, s = x.s, v = x.v, id = c?.id || s?.id;
  useEffect(() => { if (!on || more || v) return; api(c ? `/live/stations/${id}` : `/live/streams/${id}`).then(setMore).catch(() => { }); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (on && c) opened(c); if (on && x.type === 'radio') { if (sound && playerNow().channel?.id !== c.id) playChannel(c); } else if (on) stopPlayer(); }, [on]); // eslint-disable-line react-hooks/exhaustive-deps
  const item = c ? (hasTv(c) ? tvItem(c) : null) : s ? streamItem(s) : { id: v.key, url: v.src, cover: v.cover, name: v.title }, radio = x.type === 'radio', live = radio && p.channel?.id === c.id && p.playing, fm = radio && fmOf(c);
  const name = c ? plain(c) : s ? nice(s.channel_name || s.host_name) : nice(v.name), title = c ? more?.programs?.find((y) => y.on_now)?.title || c.now?.title || c.about : s ? s.title : v.title, to = c ? `/live/c/${c.id}` : s ? `/live/s/${s.id}` : v.to, talk = (more?.chat || more?.comments || []), last = Array.isArray(talk) ? talk.slice(-3) : [], ad = more?.ads?.find((a) => a.open_now);
  const go = on && (sound || !saveData()), open = () => { if (c) openStation(c, nav); else nav(to); };
  return (
    <article className={`swp-one x-${x.type} ${on ? 'on' : ''}`} style={{ '--b': c?.brand_color || (s ? '#D3192B' : '#111827') }}>
      <div className="swp-pic">
        {radio ? <div className={`stg-radio ${live ? 'on' : ''}`}><div className="stg-fm">{fm ? <><b>{fm.toFixed(1)}</b><span>FM</span></> : <b>{c.short_name}</b>}</div><button type="button" className="stg-play" onClick={() => { setSound(true); playChannel(c); }} aria-label={live ? `Pause ${c.name}` : `Play ${c.name}`}><Icon name={live ? 'pause' : 'play'} size={30} /></button><div className="stg-wave" aria-hidden>{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ '--i': i }} />)}</div>{p.error && p.channel?.id === c.id && <p role="status">{p.error}</p>}</div>
          : <>{go ? <Picture t={{ item, sound }} /> : <span className="swp-name" aria-hidden>{c?.short_name || ''}</span>}{!go && (s?.cover_url || v?.cover) && <img src={s?.cover_url || v.cover} alt="" loading="lazy" />}{on && !go && <button type="button" className="stg-go" onClick={() => setSound(true)}><span><Icon name="play" size={26} /></span>Watch<small>This uses data</small></button>}{go && !sound && !item.demo && <button type="button" className="stg-sound" onClick={() => setSound(true)}><Icon name="volume" size={17} /> Tap for sound</button>}</>}
      </div>
      <div className="swp-t">
        <div className="swp-talk" aria-hidden>{last.map((m) => <p key={m.id}><b>{nice(m.name)}</b> {m.body}</p>)}</div>
        <div className="swp-who">{c ? <Mark c={c} size={44} round={radio} /> : <Face p={s ? { id: s.user_id, name, photo: s.channel_logo } : v.who} size={44} />}<b>{name}</b>{c && <Plus kind="ch" id={c.id} on={c.followed} />}{s && <Plus kind="u" id={s.user_id} />}</div>
        <p className="swp-title">{!v && <span className="sl-onair"><i />Live{s?.viewers > 0 ? ` ${num(s.viewers)}` : ''}</span>}{title}</p>
        {ad && <Link to={to} className="swp-ad" onClick={open}><Icon name="megaphone" size={17} /><span><small>Advert</small>{ad.title}{ad.price ? `, ${ad.price}` : ''}</span><Icon name="chevron" size={16} /></Link>}
        <button type="button" className="swp-open" onClick={open}>{c ? 'Open the station' : s ? 'Open and chat' : 'Open'}</button>
      </div>
      <div className="cp-acts swp-acts">
        <Heart kind={x.type} path={c ? `/live/stations/${id}/like` : s ? `/live/streams/${id}/like` : v.like} on={more?.liked ?? v?.liked} n={c ? more?.likes : s ? s.likes : v.likes} />
        <button type="button" onClick={open} aria-label="Chat"><Icon name="comment" size={27} /></button>
        <button type="button" onClick={() => setShare(true)} aria-label="Share"><Icon name="share" size={27} /></button>
        {(c || s || v?.id) && <ReportButton type={c ? 'station' : s ? 'live' : v.kind === 'post' ? 'post' : 'video'} id={id || v.id} name={title || name} className="" size={25} label="" />}
      </div>
      {share && <ShareSheet title={name} text={`${title || name} on Jamii Live`} url={`${location.origin}${to}`} onClose={() => setShare(false)} />}
    </article>
  );
}

export function LiveSwipe() {
  const { h, error } = useLive(), nav = useNavigate(), [q] = useSearchParams(), box = useRef(null), idle = useRef(0), [i, setI] = useState(0), [play, setPlay] = useState(0), [turns, setTurns] = useState(1), [sound, setSound] = useState(() => !!tvNow()?.sound || playerNow().playing), [hint, setHint] = useState(() => !localStorage.getItem('tt_swipe'));
  const at = q.get('at'), only = ['tv', 'radio', 'stream', 'clip'].includes(q.get('only')) ? q.get('only') : '', list = useMemo(() => { if (!h) return []; const l = mix(h).filter((x) => !only || x.type === only), k = at ? l.findIndex((x) => x.k === at || x.k === `s${at}`) : 0; return k > 0 ? [...l.slice(k), ...l.slice(0, k)] : l; }, [!h, at, only]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setI(0); setPlay(0); setTurns(1); box.current?.scrollTo(0, 0); }, [only]);
  useEffect(() => { closeTv(); loadLive().catch(() => { }); const old = document.body.style.overflow; document.body.style.overflow = 'hidden'; document.title = 'Swipe mode · Jamii'; return () => { document.body.style.overflow = old; clearTimeout(idle.current); }; }, []);
  useEffect(() => { const k = (e) => { const b = box.current; if (!b) return; if (e.key === 'Escape') nav(-1); if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b.scrollBy({ top: (e.key === 'ArrowDown' ? 1 : -1) * b.clientHeight, behavior: 'smooth' }); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [nav]);
  const n = list.length * turns, onScroll = () => { const b = box.current, k = Math.round(b.scrollTop / b.clientHeight); if (k !== i) { setI(k); if (k > 0 && hint) { setHint(false); try { localStorage.setItem('tt_swipe', '1'); } catch { /* private mode */ } } } if (k > n - 4) setTurns(turns + 1); clearTimeout(idle.current); idle.current = setTimeout(() => setPlay(k), 220); };
  return (
    <div className="cp swp" role="dialog" aria-label="Swipe mode">
      {h ? list.length > 0 ? <div className="cp-list" ref={box} tabIndex={-1} onScroll={onScroll}>{Array.from({ length: n }, (_, k) => <div key={k} className="cp-one">{Math.abs(k - i) < 3 && <Card x={list[k % list.length]} on={k === play} sound={sound} setSound={setSound} />}</div>)}</div> : <p className="swp-none">Nothing plays right now.</p> : <p className="swp-none">{error || 'Loading…'}</p>}
      <button type="button" className="cp-x swp-x" onClick={() => goBack(nav, '/live')} aria-label="Close"><Icon name="close" size={22} /></button>
      <nav className="swp-only" aria-label="What to swipe">{[['', 'All'], ['tv', 'TV'], ['radio', 'Radio'], ['stream', 'People'], ['clip', 'Videos']].filter(([k]) => !k || !h || k === only || mix(h).some((x) => x.type === k)).map(([k, l]) => <Link key={k} replace to={`/live/swipe${k ? `?only=${k}` : ''}`} className={k === only ? 'on' : ''} aria-current={k === only || undefined}>{l}</Link>)}</nav>
      {hint && h && <p className="swp-hint" aria-hidden><Icon name="chevron" size={20} />Swipe up for the next live</p>}
    </div>
  );
}

/** The desk of a TV or radio station: adverts, posts, programmes, presenters, the sound link and who runs it. For the station's person and Jamii admins. */

const DESK_DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri'], [6, 'Sat'], [0, 'Sun']];
const DESK_TABS = [['ads', 'Adverts'], ['posts', 'Posts'], ['programs', 'Programmes'], ['people', 'Presenters'], ['page', 'Page']];
const AD_STATE = { asked: 'Waiting for your answer', on: 'On air', off: 'Off' };

function Photo({ url, onUrl, label }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  return <><label className="btn btn-ghost ad-photo">{url && <img src={url} alt="" />}{busy ? 'Uploading…' : url ? 'Change the photo' : label}<input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; setBusy(true); setErr(''); try { onUrl((await uploadMedia(f)).url); } catch (x) { setErr(x.message); } finally { setBusy(false); } }} /></label><Alert>{err}</Alert></>;
}

export function StationDesk() {
  const { id } = useParams(), d = useAsync(() => api(`/live/stations/${id}/desk`), [id]), [tab, setTab] = useState('ads'), [f, setF] = useState({}), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState(''), [ad, setAd] = useState(false), x = d.data, put = (k) => (e) => setF({ ...f, [k]: e.target.value });
  if (!x) return <Page title="Station desk" back={`/live/c/${id}`}>{d.error ? <Alert>{d.error}</Alert> : <div className="stg-skel"><div /><div /></div>}</Page>;
  const run = async (path, method, body, say) => { setBusy(true); setErr(''); setOk(''); try { await api(`/live/stations/${id}${path}`, { method, body }); setF({}); setOk(say || ''); await d.reload(); loadLive(true).catch(() => { }); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const send = (path, body, say, method = 'POST') => (e) => { e.preventDefault(); run(path, method, body, say); }, days = f.days || [1, 2, 3, 4, 5];
  return (
    <Page title={x.channel.name} subtitle="Station desk" back={`/live/c/${id}`}>
      <div className="sl dsk">
        <div className="sv-acts"><Link className="btn btn-ghost btn-small" to={`/live/c/${id}/adverts`}><Icon name="megaphone" size={16} /> Paid advert orders</Link><Link className="btn btn-ghost btn-small" to={`/live/c/${id}/air`}><Icon name="calendar" size={16} /> Day sheet</Link><Link className="btn btn-ghost btn-small" to={`/live/c/${id}/room`}><Icon name="mic" size={16} /> Control room and prices</Link></div>
        <div className="brd-k" role="tablist">{DESK_TABS.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setF({}); setErr(''); setOk(''); }}>{l}{k === 'ads' && x.ads.some((a) => a.status === 'asked') && <i>{x.ads.filter((a) => a.status === 'asked').length}</i>}</button>)}</div>
        <Alert>{err}</Alert>{ok && <Alert kind="ok">{ok}</Alert>}
        {tab === 'ads' && <>
          <Btn onClick={() => setAd(true)}>Add an advert</Btn>
          {!x.ads.length && <p className="sl-none">No adverts yet. Sellers can also ask from your page with “Advertise here”.</p>}
          {x.ads.map((a) => <article key={a.id} className="card dsk-ad">{a.image && <img src={a.image} alt="" />}<div><b>{a.title}</b><small>{AD_STATE[a.status]}, from {a.by}</small>{a.text && <p>{a.text}</p>}<small>{a.phone ? `+${a.phone}` : a.link || 'Opens the shop'}{a.opens ? `, ${a.opens} to ${a.closes}` : ''}</small><small>Seen: {a.shown}. Tapped: {a.taps}.</small>
            <div className="row gap">{a.status !== 'on' && <Btn className="btn-small" loading={busy} onClick={() => run(`/ads/${a.id}/status`, 'POST', { status: 'on' }, 'The advert is on air.')}>Put on air</Btn>}{a.status !== 'off' && <Btn variant="ghost" className="btn-small" disabled={busy} onClick={() => run(`/ads/${a.id}/status`, 'POST', { status: 'off' }, a.status === 'asked' ? 'You said no.' : 'The advert is off.')}>{a.status === 'asked' ? 'Say no' : 'Take off'}</Btn>}{a.status === 'off' && <Btn variant="danger-soft" className="btn-small" disabled={busy} onClick={() => run(`/ads/${a.id}`, 'DELETE', undefined, 'Removed.')}>Remove</Btn>}</div></div></article>)}
        </>}
        {tab === 'posts' && <><form className="card stack" onSubmit={send('/posts', { body: f.body, media: f.photo ? [{ type: 'image', url: f.photo }] : [] }, 'Posted. Your followers got a message.')}><Field label="Write a post"><textarea rows={3} maxLength={2000} value={f.body || ''} onChange={put('body')} placeholder="What is coming up?" /></Field><Photo url={f.photo} onUrl={(u) => setF((y) => ({ ...y, photo: u }))} label="Add a photo" /><Btn loading={busy} disabled={!f.body?.trim() && !f.photo}>Post</Btn></form><div className="fd"><div className="fd-main">{x.posts.map((p) => <PostCard key={p.id} p={p} />)}</div></div></>}
        {tab === 'programs' && <><form className="card stack" onSubmit={send('/programs', { title: f.title, host: f.host, days, from: f.from, to: f.to }, 'Added.')}><Field label="Programme"><input value={f.title || ''} onChange={put('title')} required minLength={2} maxLength={80} placeholder="News at seven" /></Field><Field label="Who presents it"><input value={f.host || ''} onChange={put('host')} maxLength={80} /></Field><div className="ad-two"><Field label="Starts"><input type="time" value={f.from || ''} onChange={put('from')} required /></Field><Field label="Ends"><input type="time" value={f.to || ''} onChange={put('to')} required /></Field></div><div className="dsk-days" role="group" aria-label="Days">{DESK_DAYS.map(([n, l]) => <button key={n} type="button" aria-pressed={days.includes(n)} className={days.includes(n) ? 'on' : ''} onClick={() => setF({ ...f, days: days.includes(n) ? days.filter((z) => z !== n) : [...days, n] })}>{l}</button>)}</div><Btn loading={busy} disabled={!days.length}>Add the programme</Btn></form><Programs programs={x.programs} today={new Date().getDay()} onRemove={(p) => run(`/programs/${p.id}`, 'DELETE', undefined, 'Removed.')} /></>}
        {tab === 'people' && <><form className="card stack" onSubmit={send('/presenters', { name: f.name, role: f.role, photoUrl: f.photo }, 'Added.')}><Field label="Name"><input value={f.name || ''} onChange={put('name')} required minLength={2} maxLength={60} /></Field><Field label="Programme or job"><input value={f.role || ''} onChange={put('role')} maxLength={80} placeholder="Morning show" /></Field><Photo url={f.photo} onUrl={(u) => setF((y) => ({ ...y, photo: u }))} label="Add a photo" /><Btn loading={busy}>Add the presenter</Btn></form><Presenters list={x.presenters} onRemove={(p) => run(`/presenters/${p.id}`, 'DELETE', undefined, 'Removed.')} /></>}
        {tab === 'page' && <>
          <form className="card stack" onSubmit={send('', { about: f.about ?? x.channel.about ?? '', sound: f.sound ?? x.own_sound ?? '', ...(f.cover ? { coverUrl: f.cover } : {}), ...(f.logo ? { logoUrl: f.logo } : {}) }, 'Saved.', 'PUT')}>
            <Photo url={f.logo || x.channel.logo_url} onUrl={(u) => setF((y) => ({ ...y, logo: u }))} label="Add the station logo" />
            <Field label="About the station"><textarea rows={2} maxLength={1000} value={f.about ?? x.channel.about ?? ''} onChange={put('about')} /></Field>
            <Field label={x.channel.kind === 'radio' ? 'Sound link (https)' : 'Video link (https), if it is not on YouTube'} hint={x.channel.kind === 'radio' ? 'Ask the station for its live stream link. With it the radio plays inside Jamii.' : 'A link that ends with .m3u8 or .mp4'}><input value={f.sound ?? x.own_sound ?? ''} onChange={put('sound')} inputMode="url" placeholder="https://" /></Field>
            <Photo url={f.cover || x.channel.cover_url} onUrl={(u) => setF((y) => ({ ...y, cover: u }))} label="Add a cover photo" /><Btn loading={busy}>Save</Btn></form>
          {x.admin && <form className="card stack" onSubmit={send('', { ownerPhone: f.owner || '' }, f.owner ? 'This person runs the station now.' : 'Nobody runs it now, only Jamii.', 'PUT')}><Field label="Who runs this station" hint={x.owner ? `Now: ${x.owner.name}, +${x.owner.phone}` : 'Now: only Jamii admins'}><input value={f.owner || ''} onChange={put('owner')} inputMode="tel" placeholder="Phone number of the person" /></Field><Btn loading={busy}>{f.owner ? 'Give the station' : 'Take it back'}</Btn></form>}
        </>}
        <p className="muted small">Only put adverts and programmes that the station agreed to. <Link to={`/live/c/${id}`}>See the page</Link></p>
      </div>
      {ad && <AdSheet c={x.channel} mine onClose={() => setAd(false)} onDone={() => { setOk('The advert is on air.'); d.reload(); }} />}
    </Page>
  );
}