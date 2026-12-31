import { useEffect, useState } from 'react';
import { appById, brandAppOf } from '../lib/app-family.ts';
import { getPrefs, setPrefs } from '../prefs.js';
import { InstallRow } from '../components/Install.jsx';
import { PushSwitch } from '../components/AppCentre.jsx';
import { Link, useNavigate } from 'react-router-dom';
import { api, NETWORKS, merchantStore } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Alert, Btn, Field, Page, VerifiedTick, useAsync } from '../components/ui.jsx';
import PhotoCapture from '../components/PhotoCapture.jsx';
import { ParentalCard, RecoveryCard } from './plus/Account.jsx';
import { useT, setLang } from '../i18n.jsx';

/** v9: username (shown when paying), secondary email, change PIN. */
function ProfileCard() {
  const { user, refresh, logout } = useAuth(), nav = useNavigate();
  const [p, setP] = useState({ username: user.username || '', email: user.email || '' });
  const [pin, setPin] = useState({ oldPin: '', newPin: '' });
  const [msg, setMsg] = useState({}); const [busy, setBusy] = useState('');
  const run = async (k, fn) => { setBusy(k); setMsg({}); try { setMsg({ ok: await fn() }); } catch (e) { setMsg({ err: e.message }); } finally { setBusy(''); } };
  return (
    <section className="card stack">
      <b>Profile & sign-in</b>
      <Field label="Username (optional)" hint="Shown to businesses when you pay. Empty = your full name."><input maxLength={24} value={p.username} onChange={(e) => setP({ ...p, username: e.target.value })} /></Field>
      <Field label="Email (optional)" hint={user.emailVerified ? 'Verified — used as your Google second step' : 'A second way to reach you'}><input type="email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} /></Field>
      <Btn variant="ghost" loading={busy === 'p'} onClick={() => run('p', async () => { await api('/auth/profile', { method: 'PATCH', body: { username: p.username.trim(), email: p.email.trim() } }); await refresh(); return 'Profile saved'; })}>Save profile</Btn>
      <div className="grid-2">
        <Field label="Current PIN"><input type="password" inputMode="numeric" maxLength={6} value={pin.oldPin} onChange={(e) => setPin({ ...pin, oldPin: e.target.value.replace(/\D/g, '') })} /></Field>
        <Field label="New PIN"><input type="password" inputMode="numeric" maxLength={6} value={pin.newPin} onChange={(e) => setPin({ ...pin, newPin: e.target.value.replace(/\D/g, '') })} /></Field>
      </div>
      <Btn variant="ghost" loading={busy === 'pin'} disabled={pin.newPin.length < 4} onClick={() => run('pin', async () => { await api('/auth/pin/change', { method: 'POST', body: pin }); setPin({ oldPin: '', newPin: '' }); return 'PIN changed'; })}>Change PIN</Btn>
      <span className="small muted">Forgot your PIN? <button type="button" className="link small" onClick={() => { logout(); nav('/login?forgot=1'); }}>Make a new one</button> with Google and a WhatsApp code.</span>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
    </section>
  );
}

