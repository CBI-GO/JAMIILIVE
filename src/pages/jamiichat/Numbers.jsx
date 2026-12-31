/**
 * My numbers, voicemail and switchboard.
 *   /chat/numbers        name each number, choose the main one, record a voice status, switch calls off, build "press 1 …", listen to voicemail
 *   /chat/menu/:chatId   what a caller sees when the number has a switchboard
 *   /chat/leave/:chatId  what a caller sees when nobody answers: the voice status, and "leave a message"
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, uploadMedia } from '../../api.js';
import { Sheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Empty, Field, Page, useAsync } from '../../components/ui.jsx';
import { Tag, useDo } from '../services/kit.jsx';
import { Avatar, dur, nice, useRecorder, when } from './lib.jsx';

const post = (path, body = {}, method = 'POST') => api(path, { method, body });
/** Start a call from a chat. A switchboard or "not taking calls" opens its own screen instead of ringing. */
/** The line I call from: one of my numbers, chosen on the calling page and remembered on this phone. */
export const lineNow = () => { try { return localStorage.getItem('tt_line') || ''; } catch { return ''; } };
export const setLineNow = (k) => { try { if (k) localStorage.setItem('tt_line', k); else localStorage.removeItem('tt_line'); } catch { /* private mode */ } };
export async function startCall(chatId, kind, nav, o = {}) {
  try { const r = await post(`/chat/${chatId}/calls`, { kind, direct: o.direct || undefined, from: lineNow() || undefined }); nav(`/chat/call/${r.id}`, { replace: !!o.replace }); }
  catch (e) { if (e.code === 'MENU') nav(`/chat/menu/${chatId}?kind=${kind}`, { replace: !!o.replace }); else if (e.code === 'AWAY') nav(`/chat/leave/${chatId}`, { replace: !!o.replace }); else throw e; }
}
/** Record, listen, record again. onDone gets { url, secs, type, size } when it is sent. */
function Recorder({ max = 60, label, onDone, busy }) {
  const rec = useRecorder(), [got, setGot] = useState(null), [err, setErr] = useState(''), [up, setUp] = useState(false), stop = useRef(null);
  const end = async () => { const v = await rec.send(); if (v) setGot({ ...v, src: URL.createObjectURL(v.file) }); }; stop.current = end;
  useEffect(() => { if (rec.on && rec.secs >= max) stop.current(); }, [rec.on, rec.secs, max]);
  const start = async () => { setErr(''); setGot(null); try { await rec.start(); } catch { setErr('Allow the microphone to record'); } };
  const send = async () => { setUp(true); setErr(''); try { const m = await uploadMedia(got.file); await onDone({ url: m.url, secs: Math.max(1, Math.round(got.dur)), type: m.mime, size: m.size }); } catch (e) { setErr(e.message); } finally { setUp(false); } };
  return <div className="stack" style={{ width: '100%', alignItems: 'center' }}>
    {rec.on ? <><b className="rec-dot">● {dur(rec.secs)} of {dur(max)}</b><Btn onClick={end}>Stop</Btn></> : got ? <><audio src={got.src} controls style={{ width: '100%', maxWidth: 360 }} /><Btn loading={up || busy} onClick={send}>{label}</Btn><button type="button" className="btn btn-ghost" onClick={start}>Record again</button></> : <Btn onClick={start}><Icon name="mic" size={18} /> Record</Btn>}
    {err && <Alert>{err}</Alert>}</div>;
}

