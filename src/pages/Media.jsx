// 11. NEW src/pages/Media.jsx
/**
 * Media houses on Jamii Live (business type "media"):
 *   /live/media            my media houses: open one, add TV / radio / podcast stations (logo and cover uploaded
 *                          from the phone), add staff by phone number with a ready-made role or tick boxes
 *   /live/c/:id/room       the station's control room: call-ins, song requests and shout-outs in a queue, polls,
 *                          close comments, rate card, numbers right now
 *   <OnAir>                on the station page for listeners: vote in the poll, call in, request a song, shout-out
 *   <RateCard>             what adverts cost, shown when someone books an advert
 *   /admin/media-houses    Jamii approves new media houses
 */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, uploadMedia } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { askSignIn } from '../components/SignIn.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../components/ui.jsx';

const KIND = { tv: 'TV', radio: 'Radio', podcast: 'Podcast' };
const CALL = { call: ['📞', 'Call in'], request: ['🎵', 'Request a song'], shoutout: ['📣', 'Shout-out'] };
const kes = (n) => `KSh ${Number(n || 0).toLocaleString('en-KE')}`;

/** Pick a photo from the phone and upload it (no links). */
function Upload({ url, onUrl, label, round }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  return <label className={`btn btn-ghost md-up ${round ? 'round' : ''}`}>{url ? <img src={url} alt="" /> : <Icon name="image" size={18} />}<span>{busy ? 'Uploading…' : url ? 'Change' : label}</span>
    <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; setBusy(true); setErr(''); try { onUrl((await uploadMedia(f)).url); } catch (x) { setErr(x.message); } finally { setBusy(false); } }} />
    {err && <small className="bad-text">{err}</small>}</label>;
}

export function MediaHouses() {
  const d = useAsync(() => api('/media/mine'), []), [f, setF] = useState({}), [open, setOpen] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const run = async (fn, ok) => { setBusy(true); setMsg(''); try { await fn(); setMsg(ok); setF({}); setOpen(''); d.reload(); } catch (e) { setMsg(`⚠ ${e.message}`); } finally { setBusy(false); } };
  const x = d.data;
  return (
    <Page title="Media house" subtitle="Jamii Live" back="/live">
      <div className="stack">
        <section className="card stack md-intro"><b>Run TV, radio and podcast stations on Jamii</b><span className="small muted">Add your stations, give your staff exactly the permissions they need, take call-ins and song requests, run polls and sell adverts with a rate card.</span></section>
        {x?.houses.map((h) => <House key={h.id} h={h} perms={x.perms} roles={x.roles} onChange={d.reload} />)}
        {x?.own_stations?.length > 0 && <section className="card stack"><b>Stations you run</b>{x.own_stations.map((s) => <StationRow key={s.id} s={s} />)}</section>}
        {x && !open && <Btn variant={x.houses.length ? 'ghost' : 'primary'} onClick={() => (x.verified ? setOpen('house') : setMsg('⚠ Get verified first: only verified people can open a media house.'))}><Icon name="plus" size={16} /> Open a media house</Btn>}
        {open === 'house' && <form className="card stack" onSubmit={(e) => { e.preventDefault(); run(() => api('/media/houses', { method: 'POST', body: { name: f.name, about: f.about, logoUrl: f.logo } }), 'Sent. Jamii checks it and you get a message when it is approved.'); }}>
          <Field label="Name of the media house"><input value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} maxLength={80} placeholder="Mashinani Media Group" /></Field>
          <Field label="About (optional)"><textarea rows={2} maxLength={500} value={f.about || ''} onChange={(e) => setF({ ...f, about: e.target.value })} /></Field>
          <Upload url={f.logo} onUrl={(u) => setF((y) => ({ ...y, logo: u }))} label="Logo from your phone" round />
          <div className="row gap"><Btn loading={busy}>Send to Jamii</Btn><Btn variant="ghost" type="button" onClick={() => setOpen('')}>Cancel</Btn></div>
        </form>}
        {x?.places?.length > 0 && !x.houses.length && <p className="small muted">You work at a station; open it from Jamii Live.</p>}
        <Alert kind={msg.startsWith('⚠') ? 'error' : 'ok'}>{msg.replace(/^⚠ /, '')}</Alert>
        {d.error && <Alert>{d.error}</Alert>}
      </div>
    </Page>
  );
}

