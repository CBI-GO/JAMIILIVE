import { WaButton } from '../../components/Engage.jsx';
import { useState } from 'react';
import { api, kes, fmtDate } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';

/** Payment links: send a "pay here" link for deliveries, deposits, bookings. */
export default function MerchantLinks() {
  const d = useAsync(() => api('/merchant/tools/links'), []);
  const [f, setF] = useState({ amount: '', description: '', phone: '', days: 7 });
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const create = async (e) => {
    e.preventDefault(); setBusy(true); setMsg({});
    try {
      const r = await api('/merchant/tools/links', { method: 'POST', body: { amount: Number(f.amount), description: f.description, phone: f.phone || undefined, expiresInDays: Number(f.days) } });
      setMsg({ ok: f.phone ? 'Link created. Send it below' : 'Link created — copy and share it', url: r.link.url, phone: f.phone, text: `Please pay KES ${f.amount} for ${f.description}: ${r.link.url}` });
      setF({ amount: '', description: '', phone: '', days: 7 }); d.reload();
    } catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  const cancel = async (id) => { await api(`/merchant/tools/links/${id}/cancel`, { method: 'POST' }); d.reload(); };
  const copy = (u) => navigator.clipboard?.writeText(u).catch(() => {});
  return (
    <Page title="Payment links" back="/merchant">
      <form className="card stack" onSubmit={create}>
        <div className="grid-2">
          <Field label="Amount (KES)"><input type="number" min="1" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required /></Field>
          <Field label="Valid for (days)"><input type="number" min="1" max="90" value={f.days} onChange={(e) => setF({ ...f, days: e.target.value })} /></Field>
        </div>
        <Field label="What is it for?"><input value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Cake deposit" required /></Field>
        <Field label="Their phone (optional)"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Alert kind="ok">{msg.ok}{msg.url && <><br /><button type="button" className="link" onClick={() => copy(msg.url)}>Copy {msg.url}</button><br /><WaButton phone={msg.phone} text={msg.text} /></>}</Alert>
        <Alert>{msg.err}</Alert>
        <Btn loading={busy} type="submit">Create link</Btn>
      </form>
      <div className="card list">
        {(d.data?.links || []).map((l) => (
          <div key={l.id} className="list-row">
            <div><div>{l.description} · {kes(l.amount)}</div><div className="muted small">{l.phone || 'shared'} · {fmtDate(l.created_at)} · {l.code}</div></div>
            <div className="right">
              <span className={`pill pill-${l.status === 'paid' ? 'ok' : l.status === 'open' ? 'wait' : 'muted'}`}>{l.status}</span>
              {l.status === 'open' && <><button className="link small" onClick={() => copy(l.url)}>Copy</button><button className="link small danger" onClick={() => cancel(l.id)}>Cancel</button></>}
            </div>
          </div>
        ))}
        {d.data?.links?.length === 0 && <p className="muted small">No links yet.</p>}
      </div>
    </Page>
  );
}
