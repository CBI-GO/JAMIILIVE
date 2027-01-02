/**
 * One Ji Chat conversation (/chat/:id), also used by a business's staff to answer customers (/merchant/chat/:id, biz mode).
 * Messages update every 1.5 seconds while open. Everything a messenger does: text with formatting, emoji, photos and videos
 * (with captions and "view once"), camera, voice notes (with a wave, played at 1×/1.5×/2×), documents, location (also live),
 * contacts, polls, money from the Jamii Wallet, scheduled messages, replies (swipe right), forwards, @mentions,
 * reactions, edit, delete for me / for everyone, star, pin, message info (read by), search, drafts.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { copyText, api, kes, uploadMedia } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Gate } from '../../components/Consent.jsx';
import Icon from '../../components/Icon.jsx';
import { goBack } from '../../components/ui.jsx';
import { PinPad } from '../../components/Money.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { RemindSheet } from '../plus/Chat.jsx';
import { startCall } from './Numbers.jsx';
import { Avatar, EmojiPicker, QUICK, Rich, Ticks, Voice, chatPrefs, clock, dayLabel, dur, lastSeen, nice, size, useFastPulse, useRecorder } from './lib.jsx';

const MAXF = 500 * 1024 * 1024;   // videos up to 500 MB (big files go straight to storage)
const onlyEmoji = (s) => !!s && s.length <= 12 && /^(\p{Extended_Pictographic}|\p{Emoji_Component}|\u200d|\ufe0f|\s)+$/u.test(s);
const draftKey = (id) => `tc_draft_${id}`;
const touch = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

// ---------------- unsent messages survive closing the app (kept on this device, per chat) ----------------
const UNSENT = (base) => `tt_chat_unsent:${base}`;
function unsentOf(base) { try { return JSON.parse(localStorage.getItem(UNSENT(base)) || '{}'); } catch { return {}; } }
function keepUnsent(base, cid, x) {
  try {
    const all = unsentOf(base);
    if (x) all[cid] = { ...x, temp: { ...x.temp, sending: false } }; else delete all[cid];
    if (Object.keys(all).length) localStorage.setItem(UNSENT(base), JSON.stringify(all)); else localStorage.removeItem(UNSENT(base));
  } catch { /* storage full: the message still shows "Not sent" until the app closes */ }
}

