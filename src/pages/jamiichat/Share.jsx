/** "Send in Jamii Chat": share a post, reel, item, event or any Jamii page into one or more chats. */
import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { Avatar, nice } from './lib.jsx';

export default function SendToChat({ text, url, onDone }) {
  const [chats, setChats] = useState(null), [on, setOn] = useState([]), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  useEffect(() => { api('/chat/inbox').then((r) => setChats(r.items.slice(0, 40))).catch(() => setChats([])); }, []);
  if (!chats) return <p className="small muted">Loading your chats…</p>;
  if (!chats.length) return <p className="small muted">Start a chat in Jamii Chat first.</p>;
  const send = async () => {
    setBusy(true); setMsg('');
    try { for (const id of on) await api(`/chat/${id}/messages`, { method: 'POST', body: { kind: 'text', body: `${note ? `${note}\n` : ''}${text ? `${text}\n` : ''}${url}` } }); setMsg(`Sent to ${on.length} chat${on.length > 1 ? 's' : ''}`); setOn([]); onDone?.(); }
    catch (e) { setMsg(e.message); }
    setBusy(false);
  };
  return (
    <div className="tc-share">
      <div className="tc-share-row">{chats.map((c) => <button key={c.id} type="button" className={on.includes(c.id) ? 'on' : ''} onClick={() => setOn(on.includes(c.id) ? on.filter((x) => x !== c.id) : on.length < 5 ? [...on, c.id] : on)}><Avatar p={{ id: c.other || c.id, name: c.name, photo: c.photo }} size={48} icon={c.kind === 'group' ? 'users' : undefined} /><small>{nice(c.name).split(' ')[0]}</small></button>)}</div>
      {on.length > 0 && <div className="tc-fwd-send"><input placeholder="Add a message" value={note} onChange={(e) => setNote(e.target.value)} /><button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={send}>Send</button></div>}
      {msg && <p className="small ok-text">{msg}</p>}
    </div>
  );
}