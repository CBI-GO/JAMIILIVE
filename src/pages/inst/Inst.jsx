/**
 * v15 Institution management system: home, people (students/patients/guests/clients) & KYC, classes & subjects,
 * timetable (bells, generator, clash check), lessons, shifts, fees, cash book, gate, canteen, exams, updates, ID cards.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, kes, fmtDate, fmtDay } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { PinPad, Waiting, paymentEnd } from '../../components/Money.jsx';
import { Alert, Btn, Field, Page, QrImage, feedback, useAsync , ListTools, downloadCsv, useSorted } from '../../components/ui.jsx';
import { Face, Sheet } from '../../components/Engage.jsx';
import QrScanner from '../../components/QrScanner.jsx';
import { TOOLS } from '../../categories.js';
import { LearnerIds } from './InstMore.jsx';

const DAYS = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const t5 = (t) => String(t || '').slice(0, 5);
const today = () => new Date().toISOString().slice(0, 10);
const dow = () => ((new Date().getDay() + 6) % 7) + 1;
const cap = (w) => (w ? w[0].toUpperCase() + w.slice(1) : '');
const one = (w) => ({ students: 'student', patients: 'patient', guests: 'guest', members: 'member', citizens: 'citizen', clients: 'client' }[w] || 'person');
export const useInst = () => useAsync(() => api('/ims/overview'), []);
const can = (o, ...ps) => o?.role === 'owner' || ps.some((p) => o?.perms?.includes(p));

function useRun() {
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState({});
  const run = async (fn, ok) => { setBusy(true); setMsg({}); try { const r = await fn(); feedback(true); if (ok) setMsg({ ok: typeof ok === 'function' ? ok(r) : ok }); return r; } catch (e) { feedback(false); setMsg({ err: e.message }); return null; } finally { setBusy(false); } };
  return { busy, msg, run, setMsg };
}
const Msg = ({ msg }) => <><Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert></>;

// ===================================================================== home
const MODS = [
  ['students', ['people', 'people_edit', 'fees']], ['classes', ['timetable', 'people_edit']], ['timetable', null], ['lessons', ['lessons']], ['exams', ['marks']],
  ['fees', ['fees', 'fees_manage']], ['cashbook', ['cash', 'expenses']], ['gate', ['gate']], ['canteen', ['canteen']], ['updates', ['announce']],
  ['idcards', ['people_edit', 'staff']], ['shifts', null], ['payroll', ['payroll']], ['team', ['staff']],
];
export function InstHome() {
  const d = useInst();
  const { activeMerchant } = useAuth();
  const o = d.data;
  const mods = o ? MODS.filter(([, ps]) => !ps || can(o, ...ps)).map(([k]) => ({ key: k, ...TOOLS[k] })) : [];
  const [share, setShare] = useState(false);
  const portal = o ? `${location.origin}/portal/${o.slug}` : '';
  return (
    <Page title={o?.name || activeMerchant?.business_name || 'Institution'} subtitle={o ? `${o.label} · ${o.term}` : ''} back="/merchant">
      {d.error && <Alert>{d.error}</Alert>}
      {!o && !d.error && <div className="lv-skel"><div /><div /></div>}
      {o && <>
        <section className="inst-hero">
          <div><b>{o.counts.people}</b><span>{o.word}</span></div>
          <div><b>{o.counts.inside}</b><span>in today</span></div>
          <div><b>{o.counts.classes}</b><span>classes</span></div>
          <div><b>{o.counts.staff}</b><span>staff</span></div>
        </section>
        {o.money && <section className="inst-money">
          <Link to="/inst/fees" className="im-card ok"><span>Fees collected</span><b>{kes(o.money.collected)}</b><small>{kes(o.money.todayFees)} today</small></Link>
          <Link to="/inst/fees" className="im-card warn"><span>Still owed</span><b>{kes(o.money.owed)}</b><small>Tap to see who</small></Link>
          <Link to="/inst/cashbook" className="im-card"><span>Cash today</span><b>{kes(o.money.cashIn - o.money.cashOut)}</b><small>in {kes(o.money.cashIn)} · out {kes(o.money.cashOut)}</small></Link>
        </section>}
        {o.myDay.length > 0 && <section className="inst-sec"><div className="sec-h"><h3><Icon name="calendar" size={18} /> My lessons today</h3><Link to="/inst/timetable?me=1" className="link small">Week</Link></div>
          <div className="day-strip">{o.myDay.map((x) => (
            <Link key={x.period_id} to={`/inst/lessons?class=${x.class_id}&subject=${x.subject_id || ''}&period=${x.period_id}`} className="day-chip" style={{ '--s': x.color || '#2563EB' }}>
              <span className="small">{t5(x.starts)}–{t5(x.ends)}</span><b>{x.subject}</b><span className="small">{x.class}{x.room ? ` · ${x.room}` : ''}</span></Link>))}</div>
        </section>}
        {o.myShifts.length > 0 && <section className="inst-sec"><h3><Icon name="clock" size={18} /> My shifts</h3>
          <div className="day-strip">{o.myShifts.map((x, i) => <div key={i} className="day-chip" style={{ '--s': x.color || '#0EA5A4' }}><span className="small">{fmtDay(x.on_date)}</span><b>{x.name}</b><span className="small">{t5(x.starts)}–{t5(x.ends)}</span></div>)}</div>
        </section>}
        <nav className="desk-row" aria-label="School desk">
          {[['/inst/live', 'bolt', 'Live'], ['/inst/rollcall', 'check', 'Roll call'], ['/inst/gatedesk', 'door', 'Gate desk'], ['/inst/exeats', 'key', 'Leave-out'], ['/inst/admissions', 'idcard', 'Admissions']].map(([to, ic, l]) => <Link key={to} to={to}><i><Icon name={ic} size={18} /></i><span>{l}</span></Link>)}
        </nav>
        <div className="tools-grid">{mods.map((t) => <Link key={t.key} to={t.key === 'team' ? '/merchant/team' : t.to} className="tool"><i className={`tool-ico tone-${t.tone || 'blue'}`}><Icon name={t.key === 'team' ? 'users' : t.icon} size={20} /></i>
          <b>{t.key === 'team' ? 'Staff & roles' : t.key === 'students' ? cap(o.word) : t.label}</b><span>{t.key === 'team' ? 'Add by phone, roles, switches' : t.sub}</span></Link>)}</div>
        <button type="button" className="card lv-post-link" onClick={() => setShare(true)}><span className="lv-round"><Icon name="family" size={16} /></span><div className="grow"><b>Parent portal</b><span className="small muted">Parents see attendance, fees, results — share the link or QR</span></div><Icon name="chevron" size={18} /></button>
        {o.gate.length > 0 && <section className="inst-sec"><div className="sec-h"><h3><Icon name="door" size={18} /> Gate</h3><Link to="/inst/gate" className="link small">Open</Link></div>
          {o.gate.map((g, i) => <div key={i} className="gate-mini"><span className={`dir ${g.direction}`}>{g.direction === 'in' ? 'IN' : 'OUT'}</span><b className="grow">{g.name}</b><span className="small muted">{new Date(g.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></div>)}
        </section>}
        {o.updates.length > 0 && <section className="inst-sec"><div className="sec-h"><h3><Icon name="megaphone" size={18} /> Latest updates</h3><Link to="/inst/updates" className="link small">All</Link></div>
          {o.updates.map((u) => <div key={u.id} className="upd"><b>{u.title}</b><span className="small muted">{u.body}</span></div>)}</section>}
        <section className="inst-sec my-id"><h3><Icon name="idcard" size={18} /> My staff ID</h3><div className="row gap"><div className="qr-sm"><QrImage value={o.myStaffCode} size={110} /></div><span className="small muted">Show this at the gate to clock in and out.</span></div></section>
      </>}
      {share && <Sheet title="Parent portal" onClose={() => setShare(false)}>
        <div className="center stack"><div className="qr-sm big"><QrImage value={portal} size={200} /></div><b className="small">{portal}</b>
          <p className="small muted">Parents sign in with the phone number you saved for them, then see attendance, fees, results, homework and updates. They can save it under “My apps”.</p>
          <Btn variant="ghost" onClick={() => navigator.clipboard?.writeText(portal)}>Copy link</Btn></div>
      </Sheet>}
    </Page>
  );
}

// ===================================================================== people
const PEOPLE_SORTS = [['name', 'Name', (a, b) => a.name.localeCompare(b.name)], ['class', 'Class', (a, b) => String(a.className || '').localeCompare(String(b.className || '')) || a.name.localeCompare(b.name)], ['owing', 'Owing most', (a, b) => Number(b.balance || 0) - Number(a.balance || 0)], ['number', 'Number', (a, b) => String(a.refNo || '').localeCompare(String(b.refNo || ''), undefined, { numeric: true })]];
export function People() {
  const o = useInst().data;
  const [q, setQ] = useState(''); const [cls, setCls] = useState(''); const [owing, setOwing] = useState(false);
  const d = useAsync(() => api(`/ims/people?limit=500${q ? `&q=${encodeURIComponent(q)}` : ''}${cls ? `&class=${cls}` : ''}${owing ? '&owing=1' : ''}`), [q, cls, owing]);
  const classes = useAsync(() => api('/ims/classes'), []);
  const [sheet, setSheet] = useState(null);
  const word = d.data?.word || 'students';
  const { sorted, sort, setSort } = useSorted(d.data?.items, PEOPLE_SORTS, 'inst-people');
  return (
    <Page title={cap(word)} back="/inst" action={can(o, 'people_edit') && <button type="button" className="icon-btn" aria-label="Add" onClick={() => setSheet('add')}><Icon name="plus" size={20} /></button>}>
      <div className="search-row"><Icon name="search" size={18} /><input placeholder={`Search ${word} by name or number`} value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="chips scroll">
        <button type="button" className={`chip ${!cls ? 'on' : ''}`} onClick={() => setCls('')}>All</button>
        {(classes.data?.items || []).map((c) => <button key={c.id} type="button" className={`chip ${cls === c.id ? 'on' : ''}`} onClick={() => setCls(c.id)}>{c.name} <small>{c.size}</small></button>)}
        {can(o, 'fees') && <button type="button" className={`chip ${owing ? 'on' : ''}`} onClick={() => setOwing(!owing)}>Owing fees</button>}
      </div>
      {can(o, 'people_edit') && <div className="row gap"><button type="button" className="btn btn-primary grow" onClick={() => setSheet('add')}><Icon name="plus" size={16} /> Add {one(word)}</button><button type="button" className="btn btn-ghost grow" onClick={() => setSheet('import')}><Icon name="upload" size={16} /> Import list</button></div>}
      {d.error && <Alert>{d.error}</Alert>}
      {d.data?.items?.length > 0 && <ListTools count={sorted.length} what={word} sorts={PEOPLE_SORTS} sort={sort} setSort={setSort} onExport={() => downloadCsv(word, [['Name', (p) => p.name], ['Number', (p) => p.refNo], ['Class', (p) => p.className], ['Balance (KES)', (p) => p.balance ?? ''], ['In now', (p) => (p.inside ? 'yes' : '')]], sorted)} />}
      <div className="people-list">{sorted.map((p) => (
        <Link key={p.id} to={`/inst/people/${p.id}`} className="person-row">
          <span className="pr-face">{p.photo ? <img src={p.photo} alt="" /> : <Face p={p} size={44} />}{p.inside && <i className="in-dot" title="In now" />}</span>
          <span className="grow"><b>{p.name}</b><span className="small muted">{[p.refNo, p.className].filter(Boolean).join(' · ') || one(word)}{p.kycStatus === 'verified' ? ' · KYC ✓' : ''}</span></span>
          {p.balance != null && <span className={`bal ${p.balance > 0 ? 'owe' : 'ok'}`}>{p.balance > 0 ? kes(p.balance) : 'Paid'}</span>}
          <Icon name="chevron" size={16} />
        </Link>))}
        {d.data && !d.data.items.length && <div className="empty-card"><Icon name="users" size={28} /><b>No {word} yet</b>{can(o, 'people_edit') && <span className="small">Add one, or import your list from Excel.</span>}</div>}
      </div>
      {sheet === 'add' && <PersonSheet word={word} classes={classes.data?.items || []} onClose={() => setSheet(null)} onDone={() => { setSheet(null); d.reload(); classes.reload(); }} />}
      {sheet === 'import' && <ImportSheet onClose={() => setSheet(null)} onDone={() => { setSheet(null); d.reload(); classes.reload(); }} />}
    </Page>
  );
}
function PersonSheet({ word, classes, onClose, onDone }) {
  const [f, setF] = useState({ name: '', refNo: '', classId: '', gender: '', dob: '', gName: '', gPhone: '', gRel: 'Parent' });
  const { busy, msg, run } = useRun();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = (e) => { e.preventDefault(); run(async () => { await api('/ims/people', { method: 'POST', body: { name: f.name, refNo: f.refNo, classId: f.classId || null, gender: f.gender || undefined, dob: f.dob || '', guardians: f.gPhone ? [{ name: f.gName || 'Parent', phone: f.gPhone, relation: f.gRel }] : [] } }); onDone(); }); };
  return (
    <Sheet title={`Add ${one(word)}`} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <Field label="Full name"><input value={f.name} onChange={set('name')} required /></Field>
        <div className="grid-2"><Field label={word === 'students' ? 'Admission no.' : 'Number'}><input value={f.refNo} onChange={set('refNo')} /></Field>
          <Field label="Gender"><select value={f.gender} onChange={set('gender')}><option value="">—</option><option value="F">Female</option><option value="M">Male</option></select></Field></div>
        {classes.length > 0 && <Field label="Class"><select value={f.classId} onChange={set('classId')}><option value="">No class</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>}
        <Field label="Date of birth"><input type="date" value={f.dob} onChange={set('dob')} /></Field>
        <b className="small">Parent / guardian {word === 'students' ? '(gets gate WhatsApp and the portal)' : '(next of kin)'}</b>
        <div className="grid-2"><input placeholder="Name" value={f.gName} onChange={set('gName')} /><input placeholder="Phone 07…" inputMode="tel" value={f.gPhone} onChange={set('gPhone')} /></div>
        <select value={f.gRel} onChange={set('gRel')}>{['Parent', 'Mother', 'Father', 'Guardian', 'Sponsor', 'Next of kin'].map((x) => <option key={x}>{x}</option>)}</select>
        <Msg msg={msg} /><Btn loading={busy} type="submit">Save</Btn>
      </form>
    </Sheet>
  );
}
function ImportSheet({ onClose, onDone }) {
  const [text, setText] = useState(''); const { busy, msg, run } = useRun();
  const rows = text.split('\n').map((l) => l.split(/\t|,/).map((x) => x.trim())).filter((x) => x[0]?.length > 1 && !/^name$/i.test(x[0]));
  return (
    <Sheet title="Import a list" onClose={onClose}>
      <p className="small muted">Paste from Excel or type one per line: <b>Name, Admission no., Class, Parent name, Parent phone</b>. New classes are made for you.</p>
      <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Brian Kamau, ADM001, Grade 4 East, Mary Kamau, 0712345678\nCynthia Atieno, ADM002, Grade 5 East, Otieno, 0722000111'} />
      <span className="small muted">{rows.length} rows ready</span>
      <Msg msg={msg} />
      <Btn loading={busy} disabled={!rows.length} onClick={() => run(async () => { const r = await api('/ims/people/import', { method: 'POST', body: { rows: rows.map(([name, refNo, className, guardianName, guardianPhone]) => ({ name, refNo: refNo || undefined, className: className || undefined, guardianName: guardianName || undefined, guardianPhone: guardianPhone || undefined })) } }); setTimeout(onDone, 900); return r; }, (r) => `Added ${r.added}${r.skipped ? `, skipped ${r.skipped} already on the list` : ''}`)}>Import {rows.length}</Btn>
    </Sheet>
  );
}
export function Person() {
  const { id } = useParams();
  const o = useInst().data;
  const d = useAsync(() => api(`/ims/people/${id}`), [id]);
  const rc = useAsync(() => api(`/ims/reportcard/${id}`).catch(() => null), [id]);
  const [tab, setTab] = useState('info'); const [sheet, setSheet] = useState(null);
  const x = d.data; const p = x?.person;
  if (!p) return <Page title="…" back="/inst/people">{d.error ? <Alert>{d.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  const tabs = [['info', 'Profile'], ...(x.showMoney ? [['fees', 'Fees']] : []), ['results', 'Results'], ['gate', 'Attendance'], ...(can(o, 'kyc') ? [['kyc', 'KYC']] : [])];
  return (
    <Page title={p.name} subtitle={[p.refNo, p.className].filter(Boolean).join(' · ')} back="/inst/people">
      <section className="person-head">
        <span className="ph-face">{p.photo ? <img src={p.photo} alt="" /> : <Face p={p} size={72} />}</span>
        <div className="grow"><b>{p.name}</b><span className="small">{[p.refNo, p.className].filter(Boolean).join(' · ')}</span>
          <div className="row gap wrap"><span className={`pill ${p.inside ? 'pill-ok' : 'pill-muted'}`}>{p.inside ? 'In now' : 'Out'}</span>{p.kycStatus !== 'none' && <span className={`pill ${p.kycStatus === 'verified' ? 'pill-ok' : 'pill-wait'}`}>KYC {p.kycStatus}</span>}
            {x.showMoney && <span className={`pill ${p.balance > 0 ? 'pill-wait' : 'pill-ok'}`}>{p.balance > 0 ? `Owes ${kes(p.balance)}` : 'Fees paid'}</span>}</div></div>
        <button type="button" className="qr-sm" onClick={() => setSheet('qr')} aria-label="Show ID QR"><QrImage value={p.qr} size={64} /></button>
      </section>
      <div className="seg seg-sm">{tabs.map(([k, t]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t}</button>)}</div>
      {tab === 'info' && <>
        <section className="inst-sec"><div className="sec-h"><h3>Parents & guardians</h3>{can(o, 'people_edit') && <button type="button" className="link small" onClick={() => setSheet('guardian')}>+ Add</button>}</div>
          {x.guardians.map((g) => <div key={g.id} className="g-row"><Icon name="user" size={16} /><span className="grow"><b>{g.name}</b> <span className="small muted">{g.relation} · +{g.phone}</span></span>{g.invited_at && <span className="small ok-text">Portal sent</span>}</div>)}
          {!x.guardians.length && <span className="small muted">None yet — add one so they get gate WhatsApp and the portal.</span>}
        </section>
        <dl className="offer-dl">{p.gender && <div><dt>Gender</dt><dd>{p.gender === 'F' ? 'Female' : p.gender === 'M' ? 'Male' : '—'}</dd></div>}{p.dob && <div><dt>Born</dt><dd>{fmtDay(p.dob)}</dd></div>}{p.idNumber && <div><dt>ID / birth cert.</dt><dd>{p.idNumber}</dd></div>}</dl>
      </>}
      {tab === 'fees' && <FeesFor p={p} x={x} o={o} onDone={d.reload} />}
      {tab === 'results' && (rc.data?.subjects?.length ? <ReportCard rc={rc.data} /> : <div className="empty-card"><Icon name="chart" size={26} /><b>No marks this term yet</b></div>)}
      {tab === 'gate' && <div className="act-list">{x.gate.map((g, i) => <div key={i} className="gate-mini"><span className={`dir ${g.direction}`}>{g.direction === 'in' ? 'IN' : 'OUT'}</span><span className="grow">{fmtDate(g.at)}</span><b className="small">{new Date(g.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</b></div>)}{!x.gate.length && <span className="small muted">No gate scans yet.</span>}</div>}
      {tab === 'kyc' && <><LearnerIds id={p.id} /><KycPanel p={p} onDone={d.reload} /></>}
      {sheet === 'guardian' && <GuardianSheet p={p} onClose={() => setSheet(null)} onDone={() => { setSheet(null); d.reload(); }} />}
      {sheet === 'qr' && <Sheet title="ID QR" onClose={() => setSheet(null)}><div className="center stack"><QrImage value={p.qr} size={220} /><b>{p.name}</b><span className="small muted">Scan at the gate and canteen</span></div></Sheet>}
    </Page>
  );
}
function FeesFor({ p, x, o, onDone }) {
  const [amt, setAmt] = useState(''); const [phone, setPhone] = useState(x.guardians[0]?.phone ? '0' + String(x.guardians[0].phone).slice(3) : '');
  const { busy, msg, run } = useRun();
  return (<>
    <section className="fee-card"><span>Balance</span><b>{kes(Math.max(0, p.balance))}</b>{p.balance < 0 && <small>{kes(-p.balance)} paid ahead</small>}</section>
    {can(o, 'fees', 'cash') && <section className="inst-sec stack"><h3>Collect</h3>
      <input type="number" inputMode="decimal" placeholder="Amount" value={amt} onChange={(e) => setAmt(e.target.value)} />
      <div className="row gap"><Btn className="grow" loading={busy} disabled={!(Number(amt) > 0)} onClick={() => run(async () => { await api('/ims/fees/cash', { method: 'POST', body: { personId: p.id, amount: Number(amt) } }); setAmt(''); onDone(); }, 'Cash received — parents got a WhatsApp receipt')}><Icon name="cash" size={16} /> Cash received</Btn></div>
      {can(o, 'fees') && <div className="row gap"><input className="grow" inputMode="tel" placeholder="Parent phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
        <Btn variant="ghost" loading={busy} disabled={!(Number(amt) > 0) || phone.length < 9} onClick={() => run(async () => { await api('/ims/fees/prompt', { method: 'POST', body: { personId: p.id, phone, amount: Number(amt) } }); setTimeout(onDone, 4000); }, 'M-Pesa prompt sent — it lands in your institution wallet')}>Send prompt</Btn></div>}
      <Msg msg={msg} />
    </section>}
    <section className="inst-sec"><h3>Charges</h3>{x.charges.map((c) => <div key={c.id} className="list-row"><span className="small">{c.name} <span className="muted">· {c.term}</span></span><b>{kes(c.amount)}</b></div>)}</section>
    <section className="inst-sec"><h3>Payments</h3>{x.receipts.map((r) => <div key={r.id} className="list-row"><span className="small">{fmtDate(r.created_at)} · {r.method === 'olefi' ? 'M-Pesa' : r.method} {r.ref}{r.by ? ` · ${r.by}` : ''}</span><b className="ok-text">{kes(r.amount)}</b></div>)}{!x.receipts.length && <span className="small muted">No payments yet.</span>}</section>
  </>);
}
function ReportCard({ rc }) {
  return (
    <section className="report">
      <div className="report-mean"><b>{rc.mean}%</b><span className={`grade g${rc.grade}`}>{rc.grade}</span><small>{rc.label ? `${rc.label} · ` : ''}{rc.term} mean{rc.maxPoints ? ` · ${rc.points}/${rc.maxPoints} pts` : ''}</small></div>
      {rc.subjects.map((s) => <div key={s.subject} className="rep-row"><span className="grow">{s.subject}</span><span className="rep-bar"><i style={{ width: `${s.pct}%` }} /></span><b>{s.pct}</b><span className={`grade g${s.grade}`}>{s.grade}</span></div>)}
    </section>
  );
}
function GuardianSheet({ p, onClose, onDone }) {
  const [f, setF] = useState({ name: '', phone: '', relation: 'Parent' }); const { busy, msg, run } = useRun();
  return <Sheet title={`Parent / guardian of ${p.name}`} onClose={onClose}><div className="stack">
    <input placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><input placeholder="Phone 07…" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
    <select value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })}>{['Parent', 'Mother', 'Father', 'Guardian', 'Sponsor', 'Next of kin'].map((x) => <option key={x}>{x}</option>)}</select>
    <p className="small muted">They get a WhatsApp message with the portal link, and a WhatsApp message each time {p.name} goes in or out.</p>
    <Msg msg={msg} /><Btn loading={busy} onClick={() => run(async () => { await api(`/ims/people/${p.id}/guardians`, { method: 'POST', body: f }); onDone(); })}>Save & send portal link</Btn></div></Sheet>;
}
function KycPanel({ p, onDone }) {
  const [f, setF] = useState({ idNumber: p.idNumber || '', docType: p.kyc?.docType || 'Birth certificate', note: '' }); const { busy, msg, run } = useRun();
  const save = (status) => run(async () => { await api(`/ims/people/${p.id}/kyc`, { method: 'POST', body: { status, ...f } }); onDone(); }, `Marked ${status}`);
  return <section className="inst-sec stack">
    <span className={`pill ${p.kycStatus === 'verified' ? 'pill-ok' : 'pill-wait'}`}>Now: {p.kycStatus}</span>
    {p.kyc?.checkedBy && <span className="small muted">Checked by {p.kyc.checkedBy} · {fmtDate(p.kyc.checkedAt)}</span>}
    <select value={f.docType} onChange={(e) => setF({ ...f, docType: e.target.value })}>{['Birth certificate', 'National ID', 'Passport', 'NEMIS / UPI', 'Alien ID', 'Other'].map((x) => <option key={x}>{x}</option>)}</select>
    <input placeholder="Document number" value={f.idNumber} onChange={(e) => setF({ ...f, idNumber: e.target.value })} />
    <input placeholder="Note (optional)" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
    <Msg msg={msg} />
    <div className="row gap"><Btn className="grow" loading={busy} onClick={() => save('verified')}>Verified</Btn><Btn className="grow" variant="ghost" onClick={() => save('pending')}>Pending</Btn><Btn className="grow" variant="ghost" onClick={() => save('rejected')}>Rejected</Btn></div>
  </section>;
}

// ===================================================================== classes, subjects, who teaches what
export function Classes() {
  const o = useInst().data;
  const cl = useAsync(() => api('/ims/classes'), []); const su = useAsync(() => api('/ims/subjects'), []);
  const as = useAsync(() => api('/ims/assignments'), []); const te = useAsync(() => api('/ims/teachers'), []);
  const [nc, setNc] = useState({ name: '', classTeacherId: '' }); const [ns, setNs] = useState('');
  const [na, setNa] = useState({ classId: '', subjectId: '', teacherId: '', perWeek: 5 });
  const { busy, msg, run } = useRun(); const edit = can(o, 'timetable');
  const byClass = useMemo(() => { const m = {}; for (const a of as.data?.items || []) (m[a.class] ||= []).push(a); return m; }, [as.data]);
  return (
    <Page title="Classes & subjects" back="/inst">
      <Msg msg={msg} />
      <section className="inst-sec"><h3><Icon name="layers" size={18} /> Classes</h3>
        <div className="class-grid">{(cl.data?.items || []).map((c) => <div key={c.id} className="class-card"><b>{c.name}</b><span className="small muted">{c.size} {o?.word || 'students'}</span><span className="small">{c.class_teacher || 'No class teacher'}</span></div>)}</div>
        {(edit || can(o, 'people_edit')) && <div className="row gap"><input className="grow" placeholder="New class e.g. Grade 4 East" value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} />
          <select value={nc.classTeacherId} onChange={(e) => setNc({ ...nc, classTeacherId: e.target.value })} aria-label="Class teacher"><option value="">Class teacher</option>{(te.data?.items || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <Btn loading={busy} disabled={!nc.name} onClick={() => run(async () => { await api('/ims/classes', { method: 'POST', body: { name: nc.name, classTeacherId: nc.classTeacherId || null } }); setNc({ name: '', classTeacherId: '' }); cl.reload(); })}>Add</Btn></div>}
      </section>
      <section className="inst-sec"><h3><Icon name="book" size={18} /> Subjects</h3>
        <div className="chips">{(su.data?.items || []).map((s) => <span key={s.id} className="chip subj" style={{ '--s': s.color }}>{s.name}</span>)}</div>
        {edit && <div className="row gap"><input className="grow" placeholder="Add: Maths, English, Kiswahili…" value={ns} onChange={(e) => setNs(e.target.value)} />
          <Btn loading={busy} disabled={!ns.trim()} onClick={() => run(async () => { await api('/ims/subjects', { method: 'POST', body: { names: ns.split(',').map((x) => x.trim()).filter((x) => x.length > 1) } }); setNs(''); su.reload(); })}>Add</Btn></div>}
      </section>
      <section className="inst-sec"><h3><Icon name="users" size={18} /> Who teaches what</h3>
        <p className="small muted">This drives the timetable: each class, its subjects, the teacher and lessons a week.</p>
        {Object.entries(byClass).map(([c, list]) => <div key={c} className="wtw"><b className="small">{c}</b>{list.map((a) => <div key={a.id} className="wtw-row"><span className="dot" style={{ background: a.color }} /><span className="grow">{a.subject}</span><span className="small muted">{a.teacher || 'No teacher'}</span><span className="small">{a.per_week}/wk</span>{edit && <button type="button" className="link small danger" onClick={() => run(async () => { await api(`/ims/assignments/${a.id}`, { method: 'DELETE' }); as.reload(); })} aria-label="Remove">✕</button>}</div>)}</div>)}
        {edit && <div className="stack wtw-add">
          <div className="grid-2"><select value={na.classId} onChange={(e) => setNa({ ...na, classId: e.target.value })}><option value="">Class</option>{(cl.data?.items || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <select value={na.subjectId} onChange={(e) => setNa({ ...na, subjectId: e.target.value })}><option value="">Subject</option>{(su.data?.items || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          <div className="grid-2"><select value={na.teacherId} onChange={(e) => setNa({ ...na, teacherId: e.target.value })}><option value="">Teacher</option>{(te.data?.items || []).map((t) => <option key={t.id} value={t.id}>{t.name}{t.role_label ? ` · ${t.role_label}` : ''}</option>)}</select>
            <input type="number" min={1} max={20} value={na.perWeek} onChange={(e) => setNa({ ...na, perWeek: Number(e.target.value) })} aria-label="Lessons a week" /></div>
          <Btn loading={busy} disabled={!na.classId || !na.subjectId} onClick={() => run(async () => { await api('/ims/assignments', { method: 'PUT', body: { ...na, teacherId: na.teacherId || null } }); as.reload(); })}>Save</Btn></div>}
      </section>
    </Page>
  );
}

// ===================================================================== timetable
export function Timetable() {
  const o = useInst().data; const { user } = useAuth(); const [sp] = useSearchParams();
  const me = sp.get('me') === '1' || (o && !can(o, 'timetable', 'people_edit'));
  const cl = useAsync(() => api('/ims/classes'), []); const te = useAsync(() => api('/ims/teachers'), []); const su = useAsync(() => api('/ims/subjects'), []);
  const [view, setView] = useState({ by: 'class', id: '' });
  useEffect(() => { if (me) setView({ by: 'me', id: '' }); else if (!view.id && cl.data?.items?.[0]) setView({ by: 'class', id: cl.data.items[0].id }); }, [me, cl.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const qs = view.by === 'me' ? 'me=1' : view.by === 'teacher' ? `teacher=${view.id}` : view.id ? `class=${view.id}` : '';
  const tt = useAsync(() => (qs ? api(`/ims/timetable?${qs}`) : Promise.resolve(null)), [qs]);
  const clashes = useAsync(() => api('/ims/timetable/clashes'), [tt.data]);
  const [day, setDay] = useState(Math.min(dow(), 5)); const [sheet, setSheet] = useState(null);
  const { busy, msg, run } = useRun(); const edit = can(o, 'timetable');
  const periods = tt.data?.periods || []; const days = [...new Set(periods.map((p) => p.day))];
  const cellAt = (pid) => (tt.data?.cells || []).filter((c) => c.period_id === pid);
  const gen = () => run(async () => { const r = await api('/ims/timetable/generate', { method: 'POST', body: { keepLocked: true } }); tt.reload(); return r; }, (r) => `Placed ${r.placed} lessons${r.unplaced.length ? ` · couldn’t fit: ${r.unplaced.map((u) => `${u.what} ×${u.n}`).join(', ')}` : ' · no clashes'}`);
  return (
    <Page title="Timetable" back="/inst">
      {edit && <div className="row gap"><button type="button" className="btn btn-ghost grow" onClick={() => setSheet('bells')}><Icon name="clock" size={16} /> Bells & breaks</button><Btn className="grow" loading={busy} onClick={gen}><Icon name="sparkle" size={16} /> Auto-make</Btn><button type="button" className="btn btn-ghost" onClick={() => window.print()} aria-label="Print this timetable"><Icon name="doc" size={16} /> Print</button><Link to="/inst/timetable/versions" className="btn btn-ghost"><Icon name="layers" size={16} /> Versions & clashes</Link></div>}
      <Msg msg={msg} />
      {clashes.data?.items?.length > 0 && <Alert>{clashes.data.items.length} clash(es): {clashes.data.items.map((c) => `${c.kind === 'room' ? `Room ${c.room}` : c.teacher} ${DAYS[c.day]} ${t5(c.starts)} (${c.classes})`).join('; ')}</Alert>}
      <div className="chips scroll">
        <button type="button" className={`chip ${view.by === 'me' ? 'on' : ''}`} onClick={() => setView({ by: 'me', id: user?.id })}>Mine</button>
        {!me && (cl.data?.items || []).map((c) => <button key={c.id} type="button" className={`chip ${view.by === 'class' && view.id === c.id ? 'on' : ''}`} onClick={() => setView({ by: 'class', id: c.id })}>{c.name}</button>)}
        {!me && <select className="chip-select" value={view.by === 'teacher' ? view.id : ''} onChange={(e) => e.target.value && setView({ by: 'teacher', id: e.target.value })} aria-label="Teacher"><option value="">Teacher…</option>{(te.data?.items || []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}
      </div>
      {!periods.length && <div className="empty-card"><Icon name="clock" size={28} /><b>No bell schedule yet</b>{edit && <span className="small">Set the days, lesson length and breaks, then tap Auto-make.</span>}</div>}
      {periods.length > 0 && <>
        <div className="seg day-seg">{days.map((d) => <button key={d} type="button" className={day === d ? 'on' : ''} onClick={() => setDay(d)}>{DAYS[d]}</button>)}</div>
        <div className="tt-list">{periods.filter((p) => p.day === day).map((p) => {
          const cells = cellAt(p.id);
          if (p.kind !== 'lesson') return <div key={p.id} className="tt-break"><span>{t5(p.starts)}</span><b>{p.label}</b></div>;
          return <button key={p.id} type="button" className={`tt-slot ${cells.length ? '' : 'free'}`} disabled={!edit || view.by !== 'class'} onClick={() => setSheet({ period: p, cell: cells[0] })} style={{ '--s': cells[0]?.color || 'var(--line)' }}>
            <span className="tt-time">{t5(p.starts)}<small>{t5(p.ends)}</small></span>
            {cells.length ? <span className="grow">{cells.map((c) => <span key={c.id} className="tt-cell"><b>{c.subject}</b><small>{view.by === 'class' ? c.teacher || 'No teacher' : c.class}{c.room ? ` · ${c.room}` : ''}{c.locked ? ' · 🔒' : ''}</small></span>)}</span> : <span className="grow muted small">Free</span>}
          </button>;
        })}</div>
        {/* full week for wide screens */}
        <div className="tt-week">
          <table><thead><tr><th />{days.map((d) => <th key={d}>{DAYS[d]}</th>)}</tr></thead>
            <tbody>{[...new Set(periods.map((p) => p.idx))].map((idx) => { const row = periods.filter((p) => p.idx === idx); const first = row[0];
              return <tr key={idx} className={first.kind !== 'lesson' ? 'brk' : ''}><th>{t5(first.starts)}</th>{days.map((d) => { const p = row.find((x) => x.day === d); if (!p) return <td key={d} />; if (p.kind !== 'lesson') return <td key={d} className="brk">{p.label}</td>;
                const c = cellAt(p.id)[0]; return <td key={d} style={{ '--s': c?.color || 'transparent' }} className={c ? 'has' : ''} onClick={() => edit && view.by === 'class' && setSheet({ period: p, cell: c })}>{c ? <><b>{c.subject}</b><small>{view.by === 'class' ? c.teacher : c.class}</small></> : ''}</td>; })}</tr>; })}</tbody></table>
        </div>
      </>}
      {sheet === 'bells' && <BellsSheet onClose={() => setSheet(null)} onDone={() => { setSheet(null); tt.reload(); }} />}
      {sheet?.period && <CellSheet p={sheet.period} cell={sheet.cell} classId={view.id} subjects={su.data?.items || []} teachers={te.data?.items || []} onClose={() => setSheet(null)} onDone={() => { setSheet(null); tt.reload(); }} />}
    </Page>
  );
}
function BellsSheet({ onClose, onDone }) {
  const [f, setF] = useState({ days: [1, 2, 3, 4, 5], start: '08:00', minutes: 40, lessons: 8, breaks: [{ after: 2, minutes: 20, label: 'Break' }, { after: 5, minutes: 40, label: 'Lunch' }] });
  const { busy, msg, run } = useRun();
  return <Sheet title="Bells & breaks" onClose={onClose}><div className="stack">
    <span className="small muted">School days</span>
    <div className="chips">{[1, 2, 3, 4, 5, 6].map((d) => <button key={d} type="button" className={`chip ${f.days.includes(d) ? 'on' : ''}`} onClick={() => setF({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() })}>{DAYS[d]}</button>)}</div>
    <div className="grid-2"><Field label="First lesson"><input type="time" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field><Field label="Minutes per lesson"><input type="number" value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })} /></Field></div>
    <Field label="Lessons a day"><input type="number" min={1} max={14} value={f.lessons} onChange={(e) => setF({ ...f, lessons: Number(e.target.value) })} /></Field>
    {f.breaks.map((b, i) => <div key={i} className="row gap"><input className="grow" value={b.label} onChange={(e) => setF({ ...f, breaks: f.breaks.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
      <span className="small">after</span><input style={{ width: 56 }} type="number" value={b.after} onChange={(e) => setF({ ...f, breaks: f.breaks.map((x, j) => (j === i ? { ...x, after: Number(e.target.value) } : x)) })} />
      <input style={{ width: 64 }} type="number" value={b.minutes} onChange={(e) => setF({ ...f, breaks: f.breaks.map((x, j) => (j === i ? { ...x, minutes: Number(e.target.value) } : x)) })} /><span className="small">min</span></div>)}
    <button type="button" className="link small" onClick={() => setF({ ...f, breaks: [...f.breaks, { after: 6, minutes: 15, label: 'Games' }] })}>+ Add a break</button>
    <p className="small muted">Saving makes a new bell schedule; lessons already placed are cleared.</p>
    <Msg msg={msg} /><Btn loading={busy} onClick={() => run(async () => { await api('/ims/periods', { method: 'PUT', body: f }); onDone(); })}>Save bells</Btn></div></Sheet>;
}
function CellSheet({ p, cell, classId, subjects, teachers, onClose, onDone }) {
  const [f, setF] = useState({ subjectId: cell?.subject_id || '', teacherId: cell?.teacher_id || '', room: cell?.room || '', locked: !!cell?.locked });
  const { busy, msg, run } = useRun();
  const save = (force) => run(async () => { await api('/ims/timetable/cell', { method: 'PUT', body: { classId, periodId: p.id, subjectId: f.subjectId || null, teacherId: f.teacherId || undefined, room: f.room, locked: f.locked, force } }); onDone(); });
  return <Sheet title={`${DAYS[p.day]} ${t5(p.starts)}–${t5(p.ends)}`} onClose={onClose}><div className="stack">
    <select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })}><option value="">Free period</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
    <select value={f.teacherId} onChange={(e) => setF({ ...f, teacherId: e.target.value })}><option value="">Teacher from “who teaches what”</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
    <input placeholder="Room (optional)" value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} />
    <label className="perm"><input type="checkbox" checked={f.locked} onChange={(e) => setF({ ...f, locked: e.target.checked })} /><span>Lock — Auto-make keeps this lesson</span></label>
    <Msg msg={msg} /><Btn loading={busy} onClick={() => save(false)}>Save</Btn>
    {msg.err?.startsWith('Clash') && <button type="button" className="link small danger" onClick={() => save(true)}>Save anyway</button>}</div></Sheet>;
}