export default function Room({ biz = false }) {
  const { id } = useParams(), nav = useNavigate(), { user } = useAuth(), [sp] = useSearchParams();
  const base = biz ? `/chat/biz/${id}` : `/chat/${id}`;
  const [head, setHead] = useState(null), [msgs, setMsgs] = useState([]), [more, setMore] = useState(false), [err, setErr] = useState(''), [typing, setTyping] = useState([]), [presence, setPresence] = useState(null);
  const [pinned, setPinned] = useState([]), [following, setFollowing] = useState(true), [reply, setReply] = useState(null), [edit, setEdit] = useState(null), [menu, setMenu] = useState(null), [view, setView] = useState(null);
  const [find, setFind] = useState(null), [quick, setQuick] = useState([]), [labels, setLabels] = useState([]), [jump, setJump] = useState(null), [atBottom, setAtBottom] = useState(true), [newCount, setNewCount] = useState(0);
  const list = useRef(null), after = useRef(0), alive = useRef(true), pending = useRef(new Map()), [prefs, setPrefs] = useState({});
  useFastPulse();
  useEffect(() => { chatPrefs().then(setPrefs); }, []);

  const merge = useCallback((items, replace = false) => {
    setMsgs((old) => {
      const map = new Map((replace ? [] : old).map((m) => [m.id, m]));
      for (const m of items) map.set(m.id, m);
      for (const [k, v] of pending.current) if (![...map.values()].some((m) => m.client_id === k)) map.set(k, v);
      return [...map.values()].sort((a, b) => a.at - b.at);
    });
  }, []);

  // first page
  useEffect(() => {
    alive.current = true; setHead(null); setMsgs([]); setErr(''); pending.current = new Map(); setReply(null); setEdit(null);
    // messages that were not sent when the app was closed come back, ready to send again
    for (const [k, x] of Object.entries(unsentOf(base))) pending.current.set(k, { ...x.temp, sending: false, failed: x.error || 'Not sent yet', retry: x.body });
    api(base).then((r) => {
      if (!alive.current) return;
      if (biz) { setHead({ ...r.chat, name: nice(r.chat.customer?.name || 'Customer'), photo: r.chat.customer?.photo, can_post: true, kind: 'business-staff' }); setTyping(r.typing || []); }
      else { setHead(r.chat); setPinned(r.pinned || []); setFollowing(r.following); }
      merge(r.messages, true); setMore(r.more); after.current = (r.now || Date.now()) - 3000;
      requestAnimationFrame(() => list.current?.scrollTo({ top: 1e9 }));
    }).catch((e) => setErr(e.message));
    if (biz) api('/chat/biz/inbox?filter=all').then((r) => { setQuick(r.quick || []); setLabels(r.labels || []); }).catch(() => { });
    return () => { alive.current = false; };
  }, [id, biz]); // eslint-disable-line react-hooks/exhaustive-deps

  // live updates
  useEffect(() => {
    let t = null, stop = false;
    const pull = async () => {
      if (stop) return;
      if (!document.hidden && head) {
        try {
          const r = await api(`${base}/pull`, { method: 'POST', body: biz ? { after: after.current } : { after: after.current, seen: true } });
          if (stop) return;
          after.current = r.now - 3000; setTyping(r.typing || []); if (r.presence !== undefined) setPresence(r.presence);
          if (r.items?.length) {
            const fresh = r.items.filter((m) => !m.mine && !msgsRef.current.some((x) => x.id === m.id));
            merge(r.items);
            if (fresh.length && !atBottomRef.current) setNewCount((n) => n + fresh.length);
          }
        } catch (e) { if (e.status === 403) setErr(e.message); }
      }
      t = setTimeout(pull, document.hidden ? 5000 : 1500);
    };
    t = setTimeout(pull, 1200);
    return () => { stop = true; clearTimeout(t); };
  }, [base, head?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const msgsRef = useRef(msgs); msgsRef.current = msgs;
  const atBottomRef = useRef(true); atBottomRef.current = atBottom;

  // keep the view at the bottom when new messages come and I am already at the bottom
  const lastId = msgs.at(-1)?.id;
  useLayoutEffect(() => { if (atBottomRef.current) list.current?.scrollTo({ top: 1e9 }); }, [lastId, typing.length]);
  const onScroll = (e) => {
    const el = e.currentTarget, bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAtBottom(bottom); if (bottom) setNewCount(0);
    if (el.scrollTop < 60 && more && msgs.length) loadOlder();
  };
  const loading = useRef(false);
  const loadOlder = async () => {
    if (loading.current) return; loading.current = true;
    const el = list.current, h = el.scrollHeight;
    try { const r = await api(`${base}?before=${msgs[0].at}`); merge(r.messages); setMore(r.more); requestAnimationFrame(() => { el.scrollTop = el.scrollHeight - h; }); } catch { /* try later */ }
    loading.current = false;
  };
  const goTo = async (mid) => {
    let el = document.getElementById(`m-${mid}`);
    for (let i = 0; !el && i < 6 && more; i++) { await loadOlder(); await new Promise((r) => setTimeout(r, 150)); el = document.getElementById(`m-${mid}`); }
    if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); setJump(mid); setTimeout(() => setJump(null), 1600); }
  };

  // sending
  const sendMsg = async (body, again) => {
    const cid = again || `c${Date.now()}${Math.random().toString(36).slice(2, 6)}`; // the same id when trying again, so the server keeps one copy
    const temp = { id: cid, client_id: cid, mine: true, kind: body.kind || 'text', body: body.body || null, media: body.media || [], data: body.data || null, poll: null, reply: reply ? { id: reply.id, from: reply.from?.name, body: reply.body || reply.kind, kind: reply.kind } : null, at: body.sendAt || Date.now(), ticks: null, sending: true, reactions: [], from: { name: user?.name }, scheduled: !!body.sendAt };
    pending.current.set(cid, temp); merge([temp]); setAtBottom(true);
    requestAnimationFrame(() => list.current?.scrollTo({ top: 1e9, behavior: 'smooth' }));
    try {
      keepUnsent(base, cid, { temp, body: { ...body, replyTo: body.replyTo ?? reply?.id } });
      const r = await api(`${base}/messages`, { method: 'POST', body: { ...body, replyTo: body.replyTo ?? reply?.id, clientId: cid }, key: cid });
      pending.current.delete(cid); keepUnsent(base, cid, null);
      setMsgs((old) => old.filter((m) => m.id !== cid));
      const fresh = await api(`${base}/pull`, { method: 'POST', body: biz ? { after: Date.now() - 15000 } : { after: Date.now() - 15000, seen: true } }).catch(() => null);
      if (fresh) merge(fresh.items); else merge([{ ...temp, id: r.id, sending: false }]);
    } catch (e) { const retry = { ...body, replyTo: body.replyTo ?? reply?.id }; pending.current.set(cid, { ...temp, sending: false, failed: e.message, retry }); keepUnsent(base, cid, { temp, body: retry, error: e.message }); merge([pending.current.get(cid)]); }
    setReply(null);
  };
  // back online: messages that failed go again by themselves (each keeps its id, so none is sent twice)
  useEffect(() => {
    const again = () => { for (const [k, x] of [...pending.current]) if (x.failed && x.retry) { pending.current.delete(k); setMsgs((o) => o.filter((y) => y.id !== k)); sendMsg(x.retry, k); } };
    addEventListener('online', again); return () => removeEventListener('online', again);
  }); // eslint-disable-line react-hooks/exhaustive-deps
  const doEdit = async (text) => { const m = edit; setEdit(null); try { await api(`/chat/messages/${m.id}`, { method: 'PATCH', body: { body: text } }); merge([{ ...m, body: text, edited: true }]); } catch (e) { alert(e.message); } };

  if (err && !head) return <div className="tc-room"><header className="tc-head"><button type="button" className="tc-icon" onClick={() => goBack(nav, '/chat')} aria-label="Back"><Icon name="back" /></button><b>Ji Chat</b></header><div className="tc-empty"><Icon name="lock" size={34} /><b>{err}</b><Link to="/chat" className="btn btn-primary">Open Ji Chat</Link></div></div>;
  if (!head) return <div className="tc-room"><header className="tc-head"><button type="button" className="tc-icon" onClick={() => goBack(nav, '/chat')} aria-label="Back"><Icon name="back" /></button></header><div className="tc-list tc-skel">{[1, 2, 3, 4, 5].map((i) => <div key={i} className={i % 2 ? 'r' : ''} />)}</div></div>;

  const sub = typing.length ? `${head.kind === 'direct' ? '' : `${typing.map((x) => x.name).join(', ')} `}${typing.some((x) => x.recording) ? 'recording audio…' : 'typing…'}`
    : biz ? (head.online ? 'online' : 'Customer')
      : head.kind === 'direct' ? lastSeen(presence || head.presence) || head.about || ''
        : head.kind === 'channel' ? `${head.members.toLocaleString()} follower${head.members === 1 ? '' : 's'}`
          : head.kind === 'business' ? (head.business?.verified ? 'Business account · verified' : 'Business account')
            : head.kind === 'self' ? 'Message yourself' : (head.people || []).map((p) => (p.id === user?.id ? 'You' : nice(p.name).split(' ')[0])).join(', ');
  const call = async (kind) => { try { await startCall(id, kind, nav); } catch (e) { alert(e.message); } };
  const rows = []; let lastDay = '';
  for (const m of msgs) { const d = new Date(m.at).toDateString(); if (d !== lastDay) { rows.push(<div key={`d${d}`} className="tc-day"><span>{dayLabel(m.at)}</span></div>); lastDay = d; } rows.push(<Bubble key={m.id} m={m} group={head.kind === 'group' || head.kind === 'channel'} jump={jump === m.id} onMenu={(x) => setMenu(x)} onReply={(x) => !biz && head.can_post && setReply(x)} onGo={goTo} onView={setView} onRetry={(x) => { pending.current.delete(x.id); setMsgs((o) => o.filter((y) => y.id !== x.id)); sendMsg(x.retry, x.id); }} />); }

  return (
    <div className={`tc-room ${biz ? 'biz' : ''}`}>
      <header className="tc-head">
        <button type="button" className="tc-icon" onClick={() => nav(biz ? '/merchant/chat' : '/chat')} aria-label="Back"><Icon name="back" /></button>
        <button type="button" className="tc-who" onClick={() => !biz && nav(`/chat/${id}/info`)}>
          <Avatar p={{ id: head.other || head.id, name: head.name, photo: head.photo }} size={40} icon={head.kind === 'group' ? 'users' : head.kind === 'channel' ? 'channel' : undefined} />
          <span className="grow"><b>{nice(head.name)} {head.verified && head.kind === 'business' && <Icon name="verified" size={15} />}</b><small className={typing.length ? 'typing' : ''}>{sub}</small></span>
        </button>
        {!biz && ['direct', 'group', 'business'].includes(head.kind) && !head.blocked_me && <>
          {head.kind !== 'business' && <button type="button" className="tc-icon" onClick={() => call('video')} aria-label="Video call"><Icon name="video" /></button>}
          <button type="button" className="tc-icon" onClick={() => call('voice')} aria-label="Voice call"><Icon name="call" /></button>
        </>}
        <button type="button" className="tc-icon" onClick={() => setFind(find === null ? '' : null)} aria-label="Search in chat"><Icon name="search" /></button>
        {biz ? <BizBar head={head} labels={labels} onChange={(x) => setHead({ ...head, ...x })} id={id} /> : <button type="button" className="tc-icon" onClick={() => nav(`/chat/${id}/info`)} aria-label="Chat info"><Icon name="dots" /></button>}
      </header>
      {find !== null && <FindBar id={id} biz={biz} onGo={(mid) => goTo(mid)} onClose={() => setFind(null)} />}
      {pinned.length > 0 && <button type="button" className="tc-pinned" onClick={() => goTo(pinned[0].id)}><Icon name="pinOn" size={16} /><span className="grow">{pinned[0].text}</span>{pinned.length > 1 && <small>+{pinned.length - 1}</small>}</button>}
      {head.disappear_s > 0 && <div className="tc-note"><Icon name="timer" size={14} /> Disappearing messages are on: new messages go after {head.disappear_s === 86400 ? '24 hours' : head.disappear_s === 604800 ? '7 days' : '90 days'}.</div>}

      <div className={`tc-list wall-${prefs.wallpaper || 'default'}`} style={{ '--tc-font': { small: '13.5px', large: '17.5px' }[prefs.font_size] || '15px' }} ref={list} onScroll={onScroll}>
        {more && <button type="button" className="tc-older" onClick={loadOlder}>Older messages</button>}
        {!more && <div className="tc-day info"><span><Icon name="lockSmall" size={12} /> Messages in Ji Chat are private to the people in this chat and are sent over a secure connection.</span></div>}
        {rows}
        {typing.length > 0 && <div className="tc-typing"><i /><i /><i /></div>}
      </div>
      {!atBottom && <button type="button" className="tc-down" onClick={() => { list.current?.scrollTo({ top: 1e9, behavior: 'smooth' }); setNewCount(0); }} aria-label="Go to the newest message">{newCount > 0 && <b>{newCount}</b>}<Icon name="chevron" size={20} /></button>}

      {head.blocked ? <div className="tc-cant">You blocked this person. <button type="button" className="link" onClick={async () => { await api(`/chat/block/${head.other}`, { method: 'POST', body: { on: false } }); setHead({ ...head, blocked: false, can_post: true }); }}>Unblock</button></div>
        : !following && head.kind === 'channel' ? <div className="tc-cant"><button type="button" className="btn btn-primary" onClick={async () => { await api(`/chat/channels/${id}/follow`, { method: 'POST', body: { on: true } }); setFollowing(true); }}>Follow channel</button></div>
          : !head.can_post ? <div className="tc-cant">{head.kind === 'channel' ? 'Only the channel’s admins post here. React with an emoji to show you liked a post.' : head.blocked_me ? 'You cannot reply to this conversation.' : 'Only admins can send messages.'}</div>
            : <Composer key={id} id={id} head={head} biz={biz} quick={quick} reply={reply} edit={edit} onCancel={() => { setReply(null); setEdit(null); }} onSend={sendMsg} onEdit={doEdit} enterSends={prefs.enter_sends} startSheet={sp.get('money') && head.kind === 'direct' ? 'money' : null} />}

      {menu && <MsgMenu m={menu} head={head} biz={biz} onClose={() => setMenu(null)} onReply={() => { setReply(menu); setMenu(null); }} onEdit={() => { setEdit(menu); setMenu(null); }} onChanged={(x) => merge([x])} onGone={(mid) => setMsgs((o) => o.filter((y) => y.id !== mid))} />}
      {view && <Viewer m={view} onClose={() => { if (view.view_once && !view.mine) api(`/chat/messages/${view.id}/opened`, { method: 'POST' }).catch(() => { }); setView(null); }} />}
    </div>
  );
}

