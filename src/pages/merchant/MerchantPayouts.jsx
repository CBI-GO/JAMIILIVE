import { useState } from 'react';
import { api, kes, fmtDate } from '../../api.js';
import { Alert, Btn, Field, Page, Stat, useAsync } from '../../components/ui.jsx';

export default function MerchantPayouts() {
  const bal = useAsync(() => api('/merchant/balance'), []);
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const d = bal.data;

  const withdraw = async (e) => {
    e.preventDefault(); setBusy(true); setMsg({});
    try { await api('/merchant/payouts', { method: 'POST', body: { amount: Number(amount) } }); setAmount(''); setMsg({ ok: 'Withdrawal sent' }); bal.reload(); }
    catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };

  return (
    <Page title="Balance" back="/merchant">
      {bal.error && <Alert>{bal.error}</Alert>}
      {d && (
        <>
          <div className="stats-row">
            <Stat label="Available" value={kes(d.available)} tone="ok" />
            <Stat label="Collected" value={kes(d.collected)} />
            <Stat label="Fees" value={kes(d.fees)} />
            <Stat label="Withdrawn" value={kes(d.paidOut)} />
          </div>
          {d.settlementMode === 'PLATFORM' && (
            <form className="card stack" onSubmit={withdraw}>
              <b>Withdraw to a Jamii Wallet</b>
              <Field label="Amount (KES)"><input type="number" min="10" max={d.available} value={amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
              <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
              <Btn loading={busy} type="submit">Withdraw</Btn>
            </form>
          )}
          <div className="card list">
            <b>History</b>
            {d.payouts.length === 0 && <p className="muted small">No withdrawals yet</p>}
            {d.payouts.map((p) => (
              <div key={p.id} className="list-row">
                <div><div>{kes(p.amount)}</div><div className="muted small">{fmtDate(p.created_at)} · {p.reference}</div></div>
                <span className={`pill pill-${p.status === 'SUCCESS' ? 'ok' : p.status === 'FAILED' ? 'bad' : 'wait'}`}>{p.status}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}