/** Messages people left when nobody answered. */
export function VoiceMails({ mails, go }) {
  return <section className="card">{!mails.length && <Empty>No voicemail</Empty>}{mails.map((m) => <div key={m.id} className="sv-row" style={{ flexWrap: 'wrap' }}><Avatar p={m.from} size={40} /><span className="grow"><b>{nice(m.from.name)}{!m.heard && <> <Tag tone="ok">New</Tag></>}</b><small>{when(m.at)} · {dur(m.secs)}{m.line ? ` · to ${m.line}` : ''}</small></span><audio src={m.url} controls preload="none" onPlay={() => { if (!m.heard) post(`/voice/mails/${m.id}/heard`).catch(() => { }); }} style={{ flex: '1 1 100%', order: 9, height: 40 }} /><Link className="icon-btn" to={`/chat/${m.chat_id}`} aria-label="Open the chat"><Icon name="message" size={18} /></Link><button type="button" className="icon-btn" aria-label="Delete" onClick={() => go(() => api(`/voice/mails/${m.id}`, { method: 'DELETE' }))}><Icon name="trash" size={17} /></button></div>)}</section>;
}
export default function Numbers() {
  const d = useAsync(() => api('/voice/me'), []), [sp, setSp] = useSearchParams(), tab = sp.get('tab') || 'numbers', go = useDo(d.reload), [ed, setEd] = useState(null), [st, setSt] = useState(null), x = d.data, set = (l, b) => go(() => post('/voice/line', { key: l.key, ...b }, 'PUT'));
  const line = (l, biz) => <section key={l.key} className="card stack"><div className="row-between"><span><b>{l.name}</b> {!biz && l.primary && l.name !== 'Main' && <Tag tone="ok">Main</Tag>}<span className="small muted" style={{ display: 'block' }}>{l.show}</span></span><Tag tone={l.away ? 'bad' : 'ok'}>{l.away ? 'Calls off' : 'Calls on'}</Tag></div>
    {l.status && <div className="vl-rec"><Icon name="mic" size={18} />{l.status.url ? <audio src={l.status.url} controls preload="none" /> : <span className="grow">“{l.status.text}”</span>}<small className="muted">{l.status.until ? `until ${when(l.status.until)}` : 'until I change it'}</small></div>}
    {l.menu_on && <small className="muted">Switchboard: {l.menu.map((m, i) => `${i + 1} ${m.label}`).join(', ')}</small>}
    <div className="sv-acts"><Btn variant={l.away ? 'primary' : 'ghost'} loading={go.busy} onClick={() => set(l, { away: !l.away })}>{l.away ? 'Take calls again' : 'Turn calls off'}</Btn><Btn variant="ghost" onClick={() => setSt({ l, hours: '', text: l.status?.text || '' })}><Icon name="mic" size={16} /> Voice status</Btn><Btn variant="ghost" onClick={() => setEd({ l, name: l.name, menuOn: l.menu_on, menuSay: l.menu_say, menu: l.menu.length ? l.menu : [{ label: '', number: '' }] })}><Icon name="settings" size={16} /> Name and switchboard</Btn>{!biz && !l.primary && <button type="button" className="link" onClick={() => set(l, { primary: true })}>Make it my main number</button>}</div></section>;
  return <Page title="My numbers" subtitle="Ji Chat" back="/chat/calls"><div className="sv">
    <div className="chips"><button type="button" className={`chip ${tab === 'numbers' ? 'on' : ''}`} onClick={() => setSp({}, { replace: true })}>My numbers</button><button type="button" className={`chip ${tab === 'mail' ? 'on' : ''}`} onClick={() => setSp({ tab: 'mail' }, { replace: true })}>Voicemail{x?.unheard ? ` ${x.unheard}` : ''}</button></div><Alert>{d.error}</Alert>{!ed && !st && go.ui}{!x && !d.error && <div className="lv-skel"><div /><div /></div>}
    {x && tab === 'numbers' && <>{x.lines.map((l) => line(l))}{x.businesses.map((l) => line(l, true))}<div className="sv-acts"><Link to="/chat/number" className="btn btn-primary">{x.lines.some((l) => l.free) ? 'My free number' : 'Get a free number'}</Link><Link to="/chat/dial?settings=1" className="btn btn-ghost"><Icon name="plus" size={17} /> Add a SIM number</Link></div><small className="muted">Chats and calls to each number keep its name, so you see who wanted the shop and who wanted you. When you do not answer, the caller hears your voice status and can leave a message.</small></>}
    {x && tab === 'mail' && <VoiceMails mails={x.mails} go={go} />}
  </div>
    {st && <Sheet title={`Voice status: ${st.l.name}`} onClose={() => setSt(null)}><div className="stack"><p className="small muted">Callers hear this when you do not answer or calls are off. For example: “I am in a meeting, back at 4. Leave me a message.”</p><Field label="How long?"><select value={st.hours} onChange={(e) => setSt({ ...st, hours: e.target.value })}><option value="">Until I change it</option>{[[1, '1 hour'], [3, '3 hours'], [8, '8 hours'], [24, '1 day'], [168, '1 week']].map(([h, l]) => <option key={h} value={h}>{l}</option>)}</select></Field>
      <Recorder max={60} label="Use this recording" onDone={async (v) => { await go(() => post('/voice/line', { key: st.l.key, status: { url: v.url, secs: v.secs, hours: Number(st.hours) || undefined } }, 'PUT'), { done: () => { setSt(null); d.reload(); } }); }} /><Field label="Or write it"><input value={st.text} onChange={(e) => setSt({ ...st, text: e.target.value })} maxLength={200} /></Field>{go.ui}
      <Btn variant="ghost" disabled={!st.text.trim()} onClick={() => go(() => post('/voice/line', { key: st.l.key, status: { text: st.text, hours: Number(st.hours) || undefined } }, 'PUT'), { done: () => { setSt(null); d.reload(); } })}>Use these words</Btn>{st.l.status && <button type="button" className="link" onClick={() => go(() => post('/voice/line', { key: st.l.key, status: null }, 'PUT'), { done: () => { setSt(null); d.reload(); } })}>Remove my voice status</button>}</div></Sheet>}
    {ed && <Sheet title={ed.l.show} onClose={() => setEd(null)}><div className="stack"><Field label="Name" hint="Only you see it."><input value={ed.name} onChange={(e) => setEd({ ...ed, name: e.target.value })} maxLength={30} placeholder="Shop, Work, Family" /></Field><hr /><label className="check"><input type="checkbox" checked={ed.menuOn} onChange={(e) => setEd({ ...ed, menuOn: e.target.checked })} /> <b>Switchboard</b></label><small className="muted">The caller first chooses who they want, and goes to that number.</small>
      {ed.menuOn && <><Field label="Welcome words (optional)"><input value={ed.menuSay} onChange={(e) => setEd({ ...ed, menuSay: e.target.value })} maxLength={200} placeholder="Welcome to Mama Njeri Foods" /></Field>{ed.menu.map((m, i) => <div key={i} className="grid-2"><Field label={`Press ${i + 1}`}><input value={m.label} onChange={(e) => setEd({ ...ed, menu: ed.menu.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) })} maxLength={40} placeholder="Sales" /></Field><Field label="Number"><input inputMode="tel" value={m.number} onChange={(e) => setEd({ ...ed, menu: ed.menu.map((y, j) => (j === i ? { ...y, number: e.target.value } : y)) })} placeholder="0712 345 678" /></Field></div>)}{ed.menu.length < 9 && <button type="button" className="link" onClick={() => setEd({ ...ed, menu: [...ed.menu, { label: '', number: '' }] })}>Add a choice</button>}</>}
      {go.ui}<Btn loading={go.busy} disabled={!ed.name.trim()} onClick={() => go(() => post('/voice/line', { key: ed.l.key, name: ed.name, menuOn: ed.menuOn, menuSay: ed.menuSay, menu: ed.menu.filter((m) => m.label.trim() && m.number.trim()) }, 'PUT'), { done: () => { setEd(null); d.reload(); } })}>Save</Btn></div></Sheet>}</Page>;
}

