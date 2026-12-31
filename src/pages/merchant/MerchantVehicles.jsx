import { useState } from 'react';
import { api, kes } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';

/** Matatu / SACCO: vehicles, conductors and owners. Owners get a daily WhatsApp with their vehicle's takings. */
export default function MerchantVehicles() {
  const d = useAsync(() => api('/merchant/tools/vehicles'), []);
  const [f, setF] = useState({ plate: '', route: '', ownerName: '', ownerPhone: '', conductorPhone: '' });
  const [open, setOpen] = useState(null);
  const [report, setReport] = useState(null);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const add = async (e) => {
    e.preventDefault(); setBusy(true); setMsg({});
    try {
      const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
      await api('/merchant/tools/vehicles', { method: 'POST', body }); setF({ plate: '', route: '', ownerName: '', ownerPhone: '', conductorPhone: '' }); d.reload(); setMsg({ ok: 'Vehicle added' });
    } catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  const show = async (v) => {
    if (open === v.id) { setOpen(null); return; }
    setOpen(v.id); setReport((await api(`/merchant/tools/vehicles/${v.id}/report`)).days);
  };
  const toggle = async (v) => { await api(`/merchant/tools/vehicles/${v.id}`, { method: 'PATCH', body: { active: !v.active } }); d.reload(); };
  return (
    <Page title="Vehicles" back="/merchant">
      <p className="muted small">Create a fare collection per vehicle (New collection → Matatu fare → pick the vehicle). The conductor scans passengers; the owner gets a WhatsApp message at 9pm with the day's total. No cash for conductors to skim.</p>
      <div className="card list">
        {(d.data?.vehicles || []).map((v) => (
          <div key={v.id}>
            <div className="list-row">
              <div><b>{v.plate}</b> <span className="muted small">{v.route}</span><div className="muted small">Owner {v.owner_name || '—'} · Conductor {v.conductor_name || '—'}{!v.active && ' · inactive'}</div></div>
              <div className="right"><span>{kes(v.today)} today</span><button className="link small" onClick={() => show(v)}>History</button><button className="link small" onClick={() => toggle(v)}>{v.active ? 'Deactivate' : 'Activate'}</button></div>
            </div>
            {open === v.id && report && (
              <div className="receipt">{report.length === 0 ? <span className="muted small">No takings yet</span> : report.map((r) => (
                <div key={r.day} className="row-between small"><span>{r.day}</span><span>{r.passengers} passengers · {kes(r.amount)}</span></div>
              ))}</div>
            )}
          </div>
        ))}
        {d.data?.vehicles?.length === 0 && <p className="muted small">No vehicles yet.</p>}
      </div>
      <form className="card stack" onSubmit={add}>
        <b>Add vehicle</b>
        <div className="grid-2">
          <Field label="Plate"><input value={f.plate} onChange={(e) => setF({ ...f, plate: e.target.value.toUpperCase() })} placeholder="KBX 123A" required /></Field>
          <Field label="Route"><input value={f.route} onChange={(e) => setF({ ...f, route: e.target.value })} placeholder="Town – Rongai" /></Field>
        </div>
        <div className="grid-2">
          <Field label="Owner name"><input value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} /></Field>
          <Field label="Owner phone (daily WhatsApp)"><input inputMode="tel" value={f.ownerPhone} onChange={(e) => setF({ ...f, ownerPhone: e.target.value })} /></Field>
        </div>
        <Field label="Conductor phone" hint="Add them under Staff first"><input inputMode="tel" value={f.conductorPhone} onChange={(e) => setF({ ...f, conductorPhone: e.target.value })} /></Field>
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
        <Btn loading={busy} type="submit">Add vehicle</Btn>
      </form>
    </Page>
  );
}
