/**
 * Global search with Quick AI: one request gathers Jamii's own results first, then the web, pictures, videos and news,
 * and Quick AI writes a short answer at the top that cites its sources. Shown on /search in the All, Images, Videos
 * and News tabs (Jamii and Web tabs stay as they were).
 */
import { useEffect, useRef, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Markdown, openAI } from './lib.jsx';

const cache = new Map();
/** One AI search per query (waits until typing stops; the answer counts towards today's searches). */
export function useAiSearch(q, wanted) {
  const { user } = useAuth(), on = wanted && !!user; // a guest is never stopped by a sign-in box while searching
  const [d, setD] = useState(null), [busy, setBusy] = useState(false), run = useRef(0);
  useEffect(() => {
    const t = q.trim(); if (!on || t.length < 3) { setD(null); return undefined; }
    if (cache.has(t)) { setD(cache.get(t)); return undefined; }
    const mine = ++run.current; setBusy(true); setD(null);
    const h = setTimeout(async () => {
      try { const r = await api('/ai/search', { method: 'POST', body: { q: t } }); cache.set(t, r); if (mine === run.current) setD(r); }
      catch (e) { if (mine === run.current) setD({ error: e.message, images: [], videos: [], news: [] }); }
      finally { if (mine === run.current) setBusy(false); }
    }, 1100);
    return () => clearTimeout(h);
  }, [q, on]);
  return { d, busy };
}

export function AiOverview({ q, d, busy }) {
  const [open, setOpen] = useState(false);
  if (!busy && !d?.ai && !d?.error) return null;
  return (
    <section className="ai-ov" aria-label="Quick AI overview">
      <div className="ai-ov-head"><span className="qa-logo sm"><Icon name="sparkle" size={14} /></span><b>Quick AI overview</b><small>Jamii first, then the web</small></div>
      {busy && !d && <div className="ai-ov-wait"><i /><i /><i /></div>}
      {d?.error && <p className="small muted">{d.error}</p>}
      {d?.ai && <>
        <div className={`ai-ov-text ${open ? 'open' : ''}`} onClick={(e) => { const n = e.target?.dataset?.n; if (n) { const s = d.ai.sources.find((x) => String(x.n) === n); if (s) window.open(s.url, '_blank', 'noopener'); } }}><Markdown text={d.ai.text} /></div>
        {d.ai.text.length > 420 && <button type="button" className="link small" onClick={() => setOpen(!open)}>{open ? 'Show less' : 'Show more'}</button>}
        {d.ai.sources?.length > 0 && <div className="ai-ov-src">{d.ai.sources.slice(0, 6).map((s) => <a key={s.n} href={s.url} target="_blank" rel="noopener noreferrer"><b>{s.n}</b><span>{s.site || s.title}</span></a>)}</div>}
        <div className="row gap"><button type="button" className="btn btn-ghost btn-small" onClick={() => openAI(`About my search “${q}”: `)}><Icon name="sparkle" size={14} /> Ask a follow-up</button><span className="small muted grow">AI can be wrong. Check the sources.</span></div>
      </>}
    </section>
  );
}

export function ImageResults({ items, compact }) {
  const [big, setBig] = useState(null);
  if (!items?.length) return compact ? null : <p className="small muted">No pictures found. Picture results need the web search key (Brave).</p>;
  return <>
    <div className={`ai-imgs ${compact ? 'strip' : ''}`}>{(compact ? items.slice(0, 10) : items).map((x, i) => <button key={x.url + i} type="button" onClick={() => setBig(x)}><img src={x.thumb || x.image} alt={x.title} loading="lazy" referrerPolicy="no-referrer" /><small>{x.site}</small></button>)}</div>
    {big && <div className="tc-viewer" role="dialog" aria-label={big.title} onClick={() => setBig(null)}><header><button type="button" className="tc-icon" aria-label="Close"><Icon name="close" /></button><span className="grow"><b>{big.title}</b><small>{big.site}</small></span><a className="btn btn-small" href={big.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>Visit page</a></header><div className="tc-viewer-body"><img src={big.image || big.thumb} alt={big.title} referrerPolicy="no-referrer" /></div></div>}
  </>;
}
export function VideoResults({ items, compact }) {
  if (!items?.length) return compact ? null : <p className="small muted">No videos found.</p>;
  return <div className={`ai-vids ${compact ? 'strip' : ''}`}>{(compact ? items.slice(0, 4) : items).map((x, i) => <a key={x.url + i} href={x.url} target="_blank" rel="noopener noreferrer" className="ai-vid"><span className="ai-vid-th">{x.thumb && <img src={x.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}<Icon name="play" size={26} />{x.duration && <small>{x.duration}</small>}</span><span><b>{x.title}</b><small>{[x.creator, x.site, x.age].filter(Boolean).join(' · ')}</small></span></a>)}</div>;
}
export function NewsResults({ items }) {
  if (!items?.length) return <p className="small muted">No news found.</p>;
  return <div className="ai-news">{items.map((x, i) => <a key={x.url + i} href={x.url} target="_blank" rel="noopener noreferrer"><span className="grow"><small>{x.site}{x.age ? ` · ${x.age}` : ''}</small><b>{x.title}</b><span>{x.description}</span></span>{x.thumb && <img src={x.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />}</a>)}</div>;
}