/** v6 screens: support, legal, account security, customer extras, business extras, ERP depth, other businesses,
 *  counties, schools/hospitals/churches, transport/events, admin tools and public pages. */
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { copyText, api, kes, fmtDate, downloadFile, tokenStore } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { setLang, getLang } from '../../i18n.jsx';
import PayStatus from '../../components/PayStatus.jsx';
import QrScanner from '../../components/QrScanner.jsx';
import { Alert, Btn, Field, Page, QrImage, Stat, useAsync } from '../../components/ui.jsx';
import { Crud, Section, useForm, Msg, Bars } from '../../components/kit.jsx';
import { Shell, savedPhone, savePhone } from '../pay/PublicPages.jsx';
import Icon from '../../components/Icon.jsx';

const post = (path, body) => api(path, { method: 'POST', body: body || {} });

// =================== #1 accept new terms (shown over the app when needed) ===================
export function LegalGate() {
  const { user } = useAuth();
  const [need, setNeed] = useState([]);
  const [open, setOpen] = useState(null);
  useEffect(() => { if (user) api('/v6/legal-status').then((r) => setNeed(r.need || [])).catch(() => { }); }, [user]);
  if (!need.length || /^\/(legal|price|qd|revenue|table|bill|serve\/station)\b/.test(location.pathname)) return null;
  return (
    <div className="legal-gate" role="dialog" aria-modal="true" aria-label="Updated terms">
      <div className="card stack">
        <b>Please read and accept</b>
        {need.map((d) => <button key={d.kind} className="link" onClick={async () => setOpen(open?.kind === d.kind ? null : await api(`/v6/legal/${d.kind}`))}>{d.title} (v{d.version})</button>)}
        {open && <div className="legal-body">{open.body}</div>}
        <Btn onClick={async () => { await post('/v6/legal/accept', { items: need.map((d) => ({ kind: d.kind, version: d.version })) }); setNeed([]); }}>I accept</Btn>
      </div>
    </div>
  );
}
export function LegalPage() {
  const { kind } = useParams();
  const d = useAsync(() => api(`/v6/legal/${kind}`), [kind]);
  return <Shell title={d.data?.title || 'Terms'}>{d.error && <Alert>{d.error}</Alert>}{d.data && <><span className="muted small">Version {d.data.version} · {fmtDate(d.data.published_at)}</span><div className="legal-body">{d.data.body}</div></>}</Shell>;
}

// =================== #3 #4 support ===================
export function Support() {
  const { activeMerchant } = useAuth();
  const d = useAsync(() => api('/v6/support'), []);
  const [open, setOpen] = useState(null);
  const n = useForm({ subject: '', message: '', asBusiness: false });
  return (
    <Page title="Help & support" back="/settings">
      <p className="small">Hours: {d.data?.hours}. Payment problems are answered first.</p>
      {open ? <Thread id={open} onBack={() => { setOpen(null); d.reload(); }} /> : <>
        <div className="list">{(d.data?.items || []).map((t) => <button key={t.id} className="list-row" onClick={() => setOpen(t.id)}><div>{t.subject}<div className="small muted">{t.ticket_no} · {t.last?.slice(0, 60)}</div></div><span className={`pill ${t.status === 'answered' ? 'pill-ok' : ''}`}>{t.status}</span></button>)}</div>
        <div className="card stack"><b>New question</b>
          <input aria-label="Subject" placeholder="What's it about?" {...n.bind('subject')} />
          <textarea rows={4} aria-label="Message" placeholder="Tell us what happened (amount, time, shop)" {...n.bind('message')} />
          {activeMerchant && <label className="check"><input type="checkbox" {...n.bind('asBusiness', 'checkbox')} /> About my business ({activeMerchant.businessName || activeMerchant.business_name})</label>}
          <Btn loading={n.busy} onClick={() => n.run(async () => { await post('/v6/support', { subject: n.f.subject, message: n.f.message, merchantId: n.f.asBusiness ? activeMerchant?.id : undefined }); d.reload(); return 'Sent — we reply here'; })}>Send</Btn>
          <Msg msg={n.msg} /></div>
      </>}
    </Page>
  );
}
function Thread({ id, onBack }) {
  const d = useAsync(() => api(`/v6/support/${id}`), [id]);
  const [m, setM] = useState('');
  return (
    <div className="stack">
      <button className="link" onClick={onBack}>← All questions</button>
      <b>{d.data?.ticket.subject}</b>
      <div className="chat">{(d.data?.messages || []).map((x) => <div key={x.id} className={`bubble ${x.from_staff ? 'staff' : 'me'}`}>{x.body}<span className="small muted">{x.from_staff ? 'Jamii' : x.name} · {fmtDate(x.created_at)}</span></div>)}</div>
      <textarea rows={3} aria-label="Reply" value={m} onChange={(e) => setM(e.target.value)} />
      <div className="row gap"><Btn onClick={async () => { await post(`/v6/support/${id}`, { message: m }); setM(''); d.reload(); }}>Send</Btn><Btn variant="ghost" onClick={async () => { await post(`/v6/support/${id}`, { close: true }); onBack(); }}>Solved — close</Btn></div>
    </div>
  );
}

// =================== #6 #96 account security ===================
export function AccountSecurity() {
  const ph = useForm({ newPhone: '', oldCode: '', newCode: '', step: 1 });
  const tf = useForm({ code: '' });
  const [setup, setSetup] = useState(null);
  return (
    <Page title="Account security" back="/safety">
      <Section title="Change my phone number" open>
        <Field label="New number"><input inputMode="tel" {...ph.bind('newPhone')} /></Field>
        {ph.f.step === 2 && <div className="row gap"><Field label="Code sent to OLD number"><input inputMode="numeric" {...ph.bind('oldCode')} /></Field><Field label="Code sent to NEW number"><input inputMode="numeric" {...ph.bind('newCode')} /></Field></div>}
        <Btn loading={ph.busy} onClick={() => ph.run(async () => {
          if (ph.f.step === 1) { const r = await post('/v6/phone/start', { newPhone: ph.f.newPhone }); ph.setF({ ...ph.f, step: 2 }); return `Codes sent${r.devCode ? ` (test new: ${r.devCode})` : ''}`; }
          const r = await post('/v6/phone/confirm', ph.f); return r.note;
        })}>{ph.f.step === 1 ? 'Send codes' : 'Move my account'}</Btn>
        <span className="muted small">Both numbers must confirm. Payments pause for 24 hours afterwards, for your safety.</span>
        <Msg msg={ph.msg} />
      </Section>
      <Section title="Two-step login (business staff)" open>
        <p className="small">Use Google Authenticator or Authy: after your WhatsApp code or Google sign-in, you also type a 6-digit code from the app.</p>
        {!setup ? <Btn variant="ghost" onClick={async () => setSetup(await post('/v6/2fa/setup'))}>Set up</Btn> : <>
          <QrImage value={setup.otpauth} size={170} /><span className="small mono">{setup.secret}</span>
          <div className="row gap"><input aria-label="Code" inputMode="numeric" placeholder="6-digit code" {...tf.bind('code')} /><Btn onClick={() => tf.run(async () => { await post('/v6/2fa/enable', { code: tf.f.code }); return 'Two-step login is on'; })}>Turn on</Btn></div></>}
        <details><summary className="small">Turn off</summary><div className="row gap"><input aria-label="Code" inputMode="numeric" placeholder="Current code" {...tf.bind('code')} /><Btn variant="ghost" onClick={() => tf.run(async () => { await post('/v6/2fa/disable', { code: tf.f.code }); return 'Off'; })}>Turn off</Btn></div></details>
        <Msg msg={tf.msg} />
      </Section>
      <Link className="link small" to="/support">Something wrong? Contact support</Link>
    </Page>
  );
}
/** Second login step when two-step login is on */
export function TotpStep({ onDone }) {
  const [c, setC] = useState('');
  const [err, setErr] = useState('');
  const { login } = useAuth();
  return (
    <div className="stack center">
      <b>Enter the 6-digit code from your authenticator app</b>
      <input className="big-input" inputMode="numeric" autoFocus value={c} onChange={(e) => setC(e.target.value)} aria-label="Code" />
      <Btn onClick={async () => { try { const r = await post('/v6/2fa/login', { code: c }); await login(r.token); onDone?.(); } catch (e) { setErr(e.message); } }}>Continue</Btn>
      {err && <Alert>{err}</Alert>}
    </div>
  );
}

