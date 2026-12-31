/**
 * Phone Back button closes the open sheet (Pay, menu, Quick AI) instead of leaving the screen.
 *
 *   const close = useBackClose(open, () => setOpen(false));
 *   close();                    // close from a button or the backdrop
 *   close(() => nav('/qr'));    // close, then go somewhere (waits for the close so Back stays in order)
 *
 * While the sheet is open there is one extra step in the browser history (same address). Back removes it
 * and closes the sheet. Closing with a button removes it too, so Back afterwards goes where people expect.
 */
import { useCallback, useEffect, useRef } from 'react';

export function useBackClose(open, onClose) {
  const st = useRef({ pushed: false, after: null });
  const cb = useRef(onClose);
  cb.current = onClose;
  useEffect(() => {
    if (!open || typeof window === 'undefined') return undefined;
    const s = st.current;
    // keep the router's own state; only add our mark (and never add two marks for one sheet)
    if (!history.state?.ttSheet) history.pushState({ ...(history.state || {}), ttSheet: Date.now() }, '');
    s.pushed = true;
    const pop = () => {
      if (!s.pushed) return;
      s.pushed = false;
      const after = s.after; s.after = null;
      cb.current();
      if (after) setTimeout(after, 0);
    };
    addEventListener('popstate', pop);
    return () => removeEventListener('popstate', pop);
  }, [open]);
  return useCallback((after) => {
    const s = st.current, then = typeof after === 'function' ? after : null;
    if (s.pushed && history.state?.ttSheet) { s.after = then; history.back(); return; }
    s.pushed = false;
    cb.current();
    if (then) then();
  }, []);
}