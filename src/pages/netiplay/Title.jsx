/** One film or show: play, resume, download, My List, trailer, seasons and episodes, who holds the rights, report. */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { copyText, api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Gate } from '../../components/Consent.jsx';
import Icon from '../../components/Icon.jsx';
import { askSignIn } from '../../components/SignIn.jsx';
import { Page } from '../../components/ui.jsx';
import { Poster, useDark } from './Home.jsx';
import { clock, hm, keyOf, say, startDownload, useDownloads, useKept } from './lib.jsx';

const ytId = (u) => /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(u || '')?.[1] || null;

function DownloadBtn({ t, ep }) {
  const key = keyOf(t.id, ep?.id), kept = useKept(key), job = useDownloads().get(key), nav = useNavigate();
  const url = ep ? ep.play : t.play;
  if (!t.downloadable || !url) return null;
  if (kept) return <button type="button" className={`np-btn ${ep ? 'sm' : ''}`} onClick={() => nav('/netiplay/downloads')}><Icon name="check" size={16} />{ep ? '' : 'Downloaded'}</button>;
  if (job?.state === 'getting') return <button type="button" className={`np-btn ${ep ? 'sm' : ''}`} onClick={() => nav('/netiplay/downloads')}><span className="np-ring" style={{ '--p': job.total ? job.got / job.total : 0.3 }} />{ep ? '' : `${job.total ? Math.round((job.got / job.total) * 100) : '…'}%`}</button>;
  return (
    <button type="button" className={`np-btn ${ep ? 'sm' : ''}`} aria-label="Download" onClick={() => { startDownload({ key, titleId: t.id, episodeId: ep?.id || null, title: t.title, sub: ep ? `S${ep.season} E${ep.episode} · ${ep.name}` : '', poster: t.poster, url }); say('Downloading… see Downloads'); }}>
      <Icon name="download" size={16} />{ep ? '' : 'Download'}
    </button>
  );
}

