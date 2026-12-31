/**
 * Tells Jamii when a screen breaks (convex/jamii/care/errors.ts). Only the message, the page and the place in the code go out:
 * no name, no number, no token, nothing typed. At most five a visit, and the same problem once.
 */
import { api } from './api.js';

const sent = new Set();
/** Not our problem: no internet, answers the screen already shows, add-ons of the browser. */
const NOISE = /ResizeObserver|^Script error|Failed to fetch|NetworkError|Load failed|network connection|AbortError|aborted|play\(\) request|NotAllowedError|QuotaExceeded|user gesture/i;
const FOREIGN = /(chrome|moz|safari-web)-extension:/;

export function reportError(kind, err) {
  try {
    if (!import.meta.env.PROD || !err || navigator.onLine === false) return;
    const message = String(err.message || err).slice(0, 1000), stack = String(err.stack || '');
    if (err.name === 'ApiError' || err.status || err.name === 'AbortError' || NOISE.test(message) || FOREIGN.test(stack)) return;
    const key = `${kind === 'screen' ? 's' : 'j'}${message}`; if (sent.has(key) || sent.size >= 5) return; sent.add(key);
    api('/care/error', { method: 'POST', body: { kind, message: err.name && err.name !== 'Error' && !message.startsWith(err.name) ? `${err.name}: ${message}` : message, place: window.location.pathname, stack: stack.slice(0, 6000) || undefined, app: new URLSearchParams(window.location.search).get('app') || undefined } }).catch(() => { });
  } catch { /* never make it worse */ }
}

if (typeof window !== 'undefined' && !window.__ttErrors) {
  window.__ttErrors = true;
  window.addEventListener('error', (e) => { if (e.error) reportError('script', e.error); });
  window.addEventListener('unhandledrejection', (e) => reportError('script', e.reason));
}
