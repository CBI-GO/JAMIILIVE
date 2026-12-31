/** Reports: the page of Jamii moderators (and the owner). Everything people reported, in one list. */
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Sheet } from '../components/Engage.jsx';
import { Img } from './Market.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../components/ui.jsx';

const KIND = { post: 'Post', comment: 'Comment', item: 'Product', shop: 'Shop', user: 'Person', video: 'Video', live: 'Live', station: 'Station', sound: 'Sound', title: 'Netiplay film', event: 'Event', job: 'Job', group: 'Group', ride: 'Ride', trip: 'Trip', operator: 'Transport company', chat: 'Chat' };
const DID = { keep: 'Kept', hide: 'Taken down', pause: 'Posting paused', done: 'Dealt with', restored: 'Put back' };
const ago = (d) => { const m = (Date.now() - Date.parse(d)) / 6e4; return m < 1 ? 'now' : m < 60 ? `${Math.floor(m)} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`; };
/** Where the owner acts on things that hold money. */
const DESK = { shop: ['/admin/glance', 'Shops'], user: ['/admin', 'Admin desk'], event: ['/admin', 'Admin desk'], ride: ['/admin/drivers', 'Drivers'], station: ['/admin/media-houses', 'Media houses'] };

export default function Moderation() {
  const { has } = useAuth(), [sp, setSp] = useSearchParams(), admin = has('admin'), tab = sp.get('tab') || 'open', list = ['open', 'owner', 'done'].includes(tab);
  const d = useAsync(() => (list ? api(`/care/reports?tab=${tab}`) : Promise.resolve(null)), [tab]), [act, setAct] = useState(null), w = d.data?.waiting;
  if (!admin && !has('moderator')) return <Page title="Reports" back="/"><Alert>This page is for Jamii moderators.</Alert></Page>;
  const tabs = [['open', 'Waiting', w?.open], ['owner', admin ? 'For you' : 'With the owner', w?.owner], ['done', 'Done'], ...(admin ? [['appeals', 'Appeals'], ['team', 'Moderators']] : [])];
  const items = list && d.data?.items;
  return (
    <Page title="Reports" subtitle="Jamii safety" back={admin ? '/owner' : '/'}>
      <div className="chips rpt-tabs" role="tablist">{tabs.map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setSp(k === 'open' ? {} : { tab: k }, { replace: true })}>{l}{n > 0 ? ` ${n}` : ''}</button>)}</div>
      {d.error && <Alert>{d.error}</Alert>}
      {list && !items && !d.error && <div className="lv-skel"><div /><div /></div>}
      {items && !items.length && <div className="empty-card"><Icon name="check" size={28} /><b>{tab === 'done' ? 'Nothing decided yet' : 'Nothing is waiting'}</b><span className="small muted">{tab === 'open' ? 'New reports come to your bell.' : ''}</span></div>}
      {items && <div className="rpt-list">{items.map((x) => <Case key={x.type + x.id} x={x} tab={tab} admin={admin} onAct={(action) => setAct({ action, x })} />)}</div>}
      {tab === 'appeals' && admin && <Appeals />}
      {tab === 'team' && admin && <Team />}
      {act && <Decide {...act} admin={admin} onClose={() => setAct(null)} onDone={() => { setAct(null); d.reload(); }} />}
    </Page>
  );
}

