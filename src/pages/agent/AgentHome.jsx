import { api, kes, fmtDate } from '../../api.js';
import { Alert, LinkBtn, Page, Stat, useAsync } from '../../components/ui.jsx';

export default function AgentHome() {
  const d = useAsync(() => api('/agent/dashboard'), []);
  const s = d.data?.stats;
  return (
    <Page title="Agent">
      {d.error && <Alert>{d.error}</Alert>}
      {s && (
        <>
          <div className="stats-row">
            <Stat label="Cards left" value={s.cards_available} />
            <Stat label="Activated" value={s.cards_activated} tone="ok" />
            <Stat label="Today" value={s.today} />
          </div>
          <div className="card row-between">
            <div><div className="muted small">Commission due</div><div className="big-num">{kes(s.commission_due)}</div></div>
            <div className="right muted small">Waiting for first payment<br />{kes(s.commission_pending)}<br />Paid so far {kes(s.commission_paid)}</div>
          </div>
          <LinkBtn to="/agent/register" className="btn-lg">+ Register a customer</LinkBtn>
          <LinkBtn to="/roadshow" variant="ghost">Roadshow mode (big join QR)</LinkBtn>
          <LinkBtn to="/agent/swap" variant="ghost">Replace a lost card</LinkBtn>
          <LinkBtn to="/agent/growth" variant="ghost">Grow & earn · training · freeze</LinkBtn>
          <p className="muted small">You earn {kes(d.data.agent.commissionPerClient)} per new customer once they make their first payment.</p>
          {Number(s.cards_available) === 0 && <Alert kind="info">You have no blank cards left. Ask Jamii admin for a new batch.</Alert>}
          <h3 className="section-title">Recently registered</h3>
          <div className="card list">
            {d.data.recent.length === 0 && <p className="muted small">Nobody yet — go register your first customer!</p>}
            {d.data.recent.map((r) => (
              <div key={r.code} className="list-row">
                <div><div>{r.name}</div><div className="muted small">{r.phone} · card ••••{r.code.slice(-4)}</div></div>
                <span className="muted small">{fmtDate(r.activated_at)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}
