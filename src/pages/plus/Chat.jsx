// 73. NEW FILE: src/pages/plus/Chat.jsx
/** Batch 11 — Jamii Chat: "Remind me" on a message and the reminders list (/chat/reminders). Export is in Chat info (server-made, members only). */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { State, useSave, when } from './kit.jsx';

const SOON = [['In 1 hour', 3600_000], ['This evening (19:00)', 'evening'], ['Tomorrow morning (08:00)', 'morning'], ['Next week', 7 * 864e5]];
const atOf = (v) => {
  if (typeof v === 'number') return Date.now() + v;
  const d = new Date(); if (v === 'morning') d.setDate(d.getDate() + 1);
  d.setHours(v === 'evening' ? 19 : 8, 0, 0, 0);
  return d.getTime() <= Date.now() + 60_000 ? d.getTime() + 864e5 : d.getTime();
};

/** A message's "Remind me" sheet. */
export function RemindSheet({ message, onClose }) {
  const [custom, setCustom] = useState(''), [note, setNote] = useState(''), [done, setDone] = useState(''), s = useSave();
  const set = (at) => s.run('x', async () => { await api(`/chat/messages/${message.id}/remind`, { method: 'POST', body: { at, note: note || undefined } }); setDone(when(at)); });
  return <Sheet title="Remind me about this message" onClose={onClose}>
    <div className="stack">
      {message.body && <span className="small muted" style={{ whiteSpace: 'pre-wrap' }}>“{message.body.slice(0, 140)}”</span>}
      <Field label="Note (optional)"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="e.g. Pay for the cake" /></Field>
      {done ? <div className="alert alert-info" role="status">✓ Jamii will remind you {done}. <Link to="/chat/reminders" onClick={onClose}>See reminders</Link></div> : <>
        <div className="row wrap">{SOON.map(([l, v]) => <Btn key={l} variant="ghost" className="btn-small" loading={s.busy === 'x'} onClick={() => set(atOf(v))}>{l}</Btn>)}</div>
        <div className="row wrap"><input type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} aria-label="Pick a time" /><Btn className="btn-small" disabled={!custom} onClick={() => set(new Date(custom).getTime())}>Set</Btn></div>
      </>}
      <Alert>{s.err}</Alert>
    </div>
  </Sheet>;
}

export function ChatReminders() {
  const d = useAsync(() => api('/chat/reminders'), []), s = useSave();
  const del = (x) => s.run(x.id, async () => { await api(`/chat/reminders/${x.id}`, { method: 'DELETE' }); d.reload(); });
  return (
    <Page title="Message reminders" subtitle="Jamii Chat" back="/chat">
      <Alert>{s.err}</Alert>
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="Long-press a message and choose “Remind me”." onRetry={d.reload}>
        <section className="card" style={{ padding: 6 }}>{d.data?.items.map((x) => <div key={x.id} className="list-row" style={{ alignItems: 'center', gap: 8, opacity: x.sent ? 0.6 : 1 }}>
          <Link to={`/chat/${x.chat_id}?m=${x.message_id}`} className="grow" style={{ color: 'inherit' }}><b>{x.note || x.text}</b><span className="small muted" style={{ display: 'block' }}>{x.chat} · {x.sent ? 'reminded' : 'remind'} {when(x.remind_at)}{x.note ? ` · ${x.text}` : ''}</span></Link>
          <Btn variant="ghost" className="btn-small" loading={s.busy === x.id} onClick={() => del(x)}>{x.sent ? 'Remove' : 'Cancel'}</Btn>
        </div>)}</section>
      </State>
    </Page>
  );
}