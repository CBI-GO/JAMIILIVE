import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, kes, fmtDate, downloadFile } from '../../api.js';
import { Alert, Btn, Field, Page, QrImage, Stat, useAsync } from '../../components/ui.jsx';

const STREAM = { street: 'Street parking', season: 'Season stickers', penalty: 'Penalties', stay: 'Parking lots', lot_pass: 'Lot passes',
  market: 'Markets', cess: 'Cess', buspark: 'Bus parks', parking: 'Parking (flat)', fee: 'Fees', other: 'Other', ticket: 'Tickets', gate_pass: 'Gate passes' };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function CountyHome() {
  const [tab, setTab] = useState('dashboard');
  return (
    <Page title="County revenue">
      <Link to="/county/enforce" className="btn btn-primary btn-lg">Officer: check a vehicle</Link>
      <Link to="/county/more" className="btn btn-ghost">Leaderboard · citizen reports · officer map</Link>
      <Link to="/merchant/billing" className="btn btn-ghost">Rates, stalls, garbage, water, permits</Link>
      <div className="tabs scroll">{['dashboard', 'zones', 'officers', 'penalties', 'stickers', 'settings'].map((x) => <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{x}</button>)}</div>
      {tab === 'dashboard' && <Dashboard />}
      {tab === 'zones' && <Zones />}
      {tab === 'officers' && <Officers />}
      {tab === 'penalties' && <Penalties />}
      {tab === 'stickers' && <Stickers />}
      {tab === 'settings' && <Settings />}
    </Page>
  );
}

function Dashboard() {
  const today = new Date().toISOString().slice(0, 10);
  const [range, setRange] = useState({ from: new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10), to: today });
  const d = useAsync(() => api(`/county/dashboard?from=${range.from}&to=${range.to}`), [range.from, range.to]);
  const x = d.data;
  const total = (x?.byStream || []).reduce((t, s) => t + Number(s.amount), 0);
  const max = Math.max(1, ...(x?.daily || []).map((r) => Number(r.amount)));
  return (
    <div className="stack">
      <div className="grid-2">
        <Field label="From"><input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} /></Field>
        <Field label="To"><input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} /></Field>
      </div>
      {x && (
        <>
          <div className="stats-row">
            <Stat label="Collected" value={kes(total)} tone="ok" />
            <Stat label="Penalties paid" value={`${x.penalties.paid}/${x.penalties.issued}`} />
            <Stat label="Outstanding fines" value={kes(x.penalties.outstanding)} tone={Number(x.penalties.outstanding) ? 'bad' : ''} />
          </div>
          <div className="card stack"><b>Daily collections</b>
            <div className="bars">{x.daily.map((r) => (
              <div key={r.day} className="bar-row"><span className="small">{r.day.slice(5)}</span><div className="bar"><i style={{ width: `${(Number(r.amount) / max) * 100}%` }} /></div><span className="small">{kes(r.amount)}</span></div>
            ))}</div>
          </div>
          <div className="card stack"><b>By revenue stream</b>
            {x.byStream.map((s) => <div key={s.stream} className="row-between small"><span>{STREAM[s.stream] || s.stream}</span><span>{s.payments} · {kes(s.amount)}</span></div>)}
          </div>
          <div className="card stack"><b>By zone</b>
            {x.byZone.map((s) => <div key={s.zone} className="row-between small"><span>{s.zone}</span><span>{s.tickets} tickets · {kes(s.amount)}</span></div>)}
          </div>
          <div className="card stack"><b>By officer</b>
            {x.byOfficer.map((s) => <div key={s.officer} className="row-between small"><span>{s.officer}</span><span>{kes(s.collected)} · fines {s.penalties_paid}/{s.penalties_issued}</span></div>)}
          </div>
          <Btn variant="ghost" onClick={() => downloadFile(`/county/export.csv?from=${range.from}&to=${range.to}`, `county-${range.from}-${range.to}.csv`)}>Export transactions (CSV)</Btn>
        </>
      )}
    </div>
  );
}