function StationRow({ s }) {
  return <div className="md-st"><img src={s.logo_url || '/icons/icon-192.png'} alt="" /><span className="grow"><b>{s.name}</b><small className="muted">{KIND[s.kind] || s.kind} · {s.category}</small></span>
    <Link className="btn btn-ghost btn-small" to={`/live/c/${s.id}/room`}>Control room</Link><Link className="btn btn-ghost btn-small" to={`/live/c/${s.id}/desk`}>Desk</Link></div>;
}

function House({ h, perms, roles, onChange }) {
  const [tab, setTab] = useState('stations'), [f, setF] = useState({ kind: 'radio', category: 'music', role: roles[0]?.name, perms: roles[0]?.perms || [] }), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  const staff = useAsync(() => (tab === 'staff' && h.mine ? api(`/media/houses/${h.id}/staff`) : Promise.resolve(null)), [tab, h.id]);
  const run = async (fn, ok) => { setBusy(true); setMsg(''); try { await fn(); setMsg(ok); onChange(); staff.reload(); } catch (e) { setMsg(`⚠ ${e.message}`); } finally { setBusy(false); } };
  const tick = (k) => setF((y) => ({ ...y, perms: y.perms.includes(k) ? y.perms.filter((p) => p !== k) : [...y.perms, k], role: y.role }));
  return (
    <section className="card stack">
      <div className="md-head">{h.logo_url ? <img src={h.logo_url} alt="" /> : <span className="md-ph"><Icon name="radio" size={22} /></span>}<span className="grow"><b>{h.name}</b><small className="muted">{h.status === 'asked' ? 'Waiting for Jamii to approve' : h.status === 'off' ? 'Turned off' : `${h.stations.length} stations`}</small></span></div>
      {h.status === 'active' && <Link to="/news/desk" className="btn btn-ghost btn-small"><Icon name="edit" size={15} /> Newsroom</Link>}
      {h.status === 'active' && <div className="seg">{[['stations', 'Stations'], ...(h.mine ? [['staff', 'Staff']] : [])].map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>}
      {h.status === 'active' && tab === 'stations' && <>
        {h.stations.map((s) => <StationRow key={s.id} s={s} />)}
        <form className="stack md-form" onSubmit={(e) => { e.preventDefault(); if (!f.logo) { setMsg('⚠ Add the station logo from your phone'); return; } run(() => api(`/media/houses/${h.id}/stations`, { method: 'POST', body: { kind: f.kind, name: f.name, about: f.about, category: f.category, logoUrl: f.logo, coverUrl: f.cover } }), 'Station added. Open its desk to add the stream, programmes and presenters.'); }}>
          <b>Add a station</b>
          <div className="seg">{Object.entries(KIND).map(([k, l]) => <button key={k} type="button" className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}>{l}</button>)}</div>
          <Field label="Station name"><input value={f.name || ''} onChange={(e) => setF({ ...f, name: e.target.value })} required minLength={2} maxLength={60} placeholder="Mashinani FM" /></Field>
          <Field label="Kind of content"><select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{['music', 'news', 'talk', 'sports', 'gospel', 'kids', 'business', 'entertainment', 'education', 'general'].map((c) => <option key={c}>{c}</option>)}</select></Field>
          <Field label="About (optional)"><textarea rows={2} maxLength={500} value={f.about || ''} onChange={(e) => setF({ ...f, about: e.target.value })} /></Field>
          <div className="row gap wrap"><Upload url={f.logo} onUrl={(u) => setF((y) => ({ ...y, logo: u }))} label="Logo" round /><Upload url={f.cover} onUrl={(u) => setF((y) => ({ ...y, cover: u }))} label="Cover photo" /></div>
          <Btn loading={busy}>Add station</Btn>
        </form>
      </>}
      {tab === 'staff' && h.mine && <>
        {(staff.data?.items || []).filter((s) => s.status !== 'off').map((s) => <div key={s.id} className="md-st"><span className="grow"><b>{s.name}</b><small className="muted">{s.role} · {s.channel_id ? h.stations.find((x) => x.id === s.channel_id)?.name || 'One station' : 'All stations'} · {s.perms.length} permissions</small></span>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setF({ ...f, phone: s.phone ? `0${String(s.phone).slice(-9)}` : '', role: s.role, perms: s.perms, channelId: s.channel_id || '' })}>Edit</button>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => { if (confirm(`Remove ${s.name}?`)) run(() => api(`/media/staff/${s.id}`, { method: 'DELETE' }), 'Removed'); }}><Icon name="trash" size={14} /></button></div>)}
        <form className="stack md-form" onSubmit={(e) => { e.preventDefault(); run(() => api(`/media/houses/${h.id}/staff`, { method: 'POST', body: { phone: f.phone, role: f.role, perms: f.perms, channelId: f.channelId || undefined } }), 'Saved. They got a message.'); }}>
          <b>Add or change staff</b>
          <Field label="Their phone number on Jamii"><input value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" required placeholder="0712 345 678" /></Field>
          <Field label="Where"><select value={f.channelId || ''} onChange={(e) => setF({ ...f, channelId: e.target.value })}><option value="">All stations of {h.name}</option>{h.stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field label="Role"><div className="md-roles">{roles.map((r) => <button key={r.name} type="button" className={f.role === r.name ? 'on' : ''} onClick={() => setF({ ...f, role: r.name, perms: r.perms })}>{r.name}</button>)}<input value={f.role || ''} onChange={(e) => setF({ ...f, role: e.target.value })} placeholder="Or type a role" aria-label="Role name" /></div></Field>
          <div className="md-perms">{perms.map((p) => <label key={p.key} className="check"><input type="checkbox" checked={f.perms.includes(p.key)} onChange={() => tick(p.key)} /> {p.label}</label>)}</div>
          <Btn loading={busy} disabled={!f.perms.length}>Save staff</Btn>
        </form>
      </>}
      <Alert kind={msg.startsWith('⚠') ? 'error' : 'ok'}>{msg.replace(/^⚠ /, '')}</Alert>
    </section>
  );
}

