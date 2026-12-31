/**
 * v15 Staff offers: after the admin types the acceptance code, the staff member gets a private Start key by WhatsApp and
 * this prompt appears on their screen (24 h). Tap → a locked page: job profile → agree to the terms (or decline with
 * a reason of at least 10 words) → enter the Start key → the business appears under "My work".
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, merchantStore } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';
import { Alert, Btn, feedback } from './ui.jsx';
import { inApp } from '../appmode.jsx';

const hoursLeft = (d) => Math.max(0, (new Date(d) - Date.now()) / 36e5);
const left = (d) => { const h = hoursLeft(d); return h >= 1 ? `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min left` : `${Math.max(1, Math.round(h * 60))} min left`; };
const words = (t) => String(t || '').trim().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

let cache = { at: 0, offers: [] };
export function useOffers(where = '') {
  const { user } = useAuth();
  const [offers, setOffers] = useState(cache.offers);
  useEffect(() => {
    if (!user) return undefined;
    let dead = false;
    const load = () => api('/staff/offers').then((r) => { cache = { at: Date.now(), offers: r.offers }; if (!dead) setOffers(r.offers); }).catch(() => {});
    if (Date.now() - cache.at > 20000 || /offer/.test(where)) load(); else setOffers(cache.offers);
    const t = setInterval(load, 60000);
    return () => { dead = true; clearInterval(t); };
  }, [user, where]);
  return offers;
}

/** The prompt, at a glance, on every screen until they act on it. */
export function OfferBanner() {
  const loc = useLocation();
  const offers = useOffers(loc.pathname + loc.search);
  const nav = useNavigate();
  const [sheet, setSheet] = useState(() => { try { return !sessionStorage.getItem('tt_offer_seen'); } catch { return true; } });
  if (!offers.length || loc.pathname.startsWith('/staff/offer') || loc.pathname.startsWith('/portal')) return null;
  const o = offers[0];
  const open = () => { try { sessionStorage.setItem('tt_offer_seen', '1'); } catch { /* ignore */ } setSheet(false); nav(`/staff/offer/${o.id}`); };
  return createPortal(<>
    <button type="button" className="offer-banner" onClick={open}>
      <span className="offer-pulse"><Icon name="key" size={18} /></span>
      <span className="grow"><b>Action needed: authenticate your new job</b><small>{o.business} · {o.roleLabel} · {left(o.expiresAt)}</small></span>
      <span className="offer-go">Open</span>
    </button>
    {sheet && <div className="offer-modal-bg" role="presentation">
      <div className="offer-modal" role="dialog" aria-label="New job">
        <span className="offer-modal-ico" style={{ '--b': o.color || '#F26A12' }}><Icon name="briefcase" size={30} /></span>
        <h2>{o.business} added you</h2>
        <p>as <b>{o.roleLabel}</b>{o.branch ? ` · ${o.branch}` : ''}. Your private Start key was sent to your phone by WhatsApp.</p>
        <span className="offer-timer"><Icon name="clock" size={14} /> {left(o.expiresAt)}</span>
        <button type="button" className="btn btn-primary btn-lg" onClick={open}><Icon name="lock" size={18} /> Tap to authenticate</button>
      </div>
    </div>}
  </>, document.body);
}