export function CallMenu() {
  const { chatId } = useParams(), [sp] = useSearchParams(), nav = useNavigate(), d = useAsync(() => api(`/voice/of/${chatId}`), [chatId]), [err, setErr] = useState(''), [busy, setBusy] = useState(0), x = d.data, kind = sp.get('kind') === 'video' ? 'video' : 'voice';
  const press = async (k) => { setBusy(k); setErr(''); try { const to = await post(`/voice/of/${chatId}/press`, { key: k }); if (to.where === 'phone') nav(`/chat/dial?n=${encodeURIComponent(to.number)}`, { replace: true }); else { const c = await post('/chat/direct', { phone: to.phone }); await startCall(c.id, kind, nav, { direct: true, replace: true }); } } catch (e) { setErr(e.message); } finally { setBusy(0); } };
  useEffect(() => { const f = (e) => { const k = Number(e.key); if (k && x?.menu.some((m) => m.key === k)) press(k); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [x]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!x) return <div className="vl-call">{d.error ? <><b>{d.error}</b><Link to="/chat" className="btn btn-primary">Back</Link></> : 'Calling…'}</div>;
  return <div className="vl-call"><Avatar p={{ name: x.name, photo: x.photo, id: x.chat_id }} size={96} /><h2>{nice(x.name)}</h2><p>{x.say || 'Who do you want to talk to?'}</p><div className="vl-keys">{x.menu.map((m) => <button key={m.key} type="button" disabled={!!busy} onClick={() => press(m.key)}><i>{m.key}</i>{busy === m.key ? 'Calling…' : m.label}</button>)}</div>{err && <Alert>{err}</Alert>}<button type="button" className="btn btn-ghost" onClick={() => nav(`/chat/leave/${chatId}`, { replace: true })}>Leave a message</button><button type="button" className="btn btn-ghost" onClick={() => nav(-1)}>Hang up</button></div>;
}
export function LeaveMessage() {
  const { chatId } = useParams(), nav = useNavigate(), d = useAsync(() => api(`/voice/of/${chatId}`), [chatId]), [ask, setAsk] = useState(false), [sent, setSent] = useState(false), x = d.data, au = useRef(null), out = () => nav(`/chat/${chatId}`, { replace: true });
  useEffect(() => { if (x?.status?.url) au.current?.play().catch(() => { }); }, [x?.status?.url]);
  if (!x) return <div className="vl-call">{d.error ? <><b>{d.error}</b><Link to="/chat" className="btn btn-primary">Back</Link></> : 'One moment…'}</div>;
  return <div className="vl-call"><Avatar p={{ name: x.name, photo: x.photo, id: x.chat_id }} size={96} /><h2>{nice(x.name)}</h2>
    {sent ? <><p>Your message was left. They hear it in Ji Chat.</p><Btn onClick={out}>Done</Btn></> : ask ? <><p>Speak after you tap Record.</p><Recorder max={120} label="Leave this message" onDone={async (v) => { await post(`/voice/of/${chatId}/leave`, v); setSent(true); }} /><button type="button" className="btn btn-ghost" onClick={out}>Cancel</button></>
      : <><p>{x.away ? 'Not taking calls now.' : 'No answer.'}</p>{x.status?.text && <p><b>“{x.status.text}”</b></p>}{x.status?.url && <audio ref={au} src={x.status.url} controls />}<p>Do you want to leave a voice message?</p><Btn onClick={() => setAsk(true)}><Icon name="mic" size={18} /> Yes, leave a message</Btn><button type="button" className="btn btn-ghost" onClick={out}>Write in the chat instead</button><button type="button" className="btn btn-ghost" onClick={() => nav('/chat/calls', { replace: true })}>No, thanks</button></>}
  </div>;
}
