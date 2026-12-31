/**
 * Ji Chat home (/chat): Chats · Status · Calls · Channels · Communities, and the screens around them:
 * new chat / group / community / channel / meeting, chat info (members, admins, invite link, media, mute, disappearing,
 * block, report, export), starred messages, settings and privacy, joining by link.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { copyText, api, uploadMedia } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { Page } from '../../components/ui.jsx';
import { download } from '../plus/kit.jsx';
import { Stories } from '../SocialHome.jsx';
import { startCall } from './Numbers.jsx';
import { Avatar, Ticks, chatPrefs, dayLabel, dur, nice, setUnread, useFastPulse, usePulse, when } from './lib.jsx';

const TABS = [['chats', 'Chats', 'message'], ['mail', 'Mail', 'mail'], ['status', 'Status', 'status'], ['calls', 'Calls', 'call'], ['channels', 'Channels', 'channel'], ['communities', 'Communities', 'community']];
const lastLine = (c) => {
  if (c.typing?.length) return <i className="typing">{c.kind === 'direct' ? '' : `${c.typing[0].name} `}{c.typing.some((x) => x.recording) ? 'recording audio…' : 'typing…'}</i>;
  const icon = { image: 'image', video: 'video', voice: 'mic', audio: 'headphones', file: 'doc', location: 'mapPin', contact: 'contact', poll: 'poll', money: 'wallet', call: 'call' }[c.last_kind];
  return <>{c.last_by && c.kind !== 'direct' && <b>{c.last_by}: </b>}{icon && <Icon name={icon} size={14} />} {c.last_text}</>;
};
import './phone.css';

export default function JamiiChatHome({ tab = 'chats' }) {
  const nav = useNavigate();
  const [newOpen, setNewOpen] = useState(false), [q, setQ] = useState(''), [searching, setSearching] = useState(false);
  useFastPulse();
  const fab = { chats: ['message', () => setNewOpen(true)], calls: ['video', () => nav('/chat/new?meeting=1')], channels: ['plus', () => nav('/chat/new?channel=1')], communities: ['plus', () => nav('/chat/new?community=1')], status: null }[tab];
  return (
    <Page title="Ji Chat" subtitle="Messages · calls · groups" action={<div className="tc-top-acts">
      <button type="button" className="icon-btn" onClick={() => setSearching(!searching)} aria-label="Search"><Icon name="search" size={20} /></button>
      <Link to="/chat/settings" className="icon-btn" aria-label="Ji Chat settings"><Icon name="settings" size={20} /></Link>
    </div>} icons={false}>
      <nav className="tc-tabs" aria-label="Ji Chat">{TABS.map(([k, l, ic]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => nav(k === 'chats' ? '/chat' : `/chat/${k}`, { replace: true })}><Icon name={ic} size={18} /><span>{l}</span></button>)}</nav>
      {searching && <input className="tc-search big" autoFocus placeholder="Search chats and messages" value={q} onChange={(e) => setQ(e.target.value)} />}
      {tab === 'chats' && <Chats q={q} />}
      {tab === 'status' && <section className="tc-status"><Stories /><p className="small muted">Status updates go away after 24 hours. They are the same as your Onea stories: people who follow you or chat with you see them.</p></section>}
      {tab === 'calls' && <Calls />}
      {tab === 'channels' && <Channels q={q} />}
      {tab === 'communities' && <Communities />}
      {fab && <button type="button" className="tc-fab" onClick={fab[1]} aria-label="New"><Icon name={fab[0]} size={24} /></button>}
      {newOpen && <NewSheet onClose={() => setNewOpen(false)} />}
    </Page>
  );
}

function Chats({ q }) {
  const nav = useNavigate(), pulse = usePulse(), [d, setD] = useState(null), [filter, setFilter] = useState('all'), [archived, setArchived] = useState(false), [hits, setHits] = useState(null), [menu, setMenu] = useState(null), [err, setErr] = useState(''), [line, setLine] = useState(''), [lines, setLines] = useState([]);
  useEffect(() => { api('/voice/me').then((r) => setLines(r.lines.map((l) => ({ k: l.primary ? 'main' : l.key, main: l.primary, name: l.name })))).catch(() => { }); }, []);
  const load = () => api(`/chat/inbox?archived=${archived ? 1 : 0}${line ? `&line=${line}` : ''}${filter !== 'all' ? `&folder=${filter}` : ''}`).then((r) => { setD(r); setUnread(r.unread_chats); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [archived, filter, line]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (pulse.changed.length) load(); }, [pulse.ver]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (q.trim().length < 2) { setHits(null); return undefined; } const t = setTimeout(() => api(`/chat/search?q=${encodeURIComponent(q.trim())}`).then((r) => setHits(r.items)).catch(() => setHits([])), 300); return () => clearTimeout(t); }, [q]);
  const items = useMemo(() => (d?.items || []).filter((c) => !q || c.name.toLowerCase().includes(q.toLowerCase())), [d, q]);
  const prefs = async (c, body) => { setMenu(null); try { await api(`/chat/${c.id}/prefs`, { method: 'POST', body }); load(); } catch (e) { alert(e.message); } };
  if (err) return <p className="bad-text">{err}</p>;
  return <>
    <div className="chips scroll tc-filters">{[['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups'], ...(d?.folders || []).map((f) => [f, f])].map(([k, l]) => <button key={k} type="button" className={`chip ${filter === k ? 'on' : ''}`} onClick={() => { setFilter(k); setArchived(false); }}>{l}{k === 'unread' && d?.unread_chats ? ` ${d.unread_chats}` : ''}</button>)}</div>
    {lines.length > 1 && <div className="chips scroll tc-filters" aria-label="Which number">{[{ k: '', name: 'All numbers' }, ...lines].map((l) => <button key={l.k} type="button" className={`chip ${line === l.k ? 'on' : ''}`} onClick={() => setLine(l.k)}>{l.name}</button>)}</div>}
    {!archived && d?.archived > 0 && <button type="button" className="tc-arch" onClick={() => setArchived(true)}><Icon name="archive" size={20} /><span className="grow">Archived</span><small>{d.archived}</small></button>}
    {archived && <button type="button" className="tc-arch" onClick={() => setArchived(false)}><Icon name="back" size={20} /><span className="grow">Back to chats</span></button>}
    {!d && <div className="tc-skel-list">{[1, 2, 3, 4, 5, 6].map((i) => <div key={i} />)}</div>}
    {d && !items.length && !hits && <div className="tc-empty"><Icon name="message" size={40} /><b>{archived ? 'No archived chats' : filter !== 'all' ? 'Nothing here' : 'Start chatting'}</b><span className="small muted">Message anyone with a Jamii account by their number, a group, or a business.</span><button type="button" className="btn btn-primary" onClick={() => nav('/chat/new')}>New chat</button></div>}
    <div className="tc-inbox">{items.map((c) => (
      <div key={c.id} className="tc-item" onContextMenu={(e) => { e.preventDefault(); setMenu(c); }}>
        <Link to={`/chat/${c.id}`} className="tc-item-main">
          <Avatar p={{ id: c.other || c.id, name: c.name, photo: c.photo }} size={50} icon={c.kind === 'group' ? 'users' : undefined} />
          <span className="tc-item-text"><span className="tc-item-top"><b>{nice(c.name)}</b><small className={c.unread || c.marked_unread ? 'new' : ''}>{when(c.last_at)}</small></span>
            <span className="tc-item-bot"><span className="tc-item-last">{c.last_by === 'You' && c.kind === 'direct' && <Ticks t="got" />}{lastLine(c)}</span>{c.line && <span className="tc-label">{c.line}</span>}
              {c.muted && <Icon name="volume" size={14} className="muted" />}{c.pinned && <Icon name="pinOn" size={14} className="muted" />}{(c.unread > 0 || c.marked_unread) && <span className={`tc-badge ${c.muted ? 'muted' : ''}`}>{c.unread || ''}</span>}</span></span>
        </Link>
        <button type="button" className="tc-item-more" onClick={() => setMenu(c)} aria-label={`Options for ${c.name}`}><Icon name="dots" size={18} /></button>
      </div>))}</div>
    {hits && <><h4 className="tc-h">Messages</h4><div className="tc-inbox">{hits.length ? hits.map((h) => <Link key={h.id} to={`/chat/${h.chat_id}`} className="tc-item-main hit"><Avatar p={{ name: h.chat, photo: h.photo }} size={40} /><span className="tc-item-text"><span className="tc-item-top"><b>{nice(h.chat)}</b><small>{when(h.at)}</small></span><span className="tc-item-last"><b>{h.from}: </b>{h.body}</span></span></Link>) : <p className="small muted">No messages found</p>}</div></>}
    <p className="tc-foot small muted"><Icon name="lockSmall" size={12} /> Your chats are private to the people in them. <Link to="/chat/starred" className="link">Starred messages</Link></p>
    {menu && <Sheet title={nice(menu.name)} onClose={() => setMenu(null)}><div className="tc-sheet-acts">
      <button type="button" onClick={() => prefs(menu, { pinned: !menu.pinned })}><Icon name="pinOn" />{menu.pinned ? 'Unpin chat' : 'Pin chat'}</button>
      <button type="button" onClick={() => prefs(menu, { archived: !menu.archived })}><Icon name="archive" />{menu.archived ? 'Unarchive' : 'Archive'}</button>
      <button type="button" onClick={() => prefs(menu, { muteHours: menu.muted ? 0 : 8 })}><Icon name="volume" />{menu.muted ? 'Unmute' : 'Mute for 8 hours'}</button>
      {!menu.muted && <button type="button" onClick={() => prefs(menu, { muteHours: 24 * 365 * 10 })}><Icon name="volume" />Mute always</button>}
      <button type="button" onClick={() => prefs(menu, { markedUnread: !(menu.unread || menu.marked_unread) })}><Icon name="message" />{menu.unread || menu.marked_unread ? 'Mark as read' : 'Mark as unread'}</button>
      <button type="button" onClick={() => { const f = prompt('Put this chat in a folder (e.g. Work, Family). Leave empty to take it out.', menu.folder || ''); if (f !== null) prefs(menu, { folder: f.trim() || null }); }}><Icon name="layers" />Folder{menu.folder ? `: ${menu.folder}` : ''}</button>
    </div></Sheet>}
  </>;
}

function NewSheet({ onClose }) {
  const { user } = useAuth(), nav = useNavigate(), [q, setQ] = useState(''), [list, setList] = useState([]), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { const t = setTimeout(() => api(`/chat/people?q=${encodeURIComponent(q)}`).then((r) => { setList(r.items); setErr(''); }).catch((e) => setErr(e.message)), 250); return () => clearTimeout(t); }, [q]);
  const open = async (body) => { setBusy(true); setErr(''); try { const r = await api('/chat/direct', { method: 'POST', body }); onClose(); nav(`/chat/${r.id}`); } catch (e) { setErr(e.message); } setBusy(false); };
  const phone = /^[+\d\s-]{9,}$/.test(q.trim());
  const syncContacts = async () => {
    try { const picked = await navigator.contacts.select(['name', 'tel'], { multiple: true }); const phones = picked.flatMap((c) => c.tel || []).slice(0, 500); const r = await api('/chat/contacts', { method: 'POST', body: { phones } }); setList(r.items); if (!r.items.length) setErr('None of those people are on Jamii yet. Invite them!'); } catch { /* cancelled */ }
  };
  return <Sheet title="New chat" onClose={onClose}>
    <input className="tc-search" autoFocus placeholder="Name, @username or phone number" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="tc-sheet-acts">
      <button type="button" onClick={() => { onClose(); nav('/chat/new?group=1'); }}><span className="tc-round"><Icon name="users" /></span>New group</button>
      <button type="button" onClick={() => { onClose(); nav('/chat/new?community=1'); }}><span className="tc-round"><Icon name="community" /></span>New community</button>
      <button type="button" onClick={() => { onClose(); nav('/chat/new?channel=1'); }}><span className="tc-round"><Icon name="channel" /></span>New channel</button>
      <button type="button" onClick={() => { onClose(); nav('/chat/new?meeting=1'); }}><span className="tc-round"><Icon name="video" /></span>New meeting (video call link)</button>
      <button type="button" onClick={() => { onClose(); nav('/chat/new?list=1'); }}><span className="tc-round"><Icon name="megaphone" /></span>New broadcast list</button>
      <button type="button" onClick={() => open({ userId: user.id })}><span className="tc-round"><Icon name="user" /></span>Message yourself (notes, links, files)</button>
      {'contacts' in navigator && <button type="button" onClick={syncContacts}><span className="tc-round"><Icon name="contact" /></span>Find my phone contacts on Jamii</button>}
    </div>
    {phone && <button type="button" className="btn btn-primary" disabled={busy} onClick={() => open({ phone: q.trim() })}>Chat with {q.trim()}</button>}
    {err && <p className="small bad-text">{err} {err.includes('Invite') && navigator.share && <button type="button" className="link" onClick={() => navigator.share({ text: `Chat with me on Ji Chat: ${location.origin}/chat` })}>Invite</button>}</p>}
    <h4 className="tc-h">{q ? 'People' : 'People you know'}</h4>
    <div className="tc-pick">{list.map((p) => <button key={p.id} type="button" className="tc-person" onClick={() => open({ userId: p.id })}><Avatar p={p} size={40} /><span className="grow"><b>{nice(p.name)}</b>{p.about && <small>{p.about}</small>}</span></button>)}</div>
  </Sheet>;
}

