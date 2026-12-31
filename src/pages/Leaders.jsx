// 10. NEW src/pages/Leaders.jsx
/**
 * Leaders (/leaders): who is leading on Jamii — creators, people, videos and posts, sounds, businesses, products,
 * stations and events — today, this week, this month and of all time. Top 3 win a badge when each period ends.
 * TrendingSlider: the slides at the top of Home ("🏆 Leading creator", "🔥 Most viewed" …).
 * LeaderBadges: a person's, business's or station's badges, for their profile.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Face, Sheet } from '../components/Engage.jsx';
import { Alert, Page, VerifiedTick, useAsync } from '../components/ui.jsx';

const PERIOD = { day: 'Today', week: 'This week', month: 'This month', all: 'All time' };
const PERIOD_SMALL = { day: 'today', week: 'this week', month: 'this month', all: 'of all time' };
const ICON = { creators: 'star', people: 'users', content: 'play', sounds: 'headphones', businesses: 'store', products: 'bag', stations: 'live', events: 'calendar' };
const MEDAL = ['🥇', '🥈', '🥉'];
export const num = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}K` : String(Math.round(n || 0)));
const unit = (metric, n) => ({ score: 'points', views: n === 1 ? 'view' : 'views', likes: n === 1 ? 'like' : 'likes', shares: n === 1 ? 'share' : 'shares', follows: n === 1 ? 'new follower' : 'new followers', endorse: n === 1 ? 'endorsement' : 'endorsements', sales: 'sold', uses: n === 1 ? 'video' : 'videos', plays: n === 1 ? 'play' : 'plays' }[metric] || '');

function Move({ m }) {
  if (m === null || m === undefined) return null;
  if (m === 'new') return <span className="ld-move new">NEW</span>;
  if (m > 0) return <span className="ld-move up" aria-label={`Up ${m}`}>▲ {m}</span>;
  if (m < 0) return <span className="ld-move down" aria-label={`Down ${-m}`}>▼ {-m}</span>;
  return <span className="ld-move same" aria-label="Same place">–</span>;
}
function Pic({ x, size = 48 }) {
  return x.image ? <img className="ld-pic" src={x.image} alt="" width={size} height={size} loading="lazy" /> : <Face p={{ id: x.target, name: x.name, photo: x.photo }} size={size} />;
}

/** How the numbers are counted (shown from the page). */
function Rules({ onClose }) {
  return <Sheet title="How leaders are counted" onClose={onClose}>
    <ul className="ld-rules">
      <li><b>Fair counting.</b> Your own likes, views and follows never count for you.</li>
      <li><b>One view a day.</b> A person counts once a day for each video, post, station or sound.</li>
      <li><b>Real sales.</b> A sale counts when the buyer has the goods and the seller is paid.</li>
      <li><b>No examples.</b> Example content and suspended accounts are left out.</li>
      <li><b>Badges.</b> The top 3 of every list win a badge when each day, week and month ends. It shows on their profile.</li>
      <li><b>Prizes.</b> When Jamii offers a prize for a list, it shows at the top of that list. Jamii's team checks the winners before a prize is given.</li>
    </ul>
    <button type="button" className="btn btn-primary btn-lg" onClick={onClose}>OK</button>
  </Sheet>;
}

