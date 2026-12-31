import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Field, Page } from '../../components/ui.jsx';

export default function AgentApply() {
  const { refresh } = useAuth();
  const navigate = useNavigate();
  const [f, setF] = useState({ territory: '', idNumber: '' });
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api('/agent/apply', { method: 'POST', body: f });
      await refresh();
      if (r.status === 'active') navigate('/agent', { replace: true });
      else setDone('Application received. You will get a WhatsApp message once approved and issued QR cards.');
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <Page title="Become an agent" back="/">
      <div className="card"><p>Agents register customers using printed Jamii QR cards and earn a commission for each new customer activated.</p></div>
      {done ? <Alert kind="ok">{done}</Alert> : (
        <form className="card stack" onSubmit={submit}>
          <Field label="Area you'll work in"><input value={f.territory} onChange={(e) => setF({ ...f, territory: e.target.value })} placeholder="e.g. Kibera, Nairobi" required /></Field>
          <Field label="National ID number"><input value={f.idNumber} onChange={(e) => setF({ ...f, idNumber: e.target.value })} required /></Field>
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit">Apply</Btn>
        </form>
      )}
    </Page>
  );
}
