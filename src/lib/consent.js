/**
 * What this person allowed on this phone. Jamii's own storage is needed for the app to work and is not asked about.
 * Two things connect the phone to other companies, so they wait for a yes: videos and TV from others, and map pictures.
 * Nothing is allowed until the person says so, and a no costs nothing: each video can still be opened with one tap.
 */
import { useEffect, useState } from 'react';

const KEY = 'tt_privacy', ONCE = 'tt_privacy_once', EV = 'tt:privacy';
/** Change it when something new is asked: everybody is asked again. */
export const ASK_DAY = '2027-01-01';
const NONE = { video: false, map: false };
const read = () => { try { const p = JSON.parse(localStorage.getItem(KEY) || 'null'); return p?.day === ASK_DAY ? p : null; } catch { return null; } };
let here = null; // a private window cannot keep it: then it holds until the page closes
export const choice = () => read() || here;
export const answered = () => !!choice();
const once = () => { try { return sessionStorage.getItem(ONCE) || ''; } catch { return ''; } };
export const allows = (k) => !!choice()?.[k] || once().includes(k);
const tell = () => dispatchEvent(new Event(EV));
export function choose(c) {
  here = { ...NONE, ...choice(), ...c, day: ASK_DAY, at: new Date().toISOString() };
  try { localStorage.setItem(KEY, JSON.stringify(here)); } catch { /* private mode */ }
  if (c.video === false || c.map === false) try { sessionStorage.removeItem(ONCE); } catch { /* private mode */ }
  tell();
}
/** Only until this window closes. */
export function allowNow(k) { try { sessionStorage.setItem(ONCE, `${once()} ${k}`); } catch { here = { ...NONE, ...here, [k]: true }; } tell(); }
export function useConsent() {
  const [, turn] = useState(0);
  useEffect(() => { const f = () => turn((n) => n + 1); addEventListener(EV, f); return () => removeEventListener(EV, f); }, []);
  return { choice: choice(), answered: answered(), video: allows('video'), map: allows('map') };
}
