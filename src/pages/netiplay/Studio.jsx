/**
 * Netiplay Studio — for rights holders (studios, distributors, creators, businesses):
 * add a film or show, upload the video (big files go straight to storage, with progress), add episodes, a poster
 * and a trailer, then send it for checking. Admins: check rights, put live, feature, take down, read reports,
 * and add public-domain classics from the Internet Archive.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, uploadMedia } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Alert, Page } from '../../components/ui.jsx';
import { useDark } from './Home.jsx';
import { mb, say } from './lib.jsx';

/** Send a big video straight to storage. Returns the storage id. */
async function sendVideo(file, onPct) {
  if (!String(file.type).startsWith('video/')) throw new Error('Choose a video file (MP4 works on every phone)');
  const { url } = await api('/netiplay/upload-url', { method: 'POST' });
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', url); x.setRequestHeader('Content-Type', file.type);
    x.upload.onprogress = (e) => e.lengthComputable && onPct(e.loaded / e.total);
    x.onload = () => { try { const j = JSON.parse(x.responseText); if (x.status < 300 && j.storageId) ok(j.storageId); else no(new Error('The upload failed. Try again.')); } catch { no(new Error('The upload failed. Try again.')); } };
    x.onerror = () => no(new Error('The upload stopped. Check your internet and try again.'));
    x.send(file);
  });
}

function VideoPick({ label = 'Upload the video', onDone }) {
  const [pct, setPct] = useState(null), [err, setErr] = useState('');
  return (
    <label className="np-upload">
      <input type="file" accept="video/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
        setErr(''); setPct(0);
        try { const storageId = await sendVideo(f, setPct); await onDone({ storageId }); say('Video uploaded'); } catch (x) { setErr(x.message); } finally { setPct(null); }
      }} />
      <Icon name="upload" size={18} />{pct == null ? label : `Uploading ${Math.round(pct * 100)}%…`}
      {pct != null && <span className="np-bar big"><i style={{ width: `${pct * 100}%` }} /></span>}
      {err && <small className="np-err">{err}</small>}
    </label>
  );
}

const BLANK = { kind: 'movie', title: '', year: '', synopsis: '', genres: [], age: 'PG', minutes: '', lang: 'English', country: 'Kenya', poster: '', backdrop: '', trailer: '', source: 'own', rightsHolder: '', rightsNote: '', rightsUntil: '', downloadable: false, confirm: false };

