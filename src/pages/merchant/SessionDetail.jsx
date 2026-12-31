import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import EventTools from './EventTools.jsx';
import EventsPlus from './EventsPlus.jsx';
import { api, kes, fmtTime } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Empty, LinkBtn, Page, Stat, StatusPill, useAsync } from '../../components/ui.jsx';

export default function SessionDetail() {
  const { id } = useParams();
  const { activeMerchant } = useAuth();
  const [tab, setTab] = useState('all');
  const info = useAsync(() => api(`/merchant/sessions/${id}`), [id]);
  const list = useAsync(() => api(`/merchant/sessions/${id}/payments${tab === 'all' ? '' : `?status=${tab}`}`), [id, tab]);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState('');

  useEffect(() => {
    const t = setInterval(() => list.reload(), 4000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, tab]);

  const s = info.data?.session;
  const sum = list.data?.summary || info.data?.summary;
  const canManage = ['owner', 'manager'].includes(activeMerchant?.role);

  const setStatus = async (status) => {
    if (status === 'closed' && !confirm('Close this collection? No more payments can be taken.')) return;
    setBusy(status);
    try { await api(`/merchant/sessions/${id}`, { method: 'PATCH', body: { status } }); info.reload(); }
    catch (e) { setMsg({ err: e.message }); } finally { setBusy(''); }
  };
  const repromptAll = async () => {
    if (!confirm(`Send a new payment prompt to all ${sum.failed_count} failed customers?`)) return;
    setBusy('reprompt');
    try { const r = await api(`/merchant/sessions/${id}/reprompt-failed`, { method: 'POST' }); setMsg({ ok: `Re-prompted ${r.results.filter((x) => x.ok).length} of ${r.count}` }); list.reload(); }
    catch (e) { setMsg({ err: e.message }); } finally { setBusy(''); }
  };
  const repromptOne = async (pid) => {
    try { await api(`/merchant/sessions/${id}/payments/${pid}/reprompt`, { method: 'POST' }); list.reload(); }
    catch (e) { setMsg({ err: e.message }); }
  };
  const resend = async (pid) => {
    try { await api(`/merchant/sessions/${id}/payments/${pid}/resend-receipt`, { method: 'POST' }); setMsg({ ok: 'Receipt re-sent' }); }
    catch (e) { setMsg({ err: e.message }); }
  };

  if (s?.kind === 'parking_lot') return <Navigate to={`/merchant/lots/${id}`} replace />;
  return (
    <Page title={s?.name || 'Collection'} back="/merchant">
      {s && (
        <>
          <div className="card row-between">
            <div>
              <div className="big-num">{s.kind === 'attendance' ? 'Attendance' : s.pricingMode === 'fixed' ? kes(s.price) : s.pricingMode === 'custom' ? 'Any amount' : `${s.items.length} ${s.pricingMode === 'menu' ? 'items' : 'prices'}`}</div>
              <div className="muted small">{s.pricingMode === 'fixed' ? 'per scan · ' : ''}{s.ticketPrefix}-#### · {s.status}{s.isTraining ? ' · TRAINING' : ''}</div>
            </div>
            <span className={`pill pill-${s.status === 'open' ? 'ok' : 'muted'}`}>{s.status}</span>
          </div>

          {s.publicSale && <PresaleLink id={s.id} />}
          {['ticket', 'gate_pass'].includes(s.kind) && <EventTools session={s} canManage={canManage} isOwner={activeMerchant?.role === 'owner'} onChange={info.reload} />}
          {['ticket', 'gate_pass'].includes(s.kind) && canManage && <EventsPlus session={s} onChange={info.reload} />}
          {s.items?.length > 0 && s.pricingMode !== 'fixed' && (
            <div className="card small">{s.items.map((i) => <div key={i.id} className="row-between"><span>{i.label}</span><span>{kes(i.amount)}</span></div>)}</div>
          )}
          {sum && (
            <div className="stats-row">
              <Stat label="Collected" value={kes(sum.collected)} tone="ok" />
              <Stat label="Paid" value={sum.paid_count} tone="ok" />
              <Stat label="Failed" value={sum.failed_count} tone={sum.failed_count ? 'bad' : ''} />
              <Stat label="Waiting" value={sum.pending_count} />
            </div>
          )}

          {s.status === 'open' && <LinkBtn to={`/merchant/sessions/${id}/collect`} className="btn-lg">▶ Start collecting</LinkBtn>}
          <div className="row gap">
            <LinkBtn to={`/merchant/sessions/${id}/verify`} variant="ghost" className="grow">Gate check</LinkBtn>
            <LinkBtn to={`/merchant/sessions/${id}/report`} variant="ghost" className="grow">Report</LinkBtn>
          </div>
          {sum?.failed_count > 0 && s.status === 'open' && (
            <Btn variant="danger-soft" loading={busy === 'reprompt'} onClick={repromptAll}>↻ Re-prompt all {sum.failed_count} failed</Btn>
          )}
          <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>

          <div className="tabs">
            {['all', 'paid', 'failed'].map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
          </div>
          {list.data?.payments?.length === 0 && <Empty>No payments here yet.</Empty>}
          <div className="card list">
            {(list.data?.payments || []).map((p) => (
              <div key={p.id} className={`pay-row pay-${p.status === 'SUCCESS' ? 'ok' : ['FAILED', 'TIMEOUT'].includes(p.status) ? 'bad' : 'wait'}`}>
                <div className="grow">
                  <div>{p.clientName || p.phone} {p.attempt > 1 && <span className="muted small">(try {p.attempt})</span>}</div>
                  <div className="muted small">{p.phone} · {fmtTime(p.createdAt)} {p.ticketNo && `· ${p.ticketNo}`}{p.redeemedAt && ' · used'}</div>
                  {['FAILED', 'TIMEOUT'].includes(p.status) && <div className="small bad-text">{p.resultDesc}</div>}
                </div>
                <div className="right">
                  <StatusPill status={p.status} />
                  {['FAILED', 'TIMEOUT'].includes(p.status) && s.status === 'open' && <button className="link small" onClick={() => repromptOne(p.id)}>Re-prompt</button>}
                  {p.status === 'SUCCESS' && <button className="link small" onClick={() => resend(p.id)}>Resend WhatsApp</button>}
                </div>
              </div>
            ))}
          </div>

          {canManage && s.status !== 'closed' && (
            <label className="check small card">
              <input type="checkbox" checked={!!s.verifyBeforePrompt} onChange={async (e) => { await api(`/merchant/sessions/${id}`, { method: 'PATCH', body: { verifyBeforePrompt: e.target.checked } }); info.reload(); }} />
              <span>Check photo &amp; name before each prompt</span>
            </label>
          )}
          {canManage && s.status !== 'closed' && (
            <div className="row gap">
              {s.status === 'open'
                ? <Btn variant="ghost" className="grow" loading={busy === 'paused'} onClick={() => setStatus('paused')}>Pause</Btn>
                : <Btn variant="ghost" className="grow" loading={busy === 'open'} onClick={() => setStatus('open')}>Resume</Btn>}
              <Btn variant="danger" className="grow" loading={busy === 'closed'} onClick={() => setStatus('closed')}>Close</Btn>
            </div>
          )}
        </>
      )}
    </Page>
  );
}

function PresaleLink({ id }) {
  const url = `${window.location.origin}/p/s/${id}`;
  const [done, setDone] = useState(false);
  return (
    <div className="card stack">
      <b>Online ticket sale is ON</b>
      <span className="muted small">Share this link on WhatsApp, Facebook or posters. Buyers pay with M-Pesa and their tickets go to their Jamii QR; scan them at the gate with Gate check.</span>
      <code className="code-block">{url}</code>
      <button className="btn btn-ghost" onClick={() => navigator.clipboard?.writeText(url).then(() => setDone(true)).catch(() => {})}>{done ? 'Copied' : 'Copy link'}</button>
    </div>
  );
}
