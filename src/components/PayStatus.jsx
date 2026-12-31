import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useT } from '../i18n.jsx';
import { Btn, StatusPill } from './ui.jsx';
import { sayAmount } from '../prefs.js';

/** Polls a public payment until it settles and shows the result. pay = { paymentId, token } */
export default function PayStatus({ pay, onRetry, successExtra }) {
  const { t } = useT();
  const [r, setR] = useState(null);
  useEffect(() => {
    if (!pay) return undefined;
    let done = false;
    const tick = async () => {
      try {
        const x = await api(`/pay/status/${pay.paymentId}?k=${pay.token}`);
        setR(x);
        if (['SUCCESS', 'FAILED', 'TIMEOUT'].includes(x.payment.status)) { done = true; sayAmount(x.payment.amount, x.payment.status === 'SUCCESS'); }
      } catch { /* retry */ }
    };
    tick();
    const iv = setInterval(() => { if (!done) tick(); }, 2000);
    return () => clearInterval(iv);
  }, [pay]);
  const st = r?.payment?.status || 'PENDING';
  const money = (n) => `${r?.payment?.currency || 'KES'} ${Number(n || 0).toLocaleString()}`;
  if (st === 'SUCCESS') {
    return (
      <div className="stack center">
        <div className="verdict verdict-ok"><div className="verdict-icon">✓</div><div className="verdict-text"><b>{t('paid')}</b><span>{money(r.payment.amount)} · {r.payment.transactionCode}</span></div></div>
        {r.tickets?.length > 0 && <div className="card"><b>{t('yourTickets')}</b><div className="ticket-chips">{r.tickets.map((x) => <span key={x} className="pill pill-ok">{x}</span>)}</div></div>}
        {successExtra}
        <p className="muted small">{t('receiptSms')}</p>
        {r.receiptUrl && <a className="btn btn-ghost" href={r.receiptUrl}>{t('receipt')}</a>}
      </div>
    );
  }
  if (st === 'FAILED' || st === 'TIMEOUT') {
    return (
      <div className="stack">
        <div className="verdict verdict-bad"><div className="verdict-icon">✕</div><div className="verdict-text"><b>{t('failed')}</b><span>{r?.payment?.resultDesc}</span></div></div>
        {onRetry && <Btn className="btn-lg" onClick={onRetry}>{t('tryAgain')}</Btn>}
      </div>
    );
  }
  return (
    <div className="stack center">
      <div className="phone-wait"><span className="spinner dark" /></div>
      <b>{t('checkPhone')}</b>
      <StatusPill status="PENDING" />
    </div>
  );
}
