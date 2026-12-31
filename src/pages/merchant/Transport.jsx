/** v4 transport: fleet (targets, profit, documents, rider, live location), stages, trips, SACCO loans. */
import { useState } from 'react';
import { api, kes, fmtDate } from '../../api.js';
import { Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { Section, useForm, Msg } from '../../components/kit.jsx';

export default function Transport() {
  return (
    <Page title="Transport" back="/merchant">
      <Fleet />
      <Trips />
      <Stages />
      <SaccoLoan />
      <p className="muted small">Bus seat booking: create a seated event collection per departure (e.g. "Nairobi → Kisumu, Fri 8am") and turn on online sales. Monthly route passes: use Repeat payments or a Season ticket. Boda daily levy: Repeat payments with "every day".</p>
    </Page>
  );
}

function Fleet() {
  const d = useAsync(() => api('/merchant/transport/fleet'), []);
  const [edit, setEdit] = useState(null);
  return (
    <Section title="Fleet" badge={d.data?.items.length} open>
      {(d.data?.items || []).map((v) => {
        const pct = v.daily_target ? Math.min(100, Math.round((Number(v.today) / Number(v.daily_target)) * 100)) : null;
        return (
          <div key={v.id} className="card stack">
            <div className="row between"><b>{v.plate}</b><span className="small">{v.kind}{v.rider ? ` · ${v.rider}` : ''}</span></div>
            <div className="small">Today {kes(v.today)}{v.daily_target ? ` of ${kes(v.daily_target)}` : ''} · Month profit <b>{kes(v.profit)}</b> ({kes(v.month_income)} in − {kes(v.month_expenses)} out)</div>
            {pct != null && <div className="progress"><span style={{ width: `${pct}%` }} /></div>}
            {v.docsDue.length > 0 && <div className="alert alert-error small">Renew soon: {v.docsDue.join(', ')}</div>}
            {v.last_lat && <a className="link small" href={`https://www.openstreetmap.org/?mlat=${v.last_lat}&mlon=${v.last_lng}#map=15/${v.last_lat}/${v.last_lng}`} target="_blank" rel="noreferrer">Last seen {fmtDate(v.last_seen_at)} · map</a>}
            <button className="link small" onClick={() => setEdit(edit === v.id ? null : v.id)}>Edit</button>
            {edit === v.id && <VehicleEdit v={v} onDone={() => { setEdit(null); d.reload(); }} />}
          </div>
        );
      })}
    </Section>
  );
}
function VehicleEdit({ v, onDone }) {
  const { f, msg, busy, run, bind } = useForm({ kind: v.kind, dailyTarget: v.daily_target || '', insuranceExpiry: v.insurance_expiry?.slice(0, 10) || '', inspectionExpiry: v.inspection_expiry?.slice(0, 10) || '', riderPhone: '' });
  return (
    <div className="stack">
      <div className="row gap"><Field label="Type"><select {...bind('kind')}><option value="matatu">Matatu</option><option value="bus">Bus</option><option value="boda">Boda</option><option value="taxi">Taxi</option></select></Field><Field label="Daily target"><input type="number" {...bind('dailyTarget', 'number')} /></Field></div>
      <div className="row gap"><Field label="Insurance expires"><input type="date" {...bind('insuranceExpiry')} /></Field><Field label="Inspection expires"><input type="date" {...bind('inspectionExpiry')} /></Field></div>
      <Field label="Rider / driver phone (optional)"><input inputMode="tel" {...bind('riderPhone')} /></Field>
      <Btn loading={busy} onClick={() => run(async () => {
        await api(`/merchant/transport/vehicles/${v.id}`, { method: 'PATCH', body: { kind: f.kind, dailyTarget: f.dailyTarget === '' ? null : Number(f.dailyTarget), insuranceExpiry: f.insuranceExpiry || null, inspectionExpiry: f.inspectionExpiry || null, ...(f.riderPhone ? { riderPhone: f.riderPhone } : {}) } });
        onDone();
      })}>Save</Btn>
      <Msg msg={msg} />
    </div>
  );
}

function Trips() {
  const d = useAsync(() => api('/merchant/transport/trips'), []);
  const fleet = useAsync(() => api('/merchant/transport/fleet'), []);
  const { f, msg, busy, run, bind } = useForm({ vehicleId: '', direction: '' });
  const share = async (vehicleId) => {
    const pos = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), no, { timeout: 8000 }));
    await api('/merchant/transport/location', { method: 'POST', body: { vehicleId, ...pos } });
  };
  const open = (d.data?.items || []).filter((t) => !t.ended_at);
  return (
    <Section title="Trips" badge={open.length || null}>
      <div className="row gap"><select aria-label="Vehicle" {...bind('vehicleId')}><option value="">Vehicle…</option>{(fleet.data?.items || []).map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}</select><input aria-label="Direction" placeholder="e.g. Town → Rongai" {...bind('direction')} /></div>
      <Btn loading={busy} onClick={() => run(async () => { await api('/merchant/transport/trips/start', { method: 'POST', body: { vehicleId: f.vehicleId, direction: f.direction || undefined } }); share(f.vehicleId).catch(() => {}); d.reload(); return 'Trip started'; })}>Start trip</Btn>
      <div className="list">{(d.data?.items || []).slice(0, 30).map((t) => (
        <div key={t.id} className="list-row"><div>{t.plate} {t.direction || ''}<div className="small muted">{fmtDate(t.started_at)}{t.ended_at ? ` → ${fmtDate(t.ended_at)}` : ' · running'}</div></div>
          <span>{kes(t.total)} · {t.passengers} pax {!t.ended_at && <button className="link" onClick={() => run(async () => { const r = await api(`/merchant/transport/trips/${t.id}/end`, { method: 'POST' }); d.reload(); return `Trip ended: ${kes(r.total)} from ${r.passengers} passengers`; })}>End</button>}</span></div>
      ))}</div>
      <Msg msg={msg} />
    </Section>
  );
}

