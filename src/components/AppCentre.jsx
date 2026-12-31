/**
 * The App Centre (/apps): every app in the Jamii family, the apps of your businesses and your children's schools.
 * "Add to home screen" opens the app with its own manifest, then the browser's install question (or the steps on iPhone).
 * GetAppOffer: a small card on each area's first page ("Get Onea as its own app").
 * InstallFromLink: the install sheet when an app was opened with "?install=1".
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { FAMILY, appForPath, appIdNow, installApp, isIos, isStandalone, openJamii, useApp } from '../appmode.jsx';
import Icon from './Icon.jsx';
import { Page, useAsync } from './ui.jsx';

export const iconOf = (id) => (id === 'jamii' ? '/icons/icon-192.png' : `/pwa/img/${id}/icon-192.png`);
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// ---------------- which Jamii apps this person has installed (each installed app reports itself when it opens) ----------------
let installedCache = null;
const loadInstalled = () => (installedCache ||= api('/me/apps').catch(() => ({ items: [] })));
if (typeof window !== 'undefined') addEventListener('appinstalled', () => { installedCache = null; });
/** { here(id), elsewhere(id) }: installed on this device; names of other devices it is installed on. */
export function useInstalled() {
  const { user } = useAuth(), [items, setItems] = useState([]);
  useEffect(() => { if (!user) { setItems([]); return undefined; } let alive = true; loadInstalled().then((r) => alive && setItems(r.items || [])); return () => { alive = false; }; }, [user?.id]);
  return {
    here: (id) => (isStandalone() && appIdNow() === id) || items.some((x) => x.app === id && x.this_device),
    elsewhere: (id) => [...new Set(items.filter((x) => x.app === id && !x.this_device).map((x) => x.device))],
  };
}

/** One tap: the browser's own Install box for this app (on iPhone, the two steps Safari needs). Already installed here: says so. */
export function InstallBtn({ id, name, className = 'btn btn-primary btn-small', label = 'Install' }) {
  const [st, setSt] = useState(''), inst = useInstalled();
  const go = async () => { setSt('busy'); const r = await installApp(id); setSt(r === 'accepted' ? 'done' : ''); };
  if (st === 'done' || inst.here(id)) return <span className="ac-here" title={`${name} is on this device's home screen`}><Icon name="check" size={14} /> Installed</span>;
  return <button type="button" className={className} onClick={go} disabled={st === 'busy'} aria-label={`Install ${name}`}>{st === 'busy' ? <span className="spinner" /> : <><Icon name="upload" size={14} className="down" /> {label}</>}</button>;
}

/** here: installed on this device; elsewhere: names of other devices it is installed on (each installed app reports itself). */
function AppRow({ id, name, about, icon, color, current, onOpen, here, elsewhere = [] }) {
  return (
    <div className={`ac-row ${current ? 'on' : ''}`}>
      {icon ? <img className="ac-ico" src={icon} alt="" width={52} height={52} /> : <span className="ac-ico ac-letters" style={{ background: color || '#15803D' }}>{initials(name)}</span>}
      <div className="grow"><b>{name}</b><span className="small muted">{about}</span>
        {(here || elsewhere.length > 0) && <span className="small" style={{ display: 'block', marginTop: 2 }}>{here && <span className="ac-here"><Icon name="check" size={12} /> On this device</span>}{elsewhere.length > 0 && <span className="muted"> {here ? '· also' : 'Installed'} on {elsewhere.slice(0, 2).join(', ')}{elsewhere.length > 2 ? ` +${elsewhere.length - 2}` : ''}</span>}</span>}
      </div>
      <div className="ac-acts">
        {current ? <span className="ac-here">Open now</span> : <button type="button" className={here ? 'btn btn-primary btn-small' : 'btn btn-ghost btn-small'} onClick={onOpen}>Open</button>}
        {!here && <InstallBtn id={id} name={name} />}
      </div>
    </div>
  );
}