// ---------------- one message ----------------
function Bubble({ m, group, jump, onMenu, onReply, onGo, onView, onRetry }) {
  const press = useRef(null), sx = useRef(0), [dx, setDx] = useState(0), nav = useNavigate();
  if (m.kind === 'system') return <div className="tc-day sys"><span>{m.body}</span></div>;
  if (m.kind === 'call') {
    const d = m.data || {}, missed = d.status === 'missed' && !m.mine;
    return <div className={`tc-row ${m.mine ? 'me' : ''}`} id={`m-${m.id}`}><button type="button" className={`tc-b tc-callline ${missed ? 'missed' : ''}`} onClick={() => d.meeting && d.code ? nav(`/chat/meet/${d.code}`) : null}>
      <Icon name={d.kind === 'video' ? 'video' : 'call'} size={20} /><span className="grow"><b>{d.meeting ? 'Meeting' : missed ? `Missed ${d.kind} call` : `${d.kind === 'video' ? 'Video' : 'Voice'} call`}</b><small>{d.status === 'ringing' || d.status === 'live' ? (d.meeting ? 'Tap to join' : 'Ringing…') : d.seconds ? dur(d.seconds) : d.status === 'declined' ? 'Declined' : 'No answer'}</small></span><small className="tc-t">{clock(m.at)}</small></button></div>;
  }
  const start = (e) => { sx.current = e.touches?.[0]?.clientX ?? 0; press.current = setTimeout(() => { navigator.vibrate?.(15); onMenu(m); }, 480); };
  const move = (e) => { const x = (e.touches?.[0]?.clientX ?? 0) - sx.current; if (Math.abs(x) > 8) clearTimeout(press.current); if (x > 0 && !m.deleted) setDx(Math.min(x, 80)); };
  const end = () => { clearTimeout(press.current); if (dx > 60) onReply(m); setDx(0); };
  const media = m.media || [], pics = media.filter((x) => x.type === 'image' || x.type === 'video'), big = m.kind === 'text' && onlyEmoji(m.body);
  const fromName = m.from?.staff ? `${nice(m.from.name)} · ${nice(m.from.staff)}` : nice(m.from?.name);
  return (
    <div className={`tc-row ${m.mine ? 'me' : ''} ${jump ? 'jump' : ''}`} id={`m-${m.id}`} onTouchStart={start} onTouchMove={move} onTouchEnd={end} onContextMenu={(e) => { e.preventDefault(); onMenu(m); }} style={dx ? { transform: `translateX(${dx}px)` } : undefined}>
      {dx > 20 && <span className="tc-swipe"><Icon name="reply" size={18} /></span>}
      <div className={`tc-b ${big ? 'big' : ''} ${pics.length && !m.body ? 'pic' : ''} ${m.deleted ? 'gone' : ''} ${m.failed ? 'failed' : ''}`}>
        {group && !m.mine && <b className="tc-from" style={{ color: `hsl(${[...String(m.from?.id || m.from?.name)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360} 60% 38%)` }}>{fromName}</b>}
        {m.forwarded > 0 && !m.deleted && <span className="tc-fwd"><Icon name="forward" size={13} /> {m.forwarded >= 5 ? 'Forwarded many times' : 'Forwarded'}</span>}
        {m.reply && <button type="button" className="tc-quote" onClick={() => onGo(m.reply.id)}><b>{m.reply.mine ? 'You' : nice(m.reply.from)}</b><span>{m.reply.body}</span>{m.reply.thumb && <img src={m.reply.thumb} alt="" />}</button>}
        {m.deleted ? <i className="tc-gone"><Icon name="close" size={14} /> {m.mine ? 'You deleted this message' : m.data?.by_admin ? `Deleted by ${nice(m.data.by_admin)}` : 'This message was deleted'}</i> : <>
          {m.view_once && !m.mine ? <button type="button" className="tc-once" onClick={() => !m.opened && onView(m)}><Icon name="timer" size={18} /> {m.opened ? 'Opened' : m.kind === 'voice' ? 'Voice message · view once' : 'Photo · view once'}</button> : <>
            {pics.length > 0 && <div className={`tc-pics n${Math.min(pics.length, 4)}`}>{pics.slice(0, 4).map((p, i) => <button key={p.url} type="button" onClick={() => onView({ ...m, index: i })}>{p.type === 'video' ? <><video src={p.url} preload="metadata" muted playsInline /><span className="tc-play"><Icon name="play" size={22} /></span></> : <img src={p.url} alt="" loading="lazy" />}{i === 3 && pics.length > 4 && <span className="tc-more">+{pics.length - 4}</span>}</button>)}</div>}
            {(m.kind === 'voice' || m.kind === 'audio') && media[0] && <>{m.data?.voicemail && <small className="tc-vm"><Icon name="mic" size={13} /> Voicemail</small>}<Voice src={media[0].url} d={media[0].dur} mine={m.mine} photo={m.kind === 'voice' && !m.mine ? m.from : undefined} /></>}
            {m.kind === 'file' && media.map((f) => <a key={f.url} className="tc-file" href={f.url} target="_blank" rel="noopener noreferrer" download={f.name}><span className="tc-file-ico">{(f.name?.split('.').pop() || 'file').slice(0, 4).toUpperCase()}</span><span className="grow"><b>{f.name || 'Document'}</b><small>{size(f.size)}</small></span><Icon name="upload" size={18} className="down" /></a>)}
            {m.kind === 'location' && m.data && <a className="tc-loc" href={`https://www.openstreetmap.org/?mlat=${m.data.lat}&mlon=${m.data.lng}#map=17/${m.data.lat}/${m.data.lng}`} target="_blank" rel="noopener noreferrer"><span className="tc-map" style={{ backgroundImage: `url(https://staticmap.openstreetmap.de/staticmap.php?center=${m.data.lat},${m.data.lng}&zoom=16&size=320x160&markers=${m.data.lat},${m.data.lng},red-pushpin)` }}><Icon name="mapPin" size={28} /></span><b>{m.data.live_until && m.data.live_until > Date.now() ? `Live location · until ${clock(m.data.live_until)}` : m.data.name || 'Location'}</b><small>Open in map</small></a>}
            {m.kind === 'contact' && m.data && <div className="tc-contact"><Avatar p={{ name: m.data.name }} size={40} /><span className="grow"><b>{m.data.name}</b><small>{m.data.phone}</small></span>{m.data.user_id ? <button type="button" className="btn btn-small btn-ghost" onClick={async () => { const r = await api('/chat/direct', { method: 'POST', body: { userId: m.data.user_id } }); nav(`/chat/${r.id}`); }}>Message</button> : <a className="btn btn-small btn-ghost" href={`tel:${m.data.phone}`}>Call</a>}</div>}
            {m.kind === 'poll' && m.poll && <Poll m={m} />}
            {m.kind === 'money' && m.data && <div className="tc-money"><span className="tc-money-ico"><Icon name="wallet" size={22} /></span><span className="grow"><b>{kes(m.data.cents / 100)}</b><small>{m.mine ? `Sent to ${nice(m.data.to)}` : 'Sent to you'} · Jamii Wallet</small></span></div>}
            {(m.kind === 'product' || m.kind === 'event') && m.data && <Link className="tc-product" to={m.data.link || '#'}>{m.data.image && <img src={m.data.image} alt="" />}<span><b>{m.data.title}</b>{m.data.price ? <small>{kes(m.data.price)}</small> : null}<small className="link">{m.kind === 'event' ? 'See the event' : 'See and buy'}</small></span></Link>}
            {m.body && <div className={`tc-text ${big ? 'big' : ''}`}><Rich text={m.body} /></div>}
          </>}
        </>}
        <span className="tc-meta">{m.starred && <Icon name="star" size={11} />}{m.pinned && <Icon name="pinOn" size={11} />}{m.expires_at && <Icon name="timer" size={11} />}{m.edited && <em>edited</em>}{m.scheduled && <em>scheduled · </em>}<span>{clock(m.at)}</span>{m.mine && (m.sending ? <Icon name="clock" size={12} /> : <Ticks t={m.ticks} />)}</span>
        {m.failed && <button type="button" className="tc-retry" onClick={() => onRetry(m)}><Icon name="alert" size={14} /> Not sent. Tap to try again</button>}
        {!m.deleted && !m.sending && !touch() && <button type="button" className="tc-caret" aria-label="Message menu" onClick={() => onMenu(m)}><Icon name="chevron" size={14} /></button>}
      </div>
      {m.reactions?.length > 0 && <button type="button" className="tc-reacts" onClick={() => onMenu(m)}>{m.reactions.slice(0, 4).map((r) => <span key={r.emoji} className={r.mine ? 'mine' : ''}>{r.emoji}</span>)}{m.reactions.reduce((a, r) => a + r.count, 0) > 1 && <small>{m.reactions.reduce((a, r) => a + r.count, 0)}</small>}</button>}
    </div>
  );
}