/** /chat/new?group=1 | community=1 | channel=1 | meeting=1 | list=1 */
export function NewThing() {
  const [sp] = useSearchParams(), nav = useNavigate(), kind = ['group', 'community', 'channel', 'meeting', 'list'].find((k) => sp.get(k)) || 'group';
  const [f, setF] = useState({ name: '', about: '', photo: null, public: true, kind: 'video' }), [people, setPeople] = useState([]), [on, setOn] = useState([]), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { if (kind === 'group' || kind === 'list') { const t = setTimeout(() => api(`/chat/people?q=${encodeURIComponent(q)}`).then((r) => setPeople(r.items)).catch(() => { }), 250); return () => clearTimeout(t); } return undefined; }, [q, kind]);
  const title = { group: 'New group', community: 'New community', channel: 'New channel', meeting: 'New meeting', list: 'New broadcast list' }[kind];
  const make = async () => {
    setBusy(true); setErr('');
    try {
      const photoUrl = f.photo ? (await uploadMedia(f.photo)).url : undefined;
      if (kind === 'group') { const r = await api('/chat/groups', { method: 'POST', body: { name: f.name, about: f.about || undefined, photoUrl, members: on.map((p) => p.id) } }); nav(`/chat/${r.id}`, { replace: true }); }
      if (kind === 'community') { const r = await api('/chat/communities', { method: 'POST', body: { name: f.name, about: f.about || undefined, photoUrl } }); nav(`/chat/community/${r.id}`, { replace: true }); }
      if (kind === 'channel') { const r = await api('/chat/channels', { method: 'POST', body: { name: f.name, about: f.about || undefined, photoUrl, public: f.public } }); nav(`/chat/${r.id}`, { replace: true }); }
      if (kind === 'meeting') { const r = await api('/chat/meetings', { method: 'POST', body: { title: f.name || 'Meeting', kind: f.kind } }); nav(`/chat/call/${r.id}`, { replace: true }); }
      if (kind === 'list') { await api('/chat/lists', { method: 'POST', body: { name: f.name, members: on.map((p) => p.id) } }); nav('/chat/settings#lists', { replace: true }); }
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const ready = kind === 'meeting' || (f.name.trim() && (kind !== 'list' || on.length));
  return (
    <Page title={title} subtitle="Ji Chat" back="/chat" icons={false}>
      <section className="card stack">
        {kind !== 'meeting' && kind !== 'list' && <label className="tc-photo-pick">{f.photo ? <img src={URL.createObjectURL(f.photo)} alt="" /> : <Icon name="camera" size={28} />}<input type="file" accept="image/*" hidden onChange={(e) => setF({ ...f, photo: e.target.files?.[0] || null })} /><span>Add a photo</span></label>}
        <input className="tc-search" placeholder={kind === 'meeting' ? 'Meeting title (optional)' : kind === 'list' ? 'List name, e.g. Customers' : `${title.replace('New ', '')} name`} value={f.name} maxLength={100} onChange={(e) => setF({ ...f, name: e.target.value })} />
        {['group', 'community', 'channel'].includes(kind) && <textarea className="tc-search" rows={2} placeholder="Description (optional)" value={f.about} onChange={(e) => setF({ ...f, about: e.target.value })} />}
        {kind === 'channel' && <label className="check"><input type="checkbox" checked={f.public} onChange={(e) => setF({ ...f, public: e.target.checked })} /> Show in the channel directory so anyone can find and follow it</label>}
        {kind === 'meeting' && <div className="chips">{[['video', 'Video'], ['voice', 'Voice only']].map(([k, l]) => <button key={k} type="button" className={`chip ${f.kind === k ? 'on' : ''}`} onClick={() => setF({ ...f, kind: k })}>{l}</button>)}</div>}
        {kind === 'community' && <p className="small muted">A community brings groups together under one topic, with an announcements group where admins share news with everyone.</p>}
        {kind === 'meeting' && <p className="small muted">You get a link anyone with Jamii can use to join, up to 16 people, with screen sharing.</p>}
        {kind === 'list' && <p className="small muted">A broadcast goes to each person on the list as a private message from you. Only people who chat with you get it.</p>}
      </section>
      {(kind === 'group' || kind === 'list') && <section className="card stack">
        <b>{kind === 'group' ? 'Add people' : 'Who gets it'} {on.length > 0 && `· ${on.length}`}</b>
        {on.length > 0 && <div className="tc-chosen">{on.map((p) => <button key={p.id} type="button" onClick={() => setOn(on.filter((x) => x.id !== p.id))}><Avatar p={p} size={38} /><small>{nice(p.name).split(' ')[0]}</small><Icon name="close" size={12} /></button>)}</div>}
        <input className="tc-search" placeholder="Search people or type a phone number" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="tc-pick">{people.filter((p) => !on.some((x) => x.id === p.id)).map((p) => <button key={p.id} type="button" className="tc-person" onClick={() => setOn([...on, p])}><Avatar p={p} size={38} /><span className="grow">{nice(p.name)}</span><Icon name="plus" size={18} /></button>)}</div>
      </section>}
      {err && <p className="bad-text">{err}</p>}
      <button type="button" className="btn btn-primary btn-lg" disabled={!ready || busy} onClick={make}>{busy ? 'Creating…' : kind === 'meeting' ? 'Start meeting' : 'Create'}</button>
    </Page>
  );
}

function Calls() {
  const [d, setD] = useState(null), [shop, setShop] = useState(null), nav = useNavigate(), num = shop?.number;
  useEffect(() => { api('/phone/shop').then(setShop).catch(() => { }); }, []);
  useEffect(() => { api('/chat/calls').then(setD).catch(() => setD({ items: [] })); }, []);
  const again = async (c, kind) => { try { await startCall(c.chat_id, kind, nav); } catch (e) { alert(e.message); } };
  return <>
    <Link to="/chat/number" className="nb-row"><Icon name="call" size={24} /><span className="grow"><b>{num ? num.show : 'Get a free number'}</b><small>{num ? 'My number, call credit and minutes' : `Your own number, from ${shop?.series || '0910'}`}</small></span><Icon name="chevron" size={18} /></Link>
    <button type="button" className="tc-arch" onClick={() => nav('/chat/dial')}><span className="tc-round"><Icon name="call" /></span><span className="grow"><b>Call a number</b><small>Free to anybody on Jamii</small></span></button>
    <button type="button" className="tc-arch" onClick={() => nav('/chat/numbers')}><span className="tc-round"><Icon name="mic" /></span><span className="grow"><b>Numbers and voicemail</b><small>Voice status, switchboard, messages people left</small></span></button>
    <button type="button" className="tc-arch" onClick={() => nav('/chat/new?meeting=1')}><span className="tc-round"><Icon name="link" /></span><span className="grow"><b>Create a call link</b><small>Share a link to your Ji Chat video call</small></span></button>
    {!d ? <div className="tc-skel-list">{[1, 2, 3].map((i) => <div key={i} />)}</div> : !d.items.length ? <div className="tc-empty"><Icon name="call" size={40} /><b>No calls yet</b><span className="small muted">Open a chat and tap the phone or the camera. Group calls take up to 16 people.</span></div>
      : <div className="tc-inbox">{d.items.map((c) => <div key={c.id} className="tc-item"><Link to={`/chat/${c.chat_id}`} className="tc-item-main"><Avatar p={{ id: c.user_id || c.chat_id, name: c.name, photo: c.photo }} size={46} icon={c.group ? 'users' : undefined} />
        <span className="tc-item-text"><b className={c.missed ? 'bad-text' : ''}>{nice(c.name)}</b><span className="tc-item-last"><Icon name={c.out ? 'send' : 'reply'} size={13} /> {c.missed ? 'Missed' : c.out ? 'Outgoing' : 'Incoming'} · {when(c.at)}{c.seconds ? ` · ${dur(c.seconds)}` : ''}</span></span></Link>
        <button type="button" className="tc-item-more" onClick={() => again(c, c.kind)} aria-label={`Call ${c.name} again`}><Icon name={c.kind === 'video' ? 'video' : 'call'} size={20} /></button></div>)}</div>}
  </>;
}

function Channels({ q }) {
  const [d, setD] = useState(null), nav = useNavigate();
  const load = () => api(`/chat/channels${q ? `?q=${encodeURIComponent(q)}` : ''}`).then(setD).catch(() => setD({ mine: [], find: [] }));
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const follow = async (c) => { await api(`/chat/channels/${c.id}/follow`, { method: 'POST', body: { on: true } }); nav(`/chat/${c.id}`); };
  if (!d) return <div className="tc-skel-list">{[1, 2, 3].map((i) => <div key={i} />)}</div>;
  return <>
    {d.mine.length > 0 && <><h4 className="tc-h">Channels you follow</h4><div className="tc-inbox">{d.mine.map((c) => <Link key={c.id} to={`/chat/${c.id}`} className="tc-item-main"><Avatar p={c} size={48} icon="channel" /><span className="tc-item-text"><span className="tc-item-top"><b>{c.name}</b><small className={c.unread ? 'new' : ''}>{when(c.last_at)}</small></span><span className="tc-item-bot"><span className="tc-item-last">{c.last_text || `${c.followers} followers`}</span>{c.unread && <span className="tc-badge" />}</span></span></Link>)}</div></>}
    <h4 className="tc-h">{q ? 'Found' : 'Find channels'}</h4>
    <div className="tc-inbox">{d.find.map((c) => <div key={c.id} className="tc-item"><Link to={`/chat/${c.id}`} className="tc-item-main"><Avatar p={c} size={48} icon="channel" /><span className="tc-item-text"><b>{c.name}</b><span className="tc-item-last">{c.followers.toLocaleString()} followers{c.about ? ` · ${c.about}` : ''}</span></span></Link><button type="button" className="btn btn-small btn-primary" onClick={() => follow(c)}>Follow</button></div>)}
      {!d.find.length && <p className="small muted">No channels {q ? 'match' : 'yet'}. Start one for your school, church, team or business.</p>}</div>
  </>;
}

function Communities() {
  const [d, setD] = useState(null), nav = useNavigate();
  useEffect(() => { api('/chat/communities').then(setD).catch(() => setD({ items: [] })); }, []);
  return <>
    <button type="button" className="tc-arch" onClick={() => nav('/chat/new?community=1')}><span className="tc-round"><Icon name="community" /></span><span className="grow"><b>New community</b><small>Bring groups together: a school, an estate, a chama, a church</small></span></button>
    {d?.items.map((c) => <Link key={c.id} to={`/chat/community/${c.id}`} className="tc-item-main"><Avatar p={c} size={48} icon="community" /><span className="tc-item-text"><b>{c.name}</b><span className="tc-item-last">{when(c.last_at)}</span></span></Link>)}
  </>;
}

export function CommunityPage() {
  const { id } = useParams(), nav = useNavigate(), [d, setD] = useState(null), [err, setErr] = useState(''), [add, setAdd] = useState(false);
  const load = () => api(`/chat/communities/${id}`).then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const join = async (g) => { try { const x = await api(`/chat/${g.id}`).catch(() => null); if (x) nav(`/chat/${g.id}`); else alert('Ask a community admin to add you to this group'); } catch (e) { alert(e.message); } };
  return <Page title={d?.name || 'Community'} subtitle="Ji Chat community" back="/chat/communities" icons={false}>
    {err && <p className="bad-text">{err}</p>}
    {d && <><section className="card tc-info-head"><Avatar p={d} size={72} icon="community" /><b>{d.name}</b>{d.about && <p className="small">{d.about}</p>}<small className="muted">{d.groups.length} groups · {d.members} members</small>
      {d.invite_code && <button type="button" className="btn btn-ghost btn-small" onClick={() => share(`${location.origin}/chat/join/${d.invite_code}`, `Join ${d.name} on Ji Chat`)}><Icon name="link" size={16} /> Invite link</button>}</section>
      <div className="tc-inbox">{d.groups.map((g) => <button key={g.id} type="button" className="tc-item-main" onClick={() => join(g)}><Avatar p={{ name: g.name, photo: g.photo }} size={44} icon={g.announce ? 'megaphone' : 'users'} /><span className="tc-item-text"><b>{g.name}</b><span className="tc-item-last">{g.inside ? g.last_text || `${g.members} members` : g.asked ? 'Waiting for an admin' : `${g.members} members · not joined`}</span></span></button>)}</div>
      {d.admin && <button type="button" className="btn btn-ghost" onClick={() => setAdd(true)}><Icon name="plus" size={18} /> Add a group</button>}
      {add && <AddGroup community={id} onClose={() => { setAdd(false); load(); }} />}</>}
  </Page>;
}
function AddGroup({ community, onClose }) {
  const [list, setList] = useState([]), nav = useNavigate();
  useEffect(() => { api('/chat/inbox?folder=groups').then((r) => setList(r.items.filter((c) => c.kind === 'group' && !c.community_id && ['owner', 'admin'].includes(c.role)))).catch(() => { }); }, []);
  return <Sheet title="Add a group" onClose={onClose}>
    <button type="button" className="btn btn-primary" onClick={async () => { const name = prompt('Name of the new group'); if (!name) return; const r = await api('/chat/groups', { method: 'POST', body: { name, communityId: community } }); nav(`/chat/${r.id}`); }}>Create a new group</button>
    <h4 className="tc-h">Or add a group you run</h4>
    <div className="tc-pick">{list.map((g) => <button key={g.id} type="button" className="tc-person" onClick={async () => { try { await api(`/chat/communities/${community}/groups`, { method: 'POST', body: { chatId: g.id } }); onClose(); } catch (e) { alert(e.message); } }}><Avatar p={{ name: g.name, photo: g.photo }} size={36} icon="users" /><span>{g.name}</span></button>)}</div>
  </Sheet>;
}

const share = (url, text) => { if (navigator.share) navigator.share({ url, text }).catch(() => { }); else { copyText(url); alert('Link copied'); } };

/** /chat/:id/info */
export function ChatInfo() {
  const { id } = useParams(), nav = useNavigate(), { user } = useAuth(), [d, setD] = useState(null), [err, setErr] = useState(''), [tab, setTab] = useState(null), [media, setMedia] = useState(null), [add, setAdd] = useState(false), [who, setWho] = useState(null);
  const load = () => api(`/chat/${id}`).then((r) => setD(r.chat)).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tab) api(`/chat/${id}/media?kind=${tab}`).then((r) => setMedia(r.items)).catch(() => setMedia([])); }, [tab, id]);
  const act = async (fn, after = load) => { try { await fn(); await after?.(); } catch (e) { alert(e.message); } };
  const patch = (body) => act(() => api(`/chat/${id}`, { method: 'PATCH', body }));
  const prefs = (body) => act(() => api(`/chat/${id}/prefs`, { method: 'POST', body }));
  const rule = (p, what, hours) => act(() => api(`/chat/${id}/members/${p.id}/rule`, { method: 'POST', body: { act: what, hours } }), async () => { setWho(null); await load(); });
  if (err) return <Page title="Chat info" back={`/chat/${id}`}><p className="bad-text">{err}</p></Page>;
  if (!d) return <Page title="Chat info" back={`/chat/${id}`}><div className="tc-skel-list"><div /><div /></div></Page>;
  const group = d.kind === 'group', channel = d.kind === 'channel';
  // the whole conversation, prepared by the server (only for people in the chat), not just the messages loaded on screen
  const exportChat = () => download(`/chat/${id}/export`, `Ji Chat - ${(d.name || 'chat').replace(/[^\w -]+/g, '').slice(0, 40) || 'chat'}.txt`).catch((e) => alert(e.message));
  return (
    <Page title={group ? 'Group info' : channel ? 'Channel info' : d.kind === 'business' ? 'Business info' : 'Contact info'} back={`/chat/${id}`} icons={false}>
      <section className="card tc-info-head">
        <Avatar p={{ id: d.other || d.id, name: d.name, photo: d.photo }} size={96} icon={group ? 'users' : channel ? 'channel' : undefined} />
        <b className="tc-info-name">{nice(d.name)}</b>
        <small className="muted">{group ? `Group · ${d.members} members` : channel ? `Channel · ${d.members.toLocaleString()} followers` : d.kind === 'business' ? 'Business account' : d.presence?.online ? 'online' : ''}</small>
        {d.about && <p className="small">{d.about}</p>}
        <div className="tc-info-acts">
          {['direct', 'group'].includes(d.kind) && <>
            <button type="button" onClick={() => act(() => startCall(id, 'voice', nav), null)}><Icon name="call" />Voice</button>
            <button type="button" onClick={() => act(() => startCall(id, 'video', nav), null)}><Icon name="video" />Video</button></>}
          <button type="button" onClick={() => nav(`/chat/${id}`)}><Icon name="search" />Search</button>
          {d.business?.slug && <Link to={`/b/${d.business.slug}`}><Icon name="store" />Page</Link>}
          {d.kind === 'direct' && d.other && <Link to={`/onea/u/${d.other}`}><Icon name="user" />Onea</Link>}
        </div>
        {group && d.admin && <button type="button" className="link small" onClick={() => { const n = prompt('Group name', d.name); if (n) patch({ name: n }); }}>Change name</button>}
        {(group || channel) && (d.admin || !d.only_admins_edit) && <button type="button" className="link small" onClick={() => { const a = prompt('Description', d.about || ''); if (a !== null) patch({ about: a }); }}>Change description</button>}
      </section>

      <section className="card tc-info-rows">
        <div className="chips">{[['media', 'Media'], ['docs', 'Docs'], ['links', 'Links'], ['voice', 'Voice']].map(([k, l]) => <button key={k} type="button" className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(tab === k ? null : k)}>{l}</button>)}</div>
        {tab && media && (media.length ? <div className={`tc-gallery ${tab}`}>{media.map((x, i) => tab === 'media' ? <a key={i} href={x.url} target="_blank" rel="noopener noreferrer">{x.type === 'video' ? <video src={x.url} muted /> : <img src={x.url} alt="" loading="lazy" />}</a> : <a key={i} href={x.url} target="_blank" rel="noopener noreferrer" className="tc-file"><Icon name={tab === 'links' ? 'link' : tab === 'voice' ? 'mic' : 'doc'} size={18} /><span className="grow">{x.name || x.url}</span><small>{dayLabel(x.at)}</small></a>)}</div> : <p className="small muted">Nothing yet</p>)}
        <button type="button" onClick={() => prefs({ muteHours: d.muted_until > Date.now() ? 0 : 8 })}><Icon name="volume" /><span className="grow">Mute notifications</span><small>{d.muted_until > Date.now() ? `until ${new Date(d.muted_until).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}` : 'Off'}</small></button>
        {d.kind !== 'business' && !channel && (d.kind === 'direct' || d.admin || !d.only_admins_edit) && <label className="tc-row-sel"><Icon name="timer" /><span className="grow">Disappearing messages</span><select value={d.disappear_s} onChange={(e) => patch({ disappearS: Number(e.target.value) })}><option value={0}>Off</option><option value={86400}>24 hours</option><option value={604800}>7 days</option><option value={7776000}>90 days</option></select></label>}
        <button type="button" onClick={() => nav('/chat/starred')}><Icon name="star" /><span className="grow">Starred messages</span></button>
        <button type="button" onClick={exportChat}><Icon name="upload" /><span className="grow">Export chat (text)</span></button>
      </section>

      {group && d.admin && <section className="card tc-info-rows"><b>Group settings (admins)</b>
        <label className="tc-row-sel"><Icon name="message" /><span className="grow">Only admins can send messages</span><input type="checkbox" checked={d.only_admins_post} onChange={(e) => patch({ onlyAdminsPost: e.target.checked })} /></label>
        <label className="tc-row-sel"><Icon name="edit" /><span className="grow">Only admins can edit group info and add people</span><input type="checkbox" checked={d.only_admins_edit} onChange={(e) => patch({ onlyAdminsEdit: e.target.checked })} /></label>
        <label className="tc-row-sel"><Icon name="shield" /><span className="grow">Approve new members who use the link</span><input type="checkbox" checked={d.approve_joins} onChange={(e) => patch({ approveJoins: e.target.checked })} /></label>
        <Rules d={d} act={(b) => act(() => api(`/chat/${id}/rules`, { method: 'PUT', body: b }))} />
        {d.invite_code && <div className="tc-invite"><Icon name="link" /><span className="grow small">{location.origin}/chat/join/{d.invite_code}</span><button type="button" className="btn btn-small btn-ghost" onClick={() => share(`${location.origin}/chat/join/${d.invite_code}`, `Join “${d.name}” on Ji Chat`)}>Share</button><button type="button" className="btn btn-small btn-ghost" onClick={() => act(() => api(`/chat/${id}/invite`, { method: 'POST' }))}>Reset</button></div>}
      </section>}
      {channel && d.admin && d.invite_code && <section className="card"><div className="tc-invite"><Icon name="link" /><span className="grow small">{location.origin}/chat/join/{d.invite_code}</span><button type="button" className="btn btn-small btn-ghost" onClick={() => share(`${location.origin}/chat/join/${d.invite_code}`, `Follow “${d.name}” on Ji Chat`)}>Share</button></div></section>}

      {group && d.asking?.length > 0 && <section className="card"><b>Asking to join</b>{d.asking.map((p) => <div key={p.id} className="tc-person"><Avatar p={p} size={36} /><span className="grow">{nice(p.name)}</span><button type="button" className="btn btn-small btn-primary" onClick={() => act(() => api(`/chat/${id}/members/${p.id}/admin`, { method: 'POST', body: { on: true } }))}>Let in</button><button type="button" className="btn btn-small btn-ghost" onClick={() => act(() => api(`/chat/${id}/members/${p.id}`, { method: 'DELETE' }))}>No</button></div>)}</section>}
      {group && <section className="card"><div className="row-between"><b>{d.members} members</b>{(d.admin || !d.only_admins_edit) && <button type="button" className="btn btn-small btn-ghost" onClick={() => setAdd(true)}><Icon name="plus" size={16} /> Add</button>}</div>
        {d.people.map((p) => <button key={p.id} type="button" className="tc-person" onClick={() => p.id !== user?.id && setWho(p)}><Avatar p={p} size={40} /><span className="grow"><b>{p.id === user?.id ? 'You' : nice(p.name)}</b></span>{p.quiet && <small className="muted">Quiet</small>}{['owner', 'admin', 'moderator'].includes(p.role) && <small className="tc-admin">{p.role === 'moderator' ? 'Moderator' : 'Admin'}</small>}</button>)}
        {d.mod && d.banned?.length > 0 && <><b className="small">Not allowed back</b>{d.banned.map((p) => <div key={p.id} className="tc-person"><Avatar p={p} size={34} /><span className="grow">{nice(p.name)}</span><button type="button" className="btn btn-small btn-ghost" onClick={() => rule(p, 'unban')}>Allow again</button></div>)}</>}
      </section>}
      {who && <Sheet title={nice(who.name)} onClose={() => setWho(null)}><div className="tc-sheet-acts">
        <button type="button" onClick={async () => { const r = await api('/chat/direct', { method: 'POST', body: { userId: who.id } }); nav(`/chat/${r.id}`); }}><Icon name="message" />Message</button>
        <button type="button" onClick={async () => { const r = await api('/chat/direct', { method: 'POST', body: { userId: who.id } }); await startCall(r.id, 'voice', nav).catch((e) => alert(e.message)); }}><Icon name="call" />Voice call</button>
        {d.admin && who.role !== 'owner' && <button type="button" onClick={() => act(() => api(`/chat/${id}/members/${who.id}/admin`, { method: 'POST', body: { on: who.role !== 'admin' } }), async () => { setWho(null); await load(); })}><Icon name="shield" />{who.role === 'admin' ? 'Dismiss as admin' : 'Make group admin'}</button>}
        {d.admin && ['member', 'moderator'].includes(who.role) && <button type="button" onClick={() => rule(who, who.role === 'moderator' ? 'member' : 'moderator')}><Icon name="shield" />{who.role === 'moderator' ? 'Stop being a moderator' : 'Make moderator'}</button>}
        {d.mod && who.role === 'member' && (who.quiet ? <button type="button" onClick={() => rule(who, 'speak')}><Icon name="message" />Let them write again</button> : <button type="button" onClick={() => rule(who, 'quiet', 24)}><Icon name="volume" />No writing for 24 hours</button>)}
        {d.mod && who.role === 'member' && <button type="button" className="bad" onClick={() => confirm(`Remove ${nice(who.name)} and do not let them back?`) && rule(who, 'ban')}><Icon name="lock" />Remove and block from the group</button>}
        {d.admin && who.role !== 'owner' && <button type="button" className="bad" onClick={() => act(() => api(`/chat/${id}/members/${who.id}`, { method: 'DELETE' }), async () => { setWho(null); await load(); })}><Icon name="close" />Remove from group</button>}
      </div></Sheet>}
      {add && <AddPeople id={id} onClose={() => { setAdd(false); load(); }} />}

      <section className="card tc-info-rows danger">
        {d.kind === 'direct' && <button type="button" className="bad" onClick={() => act(() => api(`/chat/block/${d.other}`, { method: 'POST', body: { on: !d.blocked } }))}><Icon name="close" /><span className="grow">{d.blocked ? 'Unblock' : 'Block'} {nice(d.name)}</span></button>}
        <button type="button" className="bad" onClick={() => { const r = prompt('What is wrong? Jamii sees the last 5 messages of this chat.'); if (r) act(() => api(`/chat/${id}/report`, { method: 'POST', body: { reason: r, leave: confirm('Also leave / block?') } }), () => nav('/chat')); }}><Icon name="flag" /><span className="grow">Report</span></button>
        <button type="button" className="bad" onClick={() => confirm('Delete all the messages in this chat for you?') && prefs({ clear: true })}><Icon name="trash" /><span className="grow">Clear chat</span></button>
        {(group || channel) && <button type="button" className="bad" onClick={() => confirm(channel ? 'Unfollow this channel?' : 'Leave this group?') && act(() => (channel ? api(`/chat/channels/${id}/follow`, { method: 'POST', body: { on: false } }) : api(`/chat/${id}/leave`, { method: 'POST' })), () => nav('/chat'))}><Icon name="back" /><span className="grow">{channel ? 'Unfollow channel' : 'Exit group'}</span></button>}
      </section>
    </Page>
  );
}
function Rules({ d, act }) {
  const [w, setW] = useState((d.words || []).join(', '));
  return <><label className="tc-row-sel"><Icon name="timer" /><span className="grow">Slow mode</span><select value={d.slow_s || 0} onChange={(e) => act({ slowS: Number(e.target.value) })}>{[[0, 'Off'], [10, 'Every 10 seconds'], [30, 'Every 30 seconds'], [60, 'Every minute'], [300, 'Every 5 minutes'], [900, 'Every 15 minutes']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
    <label className="tc-row-sel"><Icon name="link" /><span className="grow">Members cannot send links</span><input type="checkbox" checked={!!d.no_links} onChange={(e) => act({ noLinks: e.target.checked })} /></label>
    <label className="stack small">Words that are not allowed, with commas between<input value={w} onChange={(e) => setW(e.target.value)} onBlur={() => act({ words: w.split(',').map((x) => x.trim()).filter(Boolean) })} /></label></>;
}
function AddPeople({ id, onClose }) {
  const [q, setQ] = useState(''), [list, setList] = useState([]), [on, setOn] = useState([]);
  useEffect(() => { const t = setTimeout(() => api(`/chat/people?q=${encodeURIComponent(q)}`).then((r) => setList(r.items)).catch(() => { }), 250); return () => clearTimeout(t); }, [q]);
  return <Sheet title="Add people" onClose={onClose}>
    <input className="tc-search" placeholder="Search or phone number" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="tc-pick">{list.map((p) => <label key={p.id} className="tc-person"><input type="checkbox" checked={on.includes(p.id)} onChange={(e) => setOn(e.target.checked ? [...on, p.id] : on.filter((x) => x !== p.id))} /><Avatar p={p} size={34} /><span>{nice(p.name)}</span></label>)}</div>
    <button type="button" className="btn btn-primary" disabled={!on.length} onClick={async () => { try { const r = await api(`/chat/${id}/members`, { method: 'POST', body: { userIds: on } }); if (r.added < on.length) alert(`${on.length - r.added} could not be added (they only let contacts add them to groups).`); onClose(); } catch (e) { alert(e.message); } }}>Add {on.length || ''}</button>
  </Sheet>;
}

export function Starred() {
  const [d, setD] = useState(null);
  useEffect(() => { api('/chat/starred').then(setD).catch(() => setD({ items: [] })); }, []);
  return <Page title="Starred messages" back="/chat" icons={false}>
    {!d ? <div className="tc-skel-list"><div /><div /></div> : !d.items.length ? <div className="tc-empty"><Icon name="star" size={40} /><b>No starred messages</b><span className="small muted">Press and hold any message, then tap Star to keep it here.</span></div>
      : <div className="tc-inbox">{d.items.map((m) => <Link key={m.id} to={`/chat/${m.chat_id}`} className="tc-item-main"><span className="tc-item-text"><span className="tc-item-top"><b>{nice(m.from)} → {nice(m.chat)}</b><small>{when(m.at)}</small></span><span className="tc-item-last">{m.body}</span></span></Link>)}</div>}
  </Page>;
}

export function ChatSettings() {
  const [d, setD] = useState(null), [msg, setMsg] = useState('');
  const load = () => api('/chat/settings').then(setD).catch(() => { });
  useEffect(() => { load(); }, []);
  const put = async (body) => { setD({ ...d, ...Object.fromEntries(Object.entries(body).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), v])) }); try { await api('/chat/settings', { method: 'PUT', body }); chatPrefs(true); setMsg('Saved'); setTimeout(() => setMsg(''), 1500); } catch (e) { setMsg(e.message); load(); } };
  if (!d) return <Page title="Ji Chat settings" back="/chat"><div className="tc-skel-list"><div /></div></Page>;
  const sel = (label, key, value, opts) => <label className="tc-row-sel"><span className="grow">{label}</span><select value={value} onChange={(e) => put({ [key]: key === 'defaultDisappearS' ? Number(e.target.value) : e.target.value })}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>;
  const WHO = [['everyone', 'Everyone'], ['contacts', 'My contacts'], ['nobody', 'Nobody']];
  return (
    <Page title="Ji Chat settings" back="/chat" icons={false}>
      {msg && <p className="small ok-text">{msg}</p>}
      <section className="card tc-info-head"><Avatar p={d.me} size={72} /><b>{nice(d.me.name)}</b>
        <label className="field"><span>About</span><input defaultValue={d.about} maxLength={140} onBlur={(e) => e.target.value !== d.about && put({ about: e.target.value })} /></label>
        <small className="muted">Your name and photo come from your Jamii account and Onea profile.</small></section>
      <section className="card tc-info-rows"><b>Privacy</b>
        {sel('Who sees my last seen and online', 'lastSeen', d.last_seen, WHO)}
        {sel('Who sees my profile photo', 'photo', d.photo, WHO)}
        {sel('Who can add me to groups', 'groupsFrom', d.groups_from, WHO.slice(0, 2))}
        {sel('Who can call me', 'callsFrom', d.calls_from, WHO.slice(0, 2))}
        <label className="tc-row-sel"><span className="grow">Read receipts (blue ticks)<small>If off, you also do not see other people’s. Groups always show them.</small></span><input type="checkbox" checked={d.read_receipts} onChange={(e) => put({ readReceipts: e.target.checked })} /></label>
        {sel('Default timer for new chats', 'defaultDisappearS', d.default_disappear_s, [[0, 'Off'], [86400, '24 hours'], [604800, '7 days'], [7776000, '90 days']].map(([v, l]) => [v, l]))}
      </section>
      <section className="card tc-info-rows"><b>Chats</b>
        <label className="tc-row-sel"><span className="grow">Enter key sends</span><input type="checkbox" checked={d.enter_sends} onChange={(e) => put({ enterSends: e.target.checked })} /></label>
        {sel('Font size', 'fontSize', d.font_size, [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']])}
        {sel('Wallpaper', 'wallpaper', d.wallpaper, [['default', 'Ji Chat'], ['plain', 'Plain'], ['dark', 'Dark'], ['savanna', 'Savanna'], ['ocean', 'Ocean']])}
      </section>
      <section className="card tc-info-rows" id="lists"><b>Broadcast lists</b>
        {d.lists.map((l) => <div key={l.id} className="tc-person"><Icon name="megaphone" /><span className="grow">{l.name} · {l.members}</span><BroadcastButton list={l} /><button type="button" className="btn btn-small btn-ghost" onClick={async () => { await api(`/chat/lists/${l.id}`, { method: 'DELETE' }); load(); }}>Delete</button></div>)}
        <Link to="/chat/new?list=1" className="btn btn-ghost btn-small">New broadcast list</Link>
      </section>
      <section className="card tc-info-rows"><b>Blocked</b>
        {d.blocked.length ? d.blocked.map((p) => <div key={p.id} className="tc-person"><Avatar p={p} size={34} /><span className="grow">{nice(p.name)}</span><button type="button" className="btn btn-small btn-ghost" onClick={async () => { await api(`/chat/block/${p.id}`, { method: 'POST', body: { on: false } }); load(); }}>Unblock</button></div>) : <p className="small muted">Nobody</p>}
      </section>
      <section className="card tc-info-rows"><b>Notifications and apps</b><Link to="/apps" className="tc-row-link"><Icon name="bell" /><span className="grow">Notifications on this phone, and Ji Chat as its own app</span><Icon name="chevron" size={16} /></Link></section>
    </Page>
  );
}
function BroadcastButton({ list }) {
  const [open, setOpen] = useState(false), [t, setT] = useState('');
  return <>{<button type="button" className="btn btn-small btn-primary" onClick={() => setOpen(true)}>Send</button>}{open && <Sheet title={`Broadcast to ${list.name}`} onClose={() => setOpen(false)}><textarea className="tc-search" rows={4} value={t} onChange={(e) => setT(e.target.value)} placeholder="Message" /><button type="button" className="btn btn-primary" disabled={!t.trim()} onClick={async () => { try { const r = await api(`/chat/lists/${list.id}/send`, { method: 'POST', body: { kind: 'text', body: t } }); alert(`Sent to ${r.sent}.${r.skipped ? ` ${r.skipped} have not chatted with you yet.` : ''}`); setOpen(false); } catch (e) { alert(e.message); } }}>Send</button></Sheet>}</>;
}

/** /chat/join/:code */
export function JoinChat() {
  const { code } = useParams(), nav = useNavigate(), [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api(`/chat/join/${code}`).then((r) => { if (r.inside) nav(r.kind === 'community' ? `/chat/community/${r.id}` : `/chat/${r.id}`, { replace: true }); else setD(r); }).catch((e) => setErr(e.message)); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Page title="Invite" subtitle="Ji Chat" back="/chat" icons={false}>
    {err && <div className="tc-empty"><Icon name="link" size={36} /><b>{err}</b></div>}
    {d && <section className="card tc-info-head"><Avatar p={d} size={88} icon={d.kind === 'channel' ? 'channel' : d.kind === 'community' ? 'community' : 'users'} /><b className="tc-info-name">{d.name}</b><small className="muted">{d.kind === 'channel' ? `Channel · ${d.members} followers` : d.kind === 'community' ? 'Community' : `Group · ${d.members} members`}</small>{d.about && <p className="small">{d.about}</p>}
      {d.asked ? <p className="small">You asked to join. An admin will let you in.</p> : <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={async () => { setBusy(true); try { const r = await api(`/chat/join/${code}`, { method: 'POST' }); if (r.asked) setD({ ...d, asked: true }); else nav(r.community ? `/chat/community/${r.community}` : `/chat/${r.id}`, { replace: true }); } catch (e) { setErr(e.message); } setBusy(false); }}>{d.approve ? 'Ask to join' : d.kind === 'channel' ? 'Follow' : 'Join'}</button>}</section>}
  </Page>;
}

/** /chat/with/:userId opens (or starts) a chat with a person from anywhere in Jamii; /chat/to-business?slug=… or ?id=… with a business. */
export function ChatWith({ business = false }) {
  const { userId } = useParams(), [sp] = useSearchParams(), nav = useNavigate(), [err, setErr] = useState('');
  useEffect(() => { if (business && !sp.get('slug') && !sp.get('id')) { nav('/chat', { replace: true }); return; } api(business ? '/chat/business' : '/chat/direct', { method: 'POST', body: business ? (sp.get('slug') ? { slug: sp.get('slug') } : { merchantId: sp.get('id') }) : { userId } }).then((r) => nav(`/chat/${r.id}${sp.get('money') ? '?money=1' : ''}`, { replace: true })).catch((e) => setErr(e.message)); }, [userId, business]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Page title="Ji Chat" back={-1} icons={false}>{err ? <p className="bad-text">{err}</p> : <div className="tc-skel-list"><div /></div>}</Page>;
}