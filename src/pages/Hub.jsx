// 51. NEW FILE: src/pages/Hub.jsx
/**
 * Jamii Hub: your own tasks, notes and reminders, kept on your account (every device).
 * Views: List · Board (To do / Doing / Done) · Agenda (by day) · Notes. Search, folders, priorities, repeats, reminders,
 * archive, and a small "this week" report. Reminders arrive as notices (and on the phone if notifications are on).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Sheet } from '../components/Engage.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../components/ui.jsx';
import { openAI } from './ai/lib.jsx';

const KINDS = [['task', 'Task', 'check'], ['reminder', 'Reminder', 'clock'], ['note', 'Note', 'doc']];
const PRI = [['0', 'No priority'], ['1', 'Low'], ['2', 'Medium'], ['3', 'High']];
const PRI_TONE = { 1: '#2563EB', 2: '#D97706', 3: '#DC2626' };
const REMIND = [['-1', 'No reminder'], ['0', 'At the time'], ['10', '10 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['1440', '1 day before']];
const VIEWS = [['list', 'List', 'list'], ['board', 'Board', 'grid'], ['agenda', 'Agenda', 'calendar'], ['notes', 'Notes', 'doc']];
const VKEY = 'tt_hub_view';
const CHIP = { display: 'inline-flex', alignItems: 'center', gap: 6 };

const todayKE = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00+03:00`); x.setDate(x.getDate() + n); return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Nairobi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(x); };
const dueDay = (due) => (due ? due.slice(0, 10) : null);
const dueText = (due) => {
  if (!due) return null;
  const d = dueDay(due), t = todayKE(), time = due.length > 10 ? ` ${due.slice(11, 16)}` : '';
  if (d === t) return `Today${time}`;
  if (d === addDays(t, 1)) return `Tomorrow${time}`;
  if (d === addDays(t, -1)) return `Yesterday${time}`;
  return `${new Date(`${d}T12:00:00+03:00`).toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })}${time}`;
};
const overdue = (x) => x.kind !== 'note' && x.status !== 'done' && x.due && dueDay(x.due) < todayKE();

export default function Hub() {
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState(() => { try { return localStorage.getItem(VKEY) || 'list'; } catch { return 'list'; } });
  const [archived, setArchived] = useState(false), [q, setQ] = useState(''), [folder, setFolder] = useState(''), [showDone, setShowDone] = useState(false);
  const data = useAsync(() => api(`/hub${archived ? '?archived=1' : ''}`), [archived]);
  const [items, setItems] = useState([]), [err, setErr] = useState(''), [edit, setEdit] = useState(null);
  useEffect(() => { if (data.data) setItems(data.data.items); }, [data.data]);
  useEffect(() => { const id = params.get('item'); if (id && items.length) { const x = items.find((i) => i.id === id); if (x) setEdit(x); params.delete('item'); setParams(params, { replace: true }); } }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (v) => { setView(v); try { localStorage.setItem(VKEY, v); } catch { /* private mode */ } };

  const save = async (id, patch) => {
    const old = items;
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, ...patch } : x)));  // show it at once; put it back if the save fails
    try { const r = await api(`/hub/${id}`, { method: 'PATCH', body: patch }); setItems((xs) => (r.item.archived !== archived ? xs.filter((x) => x.id !== id) : xs.map((x) => (x.id === id ? r.item : x)))); return r; }
    catch (e) { setItems(old); setErr(e.message); return null; }
  };
  const create = async (item) => { setErr(''); const r = await api('/hub', { method: 'POST', body: item }); setItems((xs) => [r.item, ...xs]); return r.item; };
  const remove = async (id) => { const old = items; setItems((xs) => xs.filter((x) => x.id !== id)); try { await api(`/hub/${id}`, { method: 'DELETE' }); } catch (e) { setItems(old); setErr(e.message); } };

  const folders = useMemo(() => [...new Set([...(data.data?.folders || []), ...items.map((x) => x.folder).filter(Boolean)])].sort(), [data.data, items]);
  const t = q.trim().toLowerCase();
  const shown = items.filter((x) => (!folder || x.folder === folder) && (!t || `${x.title} ${x.body} ${x.tags.join(' ')} ${x.folder || ''}`.toLowerCase().includes(t)));
  const tasks = shown.filter((x) => x.kind !== 'note'), notes = shown.filter((x) => x.kind === 'note');
  const order = (a, b) => Number(b.pinned) - Number(a.pinned) || (a.status === 'done') - (b.status === 'done') || (a.due || '9999').localeCompare(b.due || '9999') || b.priority - a.priority;
  const weekAgo = Date.now() - 7 * 864e5, doneWeek = items.filter((x) => x.done_at && x.done_at > weekAgo).length, open = items.filter((x) => x.kind !== 'note' && x.status !== 'done').length, late = items.filter(overdue).length;

  return (
    <Page title="Jamii Hub" subtitle="Your tasks, notes and reminders" back={-1}
      action={<button type="button" className="icon-btn" aria-label="Ask Quick AI to organise my tasks" title="Ask Quick AI" onClick={() => openAI(`Help me plan my day. My open tasks: ${items.filter((x) => x.kind !== 'note' && x.status !== 'done').slice(0, 25).map((x) => `${x.title}${x.due ? ` (due ${dueText(x.due)})` : ''}${x.priority ? ` [priority ${x.priority}]` : ''}`).join('; ') || 'none'}`)}><Icon name="sparkle" size={20} /></button>}>
      <QuickAdd onAdd={create} folder={folder} />
      <section className="card" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }} aria-label="This week">
        <span className="small"><b style={{ fontSize: 20 }}>{open}</b> open</span>
        <span className="small" style={{ color: late ? '#DC2626' : undefined }}><b style={{ fontSize: 20 }}>{late}</b> overdue</span>
        <span className="small"><b style={{ fontSize: 20 }}>{doneWeek}</b> done this week</span>
        <span className="grow" />
        <Link to="/calendar" className="btn btn-ghost btn-small"><Icon name="calendar" size={14} /> My calendar</Link>
      </section>
      <section className="card stack" style={{ gap: 10 }}>
        <div className="row wrap" role="tablist" aria-label="View">{VIEWS.map(([k, l, ic]) => <button key={k} type="button" role="tab" aria-selected={view === k} className={`btn btn-small ${view === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => pick(k)}><Icon name={ic} size={14} /> {l}</button>)}</div>
        <div className="row wrap">
          <input className="input grow" style={{ minWidth: 160 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tasks and notes" aria-label="Search tasks and notes" type="search" />
          {folders.length > 0 && <select value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Folder"><option value="">All folders</option>{folders.map((f) => <option key={f} value={f}>{f}</option>)}</select>}
          <label className="row small"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done</label>
          <label className="row small"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Archive</label>
        </div>
      </section>
      <Alert>{err || data.error}</Alert>
      {data.loading && !items.length && <p className="small muted">Loading your Hub…</p>}
      {!data.loading && !shown.length && <section className="card stack center"><Icon name="check" size={28} /><b>{t || folder ? 'Nothing matches' : archived ? 'The archive is empty' : 'Nothing here yet'}</b><span className="small muted">{archived ? 'Archived items show here.' : 'Add a task, a reminder or a note above. Reminders reach you as notices, and tasks with a date show in My calendar.'}</span></section>}

      {view === 'list' && tasks.length > 0 && <section className="card" style={{ padding: 6 }}>{[...tasks].filter((x) => showDone || x.status !== 'done').sort(order).map((x) => <Row key={x.id} x={x} onToggle={() => save(x.id, { status: x.status === 'done' ? 'todo' : 'done' })} onOpen={() => setEdit(x)} />)}</section>}
      {view === 'board' && <Board items={tasks} onMove={(x, status) => save(x.id, { status })} onOpen={setEdit} />}
      {view === 'agenda' && <Agenda items={tasks.filter((x) => showDone || x.status !== 'done')} onToggle={(x) => save(x.id, { status: x.status === 'done' ? 'todo' : 'done' })} onOpen={setEdit} />}
      {(view === 'notes' || (view === 'list' && notes.length > 0)) && notes.length > 0 && <>
        {view === 'list' && <h3 style={{ margin: '6px 4px 0' }}>Notes</h3>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
          {[...notes].sort(order).map((x) => <button key={x.id} type="button" className="card" onClick={() => setEdit(x)} style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 6, minHeight: 110 }}>
            <b>{x.pinned && '📌 '}{x.title}</b>
            <span className="small muted" style={{ whiteSpace: 'pre-wrap', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical' }}>{x.body || 'Empty note'}</span>
            <span className="small muted" style={{ marginTop: 'auto' }}>{x.folder ? `${x.folder} · ` : ''}{new Date(x.updated_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}</span>
          </button>)}
        </div>
      </>}
      {view === 'notes' && !notes.length && shown.length > 0 && <p className="small muted">No notes yet. Choose “Note” above to write one.</p>}
      {edit && <Editor x={edit} folders={folders} onClose={() => setEdit(null)} onSave={async (patch) => { const r = await save(edit.id, patch); if (r) setEdit(null); }} onDelete={async () => { if (window.confirm(`Delete “${edit.title}”? This cannot be undone. (Archive keeps it instead.)`)) { await remove(edit.id); setEdit(null); } }} />}
    </Page>
  );
}

/** One line: type a title, pick the kind, Enter. "tomorrow 9am"-style dates are picked in the details after. */
function QuickAdd({ onAdd, folder }) {
  const [kind, setKind] = useState('task'), [title, setTitle] = useState(''), [due, setDue] = useState(''), [time, setTime] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState(''), box = useRef(null);
  const add = async (e) => {
    e.preventDefault(); if (!title.trim()) return;
    setBusy(true); setErr('');
    try { await onAdd({ kind, title: title.trim(), due: due ? `${due}${time ? `T${time}` : ''}` : null, remind: kind === 'reminder' ? 0 : -1, folder: folder || null }); setTitle(''); setDue(''); setTime(''); box.current?.focus(); }
    catch (z) { setErr(z.message); } finally { setBusy(false); }
  };
  return (
    <form className="card stack" style={{ gap: 8 }} onSubmit={add}>
      <div className="row wrap" role="radiogroup" aria-label="Kind">{KINDS.map(([k, l, ic]) => <button key={k} type="button" role="radio" aria-checked={kind === k} className={`chip ${kind === k ? 'on' : ''}`} style={CHIP} onClick={() => setKind(k)}><Icon name={ic} size={13} /> {l}</button>)}</div>
      <div className="row wrap">
        <input ref={box} className="input grow" style={{ minWidth: 180 }} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} placeholder={kind === 'note' ? 'Note title' : kind === 'reminder' ? 'Remind me to…' : 'Add a task…'} aria-label="Title" />
        {kind !== 'note' && <><input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Date" style={{ maxWidth: 160 }} /><input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label="Time" style={{ maxWidth: 120 }} disabled={!due} /></>}
        <Btn type="submit" loading={busy} disabled={!title.trim() || (kind === 'reminder' && !due)}>Add</Btn>
      </div>
      {kind === 'reminder' && !due && <span className="small muted">Pick a date (and time) for the reminder.</span>}
      <Alert>{err}</Alert>
    </form>
  );
}

function Meta({ x }) {
  return <span className="small muted" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
    {x.due && <span style={{ color: overdue(x) ? '#DC2626' : undefined }}><Icon name="clock" size={12} /> {dueText(x.due)}{overdue(x) ? ' · overdue' : ''}</span>}
    {x.repeat !== 'none' && <span>↻ {x.repeat}</span>}
    {x.remind_at && <span>🔔</span>}
    {x.folder && <span>📁 {x.folder}</span>}
    {x.tags.map((g) => <span key={g}>#{g}</span>)}
  </span>;
}
function Row({ x, onToggle, onOpen }) {
  const done = x.status === 'done';
  return (
    <div className="list-row" style={{ alignItems: 'center', gap: 10, opacity: done ? 0.6 : 1 }}>
      <input type="checkbox" checked={done} onChange={onToggle} aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${x.title}`} style={{ width: 22, height: 22 }} />
      <button type="button" className="grow" onClick={onOpen} style={{ textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit' }}>
        <span style={{ display: 'block', textDecoration: done ? 'line-through' : 'none' }}>{x.pinned && '📌 '}{x.kind === 'reminder' && '🔔 '}<b>{x.title}</b>{x.status === 'doing' && <span className="pill" style={{ marginLeft: 6 }}>Doing</span>}</span>
        <Meta x={x} />
      </button>
      {x.priority > 0 && <span title={PRI[x.priority][1]} aria-label={`${PRI[x.priority][1]} priority`} style={{ width: 10, height: 10, borderRadius: 99, background: PRI_TONE[x.priority], flex: 'none' }} />}
    </div>
  );
}

/** Three columns; drag a card, or use its arrows (works by keyboard and on phones). */
function Board({ items, onMove, onOpen }) {
  const cols = [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']], [over, setOver] = useState('');
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 10 }}>
      {cols.map(([k, l], ci) => {
        const list = items.filter((x) => x.status === k);
        return (
          <section key={k} className="card stack" style={{ gap: 8, minHeight: 140, outline: over === k ? '2px dashed var(--app-color, #15803D)' : 'none' }}
            onDragOver={(e) => { e.preventDefault(); setOver(k); }} onDragLeave={() => setOver('')}
            onDrop={(e) => { e.preventDefault(); setOver(''); const x = items.find((i) => i.id === e.dataTransfer.getData('text/plain')); if (x && x.status !== k) onMove(x, k); }}>
            <b>{l} <span className="small muted">{list.length}</span></b>
            {list.map((x) => (
              <div key={x.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', x.id)} className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 4, borderLeft: `4px solid ${PRI_TONE[x.priority] || 'transparent'}`, paddingLeft: 8, cursor: 'grab' }}>
                <button type="button" onClick={() => onOpen(x)} style={{ textAlign: 'left', background: 'none', border: 0, padding: 0, cursor: 'pointer', color: 'inherit' }}><b>{x.title}</b><Meta x={x} /></button>
                <div className="row" style={{ justifyContent: 'flex-end' }}>
                  {ci > 0 && <button type="button" className="btn btn-ghost btn-small" onClick={() => onMove(x, cols[ci - 1][0])} aria-label={`Move ${x.title} to ${cols[ci - 1][1]}`}>←</button>}
                  {ci < 2 && <button type="button" className="btn btn-ghost btn-small" onClick={() => onMove(x, cols[ci + 1][0])} aria-label={`Move ${x.title} to ${cols[ci + 1][1]}`}>→</button>}
                </div>
              </div>
            ))}
            {!list.length && <span className="small muted">Drop a task here</span>}
          </section>
        );
      })}
    </div>
  );
}

/** Overdue, today, tomorrow, this week, later, no date. */
function Agenda({ items, onToggle, onOpen }) {
  const t = todayKE(), wk = addDays(t, 7);
  const groups = [['Overdue', (x) => overdue(x)], ['Today', (x) => dueDay(x.due) === t && !overdue(x)], ['Tomorrow', (x) => dueDay(x.due) === addDays(t, 1)], ['This week', (x) => x.due && dueDay(x.due) > addDays(t, 1) && dueDay(x.due) <= wk], ['Later', (x) => x.due && dueDay(x.due) > wk], ['No date', (x) => !x.due]];
  return groups.map(([l, f]) => {
    const list = items.filter(f).sort((a, b) => (a.due || '').localeCompare(b.due || '') || b.priority - a.priority);
    return list.length ? <section key={l} className="card" style={{ padding: 6 }}><b style={{ display: 'block', padding: '8px 10px', color: l === 'Overdue' ? '#DC2626' : undefined }}>{l}</b>{list.map((x) => <Row key={x.id} x={x} onToggle={() => onToggle(x)} onOpen={() => onOpen(x)} />)}</section> : null;
  });
}

function Editor({ x, folders, onClose, onSave, onDelete }) {
  const minsBefore = x.remind_at && x.due ? Math.round((Date.parse(`${x.due.length > 10 ? x.due : `${x.due}T08:00`}:00+03:00`) - x.remind_at) / 60000) : -1;
  const [f, setF] = useState({ kind: x.kind, title: x.title, body: x.body, priority: String(x.priority), date: dueDay(x.due) || '', time: x.due?.length > 10 ? x.due.slice(11, 16) : '', repeat: x.repeat, remind: String(REMIND.some(([k]) => Number(k) === minsBefore) ? minsBefore : minsBefore === -1 ? -1 : 0), folder: x.folder || '', tags: x.tags.join(', '), pinned: x.pinned, status: x.status });
  const [busy, setBusy] = useState(false), set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    await onSave({ kind: f.kind, title: f.title.trim(), body: f.body, priority: Number(f.priority), due: f.date ? `${f.date}${f.time ? `T${f.time}` : ''}` : null, repeat: f.repeat, remind: f.date ? Number(f.remind) : -1, folder: f.folder.trim() || null, tags: f.tags.split(',').map((s) => s.trim().replace(/^#/, '')).filter(Boolean).slice(0, 10), pinned: f.pinned, ...(f.kind !== 'note' ? { status: f.status } : {}) });
    setBusy(false);
  };
  return (
    <Sheet title={x.kind === 'note' ? 'Note' : x.kind === 'reminder' ? 'Reminder' : 'Task'} onClose={onClose}>
      <form className="stack" style={{ gap: 10, maxHeight: '72vh', overflowY: 'auto', padding: '4px 2px' }} onSubmit={submit}>
        <div className="row wrap">{KINDS.map(([k, l, ic]) => <button key={k} type="button" className={`chip ${f.kind === k ? 'on' : ''}`} style={CHIP} onClick={() => setF({ ...f, kind: k })}><Icon name={ic} size={13} /> {l}</button>)}</div>
        <Field label="Title"><input value={f.title} onChange={set('title')} maxLength={200} required /></Field>
        <Field label={f.kind === 'note' ? 'Note' : 'Details'}><textarea rows={f.kind === 'note' ? 8 : 3} value={f.body} onChange={set('body')} maxLength={10000} /></Field>
        {f.kind !== 'note' && <>
          <div className="grid-2"><Field label="Status"><select value={f.status} onChange={set('status')}><option value="todo">To do</option><option value="doing">Doing</option><option value="done">Done</option></select></Field><Field label="Priority"><select value={f.priority} onChange={set('priority')}>{PRI.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
          <div className="grid-2"><Field label="Date"><input type="date" value={f.date} onChange={set('date')} /></Field><Field label="Time (optional)"><input type="time" value={f.time} onChange={set('time')} disabled={!f.date} /></Field></div>
          <div className="grid-2"><Field label="Repeat"><select value={f.repeat} onChange={set('repeat')} disabled={!f.date}><option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="monthly">Every month</option></select></Field>
            <Field label="Reminder"><select value={f.remind} onChange={set('remind')} disabled={!f.date}>{REMIND.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
        </>}
        <div className="grid-2"><Field label="Folder"><input value={f.folder} onChange={set('folder')} maxLength={40} list="hub-folders" placeholder="e.g. Work, Home, School" /><datalist id="hub-folders">{folders.map((x2) => <option key={x2} value={x2} />)}</datalist></Field><Field label="Tags" hint="Separate with commas"><input value={f.tags} onChange={set('tags')} placeholder="shopping, urgent" /></Field></div>
        <label className="row small"><input type="checkbox" checked={f.pinned} onChange={set('pinned')} /> Pin to the top</label>
        <div className="row wrap">
          <Btn type="submit" loading={busy} disabled={!f.title.trim()} className="grow">Save</Btn>
          <button type="button" className="btn btn-ghost" onClick={() => onSave({ archived: !x.archived })}>{x.archived ? 'Restore from archive' : 'Archive'}</button>
          <button type="button" className="btn btn-danger-soft" onClick={onDelete}>Delete</button>
        </div>
        <span className="small muted">Created {new Date(x.created_at).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{x.done_at ? ` · last done ${new Date(x.done_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })}` : ''}</span>
      </form>
    </Sheet>
  );
}