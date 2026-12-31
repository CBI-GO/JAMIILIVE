import { useState } from 'react';
import { api, kes, fmtDate } from '../../api.js';
import TapReader from '../../components/TapReader.jsx';
import PhotoCapture, { getLocation } from '../../components/PhotoCapture.jsx';
import { Alert, Btn, Field, Page, QrImage, feedback, useAsync } from '../../components/ui.jsx';

/**
 * Officer app: type a plate (or scan a season sticker) -> PAID / NOT PAID.
 * Not paid -> issue a penalty with an optional photo and clamp; the driver pays by link/QR.
 * Every check and penalty is recorded against the officer.
 */
export default function CountyEnforce() {
  const zones = useAsync(() => api('/county/zones'), []);
  const [plate, setPlate] = useState('');
  const [st, setSt] = useState(null);
  const [scan, setScan] = useState(false);
  const [pen, setPen] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const check = async (e) => {
    e?.preventDefault(); setErr(''); setPen(null); setBusy(true);
    try { const r = await api(`/county/plates/${encodeURIComponent(plate)}`); setSt(r); feedback(r.paid); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  const onSticker = async (p) => {
    const raw = p.qr || p.tap?.url || '';
    const code = (raw.match(/\/p\/check\/([A-Z0-9]+)/i) || [])[1];
    if (!code) { setErr('Not a county sticker QR'); return; }
    setBusy(true);
    try { const r = await api(`/county/stickers/${code}`); feedback(r.valid); setScan(false); setSt({ plate: r.plate, paid: r.valid, sticker: r, tickets: [], penalties: [] }); setPlate(r.plate || ''); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <Page title="Check vehicle" back="/county" nav={false}>
      <form className="row gap" onSubmit={check}>
        <input className="grow plate-input" placeholder="KBX 123A" value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} required />
        <Btn type="submit" loading={busy}>Check</Btn>
      </form>
      <button className="link" onClick={() => setScan(!scan)}>{scan ? 'Close scanner' : 'Scan a season sticker instead'}</button>
      {scan && <TapReader onTap={onSticker} paused={busy} />}
      <Alert>{err}</Alert>

      {st && (
        <>
          <div className={`verdict ${st.paid ? 'verdict-ok' : 'verdict-bad'}`}>
            <div className="verdict-icon">{st.paid ? '✓' : '✕'}</div>
            <div className="verdict-text">
              <b>{st.paid ? 'PAID' : 'NOT PAID'} · {st.plate}</b>
              {st.tickets?.map((t, i) => <span key={i}>{t.zone} until {fmtDate(t.end_at)}</span>)}
              {st.season && <span>Season sticker to {String(st.season.validTo).slice(0, 10)}</span>}
              {st.sticker && <span>{st.sticker.valid ? `Sticker valid to ${String(st.sticker.validTo).slice(0, 10)}` : st.sticker.reason}</span>}
              {!st.paid && st.expiredAt && <span className="small">Last ticket expired {fmtDate(st.expiredAt)}</span>}
            </div>
          </div>
          {st.penalties?.length > 0 && (
            <div className="card stack">
              <b>Unpaid penalties ({st.penalties.length})</b>
              {st.penalties.map((p) => <div key={p.id} className="row-between small"><span>{p.reason}{p.clamped ? ' · clamped' : ''} · {fmtDate(p.created_at)}</span><b>{kes(p.amount)}</b></div>)}
            </div>
          )}
          {!st.paid && !pen && <IssuePenalty plate={st.plate} zones={zones.data?.zones || []} onIssued={setPen} />}
        </>
      )}

      {pen && (
        <div className="card stack center">
          <b>Penalty {pen.code} · {kes(pen.amount)}</b>
          <span className="small">{pen.plate} · {pen.reason}{pen.clamped ? ' · CLAMPED' : ''}</span>
          <div style={{ alignSelf: 'center' }}><QrImage value={pen.payUrl} size={200} /></div>
          <span className="small">Driver scans to pay with M-Pesa. Leave a printed notice on the windscreen with this QR. Owners who registered the plate in Jamii also got a WhatsApp message.</span>
          <code className="code-block">{pen.payUrl}</code>
        </div>
      )}
    </Page>
  );
}

function IssuePenalty({ plate, zones, onIssued }) {
  const [f, setF] = useState({ zoneId: zones.find((z) => z.now?.chargeable)?.id || '', reason: 'No valid parking ticket', clamped: false });
  const [photo, setPhoto] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const issue = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const loc = await getLocation(4000);
      const r = await api('/county/penalties', { method: 'POST', body: { plate, zoneId: f.zoneId || undefined, reason: f.reason, clamped: f.clamped, photo: photo || undefined, lat: loc?.lat, lng: loc?.lng } });
      onIssued(r.penalty);
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <form className="card stack" onSubmit={issue}>
      <b>Issue penalty</b>
      <Field label="Zone"><select value={f.zoneId} onChange={(e) => setF({ ...f, zoneId: e.target.value })}><option value="">—</option>{zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}</select></Field>
      <Field label="Reason"><select value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })}>
        {['No valid parking ticket', 'Parking ticket expired', 'Parked in a no-parking zone', 'Obstruction', 'Parked on a reserved bay'].map((x) => <option key={x}>{x}</option>)}
      </select></Field>
      <label className="check"><input type="checkbox" checked={f.clamped} onChange={(e) => setF({ ...f, clamped: e.target.checked })} /><span>Vehicle clamped (adds clamping fee)</span></label>
      <b className="small">Photo of the vehicle (evidence)</b>
      <PhotoCapture value={photo} onChange={setPhoto} label="Take photo" />
      <Alert>{err}</Alert>
      <Btn variant="danger" loading={busy} type="submit">Issue penalty</Btn>
    </form>
  );
}
