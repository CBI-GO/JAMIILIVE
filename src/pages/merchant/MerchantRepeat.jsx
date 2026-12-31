import { useState } from 'react';
import { api, kes } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';

/** Repeat payments: school fee instalments, gym, rent, chama — customer approves once by OTP, then gets a prompt on schedule. */
export default function MerchantRepeat() {
  const d = useAsync(() => api('/merchant/tools/mandates'), []);
  const today = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const [f, setF] = useState({ phone: '', name: '', amount: '', description: '', frequency: 'monthly', startDate: today, maxRuns: '' });
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const create = async (e) => {
    e.preventDefault(); setBusy(true); setMsg({});
    try {
      await api('/merchant/tools/mandates', { method: 'POST', body: { ...f, amount: Number(f.amount), maxRuns: f.maxRuns ? Number(f.maxRuns) : undefined, name: f.name || undefined } });
      setMsg({ ok: 'Request sent. The customer approves it from the WhatsApp link.' }); setF({ ...f, phone: '', name: '', amount: '', description: '' }); d.reload();
    } catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  const cancel = async (id) => { if (confirm('Cancel this repeat payment?')) { await api(`/merchant/tools/mandates/${id}/cancel`, { method: 'POST' }); d.reload(); } };
  return (
    <Page title="Repeat payments" back="/merchant">
      <p className="muted small">The customer approves once with a code. Jamii then sends them a prompt on each due date at 8am — they still enter their PIN every time and can cancel anytime.</p>
      <form className="card stack" onSubmit={create}>
        <div className="grid-2">
          <Field label="Customer phone"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
          <Field label="Name (optional)"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        </div>
        <div className="grid-2">
          <Field label="Amount (KES)"><input type="number" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
          <Field label="How often"><select value={f.frequency} onChange={(e) => setF({ ...f, frequency: e.target.value })}><option value="monthly">Monthly</option><option value="weekly">Weekly</option></select></Field>
        </div>
        <Field label="For"><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Term 1 fees — Brian" required /></Field>
        <div className="grid-2">
          <Field label="First prompt on"><input type="date" min={today} value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} required /></Field>
          <Field label="Number of payments" hint="Empty = until cancelled"><input type="number" min="1" value={f.maxRuns} onChange={(e) => setF({ ...f, maxRuns: e.target.value })} /></Field>
        </div>
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
        <Btn loading={busy} type="submit">Send request</Btn>
      </form>
      <div className="card list">
        {(d.data?.mandates || []).map((m) => (
          <div key={m.id} className="list-row">
            <div><div>{m.client_name} · {kes(m.amount)} {m.frequency}</div><div className="muted small">{m.description} · next {String(m.next_run).slice(0, 10)} · {m.runs}{m.max_runs ? `/${m.max_runs}` : ''} done</div></div>
            <div className="right">
              <span className={`pill pill-${m.status === 'active' ? 'ok' : m.status === 'pending' ? 'wait' : 'muted'}`}>{m.status}</span>
              {['pending', 'active'].includes(m.status) && <button className="link small danger" onClick={() => cancel(m.id)}>Cancel</button>}
            </div>
          </div>
        ))}
        {d.data?.mandates?.length === 0 && <p className="muted small">None yet.</p>}
      </div>
    </Page>
  );
}
