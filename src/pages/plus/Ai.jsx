// 71. NEW FILE: src/pages/plus/Ai.jsx
/**
 * Batch 13 — /ai/tools: Quick AI memory (on / paused / off, personal and business, view, edit, delete), custom instructions,
 * the prompt library and projects (saved answers, pictures and links). /ai/projects/:id shows one project.
 */
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { openAI } from '../ai/lib.jsx';
import { State, Tabs, confirmDo, useSave, when } from './kit.jsx';

export function AiTools() {
  const [params, setParams] = useSearchParams(), tab = params.get('tab') || 'memory';
  return (
    <Page title="Quick AI tools" subtitle="Memory, prompts and projects" back="/">
      <Tabs tabs={[['memory', 'Memory'], ['prompts', 'Prompts'], ['projects', 'Projects']]} value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} />
      {tab === 'memory' && <Memory />}
      {tab === 'prompts' && <Prompts />}
      {tab === 'projects' && <Projects />}
    </Page>
  );
}

function Memory() {
  const { activeMerchant } = useAuth(), biz = !!activeMerchant && !activeMerchant.viewOnly;
  const st = useAsync(() => api('/ai/settings'), []), [scope, setScope] = useState('me');
  const list = useAsync(() => api(scope === 'biz' ? '/ai/memory/business' : '/ai/memory'), [scope]);
  const [text, setText] = useState(''), [instr, setInstr] = useState(''), [edit, setEdit] = useState({}), s = useSave();
  useEffect(() => { if (st.data) setInstr(st.data.instructions); }, [st.data]);
  const mode = st.data?.memory || 'off';
  const setMode = (m) => s.run('mode', async () => { await api('/ai/settings', { method: 'PUT', body: { memory: m } }); st.reload(); list.reload(); });
  const saveInstr = () => s.run('instr', async () => { await api('/ai/settings', { method: 'PUT', body: { instructions: instr } }); st.reload(); }, 'Instructions saved');
  const add = (e) => { e.preventDefault(); s.run('add', async () => { await api(scope === 'biz' ? '/ai/memory/business' : '/ai/memory', { method: 'POST', body: { text } }); setText(''); list.reload(); }); };
  const change = (x) => s.run(x.id, async () => { await api(`/ai/memory/${x.id}`, { method: 'PATCH', body: { text: edit[x.id] } }); setEdit({ ...edit, [x.id]: undefined }); list.reload(); });
  const del = (x) => s.run(x.id, async () => { await api(`/ai/memory/${x.id}`, { method: 'DELETE' }); list.reload(); });
  const clear = () => confirmDo(`Delete everything Quick AI remembers ${scope === 'biz' ? `for ${activeMerchant.business_name}` : 'about you'}? It cannot come back.`) && s.run('clear', async () => { await api(scope === 'biz' ? '/ai/memory/business' : '/ai/memory', { method: 'DELETE' }); list.reload(); });
  return <>
    <section className="card stack">
      <b>Memory is {mode === 'on' ? 'on' : mode === 'paused' ? 'paused' : 'off'}</b>
      <span className="small muted">When memory is on, Quick AI reads the notes below before it answers you. Paused keeps them but does not use them. You can see, change and delete every note; a deleted note is gone for good.</span>
      <div className="row wrap" role="radiogroup" aria-label="Memory">{[['on', 'On'], ['paused', 'Paused'], ['off', 'Off']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={mode === k} className={`chip ${mode === k ? 'on' : ''}`} onClick={() => setMode(k)} disabled={s.busy === 'mode'}>{l}</button>)}</div>
    </section>
    <section className="card stack">
      <b>Your instructions for Quick AI</b>
      <textarea rows={3} maxLength={1000} value={instr} onChange={(e) => setInstr(e.target.value)} placeholder="e.g. Answer in Kiswahili. Keep answers short. I sell shoes in Gikomba." aria-label="Your instructions" />
      <Btn className="btn-small" loading={s.busy === 'instr'} disabled={instr === (st.data?.instructions || '')} onClick={saveInstr}>Save instructions</Btn>
    </section>
    {biz && <Tabs tabs={[['me', 'About me'], ['biz', `For ${activeMerchant.business_name}`]]} value={scope} onChange={setScope} label="Whose memory" />}
    {scope === 'biz' && <span className="small muted">Business notes are kept apart from your personal ones and are only used while you work for this business.</span>}
    <form className="card row wrap" onSubmit={add}><input className="input grow" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder={mode === 'off' ? 'Turn memory on to add notes' : scope === 'biz' ? 'e.g. We close at 6pm on Sundays' : 'e.g. I am vegetarian'} disabled={mode === 'off'} aria-label="Something Quick AI should remember" /><Btn type="submit" loading={s.busy === 'add'} disabled={mode === 'off' || text.trim().length < 3}>Remember</Btn></form>
    <Alert>{s.err}</Alert>{s.ok && <span className="small" role="status">✓ {s.ok}</span>}
    <State loading={list.loading} error={list.error} empty={!list.data?.items.length} emptyText="Nothing remembered." onRetry={list.reload}>
      <section className="card" style={{ padding: 6 }}>{list.data?.items.map((x) => <div key={x.id} className="list-row" style={{ alignItems: 'center', gap: 8 }}>
        {edit[x.id] !== undefined ? <><input className="input grow" value={edit[x.id]} onChange={(e) => setEdit({ ...edit, [x.id]: e.target.value })} maxLength={500} aria-label="Change the note" /><Btn className="btn-small" loading={s.busy === x.id} onClick={() => change(x)}>Save</Btn></>
          : <><span className="grow">{x.text}<span className="small muted" style={{ display: 'block' }}>{when(x.updated_at)}</span></span><button type="button" className="btn btn-ghost btn-small" onClick={() => setEdit({ ...edit, [x.id]: x.text })}>Edit</button></>}
        <Btn variant="danger-soft" className="btn-small" loading={s.busy === x.id} onClick={() => del(x)}>Delete</Btn>
      </div>)}</section>
      <button type="button" className="btn btn-danger-soft btn-small" onClick={clear}>Delete all</button>
    </State>
  </>;
}

