/**
 * The other legal pages: /legal (all of them), /cookies, /refunds, /copyright, /accessibility, /company, /legal/ask, and /admin/legal for the owner.
 * Everything here must be true of the app as it is. Change the app first, then the words. A Kenyan advocate should read them.
 */
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../components/ui.jsx';
import { choose, useConsent } from '../lib/consent.js';
import { getPrefs, setPrefs } from '../prefs.js';
import './legal.css';

export const UPDATED = '1 January 2027';
export const S = ({ id, t, children }) => <section className="card legal-sec" id={id}><h2>{t}</h2>{children}</section>;
const P = ({ title, sub, children }) => { const { user } = useAuth(); return <Page title={title} subtitle={sub || `Updated ${UPDATED}`} back={-1} nav={!!user} icons={false}>{children}<More /></Page>; };
const Out = ({ to, children }) => <a className="link" href={to} target="_blank" rel="noopener noreferrer">{children}</a>;
const PAGES = [
  ['/terms', 'doc', 'Terms and Conditions', 'The rules for using Jamii'], ['/privacy', 'shield', 'Privacy notice', 'What we know about you, why, and who gets it'],
  ['/cookies', 'settings', 'Cookies and videos', 'What is kept on your phone, and your choice'], ['/refunds', 'wallet', 'Refunds and cancelling', 'When your money comes back'],
  ['/copyright', 'flag', 'Copyright', 'Somebody uses your work without permission'], ['/accessibility', 'user', 'Accessibility', 'Bigger text, keyboard, and what does not work yet'],
  ['/company', 'store', 'Who runs Jamii', 'Name, address, contacts'], ['/legal/ask', 'mail', 'Send a legal request', 'Your data, copyright, a refund. No account needed'],
];
const More = () => <nav className="lg-more" aria-label="Legal pages">{PAGES.map(([to, , t]) => <Link key={to} to={to}>{t}</Link>)}</nav>;
/** The long texts are in English only, until an advocate has read a translation. */
export const useCompany = () => useAsync(() => api('/legal/company'), []);
/** Said on the legal pages for as long as it is true. */
export function TestNote({ c }) {
  if (!c?.test_money && !c?.demo) return null;
  return <Alert kind="info">{[c.test_money && 'Jamii is still being tested: payments in the app are practice payments and no real money moves.', c.demo && 'Many people, shops, posts, trips and reviews are examples, not real. A line at the top of those pages says so, and nothing can be bought from them.'].filter(Boolean).join(' ')}</Alert>;
}

export function LegalHome() {
  return <P title="Terms, privacy and your rights"><section className="card lg-list">{PAGES.map(([to, ic, t, s]) => <Link key={to} to={to} className="more-row"><span className="more-ico"><Icon name={ic} /></span><span className="grow"><b>{t}</b><span className="small muted">{s}</span></span><Icon name="chevron" size={18} /></Link>)}</section></P>;
}