export default function Settings() {
  const [dev, setDev] = useState(getPrefs);
  const { user, logout, merchants, activeMerchant, refresh, has } = useAuth();
  const profile = useAsync(() => api('/client/profile'), []);
  const blocks = useAsync(() => api('/client/merchants'), []);
  const [form, setForm] = useState(null);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const c = profile.data?.client;
    if (c) setForm({ name: user.name, networkCode: c.networkCode, maxPerTxn: c.maxPerTxn, dailyLimit: c.dailyLimit, lang: c.lang || 'en', receiptChannel: c.receiptChannel || 'sms' });
  }, [profile.data, user.name]);

  const save = async (e) => {
    e.preventDefault(); setBusy(true); setMsg({});
    try {
      if (form.name !== user.name) await api('/auth/me', { method: 'PATCH', body: { name: form.name } });
      await api('/client/settings', { method: 'PATCH', body: { networkCode: form.networkCode, maxPerTxn: Number(form.maxPerTxn), dailyLimit: Number(form.dailyLimit), lang: form.lang, receiptChannel: form.receiptChannel } });
      setLang(form.lang);
      await refresh(); setMsg({ ok: 'Saved' });
    } catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };

  const rotate = async () => {
    if (!confirm('Create a new QR code? Your old QR (and any screenshots of it) will stop working. Your printed cards and stickers keep working.')) return;
    await api('/client/qr/rotate', { method: 'POST' }); profile.reload(); setMsg({ ok: 'New QR created' });
  };
  const voidCard = async (code) => {
    if (!confirm('Block this card? It cannot be used again.')) return;
    await api(`/client/cards/${code}/void`, { method: 'POST' }); profile.reload();
  };
  const toggleSub = async (m) => {
    await api(`/client/merchants/${m.id}/subscribe`, { method: m.subscribed ? 'DELETE' : 'POST' }); blocks.reload();
  };
  const toggleBlock = async (m) => {
    await api(`/client/merchants/${m.id}/block`, { method: m.blocked ? 'DELETE' : 'POST' }); blocks.reload();
  };

  return (
    <Page title="Me">
      <section className="card">
        <div className="row gap"><b>{user.verifiedName || user.name}</b>{user.verified && <VerifiedTick />}</div>
        <div className="muted small">{user.phone} · {user.roles.join(', ')}{user.verified ? ' · name verified by Jamii' : ''}</div>
        {user.username && <div className="small">Businesses see you as <b>{user.username}</b></div>}
      </section>
      <ProfileCard />
      <DevicesCard />
      <RecoveryCard />
      <InstalledAppsCard />
      <ActivityCard />
      <ParentalCard />
      <Link to="/tools" className="card row" style={{ alignItems: 'center', color: 'inherit' }}><b className="grow">More tools</b><span className="small muted">Cloud, spaces, automation, my activity…</span></Link>

      {form && (
        <form className="card stack" onSubmit={save}>
          <b>Payment preferences</b>
          {!user.verified && <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>}
          <Field label="Pay with" hint="Where your payment prompts are sent">
            <select value={form.networkCode} onChange={(e) => setForm({ ...form, networkCode: e.target.value })}>
              {Object.entries(profile.data?.networks || NETWORKS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <div className="grid-2">
            <Field label="Language / Lugha">
              <select value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value })}><option value="en">English</option><option value="sw">Kiswahili</option></select>
            </Field>
            <Field label="Receipts by">
              <select value={form.receiptChannel} onChange={(e) => setForm({ ...form, receiptChannel: e.target.value })}>
                <option value="sms">WhatsApp</option>
                {profile.data?.whatsappEnabled && <option value="whatsapp">WhatsApp</option>}
                {profile.data?.whatsappEnabled && <option value="both">WhatsApp + WhatsApp</option>}
              </select>
            </Field>
          </div>
          <div className="grid-2">
            <Field label="Max per payment (KES)"><input type="number" min="1" value={form.maxPerTxn} onChange={(e) => setForm({ ...form, maxPerTxn: e.target.value })} /></Field>
            <Field label="Daily limit (KES)"><input type="number" min="1" value={form.dailyLimit} onChange={(e) => setForm({ ...form, dailyLimit: e.target.value })} /></Field>
          </div>
          <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
          <Btn loading={busy} type="submit">Save</Btn>
        </form>
      )}

      <PhotoSection profile={profile} />

      <section className="card stack">
        <b>This phone or computer</b>
        <Field label="Data saver (TV and video)"><select value={dev.saver} onChange={(e) => setDev(setPrefs({ saver: e.target.value }))}><option value="auto">Automatic: save on mobile data</option><option value="on">On: nothing plays until I tap</option><option value="off">Off: play by itself</option></select></Field>
        <label className="check"><input type="checkbox" checked={dev.quick} onChange={(e) => setDev(setPrefs({ quick: e.target.checked }))} /> Show the floating Quick AI button (you can also drag it anywhere)</label>
        <DisplaySettings dev={dev} setDev={setDev} />
        <InstallRow className="drawer-row slim boxed" />
        <Link to="/apps" className="drawer-row slim boxed"><span className="grow"><b>Jamii apps</b><span className="small muted"> Onea, GetGo, Jamii Market and more as their own apps</span></span></Link>
      </section>
      <PushSwitch />

      <section className="card stack">
        <b>Security</b>
        <Btn variant="ghost" onClick={rotate}>Generate a new QR code</Btn>
        {(profile.data?.cards || []).map((c) => (
          <div key={c.code} className="row-between">
            <span>{c.kind === 'qr_card' ? 'Card' : 'NFC sticker'} ••••{c.code.slice(-4)} <span className="muted small">({c.status})</span></span>
            {c.status === 'active' && <button className="link danger" onClick={() => voidCard(c.code)}>Report lost</button>}
          </div>
        ))}
      </section>

      <VehiclesSection />
      <RepeatSection />
      <ReferSection />

      {(blocks.data?.merchants || []).length > 0 && (
        <section className="card stack">
          <b>Merchants that can prompt you</b>
          {blocks.data.merchants.map((m) => (
            <div key={m.id} className="row-between">
              <span>{m.business_name}</span>
              <span className="row gap">
                <button className="link" onClick={() => toggleSub(m)}>{m.subscribed ? 'Stop offers' : 'Get offers'}</button>
                <button className={`link ${m.blocked ? '' : 'danger'}`} onClick={() => toggleBlock(m)}>{m.blocked ? 'Unblock' : 'Block'}</button>
              </span>
            </div>
          ))}
        </section>
      )}

      {merchants.length > 1 && (
        <section className="card stack">
          <b>Acting for business</b>
          <select value={activeMerchant?.id} onChange={(e) => { merchantStore.set(e.target.value); refresh(); }}>
            {merchants.map((m) => <option key={m.id} value={m.id}>{m.business_name} ({m.role})</option>)}
          </select>
        </section>
      )}

      <section className="card stack">
        <Link to="/safety" className="link">Safety, privacy & easier-to-use settings →</Link>
        <span className="small muted"><Link to="/terms" className="link">Terms and Conditions</Link> · <Link to="/privacy" className="link">Privacy notice</Link></span>
        <Link to="/events" className="link">Find events →</Link>
        {!has('merchant') && <Link to="/merchant/join" className="link">Register a business to collect payments →</Link>}
        {!has('agent') && <Link to="/agent/apply" className="link">Become a Jamii agent →</Link>}
        <Btn variant="danger" onClick={logout}>Log out</Btn>
      </section>
    </Page>
  );
}