function Prompts() {
  const d = useAsync(() => api('/ai/prompts'), []), [f, setF] = useState({ title: '', body: '', folder: '' }), [q, setQ] = useState(''), s = useSave();
  const add = (e) => { e.preventDefault(); s.run('add', async () => { await api('/ai/prompts', { method: 'POST', body: { title: f.title, body: f.body, folder: f.folder || undefined } }); setF({ title: '', body: '', folder: '' }); d.reload(); }); };
  const use = (p) => { api(`/ai/prompts/${p.id}/used`, { method: 'POST', body: {} }).catch(() => { }); openAI(p.body); };
  const del = (p) => confirmDo(`Delete the prompt “${p.title}”?`) && s.run(p.id, async () => { await api(`/ai/prompts/${p.id}`, { method: 'DELETE' }); d.reload(); });
  const t = q.toLowerCase(), shown = (d.data?.items || []).filter((p) => !t || `${p.title} ${p.body} ${p.folder || ''}`.toLowerCase().includes(t));
  return <>
    <form className="card stack" onSubmit={add}>
      <div className="grid-2"><Field label="Name"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={80} placeholder="e.g. Weekly sales summary" /></Field><Field label="Folder (optional)"><input value={f.folder} onChange={(e) => setF({ ...f, folder: e.target.value })} maxLength={40} placeholder="Work" /></Field></div>
      <Field label="Prompt"><textarea rows={3} maxLength={4000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} placeholder="e.g. Summarise my shop's sales this week and say which products to restock." /></Field>
      <Btn type="submit" loading={s.busy === 'add'} disabled={!f.title.trim() || f.body.trim().length < 3}>Save prompt</Btn>
    </form>
    <input className="input" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search prompts" aria-label="Search prompts" />
    <Alert>{s.err}</Alert>
    <State loading={d.loading} error={d.error} empty={!shown.length} emptyText="Save questions you ask often, and run them with one tap." onRetry={d.reload}>
      <section className="card" style={{ padding: 6 }}>{shown.map((p) => <div key={p.id} className="list-row" style={{ alignItems: 'center', gap: 8 }}>
        <span className="grow"><b>{p.title}</b>{p.folder && <span className="pill" style={{ marginLeft: 6 }}>{p.folder}</span>}<span className="small muted" style={{ display: 'block' }}>{p.body.slice(0, 120)}</span></span>
        <button type="button" className="btn btn-primary btn-small" onClick={() => use(p)}>Ask</button><Btn variant="ghost" className="btn-small" loading={s.busy === p.id} onClick={() => del(p)}>Delete</Btn>
      </div>)}</section>
    </State>
  </>;
}

