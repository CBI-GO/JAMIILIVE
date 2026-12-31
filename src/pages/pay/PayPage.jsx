import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { useT, LangToggle, getLang } from '../../i18n.jsx';
import { useAuth } from '../../auth.jsx';
import { PayWith } from '../../components/Money.jsx';
import { Alert, Btn, Field, StatusPill } from '../../components/ui.jsx';

const money = (n, c = 'KES') => `${c} ${Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`;

/**
 * Public pay page (no login):
 *   /p/m/:code          merchant till QR (customer types amount; tip optional)
 *   /p/m/:code?s=<id>   till QR for a collection with prices/menu
 *   /p/m/:code?staff=T… tip a staff member
 *   /p/l/:code          payment link
 *   /p/s/:code          event presale
 */
export default function PayPage({ kind }) {
  const { code } = useParams();
  const search = new URLSearchParams(useLocation().search);
  const s = search.get('s') || undefined;
  const staff = search.get('staff') || undefined;
  const table = search.get('table') || undefined;
  const { t } = useT(), { user } = useAuth();
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState('');
  const [phone, setPhone] = useState(() => { try { return localStorage.getItem('tt_pay_phone') || ''; } catch { return ''; } });
  const [name, setName] = useState('');
  const [custom, setCustom] = useState('');
  const [qty, setQty] = useState(1);
  const [itemId, setItemId] = useState('');
  const [cart, setCart] = useState({});
  const [tip, setTip] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pay, setPay] = useState(null); // { paymentId, token, status }
  const [result, setResult] = useState(null);
  const [seats, setSeats] = useState(null);
  const [picked, setPicked] = useState([]);
  const [promo, setPromo] = useState('');
  const [promoRes, setPromoRes] = useState(null);
  const [voucher, setVoucher] = useState('');
  const [over18, setOver18] = useState(false);
  const [email, setEmail] = useState('');

  useEffect(() => {
    const q = new URLSearchParams({ kind, code, ...(s ? { s } : {}), ...(staff ? { staff } : {}) });
    api(`/pay/info?${q}`).then((r) => {
      setInfo(r);
      if (r.session?.items?.length) setItemId(r.session.items[0].id);
      if (r.session?.seating && kind === 'event') api(`/pay/seats/${r.session.id}`).then((x) => setSeats(x.seats)).catch(() => {});
    }).catch((e) => setErr(e.message));
  }, [kind, code, s, staff]);

  // poll the payment result
  useEffect(() => {
    if (!pay) return undefined;
    const iv = setInterval(async () => {
      try {
        const r = await api(`/pay/status/${pay.paymentId}?k=${pay.token}`);
        setResult(r);
        if (['SUCCESS', 'FAILED', 'TIMEOUT'].includes(r.payment.status)) clearInterval(iv);
      } catch { /* keep polling */ }
    }, 2000);
    return () => clearInterval(iv);
  }, [pay]);

  const ses = info?.session;
  const currency = info?.merchant?.currency || 'KES';
  const subtotal = useMemo(() => {
    if (!info) return 0;
    if (info.link) return Number(info.link.amount);
    if (!ses) return Number(custom) || 0;
    if (ses.pricingMode === 'menu') return ses.items.reduce((sum, i) => sum + (cart[i.id] || 0) * i.amount, 0);
    if (ses.pricingMode === 'custom') return Number(custom) || 0;
    const n = seats ? picked.length : qty;
    const it = ses.items.find((i) => i.id === itemId);
    if (ses.pricingMode === 'tiers') return Number(it?.current ?? it?.amount ?? 0) * n;
    return Number(ses.price) * n;
  }, [info, ses, custom, cart, itemId, qty, seats, picked]);
  const discount = promoRes && promoRes.forTotal === subtotal ? promoRes.discount : 0;
  const total = subtotal - discount + (info?.tipsEnabled ? tip : 0);
  const checkPromo = async () => {
    try { const r = await api('/pay/promo-check', { method: 'POST', body: { sessionId: ses.id, code: promo, itemId, qty: seats ? picked.length || 1 : qty } }); setPromoRes({ ...r, forTotal: subtotal }); setErr(''); }
    catch (e) { setPromoRes(null); setErr(e.message); }
  };

  const start = async (e, how) => {
    e?.preventDefault(); setErr(''); setBusy(true);
    try {
      const body = { kind, code, s, staff, phone: how ? user.phone : phone, ...how, name: name || undefined, lang: getLang(), table, voucher: voucher || undefined, over18: ses?.ageRestricted ? over18 : undefined };
      if (!info.link) {
        if (!ses || ses.pricingMode === 'custom') body.customAmount = Number(custom);
        else if (ses.pricingMode === 'menu') body.items = Object.entries(cart).filter(([, n]) => n > 0).map(([id, n]) => ({ id, qty: n }));
        else { body.qty = seats ? picked.length : qty; if (ses.pricingMode === 'tiers') body.itemId = itemId; }
        if (seats) body.seatIds = picked;
        if (discount > 0) body.promo = promo;
        if (info.tipsEnabled && tip > 0) body.tip = tip;
      }
      const r = await api('/pay/start', { method: 'POST', body });
      if (!how) try { localStorage.setItem('tt_pay_phone', phone); } catch { /* ignore */ }
      if (r.status === 'FAILED') { if (how) throw new Error(r.resultDesc || t('failed')); setErr(r.resultDesc || t('failed')); }
      else if (how) return r;
      else { setPay(r); setResult(null); }
    } catch (e2) { if (how) throw e2; setErr(e2.message); } finally { setBusy(false); }
    return null;
  };

  const status = result?.payment?.status || (pay ? 'PENDING' : null);

  return (
    <div className="pay-page">
      <header className="pay-head">
        <Link to="/" className="logo-word" aria-label="Jamii home">jamii</Link>
        <LangToggle />
      </header>
      {!info && !err && <p className="muted center">…</p>}
      {err && !info && <main className="pay-card"><h2>This code cannot be paid</h2><Alert>{err}</Alert><p className="small muted">Nothing was charged. Ask the shop to show its Jamii code again.</p><Link className="btn btn-primary" to="/scan">Scan again</Link><Link className="btn btn-ghost" to="/">Jamii home</Link></main>}
      {info && (
        <main className="pay-card">
          <div className="pay-merchant">
            <span className="muted small">{t('payTo')}</span>
            <h2>{info.merchant.name} {info.merchant.verified && <span className="pill pill-ok" title="Jamii checked this business's documents">✓ Verified</span>}</h2>
            {table && <span className="pill">Table {table}</span>}
            {info.merchant.location && <span className="muted small">{info.merchant.location}</span>}
            {ses && <b>{ses.name}</b>}
            {ses?.description && <p className="small">{ses.description}</p>}
            {info.staff && <span className="pill pill-ok">{t('tipFor')} {info.staff.name}</span>}
            {ses?.isTraining && <span className="pill pill-wait">TRAINING</span>}
            {ses?.happyHours?.length > 0 && <span className="pill pill-ok">Happy hour prices apply automatically</span>}
          </div>

          {info.closed ? <Alert kind="info">{info.closed}</Alert> : status ? (
            <PayResult status={status} result={result} t={t} onRetry={() => { setPay(null); setResult(null); }} currency={currency} />
          ) : (
            <form className="stack" onSubmit={user ? (e) => e.preventDefault() : start}>
              {info.link && <div className="pay-amount">{money(info.link.amount, currency)}<span>{info.link.description}</span></div>}

              {!info.link && (!ses || ses.pricingMode === 'custom') && (
                <Field label={t('amountToPay')}><input className="big-input" type="number" inputMode="decimal" min="1" value={custom} onChange={(e) => setCustom(e.target.value)} required /></Field>
              )}
              {ses?.pricingMode === 'tiers' && (
                <div className="chips">{ses.items.map((i) => (
                  <button type="button" key={i.id} className={`chip ${itemId === i.id ? 'on' : ''}`} onClick={() => { setItemId(i.id); setPicked([]); }}>
                    {i.label} · {i.current != null && Number(i.current) < Number(i.amount) ? <><s className="muted">{money(i.amount, currency)}</s> {money(i.current, currency)} early bird</> : money(i.amount, currency)}
                  </button>
                ))}</div>
              )}
              {ses?.pricingMode === 'menu' && (
                <div className="menu-list">{ses.items.map((i) => (
                  <div key={i.id} className={`menu-row ${i.available === false || i.stock === 0 ? 'off' : ''}`}>
                    {i.image && <img src={i.image} alt="" width={52} height={52} className="menu-img" />}
                    <span className="grow">{i.label}<br /><span className="muted small">{money(i.amount, currency)}{i.available === false || i.stock === 0 ? ' · sold out' : i.stock != null && i.stock <= 5 ? ` · only ${i.stock} left` : ''}</span></span>
                    {i.available === false || i.stock === 0 ? null : <Stepper value={cart[i.id] || 0} min={0} max={Math.min(ses.maxQty, i.stock ?? 999)} onChange={(n) => setCart({ ...cart, [i.id]: n })} />}
                  </div>
                ))}</div>
              )}
              {seats && <SeatPicker seats={seats.filter((x) => !itemId || !x.itemId || x.itemId === itemId)} picked={picked} max={ses.maxPerPerson || ses.maxQty} onChange={setPicked} />}
              {ses && !seats && ['fixed', 'tiers'].includes(ses.pricingMode) && (
                <div className="row-between"><span>{t('quantity')}{ses.ticketsLeft != null && <span className="muted small"> · {ses.ticketsLeft} {t('ticketsLeft')}</span>}</span>
                  <Stepper value={qty} min={1} max={Math.min(ses.maxQty, ses.ticketsLeft ?? 99)} onChange={setQty} /></div>
              )}
              {kind === 'event' && subtotal > 0 && (
                <div className="row gap">
                  <input className="grow" placeholder="Promo code" value={promo} onChange={(e) => { setPromo(e.target.value.toUpperCase()); setPromoRes(null); }} />
                  <button type="button" className="btn btn-ghost" onClick={checkPromo} disabled={!promo}>Apply</button>
                </div>
              )}
              {subtotal > 0 && (
                <details><summary className="small">Have a gift voucher or points code?</summary>
                  <input aria-label="Voucher code" placeholder="Voucher code" value={voucher} onChange={(e) => setVoucher(e.target.value.toUpperCase())} />
                  <span className="muted small">Applied when you pay. You're prompted only for the rest.</span></details>
              )}
              {discount > 0 && <Alert kind="ok">Promo {promoRes.code}: −{money(discount, currency)}</Alert>}
              {info.tipsEnabled && subtotal > 0 && (
                <div className="stack" style={{ gap: 6 }}>
                  <span className="field-label">{t('tipOptional')}</span>
                  <div className="chips">
                    {[0, ...[0.05, 0.1].map((p) => Math.max(10, Math.round(subtotal * p / 10) * 10)), 50].filter((v, i, a) => a.indexOf(v) === i).map((v) => (
                      <button type="button" key={v} className={`chip ${tip === v ? 'on' : ''}`} onClick={() => setTip(v)}>{v === 0 ? t('noTip') : money(v, currency)}</button>
                    ))}
                  </div>
                </div>
              )}
              {!user && <><Field label={t('yourPhone')}><input inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" required /></Field>
              <Field label={t('yourName')}><input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></Field></>}
              {ses?.ageRestricted && <label className="check"><input type="checkbox" checked={over18} onChange={(e) => setOver18(e.target.checked)} required /> <span>I am 18 or older. I'll show ID at the gate.</span></label>}
              <Alert>{err}</Alert>
              {ses?.ticketsLeft === 0 ? <Waitlist sessionId={ses.id} phone={user?.phone || phone} name={name} /> : user ? (
                <PayWith amount={total} disabled={ses?.ageRestricted && !over18} pay={(how) => start(null, how)} onDone={(r) => { setPay(r); setResult(null); }} />
              ) : (
                <Btn loading={busy} type="submit" className="btn-lg" disabled={!(total > 0)}>{`${t('payNow')} ${money(total, currency)}`}</Btn>
              )}
              {!user && <p className="muted small center">{t('secure')}</p>}
              {info.merchant.cardsEnabled && !info.link && total > 0 && (
                <details><summary className="small">Visitor? Pay by card</summary>
                  <input aria-label="Email for card receipt" type="email" placeholder="Email (optional)" value={email} onChange={(e) => setEmail(e.target.value)} />
                  <Btn variant="ghost" type="button" disabled={!phone} onClick={async () => {
                    try {
                      const body = { kind, code, s, phone, name: name || undefined, email: email || undefined };
                      if (!ses || ses.pricingMode === 'custom') body.customAmount = Number(custom);
                      else if (ses.pricingMode === 'menu') body.items = Object.entries(cart).filter(([, n]) => n > 0).map(([id, n]) => ({ id, qty: n }));
                      else { body.qty = qty; if (ses.pricingMode === 'tiers') body.itemId = itemId; }
                      const r = await api('/pay/card/start', { method: 'POST', body });
                      location.href = r.checkoutUrl;
                    } catch (e2) { setErr(e2.message); }
                  }}>Pay {money(subtotal, currency)} by card</Btn></details>
              )}
            </form>
          )}
        </main>
      )}
    </div>
  );
}

