// 79. NEW FILE: src/pages/plus/Social.jsx
/**
 * Batch 10 — Onea collections (/onea/collections, /onea/collections/:id, and "Add to a collection" on a post), and job tools
 * (/jobs/my: saved jobs, my applications, job alerts).
 */
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { Chip, State, Tabs, confirmDo, useSave, when, words } from './kit.jsx';

/** Under a post: put it in one of my collections, with tags and a note. */
export function CollectButton({ target }) {
  const { user } = useAuth(), [open, setOpen] = useState(false);
  if (!user) return null;
  return <>
    <button type="button" className="btn btn-ghost btn-small" onClick={() => setOpen(true)}>Add to a collection</button>
    {open && <CollectSheet target={target} onClose={() => setOpen(false)} />}
  </>;
}
function CollectSheet({ target, onClose }) {
  const d = useAsync(() => api(`/onea/collections?target=${encodeURIComponent(target)}`), [target]), [name, setName] = useState(''), [tags, setTags] = useState(''), s = useSave();
  const add = (id) => s.run(id, async () => { await api(`/onea/collections/${id}/items`, { method: 'POST', body: { target, tags: tags.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10) } }); d.reload(); }, 'Saved to the collection');
  const make = (e) => { e.preventDefault(); s.run('make', async () => { const r = await api('/onea/collections', { method: 'POST', body: { name } }); setName(''); await add(r.id); }); };
  return <Sheet title="Add to a collection" onClose={onClose}>
    <div className="stack">
      <Field label="Tags (optional)" hint="Separate with commas, e.g. recipes, weekend"><input value={tags} onChange={(e) => setTags(e.target.value)} maxLength={200} /></Field>
      {d.data?.items.map((c) => <div key={c.id} className="row" style={{ alignItems: 'center' }}><span className="grow">{c.name} <span className="small muted">· {c.count}</span></span>{c.has ? <span className="small">✓ In it</span> : <Btn className="btn-small" loading={s.busy === c.id} onClick={() => add(c.id)}>Add</Btn>}</div>)}
      <form className="row" onSubmit={make}><input className="input grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="New collection name" aria-label="New collection name" /><Btn type="submit" loading={s.busy === 'make'} disabled={!name.trim()}>Make and add</Btn></form>
      {s.ok && <span className="small" role="status">✓ {s.ok}</span>}<Alert>{s.err || d.error}</Alert>
      <Link to="/onea/collections" className="small" onClick={onClose}>See all my collections</Link>
    </div>
  </Sheet>;
}

export function Collections() {
  const d = useAsync(() => api('/onea/collections'), []), [name, setName] = useState(''), s = useSave(), nav = useNavigate();
  const make = (e) => { e.preventDefault(); s.run('make', async () => { const r = await api('/onea/collections', { method: 'POST', body: { name } }); nav(`/onea/collections/${r.id}`); }); };
  return (
    <Page title="My collections" subtitle="Onea · only you can see these" back="/onea/saved">
      <form className="card row wrap" onSubmit={make}><input className="input grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="New collection, e.g. Recipes" aria-label="Collection name" /><Btn type="submit" loading={s.busy === 'make'} disabled={!name.trim()}>Make</Btn></form>
      <Alert>{s.err}</Alert>
      <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="Put posts and videos in folders with tags. Open a post and tap “Add to a collection”." onRetry={d.reload}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10 }}>{d.data?.items.map((c) => <Link key={c.id} to={`/onea/collections/${c.id}`} className="card" style={{ color: 'inherit' }}><b>{c.name}</b><span className="small muted" style={{ display: 'block' }}>{c.count} saved</span></Link>)}</div>
      </State>
    </Page>
  );
}

