/** Install Jamii on the home screen (phone) or as an app window (computer). */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import Icon, { LogoMark } from './Icon.jsx';
import { useApp } from '../appmode.jsx';

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isInstalled = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isPhone = () => /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent);

/** The browser's install question is caught in __root.tsx, before this code loads. */
export function useInstall() {
  const app = useApp();
  const [s, setS] = useState(() => ({ ready: !!window.__ttInstall, installed: isInstalled() }));
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const on = () => setS({ ready: !!window.__ttInstall, installed: isInstalled() });
    const done = () => { window.__ttInstall = null; setS({ ready: false, installed: true }); };
    addEventListener('tt:install', on); addEventListener('appinstalled', done);
    return () => { removeEventListener('tt:install', on); removeEventListener('appinstalled', done); };
  }, []);
  const install = async () => {
    const e = window.__ttInstall;
    if (!e) { setHelp(true); return; }
    e.prompt(); const r = await e.userChoice.catch(() => null);
    window.__ttInstall = null; setS((x) => ({ ready: false, installed: x.installed || r?.outcome === 'accepted' }));
  };
  return { ...s, install, name: app.name, help: help && <InstallHelp name={app.name} onClose={() => setHelp(false)} /> };
}

function InstallHelp({ onClose, name = 'Jamii' }) {
  const steps = isIos() ? [`Open ${name} in Safari.`, 'Tap the Share button (a square with an arrow).', 'Tap “Add to Home Screen”, then “Add”.']
    : isPhone() ? ['Open the browser menu (three dots, top right).', 'Tap “Install app” or “Add to Home screen”.', 'Tap “Install”.']
      : [`Open ${name} in Chrome or Edge.`, 'Click the install icon at the right of the address bar.', `Click “Install”. ${name} opens in its own window.`];
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return createPortal(
    <div className="pay-sheet-bg" onClick={onClose} role="presentation">
      <div className="pay-sheet" role="dialog" aria-label={`Install ${name}`} onClick={(e) => e.stopPropagation()}>
        <span className="pay-sheet-grip" aria-hidden />
        <b className="sheet-title">Install {name}</b>
        <ol className="inst-steps">{steps.map((t) => <li key={t}>{t}</li>)}</ol>
        <button type="button" className="btn btn-primary btn-lg" onClick={onClose}>OK</button>
      </div>
    </div>, document.body);
}

const KEY = 'tt_install_later';
const later = () => { try { return Number(localStorage.getItem(KEY) || 0) > Date.now(); } catch { return false; } };
/** A slim card for Home and the landing page. "Later" hides it for two weeks. */
export function InstallCard() {
  const i = useInstall(); const [hide, setHide] = useState(later);
  if (i.installed || hide) return null;
  return (
    <section className="install-card" aria-label={`Install ${i.name}`}>
      <LogoMark size={40} />
      <div className="grow"><b>Install {i.name}</b><span className="small muted">{isPhone() ? 'Open it from your home screen, full screen.' : 'Open it in its own window, from your desktop.'}</span></div>
      <button type="button" className="btn btn-primary btn-small" onClick={i.install}>Install</button>
      <button type="button" className="install-x" aria-label="Later" onClick={() => { try { localStorage.setItem(KEY, String(Date.now() + 14 * 864e5)); } catch { /* private mode */ } setHide(true); }}><Icon name="close" size={16} /></button>
      {i.help}
    </section>
  );
}
/** One row for the menu and Settings. */
export function InstallRow({ className = 'drawer-row slim' }) {
  const i = useInstall();
  if (i.installed) return null;
  return <><button type="button" className={className} onClick={i.install}><span className="drawer-ico plain"><Icon name="phone" size={18} /></span><span className="grow"><b>Install {i.name}</b></span><Icon name="chevron" size={16} /></button>{i.help}</>;
}
/** A small "Install" button for the top of the guest page: one tap opens the phone's own Install box (the app goes
 *  straight onto the home screen). Hidden once installed; on iPhone it shows the two Safari steps. */
export function InstallTop() {
  const i = useInstall();
  if (i.installed) return null;
  return <><button type="button" className="install-top" onClick={i.install}><Icon name="phone" size={16} />Install</button>{i.help}</>;
}
const SMALL = 'tt_install_small';
/** Floats on the first page of every area until the app is installed: never over a form, a payment or a chat. The × only makes it small. */
export function InstallFloat() {
  const i = useInstall(), { pathname } = useLocation(), [small, setSmall] = useState(() => { try { return localStorage.getItem(SMALL) === '1'; } catch { return false; } });
  const fold = (on) => { setSmall(on); try { localStorage.setItem(SMALL, on ? '1' : '0'); } catch { /* private mode */ } };
  if (i.installed || !/^\/(live|market|onea|getgo|events|bookings|news|apps|jamiistore|netiplay|more|search|profiles)?\/?$/.test(pathname)) return i.help || null;
  return <>{small ? <button type="button" className="inst-float small" onClick={() => { fold(false); i.install(); }} aria-label={`Install ${i.name}`}><Icon name="download" size={20} /></button>
    : <div className="inst-float" role="region" aria-label={`Install ${i.name}`}><button type="button" className="inst-go" onClick={i.install}><LogoMark size={28} /><span><b>Get the {i.name} app</b><small>Free, opens full screen</small></span><Icon name="download" size={18} /></button><button type="button" className="inst-min" onClick={() => fold(true)} aria-label="Make smaller"><Icon name="close" size={14} /></button></div>}{i.help}</>;
}