const Switch = ({ label, hint, on, set, fixed }) => <label className="lg-sw"><span><b>{label}</b><small>{hint}</small></span><input type="checkbox" checked={on} disabled={fixed} onChange={(e) => set?.(e.target.checked)} /></label>;
export function Cookies() {
  const c = useConsent(), [said, setSaid] = useState(''), set = (x) => { choose(x); setSaid('Saved on this phone.'); }, v = !!c.choice?.video, m = !!c.choice?.map;
  return <P title="Cookies and videos">
    <section className="card legal-sec" id="choose"><h2>Your choice</h2><p>Change it here any time. It is as easy to say no as to say yes.</p>
      <Switch label="Needed for Jamii to work" hint="Signing in, your settings, drafts and your cart. Always on." on fixed />
      <Switch label="TV and videos from others" hint="YouTube and the TV stations. They see your internet address. YouTube may use cookies. Off: each video asks first." on={v} set={(x) => set({ video: x })} />
      <Switch label="Maps from OpenStreetMap" hint="A map picture when you share where you are. It gets the place on the map and your internet address." on={m} set={(x) => set({ map: x })} />
      {said && <p role="status"><b>{said}</b></p>}
      {(v || m) && <Btn variant="ghost" onClick={() => set({ video: false, map: false })}>Only what is needed</Btn>}</section>
    <S t="Does Jamii use cookies?"><p>Jamii itself sets no cookies for adverts or for following you. It keeps small pieces of information on your phone (called local storage), which the law treats in much the same way, so we tell you about them here.</p></S>
    <S t="What Jamii keeps on your phone"><ul>
      <li><b>Signing in:</b> the key that keeps you signed in, and a number for this phone, so you can see and remove your devices.</li>
      <li><b>Your choices:</b> language, text size, dark mode, first page, pinned pages, this privacy choice, and that you agreed to the terms.</li>
      <li><b>Your work:</b> unsent drafts and messages, things waiting for internet, your cart, the last station, and films you saved.</li>
      <li><b>Copies of pages and pictures,</b> so Jamii opens faster and with less data.</li>
      <li><b>Who invited you:</b> the code in an invite or campaign link, until you join.</li></ul>
      <p>Logging out removes the key. The rest stays until you clear it in <Link className="link" to="/settings">Settings</Link>, or clear your browser. Without it you cannot stay signed in.</p></S>
    <S t="What comes from other companies"><ul>
      <li><b>YouTube (Google):</b> clips and some live TV. Only after your yes. See the <Out to="https://www.youtube.com/t/terms">YouTube terms</Out> and <Out to="https://policies.google.com/privacy">Google privacy policy</Out>. The small pictures of the clips also come from YouTube’s servers.</li>
      <li><b>TV stations’ own live links:</b> only after your yes. <b>Radio:</b> when you tap play.</li>
      <li><b>Google sign-in:</b> on the sign-in page. Google may set its own cookies there.</li>
      <li><b>Pictures:</b> some example photos come from Pexels, and film pictures from the Internet Archive. They see your internet address, as every website does.</li></ul></S>
    <S t="Counting visits"><p>Jamii uses no Google Analytics, no Facebook pixel and no other outside counter. Jamii counts by itself how often a post, video or advert was seen, and notes errors without your name or number.</p></S>
  </P>;
}

