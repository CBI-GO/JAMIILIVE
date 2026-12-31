import { useState } from 'react';
import { api } from '../../api.js';
import { Alert, Btn, Page, QrImage, useAsync } from '../../components/ui.jsx';

/** The merchant's printed "Pay me" QR: customers scan it with their phone camera and pay — works even if the merchant's phone is off. */
export default function MerchantTill() {
  const d = useAsync(() => api('/merchant/tools/till'), []);
  const [sel, setSel] = useState('');
  const [copied, setCopied] = useState('');
  const t = d.data;
  const url = !t ? '' : sel.startsWith('s:') ? t.sessions.find((s) => s.id === sel.slice(2))?.url : sel.startsWith('t:') ? t.staff.find((s) => s.id === sel.slice(2))?.tipUrl : t.url;
  const copy = async (u) => { try { await navigator.clipboard.writeText(u); setCopied(u); } catch { /* ignore */ } };
  const makeTip = async (userId) => { await api(`/merchant/tools/staff/${userId}/tip-code`, { method: 'POST' }); d.reload(); };

  return (
    <Page title="Till QR & tips" back="/merchant">
      <p className="muted small">Print this and stick it at your counter, gate or inside the matatu. Customers scan it with their phone camera, type the amount (or pick items) and pay with their PIN. Use it when your phone is busy, dead or offline.</p>
      {d.error && <Alert>{d.error}</Alert>}
      {t && (
        <>
          <select value={sel} onChange={(e) => setSel(e.target.value)}>
            <option value="">Main till — customer types any amount</option>
            {t.sessions.map((s) => <option key={s.id} value={`s:${s.id}`}>Collection: {s.name}</option>)}
            {t.staff.filter((s) => s.tip_code).map((s) => <option key={s.id} value={`t:${s.id}`}>Tip QR: {s.name}</option>)}
          </select>
          <div className="till-poster">
            <div className="logo-word">jamii</div>
            <div className="till-title">{sel.startsWith('t:') ? 'Tip me with M-Pesa' : 'Scan to pay with M-Pesa'}</div>
            <div className="qr-wrap"><QrImage value={url} size={230} /></div>
            <div className="till-code">{t.tillCode}</div>
            <div className="small">Open your phone camera → point → pay</div>
          </div>
          <div className="row gap">
            <Btn variant="ghost" className="grow" onClick={() => copy(url)}>{copied === url ? 'Copied' : 'Copy link'}</Btn>
            <Btn variant="ghost" className="grow" onClick={() => window.print()}>Print</Btn>
          </div>
          <label className="card row-between">
            <span><b>Accept Jamii points</b><br /><span className="muted small">Customers turn 100 points into KES 10 off at your shop. Your shop gives this discount.</span></span>
            <input type="checkbox" checked={!!t.acceptsPoints} onChange={async (e) => { await api('/merchant/tools/points', { method: 'PUT', body: { on: e.target.checked } }); d.reload(); }} />
          </label>
          <div className="card stack">
            <b>Staff tip QRs</b>
            <span className="muted small">Each waiter, attendant or rider gets a personal QR. Tips are recorded per person in your reports.</span>
            {t.staff.map((s) => (
              <div key={s.id} className="row-between">
                <span>{s.name} <span className="muted small">({s.role})</span></span>
                {s.tip_code ? <button className="link" onClick={() => setSel(`t:${s.id}`)}>Show QR</button> : <button className="link" onClick={() => makeTip(s.id)}>Create tip QR</button>}
              </div>
            ))}
          </div>
        </>
      )}
    </Page>
  );
}