function TitleForm({ d, start, onSaved, onCancel }) {
  const [f, setF] = useState(start ? { ...BLANK, ...start, year: start.year ?? '', minutes: start.minutes ?? '', rightsUntil: '' } : BLANK), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e });
  const pic = (k) => async (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; try { const u = await uploadMedia(file); setF((x) => ({ ...x, [k]: u.url })); } catch (x) { setErr(x.message); } };
  const save = async () => {
    setBusy(true); setErr('');
    const body = {
      kind: f.kind, title: f.title, synopsis: f.synopsis, genres: f.genres, age: f.age, lang: f.lang || undefined, country: f.country || undefined, source: f.source, rightsHolder: f.rightsHolder, rightsNote: f.rightsNote, downloadable: !!f.downloadable,
      ...(f.year ? { year: Number(f.year) } : {}), ...(f.minutes ? { minutes: Number(f.minutes) } : {}), ...(f.poster ? { poster: f.poster } : {}), ...(f.backdrop ? { backdrop: f.backdrop } : {}), ...(f.trailer ? { trailer: f.trailer } : {}),
      ...(f.rightsUntil ? { rightsUntil: new Date(`${f.rightsUntil}T23:59:59`).getTime() } : {})
    };
    try {
      if (start) await api(`/netiplay/titles/${start.id}`, { method: 'POST', body });
      else await api('/netiplay/titles', { method: 'POST', body: { ...body, confirm: !!f.confirm } });
      onSaved();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="np-form">
      <div className="np-filters">{[['movie', 'Film'], ['show', 'Show / series']].map(([k, l]) => <button key={k} type="button" className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })} disabled={!!start}>{l}</button>)}</div>
      <label>Title<input value={f.title} onChange={set('title')} maxLength={140} /></label>
      <div className="np-two"><label>Year<input inputMode="numeric" value={f.year} onChange={set('year')} /></label><label>Minutes<input inputMode="numeric" value={f.minutes} onChange={set('minutes')} /></label><label>Age<select value={f.age} onChange={set('age')}>{(d.ages || []).map((a) => <option key={a}>{a}</option>)}</select></label></div>
      <label>What it is about<textarea rows={4} value={f.synopsis} onChange={set('synopsis')} maxLength={3000} /></label>
      <div className="np-genres">{(d.genres || []).map((g) => <button key={g} type="button" className={f.genres.includes(g) ? 'on' : ''} onClick={() => setF({ ...f, genres: f.genres.includes(g) ? f.genres.filter((x) => x !== g) : [...f.genres, g].slice(0, 5) })}>{g}</button>)}</div>
      <div className="np-two"><label>Language<input value={f.lang} onChange={set('lang')} /></label><label>Country<input value={f.country} onChange={set('country')} /></label></div>
      <div className="np-pics">
        <label className="np-pic">{f.poster ? <img src={f.poster} alt="" /> : <span><Icon name="image" />Poster (tall)</span>}<input type="file" accept="image/*" hidden onChange={pic('poster')} /></label>
        <label className="np-pic wide">{f.backdrop ? <img src={f.backdrop} alt="" /> : <span><Icon name="image" />Wide picture</span>}<input type="file" accept="image/*" hidden onChange={pic('backdrop')} /></label>
      </div>
      <label>Trailer (YouTube link, optional)<input value={f.trailer} onChange={set('trailer')} placeholder="https://youtu.be/…" /></label>
      <fieldset className="np-rightsbox">
        <legend>Rights</legend>
        <select value={f.source} onChange={set('source')}><option value="own">We made it and own the rights</option><option value="licensed">We have a licence to show it in Kenya</option><option value="public_domain">It is public domain</option></select>
        <label>Rights holder (company or person)<input value={f.rightsHolder} onChange={set('rightsHolder')} /></label>
        <label>{f.source === 'public_domain' ? 'Why it is public domain' : f.source === 'licensed' ? 'Licence: who granted it, reference, territory' : 'Proof you own it (company, registration, KFCB classification…)'}<textarea rows={3} value={f.rightsNote} onChange={set('rightsNote')} /></label>
        {f.source === 'licensed' && <label>Licence ends (optional)<input type="date" value={f.rightsUntil} onChange={set('rightsUntil')} /></label>}
        <label className="np-check"><input type="checkbox" checked={!!f.downloadable} onChange={set('downloadable')} />People may download it to watch offline</label>
        {!start && <label className="np-check"><input type="checkbox" checked={!!f.confirm} onChange={set('confirm')} />I confirm I hold the rights to show this on Jamii (or that it is public domain). Jamii checks before it goes live and takes down titles that break anyone’s rights.</label>}
      </fieldset>
      <Alert>{err}</Alert>
      <div className="np-acts"><button type="button" className="np-btn play" disabled={busy || !f.title || (!start && !f.confirm)} onClick={save}>{start ? 'Save' : 'Create'}</button><button type="button" className="np-btn" onClick={onCancel}>Cancel</button></div>
    </div>
  );
}

