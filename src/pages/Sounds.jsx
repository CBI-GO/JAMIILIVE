// 12. NEW src/pages/Sounds.jsx
/**
 * Jamii Sounds.
 *   /sounds        trending, new and my sounds; search; "Share a sound"
 *   /sounds/:id    one sound: who made it, play it, "Use this sound", every video made with it
 *   SoundUpload    pick a song or a video from the phone, choose the best 30 seconds, name it, share it
 *   SoundPicker    the sheet the video editor opens ("Add a Jamii sound")
 * A sound is at most 30 seconds. Under a longer video it plays again from the start until the video ends.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, uploadMedia } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Face, Sheet, ShareSheet } from '../components/Engage.jsx';
import { ClipsPlayer, clipOfPost, clipOfVideo } from '../components/Feed.jsx';
import { askSignIn } from '../components/SignIn.jsx';
import { Alert, Page, VerifiedTick, useAsync } from '../components/ui.jsx';
import { inApp } from '../appmode.jsx';

export const MAX_SECONDS = 30;
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const num = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(n || 0));
/** The video editor with this sound ready under the video. */
export const soundEditLink = (id) => `/ai/studio/video?sound=${encodeURIComponent(id)}`;

// ---------------- one shared player for previews ----------------
let player = null, playing = null; const subs = new Set();
const tellAll = () => subs.forEach((f) => f(playing));
export function previewSound(s) {
  if (!player) { player = new Audio(); player.addEventListener('ended', () => { playing = null; tellAll(); }); }
  if (playing === s.id) { player.pause(); playing = null; tellAll(); return; }
  player.src = s.url; player.currentTime = 0; player.play().catch(() => { }); playing = s.id; tellAll();
  api(`/sounds/${s.id}/play`, { method: 'POST' }).catch(() => { });
}
function usePlaying() { const [p, setP] = useState(playing); useEffect(() => { subs.add(setP); return () => { subs.delete(setP); if (!subs.size && player) { player.pause(); playing = null; } }; }, []); return p; }

function SoundRow({ s, onPick, pickLabel = 'Use' }) {
  const nav = useNavigate(), now = usePlaying();
  return (
    <div className="snd-row">
      <button type="button" className={`snd-play ${now === s.id ? 'on' : ''}`} onClick={() => previewSound(s)} aria-label={now === s.id ? `Stop ${s.title}` : `Play ${s.title}`}>
        {s.cover ? <img src={s.cover} alt="" /> : <span className="snd-note" aria-hidden>♪</span>}<span className="snd-pi"><Icon name={now === s.id ? 'pause' : 'play'} size={16} /></span>
      </button>
      <Link to={`/sounds/${s.id}`} className="grow snd-info"><b>{s.title}</b><span className="small muted">{s.by.name}{s.by.verified && <VerifiedTick size={11} />} · {mmss(s.seconds)}{s.uses > 0 && ` · ${num(s.uses)} video${s.uses === 1 ? '' : 's'}`}</span></Link>
      <button type="button" className="btn btn-primary btn-small" onClick={() => (onPick ? onPick(s) : nav(soundEditLink(s.id)))}>{pickLabel}</button>
    </div>
  );
}

function SoundList({ sort, q, onPick, pickLabel, reloadKey }) {
  const d = useAsync(() => api(`/sounds?sort=${sort}${q.trim().length >= 2 ? `&q=${encodeURIComponent(q.trim())}` : ''}`), [sort, q, reloadKey]);
  if (d.error) return <Alert>{d.error}</Alert>;
  if (!d.data) return <div className="tc-skel-list"><div /><div /><div /></div>;
  if (!d.data.items.length) return <div className="tc-empty"><span className="snd-big" aria-hidden>♪</span><b>{q ? 'No sound with that name' : sort === 'mine' ? 'You have not shared a sound yet' : 'No sounds yet'}</b><span className="small muted">Share your own song, beat or voice — at most {MAX_SECONDS} seconds — and others can make videos with it.</span></div>;
  return <div className="snd-list">{d.data.items.map((s) => <SoundRow key={s.id} s={s} onPick={onPick} pickLabel={pickLabel} />)}</div>;
}