function Poll({ m }) {
  const [p, setP] = useState(m.poll), [who, setWho] = useState(null);
  useEffect(() => setP(m.poll), [m.poll]);
  const vote = async (i) => {
    const mine = p.options.map((o, k) => (o.mine ? k : -1)).filter((k) => k >= 0), next = p.multi ? (mine.includes(i) ? mine.filter((k) => k !== i) : [...mine, i]) : mine.includes(i) ? [] : [i];
    setP({ ...p, options: p.options.map((o, k) => ({ ...o, mine: next.includes(k), votes: o.votes + (next.includes(k) ? 1 : 0) - (o.mine ? 1 : 0) })) });
    try { await api(`/chat/messages/${m.id}/vote`, { method: 'POST', body: { options: next } }); } catch { /* the next update corrects it */ }
  };
  const top = Math.max(1, ...p.options.map((o) => o.votes));
  return <div className="tc-poll"><b>{p.question}</b><small>{p.multi ? 'Pick one or more' : 'Pick one'}</small>
    {p.options.map((o, i) => <button key={i} type="button" className={o.mine ? 'on' : ''} onClick={() => vote(i)}><span className="tc-poll-dot">{o.mine && <Icon name="tick" size={12} />}</span><span className="grow">{o.text}<i style={{ width: `${(o.votes / top) * 100}%` }} /></span><small>{o.votes}</small></button>)}
    <button type="button" className="link small" onClick={async () => setWho((await api(`/chat/messages/${m.id}/votes`)).options)}>See votes</button>
    {who && <Sheet title={p.question} onClose={() => setWho(null)}>{who.map((o) => <div key={o.text} className="tc-votes"><b>{o.text} · {o.people.length}</b>{o.people.map((x) => <div key={x.id} className="tc-person"><Avatar p={x} size={32} /><span>{nice(x.name)}</span></div>)}</div>)}</Sheet>}
  </div>;
}