function Zones() {
  const d = useAsync(() => api('/county/zones'), []);
  const [f, setF] = useState({ name: '', code: '', rateHour: '', rateDay: 300, maxHours: '', startHour: 7, endHour: 18, freeDays: [0, 6] });
  const [show, setShow] = useState(null);
  const [msg, setMsg] = useState({});
  const add = async (e) => {
    e.preventDefault(); setMsg({});
    try {
      await api('/county/zones', { method: 'POST', body: { name: f.name, code: f.code || undefined, rateHour: Number(f.rateHour) || undefined, rateDay: Number(f.rateDay),
        maxHours: Number(f.maxHours) || undefined, startHour: Number(f.startHour), endHour: Number(f.endHour), freeDays: f.freeDays } });
      setF({ ...f, name: '', code: '' }); d.reload(); setMsg({ ok: 'Zone added' });
    } catch (e2) { setMsg({ err: e2.message }); }
  };
  const toggle = async (z) => { await api(`/county/zones/${z.id}`, { method: 'PATCH', body: { active: !z.active } }); d.reload(); };
  return (
    <div className="stack">
      {(d.data?.zones || []).map((z) => (
        <div key={z.id} className="card stack">
          <div className="row-between"><b>{z.name} <span className="muted small">{z.code}</span></b><span className={`pill pill-${z.now.chargeable ? 'ok' : 'muted'}`}>{z.now.chargeable ? 'charging' : 'free now'}</span></div>
          <span className="small">{z.rate_hour ? `${kes(z.rate_hour)}/h · ` : ''}{kes(z.rate_day)}/day · {z.start_hour}:00–{z.end_hour}:00 · free {z.free_days.map((n) => DAYS[n]).join(', ') || '—'}</span>
          <span className="small">{z.parked_now} paid cars now · {kes(z.today)} today</span>
          <div className="row gap"><button className="link" onClick={() => setShow(show === z.id ? null : z.id)}>{show === z.id ? 'Hide sign' : 'Street sign QR'}</button><button className="link" onClick={() => toggle(z)}>{z.active ? 'Deactivate' : 'Activate'}</button></div>
          {show === z.id && (
            <div className="till-poster">
              <div className="till-title">PAY PARKING HERE</div>
              <div>{z.name}</div>
              <div className="qr-wrap"><QrImage value={z.payUrl} size={220} /></div>
              <div className="small">Scan with your phone camera · type your plate · pay with M-Pesa</div>
              <div className="small">Zone code {z.code} · Never pay cash on the street</div>
              <button className="btn btn-ghost" onClick={() => window.print()}>Print sign</button>
            </div>
          )}
        </div>
      ))}
      <form className="card stack" onSubmit={add}>
        <b>Add zone</b>
        <div className="grid-2">
          <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="CBD Zone A" required /></Field>
          <Field label="Code (on sign)"><input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="CBD-A" /></Field>
          <Field label="Per hour (optional)"><input type="number" value={f.rateHour} onChange={(e) => setF({ ...f, rateHour: e.target.value })} /></Field>
          <Field label="Full day"><input type="number" value={f.rateDay} onChange={(e) => setF({ ...f, rateDay: e.target.value })} required /></Field>
          <Field label="From hour"><input type="number" min="0" max="23" value={f.startHour} onChange={(e) => setF({ ...f, startHour: e.target.value })} /></Field>
          <Field label="To hour"><input type="number" min="1" max="24" value={f.endHour} onChange={(e) => setF({ ...f, endHour: e.target.value })} /></Field>
        </div>
        <div className="chips">{DAYS.map((dn, i) => (
          <button type="button" key={dn} className={`chip ${f.freeDays.includes(i) ? 'on' : ''}`} onClick={() => setF({ ...f, freeDays: f.freeDays.includes(i) ? f.freeDays.filter((x) => x !== i) : [...f.freeDays, i] })}>{dn} free</button>
        ))}</div>
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
        <Btn type="submit">Add zone</Btn>
      </form>
    </div>
  );
}

function Officers() {
  const d = useAsync(() => api('/county/officers'), []);
  const [show, setShow] = useState(null);
  const make = async (o) => { await api(`/county/officers/${o.id}/badge`, { method: 'POST' }); d.reload(); };
  const revoke = async (o) => { if (confirm(`Revoke ${o.name}'s badge?`)) { await api(`/county/officers/${o.id}/badge`, { method: 'DELETE' }); d.reload(); } };
  return (
    <div className="stack">
      <span className="muted small">Add officers under Staff first. Each officer wears a badge QR: motorists scan it to confirm the officer is genuine. Revoke a badge instantly if an officer leaves or misbehaves.</span>
      {(d.data?.officers || []).map((o) => (
        <div key={o.id} className="card stack">
          <div className="row-between"><span><b>{o.name}</b> <span className="muted small">{o.role}</span></span>
            {o.officer_code ? <span className="row gap"><button className="link" onClick={() => setShow(show === o.id ? null : o.id)}>Badge</button><button className="link danger" onClick={() => revoke(o)}>Revoke</button></span>
              : <button className="link" onClick={() => make(o)}>Create badge</button>}
          </div>
          {show === o.id && o.badgeUrl && (
            <div className="family-card"><div><b>{o.name}</b><div className="small">County enforcement officer</div><div className="small">Scan to verify · never pay cash</div></div><QrImage value={o.badgeUrl} size={110} /></div>
          )}
        </div>
      ))}
      <Link to="/merchant/staff" className="link">Manage staff →</Link>
    </div>
  );
}

