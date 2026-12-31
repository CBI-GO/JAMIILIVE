/** Netiplay: home rows, browse and search, My List and Downloads (watch offline). */
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { Page } from '../../components/ui.jsx';
import { clock, dropFile, forgetJob, hm, listFiles, mb, saveToPhone, space, startDownload, useDownloads } from './lib.jsx';

/** Dark screens while Netiplay is open. */
export function useDark() {
  useEffect(() => { document.documentElement.classList.add('np-dark'); return () => document.documentElement.classList.remove('np-dark'); }, []);
}

export function Poster({ t, wide = false, resume = null }) {
  return (
    <Link to={`/netiplay/t/${t.id}`} className={`np-poster ${wide ? 'wide' : ''}`}>
      {(wide ? t.backdrop || t.poster : t.poster) ? <img src={wide ? t.backdrop || t.poster : t.poster} alt="" loading="lazy" /> : <span className="np-noimg"><Icon name="video" size={28} /></span>}
      {t.downloadable && <span className="np-dl-badge" title="Can be watched offline"><Icon name="download" size={12} /></span>}
      {resume && resume.dur > 0 && <span className="np-bar"><i style={{ width: `${Math.min(100, (resume.at / resume.dur) * 100)}%` }} /></span>}
      <span className="np-poster-t">{t.title}</span>
    </Link>
  );
}

function Row({ name, items, wide, more }) {
  return (
    <section className="np-row">
      <div className="np-row-head"><b>{name}</b>{more && <Link to={more}>See all</Link>}</div>
      <div className="np-strip">{items.map((t) => <Poster key={`${t.id}:${t.episodeId || ''}`} t={t} wide={wide} resume={t.at != null ? t : null} />)}</div>
    </section>
  );
}

function Tabs() {
  return (
    <nav className="np-tabs" aria-label="Netiplay">
      <Link to="/netiplay/movies">Movies</Link><Link to="/netiplay/shows">Shows</Link>
      <Link to="/netiplay/list">My List</Link><Link to="/netiplay/downloads">Downloads</Link>
    </nav>
  );
}

export default function NetiplayHome() {
  useDark();
  const [d, setD] = useState(null), [err, setErr] = useState(''), nav = useNavigate();
  useEffect(() => { api('/netiplay/home').then(setD).catch((e) => setErr(e.message)); }, []);
  return (
    <Page title="Netiplay" subtitle="Films & shows" action={<button type="button" className="icon-btn" onClick={() => nav('/netiplay/browse')} aria-label="Search Netiplay"><Icon name="search" size={20} /></button>}>
      <div className="np">
        <Tabs />
        {err && <p className="np-empty">{err}</p>}
        {!d && !err && <div className="np-skel"><i /><i /><i /></div>}
        {d && d.hero && (
          <section className="np-hero" style={{ '--bg': `url("${(d.hero.backdrop || d.hero.poster || '').replace(/"/g, '')}")` }}>
            <div className="np-hero-in">
              <span className="np-chip">{d.hero.kind === 'show' ? 'Show' : 'Film'}{d.hero.year ? ` · ${d.hero.year}` : ''}{d.hero.minutes ? ` · ${hm(d.hero.minutes)}` : ''} · {d.hero.age}</span>
              <h2>{d.hero.title}</h2>
              <p>{String(d.hero.synopsis || '').slice(0, 180)}</p>
              <div className="np-hero-acts">
                <Link to={`/netiplay/watch/${d.hero.id}`} className="np-btn play"><Icon name="play" size={18} />Play</Link>
                <Link to={`/netiplay/t/${d.hero.id}`} className="np-btn"><Icon name="info" size={18} />More</Link>
              </div>
            </div>
          </section>
        )}
        {d && d.resume?.length > 0 && <Row name="Continue watching" items={d.resume} wide />}
        {d && d.rows.map((r) => <Row key={r.key} name={r.name} items={r.items} wide={r.key === 'new'} more={r.key.startsWith('g:') ? `/netiplay/browse?genre=${encodeURIComponent(r.key.slice(2))}` : r.key === 'movies' ? '/netiplay/movies' : r.key === 'shows' ? '/netiplay/shows' : null} />)}
        {d && !d.total && (
          <div className="np-empty">
            <Icon name="film" size={40} />
            <b>Netiplay is getting ready</b>
            <span>Films and shows appear here once their rights holders add them and Jamii has checked the rights.</span>
            <Link to="/netiplay/studio" className="np-btn play">Add a film or show</Link>
          </div>
        )}
        <Link to="/netiplay/studio" className="np-studio-link"><Icon name="upload" size={18} />Own a film or show? Put it on Netiplay</Link>
      </div>
    </Page>
  );
}