function PayResult({ status, result, t, onRetry, currency }) {
  if (status === 'SUCCESS') {
    return (
      <div className="stack center">
        <div className="verdict verdict-ok"><div className="verdict-icon">✓</div><div className="verdict-text"><b>{t('paid')}</b><span>{money(result.payment.amount, currency)} · {result.payment.transactionCode}</span></div></div>
        {result.tickets?.length > 0 && (
          <div className="card"><b>{t('yourTickets')}</b><div className="ticket-chips">{result.tickets.map((x) => <span key={x} className="pill pill-ok">{x}</span>)}</div></div>
        )}
        <p className="muted small">{t('receiptSms')}</p>
        {result.receiptUrl && <a className="btn btn-ghost" href={result.receiptUrl}>{t('receipt')}</a>}
      </div>
    );
  }
  if (status === 'FAILED' || status === 'TIMEOUT') {
    return (
      <div className="stack">
        <div className="verdict verdict-bad"><div className="verdict-icon">✕</div><div className="verdict-text"><b>{t('failed')}</b><span>{result?.payment?.resultDesc}</span></div></div>
        <Btn className="btn-lg" onClick={onRetry}>{t('tryAgain')}</Btn>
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

export function Stepper({ value, onChange, min = 0, max = 99 }) {
  return (
    <div className="stepper">
      <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label="Less">−</button>
      <span>{value}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label="More">+</button>
    </div>
  );
}

function SeatPicker({ seats, picked, max = 10, onChange }) {
  const sections = [...new Set(seats.map((x) => x.section))];
  const toggle = (id) => onChange(picked.includes(id) ? picked.filter((x) => x !== id) : picked.length >= max ? picked : [...picked, id]);
  return (
    <div className="seat-picker">
      {sections.map((sec) => {
        const rows = [...new Set(seats.filter((x) => x.section === sec).map((x) => x.row))];
        return (
          <div key={sec} className="stack" style={{ gap: 4 }}>
            <b className="small">{sec}</b>
            {rows.map((row) => (
              <div key={row} className="seat-row"><span className="seat-rowlabel">{row}</span>
                {seats.filter((x) => x.section === sec && x.row === row).map((x) => (
                  <button type="button" key={x.id} disabled={!x.free} className={`seat ${picked.includes(x.id) ? 'on' : ''}`} onClick={() => toggle(x.id)} aria-label={x.label}>{x.no}</button>
                ))}
              </div>
            ))}
          </div>
        );
      })}
      <span className="small muted">{picked.length ? `Selected: ${seats.filter((x) => picked.includes(x.id)).map((x) => x.label).join(', ')}` : 'Tap seats to choose'}</span>
    </div>
  );
}

function Waitlist({ sessionId, phone, name }) {
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const join = async () => {
    try { await api('/pay/waitlist', { method: 'POST', body: { sessionId, phone, name: name || undefined } }); setDone(true); }
    catch (e) { setErr(e.message); }
  };
  return done ? <Alert kind="ok">You're on the waiting list. We tell you in the Jamii app if tickets come back.</Alert> : (
    <div className="stack"><Alert kind="info">Sold out.</Alert><button type="button" className="btn btn-primary btn-lg" onClick={join} disabled={!phone}>Join the waiting list</button>{err && <Alert>{err}</Alert>}</div>
  );
}