// =================== customers 11–25 ===================
export function More() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const sp = useAsync(() => api(`/v6/me/spending?month=${month}`), [month]);
  const offers = useAsync(() => api('/v6/me/offers'), []);
  const favs = useAsync(() => api('/v6/me/favourites'), []);
  const war = useAsync(() => api('/v6/me/warranties'), []);
  const shared = useAsync(() => api('/v6/me/shared-bills'), []);
  const [loc, setLoc] = useState(getLang());
  return (
    <Page title="More" back="/">
      <Link to="/wallet" className="more-row"><span className="more-ico"><Icon name="wallet" /></span><span><b>Jamii Wallet</b><span className="small muted">Pay, send and receive money from your own wallet</span></span><Icon name="chevron" size={18} /></Link>
      <Link to="/events" className="more-row"><span className="more-ico"><Icon name="calendar" /></span><span><b>Events</b><span className="small muted">Feed, create events, join, sponsor</span></span><Icon name="chevron" size={18} /></Link>
      <Link to="/messages" className="more-row"><span className="more-ico"><Icon name="chat" /></span><span><b>Messages</b><span className="small muted">Chats with organisers and sponsors</span></span><Icon name="chevron" size={18} /></Link>
      <Link to="/market" className="more-row"><span className="more-ico"><Icon name="bag" /></span><span><b>Jamii Market</b><span className="small muted">Verified shops, houses for rent, fundis, auctions</span></span><Icon name="chevron" size={18} /></Link>
      <Link to="/market/my" className="more-row"><span className="more-ico"><Icon name="tag" /></span><span><b>My shop & inventory</b><span className="small muted">Sell products, services or houses</span></span><Icon name="chevron" size={18} /></Link>
      <Link to="/apps" className="more-row"><span className="more-ico"><Icon name="apps" /></span><span><b>Jamii apps</b><span className="small muted">Onea, GetGo, Jamii Market and more on your home screen, one PIN</span></span><Icon name="chevron" size={18} /></Link>
      <Link to="/profiles" className="more-row"><span className="more-ico"><Icon name="users" /></span><span><b>Jamii Profiles & jobs</b><span className="small muted">Your CV, connections, job alerts</span></span><Icon name="chevron" size={18} /></Link>
      <Link to="/my-events" className="more-row"><span className="more-ico"><Icon name="ticket" /></span><span><b>My events & tickets</b><span className="small muted">Upcoming, countdown, QR for the gate</span></span><Icon name="chevron" size={18} /></Link>
      <Link to="/accounts" className="more-row"><span className="more-ico"><Icon name="store" /></span><span><b>Open a business</b><span className="small muted">Get paid by QR into your business's own wallet</span></span><Icon name="chevron" size={18} /></Link>
      <Link to="/tools" className="more-row"><span className="more-ico"><Icon name="apps" /></span><span><b>Tools</b><span className="small muted">Cloud, shared spaces, automation, trip plans, my activity and more</span></span><Icon name="chevron" size={18} /></Link>
      <div className="big-tiles">
        <Link to="/map" className="big-tile tone-teal"><span className="big-ico"><Icon name="store" /></span><b>Shops near me</b><span>Who takes Jamii</span></Link>
        <Link to="/compare" className="big-tile tone-violet"><span className="big-ico"><Icon name="activity" /></span><b>Compare prices</b><span>Across supermarkets</span></Link>
      </div>
      {(offers.data?.items || []).length > 0 && <Section title="Offers for you" open>{offers.data.items.map((o) => <div key={o.id} className="list-row"><div><b>{o.title}</b><div className="small muted">{o.business_name}{o.ends_on ? ` · until ${String(o.ends_on).slice(0, 10)}` : ''}</div>{o.body && <div className="small">{o.body}</div>}</div>{o.till_code && <Link className="link small" to={`/p/m/${o.till_code}`}>Pay</Link>}</div>)}</Section>}
      <Section title="Where my money went">
        <input aria-label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        <Bars rows={sp.data?.items || []} label={(r) => r.category} value={(r) => r.total} />
        <button className="link small" onClick={() => downloadFile('/v6/me/export.csv', 'jamii-payments.csv')}>Download all payments (Excel/CSV)</button>
      </Section>
      <Section title="Favourite shops">{(favs.data?.items || []).map((m) => <div key={m.id} className="list-row"><span>{m.business_name} {m.verified && '✓'}</span><Link className="link small" to={`/p/m/${m.till_code}`}>Pay</Link></div>)}
        {!favs.data?.items.length && <p className="muted small">Tap ☆ on a receipt to add a shop.</p>}</Section>
      <Section title="Warranties">{(war.data?.items || []).map((w) => <div key={w.payment_id} className="list-row"><span>{w.note || w.business_name}</span><span className={new Date(w.warranty_until) < new Date() ? 'text-bad small' : 'small'}>until {String(w.warranty_until).slice(0, 10)}</span></div>)}
        {!war.data?.items.length && <p className="muted small">Add a warranty date to any receipt.</p>}</Section>
      {(shared.data?.items || []).length > 0 && <Section title="Bills shared with me">{shared.data.items.map((b) => <div key={b.id} className="list-row"><span>{b.nickname} <span className="small muted">from {b.owner}</span></span><Link className="link small" to={`/bills?pay=${b.id}`}>Pay</Link></div>)}</Section>}
      <Section title="Language">
        <select aria-label="Language" value={loc} onChange={async (e) => { setLoc(e.target.value); setLang(e.target.value); await api('/v6/me/locale', { method: 'PUT', body: { locale: e.target.value } }).catch(() => { }); }}>
          <option value="en">English</option><option value="sw">Kiswahili</option><option value="so">Soomaali</option><option value="ki">Gĩkũyũ</option><option value="luo">Dholuo</option></select>
        <span className="muted small">Kiswahili covers the whole app; Somali, Kikuyu and Luo cover the main screens (translations to be checked by native speakers).</span>
      </Section>
      <Link className="btn btn-ghost" to="/support">Help & support</Link>
    </Page>
  );
}
/** Receipt extras: note, photo, category, warranty, favourite, refund request, rate the cashier */
export function ReceiptExtras({ payment }) {
  const n = useForm({ note: '', category: '', warrantyUntil: '', reason: '' });
  const [stars, setStars] = useState(0);
  return (
    <div className="stack small">
      <div className="row gap"><input aria-label="Note" placeholder="Note" {...n.bind('note')} /><select aria-label="Category" {...n.bind('category')}><option value="">Category</option>{['Food', 'Transport', 'Fuel', 'School', 'Health', 'Bills', 'Shopping', 'Fun'].map((c) => <option key={c}>{c}</option>)}</select></div>
      <div className="row gap"><label className="small">Warranty until <input type="date" {...n.bind('warrantyUntil')} /></label>
        <Btn className="btn-small" onClick={() => n.run(async () => { await api(`/v6/me/receipts/${payment.id}`, { method: 'PUT', body: { note: n.f.note || null, category: n.f.category || null, warrantyUntil: n.f.warrantyUntil || null } }); return 'Saved'; })}>Save</Btn></div>
      <div className="row gap">Rate the cashier {[1, 2, 3, 4, 5].map((s) => <button key={s} className="star" aria-label={`${s} stars`} onClick={async () => { setStars(s); await post('/v6/me/rate-staff', { paymentId: payment.id, rating: s }).catch(() => { }); }}>{s <= stars ? '★' : '☆'}</button>)}</div>
      {payment.merchantId && <button className="link" onClick={() => post(`/v6/me/favourites/${payment.merchantId}`, { on: true })}>☆ Add shop to favourites</button>}
      <details><summary>Ask for a refund</summary><textarea rows={2} aria-label="Reason" {...n.bind('reason')} /><Btn className="btn-small" variant="ghost" onClick={() => n.run(async () => { await post('/v6/me/refund-requests', { paymentId: payment.id, reason: n.f.reason }); return 'Sent to the shop'; })}>Send</Btn></details>
      <Msg msg={n.msg} />
    </div>
  );
}
export function MapPage() {
  const [pos, setPos] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => { navigator.geolocation?.getCurrentPosition((p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => { }); }, []);
  const d = useAsync(() => api(`/v6/map?${new URLSearchParams({ ...(pos ? { lat: pos.lat, lng: pos.lng } : {}), ...(q ? { q } : {}) })}`), [pos?.lat, q]);
  return (
    <Shell title="Shops that take Jamii">
      <input aria-label="Search" placeholder="Search shop or type" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list">{(d.data?.items || []).map((m) => <div key={`${m.till_code}-${m.id ?? m.name ?? ""}`} className="list-row"><div>{m.business_name} {m.verified && <span className="pill pill-ok">✓</span>}<div className="small muted">{m.category} · {m.location}</div></div>
        <span className="row gap small"><a className="link" href={`https://www.openstreetmap.org/?mlat=${m.lat}&mlon=${m.lng}#map=17/${m.lat}/${m.lng}`} target="_blank" rel="noreferrer">Map</a>{m.till_code ? <Link className="link" to={`/p/m/${m.till_code}`}>Pay</Link> : m.slug ? <Link className="link" to={`/b/${m.slug}`}>Open</Link> : null}</span></div>)}</div>
      <Link className="btn btn-ghost" to="/sticker">Get a "Jamii accepted here" sticker</Link>
    </Shell>
  );
}
export function Compare() {
  const [q, setQ] = useState('');
  const d = useAsync(() => (q.length >= 3 ? api(`/v6/compare?q=${encodeURIComponent(q)}`) : Promise.resolve({ items: [] })), [q]);
  return <Shell title="Compare prices"><p className="muted">Type a product. You see its price in shops near you, the lowest first.</p><input type="search" aria-label="Product" placeholder="e.g. sugar 2kg" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="list">{(d.data?.items || []).map((p, k) => <div key={k} className="list-row"><div>{p.name}<div className="small muted">{p.business_name} · {p.location}</div></div><span><b>{kes(p.price)}</b> {p.slug && <Link className="link small" to={`/s/${p.slug}`}>Shop</Link>}</span></div>)}</div></Shell>;
}
/** #89 "Paid with Jamii" share card for WhatsApp */
export async function shareCard({ amount, shop }) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1080;
  const g = c.getContext('2d');
  g.fillStyle = '#0E3B2E'; g.fillRect(0, 0, 1080, 1080);
  g.fillStyle = '#C8F169'; g.font = 'bold 110px sans-serif'; g.fillText('jamii', 80, 200);
  g.fillStyle = '#fff'; g.font = 'bold 90px sans-serif'; g.fillText('Paid in 3 seconds', 80, 520);
  g.font = '56px sans-serif'; g.fillText(`${shop} · ${kes(amount)}`, 80, 620);
  g.fillText('No till number. No typing. Just scan.', 80, 760);
  g.fillStyle = '#C8F169'; g.fillText('Get Jamii free → ' + location.host, 80, 940);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/png'));
  const file = new File([blob], 'paid-with-jamii.png', { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], text: `Paid with Jamii — ${location.origin}/welcome` });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
}

