/** One receipt for any movement of money. Can be shared, printed or saved as PDF. */
import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { api, fmtDate, kes } from '../api.js';
import Icon, { LogoMark } from '../components/Icon.jsx';
import { STATE } from '../components/Money.jsx';
import { Alert, Btn, Page, useAsync } from '../components/ui.jsx';

const Row = ({ k, v }) => (v ? <div><dt>{k}</dt><dd>{v}</dd></div> : null);
export const receiptText = (r) => [`Jamii receipt: ${kes(r.amount)}`, r.type, r.from && `From ${r.from}`, r.to && `To ${r.to}`, r.code && `Jamii Pay code ${r.code}`, r.network_code && `M-Pesa code ${r.network_code}`, fmtDate(r.done_at || r.created_at), r.mode !== 'live' && 'TEST, not real money'].filter(Boolean).join('\n');
export function ReceiptCard({ r }) {
  return (
    <article className={`rc ${r.status}`}>
      <header><LogoMark size={36} /><b>{r.type}</b>{r.mode !== 'live' && <span className="pill pill-wait">{r.mode === 'test' ? 'Test' : 'Sandbox'}, not real money</span>}</header>
      <div className="rc-sum"><b>{kes(r.amount)}</b><span className={`pill pill-${{ success: 'ok', pending: 'wait', failed: 'bad' }[r.status]}`}>{STATE[r.status]}</span></div>
      {r.why && <p className="bad-text">{r.why}</p>}
      <dl>
        <Row k="From" v={[r.from, r.from_phone].filter(Boolean).join(' · ')} /><Row k="To" v={[r.to, r.to_account].filter(Boolean).join(' · ')} /><Row k="For" v={r.title} />
        {(r.lines || []).length > 1 && r.lines.map((l, i) => <Row key={i} k={`${l.qty} × ${l.label}`} v={kes(l.amount * l.qty)} />)}
        <Row k="Date" v={fmtDate(r.done_at || r.created_at)} /><Row k="Paid with" v={r.channel} /><Row k="Ticket" v={r.ticket_no} /><Row k="Jamii Pay code" v={r.code} /><Row k="M-Pesa code" v={r.network_code} /><Row k="Jamii reference" v={r.reference} />
      </dl>
    </article>
  );
}
export default function Receipt() {
  const { id } = useParams(), d = useAsync(() => api(`/w/activity/${id}`), [id]), r = d.data?.receipt, { reload } = d;
  useEffect(() => { if (r?.status !== 'pending') return undefined; const t = setInterval(reload, 4000); return () => clearInterval(t); }, [r?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const share = async () => { const text = receiptText(r); if (navigator.share) await navigator.share({ title: 'Jamii receipt', text }).catch(() => { }); else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener'); };
  return (
    <Page title="Receipt" back={-1}>
      {d.error && <Alert>{d.error}</Alert>}
      {r && <><ReceiptCard r={r} /><div className="row gap no-print"><Btn onClick={share}><Icon name="share" size={18} /> Share</Btn><Btn variant="ghost" onClick={() => window.print()}>Print or save PDF</Btn></div></>}
    </Page>
  );
}