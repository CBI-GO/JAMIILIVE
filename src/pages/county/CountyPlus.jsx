/** v4 county extras: officer leaderboard & targets, citizen reports, officer location heatmap. */
import { useEffect, useState } from 'react';
import { api, kes, fmtDate } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Btn, Page, QrImage, useAsync } from '../../components/ui.jsx';
import { Section, useForm, Msg, Bars } from '../../components/kit.jsx';

export default function CountyPlus() {
  const { activeMerchant } = useAuth();
  return (
    <Page title="County: more" back="/county">
      <Leaderboard />
      <Reports till={activeMerchant?.tillCode} />
      <Heatmap />
      <ShareOnDuty />
    </Page>
  );
}

function Leaderboard() {
  const d = useAsync(() => api('/merchant/billing/leaderboard'), []);
  const rows = d.data?.items || [];
  return (
    <Section title="Officer leaderboard (this month)" open>
      <Bars rows={rows} label={(r) => r.name} value={(r) => r.month} />
      <table className="table"><thead><tr><th>Officer</th><th className="num">Today</th><th className="num">Target</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.name}><td>{r.name}<div className="muted small">{r.officer_code}</div></td><td className="num">{kes(r.today)}</td><td className="num">{r.daily_target ? `${Math.round((Number(r.today) / Number(r.daily_target)) * 100)}%` : '—'}</td></tr>)}</tbody></table>
      <span className="muted small">Set each officer's daily target in Staff.</span>
    </Section>
  );
}

function Reports({ till }) {
  const d = useAsync(() => api('/merchant/billing/reports'), []);
  const { msg, run } = useForm({});
  const url = till ? `${location.origin}/p/report/${till}` : '';
  return (
    <Section title="Citizen reports" badge={(d.data?.items || []).filter((r) => r.status === 'new').length || null}>
      <p className="small">Print this QR on officer badges and county offices. Citizens report bribes or harassment anonymously; reports come here, not to the officer.</p>
      {url && <QrImage value={url} size={140} />}
      {(d.data?.items || []).map((r) => (
        <div key={r.id} className="card stack"><div className="row between"><b>{r.kind.replace('_', ' ')}</b><span className="small">{fmtDate(r.created_at)}</span></div>
          <p className="small">{r.message}</p><div className="small muted">{r.officer_code ? `Officer ${r.officer_code} · ` : ''}{r.location || ''}{r.phone ? ` · ${r.phone}` : ' · anonymous'}</div>
          <div className="chips">{['new', 'investigating', 'closed'].map((s) => <button key={s} className={`chip ${r.status === s ? 'on' : ''}`} onClick={() => run(async () => { await api(`/merchant/billing/reports/${r.id}`, { method: 'POST', body: { status: s } }); d.reload(); })}>{s}</button>)}</div></div>
      ))}
      <Msg msg={msg} />
    </Section>
  );
}

function Heatmap() {
  const [hours, setHours] = useState(24);
  const d = useAsync(() => api(`/merchant/billing/heatmap?hours=${hours}`), [hours]);
  const cells = d.data?.cells || [];
  const max = Math.max(1, ...cells.map((c) => Number(c.n)));
  const lats = cells.map((c) => Number(c.lat)), lngs = cells.map((c) => Number(c.lng));
  const [a, b, c, e] = [Math.min(...lats), Math.max(...lats), Math.min(...lngs), Math.max(...lngs)];
  return (
    <Section title="Where officers worked">
      <div className="chips">{[2, 24, 168].map((h) => <button key={h} className={`chip ${hours === h ? 'on' : ''}`} onClick={() => setHours(h)}>{h === 168 ? '7 days' : `${h}h`}</button>)}</div>
      {cells.length ? (
        <svg viewBox="0 0 300 200" className="heat" role="img" aria-label="Officer coverage">
          {cells.map((x, k) => {
            const px = e > c ? ((Number(x.lng) - c) / (e - c)) * 280 + 10 : 150;
            const py = b > a ? 190 - ((Number(x.lat) - a) / (b - a)) * 180 : 100;
            return <circle key={k} cx={px} cy={py} r={4 + 8 * (Number(x.n) / max)} fill="var(--forest)" fillOpacity={0.15 + 0.6 * (Number(x.n) / max)}><title>{x.n} location pings</title></circle>;
          })}
        </svg>
      ) : <p className="muted small">No locations yet. Officers share location from the Enforce screen while on duty.</p>}
      <div className="list">{(d.data?.officers || []).map((o, k) => <a key={k} className="list-row" href={`https://www.openstreetmap.org/?mlat=${o.lat}&mlon=${o.lng}#map=17/${o.lat}/${o.lng}`} target="_blank" rel="noreferrer"><span>{o.name}</span><span className="small">{fmtDate(o.at)}</span></a>)}</div>
    </Section>
  );
}

/** Officers on duty: share location every 5 minutes while this screen is open. */
function ShareOnDuty() {
  const [on, setOn] = useState(false);
  const [last, setLast] = useState(null);
  useEffect(() => {
    if (!on || !navigator.geolocation) return undefined;
    const ping = () => navigator.geolocation.getCurrentPosition((p) => api('/merchant/billing/ping', { method: 'POST', body: { lat: p.coords.latitude, lng: p.coords.longitude } }).then(() => setLast(new Date())).catch(() => {}), () => {}, { timeout: 10000 });
    ping(); const iv = setInterval(ping, 300000); return () => clearInterval(iv);
  }, [on]);
  return (
    <Section title="I'm on duty">
      <p className="small">Shares your location with supervisors every 5 minutes while this is on. It stops when you turn it off or close the app.</p>
      <Btn variant={on ? 'ghost' : 'primary'} onClick={() => setOn(!on)}>{on ? 'Go off duty' : 'Start duty'}</Btn>
      {last && <span className="small muted">Last shared {last.toLocaleTimeString()}</span>}
    </Section>
  );
}
