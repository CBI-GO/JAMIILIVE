/** v4 accessibility & app-lock preferences (#11 read aloud, #12 large text, #13 dark mode, #14 fingerprint / face lock). Stored on this device only. */
const KEY = 'tt_prefs';
/** textSize: normal | large | larger | big | double · contrast: stronger colours and outlines · motion: false = fewer animations · landing: first page when Jamii opens */
const DEFAULTS = { readAloud: false, largeText: false, dark: 'off', lock: false, saver: 'auto', quick: true, textSize: 'normal', contrast: false, motion: true, landing: '/' };
export function getPrefs() {
  try {
    const p = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
    if (p.dark === 'system' && !p.asPhone) p.dark = 'off';   // light, unless the person chose "Same as the phone" in Settings
    return p;
  }
  catch { return { ...DEFAULTS }; }
}
/** Data saver: no video starts by itself. 'auto' follows the phone's own data saver and mobile data. */
export function saveData() {
  const s = getPrefs().saver, n = navigator.connection;
  return s === 'on' || (s === 'auto' && (!!n?.saveData || n?.type === 'cellular' || /(^|-)2g$/.test(n?.effectiveType || '')));
}
export function setPrefs(p) {
  const next = { ...getPrefs(), ...p };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* ignore */ }
  applyPrefs(next);
  return next;
}
export function applyPrefs(p = getPrefs()) {
  const el = document.documentElement;
  const size = p.textSize !== 'normal' ? p.textSize : p.largeText ? 'large' : 'normal';
  el.classList.toggle('large-text', ['large', 'larger', 'big', 'double'].includes(size));
  el.classList.toggle('larger-text', size === 'larger');
  el.classList.toggle('words-x15', size === 'big'); el.classList.toggle('words-x2', size === 'double');
  el.classList.toggle('high-contrast', !!p.contrast);
  el.classList.toggle('reduce-motion', p.motion === false);
  addPrefStyles();
  const dark = p.dark === 'on' || (p.dark === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches);
  el.classList.toggle('dark', !!dark);
}

/** The few rules these settings need (kept here, so the big stylesheets stay as they are). */
function addPrefStyles() {
  if (document.getElementById('tt-pref-styles')) return;
  const st = document.createElement('style'); st.id = 'tt-pref-styles';
  st.textContent = [
    // the page cannot be pinched bigger, so these two make everything on it bigger
    'html.words-x15 .content{zoom:1.5}html.words-x2 .content{zoom:2}html:is(.words-x15,.words-x2) .content *{overflow-wrap:break-word}html:is(.words-x15,.words-x2) .content .get-app{display:none}',
    'html.larger-text body{font-size:120%}html.larger-text .small{font-size:.95em}html.larger-text input,html.larger-text select,html.larger-text textarea,html.larger-text .btn{font-size:1.06em}',
    'html.high-contrast{--muted:#1f2937}html.high-contrast body{color:#000}html.high-contrast .muted,html.high-contrast .small.muted{color:#1f2937!important;opacity:1!important}',
    'html.high-contrast .card,html.high-contrast .list-row,html.high-contrast input,html.high-contrast select,html.high-contrast textarea{border:1.5px solid #111!important}',
    'html.high-contrast a,html.high-contrast .link{text-decoration:underline}html.high-contrast :focus-visible{outline:3px solid #000!important;outline-offset:2px}',
    'html.dark.high-contrast body{color:#fff}html.dark.high-contrast .muted{color:#e5e7eb!important}html.dark.high-contrast .card,html.dark.high-contrast input{border-color:#fff!important}html.dark.high-contrast :focus-visible{outline-color:#fff!important}',
    'html.reduce-motion *,html.reduce-motion *::before,html.reduce-motion *::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}',
  ].join('');
  document.head.appendChild(st);
}

/** Speak a short sentence (e.g. "Paid, 500 shillings") in English or Swahili. */
export function speak(text, lang = (localStorage.getItem('tt_lang') || 'en')) {
  if (!getPrefs().readAloud || !('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'sw' ? 'sw-KE' : 'en-KE';
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch { /* ignore */ }
}
export const sayAmount = (amount, ok = true) => speak(ok ? `Paid. ${Math.round(Number(amount))} shillings.` : 'Payment failed.');

// ---------------- app lock with the phone's fingerprint / face / PIN (WebAuthn platform authenticator) ----------------
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const lockSupported = () => !!(window.PublicKeyCredential && navigator.credentials);

export async function enableLock(userName) {
  if (!lockSupported()) throw new Error('This phone does not support fingerprint lock in the browser');
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: 'Jamii' },
    user: { id: crypto.getRandomValues(new Uint8Array(16)), name: userName || 'jamii', displayName: userName || 'Jamii user' },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' }, timeout: 60000,
  } });
  setPrefs({ lock: true, credId: b64(cred.rawId) });
}
export async function unlock() {
  const p = getPrefs();
  if (!p.lock) return true;
  await navigator.credentials.get({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), allowCredentials: p.credId ? [{ type: 'public-key', id: unb64(p.credId) }] : [],
    userVerification: 'required', timeout: 60000,
  } });
  return true;
}
export const disableLock = () => setPrefs({ lock: false, credId: null });