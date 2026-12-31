/**
 * v16 school desk: roll call, gate modes (ID / pick-up / leave-out / visitors), leave-out passes, admissions,
 * learner IDs & parent ID check (KEMIS UPI, birth-cert entry no., KNEC no.), student PIN, and the live activity feed.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { copyText, api, fmtDate, fmtDay } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Page, feedback, useAsync } from '../../components/ui.jsx';
import QrScanner from '../../components/QrScanner.jsx';

const today = () => new Date().toISOString().slice(0, 10);
const hm = (d) => new Date(d).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const KIND_IC = { gate: 'door', attendance: 'check', marks: 'chart', receipt: 'cash', canteen: 'coffee', exeat: 'key', achievement: 'star', discipline: 'shield', health: 'heart', library: 'book', homework: 'book', update: 'megaphone', pocket: 'wallet', pickup: 'family' };

export function RollCall() {
  const cls = useAsync(() => api('/ims/classes'), []);
  const [c, setC] = useState(''); const [date, setDate] = useState(today());
  const d = useAsync(() => (c ? api(`/ims/attendance?class=${c}&date=${date}`) : Promise.resolve(null)), [c, date]);
  const [st, setSt] = useState({}); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  useEffect(() => { if (cls.data?.items?.length && !c) setC(cls.data.items[0].id); }, [cls.data]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (d.data) setSt(Object.fromEntries(d.data.rows.map((r) => [r.id, r.status || (r.inside ? 'present' : 'absent')]))); }, [d.data]);
  const rows = d.data?.rows || [];
  const n = (k) => Object.values(st).filter((v) => v === k).length;
  const save = async () => { setBusy(true); try { const r = await api('/ims/attendance', { method: 'PUT', body: { classId: c, date, rows: rows.map((x) => ({ personId: x.id, status: st[x.id] || 'present' })) } }); setMsg(`Saved. ${r.absent} parent${r.absent === 1 ? '' : 's'} told in Jamii.`); feedback(true); } catch (e) { setMsg(e.message); } finally { setBusy(false); } };
  return (
    <Page title="Roll call" subtitle="Absent → the parent gets a notice in Jamii" back="/inst">
      <div className="row gap"><select aria-label="Class" className="grow" value={c} onChange={(e) => setC(e.target.value)}>{(cls.data?.items || []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select><input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} /></div>
      <div className="rc-sum"><span className="ok">{n('present')} present</span><span className="bad">{n('absent')} absent</span><span className="warn">{n('late')} late</span><span>{n('excused')} excused</span></div>
      <p className="small muted">Pre-filled from the gate: in school = present. Tap to change.</p>
      <div className="rc-list">{rows.map((r) => (
        <div key={r.id} className={`rc-row ${st[r.id]}`}>
          <span className="grow"><b>{r.name}</b><span className="small muted">{r.ref_no}{r.inside ? ' · at the gate today' : ''}</span></span>
          <div className="rc-btns">{[['present', 'P'], ['absent', 'A'], ['late', 'L'], ['excused', 'E']].map(([k, l]) => <button key={k} type="button" className={st[r.id] === k ? `on ${k}` : ''} onClick={() => setSt({ ...st, [r.id]: k })} aria-label={k}>{l}</button>)}</div>
        </div>))}</div>
      {msg && <Alert kind="info">{msg}</Alert>}
      <div className="pay-bar sticky"><div><span className="small muted">{rows.length} learners</span><b>{fmtDay(date)}</b></div><Btn className="btn-lg" loading={busy} disabled={!rows.length} onClick={save}>Save roll call</Btn></div>
    </Page>
  );
}

/** Gate desk with four modes */
export function GateDesk() {
  const nav = useNavigate();
  const [mode, setMode] = useState('pickup'); const [scan, setScan] = useState(false); const [res, setRes] = useState(null);
  const [child, setChild] = useState(''); const [code, setCode] = useState('');
  const vis = useAsync(() => (mode === 'visitors' ? api('/ims/visitors') : Promise.resolve(null)), [mode]);
  const [v, setV] = useState({ name: '', phone: '', idNumber: '', purpose: '', host: '' });
  const show = (ok, title, sub) => { setRes({ ok, title, sub }); feedback(ok); };
  const pickup = async () => { try { const r = await api('/ims/gate/pickup', { method: 'POST', body: { child, pickup: code } }); show(true, `${r.child} may leave with ${r.by}`, r.relation || ''); setChild(''); setCode(''); } catch (e) { show(false, e.message, 'Do not release the child. Call the parent on file.'); } };
  const exeat = async (c) => { setScan(false); try { const r = await api('/ims/gate/exeat', { method: 'POST', body: { code: c || code } }); show(true, `${r.name} — ${r.direction === 'out' ? 'OUT on leave' : r.late ? 'BACK (late)' : 'BACK on time'}`, r.returnsAt ? `Due back ${fmtDate(r.returnsAt)} ${hm(r.returnsAt)}` : ''); setCode(''); } catch (e) { show(false, e.message, ''); } };
  return (
    <Page title="Gate desk" subtitle="Pick-up · leave-out · visitors" back="/inst/gate">
      <div className="seg seg-sm">{[['pickup', 'Pick-up'], ['exeat', 'Leave-out'], ['visitors', 'Visitors']].map(([k, l]) => <button key={k} type="button" className={mode === k ? 'on' : ''} onClick={() => { setMode(k); setRes(null); }}>{l}</button>)}
        <button type="button" onClick={() => nav('/inst/gate')}>ID scan</button></div>
      {res && <div className={`gate-result ${res.ok ? 'in' : 'bad'}`}><Icon name={res.ok ? 'check' : 'close'} size={30} /><div className="grow"><b>{res.title}</b>{res.sub && <span className="small">{res.sub}</span>}</div></div>}
      {mode === 'pickup' && <section className="inst-sec stack"><h3><Icon name="family" size={18} /> Child going home</h3>
        <span className="small muted">Scan or type the child’s ID, then the grown-up’s pick-up code (they got it in Jamii).</span>
        {scan ? <QrScanner onScan={(t) => { setChild(t.replace(/^.*:/, '')); setScan(false); }} /> : <button type="button" className="btn btn-ghost" onClick={() => setScan(true)}><Icon name="scan" size={16} /> Scan child’s ID card</button>}
        <input placeholder="Child’s ID or admission no." value={child} onChange={(e) => setChild(e.target.value)} />
        <input placeholder="Pick-up code e.g. PU7K2M…" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <Btn disabled={!child || code.length < 4} onClick={pickup}>Check & release</Btn></section>}
      {mode === 'exeat' && <section className="inst-sec stack"><h3><Icon name="key" size={18} /> Leave-out pass</h3>
        {scan ? <QrScanner onScan={exeat} /> : <button type="button" className="btn btn-ghost" onClick={() => setScan(true)}><Icon name="scan" size={16} /> Scan pass</button>}
        <input placeholder="Pass code e.g. EX…" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
        <Btn disabled={code.length < 4} onClick={() => exeat()}>Check pass</Btn>
        <Link className="link small" to="/inst/exeats">Approve a new leave-out →</Link></section>}
      {mode === 'visitors' && <>
        <section className="inst-sec stack"><h3><Icon name="idcard" size={18} /> Sign a visitor in</h3>
          <input placeholder="Full name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
          <div className="grid-2"><input placeholder="ID number" value={v.idNumber} onChange={(e) => setV({ ...v, idNumber: e.target.value })} /><input placeholder="Phone" inputMode="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></div>
          <div className="grid-2"><input placeholder="Purpose" value={v.purpose} onChange={(e) => setV({ ...v, purpose: e.target.value })} /><input placeholder="Seeing whom?" value={v.host} onChange={(e) => setV({ ...v, host: e.target.value })} /></div>
          <Btn disabled={v.name.length < 2} onClick={async () => { await api('/ims/visitors', { method: 'POST', body: v }); setV({ name: '', phone: '', idNumber: '', purpose: '', host: '' }); vis.reload(); feedback(true); }}>Sign in</Btn></section>
        <section className="inst-sec"><h3>On the compound</h3>{(vis.data?.items || []).map((x) => <div key={x.id} className="list-row"><span><b>{x.name}</b> <span className="small muted">· {x.purpose || 'Visit'}{x.host ? ` → ${x.host}` : ''} · in {hm(x.in_at)}</span></span>
          {x.out_at ? <span className="small muted">out {hm(x.out_at)}</span> : <button type="button" className="btn btn-small" onClick={async () => { await api(`/ims/visitors/${x.id}/out`, { method: 'POST' }); vis.reload(); }}>Sign out</button>}</div>)}
          {vis.data && !vis.data.items.length && <span className="small muted">No visitors today.</span>}</section></>}
    </Page>
  );
}

