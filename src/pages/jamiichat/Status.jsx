/** Ji Chat → Status: me, contacts, people and businesses I follow, then what CBI thinks I may like. One advert after every five. */
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { AdCard } from '../../components/AdSlot.jsx';
import { Sheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, useAsync } from '../../components/ui.jsx';
import { NewStory, StoryView } from '../SocialHome.jsx';
import { Img } from '../Market.jsx';
import { Avatar, nice, when } from './lib.jsx';
import './calls.css';

export const EVERY = 5;
export const TO = [['fans', 'Contacts and followers', 'Contacts who saved you too, and people who follow you'], ['all', 'Everybody on Jamii', 'CBI may show it to people who would like it'], ['contacts', 'My contacts only', 'Only when you both saved each other'], ['except', 'All except…', 'Contacts and followers, without the people you choose'], ['only', 'Only these people…', 'Nobody else sees it']];
const isNew = (g) => g.items.some((i) => !i.seen);
/** Sections with the adverts in their places, and the same order as one list for the viewer. */
export function plan(d) {
  const ads = [...(d.ads || [])], flat = []; let n = 0;
  const parts = [['contacts', 'Contacts'], ['people', 'People you follow'], ['businesses', 'Businesses and stations'], ['more', 'You may like']].map(([k, title]) => ({ k, title, rows: d[k].flatMap((g) => { const out = [{ g, at: flat.length }]; flat.push(g); if (++n % EVERY === 0 && ads.length) { const ad = ads.shift(); out.push({ ad }); flat.push({ key: `ad:${ad.run}`, ad, mine: false, who: { id: ad.id, name: ad.business, photo: null, to: ad.to }, items: [{ id: `ad:${ad.run}`, kind: ad.image ? 'photo' : 'words', url: ad.image, words: ad.title, colour: 'blue', seen: true }] }); } return out; }) })).filter((p) => p.rows.length);
  return { parts, flat };
}

