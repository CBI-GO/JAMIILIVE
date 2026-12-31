// Radio extras on a station page: play with the app's one radio player, favourite, wake-up alarm, what is on now, programme reminders and what you played lately.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { playChannel, togglePlayer, usePlayer } from './Player.jsx';

export default function RadioListeningPanel({ channel, programmes = [], presenters = [], nowPlaying, episodes = [] }) {
  const p = usePlayer(), mine = p.channel?.id === channel.id, playing = mine && p.playing, started = useRef(0);
  const [favourite, setFavourite] = useState(false), [history, setHistory] = useState([]), [alarm, setAlarm] = useState(''), [alarmLabel, setAlarmLabel] = useState('Wake up'), [notice, setNotice] = useState('');
  const load = useCallback(async () => { try { const m = await api('/radio/me'); setFavourite(m.favourites.some((x) => x.id === channel.id)); setHistory(m.history || []); } catch { /* signed out */ } }, [channel.id]);
  useEffect(() => { load(); }, [load]);
  // Count listening time for "Recently played" while this station plays.
  useEffect(() => {
    if (!playing) return undefined;
    started.current = Date.now();
    return () => { const s = Math.round((Date.now() - started.current) / 1000); if (s > 5) api(`/radio/history/${channel.id}`, { method: 'POST', body: { duration_seconds: s } }).catch(() => { }); };
  }, [playing, channel.id]);
  const play = () => { if (!channel.stream_url) { setNotice('This station has not given its sound link yet. Use “Listen on its website”.'); return; } if (mine) togglePlayer(); else playChannel(channel); };
  const toggleFavourite = async () => { const on = !favourite; setFavourite(on); try { await api(`/radio/favourites/${channel.id}`, { method: 'POST', body: { on } }); } catch (e) { setFavourite(!on); setNotice(e.message); } };
  const setWakeAlarm = async () => { if (!alarm) return; try { await api('/radio/alarms', { method: 'POST', body: { channel_id: channel.id, label: alarmLabel, time_local: alarm, days: [0, 1, 2, 3, 4, 5, 6] } }); setNotice('Alarm saved to your account.'); } catch (e) { setNotice(e.message); } };
  const reminder = async (id) => { try { await api(`/radio/programmes/${id}/reminder`, { method: 'POST', body: { enabled: true, remind_minutes: 10 } }); setNotice('Reminder saved.'); } catch (e) { setNotice(e.message); } };
  const status = !channel.stream_url ? 'No sound link yet' : mine ? (p.loading ? 'Connecting…' : p.error || (p.playing ? 'Playing' : 'Paused')) : 'Ready';
  return (
    <section className="card stack" style={{ gap: 12 }}>
      <div className="row between wrap"><b>Listen live</b><span className="pill">{status}</span></div>
      <div className="row wrap">
        <button type="button" className="btn btn-primary" onClick={play} disabled={!channel.stream_url}>{playing ? 'Pause' : 'Play station'}</button>
        <button type="button" className="btn btn-ghost" onClick={toggleFavourite}>{favourite ? '♥ Saved' : '♡ Favourite'}</button>
      </div>
      {nowPlaying && <div className="card"><b>Now playing</b><div>{nowPlaying.title || nowPlaying.programme_title || 'Live broadcast'}{nowPlaying.artist ? ` — ${nowPlaying.artist}` : ''}</div>{nowPlaying.presenter && <span className="small muted">{nowPlaying.presenter}</span>}</div>}
      <div className="stack"><b>Radio alarm</b><div className="row wrap"><input className="input" style={{ flex: 1, minWidth: 110 }} value={alarmLabel} onChange={(e) => setAlarmLabel(e.target.value)} aria-label="Alarm label" /><input className="input" type="time" value={alarm} onChange={(e) => setAlarm(e.target.value)} aria-label="Alarm time" /><button type="button" className="btn btn-ghost" onClick={setWakeAlarm} disabled={!alarm}>Save alarm</button></div></div>
      {!!programmes.length && <div className="stack"><b>Station schedule</b>{programmes.map((x) => <div className="row between" key={x.id}><div><b>{x.title}</b><div className="small muted">{new Date(x.starts_at).toLocaleString('en-KE', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}{x.presenter_names?.length ? ` · ${x.presenter_names.join(', ')}` : ''}</div></div><button type="button" className="btn btn-ghost btn-small" onClick={() => reminder(x.id)}>Remind me</button></div>)}</div>}
      {!!presenters.length && <div className="stack"><b>Presenters</b>{presenters.map((x) => <div className="row" key={x.id}>{x.image_url && <img src={x.image_url} alt="" width="42" height="42" style={{ borderRadius: 99, objectFit: 'cover' }} />}<div><b>{x.name}</b><div className="small muted">{x.role}</div></div></div>)}</div>}
      {!!episodes.length && <div className="stack"><b>Podcast episodes</b>{episodes.map((ep) => <div className="row between" key={ep.id}><span>{ep.title}</span><span className="small muted">Streaming only</span></div>)}</div>}
      {!!history.length && <div className="stack"><b>Recently played</b>{history.slice(0, 8).map((h) => <div className="row between" key={h.id}><span>{h.name}</span><span className="small muted">{h.listened_at ? new Date(h.listened_at).toLocaleString('en-KE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : ''}</span></div>)}</div>}
      {notice && <p className="small muted" role="status">{notice}</p>}
    </section>
  );
}