function Case({ x, tab, admin, onAct }) {
  const desk = admin && DESK[x.type], decide = tab !== 'done' && (admin || (tab === 'open' && !x.owner?.team));
  return (
    <article className={`rpt-case ${x.urgent ? 'urgent' : ''}`}>
      <header>{x.picture ? <Img src={x.picture} alt="" seed={x.id} /> : <span className="rpt-ico"><Icon name="flag" size={20} /></span>}
        <div className="grow"><small>{KIND[x.type] || 'Report'}{x.count > 1 ? `, ${x.count} reports` : ''}{x.urgent ? ', urgent' : ''}</small><b>{x.title}</b>
          {x.owner && <span className="small muted">By {x.type === 'user' ? 'this person' : x.owner.name}{x.owner.team ? ' (Jamii team)' : ''}{x.owner.paused_until ? `, cannot post until ${new Date(x.owner.paused_until).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}` : ''}</span>}</div>
        {x.state !== 'shown' && <span className="tag">{x.state === 'gone' ? 'Not there now' : 'Hidden'}</span>}</header>
      {x.text && x.text !== x.title && <p className="rpt-text">{x.text}</p>}
      <ul>{x.reports.map((r, i) => <li key={i}><b>{r.why}</b>{r.note && <span>{r.note}</span>}<small className="muted">{ago(r.at)}{r.from ? `, from ${r.from}` : ''}</small>
        {r.messages.length > 0 && <div className="rpt-msgs">{r.messages.map((m, k) => <p key={k} className={m.mine ? 'mine' : ''}><small>{m.mine ? 'Who reported' : 'The other'}</small>{m.text}</p>)}</div>}</li>)}</ul>
      {x.decided && tab === 'done' && <p className="small muted" style={{ margin: 0 }}>{DID[x.decided.what] || 'Decided'}{x.decided.by ? ` by ${x.decided.by}` : ''}, {ago(x.decided.at)}{x.decided.why ? `. Why: ${x.decided.why}` : ''}</p>}
      <footer>
        {x.link && x.state === 'shown' && <Link className="btn btn-ghost btn-small" to={x.link}>Look at it</Link>}
        {decide && x.can.hide && <Btn className="btn-small" variant="danger" onClick={() => onAct('hide')}>{x.type === 'live' ? 'Stop this live' : 'Take it down'}</Btn>}
        {decide && x.can.pause && <Btn className="btn-small" variant="ghost" onClick={() => onAct('pause')}>Pause posting</Btn>}
        {decide && <Btn className="btn-small" variant="ghost" onClick={() => onAct('keep')}>Nothing wrong</Btn>}
        {tab === 'open' && !admin && x.type !== 'title' && <Btn className="btn-small" variant="ghost" onClick={() => onAct('owner')}>Ask the owner</Btn>}
        {decide && admin && desk && <Link className="btn btn-ghost btn-small" to={desk[0]}>{desk[1]}</Link>}
        {decide && admin && !x.can.hide && <Btn className="btn-small" variant="ghost" onClick={() => onAct('done')}>I dealt with it</Btn>}
        {tab === 'done' && x.can.restore && <Btn className="btn-small" variant="ghost" onClick={() => onAct('restore')}>Put it back</Btn>}
        {tab === 'done' && x.type === 'user' && x.owner?.paused_until && x.can.pause && <Btn className="btn-small" variant="ghost" onClick={() => onAct('restore')}>Let them post again</Btn>}
      </footer>
    </article>
  );
}

const ASK = {
  hide: ['Take it down?', 'Nobody will see it any more. The person is told, with your reason.', 'Take it down'], pause: ['Pause posting?', 'It stays, but this person cannot post, comment, sell new things or go live for a while. Paying and chatting still work.', 'Pause posting'],
  keep: ['Nothing wrong?', 'The report is closed and everything stays as it is.', 'Close the report'], owner: ['Ask the owner?', 'The owner of Jamii decides this one. Write what you found.', 'Send to the owner'],
  done: ['Dealt with?', 'Use this after you acted on your own admin page.', 'Close the report'], restore: ['Undo it?', 'It goes back to how it was, and the person is told.', 'Put it back'],
};
function Decide({ action, x, admin, onClose, onDone }) {
  const [note, setNote] = useState(''), [hours, setHours] = useState(24), [busy, setBusy] = useState(false), [err, setErr] = useState(''), must = ['hide', 'pause'].includes(action), [title, text, go] = ASK[action];
  const send = async () => { setBusy(true); setErr(''); try { await api('/care/reports/decide', { method: 'POST', body: { type: x.type, id: x.id, action, hours, note: note.trim() || undefined } }); onDone(); } catch (e) { setErr(e.message); setBusy(false); } };
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="rpt-what">{x.title}</p><p className="small muted" style={{ margin: 0 }}>{text}</p>
      {action === 'pause' && <div className="chips">{[[24, '1 day'], [72, '3 days'], [168, '7 days'], ...(admin ? [[720, '30 days']] : [])].map(([h, l]) => <button key={h} type="button" className={`chip ${hours === h ? 'on' : ''}`} onClick={() => setHours(h)}>{l}</button>)}</div>}
      {(must || action === 'owner') && <textarea rows={3} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder={must ? 'Why? The person sees this.' : 'What did you find?'} aria-label="Reason" />}
      <Alert>{err}</Alert>
      <Btn className="btn-lg" variant={action === 'hide' ? 'danger' : 'primary'} loading={busy} disabled={must && note.trim().length < 3} onClick={send}>{go}</Btn>
    </Sheet>
  );
}

