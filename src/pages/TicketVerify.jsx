import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useT, LangToggle } from '../i18n.jsx';
import { useAsync } from '../components/ui.jsx';

/** Public receipt / ticket check — the link inside every receipt. With the receipt key (?k=) the owner can rate and opt in to offers. */
export default function TicketVerify() {
  const { ticketNo } = useParams();
  const k = new URLSearchParams(useLocation().search).get('k') || '';
  const { t } = useT();
  const d = useAsync(() => api(`/public/tickets/${encodeURIComponent(ticketNo)}?k=${encodeURIComponent(k)}`), [ticketNo]);
  const [rating, setRating] = useState(0);
  const [sub, setSub] = useState(null);
  const [thanks, setThanks] = useState('');
  const x = d.data;
  const money = (n) => `${x?.currency || 'KES'} ${Number(n || 0).toLocaleString()}`;
  const rate = async (n) => { setRating(n); await api(`/public/tickets/${ticketNo}/review`, { method: 'POST', body: { k, rating: n } }).catch(() => {}); setThanks(t('thanks')); };
  const toggleSub = async (on) => { setSub(on); await api(`/public/tickets/${ticketNo}/subscribe`, { method: 'POST', body: { k, on } }).catch(() => {}); };
  const subscribed = sub ?? x?.subscribed;
  const stars = rating || x?.review?.rating || 0;
  return (
    <div className="page"><main className="content">
      <div className="row-between"><Link to="/" className="logo-word" style={{ color: 'var(--forest)' }} aria-label="Jamii home">jamii</Link><LangToggle /></div>
      {d.loading && <p className="muted center">…</p>}
      {d.error && <div className="verdict verdict-bad"><div className="verdict-icon">✕</div><div className="verdict-text"><b>{t('ticketNotFound')}</b><span>{ticketNo}</span></div></div>}
      {d.error && <Link className="btn btn-ghost" to="/my-events">My tickets</Link>}
      {x && (
        <>
          <div className={`verdict ${x.valid && !x.used ? 'verdict-ok' : 'verdict-bad'}`}>
            <div className="verdict-icon">{x.valid ? (x.used ? '!' : '✓') : '✕'}</div>
            <div className="verdict-text">
              <b>{x.training ? t('training') : !x.valid ? t('notPaid') : x.used ? t('paidUsed') : t('paidValid')}</b>
              <span>{x.ticketNo}{x.label ? ` · ${x.label}` : ''}</span>
            </div>
          </div>
          <div className="receipt card">
            <div className="receipt-title">{x.merchant}</div>
            <Row k={t('forLabel')} v={x.session} /><Row k={t('amount')} v={money(x.amount)} /><Row k={t('receipt')} v={x.receipt || '—'} />
            <Row k={t('paidAt')} v={x.paidAt || '—'} /><Row k={t('phone')} v={x.phone} />{x.used && <Row k={t('usedAt')} v={x.usedAt} />}
          </div>
          {x.owner && x.valid && (
            <div className="card stack">
              <div className="row-between"><span>{t('rate')}</span>
                <span className="stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={n <= stars ? 'on' : ''} onClick={() => rate(n)} aria-label={`${n} stars`}>★</button>)}</span></div>
              {thanks && <span className="small">{thanks}</span>}
              <label className="check small"><input type="checkbox" checked={!!subscribed} onChange={(e) => toggleSub(e.target.checked)} /><span>{t('getOffers')}</span></label>
            </div>
          )}
        </>
      )}
    </main></div>
  );
}
const Row = ({ k, v }) => <div className="row-between small"><span className="muted">{k}</span><span>{v}</span></div>;
