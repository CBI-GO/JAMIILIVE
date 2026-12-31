// 6. NEW src/components/ThemeToggle.jsx
/** One tap between dark and light. The first tap leaves "follow the phone" and picks the opposite of what shows now. */
import { useEffect, useState } from 'react';
import { getPrefs, setPrefs } from '../prefs.js';

const isDark = () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
const subs = new Set();
export function toggleTheme() { setPrefs({ dark: isDark() ? 'off' : 'on' }); subs.forEach((f) => f(isDark())); }
export function useDark() {
  const [d, setD] = useState(isDark);
  useEffect(() => {
    subs.add(setD);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)'), on = () => { if (getPrefs().dark === 'system') { setPrefs({}); setD(isDark()); } };
    mq?.addEventListener?.('change', on);
    return () => { subs.delete(setD); mq?.removeEventListener?.('change', on); };
  }, []);
  return d;
}
const Sun = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></svg>;
const Moon = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" /></svg>;

export default function ThemeToggle({ className = 'icon-btn hdr-icon hdr-theme', label = false }) {
  const d = useDark();
  return (
    <button type="button" className={className} onClick={toggleTheme} aria-pressed={d} aria-label={d ? 'Switch to light mode' : 'Switch to dark mode'} title={d ? 'Light mode' : 'Dark mode'}>
      {d ? <Sun /> : <Moon />}{label && <span>{d ? 'Light mode' : 'Dark mode'}</span>}
    </button>
  );
}