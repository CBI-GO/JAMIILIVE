import { useState } from 'react';
import { api } from '../../api.js';
import TapReader from '../../components/TapReader.jsx';
import { getLocation } from '../../components/PhotoCapture.jsx';
import { Alert, Btn, Field, Page, feedback } from '../../components/ui.jsx';

/** Replace a lost/damaged card: scan a new blank card -> customer's phone -> customer's OTP -> old cards blocked. */
export default function AgentSwap() {
  const [step, setStep] = useState('scan');
  const [qr, setQr] = useState('');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [otp, setOtp] = useState('');
  const [devCode, setDevCode] = useState('');
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const onScan = async (payload) => {
    if (busy) return;
    setBusy(true); setErr('');
    try { const r = await api('/agent/cards/check', { method: 'POST', body: payload }); feedback(true); setQr(r.code); setStep('phone'); }
    catch (e) { feedback(false); setErr(e.message); } finally { setBusy(false); }
  };
  const start = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const r = await api('/agent/cards/swap/start', { method: 'POST', body: { cardCode: qr, phone } }); setPhone(r.phone); setName(r.name); setDevCode(r.devCode || ''); setStep('otp'); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  const confirm = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { const location = await getLocation(4000); const r = await api('/agent/cards/swap/confirm', { method: 'POST', body: { phone, code: otp, location } }); feedback(true); setDone(r.client); setStep('done'); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <Page title="Replace a card" back="/agent" nav={false}>
      {step === 'scan' && <><p className="lead">Scan the NEW blank card <span className="muted small">(or tap an NFC sticker)</span></p><TapReader onTap={onScan} paused={busy} hint="Hold the new sticker to the back of your phone" /></>}
      {step === 'phone' && (
        <form className="stack" onSubmit={start}>
          <Field label="Customer's phone number"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} required /></Field>
          <Btn loading={busy} type="submit" className="btn-lg">Send code to customer</Btn>
        </form>
      )}
      {step === 'otp' && (
        <form className="stack" onSubmit={confirm}>
          <p className="lead">Ask {name.split(' ')[0]} for the code sent to their phone.</p>
          {devCode && <Alert kind="info">Test mode code: <b>{devCode}</b></Alert>}
          <input className="otp-input" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} required />
          <Btn loading={busy} type="submit" className="btn-lg">Swap card</Btn>
        </form>
      )}
      {step === 'done' && done && (
        <div className="verdict verdict-ok"><div className="verdict-icon">✓</div>
          <div className="verdict-text"><b>New card active</b><span>{done.name} · ••••{done.card.slice(-4)}</span><span className="small">{done.blocked} old card(s) blocked</span></div></div>
      )}
      <Alert>{err}</Alert>
    </Page>
  );
}