function Team() {
  const d = useAsync(() => api('/care/team'), []), [phone, setPhone] = useState(''), [msg, setMsg] = useState({}), [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setMsg({}); try { setMsg({ ok: await fn() }); d.reload(); } catch (e) { setMsg({ err: e.message }); } finally { setBusy(false); } };
  return (
    <section className="card stack">
      <h3 style={{ margin: 0 }}>Moderators</h3>
      <p className="small muted" style={{ margin: 0 }}>A moderator sees this list of reports and nothing else: no money, no phone numbers, no admin pages, not even who sent a report. They keep their own ordinary account.</p>
      {(d.data?.items || []).map((m) => <div key={m.id} className="list-row"><span><b>{m.name}</b> <span className="small muted">{m.phone}</span></span><Btn className="btn-small" variant="ghost" disabled={busy} onClick={() => window.confirm(`Remove ${m.name} as a moderator?`) && run(async () => { await api(`/care/team/${m.id}`, { method: 'DELETE' }); return `${m.name} is not a moderator any more.`; })}>Remove</Btn></div>)}
      {d.data && !d.data.items.length && <p className="small" style={{ margin: 0 }}>Nobody yet. Until you add someone, every report comes to you.</p>}
      <Field label="Phone number of the person" hint="They must have a Jamii account"><input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" /></Field>
      <Btn loading={busy} disabled={phone.replace(/\D/g, '').length < 9} onClick={() => run(async () => { const r = await api('/care/team', { method: 'POST', body: { phone } }); setPhone(''); return `${r.name} is a moderator now.`; })}>Make moderator</Btn>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err || d.error}</Alert>
    </section>
  );
}

function Appeals() {
  const d = useAsync(() => api('/social/moderation'), []), nav = useNavigate(), [err, setErr] = useState(''), x = d.data;
  const say = async (path, status) => { setErr(''); try { await api(`/social/moderation/${path}`, { method: 'POST', body: { status } }); d.reload(); } catch (e) { setErr(e.message); } };
  return <>
    <Alert>{err || d.error}</Alert>
    {x && !x.appeals.length && !x.organisations.length && <div className="empty-card"><Icon name="check" size={28} /><b>No appeals</b></div>}
    {x?.appeals.map((a) => <article key={a.id} className="rpt-case"><header><span className="rpt-ico"><Icon name="chat" size={20} /></span><div className="grow"><small>Appeal</small><b>{a.user_name}</b></div></header><p className="rpt-text">{a.reason}</p><footer>{a.post_id && <Btn className="btn-small" variant="ghost" onClick={() => nav(`/onea/p/${a.post_id}`)}>Look at it</Btn>}<Btn className="btn-small" onClick={() => say(`appeals/${a.id}/resolve`, 'resolved')}>Agree</Btn><Btn className="btn-small" variant="ghost" onClick={() => say(`appeals/${a.id}/resolve`, 'dismissed')}>Do not agree</Btn></footer><p className="small muted" style={{ margin: 0 }}>To put something back, open Done.</p></article>)}
    {x?.organisations.map((o) => <article key={o.id} className="rpt-case"><header><span className="rpt-ico"><Icon name="store" size={20} /></span><div className="grow"><small>Organisation check</small><b>{o.organisation_name}</b><span className="small muted">Asked by {o.user_name}</span></div></header><p className="rpt-text">{[o.website, o.ref && `Registration ${o.ref}`].filter(Boolean).join(', ') || 'No website or number given'}</p><footer><Btn className="btn-small" onClick={() => say(`organisations/${o.id}/review`, 'approved')}>Approve</Btn><Btn className="btn-small" variant="ghost" onClick={() => say(`organisations/${o.id}/review`, 'rejected')}>Refuse</Btn></footer></article>)}
  </>;
}
