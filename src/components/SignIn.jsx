/** Visitors can look at everything. This sheet opens when they try to buy, post, follow or pay. When Jamii is locked it asks for the PIN. */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { LogoMark } from './Icon.jsx';
import Unlock from './Unlock.jsx';

export const askSignIn = () => window.dispatchEvent(new Event('tt:signin'));
/** The sign-in page, then back here. Inside an app (Onea, GetGo…) the app goes along, so signing in lands back in that app. */
export const loginTo = (path) => {
  let app = ''; try { app = sessionStorage.getItem('tt_app') || ''; } catch { /* private mode */ }
  return `/login?next=${encodeURIComponent(path)}${app && app !== 'jamii' ? `&app=${encodeURIComponent(app)}` : ''}`;
};

export default function SignInSheet() {
  const { user, locked } = useAuth(); const loc = useLocation(); const [open, setOpen] = useState(false);
  useEffect(() => { const on = () => setOpen(true); addEventListener('tt:signin', on); addEventListener('tt:locked', on); return () => { removeEventListener('tt:signin', on); removeEventListener('tt:locked', on); }; }, []);
  useEffect(() => { setOpen(locked); }, [locked]); // it locked just now: ask at once
  useEffect(() => { if (!locked) setOpen(false); }, [loc.pathname, user, locked]);
  useEffect(() => { if (!open) return undefined; const k = (e) => e.key === 'Escape' && setOpen(false); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [open]);
  if (!open || user || loc.pathname === '/login') return null;
  return createPortal(
    <div className="pay-sheet-bg" onClick={() => setOpen(false)} role="presentation">
      <div className="pay-sheet signin-sheet" role="dialog" aria-label={locked ? 'Enter your PIN' : 'Sign in'} onClick={(e) => e.stopPropagation()}>
        <span className="pay-sheet-grip" aria-hidden />
        <LogoMark size={48} />
        {locked ? <><b className="sheet-title">Jamii is locked</b><Unlock onDone={() => setOpen(false)} onOther={() => setOpen(false)} /></> : <>
          <b className="sheet-title">Sign in to continue</b>
          <p className="muted">You need an account to pay, buy, follow or comment. Continue with Google. It takes about a minute.</p>
          <Link className="btn btn-primary btn-lg" to={loginTo(loc.pathname + loc.search)}>Sign in or join</Link>
        </>}
        <button type="button" className="link" onClick={() => setOpen(false)}>Keep looking around</button>
      </div>
    </div>, document.body);
}