/** OPTIONAL photo: helps staff confirm it's really you when your QR or card is scanned. */
function PhotoSection({ profile }) {
  const current = profile.data?.client?.photo || '';
  const [draft, setDraft] = useState(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const shown = draft ?? current;
  const save = async () => {
    setBusy(true); setErr('');
    try { await api('/client/photo', { method: 'PUT', body: { image: draft, consent: true } }); setDraft(null); setConsent(false); profile.reload(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (current) await api('/client/photo', { method: 'DELETE' });
    setDraft(null); profile.reload();
  };
  return (
    <section className="card stack">
      <b>My photo <span className="muted small">(optional)</span></b>
      <span className="muted small">If you add a photo, staff see it when they scan your QR or card, so nobody else can use them. Only shown at scan time. Remove it anytime.</span>
      <PhotoCapture value={shown} onChange={(v) => (v ? setDraft(v) : draft ? setDraft(null) : remove())} label="Add photo" />
      {draft && (
        <>
          <label className="check small"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>I agree my photo is stored and shown to Jamii merchants when they scan me.</span></label>
          <Btn loading={busy} disabled={!consent} onClick={save}>Save photo</Btn>
        </>
      )}
      <Alert>{err}</Alert>
    </section>
  );
}

function RepeatSection() {
  const d = useAsync(() => api('/client/mandates'), []);
  const list = d.data?.mandates || [];
  if (!list.length) return null;
  const cancel = async (id) => { if (confirm('Cancel this repeat payment?')) { await api(`/client/mandates/${id}/cancel`, { method: 'POST' }); d.reload(); } };
  return (
    <section className="card stack">
      <b>Repeat payments</b>
      {list.map((m) => (
        <div key={m.id} className="row-between">
          <span>{m.business_name} · {m.currency} {Number(m.amount).toLocaleString()} {m.frequency}<br /><span className="muted small">{m.description} · {m.status === 'pending' ? 'waiting for your approval' : `next ${String(m.next_run).slice(0, 10)}`}</span></span>
          <button className="link danger" onClick={() => cancel(m.id)}>Cancel</button>
        </div>
      ))}
    </section>
  );
}

function ReferSection() {
  const { t } = useT();
  const d = useAsync(() => api('/client/referral'), []);
  const [copied, setCopied] = useState(false);
  const r = d.data;
  if (!r) return null;
  const share = async () => {
    const text = `Pay faster with Jamii: ${r.link}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Jamii', text });
      else { await navigator.clipboard.writeText(text); setCopied(true); }
    } catch { /* cancelled */ }
  };
  return (
    <section className="card stack" id="refer">
      <b>{t('refer')}</b>
      <span className="muted small">{t('referSub', `KES ${r.reward}`)}</span>
      <div className="row-between"><span className="ticket-no">{r.code}</span><button className="btn btn-ghost" onClick={share}>{copied ? t('copied') : 'Share'}</button></div>
      <span className="small">{r.invited} invited · {r.joined} paid · earned KES {Number(r.due) + Number(r.paid)}{Number(r.due) > 0 ? ` (KES ${r.due} on the way)` : ''}</span>
    </section>
  );
}

function VehiclesSection() {
  const d = useAsync(() => api('/client/vehicles'), []);
  const [plate, setPlate] = useState('');
  const add = async (e) => { e.preventDefault(); await api('/client/vehicles', { method: 'POST', body: { plate } }).catch(() => {}); setPlate(''); d.reload(); };
  const remove = async (p) => { await api(`/client/vehicles/${p}`, { method: 'DELETE' }); d.reload(); };
  const x = d.data;
  return (
    <section className="card stack">
      <b>My vehicles</b>
      <span className="muted small">Parking attendants can scan your Jamii QR instead of typing your plate, and we'll WhatsApp you about county parking penalties.</span>
      {(x?.vehicles || []).map((v) => <div key={v.plate} className="row-between"><span className="plate-big">{v.plate}</span><button className="link danger" onClick={() => remove(v.plate)}>Remove</button></div>)}
      {(x?.passes || []).map((p, i) => <div key={i} className="small">✓ {p.plate} · {p.kind === 'county_season' ? 'season sticker' : 'monthly pass'} · {p.business_name} · to {String(p.valid_to).slice(0, 10)}</div>)}
      {(x?.penalties || []).map((p) => <a key={p.code} className="alert alert-error" href={`/p/pen/${p.code}`}>Unpaid penalty {p.plate}: KES {p.amount} — {p.reason}. Tap to pay.</a>)}
      <form className="row gap" onSubmit={add}><input className="grow plate-input" placeholder="KBX 123A" value={plate} onChange={(e) => setPlate(e.target.value.toUpperCase())} required /><button className="btn btn-ghost" type="submit">Add</button></form>
    </section>
  );
}
const when = (iso) => { const d = new Date(iso), mins = Math.round((Date.now() - d) / 60000); return mins < 2 ? 'Active now' : mins < 60 ? `${mins} min ago` : d.toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
const appName = (id) => (id ? appById(id)?.name || (brandAppOf(id) ? (brandAppOf(id).kind === 'b' ? 'Business app' : 'School app') : id) : null);

/** Every phone and computer signed in to this account, with sign-out for each and for all the others. */
function DevicesCard() {
  const list = useAsync(() => api('/auth/sessions'), []), [busy, setBusy] = useState(''), [msg, setMsg] = useState({});
  const items = list.data?.items || [], others = items.filter((x) => !x.current);
  // a "new sign-in" notice opens /settings#devices: bring this card into view
  useEffect(() => { if (!list.loading && location.hash === '#devices') document.getElementById('devices')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [list.loading]);
  const out = async (x) => {
    if (!window.confirm(`Sign out ${x.device}? It will need the phone number and PIN to sign in again.`)) return;
    setBusy(x.id); setMsg({}); try { await api(`/auth/sessions/${x.id}`, { method: 'DELETE' }); setMsg({ ok: `${x.device} is signed out` }); list.reload(); } catch (e) { setMsg({ err: e.message }); } finally { setBusy(''); }
  };
  const all = async () => {
    if (!window.confirm(`Sign out all ${others.length} other device${others.length > 1 ? 's' : ''}? This one stays signed in.`)) return;
    setBusy('all'); setMsg({}); try { const r = await api('/auth/sessions/end-others', { method: 'POST' }); setMsg({ ok: `${r.signed_out} device${r.signed_out === 1 ? '' : 's'} signed out` }); list.reload(); } catch (e) { setMsg({ err: e.message }); } finally { setBusy(''); }
  };
  return (
    <section className="card stack" id="devices">
      <b>Devices signed in</b>
      <span className="small muted">Don’t recognise one? Sign it out, then change your PIN above. You get a notice whenever a new device signs in.</span>
      {list.loading && <span className="small muted">Loading devices…</span>}
      <Alert>{list.error}</Alert>
      {items.map((x) => (
        <div key={x.id} className="list-row" style={{ alignItems: 'center' }}>
          <span className="grow"><b>{x.device}</b>{x.current && <span className="pill" style={{ marginLeft: 6 }}>This device</span>}
            <span className="small muted" style={{ display: 'block' }}>{x.current ? 'Active now' : when(x.last_seen_at)}{x.app && appName(x.app) ? ` · ${appName(x.app)}` : ''} · signed in {new Date(x.signed_in_at).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
          </span>
          {!x.current && <Btn variant="ghost" className="btn-small" loading={busy === x.id} onClick={() => out(x)}>Sign out</Btn>}
        </div>
      ))}
      {others.length > 0 && <Btn variant="danger-soft" loading={busy === 'all'} onClick={all}>Sign out all other devices</Btn>}
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
    </section>
  );
}

/** Jamii apps on this person's home screens (each installed app reports itself when it opens). */
function InstalledAppsCard() {
  const list = useAsync(() => api('/me/apps'), []), items = list.data?.items || [];
  if (list.loading || (!items.length && !list.error)) return null;
  const forget = async (x) => { try { await api(`/me/apps/${x.id}`, { method: 'DELETE' }); list.reload(); } catch { /* shown on reload */ } };
  return (
    <section className="card stack">
      <b>Jamii apps on your home screens</b>
      <span className="small muted">Each app opens in its own part of Jamii and stays there when you sign out and back in. Removed an icon? Tap Forget.</span>
      <Alert>{list.error}</Alert>
      {items.map((x) => (
        <div key={x.id} className="list-row" style={{ alignItems: 'center' }}>
          <span className="grow"><b>{appName(x.app) || x.app}</b> <span className="small muted">· {x.this_device ? 'this device' : x.device} · opened {when(x.last_open_at).toLowerCase()}</span></span>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => forget(x)}>Forget</button>
        </div>
      ))}
      <Link to="/apps" className="link small">Get more Jamii apps →</Link>
    </section>
  );
}

/** One history of sign-ins, security changes and notices. */
function ActivityCard() {
  const [kind, setKind] = useState('all'), [pages, setPages] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [open, setOpen] = useState(false);
  const load = async (before, k = kind) => {
    setBusy(true); setErr('');
    try { const r = await api(`/me/timeline?kind=${k}${before ? `&before=${before}` : ''}`); setPages((p) => (before ? [...p, r] : [r])); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  useEffect(() => { if (open) load(undefined, kind); }, [open, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = pages.flatMap((p) => p.items), next = pages.at(-1)?.next;
  return (
    <section className="card stack">
      <div className="row between"><b>Account activity</b><button type="button" className="btn btn-ghost btn-small" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Hide' : 'Show'}</button></div>
      {open && <>
        <div className="row wrap">{[['all', 'Everything'], ['security', 'Sign-ins & security'], ['notices', 'Notices']].map(([k, l]) => <button key={k} type="button" className={`btn btn-small ${kind === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setKind(k)}>{l}</button>)}</div>
        <Alert>{err}</Alert>
        {items.map((x) => {
          const body = <><b className="small">{x.title}</b>{x.body && <span className="small muted" style={{ display: 'block' }}>{x.body}</span>}<span className="small muted">{when(x.at)}</span></>;
          return <div key={x.id} className="list-row">{x.link ? <Link to={x.link} className="grow" style={{ color: 'inherit' }}>{body}</Link> : <span className="grow">{body}</span>}</div>;
        })}
        {!busy && !items.length && !err && <span className="small muted">Nothing yet.</span>}
        {busy && <span className="small muted">Loading…</span>}
        {next && !busy && <button type="button" className="btn btn-ghost btn-small" onClick={() => load(next)}>Show older</button>}
      </>}
    </section>
  );
}