// =================== business extras (#7–9, 21, 22, 24, 88, 91, 95) ===================
export function BizMore() {
  const ob = useAsync(() => api('/v6/biz/onboarding'), []);
  const loc = useForm({});
  const tm = useForm({});
  return (
    <Page title="Grow & settings" back="/merchant">
      {ob.data && <Section title={`Getting started — ${ob.data.percent}%`} open={ob.data.percent < 100}>
        <div className="progress"><span style={{ width: `${ob.data.percent}%` }} /></div>
        <ul className="checklist">{ob.data.steps.map((s) => <li key={s.key} className={s.ok ? 'done' : ''}>{s.ok ? '✓' : '○'} {s.label}{!s.ok && s.key === 'poster' && <button className="link" style={{ marginLeft: 8 }} onClick={async () => { await post(`/v6/biz/onboarding/poster`); ob.reload(); }}>mark done</button>}</li>)}</ul>
      </Section>}
      <Section title="Test mode">
        <p className="small">While on, new collections are training ones — staff practise without real money.</p>
        <div className="row gap"><Btn variant="ghost" onClick={() => tm.run(async () => (await api('/v6/biz/test-mode', { method: 'PUT', body: { on: true } })).note)}>Turn on</Btn><Btn variant="ghost" onClick={() => tm.run(async () => (await api('/v6/biz/test-mode', { method: 'PUT', body: { on: false } })).note)}>Go live</Btn></div><Msg msg={tm.msg} />
      </Section>
      <Section title="Show my shop on the Jamii map">
        <Btn variant="ghost" onClick={() => loc.run(() => new Promise((ok, no) => navigator.geolocation.getCurrentPosition(async (p) => { try { await api('/v6/biz/location', { method: 'PUT', body: { lat: p.coords.latitude, lng: p.coords.longitude, onMap: true } }); ok('Saved — customers can find you'); } catch (e) { no(e); } }, () => no(new Error('Allow location access')))))}>Use my current location</Btn><Msg msg={loc.msg} />
      </Section>
      <Crud title="Offers in the customer app" list="/v6/biz/offers" columns={[{ render: (o) => o.title }, { render: (o) => `${o.views} views${o.ends_on ? ` · until ${String(o.ends_on).slice(0, 10)}` : ''}` }, { render: (o) => <span className={`pill ${o.active ? 'pill-ok' : ''}`}>{o.active ? 'on' : 'off'}</span> }]}
        actions={[{ label: 'On/off', onClick: (o) => post(`/v6/biz/offers/${o.id}/toggle`) }]}
        create={{ path: '/v6/biz/offers', fields: [{ name: 'title', label: 'Offer (you give the discount)' }, { name: 'body', label: 'Details', type: 'textarea' }, { name: 'endsOn', label: 'Ends', type: 'date' }] }} />
      <Crud title="Refund requests" list="/v6/biz/refund-requests" columns={[{ render: (x) => `${x.name}: ${kes(x.paid_amount)}` }, { render: (x) => `${x.reason} · ${x.status}` }]}
        actions={[{ label: 'Refund', show: (x) => x.status === 'open', onClick: (x) => post(`/v6/biz/refund-requests/${x.id}`, { approve: true }) }, { label: 'Decline', show: (x) => x.status === 'open', onClick: (x) => post(`/v6/biz/refund-requests/${x.id}`, { approve: false, response: prompt('Reason (optional)') || undefined }) }]} />
      <Crud title="Cashier ratings" list="/v6/biz/staff-ratings" columns={[{ render: (x) => x.name }, { render: (x) => `${x.n} ratings` }, { render: (x) => <b>{x.avg}★</b> }]} />
      <Crud title="Order a free starter kit" create={{
        path: '/v6/biz/kit-orders', button: 'Order', fields: [{ name: 'stand', label: 'QR stands', type: 'number', default: '1' }, { name: 'stickers', label: '"Jamii accepted here" stickers', type: 'number', default: '2' }, { name: 'poster', label: 'A5 posters', type: 'number', default: '2' }, { name: 'address', label: 'Delivery address' }],
        transform: (b) => ({ address: b.address, items: [['qr_stand', b.stand], ['stickers', b.stickers], ['a5_poster', b.poster]].filter(([, q]) => q > 0).map(([item, qty]) => ({ item, qty })) }), done: (r) => r.note
      }} />
      <Section title="Your data">
        <Btn variant="ghost" onClick={() => downloadFile('/v6/biz/export', 'jamii-business-export.json')}>Download all my business data</Btn>
        <span className="muted small">Payments, sales, products, customers, invoices, books and staff. It's yours — you can leave Jamii any time.</span>
      </Section>
      <Link className="btn btn-ghost" to="/support">Talk to Jamii support</Link>
    </Page>
  );
}