export default function Sounds() {
  const [p, setP] = useSearchParams(), sort = p.get('sort') || 'trending', [q, setQ] = useState(''), [up, setUp] = useState(false), [key, setKey] = useState(0), { user } = useAuth();
  return (
    <Page title="Sounds" subtitle={`Songs, beats and voices for your videos · up to ${MAX_SECONDS}s`} back="/live">
      <div className="snd-search sticky-search"><Icon name="search" size={18} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sounds" aria-label="Search sounds" /></div>
      <div className="seg">{[['trending', 'Trending'], ['new', 'New'], ['mine', 'Mine']].map(([k, n]) => <button key={k} type="button" className={sort === k ? 'on' : ''} onClick={() => setP({ sort: k }, { replace: true })}>{n}</button>)}</div>
      <button type="button" className="btn btn-primary snd-share" onClick={() => (user ? setUp(true) : askSignIn())}><Icon name="plus" size={16} /> Share a sound</button>
      <SoundList sort={sort} q={q} reloadKey={key} />
      <p className="small muted center">Only share sounds that are yours or that you may share. The owner of a song can report it and it is taken down.</p>
      {up && <SoundUpload onClose={() => setUp(false)} onDone={() => { setUp(false); setKey((k) => k + 1); setP({ sort: 'mine' }, { replace: true }); }} />}
    </Page>
  );
}

/** One sound and every video made with it. */
export function SoundPage() {
  const { id } = useParams(), nav = useNavigate(), { user } = useAuth(), d = useAsync(() => api(`/sounds/${id}`), [id]), now = usePlaying();
  const [clip, setClip] = useState(-1), [share, setShare] = useState(false), [msg, setMsg] = useState(''), [edit, setEdit] = useState(false);
  const x = d.data, s = x?.sound, clips = x ? [...x.posts.map(clipOfPost), ...x.videos.map(clipOfVideo)].filter(Boolean) : [];
  if (!x) return <Page title="Sound" back="/sounds">{d.error ? <Alert>{d.error}</Alert> : <div className="tc-skel-list"><div /><div /></div>}</Page>;
  const report = async () => { if (!user) { askSignIn(); return; } const reason = prompt('What is wrong with this sound? (for example: "This is my song")'); if (!reason) return; try { await api(`/sounds/${s.id}/report`, { method: 'POST', body: { reason } }); setMsg('Thank you. Jamii will look at it.'); } catch (e) { setMsg(e.message); } };
  return (
    <Page title="Sound" back="/sounds">
      <section className="snd-hero">
        <button type="button" className={`snd-cover ${now === s.id ? 'on' : ''}`} onClick={() => previewSound(s)} aria-label={now === s.id ? 'Stop' : 'Play'}>{s.cover ? <img src={s.cover} alt="" /> : <span className="snd-note" aria-hidden>♪</span>}<span className="snd-pi"><Icon name={now === s.id ? 'pause' : 'play'} size={26} /></span></button>
        <div className="grow snd-head"><h2>{s.title}</h2>{s.artist && <span className="small">{s.artist}</span>}
          <Link to={s.by.kind === 'shop' ? `/market/shop/${s.by.id}` : `/onea/u/${s.by.id}`} className="snd-by"><Face p={s.by} size={22} /><span>{s.by.name}</span>{s.by.verified && <VerifiedTick size={12} />}</Link>
          <span className="small muted">{mmss(s.seconds)} · {num(s.uses)} video{s.uses === 1 ? '' : 's'} · {num(s.plays)} plays</span></div>
      </section>
      {s.status !== 'active' && <Alert kind="info">This sound is {s.status === 'review' ? 'hidden while Jamii looks at a report' : 'taken down'}.</Alert>}
      <div className="snd-acts">
        <button type="button" className="btn btn-primary btn-lg grow" disabled={s.status !== 'active'} onClick={() => (user ? nav(soundEditLink(s.id)) : askSignIn())}><Icon name="video" size={18} /> Use this sound</button>
        <button type="button" className="btn btn-ghost" onClick={() => setShare(true)} aria-label="Share"><Icon name="share" size={18} /></button>
        {s.mine ? <button type="button" className="btn btn-ghost" onClick={() => setEdit(true)} aria-label="Change"><Icon name="edit" size={18} /></button> : <button type="button" className="btn btn-ghost" onClick={report} aria-label="Report"><Icon name="flag" size={18} /></button>}
      </div>
      {msg && <p className="small ok-text">{msg}</p>}
      <h3 className="section-title">{clips.length ? `${clips.length} video${clips.length === 1 ? '' : 's'} with this sound` : 'No videos yet — make the first one'}</h3>
      <div className="snd-grid">{clips.map((c, i) => <button key={c.key} type="button" className="snd-cell" onClick={() => setClip(i)}>{c.cover ? <img src={c.cover} alt="" loading="lazy" /> : <video src={c.src} muted preload="metadata" playsInline />}<span><Icon name="play" size={12} /> {num(c.views || 0)}</span></button>)}</div>
      {clip >= 0 && <ClipsPlayer list={clips} start={clip} onClose={() => setClip(-1)} />}
      {share && <ShareSheet title={s.title} text={`♪ ${s.title} by ${s.by.name} — make a video with it on Jamii`} url={`${location.origin}${inApp(`/sounds/${s.id}`)}`} onClose={() => setShare(false)} />}
      {edit && <EditSound s={s} onClose={() => setEdit(false)} onDone={() => { setEdit(false); d.reload(); }} onGone={() => nav('/sounds?sort=mine', { replace: true })} />}
    </Page>
  );
}