// ---------------- control room ----------------
export function ControlRoom() {
  const { id } = useParams(), d = useAsync(() => api(`/media/stations/${id}/room`), [id]), [poll, setPoll] = useState({ q: '', options: ['', ''], minutes: 15 }), [msg, setMsg] = useState(''), [rates, setRates] = useState(null);
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) d.reload(); }, 8000); return () => clearInterval(t); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const x = d.data, can = (p) => x?.perms.includes(p);
  useEffect(() => { if (x?.rate_card && rates === null) setRates(x.rate_card); }, [x]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn, ok) => { setMsg(''); try { await fn(); if (ok) setMsg(ok); d.reload(); } catch (e) { setMsg(`⚠ ${e.message}`); } };
  if (!x) return <Page title="Control room" back={`/live/c/${id}`}>{d.error ? <Alert>{d.error}</Alert> : <div className="stg-skel"><div /><div /></div>}</Page>;
  const onair = x.calls.filter((c) => c.status === 'onair'), waiting = x.calls.filter((c) => c.status === 'waiting');
  return (
    <Page title={x.station.name} subtitle="Control room" back={`/live/c/${id}`}>
      <div className="stack">
        {x.numbers && <div className="md-nums">{[['Watching now', x.numbers.viewers_now], ['Peak', x.numbers.peak], ['Followers', x.numbers.followers], ['Likes', x.numbers.likes], ['Comments', x.numbers.comments]].map(([l, n]) => <div key={l}><b>{Number(n || 0).toLocaleString()}</b><small>{l}</small></div>)}</div>}
        {can('manage_live') && <>
          <section className="card stack"><div className="row-between"><b>On air now</b><label className="check small"><input type="checkbox" checked={x.station.comments_off} onChange={(e) => act(() => api(`/media/stations/${id}/comments`, { method: 'POST', body: { off: e.target.checked } }), e.target.checked ? 'Comments closed' : 'Comments open')} /> Close comments</label></div>
            {!onair.length && <span className="small muted">Nobody on air. Pick from the queue below.</span>}
            {onair.map((c) => <Caller key={c.id} c={c} act={act} />)}</section>
          <section className="card stack"><b>Queue · {waiting.length}</b>{!waiting.length && <span className="small muted">Listeners join from the station page: call in, request a song or send a shout-out.</span>}
            {waiting.map((c) => <Caller key={c.id} c={c} act={act} />)}</section>
          <section className="card stack"><b>Poll</b>
            {x.polls.map((p) => <PollView key={p.id} p={p} onClose={() => act(() => api(`/media/polls/${p.id}/close`, { method: 'POST' }), 'Poll closed')} />)}
            <form className="stack" onSubmit={(e) => { e.preventDefault(); act(() => api(`/media/stations/${id}/polls`, { method: 'POST', body: { question: poll.q, options: poll.options.filter((o) => o.trim()), minutes: Number(poll.minutes) || undefined } }), 'Poll is live on the station page').then(() => setPoll({ q: '', options: ['', ''], minutes: 15 })); }}>
              <input value={poll.q} onChange={(e) => setPoll({ ...poll, q: e.target.value })} placeholder="Ask the audience…" required minLength={3} maxLength={200} aria-label="Question" />
              {poll.options.map((o, i) => <input key={i} value={o} onChange={(e) => setPoll({ ...poll, options: poll.options.map((y, j) => (j === i ? e.target.value : y)) })} placeholder={`Answer ${i + 1}`} maxLength={80} aria-label={`Answer ${i + 1}`} />)}
              <div className="row gap">{poll.options.length < 6 && <button type="button" className="btn btn-ghost btn-small" onClick={() => setPoll({ ...poll, options: [...poll.options, ''] })}>+ Answer</button>}
                <label className="small">Open for <input type="number" min="1" max="10080" value={poll.minutes} onChange={(e) => setPoll({ ...poll, minutes: e.target.value })} style={{ width: 70 }} /> min</label><Btn className="btn-small">Start poll</Btn></div>
            </form></section>
        </>}
        {rates && <section className="card stack"><b>Rate card</b><span className="small muted">Advertisers see this when they tap “Advertise here”.</span>
          {rates.map((r, i) => <div key={i} className="md-rate"><input value={r.name} onChange={(e) => setRates(rates.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)))} placeholder="30-second advert, prime time" aria-label="Advert" /><input type="number" min="0" value={r.price} onChange={(e) => setRates(rates.map((y, j) => (j === i ? { ...y, price: Number(e.target.value) } : y)))} aria-label="Price in shillings" /><input value={r.per} onChange={(e) => setRates(rates.map((y, j) => (j === i ? { ...y, per: e.target.value } : y)))} placeholder="per spot" aria-label="Per" /><button type="button" className="icon-btn" onClick={() => setRates(rates.filter((_, j) => j !== i))} aria-label="Remove"><Icon name="trash" size={14} /></button></div>)}
          <div className="row gap"><button type="button" className="btn btn-ghost btn-small" onClick={() => setRates([...rates, { name: '', price: 0, per: 'per spot' }])}>+ Add a price</button>{can('view_finance') && <Btn className="btn-small" onClick={() => act(() => api(`/media/stations/${id}/rates`, { method: 'PUT', body: { items: rates.filter((r) => r.name.trim().length >= 2) } }), 'Rate card saved')}>Save rate card</Btn>}</div></section>}
        <Alert kind={msg.startsWith('⚠') ? 'error' : 'ok'}>{msg.replace(/^⚠ /, '')}</Alert>
        <div className="row gap wrap"><Link to={`/live/c/${id}/air`} className="btn btn-ghost">Day sheet</Link><Link to={`/live/c/${id}/adverts`} className="btn btn-ghost">Advert orders</Link><Link to="/news/desk" className="btn btn-ghost">Newsroom</Link></div>
        <Link to={`/live/c/${id}/desk`} className="btn btn-ghost">Station desk: posts, programmes, presenters, adverts</Link>
      </div>
    </Page>
  );
}
function Caller({ c, act }) {
  const go = (what, ok) => act(() => api(`/media/calls/${c.id}/${what}`, { method: 'POST' }), ok);
  return <div className={`md-call ${c.status}`}><span className="md-ico">{CALL[c.kind]?.[0]}</span><span className="grow"><b>{c.name}</b><small>{CALL[c.kind]?.[1]} · {c.topic}</small></span>
    {c.phone && c.status === 'onair' && <a className="btn btn-primary btn-small" href={`tel:+${String(c.phone).replace(/^\+/, '')}`}>Call</a>}
    {c.status === 'waiting' ? <button type="button" className="btn btn-primary btn-small" onClick={() => go('onair')}>On air</button> : <button type="button" className="btn btn-ghost btn-small" onClick={() => go('done')}>Done</button>}
    <button type="button" className="icon-btn" onClick={() => go('dropped')} aria-label="Drop"><Icon name="close" size={14} /></button></div>;
}
function PollView({ p, onVote, onClose }) {
  return <div className="md-poll"><b>{p.question}</b>{p.options.map((o, i) => <button key={i} type="button" disabled={!onVote || !p.open} className={p.my_choice === i ? 'on' : ''} onClick={() => onVote?.(i)}><span style={{ width: `${o.pct}%` }} /><em>{o.text}</em><small>{o.pct}%</small></button>)}
    <small className="muted">{p.total.toLocaleString()} votes{p.open ? '' : ' · closed'}</small>{onClose && p.open && <button type="button" className="btn btn-ghost btn-small" onClick={onClose}>Close poll</button>}</div>;
}