export function Exeats() {
  const d = useAsync(() => api('/ims/exeats'), []);
  const ppl = useAsync(() => api('/ims/people?limit=500'), []);
  const [f, setF] = useState({ personId: '', reason: '', leavesAt: '', returnsAt: '' }); const [err, setErr] = useState(''); const [made, setMade] = useState(null);
  return (
    <Page title="Leave-out passes" subtitle="Exeats — parents get a notice in Jamii" back="/inst">
      <section className="inst-sec stack"><h3><Icon name="key" size={18} /> New pass</h3>
        <select value={f.personId} onChange={(e) => setF({ ...f, personId: e.target.value })}><option value="">Learner</option>{(ppl.data?.items || []).map((p) => <option key={p.id} value={p.id}>{p.name} · {p.refNo || ''}</option>)}</select>
        <input placeholder="Reason e.g. Hospital visit, half-term" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        <div className="grid-2"><label className="small">Leaves<input type="datetime-local" value={f.leavesAt} onChange={(e) => setF({ ...f, leavesAt: e.target.value })} /></label><label className="small">Returns<input type="datetime-local" value={f.returnsAt} onChange={(e) => setF({ ...f, returnsAt: e.target.value })} /></label></div>
        <Alert>{err}</Alert>
        <Btn disabled={!f.personId || f.reason.length < 3 || !f.leavesAt || !f.returnsAt} onClick={async () => { try { const r = await api('/ims/exeats', { method: 'POST', body: { ...f, leavesAt: new Date(f.leavesAt).toISOString(), returnsAt: new Date(f.returnsAt).toISOString() } }); setMade(r.exeat); d.reload(); feedback(true); } catch (e) { setErr(e.message); } }}>Approve and tell the parent</Btn>
        {made && <Alert kind="info">Pass {made.code} issued. Gate scans it out and back in.</Alert>}</section>
      <section className="inst-sec"><h3>Passes</h3>{(d.data?.items || []).map((e) => <div key={e.id} className="list-row"><span><b>{e.name}</b> <span className="small muted">· {e.reason} · back {fmtDate(e.returns_at)}</span></span><span className={`pill ${e.status === 'closed' ? 'ok' : e.used_out ? 'warn' : ''}`}>{e.status === 'closed' ? 'Back' : e.used_out ? 'Out' : 'Approved'}</span></div>)}</section>
    </Page>
  );
}