function EditSound({ s, onClose, onDone, onGone }) {
  const [title, setTitle] = useState(s.title), [artist, setArtist] = useState(s.artist || ''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => { setBusy(true); setErr(''); try { await api(`/sounds/${s.id}`, { method: 'PUT', body: { title, artist } }); onDone(); } catch (e) { setErr(e.message); } setBusy(false); };
  const drop = async () => { if (!confirm('Take this sound down? Videos already made with it keep playing.')) return; try { await api(`/sounds/${s.id}`, { method: 'DELETE' }); onGone(); } catch (e) { setErr(e.message); } };
  return <Sheet title="Your sound" onClose={onClose}>
    <label className="field"><span>Name</span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} /></label>
    <label className="field"><span>Artist (optional)</span><input value={artist} onChange={(e) => setArtist(e.target.value)} maxLength={80} /></label>
    <Alert>{err}</Alert>
    <button type="button" className="btn btn-primary btn-lg" disabled={busy || title.trim().length < 2} onClick={save}>Save</button>
    <button type="button" className="link bad-text" onClick={drop}>Take it down</button>
  </Sheet>;
}

// ---------------- sharing a sound: choose the best 30 seconds on the phone, then upload ----------------
/** PCM WAV from an AudioBuffer (small enough: 30 s stereo at 32 kHz ≈ 3.8 MB). */
function wavOf(buf) {
  const ch = Math.min(2, buf.numberOfChannels), rate = buf.sampleRate, len = buf.length, out = new DataView(new ArrayBuffer(44 + len * ch * 2));
  const w = (o, t) => { for (let i = 0; i < t.length; i++) out.setUint8(o + i, t.charCodeAt(i)); };
  w(0, 'RIFF'); out.setUint32(4, 36 + len * ch * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, ch, true);
  out.setUint32(24, rate, true); out.setUint32(28, rate * ch * 2, true); out.setUint16(32, ch * 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, len * ch * 2, true);
  const data = Array.from({ length: ch }, (_, c) => buf.getChannelData(c)); let o = 44;
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, data[c][i])); out.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  return new Blob([out], { type: 'audio/wav' });
}
/** The chosen part (at most 30 s), with a short fade in and out, as a WAV file. */
export async function cutSound(decoded, start, seconds) {
  const rate = 32000, len = Math.max(1, Math.round(Math.min(seconds, MAX_SECONDS) * rate)), oc = new OfflineAudioContext(Math.min(2, decoded.numberOfChannels), len, rate);
  const src = oc.createBufferSource(), g = oc.createGain(), end = len / rate; src.buffer = decoded; src.connect(g); g.connect(oc.destination);
  g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(1, 0.25); g.gain.setValueAtTime(1, Math.max(0.3, end - 0.4)); g.gain.linearRampToValueAtTime(0, end);
  src.start(0, start, end);
  return wavOf(await oc.startRendering());
}

