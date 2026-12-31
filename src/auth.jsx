/**
 * Who is signed in. After 5 minutes without a touch the app locks itself: the session opens nothing until the PIN is typed
 * (the server checks that too). `user` is empty while locked, and `locked` says why.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api, apiUrl, appKey, tokenStore, merchantStore, setUnauthorizedHandler } from './api.js';
import { BASE } from './appmode.jsx';

const AuthCtx = createContext(null);
const NOBODY = { loading: false, locked: false, user: null, merchants: [], agent: null }, IDLE = 5 * 60_000;

export function AuthProvider({ children }) {
  const [state, setState] = useState({ ...NOBODY, loading: true });

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) return setState(NOBODY);
    try {
      const me = await api('/auth/me');
      const viewing = (() => { try { return JSON.parse(sessionStorage.getItem('tt_view_as') || 'null')?.id; } catch { return null; } })();
      if (me.merchants.length && !me.merchants.find((m) => m.id === merchantStore.get()) && merchantStore.get() !== viewing) merchantStore.set(me.merchants[0].id);
      setState({ loading: false, locked: false, ...me });
    } catch {
      setState((s) => ({ ...s, loading: false }));
    }
  }, []);

  /** Ends the session and stays on the page (forgot PIN, or the session ran out). */
  const signOff = useCallback(() => {
    // the session stops on the server too, so a copied token is useless; never wait for it (logging out must work offline)
    const t = tokenStore.get();
    if (t) fetch(apiUrl('/auth/logout'), { method: 'POST', headers: { Authorization: `Bearer ${t}` }, keepalive: true }).catch(() => { });
    tokenStore.set(null);
    merchantStore.set(null);
    try { sessionStorage.removeItem('tt_view_as'); } catch { /* private mode */ }
    setState(NOBODY);
  }, []);

  /** "Log out": to the guest page, freshly loaded, so nothing of this person stays on the screen or behind the Back button. */
  const logout = useCallback(() => { signOff(); location.replace(`${BASE}/`); }, [signOff]);

  const login = useCallback(async (token) => {
    tokenStore.set(token);
    await refresh();
  }, [refresh]);

  const unlock = useCallback(async (pin) => { await api('/auth/unlock', { method: 'POST', body: { pin } }); await refresh(); }, [refresh]);

  useEffect(() => { setUnauthorizedHandler(signOff); refresh(); }, [refresh, signOff]);
  // Each app has its own sign-in: only another window of THIS app (same storage name) changes this one
  useEffect(() => { const k = appKey('tt_token'), f = (e) => { if (e.key === k) refresh(); }; addEventListener('storage', f); return () => removeEventListener('storage', f); }, [refresh]);
  // the server says the session is locked (api.js sends this)
  useEffect(() => { const f = () => setState((s) => (s.locked ? s : { ...NOBODY, locked: true })); addEventListener('tt:locked', f); return () => removeEventListener('tt:locked', f); }, []);
  // nobody touched the app for 5 minutes: lock it
  const last = useRef(Date.now()), inside = !!state.user;
  useEffect(() => {
    if (!inside) return undefined;
    last.current = Date.now();
    const touch = () => { if (Date.now() - last.current < IDLE) last.current = Date.now(); };
    const look = () => { if (Date.now() - last.current < IDLE) return; const media = [...document.querySelectorAll('video')].some((v) => !v.paused && !v.muted); if (media) { last.current = Date.now(); return; } api('/auth/lock', { method: 'POST', body: {} }).then(() => setState({ ...NOBODY, locked: true })).catch(() => { }); };
    const seen = () => { if (!document.hidden) look(); }, t = setInterval(look, 20_000), on = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    on.forEach((e) => addEventListener(e, touch, { passive: true })); document.addEventListener('visibilitychange', seen);
    return () => { clearInterval(t); on.forEach((e) => removeEventListener(e, touch)); document.removeEventListener('visibilitychange', seen); };
  }, [inside]);

  // Jamii admin "view as" a business (read-only)
  const viewAs = (() => { try { const v = JSON.parse(sessionStorage.getItem('tt_view_as') || 'null'); return v && state.user?.roles?.includes('admin') ? v : null; } catch { return null; } })();
  const has = (role) => !!state.user?.roles?.includes(role) || (role === 'merchant' && !!viewAs);
  const activeMerchant = (viewAs && viewAs.id === merchantStore.get() ? viewAs : null) || state.merchants.find((m) => m.id === merchantStore.get()) || state.merchants[0] || null;

  return (
    <AuthCtx.Provider value={{ ...state, viewAs, has, refresh, login, logout, signOff, unlock, activeMerchant }}>
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);