function Projects() {
  const d = useAsync(() => api('/ai/projects'), []), [name, setName] = useState(''), s = useSave();
  const add = (e) => { e.preventDefault(); s.run('add', async () => { await api('/ai/projects', { method: 'POST', body: { name } }); setName(''); d.reload(); }); };
  return <>
    <form className="card row wrap" onSubmit={add}><input className="input grow" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="New project, e.g. Shop launch" aria-label="Project name" /><Btn type="submit" loading={s.busy === 'add'} disabled={!name.trim()}>Make</Btn></form>
    <Alert>{s.err}</Alert>
    <State loading={d.loading} error={d.error} empty={!d.data?.items.length} emptyText="Keep useful answers, pictures and links from Quick AI together in a project." onRetry={d.reload}>
      <section className="card" style={{ padding: 6 }}>{d.data?.items.map((p) => <Link key={p.id} to={`/ai/projects/${p.id}`} className="list-row" style={{ color: 'inherit' }}><span className="grow"><b>{p.name}</b><span className="small muted" style={{ display: 'block' }}>{p.count} saved · {when(p.updated_at)}</span></span></Link>)}</section>
    </State>
  </>;
}

export function AiProject() {
  const { id } = useParams(), d = useAsync(() => api(`/ai/projects/${id}`), [id]), [f, setF] = useState({ kind: 'answer', title: '', body: '' }), [notes, setNotes] = useState(null), s = useSave();
  const p = d.data?.project;
  const add = (e) => { e.preventDefault(); s.run('add', async () => { await api(`/ai/projects/${id}/items`, { method: 'POST', body: f }); setF({ kind: 'answer', title: '', body: '' }); d.reload(); }); };
  const del = (x) => s.run(x.id, async () => { await api(`/ai/projects/${id}/items/${x.id}`, { method: 'DELETE' }); d.reload(); });
  const saveNotes = () => s.run('notes', async () => { await api(`/ai/projects/${id}`, { method: 'PATCH', body: { notes } }); setNotes(null); d.reload(); });
  return (
    <Page title={p?.name || 'Project'} subtitle="Quick AI project" back="/ai/tools?tab=projects">
      <State loading={d.loading && !p} error={d.error} onRetry={d.reload}>{p && <>
        <section className="card stack"><b>Notes</b><textarea rows={4} maxLength={4000} value={notes ?? p.notes} onChange={(e) => setNotes(e.target.value)} aria-label="Project notes" />{notes !== null && <Btn className="btn-small" loading={s.busy === 'notes'} onClick={saveNotes}>Save notes</Btn>}</section>
        <form className="card stack" onSubmit={add}>
          <div className="row wrap" role="radiogroup" aria-label="Kind">{[['answer', 'Answer'], ['note', 'Note'], ['image', 'Picture link'], ['link', 'Link']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.kind === k} className={`chip ${f.kind === k ? 'on' : ''}`} onClick={() => setF({ ...f, kind: k })}>{l}</button>)}</div>
          <Field label="Title"><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} /></Field>
          <Field label={f.kind === 'image' || f.kind === 'link' ? 'Address (https://…)' : 'Text'}>{f.kind === 'image' || f.kind === 'link' ? <input value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={2000} /> : <textarea rows={5} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={20000} placeholder="Paste an answer from Quick AI" />}</Field>
          <Btn type="submit" loading={s.busy === 'add'} disabled={!f.title.trim() || !f.body.trim()}>Add to project</Btn>
        </form>
        <Alert>{s.err}</Alert>
        {p.items.map((x) => <section key={x.id} className="card stack" style={{ gap: 6 }}>
          <div className="row" style={{ alignItems: 'center' }}><b className="grow">{x.title}</b><span className="small muted">{when(x.at)}</span><Btn variant="ghost" className="btn-small" loading={s.busy === x.id} onClick={() => del(x)}>Remove</Btn></div>
          {x.kind === 'image' ? <img src={x.body} alt={x.title} style={{ maxWidth: '100%', borderRadius: 8 }} loading="lazy" /> : x.kind === 'link' ? <a href={x.body} target="_blank" rel="noreferrer noopener">{x.body}</a> : <span style={{ whiteSpace: 'pre-wrap' }} className="small">{x.body}</span>}
          {x.kind === 'answer' && <button type="button" className="btn btn-ghost btn-small" onClick={() => openAI(`Carry on from this: ${x.body.slice(0, 3000)}`)}>Continue with Quick AI</button>}
        </section>)}
      </>}</State>
    </Page>
  );
}