export default function AppCentre() {
  const { user, merchants, has } = useAuth(), app = useApp();
  const schools = useAsync(() => (user ? api('/apps').catch(() => ({ items: [] })) : Promise.resolve({ items: [] })), [user?.id]);
  const open = (id, start) => location.assign(`${start}?app=${id}`);
  const inst = useInstalled(), state = (id) => ({ here: inst.here(id), elsewhere: inst.elsewhere(id) });
  const list = FAMILY.filter((a) => !a.role || has(a.role));
  const shops = (merchants || []).filter((m) => m.slug && m.org_type !== 'county');
  return (
    <Page title="Jamii apps" subtitle="One account · one PIN" back={-1}>
      <section className="card ac-intro">
        <b>Use everything in Jamii, or keep each part as its own app.</b>
        <p className="small muted">Tap Install and the app goes straight onto your home screen. Every app below uses the same Jamii account and the same PIN. Lock one and they all lock; unlock with your PIN in any of them.{isIos() ? ' On iPhone each home-screen app asks you to sign in once, with the same number and PIN.' : ''}</p>
        {app.inApp && <button type="button" className="btn btn-ghost btn-small" onClick={openJamii}><Icon name="tap" size={16} /> Open the whole of Jamii here</button>}
      </section>

      <PushSwitch />

      <h3 className="ac-h">Jamii apps</h3>
      <div className="ac-list">{list.map((a) => <AppRow key={a.id} id={a.id} name={a.name} about={a.about} icon={iconOf(a.id)} current={app.id === a.id} onOpen={() => open(a.id, a.start)} {...state(a.id)} />)}</div>

      {shops.length > 0 && <>
        <h3 className="ac-h">Your businesses</h3>
        <p className="small muted ac-sub">Your customers can add your business to their home screen too: share your page link and they tap “Home screen”.</p>
        <div className="ac-list">{shops.map((m) => <AppRow key={m.id} id={`b:${m.slug}`} name={m.business_name} about="Your page and shop, as an app" color={m.branding?.color} current={app.id === `b:${m.slug}`} {...state(`b:${m.slug}`)} onOpen={() => open(`b:${m.slug}`, `/b/${m.slug}`)} />)}</div>
      </>}

      {(schools.data?.items || []).length > 0 && <>
        <h3 className="ac-h">Your children’s schools</h3>
        <div className="ac-list">{schools.data.items.filter((s) => s.slug).map((s) => <AppRow key={s.id} id={`s:${s.slug}`} name={s.name} about="Attendance, fees, results and updates" color={s.branding?.color} current={app.id === `s:${s.slug}`} {...state(`s:${s.slug}`)} onOpen={() => open(`s:${s.slug}`, `/portal/${s.slug}`)} />)}</div>
      </>}

      <p className="small muted ac-foot">A business or school not here? Open its Jamii page (for example from its QR poster) and tap <b>Install</b>.</p>
    </Page>
  );
}

const LATER = (id) => `tt_offer_${id}`;
const hidden = (id) => { try { return Number(localStorage.getItem(LATER(id)) || 0) > Date.now(); } catch { return true; } };

