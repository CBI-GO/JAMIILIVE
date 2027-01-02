/**
 * Sign in. Everybody: Google → phone number → a code on WhatsApp → name and PIN. Next time: Google and the PIN.
 *   Forgot PIN: Google, a new WhatsApp code, a new PIN (/login?forgot=1 goes straight there).
 *   The owner: the owner's Google email opens the owner account. No code is needed, only the PIN.
 */
import Agree from '../components/Agree.jsx';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api, tokenStore } from '../api.js';
import { TotpStep } from './v6/V6.jsx';
import { Logo } from '../components/Icon.jsx';
import GoogleSignIn from '../components/GoogleSignIn.jsx';
import { useAuth } from '../auth.jsx';
import { useT, LangToggle } from '../i18n.jsx';
import { Alert, Btn, Field, Page } from '../components/ui.jsx';
import { forgetGoogle, googlePass } from '../googleAuth.js';

const W = {
  en: {
    welcome: 'Welcome', join: 'Join free to open this', guest: 'Look around as a guest', back: 'Welcome back', lead: 'Sign in with your Google account. Then your PIN opens Jamii.', note: 'New here? You confirm your phone number once by WhatsApp and choose a PIN.',
    step: (n) => `Step ${n} of 3`, phoneTitle: 'Your phone number', phoneLead: 'We send a code to this number on WhatsApp.', phone: 'Phone number', next: 'Continue',
    codeTitle: 'Enter the code', codeSent: 'We sent a code on WhatsApp to', codeFor: 'Your code for', codeTest: 'Shown here only while testing. Later it comes on WhatsApp.', code: 'Code', resend: 'Send a new code', wait: (s) => `Send a new code in ${s}s`, notYou: 'Use another number',
    another: (n) => `This phone already has a Jamii account with another Google account. You are making a new, separate one. Its Jamii number is ${n}.`,
    agree: 'I am 18 or older. I have read the', privacy: 'privacy notice', and: 'and I agree to the',
    namesTitle: 'Your name and PIN', namesLead: 'Your first and last name as on your ID.', first: 'First name', last: 'Last name', shownAs: 'Shown as',
    pin: 'Create a PIN (4–6 digits)', pin2: 'Repeat the PIN', pinHint: 'This PIN opens Jamii and approves payments. Never share it.', mismatch: 'The two PINs are different', create: 'Create my account',
    pinTitle: 'Enter your PIN', pinLead: 'Your Jamii PIN', signIn: 'Sign in', forgot: 'Forgot PIN?', newPinTitle: 'Choose a new PIN', newPin: 'New PIN (4–6 digits)', savePin: 'Save new PIN',
    ownTitle: 'Welcome, owner', ownLead: 'Your Google account is confirmed. Choose a PIN for the owner account. You will need it each time you sign in.', ownBtn: 'Open owner account',
    as: 'Signed in as', other: 'Use another account', lost: 'Lost your phone or SIM? Use a recovery code', locked: 'Locked out? Get help to get back in',
  },
  sw: {
    welcome: 'Karibu', join: 'Jiunge bure ili kufungua', guest: 'Angalia kama mgeni', back: 'Karibu tena', lead: 'Ingia kwa akaunti yako ya Google. Kisha PIN yako itafungua Jamii.', note: 'Mgeni hapa? Utathibitisha nambari yako mara moja kwa WhatsApp na kuchagua PIN.',
    step: (n) => `Hatua ya ${n} kati ya 3`, phoneTitle: 'Nambari yako ya simu', phoneLead: 'Tutatuma nambari ya siri kwa WhatsApp ya simu hii.', phone: 'Nambari ya simu', next: 'Endelea',
    codeTitle: 'Weka nambari ya siri', codeSent: 'Tumetuma nambari ya siri kwa WhatsApp kwa', codeFor: 'Nambari ya siri ya', codeTest: 'Inaonyeshwa hapa wakati wa majaribio tu. Baadaye itakuja kwa WhatsApp.', code: 'Nambari ya siri', resend: 'Tuma nyingine', wait: (s) => `Tuma nyingine baada ya sekunde ${s}`, notYou: 'Tumia nambari nyingine',
    another: (n) => `Simu hii tayari ina akaunti ya Jamii ya akaunti nyingine ya Google. Unafungua akaunti mpya, tofauti. Nambari yake ya Jamii ni ${n}.`,
    agree: 'Nina miaka 18 au zaidi. Nimesoma', privacy: 'ilani ya faragha', and: 'na ninakubali',
    namesTitle: 'Jina lako na PIN', namesLead: 'Jina la kwanza na la mwisho kama kwenye kitambulisho.', first: 'Jina la kwanza', last: 'Jina la mwisho', shownAs: 'Litaonyeshwa kama',
    pin: 'Unda PIN (tarakimu 4–6)', pin2: 'Rudia PIN', pinHint: 'PIN hii inafungua Jamii na kuidhinisha malipo. Usimwambie mtu.', mismatch: 'PIN mbili hazifanani', create: 'Fungua akaunti',
    pinTitle: 'Weka PIN yako', pinLead: 'PIN yako ya Jamii', signIn: 'Ingia', forgot: 'Umesahau PIN?', newPinTitle: 'Chagua PIN mpya', newPin: 'PIN mpya (tarakimu 4–6)', savePin: 'Hifadhi PIN mpya',
    ownTitle: 'Karibu, mmiliki', ownLead: 'Akaunti yako ya Google imethibitishwa. Chagua PIN ya akaunti ya mmiliki. Utaihitaji kila unapoingia.', ownBtn: 'Fungua akaunti ya mmiliki',
    as: 'Umeingia kama', other: 'Tumia akaunti nyingine', lost: 'Umepoteza simu au laini? Tumia nambari ya kurejesha', locked: 'Umefungiwa nje? Pata msaada',
  },
};
const last = () => { try { return JSON.parse(localStorage.getItem('tt_last') || 'null'); } catch { return null; } };
const remember = (v) => { try { v ? localStorage.setItem('tt_last', JSON.stringify(v)) : localStorage.removeItem('tt_last'); } catch { /* private mode */ } };
const local = (p) => (p || '').replace(/^254/, '0').slice(0, 10);
const digits = (set) => (e) => set(e.target.value.replace(/\D/g, ''));
const campaign = () => { try { return localStorage.getItem('tt_cmp') || undefined; } catch { return undefined; } };

