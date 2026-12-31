/**
 * Google sign-in (Google Identity Services). Google gives a signed proof ("credential"); it is sent once to POST /api/auth/google,
 * and the server answers with a pass (hx) that works for 30 minutes. After that Jamii uses its own phone + PIN session.
 * The client id comes from the server (AUTH_GOOGLE_ID in Convex), so it is saved in one place only.
 */
import { api } from './api.js';

const KEY = 'tt_google', KEEP = 25 * 60_000;
/** The pass from a moment ago, or null. Kept only in this window. */
export function googlePass() { try { const p = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return p && Date.now() - p.at < KEEP ? p : null; } catch { return null; } }
export function forgetGoogle() { try { sessionStorage.removeItem(KEY); } catch { /* private mode */ } try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* not loaded */ } }
const keepPass = (r) => { const p = { ...r, at: Date.now() }; try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ } return p; };
/** Google said yes: swap its proof for our pass. */
export const passFor = async (idToken) => keepPass(await api('/auth/google', { method: 'POST', body: { idToken } }));

let script = null;
export function loadGoogle() {
  if (window.google?.accounts?.id) return Promise.resolve();
  script ||= new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = ok; s.onerror = () => { script = null; s.remove(); no(new Error('Google could not be opened. Check your internet and try again.')); };
    document.head.appendChild(s);
  });
  return script;
}