// =================== ERP depth & other businesses ===================
const E = '/v6/erp';
/** options for pickers: [[value, label]] from a list endpoint */
function useOpts(path, key, label, value = (x) => x.id) {
  const d = useAsync(() => api(path).catch(() => ({})), [path]);
  return (d.data?.[key] || []).map((x) => [value(x), label(x)]);
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function ErpPlus() {
  const { activeMerchant } = useAuth();
  const [tab, setTab] = useState('shop');
  const tabs = [['shop', 'Shop floor'], ['books', 'Books+'], ['hosp', 'Hotel / rentals'], ['trade', 'Trade'], ['county', 'County'], ['school', 'School / clinic'], ['moving', 'Transport / events']];
  const prods = useAsync(() => api('/erp/products?limit=2000'), []);
  const productOpts = (prods.data?.items || []).map((p) => [p.id, p.name]);
  const supplierOpts = useOpts('/erp/suppliers', 'items', (s) => s.name);
  const roomOpts = useOpts(`${E}/rooms`, 'rooms', (r) => `${r.name} · ${kes(r.rate)}/night`);
  const customerOpts = useOpts('/erp/customers?limit=1000', 'items', (c) => `${c.name}${c.phone ? ` · ${c.phone}` : ''}`);
  const staffOpts = useOpts('/merchant/staff', 'staff', (s) => s.name || s.phone);
  return (
    <Page title="More business tools" back="/erp">
      <div className="chips">{tabs.map(([k, l]) => <button key={k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'shop' && <>
        <Labels />
        <Crud title="Gift cards (the value stays in your wallet)" list={`${E}/gift-cards`} columns={[{ render: (g) => `${g.code} · ${kes(g.balance)} of ${kes(g.value)}` }, { render: (g) => `${g.status} · ${g.phone || ''}` }]}
          create={{ path: `${E}/gift-cards`, button: 'Sell gift card', fields: [{ name: 'value', label: 'Value', type: 'number' }, { name: 'phone', label: 'Buyer phone (M-Pesa prompt)', type: 'tel' }, { name: 'recipientPhone', label: 'Send code to (optional)', type: 'tel' }], done: () => 'Prompt sent to the buyer' }} />
        <Crud title="Break a carton into pieces" create={{ path: `${E}/break-pack`, button: 'Break', fields: [{ name: 'productId', label: 'Carton product', type: 'select', options: productOpts }, { name: 'packs', label: 'How many cartons', type: 'number' }], done: (r) => `${r.pieces} pieces added` }} />
        <Crud title="Return goods to a supplier" create={{
          path: `${E}/supplier-returns`, button: 'Return', fields: [{ name: 'supplierId', label: 'Supplier', type: 'select', options: supplierOpts }, { name: 'productId', label: 'Product', type: 'select', options: productOpts }, { name: 'qty', label: 'Qty', type: 'number' }, { name: 'reason', label: 'Reason' }, { name: 'creditNoteNo', label: 'Their credit note no.' }],
          transform: (b) => ({ supplierId: b.supplierId, reason: b.reason || 'Return', creditNoteNo: b.creditNoteNo, lines: [{ productId: b.productId, qty: b.qty }] }), done: (r) => `${r.returnNo}: ${kes(r.total)} credited`
        }} />
        <Crud title="Consignment owed this month" list={`${E}/consignment`} columns={[{ render: (x) => `${x.supplier}: ${x.name}` }, { render: (x) => `${Number(x.sold)} sold` }, { render: (x) => <b>{kes(x.owed)}</b> }]} />
        <Crud title="Restaurant floor" list={`${E}/floor`} columns={[{ render: (t) => `${t.name} (${t.seats})` }, { render: (t) => (t.total ? `${t.receipt_no} · ${kes(t.total)}` : '') }, { render: (t) => <span className={`pill ${t.status === 'free' ? 'pill-ok' : ''}`}>{t.status}</span> }]}
          actions={['seated', 'bill', 'dirty', 'free'].map((s) => ({ label: s, onClick: (t) => post(`${E}/floor/${t.id}/status`, { status: s }) }))}
          create={{ path: `${E}/floor`, fields: [{ name: 'name', label: 'Table' }, { name: 'seats', label: 'Seats', type: 'number', default: '4' }] }} />
        <Crud title="Role limits (discounts, voids, refunds)" list={`${E}/role-limits`} columns={[{ render: (x) => x.erp_role }, { render: (x) => `max ${Number(x.max_discount_percent)}% off · ${x.can_void ? 'can void' : 'no voids'} · refunds to ${kes(x.max_refund)}` }]}
          create={{ path: `${E}/role-limits`, method: 'PUT', fields: [{ name: 'role', label: 'Role', type: 'select', options: ['supervisor', 'cashier', 'storekeeper', 'buyer', 'accountant', 'hr'].map((x) => [x, x]) }, { name: 'maxDiscountPercent', label: 'Max discount %', type: 'number' }, { name: 'canVoid', label: 'Can void sales', type: 'checkbox' }, { name: 'maxRefund', label: 'Max refund', type: 'number', default: '0' }] }} />
        <ExitCheck />
      </>}
      {tab === 'books' && <BooksPlus />}
      {tab === 'hosp' && <>
        <Crud title="Rooms" list={`${E}/rooms`} itemsKey="rooms" columns={[{ render: (x) => `${x.name} · ${kes(x.rate)}/night` }, { render: (x) => `${x.kind} · deposit ${kes(x.deposit)}` }, { render: (x) => <span className="pill">{x.status}</span> }]}
          actions={[{ label: 'Cleaned', show: (x) => x.status === 'dirty', onClick: (x) => post(`${E}/rooms/${x.id}/clean`) }]}
          create={{ path: `${E}/rooms`, fields: [{ name: 'name', label: 'Room' }, { name: 'rate', label: 'Rate per night', type: 'number' }, { name: 'deposit', label: 'Deposit', type: 'number', default: '0' }] }} />
        <Crud title="Stays" list={`${E}/rooms`} itemsKey="stays" columns={[{ render: (x) => `${x.room}: ${x.guest_name}` }, { render: (x) => `${String(x.check_in).slice(0, 10)} → ${String(x.check_out).slice(0, 10)} · ${x.status}` }]}
          actions={[{ label: 'Check in', show: (x) => x.status === 'booked', onClick: (x) => post(`${E}/stays/${x.id}/in`) }, { label: 'Check out', show: (x) => x.status === 'in', onClick: (x) => post(`${E}/stays/${x.id}/out`).then((r) => r.note) }]}
          create={{ path: `${E}/stays`, button: 'Book & send bill', fields: [{ name: 'roomId', label: 'Room', type: 'select', options: roomOpts }, { name: 'guestName', label: 'Guest' }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'idNumber', label: 'ID no.' }, { name: 'checkIn', label: 'Check in', type: 'date' }, { name: 'checkOut', label: 'Check out', type: 'date' }] }} />
        <Crud title="Rentals (deposit refunded from your wallet)" list={`${E}/rentals`} columns={[{ render: (x) => `${x.item} → ${x.customer_name}` }, { render: (x) => `due ${fmtDate(x.due_at)} · deposit ${x.deposit_status}` }]}
          actions={[{ label: 'Returned', show: (x) => !x.returned_at, onClick: (x) => post(`${E}/rentals/${x.id}/return`, { damageCharge: Number(prompt('Damage charge (0 if none)') || 0) }).then((r) => `Late ${r.lateDays}d · charges ${kes(r.charges)} · refund ${kes(r.refund)}`) }]}
          create={{ path: `${E}/rentals`, button: 'Rent out & prompt', fields: [{ name: 'item', label: 'Item' }, { name: 'customerName', label: 'Customer' }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'idNumber', label: 'ID no.' }, { name: 'rate', label: 'Rate per day', type: 'number' }, { name: 'deposit', label: 'Deposit', type: 'number' }, { name: 'days', label: 'Days', type: 'number', default: '1' }] }} />
        <StaffSlots staffOpts={staffOpts} />
      </>}
      {tab === 'trade' && <>
        <Crud title="Quotations" list={`${E}/quotes`} columns={[{ render: (q) => `${q.quote_no} · ${q.customer_name}` }, { render: (q) => `${kes(q.total)} · ${q.status}` }]}
          actions={[{ label: 'Make invoice', show: (q) => q.status === 'sent', onClick: (q) => post(`${E}/quotes/${q.id}/invoice`).then((r) => `Invoice ${r.invoice} sent`) }]}
          create={{
            path: `${E}/quotes`, fields: [{ name: 'customerName', label: 'Customer' }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'label', label: 'Item' }, { name: 'amount', label: 'Price', type: 'number' }, { name: 'qty', label: 'Qty', type: 'number', default: '1' }],
            transform: (b) => ({ customerName: b.customerName, phone: b.phone, lines: [{ label: b.label, amount: b.amount, qty: b.qty }] })
          }} />
        <Crud title="Prescriptions" list={`${E}/prescriptions`} columns={[{ render: (x) => `${x.code} · ${x.patient_name}` }, { render: (x) => `${x.items.length} items · ${x.refills_left} refills · ${x.prescriber || ''}` }]}
          create={{
            path: `${E}/prescriptions`, fields: [{ name: 'patientName', label: 'Patient' }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'prescriber', label: 'Prescriber' }, { name: 'productId', label: 'Medicine', type: 'select', options: productOpts }, { name: 'qty', label: 'Qty', type: 'number' }, { name: 'dose', label: 'Dose (e.g. 1×3 for 5 days)' }],
            transform: (b) => ({ patientName: b.patientName, phone: b.phone, prescriber: b.prescriber, items: [{ productId: b.productId, qty: b.qty, dose: b.dose }] })
          }} />
        <PriceLists products={prods.data?.items || []} customerOpts={customerOpts} />
        <Crud title="Field sales routes" list={`${E}/routes`} columns={[{ render: (x) => `${x.name} · ${x.rep || 'no rep'}` }, { render: (x) => `${x.customer_ids.length} customers` }]}
          create={{ path: `${E}/routes`, fields: [{ name: 'name', label: 'Route' }, { name: 'repUserId', label: 'Sales rep', type: 'select', options: staffOpts }, { name: 'day', label: 'Visit day', type: 'select', options: DAYS.map((d, i) => [String(i), d]) }, { name: 'customerIds', label: 'Customers on this route', type: 'multi', options: customerOpts, empty: 'Add customers in ERP → Customers first.' }], transform: (b) => ({ ...b, day: b.day != null ? Number(b.day) : undefined }) }} />
        <Crud title="Fuel pumps (QR on each pump)" list={`${E}/pumps`} columns={[{ render: (x) => `${x.name} · ${x.product || ''}` }, { render: (x) => `${location.origin}/p/pump/${x.code}` }]}
          create={{ path: `${E}/pumps`, fields: [{ name: 'name', label: 'Pump' }, { name: 'productId', label: 'Fuel product', type: 'select', options: productOpts }] }} />
      </>}
      {tab === 'county' && <CountyMore till={activeMerchant?.tillCode} />}
      {tab === 'school' && <SchoolClinic />}
      {tab === 'moving' && <Moving />}
    </Page>
  );
}
function ExitCheck() {
  const x = useForm({ code: '' });
  return (
    <Section title="Scan-and-go exit check">
      <div className="row gap"><input aria-label="Basket code" placeholder="Basket code (SG…)" {...x.bind('code')} />
        <Btn onClick={() => x.run(async () => { const r = await post(`${E}/carts/${encodeURIComponent(x.f.code.trim())}/exit`); return `Paid — ${r.items.length} items, let them through`; })}>Check</Btn></div>
      <Msg msg={x.msg} />
      <span className="muted small">Customers shop with /s/&lt;your app name&gt;/go on their phone. Price-check kiosk: open /price/&lt;your app name&gt; on a tablet.</span>
    </Section>
  );
}
function Labels() {
  const d = useAsync(() => api(`${E}/labels`), []);
  return (
    <Section title={`Shelf labels to print (${d.data?.items.length ?? 0})`}>
      <div className="label-sheet print-area">{(d.data?.items || []).map((p) => <div key={p.id} className="shelf-label"><b>{p.name}</b><div className="label-price">{kes(p.price)}<span className="small">/{p.unit}</span></div>{p.old_price && <s className="small">{kes(p.old_price)}</s>}<span className="mono small">{p.barcode || p.sku}</span></div>)}</div>
      <div className="row gap"><Btn variant="ghost" onClick={() => window.print()}>Print</Btn><Btn variant="ghost" onClick={async () => { await post(`${E}/labels/printed`); d.reload(); }}>Mark printed</Btn></div>
    </Section>
  );
}
function BooksPlus() {
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const bud = useAsync(() => api(`${E}/budgets?period=${period}`), [period]);
  const dep = useForm({});
  const bank = useForm({ text: '' });
  const rows = bank.f.text.split('\n').map((l) => l.split(/,|\t/).map((x) => x.trim())).filter((r) => r[0] && r[r.length - 1]).map(([date, description, ref, amount]) => ({ date, description, ref, amount: Number(amount) })).filter((r) => !Number.isNaN(r.amount));
  return <>
    <Section title="Budget vs actual" open>
      <input aria-label="Month" type="month" value={period} onChange={(e) => setPeriod(e.target.value)} />
      <table className="table"><thead><tr><th>Account</th><th className="num">Budget</th><th className="num">Actual</th></tr></thead>
        <tbody>{(bud.data?.items || []).filter((a) => Number(a.budget) || Number(a.actual)).map((a) => <tr key={a.id}><td>{a.name}</td><td className="num">{kes(a.budget)}</td><td className={`num ${a.type === 'expense' && Number(a.actual) > Number(a.budget) && Number(a.budget) ? 'text-bad' : ''}`}>{kes(a.actual)}</td></tr>)}</tbody></table>
    </Section>
    <BudgetEditor period={period} items={bud.data?.items || []} onSaved={bud.reload} />
    <Crud title="Fixed assets" list={`${E}/assets`} columns={[{ render: (a) => a.name }, { render: (a) => `cost ${kes(a.cost)} · book value ${kes(a.book_value)}` }]}
      create={{ path: `${E}/assets`, fields: [{ name: 'name', label: 'Asset' }, { name: 'cost', label: 'Cost', type: 'number' }, { name: 'boughtOn', label: 'Bought on', type: 'date' }, { name: 'lifeMonths', label: 'Useful life (months)', type: 'number', default: '60' }, { name: 'paidFrom', label: 'Paid from', type: 'select', options: [['wallet', 'Wallet'], ['cash', 'Cash'], ['creditors', 'Not yet paid']] }] }}
      after={() => <><Btn variant="ghost" onClick={() => dep.run(async () => `Depreciation posted: ${kes((await post(`${E}/assets/depreciate`, { period })).posted)}`)}>Post depreciation for {period}</Btn><Msg msg={dep.msg} /></>} />
    <Section title="Match a bank or Olefi statement">
      <Field label="Paste rows: date, description, ref, amount (− for money out)"><textarea rows={4} {...bank.bind('text')} /></Field>
      <Btn disabled={!rows.length} onClick={() => bank.run(async () => { const r = await post(`${E}/bank/import`, { rows }); return `${r.matched} matched, ${r.unmatched} need a look`; })}>Import & match {rows.length}</Btn><Msg msg={bank.msg} />
    </Section>
    <Crud title="Credit customers" create={{ path: `${E}/customers/statements`, button: 'Send all statements in Jamii', fields: [], done: (r) => `Sent to ${r.sent}` }} />
  </>;
}
function CountyMore({ till }) {
  const staffOpts = useOpts('/merchant/staff', 'staff', (x) => x.name || x.phone);
  const pub = useForm({});
  const sms = useForm({ message: '' });
  return <>
    <Crud title="Building plans" list={`${E}/plans`} columns={[{ render: (p) => `${p.ref_no} · ${p.applicant}` }, { render: (p) => `${p.kind} · ${p.stage.replace(/_/g, ' ')}` }]}
      actions={['planning_review', 'site_visit', 'approved', 'rejected'].map((s) => ({ label: s.replace('_', ' '), onClick: (p) => post(`${E}/plans/${p.id}/stage`, { stage: s }) }))}
      create={{ path: `${E}/plans`, fields: [{ name: 'applicant', label: 'Applicant' }, { name: 'phone', label: 'Phone', type: 'tel' }, { name: 'plotRef', label: 'Plot no.' }, { name: 'kind', label: 'Type', type: 'select', options: [['building', 'Building'], ['change_of_use', 'Change of use'], ['subdivision', 'Subdivision'], ['signage', 'Signage']] }, { name: 'fee', label: 'Fee', type: 'number' }] }} />
    <Crud title="Ward targets" list={`${E}/wards`} columns={[{ render: (w) => w.name }, { render: (w) => `${kes(w.month)} of ${kes(w.monthly_target)}` }, { render: (w) => <b>{Number(w.monthly_target) ? `${Math.round((Number(w.month) / Number(w.monthly_target)) * 100)}%` : '—'}</b> }]}
      create={{ path: `${E}/wards`, fields: [{ name: 'name', label: 'Ward' }, { name: 'monthlyTarget', label: 'Monthly target', type: 'number' }] }} />
    <Crud title="Officer roster (next 2 weeks)" list={`${E}/roster`} columns={[{ render: (x) => `${String(x.shift_date).slice(0, 10)} · ${x.name}` }, { render: (x) => `${x.from_hour}:00–${x.to_hour}:00 ${x.post || ''}` }]}
      create={{ path: `${E}/roster`, fields: [{ name: 'userId', label: 'Officer', type: 'select', options: staffOpts }, { name: 'date', label: 'Date', type: 'date' }, { name: 'fromHour', label: 'From hour', type: 'number', default: '7' }, { name: 'toHour', label: 'To hour', type: 'number', default: '15' }, { name: 'post', label: 'Post' }] }} />
    <Section title="Public revenue dashboard">
      <div className="row gap"><Btn variant="ghost" onClick={() => pub.run(async () => `Published: ${(await api(`${E}/public-dashboard`, { method: 'PUT', body: { on: true } })).url}`)}>Publish</Btn><Btn variant="ghost" onClick={() => pub.run(async () => { await api(`${E}/public-dashboard`, { method: 'PUT', body: { on: false } }); return 'Hidden'; })}>Hide</Btn></div>
      {till && <Link className="link small" to={`/revenue/${till}`}>Open</Link>}<Msg msg={pub.msg} />
    </Section>
    <Section title="Tell all permit holders"><textarea rows={2} aria-label="Message" {...sms.bind('message')} /><Btn onClick={() => sms.run(async () => `Sent to ${(await post(`${E}/permit-holders/sms`, { message: sms.f.message })).sent}`)}>Send</Btn><Msg msg={sms.msg} /></Section>
    <WardTagger />
    <p className="muted small">Your county revenue system gets every payment by webhook (Business → Integrations).</p>
  </>;
}
function SchoolClinic() {
  const studentOpts = useOpts('/merchant/billing/accounts?kind=student', 'items', (a) => `${a.name} · ${a.reference}${a.group_name ? ` · ${a.group_name}` : ''}`);
  const ids = useAsync(() => api(`${E}/id-cards`), []);
  const res = useForm({ exam: '', text: '', publish: true });
  const rows = res.f.text.split('\n').map((l) => l.split(/,|\t/).map((x) => x.trim())).filter((r) => r[0] && r[1]).map(([reference, subject, score, grade]) => ({ reference, subject, score: score ? Number(score) : undefined, grade }));
  return <>
    <Crud title="Link a parent to a student" create={{ path: `${E}/guardians`, button: 'Link', fields: [{ name: 'accountId', label: 'Student', type: 'select', options: studentOpts }, { name: 'phone', label: 'Parent phone', type: 'tel' }, { name: 'relation', label: 'Relation' }] }} />
    <Section title="Upload results"><input aria-label="Exam" placeholder="Exam name" {...res.bind('exam')} /><textarea rows={4} aria-label="Rows" placeholder={'ADM001, Maths, 78, B+'} {...res.bind('text')} />
      <label className="check"><input type="checkbox" {...res.bind('publish', 'checkbox')} /> Publish to parents now</label>
      <Btn disabled={!rows.length} onClick={() => res.run(async () => `Saved ${(await post(`${E}/results`, { exam: res.f.exam, publish: res.f.publish, rows })).saved}`)}>Save {rows.length}</Btn><Msg msg={res.msg} /></Section>
    <Section title="Student ID cards"><div className="id-sheet print-area">{(ids.data?.items || []).slice(0, 60).map((s) => <div key={s.id} className="id-card"><b>{ids.data.school}</b><span>{s.name}</span><span className="small">{s.reference} · {s.group_name}</span>{s.qr_code && <QrImage value={`JAMII:${s.qr_code}`} size={90} />}</div>)}</div><Btn variant="ghost" onClick={() => window.print()}>Print</Btn></Section>
    <Crud title="Library" list={`${E}/library`} columns={[{ render: (b) => `${b.code} · ${b.title}` }, { render: (b) => (b.borrower ? `with ${b.borrower} · due ${String(b.due_on).slice(0, 10)}` : 'on shelf') }]}
      actions={[{ label: 'Lend', show: (b) => !b.borrower, onClick: (b) => post(`${E}/library/${b.code}/lend`, { accountRef: prompt('Admission no.') }) }, { label: 'Returned', show: (b) => !!b.borrower, onClick: (b) => post(`${E}/library/${b.code}/return`).then((r) => (r.lateDays ? `Fine sent for ${r.lateDays} days` : 'Back on shelf')) }]}
      create={{ path: `${E}/library`, fields: [{ name: 'code', label: 'Book code' }, { name: 'title', label: 'Title' }, { name: 'author', label: 'Author' }] }} />
    <Crud title="SHA claims (tracking)" list={`${E}/sha-claims`} columns={[{ render: (c) => `${c.name || c.member_no || '—'} · ${kes(c.amount)}` }, { render: (c) => `${c.status}${c.claim_no ? ` · ${c.claim_no}` : ''}` }]}
      actions={['submitted', 'approved', 'paid', 'rejected'].map((s) => ({ label: s, onClick: (c) => post(`${E}/sha-claims`, { id: c.id, amount: Number(c.amount), status: s }) }))}
      create={{ path: `${E}/sha-claims`, fields: [{ name: 'memberNo', label: 'SHA member no.' }, { name: 'amount', label: 'Amount', type: 'number' }, { name: 'status', label: 'Status', type: 'select', options: [['draft', 'Draft'], ['submitted', 'Submitted']] }] }} />
    <Crud title="Lab orders" create={{ path: `${E}/lab-orders`, button: 'Order & bill', fields: [{ name: 'phone', label: 'Patient phone', type: 'tel' }, { name: 'test', label: 'Test' }, { name: 'fee', label: 'Fee', type: 'number' }], transform: (b) => ({ phone: b.phone, tests: [{ name: b.test, fee: b.fee }] }), done: (r) => `Order ${r.order.code}` }} />
    <Crud title="Church: tithe & offering envelopes" list={`${E}/tithe-envelopes`} columns={[{ render: (f) => f.name }, { render: (f) => f.url }]} empty="Create an 'any amount' collection per fund (Tithe, Offering, Building) first." />
    <Crud title="Programme registrations" list={`${E}/registrations`} columns={[{ render: (x) => `${x.name} · ${x.event}` }, { render: (x) => `${x.phone} · ${x.code}` }]} />
    <Crud title="Chama minutes" list={`${E}/minutes`} columns={[{ render: (x) => String(x.meeting_date).slice(0, 10) }, { render: (x) => x.body.slice(0, 80) }]} create={{ path: `${E}/minutes`, fields: [{ name: 'meetingDate', label: 'Date', type: 'date' }, { name: 'body', label: 'Minutes', type: 'textarea', rows: 6 }] }} />
  </>;
}
function Moving() {
  const [stage, setStage] = useState('Town');
  return <>
    <Crud title="Parcels" list={`${E}/parcels`} columns={[{ render: (p) => `${p.code} → ${p.receiver_name}, ${p.to_stage}` }, { render: (p) => `${p.status} · ${kes(p.fee)}` }]}
      actions={[{ label: 'Loaded', show: (p) => p.status === 'paid', onClick: (p) => post(`${E}/parcels/${p.code}/loaded`) }, { label: 'Arrived', show: (p) => p.status === 'loaded', onClick: (p) => post(`${E}/parcels/${p.code}/arrived`) },
      { label: 'Collected', show: (p) => p.status === 'arrived', onClick: (p) => post(`${E}/parcels/${p.code}/collected`, { pickupCode: prompt('Pickup code from the receiver') }) }]}
      create={{ path: `${E}/parcels`, button: 'Book & prompt sender', fields: [{ name: 'senderPhone', label: 'Sender phone', type: 'tel' }, { name: 'receiverName', label: 'Receiver' }, { name: 'receiverPhone', label: 'Receiver phone', type: 'tel' }, { name: 'toStage', label: 'To stage' }, { name: 'fee', label: 'Fee', type: 'number' }] }} />
    <Section title="Stage queue"><input aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value)} /></Section>
    <Crud title={`Vehicles waiting at ${stage}`} list={`${E}/stage-queue/${encodeURIComponent(stage)}`} columns={[{ render: (v) => v.plate }, { render: (v) => `since ${fmtDate(v.joined_at)}` }]} />
    <Crud title="Lost & found" list={`${E}/lost-found`} columns={[{ render: (x) => `${x.kind}: ${x.description}` }, { render: (x) => `${x.status}${x.phone ? ` · ${x.phone}` : ''}` }]}
      actions={[{ label: 'Returned', show: (x) => x.status === 'open', onClick: (x) => post(`${E}/lost-found/${x.id}/close`) }]}
      create={{ path: `${E}/lost-found`, fields: [{ name: 'kind', label: 'Lost or found', type: 'select', options: [['found', 'Found'], ['lost', 'Lost']] }, { name: 'description', label: 'Description' }, { name: 'phone', label: 'Phone', type: 'tel' }] }} />
    <CollectionSettings />
    <VehicleTools />
  </>;
}

