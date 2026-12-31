/** v4 admin: team permissions, fraud review, audit trail, status incidents, verified badges, loan leads, QR campaigns. */
import { useState } from 'react';
import { api, kes, fmtDate } from '../../api.js';
import { Btn, Page, useAsync } from '../../components/ui.jsx';
import { Section, useForm, Msg } from '../../components/kit.jsx';

export default function AdminPlatform() {
  return (
    <Page title="Platform" back="/admin">
      <Fraud />
      <Audit />
      <Incidents />
      <Team />
      <Verify />
      <Leads />
      <Campaigns />
    </Page>
  );
}

function Fraud() {
  const d = useAsync(() => api('/platform/fraud'), []);
  return (
    <Section title="Risky payments (score ≥ 40)" badge={d.data?.items.length} open>
      <p className="small">Score from simple, explainable rules: new account, unusual amount, night, many failures, used at two places minutes apart, name mismatch.</p>
      <div className="list">{(d.data?.items || []).map((p) => <div key={p.id} className="list-row"><div>{p.customer || p.phone} → {p.business_name}<div className="small muted">{fmtDate(p.created_at)} · {p.status}</div></div><span>{kes(p.amount)} <span className={`pill ${p.fraud_score >= 80 ? 'pill-bad' : ''}`}>{p.fraud_score}</span></span></div>)}</div>
      {d.error && <p className="muted small">{d.error}</p>}
    </Section>
  );
}

function Audit() {
  const [q, setQ] = useState({ action: '', actor: '' });
  const d = useAsync(() => api(`/platform/audit?${new URLSearchParams(Object.entries(q).filter(([, v]) => v))}`), [q.action, q.actor]);
  return (
    <Section title="Audit trail">
      <div className="row gap"><input aria-label="Action" placeholder="Action e.g. payment.refund" value={q.action} onChange={(e) => setQ({ ...q, action: e.target.value })} /><input aria-label="Who" placeholder="Name or phone" value={q.actor} onChange={(e) => setQ({ ...q, actor: e.target.value })} /></div>
      <div className="list">{(d.data?.items || []).map((a) => <details key={a.id} className="list-row"><summary><span className="small">{fmtDate(a.created_at)} · <b>{a.action}</b> · {a.actor || 'system'}</span></summary><pre className="small">{JSON.stringify({ entity: a.entity, id: a.entity_id, ...a.meta }, null, 2)}</pre></details>)}</div>
      {d.error && <p className="muted small">{d.error}</p>}
    </Section>
  );
}

function Incidents() {
  const d = useAsync(() => api('/platform/incidents'), []);
  const { f, msg, busy, run, bind } = useForm({ title: '', body: '' });
  return (
    <Section title="Status page incidents">
      <a className="link small" href="/status" target="_blank" rel="noreferrer">Public status page</a>
      {(d.data?.items || []).map((i) => (
        <div key={i.id} className="card stack"><b>{i.title}</b><span className="small">{i.status} · {fmtDate(i.created_at)}</span>
          {!i.resolved_at && <div className="chips">{['identified', 'monitoring', 'resolved'].map((s) => <button key={s} className="chip" onClick={() => run(async () => { await api(`/platform/incidents/${i.id}`, { method: 'POST', body: { status: s } }); d.reload(); })}>{s}</button>)}</div>}</div>
      ))}
      <input aria-label="Title" placeholder="e.g. M-Pesa prompts delayed" {...bind('title')} />
      <textarea rows={2} aria-label="Details" {...bind('body')} />
      <Btn loading={busy} onClick={() => run(async () => { await api('/platform/incidents', { method: 'POST', body: { title: f.title, body: f.body || undefined } }); d.reload(); })}>Post incident</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function Team() {
  const d = useAsync(() => api('/platform/admins'), []);
  const { msg, run } = useForm({});
  const perms = d.data?.perms || [];
  return (
    <Section title="Admin team & permissions">
      <p className="small">An admin with no boxes ticked can do everything. Tick boxes to limit what someone can see and do.</p>
      {(d.data?.items || []).map((u) => (
        <div key={u.id} className="card"><b>{u.name}</b> <span className="small muted">{u.phone}</span>
          <div className="row gap small">{perms.map((p) => <label key={p} className="check"><input type="checkbox" checked={u.admin_perms.includes(p)} onChange={(e) => run(async () => { await api('/platform/admins', { method: 'POST', body: { userId: u.id, perms: e.target.checked ? [...u.admin_perms, p] : u.admin_perms.filter((x) => x !== p) } }); d.reload(); })} /> {p}</label>)}</div></div>
      ))}
      <Msg msg={msg} />
    </Section>
  );
}

function Verify() {
  const { f, msg, run, bind } = useForm({ id: '' });
  return (
    <Section title="Verified badge">
      <p className="small">After checking a business's permit and KRA PIN, give it the ✓ Verified badge on its pay pages.</p>
      <input aria-label="Merchant ID" placeholder="Merchant ID (from Merchants list)" {...bind('id')} />
      <div className="row gap"><Btn onClick={() => run(async () => { await api(`/platform/merchants/${f.id}/verify`, { method: 'POST', body: { verified: true } }); return 'Verified'; })}>Verify</Btn>
        <Btn variant="ghost" onClick={() => run(async () => { await api(`/platform/merchants/${f.id}/verify`, { method: 'POST', body: { verified: false } }); return 'Removed'; })}>Remove</Btn></div>
      <Msg msg={msg} />
    </Section>
  );
}

function Leads() {
  const d = useAsync(() => api('/platform/loan-leads'), []);
  return (
    <Section title="Loan leads (to partner lender)" badge={d.data?.items.length}>
      <div className="list">{(d.data?.items || []).map((l) => <div key={l.id} className="list-row"><div>{l.business_name}<div className="small muted">{l.purpose} · 90-day sales {kes(l.sales_90d)}</div></div><b>{kes(l.amount)}</b></div>)}</div>
    </Section>
  );
}

function Campaigns() {
  const d = useAsync(() => api('/growth/campaigns'), []);
  return (
    <Section title="QR poster campaigns">
      <div className="list">{(d.data?.items || []).map((c) => <div key={c.id} className="list-row"><span>{c.name} <span className="small muted">/c/{c.code}</span></span><span className="small">{c.scans} scans · {c.signups} joined</span></div>)}</div>
    </Section>
  );
}
