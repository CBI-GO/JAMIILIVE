/** The PIN screen after 5 minutes without use. The person and number are remembered. */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { useT } from '../i18n.jsx';
import { Alert, Btn, Field } from './ui.jsx';

export const lastPerson = () => { try { return JSON.parse(localStorage.getItem('tt_last') || 'null'); } catch { return null; } };
export default function Unlock({ onDone, onOther }) {
  const { unlock, logout, signOff } = useAuth(), nav = useNavigate(), sw = useT().lang === 'sw', who = lastPerson(), [pin, setPin] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { await unlock(pin); onDone?.(); } catch (x) { setErr(x.message); setPin(''); } finally { setBusy(false); } };
  return (
    <form className="stack unlock" onSubmit={go}>
      <p className="lead">{sw ? 'Karibu tena' : 'Welcome back'}{who?.name ? <>, <b>{who.name}</b></> : ''}</p>
      <Field label={sw ? 'PIN yako ya Jamii' : 'Your Jamii PIN'}><input autoFocus className="otp-input" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} required minLength={4} /></Field>
      <Alert>{err}</Alert>
      <Btn className="btn-lg" type="submit" loading={busy} disabled={pin.length < 4}>{sw ? 'Fungua' : 'Unlock'}</Btn>
      <button type="button" className="link" onClick={() => { signOff(); onOther?.(); nav('/login?forgot=1'); }}>{sw ? 'Umesahau PIN?' : 'Forgot PIN?'}</button>
      <button type="button" className="link" onClick={() => { logout(); onOther?.(); }}>{sw ? 'Si wewe? Ondoka' : 'Not you? Sign out'}</button>
    </form>
  );
}