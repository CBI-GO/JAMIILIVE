import { useState } from 'react';
import { api, fmtDate } from '../../api.js';
import { Btn, Page, useAsync } from '../../components/ui.jsx';

export default function MerchantReviews() {
  const d = useAsync(() => api('/merchant/tools/feedback'), []);
  const [reply, setReply] = useState({});
  const respond = async (id) => { await api(`/merchant/tools/feedback/${id}/respond`, { method: 'POST', body: { response: reply[id] } }); d.reload(); };
  const r = d.data?.rating;
  return (
    <Page title="Reviews & complaints" back="/merchant">
      <div className="card row-between"><div><div className="big-num">{r?.avg ?? '—'} ★</div><div className="muted small">{r?.n ?? 0} reviews</div></div></div>
      {(d.data?.feedback || []).map((f) => (
        <div key={f.id} className={`card stack ${f.kind === 'complaint' && f.status === 'open' ? 'card-attn' : ''}`}>
          <div className="row-between"><b>{f.kind === 'review' ? '★'.repeat(f.rating) + '☆'.repeat(5 - f.rating) : 'Complaint'}</b><span className="muted small">{fmtDate(f.created_at)}</span></div>
          {f.message && <div>{f.message}</div>}
          <div className="muted small">{f.client_name} {f.ticket_no && `· ${f.ticket_no}`}</div>
          {f.response ? <div className="small"><b>Your reply:</b> {f.response}</div> : (
            <div className="row gap"><input className="grow" placeholder="Reply…" value={reply[f.id] || ''} onChange={(e) => setReply({ ...reply, [f.id]: e.target.value })} />
              <Btn variant="ghost" onClick={() => respond(f.id)} disabled={!reply[f.id]}>Send</Btn></div>
          )}
        </div>
      ))}
      {d.data?.feedback?.length === 0 && <p className="muted center">No reviews yet.</p>}
    </Page>
  );
}