export default function Leaders() {
  const [q, setQ] = useSearchParams(), { user } = useAuth();
  const cat = q.get('cat') || 'creators', period = q.get('period') || 'week', metric = q.get('metric') || '';
  const cats = useAsync(() => api('/leaders/categories'), []);
  const d = useAsync(() => api(`/leaders?cat=${cat}&period=${period}${metric ? `&metric=${metric}` : ''}`), [cat, period, metric]);
  const [rules, setRules] = useState(false);
  const c = cats.data?.categories?.find((x) => x.id === cat), x = d.data, set = (k, v) => { const n = new URLSearchParams(q); n.set(k, v); if (k === 'cat') n.delete('metric'); setQ(n, { replace: true }); };
  const podium = x?.items?.slice(0, 3) || [], rest = x?.items?.slice(3) || [];
  return (
    <Page title="Leaders" subtitle="Who is leading on Jamii" back="/" action={<button type="button" className="icon-btn" onClick={() => setRules(true)} aria-label="How leaders are counted"><Icon name="info" size={20} /></button>}>
      <div className="seg ld-periods" role="tablist">{Object.entries(PERIOD).map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={period === k} className={period === k ? 'on' : ''} onClick={() => set('period', k)}>{n}</button>)}</div>
      <div className="ld-cats" role="tablist" aria-label="Lists">{(cats.data?.categories || []).map((y) => <button key={y.id} type="button" role="tab" aria-selected={cat === y.id} className={`ld-cat ${cat === y.id ? 'on' : ''}`} onClick={() => set('cat', y.id)}><Icon name={ICON[y.id] || 'star'} size={16} />{y.name}</button>)}</div>
      {c && c.metrics.length > 1 && <div className="chips ld-metrics">{c.metrics.map((m) => <button key={m.id} type="button" className={`chip ${(x?.metric || c.metrics[0].id) === m.id ? 'on' : ''}`} onClick={() => set('metric', m.id)}>{m.name}</button>)}</div>}
      {x?.prize && <div className="ld-prize"><span aria-hidden>🎁</span><span><b>Prize {PERIOD_SMALL[period]}</b>{x.prize.text}</span></div>}
      {user && x?.mine?.map((m) => <div key={m.target} className="ld-mine">
        <Icon name="trend" size={18} /><span className="grow">{m.rank ? <><b>{m.name === 'You' ? 'You are' : `${m.name} is`} #{m.rank}</b>{m.rank > 1 && m.to_next != null && <span className="small"> · {num(m.to_next)} {unit(x.metric, m.to_next)} to #{m.rank - 1}</span>}</> : <><b>{m.name === 'You' ? 'You are' : `${m.name} is`} not on this list yet</b><span className="small"> · {c?.about?.toLowerCase()}</span></>}</span>
      </div>)}
      {d.error && <Alert>{d.error}</Alert>}
      {!x && !d.error && <div className="ld-skel"><div /><div /><div /></div>}
      {x && !x.items.length && <div className="tc-empty"><Icon name={ICON[cat] || 'star'} size={40} /><b>Nobody leads yet {PERIOD_SMALL[period]}</b><span className="small muted">Be the first: post, share, sell or go live, and you will show here.</span></div>}
      {podium.length > 0 && <div className="ld-podium">{[podium[1], podium[0], podium[2]].filter(Boolean).map((y) => (
        <Link key={y.target} to={y.link} className={`ld-pod r${y.rank}`}>
          <span className="ld-medal" aria-label={`Number ${y.rank}`}>{MEDAL[y.rank - 1]}</span>
          <Pic x={y} size={y.rank === 1 ? 76 : 60} />
          <b className="ld-name">{y.name}{y.verified && <VerifiedTick size={12} />}</b>
          <span className="ld-val">{num(y.value)} <small>{unit(x.metric, y.value)}</small></span>
          <Move m={y.move} />
        </Link>))}</div>}
      {rest.length > 0 && <ol className="ld-list" start={4}>{rest.map((y) => (
        <li key={y.target}><Link to={y.link} className="ld-row">
          <span className="ld-rank">{y.rank}</span><Pic x={y} size={44} />
          <span className="grow"><b>{y.name}{y.verified && <VerifiedTick size={12} />}</b>{y.sub && <span className="small muted">{y.sub}</span>}</span>
          <span className="ld-right"><b>{num(y.value)}</b><small>{unit(x.metric, y.value)}</small><Move m={y.move} /></span>
        </Link></li>))}</ol>}
      <p className="small muted center ld-foot">Top 3 of every list win a badge when the {period === 'all' ? 'month' : period === 'day' ? 'day' : period} ends. <button type="button" className="link" onClick={() => setRules(true)}>How we count</button></p>
      {rules && <Rules onClose={() => setRules(false)} />}
    </Page>
  );
}

