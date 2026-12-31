import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';

export default function MerchantStaff() {
  const { activeMerchant } = useAuth();
  const staff = useAsync(() => api('/merchant/staff'), []);
  const [f, setF] = useState({ name: '', phone: '', role: 'operator' });
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);

  const add = async (e) => {
    e.preventDefault(); setBusy(true); setMsg({});
    try { await api('/merchant/staff', { method: 'POST', body: f }); setF({ name: '', phone: '', role: 'operator' }); setMsg({ ok: 'Added. They can log in with their phone.' }); staff.reload(); }
    catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  const remove = async (u) => {
    if (!confirm(`Remove ${u.name}?`)) return;
    await api(`/merchant/staff/${u.id}`, { method: 'DELETE' }); staff.reload();
  };

  return (
    <Page title="Staff" back="/merchant">
      <p className="muted small">Operators can scan and collect at the gate. Managers can also create and close collections.</p>
      <div className="card list">
        {(staff.data?.staff || []).map((u) => (
          <div key={u.id} className="list-row">
            <div><div>{u.name}</div><div className="muted small">{u.phone} · {u.role}</div></div>
            {u.role !== 'owner' && activeMerchant?.role === 'owner' && <button className="link danger" onClick={() => remove(u)}>Remove</button>}
          </div>
        ))}
      </div>
      <form className="card stack" onSubmit={add}>
        <b>Add staff</b>
        <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="Phone"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
        <Field label="Role">
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            <option value="operator">Operator (scan only)</option><option value="manager">Manager</option>
          </select>
        </Field>
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
        <Btn loading={busy} type="submit">Add</Btn>
      </form>
    </Page>
  );
}
