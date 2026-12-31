import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { Alert, Page } from '../components/ui.jsx';

const todayKE = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const shiftDate = (value, days) => { const d = new Date(`${value}T12:00:00`); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const time = (value) => new Date(value).toLocaleTimeString('en-KE', { timeZone: 'Africa/Nairobi', hour: '2-digit', minute: '2-digit' });
const dateLabel = (value) => new Date(`${value}T12:00:00`).toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export default function ProgrammeGuide() {
  const [params] = useSearchParams();
  const [date, setDate] = useState(todayKE), [view, setView] = useState('day'), [programme, setProgramme] = useState(params.get('programme') || ''), [station, setStation] = useState(params.get('station') || ''), [favOnly, setFavOnly] = useState(false);
  const [data, setData] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [notice, setNotice] = useState('');
  const load = async () => { setBusy(true); setError(''); try { const q = new URLSearchParams({ date, view, programme, station }); setData(await api(`/radio/guide?${q}`)); } catch (e) { setError(e.message || 'Could not load the programme guide'); } finally { setBusy(false); } };
  useEffect(() => { load(); }, [date, view]); // search is submitted explicitly
  const toggleFavourite = async (p) => { const on = !p.is_favourite; setData((d) => ({ ...d, items: d.items.map((x) => x.id === p.id ? { ...x, is_favourite: on } : x), current: d.current.map((x) => x.id === p.id ? { ...x, is_favourite: on } : x), next: d.next.map((x) => x.id === p.id ? { ...x, is_favourite: on } : x), favouriteItems: on ? (d.favouriteItems.some((x) => x.id === p.id) ? d.favouriteItems : [...d.favouriteItems, { ...p, is_favourite: true }]) : d.favouriteItems.filter((x) => x.id !== p.id), favourites: on ? [...d.favourites, p.id] : d.favourites.filter((id) => id !== p.id) })); try { await api(`/radio/programmes/${p.id}/favourite`, { method: 'POST', body: { on } }); } catch (e) { setNotice(e.message); load(); } };
  // a reminder is per programme (every airing); Jamii sends a notice, and a push if they switched pushes on, 10 minutes before
  const remind = async (p) => {
    const on = !p.is_reminder, mark = (x) => (x.program_id === p.program_id ? { ...x, is_reminder: on } : x);
    setData((d) => ({ ...d, items: d.items.map(mark), current: d.current.map(mark), next: d.next.map(mark), favouriteItems: d.favouriteItems.map(mark) }));
    try { await api(`/radio/programmes/${p.id}/reminder`, { method: 'POST', body: { enabled: on, remind_minutes: 10 } }); setNotice(on ? `We’ll remind you 10 minutes before ${p.title} starts.` : `Reminder for ${p.title} cancelled.`); }
    catch (e) { setNotice(e.message); load(); }
  };
  const items = useMemo(() => favOnly ? (data?.favouriteItems || []) : (data?.items || []), [data, favOnly]);
  const search = (e) => { e.preventDefault(); load(); };
  const card = (p) => <article key={p.id} className="card stack" style={{ gap: 8 }}>
    <div className="row between wrap"><div className="grow"><b>{p.title}</b><div className="small muted"><Link to={`/live/c/${p.channel_id}`}>{p.channel_name}</Link> · {p.channel_kind === 'radio' ? 'Radio' : 'TV'}</div></div><span className="pill">{p.programme_type || 'Programme'}</span></div>
    <div className="row between wrap"><b>{time(p.starts_at)} – {time(p.ends_at)}</b><span className="small muted">{new Date(p.starts_at).toLocaleDateString('en-KE', { timeZone: 'Africa/Nairobi', weekday: 'short', day: 'numeric', month: 'short' })}</span></div>
    {p.description && <p className="small">{p.description}</p>}
    {!!(p.presenter_names?.length || p.presenters?.length) && <div className="small muted">Presenter{(p.presenter_names?.length || p.presenters?.length) > 1 ? 's' : ''}: {(p.presenters?.length ? p.presenters.map((x) => x.name) : p.presenter_names).join(', ')}</div>}
    {!!p.presenters?.length && <div className="stack" style={{ gap: 6 }}>{p.presenters.map((x) => <div className="row" key={x.id}>{x.image_url && <img src={x.image_url} alt="" width="36" height="36" style={{ borderRadius: 99, objectFit: 'cover' }} />}<div><b className="small">{x.name}{x.role ? ` · ${x.role}` : ''}</b>{x.bio && <div className="small muted">{x.bio}</div>}</div></div>)}</div>}
    <div className="row wrap"><button className="btn btn-ghost btn-small" onClick={() => toggleFavourite(p)}>{p.is_favourite ? '♥ Favourite' : '♡ Add favourite'}</button><button className="btn btn-ghost btn-small" aria-pressed={!!p.is_reminder} onClick={() => remind(p)}>{p.is_reminder ? '🔔 Reminder on · cancel' : 'Remind me'}</button></div>
  </article>;
  return <Page title="Programme guide" subtitle="Kenyan TV & radio schedules · East Africa Time" back="/live">
    <div className="stack" style={{ gap: 14 }}>
      <form className="card stack" onSubmit={search} style={{ gap: 10 }}>
        <div className="row wrap"><input className="input" style={{ flex: '1 1 180px' }} value={programme} onChange={(e) => setProgramme(e.target.value)} placeholder="Search by programme" aria-label="Search by programme"/><input className="input" style={{ flex: '1 1 180px' }} value={station} onChange={(e) => setStation(e.target.value)} placeholder="Search by station" aria-label="Search by station" list="guide-stations"/><datalist id="guide-stations">{(data?.stations || []).map((x) => <option key={x.id} value={x.name}/>)}</datalist><button className="btn btn-primary" type="submit">Search</button></div>
        <div className="row between wrap"><div className="row wrap"><button type="button" className={`btn btn-small ${view==='day'?'btn-primary':'btn-ghost'}`} onClick={() => setView('day')}>Daily schedule</button><button type="button" className={`btn btn-small ${view==='week'?'btn-primary':'btn-ghost'}`} onClick={() => setView('week')}>Weekly schedule</button></div><label className="row small"><input type="checkbox" checked={favOnly} onChange={(e) => setFavOnly(e.target.checked)}/> Favourite programmes</label></div>
        <div className="row between wrap"><button className="btn btn-ghost btn-small" type="button" onClick={() => setDate(shiftDate(date, view==='week'?-7:-1))}>← Previous</button><input className="input" type="date" aria-label="Date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} style={{ maxWidth: 190 }}/><button className="btn btn-ghost btn-small" type="button" onClick={() => setDate(shiftDate(date, view==='week'?7:1))}>Next →</button><button className="btn btn-ghost btn-small" type="button" onClick={() => setDate(todayKE())}>Today</button></div>
        <div className="small muted">{view === 'week' ? `Week of ${dateLabel(date)}` : dateLabel(date)} · All times are Africa/Nairobi (EAT).</div>
      </form>
      {notice && <p className="small muted" role="status">{notice}</p>}{error && <Alert>{error}</Alert>}
      {busy && <p className="small muted">Loading guide…</p>}
      {data && !favOnly && <>
        <section className="stack" style={{ gap: 8 }}><h3>Current programme</h3>{data.current.length ? data.current.map(card) : <p className="small muted">No programme is marked as on air right now.</p>}</section>
        <section className="stack" style={{ gap: 8 }}><h3>Next programmes</h3>{data.next.filter((p) => !data.current.some((x) => x.id === p.id)).slice(0, 6).map(card)}{!data.next.length && <p className="small muted">No upcoming programmes are listed.</p>}</section>
      </>}
      <section className="stack" style={{ gap: 8 }}><h3>{favOnly ? 'Favourite programmes' : view === 'week' ? 'Weekly schedule' : 'Daily schedule'}</h3>{items.length ? items.map(card) : <p className="small muted">No programmes match this selection. Stations need to publish their schedules in the station desk.</p>}</section>
      <div className="small muted">Programme times and descriptions are supplied by each broadcaster or station administrator. Reminders arrive in your notices 10 minutes before the programme, and on your phone too if Jamii notifications are switched on.</div>
    </div>
  </Page>;
}