function Episodes({ t, onChanged }) {
  const [page, setPage] = useState(null), [f, setF] = useState({ season: 1, episode: 1, name: '', minutes: '' });
  const load = () => api(`/netiplay/t/${t.id}`).then((x) => { setPage(x); const last = x.episodes.at(-1); if (last) setF((y) => ({ ...y, season: last.season, episode: last.episode + 1, name: '' })); }).catch(() => { });
  useEffect(() => { load(); }, [t.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="np-form">
      {(page?.episodes || []).map((e) => <div key={e.id} className="np-ep-row"><b>S{e.season} E{e.episode}</b><span className="grow">{e.name}</span><button type="button" className="np-mini danger" onClick={async () => { if (!confirm('Delete this episode?')) return; await api(`/netiplay/episodes/${e.id}/delete`, { method: 'POST' }); load(); onChanged(); }}>Delete</button></div>)}
      <div className="np-two"><label>Season<input inputMode="numeric" value={f.season} onChange={(e) => setF({ ...f, season: e.target.value })} /></label><label>Episode<input inputMode="numeric" value={f.episode} onChange={(e) => setF({ ...f, episode: e.target.value })} /></label><label>Minutes<input inputMode="numeric" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></label></div>
      <label>Episode name<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
      {f.name.trim() ? <VideoPick label="Upload this episode" onDone={async (video) => { await api(`/netiplay/titles/${t.id}/episodes`, { method: 'POST', body: { season: Number(f.season), episode: Number(f.episode), name: f.name.trim(), ...(f.minutes ? { minutes: Number(f.minutes) } : {}), video } }); load(); onChanged(); }} /> : <small className="muted">Name the episode, then upload its video.</small>}
    </div>
  );
}

function Mine({ t, d, reload }) {
  const [open, setOpen] = useState(''), [err, setErr] = useState('');
  const act = async (f) => { setErr(''); try { await f(); reload(); } catch (e) { setErr(e.message); } };
  return (
    <div className="np-st-item">
      <div className="np-st-row">
        {t.poster ? <img src={t.poster} alt="" /> : <span className="np-noimg sm"><Icon name="film" /></span>}
        <span className="grow"><b>{t.title}</b><small>{t.kind === 'show' ? 'Show' : 'Film'} · {({ draft: 'Draft', review: 'Being checked', live: 'Live', removed: 'Taken down' })[t.status]}{t.status === 'live' ? ` · ${t.views} views` : ''}{t.reason ? ` · ${t.reason}` : ''}</small></span>
        <Link to={`/netiplay/t/${t.id}`} className="np-mini">View</Link>
      </div>
      <div className="np-st-acts">
        <button type="button" className="np-mini" onClick={() => setOpen(open === 'edit' ? '' : 'edit')}>Edit</button>
        {t.kind === 'movie' ? <VideoPick label={t.hasVideo ? 'Replace video' : 'Upload the film'} onDone={(video) => act(() => api(`/netiplay/titles/${t.id}/video`, { method: 'POST', body: video }))} />
          : <button type="button" className="np-mini" onClick={() => setOpen(open === 'eps' ? '' : 'eps')}>Episodes</button>}
        {(t.status === 'draft' || t.status === 'removed') && <button type="button" className="np-mini on" onClick={() => act(() => api(`/netiplay/titles/${t.id}/submit`, { method: 'POST' }))}>{d.admin ? 'Put live' : 'Send for checking'}</button>}
        <button type="button" className="np-mini danger" onClick={() => confirm(`Delete “${t.title}” and its videos? This cannot be undone.`) && act(() => api(`/netiplay/titles/${t.id}/delete`, { method: 'POST' }))}>Delete</button>
      </div>
      <Alert>{err}</Alert>
      {open === 'edit' && <TitleForm d={d} start={t} onSaved={() => { setOpen(''); reload(); }} onCancel={() => setOpen('')} />}
      {open === 'eps' && <Episodes t={t} onChanged={reload} />}
    </div>
  );
}

function Import({ reload }) {
  const [item, setItem] = useState(''), [why, setWhy] = useState(''), [need, setNeed] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const go = async () => {
    setBusy(true); setMsg('');
    try { await api('/netiplay/admin/import', { method: 'POST', body: { item, ...(why.trim() ? { confirmWhy: why.trim() } : {}) } }); setItem(''); setWhy(''); setNeed(false); setMsg('Added and live.'); reload(); }
    catch (e) { setMsg(e.message); if (e.code === 'RIGHTS_UNCLEAR' && /write why/.test(e.message)) setNeed(true); }
    finally { setBusy(false); }
  };
  return (
    <div className="np-form">
      <p className="small muted">Paste an archive.org film link (for example from the “Feature Films” collection). Only public-domain and open-licence films (CC0, CC BY, CC BY-SA) are taken.</p>
      <input value={item} onChange={(e) => setItem(e.target.value)} placeholder="https://archive.org/details/…" />
      {need && <textarea rows={2} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Why you are sure it is public domain (e.g. US film from 1925, copyright not renewed)" />}
      <button type="button" className="np-btn play" disabled={busy || item.trim().length < 3} onClick={go}>{busy ? 'Checking…' : 'Import'}</button>
      {msg && <small>{msg}</small>}
    </div>
  );
}

export default function NetiplayStudio() {
  useDark();
  const [d, setD] = useState(null), [err, setErr] = useState(''), [adding, setAdding] = useState(false), [tab, setTab] = useState('mine');
  const load = () => api('/netiplay/studio').then(setD).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  const decide = async (id, decision) => { const reason = decision === 'approve' || decision.endsWith('feature') ? '' : prompt('Reason (shown to the owner)') || ''; await api(`/netiplay/admin/titles/${id}`, { method: 'POST', body: { decision, ...(reason ? { reason } : {}) } }).catch((e) => alert(e.message)); load(); };
  return (
    <Page title="Netiplay Studio" subtitle="Put your films and shows on Jamii" back="/netiplay">
      <div className="np">
        {err && <p className="np-empty">{err}</p>}
        {d && <>
          {d.admin && <div className="np-filters">{[['mine', 'My titles'], ['review', `To check (${d.review.length})`], ['reports', `Reports (${d.reports.length})`], ['import', 'Public domain']].map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>}
          {tab === 'mine' && <>
            {!adding ? <button type="button" className="np-btn play" onClick={() => setAdding(true)}><Icon name="plus" size={18} />Add a film or show</button>
              : <TitleForm d={d} onSaved={() => { setAdding(false); load(); }} onCancel={() => setAdding(false)} />}
            {d.mine.map((t) => <Mine key={t.id} t={t} d={d} reload={load} />)}
            {!d.mine.length && !adding && <p className="np-note">Studios, distributors, filmmakers, churches, schools and businesses can show their own films and shows here. Videos up to several GB upload straight from your phone or computer. Uploads use your data: Wi-Fi is best. ({mb(1.5e9)} ≈ a 90-minute film in HD)</p>}
          </>}
          {tab === 'review' && d.review.map((t) => (
            <div key={t.id} className="np-st-item">
              <div className="np-st-row">{t.poster ? <img src={t.poster} alt="" /> : <span className="np-noimg sm"><Icon name="film" /></span>}<span className="grow"><b>{t.title}</b><small>{t.rightsHolder}</small><small className="np-ep-syn">{t.rightsNote}</small></span><Link to={`/netiplay/t/${t.id}`} className="np-mini">Watch</Link></div>
              <div className="np-st-acts"><button type="button" className="np-mini on" onClick={() => decide(t.id, 'approve')}>Rights OK — put live</button><button type="button" className="np-mini" onClick={() => decide(t.id, 'reject')}>Needs changes</button><button type="button" className="np-mini" onClick={() => decide(t.id, 'feature')}>Feature</button></div>
            </div>
          ))}
          {tab === 'review' && !d.review.length && <p className="np-empty">Nothing waiting.</p>}
          {tab === 'reports' && d.reports.map((r) => (
            <div key={r.id} className="np-st-item">
              <b>{r.title}</b><p className="small">{r.reason}</p>{r.contact && <small>Contact: {r.contact}</small>}
              <div className="np-st-acts"><Link to={`/netiplay/t/${r.titleId}`} className="np-mini">Look</Link><button type="button" className="np-mini danger" onClick={() => decide(r.titleId, 'remove')}>Take down</button><button type="button" className="np-mini" onClick={async () => { await api(`/netiplay/admin/reports/${r.id}/done`, { method: 'POST' }); load(); }}>Done</button></div>
            </div>
          ))}
          {tab === 'reports' && !d.reports.length && <p className="np-empty">No open reports.</p>}
          {tab === 'import' && <Import reload={load} />}
        </>}
      </div>
    </Page>
  );
}