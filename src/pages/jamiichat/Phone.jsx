/**
 * Calls by number.
 *   /chat/dial        dial pad: somebody on Jamii is called free in Ji Chat, any other phone is paid by the minute from the wallet
 *   /chat/phone/:id   a call to a normal phone: time, cost, end
 *   /admin/calls      the owner: prices, phone companies, the practice line
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, kes } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Sheet } from '../../components/Engage.jsx';
import { PinPad } from '../../components/Money.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { startCall } from './Numbers.jsx';
import { Avatar, dur, nice, ring, when } from './lib.jsx';
import './phone.css';

const KEYS = [['1', ''], ['2', 'ABC'], ['3', 'DEF'], ['4', 'GHI'], ['5', 'JKL'], ['6', 'MNO'], ['7', 'PQRS'], ['8', 'TUV'], ['9', 'WXYZ'], ['+', ''], ['0', ''], ['⌫', '']];
const post = (path, body, method = 'POST') => api(path, { method, body });

export default function Dial() {
  const nav = useNavigate(), [sp, setSp] = useSearchParams(), me = useAsync(() => api('/phone/me'), []), [n, setN] = useState(sp.get('n') || ''), [at, setAt] = useState(null), [err, setErr] = useState(null), [busy, setBusy] = useState(false), [set, setSet] = useState(!!sp.get('settings')), d = me.data;
  const digits = n.replace(/\D/g, '');
  useEffect(() => {
    setErr(null); setAt(null); if (digits.length < 3) return undefined;
    let stop = false; const t = setTimeout(() => api(`/phone/look?number=${encodeURIComponent(n)}`).then((x) => { if (!stop) setAt(x); }).catch(() => { }), 350);
    return () => { stop = true; clearTimeout(t); };
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps
  const press = (k) => setN((x) => (k === '⌫' ? x.slice(0, -1) : (x + k).slice(0, 22)));
  const call = async () => {
    setBusy(true); setErr(null);
    try {
      const to = at || await api(`/phone/look?number=${encodeURIComponent(n)}`); setAt(to);
      if (to.where === 'jamii') { const c = await post('/chat/direct', { phone: n }); await startCall(c.id, 'voice', nav); }
      else if (to.where === 'phone') nav(`/chat/phone/${(await post('/phone/calls', { number: n })).id}`);
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  const close = () => { setSet(false); if (sp.get('settings')) setSp({}, { replace: true }); me.reload(); };
  const sim = digits.length >= 3 && at?.where === 'none' && at.code !== 'ME' && at.code !== 'BAD_NUMBER';
  return <Page title="Call a number" subtitle="Free to anybody on Jamii" back="/chat/calls" action={<button type="button" className="icon-btn" onClick={() => setSet(true)} aria-label="Call settings"><Icon name="settings" size={20} /></button>}>
    <div className="ph">
      <section className="card ph-pad">
        <input className="ph-n" inputMode="tel" autoComplete="off" value={n} onChange={(e) => setN(e.target.value.replace(/[^\d+\s()-]/g, '').slice(0, 22))} onKeyDown={(e) => { if (e.key === 'Enter' && at && at.where !== 'none') call(); }} placeholder="0712 345 678" aria-label="Phone number" />
        <div className="ph-at" aria-live="polite">{!at ? <span className="muted">{digits.length < 3 ? 'For another country start with +' : 'Looking…'}</span>
          : at.where === 'jamii' ? <><Avatar p={at.user} size={30} /><b>{nice(at.user.name)}</b><em className="ph-free">Free on Ji Chat</em></>
            : at.where === 'phone' ? <><b>{at.place}</b><em>{kes(at.price)} a minute</em>{at.practice && <em className="ph-test">Practice</em>}</> : <span>{at.message}</span>}</div>
        <div className="ph-keys">{KEYS.map(([k, s]) => <button key={k} type="button" onClick={() => press(k)} aria-label={k === '⌫' ? 'Delete' : k}><b>{k}</b>{s && <small>{s}</small>}</button>)}</div>
        <Alert>{err?.message}</Alert>
        {['NO_LIMIT', 'DAY_LIMIT', 'LOW_BALANCE'].includes(err?.code) && <Link to="/chat/number" className="btn btn-primary">Load credit or buy minutes</Link>}{err?.code === 'NO_LIMIT' && <button type="button" className="link" onClick={() => setSet(true)}>Use my wallet instead</button>}
        {err?.code === 'NOT_VERIFIED' && <Link to="/wallet" className="btn btn-ghost">Verify my name</Link>}{err?.code === 'LOW_BALANCE' && <Link to="/wallet" className="btn btn-ghost">Add money</Link>}
        <button type="button" className="ph-call" disabled={busy || !at || at.where === 'none'} onClick={call} aria-label="Call">{busy ? <span className="spinner" /> : <Icon name="call" size={28} />}</button>
        {sim && <a className="link" href={`tel:${n.replace(/[^\d+]/g, '')}`}>Call with my SIM card</a>}
      </section>
      <section className="ph-side">
        {d && <div className="card stack ph-mine"><b>Your numbers</b>{d.numbers.map((x) => <span key={x.number}><Icon name="check" size={16} /> {x.show}</span>)}<Link to="/chat/number" className="btn btn-primary">My free number, credit and minutes</Link><small className="muted">Anybody in Ji Chat who dials these calls you free, over the internet.</small><button type="button" className="link" onClick={() => setSet(true)}>Link another number</button><Link className="link" to="/chat/numbers">Names, voicemail and switchboard</Link></div>}
        {d?.recent.length > 0 && <><h4 className="tc-h">Calls to phones</h4><div className="tc-inbox">{d.recent.map((c) => <button key={c.id} type="button" className="tc-item ph-rec" onClick={() => { setN(c.show); scrollTo({ top: 0, behavior: 'smooth' }); }}><span className="tc-round"><Icon name="call" size={18} /></span><span className="grow"><b>{c.show}</b><small className="muted">{c.place} · {when(c.started_at)} · {c.seconds ? dur(c.seconds) : 'No answer'}{c.practice ? ' · practice' : ''}</small></span><span>{c.cost ? kes(c.cost) : ''}</span></button>)}</div></>}
        {me.error && <Alert>{me.error}</Alert>}
      </section>
    </div>
    {set && d && <Settings d={d} onClose={close} reload={me.reload} />}
  </Page>;
}

function Settings({ d, onClose, reload }) {
  const [num, setNum] = useState(''), [sent, setSent] = useState(null), [code, setCode] = useState(''), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), [day, setDay] = useState(d.daily || 50), [pin, setPin] = useState(false), [pinErr, setPinErr] = useState('');
  const run = async (fn) => { setBusy(true); setErr(''); setOk(''); try { await fn(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const start = () => run(async () => { const r = await post('/phone/link/start', { number: num }); setSent(r); setCode(r.devCode || ''); });
  const confirm = () => run(async () => { const r = await post('/phone/link/confirm', { number: num, code }); setOk(`${r.show} now rings here`); setSent(null); setNum(''); setCode(''); reload(); });
  const limit = async (daily, p) => { setBusy(true); setPinErr(''); setErr(''); try { await post('/phone/limit', { daily, pin: p }); setPin(false); setOk(daily ? `Calls may take up to ${kes(daily)} a day` : 'Paid calls are off'); reload(); } catch (e) { if (/PIN/.test(e.code || '') && e.code !== 'NO_PIN') { setPin(true); setPinErr(e.message); } else { setPin(false); setErr(e.message); } } finally { setBusy(false); } };
  if (pin) return <Sheet title="Paid calls" onClose={() => setPin(false)}><PinPad sub={`Let calls take up to ${kes(day)} a day from your wallet`} err={pinErr} busy={busy} onPin={(p) => limit(Number(day), p)} onCancel={() => setPin(false)} /></Sheet>;
  return <Sheet title="Call settings" onClose={onClose}><div className="stack ph-set">
    <Alert>{err}</Alert><Alert kind="ok">{ok}</Alert>
    <b>Your numbers</b>
    {d.numbers.map((x) => <div key={x.number} className="row"><span className="grow">{x.show}{!x.id && <small className="muted"> · always yours</small>}</span>{x.id && <button type="button" className="link" onClick={() => run(async () => { await api(`/phone/links/${x.id}`, { method: 'DELETE' }); reload(); })}>Remove</button>}</div>)}
    {!sent ? <><Field label="Link a Safaricom, Airtel or Telkom number" hint="We send a code to its WhatsApp. Calls from normal phones still ring your SIM card."><input inputMode="tel" value={num} onChange={(e) => setNum(e.target.value)} placeholder="0733 123 456" /></Field><Btn loading={busy} disabled={num.replace(/\D/g, '').length < 9} onClick={start}>Send the code</Btn></>
      : <><Field label={`Code sent to ${num} on WhatsApp`} hint={sent.devCode ? 'Test mode: the code is filled in for you.' : undefined}><input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /></Field><Btn loading={busy} disabled={code.length !== 6} onClick={confirm}>Link this number</Btn><button type="button" className="link" onClick={() => setSent(null)}>Change the number</button></>}
    <hr />
    <b>Paid calls to normal phones</b>
    <Field label="The most calls may take from my wallet in a day (KES)" hint={`Today: ${kes(d.spent_today)}. In your wallet: ${kes(d.balance)}.`}><input inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value.replace(/\D/g, '').slice(0, 4))} /></Field>
    <Btn loading={busy} disabled={!Number(day) || Number(day) > 5000} onClick={() => setPin(true)}>{d.daily ? 'Change my limit' : 'Allow paid calls'}</Btn>
    {d.daily > 0 && <button type="button" className="link" onClick={() => limit(0)}>Turn paid calls off</button>}
  </div></Sheet>;
}

/** The practice line has no other side yet, so there is nothing to hear. A real company's sound is joined here. */
export function PhoneCall() {
  const { id } = useParams(), nav = useNavigate(), [c, setC] = useState(null), [err, setErr] = useState(''), [now, setNow] = useState(Date.now()), open = !c || ['ringing', 'live'].includes(c.status);
  const beat = useCallback(() => post(`/phone/calls/${id}/beat`).then((x) => { setC(x); setErr(''); }).catch((e) => { if (e.code === 'NOT_FOUND') setErr(e.message); }), [id]);
  useEffect(() => { if (!open) return undefined; beat(); const t = setInterval(beat, 2000), s = setInterval(() => setNow(Date.now()), 500); return () => { clearInterval(t); clearInterval(s); }; }, [open, beat]);
  useEffect(() => { if (c?.status !== 'ringing') return undefined; ring(true); return () => ring(false); }, [c?.status]);
  const hang = async () => { try { setC(await post(`/phone/calls/${id}/end`)); } catch (e) { setErr(e.message); } };
  if (err || !c) return <div className="tc-call voice"><div className="tc-call-msg">{err ? <><b>{err}</b><Link to="/chat/dial" className="btn btn-primary">Back</Link></> : <span>Calling…</span>}</div></div>;
  const s = c.status === 'live' ? Math.min(c.max_seconds, Math.max(0, (now - c.answered_at) / 1000)) : c.seconds, cost = c.status === 'live' ? Math.ceil(Math.max(0, s - c.free_seconds) * c.price * 100 / 60) / 100 : c.cost;
  return <div className="tc-call voice">
    <header className="tc-call-top"><span className="grow" /></header>
    <div className="tc-call-face"><span className="ph-big"><Icon name="call" size={46} /></span><b>{c.show}</b><span>{c.place} · {kes(c.price)} a minute</span>
      <strong className="ph-time">{c.status === 'ringing' ? 'Ringing…' : c.status === 'missed' ? 'No answer' : dur(s)}</strong>{(s > 0 || c.status === 'ended') && <span>{cost ? `${kes(cost)}${c.status === 'ended' ? (c.credit ? ' from your call credit' : ' paid from your wallet') : ''}` : 'From your minutes'}</span>}
      {c.practice && <em className="ph-test">Practice: no real phone rings, and the money is test money</em>}</div>
    <footer className="tc-call-bar">{open ? <button type="button" className="end" onClick={hang} aria-label="End call"><Icon name="phoneOff" /></button> : <><button type="button" className="ph-txt" onClick={() => nav(`/chat/dial?n=${encodeURIComponent(c.show)}`, { replace: true })}>Call again</button><button type="button" className="ph-txt" onClick={() => nav('/chat/calls', { replace: true })}>Done</button></>}</footer>
  </div>;
}

