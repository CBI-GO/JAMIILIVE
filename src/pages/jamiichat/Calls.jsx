/**
 * The calling page (/chat/calls): Recent, Contacts, Keypad, Voicemail. The line to call from is chosen on top when there is more than one.
 * Tapping a person opens every way to reach them. SMS, WhatsApp and a normal call open the phone's own apps.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Sheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { useDo } from '../services/kit.jsx';
import { VoiceMails, lineNow, setLineNow, startCall } from './Numbers.jsx';
import { DialPad } from './Phone.jsx';
import { readContacts } from './vcard.js';
import { Avatar, clearMissed, dur, nice, useFastPulse, usePulse, when } from './lib.jsx';
import './calls.css';

const TABS = [['recent', 'Recent', 'clock'], ['contacts', 'Contacts', 'contact'], ['keypad', 'Keypad', 'grid'], ['voicemail', 'Voicemail', 'mic']];
const post = (path, body = {}, method = 'POST') => api(path, { method, body });
const wa = (n) => `https://wa.me/${n.replace(/\D/g, '')}`;
const INVITE = () => `Call and chat with me free on Jamii: ${location.origin}/welcome`;

/** /chat/dial was the old address of the keypad. */
export function DialLink() { const [sp] = useSearchParams(), to = new URLSearchParams(sp); to.set('tab', 'keypad'); return <Navigate to={`/chat/calls?${to}`} replace />; }

/** Sends contacts in small parts, so a long list never stops halfway without a word. */
async function sendAll(items, say) {
  const sum = { added: 0, changed: 0, skipped: 0, found: 0 }; let part = [], n = 0;
  const go = async () => { if (!part.length) return; const r = await post('/contacts', { items: part }); for (const k of Object.keys(sum)) sum[k] += r[k]; part = []; n = 0; };
  for (const [i, c] of items.entries()) { if (part.length >= 40 || n + c.numbers.length > 80) { await go(); say(`${i} of ${items.length}`); } part.push(c); n += c.numbers.length; }
  await go(); return sum;
}
const canPick = () => 'contacts' in navigator && !!navigator.contacts?.select;