// ---------------- for listeners, on the station page ----------------
export function OnAir({ id, name }) {
  const { user } = useAuth(), [polls, setPolls] = useState([]), [mine, setMine] = useState(null), [ask, setAsk] = useState(''), [topic, setTopic] = useState(''), [msg, setMsg] = useState('');
  const load = () => { api(`/media/stations/${id}/polls`).then((x) => setPolls(x.items)).catch(() => {}); if (user) api(`/media/stations/${id}/calls/mine`).then((x) => setMine(x.call)).catch(() => {}); };
  useEffect(() => { load(); const t = setInterval(() => { if (!document.hidden) load(); }, 15000); return () => clearInterval(t); }, [id, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const vote = async (pid, choice) => { if (!user) { askSignIn(); return; } try { const r = await api(`/media/polls/${pid}/vote`, { method: 'POST', body: { choice } }); setPolls((l) => l.map((p) => (p.id === pid ? r.poll : p))); } catch (e) { setMsg(e.message); } };
  const join = async (e) => { e.preventDefault(); try { const r = await api(`/media/stations/${id}/calls`, { method: 'POST', body: { kind: ask, topic } }); setMsg(r.ahead ? `You are in the queue. ${r.ahead} ahead of you.` : 'You are next in the queue.'); setAsk(''); setTopic(''); load(); } catch (x) { setMsg(x.message); } };
  return (
    <section className="sl-sec md-onair">
      {polls.map((p) => <PollView key={p.id} p={p} onVote={(i) => vote(p.id, i)} />)}
      {mine ? <div className="md-call mine"><span className="md-ico">{CALL[mine.kind]?.[0]}</span><span className="grow"><b>{mine.status === 'onair' ? 'You are on air now!' : `In the queue · ${mine.ahead} ahead`}</b><small>{mine.topic}</small></span><button type="button" className="btn btn-ghost btn-small" onClick={() => api(`/media/calls/${mine.id}/leave`, { method: 'POST' }).then(load)}>Leave</button></div>
        : <div className="md-asks">{Object.entries(CALL).map(([k, [ic, l]]) => <button key={k} type="button" className={ask === k ? 'on' : ''} onClick={() => (user ? setAsk(ask === k ? '' : k) : askSignIn())}>{ic} {l}</button>)}</div>}
      {ask && !mine && <form className="row gap" onSubmit={join}><input className="grow" value={topic} onChange={(e) => setTopic(e.target.value)} required minLength={2} maxLength={200} placeholder={ask === 'request' ? 'Song and artist' : ask === 'shoutout' ? `Shout-out to… (${name} reads it on air)` : 'What do you want to say?'} aria-label="Your message" /><Btn className="btn-small">Send</Btn></form>}
      {msg && <small className="muted">{msg}</small>}
    </section>
  );
}

export function RateCard({ id }) {
  const [items, setItems] = useState([]);
  useEffect(() => { api(`/media/stations/${id}/rates`).then((x) => setItems(x.items || [])).catch(() => {}); }, [id]);
  if (!items.length) return null;
  return <div className="md-rates"><b>Prices</b>{items.map((r, i) => <div key={i} className="row-between small"><span>{r.name}</span><b>{kes(r.price)} <small className="muted">{r.per}</small></b></div>)}</div>;
}

export function MediaHousesAdmin() {
  const d = useAsync(() => api('/media/admin/houses'), []), [msg, setMsg] = useState('');
  const set = async (id, status) => { try { await api(`/media/admin/houses/${id}`, { method: 'POST', body: { status } }); setMsg('Saved'); d.reload(); } catch (e) { setMsg(`⚠ ${e.message}`); } };
  return (
    <Page title="Media houses" back="/admin">
      {(d.data?.items || []).map((h) => <section key={h.id} className="card row-between"><span className="grow"><b>{h.name}</b><br /><small className="muted">{h.owner}{h.owner_verified ? ' ✔' : ' (not verified)'} · {h.status}</small>{h.about && <><br /><small>{h.about}</small></>}</span>
        <span className="row gap">{h.status !== 'active' && <Btn className="btn-small" onClick={() => set(h.id, 'active')}>Approve</Btn>}{h.status !== 'off' && <Btn variant="ghost" className="btn-small" onClick={() => set(h.id, 'off')}>Turn off</Btn>}</span></section>)}
      {!d.loading && !d.data?.items?.length && <div className="card small muted">No media houses yet.</div>}
      <Alert kind={msg.startsWith('⚠') ? 'error' : 'ok'}>{msg.replace(/^⚠ /, '')}</Alert>
    </Page>
  );
}