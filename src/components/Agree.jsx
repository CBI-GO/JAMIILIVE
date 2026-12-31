/**
 * The tick before any payment: "I agree to the terms".
 *   const [ok, setOk] = useAgree('market');   <Agree ok={ok} set={setOk} to="/terms#market" lines={[...]} />
 * With a name, the answer is kept on this phone, so a person who agreed once sees it ticked the next time (and can take it away).
 * Leave the name out where the rules can cost money (bookings): then it is asked every time.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { agreedTo, setAgreedTo, setAsk } from '../lib/agreed.js';
import './agree.css';

export function useAgree(name) {
  const [ok, setOk] = useState(() => !!name && agreedTo(name));
  return [ok, (v) => { setOk(v); if (name) setAgreedTo(name, v); }];
}
/** Asks once before the first payment on this phone; see lib/agreed.js. Mounted once in App.jsx. */
export function TermsGate() {
  const [end, setEnd] = useState(null), [ok, setOk] = useState(false), answer = (yes) => { end?.(yes); setEnd(null); };
  useEffect(() => { setAsk(() => new Promise((done) => { setOk(false); setEnd(() => done); })); return () => setAsk(null); }, []);
  useEffect(() => { if (!end) return undefined; const k = (e) => { if (e.key === 'Escape') { end(false); setEnd(null); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [end]);
  if (!end) return null;
  return <div className="agree-gate" role="dialog" aria-modal="true" aria-labelledby="agree-t"><div className="stack">
    <h2 id="agree-t">Before you pay</h2>
    <p>Check the name and the amount before you say yes to a payment. The terms say how payments, holding money and giving it back work.</p>
    <Agree ok={ok} set={setOk} />
    <button type="button" className="btn btn-primary btn-lg" disabled={!ok} onClick={() => answer(true)}>Agree and go on</button>
    <button type="button" className="btn btn-ghost" onClick={() => answer(false)}>Not now</button>
  </div></div>;
}
export default function Agree({ ok, set, to = '/terms', lines, more, children }) {
  return <div className={`agree ${ok ? 'on' : ''}`}>
    {lines?.length > 0 && <ul>{lines.map((l) => <li key={l}>{l}</li>)}</ul>}
    {more && <details><summary>Read all the terms of this booking</summary><p>{more}</p></details>}
    <label><input type="checkbox" checked={ok} onChange={(e) => set(e.target.checked)} /><span>{children || 'I have read and agree to the'} <Link to={to} target="_blank" rel="noopener">Terms and Conditions</Link></span></label>
  </div>;
}