/** Phone contacts (Android asks the person which ones), or a contacts file (iPhone and everything else), or typed. */
export function AddContacts({ onClose, onDone, first }) {
  const [one, setOne] = useState(first || { name: '', number: '', email: '' }), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(''), file = useRef(null);
  const run = async (what, fn) => { setBusy(what); setErr(''); setOk(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const save = (list) => run('all', async () => { if (!list.length) { setErr('No phone numbers were found there'); return; } const r = await sendAll(list, (s) => setOk(s)); setOk(`${r.added} new, ${r.changed} already here${r.skipped ? `, ${r.skipped} left out` : ''}. ${r.found} on Jamii.`); onDone(); });
  const pick = async () => { let list; try { list = await navigator.contacts.select(['name', 'tel', 'email'], { multiple: true }); } catch { return; } if (list.length) save(list.map((c) => ({ name: (c.name?.[0] || '').slice(0, 80), numbers: (c.tel || []).slice(0, 6), email: c.email?.[0] }))); };
  const read = async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; if (f.size > 20e6) { setErr('This file is too big'); return; } save(readContacts(await f.text())); };
  const add = (e) => { e.preventDefault(); run('one', async () => { await post('/contacts', { items: [{ name: one.name.trim(), numbers: one.number ? [one.number] : [], userId: one.userId, email: one.email || undefined }] }); onDone(); onClose(); }); };
  return <Sheet title={first ? 'Save contact' : 'Add contacts'} onClose={onClose}><div className="stack">
    {!first && <><p className="cl-safe"><Icon name="lock" size={18} /><span>Your list is private. Only you see it, nobody is told that you saved them, and you can delete it at any time.</span></p>
      {canPick() && <Btn className="btn-lg" loading={busy === 'all'} onClick={pick}><Icon name="phone" size={18} /> Choose from my phone</Btn>}
      <input ref={file} type="file" accept=".vcf,text/vcard,text/x-vcard" hidden onChange={read} /><Btn variant={canPick() ? 'ghost' : 'primary'} loading={busy === 'all' && !canPick()} onClick={() => file.current?.click()}><Icon name="doc" size={18} /> Contacts file (.vcf)</Btn>
      {!canPick() && <small className="muted">This browser does not share contacts by itself. On iPhone: open Contacts, tap Lists, hold a list, tap Export, and save the file. Then choose it here.</small>}<div className="cl-or">or add one</div></>}
    <Alert>{err}</Alert><Alert kind="ok">{ok}</Alert>
    <form className="stack" onSubmit={add}><Field label="Name"><input value={one.name} onChange={(e) => setOne({ ...one, name: e.target.value })} maxLength={80} required /></Field>
      {!one.userId && <Field label="Phone number"><input inputMode="tel" value={one.number} onChange={(e) => setOne({ ...one, number: e.target.value })} placeholder="0712 345 678" required /></Field>}
      <Field label="Email (optional)"><input type="email" value={one.email} onChange={(e) => setOne({ ...one, email: e.target.value })} /></Field><Btn type="submit" variant={first || canPick() ? 'primary' : 'ghost'} loading={busy === 'one'}>Save</Btn></form></div></Sheet>;
}

/** Everything one can do with a person. p: { id?, name, user?, numbers: [{ number, show }], email?, chat_id? } */
export function PersonSheet({ p, log = [], onClose, onChanged }) {
  const nav = useNavigate(), [n, setN] = useState(0), [mail, setMail] = useState(p.email || null), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [edit, setEdit] = useState(null), num = p.numbers[n], u = p.user;
  useEffect(() => { if (p.id) api(`/contacts/${p.id}`).then((r) => setMail(r.mail)).catch(() => { }); }, [p.id]);
  const chat = async () => (p.chat_id || (await post('/chat/direct', u ? { userId: u.id } : { phone: num.show })).id);
  const go = async (k, fn) => { setBusy(k); setErr(''); try { await fn(); } catch (e) { setErr(e.message); setBusy(''); } };
  const call = (kind) => go(kind, async () => startCall(await chat(), kind, nav));
  const cell = num && !num.jamii, mine = log.filter((c) => (u && c.user_id === u.id) || (p.id && c.contact_id === p.id) || (num && c.number === num.show)).slice(0, 5);
  const act = (icon, label, o) => { const inner = <><span>{busy === o.k ? <span className="spinner" /> : <Icon name={icon} size={22} />}</span><small>{label}</small></>; return o.href ? <a key={label} className={`cl-act ${o.c || ''}`} href={o.href} target={o.blank ? '_blank' : undefined} rel="noopener">{inner}</a> : <button key={label} type="button" className={`cl-act ${o.c || ''}`} disabled={!!busy} onClick={o.on}>{inner}</button>; };
  if (edit) return <Sheet title="Change contact" onClose={() => setEdit(null)}><form className="stack" onSubmit={(e) => { e.preventDefault(); go('save', async () => { await post(`/contacts/${p.id}`, edit, 'PUT'); onChanged(); onClose(); }); }}><Alert>{err}</Alert><Field label="Name"><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} maxLength={80} required /></Field><Field label="Email (optional)"><input type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field><Btn type="submit" loading={busy === 'save'}>Save</Btn><button type="button" className="link" onClick={() => { if (window.confirm(`Delete ${p.name} from your contacts?`)) go('del', async () => { await api(`/contacts/${p.id}`, { method: 'DELETE' }); onChanged(); onClose(); }); }}>Delete this contact</button></form></Sheet>;
  return <Sheet title="" onClose={onClose}><div className="cl-who">
    <Avatar p={{ id: u?.id || p.id, name: p.name, photo: u?.photo || p.photo }} size={84} /><b>{nice(p.name)}</b>
    <small className="muted">{u ? (u.name && nice(u.name) !== nice(p.name) ? `${nice(u.name)} on Jamii` : 'On Jamii') : 'Not on Jamii yet'}</small>
    {p.numbers.length > 0 && <div className="chips">{p.numbers.map((x, i) => <button key={x.number} type="button" className={`chip ${i === n ? 'on' : ''}`} onClick={() => setN(i)}>{x.show}</button>)}</div>}
    <Alert>{err}</Alert>
    <div className="cl-acts">
      {u && [act('call', 'Free call', { k: 'voice', c: 'go', on: () => call('voice') }), act('video', 'Video', { k: 'video', c: 'go', on: () => call('video') }), act('message', 'Message', { k: 'chat', on: () => go('chat', async () => nav(`/chat/${await chat()}`)) })]}
      {cell && [act('phone', 'Normal call', { href: `tel:+${num.number}` }), act('comment', 'SMS', { href: `sms:+${num.number}` }), act('chat', 'WhatsApp', { href: wa(num.number), blank: true })]}
      {mail && act('mail', 'Chat mail', { on: () => nav(`/chat/mail/write?to=${encodeURIComponent(mail)}`) })}
      {!u && cell && act('send', 'Invite', { href: `sms:+${num.number}?body=${encodeURIComponent(INVITE())}` })}
    </div>
    {cell && <small className="muted">Normal call, SMS and WhatsApp open your phone’s own apps. They use your airtime or data.</small>}
    {mine.length > 0 && <div className="cl-past">{mine.map((c) => <span key={c.id} className={c.missed ? 'bad-text' : ''}><Icon name={way(c)[1]} size={15} />{how(c)}<small>{when(c.at)}</small></span>)}</div>}
    {p.id ? <button type="button" className="link" onClick={() => setEdit({ name: p.name, email: p.email || '' })}>Change or delete</button> : p.save && <button type="button" className="btn btn-ghost" onClick={p.save}><Icon name="plus" size={17} /> Save to contacts</button>}
  </div></Sheet>;
}