export function NetiplayBrowse({ kind: fixed = '' }) {
  useDark();
  const [sp, setSp] = useSearchParams(), [q, setQ] = useState(sp.get('q') || ''), [d, setD] = useState(null);
  const kind = fixed || sp.get('kind') || '', genre = sp.get('genre') || '', sort = sp.get('sort') || 'new';
  const [genres, setGenres] = useState([]);
  useEffect(() => { api('/netiplay/home').then((h) => setGenres(h.genres || [])).catch(() => {}); }, []);
  useEffect(() => {
    const t = setTimeout(() => {
      const p = new URLSearchParams(); if (kind) p.set('kind', kind); if (genre) p.set('genre', genre); if (q.trim()) p.set('q', q.trim()); p.set('sort', sort);
      api(`/netiplay/browse?${p}`).then(setD).catch(() => setD({ items: [] }));
    }, 300);
    return () => clearTimeout(t);
  }, [kind, genre, q, sort]);
  const set = (k, val) => { const n = new URLSearchParams(sp); if (val) n.set(k, val); else n.delete(k); setSp(n, { replace: true }); };
  return (
    <Page title={kind === 'movie' ? 'Movies' : kind === 'show' ? 'Shows' : genre || 'Browse'} subtitle="Netiplay" back="/netiplay">
      <div className="np">
        <div className="pin-top"><label className="np-search"><Icon name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search films and shows" autoFocus={!kind && !genre} /></label></div>
        <div className="np-filters">
          {!fixed && [['', 'All'], ['movie', 'Movies'], ['show', 'Shows']].map(([k, l]) => <button key={k || 'all'} type="button" className={kind === k ? 'on' : ''} onClick={() => set('kind', k)}>{l}</button>)}
          <select value={genre} onChange={(e) => set('genre', e.target.value)} aria-label="Genre"><option value="">Any genre</option>{genres.map((g) => <option key={g}>{g}</option>)}</select>
          <select value={sort} onChange={(e) => set('sort', e.target.value)} aria-label="Sort"><option value="new">Newest</option><option value="popular">Popular</option><option value="year">Year</option><option value="az">A–Z</option></select>
        </div>
        {!d ? <div className="np-skel"><i /><i /></div> : d.items.length ? <div className="np-grid">{d.items.map((t) => <Poster key={t.id} t={t} />)}</div> : <p className="np-empty">Nothing found{q ? ` for “${q}”` : ''}.</p>}
      </div>
    </Page>
  );
}

export function NetiplayList() {
  useDark();
  const { user } = useAuth(), [d, setD] = useState(null);
  useEffect(() => { if (user) api('/netiplay/list').then(setD).catch(() => setD({ items: [] })); }, [user]);
  return (
    <Page title="My List" subtitle="Netiplay" back="/netiplay">
      <div className="np">
        {!user ? <p className="np-empty">Log in to keep a list.</p> : !d ? <div className="np-skel"><i /></div> : d.items.length ? <div className="np-grid">{d.items.map((t) => <Poster key={t.id} t={t} />)}</div> : <p className="np-empty"><span>Tap <b>My List</b> on any film or show to keep it here.</span><Link className="np-btn" to="/netiplay">Find a film</Link></p>}
      </div>
    </Page>
  );
}

/** Downloads: films kept in the app, watched without internet. Progress of downloads going on now. */
export function NetiplayDownloads() {
  useDark();
  const jobs = useDownloads(), [files, setFiles] = useState(null), [room, setRoom] = useState(null), nav = useNavigate();
  const load = () => { listFiles().then(setFiles).catch(() => setFiles([])); space().then(setRoom); };
  useEffect(load, [jobs]);
  const live = [...jobs.values()].filter((j) => j.state !== 'done');
  return (
    <Page title="Downloads" subtitle="Watch without internet" back="/netiplay">
      <div className="np">
        {room && <p className="np-space"><Icon name="info" size={14} />{mb(room.used)} used · {mb(room.free)} free on this phone</p>}
        {live.map((j) => (
          <div key={j.key} className="np-file">
            {j.poster ? <img src={j.poster} alt="" /> : <span className="np-noimg sm"><Icon name="video" /></span>}
            <div className="grow">
              <b>{j.title}</b>{j.sub && <small>{j.sub}</small>}
              {j.state === 'getting' && <><span className="np-bar big"><i style={{ width: j.total ? `${(j.got / j.total) * 100}%` : '35%' }} className={j.total ? '' : 'busy'} /></span><small>{mb(j.got)}{j.total ? ` of ${mb(j.total)}` : ''}</small></>}
              {j.state === 'failed' && <small className="np-err">{j.error}</small>}
            </div>
            {j.state === 'getting' ? <button type="button" className="np-icon" onClick={j.stop} aria-label="Stop"><Icon name="close" /></button>
              : <span className="np-col">
                {j.error !== 'Stopped' && <a className="np-mini" href={j.url} download target="_blank" rel="noreferrer">Save with the browser</a>}
                <button type="button" className="np-mini" onClick={() => startDownload({ ...j })}>Try again</button>
                <button type="button" className="np-mini" onClick={() => forgetJob(j.key)}>Remove</button>
              </span>}
          </div>
        ))}
        {files === null ? <div className="np-skel"><i /></div> : files.length === 0 && !live.length ? (
          <div className="np-empty"><Icon name="download" size={36} /><b>No downloads yet</b><span>On a film or show with the download sign, tap <b>Download</b>. It stays in Jamii so you can watch with no data.</span><Link to="/netiplay/browse" className="np-btn play">Find something</Link></div>
        ) : files.map((f) => (
          <div key={f.key} className="np-file">
            {f.poster ? <img src={f.poster} alt="" /> : <span className="np-noimg sm"><Icon name="video" /></span>}
            <button type="button" className="grow np-file-open" onClick={() => nav(`/netiplay/watch/${f.titleId}${f.episodeId ? `?ep=${f.episodeId}` : ''}${f.episodeId ? '&' : '?'}offline=1`)}>
              <b>{f.title}</b>{f.sub && <small>{f.sub}</small>}<small>{mb(f.size)} · kept {new Date(f.savedAt).toLocaleDateString('en-KE')}</small>
            </button>
            <span className="np-col">
              <button type="button" className="np-mini" onClick={() => saveToPhone(f.key)}>Save to phone</button>
              <button type="button" className="np-mini danger" onClick={async () => { await dropFile(f.key); load(); }}>Delete</button>
            </span>
          </div>
        ))}
        <p className="np-note">Downloads are only offered when the film’s rights holder allows it. Films you save to the phone are for your own watching.</p>
      </div>
    </Page>
  );
}

export { clock };