/** Text size, contrast, motion, dark mode, the first page, and what Jamii keeps on this device. */
const FIRST_PAGES = [['/', 'Home'], ['/hub', 'Jamii Hub'], ['/calendar', 'My calendar'], ['/wallet', 'Wallet'], ['/chat', 'Ji Chat'], ['/onea', 'Onea'], ['/market', 'Jamii Market'], ['/live', 'Jamii Live'], ['/getgo', 'GetGo'], ['/merchant', 'My business'], ['/erp', 'Shop & stock (ERP)'], ['/inst', 'School']];
function DisplaySettings({ dev, setDev }) {
  const { has } = useAuth(), [used, setUsed] = useState(null), [msg, setMsg] = useState('');
  const size = dev.textSize !== 'normal' ? dev.textSize : dev.largeText ? 'large' : 'normal';
  useEffect(() => { navigator.storage?.estimate?.().then((e) => setUsed(e.usage)).catch(() => { }); }, [msg]);
  const pages = FIRST_PAGES.filter(([p]) => !(p === '/merchant' || p === '/erp' || p === '/inst') || has('merchant'));
  const clear = async () => {
    if (!window.confirm('Clear what Jamii keeps on this device? You stay signed in. Stored page copies, recent pages and remembered choices are removed. Your settings, pinned pages, unsent drafts, waiting saves and downloaded films are kept.')) return;
    const keep = /^(tt_token|tt_device|tt_merchant|tt_prefs|tt_lang|tt_outbox|tt_draft:|tt_chat_unsent:|tt_pins|tt_home_layout)/;
    try { for (const k of Object.keys(localStorage)) if (!keep.test(k)) localStorage.removeItem(k); } catch { /* ignore */ }
    try { for (const n of await caches.keys()) await caches.delete(n); } catch { /* no cache storage */ }
    setMsg('Cleared. Pages load fresh from now on.');
  };
  return (
    <div className="stack" style={{ gap: 10 }}>
      <div className="grid-2">
        <Field label="Text size"><select value={size} onChange={(e) => setDev(setPrefs({ textSize: e.target.value, largeText: e.target.value !== 'normal' }))}><option value="normal">Normal</option><option value="large">Large</option><option value="larger">Larger</option></select></Field>
        <Field label="Dark mode"><select value={dev.dark} onChange={(e) => setDev(setPrefs({ dark: e.target.value, asPhone: e.target.value === 'system' }))}><option value="system">Same as the phone</option><option value="on">Always dark</option><option value="off">Always light</option></select></Field>
      </div>
      <label className="check"><input type="checkbox" checked={!!dev.contrast} onChange={(e) => setDev(setPrefs({ contrast: e.target.checked }))} /> High contrast (stronger text, outlines and underlined links)</label>
      <label className="check"><input type="checkbox" checked={dev.motion === false} onChange={(e) => setDev(setPrefs({ motion: !e.target.checked }))} /> Fewer animations</label>
      <Field label="First page when Jamii opens" hint="Only for the whole of Jamii; an installed app (Onea, GetGo…) always opens on its own first page."><select value={dev.landing || '/'} onChange={(e) => setDev(setPrefs({ landing: e.target.value }))}>{pages.map(([p, l]) => <option key={p} value={p}>{l}</option>)}</select></Field>
      <div className="row between wrap"><span className="small muted">Kept on this device: {used == null ? 'unknown' : `${(used / 1048576).toFixed(1)} MB`}</span><button type="button" className="btn btn-ghost btn-small" onClick={clear}>Clear saved data on this device</button></div>
      {msg && <span className="small ok-text" role="status">{msg}</span>}
    </div>
  );
}