function Stages() {
  const d = useAsync(() => api('/merchant/transport/stages'), []);
  const { f, msg, busy, run, bind } = useForm({ route: '', text: '' });
  const routes = [...new Set((d.data?.items || []).map((s) => s.route))];
  return (
    <Section title="Route stages">
      {routes.map((r) => <div key={r} className="small"><b>{r}:</b> {(d.data.items.filter((s) => s.route === r)).map((s) => s.name).join(' → ')}</div>)}
      <Field label="Route name"><input {...bind('route')} placeholder="Route 125" /></Field>
      <Field label="Stages in order, one per line (name, lat, lng optional)" hint="With GPS, the conductor's app picks the stage automatically."><textarea rows={5} {...bind('text')} placeholder={'Town, -1.2833, 36.8167\nLangata, -1.33, 36.77\nRongai, -1.396, 36.76'} /></Field>
      <Btn loading={busy} onClick={() => run(async () => {
        const stages = f.text.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((r) => r[0]).map(([name, lat, lng]) => ({ name, lat: lat ? Number(lat) : null, lng: lng ? Number(lng) : null }));
        await api('/merchant/transport/stages', { method: 'PUT', body: { route: f.route, stages } }); d.reload();
      })}>Save route</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function SaccoLoan() {
  const members = useAsync(() => api('/merchant/billing/accounts?kind=member'), []);
  const { f, msg, busy, run, bind } = useForm({ accountId: '', amount: '', months: '12', ratePercent: '1' });
  return (
    <Section title="SACCO member loans (record)">
      <p className="small">Members are in Billing → Members; their monthly contributions are bills. Record loans here and bill repayments monthly.</p>
      <select aria-label="Member" {...bind('accountId')}><option value="">Member…</option>{(members.data?.items || []).map((m) => <option key={m.id} value={m.id}>{m.name} · {m.reference}</option>)}</select>
      <div className="row gap"><Field label="Amount"><input type="number" {...bind('amount', 'number')} /></Field><Field label="Months"><input type="number" {...bind('months', 'number')} /></Field><Field label="% / month"><input type="number" step="0.1" {...bind('ratePercent', 'number')} /></Field></div>
      <Btn loading={busy} onClick={() => run(async () => { const r = await api('/merchant/transport/sacco/loan', { method: 'POST', body: { accountId: f.accountId, amount: Number(f.amount), months: Number(f.months), ratePercent: Number(f.ratePercent) } }); return `Recorded. Monthly repayment ${kes(r.monthly)}. ${r.note}`; })}>Record loan</Btn>
      <Msg msg={msg} />
    </Section>
  );
}
