/** The "Continue with Google" button. onPass gets { hx, email, name, phone, linked, hasPin, owner } once Google has said who it is. */
import { useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { loadGoogle, passFor } from '../googleAuth.js';
import { useT } from '../i18n.jsx';
import { Alert, Btn } from './ui.jsx';

export default function GoogleSignIn({ onPass }) {
  const box = useRef(null), done = useRef(onPass), sw = useT().lang === 'sw';
  const [err, setErr] = useState(''), [state, setState] = useState('loading'), [n, setN] = useState(0); // loading | ready | off | busy | failed
  useEffect(() => { done.current = onPass; });
  useEffect(() => {
    let gone = false;
    (async () => {
      try {
        const { googleClientId } = await api('/public/config');
        if (!googleClientId) { if (!gone) setState('off'); return; }
        await loadGoogle();
        if (gone || !box.current) return;
        window.google.accounts.id.initialize({
          client_id: googleClientId, ux_mode: 'popup', cancel_on_tap_outside: false,
          callback: async ({ credential }) => {
            setErr(''); setState('busy');
            try { const p = await passFor(credential); await done.current?.(p); } catch (e) { setErr(e.message); }
            setState('ready');
          },
        });
        box.current.replaceChildren();
        window.google.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', logo_alignment: 'left', width: Math.min(360, box.current.clientWidth || 320), locale: sw ? 'sw' : 'en' });
        setState('ready');
      } catch (e) { if (!gone) { setErr(e.message); setState('failed'); } }
    })();
    return () => { gone = true; };
  }, [n, sw]);
  return (
    <div className="stack center google-box">
      <div ref={box} className="google-btn" style={state === 'busy' ? { opacity: 0.4, pointerEvents: 'none' } : undefined} />
      {['loading', 'busy'].includes(state) && <span className="spinner" role="status" aria-label={sw ? 'Subiri…' : 'Please wait…'} />}
      {state === 'off' && <Alert kind="info">{sw ? 'Kuingia kwa Google bado hakujawashwa.' : 'Google sign-in is not switched on yet. Jamii has to save AUTH_GOOGLE_ID in Convex.'}</Alert>}
      <Alert>{err}</Alert>
      {state === 'failed' && <Btn variant="ghost" onClick={() => { setErr(''); setState('loading'); setN(n + 1); }}>{sw ? 'Jaribu tena' : 'Try again'}</Btn>}
    </div>
  );
}
