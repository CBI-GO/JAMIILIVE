import { useState } from 'react';
import { api, fmtDate } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';

/** WhatsApp offers to customers who opted in (from their receipt link or the app). One per day. */
export default function MerchantPromos() {
  const d = useAsync(() => api('/merchant/tools/promos'), []);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault();
    if (!confirm(`Send to ${d.data.subscribers} customers?`)) return;
    setBusy(true); setMsg({});
    try { const r = await api('/merchant/tools/promos', { method: 'POST', body: { message: text } }); setMsg({ ok: `Sending to ${r.campaign.recipients} customers` }); setText(''); d.reload(); }
    catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  return (
    <Page title="Offers by WhatsApp" back="/merchant">
      <div className="card"><div className="big-num">{d.data?.subscribers ?? '—'}</div><div className="muted small">customers agreed to get your offers. They opt in from their receipt or in the Jamii app, and can reply STOP PROMO anytime.</div></div>
      <form className="card stack" onSubmit={send}>
        <Field label={`Message (${250 - text.length} left)`}><textarea rows={4} maxLength={250} value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Gates open 2pm Saturday. Early birds get a free soda!" required /></Field>
        <span className="muted small">Your business name is added at the start, and an opt-out line at the end. WhatsApp costs apply per message.</span>
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
        <Btn loading={busy} type="submit" disabled={!d.data?.subscribers}>Send offer</Btn>
      </form>
      <div className="card list">
        {(d.data?.campaigns || []).map((c) => <div key={c.id} className="list-row"><div><div>{c.message}</div><div className="muted small">{fmtDate(c.created_at)} · {c.recipients} sent</div></div></div>)}
      </div>
    </Page>
  );
}
