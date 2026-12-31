/**
 * The Netiplay player: full screen, resumes where you stopped, saves your place, skips ±10 s with a double tap,
 * speed, picture-in-picture, landscape in full screen, next episode, and plays downloads with no internet.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { goBack } from '../../components/ui.jsx';
import { clock, getFile, keyOf } from './lib.jsx';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

export default function NetiplayWatch() {
  const { id } = useParams(), [sp] = useSearchParams(), epId = sp.get('ep'), { user } = useAuth(), nav = useNavigate();
  const v = useRef(null), box = useRef(null), hideT = useRef(0), lastSave = useRef(0), objUrl = useRef('');
  const [t, setT] = useState(null), [src, setSrc] = useState(''), [offline, setOffline] = useState(false), [err, setErr] = useState('');
  const [playing, setPlaying] = useState(false), [time, setTime] = useState(0), [dur, setDur] = useState(0), [ui, setUi] = useState(true), [speed, setSpeed] = useState(1), [flash, setFlash] = useState(''), [ended, setEnded] = useState(false), [buffering, setBuffering] = useState(true);
  const ep = t?.episodes?.find((e) => e.id === epId) || null;
  const nextEp = t && ep ? t.episodes[t.episodes.findIndex((e) => e.id === ep.id) + 1] || null : null;
  const resumeAt = (ep ? ep.progress : t?.progress) || null;

  // find what to play: the kept copy first (works with no internet), else the stream
  useEffect(() => {
    let on = true; setErr(''); setEnded(false); setBuffering(true);
    (async () => {
      const kept = await getFile(keyOf(id, epId)).catch(() => null);
      let info = null;
      try { info = await api(`/netiplay/t/${id}`); } catch (e) { if (!kept) { if (on) setErr(e.message); return; } }
      if (!on) return;
      if (info) setT(info); else setT({ id, title: kept.title, kind: epId ? 'show' : 'movie', episodes: [] });
      if (kept) { if (objUrl.current) URL.revokeObjectURL(objUrl.current); objUrl.current = URL.createObjectURL(kept.blob); setSrc(objUrl.current); setOffline(true); return; }
      const url = epId ? info.episodes.find((e) => e.id === epId)?.play : info.play;
      if (!url) { setErr('This is not ready to play yet.'); return; }
      setSrc(url); setOffline(false);
    })();
    return () => { on = false; };
  }, [id, epId]);
  useEffect(() => () => { if (objUrl.current) URL.revokeObjectURL(objUrl.current); }, []);

  const save = useCallback((force = false) => {
    const el = v.current; if (!user || !el || !el.duration || !isFinite(el.duration)) return;
    if (!force && Date.now() - lastSave.current < 10_000) return;
    lastSave.current = Date.now();
    api('/netiplay/progress', { method: 'POST', body: { titleId: id, ...(epId ? { episodeId: epId } : {}), at: Math.floor(el.currentTime), dur: Math.floor(el.duration) } }).catch(() => { /* offline: fine */ });
  }, [user, id, epId]);
  useEffect(() => { const f = () => save(true); addEventListener('pagehide', f); return () => { removeEventListener('pagehide', f); save(true); }; }, [save]);

  const poke = () => { setUi(true); clearTimeout(hideT.current); hideT.current = setTimeout(() => { if (v.current && !v.current.paused) setUi(false); }, 3200); };
  useEffect(() => { poke(); return () => clearTimeout(hideT.current); }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = () => { const el = v.current; if (!el) return; if (el.paused) el.play().catch(() => { }); else el.pause(); poke(); };
  const skip = (s) => { const el = v.current; if (!el) return; el.currentTime = Math.max(0, Math.min((el.duration || 0) - 0.5, el.currentTime + s)); setFlash(s > 0 ? `+${s}s` : `${s}s`); setTimeout(() => setFlash(''), 600); poke(); };
  const lastTap = useRef({ at: 0, x: 0 });
  const tap = (e) => {
    const r = box.current.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, now = Date.now();
    if (now - lastTap.current.at < 300 && Math.abs(x - lastTap.current.x) < 0.3) { if (x < 0.4) skip(-10); else if (x > 0.6) skip(10); else toggle(); lastTap.current.at = 0; return; }
    lastTap.current = { at: now, x };
    setTimeout(() => { if (lastTap.current.at === now) { if (ui) setUi(false); else poke(); } }, 280);
  };
  const full = async () => {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      await box.current.requestFullscreen?.(); await screen.orientation?.lock?.('landscape').catch(() => { });
    } catch { /* iPhone: the video's own full screen */ v.current?.webkitEnterFullscreen?.(); }
  };
  const pip = async () => { try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await v.current?.requestPictureInPicture?.(); } catch { /* not on this phone */ } };
  useEffect(() => {
    const k = (e) => { if (e.key === ' ') { e.preventDefault(); toggle(); } if (e.key === 'ArrowRight') skip(10); if (e.key === 'ArrowLeft') skip(-10); if (e.key === 'f') full(); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  });
  const leave = () => { save(true); if (document.fullscreenElement) document.exitFullscreen().catch(() => { }); goBack(nav, `/netiplay/t/${id}`); };

  if (err) return <div className="np-watch"><div className="np-watch-msg"><Icon name="alert" size={36} /><b>{err}</b><button type="button" className="np-btn play" onClick={leave}>Back</button></div></div>;
  return (
    <div className={`np-watch ${ui ? 'ui' : ''}`} ref={box} onPointerMove={poke}>
      {src && <video ref={v} src={src} playsInline autoPlay preload="auto" className="np-video"
        onLoadedMetadata={(e) => { const el = e.currentTarget; setDur(el.duration || 0); if (resumeAt && resumeAt.at > 10 && resumeAt.at < (el.duration || 0) - 30) el.currentTime = resumeAt.at; el.playbackRate = speed; }}
        onTimeUpdate={(e) => { setTime(e.currentTarget.currentTime); save(); }}
        onPlay={() => { setPlaying(true); setEnded(false); poke(); }} onPause={() => { setPlaying(false); setUi(true); save(true); }}
        onWaiting={() => setBuffering(true)} onPlaying={() => setBuffering(false)} onCanPlay={() => setBuffering(false)}
        onEnded={() => { setEnded(true); setUi(true); save(true); }}
        onError={() => setErr(offline ? 'This download could not be played. Delete it and download again.' : 'The film could not be played. Check your internet and try again.')} />}
      <div className="np-tap" onClick={tap} role="presentation" />
      {buffering && !ended && <span className="np-spin" aria-label="Loading" />}
      {flash && <span className="np-flash">{flash}</span>}
      <header className="np-w-top">
        <button type="button" className="np-icon" onClick={leave} aria-label="Back"><Icon name="back" /></button>
        <span className="grow"><b>{t?.title || ''}</b>{ep && <small>S{ep.season} E{ep.episode} · {ep.name}</small>}{offline && <small className="np-off">Downloaded · no data used</small>}</span>
        <button type="button" className="np-icon" onClick={pip} aria-label="Picture in picture"><Icon name="screen" /></button>
      </header>
      <div className="np-w-mid">
        <button type="button" className="np-icon big" onClick={() => skip(-10)} aria-label="Back 10 seconds"><Icon name="back" /><small>10</small></button>
        <button type="button" className="np-icon huge" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}><Icon name={playing ? 'pause' : 'play'} size={34} /></button>
        <button type="button" className="np-icon big" onClick={() => skip(10)} aria-label="Forward 10 seconds"><Icon name="forward" /><small>10</small></button>
      </div>
      <footer className="np-w-bot">
        <div className="np-seek">
          <span>{clock(time)}</span>
          <input type="range" min={0} max={dur || 0} step={1} value={Math.min(time, dur || 0)} onChange={(e) => { if (v.current) v.current.currentTime = Number(e.target.value); setTime(Number(e.target.value)); poke(); }} aria-label="Seek" />
          <span>-{clock(Math.max(0, dur - time))}</span>
        </div>
        <div className="np-w-row">
          <button type="button" className="np-pill" onClick={() => { const s = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; setSpeed(s); if (v.current) v.current.playbackRate = s; poke(); }}>{speed}×</button>
          {nextEp && <button type="button" className="np-pill" onClick={() => { save(true); nav(`/netiplay/watch/${id}?ep=${nextEp.id}`, { replace: true }); }}>Next episode<Icon name="chevron" size={14} /></button>}
          <span className="grow" />
          <button type="button" className="np-icon" onClick={full} aria-label="Full screen"><Icon name="flip" /></button>
        </div>
      </footer>
      {ended && (
        <div className="np-ended">
          {nextEp ? <><b>Up next</b><span>S{nextEp.season} E{nextEp.episode} · {nextEp.name}</span><button type="button" className="np-btn play" onClick={() => nav(`/netiplay/watch/${id}?ep=${nextEp.id}`, { replace: true })}><Icon name="play" size={18} />Play next</button></>
            : <><b>Finished</b><button type="button" className="np-btn play" onClick={() => { if (v.current) { v.current.currentTime = 0; v.current.play().catch(() => { }); } }}><Icon name="play" size={18} />Watch again</button></>}
          <button type="button" className="np-btn" onClick={leave}>Back</button>
        </div>
      )}
    </div>
  );
}