// ---------------- long-press menu ----------------
function MsgMenu({ m, head, biz, onClose, onReply, onEdit, onChanged, onGone }) {
  const nav = useNavigate(), [mode, setMode] = useState('main'), [info, setInfo] = useState(null), [pick, setPick] = useState(null);
  const act = async (fn) => { try { await fn(); } catch (e) { alert(e.message); } };
  const canEveryone = (m.mine && Date.now() - m.at < 2 * 864e5) || (head.admin && head.kind !== 'direct');
  const react = (emoji) => act(async () => { const mineR = m.reactions.find((r) => r.mine); await api(`/chat/messages/${m.id}/react`, { method: 'POST', body: { emoji: mineR?.emoji === emoji ? null : emoji } }); onChanged({ ...m, reactions: [...m.reactions.filter((r) => !r.mine || r.count > 1).map((r) => (r.mine ? { ...r, count: r.count - 1, mine: false } : r)), ...(mineR?.emoji === emoji ? [] : [{ emoji, count: 1, mine: true }])] }); onClose(); });
  if (mode === 'emoji') return <div className="tc-menu-bg" onClick={onClose}><div onClick={(e) => e.stopPropagation()}><EmojiPicker onPick={react} onClose={onClose} /></div></div>;
  if (mode === 'forward') return <Forward m={m} onClose={onClose} />;
  if (mode === 'remind') return <RemindSheet message={m} onClose={onClose} />;
  return (
    <div className="tc-menu-bg" onClick={onClose} role="presentation">
      <div className="tc-menu" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Message">
        {!biz && head.kind !== 'business-staff' && <div className="tc-quick">{QUICK.map((e) => <button key={e} type="button" className={m.reactions?.some((r) => r.mine && r.emoji === e) ? 'on' : ''} onClick={() => react(e)}>{e}</button>)}<button type="button" onClick={() => setMode('emoji')} aria-label="More emoji"><Icon name="plus" size={20} /></button></div>}
        {mode === 'info' && info ? <div className="tc-info-list">
          {[['Read', info.read, 'ticks'], ['Delivered', info.got, 'ticks'], ['Waiting', info.waiting, 'tick']].map(([t, l, ic]) => l.length > 0 && <div key={t}><b><Icon name={ic} size={14} /> {t}</b>{l.map((x) => <div key={x.id} className="tc-person"><Avatar p={x} size={30} /><span>{nice(x.name)}</span></div>)}</div>)}
          {!info.read.length && !info.got.length && !info.waiting.length && <p className="small muted">Nobody else is in this chat yet.</p>}
        </div> : <div className="tc-acts">
          {head.can_post && <button type="button" onClick={onReply}><Icon name="reply" size={20} />Reply</button>}
          {m.body && <button type="button" onClick={() => { copyText(m.body); onClose(); }}><Icon name="copy" size={20} />Copy</button>}
          {!biz && !['money', 'call'].includes(m.kind) && !m.view_once && <button type="button" onClick={() => setMode('forward')}><Icon name="forward" size={20} />Forward</button>}
          {!biz && <button type="button" onClick={() => act(async () => { await api(`/chat/messages/${m.id}/star`, { method: 'POST', body: { on: !m.starred } }); onChanged({ ...m, starred: !m.starred }); onClose(); })}><Icon name="star" size={20} />{m.starred ? 'Unstar' : 'Star'}</button>}
          {!biz && <button type="button" onClick={() => setPick('pin')}><Icon name="pinOn" size={20} />{m.pinned ? 'Unpin' : 'Pin'}</button>}
          {!biz && !m.sending && !m.deleted && <button type="button" onClick={() => setMode('remind')}><Icon name="clock" size={20} />Remind me</button>}
          {m.mine && ['text', 'image', 'video', 'file'].includes(m.kind) && (Date.now() - m.at < 15 * 60_000 || m.scheduled) && !biz && <button type="button" onClick={onEdit}><Icon name="edit" size={20} />Edit</button>}
          {m.mine && !biz && head.kind !== 'self' && <button type="button" onClick={() => act(async () => { setInfo(await api(`/chat/messages/${m.id}/info`)); setMode('info'); })}><Icon name="info" size={20} />Info</button>}
          {m.media?.[0] && <a href={m.media[0].url} download target="_blank" rel="noopener noreferrer" onClick={onClose}><Icon name="upload" size={20} className="down" />Save</a>}
          {m.body && navigator.share && <button type="button" onClick={() => { navigator.share({ text: m.body }).catch(() => { }); onClose(); }}><Icon name="share" size={20} />Share</button>}
          {!biz && <button type="button" className="bad" onClick={() => setPick('delete')}><Icon name="trash" size={20} />Delete</button>}
          {!m.mine && !biz && head.kind === 'group' && !m.deleted && <button type="button" onClick={() => act(async () => { const why = prompt('What is wrong with it? The group admins see this.'); if (why === null) return; await api(`/chat/messages/${m.id}/flag`, { method: 'POST', body: { why: why || undefined } }); onClose(); })}><Icon name="flag" size={20} />Tell the admins</button>}
          {!m.mine && !biz && head.kind === 'group' && m.from?.id && <button type="button" onClick={async () => { const r = await api('/chat/direct', { method: 'POST', body: { userId: m.from.id } }); nav(`/chat/${r.id}`); }}><Icon name="message" size={20} />Message {nice(m.from.name).split(' ')[0]}</button>}
        </div>}
        {pick === 'delete' && <div className="tc-confirm"><b>Delete message?</b>
          {canEveryone && <button type="button" className="bad" onClick={() => act(async () => { await api(`/chat/messages/${m.id}?forAll=1`, { method: 'DELETE' }); onChanged({ ...m, deleted: true, body: null, media: [] }); onClose(); })}>Delete for everyone</button>}
          <button type="button" onClick={() => act(async () => { await api(`/chat/messages/${m.id}`, { method: 'DELETE' }); onGone(m.id); onClose(); })}>Delete for me</button>
          <button type="button" onClick={() => setPick(null)}>Cancel</button></div>}
        {pick === 'pin' && <div className="tc-confirm"><b>{m.pinned ? 'Unpin this message?' : 'Keep it pinned for'}</b>
          {m.pinned ? <button type="button" onClick={() => act(async () => { await api(`/chat/messages/${m.id}/pin`, { method: 'POST', body: { hours: 0 } }); onChanged({ ...m, pinned: false }); onClose(); })}>Unpin</button>
            : [[24, '24 hours'], [168, '7 days'], [720, '30 days']].map(([h, l]) => <button key={h} type="button" onClick={() => act(async () => { await api(`/chat/messages/${m.id}/pin`, { method: 'POST', body: { hours: h } }); onChanged({ ...m, pinned: true }); onClose(); })}>{l}</button>)}
          <button type="button" onClick={() => setPick(null)}>Cancel</button></div>}
      </div>
    </div>
  );
}

function Forward({ m, onClose }) {
  const [chats, setChats] = useState([]), [q, setQ] = useState(''), [on, setOn] = useState([]), [busy, setBusy] = useState(false), [note, setNote] = useState('');
  useEffect(() => { api('/chat/inbox').then((r) => setChats(r.items.filter((c) => c.kind !== 'channel' || c.role !== 'follower'))).catch(() => { }); }, []);
  const send = async () => { setBusy(true); try { const r = await api(`/chat/messages/${m.id}/forward`, { method: 'POST', body: { chatIds: on, note: note || undefined } }); onClose(); if (r.often) alert('This message has been forwarded many times. Check it is true before you share it further.'); } catch (e) { alert(e.message); setBusy(false); } };
  return <Sheet title="Forward to…" onClose={onClose}>
    <input className="tc-search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="tc-pick">{chats.filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase())).map((c) => <label key={c.id} className="tc-person"><input type="checkbox" checked={on.includes(c.id)} disabled={!on.includes(c.id) && on.length >= 5} onChange={(e) => setOn(e.target.checked ? [...on, c.id] : on.filter((x) => x !== c.id))} /><Avatar p={{ id: c.other || c.id, name: c.name, photo: c.photo }} size={36} icon={c.kind === 'group' ? 'users' : undefined} /><span>{nice(c.name)}</span></label>)}</div>
    {on.length > 0 && <div className="tc-fwd-send"><input placeholder="Add a message (optional)" value={note} onChange={(e) => setNote(e.target.value)} /><button type="button" className="btn btn-primary" disabled={busy} onClick={send}>Send to {on.length}</button></div>}
    <p className="small muted">You can forward to up to 5 chats at a time.</p>
  </Sheet>;
}