function WhoSees({ d, onClose, onDone }) {
  const [to, setTo] = useState(d.to), [on, setOn] = useState(d.list), [q, setQ] = useState(''), [list, setList] = useState([]), [err, setErr] = useState(''), [busy, setBusy] = useState(false), pick = ['only', 'except'].includes(to);
  useEffect(() => { if (!pick) return undefined; const t = setTimeout(() => api(`/chat/people?q=${encodeURIComponent(q)}`).then((r) => setList(r.items)).catch(() => { }), 250); return () => clearTimeout(t); }, [q, pick]);
  const save = async () => { setBusy(true); setErr(''); try { await api('/social/status/who', { method: 'PUT', body: { to, people: pick ? on.map((p) => p.id) : [] } }); onDone(); onClose(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return <Sheet title="Who sees my status?" onClose={onClose}><div className="stack">{TO.map(([k, l, s]) => <label key={k} className="su-to"><input type="radio" name="to" checked={to === k} onChange={() => { if (['only', 'except'].includes(k) && k !== to) setOn(k === d.to ? d.list : []); setTo(k); }} /><span><b>{l}</b><small>{s}</small></span></label>)}
    {pick && <><input className="tc-search" placeholder="Find a person" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a person" /><div className="su-pick">{[...on, ...list.filter((p) => !on.some((x) => x.id === p.id))].map((p) => <label key={p.id} className="su-to"><input type="checkbox" checked={on.some((x) => x.id === p.id)} onChange={(e) => setOn(e.target.checked ? [...on, p] : on.filter((x) => x.id !== p.id))} /><Avatar p={p} size={36} /><span>{nice(p.name)}</span></label>)}</div></>}
    <small className="muted">This works at once, also for a status you already shared. People you blocked never see it. A status of your business is for everybody.</small><Alert>{err}</Alert><Btn className="btn-lg" loading={busy} onClick={save}>Save</Btn></div></Sheet>;
}

export default function Status({ q = '' }) {
  const { user } = useAuth(), d = useAsync(() => api('/social/status'), []), [add, setAdd] = useState(false), [who, setWho] = useState(false), [view, setView] = useState(null), x = d.data, w = q.trim().toLowerCase();
  const p = useMemo(() => (x ? plan(w ? { ...x, ads: [], ...Object.fromEntries(['contacts', 'people', 'businesses', 'more'].map((k) => [k, x[k].filter((g) => g.who.name.toLowerCase().includes(w))])) } : x) : null), [x, w]);
  if (!x) return d.error ? <Alert>{d.error}</Alert> : <div className="tc-skel-list">{[1, 2, 3, 4].map((i) => <div key={i} />)}</div>;
  const mine = x.mine.find((g) => g.mine), me = { id: user.id, name: user.name, photo: mine?.who.photo }, looked = mine?.items.reduce((n, i) => n + (i.views || 0), 0), last = (g) => g.items[g.items.length - 1], to = TO.find(([k]) => k === x.to);
  const line = (g) => { const i = last(g); return `${when(i.at)} · ${i.words || (i.kind === 'video' ? 'Video' : 'Photo')}`; };
  return <div className="su">
    <section><div className="su-me"><button type="button" className="su-row" onClick={() => (mine ? setView({ list: x.mine, at: x.mine.indexOf(mine) }) : setAdd(true))}><span className={`su-ring ${mine ? 'new' : ''}`}><Avatar p={me} size={54} />{!mine && <i><Icon name="plus" size={14} /></i>}</span><span className="grow"><b>My status</b><small>{mine ? `${mine.items.length} today · ${looked} looked` : 'Share a photo, a video or words for 24 hours'}</small></span></button>{mine && <Btn onClick={() => setAdd(true)}><Icon name="plus" size={17} /> Add</Btn>}</div>
      {x.mine.filter((g) => !g.mine).map((g) => <button key={g.key} type="button" className="su-row" onClick={() => setView({ list: x.mine, at: x.mine.indexOf(g) })}><span className="su-ring new"><Avatar p={g.who} size={54} /></span><span className="grow"><b>{g.who.name}</b><small>{line(g)}</small></span></button>)}
      <button type="button" className="su-who" onClick={() => setWho(true)}><Icon name="eye" size={18} /> Who sees it: {to[1].replace('…', '')}<Icon name="chevron" size={16} /></button></section>
    {p.parts.map((s) => <section key={s.k}><h3>{s.title}</h3>
      {s.k === 'more' ? <div className="su-cards">{s.rows.filter((r) => r.g).map(({ g, at }) => { const i = g.items.find((y) => !y.seen) || g.items[0]; return <button key={g.key} type="button" className={`st-c ${isNew(g) ? 'fresh' : ''} ${i.url ? '' : `c-${i.colour || 'orange'}`}`} onClick={() => setView({ list: p.flat, at })} aria-label={`Status of ${g.who.name}`}>{i.url && i.kind === 'photo' && <Img src={i.url} alt="" seed={i.id} />}{i.kind === 'video' && <video src={i.url} muted playsInline preload="metadata" />}{!i.url && <em>{i.words}</em>}<span className="st-f"><Avatar p={g.who} size={40} /></span><b>{nice(g.who.name)}</b></button>; })}</div>
        : s.rows.map(({ g, ad, at }) => (ad ? <div key={ad.run} className="sv-list ad-slot"><AdCard a={ad} /></div> : <button key={g.key} type="button" className="su-row" onClick={() => setView({ list: p.flat, at })}><span className={`su-ring ${isNew(g) ? 'new' : ''}`}><Avatar p={g.who} size={54} /></span><span className="grow"><b>{nice(g.who.name)}</b><small>{line(g)}</small></span></button>))}
      {s.k === 'more' && s.rows.some((r) => r.ad) && <div className="sv-list ad-slot">{s.rows.filter((r) => r.ad).map((r) => <AdCard key={r.ad.run} a={r.ad} />)}</div>}</section>)}
    {!p.parts.length && <div className="tc-empty"><Icon name="status" size={40} /><b>{w ? 'Nobody with that name' : 'No status yet'}</b><span className="small muted">{w ? 'Try another name.' : 'You see people when you both saved each other, and everybody you follow.'}</span></div>}
    {view && <StoryView list={view.list} start={view.at} onClose={() => { setView(null); d.reload(); }} onChanged={d.reload} />}
    {add && <NewStory voices={x.voices} who={x.to === 'all' ? 'Everybody on Jamii may see it' : `${to[1].replace('…', '')} see it`} onClose={() => setAdd(false)} onDone={d.reload} />}
    {who && <WhoSees d={x} onClose={() => setWho(false)} onDone={d.reload} />}
  </div>;
}