// ===================================================================== lessons
export function Lessons() {
  const o = useInst().data;
  const [qp] = useSearchParams();
  const tt = useAsync(() => api('/ims/timetable?me=1'), []); const cl = useAsync(() => api('/ims/classes'), []); const su = useAsync(() => api('/ims/subjects'), []);
  const list = useAsync(() => api(`/ims/lessons${can(o, 'timetable') ? '' : '?mine=1'}`), [o?.role]);
  const [f, setF] = useState({ classId: qp.get('class') || '', subjectId: qp.get('subject') || '', periodId: qp.get('period') || '', date: today(), topic: '', homework: '', status: 'taught' });
  const { busy, msg, run } = useRun();
  const mine = [...new Set((tt.data?.cells || []).map((c) => c.class_id))];
  const classes = (cl.data?.items || []).filter((c) => can(o, 'timetable') || mine.includes(c.id) || !mine.length);
  return (
    <Page title="Lessons" back="/inst">
      {can(o, 'lessons') && <section className="inst-sec stack"><h3><Icon name="book" size={18} /> Log a lesson</h3>
        <div className="grid-2"><select value={f.classId} onChange={(e) => setF({ ...f, classId: e.target.value })}><option value="">Class</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })}><option value="">Subject</option>{(su.data?.items || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
        <input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
        <input placeholder="Topic taught" value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} />
        <input placeholder="Homework (parents see it in the portal)" value={f.homework} onChange={(e) => setF({ ...f, homework: e.target.value })} />
        <div className="seg">{[['taught', 'Taught'], ['planned', 'Planned'], ['missed', 'Missed']].map(([k, t]) => <button key={k} type="button" className={f.status === k ? 'on' : ''} onClick={() => setF({ ...f, status: k })}>{t}</button>)}</div>
        <Msg msg={msg} />
        <Btn loading={busy} disabled={!f.classId || f.topic.length < 2} onClick={() => run(async () => { await api('/ims/lessons', { method: 'POST', body: { ...f, subjectId: f.subjectId || null, periodId: f.periodId || null, homework: f.homework || undefined } }); setF({ ...f, topic: '', homework: '' }); list.reload(); }, 'Saved')}>Save lesson</Btn>
      </section>}
      <div className="act-list">{(list.data?.items || []).map((l) => <div key={l.id} className="lesson-row" style={{ '--s': l.color || '#2563EB' }}><div className="grow"><b>{l.topic}</b><span className="small muted">{l.subject || 'Lesson'} · {l.class} · {fmtDay(l.on_date)} · {l.teacher}</span>{l.homework && <span className="small">Homework: {l.homework}</span>}</div><span className={`pill pill-${l.status === 'taught' ? 'ok' : l.status === 'missed' ? 'bad' : 'wait'}`}>{l.status}</span></div>)}
        {list.data && !list.data.items.length && <span className="small muted">No lessons logged yet.</span>}</div>
    </Page>
  );
}