// ---------------- photo / video viewer ----------------
function Viewer({ m, onClose }) {
  const pics = (m.media || []).filter((x) => x.type === 'image' || x.type === 'video'), [i, setI] = useState(m.index || 0), p = pics[i];
  useEffect(() => { const k = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') setI((x) => Math.min(pics.length - 1, x + 1)); if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1)); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [pics.length, onClose]);
  if (!p) return null;
  return <div className="tc-viewer" role="dialog" aria-label="Photo">
    <header><button type="button" className="tc-icon" onClick={onClose} aria-label="Close"><Icon name="back" /></button><span className="grow"><b>{m.mine ? 'You' : nice(m.from?.name)}</b><small>{dayLabel(m.at)}, {clock(m.at)}</small></span>{!m.view_once && <a className="tc-icon" href={p.url} download target="_blank" rel="noopener noreferrer" aria-label="Save"><Icon name="upload" className="down" /></a>}</header>
    <div className="tc-viewer-body" onClick={onClose}>{p.type === 'video' ? <video src={p.url} controls autoPlay playsInline onClick={(e) => e.stopPropagation()} /> : <img src={p.url} alt="" onClick={(e) => e.stopPropagation()} />}</div>
    {pics.length > 1 && <footer>{pics.map((x, k) => <button key={x.url} type="button" className={k === i ? 'on' : ''} onClick={() => setI(k)}>{x.type === 'video' ? <Icon name="play" size={16} /> : <img src={x.url} alt="" />}</button>)}</footer>}
    {m.body && <p className="tc-viewer-cap">{m.body}</p>}
    {m.view_once && <p className="tc-viewer-cap small">View once: it closes for good when you leave.</p>}
  </div>;
}

// ---------------- search in this chat ----------------
function FindBar({ id, biz, onGo, onClose }) {
  const [q, setQ] = useState(''), [hits, setHits] = useState(null);
  useEffect(() => { if (q.trim().length < 2 || biz) { setHits(null); return undefined; } const t = setTimeout(() => api(`/chat/${id}/search?q=${encodeURIComponent(q.trim())}`).then((r) => setHits(r.items)).catch(() => setHits([])), 300); return () => clearTimeout(t); }, [q, id, biz]);
  return <div className="tc-find"><input autoFocus placeholder="Search in this chat" value={q} onChange={(e) => setQ(e.target.value)} /><button type="button" className="tc-icon" onClick={onClose} aria-label="Close search"><Icon name="close" /></button>
    {hits && <div className="tc-find-hits">{hits.length ? hits.map((h) => <button key={h.id} type="button" onClick={() => { onGo(h.id); onClose(); }}><b>{nice(h.from)}</b><span>{h.body}</span><small>{dayLabel(h.at)}</small></button>) : <p className="small muted">No messages found</p>}</div>}
  </div>;
}

// ---------------- business staff bar ----------------
function BizBar({ head, labels, onChange, id }) {
  const [open, setOpen] = useState(false);
  const set = async (x) => { try { await api(`/chat/biz/${id}/state`, { method: 'POST', body: x }); onChange(x); } catch (e) { alert(e.message); } setOpen(false); };
  return <>
    <button type="button" className="tc-icon" onClick={() => setOpen(!open)} aria-label="Label, assign, close"><Icon name="tag" /></button>
    {open && <div className="tc-pop">
      <b>Label</b><div className="chips">{labels.map((l) => <button key={l} type="button" className={`chip ${head.label === l ? 'on' : ''}`} onClick={() => set({ label: head.label === l ? null : l })}>{l}</button>)}</div>
      <button type="button" onClick={() => set({ closed: !head.closed })}><Icon name={head.closed ? 'chat' : 'check'} size={18} /> {head.closed ? 'Open the chat again' : 'Mark as done'}</button>
      <button type="button" onClick={() => set({ assignee: null })}><Icon name="users" size={18} /> Give back to the team</button>
    </div>}
  </>;
}

// ---------------- the message box ----------------
function Composer({ id, head, biz, quick, reply, edit, onCancel, onSend, onEdit, enterSends: enterPref, startSheet }) {
  const [text, setText] = useState(() => { try { return localStorage.getItem(draftKey(id)) || ''; } catch { return ''; } });
  const [emoji, setEmoji] = useState(false), [attach, setAttach] = useState(false), [sheet, setSheet] = useState(startSheet || null), [files, setFiles] = useState(null), [busy, setBusy] = useState(false), [mentions, setMentions] = useState([]);
  const ta = useRef(null), typed = useRef(0), rec = useRecorder(), photos = useRef(null), camera = useRef(null), docs = useRef(null), enterSends = enterPref ?? !touch();
  useEffect(() => { if (edit) { setText(edit.body || ''); ta.current?.focus(); } }, [edit]);
  useEffect(() => { if (reply) ta.current?.focus(); }, [reply]);
  useEffect(() => { if (edit) return; try { if (text) localStorage.setItem(draftKey(id), text); else localStorage.removeItem(draftKey(id)); } catch { /* private mode */ } }, [text, id, edit]);
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 140)}px`; } }, [text]);
  const ping = (on, recording) => { if (biz) return; api(`/chat/${id}/typing`, { method: 'POST', body: { on, recording } }).catch(() => { }); };
  const change = (v) => { setText(v); if (Date.now() - typed.current > 3000 && v) { typed.current = Date.now(); ping(true); } };
  const word = text.split(/\s/).pop() || '', mentionQ = head.kind === 'group' && word.startsWith('@') ? word.slice(1).toLowerCase() : null;
  const people = mentionQ !== null ? (head.people || []).filter((p) => nice(p.name).toLowerCase().includes(mentionQ)).slice(0, 6) : [];
  const slash = biz && text.startsWith('/') ? quick.filter((x) => x.short.toLowerCase().startsWith(text.slice(1).toLowerCase())).slice(0, 6) : [];
  const send = async (sendAt) => {
    const body = text.trim(); if (!body) return;
    if (edit) { onEdit(body); setText(''); return; }
    setText(''); ping(false);
    await onSend({ kind: 'text', body, mentions: mentions.filter((m) => body.includes(`@${nice(m.name).split(' ')[0]}`)).map((m) => m.id), sendAt });
    setMentions([]);
  };
  const pickFiles = (list, kind) => { const arr = [...(list || [])].slice(0, 30); if (!arr.length) return; if (arr.some((f) => f.size > MAXF)) { alert('Each file can be up to 500 MB (photos 30 MB, documents 100 MB)'); return; } setFiles({ list: arr, kind, caption: '', once: false }); setAttach(false); };
  const sendFiles = async () => {
    const f = files; setFiles(null); setBusy(true);
    try {
      const up = []; for (const x of f.list) { const r = await uploadMedia(x); up.push({ url: r.url, type: r.type === 'video' ? 'video' : r.type === 'image' ? 'image' : r.type, name: x.name, size: x.size }); }
      if (f.kind === 'file') await onSend({ kind: 'file', media: up, body: f.caption || undefined });
      else if (up.every((x) => x.type === 'image' || x.type === 'video')) await onSend({ kind: up.some((x) => x.type === 'video') && up.length === 1 ? 'video' : 'image', media: up, body: f.caption || undefined, viewOnce: f.once || undefined });
      else for (const u of up) await onSend({ kind: u.type === 'audio' ? 'audio' : 'file', media: [u] });
    } catch (e) { alert(e.message); }
    setBusy(false);
  };
  const voice = async () => {
    if (!rec.on) { try { await rec.start(); ping(true, true); } catch { alert('Allow the microphone to record a voice note'); } return; }
    const v = await rec.send(); ping(false); if (!v) return;
    setBusy(true); try { const r = await uploadMedia(v.file); await onSend({ kind: 'voice', media: [{ url: r.url, type: 'audio', dur: Math.round(v.dur), size: v.file.size }] }); } catch (e) { alert(e.message); } setBusy(false);
  };
  const ATTACH = [
    ['image', 'Photos & videos', '#7C3AED', () => photos.current?.click()],
    ['camera', 'Camera', '#DB2777', () => camera.current?.click()],
    ['doc', 'Document', '#2563EB', () => docs.current?.click()],
    ['mapPin', 'Location', '#0EA371', () => setSheet('location')],
    ['contact', 'Contact', '#0E7490', () => setSheet('contact')],
    ['poll', 'Poll', '#CA8A04', () => setSheet('poll')],
    ...(head.kind === 'direct' && !biz ? [['wallet', 'Send money', '#15803D', () => setSheet('money')]] : []),
    ...(biz ? [['bag', 'Product', '#EA580C', () => setSheet('product')]] : []),
    ['clock', 'Schedule', '#475569', () => setSheet('schedule')],
  ];
  return (
    <footer className="tc-compose">
      {(reply || edit) && <div className="tc-replying"><span className="grow"><b>{edit ? 'Edit message' : reply.mine ? 'Replying to yourself' : `Replying to ${nice(reply.from?.name)}`}</b><small>{(edit || reply).body || (edit || reply).kind}</small></span><button type="button" className="tc-icon" onClick={() => { onCancel(); if (edit) setText(''); }} aria-label="Cancel"><Icon name="close" size={18} /></button></div>}
      {people.length > 0 && <div className="tc-suggest">{people.map((p) => <button key={p.id} type="button" onClick={() => { setText(text.slice(0, text.length - word.length) + `@${nice(p.name).split(' ')[0]} `); setMentions([...mentions, p]); ta.current?.focus(); }}><Avatar p={p} size={28} /><span>{nice(p.name)}</span></button>)}</div>}
      {slash.length > 0 && <div className="tc-suggest">{slash.map((x) => <button key={x.short} type="button" onClick={() => { setText(x.text); ta.current?.focus(); }}><b>/{x.short}</b><span>{x.text}</span></button>)}</div>}
      {emoji && <EmojiPicker onPick={(e) => { setText((t) => t + e); }} onClose={() => setEmoji(false)} />}
      {attach && <div className="tc-attach">{ATTACH.map(([ic, l, c, f]) => <button key={l} type="button" onClick={() => { setAttach(false); f(); }}><span style={{ background: c }}><Icon name={ic} size={22} /></span>{l}</button>)}</div>}
      {rec.on ? <div className="tc-recording">
        <button type="button" className="tc-icon bad" onClick={() => { rec.cancel(); ping(false); }} aria-label="Delete recording"><Icon name="trash" /></button>
        <span className="tc-rec-dot" /><span>{dur(rec.secs)}</span><span className="tc-rec-wave">{rec.wave.map((h, i) => <i key={i} style={{ height: `${10 + h * 90}%` }} />)}</span>
        <button type="button" className="tc-send" onClick={voice} aria-label="Send voice note"><Icon name="send" size={22} /></button>
      </div> : <div className="tc-bar">
        <div className="tc-input">
          <button type="button" className="tc-icon" onClick={() => { setEmoji(!emoji); setAttach(false); }} aria-label="Emoji"><Icon name="smile" /></button>
          <textarea ref={ta} rows={1} value={text} placeholder={biz ? 'Reply as the business (type / for quick replies)' : 'Message'} onChange={(e) => change(e.target.value)} onBlur={() => ping(false)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && enterSends) { e.preventDefault(); send(); } }} onPaste={(e) => { const f = [...(e.clipboardData?.files || [])]; if (f.length) { e.preventDefault(); pickFiles(f, 'media'); } }} aria-label="Message" />
          {!edit && <button type="button" className="tc-icon" onClick={() => { setAttach(!attach); setEmoji(false); }} aria-label="Attach"><Icon name="clip" /></button>}
          {!edit && !text && <button type="button" className="tc-icon" onClick={() => camera.current?.click()} aria-label="Camera"><Icon name="camera" /></button>}
        </div>
        {text.trim() || edit ? <button type="button" className="tc-send" onClick={() => send()} disabled={busy} aria-label="Send"><Icon name={edit ? 'tick' : 'send'} size={22} /></button>
          : <button type="button" className="tc-send" onClick={voice} disabled={busy} aria-label="Record a voice note">{busy ? <span className="spinner" /> : <Icon name="mic" size={22} />}</button>}
      </div>}
      <input ref={photos} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { pickFiles(e.target.files, 'media'); e.target.value = ''; }} />
      <input ref={camera} type="file" accept="image/*,video/*" capture="environment" hidden onChange={(e) => { pickFiles(e.target.files, 'media'); e.target.value = ''; }} />
      <input ref={docs} type="file" multiple hidden onChange={(e) => { pickFiles(e.target.files, 'file'); e.target.value = ''; }} />
      {files && <Sheet title={files.kind === 'file' ? `Send ${files.list.length} document${files.list.length > 1 ? 's' : ''}` : `Send ${files.list.length} item${files.list.length > 1 ? 's' : ''}`} onClose={() => setFiles(null)}>
        <div className="tc-preview">{files.list.map((f) => <div key={f.name + f.size}>{f.type.startsWith('image/') ? <img src={URL.createObjectURL(f)} alt="" /> : f.type.startsWith('video/') ? <video src={URL.createObjectURL(f)} muted /> : <span className="tc-file-ico">{(f.name.split('.').pop() || '').slice(0, 4).toUpperCase()}</span>}<small>{f.name} · {size(f.size)}</small></div>)}</div>
        <input className="tc-search" placeholder="Add a caption…" value={files.caption} onChange={(e) => setFiles({ ...files, caption: e.target.value })} />
        {files.kind !== 'file' && !biz && <label className="check"><input type="checkbox" checked={files.once} onChange={(e) => setFiles({ ...files, once: e.target.checked })} /> View once (opens one time only)</label>}
        <button type="button" className="btn btn-primary btn-lg" onClick={sendFiles}>Send</button>
      </Sheet>}
      {sheet === 'location' && <LocationSheet onClose={() => setSheet(null)} onSend={(data) => { setSheet(null); onSend({ kind: 'location', data }); }} />}
      {sheet === 'contact' && <ContactSheet onClose={() => setSheet(null)} onSend={(data) => { setSheet(null); onSend({ kind: 'contact', data }); }} />}
      {sheet === 'poll' && <PollSheet onClose={() => setSheet(null)} onSend={(data) => { setSheet(null); onSend({ kind: 'poll', data }); }} />}
      {sheet === 'product' && <ProductSheet onClose={() => setSheet(null)} onSend={(data) => { setSheet(null); onSend({ kind: 'product', data }); }} />}
      {sheet === 'money' && <MoneySheet id={id} name={head.name} onClose={() => setSheet(null)} />}
      {sheet === 'schedule' && <Sheet title="Schedule a message" onClose={() => setSheet(null)}><ScheduleForm text={text} onSend={async (t, at) => { setSheet(null); setText(''); await onSend({ kind: 'text', body: t, sendAt: at }); }} /></Sheet>}
    </footer>
  );
}

function ScheduleForm({ text, onSend }) {
  const soon = new Date(Date.now() + 3600_000); soon.setMinutes(0, 0, 0);
  const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const [t, setT] = useState(text), [at, setAt] = useState(local(soon));
  return <div className="stack"><textarea className="tc-search" rows={3} value={t} onChange={(e) => setT(e.target.value)} placeholder="Your message" /><label className="field"><span>Send on</span><input type="datetime-local" value={at} min={local(new Date())} onChange={(e) => setAt(e.target.value)} /></label>
    <button type="button" className="btn btn-primary" disabled={!t.trim() || new Date(at).getTime() < Date.now() + 60_000} onClick={() => onSend(t.trim(), new Date(at).getTime())}>Schedule</button><p className="small muted">It shows here as “scheduled” and goes out by itself. You can edit or delete it until then.</p></div>;
}

function LocationSheet({ onClose, onSend }) {
  const [pos, setPos] = useState(null), [err, setErr] = useState(''), [name, setName] = useState('');
  useEffect(() => { navigator.geolocation?.getCurrentPosition((p) => setPos({ lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) }), () => setErr('Allow location to share where you are'), { enableHighAccuracy: true, timeout: 15000 }); }, []);
  return <Sheet title="Share location" onClose={onClose}>
    {err && <p className="bad-text small">{err}</p>}
    {!pos && !err && <p className="small muted">Finding where you are…</p>}
    {pos && <><div className="cs-hold"><Gate kind="map" from="OpenStreetMap"><div className="tc-map big" style={{ minHeight: 190, backgroundImage: `url(https://staticmap.openstreetmap.de/staticmap.php?center=${pos.lat},${pos.lng}&zoom=16&size=600x240&markers=${pos.lat},${pos.lng},red-pushpin)` }}><Icon name="mapPin" size={32} /></div></Gate></div>
      <p className="small muted">Accurate to about {pos.acc} m</p>
      <input className="tc-search" placeholder="Name this place (optional)" value={name} onChange={(e) => setName(e.target.value)} />
      <button type="button" className="btn btn-primary" onClick={() => onSend({ ...pos, name })}><Icon name="mapPin" size={18} /> Send my current location</button>
      <div className="tc-live"><b>Share live location for</b>{[[15, '15 minutes'], [60, '1 hour'], [480, '8 hours']].map(([m, l]) => <button key={m} type="button" className="btn btn-ghost btn-small" onClick={() => onSend({ ...pos, name: name || 'Live location', live_until: Date.now() + m * 60_000 })}>{l}</button>)}</div></>}
  </Sheet>;
}

