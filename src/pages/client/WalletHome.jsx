/** The Jamii Wallet: balance, add money from any number, send, take out, how you pay, and every movement with its receipt. */
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, kes } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Face, Sheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import MoneyList, { local, PinPad, Waiting, WhichNumber } from '../../components/Money.jsx';
import { Alert, Btn, Field, Page, VerifiedTick, useAsync } from '../../components/ui.jsx';
import { KycPhotos } from '../Join.jsx';

function useRun() {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState({});
  return { busy, msg, setMsg, run: async (fn) => { setBusy(true); setMsg({}); try { const ok = await fn(); if (ok) setMsg({ ok }); } catch (e) { setMsg({ err: e.message, code: e.code }); } finally { setBusy(false); } } };
}
const Say = ({ m }) => <div aria-live="polite"><Alert kind="ok">{m.ok}</Alert><Alert>{m.err}</Alert></div>;
/** Big amount with quick buttons. */
function Amount({ value, set, quick = [100, 500, 1000, 2000, 5000], max = 150000, auto }) {
  return <><label className="wl-amt"><span>KES</span><input autoFocus={auto} type="number" inputMode="numeric" min="10" max={max} value={value} onChange={(e) => set(e.target.value)} placeholder="0" aria-label="Amount" style={{ width: `${Math.max(1, String(value).length) + 0.4}ch` }} /></label><div className="wl-q">{quick.map((n) => <button key={n} type="button" className={Number(value) === n ? 'on' : ''} onClick={() => set(String(n))}>{n.toLocaleString()}</button>)}</div></>;
}

/** One tap: every person with a confirmed number can have a Jamii Wallet. */
export function OpenWallet({ onDone, onLater }) {
  const { user } = useAuth(), r = useRun();
  return (
    <section className="card stack">
      <h3>Open your Jamii Wallet</h3>
      <p>Free. Pay with JiPay, send money with JiTap, and take it out to M-Pesa.</p>
      <div className="kv"><span>Name</span><b>{user?.verifiedName || user?.name}{user?.verified && <VerifiedTick size={16} />}</b></div>
      <div className="kv"><span>Phone</span><b>{local(user?.phone)}</b></div>
      <Say m={r.msg} /><Btn className="btn-lg" loading={r.busy} onClick={() => r.run(async () => { await api('/w/wallet/start', { method: 'POST', body: {} }); await onDone(); })}>Open my wallet</Btn>
      {onLater && <button type="button" className="link" onClick={onLater}>Later</button>}
    </section>
  );
}
/** ID number and photos: a Jamii admin checks them, then the name gets its tick. */
function SendId({ onDone }) {
  const [id, setId] = useState(''), o = useAsync(() => api('/id/open'), []);
  if (!o.data?.open) return <p>{o.data ? 'ID checks are not open yet. We will open them soon. Everything else in your account works.' : '…'}</p>;
  return <div className="stack"><Field label="ID number"><input inputMode="numeric" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ''))} minLength={6} maxLength={10} /></Field><KycPhotos onSubmit={async (docs) => { if (id.length < 6) throw new Error('Enter your ID number'); await api('/w/wallet/kyc', { method: 'POST', body: { ...docs, idNumber: id } }); onDone(); }} /></div>;
}

/** Load the wallet: the prompt goes to my number, or to another number. */
function AddSheet({ c, start, onClose, onChange }) {
  const [amount, setAmount] = useState(start || ''), [to, setTo] = useState({ ok: true }), [job, setJob] = useState(null), r = useRun();
  const go = () => r.run(async () => { const x = await api('/w/wallet/topup', { method: 'POST', body: { amount: Number(amount), phone: to.payPhone, network: to.network } }); setJob(x); onChange(); });
  const look = async () => { const x = (await api(`/w/activity/${job.activityId}`)).receipt; return { done: x.status !== 'pending', ok: x.status === 'success', why: x.why || 'It was not paid.' }; };
  return (
    <Sheet title="Add money" onClose={onClose}>
      {job ? <Waiting look={look} text={`Enter the PIN on ${local(job.phone)}`} okText={`${kes(amount)} is in your wallet`} onOk={onChange} onBack={() => setJob(null)} /> : <div className="stack">
        <Amount value={amount} set={setAmount} auto={!start} />
        <b className="wl-h">Who gets the prompt?</b><WhichNumber mine={c.phone} onChange={setTo} />
        <Say m={r.msg} /><Btn className="btn-lg" loading={r.busy} disabled={!(Number(amount) >= 10) || !to.ok} onClick={go}>Add {Number(amount) > 0 ? kes(amount) : 'money'}</Btn></div>}
    </Sheet>
  );
}