// ===================================================================== shifts
export function Shifts() {
  const o = useInst().data;
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); });
  const d = useAsync(() => api(`/ims/shifts?from=${from}`), [from]); const te = useAsync(() => api('/ims/teachers'), []);
  const [pick, setPick] = useState(''); const [ns, setNs] = useState({ name: '', starts: '06:00', ends: '14:00' });
  const { busy, msg, run } = useRun(); const edit = can(o, 'shifts');
  const dates = Array.from({ length: 7 }, (_, i) => { const x = new Date(from); x.setDate(x.getDate() + i); return x.toISOString().slice(0, 10); });
  const shifts = d.data?.shifts || []; const roster = d.data?.roster || [];
  const shiftById = Object.fromEntries(shifts.map((s) => [s.id, s]));
  const toggle = (u, dt) => { if (!edit || !pick) return; const on = !roster.some((r) => r.user_id === u && r.on_date === dt && r.shift_id === pick); run(async () => { await api('/ims/roster', { method: 'PUT', body: { shiftId: pick, userId: u, date: dt, on } }); d.reload(); }); };
  const move = (n) => { const x = new Date(from); x.setDate(x.getDate() + n * 7); setFrom(x.toISOString().slice(0, 10)); };
  return (
    <Page title="Shifts" back="/inst">
      <div className="chips">{shifts.map((s) => <button key={s.id} type="button" className={`chip shift ${pick === s.id ? 'on' : ''}`} style={{ '--s': s.color }} onClick={() => setPick(pick === s.id ? '' : s.id)}>{s.name} <small>{t5(s.starts)}–{t5(s.ends)}</small></button>)}</div>
      {edit && <div className="shift-add"><input placeholder="New shift e.g. Night guard" value={ns.name} onChange={(e) => setNs({ ...ns, name: e.target.value })} />
        <div className="row gap"><input type="time" aria-label="Starts" value={ns.starts} onChange={(e) => setNs({ ...ns, starts: e.target.value })} /><span className="small">to</span><input type="time" aria-label="Ends" value={ns.ends} onChange={(e) => setNs({ ...ns, ends: e.target.value })} />
        <Btn loading={busy} disabled={ns.name.length < 2} onClick={() => run(async () => { await api('/ims/shifts', { method: 'POST', body: ns }); setNs({ ...ns, name: '' }); d.reload(); })}>Add</Btn></div></div>}
      {edit && <p className="small muted">{pick ? `Tap a box to put someone on “${shiftById[pick]?.name}”, tap again to take them off.` : 'Pick a shift above, then tap boxes in the week.'}</p>}
      <Msg msg={msg} />
      <div className="row-between"><button type="button" className="link" onClick={() => move(-1)}>‹ Week before</button><b className="small">{fmtDay(dates[0])} – {fmtDay(dates[6])}</b><button type="button" className="link" onClick={() => move(1)}>Next ›</button></div>
      <div className="roster"><table><thead><tr><th>Staff</th>{dates.map((dt) => <th key={dt}>{DAYS[((new Date(dt).getDay() + 6) % 7) + 1]}<small>{dt.slice(8)}</small></th>)}</tr></thead>
        <tbody>{(te.data?.items || []).map((u) => <tr key={u.id}><th>{u.name}<small>{u.role_label}</small></th>{dates.map((dt) => { const on = roster.filter((r) => r.user_id === u.id && r.on_date === dt); return <td key={dt} className={pick && edit ? 'tap' : ''} onClick={() => toggle(u.id, dt)}>{on.map((r) => <span key={r.id} className="sh-pill" style={{ '--s': shiftById[r.shift_id]?.color }}>{shiftById[r.shift_id]?.name?.split(' ')[0]}</span>)}</td>; })}</tr>)}</tbody></table></div>
    </Page>
  );
}

