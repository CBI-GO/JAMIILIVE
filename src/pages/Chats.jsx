/** v11: Messages (direct chats, sponsor chats) and Notifications (the bell). */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, uploadMedia } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Page, VerifiedTick, useAsync } from '../components/ui.jsx';
import { refreshBadges } from '../components/HeaderIcons.jsx';

const initials = (n = '') => n.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
const when = (d) => { const x = new Date(d); const today = new Date().toDateString() === x.toDateString(); return x.toLocaleString('en-KE', today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' }); };

export function ChatList() {
  const d = useAsync(() => api('/social/chats'), []);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) d.reload(); }, 10_000); return () => clearInterval(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Page title="Messages" back="/" icons={false}>
      {d.error && <Alert>{d.error}</Alert>}
      <div className="chat-list">
        {(d.data?.items || []).map((c) => (
          <Link key={c.id} to={`/messages/${c.id}`} className={`chat-row ${c.unread ? 'unread' : ''}`}>
            <span className="avatar-sm">{initials(c.other_name)}</span>
            <div className="chat-main">
              <div className="row-between"><b className="who">{c.other_name}{c.other_verified && <VerifiedTick size={14} />}</b><span className="small muted">{when(c.last_message_at)}</span></div>
              {c.event_title && <span className="small chat-event">{c.kind === 'sponsor' ? 'Sponsor · ' : ''}{c.event_title}</span>}
              <div className="row-between"><span className="small muted ellipsis">{c.last_body || '…'}</span>{c.unread > 0 && <span className="count-badge">{c.unread}</span>}</div>
            </div>
          </Link>
        ))}
      </div>
      {d.data && !d.data.items.length && <div className="empty-card"><Icon name="chat" size={28} /><b>No messages yet</b><span className="small muted">Message an event organiser from their event page.</span><Link className="btn btn-primary" to="/events">Browse events</Link></div>}
    </Page>
  );
}

export function ChatRoom() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const [chat, setChat] = useState(null); const [items, setItems] = useState([]); const [err, setErr] = useState('');
  const [text, setText] = useState(''); const [busy, setBusy] = useState(false);
  const end = useRef(null); const last = useRef(null); const pick = useRef(null);
  const load = async (initial) => {
    try {
      const r = await api(`/social/chats/${id}${!initial && last.current ? `?after=${encodeURIComponent(last.current)}` : ''}`);
      if (initial) { setChat(r.chat); setItems(r.items); } else if (r.items.length) setItems((x) => [...x, ...r.items.filter((m) => !x.some((y) => y.id === m.id))]);
      const all = r.items; if (all.length) last.current = all[all.length - 1].created_at;
      if (initial || r.items.length) refreshBadges();
    } catch (e) { setErr(e.message); }
  };
  useEffect(() => { last.current = null; load(true); const t = setInterval(() => { if (!document.hidden) load(false); }, 3000); return () => clearInterval(t); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { end.current?.scrollIntoView?.({ block: 'end' }); }, [items.length]);
  const send = async (e, media = []) => {
    e?.preventDefault(); if (!text.trim() && !media.length) return;
    setBusy(true); setErr('');
    try { const r = await api(`/social/chats/${id}/messages`, { method: 'POST', body: { body: text, media } }); setText(''); setItems((x) => [...x, r.message]); last.current = r.message.created_at; }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const photo = async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); try { const m = await uploadMedia(f); await send(null, [m]); } catch (x) { setErr(x.message); setBusy(false); } };
  const block = async () => { if (!chat?.other_id || !window.confirm(`Block ${chat.other_name}? They will not be able to message you.`)) return; await api(`/social/users/${chat.other_id}/block`, { method: 'POST', body: { on: true } }); nav('/messages'); };
  return (
    <Page title={chat ? <span className="who">{chat.other_name}{chat.other_verified && <VerifiedTick size={16} />}</span> : 'Chat'} subtitle={chat?.event_title || 'Message'} back="/messages" icons={false} nav={false}
      action={chat?.other_id ? <button className="icon-btn" onClick={block} aria-label="Block"><Icon name="flag" size={18} /></button> : null}>
      <div className="chat-room">
        {chat?.event_id && <Link to={`/events/${chat.event_id}`} className="chat-event-link small">{chat.kind === 'sponsor' ? 'Sponsor chat · ' : ''}{chat.event_title} →</Link>}
        <div className="bubbles" aria-live="polite">
          {items.map((m) => (
            <div key={m.id} className={`bubble ${m.user_id === user?.id ? 'me' : 'them'}`}>
              {m.body && <span className="pre">{m.body}</span>}
              {(m.media || []).map((x, i) => (x.type === 'video' ? <video key={i} src={x.url} controls playsInline /> : <img key={i} src={x.url} alt="" />))}
              <time className="small">{when(m.created_at)}</time>
            </div>
          ))}
          <div ref={end} />
        </div>
        {err && <Alert>{err}</Alert>}
        <form className="chat-input" onSubmit={send}>
          <button type="button" className="icon-btn ghost" onClick={() => pick.current?.click()} aria-label="Send a photo"><Icon name="image" size={20} /></button>
          <input ref={pick} type="file" accept="image/*,video/mp4" hidden onChange={photo} />
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Message" maxLength={4000} />
          <button className="btn btn-primary btn-small" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" size={18} /></button>
        </form>
      </div>
    </Page>
  );
}

export function Notifications() {
  const d = useAsync(() => api('/auth/notices'), []);
  useEffect(() => { if (d.data) api('/auth/notices/read', { method: 'POST' }).then(refreshBadges).catch(() => {}); }, [d.data]);
  return (
    <Page title="Notifications" back="/" icons={false}>
      {d.error && <Alert>{d.error}</Alert>}
      <div className="stack">
        {(d.data?.items || []).map((n) => {
          const inner = <><span className={`notice-ico k-${n.kind}`}><Icon name={n.kind === 'sponsor' ? 'handshake' : n.kind === 'wallet' ? 'wallet' : n.kind === 'application' ? 'store' : 'bell'} size={18} /></span>
            <div className="grow"><b>{n.title}</b>{n.body && <div className="small">{n.body}</div>}<span className="small muted">{when(n.created_at)}</span></div>{!n.read_at && <span className="dot" aria-label="new" />}</>;
          return n.link ? <Link key={n.id} to={n.link} className="notice-card">{inner}</Link> : <div key={n.id} className="notice-card">{inner}</div>;
        })}
      </div>
      {d.data && !d.data.items.length && <div className="empty-card"><Icon name="bell" size={28} /><b>Nothing new</b><span className="small muted">Follow events to get their updates here.</span></div>}
    </Page>
  );
}