export function Refunds() {
  const book = useAsync(() => api('/book/rules'), []), c = useCompany();
  return <P title="Refunds and cancelling"><TestNote c={c.data} />
    <S t="The short answer"><p>If you paid for something that did not come, was cancelled, or is not what was promised, ask for your money back. Start in the app: open the order, booking, trip or receipt and tap the problem or refund button. You can also <Link className="link" to="/legal/ask?kind=money">write to us without an account</Link>.</p>
      <p><b>Your rights in law stay.</b> Nothing on this page, or in any seller’s rules, takes away a right you have under the Consumer Protection Act, the Competition Act or another law, such as a right to cancel an agreement made on the internet.</p></S>
    <S t="Jamii Market orders"><ul><li>Before it is on the way: you or the seller can cancel. All of it comes back, with the delivery fee.</li><li>On the way or delivered: tap <b>Open a dispute</b> before you confirm. The money waits until a person at Jamii has decided.</li><li>If the seller or rider marks it delivered and you say nothing for 48 hours, the seller is paid. So look at it at once.</li></ul></S>
    <S t="Auctions"><ul><li>To bid, 25% of the bid is held. If somebody bids more, it is given back.</li><li>The winner has 24 hours to pay the rest. If not, the sale is cancelled and the 25% goes back to the winner.</li><li>After you pay the rest you have 24 hours to say Received, or Reject to get the money back. If you say nothing, the seller is paid. If the item has not come by then, reject.</li></ul></S>
    <S t="Bookings"><ul>{(book.data?.rule || ['The cancelling rule is shown before you book.']).map((x) => <li key={x}>{x}</li>)}<li>If the business cancels, or the service does not happen, all your money comes back.</li><li>Tell us about a problem within 24 hours after the service.</li><li>The rule you saw when you booked stays the rule for that booking.</li></ul></S>
    <S t="Rides, parcels and seats"><ul><li>Ride: cancel free until the trip starts. If no driver comes, all your money comes back.</li><li>Parcel: cancel free until it is picked up. An errand cannot be cancelled in the app after the shopping money was sent to the helper: write to us.</li><li>Bus, train, ferry and flight seats: the company that runs the trip gives the refund, by its own rules. Its number is on your trip page.</li></ul></S>
    <S t="Events"><p>The organiser gives refunds. When an organiser cancels an event, a refund is started for everybody who paid. If it does not reach you, write to us.</p></S>
    <S t="Shops and bills paid with Jamii"><p>Open the receipt and ask for a refund within 30 days. The business says yes or no, and the money comes from its wallet. If it says no and you think that is wrong, write to us. After 30 days ask the business, or us.</p></S>
    <S t="Money sent to the wrong person"><p>It is already theirs when you approve it, so Jamii cannot simply take it back. Tell us at once in <Link className="link" to="/support">Help & support</Link>: we ask the other person, and we stop what looks like fraud. Money you send from M-Pesa or Airtel Money follows their rules too.</p></S>
    <S t="How the money comes back"><p>To your Jamii Wallet, or to the phone that paid. Inside Jamii it is usually at once. Through a mobile network or bank it depends on them. If it has not come after 3 working days, write to us.</p></S>
    <S t="If you do not agree with us"><p>You can complain to the <Out to="https://www.cak.go.ke">Competition Authority of Kenya</Out>, for payments to the <Out to="https://www.centralbank.go.ke">Central Bank of Kenya</Out>, or go to court (small money claims can go to the Small Claims Court).</p></S>
  </P>;
}

export function Copyright() {
  return <P title="Copyright"><S t="Is your work on Jamii without your permission?">
    <p>Tell us and we look at it at once. For a complete notice we aim to take the work down, or answer you, within 48 working hours, as the Kenyan Copyright Act asks of internet services. You can write in your own name or for somebody who asked you to.</p>
    <Link className="btn btn-primary" to="/legal/ask?kind=copyright">Send a copyright notice</Link></S>
    <S t="What we need from you"><ul><li>Your full name, phone, email and address.</li><li>What the work is, and that it is yours or that you may speak for the owner.</li><li>The link on Jamii.</li><li>Your signature (your typed name), and that what you write is true. A false notice can be an offence.</li></ul></S>
    <S t="If your post was taken down by mistake"><p>Use the same form and tell us why you may use the work. We show your answer to the person who complained. If they do not go on, we can put it back.</p></S>
    <S t="What we do with people who copy again and again"><p>We can stop them from posting, and close the account.</p></S>
    <S t="TV, radio and clips"><p>TV and radio on Jamii play from the station’s own public link, or in YouTube’s own player. The names, logos and programmes belong to the stations. Being listed here does not mean that a station works with Jamii. A station that wants to change its link, or to be removed, can use the same form.</p></S>
    <S t="Photos and films"><p>Example photos come from Pexels and are used under the <Out to="https://www.pexels.com/license/">Pexels licence</Out>; the names shown with them are made up. Films from the Internet Archive are shown only when they are marked as free to use, and each film page says which right applies.</p></S>
    <S t="Posting on Jamii"><p>Post only what you made, or may use: this covers music, pictures, match videos and films. Ask people before you post their picture.</p></S>
  </P>;
}

