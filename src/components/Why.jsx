/** "Why am I seeing this?" for every card and advert. askWhy({ t: 'post', id }) opens it; onHide takes the card away. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Sheet } from './Engage.jsx';
import Icon from './Icon.jsx';
import { askSignIn } from './SignIn.jsx';
import { Alert } from './ui.jsx';
import './why.css';

const NOTE = ['post', 'item', 'event', 'video', 'tv'];
export const askWhy = (what) => dispatchEvent(new CustomEvent('tt:why', { detail: what }));
export const hideAd = (t, id) => api('/cbi/ad', { method: 'POST', body: { t, id } });
export default function WhyHost() {
  const { user } = useAuth(), [w, setW] = useState(null), [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { const on = (e) => { setW(e.detail); setD(null); setErr(''); api(`/feed/why?t=${e.detail.t}&id=${e.detail.id}`).then(setD).catch((x) => setErr(x.message)); }; addEventListener('tt:why', on); return () => removeEventListener('tt:why', on); }, []);
  if (!w) return null;
  const ad = ['run', 'boost'].includes(w.t), close = () => setW(null);
  const less = async () => { if (!user) { close(); askSignIn(); return; } setBusy(true); try { await (ad ? hideAd(w.t, w.id) : api('/feed/notes', { method: 'POST', body: { list: [{ t: w.t, id: w.id, a: 'hide' }] } })); close(); w.onHide?.(ad ? 'You will not see this advert again.' : 'You will see less like this.'); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return <Sheet title={ad ? 'Why this advert?' : 'Why am I seeing this?'} onClose={close}><div className="why"><Alert>{err}</Alert>
    {!d && !err && <span className="spinner" />}{d && <ul>{d.reasons.map((x) => <li key={x}><Icon name="check" size={18} /><span>{x}</span></li>)}</ul>}
    {(ad || NOTE.includes(w.t)) && <button type="button" className="btn btn-ghost" disabled={busy} onClick={less}>{ad ? 'Hide this advert' : 'Show less like this'}</button>}
    {user && <Link to="/cbi" className="link" onClick={close}>See and change what CBI knows about me</Link>}</div></Sheet>;
}
