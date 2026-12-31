// 84. NEW FILE: src/pages/plus/Watch.jsx
/** Batch 12 — /live/continue (carry on watching on any device) and /live/health (station owners: is my stream playing?). */
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Page, useAsync } from '../../components/ui.jsx';
import { Chip, State, when } from './kit.jsx';

const mins = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function Bar({ at, dur }) { return <span aria-label={`${Math.round((at / dur) * 100)}% watched`} style={{ display: 'block', height: 4, borderRadius: 4, background: 'var(--line, #e5e7eb)' }}><span style={{ display: 'block', height: 4, borderRadius: 4, width: `${Math.min(100, (at / dur) * 100)}%`, background: 'var(--app-color, #15803D)' }} /></span>; }

export function ContinueWatching() {
  const d = useAsync(() => api('/live/continue'), []);
  const card = (x) => <Link key={x.id} to={x.link} className="card" style={{ color: 'inherit', display: 'flex', flexDirection: 'column', gap: 6, padding: 8 }}>
    {x.cover ? <img src={x.cover} alt="" style={{ width: '100%', aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8 }} loading="lazy" /> : <div style={{ aspectRatio: '16/9', background: 'var(--soft, #f3f4f6)', borderRadius: 8 }} />}
    <b className="small">{x.title}</b><Bar at={x.at} dur={x.dur} /><span className="small muted">{mins(x.at)} of {mins(x.dur)}</span>
  </Link>;
  const empty = d.data && !d.data.videos.length && !d.data.titles.length;
  return (
    <Page title="Continue watching" subtitle="Jamii Live · Netiplay" back="/live">
      <State loading={d.loading} error={d.error} empty={empty} emptyText="Videos and films you start show here, on every device you sign in to." onRetry={d.reload}>{d.data && <>
        {d.data.titles.length > 0 && <><h3 style={{ margin: '4px 4px 0' }}>Netiplay</h3><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10 }}>{d.data.titles.map(card)}</div></>}
        {d.data.videos.length > 0 && <><h3 style={{ margin: '4px 4px 0' }}>Jamii Live videos</h3><div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: 10 }}>{d.data.videos.map(card)}</div></>}
      </>}</State>
    </Page>
  );
}

const HEALTH = { ok: ['ok', 'Playing — no reports today'], check: ['check', 'Some listeners say it is not playing'], down: ['down', 'Many reports today: check your stream'], no_stream: ['pending', 'No stream address set'] };
export function StationHealth() {
  const d = useAsync(() => api('/live/health'), []);
  const empty = d.data && !d.data.channels.length && !d.data.streams.length;
  return (
    <Page title="Station & stream health" subtitle="For station owners and creators" back="/live">
      <State loading={d.loading} error={d.error} empty={empty} emptyText="You do not own a station or have streams yet. Claim your station from its page, or go live from the Jamii Live studio." onRetry={d.reload}>{d.data && <>
        {d.data.channels.map((c) => { const [tone, text] = HEALTH[c.health]; const top = Math.max(1, ...c.by_day.map((x) => x.n)); return <section key={c.id} className="card stack" style={{ gap: 8 }}>
          <div className="row wrap" style={{ alignItems: 'center' }}><b className="grow">{c.name} <span className="small muted">· {c.kind}</span></b><Chip s={tone} /></div>
          <span className="small">{text}. {c.reports_today} report{c.reports_today === 1 ? '' : 's'} today, {c.reports_14d} people in 14 days.</span>
          {c.by_day.length > 0 && <div className="row" style={{ alignItems: 'flex-end', gap: 3, height: 50 }} aria-label="Not-playing reports per day">{c.by_day.map((x) => <span key={x.day} title={`${x.day}: ${x.n}`} style={{ width: 14, height: `${(x.n / top) * 100}%`, minHeight: 3, background: '#DC2626', borderRadius: 3 }} />)}</div>}
          <div className="row wrap"><Link to={`/live/c/${c.id}/desk`} className="btn btn-small btn-primary">Station desk</Link><Link to={`/live/c/${c.id}`} className="btn btn-small btn-ghost">Listen / watch</Link></div>
          {c.replays.length > 0 && <><b className="small">Recordings and replays</b>{c.replays.map((r) => <Link key={r.id} to={r.link} className="small">▶ {r.title} · {r.views} views · {when(r.at)}</Link>)}</>}
        </section>; })}
        {d.data.streams.length > 0 && <section className="card stack" style={{ gap: 6 }}><b>My live streams</b>
          {d.data.streams.map((s) => <div key={s.id} className="list-row" style={{ alignItems: 'center', gap: 8 }}><span className="grow"><b>{s.title}</b><span className="small muted" style={{ display: 'block' }}>{s.status === 'live' ? `${s.viewers} watching now · ` : ''}peak {s.peak} · {s.likes} likes{s.started_at ? ` · started ${when(s.started_at)}` : ''}{!s.rtmp_ready && s.status === 'ready' ? ' · set up OBS/RTMP from the studio' : ''}</span></span><Chip s={s.status === 'live' ? 'ok' : s.status === 'ready' ? 'pending' : 'closed'} />{s.replay && <Link to={s.replay} className="btn btn-ghost btn-small">Replay</Link>}</div>)}
          <Link to="/live/studio" className="btn btn-ghost btn-small">Open the studio</Link>
        </section>}
      </>}</State>
    </Page>
  );
}