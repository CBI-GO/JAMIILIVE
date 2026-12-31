import { useCallback, useEffect, useRef, useState } from 'react';
import { sayAmount } from '../../prefs.js';
import { Link, useParams } from 'react-router-dom';
import { api, fmtTime } from '../../api.js';
import TapReader from '../../components/TapReader.jsx';
import { PinPad } from '../../components/Money.jsx';
import { StatusPill, feedback, VerifiedTick } from '../../components/ui.jsx';
import { Stepper } from '../pay/PayPage.jsx';
import { printReceipt, printerConnected } from '../../printer.js';

const money = (n, c = 'KES') => `${c} ${Number(n || 0).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`;

/**
 * The collection screen:
 *  (pick price option / menu items / amount / quantity) -> scan QR (or type code) -> prompt -> live status
 *  "Next" resumes scanning while earlier prompts finish. Auto-next resumes by itself.
 */
export default function Collect() {
  const { id } = useParams();
  const [session, setSession] = useState(null);
  const [current, setCurrent] = useState(null);
  const [payments, setPayments] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [summary, setSummary] = useState(null);
  const [autoNext, setAutoNext] = useState(() => localStorage.getItem('tt_autonext') !== '0');
  const [autoPrint, setAutoPrint] = useState(() => localStorage.getItem('tt_autoprint') === '1');
  const [sending, setSending] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [typed, setTyped] = useState('');
  // order picked before scanning
  const [qty, setQty] = useState(1);
  const [itemId, setItemId] = useState('');
  const [cart, setCart] = useState({});
  const [custom, setCustom] = useState('');
  const busyRef = useRef(false);
  const printedRef = useRef(new Set());

  const cur = current?.payment;
  const currency = session?.currency || 'KES';

  const poll = useCallback(async () => {
    try {
      const r = await api(`/merchant/sessions/${id}/payments`);
      setPayments(r.payments); setSummary(r.summary); if (r.attendance) setAttendance(r.attendance);
      setCurrent((c) => {
        if (!c?.payment) return c;
        const upd = r.payments.find((p) => p.id === c.payment.id);
        if (upd && upd.status !== c.payment.status) {
          feedback(upd.status === 'SUCCESS');
          if (['SUCCESS', 'FAILED'].includes(upd.status)) sayAmount(upd.amount, upd.status === 'SUCCESS');
          return { ...c, payment: { ...c.payment, ...upd } };
        }
        return c;
      });
    } catch { /* keep last state */ }
  }, [id]);

  useEffect(() => {
    api(`/merchant/sessions/${id}`).then((r) => {
      setSession(r.session);
      if (r.session.items?.length) setItemId(r.session.items[0].id);
    }).catch(() => {});
    poll();
    const t = setInterval(poll, 2000);
    return () => clearInterval(t);
  }, [id, poll]);

  useEffect(() => { localStorage.setItem('tt_autonext', autoNext ? '1' : '0'); }, [autoNext]);
  useEffect(() => { localStorage.setItem('tt_autoprint', autoPrint ? '1' : '0'); }, [autoPrint]);
  useEffect(() => { try { localStorage.setItem('tt_active_session', JSON.stringify({ id, at: Date.now() })); } catch { /* ignore */ } }, [id]);

  // auto-print paid receipts
  useEffect(() => {
    if (!autoPrint || cur?.status !== 'SUCCESS' || printedRef.current.has(cur.id) || !printerConnected()) return;
    printedRef.current.add(cur.id);
    api(`/merchant/sessions/${id}/payments/${cur.id}/receipt`).then(printReceipt).catch(() => {});
  }, [autoPrint, cur, id]);

  const orderBody = () => {
    if (!session) return {};
    if (session.pricingMode === 'menu') return { items: Object.entries(cart).filter(([, n]) => n > 0).map(([iid, n]) => ({ id: iid, qty: n })) };
    if (session.pricingMode === 'custom') return { customAmount: Number(custom) };
    if (session.pricingMode === 'tiers') return { itemId, qty };
    return { qty };
  };
  const orderTotal = () => {
    if (!session) return 0;
    if (session.pricingMode === 'menu') return session.items.reduce((s, i) => s + (cart[i.id] || 0) * i.amount, 0);
    if (session.pricingMode === 'custom') return Number(custom) || 0;
    if (session.pricingMode === 'tiers') return (session.items.find((i) => i.id === itemId)?.amount || 0) * qty;
    return Number(session.price) * qty;
  };
  const isAttendance = session?.kind === 'attendance';
  const orderReady = isAttendance || orderTotal() > 0;

  const resetOrder = () => { setQty(1); setCart({}); setCustom(''); };

  // pay-for-me QRs for people without a phone need a second code: their PIN card (scanned next) or a typed PIN
  const secondRef = useRef(null);
  const onScan = async (payload, extra = null) => {
    if (busyRef.current) return;
    if (!orderReady) { feedback(false); setCurrent({ error: session.pricingMode === 'menu' ? 'Pick items first' : 'Enter the amount first', at: Date.now() }); return; }
    const sec = secondRef.current;
    if (sec && !extra && sec.mode === 'PIN_QR_REQUIRED') extra = { pinQr: payload.qr || payload.tap?.text || payload.tap?.url || '' };
    const base = sec && extra ? sec.payload : payload;
    busyRef.current = true; setSending(true);
    try {
      const r = await api(`/merchant/sessions/${id}/scan`, { method: 'POST', body: { ...base, ...orderBody(), ...(extra || {}) } });
      secondRef.current = null;
      feedback(true);
      if (r.attendance) setCurrent({ attendance: r.attendance, identity: r.identity, at: Date.now() });
      else if (r.preview) setCurrent({ preview: r.preview, identity: r.identity, at: Date.now() });
      else { setCurrent({ payment: r.payment, identity: r.identity, duplicate: r.duplicate, at: Date.now() }); resetOrder(); }
      poll();
    } catch (e) {
      if (['PIN_QR_REQUIRED', 'PIN_REQUIRED', 'PIN_WRONG'].includes(e.code)) {
        const mode = e.code === 'PIN_WRONG' ? sec?.mode : e.code;
        secondRef.current = { mode, payload: base };
        setCurrent({ second: { mode, msg: e.message, wrong: e.code === 'PIN_WRONG' }, at: Date.now() });
        feedback(e.code !== 'PIN_WRONG');
      } else {
        secondRef.current = null;
        feedback(false);
        setCurrent({ error: e.message, code: e.code, at: Date.now() });
      }
    } finally {
      setSending(false);
      busyRef.current = false;
    }
  };
  const cancelSecond = () => { secondRef.current = null; setCurrent(null); };

  const confirmPreview = async () => {
    setSending(true);
    try {
      const r = await api(`/merchant/sessions/${id}/previews/${current.preview.id}/confirm`, { method: 'POST' });
      setCurrent((c) => ({ payment: r.payment, identity: c.identity, duplicate: r.duplicate, at: Date.now() })); resetOrder(); poll();
    } catch (e) { feedback(false); setCurrent({ error: e.message, at: Date.now() }); }
    finally { setSending(false); }
  };
  const notThisPerson = async () => {
    try {
      if (current.preview) await api(`/merchant/sessions/${id}/previews/${current.preview.id}/reject`, { method: 'POST' });
      else if (current.payment) await api(`/merchant/sessions/${id}/payments/${current.payment.id}/not-this-person`, { method: 'POST' });
      feedback(false);
      setCurrent({ error: 'Reported: not the owner. No charge without the owner\'s PIN; the owner has been told by WhatsApp.', at: Date.now() });
    } catch (e) { setCurrent({ error: e.message, at: Date.now() }); }
  };
  const printCurrent = async () => {
    try { await printReceipt(await api(`/merchant/sessions/${id}/payments/${cur.id}/receipt`)); }
    catch (e) { setCurrent((c) => ({ ...c, printError: e.message })); }
  };

  const scannerPaused = sending || (!!current && !current.attendance && !(current.second?.mode === 'PIN_QR_REQUIRED') && !(autoNext && cur && cur.status !== 'FAILED'));
  useEffect(() => {
    if (!autoNext || !current) return undefined;
    if (current.error || current.preview || cur?.status === 'FAILED') return undefined;
    const t = setTimeout(() => setCurrent(null), current.attendance ? 1800 : 2500);
    return () => clearTimeout(t);
  }, [autoNext, current, cur?.status]);

  const recent = payments.slice(0, 30);
  const failed = payments.filter((p) => ['FAILED', 'TIMEOUT'].includes(p.status));
  const repromptAll = async () => { await api(`/merchant/sessions/${id}/reprompt-failed`, { method: 'POST' }).catch(() => {}); poll(); };

  return (
    <div className="collect">
      {session?.isTraining && <div className="training-bar">TRAINING MODE — fake payments, no WhatsApp, not counted</div>}
      <header className="collect-top">
        <Link to={`/merchant/sessions/${id}`} className="icon-btn light" aria-label="Back">←</Link>
        <div className="grow">
          <div className="collect-title">{session?.name || '…'}</div>
          <div className="collect-sub">{isAttendance ? 'Attendance' : session?.pricingMode === 'fixed' ? `${money(session.price, currency)} per scan` : session?.pricingMode === 'custom' ? 'Any amount' : 'Pick, then scan'}</div>
        </div>
        <div className="collect-total">
          {isAttendance ? summary?.attendance_count ?? 0 : summary ? money(summary.collected, currency) : '—'}
          <span>{isAttendance ? 'checked in' : `${summary?.paid_count ?? 0} paid`}</span>
        </div>
      </header>

      {/* ---- what is being bought ---- */}
      {session && !isAttendance && session.pricingMode !== 'fixed' && (
        <div className="order-bar">
          {session.pricingMode === 'tiers' && (
            <div className="chips scroll-x">{session.items.map((i) => (
              <button key={i.id} type="button" className={`chip ${itemId === i.id ? 'on' : ''}`} onClick={() => setItemId(i.id)}>{i.label} · {i.amount}</button>
            ))}</div>
          )}
          {session.pricingMode === 'menu' && (
            <div className="chips scroll-x">{session.items.map((i) => (
              <button key={i.id} type="button" className={`chip ${cart[i.id] ? 'on' : ''}`} onClick={() => setCart({ ...cart, [i.id]: (cart[i.id] || 0) + 1 })}>
                {cart[i.id] ? `${cart[i.id]}× ` : ''}{i.label} · {i.amount}
              </button>
            ))}{Object.keys(cart).length > 0 && <button type="button" className="chip" onClick={() => setCart({})}>Clear</button>}</div>
          )}
          {session.pricingMode === 'custom' && (
            <input className="amount-input" type="number" inputMode="decimal" min="1" placeholder="Amount" value={custom} onChange={(e) => setCustom(e.target.value)} />
          )}
        </div>
      )}
      {session && !isAttendance && ['fixed', 'tiers'].includes(session.pricingMode) && session.maxQty > 1 && (
        <div className="order-bar row-between"><span className="small">Tickets this scan</span><Stepper value={qty} min={1} max={session.maxQty} onChange={setQty} /></div>
      )}
      {session && !isAttendance && (
        <div className="order-total">Next scan charges <b>{money(orderTotal(), currency)}</b></div>
      )}

      <div className="collect-reader"><TapReader onTap={onScan} paused={scannerPaused} /></div>

      <div className="collect-panel">
        <form className="row gap" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { onScan({ qr: typed.trim() }); setTyped(''); } }}>
          <input className="grow" placeholder="No QR? Type customer code (A…/C…/D…)" value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} />
          <button className="btn btn-ghost" type="submit">Go</button>
        </form>

        {sending && <div className="result result-wait"><span className="spinner dark" /> Sending…</div>}
        {!sending && current?.error && <div className="result result-bad"><b>Not sent</b><span>{current.error}</span></div>}
        {!sending && current?.second && (
          <div className={`result ${current.second.wrong ? 'result-bad' : 'result-wait'} second-code`}>
            <b>{current.second.mode === 'PIN_QR_REQUIRED' ? '🔑 Second card needed' : '🔢 PIN needed'}</b>
            <span>{current.second.msg}</span>
            {current.second.mode === 'PIN_QR_REQUIRED'
              ? <span className="small">Scan the PIN card now (the camera is on). The QR owner keeps it separate from the pay card.</span>
              : <PinPad title="Type your PIN" sub="Give the phone to the person who is paying" err={current.second.wrong ? current.second.msg : ''} busy={sending} onPin={(pin) => onScan(null, { pin })} onCancel={cancelSecond} />}
            <button className="link small" onClick={cancelSecond}>Cancel</button>
          </div>
        )}
        {!sending && current?.attendance && (
          <div className="result result-ok">
            <Identity id={current.identity} />
            <span>{current.attendance.duplicate ? 'Already checked in' : 'Checked in ✓'}</span>
          </div>
        )}
        {!sending && current?.preview && (
          <div className="result result-check">
            <Identity id={current.identity} big />
            <div className="row gap">
              <button className="btn btn-danger grow" onClick={notThisPerson}>Not this person</button>
              <button className="btn btn-primary grow" onClick={confirmPreview}>Prompt {money(current.preview.amount, currency)}</button>
            </div>
          </div>
        )}
        {!sending && cur && (
          <div className={`result result-${cur.status === 'SUCCESS' ? 'ok' : ['FAILED', 'TIMEOUT'].includes(cur.status) ? 'bad' : 'wait'}`}>
            <div className="row-between">
              {current.identity ? <Identity id={current.identity} /> : <b>{cur.clientName}</b>}<StatusPill status={cur.status} />
            </div>
            <span>
              {cur.status === 'SUCCESS' ? `Paid ${money(cur.amount, currency)} · Ticket ${cur.ticketNo}${cur.quantity > 1 ? ` (+${cur.quantity - 1})` : ''}` :
                ['FAILED', 'TIMEOUT'].includes(cur.status) ? cur.resultDesc :
                current.duplicate ? 'Already prompted — waiting for PIN' : `${money(cur.amount, currency)} prompt sent to ${cur.phone} — waiting for PIN`}
            </span>
            <div className="row gap">
              {cur.status !== 'SUCCESS' && <button className="link small left" onClick={notThisPerson}>Not this person?</button>}
              {cur.status === 'SUCCESS' && <button className="link small left" onClick={printCurrent}>Print receipt</button>}
            </div>
            {current.printError && <span className="small">{current.printError}</span>}
          </div>
        )}
        {!current && !sending && (
          <div className="result result-idle">{isAttendance ? 'Scan to check people in' : orderReady ? "Point the camera at the customer's Jamii QR" : 'Pick items or enter the amount, then scan'}</div>
        )}

        <div className="row gap">
          <button className="btn btn-primary grow btn-lg" onClick={() => setCurrent(null)} disabled={!current}>Next ›</button>
          {!isAttendance && <button className="btn btn-ghost" onClick={() => setShowReport(true)}>Report{failed.length ? ` (${failed.length})` : ''}</button>}
        </div>
        <label className="check small"><input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} /><span>Auto-next: keep scanning while prompts process</span></label>
        {!isAttendance && <label className="check small"><input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} /><span>Auto-print paid receipts {printerConnected() ? '(printer connected)' : <Link to="/merchant/printer">— connect printer</Link>}</span></label>}

        <div className="live-list">
          {isAttendance
            ? attendance.slice(0, 40).map((a, i) => <div key={i} className="live-item live-ok"><span className="dot" /><span className="grow">{a.name}</span><span className="muted small">{fmtTime(a.created_at)}</span></div>)
            : recent.map((p) => (
              <div key={p.id} className={`live-item live-${p.status === 'SUCCESS' ? 'ok' : ['FAILED', 'TIMEOUT'].includes(p.status) ? 'bad' : 'wait'}`}>
                <span className="dot" />
                <span className="grow">{p.clientName || p.phone}{p.quantity > 1 ? ` ×${p.quantity}` : ''}</span>
                <span className="muted small">{p.ticketNo || fmtTime(p.createdAt)}</span>
              </div>
            ))}
        </div>
      </div>

      {showReport && (
        <div className="sheet-backdrop" onClick={() => setShowReport(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h3>Session report</h3>
            {summary && (
              <div className="stats-row">
                <div className="stat stat-ok"><div className="stat-value">{summary.paid_count}</div><div className="stat-label">Paid</div></div>
                <div className="stat stat-bad"><div className="stat-value">{summary.failed_count}</div><div className="stat-label">Failed</div></div>
                <div className="stat"><div className="stat-value">{summary.pending_count}</div><div className="stat-label">Waiting</div></div>
              </div>
            )}
            <div className="big-num center">{summary && money(summary.collected, currency)}</div>
            {Number(summary?.tips) > 0 && <div className="center small">incl. tips {money(summary.tips, currency)}</div>}
            <h4>Failed ({failed.length})</h4>
            <div className="list sheet-list">
              {failed.length === 0 && <p className="muted small">No failed payments.</p>}
              {failed.map((p) => (
                <div key={p.id} className="pay-row pay-bad"><div className="grow"><div>{p.clientName}</div><div className="muted small">{p.phone} · {p.resultDesc}</div></div></div>
              ))}
            </div>
            {failed.length > 0 && <button className="btn btn-danger btn-lg" onClick={repromptAll}>↻ Re-prompt all failed</button>}
            <Link to={`/merchant/sessions/${id}/report`} className="btn btn-ghost">Full report & CSV</Link>
          </div>
        </div>
      )}
    </div>
  );
}

const SOURCE = { app: 'app QR', qr_card: 'Jamii card', nfc_basic: 'NFC sticker', nfc_secure: 'secure NFC sticker ✓', dependent: 'family card' };

/** Who was scanned: optional photo, name, last 3 phone digits, card type, sponsor, name-check warning */
function Identity({ id, big }) {
  if (!id) return null;
  return (
    <div className={`ident ${big ? 'ident-big' : ''}`}>
      {id.photo ? <img src={id.photo} alt="" className="face" /> : <div className="face face-empty">{(id.name || '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</div>}
      <div>
        <b>{id.name} {id.verified && <VerifiedTick size={16} />}</b>
        <div className="small">
          {id.sponsor ? `Paid by ${id.sponsor} (…${id.phoneEnd})` : `Phone ends …${id.phoneEnd}`} · {SOURCE[id.method === 'nfc_secure' ? 'nfc_secure' : id.source] || 'app QR'}
        </div>
        {big && !id.photo && <div className="small">No photo — ask for the last 3 digits of their phone</div>}
        {id.nameCheck === 'mismatch' && <div className="small warn-text">Name differs from the M-Pesa registered name</div>}
      </div>
    </div>
  );
}