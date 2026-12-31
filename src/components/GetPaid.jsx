/**
 * v14.1 Get paid, in one tap: "Scan customer QR" (any amount → prompt on their phone) and "My pay code"
 * (the business's till QR, big, for the customer to scan). Money always lands in the business's own wallet.
 */
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';
import { Alert, Page, QrImage, useAsync } from './ui.jsx';

export function useQuickScan() {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { const r = await api('/merchant/sessions/quick', { method: 'POST' }); nav(`/merchant/sessions/${r.session.id}/collect`); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return { go, busy, err };
}

/** The two big buttons at the top of the business home (and staff home when their role takes payments). */
export function GetPaidBar({ compact }) {
  const q = useQuickScan();
  return (
    <section className={`getpaid ${compact ? 'compact' : ''}`} aria-label="Get paid">
      <button type="button" className="gpb-btn gpb-scan" onClick={q.go} disabled={q.busy}>
        <span className="gpb-ico"><Icon name="scan" size={30} /></span>
        <span className="gpb-txt"><b>{q.busy ? 'Opening…' : 'Scan customer QR'}</b><small>Type amount · they approve</small></span>
      </button>
      <Link to="/merchant/paycode" className="gpb-btn gpb-code">
        <span className="gpb-ico"><Icon name="qr" size={30} /></span>
        <span className="gpb-txt"><b>My pay code</b><small>Customer scans you</small></span>
      </Link>
      {q.err && <Alert>{q.err}</Alert>}
    </section>
  );
}

/** Full screen: the business's pay code, big enough to scan across a counter. */
export function PayCode() {
  const d = useAsync(() => api('/merchant/tools/till'), []);
  const { activeMerchant } = useAuth();
  const q = useQuickScan();
  const t = d.data;
  const [copied, setCopied] = useState(false);
  return (
    <Page title="My pay code" back="/merchant" nav={false}>
      {d.error && <Alert>{d.error}</Alert>}
      <div className="paycode">
        <span className="small">Scan to pay</span>
        <b className="paycode-name">{activeMerchant?.business_name || 'This business'}</b>
        <div className="paycode-qr">{t ? <QrImage value={t.url} size={280} /> : <div className="paycode-skel" />}</div>
        {t && <div className="paycode-code" aria-label="Till code">{t.tillCode.replace(/(.{4})/g, '$1 ').trim()}</div>}
        <span className="small">Phone camera → point → enter amount → PIN. Paid straight to {activeMerchant?.business_name || 'the business'}’s own wallet.</span>
      </div>
      <div className="row gap">
        <button type="button" className="btn btn-ghost grow" onClick={async () => { try { await navigator.clipboard.writeText(t.url); setCopied(true); } catch { /* ignore */ } }} disabled={!t}><Icon name="link" size={16} /> {copied ? 'Copied' : 'Copy link'}</button>
        <Link to="/merchant/till" className="btn btn-ghost grow"><Icon name="receipt" size={16} /> Print poster</Link>
      </div>
      <button type="button" className="btn btn-primary btn-lg" onClick={q.go} disabled={q.busy}><Icon name="scan" size={20} /> Scan customer QR instead</button>
      {q.err && <Alert>{q.err}</Alert>}
    </Page>
  );
}