const NETS = [['safaricom', 'Safaricom'], ['airtel', 'Airtel'], ['telkom', 'Telkom'], ['landline', 'Landlines'], ['abroad', 'Other countries']];
export function CallsAdmin() {
  const a = useAsync(() => api('/phone/admin'), []), s = useAsync(() => api('/phone/admin/shop'), []), x = a.data, shop = s.data, [series, setSeries] = useState(null), [pack, setPack] = useState(null), [rate, setRate] = useState(null), [trunk, setTrunk] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); setRate(null); setTrunk(null); setSeries(null); setPack(null); a.reload(); s.reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  if (!x) return <Page title="Calls to phones" subtitle="Owner" back="/owner">{a.error ? <Alert>{a.error}</Alert> : <div className="tc-skel-list"><div /></div>}</Page>;
  return <Page title="Calls to phones" subtitle="Prices and phone companies" back="/owner"><div className="stack ph-adm">
    {!rate && !trunk && !series && !pack && <Alert>{err}</Alert>}
    <section className="card stack"><h3>Working now</h3><p>Calls between people on Jamii are free, and a phone number is enough to call.</p><p>{x.practice ? 'The practice line is on: paid calls are only pretended, with test money.' : 'Calls to normal phones are closed until a phone company is connected.'}</p>
      <Btn variant="ghost" loading={busy} disabled={!x.test_money && !x.practice} onClick={() => run(() => post('/phone/admin/practice', { on: !x.practice }))}>{x.practice ? 'Turn the practice line off' : 'Turn the practice line on'}</Btn>{!x.test_money && <small className="muted">The practice line needs test money. Real money is connected.</small>}
      {!x.jamii_business && <Alert kind="info">Save JAMII_MERCHANT_ID in Convex, so the price of a call goes to Jamii&apos;s own wallet. Until then test calls keep it aside.</Alert>}</section>
    <section className="card"><h3>Last 30 days</h3><div className="ph-nums">{[['Calls', x.month.calls], ['Minutes', x.month.minutes], ['People paid', kes(x.month.income)], ['Companies cost', kes(x.month.cost)]].map(([l, v]) => <span key={l}><b>{v}</b><small className="muted">{l}</small></span>)}</div>{x.month.practice > 0 && <small className="muted">{x.month.practice} of these were practice calls.</small>}</section>
    {shop && <section className="card stack"><h3>Free numbers</h3><div className="ph-nums">{[['Numbers taken', shop.taken], ['Waiting for normal phones', shop.want]].map(([l, v]) => <span key={l}><b>{v}</b><small className="muted">{l}</small></span>)}</div><button type="button" className="row ph-line" onClick={() => setSeries({ series: shop.series, network: shop.network })}><span className="grow"><b>{shop.series} ••• •••</b><small className="muted">Same network: {NETS.find(([k]) => k === shop.network)?.[1]}</small></span><span>Change</span><Icon name="chevron" size={16} /></button><small className="muted">Until the phone company gives you this range in writing, these numbers ring inside Ji Chat only. If the range changes, everybody keeps their last 6 digits.</small></section>}
    {shop && <section className="card stack"><h3>Minutes for sale</h3>{shop.packs.map((p) => <button key={p.id} type="button" className="row ph-line" onClick={() => setPack(p)}><span className="grow"><b>{p.name}</b><small className="muted">{p.same} min same network, or {p.other} min others · {p.days === 1 ? '1 day' : `${p.days} days`}</small></span><span className={p.on ? '' : 'muted'}>{p.on ? kes(p.price) : 'Off'}</span><Icon name="chevron" size={16} /></button>)}<Btn variant="ghost" onClick={() => setPack({ name: '', price: '', same: '', other: '', days: '1', on: true })}>Add a package</Btn><small className="muted">People can buy only while a phone company (or the practice line) is on.</small></section>}
    <section className="card stack"><h3>What people pay</h3>{x.rates.map((r) => <button key={r.prefix} type="button" className="row ph-line" onClick={() => setRate({ ...r, old: true })}><span className="grow"><b>{r.name}</b><small className="muted">+{r.prefix}</small></span><span className={r.on ? '' : 'muted'}>{r.on ? `${kes(r.price)} a minute` : 'Closed'}</span><Icon name="chevron" size={16} /></button>)}<Btn variant="ghost" onClick={() => setRate({ prefix: '', name: '', price: '', on: true })}>Add a country</Btn><small className="muted">The longest number wins: +447 can have another price than +44.</small></section>
    <section className="card stack"><h3>Phone companies</h3>{x.trunks.length === 0 && <p className="muted">None yet. Add one when you have its price, to see what you keep from each minute.</p>}{x.trunks.map((t) => <button key={t.id} type="button" className="row ph-line" onClick={() => setTrunk(t)}><span className="grow"><b>{t.name}</b><small className="muted">{t.serves.map((s) => NETS.find(([k]) => k === s)?.[1]).join(', ')} · waiting for its connection</small></span><span>{kes(t.cost)} a minute</span><Icon name="chevron" size={16} /></button>)}<Btn variant="ghost" onClick={() => setTrunk({ name: '', serves: [], cost: '' })}>Add a phone company</Btn><small className="muted">With more than one, each call takes the cheapest that serves the network.</small></section>
    {series && <Sheet title="Free numbers" onClose={() => setSeries(null)}><div className="stack ph-set"><Alert>{err}</Alert><Field label="They start with"><input inputMode="numeric" value={series.series} onChange={(e) => setSeries({ ...series, series: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="0910" /></Field><Field label="Same network" hint="Calls to this network use fewer minutes."><select value={series.network} onChange={(e) => setSeries({ ...series, network: e.target.value })}>{NETS.slice(0, 3).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field><Btn loading={busy} disabled={series.series.length !== 4} onClick={() => run(() => post('/phone/admin/shop', series))}>Save</Btn></div></Sheet>}
    {pack && <Sheet title={pack.id ? pack.name : 'Add a package'} onClose={() => setPack(null)}><div className="stack ph-set"><Alert>{err}</Alert><Field label="Name"><input value={pack.name} maxLength={24} onChange={(e) => setPack({ ...pack, name: e.target.value })} placeholder="Weekend" /></Field>{[['price', 'Price (KES)'], ['same', 'Minutes to the same network'], ['other', 'Or minutes to other networks'], ['days', 'Days to use it']].map(([k, l]) => <Field key={k} label={l}><input inputMode="numeric" value={pack[k]} onChange={(e) => setPack({ ...pack, [k]: e.target.value.replace(/\D/g, '').slice(0, 5) })} /></Field>)}<label className="row"><input type="checkbox" checked={pack.on} onChange={(e) => setPack({ ...pack, on: e.target.checked })} /> People can buy it</label><Btn loading={busy} disabled={!pack.name || !Number(pack.price) || !Number(pack.same) || !Number(pack.days)} onClick={() => run(() => post('/phone/admin/packs', { id: pack.id, name: pack.name, price: Number(pack.price), same: Number(pack.same), other: Number(pack.other) || 0, days: Number(pack.days), on: pack.on }))}>Save</Btn></div></Sheet>}
    {rate && <Sheet title={rate.old ? rate.name : 'Add a country'} onClose={() => setRate(null)}><div className="stack ph-set"><Alert>{err}</Alert><Field label="Name"><input value={rate.name} onChange={(e) => setRate({ ...rate, name: e.target.value })} placeholder="Uganda" /></Field><Field label="Number starts with +"><input inputMode="numeric" disabled={rate.old} value={rate.prefix} onChange={(e) => setRate({ ...rate, prefix: e.target.value.replace(/\D/g, '').slice(0, 8) })} placeholder="256" /></Field><Field label="People pay for a minute (KES)"><input inputMode="decimal" value={rate.price} onChange={(e) => setRate({ ...rate, price: e.target.value.replace(/[^\d.]/g, '') })} /></Field><label className="row"><input type="checkbox" checked={rate.on} onChange={(e) => setRate({ ...rate, on: e.target.checked })} /> People may call it</label><Btn loading={busy} disabled={!rate.name || !rate.prefix || !Number(rate.price)} onClick={() => run(() => post('/phone/admin/rates', { name: rate.name, prefix: rate.prefix, price: Number(rate.price), on: rate.on }))}>Save</Btn>{rate.id && rate.prefix !== '254' && <button type="button" className="link" onClick={() => run(() => api(`/phone/admin/rates/${rate.id}`, { method: 'DELETE' }))}>Remove</button>}</div></Sheet>}
    {trunk && <Sheet title={trunk.id ? trunk.name : 'Add a phone company'} onClose={() => setTrunk(null)}><div className="stack ph-set"><Alert>{err}</Alert><Field label="Name"><input value={trunk.name} onChange={(e) => setTrunk({ ...trunk, name: e.target.value })} placeholder="Airtel" /></Field><b>It can call</b><div className="ph-nets">{NETS.map(([k, l]) => <label key={k}><input type="checkbox" checked={trunk.serves.includes(k)} onChange={(e) => setTrunk({ ...trunk, serves: e.target.checked ? [...trunk.serves, k] : trunk.serves.filter((s) => s !== k) })} /> {l}</label>)}</div><Field label="It takes for a minute (KES)"><input inputMode="decimal" value={trunk.cost} onChange={(e) => setTrunk({ ...trunk, cost: e.target.value.replace(/[^\d.]/g, '') })} /></Field><Btn loading={busy} disabled={!trunk.name || !trunk.serves.length || !Number(trunk.cost)} onClick={() => run(() => post('/phone/admin/trunks', { id: trunk.id, name: trunk.name, serves: trunk.serves, cost: Number(trunk.cost) }))}>Save</Btn><small className="muted">Never write its password or keys here. They are saved in Convex when it is connected.</small>{trunk.id && <button type="button" className="link" onClick={() => run(() => api(`/phone/admin/trunks/${trunk.id}`, { method: 'DELETE' }))}>Remove</button>}</div></Sheet>}
  </div></Page>;
}