// ===================================================================== fees
export function Fees() {
  const o = useInst().data;
  const [tab, setTab] = useState('balances'); const [cls, setCls] = useState(''); const [owing, setOwing] = useState(true);
  const b = useAsync(() => (can(o, 'fees') ? api(`/ims/fees/balances${cls ? `?class=${cls}` : ''}`) : Promise.resolve(null)), [cls, o?.role]);
  const it = useAsync(() => api('/ims/fees/items'), []); const cl = useAsync(() => api('/ims/classes'), []);
  const [nf, setNf] = useState({ classId: '', name: '', amount: '' }); const { busy, msg, run } = useRun();
  const items = (b.data?.items || []).filter((x) => !owing || x.balance > 0);
  const t = b.data?.totals;
  return (
    <Page title="Fees" subtitle={it.data?.term} back="/inst">
      {t && <section className="inst-money">
        <div className="im-card"><span>Billed</span><b>{kes(t.billed)}</b></div><div className="im-card ok"><span>Paid</span><b>{kes(t.paid)}</b><small>{t.billed ? Math.round(t.paid / t.billed * 100) : 0}% collected</small></div>
        <div className="im-card warn"><span>Owed</span><b>{kes(t.balance)}</b><small>{t.owing} owing</small></div></section>}
      <div className="seg">{[['balances', 'Balances'], ['structure', 'Fee structure']].map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      <Msg msg={msg} />
      {tab === 'balances' && <>
        <div className="chips scroll"><button type="button" className={`chip ${!cls ? 'on' : ''}`} onClick={() => setCls('')}>All classes</button>{(cl.data?.items || []).map((c) => <button key={c.id} type="button" className={`chip ${cls === c.id ? 'on' : ''}`} onClick={() => setCls(c.id)}>{c.name}</button>)}
          <button type="button" className={`chip ${owing ? 'on' : ''}`} onClick={() => setOwing(!owing)}>Owing only</button></div>
        <div className="people-list">{items.map((x) => <Link key={x.id} to={`/inst/people/${x.id}`} className="person-row"><Face p={x} size={40} /><span className="grow"><b>{x.name}</b><span className="small muted">{[x.ref_no, x.class].filter(Boolean).join(' · ')}</span>
          <span className="fee-bar"><i style={{ width: `${x.billed ? Math.min(100, x.paid / x.billed * 100) : 100}%` }} /></span></span><span className={`bal ${x.balance > 0 ? 'owe' : 'ok'}`}>{x.balance > 0 ? kes(x.balance) : 'Paid'}</span></Link>)}
          {b.data && !items.length && <div className="empty-card"><Icon name="check" size={26} /><b>Nobody owes fees here</b></div>}</div>
      </>}
      {tab === 'structure' && <>
        {(it.data?.items || []).map((f) => <div key={f.id} className="list-row"><span><b>{f.name}</b> <span className="small muted">· {f.class || 'Everyone'} · {f.term} · charged to {f.charged}</span></span><b>{kes(f.amount)}</b></div>)}
        {can(o, 'fees_manage') && <section className="inst-sec stack"><h3>Add a fee</h3>
          <select value={nf.classId} onChange={(e) => setNf({ ...nf, classId: e.target.value })}><option value="">Everyone</option>{(cl.data?.items || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <div className="grid-2"><input placeholder="e.g. Tuition, Lunch, Trip" value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} /><input type="number" placeholder="Amount" value={nf.amount} onChange={(e) => setNf({ ...nf, amount: e.target.value })} /></div>
          <Btn loading={busy} disabled={nf.name.length < 2 || !(Number(nf.amount) > 0)} onClick={() => run(async () => { const r = await api('/ims/fees/items', { method: 'POST', body: { classId: nf.classId || null, name: nf.name, amount: Number(nf.amount), apply: true } }); setNf({ classId: '', name: '', amount: '' }); it.reload(); b.reload(); return r; }, (r) => `Charged to ${r.charged} ${o?.word || 'students'}`)}>Add & charge everyone in it</Btn>
          <span className="small muted">New {o?.word || 'students'} joining the class get it automatically. Parents pay into your institution’s own Jamii Wallet.</span></section>}
      </>}
    </Page>
  );
}

// ===================================================================== cash book
const CATS_OUT = ['Food & kitchen', 'Stationery', 'Repairs', 'Transport & fuel', 'Electricity & water', 'Casual wages', 'Cleaning', 'Medical', 'Other'];
const CATS_IN = ['Donation', 'Sale', 'Hire of hall/bus', 'Uniform sales', 'Canteen', 'Other'];
export function Cashbook() {
  const o = useInst().data; const d = useAsync(() => api('/ims/cashbook'), []);
  const [f, setF] = useState({ kind: can(o, 'expenses') ? 'out' : 'in', category: '', amount: '', note: '' }); const { busy, msg, run } = useRun();
  const t = d.data?.totals; const cats = f.kind === 'out' ? CATS_OUT : CATS_IN;
  const max = Math.max(1, ...Object.values(d.data?.byCategory || {}));
  return (
    <Page title="Cash book" subtitle="Last 30 days" back="/inst">
      {t && <section className="cash-hero"><span>Cash in hand</span><b>{kes(t.cashInHand)}</b><small>fees in cash {kes(t.feesCash)} + other cash in {kes(t.in)} − expenses {kes(t.out)} · M-Pesa/bank fees {kes(t.feesOther)} (in your wallet)</small></section>}
      {(can(o, 'cash') || can(o, 'expenses')) && <section className="inst-sec stack">
        <div className="seg">{can(o, 'expenses') && <button type="button" className={f.kind === 'out' ? 'on' : ''} onClick={() => setF({ ...f, kind: 'out', category: '' })}>Expense paid</button>}{can(o, 'cash') && <button type="button" className={f.kind === 'in' ? 'on' : ''} onClick={() => setF({ ...f, kind: 'in', category: '' })}>Cash received</button>}</div>
        <div className="chips">{cats.map((c) => <button key={c} type="button" className={`chip ${f.category === c ? 'on' : ''}`} onClick={() => setF({ ...f, category: c })}>{c}</button>)}</div>
        <div className="grid-2"><input type="number" inputMode="decimal" placeholder="Amount" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /><input placeholder="Note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
        <Msg msg={msg} />
        <Btn loading={busy} disabled={!f.category || !(Number(f.amount) > 0)} onClick={() => run(async () => { await api('/ims/cashbook', { method: 'POST', body: { ...f, amount: Number(f.amount), note: f.note || undefined } }); setF({ ...f, amount: '', note: '' }); d.reload(); }, 'Recorded')}>Record</Btn>
        <span className="small muted">To pay a supplier or staff from the wallet, use Business → Pay suppliers or Payroll. Payouts go only from your institution’s own wallet.</span>
      </section>}
      {Object.keys(d.data?.byCategory || {}).length > 0 && <section className="inst-sec"><h3>Where cash went</h3>{Object.entries(d.data.byCategory).sort((a, b) => b[1] - a[1]).map(([c, v]) => <div key={c} className="rep-row"><span className="grow small">{c}</span><span className="rep-bar"><i style={{ width: `${v / max * 100}%` }} /></span><b className="small">{kes(v)}</b></div>)}</section>}
      <div className="act-list">{(d.data?.items || []).map((x) => <div key={x.id} className="list-row"><span className="small"><b>{x.category}</b> · {fmtDay(x.on_date)} · {x.by}{x.note ? ` · ${x.note}` : ''}</span><b className={x.kind === 'in' ? 'ok-text' : 'bad-text'}>{x.kind === 'in' ? '+' : '−'}{kes(x.amount)}</b></div>)}</div>
    </Page>
  );
}

// ===================================================================== gate
export function Gate() {
  const [dir, setDir] = useState('auto'); const [last, setLast] = useState(null); const [err, setErr] = useState(''); const [code, setCode] = useState('');
  const log = useAsync(() => api('/ims/gate/log'), [last]);
  const scan = async (c) => {
    setErr('');
    try { const r = await api('/ims/gate/scan', { method: 'POST', body: { code: c, direction: dir } }); setLast(r); feedback(true); }
    catch (e) { setErr(e.message); feedback(false); }
  };
  return (
    <Page title="Gate in / out" back="/inst" nav={false} action={<Link to="/inst/gatedesk" className="btn btn-small">Pick-up · leave-out · visitors</Link>}>
      <div className="seg">{[['auto', 'Auto'], ['in', 'In only'], ['out', 'Out only']].map(([k, t]) => <button key={k} type="button" className={dir === k ? 'on' : ''} onClick={() => setDir(k)}>{t}</button>)}</div>
      <div className="gate-scan"><QrScanner onScan={scan} cooldownMs={2500} /></div>
      <form className="row gap" onSubmit={(e) => { e.preventDefault(); if (code.trim()) { scan(code.trim()); setCode(''); } }}><input className="grow" placeholder="Or type admission number" value={code} onChange={(e) => setCode(e.target.value)} /><Btn type="submit" variant="ghost">Go</Btn></form>
      {err && <div className="gate-result bad"><Icon name="close" size={30} /><b>{err}</b></div>}
      {last && !err && <div className={`gate-result ${last.direction}`}>
        <span className="gr-face">{last.person?.photo ? <img src={last.person.photo} alt="" /> : <Face p={last.person || { name: last.name }} size={64} />}</span>
        <div className="grow"><span className="gr-dir">{last.direction === 'in' ? 'IN' : 'OUT'} · {new Date(last.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span>
          <b>{last.person?.name || last.name}</b><span className="small">{last.kind === 'staff' ? `Staff · ${last.role}` : [last.person?.className, last.person?.refNo].filter(Boolean).join(' · ')}</span>
          {last.notified > 0 && <span className="small">✓ {last.notified} parent{last.notified > 1 ? 's' : ''} told by WhatsApp</span>}
          {last.person?.feeBalance > 0 && <span className="small">Fee balance {kes(last.person.feeBalance)}</span>}</div>
      </div>}
      <div className="sec-h"><h3>Today</h3><span className="pill pill-ok">{log.data?.inside ?? 0} inside</span></div>
      <div className="act-list">{(log.data?.items || []).map((g) => <div key={g.id} className="gate-mini"><span className={`dir ${g.direction}`}>{g.direction === 'in' ? 'IN' : 'OUT'}</span><span className="grow"><b>{g.name}</b> <span className="small muted">{g.kind === 'staff' ? 'staff' : g.class || ''}</span></span><span className="small muted">{new Date(g.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</span></div>)}</div>
    </Page>
  );
}

// ===================================================================== canteen
/** Amount, scan the school card (or the parent's QR), the child types the PIN, done. */
export function Canteen() {
  const o = useInst().data, [amt, setAmt] = useState(''), [items, setItems] = useState(''), [step, setStep] = useState('amount'), [kid, setKid] = useState(null), [code, setCode] = useState(''), [res, setRes] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [typed, setTyped] = useState(''), [shops, setShops] = useState(false);
  const day = useAsync(() => api('/ims/canteen/today').catch(() => ({ items: [] })), [res]), total = (day.data?.items || []).filter((x) => x.kind === 'sale').reduce((n, x) => n + Number(x.amount), 0), settings = o?.settings || {};
  const key = (k) => setAmt((a) => (k === 'C' ? '' : k === '<' ? a.slice(0, -1) : `${a}${k}`.replace(/^0+(?=\d)/, '').slice(0, 6)));
  const reset = () => { setStep('amount'); setKid(null); setRes(null); setErr(''); setAmt(''); setItems(''); setTyped(''); };
  const look = async (c) => { setErr(''); setBusy(true); try { const k = await api(`/ims/canteen/look?code=${encodeURIComponent(c)}`); setKid(k); setCode(c); setStep('check'); feedback(true); } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(false); } };
  const sell = async (x = {}) => {
    setBusy(true); setErr('');
    try { const r = await api('/ims/canteen/sell', { method: 'POST', body: { code, amount: Number(amt), items: items || undefined, ...x } }); setRes(r); setStep('done'); if (!r.pocket) feedback(true); }
    catch (e) { feedback(false); setErr(e.message); if (['QR_LOCKED', 'PAUSED'].includes(e.code)) setStep('check'); } finally { setBusy(false); }
  };
  const card = kid?.card, over = card && Number(amt) > Math.min(card.leftToday, card.maxPerTxn), stop = card?.status === 'paused' ? 'The parent paused this card' : card?.locked ? 'Locked after wrong PINs. Try again in 30 minutes, or the parent gives a new PIN.' : over ? `Allowed now: ${kes(Math.min(card.leftToday, card.maxPerTxn))}` : '';
  return (
    <Page title="Canteen" subtitle={`Today ${kes(total)}`} back="/inst" nav={false} action={can(o, 'settings') && <button type="button" className="icon-btn" onClick={() => setShops(true)} aria-label="Canteen shops"><Icon name="settings" size={20} /></button>}>
      <div className="cn">
        <div className="cn-a"><span>KES</span><b>{amt || '0'}</b>{step !== 'amount' && step !== 'done' && <button type="button" onClick={() => setStep('amount')}>Change</button>}</div>
        {step === 'amount' && <>
          <input className="cn-w" placeholder="What? Tea, 2 mandazi" value={items} onChange={(e) => setItems(e.target.value)} aria-label="What is sold" />
          <div className="cn-q">{[10, 20, 50, 100].map((v) => <button key={v} type="button" onClick={() => setAmt(String(Number(amt || 0) + v))}>+{v}</button>)}</div>
          <div className="cn-k">{['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '<'].map((k) => <button key={k} type="button" onClick={() => key(k)} aria-label={k === '<' ? 'Remove the last number' : k === 'C' ? 'Clear' : k}>{k === '<' ? <Icon name="back" size={24} /> : k}</button>)}</div>
          <Btn className="btn-lg" disabled={!(Number(amt) > 0)} onClick={() => { setErr(''); setStep('scan'); }}><Icon name="scan" size={20} /> Scan {o?.word === 'students' ? 'the student' : 'the card'}</Btn></>}
        {step === 'scan' && <><div className="gate-scan"><QrScanner onScan={(c) => !busy && look(c)} /></div><form className="row gap" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) look(typed.trim()); }}><input className="grow" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Or type the admission number" aria-label="Admission number" /><Btn type="submit" loading={busy} disabled={typed.trim().length < 3}>Find</Btn></form><p className="muted small center">Scan the school card, or the QR the parent made.</p></>}
        {step === 'check' && kid && <section className="cn-c"><Face p={{ id: kid.id, name: kid.name, photo: kid.photo }} size={96} /><h2>{kid.name}</h2><p>{kid.className}</p>{card?.note && <p className="cn-n"><Icon name="alert" size={20} />{card.note}</p>}
          <div className="cn-s"><span><b>{kes(kid.balance)}</b>canteen account</span>{card && <span><b>{kes(card.leftToday)}</b>allowed today</span>}</div>
          {stop ? <Alert>{stop}</Alert> : card?.pin === 'pin' ? <Btn className="btn-lg" onClick={() => { setErr(''); setStep('pin'); }}>Ask for the PIN</Btn> : card?.pin === 'card' ? <Btn className="btn-lg" onClick={() => { setErr(''); setStep('pincard'); }}>Scan the PIN card</Btn> : <Btn className="btn-lg" loading={busy} onClick={() => sell()}>Take {kes(amt)}</Btn>}<button type="button" className="link" onClick={() => setStep('scan')}>Not this child</button></section>}
        {step === 'pin' && <section className="cn-c"><PinPad title={`${kid.name.split(' ')[0]}, type your PIN`} sub={`${kes(amt)}${items ? ` for ${items}` : ''}`} err={err} busy={busy} onPin={(pin) => sell({ pin })} onCancel={() => setStep('check')} /></section>}
        {step === 'pincard' && <><div className="gate-scan"><QrScanner onScan={(pinQr) => !busy && sell({ pinQr })} /></div><p className="center">Now scan the PIN card</p></>}
        {step === 'done' && res && <section className="cn-c">{res.pocket ? <Waiting look={paymentEnd(res.paymentId)} text={res.asks ? `Waiting for ${res.name.split(' ')[0]}’s parent to say yes` : 'Taking it from the parent'} okText={`${res.name.split(' ')[0]} paid ${kes(amt)}`} onOk={day.reload} onBack={() => { setRes(null); setStep('check'); }} /> : <div className="wt ok"><span className="wt-i"><Icon name="check" size={34} /></span><b>{res.name.split(' ')[0]} paid {kes(amt)}</b><small>{kes(res.balance)} left on the canteen account</small></div>}<Btn className="btn-lg" onClick={reset}>Next</Btn></section>}
        {err && step !== 'pin' && <Alert>{err}</Alert>}
      </div>
      {step === 'amount' && <div className="act-list">{(day.data?.items || []).slice(0, 30).map((x, i) => <div key={i} className="list-row"><span className="small">{new Date(x.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}, {x.name}{x.items ? `, ${x.items}` : ''}</span><b className={x.kind === 'sale' ? '' : 'ok-text'}>{x.kind === 'sale' ? '' : '+'}{kes(x.amount)}</b></div>)}</div>}
      {shops && <CanteenShops list={settings.canteenShops || []} onClose={() => setShops(false)} />}
    </Page>
  );
}
/** A canteen run by somebody else has its own till. Parents' "only at school" cards work there too. */
function CanteenShops({ list, onClose }) {
  const [tills, setTills] = useState(list), [t, setT] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), save = async (l) => { setBusy(true); setErr(''); try { const r = await api('/ims/canteen/shops', { method: 'PUT', body: { tills: l } }); setTills(r.shops); setT(''); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return <Sheet title="Other shops at the school" onClose={onClose}><div className="stack"><p>Does somebody else run the canteen with their own till? Add it. The pocket money that parents allow “only at school” then works there too, with the child’s PIN.</p>{tills.map((s) => <div key={s.id} className="row-between"><span><b>{s.name}</b><br /><small className="muted">{s.till}</small></span><Btn variant="ghost" className="btn-small" onClick={() => save(tills.filter((x) => x.id !== s.id).map((x) => x.till))}>Remove</Btn></div>)}
    <form className="row gap" onSubmit={(e) => { e.preventDefault(); save([...tills.map((x) => x.till), t]); }}><input className="grow" value={t} onChange={(e) => setT(e.target.value.toUpperCase())} placeholder="Till code" aria-label="Till code" /><Btn type="submit" loading={busy} disabled={t.length < 3}>Add</Btn></form><Alert>{err}</Alert></div></Sheet>;
}

// ===================================================================== exams
export function Exams() {
  const o = useInst().data;
  const cl = useAsync(() => api('/ims/classes'), []); const su = useAsync(() => api('/ims/subjects'), []); const tt = useAsync(() => api('/ims/timetable?me=1'), []);
  const [sel, setSel] = useState({ classId: '', subjectId: '', exam: 'Mid term', outOf: 100 });
  const sheet = useAsync(() => (sel.classId && sel.subjectId ? api(`/ims/marks?class=${sel.classId}&subject=${sel.subjectId}&exam=${encodeURIComponent(sel.exam)}`) : Promise.resolve(null)), [sel.classId, sel.subjectId, sel.exam]);
  const [scores, setScores] = useState({}); const { busy, msg, run } = useRun();
  useEffect(() => { if (sheet.data) setScores(Object.fromEntries(sheet.data.rows.map((r) => [r.id, r.score ?? '']))); }, [sheet.data]);
  const mine = new Set((tt.data?.cells || []).map((c) => c.class_id));
  const classes = (cl.data?.items || []).filter((c) => can(o, 'timetable', 'reports') || mine.has(c.id) || !mine.size);
  const filled = Object.values(scores).filter((v) => v !== '' && v != null);
  const mean = filled.length ? Math.round(filled.reduce((n, v) => n + Number(v), 0) / filled.length / sel.outOf * 100) : null;
  return (
    <Page title="Exams & results" subtitle={sheet.data?.term} back="/inst">
      <div className="grid-2"><select value={sel.classId} onChange={(e) => setSel({ ...sel, classId: e.target.value })}><option value="">Class</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select value={sel.subjectId} onChange={(e) => setSel({ ...sel, subjectId: e.target.value })}><option value="">Subject</option>{(su.data?.items || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      <div className="chips">{['Opener', 'Mid term', 'End term', 'CAT 1', 'CAT 2', 'Mock'].map((x) => <button key={x} type="button" className={`chip ${sel.exam === x ? 'on' : ''}`} onClick={() => setSel({ ...sel, exam: x })}>{x}</button>)}</div>
      {sheet.data && <>
        <div className="row-between"><span className="small muted">Out of <input className="mini-in" type="number" value={sel.outOf} onChange={(e) => setSel({ ...sel, outOf: Number(e.target.value) || 100 })} /></span>{mean != null && <b className="small">Class mean {mean}%</b>}</div>
        <div className="marks">{sheet.data.rows.map((r) => <label key={r.id} className="mark-row"><span className="grow"><b>{r.name}</b><small>{r.ref_no}</small></span>
          <input type="number" inputMode="decimal" min={0} max={sel.outOf} value={scores[r.id] ?? ''} onChange={(e) => setScores({ ...scores, [r.id]: e.target.value })} aria-label={`Score for ${r.name}`} /></label>)}</div>
        <Msg msg={msg} />
        {can(o, 'marks') && <Btn loading={busy} className="btn-lg" onClick={() => run(async () => api('/ims/marks', { method: 'PUT', body: { classId: sel.classId, subjectId: sel.subjectId, exam: sel.exam, rows: sheet.data.rows.map((r) => ({ personId: r.id, score: scores[r.id] === '' || scores[r.id] == null ? null : Number(scores[r.id]), outOf: sel.outOf })) } }), (r) => `Saved ${r.saved} marks — parents see them in the portal`)}>Save marks</Btn>}
      </>}
      {!sel.classId && <div className="empty-card"><Icon name="chart" size={26} /><b>Pick a class and subject</b><span className="small">Type marks; report cards and parents’ portal update by themselves.</span></div>}
    </Page>
  );
}

// ===================================================================== updates
export function Updates() {
  const o = useInst().data; const d = useAsync(() => api('/ims/updates'), []); const cl = useAsync(() => api('/ims/classes'), []);
  const [f, setF] = useState({ title: '', body: '', classId: '', sms: true }); const { busy, msg, run } = useRun();
  return (
    <Page title="Updates to parents" back="/inst">
      {can(o, 'announce') && <section className="inst-sec stack">
        <input placeholder="Title e.g. Half-term break" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <textarea rows={4} placeholder="Message" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} />
        <select value={f.classId} onChange={(e) => setF({ ...f, classId: e.target.value })}><option value="">All parents</option>{(cl.data?.items || []).map((c) => <option key={c.id} value={c.id}>{c.name} parents</option>)}</select>
        <label className="perm"><input type="checkbox" checked={f.sms} onChange={(e) => setF({ ...f, sms: e.target.checked })} /><span>Also send by WhatsApp</span></label>
        <Msg msg={msg} />
        <Btn loading={busy} disabled={f.title.length < 3 || f.body.length < 3} onClick={() => run(async () => { const r = await api('/ims/updates', { method: 'POST', body: { ...f, classId: f.classId || null } }); setF({ title: '', body: '', classId: '', sms: true }); d.reload(); return r; }, (r) => `Posted${r.sent ? ` · WhatsApp to ${r.sent} parents` : ''}`)}><Icon name="megaphone" size={16} /> Send update</Btn>
      </section>}
      {(d.data?.items || []).map((u) => <div key={u.id} className="upd card"><b>{u.title}</b><span>{u.body}</span><span className="small muted">{u.class || 'All parents'} · {u.by} · {fmtDate(u.created_at)}{u.sms ? ' · WhatsApp sent' : ''}</span></div>)}
    </Page>
  );
}

// ===================================================================== ID cards
export function IdCards() {
  const o = useInst().data; const { activeMerchant } = useAuth();
  const cl = useAsync(() => api('/ims/classes'), []);
  const [which, setWhich] = useState('');
  const d = useAsync(() => api(`/ims/idcards${which === 'staff' ? '?staff=1' : which ? `?class=${which}` : ''}`), [which]);
  const color = o?.color || activeMerchant?.branding?.color || '#1D4ED8';
  return (
    <Page title="ID cards" back="/inst">
      <div className="chips scroll no-print"><button type="button" className={`chip ${!which ? 'on' : ''}`} onClick={() => setWhich('')}>All {o?.word || 'students'}</button>
        {(cl.data?.items || []).map((c) => <button key={c.id} type="button" className={`chip ${which === c.id ? 'on' : ''}`} onClick={() => setWhich(c.id)}>{c.name}</button>)}
        {can(o, 'staff') && <button type="button" className={`chip ${which === 'staff' ? 'on' : ''}`} onClick={() => setWhich('staff')}>Staff</button>}</div>
      <button type="button" className="btn btn-primary no-print" onClick={() => window.print()}><Icon name="receipt" size={16} /> Print {d.data?.items?.length || 0} cards</button>
      <p className="small muted no-print">Cards are 85 × 54 mm. The QR is scanned at the gate and canteen; lost card? Print it again — the QR stays the same.</p>
      <div className="id-grid">{(d.data?.items || []).map((x) => (
        <div key={x.id} className="id-card" style={{ '--b': color }}>
          <div className="id-band"><b>{o?.name || activeMerchant?.business_name}</b><span>{x.kind === 'staff' ? 'STAFF' : (x.kind || 'student').toUpperCase()}</span></div>
          <div className="id-body"><span className="id-photo">{x.photo ? <img src={x.photo} alt="" /> : <Face p={x} size={52} />}</span>
            <div className="id-txt"><b>{x.name}</b><span>{x.sub}</span></div>
            <div className="id-qr"><QrImage value={x.qr} size={84} /></div></div>
        </div>))}</div>
    </Page>
  );
}