/** Send to a person, or take the money out to my own M-Pesa. */
function SendSheet({ c, out, has, onClose, onChange }) {
  const recent = useAsync(() => (out ? Promise.resolve({ items: [] }) : api('/w/send/last')), []), [phone, setPhone] = useState(out ? local(c.phone) : ''), [who, setWho] = useState(null), [how, setHow] = useState('mobile'), [amount, setAmount] = useState(''), [note, setNote] = useState(''), [pin, setPin] = useState(false), [job, setJob] = useState(null), r = useRun(), digits = phone.replace(/\D/g, '');
  useEffect(() => { setWho(null); if (out || digits.length < 9) return undefined; const t = setTimeout(() => api(`/w/send/who?phone=${digits}`).then((x) => { setWho(x); setHow(x.wallet ? 'wallet' : 'mobile'); }).catch(() => { }), 300); return () => clearTimeout(t); }, [digits, out]);
  const send = (p) => r.run(async () => { const x = await api('/w/send', { method: 'POST', body: { phone, amount: Number(amount), how: out ? 'mobile' : how, note: note || undefined, pin: p } }); setPin(false); setJob(x); onChange(); });
  const look = async () => { const x = await api(`/w/send/${job.id}`); return { done: x.status !== 'sending', ok: x.status === 'sent', why: `${x.why}. Your money is still in your wallet.` }; }, low = has != null && Number(amount) > has;
  if (pin) return <Sheet title={out ? 'Take out' : 'JamiiTap'} onClose={onClose}><PinPad sub={`${out ? 'Take out' : 'Send'} ${kes(amount)} to ${out ? local(phone) : who?.name || phone}`} err={['MY_PIN_WRONG', 'PIN_LOCKED'].includes(r.msg.code) ? r.msg.err : r.msg.err || ''} busy={r.busy} onPin={send} onCancel={() => setPin(false)} /></Sheet>;
  return (
    <Sheet title={out ? 'Take out to M-Pesa' : 'JamiiTap: send money'} onClose={onClose}>
      {job ? <Waiting look={look} text={`Sending ${kes(amount)}`} okText={`${kes(amount)} sent`} onOk={onChange} onBack={() => setJob(null)} /> : <div className="stack">
        {recent.data?.items.length > 0 && !phone && <div className="wl-r">{recent.data.items.map((p) => <button key={p.phone} type="button" onClick={() => setPhone(local(p.phone))}><Face p={{ id: p.phone, name: p.name || '#' }} size={46} /><span>{(p.name || local(p.phone)).split(' ')[0]}</span></button>)}</div>}
        {!out && <Field label="To which number?"><input autoFocus inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" /></Field>}
        {who && !who.me && <div className="wl-who"><Face p={{ id: phone, name: who.name || '#' }} size={42} /><span><b>{who.name || 'Not on Jamii'}</b><small>{who.wallet ? 'Has a Jamii Wallet' : 'Gets it on their phone line'}</small></span></div>}
        {who?.me && <Alert>That is your own number. Use “Take out” for your own M-Pesa.</Alert>}
        {who?.wallet && <div className="wl-two" role="radiogroup" aria-label="Send to">{[['wallet', 'Jamii Wallet'], ['mobile', 'M-Pesa / Airtel']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={how === k} className={how === k ? 'on' : ''} onClick={() => setHow(k)}>{l}</button>)}</div>}
        <Amount value={amount} set={setAmount} auto={out} quick={[100, 500, 1000, 2000]} />
        {low ? <Alert>You have {kes(has)} in your wallet.</Alert> : has != null && <p className="wl-left">{kes(has - Number(amount || 0))} will be left in your wallet</p>}
        {!out && <Field label="For what? (you can leave it empty)"><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} placeholder="Lunch" /></Field>}
        <Say m={r.msg} /><Btn className="btn-lg" disabled={!(Number(amount) >= 10) || low || digits.length < 9 || (!out && (!who || who.me))} onClick={() => { r.setMsg({}); setPin(true); }}>{out ? 'Take out' : 'Send'} {Number(amount) > 0 ? kes(amount) : ''}</Btn>
        <p className="muted small">{out || how === 'mobile' ? 'The phone company may take a charge.' : 'It arrives at once.'}</p></div>}
    </Sheet>
  );
}