/** The locked page. No way out except Agree → Start key, or Decline with a reason. */
export function OfferPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { refresh } = useAuth();
  const [o, setO] = useState(null); const [err, setErr] = useState('');
  const [step, setStep] = useState('profile'); // profile | terms | key | decline | done | declined
  const [agree, setAgree] = useState(false); const [key, setKey] = useState(''); const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(''); const [done, setDone] = useState(null);
  useEffect(() => {
    api('/staff/offers').then((r) => { const x = r.offers.find((y) => y.id === id); if (!x) setErr('This offer is no longer open.'); else { setO(x); api(`/staff/offers/${id}/open`, { method: 'POST' }).catch(() => {}); } }).catch((e) => setErr(e.message));
  }, [id]);
  // lock: the back button keeps them here until they agree or decline
  useEffect(() => {
    if (['done', 'declined'].includes(step) || err) return undefined;
    history.pushState({ lock: 1 }, '');
    const stay = () => { history.pushState({ lock: 1 }, ''); setMsg('Please finish: agree and enter your Start key, or decline with a reason.'); };
    addEventListener('popstate', stay);
    document.documentElement.classList.add('locked-page');
    return () => { removeEventListener('popstate', stay); document.documentElement.classList.remove('locked-page'); };
  }, [step, err]);
  useEffect(() => { setMsg(''); }, [step]);
  const run = async (fn) => { setBusy(true); setMsg(''); try { await fn(); } catch (e) { setMsg(e.message); } finally { setBusy(false); } };
  const activate = () => run(async () => {
    const r = await api(`/staff/offers/${id}/activate`, { method: 'POST', body: { startKey: key, agree: true } });
    feedback(true); cache = { at: 0, offers: [] }; setDone(r); setStep('done'); await refresh?.();
  });
  const decline = () => run(async () => { await api(`/staff/offers/${id}/decline`, { method: 'POST', body: { reason } }); cache = { at: 0, offers: [] }; setStep('declined'); });
  const resend = () => run(async () => { const r = await api(`/staff/offers/${id}/resend-key`, { method: 'POST' }); setMsg(r.devStartKey ? `New key sent. (Test mode key: ${r.devStartKey})` : 'A new Start key was sent to your phone.'); });

  if (err) return <div className="offer-page"><div className="offer-card"><Alert>{err}</Alert><Btn onClick={() => nav('/', { replace: true })}>Home</Btn></div></div>;
  if (!o) return <div className="offer-page"><div className="offer-card"><div className="lv-skel"><div /><div /></div></div></div>;
  return (
    <div className="offer-page" style={{ '--b': o.color || '#15213B' }}>
      <div className="offer-top"><Icon name="lock" size={16} /> Secure job activation <span className="offer-timer light">{left(o.expiresAt)}</span></div>
      <div className="offer-card">
        {step === 'profile' && <>
          <div className="offer-biz"><span className="offer-biz-ico"><Icon name="briefcase" size={24} /></span><div><span className="small muted">Job offer from</span><b>{o.business}</b></div></div>
          <div className="offer-role"><span className="small">Your role</span><b>{o.roleLabel}</b>{o.branch && <span className="small">Branch: {o.branch}</span>}</div>
          <dl className="offer-dl">
            <div><dt>Name on the offer</dt><dd>{o.name}</dd></div>
            {o.invitedBy && <div><dt>Added by</dt><dd>{o.invitedBy}</dd></div>}
            <div><dt>You will be able to</dt><dd>{o.can.length ? <ul>{o.can.map((c) => <li key={c}>{c}</li>)}</ul> : 'View your work screens'}</dd></div>
            <div><dt>You will see</dt><dd>{o.scope === 'all' ? 'The whole business' : o.scope === 'branch' ? 'Your branch' : o.scope === 'shift' ? 'Your shift' : 'Your own work only'}</dd></div>
          </dl>
          <p className="small muted">Not you, or don’t want this job? Decline and tell them why.</p>
          <div className="offer-actions">
            <button type="button" className="btn btn-ghost grow danger" onClick={() => setStep('decline')}>Decline</button>
            <button type="button" className="btn btn-primary grow" onClick={() => setStep('terms')}>Agree & continue</button>
          </div>
        </>}
        {step === 'terms' && <>
          <h2>Terms for staff</h2>
          <div className="offer-terms small">
            <p>By starting work for <b>{o.business}</b> on Jamii:</p>
            <ul>
              <li>Everything you do in the business screens is recorded with your name.</li>
              <li>Customers pay straight into {o.business}’s own Jamii Wallet. You never hold their money in Jamii, and Jamii never asks you to.</li>
              <li>Keep your Start key, PIN and codes private. Nobody from Jamii or the business will ask for them.</li>
              <li>The admin can change, pause or remove your access. You can leave the business from your account at any time.</li>
              <li>Your phone number and name are shared with {o.business} for this job.</li>
            </ul>
          </div>
          <label className="perm"><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I have read and agree to these terms</span></label>
          <div className="offer-actions">
            <button type="button" className="btn btn-ghost grow" onClick={() => setStep('profile')}>Back</button>
            <button type="button" className="btn btn-primary grow" disabled={!agree} onClick={() => setStep('key')}>Next</button>
          </div>
        </>}
        {step === 'key' && <>
          <span className="offer-key-ico"><Icon name="key" size={30} /></span>
          <h2>Enter your Start key</h2>
          <p className="small muted">We sent it to your phone by WhatsApp. 8 letters and numbers, like K7QM-4P2R.</p>
          {o.devKey && <span className="small muted center">Test mode key: <b>{o.devKey}</b></span>}
          <input className="code-input key" autoCapitalize="characters" autoComplete="one-time-code" maxLength={9} placeholder="XXXX-XXXX" aria-label="Start key" value={key}
            onChange={(e) => { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); setKey(v.length > 4 ? `${v.slice(0, 4)}-${v.slice(4)}` : v); }} />
          <Btn loading={busy} disabled={key.replace('-', '').length !== 8} className="btn-lg" onClick={activate}>Start work</Btn>
          <div className="row-between"><button type="button" className="link small" onClick={resend}>Didn’t get it? Send a new key</button><button type="button" className="link small" onClick={() => setStep('terms')}>Back</button></div>
        </>}
        {step === 'decline' && <>
          <h2>Decline this job</h2>
          <p className="small muted">Tell {o.business} why (at least 10 words). They will see your reason.</p>
          <textarea rows={5} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. I already accepted another job and cannot start here this month…" aria-label="Reason" />
          <span className={`small ${words(reason) >= 10 ? 'ok-text' : 'muted'}`}>{words(reason)} / 10 words</span>
          <div className="offer-actions">
            <button type="button" className="btn btn-ghost grow" onClick={() => setStep('profile')}>Back</button>
            <Btn loading={busy} variant="danger" className="grow" disabled={words(reason) < 10} onClick={decline}>Decline job</Btn>
          </div>
        </>}
        {step === 'done' && <div className="code-done">
          <span className="ok-ring"><Icon name="check" size={30} /></span>
          <h2>You’re in</h2>
          <p className="small">You now work at <b>{done?.business}</b> as {o.roleLabel}. It’s saved under <b>My work</b> in the menu.</p>
          <Btn className="btn-lg" onClick={() => { merchantStore.set(done.merchantId); window.location.assign(inApp('/merchant')); }}>Open my work screens</Btn>
        </div>}
        {step === 'declined' && <div className="code-done">
          <span className="ok-ring no"><Icon name="close" size={28} /></span>
          <h2>Declined</h2>
          <p className="small">We told {o.business} your reason.</p>
          <Btn onClick={() => nav('/', { replace: true })}>Done</Btn>
        </div>}
        <Alert kind={/sent|Test mode/.test(msg) ? 'ok' : 'error'}>{msg}</Alert>
      </div>
    </div>
  );
}