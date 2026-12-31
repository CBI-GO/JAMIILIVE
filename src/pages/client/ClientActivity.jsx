import { useState } from 'react';
import { api, kes, fmtDate } from '../../api.js';
import { useT } from '../../i18n.jsx';
import { ReceiptExtras, shareCard } from '../v6/V6.jsx';
import { Alert, Btn, Empty, Field, Page, StatusPill, useAsync } from '../../components/ui.jsx';

export default function ClientActivity() {
  const { t } = useT();
  const [tab, setTab] = useState('tickets');
  return (
    <Page title={t('activity')}>
      <div className="tabs">
        <button className={tab === 'tickets' ? 'on' : ''} onClick={() => setTab('tickets')}>{t('tickets')}</button>
        <button className={tab === 'payments' ? 'on' : ''} onClick={() => setTab('payments')}>{t('payments')}</button>
      </div>
      {tab === 'tickets' ? <Tickets /> : <Payments />}
    </Page>
  );
}

function Tickets() {
  const { t } = useT();
  const d = useAsync(() => api('/client/tickets'), []);
  const [open, setOpen] = useState(null);
  const [f, setF] = useState({ phone: '', name: '' });
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const send = async (e, no) => {
    e.preventDefault(); setBusy(true); setMsg({});
    try { await api(`/client/tickets/${no}/transfer`, { method: 'POST', body: { phone: f.phone, name: f.name || undefined } }); setMsg({ ok: t('transferred') }); setOpen(null); setF({ phone: '', name: '' }); d.reload(); }
    catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  const list = d.data?.tickets || [];
  return (
    <>
      <Alert kind="ok">{msg.ok}</Alert>
      {!d.loading && list.length === 0 && <Empty>{t('noTickets')}</Empty>}
      {list.map((x) => (
        <div key={x.ticket_no} className={`ticket-card ${x.redeemed_at ? 'used' : ''}`}>
          <div className="row-between">
            <div><b>{x.session_name}</b><div className="muted small">{x.business_name}{x.label ? ` · ${x.label}` : ''}{x.dependent_name ? ` · ${x.dependent_name}` : ''}</div></div>
            <span className={`pill pill-${x.redeemed_at ? 'muted' : 'ok'}`}>{x.redeemed_at ? t('used') : t('valid')}</span>
          </div>
          <div className="ticket-no">{x.ticket_no}</div>
          {x.received && <div className="muted small">{t('from')} {x.from_name}</div>}
          {!x.redeemed_at && x.session_status !== 'closed' && (
            open === x.ticket_no ? (
              <form className="stack" onSubmit={(e) => send(e, x.ticket_no)}>
                <Field label={t('transferTo')}><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field>
                <Field label={t('friendName')}><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
                <Alert>{msg.err}</Alert>
                <Btn loading={busy} type="submit">{t('send')}</Btn>
              </form>
            ) : <button className="link small" onClick={() => { setOpen(x.ticket_no); setMsg({}); }}>{t('transfer')} →</button>
          )}
        </div>
      ))}
    </>
  );
}

function Payments() {
  const { t } = useT();
  const { data, loading, reload } = useAsync(() => api('/client/payments'), []);
  const [open, setOpen] = useState(null);
  const list = data?.payments || [];
  const total = list.filter((p) => p.status === 'SUCCESS').reduce((s, p) => s + Number(p.amount), 0);
  return (
    <>
      <div className="card"><div className="muted small">{t('totalPaid')}</div><div className="big-num">{kes(total)}</div></div>
      {loading && <p className="muted">…</p>}
      {!loading && list.length === 0 && <Empty>{t('noPayments')}</Empty>}
      <div className="card list">
        {list.map((p) => (
          <div key={p.id}>
            <button className="list-row as-btn" onClick={() => setOpen(open === p.id ? null : p.id)}>
              <div><div>{p.merchantName}</div><div className="muted small">{p.sessionName} · {fmtDate(p.createdAt)}</div></div>
              <div className="right"><div>{kes(p.amount)}</div><StatusPill status={p.status} /></div>
            </button>
            {open === p.id && <Receipt p={p} onChange={reload} />}
          </div>
        ))}
      </div>
    </>
  );
}

function Receipt({ p }) {
  const { t } = useT();
  const [rating, setRating] = useState(0);
  const [complaint, setComplaint] = useState('');
  const [msg, setMsg] = useState('');
  const rate = async (n) => { setRating(n); await api(`/client/payments/${p.id}/review`, { method: 'POST', body: { rating: n } }).catch(() => {}); setMsg(t('thanks')); };
  const complain = async (e) => {
    e.preventDefault();
    try { await api(`/client/payments/${p.id}/complaint`, { method: 'POST', body: { message: complaint } }); setComplaint(''); setMsg(t('thanks')); }
    catch (e2) { setMsg(e2.message); }
  };
  return (
    <div className="receipt">
      <div className="receipt-title">{t('receipt')}</div>
      {(p.lines || []).length > 1 && p.lines.map((l, i) => <Row key={i} k={`${l.qty} × ${l.label}`} v={kes(l.amount * l.qty)} />)}
      {Number(p.tip) > 0 && <Row k="Tip" v={kes(p.tip)} />}
      <Row k={t('ticket')} v={p.ticketNo || '—'} />
      <Row k={t('receiptNo')} v={p.transactionCode || '—'} />
      <Row k={t('amount')} v={kes(p.amount)} />
      <Row k={t('status')} v={p.status} />
      {p.resultDesc && p.status !== 'SUCCESS' && <Row k={t('reason')} v={p.resultDesc} />}
      <Row k={t('time')} v={fmtDate(p.completedAt || p.createdAt)} />
      {p.status === 'SUCCESS' && (
        <div className="row-between"><span className="small">{t('rate')}</span>
          <span className="stars">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className={n <= rating ? 'on' : ''} onClick={() => rate(n)} aria-label={`${n} stars`}>★</button>)}</span></div>
      )}
      {p.status === 'SUCCESS' && <><details><summary className="small">Note, warranty, refund, favourite</summary><ReceiptExtras payment={p} /></details>
        <button type="button" className="link small" onClick={() => shareCard({ amount: p.amount, shop: p.merchantName }).catch(() => {})}>Share "Paid with Jamii" on WhatsApp</button></>}
      <form className="row gap" onSubmit={complain}>
        <input className="grow" placeholder={t('complain')} value={complaint} onChange={(e) => setComplaint(e.target.value)} minLength={5} />
        <button className="btn btn-ghost" type="submit" disabled={complaint.length < 5}>{t('send')}</button>
      </form>
      {msg && <span className="small">{msg}</span>}
    </div>
  );
}
const Row = ({ k, v }) => <div className="row-between small"><span className="muted">{k}</span><span>{v}</span></div>;
