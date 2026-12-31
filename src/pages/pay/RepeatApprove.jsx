import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useT, LangToggle } from '../../i18n.jsx';
import { Alert, Btn } from '../../components/ui.jsx';

/** /p/r/:code — the customer approves a merchant's repeat payment (standing order) with an OTP. */
export default function RepeatApprove() {
  const { code } = useParams();
  const { t } = useT();
  const [md, setMd] = useState(null);
  const [step, setStep] = useState('view');
  const [otp, setOtp] = useState('');
  const [dev, setDev] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api(`/pay/repeat/${code}`).then((r) => setMd(r.mandate)).catch((e) => setErr(e.message)); }, [code]);

  const sendCode = async () => {
    setBusy(true); setErr('');
    try { const r = await api(`/pay/repeat/${code}/otp`, { method: 'POST' }); setDev(r.devCode || ''); setStep('otp'); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const approve = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api(`/pay/repeat/${code}/approve`, { method: 'POST', body: { otp } }); setStep('done'); }
    catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  return (
    <div className="pay-page">
      <header className="pay-head"><Link to="/" className="logo-word" aria-label="Jamii home">jamii</Link><LangToggle /></header>
      <main className="pay-card stack">
        <h2>{t('repeatTitle')}</h2>
        {err && <Alert>{err}</Alert>}{err && !md && <Link className="btn btn-ghost" to="/">Jamii home</Link>}
        {md && (
          <>
            <div className="card stack">
              <b>{md.merchant}</b><span className="muted small">{t('repeatWho')}</span>
              <div className="pay-amount">{md.currency} {Number(md.amount).toLocaleString()}<span>{t('every')} {t(md.frequency)} · {md.description}</span></div>
              <span className="small">{t('firstOn')} {md.nextRun?.slice(0, 10)} · {md.maxRuns ? `${md.maxRuns} ${t('times')}` : t('untilCancel')}</span>
            </div>
            <p className="muted small">{t('repeatNote')}</p>
            {md.status !== 'pending' && step !== 'done' && <Alert kind="info">{md.status}</Alert>}
            {md.status === 'pending' && step === 'view' && <Btn className="btn-lg" loading={busy} onClick={sendCode}>{t('getCode')} ({md.phone})</Btn>}
            {step === 'otp' && (
              <form className="stack" onSubmit={approve}>
                {dev && <Alert kind="info">Test mode code: <b>{dev}</b></Alert>}
                <input className="otp-input" inputMode="numeric" maxLength={6} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} required />
                <Btn className="btn-lg" loading={busy} type="submit">{t('approve')}</Btn>
              </form>
            )}
            {step === 'done' && <Alert kind="ok">{t('approved')} {md.nextRun?.slice(0, 10)}.</Alert>}
          </>
        )}
      </main>
    </div>
  );
}