function PinField({ label, hint, value, onChange, auto = 'new-password', focus }) {
  return <Field label={label} hint={hint}><input className="otp-input" type="password" inputMode="numeric" autoComplete={auto} maxLength={6} value={value} onChange={digits(onChange)} required minLength={4} autoFocus={focus} /></Field>;
}

export default function Login() {
  const { user, login } = useAuth(), { lang } = useT(), L = W[lang] || W.en;
  const navigate = useNavigate(), qs = new URLSearchParams(useLocation().search);
  const ref = qs.get('ref') || undefined, forgotNow = qs.get('forgot') === '1';
  const next = /^\/(?!\/)/.test(qs.get('next') || '') ? qs.get('next') : '/';
  const [agreed, setAgreed] = useState(false);
  const [step, setStep] = useState('google'); // google | ownerpin | phone | code | names | newpin | pin | totp
  const [g, setG] = useState(null); // the Google pass
  const [phone, setPhone] = useState(''), [name, setName] = useState(''), [purpose, setPurpose] = useState('signup');
  const [sent, setSent] = useState(null), [code, setCode] = useState(''), [check, setCheck] = useState(null), [left, setLeft] = useState(0);
  const [nm, setNm] = useState({ first: '', last: '' }), [pin, setPin] = useState(''), [pin2, setPin2] = useState('');
  const [number, setNumber] = useState(''); // this phone already has an account with another Google account
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);

  useEffect(() => { if (left <= 0) return undefined; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);

  const restart = () => { forgetGoogle(); setG(null); setPhone(''); setPin(''); setPin2(''); setErr(''); setStep('google'); };
  const run = async (fn) => {
    setErr(''); setBusy(true);
    try { await fn(); } catch (e) {
      if (e.code === 'GOOGLE_REQUIRED') restart(); // the pass is older than 30 minutes
      else if (e.code === 'PHONE_RECHECK') { setPurpose('signup'); setStep('phone'); }
      setErr(e.message); setPin(''); setPin2('');
    } finally { setBusy(false); }
  };
  const post = (path, body) => api(path, { method: 'POST', body: { hx: g?.hx, ...body } });

  const requestCode = async (p, to, pass = g) => {
    const r = await api('/auth/phone-code', { method: 'POST', body: { hx: pass?.hx, phone: to, purpose: p, lang } });
    setPhone(r.phone); setPurpose(p); setSent(r); setCode(''); setPin(''); setPin2(''); setLeft(30); setStep('code');
  };
  const onPass = async (p) => {
    setG(p); setErr(''); setName(p.accountName || '');
    if (p.phone) setPhone(p.phone);
    if (p.owner && (!p.hasPin || forgotNow)) { setStep('ownerpin'); return; }
    if (forgotNow && p.phone) { await run(() => requestCode('pin_reset', p.phone, p)); return; }
    if (p.name && !p.accountName) { const w = p.name.trim().split(/\s+/); setNm({ first: w[0] || '', last: w.length > 1 ? w[w.length - 1] : '' }); }
    setStep(p.linked && p.hasPin ? 'pin' : 'phone');
  };
  // signed in with Google a moment ago (the page was opened again): no need to do it twice
  const first = useRef(true);
  useEffect(() => { if (!first.current) return; first.current = false; const p = googlePass(); if (p && !user) onPass(p); }); // eslint-disable-line react-hooks/exhaustive-deps

  if (user) return <Navigate to={next} replace />;

  const done = async (r, isNew) => {
    if (r.totpRequired) { tokenStore.set(r.token); setStep('totp'); return; }
    remember({ phone: r.user?.phone || phone, name: r.user?.name });
    forgetGoogle();
    await login(r.token);
    navigate(isNew ? `/my-home?new=1&next=${encodeURIComponent(next)}` : next, { replace: true });
  };
  const same = () => { if (pin !== pin2) throw new Error(L.mismatch); };
  const submit = (fn) => (e) => { e.preventDefault(); run(fn); };
  const ownerSetup = submit(async () => { same(); await done(await post('/auth/owner-setup', { pin }), false); });
  const start = submit(async () => { const r = await post('/auth/start', { phone }); setPhone(r.phone); if (r.hasPin) { setName(r.name || ''); setStep('pin'); } else await requestCode('signup', r.phone); });
  const verify = submit(async () => { const r = await post('/auth/phone-code/verify', { phone, code, purpose }); setCheck({ checkId: r.checkId, token: r.token }); setNumber(r.number || ''); setStep(purpose === 'pin_reset' ? 'newpin' : 'names'); });
  const create = submit(async () => { same(); await done(await post('/auth/setup', { ...check, pin, lang, ref, campaign: campaign(), firstName: nm.first.trim(), lastName: nm.last.trim() }), true); });
  const newPin = submit(async () => { same(); await done(await post('/auth/setup', { ...check, pin }), false); });
  const signIn = submit(async () => done(await post('/auth/pin-login', { phone, pin }), false));
  const forgot = () => { if (g?.owner) { setPin(''); setPin2(''); setErr(''); setStep('ownerpin'); } else run(() => requestCode('pin_reset', phone)); };
  const otherNumber = () => { setPhone(''); setPin(''); setErr(''); setStep('phone'); };

  const title = { google: last()?.name ? L.back : next !== '/' ? L.join : L.welcome, ownerpin: L.ownTitle, phone: L.phoneTitle, code: L.codeTitle, names: L.namesTitle, newpin: L.newPinTitle, pin: L.pinTitle, totp: L.pinTitle }[step];
  const at = purpose === 'signup' ? { phone: 1, code: 2, names: 3 }[step] : 0;
  return (
    <Page title={title} back={step === 'google' ? '/welcome' : undefined} nav={false} action={<LangToggle />}>
      <div className="login-brand"><Logo size={44} /></div>
      {step === 'totp' && <TotpStep onDone={() => navigate(next, { replace: true })} />}
      {g?.email && !['google', 'totp'].includes(step) && <div className="row-between small google-who"><span>{L.as} <b>{g.email}</b></span><button type="button" className="link small" onClick={restart}>{L.other}</button></div>}
      {!!at && <span className="small muted">{L.step(at)}</span>}

      {step === 'google' && (
        <div className="stack">
          {last()?.name && <p className="lead">{L.back}, <b>{last().name}</b></p>}
          <p className="lead">{L.lead}</p>
          {ref && <Alert kind="info">Invite code: <b>{ref}</b></Alert>}
          <Alert>{err}</Alert>
          <GoogleSignIn onPass={onPass} />
          <Link to="/" className="btn btn-ghost btn-lg">{L.guest}</Link>
          {!last() && <p className="small muted center">{L.note}</p>}
          <p className="small muted center">Read the <Link className="link" to="/terms">Terms and Conditions</Link> and the <Link className="link" to="/privacy">privacy notice</Link>. We ask you to agree before an account is made.</p>
        </div>
      )}

      {step === 'ownerpin' && (
        <form onSubmit={ownerSetup} className="stack">
          <p className="lead">{L.ownLead}</p>
          <PinField label={L.pin} value={pin} onChange={setPin} focus />
          <PinField label={L.pin2} value={pin2} onChange={setPin2} />
          <Agree ok={agreed} set={setAgreed}>{L.agree} <Link to="/privacy" target="_blank" rel="noopener">{L.privacy}</Link> {L.and}</Agree>
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg" disabled={!agreed}>{L.ownBtn}</Btn>
        </form>
      )}

      {step === 'phone' && (
        <form onSubmit={start} className="stack">
          <p className="lead">{L.phoneLead}</p>
          <Field label={L.phone}><input inputMode="tel" autoComplete="tel" placeholder="0712 345 678" value={/^254/.test(phone) ? local(phone) : phone} onChange={(e) => setPhone(e.target.value)} required autoFocus /></Field>
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg">{L.next}</Btn>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={verify} className="stack">
          {sent?.shownOnScreen && sent.devCode ? (
            <div className="code-onscreen" role="status" aria-live="polite">
              <span className="small">{L.codeFor} <b>{local(phone)}</b></span>
              <b className="code-onscreen-num">{sent.devCode.slice(0, 3)} {sent.devCode.slice(3)}</b>
              <span className="small muted">{L.codeTest}</span>
            </div>
          ) : <p className="lead">{L.codeSent} <b>{local(phone)}</b>.</p>}
          <Field label={L.code}><input className="otp-input" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={digits(setCode)} required autoFocus /></Field>
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg" disabled={code.length < 4}>{L.next}</Btn>
          <button type="button" className="link" disabled={left > 0 || busy} onClick={() => run(() => requestCode(purpose, phone))}>{left > 0 ? L.wait(left) : L.resend}</button>
          {purpose === 'signup' && <button type="button" className="link" onClick={otherNumber}>{L.notYou}</button>}
        </form>
      )}

      {step === 'names' && (
        <form onSubmit={create} className="stack">
          <p className="lead">{L.namesLead}</p>
          {number && <Alert kind="info">{L.another(`${local(number)} ${number.slice(12)}`)}</Alert>}
          <div className="grid-2">
            <Field label={L.first}><input autoComplete="given-name" value={nm.first} onChange={(e) => setNm({ ...nm, first: e.target.value })} required minLength={2} maxLength={40} /></Field>
            <Field label={L.last}><input autoComplete="family-name" value={nm.last} onChange={(e) => setNm({ ...nm, last: e.target.value })} required minLength={2} maxLength={40} /></Field>
          </div>
          {(nm.first || nm.last) && <div className="name-preview small">{L.shownAs} <b>{`${nm.first} ${nm.last}`.trim().toUpperCase()}</b></div>}
          <PinField label={L.pin} hint={L.pinHint} value={pin} onChange={setPin} />
          <PinField label={L.pin2} value={pin2} onChange={setPin2} />
          <Agree ok={agreed} set={setAgreed}>{L.agree} <Link to="/privacy" target="_blank" rel="noopener">{L.privacy}</Link> {L.and}</Agree>
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg" disabled={!agreed}>{L.create}</Btn>
        </form>
      )}

      {step === 'newpin' && (
        <form onSubmit={newPin} className="stack">
          <PinField label={L.newPin} hint={L.pinHint} value={pin} onChange={setPin} focus />
          <PinField label={L.pin2} value={pin2} onChange={setPin2} />
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg">{L.savePin}</Btn>
        </form>
      )}

      {step === 'pin' && (
        <form onSubmit={signIn} className="stack">
          <p className="lead">{name ? <>{L.back}, <b>{name}</b></> : <>{L.pinLead} · <b>{local(phone)}</b></>}</p>
          <PinField label={L.pinLead} value={pin} onChange={setPin} auto="current-password" focus />
          <Alert>{err}</Alert>
          <Btn loading={busy} type="submit" className="btn-lg" disabled={pin.length < 4}>{L.signIn}</Btn>
          <button type="button" className="link" onClick={forgot}>{L.forgot}</button>
          <Link className="link small" to="/recover">{/suspend|locked|Too many/i.test(err) ? L.locked : L.lost}</Link>
        </form>
      )}
    </Page>
  );
}
