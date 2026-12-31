/**
 * Batch 5 — recovery codes (Settings), "Lost your phone?" sign-in with a recovery code (/recover), and an appeal to support
 * for a locked or suspended account. Batch 12 — parental controls (Settings).
 */
import GoogleSignIn from '../../components/GoogleSignIn.jsx';
import { googlePass } from '../../googleAuth.js';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, tokenStore } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { Tabs, useSave, when } from './kit.jsx';
import { inApp } from '../../appmode.jsx';

/** Settings card: how many codes are left, make new ones (PIN), print or copy them once. */
export function RecoveryCard() {
  const st = useAsync(() => api('/auth/recovery'), []);
  useEffect(() => { if (!st.loading && location.hash === '#recovery') document.getElementById('recovery')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [st.loading]);
  const [pin, setPin] = useState(''), [codes, setCodes] = useState(null), [ask, setAsk] = useState(false), s = useSave();
  const make = (e) => { e.preventDefault(); s.run('make', async () => { const r = await api('/auth/recovery/codes', { method: 'POST', body: { pin } }); setCodes(r.codes); setPin(''); setAsk(false); st.reload(); }); };
  const copy = () => navigator.clipboard?.writeText(codes.join('\n')).catch(() => { });
  const printCodes = () => {
    const w = window.open('', '_blank', 'width=480,height=640'); if (!w) return;
    w.document.write(`<title>Jamii recovery codes</title><body style="font-family:monospace;padding:24px"><h2>Jamii recovery codes</h2><p>Each code works once. Keep this paper away from your phone.</p><ol>${codes.map((c) => `<li style="font-size:20px;margin:6px 0">${c}</li>`).join('')}</ol><p>Made ${new Date().toLocaleString('en-KE')}</p></body>`);
    w.document.close(); w.focus(); w.print();
  };
  const d = st.data;
  return (
    <section className="card stack" id="recovery" aria-labelledby="rec-h">
      <h3 id="rec-h" style={{ margin: 0 }}>Recovery codes</h3>
      <p className="small muted" style={{ margin: 0 }}>If you lose your phone or SIM, one of these codes lets you set a new PIN and sign the old phone out. Each code works once.</p>
      {st.loading ? <span className="small muted">Checking…</span> : d?.total ? <span className="small"><b>{d.left}</b> of {d.total} codes left{d.last_used_at ? ` · last used ${when(d.last_used_at)}` : ''}{d.left <= 3 && <b style={{ color: '#DC2626' }}> — make new ones soon</b>}</span> : <span className="small"><b>You have no recovery codes yet.</b></span>}
      {codes && (
        <div className="alert alert-info stack" role="status">
          <b>Write these down or print them now. Jamii cannot show them again.</b>
          <ol style={{ fontFamily: 'monospace', fontSize: 17, margin: '4px 0 0 18px', columns: 2 }}>{codes.map((c) => <li key={c}>{c}</li>)}</ol>
          <div className="row wrap"><button type="button" className="btn btn-small btn-primary" onClick={printCodes}>Print</button><button type="button" className="btn btn-small btn-ghost" onClick={copy}>Copy</button><button type="button" className="btn btn-small btn-ghost" onClick={() => setCodes(null)}>I have saved them</button></div>
        </div>
      )}
      {!codes && !ask && <button type="button" className="btn btn-ghost btn-small" onClick={() => setAsk(true)}>{d?.total ? 'Make new codes (old ones stop working)' : 'Make my recovery codes'}</button>}
      {ask && <form className="row wrap" onSubmit={make}>
        <input className="input" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="Your PIN" aria-label="Your PIN" style={{ maxWidth: 140 }} />
        <Btn type="submit" loading={s.busy === 'make'} disabled={pin.length < 4}>Make codes</Btn>
        <button type="button" className="btn btn-ghost" onClick={() => setAsk(false)}>Cancel</button>
      </form>}
      <Alert>{s.err || st.error}</Alert>
    </section>
  );
}

/** Settings card: highest age rating Netiplay may show on this account. Needs the PIN to change. */
export function ParentalCard() {
  const st = useAsync(() => api('/me/parental'), []);
  const [limit, setLimit] = useState(''), [pin, setPin] = useState(''), s = useSave();
  useEffect(() => { if (st.data) setLimit(st.data.limit || ''); }, [st.data]);
  useEffect(() => { if (!st.loading && location.hash === '#parental') document.getElementById('parental')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [st.loading]);
  const save = (e) => { e.preventDefault(); s.run('save', async () => { await api('/me/parental', { method: 'PUT', body: { limit: limit || null, pin } }); setPin(''); st.reload(); }, 'Saved'); };
  const LABEL = { G: 'G — everyone', PG: 'PG — with a parent', 13: '13 and over', 16: '16 and over', 18: '18 and over' };
  return (
    <section className="card stack" id="parental" aria-labelledby="pc-h">
      <h3 id="pc-h" style={{ margin: 0 }}>Parental controls</h3>
      <p className="small muted" style={{ margin: 0 }}>Films and shows rated above this are hidden on this account, on every device. Only someone with your PIN can change it.</p>
      <form className="row wrap" onSubmit={save}>
        <select value={limit} onChange={(e) => setLimit(e.target.value)} aria-label="Highest age rating"><option value="">No limit</option>{(st.data?.ages || ['G', 'PG', '13', '16', '18']).map((a) => <option key={a} value={a}>{LABEL[a] || a}</option>)}</select>
        <input className="input" type="password" inputMode="numeric" autoComplete="current-password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="PIN" aria-label="Your PIN" style={{ maxWidth: 110 }} />
        <Btn type="submit" loading={s.busy === 'save'} disabled={pin.length < 4 || (limit || '') === (st.data?.limit || '')}>Save</Btn>
      </form>
      {s.ok && <span className="small" role="status">✓ {s.ok}{limit ? ` — up to ${limit}` : ' — no limit'}</span>}
      <Alert>{s.err || st.error}</Alert>
    </section>
  );
}

/** /recover — lost phone or SIM: a recovery code and a new PIN; or ask support when the account is locked or suspended. */
export function RecoverPage() {
  const [tab, setTab] = useState('code'), nav = useNavigate(), [g, setG] = useState(googlePass);
  const [f, setF] = useState({ phone: '', code: '', pin: '', pin2: '', signOutOthers: true, message: '' }), s = useSave(), [sent, setSent] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const recover = (e) => {
    e.preventDefault();
    if (f.pin !== f.pin2) { s.setErr('The two PINs are not the same'); return; }
    s.run('go', async () => {
      const r = await api('/auth/recovery/login', { method: 'POST', body: { hx: g?.hx, phone: f.phone, code: f.code, pin: f.pin, signOutOthers: f.signOutOthers } });
      if (r.totpRequired) { s.setErr('Your account also uses two-step login. Sign in with your new PIN on the login page and enter your code there.'); return; }
      tokenStore.set(r.token);
      window.location.replace(inApp('/settings#devices')); // a fresh start with the new session
    });
  };
  const appeal = (e) => { e.preventDefault(); s.run('ap', async () => { const r = await api('/auth/appeal', { method: 'POST', body: { phone: f.phone, message: f.message } }); setSent(r.message); }); };
  return (
    <Page title="Get back into your account" subtitle="Lost phone, SIM or locked account" back="/login" nav={false}>
      <Tabs tabs={[['code', 'I have a recovery code'], ['help', 'Ask support for help']]} value={tab} onChange={(k) => { setTab(k); s.setErr(''); }} />
      {tab === 'code' && !g ? (
        <section className="card stack"><p className="small muted" style={{ margin: 0 }}>First sign in with the Google account you use for Jamii.</p><GoogleSignIn onPass={setG} /></section>
      ) : tab === 'code' ? (
        <form className="card stack" onSubmit={recover} autoComplete="on">
          <p className="small muted" style={{ margin: 0 }}>Use one of the 10 codes you saved from Settings. You will choose a new PIN, and you can sign out the lost phone at the same time.</p>
          <Field label="Phone number"><input type="tel" inputMode="tel" autoComplete="username" value={f.phone} onChange={set('phone')} placeholder="0712 345 678" required /></Field>
          <Field label="Recovery code" hint="Like ABCDE-FGHJK. Capital or small letters both work."><input value={f.code} onChange={set('code')} autoCapitalize="characters" autoComplete="one-time-code" spellCheck={false} maxLength={20} required /></Field>
          <div className="grid-2">
            <Field label="New PIN"><input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '') })} required /></Field>
            <Field label="New PIN again"><input type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={f.pin2} onChange={(e) => setF({ ...f, pin2: e.target.value.replace(/\D/g, '') })} required /></Field>
          </div>
          <label className="row small"><input type="checkbox" checked={f.signOutOthers} onChange={set('signOutOthers')} /> Sign out every other phone and computer (recommended if your phone was lost or stolen)</label>
          <Btn type="submit" loading={s.busy === 'go'} disabled={!f.phone || f.code.replace(/[^a-z0-9]/gi, '').length !== 10 || f.pin.length < 4}>Set new PIN and sign in</Btn>
          <Alert>{s.err}</Alert>
          <span className="small muted">No codes? Use “Forgot PIN” on the <Link to="/login">login page</Link> if you still have your SIM, or ask support.</span>
        </form>
      ) : (
        <form className="card stack" onSubmit={appeal}>
          <p className="small muted" style={{ margin: 0 }}>Locked out, suspended, or your SIM was taken? Tell Jamii support what happened. They will contact you on the number you give.</p>
          <Field label="Phone number to call you on"><input type="tel" inputMode="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} placeholder="0712 345 678" required /></Field>
          <Field label="What happened?"><textarea rows={5} maxLength={2000} value={f.message} onChange={set('message')} placeholder="e.g. My phone was stolen on Monday and I cannot sign in." required /></Field>
          {sent ? <div className="alert alert-info" role="status">{sent}</div> : <Btn type="submit" loading={s.busy === 'ap'} disabled={!f.phone || f.message.trim().length < 10}>Send to support</Btn>}
          <Alert>{s.err}</Alert>
          <span className="small muted">Never share your PIN or codes with anyone, including people who say they are from Jamii.</span>
        </form>
      )}
      <button type="button" className="btn btn-ghost" onClick={() => nav('/login')}>Back to sign in</button>
    </Page>
  );
}