function Report({ id, onClose }) {
  const [reason, setReason] = useState(''), [contact, setContact] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(false);
  const send = async () => { setBusy(true); try { await api(`/netiplay/report/${id}`, { method: 'POST', body: { reason, contact } }); setDone(true); } catch (e) { say(e.message); } finally { setBusy(false); } };
  return (
    <div className="pay-sheet-bg" onClick={onClose} role="presentation">
      <div className="pay-sheet np-sheet" role="dialog" aria-label="Report this title" onClick={(e) => e.stopPropagation()}>
        <b className="sheet-title">Report this title</b>
        {done ? <p>Thank you. Jamii will check it. If it breaks someone’s rights it is taken down.</p> : <>
          <p className="small muted">For example: it is your film and was put here without your permission, or it is wrongly rated.</p>
          <textarea rows={4} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What is wrong?" />
          <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Your phone or email (optional)" />
          <button type="button" className="btn btn-primary btn-lg" disabled={busy || reason.trim().length < 5} onClick={send}>Send report</button>
        </>}
        <button type="button" className="btn btn-ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

export default function NetiplayTitle() {
  useDark();
  const { id } = useParams(), { user } = useAuth(), nav = useNavigate();
  const [t, setT] = useState(null), [err, setErr] = useState(''), [season, setSeason] = useState(1), [trailer, setTrailer] = useState(false), [report, setReport] = useState(false);
  useEffect(() => { setT(null); api(`/netiplay/t/${id}`).then((x) => { setT(x); setSeason(x.episodes?.find((e) => e.progress)?.season || x.episodes?.[0]?.season || 1); }).catch((e) => setErr(e.message)); }, [id]);
  const seasons = useMemo(() => [...new Set((t?.episodes || []).map((e) => e.season))], [t]);
  const next = useMemo(() => {
    if (!t || t.kind !== 'show') return null;
    const eps = t.episodes, i = eps.findIndex((e) => e.progress && e.progress.at / (e.progress.dur || 1) < 0.95);
    if (i >= 0) return eps[i];
    const last = [...eps].reverse().findIndex((e) => e.progress);
    return last >= 0 ? eps[Math.min(eps.length - 1, eps.length - last)] : eps[0];
  }, [t]);
  const toggleList = async () => {
    if (!user) { askSignIn(); return; }
    const r = await api(`/netiplay/list/${t.id}`, { method: 'POST' }).catch(() => null); if (r) setT({ ...t, listed: r.listed });
  };
  if (err) return <Page title="Netiplay" back="/netiplay"><div className="np"><p className="np-empty"><span>{err}</span><Link className="np-btn" to="/netiplay">See all films</Link></p></div></Page>;
  if (!t) return <Page title="" back="/netiplay"><div className="np"><div className="np-skel"><i /><i /></div></div></Page>;
  const yt = ytId(t.trailer);
  const playTo = t.kind === 'show' ? (next ? `/netiplay/watch/${t.id}?ep=${next.id}` : null) : `/netiplay/watch/${t.id}`;
  return (
    <Page title={t.title} subtitle="Netiplay" back="/netiplay">
      <div className="np">
        <section className="np-top" style={{ '--bg': `url("${(t.backdrop || t.poster || '').replace(/"/g, '')}")` }}>
          {trailer && t.trailer ? (yt ? <div className="cs-hold"><Gate from="YouTube"><iframe className="np-trailer" src={`https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0`} title="Trailer" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /></Gate></div>
            : <video className="np-trailer" src={t.trailer} controls autoPlay playsInline />) : null}
        </section>
        <div className="np-info">
          <h1>{t.title}</h1>
          <p className="np-meta">{t.year && <span>{t.year}</span>}<span className="np-age">{t.age}</span>{t.minutes && <span>{hm(t.minutes)}</span>}{t.kind === 'show' && <span>{seasons.length} season{seasons.length === 1 ? '' : 's'}</span>}{t.genres.map((g) => <span key={g}>{g}</span>)}</p>
          {t.mine && t.status !== 'live' && <p className="np-status">{t.status === 'review' ? 'Waiting for Jamii to check the rights' : t.status === 'removed' ? `Taken down${t.reason ? `: ${t.reason}` : ''}` : `Draft${t.reason ? ` — ${t.reason}` : ''}`} · <Link to="/netiplay/studio">Studio</Link></p>}
          <div className="np-acts">
            {playTo ? <Link to={playTo} className="np-btn play big"><Icon name="play" size={20} />{t.progress && t.kind === 'movie' ? `Resume ${clock(t.progress.at)}` : next?.progress ? `Resume S${next.season} E${next.episode}` : t.kind === 'show' ? `Play S${next?.season ?? 1} E${next?.episode ?? 1}` : 'Play'}</Link>
              : <span className="np-btn big off">Not available yet</span>}
            {t.kind === 'movie' && <DownloadBtn t={t} />}
          </div>
          <div className="np-icons">
            <button type="button" onClick={toggleList}><Icon name={t.listed ? 'check' : 'plus'} size={22} /><small>My List</small></button>
            {t.trailer && <button type="button" onClick={() => setTrailer((x) => !x)}><Icon name="video" size={22} /><small>{trailer ? 'Hide trailer' : 'Trailer'}</small></button>}
            <button type="button" onClick={() => { const u = `${location.origin}/netiplay/t/${t.id}`; if (navigator.share) navigator.share({ title: t.title, url: u }).catch(() => {}); else copyText(u).then(() => say('Link copied')); }}><Icon name="share" size={22} /><small>Share</small></button>
            <button type="button" onClick={() => setReport(true)}><Icon name="flag" size={22} /><small>Report</small></button>
          </div>
          <p className="np-syn">{t.synopsis}</p>
          <p className="np-rights"><Icon name="shieldCheck" size={14} />{t.rights.source === 'public_domain' ? 'Public domain' : t.rights.source === 'own' ? 'Shown by its maker' : 'Licensed'} · {t.rights.holder}{t.downloadable ? ' · can be watched offline' : ''}</p>
        </div>

        {t.kind === 'show' && (
          <section className="np-eps">
            {seasons.length > 1 && <div className="np-filters">{seasons.map((s) => <button key={s} type="button" className={season === s ? 'on' : ''} onClick={() => setSeason(s)}>Season {s}</button>)}</div>}
            {t.episodes.filter((e) => e.season === season).map((e) => (
              <div key={e.id} className="np-ep">
                <button type="button" className="grow np-ep-main" onClick={() => nav(`/netiplay/watch/${t.id}?ep=${e.id}`)}>
                  <span className="np-ep-n">{e.episode}</span>
                  <span className="grow"><b>{e.name}</b><small>{e.minutes ? hm(e.minutes) : ''}{e.progress ? ` · ${e.progress.at / (e.progress.dur || 1) > 0.95 ? 'watched' : `${clock(e.progress.at)} watched`}` : ''}</small>{e.synopsis && <small className="np-ep-syn">{e.synopsis}</small>}</span>
                  <Icon name="play" size={18} />
                </button>
                <DownloadBtn t={t} ep={e} />
              </div>
            ))}
          </section>
        )}
        {t.more?.length > 0 && <section className="np-row"><div className="np-row-head"><b>More like this</b></div><div className="np-strip">{t.more.map((x) => <Poster key={x.id} t={x} />)}</div></section>}
        {report && <Report id={t.id} onClose={() => setReport(false)} />}
      </div>
    </Page>
  );
}