export function CollectionPage() {
  const { id } = useParams(), [params, setParams] = useSearchParams(), tag = params.get('tag') || '';
  const d = useAsync(() => api(`/onea/collections/${id}${tag ? `?tag=${encodeURIComponent(tag)}` : ''}`), [id, tag]), s = useSave(), nav = useNavigate();
  const drop = (x) => s.run(x.id, async () => { await api(`/onea/collections/${id}/items/${x.id}`, { method: 'DELETE' }); d.reload(); });
  const rename = () => { const n = window.prompt('New name', d.data.collection.name); if (n?.trim()) s.run('ren', async () => { await api(`/onea/collections/${id}`, { method: 'PATCH', body: { name: n.trim() } }); d.reload(); }); };
  const remove = () => confirmDo(`Delete “${d.data.collection.name}”? The posts themselves stay on Onea.`) && s.run('del', async () => { await api(`/onea/collections/${id}`, { method: 'DELETE' }); nav('/onea/collections', { replace: true }); });
  return (
    <Page title={d.data?.collection.name || 'Collection'} subtitle="Only you can see this" back="/onea/collections">
      <State loading={d.loading && !d.data} error={d.error} onRetry={d.reload}>{d.data && <>
        <div className="row wrap"><button type="button" className="btn btn-ghost btn-small" onClick={rename}>Rename</button><button type="button" className="btn btn-danger-soft btn-small" onClick={remove}>Delete collection</button></div>
        {d.data.tags.length > 0 && <div className="row wrap" style={{ gap: 6 }}><button type="button" className={`chip ${!tag ? 'on' : ''}`} onClick={() => setParams({}, { replace: true })}>All</button>{d.data.tags.map((t) => <button key={t} type="button" className={`chip ${tag === t ? 'on' : ''}`} onClick={() => setParams({ tag: t }, { replace: true })}>#{t}</button>)}</div>}
        <Alert>{s.err}</Alert>
        {!d.data.items.length && <section className="card small muted">Nothing here{tag ? ' with this tag' : ' yet'}.</section>}
        {d.data.items.map((x) => <section key={x.id} className="card row" style={{ alignItems: 'center', gap: 10 }}>
          {x.image && <img src={x.image} alt="" width={56} height={56} style={{ objectFit: 'cover', borderRadius: 8 }} loading="lazy" />}
          <span className="grow">{x.gone ? <span className="muted">{x.title}</span> : <Link to={x.link}><b>{x.title}</b></Link>}<span className="small muted" style={{ display: 'block' }}>{x.by ? `${x.by} · ` : ''}saved {when(x.saved_at)}{x.tags.length ? ` · ${x.tags.map((t) => `#${t}`).join(' ')}` : ''}</span></span>
          <Btn variant="ghost" className="btn-small" loading={s.busy === x.id} onClick={() => drop(x)}>Remove</Btn>
        </section>)}
      </>}</State>
    </Page>
  );
}

/** /jobs/my — saved jobs, applications with their status, and job alerts. */
export function MyJobs() {
  const [params, setParams] = useSearchParams(), tab = params.get('tab') || 'applications';
  const apps = useAsync(() => (tab === 'applications' ? api('/profiles/my/applications') : Promise.resolve(null)), [tab]);
  const saved = useAsync(() => (tab === 'saved' ? api('/profiles/my/saved-jobs') : Promise.resolve(null)), [tab]);
  const alerts = useAsync(() => (tab === 'alerts' ? api('/profiles/my/job-alerts') : Promise.resolve(null)), [tab]);
  const [f, setF] = useState({ words: '', location: '' }), s = useSave();
  const addAlert = (e) => { e.preventDefault(); s.run('add', async () => { await api('/profiles/my/job-alerts', { method: 'POST', body: { words: f.words, location: f.location || undefined } }); setF({ words: '', location: '' }); alerts.reload(); }, 'Alert saved. You will get a notice each morning when new jobs match.'); };
  const delAlert = (a) => s.run(a.id, async () => { await api(`/profiles/my/job-alerts/${a.id}`, { method: 'DELETE' }); alerts.reload(); });
  const unsave = (j) => s.run(j.id, async () => { await api(`/profiles/jobs/${j.id}/save`, { method: 'POST', body: {} }); saved.reload(); });
  const job = (j, right) => <div key={j.id} className="list-row" style={{ alignItems: 'center', gap: 8 }}><Link to={j.link} className="grow" style={{ color: 'inherit' }}><b>{j.title}</b><span className="small muted" style={{ display: 'block' }}>{[j.company, j.location, words(j.job_type), j.pay, j.closes_on && `closes ${j.closes_on}`].filter(Boolean).join(' · ')}</span></Link>{right}</div>;
  return (
    <Page title="My jobs" subtitle="Jamii Profiles" back="/jobs">
      <Tabs tabs={[['applications', 'Applications'], ['saved', 'Saved'], ['alerts', 'Job alerts']]} value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} />
      <Alert>{s.err}</Alert>{s.ok && <span className="small" role="status">✓ {s.ok}</span>}
      {tab === 'applications' && <State loading={apps.loading} error={apps.error} empty={!apps.data?.items.length} emptyText="Jobs you apply for show here with their status." onRetry={apps.reload}>
        <section className="card" style={{ padding: 6 }}>{apps.data?.items.map((a) => job(a.job, <span className="row" style={{ alignItems: 'center', gap: 6 }}><span className="small muted">{when(a.applied_at)}</span><Chip s={a.status} /></span>))}</section>
      </State>}
      {tab === 'saved' && <State loading={saved.loading} error={saved.error} empty={!saved.data?.items.length} emptyText="Tap Save on a job to keep it here." onRetry={saved.reload}>
        <section className="card" style={{ padding: 6 }}>{saved.data?.items.map((j) => job(j, <Btn variant="ghost" className="btn-small" loading={s.busy === j.id} onClick={() => unsave(j)}>Unsave</Btn>))}</section>
      </State>}
      {tab === 'alerts' && <>
        <form className="card stack" onSubmit={addAlert}>
          <div className="grid-2"><Field label="Job words"><input value={f.words} onChange={(e) => setF({ ...f, words: e.target.value })} maxLength={100} placeholder="e.g. driver, accountant" required /></Field><Field label="Where (optional)"><input value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} maxLength={60} placeholder="e.g. Nairobi" /></Field></div>
          <Btn type="submit" loading={s.busy === 'add'} disabled={f.words.trim().length < 2}>Save alert</Btn>
        </form>
        <State loading={alerts.loading} error={alerts.error} empty={!alerts.data?.items.length} emptyText="No job alerts yet." onRetry={alerts.reload}>
          <section className="card" style={{ padding: 6 }}>{alerts.data?.items.map((a) => <div key={a.id} className="list-row" style={{ alignItems: 'center' }}><span className="grow"><b>{a.words}</b><span className="small muted" style={{ display: 'block' }}>{a.location || 'Anywhere'}{a.last_sent_at ? ` · checked ${when(a.last_sent_at)}` : ''}</span></span><Btn variant="ghost" className="btn-small" loading={s.busy === a.id} onClick={() => delAlert(a)}>Delete</Btn></div>)}</section>
        </State>
      </>}
    </Page>
  );
}

/** On a job page: save it for later. */
export function SaveJobButton({ jobId }) {
  const [saved, setSaved] = useState(null), s = useSave();
  return <Btn variant="ghost" className="btn-small" loading={s.busy === 'x'} onClick={() => s.run('x', async () => setSaved((await api(`/profiles/jobs/${jobId}/save`, { method: 'POST', body: {} })).saved))}>{saved === null ? 'Save / unsave job' : saved ? '✓ Saved' : 'Removed from saved'}</Btn>;
}