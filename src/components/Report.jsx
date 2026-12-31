/**
 * One way to report anything: openReport({ type, id, name }) from any button.
 * Pick a reason, add a few words, done. The person who is reported never learns who did it.
 * types: post comment item shop user video live station sound event job group ride trip operator business (convex/jamii/care/reports.ts)
 */
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';
import { Sheet } from './Engage.jsx';
import { askSignIn } from './SignIn.jsx';
import { Alert, Btn } from './ui.jsx';

const EV = 'tt:report';
export const openReport = (what) => window.dispatchEvent(new CustomEvent(EV, { detail: what }));

const ALL = [['scam', 'Scam or cheating'], ['fake', 'Fake or not real'], ['copied', 'Copied without permission'], ['rude', 'Insults or hate'], ['sexual', 'Sexual'], ['violent', 'Violence or danger'], ['child', 'Harms a child'], ['illegal', 'Against the law'], ['spam', 'Spam'], ['other', 'Something else']];
const FIRST = { business: ['fake', 'scam', 'illegal'], item: ['fake', 'scam', 'copied', 'illegal'], shop: ['scam', 'fake', 'copied', 'illegal'], job: ['scam', 'fake'], event: ['scam', 'fake', 'illegal'], ride: ['violent', 'rude', 'scam'], trip: ['scam', 'violent', 'rude'], operator: ['scam', 'violent', 'rude'], user: ['fake', 'scam', 'rude'], sound: ['copied'], station: ['copied', 'rude'] };
const reasons = (type) => { const f = FIRST[type] || []; return [...f.map((k) => ALL.find((x) => x[0] === k)), ...ALL.filter((x) => !f.includes(x[0]))]; };
const NAME = { business: 'business', post: 'post', comment: 'comment', item: 'product', shop: 'shop', user: 'person', video: 'video', live: 'live', station: 'station', sound: 'sound', event: 'event', job: 'job', group: 'group', ride: 'ride or driver', trip: 'trip', operator: 'company' };

/** A small button for rows of actions. Give className to match the row it stands in. */
export function ReportButton({ type, id, name, className = 'rpt-btn', size = 16, label = 'Report', onOpen }) {
  return <button type="button" className={className} onClick={() => { onOpen?.(); openReport({ type, id, name }); }} aria-label={label ? undefined : `Report this ${NAME[type]}`}><Icon name="flag" size={size} />{label && <span>{label}</span>}</button>;
}

export default function ReportHost() {
  const { user } = useAuth(), [w, setW] = useState(null), [why, setWhy] = useState(''), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState('');
  useEffect(() => {
    const on = (e) => { if (!user) { askSignIn(); return; } setW(e.detail); setWhy(''); setNote(''); setErr(''); setDone(''); };
    window.addEventListener(EV, on); return () => window.removeEventListener(EV, on);
  }, [user]);
  if (!w) return null;
  const close = () => setW(null), what = NAME[w.type] || 'thing';
  const send = async () => {
    setBusy(true); setErr('');
    try { const r = await api('/care/report', { method: 'POST', body: { type: w.type, id: w.id, why, note: note.trim() || undefined } }); setDone(r.already ? 'You already reported this. We are looking at it.' : 'Thank you. A person at Jamii will look at it.'); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={done ? 'Report sent' : `Report this ${what}`} onClose={close}>
      {done ? <><p className="rpt-done"><Icon name="check" size={20} />{done}</p>
        {w.type === 'ride' && <p className="small muted" style={{ margin: 0 }}>In danger now? Call 999 or 112. Do not wait for us.</p>}
        <Btn onClick={close}>Close</Btn></> : <>
        {w.name && <p className="rpt-what">{w.name}</p>}
        <div className="rpt-why" role="radiogroup" aria-label="What is wrong?">{reasons(w.type).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={why === k} className={why === k ? 'on' : ''} onClick={() => setWhy(k)}>{l}</button>)}</div>
        <textarea rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={why === 'other' ? 'What is wrong?' : 'Tell us more (optional)'} aria-label="Tell us more" />
        <Alert>{err}</Alert>
        <Btn className="btn-lg" loading={busy} disabled={!why || (why === 'other' && note.trim().length < 5)} onClick={send}>Send report</Btn>
        <p className="small muted" style={{ margin: 0 }}>They are not told who reported it.</p></>}
    </Sheet>
  );
}