export function Admissions() {
  const d = useAsync(() => api('/ims/admissions'), []);
  const cls = useAsync(() => api('/ims/classes'), []);
  const ov = useAsync(() => api('/ims/overview').catch(() => null), []);
  const [pick, setPick] = useState({});
  const decide = async (a, admit) => { await api(`/ims/admissions/${a.id}/decide`, { method: 'POST', body: { admit, classId: pick[a.id] || undefined, note: admit ? undefined : 'No place in that class this term' } }); feedback(true); d.reload(); };
  const link = ov.data?.slug ? `${location.origin}/portal/${ov.data.slug}/apply` : '';
  return (
    <Page title="Admissions" subtitle="Online applications from parents" back="/inst">
      {link && <section className="inst-sec"><h3><Icon name="link" size={18} /> Your application link</h3><span className="small mono">{link}</span>
        <button type="button" className="btn btn-small" onClick={() => { copyText(link); feedback(true); }}>Copy link</button></section>}
      {(d.data?.items || []).map((a) => (
        <section key={a.id} className={`inst-sec adm ${a.status}`}>
          <div className="row-between"><b>{a.data.name}</b><span className={`pill ${a.status === 'admitted' ? 'ok' : a.status === 'declined' ? 'bad' : 'warn'}`}>{a.status}</span></div>
          <span className="small">{a.data.level}{a.data.dob ? ` · born ${a.data.dob}` : ''}{a.data.previousSchool ? ` · from ${a.data.previousSchool}` : ''}</span>
          <span className="small muted">{a.data.parentName} · {a.data.parentPhone}{a.data.birthCert ? ` · birth cert ${a.data.birthCert}` : ''}{a.data.upi ? ` · UPI ${a.data.upi}` : ''}</span>
          {a.data.note && <span className="small">“{a.data.note}”</span>}
          {a.status === 'new' && <div className="row gap"><select aria-label="Class" className="grow" value={pick[a.id] || ''} onChange={(e) => setPick({ ...pick, [a.id]: e.target.value })}><option value="">Class…</option>{(cls.data?.items || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <button type="button" className="btn btn-small" onClick={() => decide(a, true)}>Admit</button><button type="button" className="btn btn-small btn-ghost" onClick={() => decide(a, false)}>Decline</button></div>}
        </section>))}
      {d.data && !d.data.items.length && <div className="empty-card"><Icon name="idcard" size={28} /><b>No applications yet</b><span className="small">Share your link on WhatsApp or your website.</span></div>}
    </Page>
  );
}

/** Live activity: everything happening in the school right now (polls). */
export function LiveDesk() {
  const [items, setItems] = useState([]); const last = useRef(0);
  useEffect(() => {
    let on = true;
    const tick = async () => { try { const r = await api(`/ims/live?since=${last.current}`); if (!on || !r.items.length) return; last.current = r.items[0].id; setItems((a) => [...r.items, ...a].slice(0, 200)); } catch { /* ignore */ } };
    tick(); const t = setInterval(tick, 6000); return () => { on = false; clearInterval(t); };
  }, []);
  return (
    <Page title="Live" subtitle="Gate, fees, marks, canteen — as it happens" back="/inst">
      <div className="live-dot"><i /> Live · updates every few seconds</div>
      <div className="tl">{items.map((x) => <div key={x.id} className={`tl-it k-${x.kind}`}><span className="tl-ico"><Icon name={KIND_IC[x.kind] || 'bolt'} size={16} /></span><div className="grow"><b>{x.name ? `${x.name}: ` : ''}{x.title}</b>{x.body && <span className="small muted">{x.body}</span>}<span className="small muted">{x.class ? `${x.class} · ` : ''}{hm(x.at)}</span></div></div>)}</div>
      {!items.length && <div className="empty-card"><Icon name="bolt" size={26} /><b>Quiet for now</b></div>}
    </Page>
  );
}

/** Learner IDs, parent ID check against the Jamii Wallet name, consent and student PIN — used inside the KYC tab. */
export function LearnerIds({ id }) {
  const d = useAsync(() => api(`/ims/people/${id}/kyc`), [id]);
  const [f, setF] = useState(null); const [msg, setMsg] = useState(''); const [pin, setPin] = useState(null); const [ids, setIds] = useState({});
  useEffect(() => { if (d.data) setF({ upi: d.data.upi || '', birthCertNo: d.data.birthCertNo || '', assessmentNo: d.data.assessmentNo || '', medical: d.data.medical || '', consentBy: '' }); }, [d.data]);
  if (!d.data || !f) return null;
  const k = d.data.kyc;
  return (
    <section className="inst-sec stack">
      <div className="row-between"><h3><Icon name="idcard" size={18} /> Learner KYC</h3><b className={k.pct === 100 ? 'ok-text' : ''}>{k.pct}%</b></div>
      <span className="kyc-bar"><i style={{ width: `${k.pct}%` }} /></span>
      <div className="kyc-items">{k.items.map((x) => <span key={x.k} className={x.ok ? 'ok' : ''}><Icon name={x.ok ? 'check' : 'close'} size={12} /> {x.label}</span>)}</div>
      <label className="small">Birth certificate ENTRY no. (not the serial)<input value={f.birthCertNo} onChange={(e) => setF({ ...f, birthCertNo: e.target.value })} /></label>
      <div className="grid-2"><label className="small">KEMIS UPI<input value={f.upi} onChange={(e) => setF({ ...f, upi: e.target.value.toUpperCase() })} /></label><label className="small">KNEC assessment no.<input value={f.assessmentNo} onChange={(e) => setF({ ...f, assessmentNo: e.target.value })} /></label></div>
      <label className="small">Medical / allergies<input value={f.medical} onChange={(e) => setF({ ...f, medical: e.target.value })} /></label>
      {!d.data.consentAt ? <label className="small">Parent consent given by (name)<input value={f.consentBy} onChange={(e) => setF({ ...f, consentBy: e.target.value })} placeholder="Data Protection Act consent" /></label> : <span className="small ok-text">Consent by {d.data.consentBy} · {fmtDate(d.data.consentAt)}</span>}
      <Btn onClick={async () => { try { await api(`/ims/people/${id}/ids`, { method: 'PATCH', body: { ...f, consentBy: f.consentBy || undefined } }); setMsg('Saved'); d.reload(); feedback(true); } catch (e) { setMsg(e.message); } }}>Save IDs</Btn>
      <h3><Icon name="shield" size={18} /> Parents — ID check</h3>
      {d.data.guardians.map((g) => <div key={g.id} className="kyc-g"><div className="grow"><b>{g.name}</b><span className="small muted">{g.phone}{g.walletName ? ` · wallet: ${g.walletName}` : ''}</span></div>
        {g.verified ? <span className="pill ok">Checked</span> : <><input className="w-110" placeholder="ID no." value={ids[g.id] || g.idNumber || ''} onChange={(e) => setIds({ ...ids, [g.id]: e.target.value })} />
          <button type="button" className="btn btn-small" onClick={async () => { const r = await api(`/ims/guardians/${g.id}/verify`, { method: 'POST', body: { idNumber: ids[g.id] || g.idNumber || '' } }); setMsg(r.verified ? `${g.name}: matches the Jamii Wallet` : r.note); d.reload(); }}>Check</button></>}</div>)}
      <h3><Icon name="lock" size={18} /> Student portal</h3>
      {pin ? <Alert kind="info">PIN {pin.pin} for {pin.refNo}. {pin.note}</Alert> : <button type="button" className="btn btn-ghost" onClick={async () => setPin(await api(`/ims/people/${id}/student-pin`, { method: 'POST' }))}>Make a student portal PIN</button>}
      {msg && <span className="small">{msg}</span>}
    </section>
  );
}