/** The slides at the top of Home: the leader of each list right now. Slides by itself; tap a slide to open it. */
export function TrendingSlider() {
  const d = useAsync(() => api('/leaders/highlights').catch(() => ({ items: [] })), []);
  const track = useRef(null), [at, setAt] = useState(0), [paused, setPaused] = useState(false);
  const items = useMemo(() => d.data?.items || [], [d.data]);
  const total = items.length + 1;
  useEffect(() => {
    if (paused || total < 2 || matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const t = setInterval(() => { const el = track.current; if (!el || document.hidden) return; const next = (Math.round(el.scrollLeft / el.clientWidth) + 1) % total; el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' }); }, 5000);
    return () => clearInterval(t);
  }, [paused, total]);
  if (!d.data) return <section className="ts ts-skel" aria-hidden><div /></section>;
  return (
    <section className="ts" aria-label="Trending now" onPointerDown={() => setPaused(true)} onPointerUp={() => setTimeout(() => setPaused(false), 6000)}>
      <div className="ts-track" ref={track} onScroll={(e) => setAt(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
        {items.map((x) => (
          <Link key={`${x.cat}${x.metric}`} to={x.link} className="ts-slide">
            {(x.image || x.photo) && <span className="ts-bg" style={{ backgroundImage: `url("${x.image || x.photo}")` }} aria-hidden />}
            <span className="ts-top"><span className="ts-title">{x.title}</span><span className="ts-when">{PERIOD[x.period]}</span></span>
            <span className="ts-main"><Pic x={x} size={64} /><span className="grow"><b className="ts-name">{x.name}{x.verified && <VerifiedTick size={14} />}</b>{x.sub && <span className="ts-sub">{x.sub}</span>}</span></span>
            <span className="ts-stats"><b>{num(x.value)}</b> {unit(x.metric, x.value)}{x.metric !== 'views' && x.views > 0 && <> · {num(x.views)} views</>}{x.likes > 0 && x.metric !== 'likes' && <> · {num(x.likes)} likes</>}{x.shares > 0 && x.metric !== 'shares' && <> · {num(x.shares)} shares</>}</span>
          </Link>
        ))}
        <Link to="/leaders" className="ts-slide ts-all"><span className="ts-trophy" aria-hidden>🏆</span><b>See who is leading</b><span>Creators, music, businesses, products, stations and more — today, this week, this month and all time.</span><span className="btn btn-primary btn-small">Open Leaders</span></Link>
      </div>
      {total > 1 && <span className="ts-dots" aria-hidden>{Array.from({ length: total }, (_, i) => <i key={i} className={i === at ? 'on' : ''} />)}</span>}
    </section>
  );
}

/** Badges of a person ("u"), business ("shop") or station ("ch"), for their profile page. */
export function LeaderBadges({ kind, id, max = 6 }) {
  const d = useAsync(() => (id ? api(`/leaders/badges/${kind}/${id}`).catch(() => ({ items: [] })) : Promise.resolve({ items: [] })), [kind, id]);
  const items = d.data?.items || [];
  if (!items.length) return null;
  return <div className="ld-badges" aria-label="Leader badges">{items.slice(0, max).map((b) => <Link key={b.id} to={`/leaders?cat=${b.category}&period=${b.period}`} className={`ld-badge r${b.rank}`} title={`#${b.rank} ${b.category_name} · ${b.label}`}><span aria-hidden>{MEDAL[b.rank - 1]}</span>#{b.rank} {b.category_name}<small>{b.label}</small></Link>)}{items.length > max && <span className="ld-badge more">+{items.length - max}</span>}</div>;
}