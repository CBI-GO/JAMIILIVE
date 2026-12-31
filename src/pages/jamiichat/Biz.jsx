/**
 * Ji Chat for a business (in Jamii Business): one inbox for every customer chat, answered by the team as the business.
 * Filters (open, unread, mine, done), labels, give a chat to a staff member, quick replies ("/" in the box),
 * greeting for new customers, away message with opening hours, and the link customers use to chat.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { copyText, api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { Page } from '../../components/ui.jsx';
import { Avatar, nice, useFastPulse, when } from './lib.jsx';

export function BizInbox() {
  const { activeMerchant } = useAuth(), [filter, setFilter] = useState('open'), [d, setD] = useState(null), [err, setErr] = useState('');
  useFastPulse();
  useEffect(() => {
    let t = null, stop = false;
    const load = () => api(`/chat/biz/inbox?filter=${filter}`).then((r) => { if (!stop) setD(r); }).catch((e) => setErr(e.message)).finally(() => { if (!stop) t = setTimeout(load, 4000); });
    load(); return () => { stop = true; clearTimeout(t); };
  }, [filter]);
  return (
    <Page title="Customer chats" subtitle={activeMerchant?.business_name || 'Ji Chat Business'} back="/merchant" action={<Link to="/merchant/chat/settings" className="icon-btn" aria-label="Chat settings"><Icon name="settings" size={20} /></Link>}>
      <div className="chips scroll tc-filters">{[['open', 'Open'], ['unread', 'Unread'], ['mine', 'Mine'], ['closed', 'Done'], ['all', 'All']].map(([k, l]) => <button key={k} type="button" className={`chip ${filter === k ? 'on' : ''}`} onClick={() => setFilter(k)}>{l}</button>)}</div>
      {err && <p className="bad-text">{err}</p>}
      {!d ? <div className="tc-skel-list">{[1, 2, 3].map((i) => <div key={i} />)}</div> : !d.items.length ? <div className="tc-empty"><Icon name="message" size={40} /><b>No customer chats {filter === 'open' ? 'waiting' : 'here'}</b><span className="small muted">Customers chat with you from your page, your shop and your QR code. Share your chat link from Settings.</span><Link to="/merchant/chat/settings" className="btn btn-primary">Chat settings</Link></div>
        : <div className="tc-inbox">{d.items.map((c) => <Link key={c.id} to={`/merchant/chat/${c.id}`} className="tc-item-main">
          <Avatar p={c.customer} size={48} />
          <span className="tc-item-text"><span className="tc-item-top"><b>{nice(c.customer?.name || 'Customer')}</b><small className={c.unread ? 'new' : ''}>{when(c.last_at)}</small></span>
            <span className="tc-item-bot"><span className="tc-item-last">{!c.from_customer && <b>You: </b>}{c.last_text}</span>{c.label && <span className="tc-label">{c.label}</span>}{c.unread > 0 && <span className="tc-badge">{c.unread}</span>}</span>
            {c.assignee && <small className="muted">With {nice(c.assignee.name).split(' ')[0]}</small>}</span></Link>)}</div>}
    </Page>
  );
}

export function BizChatSettings() {
  const [d, setD] = useState(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api('/chat/biz-settings').then(setD).catch((e) => setMsg(e.message)); }, []);
  if (!d) return <Page title="Chat settings" back="/merchant/chat">{msg ? <p className="bad-text">{msg}</p> : <div className="tc-skel-list"><div /></div>}</Page>;
  const set = (k) => (e) => setD({ ...d, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async () => { setBusy(true); setMsg(''); try { await api('/chat/biz-settings', { method: 'PUT', body: { greeting: d.greeting, away: d.away, awayOn: d.away_on, hours: d.hours, quick: d.quick.filter((q) => q.short && q.text), labels: d.labels.filter(Boolean), about: d.about, aiOn: d.ai_on, aiFacts: d.ai_facts } }); setMsg('Saved'); } catch (e) { setMsg(e.message); } setBusy(false); };
  const link = d.slug ? `${location.origin}/chat/to-business?slug=${d.slug}` : null;
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return (
    <Page title="Chat settings" subtitle="Ji Chat Business" back="/merchant/chat">
      {link && <section className="card stack"><b>Your chat link</b><span className="small muted">Put it on your poster, receipts and social pages. Customers tap it and chat with you in Ji Chat.</span><div className="tc-invite"><Icon name="link" /><span className="grow small">{link}</span><button type="button" className="btn btn-small btn-ghost" onClick={() => { if (navigator.share) navigator.share({ url: link }).catch(() => { }); else copyText(link); }}>Share</button></div></section>}
      <section className="card stack"><b>About the business</b><textarea rows={2} value={d.about} onChange={set('about')} maxLength={500} placeholder="What you sell, where you are" /></section>
      <section className="card stack"><b>Greeting</b><span className="small muted">Sent by itself when a customer chats with you for the first time.</span><textarea rows={2} value={d.greeting} onChange={set('greeting')} maxLength={1000} placeholder="Karibu! How can we help you today?" /></section>
      <section className="card stack"><b>Away message</b><textarea rows={2} value={d.away} onChange={set('away')} maxLength={1000} placeholder="We are closed now. We open at 8 am and will answer you then." />
        <label className="check"><input type="checkbox" checked={d.away_on} onChange={set('away_on')} /> Send it now to everyone who writes (otherwise only outside opening hours)</label>
        <b className="small">Opening hours</b>
        {DAYS.map((dn, i) => { const h = d.hours.find((x) => x.day === i); return <div key={dn} className="tc-hours"><label className="check"><input type="checkbox" checked={!!h} onChange={(e) => setD({ ...d, hours: e.target.checked ? [...d.hours, { day: i, from: '08:00', to: '18:00' }] : d.hours.filter((x) => x.day !== i) })} /> {dn}</label>{h && <><input type="time" value={h.from} onChange={(e) => setD({ ...d, hours: d.hours.map((x) => (x.day === i ? { ...x, from: e.target.value } : x)) })} /><span>to</span><input type="time" value={h.to} onChange={(e) => setD({ ...d, hours: d.hours.map((x) => (x.day === i ? { ...x, to: e.target.value } : x)) })} /></>}</div>; })}
      </section>
      <section className="card stack"><b>Quick AI answers</b><label className="check"><input type="checkbox" checked={!!d.ai_on} onChange={set('ai_on')} /> Let Quick AI answer when nobody on the team does</label><span className="small muted">It uses only what you write here, your items and your hours. When it does not know, it says a person will answer. Every answer shows it is from Quick AI.</span><textarea rows={5} value={d.ai_facts || ''} onChange={set('ai_facts')} maxLength={3000} placeholder="Delivery in town is KES 100. We are next to the bus stage. No returns on fresh food." /></section>
      <section className="card stack"><b>Quick replies</b><span className="small muted">Type / and the short word in a chat to send the full answer.</span>
        {d.quick.map((q, i) => <div key={i} className="tc-quick-row"><input value={q.short} placeholder="price" onChange={(e) => setD({ ...d, quick: d.quick.map((x, k) => (k === i ? { ...x, short: e.target.value.replace(/[^a-z0-9_-]/gi, '') } : x)) })} /><textarea rows={2} value={q.text} placeholder="Our prices start at KES 500…" onChange={(e) => setD({ ...d, quick: d.quick.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)) })} /><button type="button" className="tc-icon" onClick={() => setD({ ...d, quick: d.quick.filter((_, k) => k !== i) })} aria-label="Remove"><Icon name="trash" size={18} /></button></div>)}
        <button type="button" className="btn btn-ghost btn-small" onClick={() => setD({ ...d, quick: [...d.quick, { short: '', text: '' }] })}><Icon name="plus" size={16} /> Add a quick reply</button>
      </section>
      <section className="card stack"><b>Labels</b><span className="small muted">To sort chats: New customer, Order, Paid…</span><input value={d.labelsText ?? d.labels.join(', ')} onChange={(e) => setD({ ...d, labelsText: e.target.value, labels: e.target.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20) })} /></section>
      {msg && <p className={msg === 'Saved' ? 'ok-text' : 'bad-text'}>{msg}</p>}
      <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={save}>Save</button>
    </Page>
  );
}