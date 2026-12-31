/** Small helpers for the bookings, adverts and news pages. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Sheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import { PinPad } from '../../components/Money.jsx';
import './services.css';

export const Tag = ({ tone = '', children }) => <span className={`sv-tag ${tone}`}>{children}</span>;
export const Pic = ({ src, icon = 'briefcase', big }) => <span className={`sv-pic ${big ? 'big' : ''}`}>{src ? <img src={src} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /> : <Icon name={icon} size={big ? 34 : 26} />}</span>;
export const at = (t) => new Date(t).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });
export const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }); };
export const today = (add = 0) => new Date(Date.now() + 3 * 3600_000 + add * 864e5).toISOString().slice(0, 10);

/**
 * Do something, show the mistake, and ask for the Jamii PIN when the server wants it.
 *   const go = useDo(reload);  <Btn loading={go.busy} onClick={() => go((pin) => api(...))}>  {go.ui}
 */
export function useDo(after) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(null), [ask, setAsk] = useState(null), [wrong, setWrong] = useState('');
  const run = async (fn, o = {}, pin) => {
    setBusy(true); setErr(null); setWrong('');
    try { const r = await fn(pin); setAsk(null); await (o.done || after)?.(r); return r; }
    catch (e) { if (['MY_PIN', 'MY_PIN_WRONG', 'PIN_LOCKED'].includes(e.code)) { setAsk({ fn, o }); if (e.code !== 'MY_PIN') setWrong(e.message); } else { setAsk(null); setErr(e); } return null; }
    finally { setBusy(false); }
  };
  run.busy = busy; run.err = err; run.clear = () => setErr(null);
  run.ui = <>{err && <div className="alert alert-error" role="alert">{err.message}{['NEED_WALLET', 'LOW_BALANCE'].includes(err.code) && <> {/wallet of/.test(err.message) ? <Link to="/merchant/fund">Add money to it</Link> : <Link to="/wallet">Open my wallet</Link>}</>}{err.code === 'NO_PIN' && <> <Link to="/wallet?tab=settings">Set my PIN</Link></>}</div>}
    {ask && <Sheet title={ask.o.title || 'Pay'} onClose={() => setAsk(null)}><PinPad sub={ask.o.pay} err={wrong} busy={busy} onPin={(p) => run(ask.fn, ask.o, p)} onCancel={() => setAsk(null)} /></Sheet>}</>;
  return run;
}