const way = (c) => (c.way === 'cell' ? ['Cellular', 'phone'] : c.kind === 'video' ? ['Video', 'video'] : ['Jamii call', 'call']);
const how = (c) => `${c.missed ? 'Missed' : c.out ? 'Outgoing' : 'Incoming'} · ${way(c)[0]}${c.practice ? ' (practice)' : ''}${c.line ? ` · ${c.line.name}` : ''}${c.seconds ? ` · ${dur(c.seconds)}` : ''}`;

export default function Calls() {
  useFastPulse(); const pulse = usePulse(), nav = useNavigate(), [sp, setSp] = useSearchParams(), tab = TABS.some(([k]) => k === sp.get('tab')) ? sp.get('tab') : 'recent';
  const log = useAsync(() => api('/chat/calls'), []), book = useAsync(() => api('/contacts'), []), voice = useAsync(() => api('/voice/me'), []), go = useDo(voice.reload);
  const [line, setLine] = useState(lineNow()), [only, setOnly] = useState('all'), [q, setQ] = useState(''), [who, setWho] = useState(null), [add, setAdd] = useState(null), [err, setErr] = useState(''), lines = voice.data?.lines || [], items = log.data?.items || [];
  const missed = pulse.missed;
  useEffect(() => { if (tab !== 'recent' || !log.data) return; post('/chat/calls/seen').then(clearMissed).catch(() => { }); }, [tab, !!log.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (missed) log.reload(); }, [missed]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = lines.find((l) => l.key === line) || lines.find((l) => l.primary) || lines[0], pickLine = (l) => { setLineNow(l.primary ? '' : l.key); setLine(l.primary ? '' : l.key); };
  const people = useMemo(() => { const w = q.trim().toLowerCase(), d = w.replace(/\D/g, ''); return (book.data?.items || []).filter((c) => !w || c.name.toLowerCase().includes(w) || (d.length > 2 && c.numbers.some((n) => n.show.replace(/\D/g, '').includes(d) || n.number.includes(d)))); }, [book.data, q]);
  const shown = items.filter((c) => (only === 'all' || (only === 'missed' ? c.missed : only === 'cell' ? c.way === 'cell' : c.kind === 'video')));
  const again = async (c) => { setErr(''); try { if (c.way === 'cell') nav(`/chat/calls?tab=keypad&n=${encodeURIComponent(c.number)}`); else await startCall(c.chat_id, c.kind, nav); } catch (e) { setErr(e.message); } };
  const open = (c) => { if (c.group) { nav(`/chat/${c.chat_id}`); return; } const saved = book.data?.items.find((b) => (c.user_id && b.user?.id === c.user_id) || b.id === c.contact_id); setWho(saved || { name: c.name, photo: c.photo, user: c.user_id ? { id: c.user_id, name: c.name, photo: c.photo } : null, chat_id: c.chat_id, numbers: c.number ? [{ show: c.number, number: c.number.replace(/\D/g, '').replace(/^0/, '254') }] : [], save: () => { setWho(null); setAdd({ name: nice(c.user_id ? c.name : ''), number: c.number || '', email: '', userId: c.user_id || undefined }); } }); };
  let letter = '';
  return <Page title="Calls" subtitle={from ? `From ${from.show}` : 'Ji Chat'} back="/chat" icons={false} action={<div className="tc-top-acts"><Link to="/chat/new?meeting=1" className="icon-btn" aria-label="Make a call link"><Icon name="link" size={20} /></Link><Link to="/chat/numbers" className="icon-btn" aria-label="My numbers"><Icon name="settings" size={20} /></Link></div>}>
    <div className="cl">
      <nav className="cl-tabs" aria-label="Calls">{TABS.map(([k, l, ic]) => <button key={k} type="button" className={tab === k ? 'on' : ''} aria-current={tab === k ? 'page' : undefined} onClick={() => setSp(k === 'recent' ? {} : { tab: k }, { replace: true })}><Icon name={ic} size={20} /><span>{l}</span>{k === 'voicemail' && voice.data?.unheard > 0 && <i>{voice.data.unheard}</i>}</button>)}</nav>
      {lines.length > 1 && tab !== 'voicemail' && <div className="cl-lines" role="group" aria-label="Call from">{lines.map((l, i) => <button key={l.key} type="button" className={from?.key === l.key ? 'on' : ''} aria-pressed={from?.key === l.key} onClick={() => pickLine(l)}><b>{/^(Main|Number \d+)$/.test(l.name) ? `Line ${i + 1}` : l.name}</b><small>{l.show}</small></button>)}</div>}
      <Alert>{err}</Alert>
      {tab === 'recent' && <>
        <div className="chips scroll">{[['all', 'All'], ['missed', 'Missed'], ['video', 'Video'], ['cell', 'Cellular']].map(([k, l]) => <button key={k} type="button" className={`chip ${only === k ? 'on' : ''}`} onClick={() => setOnly(k)}>{l}</button>)}</div>
        <Alert>{log.error}</Alert>{!log.data && !log.error && <div className="tc-skel-list">{[1, 2, 3, 4].map((i) => <div key={i} />)}</div>}
        {log.data && !shown.length && <div className="tc-empty"><Icon name="call" size={40} /><b>{only === 'missed' ? 'No missed calls' : 'No calls yet'}</b><span className="small muted">Calls between people on Jamii are free.</span><Btn onClick={() => setSp({ tab: 'contacts' })}>Call somebody</Btn></div>}
        <div className="cl-list">{shown.map((c) => <div key={`${c.way}${c.id}`} className="cl-row"><button type="button" className="cl-main" onClick={() => open(c)}><Avatar p={{ id: c.user_id || c.chat_id || c.number, name: c.name, photo: c.photo }} size={48} icon={c.group ? 'users' : /^[0+]/.test(c.name) ? 'user' : undefined} />
          <span className="grow"><b className={c.missed ? 'bad-text' : ''}>{nice(c.name)}</b><small><Icon name={way(c)[1]} size={14} />{how(c)}</small></span><time>{when(c.at)}</time></button>
          <button type="button" className="cl-call" onClick={() => again(c)} aria-label={`Call ${c.name}`}><Icon name={c.kind === 'video' ? 'video' : 'call'} size={20} /></button></div>)}</div>
        {log.data && <p className="small muted center">Calls that go through Jamii show here. Calls to your SIM card stay in your phone’s own list.</p>}</>}
      {tab === 'contacts' && <>
        <div className="cl-find"><input className="tc-search" placeholder="Name or number" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search contacts" /><Btn onClick={() => setAdd({})}><Icon name="plus" size={18} /> Add</Btn></div>
        <Alert>{book.error}</Alert>{book.data && !book.data.items.length && <div className="tc-empty"><Icon name="contact" size={40} /><b>Bring your contacts</b><span className="small muted">See who is on Jamii and call them free. The list is private: only you see it.</span><Btn className="btn-lg" onClick={() => setAdd({})}>Allow and add contacts</Btn></div>}
        <div className="cl-list">{people.map((c) => { const l = (c.name[0] || '#').toUpperCase(), h = l !== letter; letter = l; return <div key={c.id}>{h && <h4 className="cl-h">{/[A-Z]/.test(l) ? l : '#'}</h4>}<div className="cl-row"><button type="button" className="cl-main" onClick={() => setWho(c)}><Avatar p={{ id: c.user?.id || c.id, name: c.name, photo: c.user?.photo }} size={46} /><span className="grow"><b>{nice(c.name)}</b><small>{c.numbers[0]?.show || 'Ji Chat'}{c.numbers.length > 1 ? ` and ${c.numbers.length - 1} more` : ''}</small></span>{c.user && <em>On Jamii</em>}</button></div></div>; })}</div>
        {q && book.data && !people.length && <p className="sl-none">Nobody with that name or number.</p>}
        {book.data?.items.length > 0 && !q && <button type="button" className="link cl-wipe" onClick={() => { if (window.confirm('Delete your whole contact list from Jamii? The contacts in your phone stay.')) go(() => api('/contacts', { method: 'DELETE' }), { done: book.reload }); }}>Delete my list from Jamii</button>}</>}
      {tab === 'keypad' && <DialPad from={from?.key} />}
      {tab === 'voicemail' && <><Alert>{voice.error}</Alert>{voice.data && <VoiceMails mails={voice.data.mails} go={go} />}<Link to="/chat/numbers" className="btn btn-ghost">Voice status and switchboard</Link></>}
    </div>
    {who && <PersonSheet p={who} log={items} onClose={() => setWho(null)} onChanged={book.reload} />}
    {add && <AddContacts first={add.name !== undefined ? add : null} onClose={() => setAdd(null)} onDone={() => { book.reload(); log.reload(); }} />}
  </Page>;
}