function Penalties() {
  const [status, setStatus] = useState('unpaid');
  const d = useAsync(() => api(`/county/penalties?status=${status}`), [status]);
  const waive = async (p) => {
    const reason = prompt(`Waive penalty ${p.code} for ${p.plate}? Reason:`);
    if (!reason) return;
    await api(`/county/penalties/${p.id}/waive`, { method: 'POST', body: { reason } }); d.reload();
  };
  return (
    <div className="stack">
      <div className="tabs">{['unpaid', 'paid', 'waived'].map((x) => <button key={x} className={status === x ? 'on' : ''} onClick={() => setStatus(x)}>{x}</button>)}</div>
      <div className="card list">
        {(d.data?.penalties || []).map((p) => (
          <div key={p.id} className="list-row">
            <div><b>{p.plate}</b> {p.clamped && <span className="pill pill-bad">clamped</span>}<div className="muted small">{p.reason} · {p.zone || ''} · {p.officer} · {fmtDate(p.created_at)}</div></div>
            <div className="right"><span>{kes(p.amount)}</span>{status === 'unpaid' && <button className="link small" onClick={() => waive(p)}>Waive</button>}</div>
          </div>
        ))}
        {d.data?.penalties?.length === 0 && <p className="muted small">None.</p>}
      </div>
    </div>
  );
}

function Stickers() {
  const d = useAsync(() => api('/county/stickers'), []);
  const s = useAsync(() => api('/county/settings'), []);
  return (
    <div className="stack">
      {s.data && (
        <div className="card stack">
          <b>Season parking sales link</b>
          <span className="muted small">Share this on the county website, social media and offices. Motorists buy monthly, quarterly or annual stickers and print or show them.</span>
          <code className="code-block">{s.data.seasonUrl}</code>
        </div>
      )}
      <div className="card list">
        {(d.data?.stickers || []).map((p) => (
          <div key={p.id} className="list-row"><div><b>{p.plate}</b><div className="muted small">{p.name || ''} · {p.period} · to {String(p.valid_to).slice(0, 10)}</div></div><span className={`pill pill-${p.status === 'active' ? 'ok' : 'muted'}`}>{p.status}</span></div>
        ))}
        {d.data?.stickers?.length === 0 && <p className="muted small">No stickers sold yet.</p>}
      </div>
    </div>
  );
}

function Settings() {
  const d = useAsync(() => api('/county/settings'), []);
  const [f, setF] = useState(null);
  const [msg, setMsg] = useState({});
  const cur = d.data?.settings;
  const v = f || (cur && { monthly: cur.seasonPrices?.monthly || '', quarterly: cur.seasonPrices?.quarterly || '', annual: cur.seasonPrices?.annual || '', penaltyAmount: cur.penaltyAmount || '', clampFee: cur.clampFee || '' });
  const save = async (e) => {
    e.preventDefault(); setMsg({});
    try {
      await api('/county/settings', { method: 'PATCH', body: { seasonPrices: { monthly: Number(v.monthly) || 0, quarterly: Number(v.quarterly) || 0, annual: Number(v.annual) || 0 },
        penaltyAmount: Number(v.penaltyAmount) || 0, clampFee: Number(v.clampFee) || 0 } });
      setMsg({ ok: 'Saved' }); d.reload();
    } catch (e2) { setMsg({ err: e2.message }); }
  };
  if (!v) return null;
  return (
    <form className="card stack" onSubmit={save}>
      <b>Season parking prices</b>
      <div className="grid-2">
        {['monthly', 'quarterly', 'annual'].map((k) => <Field key={k} label={k}><input type="number" value={v[k]} onChange={(e) => setF({ ...v, [k]: e.target.value })} /></Field>)}
      </div>
      <b>Penalties</b>
      <div className="grid-2">
        <Field label="Penalty amount"><input type="number" value={v.penaltyAmount} onChange={(e) => setF({ ...v, penaltyAmount: e.target.value })} /></Field>
        <Field label="Clamping fee (added)"><input type="number" value={v.clampFee} onChange={(e) => setF({ ...v, clampFee: e.target.value })} /></Field>
      </div>
      <span className="muted small">Use the rates in your county's Finance Act. Markets, cess and bus parks are ordinary collections (New collection → Market fee / Cess / Bus park). Connect your revenue system under Integrations.</span>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <Btn type="submit">Save</Btn>
    </form>
  );
}