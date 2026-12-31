/**
 * AI Studio (/ai/studio/:tool): photo & design editor, video editor (timeline), documents & PDF tools, and My creations.
 * Everything you make is saved on this device (Save = your phone or computer's files/photos; Keep = My creations here).
 * Posting to Onea, a story or Jamii Chat happens only when you tap it.
 */
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { uploadMedia } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Page } from '../../components/ui.jsx';
import { useApp } from '../../appmode.jsx';
import SendToChat from '../jamiichat/Share.jsx';
import { download, dropKept, keep, listKept, openAI, postMedia } from './lib.jsx';

const ImageStudio = lazy(() => import('./ImageStudio.jsx'));
const VideoStudio = lazy(() => import('./VideoStudio.jsx'));
const DocStudio = lazy(() => import('./DocStudio.jsx'));
const SheetStudio = lazy(() => import('./SheetStudio.jsx'));
const SlideStudio = lazy(() => import('./SlideStudio.jsx'));

const TOOLS = [['image', 'image', 'Photo & design'], ['video', 'video', 'Video'], ['document', 'doc', 'Docs & PDF'], ['sheet', 'grid', 'Sheets'], ['slides', 'screen', 'Slides'], ['creations', 'star', 'My creations']];
/** In the separate editor apps (Jamii Photo, Jamii Video, Jamii Docs) only that editor shows; Jamii Editor and Jamii show all. */
const ONLY = { jamiiphoto: ['image', 'creations'], jamiivideo: ['video', 'creations'], jamiidocs: ['document', 'sheet', 'slides', 'creations'], jamiisheets: ['sheet', 'creations'], jamiislides: ['slides', 'creations'] };
export default function Studio() {
  const { tool: asked = 'image' } = useParams(), nav = useNavigate(), app = useApp();
  const tools = TOOLS.filter(([k]) => !ONLY[app.id] || ONLY[app.id].includes(k));
  const tool = tools.some(([k]) => k === asked) ? asked : tools[0][0];
  return (
    <Page title={app.inApp && app.id.startsWith('tap') ? app.name : 'AI Studio'} subtitle={TOOLS.find((t) => t[0] === tool)?.[2] || 'Studio'} back={-1} action={<button type="button" className="icon-btn" onClick={() => openAI()} aria-label="Ask Quick AI"><Icon name="sparkle" size={20} /></button>}>
      <nav className="st-tabs" aria-label="Studio">{tools.length > 2 && tools.map(([k, ic, l]) => <button key={k} type="button" className={tool === k ? 'on' : ''} onClick={() => nav(`/ai/studio/${k}`, { replace: true })}><Icon name={ic} size={17} />{l}</button>)}</nav>
      <Suspense fallback={<div className="tc-skel-list"><div /><div /></div>}>
        {tool === 'image' && <ImageStudio />}
        {tool === 'video' && <VideoStudio />}
        {tool === 'document' && <DocStudio />}
        {tool === 'sheet' && <SheetStudio />}
        {tool === 'slides' && <SlideStudio />}
        {tool === 'creations' && <Creations />}
      </Suspense>
    </Page>
  );
}

/** Save, keep, post or send something you made. */
export function ShareBar({ blob, name, kind, prompt, onEdit, soundId, caption: first = '' }) {
  const [note, setNote] = useState(''), [chat, setChat] = useState(null), [busy, setBusy] = useState(false), [caption, setCaption] = useState(first || (typeof window !== 'undefined' && window.__ttEditCaption) || ''), [save, setSave] = useState(true);
  const run = async (fn, ok) => { setBusy(true); setNote(''); try { await fn(); setNote(ok); } catch (e) { setNote(`⚠ ${e.message}`); } setBusy(false); };
  if (!blob) return null;
  const media = kind === 'image' || kind === 'video';
  return (
    <section className="card st-share">
      <div className="st-share-row">
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => download(blob, name), 'Saved to this device')}><Icon name="upload" size={16} className="down" /> Save</button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(() => keep({ kind, name, blob, prompt }), 'Kept in My creations')}><Icon name="star" size={16} /> Keep</button>
        {media && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(async () => { const up = await uploadMedia(new File([blob], name, { type: blob.type })); setChat(up.url); }, '')}><Icon name="message" size={16} /> Jamii Chat</button>}
        {onEdit && <button type="button" className="btn btn-ghost" onClick={onEdit}><Icon name="edit" size={16} /> Keep editing</button>}
      </div>
      {media && <div className="st-post"><input placeholder="Write a caption (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} />
        <button type="button" className="btn btn-primary btn-small" disabled={busy} onClick={() => run(async () => { await postMedia({ blob, text: caption, soundId, noDownload: kind === 'video' && !save }); window.__ttEditCaption = null; }, 'Posted on Onea')}>Post on Onea</button>
        <button type="button" className="btn btn-ghost btn-small" disabled={busy} onClick={() => run(() => postMedia({ blob, where: 'story' }), 'Added to your story')}>Add to story</button>
        <button type="button" className="btn btn-ghost btn-small" onClick={() => openAI(`Write a short, catchy caption for my ${kind}${prompt ? ` (${prompt})` : ''}. Give 3 options with hashtags.`)}>Caption with AI</button></div>}
      {media && kind === 'video' && <label className="check small"><input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Let people save this video to their phone (with your name on it)</label>}
      {chat && <SendToChat text={caption} url={chat} onDone={() => setNote('Sent')} />}
      {note && <span className={`small ${note.startsWith('⚠') ? 'bad-text' : 'ok-text'}`}>{note}</span>}
    </section>
  );
}

function Creations() {
  const [items, setItems] = useState(null), [urls, setUrls] = useState({});
  const load = () => listKept().then((l) => { setItems(l); setUrls(Object.fromEntries(l.map((x) => [x.id, URL.createObjectURL(x.blob)]))); }).catch(() => setItems([]));
  useEffect(() => { load(); }, []);
  useEffect(() => () => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)), [urls]);
  if (!items) return <div className="tc-skel-list"><div /></div>;
  if (!items.length) return <div className="tc-empty"><Icon name="star" size={40} /><b>Nothing kept yet</b><span className="small muted">Pictures, videos and documents you keep stay here on this device. They are not uploaded until you post or send them.</span><Link className="btn btn-primary" to="/ai/studio/image">Make something</Link></div>;
  return <>
    <p className="small muted">Kept on this device only ({(items.reduce((a, x) => a + x.size, 0) / 1048576).toFixed(1)} MB). Clearing the browser’s data removes them, so Save anything important.</p>
    <div className="st-grid">{items.map((x) => <div key={x.id} className="st-item">
      {x.kind === 'image' ? <img src={urls[x.id]} alt="" /> : x.kind === 'video' ? <video src={urls[x.id]} controls playsInline /> : <div className="st-doc"><Icon name="doc" size={30} /></div>}
      <b>{x.name}</b><small>{new Date(x.at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })}</small>
      <div className="row gap"><button type="button" className="btn btn-small btn-ghost" onClick={() => download(x.blob, x.name.includes('.') ? x.name : `${x.name}.${x.kind === 'image' ? 'jpg' : x.kind === 'video' ? (x.type.includes('mp4') ? 'mp4' : 'webm') : 'txt'}`)}>Save</button>
        {x.kind === 'image' && <Link className="btn btn-small btn-ghost" to={`/ai/studio/image?kept=${x.id}`}>Edit</Link>}
        <button type="button" className="btn btn-small btn-ghost bad-text" onClick={async () => { await dropKept(x.id); load(); }}>Delete</button></div>
    </div>)}</div>
  </>;
}