function ContactSheet({ onClose, onSend }) {
  const [q, setQ] = useState(''), [list, setList] = useState([]), [phone, setPhone] = useState(''), [name, setName] = useState('');
  useEffect(() => { const t = setTimeout(() => api(`/chat/people?q=${encodeURIComponent(q)}`).then((r) => setList(r.items)).catch(() => { }), 200); return () => clearTimeout(t); }, [q]);
  const fromPhone = async () => {
    if ('contacts' in navigator && navigator.contacts?.select) { try { const [c] = await navigator.contacts.select(['name', 'tel'], { multiple: false }); if (c) onSend({ name: c.name?.[0] || '', phone: c.tel?.[0] || '' }); } catch { /* cancelled */ } }
  };
  return <Sheet title="Share a contact" onClose={onClose}>
    {'contacts' in navigator && <button type="button" className="btn btn-ghost" onClick={fromPhone}><Icon name="contact" size={18} /> From my phone’s contacts</button>}
    <input className="tc-search" placeholder="Search people on Jamii" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="tc-pick">{list.map((p) => <button key={p.id} type="button" className="tc-person" onClick={() => onSend({ name: nice(p.name), phone: p.phone ? `+${p.phone}` : '', user_id: p.id })}><Avatar p={p} size={34} /><span>{nice(p.name)}</span></button>)}</div>
    <div className="tc-or">or type one</div><input className="tc-search" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} /><input className="tc-search" placeholder="Phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
    <button type="button" className="btn btn-primary" disabled={!name || phone.length < 9} onClick={() => onSend({ name, phone })}>Send</button>
  </Sheet>;
}