const STEPS = [0, 50, 100, 200, 500, 1000, 2000];
/** The amount that may go without a PIN. Changing it up needs the PIN. */
function NoPin({ c, reload }) {
  const cur = c.nopin_consent_at ? Number(c.nopin_limit) : 0, [n, setN] = useState(cur), [day, setDay] = useState(Number(c.nopin_daily) || 1000), [ask, setAsk] = useState(false), r = useRun(), changed = n !== cur || (n > 0 && day !== Number(c.nopin_daily));
  const save = (pin) => r.run(async () => { await api('/w/prefs', { method: 'PUT', body: n ? { nopinLimit: n, nopinDaily: Math.max(n, day), nopinConsent: true, pin } : { nopinConsent: false } }); setAsk(false); reload(); return n ? `Saved. Up to ${kes(n)} goes without a PIN.` : 'Saved. Every payment asks for your PIN.'; });
  return (
    <section className="card wl-set"><h3><span className="pw-i g"><Icon name="zap" size={20} /></span>Small payments without a PIN</h3>
      <p>When a shop scans your QR and the amount is small, it is paid from your wallet at once. Above it, Jamii asks you.</p>
      <output>{n ? `Up to ${kes(n)}` : 'Off: always ask me'}</output>
      <input type="range" min="0" max={STEPS.length - 1} value={Math.max(0, STEPS.findIndex((x) => x >= n))} onChange={(e) => setN(STEPS[e.target.value])} aria-label="Highest amount without a PIN" aria-valuetext={n ? kes(n) : 'Off'} />
      {n > 0 && <label className="wl-day"><span>At most in one day</span><select value={Math.max(n, day)} onChange={(e) => setDay(Number(e.target.value))}>{[...new Set([200, 500, 1000, 2000, 5000, 10000, Math.max(n, day)])].filter((x) => x >= n).sort((a, b) => a - b).map((x) => <option key={x} value={x}>{kes(x)}</option>)}</select></label>}
      <Say m={r.msg.code === 'MY_PIN_WRONG' ? {} : r.msg} />
      {changed && <Btn loading={r.busy} onClick={() => (n ? setAsk(true) : save())}>Save</Btn>}
      {ask && <Sheet title="Your PIN" onClose={() => setAsk(false)}><PinPad sub={`To let up to ${kes(n)} go without a PIN`} err={r.msg.err} busy={r.busy} onPin={save} onCancel={() => setAsk(false)} /></Sheet>}
    </section>
  );
}
/** Another number that gets my prompts when the wallet is short. That person gives me the code from their WhatsApp. */
function PromptNumber({ c, reload }) {
  const [edit, setEdit] = useState(false), [phone, setPhone] = useState(''), [sent, setSent] = useState(null), [code, setCode] = useState(''), r = useRun();
  return (
    <section className="card wl-set"><h3><span className="pw-i v"><Icon name="phone" size={20} /></span>Number that gets the prompt</h3>
      <p>When your wallet does not have enough, the payment prompt goes to this number.</p>
      <output>{local(c.pay_phone || c.phone)}{c.pay_phone ? '' : ' (mine)'}</output>
      {edit ? (sent ? <form className="stack" onSubmit={(e) => { e.preventDefault(); r.run(async () => { await api('/w/pay-phone', { method: 'POST', body: { phone, code } }); setEdit(false); setSent(null); setCode(''); reload(); return 'Saved'; }); }}><Field label={`Code sent to ${phone}`}><input autoFocus className="otp-input" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field>{sent.devCode && <p className="small muted">Test: the code is <b>{sent.devCode}</b></p>}<Btn type="submit" loading={r.busy} disabled={code.length < 4}>Use this number</Btn></form>
        : <form className="stack" onSubmit={(e) => { e.preventDefault(); r.run(async () => { setSent(await api('/w/pay-phone', { method: 'POST', body: { phone } })); }); }}><Field label="New number"><input autoFocus inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0712 345 678" /></Field><Btn type="submit" loading={r.busy} disabled={phone.replace(/\D/g, '').length < 9}>Send a code to it</Btn></form>)
        : <div className="row gap"><Btn variant="ghost" onClick={() => { setEdit(true); r.setMsg({}); }}>Change number</Btn>{c.pay_phone && <Btn variant="ghost" onClick={() => r.run(async () => { await api('/w/prefs', { method: 'PUT', body: { payPhone: null } }); reload(); return 'Your own number gets the prompts again'; })}>Use mine</Btn>}</div>}
      <Say m={r.msg} />
    </section>
  );
}
function WhenScanned({ c, on, reload }) {
  const r = useRun(), save = (paySource) => r.run(async () => { await api('/w/prefs', { method: 'PUT', body: { paySource } }); reload(); });
  return <section className="card wl-set"><h3><span className="pw-i o"><Icon name="qr" size={20} /></span>When a shop scans my QR</h3><div className="wl-ch" role="radiogroup" aria-label="When a shop scans my QR">{[['ask', 'Ask me each time', 'Wallet or prompt, you choose'], ['wallet', 'Wallet first', 'You say yes in the app'], ['mpesa', 'Always a prompt', 'On the number above']].map(([k, l, s]) => <button key={k} type="button" role="radio" aria-checked={c.pay_source === k} className={c.pay_source === k ? 'on' : ''} disabled={r.busy || (k === 'wallet' && !on)} onClick={() => save(k)}><b>{l}</b><small>{s}</small></button>)}</div><Say m={r.msg} /></section>;
}

const MORE = [['/scan', 'scan', 'Scan to pay'], ['/bills', 'bolt', 'Pay bills'], ['/family', 'family', 'Pay for me'], ['/money', 'gift', 'Points and gifts'], ['/collect', 'collect', 'Collect money'], ['/statement', 'doc', 'Statement']];
export default function WalletHome() {
  const [sp, setSp] = useSearchParams(), d = useAsync(() => api('/w/home'), []), [n, setN] = useState(0), [sheet, setSheet] = useState(''), [hide, setHide] = useState(() => { try { return localStorage.getItem('tt_hide_bal') === '1'; } catch { return false; } }), c = d.data?.client, on = c?.waas_status === 'active', kyc = c?.wallet_kyc_status || 'none', tab = sp.get('tab') === 'settings' ? 'settings' : 'money', first = useRef(true);
  const again = () => { d.reload(); setN((x) => x + 1); }, add = sp.get('add');
  useEffect(() => { if (on && first.current && add) { first.current = false; setSheet('add'); } }, [on, add]);
  const flip = () => { setHide(!hide); try { localStorage.setItem('tt_hide_bal', hide ? '0' : '1'); } catch { /* private mode */ } };
  return (
    <Page title="Jamii Wallet" back="/">
      {d.error && <Alert>{d.error}</Alert>}
      {c && !on && <OpenWallet onDone={again} />}
      {on && <section className="wl-top">
        <div className="wl-row"><span>Jamii Wallet{kyc === 'verified' && <VerifiedTick size={16} />}</span><button type="button" onClick={flip} aria-label={hide ? 'Show the balance' : 'Hide the balance'}><Icon name="eye" size={20} /></button></div>
        <strong>{hide ? '•••••' : d.data.balance != null ? kes(d.data.balance) : 'No answer'}</strong>
        <small>{d.data.balance == null ? <>No answer. <button type="button" onClick={again}>Try again</button></> : <>No. {c.waas_account}{d.data.mode !== 'live' && `, ${d.data.mode === 'test' ? 'test money' : 'sandbox money'}`}</>}</small>
        <nav aria-label="Wallet">{[['add', 'plus', 'Add'], ['send', 'send', 'JiTap'], ['out', 'cash', 'Take out']].map(([k, ic, t]) => <button key={k} type="button" onClick={() => setSheet(k)}><span><Icon name={ic} size={23} /></span>{t}</button>)}<Link to="/qr"><span><Icon name="qr" size={23} /></span>My QR</Link></nav></section>}
      {on && <nav className="wl-more" aria-label="More">{MORE.map(([to, ic, t]) => <Link key={to} to={to}><Icon name={ic} size={21} />{t}</Link>)}</nav>}
      {on && ['none', 'rejected'].includes(kyc) && <details className="card" open={kyc === 'rejected'}><summary><b>{kyc === 'rejected' ? 'Send clearer ID photos' : 'Verify your name with your ID'}</b></summary><div style={{ marginTop: 12 }}><SendId onDone={d.reload} /></div></details>}
      {on && kyc === 'submitted' && <Alert kind="info">Jamii is checking your ID photos. We will tell you.</Alert>}
      {c && <div className="so-t wl-tabs" role="tablist">{[['money', 'Activity'], ['settings', 'How I pay']].map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setSp(k === 'money' ? {} : { tab: k }, { replace: true })}>{t}</button>)}</div>}
      {c && tab === 'money' && <section><MoneyList path="/w/activity" refresh={n} empty="Money you add, pay or receive shows here, each with a receipt." /><Link to="/activity" className="sl-more">Tickets and shop receipts<Icon name="chevron" size={18} /></Link></section>}
      {c && tab === 'settings' && <div className="wl-sets">{on && <NoPin key={`${c.nopin_limit}${c.nopin_consent_at}${c.nopin_daily}`} c={c} reload={d.reload} />}<PromptNumber c={c} reload={d.reload} /><WhenScanned c={c} on={on} reload={d.reload} />{!c.has_pin && <Alert kind="info">Make your Jamii PIN in <Link to="/settings" className="link">Settings</Link>. You need it to send money.</Alert>}</div>}
      {sheet === 'add' && <AddSheet c={c} start={add > 0 ? add : ''} onClose={() => setSheet('')} onChange={again} />}
      {(sheet === 'send' || sheet === 'out') && <SendSheet key={sheet} c={c} out={sheet === 'out'} has={d.data.balance} onClose={() => setSheet('')} onChange={again} />}
    </Page>
  );
}