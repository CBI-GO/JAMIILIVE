import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, downloadFile, kes, fmtDate } from '../../api.js';
import { Alert, Btn, Page, Stat, StatusPill, useAsync } from '../../components/ui.jsx';

export default function SessionReport() {
  const { id } = useParams();
  const rep = useAsync(() => api(`/merchant/sessions/${id}/report`), [id]);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const d = rep.data;

  const repromptAll = async () => {
    setBusy(true);
    try { const r = await api(`/merchant/sessions/${id}/reprompt-failed`, { method: 'POST' }); setMsg({ ok: `Sent ${r.results.filter((x) => x.ok).length} new prompts` }); rep.reload(); }
    catch (e) { setMsg({ err: e.message }); } finally { setBusy(false); }
  };

  const refund = async (p) => {
    const reason = prompt(`Refund ${kes(p.amount)} to ${p.clientName}? Reason:`);
    if (!reason) return;
    try { const r = await api(`/merchant/sessions/${id}/payments/${p.id}/refund`, { method: 'POST', body: { reason } }); setMsg({ ok: `Refund ${r.reference} sent` }); rep.reload(); }
    catch (e) { setMsg({ err: e.message }); }
  };
  const share = async () => {
    const text = `${d.session.name} report\nCollected: ${kes(d.summary.collected)}\nPaid: ${d.summary.paid_count}\nFailed: ${d.summary.failed_count}\nGenerated ${fmtDate(d.generatedAt)}`;
    if (navigator.share) navigator.share({ title: 'Jamii report', text }).catch(() => {});
    else { await navigator.clipboard.writeText(text); setMsg({ ok: 'Copied to clipboard' }); }
  };

  return (
    <Page title="Report" back={`/merchant/sessions/${id}`}>
      {rep.error && <Alert>{rep.error}</Alert>}
      {d && (
        <>
          <div className="card">
            <b>{d.session.name}</b>
            <div className="muted small">{kes(d.session.price)} · generated {fmtDate(d.generatedAt)}</div>
            <div className="big-num">{kes(d.summary.collected)}</div>
          </div>
          <div className="stats-row">
            <Stat label="Paid" value={d.summary.paid_count} tone="ok" />
            <Stat label="Failed" value={d.summary.failed_count} tone="bad" />
            <Stat label="Used at gate" value={d.summary.redeemed_count} />
            <Stat label="Customers" value={d.summary.unique_clients} />
          </div>
          <div className="row gap">
            <Btn variant="ghost" className="grow" onClick={() => downloadFile(`/merchant/sessions/${id}/report?format=csv`, `${d.session.ticketPrefix}-report.csv`)}>Download CSV</Btn>
            <Btn variant="ghost" className="grow" onClick={share}>Share summary</Btn>
          </div>
          <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>

          {d.byOperator.length > 0 && (
            <div className="card">
              <b>By operator</b>
              {d.byOperator.map((o) => <div key={o.operator} className="row-between small"><span>{o.operator}</span><span>{o.count} · {kes(o.amount)}</span></div>)}
            </div>
          )}

          <h3 className="section-title bad-text">Failed ({d.failed.length})</h3>
          {d.failed.length > 0 && d.session.status === 'open' && <Btn variant="danger" loading={busy} onClick={repromptAll}>↻ Re-prompt all failed</Btn>}
          <div className="card list">
            {d.failed.length === 0 && <p className="muted small">None</p>}
            {d.failed.map((p) => (
              <div key={p.id} className="pay-row pay-bad">
                <div className="grow"><div>{p.clientName}</div><div className="muted small">{p.phone} · {p.resultDesc} · try {p.attempt}</div></div>
                <StatusPill status={p.status} />
              </div>
            ))}
          </div>

          <h3 className="section-title">Paid ({d.paid.length})</h3>
          <div className="card list">
            {d.paid.map((p) => (
              <div key={p.id} className="pay-row pay-ok">
                <div className="grow"><div>{p.payerName || p.clientName}</div><div className="muted small">{p.ticketNo} · {p.transactionCode} · {fmtDate(p.completedAt)}</div></div>
                <div className="right"><span>{kes(p.amount)}</span>
                  {p.refundStatus ? <span className="pill pill-muted">{p.refundStatus.toLowerCase()}</span> : Number(p.amount) > 0 && !p.isTraining && <button className="link small danger" onClick={() => refund(p)}>Refund</button>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}