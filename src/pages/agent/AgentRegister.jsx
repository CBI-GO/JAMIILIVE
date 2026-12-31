import { useState } from 'react';
import { api } from '../../api.js';
import TapReader from '../../components/TapReader.jsx';
import { Alert, Btn, Field, Page, feedback } from '../../components/ui.jsx';
import PhotoCapture, { getLocation } from '../../components/PhotoCapture.jsx';

/**
 * Agent registration flow:
 * 1. tap a blank NFC sticker  2. enter customer name + phone (OTP goes to customer)
 * 3. customer reads the OTP to the agent -> agent confirms -> card is live with prompts enabled
 */
export default function AgentRegister() {
  const [step, setStep] = useState('scan');
  const [qr, setQr] = useState('');
  const [cardCode, setCardCode] = useState('');
  const [f, setF] = useState({ name: '', phone: '', idNumber: '' });
  const [photo, setPhoto] = useState('');
  const [photoConsent, setPhotoConsent] = useState(false);
  const [loc, setLoc] = useState(undefined);
  const [otp, setOtp] = useState('');
  const [devCode, setDevCode] = useState('');
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const onScan = async (payload) => {
    if (busy) return;
    setBusy(true); setErr('');
    try {
      const r = await api('/agent/cards/check', { method: 'POST', body: payload });
      feedback(true); setQr(r.kind); setCardCode(r.code); setStep('details');
      getLocation().then(setLoc); // optional: where the registration happened
    } catch (e) { feedback(false); setErr(e.message); } finally { setBusy(false); }
  };

  const start = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      if (photo && !photoConsent) throw new Error('Tick the box to confirm the customer agreed to the photo, or remove it');
      const r = await api('/agent/clients/start', { method: 'POST', body: { cardCode, name: f.name, phone: f.phone, idNumber: f.idNumber || undefined } });
      setDevCode(r.devCode || ''); setF({ ...f, phone: r.phone }); setStep('otp');
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  const confirmOtp = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const r = await api('/agent/clients/confirm', { method: 'POST', body: { phone: f.phone, code: otp, photo: photo || undefined, photoConsent: photo ? photoConsent : undefined, location: loc } });
      feedback(true); setDone(r.client); setStep('done');
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  const reset = () => { setStep('scan'); setQr(''); setCardCode(''); setF({ name: '', phone: '', idNumber: '' }); setPhoto(''); setPhotoConsent(false); setLoc(undefined); setOtp(''); setDone(null); setErr(''); setDevCode(''); };

  return (
    <Page title="Register customer" back="/agent" nav={false}>
      <div className="steps">
        {['scan', 'details', 'otp', 'done'].map((s, i) => <span key={s} className={step === s ? 'on' : ''}>{i + 1}</span>)}
      </div>

      {step === 'scan' && (
        <>
          <p className="lead">Scan a blank Jamii QR card <span className="muted small">(or tap an NFC sticker)</span></p>
          <TapReader onTap={onScan} paused={busy} hint="Hold the blank sticker to the back of your phone" />
          <Alert>{err}</Alert>
        </>
      )}

      {step === 'details' && (
        <form className="stack" onSubmit={start}>
          <Alert kind="ok">{qr === 'nfc_secure' ? 'Secure NFC sticker' : qr === 'nfc_basic' ? 'NFC sticker' : 'Card'} ••••{cardCode.slice(-4)} is ready</Alert>
          <Field label="Customer's full name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
          <Field label="Customer's phone number" hint="A code will be sent to this phone"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
          <Field label="National ID number (optional)" hint="Stops the same person registering twice. Only the last 4 digits are kept readable."><input value={f.idNumber} onChange={(e) => setF({ ...f, idNumber: e.target.value })} /></Field>
          <div className="card stack">
            <b>Photo (optional)</b>
            <span className="muted small">Shown to staff only when they scan this customer, so nobody else can use their card. The customer can remove it anytime.</span>
            <PhotoCapture value={photo} onChange={(v) => { setPhoto(v); if (!v) setPhotoConsent(false); }} />
            {photo && (
              <label className="check small"><input type="checkbox" checked={photoConsent} onChange={(e) => setPhotoConsent(e.target.checked)} />
                <span>The customer agreed to have their photo taken and shown to merchants when scanned.</span></label>
            )}
          </div>
          <div className="muted small">{loc ? `Location captured (±${loc.accuracy} m)` : 'Location not available — registration still works.'}</div>
          <div className="card small muted">Tell the customer: "By sharing the code, you allow Jamii merchants to send you payment prompts. You always approve each payment with your own PIN, and you can turn prompts off anytime."</div>
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg">Send code to customer</Btn>
        </form>
      )}

      {step === 'otp' && (
        <form className="stack" onSubmit={confirmOtp}>
          <p className="lead">Ask {f.name.split(' ')[0]} for the 6-digit code sent to their phone.</p>
          {devCode && <Alert kind="info">Test mode code: <b>{devCode}</b></Alert>}
          <input className="otp-input" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} required />
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg">Confirm & activate card</Btn>
          <button type="button" className="link" onClick={() => setStep('details')}>Back</button>
        </form>
      )}

      {step === 'done' && done && (
        <div className="stack">
          <div className="verdict verdict-ok"><div className="verdict-icon">✓</div>
            <div className="verdict-text"><b>{done.name} is registered</b><span>{done.phone} · card ••••{done.card.slice(-4)}</span><span className="small">{done.isNew ? 'New customer — commission unlocks after their first payment' : 'Existing customer — card linked'}{done.photo ? ' · photo saved' : ''}</span></div>
          </div>
          <Btn className="btn-lg" onClick={reset}>Register next customer</Btn>
        </div>
      )}
    </Page>
  );
}