const SIZES = [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger'], ['big', '150%'], ['double', '200%']];
export function Accessibility() {
  const [p, setP] = useState(getPrefs), set = (x) => setP(setPrefs(x)), size = p.textSize !== 'normal' ? p.textSize : p.largeText ? 'large' : 'normal';
  return <P title="Accessibility">
    <section className="card legal-sec"><h2>Make Jamii easier to use</h2>
      <div className="lg-sizes" role="group" aria-label="Text size">{SIZES.map(([k, l]) => <button key={k} type="button" aria-pressed={size === k} onClick={() => set({ textSize: k, largeText: k !== 'normal' })}>{l}</button>)}</div>
      <Switch label="Stronger colours" hint="Darker text, clear edges, lines under links" on={!!p.contrast} set={(x) => set({ contrast: x })} />
      <Switch label="Fewer animations" hint="Less movement on the page" on={p.motion === false} set={(x) => set({ motion: !x })} />
      <Switch label="Say payments out loud" hint="For example: Paid, 500 shillings" on={!!p.readAloud} set={(x) => set({ readAloud: x })} /></section>
    <S t="Our aim"><p>Everybody should be able to use Jamii, with or without a disability. We work towards the international guide WCAG 2.1, level AA, and the Persons with Disabilities Act, 2025 of Kenya. Jamii does not meet all of it yet, and no outside expert has tested it.</p></S>
    <S t="What works"><ul><li>Buttons and forms can be used with a keyboard, and the place where you are is marked.</li><li>Buttons and fields have names that a screen reader can say.</li><li>Text can be made twice as big here. The page does not grow when you pinch it, so please use these buttons.</li><li>English and Kiswahili.</li></ul></S>
    <S t="What does not work yet"><ul><li>Most live TV, radio and videos have no captions or sign language: they come from the stations and from people.</li><li>Pictures that people post often have no description.</li><li>Scanning a QR needs a camera. You can type the code or the number instead.</li><li>At 200% some rows with several things next to each other get tight.</li></ul></S>
    <S t="Tell us what blocks you"><p>We answer within 14 days and try to give you another way at once.</p><Link className="btn btn-primary" to="/legal/ask?kind=access">Tell us</Link></S>
  </P>;
}

const ROWS = [['name', 'Registered name'], ['reg_no', 'Registration number'], ['address', 'Address'], ['email', 'Email'], ['phone', 'Phone'], ['tax_pin', 'KRA PIN'], ['odpc_no', 'Data protection registration (ODPC)'], ['data_person', 'Person for data protection'], ['data_email', 'Data protection email'], ['licences', 'Licences']];
export function Company() {
  const d = useCompany(), c = d.data, l = c ? ROWS.filter(([k]) => c[k]) : [];
  return <P title="Who runs Jamii" sub="Jamii"><Alert>{d.error}</Alert>{c && <><TestNote c={c} />
    <S t="Details">{l.length > 0 && <dl className="lg-dl">{l.map(([k, n]) => <div key={k}><dt>{n}</dt><dd>{c[k]}</dd></div>)}</dl>}
      {!(c.name && c.reg_no && c.address && c.email) && <p>{l.length ? 'Some details are not filled in yet.' : 'Jamii is run from Kenya. The registered name, number and address are not filled in yet.'} You can always reach us with the form below.</p>}
      <Link className="btn btn-primary" to="/legal/ask">Write to us</Link></S>
    <S t="What Jamii is, and is not"><ul><li>Jamii is a place where people and businesses meet, talk and pay. What a business sells is sold by that business.</li><li>Jamii is not a bank, a lender, an insurer, a hospital, a law firm or an employer of drivers.</li><li>Payments are carried by Olefi and the mobile networks.</li><li>The tick “Verified by Jamii” means that a person at Jamii looked at the papers of that business or person. It is not a promise about what they sell.</li></ul></S>
    <S t="Who watches over us"><ul><li>Personal data: <Out to="https://www.odpc.go.ke">Office of the Data Protection Commissioner</Out></li><li>Buying and selling: <Out to="https://www.cak.go.ke">Competition Authority of Kenya</Out></li><li>Payments: <Out to="https://www.centralbank.go.ke">Central Bank of Kenya</Out></li><li>Communication: <Out to="https://www.ca.go.ke">Communications Authority of Kenya</Out></li></ul></S></>}</P>;
}

const KINDS = [['see', 'See or get a copy of my data', 7], ['fix', 'Correct my data', 14], ['erase', 'Delete my data', 14], ['stop', 'Stop using my data', 14], ['copyright', 'Copyright: my work is used without permission', 2], ['money', 'A refund or a payment', 14], ['access', 'I cannot use a page', 14], ['other', 'Another legal question', 14]];
export function LegalAsk() {
  const q = new URLSearchParams(useLocation().search).get('kind'), { user } = useAuth();
  const [f, setF] = useState({ kind: KINDS.some(([k]) => k === q) ? q : 'see', name: '', contact: '', phone: '', address: '', link: '', work: '', text: '', signed: '', sure: false }), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [done, setDone] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }), copy = f.kind === 'copyright', days = KINDS.find(([k]) => k === f.kind)[2];
  const send = async (e) => { e.preventDefault(); setErr(''); setBusy(true); try { setDone(await api('/legal/ask', { method: 'POST', body: copy ? f : { kind: f.kind, name: f.name, contact: f.contact, text: f.text, link: f.link } })); scrollTo(0, 0); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  if (done) return <P title="Sent" sub="Jamii"><section className="card legal-sec" role="status"><h2>We have it</h2><p>{'Your number is '}<b>{done.ref}</b>. Write it down.</p><p>{`We answer within ${done.days} days, at ${f.contact}.`}</p></section></P>;
  return <P title="Send a legal request" sub="No account needed"><form className="card stack lg-form" onSubmit={send}>
    {user && ['see', 'erase'].includes(f.kind) && <Alert kind="info">You can also do this yourself now, in <Link className="link" to="/safety">Safety & privacy</Link>.</Alert>}
    <Field label="What is it about?"><select value={f.kind} onChange={set('kind')}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
    <Field label="Your full name"><input autoComplete="name" value={f.name} onChange={set('name')} required minLength={3} maxLength={120} /></Field>
    <Field label={copy ? 'Your email' : 'Your email or phone number'} hint="We answer here"><input type={copy ? 'email' : 'text'} autoComplete="email" value={f.contact} onChange={set('contact')} required minLength={6} maxLength={120} /></Field>
    {copy && <><Field label="Your phone number"><input type="tel" autoComplete="tel" value={f.phone} onChange={set('phone')} required maxLength={40} /></Field>
      <Field label="Your address" hint="Street or place, and town"><input autoComplete="street-address" value={f.address} onChange={set('address')} required maxLength={300} /></Field>
      <Field label="What is your own work?" hint="For example: my song … from 2024, or a link to it"><textarea rows={2} value={f.work} onChange={set('work')} required maxLength={1000} /></Field></>}
    <Field label={copy ? 'The link on Jamii' : 'A link on Jamii (if there is one)'}><input value={f.link} onChange={set('link')} required={copy} maxLength={1000} /></Field>
    <Field label={copy ? 'What happened?' : 'What do you want us to do?'} hint="Never write your PIN here"><textarea rows={4} value={f.text} onChange={set('text')} required minLength={10} maxLength={4000} /></Field>
    {copy && <><label className="check"><input type="checkbox" checked={f.sure} onChange={set('sure')} required /><span>I own this work, or I may speak for the owner. It is used without permission, and what I write is true. I know that a false notice can be an offence.</span></label>
      <Field label="Sign with your full name"><input value={f.signed} onChange={set('signed')} required maxLength={120} /></Field></>}
    <p className="small muted">We use what you write only to answer you, and may ask you to show who you are before we give out or delete data. For copyright, the person who posted it may see your name and your notice. We keep it for 2 years after we answered. <Link className="link" to="/privacy">Privacy notice</Link></p>
    <Alert>{err}</Alert><Btn type="submit" className="btn-lg" loading={busy}>Send the request</Btn><p className="small muted center">{`We answer within ${days} days.`}</p>
  </form></P>;
}

// ---------------- the owner: /admin/legal ----------------
const FORM = [['name', 'name', 'Registered name'], ['regNo', 'reg_no', 'Registration number'], ['address', 'address', 'Address (building, road, town, P.O. Box)'], ['email', 'email', 'Email for customers'], ['phone', 'phone', 'Phone for customers'], ['dataPerson', 'data_person', 'Person for data protection'], ['dataEmail', 'data_email', 'Email for data protection'], ['odpcNo', 'odpc_no', 'ODPC registration number'], ['taxPin', 'tax_pin', 'KRA PIN'], ['licences', 'licences', 'Licences (who gave it, number)']];
function CompanyForm() {
  const d = useCompany(), [f, setF] = useState(null), [msg, setMsg] = useState(''), [err, setErr] = useState(''), v = f || (d.data ? Object.fromEntries(FORM.map(([k, s]) => [k, d.data[s] || ''])) : null);
  const save = async (e) => { e.preventDefault(); setErr(''); setMsg(''); try { await api('/legal/company', { method: 'PUT', body: v }); setMsg('Saved. Everybody can see it at /company.'); d.reload(); } catch (x) { setErr(x.message); } };
  return <form className="card stack" onSubmit={save}><h2>Who runs Jamii</h2><p className="small muted">Everybody sees this. Write only what stands on your papers. Leave empty what you do not have yet.</p>
    {v && FORM.map(([k, , l]) => <Field key={k} label={l}><input value={v[k]} onChange={(e) => setF({ ...v, [k]: e.target.value })} maxLength={k === 'licences' ? 600 : 300} /></Field>)}<Alert>{err || d.error}</Alert>{msg && <p role="status" className="ok-text">{msg}</p>}<Btn type="submit" disabled={!v}>Save</Btn></form>;
}
function Row({ x, reload }) {
  const [note, setNote] = useState(x.note || ''), [err, setErr] = useState(''), day = (t) => new Date(t).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
  const act = async (done) => { setErr(''); try { await api(`/legal/asks/${x.id}`, { method: 'POST', body: { done, note } }); reload(); } catch (e) { setErr(e.message); } };
  return <section className="card stack"><div className="row-between"><b>{x.what}</b><span className={x.late ? 'bad-text' : 'small muted'}>{x.done_at ? `Answered ${day(x.done_at)}` : x.late ? `Late: ${day(x.due_at)}` : `Answer by ${day(x.due_at)}`}</span></div>
    <dl className="lg-dl">{[['Number', x.ref], ['From', x.name], ['Answer to', x.contact], ['Phone', x.phone], ['Address', x.address], ['Link', x.link], ['Own work', x.work], ['Signed', x.signed], ['Sent', day(x.at)]].filter(([, a]) => a).map(([k, a]) => <div key={k}><dt>{k}</dt><dd>{a}</dd></div>)}</dl>
    <p style={{ whiteSpace: 'pre-wrap' }}>{x.text}</p><Field label="What did you answer?"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field><Alert>{err}</Alert>
    {x.done_at ? <Btn variant="ghost" onClick={() => act(false)}>Open it again</Btn> : <Btn onClick={() => act(true)}>I answered this</Btn>}</section>;
}
export function LegalAdmin() {
  const [st, setSt] = useState('open'), d = useAsync(() => api(`/legal/asks?status=${st}`), [st]);
  return <Page title="Legal" subtitle="Admin" back="/admin"><p className="small muted">Requests from people about their data, copyright and money. Answer them yourself by email or phone before the day shown, then write here what you answered.</p>
    <div className="chips">{[['open', 'To answer'], ['done', 'Answered']].map(([k, l]) => <button key={k} type="button" className={`chip ${st === k ? 'on' : ''}`} aria-pressed={st === k} onClick={() => setSt(k)}>{l}</button>)}</div><Alert>{d.error}</Alert>
    {d.data?.items.map((x) => <Row key={x.id + st} x={x} reload={d.reload} />)}{d.data && !d.data.items.length && <p className="muted center">Nothing here</p>}<CompanyForm /></Page>;
}