function PollSheet({ onClose, onSend }) {
  const [q, setQ] = useState(''), [opts, setOpts] = useState(['', '']), [multi, setMulti] = useState(false);
  const ok = q.trim() && opts.filter((o) => o.trim()).length >= 2;
  return <Sheet title="Create poll" onClose={onClose}>
    <input className="tc-search" placeholder="Ask a question" value={q} onChange={(e) => setQ(e.target.value)} maxLength={255} />
    {opts.map((o, i) => <input key={i} className="tc-search" placeholder={`Option ${i + 1}`} value={o} maxLength={100} onChange={(e) => { const n = [...opts]; n[i] = e.target.value; if (i === n.length - 1 && e.target.value && n.length < 12) n.push(''); setOpts(n); }} />)}
    <label className="check"><input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} /> Allow more than one answer</label>
    <button type="button" className="btn btn-primary" disabled={!ok} onClick={() => onSend({ question: q.trim(), options: opts.filter((o) => o.trim()), multi })}>Send poll</button>
  </Sheet>;
}

function ProductSheet({ onClose, onSend }) {
  const [f, setF] = useState({ title: '', price: '', link: '' });
  return <Sheet title="Send a product" onClose={onClose}>
    <input className="tc-search" placeholder="Product name" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
    <input className="tc-search" placeholder="Price (KES)" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} />
    <input className="tc-search" placeholder="Jamii link, e.g. /s/my-shop or /market/item/…" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} />
    <button type="button" className="btn btn-primary" disabled={!f.title} onClick={() => onSend({ title: f.title, price: Number(f.price) || undefined, link: f.link.startsWith('/') ? f.link : undefined })}>Send</button>
  </Sheet>;
}

function MoneySheet({ id, name, onClose }) {
  const [amount, setAmount] = useState(''), [note, setNote] = useState(''), [step, setStep] = useState('amount'), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const pay = async (pin) => { setBusy(true); setErr(''); try { await api(`/chat/${id}/money`, { method: 'POST', body: { amount: Number(amount), pin, note: note || undefined } }); onClose(); } catch (e) { setErr(e.message); } setBusy(false); };
  return <Sheet title={`Send money to ${nice(name)}`} onClose={onClose}>
    {step === 'amount' ? <><div className="tc-amount"><span>KES</span><input autoFocus inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="0" /></div>
      <input className="tc-search" placeholder="What is it for? (optional)" maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} />
      <button type="button" className="btn btn-primary btn-lg" disabled={!(Number(amount) >= 10)} onClick={() => setStep('pin')}>Continue</button><p className="small muted">From your Jamii Wallet. KES 10 to 150,000. Your PIN is always asked.</p></>
      : <PinPad title={`Send ${kes(Number(amount))}`} sub={`to ${nice(name)}`} err={err} busy={busy} onPin={pay} onCancel={() => setStep('amount')} />}
  </Sheet>;
}