// =================== admin tools ===================
export function AdminV6() {
  const appr = useForm({});
  return (
    <Page title="Admin: support, legal, approvals" back="/admin">
      <Crud title="Support queue" list="/v6/admin/support" open columns={[{ render: (t) => `${t.ticket_no} · ${t.subject}` }, { render: (t) => `${t.business_name || t.name || ''} · waiting ${Math.round(t.hours_waiting)}h · ${t.priority}` }]}
        actions={[{ label: 'Reply', onClick: (t) => post(`/v6/support/${t.id}`, { message: prompt('Reply') || undefined }) }, { label: 'Close', onClick: (t) => post(`/v6/support/${t.id}`, { close: true }) }]} />
      <Crud title="Two-admin approvals" list="/v6/admin/requests" columns={[{ render: (x) => `${x.action} · ${x.payload?.reason || ''}` }, { render: (x) => `by ${x.requested_by} · ${x.status}${x.decided_by ? ` by ${x.decided_by}` : ''}` }]}
        actions={[{ label: 'Approve', show: (x) => x.status === 'pending', onClick: (x) => post(`/v6/admin/requests/${x.id}`, { approve: true }) }, { label: 'Reject', show: (x) => x.status === 'pending', onClick: (x) => post(`/v6/admin/requests/${x.id}`, { approve: false }) }]}
        create={{
          path: '/v6/admin/requests', label: 'Request a sensitive action', fields: [{ name: 'action', label: 'Action', type: 'select', options: [['business.suspend', 'Suspend business'], ['business.activate', 'Activate business'], ['user.suspend', 'Suspend user'], ['user.2fa_off', 'Turn off two-step login (lost phone)']] }, { name: 'target', label: 'Business or user ID' }, { name: 'reason', label: 'Reason' }],
          transform: (b) => ({ action: b.action, reason: b.reason, payload: b.action.startsWith('business') ? { merchantId: b.target } : { userId: b.target } }), done: (r) => r.note
        }} />
      <Crud title="Publish terms / privacy" create={{ path: '/v6/admin/legal', button: 'Publish', fields: [{ name: 'kind', label: 'Document', type: 'select', options: [['terms', 'Customer terms'], ['privacy', 'Privacy policy'], ['merchant_terms', 'Business terms']] }, { name: 'version', label: 'Version', placeholder: '1.0' }, { name: 'title', label: 'Title' }, { name: 'body', label: 'Text (have a lawyer check it)', type: 'textarea', rows: 10 }], done: (r) => r.note }} />
      <Crud title="Data processing register (ODPC)" list="/v6/admin/processing" columns={[{ render: (x) => x.activity }, { render: (x) => `${x.lawful_basis} · keep ${x.retention}` }]}
        create={{ path: '/v6/admin/processing', fields: [{ name: 'activity', label: 'Activity' }, { name: 'purpose', label: 'Purpose' }, { name: 'dataCategories', label: 'Data' }, { name: 'lawfulBasis', label: 'Lawful basis' }, { name: 'retention', label: 'Retention' }, { name: 'recipients', label: 'Shared with' }, { name: 'safeguards', label: 'Safeguards' }] }} />
      <Crud title="Training videos" list="/v6/training-videos?audience=all" columns={[{ render: (v) => v.title }, { render: (v) => `${v.audience} · ${v.minutes || '?'} min` }]}
        create={{ path: '/v6/admin/training-videos', fields: [{ name: 'title', label: 'Title' }, { name: 'url', label: 'YouTube / video link' }, { name: 'audience', label: 'For', type: 'select', options: [['agent', 'Agents'], ['cashier', 'Cashiers'], ['officer', 'Officers'], ['merchant', 'Business owners'], ['all', 'Everyone']] }, { name: 'minutes', label: 'Minutes', type: 'number' }] }} />
      <Crud title="Business referral bonuses (paid from Jamii's own revenue)" list="/v6/admin/merchant-bonuses" columns={[{ render: (x) => `${x.referrer || '—'} referred ${x.business_name}` }, { render: (x) => fmtDate(x.created_at) }]} />
      <Crud title="Agent leaderboard" list="/v6/agents/leaderboard" columns={[{ render: (a) => `${a.name} · ${a.territory || ''}` }, { render: (a) => `${a.month} this month · ${a.total} total` }]} />
      <Msg msg={appr.msg} />
    </Page>
  );
}