export function SoundUpload({ onClose, onDone }) {
  const [f, setF] = useState(null), [dec, setDec] = useState(null), [start, setStart] = useState(0), [title, setTitle] = useState(''), [artist, setArtist] = useState(''), [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(''), [err, setErr] = useState(''), prev = useRef(null);
  const len = dec ? Math.min(MAX_SECONDS, dec.duration) : 0, maxStart = dec ? Math.max(0, dec.duration - len) : 0;
  useEffect(() => () => { prev.current?.stop?.(); }, []);
  const pick = async (file) => {
    if (!file) return; setErr(''); setBusy('Reading the sound…'); setF(file); setTitle((t) => t || file.name.replace(/\.[^.]+$/, '').slice(0, 80));
    try { const ac = new AudioContext(); setDec(await ac.decodeAudioData(await file.arrayBuffer())); ac.close(); setStart(0); }
    catch { setErr('This file has no sound Jamii can read. Try an MP3, M4A, WAV or a video.'); setDec(null); }
    setBusy('');
  };
  const listen = () => {
    if (prev.current) { prev.current.stop(); prev.current = null; return; }
    const ac = new AudioContext(), s = ac.createBufferSource(); s.buffer = dec; s.connect(ac.destination); s.start(0, start, len); s.onended = () => { prev.current = null; ac.close(); }; prev.current = s;
  };
  const send = async () => {
    setErr(''); setBusy('Cutting your 30 seconds…');
    try {
      const wav = await cutSound(dec, start, len); setBusy('Uploading…');
      const up = await uploadMedia(new File([wav], `${title || 'sound'}.wav`, { type: 'audio/wav' }));
      await api('/sounds', { method: 'POST', body: { title: title.trim(), artist: artist.trim() || undefined, url: up.url, durationS: len, rights: true } });
      onDone();
    } catch (e) { setErr(e.message); }
    setBusy('');
  };
  return <Sheet title="Share a sound" onClose={onClose}>
    {!dec && <label className="btn btn-primary btn-lg"><Icon name="headphones" size={18} /> Choose a song or a video<input type="file" accept="audio/*,video/*" hidden onChange={(e) => pick(e.target.files?.[0])} /></label>}
    {dec && <>
      <div className="snd-file"><Icon name="headphones" size={18} /><span className="grow"><b>{f?.name}</b><span className="small muted">{mmss(dec.duration)} long{dec.duration > MAX_SECONDS ? ` · choose the best ${MAX_SECONDS} seconds` : ''}</span></span><label className="link small">Change<input type="file" accept="audio/*,video/*" hidden onChange={(e) => pick(e.target.files?.[0])} /></label></div>
      {maxStart > 0 && <label className="ie-range snd-range"><span>Start at<small>{mmss(start)} – {mmss(start + len)}</small></span><input type="range" min={0} max={Math.floor(maxStart * 10)} value={Math.round(start * 10)} onChange={(e) => { prev.current?.stop(); prev.current = null; setStart(Number(e.target.value) / 10); }} /></label>}
      <button type="button" className="btn btn-ghost" onClick={listen}><Icon name="play" size={16} /> Listen to the {Math.round(len)} seconds</button>
      <label className="field"><span>Name of the sound</span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} placeholder="My new beat" /></label>
      <label className="field"><span>Artist (optional)</span><input value={artist} onChange={(e) => setArtist(e.target.value)} maxLength={80} /></label>
      <label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> This sound is mine, or I have the right to share it. If it is somebody else's song, it can be taken down.</label>
      <button type="button" className="btn btn-primary btn-lg" disabled={!!busy || !ok || title.trim().length < 2} onClick={send}>{busy || 'Share the sound'}</button>
    </>}
    {busy && !dec && <p className="small muted">{busy}</p>}
    <Alert>{err}</Alert>
  </Sheet>;
}

/** The sheet the video editor opens to add a Jamii sound. onPick(sound). */
export function SoundPicker({ onPick, onClose }) {
  const [sort, setSort] = useState('trending'), [q, setQ] = useState(''), [up, setUp] = useState(false), [key, setKey] = useState(0);
  return <Sheet title="Add a Jamii sound" onClose={onClose}>
    <div className="snd-search"><Icon name="search" size={18} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search sounds" aria-label="Search sounds" autoFocus /></div>
    <div className="seg">{[['trending', 'Trending'], ['new', 'New'], ['mine', 'Mine']].map(([k, n]) => <button key={k} type="button" className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{n}</button>)}</div>
    <SoundList sort={sort} q={q} onPick={onPick} pickLabel="Add" reloadKey={key} />
    <button type="button" className="link small" onClick={() => setUp(true)}>Share your own sound</button>
    <p className="small muted">A sound is at most {MAX_SECONDS} seconds. If your video is longer, it plays again from the start.</p>
    {up && <SoundUpload onClose={() => setUp(false)} onDone={() => { setUp(false); setSort('mine'); setKey((k) => k + 1); }} />}
  </Sheet>;
}