/** On an area's first page in the whole of Jamii: "Get Onea as its own app". Hidden for 30 days after ×. */
export function GetAppOffer() {
  const { pathname } = useLocation(), app = useApp(), { has } = useAuth();
  const area = appForPath(pathname), inst = useInstalled();
  const [gone, setGone] = useState(() => !area || hidden(area.id));
  useEffect(() => { setGone(!area || hidden(area.id)); }, [area?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!area || area.id === 'chat' || gone || app.inApp || pathname !== area.start || (area.role && !has(area.role)) || inst.here(area.id)) return null;
  return (
    <section className="get-app" style={{ '--app-color': area.color }} aria-label={`Get ${area.name}`}>
      <img src={iconOf(area.id)} alt="" width={40} height={40} />
      <div className="grow"><b>Get {area.name} as its own app</b><span className="small">Same account and PIN as Jamii.</span></div>
      <InstallBtn id={area.id} name={area.name} className="btn btn-small" label="Install" />
      <button type="button" className="install-x" aria-label="Not now" onClick={() => { try { localStorage.setItem(LATER(area.id), String(Date.now() + 30 * 864e5)); } catch { /* private mode */ } setGone(true); }}><Icon name="close" size={16} /></button>
    </section>
  );
}

/** The install sheet for "?install=1": the browser's own install question, or the steps for this phone. */
export function InstallFromLink() {
  const { search } = useLocation(), app = useApp();
  const ask = new URLSearchParams(search).get('install') === '1' && !isStandalone();
  const [open, setOpen] = useState(ask), [ready, setReady] = useState(() => typeof window !== 'undefined' && !!window.__ttInstall), [done, setDone] = useState(false);
  useEffect(() => { if (ask) setOpen(true); }, [ask]);
  useEffect(() => {
    const on = () => setReady(!!window.__ttInstall), ok = () => setDone(true);
    addEventListener('tt:install', on); addEventListener('appinstalled', ok);
    return () => { removeEventListener('tt:install', on); removeEventListener('appinstalled', ok); };
  }, []);
  if (!open) return null;
  const close = () => { setOpen(false); const u = new URL(location.href); u.searchParams.delete('install'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); };
  const install = async () => { const e = window.__ttInstall; if (!e) return; e.prompt(); const r = await e.userChoice.catch(() => null); window.__ttInstall = null; setReady(false); if (r?.outcome === 'accepted') setDone(true); };
  const steps = isIos() ? ['Tap the Share button (a square with an arrow) at the bottom of Safari.', 'Tap “Add to Home Screen”.', `Keep the name “${app.short}” and tap “Add”.`]
    : /android/i.test(navigator.userAgent) ? ['Open the browser menu (three dots, top right).', 'Tap “Install app” or “Add to Home screen”.', 'Tap “Install”.']
      : ['Click the install icon at the right of the address bar (or the browser menu → “Install”).', 'Click “Install”.'];
  return createPortal(
    <div className="pay-sheet-bg" onClick={close} role="presentation">
      <div className="pay-sheet ac-sheet" role="dialog" aria-label={`Install ${app.name}`} onClick={(e) => e.stopPropagation()} style={{ '--app-color': app.color }}>
        <span className="pay-sheet-grip" aria-hidden />
        <div className="ac-sheet-head">
          <img className="ac-ico" src={app.brand ? `/pwa/icon/${app.brand.kind}/${app.brand.slug}?png=192` : iconOf(app.id)} alt="" width={56} height={56} />
          <div><b className="sheet-title">{done ? `${app.name} is installed` : `Install ${app.name}`}</b><span className="small muted">Same Jamii account. It keeps its own sign-in: signing out of it leaves your other Jamii apps signed in.</span></div>
        </div>
        {done ? <p className="small">Open it from your home screen. You can close this page.</p>
          : ready ? <button type="button" className="btn btn-primary btn-lg" onClick={install}>Install {app.short}</button>
            : <ol className="inst-steps">{steps.map((t) => <li key={t}>{t}</li>)}</ol>}
        <button type="button" className="btn btn-ghost" onClick={close}>{done ? 'Done' : 'Not now'}</button>
        {!done && <Link to="/apps" className="small link" onClick={close}>See all Jamii apps</Link>}
      </div>
    </div>, document.body);
}

/** "Add to home screen" for one business or school page: its own app, with the same Jamii account and PIN. */
export function AddBrandApp({ kind, slug, name, className = '' }) {
  const app = useApp();
  if (!slug || isStandalone() || app.brand?.slug === slug) return null;
  return <InstallBtn id={`${kind}:${slug}`} name={name || 'this app'} className={`btn btn-ghost btn-small add-brand-app ${className}`} label={`Install the ${name || ''} app`.replace('  ', ' ')} />;
}

const b64 = (s) => { const p = '='.repeat((4 - (s.length % 4)) % 4), raw = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
/**
 * Notifications on this phone or computer, for every Jamii app on it (one switch, since the apps share one account).
 * Hidden where the browser cannot do push, or until Jamii's push keys are set.
 */
export function PushSwitch() {
  const { user } = useAuth(), app = useApp();
  const [st, setSt] = useState({ key: null, sub: null, ready: false, busy: false, err: '' });
  const can = typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  useEffect(() => {
    if (!can || !user) return;
    let live = true;
    (async () => {
      const { key } = await api('/push/key').catch(() => ({ key: null }));
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 4000))]);
      const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      if (live) setSt((s) => ({ ...s, key, sub, reg, ready: true }));
    })();
    return () => { live = false; };
  }, [can, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!can || !user || !st.ready || !st.key || !st.reg) return null;
  const on = !!st.sub && Notification.permission === 'granted';
  const flip = async () => {
    setSt((s) => ({ ...s, busy: true, err: '' }));
    try {
      if (on) { await api('/push/unsubscribe', { method: 'POST', body: { endpoint: st.sub.endpoint } }).catch(() => { }); await st.sub.unsubscribe(); setSt((s) => ({ ...s, sub: null, busy: false })); return; }
      if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked for Jamii in this browser. Allow them in the browser settings, then try again.');
      const sub = (await st.reg.pushManager.getSubscription()) || (await st.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(st.key) }));
      await api('/push/subscribe', { method: 'POST', body: { ...sub.toJSON(), app: app.id } });
      setSt((s) => ({ ...s, sub, busy: false }));
    } catch (e) { setSt((s) => ({ ...s, busy: false, err: e.message || 'Could not switch notifications on' })); }
  };
  return (
    <section className="card push-switch">
      <Icon name="bell" size={22} />
      <div className="grow"><b>Notifications on this {/mobile|android|iphone/i.test(navigator.userAgent) ? 'phone' : 'computer'}</b><span className="small muted">{on ? 'On for every Jamii app here: messages, orders, rides, payments and school updates.' : 'Get messages, orders, rides, payments and school updates even when the app is closed.'}</span>{st.err && <span className="small bad-text">{st.err}</span>}</div>
      <button type="button" className={`btn btn-small ${on ? 'btn-ghost' : 'btn-primary'}`} onClick={flip} disabled={st.busy}>{on ? 'Turn off' : 'Turn on'}</button>
    </section>
  );
}