// =================== public pages ===================
export function PriceCheck() {
  const { slug } = useParams();
  const [r, setR] = useState(null);
  const [code, setCode] = useState('');
  const look = async (c) => { try { setR(await api(`/v6/public/price/${slug}/${encodeURIComponent(c)}`)); } catch (e) { setR({ error: e.message }); } setCode(''); };
  return (
    <div className="kiosk" onClick={() => document.getElementById('pc')?.focus()}>
      <h1>Scan to check the price</h1>
      <form onSubmit={(e) => { e.preventDefault(); look(code); }}><input id="pc" autoFocus className="big-input" aria-label="Barcode" value={code} onChange={(e) => setCode(e.target.value)} /></form>
      {r?.error && <p className="kiosk-msg">{r.error}</p>}
      {r?.name && <div className="kiosk-result"><span>{r.name}</span><b>{kes(r.price)}</b>{r.promo && <span className="pill pill-ok">{r.promo}</span>}</div>}
      <QrScanner cooldownMs={1500} onScan={look} />
    </div>
  );
}
export function ScanAndGo() {
  const { slug } = useParams();
  const [code, setCode] = useState(() => sessionStorage.getItem(`sg_${slug}`) || '');
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [pay, setPay] = useState(null);
  const [state, setState] = useState(null);
  const [phone, setPhone] = useState(savedPhone());
  const [err, setErr] = useState('');
  useEffect(() => { if (!code) post(`/v6/public/cart/${slug}`).then((r) => { setCode(r.code); sessionStorage.setItem(`sg_${slug}`, r.code); }).catch((e) => setErr(e.message)); }, [code, slug]);
  useEffect(() => { if (!pay) return undefined; const iv = setInterval(() => api(`/v6/public/cart/${slug}/${code}`).then((c) => { setState(c); if (c.status === 'paid') clearInterval(iv); }).catch(() => { }), 3000); return () => clearInterval(iv); }, [pay, code, slug]);
  const sync = async (next) => { const r = await api(`/v6/public/cart/${slug}/${code}`, { method: 'PUT', body: { items: next.map((i) => ({ code: i.code, qty: i.qty })) } }); setItems(r.items.map((x, k) => ({ ...x, code: next[k]?.code }))); setTotal(r.total); };
  if (state?.status === 'paid') return <Shell title="Paid — show this at the exit"><div className="exit-code">{state.exit_code}</div><p className="center">Basket {code}</p></Shell>;
  return (
    <Shell title="Scan & go">
      {err && <Alert>{err}</Alert>}
      {pay ? <PayStatus pay={pay} onRetry={() => setPay(null)} /> : <>
        <p className="small">Scan each item's barcode with your phone. Pay here, show the exit code, and go.</p>
        <QrScanner cooldownMs={1500} onScan={(c) => sync([...items.map((i) => ({ code: i.code, qty: i.qty })), { code: c, qty: 1 }]).catch((e) => setErr(e.message))} />
        <div className="list">{items.map((i, k) => <div key={k} className="list-row"><span>{i.qty} × {i.name}</span><span>{kes(i.price * i.qty)}</span></div>)}</div>
        <div className="pos-total"><span>Total</span><b>{kes(total)}</b></div>
        <Field label="M-Pesa number"><input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Btn disabled={!items.length} onClick={async () => { try { savePhone(phone); setPay(await post(`/v6/public/cart/${slug}/${code}/pay`, { phone })); } catch (e) { setErr(e.message); } }}>Pay {kes(total)}</Btn>
        <span className="muted small">Offers are applied when you pay.</span>
      </>}
    </Shell>
  );
}
export function SupplierPortal() {
  const { token } = useParams();
  const d = useAsync(() => api(`/v6/public/supplier/${token}`), [token]);
  const x = d.data;
  return <Shell title={x ? `${x.buyer} — orders for ${x.supplier}` : 'Supplier portal'}>{d.error && <Alert>{d.error}</Alert>}
    {x && <>
      <Section title="Orders" open>{x.orders.map((o) => <div key={o.po_no} className="list-row"><div>{o.po_no} · {o.status}<div className="small muted">{o.lines.map((l) => `${l.qty}×${l.name}`).join(', ')}</div></div><b>{kes(o.total)}</b></div>)}</Section>
      <Section title="Deliveries received">{x.deliveries.map((g) => <div key={g.grn_no} className="list-row"><span>{g.grn_no} · your invoice {g.supplier_invoice_no || '—'}</span><span>{kes(g.total)}</span></div>)}</Section>
      <Section title="Payments" open>{x.bills.map((b, k) => <div key={k} className="list-row"><span>{b.bill_no || '—'} · due {String(b.due_date || '').slice(0, 10)}</span><span>{kes(Number(b.amount) - Number(b.paid))} <span className="pill">{b.status}</span></span></div>)}</Section>
    </>}</Shell>;
}
export function PumpPay() {
  const { code } = useParams();
  const d = useAsync(() => api(`/v6/public/pump/${code}`), [code]);
  return <Shell title={d.data ? `${d.data.business_name} · ${d.data.name}` : 'Pump'}>{d.data && <><p>{d.data.product} · {kes(d.data.price)}/litre</p><Link className="btn" to={`/p/m/${d.data.till_code}`}>Pay for fuel</Link></>}{d.error && <Alert>{d.error}</Alert>}</Shell>;
}
export function PlanTrack() {
  const { ref } = useParams();
  const d = useAsync(() => api(`/v6/public/plan/${ref}`), [ref]);
  return <Shell title={`Application ${ref}`}>{d.data && <><p className="small">{d.data.business_name} · {d.data.kind}</p><ol className="steps">{d.data.history.map((h, k) => <li key={k} className="done">{h.stage.replace(/_/g, ' ')} · {fmtDate(h.at)}{h.note ? ` — ${h.note}` : ''}</li>)}</ol></>}{d.error && <Alert>{d.error}</Alert>}</Shell>;
}
export function RevenueBoard() {
  const { till } = useParams();
  const d = useAsync(() => api(`/v6/public/revenue/${till}`), [till]);
  const x = d.data;
  return <Shell title={x ? `${x.county}: where revenue comes from` : 'County revenue'}>{d.error && <Alert>{d.error}</Alert>}
    {x && <><div className="card"><b>Per month</b><Bars rows={x.months} label={(r) => r.month} value={(r) => r.total} /></div><div className="card"><b>This month by stream</b><Bars rows={x.streams} label={(r) => r.kind} value={(r) => r.total} /></div>
      <div className="card"><b>Wards vs target</b><table className="table"><tbody>{x.wards.map((w) => <tr key={w.name}><td>{w.name}</td><td className="num">{kes(w.month)}</td><td className="num">{Number(w.monthly_target) ? `${Math.round((Number(w.month) / Number(w.monthly_target)) * 100)}%` : '—'}</td></tr>)}</tbody></table></div>
      <p className="muted small">Totals only, updated live. Payments go straight to the county's own Jamii Wallet.</p></>}</Shell>;
}
export function ParentView() {
  const d = useAsync(() => api('/v6/public/parent'), []);
  return <Page title="My children (school)" back="/family">{(d.data?.children || []).map((c) => (
    <div key={c.id} className="card stack"><b>{c.name}</b><span className="small muted">{c.business_name} · {c.reference} · {c.group_name}</span>
      <div className="stats"><Stat label="Fees balance" value={kes(c.statement.balance)} tone={c.statement.arrears ? 'bad' : undefined} /><Stat label="Paid" value={kes(c.statement.paid)} /></div>
      {c.statement.invoices.filter((i) => i.status !== 'paid').map((i) => <Link key={i.code} className="list-row" to={`/p/i/${i.code}`}><span>{i.title}</span><span>{kes(Number(i.total) - Number(i.paid))} →</span></Link>)}
      {c.results.length > 0 && <table className="table small"><tbody>{c.results.map((r, k) => <tr key={k}><td>{r.exam}</td><td>{r.subject}</td><td className="num">{r.score ?? ''} {r.grade || ''}</td></tr>)}</tbody></table>}
    </div>))}{d.data && !d.data.children.length && <p className="muted">Ask the school to link your phone number to your child.</p>}</Page>;
}
export function BusTrack() {
  const { id } = useParams();
  const k = new URLSearchParams(location.search).get('k');
  const [v, setV] = useState(null), [bad, setBad] = useState('');
  useEffect(() => { const load = () => api(`/v6/public/bus/${id}?k=${encodeURIComponent(k || '')}`).then(setV).catch((e) => setBad(e.message)); load(); const iv = setInterval(load, 15000); return () => clearInterval(iv); }, [id, k]);
  return <Shell title="School bus">{!v && <Alert>{bad}</Alert>}{v && <><p>{v.plate} · last seen {fmtDate(v.last_seen_at)}{v.last_speed != null ? ` · ${v.last_speed} km/h` : ''}</p>{v.last_lat && <a className="btn" href={`https://www.openstreetmap.org/?mlat=${v.last_lat}&mlon=${v.last_lng}#map=16/${v.last_lat}/${v.last_lng}`} target="_blank" rel="noreferrer">See on map</a>}</>}</Shell>;
}
export function RegisterEvent() {
  const { till, event } = useParams();
  const [f, setF] = useState({ name: '', phone: savedPhone() });
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  if (done) return <Shell title="Registered"><Alert kind="ok">You're in. Ref {done}.</Alert></Shell>;
  return <Shell title={`Register: ${event.replace(/-/g, ' ')}`}><form className="stack" onSubmit={async (e) => { e.preventDefault(); try { setDone((await post(`/v6/public/reg/${till}/${event}`, f)).code); } catch (e2) { setErr(e2.message); } }}>
    <Field label="Name"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
    <Field label="Phone"><input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></Field><Alert>{err}</Alert><Btn type="submit">Register</Btn></form></Shell>;
}
export function ParcelTrack() {
  const { code } = useParams();
  const d = useAsync(() => api(`/v6/public/parcel/${code}`), [code]);
  return <Shell title={`Parcel ${code}`}>{d.data && <><p className="small">{d.data.business_name} → {d.data.to_stage} for {d.data.receiver_name}</p><ol className="steps">{['awaiting_payment', 'paid', 'loaded', 'arrived', 'collected'].map((s, i, arr) => <li key={s} className={arr.indexOf(d.data.status) >= i ? 'done' : ''}>{s.replace('_', ' ')}</li>)}</ol></>}{d.error && <Alert>{d.error}</Alert>}</Shell>;
}
export function Developers() {
  const d = useAsync(() => api('/v6/openapi.json'), []);
  return <Shell title="Jamii API for partners">
    <p className="small">{d.data?.info.description}</p><code className="mono small">{d.data?.servers[0].url}</code>
    {d.data && Object.entries(d.data.paths).map(([p, ops]) => Object.entries(ops).map(([m, op]) => <div key={p + m} className="card"><b className="mono">{m.toUpperCase()} {p}</b><div className="small">{op.summary}</div></div>))}
    <p className="small">Webhooks: {d.data && Object.keys(d.data['x-webhooks']).join(', ')} — signed with HMAC-SHA256.</p>
    <a className="link small" href={`${window.__JAMII_API__ || ''}/api/v6/openapi.json`} target="_blank" rel="noopener noreferrer">Download OpenAPI file</a></Shell>;
}
export function SecurityPage() {
  return <Shell title="Security at Jamii"><div className="stack small">
    <p>Money in Jamii is kept in one collection account at Olefi, our payment company. Your Jamii Wallet shows exactly what is yours, and every payment has a receipt.</p>
    <p>Every money-out action needs a WhatsApp code; business admins can add an authenticator app; large payments are blocked for 3 days after a SIM swap (where the check is connected).</p>
    <p>Found a security problem? Email <b>security@{location.hostname}</b> (see /.well-known/security.txt). Please don't test against real customers' money; we reply within 3 working days and credit responsible reports.</p>
  </div></Shell>;
}
export function StickerInfo() {
  return <Shell title="Jamii accepted here"><div className="accepted-sticker"><b>jamii</b><span>accepted here</span><small>Scan · Allow · Done</small></div><p className="small">Businesses: order free stickers in Business → Grow & settings → Starter kit.</p></Shell>;
}
export function _token() { return tokenStore.get(); }

/** #87 roadshow mode: full-screen join QR for markets, churches and stages (agents & ambassadors) */
export function Roadshow() {
  const d = useAsync(() => api('/client/referral'), []);
  const [n, setN] = useState(0);
  useEffect(() => { const iv = setInterval(() => api('/client/referral').then((r) => setN(r.joined)).catch(() => { }), 15000); return () => clearInterval(iv); }, []);
  return (
    <div className="kiosk">
      <h1>Pay without typing a till number</h1>
      <p style={{ fontSize: 22 }}>Scan to join Jamii free{d.data?.reward ? ` — get KES ${d.data.reward} on your first payment` : ''}</p>
      {d.data && <div style={{ background: '#fff', padding: 16, borderRadius: 18 }}><QrImage value={d.data.link} size={300} /></div>}
      <p className="small">Joined today through you: <b>{n || d.data?.joined || 0}</b></p>
      <Link className="link" style={{ color: '#C8F169' }} to="/agent">Exit roadshow mode</Link>
    </div>
  );
}


// ---------- pickers & editors for the v6 tools ----------
function BudgetEditor({ period, items, onSaved }) {
  const [vals, setVals] = useState({});
  useEffect(() => { setVals(Object.fromEntries(items.map((a) => [a.id, Number(a.budget) ? String(Number(a.budget)) : '']))); }, [items]);
  const x = useForm({});
  return (
    <Section title={`Set budgets for ${period}`}>
      <table className="table"><tbody>{items.map((a) => <tr key={a.id}><td>{a.name} <span className="small muted">{a.type}</span></td>
        <td className="num"><input aria-label={`Budget ${a.name}`} inputMode="decimal" style={{ width: 110 }} value={vals[a.id] ?? ''} onChange={(e) => setVals({ ...vals, [a.id]: e.target.value })} /></td></tr>)}</tbody></table>
      <div className="row gap">
        <Btn onClick={() => x.run(async () => { await api(`${E}/budgets`, { method: 'PUT', body: { period, lines: items.filter((a) => vals[a.id] !== '').map((a) => ({ accountId: a.id, amount: Number(vals[a.id]) || 0 })) } }); onSaved(); return 'Budgets saved'; })}>Save budgets</Btn>
        <Btn variant="ghost" onClick={() => x.run(async () => { const [y, m] = period.split('-').map(Number); const prev = `${m === 1 ? y - 1 : y}-${String(m === 1 ? 12 : m - 1).padStart(2, '0')}`; const r = await api(`${E}/budgets?period=${prev}`); setVals(Object.fromEntries(r.items.map((a) => [a.id, Number(a.budget) ? String(Number(a.budget)) : '']))); return `Copied from ${prev} — press Save`; })}>Copy last month</Btn>
      </div>
      <Msg msg={x.msg} />
    </Section>
  );
}
function StaffSlots({ staffOpts }) {
  const d = useAsync(() => api(`${E}/staff-slots`), []);
  const [who, setWho] = useState('');
  const [grid, setGrid] = useState({});   // day -> {on, from, to}
  const x = useForm({});
  useEffect(() => {
    if (!who) return;
    const mine = (d.data?.items || []).filter((s) => s.staff_user_id === who);
    setGrid(Object.fromEntries(DAYS.map((_, i) => { const s = mine.find((m) => m.day === i); return [i, { on: !!s, from: s?.from_hour ?? 9, to: s?.to_hour ?? 17 }]; })));
  }, [who, d.data]);
  return (
    <Section title="Staff schedules (salon, clinic)">
      <div className="list">{(d.data?.items || []).map((s, k) => <div key={k} className="list-row"><span>{s.name}</span><span className="small">{DAYS[s.day]} {s.from_hour}:00–{s.to_hour}:00</span></div>)}</div>
      <select aria-label="Staff member" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose staff to edit…</option>{staffOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      {who && <>
        <table className="table"><tbody>{DAYS.map((dn, i) => {
          const g = grid[i] || { on: false, from: 9, to: 17 }; const set = (p) => setGrid({ ...grid, [i]: { ...g, ...p } }); return (
            <tr key={dn}><td><label className="check"><input type="checkbox" checked={g.on} onChange={(e) => set({ on: e.target.checked })} /> {dn}</label></td>
              <td><select aria-label={`${dn} from`} disabled={!g.on} value={g.from} onChange={(e) => set({ from: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h}:00</option>)}</select></td>
              <td><select aria-label={`${dn} to`} disabled={!g.on} value={g.to} onChange={(e) => set({ to: Number(e.target.value) })}>{Array.from({ length: 24 }, (_, h) => <option key={h + 1} value={h + 1}>{h + 1}:00</option>)}</select></td></tr>);
        })}</tbody></table>
        <Btn onClick={() => x.run(async () => {
          const slots = DAYS.map((_, i) => ({ day: i, ...grid[i] })).filter((g) => g.on).map((g) => ({ day: g.day, fromHour: g.from, toHour: g.to }));
          if (slots.some((g) => g.toHour <= g.fromHour)) throw new Error('"To" must be after "from"');
          await api(`${E}/staff-slots`, { method: 'PUT', body: { staffUserId: who, slots } }); d.reload(); return 'Schedule saved';
        })}>Save schedule</Btn>
      </>}
      <Msg msg={x.msg} />
    </Section>
  );
}
function PriceLists({ products, customerOpts }) {
  const d = useAsync(() => api(`${E}/price-lists`), []);
  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const [prices, setPrices] = useState({});
  const [assign, setAssign] = useState({ customerId: '', listId: '' });
  const x = useForm({});
  const byId = Object.fromEntries(products.map((p) => [p.id, p]));
  const hits = q.length < 2 ? [] : products.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()) || (p.sku || '').toLowerCase() === q.toLowerCase()).slice(0, 8);
  return (
    <Section title="Wholesale price lists">
      <div className="list">{(d.data?.items || []).map((l) => <div key={l.id} className="list-row"><span>{l.name}</span><span className="small">{Object.entries(l.prices).slice(0, 3).map(([id, pr]) => `${byId[id]?.name || '…'} ${kes(pr)}`).join(' · ')}{Object.keys(l.prices).length > 3 ? ` +${Object.keys(l.prices).length - 3}` : ''}</span></div>)}</div>
      <details><summary className="small">New price list</summary><div className="stack" style={{ marginTop: 8 }}>
        <Field label="Name (e.g. Retailers)"><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <input aria-label="Find product" placeholder="Find a product to add…" value={q} onChange={(e) => setQ(e.target.value)} />
        {hits.map((p) => <button key={p.id} className="list-row" onClick={() => { setPrices({ ...prices, [p.id]: String(p.price) }); setQ(''); }}><span>{p.name}</span><span className="small">normal {kes(p.price)}</span></button>)}
        {Object.entries(prices).map(([id, pr]) => <div key={id} className="list-row"><span>{byId[id]?.name}</span><span className="row gap">
          <input aria-label={`Price ${byId[id]?.name}`} inputMode="decimal" style={{ width: 100 }} value={pr} onChange={(e) => setPrices({ ...prices, [id]: e.target.value })} />
          <button className="link" onClick={() => { const n = { ...prices }; delete n[id]; setPrices(n); }}>✕</button></span></div>)}
        <Btn disabled={!name || !Object.keys(prices).length} onClick={() => x.run(async () => {
          const out = Object.fromEntries(Object.entries(prices).map(([id, v]) => [id, Number(v)]).filter(([, v]) => v > 0));
          await post(`${E}/price-lists`, { name, prices: out }); setName(''); setPrices({}); d.reload(); return 'Price list saved';
        })}>Save price list</Btn></div></details>
      <details><summary className="small">Give a customer a price list</summary><div className="stack" style={{ marginTop: 8 }}>
        <select aria-label="Customer" value={assign.customerId} onChange={(e) => setAssign({ ...assign, customerId: e.target.value })}><option value="">Customer…</option>{customerOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select aria-label="Price list" value={assign.listId} onChange={(e) => setAssign({ ...assign, listId: e.target.value })}><option value="">Normal prices</option>{(d.data?.items || []).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
        <Btn disabled={!assign.customerId} onClick={() => x.run(async () => { await api(`${E}/customers/${assign.customerId}/price-list`, { method: 'PUT', body: { priceListId: assign.listId || null } }); return 'Saved'; })}>Save</Btn></div></details>
      <Msg msg={x.msg} />
    </Section>
  );
}
function useSessions() {
  return useOpts('/merchant/sessions', 'sessions', (s) => `${s.name}${s.status !== 'open' ? ` (${s.status})` : ''}`);
}
function WardTagger() {
  const sessionOpts = useSessions();
  const wardOpts = useOpts(`${E}/wards`, 'items', (w) => w.name);
  const x = useForm({ sessionId: '', wardId: '', checkpoint: '' });
  return (
    <Section title="Tag a collection to a ward (cess checkpoints, markets)">
      <select aria-label="Collection" {...x.bind('sessionId')}><option value="">Collection…</option>{sessionOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <select aria-label="Ward" {...x.bind('wardId')}><option value="">No ward</option>{wardOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <input aria-label="Checkpoint" placeholder="Checkpoint / market name (optional)" {...x.bind('checkpoint')} />
      <Btn disabled={!x.f.sessionId} onClick={() => x.run(async () => { await api(`${E}/sessions/${x.f.sessionId}/ward`, { method: 'PUT', body: { wardId: x.f.wardId || null, checkpoint: x.f.checkpoint || null } }); return 'Saved — its takings now count for the ward'; })}>Save</Btn>
      <Msg msg={x.msg} />
    </Section>
  );
}
function CollectionSettings() {
  const sessionOpts = useSessions();
  const [sid, setSid] = useState('');
  const fares = useForm({ fareCap: '', studentDiscount: '' });
  const ven = useForm({ vendorTill: '', stall: '', fee: '' });
  const vd = useAsync(() => (sid ? api(`${E}/sessions/${sid}/vendors`) : Promise.resolve({ items: [] })), [sid]);
  return (
    <Section title="Collection settings: fares & event vendors">
      <select aria-label="Collection" value={sid} onChange={(e) => setSid(e.target.value)}><option value="">Choose a route or event…</option>{sessionOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      {sid && <>
        <b className="small">Fares (matatu / bus routes)</b>
        <div className="row gap"><Field label="Highest fare (cap)"><input inputMode="decimal" {...fares.bind('fareCap')} placeholder="e.g. 100" /></Field><Field label="Student discount %"><input inputMode="decimal" {...fares.bind('studentDiscount')} placeholder="e.g. 50" /></Field></div>
        <Btn variant="ghost" onClick={() => fares.run(async () => { await api(`${E}/sessions/${sid}/fares`, { method: 'PUT', body: { fareCap: fares.f.fareCap ? Number(fares.f.fareCap) : null, studentDiscount: fares.f.studentDiscount ? Number(fares.f.studentDiscount) : null } }); return 'Fares saved'; })}>Save fares</Btn>
        <Msg msg={fares.msg} />
        <b className="small">Event vendors (each is its own Jamii business and gets paid into its own wallet)</b>
        <div className="list">{(vd.data?.items || []).map((v) => <div key={v.vendor_merchant_id} className="list-row"><span>{v.business_name} <span className="small muted">{v.till_code}</span></span><span className="small">{v.stall || ''}{Number(v.fee) ? ` · fee ${kes(v.fee)}` : ''}</span></div>)}</div>
        <div className="row gap"><input aria-label="Vendor till code" placeholder="Vendor till code (M…)" {...ven.bind('vendorTill')} /><input aria-label="Stall" placeholder="Stall" {...ven.bind('stall')} /><input aria-label="Stall fee" inputMode="decimal" placeholder="Stall fee" {...ven.bind('fee')} /></div>
        <Btn variant="ghost" disabled={!ven.f.vendorTill} onClick={() => ven.run(async () => { await post(`${E}/sessions/${sid}/vendors`, { vendorTill: ven.f.vendorTill, stall: ven.f.stall || undefined, fee: Number(ven.f.fee) || 0 }); vd.reload(); return Number(ven.f.fee) ? 'Added — stall fee sent to their Bills to pay' : 'Vendor added'; })}>Add vendor</Btn>
        <Msg msg={ven.msg} />
      </>}
    </Section>
  );
}
function VehicleTools() {
  const vehOpts = useOpts('/merchant/tools/vehicles', 'vehicles', (v) => `${v.plate}${v.route ? ` · ${v.route}` : ''}`);
  const x = useForm({ vehicleId: '', limit: '80' });
  const [link, setLink] = useState('');
  return (
    <Section title="Vehicles: speed limit & parents' bus link">
      <select aria-label="Vehicle" {...x.bind('vehicleId')}><option value="">Vehicle…</option>{vehOpts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      <div className="row gap"><Field label="Speed limit (km/h)"><input inputMode="numeric" {...x.bind('limit')} /></Field>
        <Btn variant="ghost" disabled={!x.f.vehicleId} onClick={() => x.run(async () => { await api(`${E}/vehicles/${x.f.vehicleId}/speed-limit`, { method: 'PUT', body: { limit: Number(x.f.limit) } }); return 'Saved — the owner gets a notice if it goes faster'; })}>Save</Btn></div>
      <Btn variant="ghost" disabled={!x.f.vehicleId} onClick={() => x.run(async () => { const r = await api(`${E}/vehicles/${x.f.vehicleId}/bus-link`); setLink(r.url); return 'Link ready'; })}>Get school-bus link for parents</Btn>
      {link && <div className="row gap"><code className="small mono" style={{ wordBreak: 'break-all' }}>{link}</code><button className="link" onClick={() => copyText(link)}>Copy</button></div>}
      <Msg msg={x.msg} />
    </Section>
  );
}