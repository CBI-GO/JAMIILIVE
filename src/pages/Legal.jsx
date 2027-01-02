/**
 * Terms and Conditions and Privacy notice for Jamii and every app in the family (Jamii, Ji Chat, Onea, GetGo,
 * Jamii Market, Jamii Live, Jamii Events, Jamii Business, Jamii School, and business and school apps).
 * Plain-language drafts: have a Kenyan advocate review them before launch. When they change, change UPDATED (LegalMore.jsx)
 * and TERMS_DAY (lib/agreed.js) too: then everybody is asked again. Say only what the app really does.
 * Public pages (no sign-in) so app stores, payment partners and the ODPC can open them.
 */
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Page, useAsync } from '../components/ui.jsx';
import { S, TestNote, UPDATED, useCompany } from './LegalMore.jsx';

const Toc = ({ items }) => <nav className="card legal-sec legal-toc" aria-label="Contents"><b>Contents</b><ol>{items.map(([id, t]) => <li key={id}><a className="link" href={`#${id}`}>{t}</a></li>)}</ol></nav>;

const TERMS = [
  ['about', 'About these terms'], ['who', 'Who we are'], ['apps', 'The Jamii apps'], ['account', 'Your account, PIN and security'],
  ['wallet', 'Wallet, payments and fees'], ['escrow', 'Escrow, refunds and disputes'], ['jamiichat', 'Ji Chat: messages and calls'],
  ['onea', 'Onea, Jamii Live and your content'], ['market', 'Jamii Market: buying and selling'], ['getgo', 'GetGo: travel, rides and parcels'],
  ['events', 'Jamii Events and tickets'], ['business', 'Businesses on Jamii'], ['schools', 'Schools and parents'], ['rules', 'Community rules'],
  ['ip', 'Intellectual property'], ['third', 'Other companies’ services'], ['avail', 'Availability and changes to the service'],
  ['liability', 'Our responsibility to you'], ['indemnity', 'Your responsibility to us'], ['suspend', 'Suspending or closing accounts'],
  ['complaints', 'Complaints and disputes'], ['law', 'Law and courts'], ['changes', 'Changes to these terms'], ['contact', 'Contact us'], ['bookings', 'Bookings'],
];

export function Terms() {
  const { user } = useAuth(), c = useCompany().data, book = useAsync(() => api('/book/rules'), []), { hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash, book.loading]);
  return (
    <Page title="Terms and Conditions" subtitle={`Updated ${UPDATED}`} back={-1} nav={!!user} icons={false}>
      <TestNote c={c} /><Toc items={TERMS} />
      <section className="card legal-sec"><h2>What changed on 1 January 2027</h2><p>We say more clearly what refunds you get, what we are responsible for, who the TV pictures belong to, and that your rights in law always come first. Personal adverts are now off until you switch them on.</p></section>
      <S id="about" t="1. About these terms">
        <p>These Terms and Conditions are an agreement between you and Jamii. They apply when you open, install or use Jamii or any app in the Jamii family, on the web or on your home screen. You agree to them when you tick the box before you open an account or pay. Visitors who only look around must follow the community rules in section 14.</p>
        <p><b>The law comes first.</b> If the law gives you a right, nothing in these terms takes it away, even if a sentence here seems to say so.</p>
        <p>Some parts have extra rules (for example a business’s own refund policy, an event’s ticket conditions or a school’s fee rules). Those rules are shown before you agree to them and apply together with these terms. If they conflict, these terms apply unless the law says otherwise.</p>
      </S>
      <S id="who" t="2. Who we are">
        <p>Jamii is a technology platform run from Kenya{c?.name ? <> by <b>{c.name}</b>{c.reg_no && ` (registration number ${c.reg_no})`}{c.address && `, ${c.address}`}</> : ''} (“Jamii”, “we”, “us”). Our details and contacts are on the page <Link className="link" to="/company">Who runs Jamii</Link>. We are not a bank, and money in Jamii does not earn interest. <b>Jamii Wallet</b>, <b>Jamii Pay (JiPay)</b> and <b>JamiiTap (JiTap)</b> are names of Jamii services. Payments are carried by <b>Olefi</b>, our payment service provider. The money of all Jamii Wallets is kept together in one Jamii collection account with Olefi, and Jamii keeps the record of how much belongs to each person and business. Mobile money (M-Pesa, Airtel Money, T-Kash) is provided by the mobile network operators under their own terms.</p>
      </S>
      <S id="apps" t="3. The Jamii apps">
        <p>Jamii is one service. You can use everything in the Jamii app, or install parts of it as their own apps: <b>Ji Chat</b> (messages and calls), <b>Onea</b> (social), <b>GetGo</b> (travel, rides and parcels), <b>Jamii Market</b>, <b>Jamii Live</b>, <b>Jamii Events</b>, <b>Jamii Business</b>, <b>Jamii School</b>, and apps for individual businesses and schools.</p>
        <p>All of them use <b>one Jamii account and one PIN</b>. These terms cover all of them. Locking one app locks your account on that device; signing out of one signs you out of the others on the same browser. Apps for a business or school show that organisation’s name and colours, but the service is provided by Jamii and the organisation together, as described in sections 12 and 13.</p>
      </S>
      <S id="account" t="4. Your account, PIN and security">
        <p>You must be 18 or older to open an account. Children use Jamii only through a parent or guardian (Pay-for-me) or a school that has the parent’s consent. You must give your real name and a phone number you control, and keep your details up to date.</p>
        <p>Keep your <b>PIN</b> secret. Jamii staff will never ask for your PIN, or a code we send you. Anyone who knows your PIN can approve payments as you, so you are responsible for actions approved with your PIN until you tell us it may be known to someone else. Tell us at once through <Link className="link" to="/support">Help & support</Link>, or freeze your account in <Link className="link" to="/safety">Safety & privacy</Link>.</p>
        <p>The app locks itself after a few minutes without use. You may also switch on a fingerprint or face lock on your device. One account per person; business accounts are opened by the business’s authorised people.</p>
      </S>
      <S id="wallet" t="5. Wallet, payments and fees">
        <p>You can pay from your Jamii Wallet or by mobile money. Before you approve a payment we show who you are paying, the amount and any fee. A payment you approve with your PIN goes to the other person at once, so Jamii cannot normally take it back; contact the person or business you paid, or use the dispute steps in section 6.</p>
        <p>Money you send in Ji Chat comes from your Jamii Wallet, always needs your PIN, and goes to the person you chose. Check the name before you approve. Limits for each payment and each day apply and are shown in Settings. Fees for businesses are in their Jamii Business plan. We may change fees with at least 14 days’ notice in the app; the fee shown when you approve is the one that applies.</p>
        <p>We may refuse, delay or reverse a payment that looks like fraud, breaks the law or these terms, or that Olefi or the authorities ask us to stop.</p>
      </S>
      <S id="escrow" t="6. Escrow, refunds and disputes">
        <p>For Jamii Market orders, auctions, bookings, and GetGo rides and parcels, your money is held (escrow) and released to the seller, driver or business when you confirm, or automatically after the time shown, unless you raise a problem first. If the order, trip or event is cancelled as these terms or the seller’s policy allow, the money comes back to you. Each case is on the page <Link className="link" to="/refunds">Refunds and cancelling</Link>, which is part of these terms.</p>
        <p>To raise a problem, open the order, trip or receipt and tap <b>Report a problem</b>, or contact Help & support, within the time shown (usually 24 to 48 hours). A person at Jamii looks at what both sides send us and decides how the held money is released, and tells you why. You may ask us to look again, and our decision never stops you from complaining to an authority or going to court.</p>
      </S>
      <S id="jamiichat" t="7. Ji Chat: messages and calls">
        <p>Ji Chat lets you send messages, photos, videos, voice notes, documents, locations, contacts, polls and money, make voice and video calls (also in groups and meetings by link), and join groups, communities and channels.</p>
        <ul>
          <li><b>Who sees what.</b> Messages in a chat are for the people in that chat. Messages travel over secure, encrypted connections and are stored on Jamii’s servers so they reach all your devices. Ji Chat is <b>not</b> end-to-end encrypted: Jamii does not read your chats, but may access them when you report a chat (the last messages are sent to us with the report), when the law requires it, or to protect someone from serious harm.</li>
          <li><b>Calls</b> connect your device directly to the other people where possible. Sound and video are not recorded or stored by Jamii. We keep a record that a call happened (who, when, how long).</li>
          <li><b>Your contact list.</b> Jamii never reads your phone’s contacts by itself. If you choose to add contacts, their names, numbers and email are kept in your account so you can call and message them. Only you see the list, we do not message the people in it and do not use it for adverts. You can delete one contact or the whole list at any time.</li>
          <li><b>Status.</b> A status goes away after 24 hours. You choose who sees yours: contacts and followers, everybody, contacts only, or people you pick. Contacts count only when you both saved each other. A status of a business is for everybody.</li>
          <li><b>Groups and communities.</b> Admins decide who joins, who may post and the group’s settings, and may remove people. Only add people who want to be added; people can choose that only their contacts may add them.</li>
          <li><b>Channels</b> are public. Anything posted in a channel may be seen by anyone, and channel owners are responsible for what they post.</li>
          <li><b>Business chats.</b> When you chat with a business, the business’s staff read and answer your messages for the business. Automatic greetings and away messages are written by the business.</li>
          <li><b>Disappearing and view-once messages</b> are removed from Ji Chat after the time chosen, but someone can still take a screenshot or a photo of their screen. Do not send anything you would not want kept.</li>
          <li><b>Broadcast lists</b> reach only people who already chat with you. Do not use Ji Chat for spam, chain messages or unwanted promotions. Forwarded messages are marked, and you can forward to a limited number of chats at a time.</li>
          <li><b>Blocking and reporting.</b> You can block anyone and report any chat or person. We may limit or close accounts that are reported for abuse.</li>
        </ul>
      </S>
      <S id="onea" t="8. Onea, Jamii Live and your content">
        <p>You own what you post on Onea, Jamii Live, Ji Chat channels and anywhere else in Jamii. You give Jamii a non-exclusive, worldwide, royalty-free licence to host, show, share within the app, and promote your public content in Jamii, for as long as it stays on Jamii. The licence ends when you delete it, except for copies that other people already shared or that the law makes us keep. You confirm that you have the right to post it, including the music, images and people in it.</p>
        <p>Stories and status updates disappear after 24 hours. Adverts and boosted posts must follow our advert rules and are reviewed before they show. We may remove content, limit how far it spreads, or turn off features for accounts that break these terms. You can appeal from the notice we send you.</p>
        <p>Live TV and radio play from the broadcasters’ own public links, or in YouTube’s own player under YouTube’s terms. The programmes, names and logos belong to the broadcasters. Being listed does not mean that a broadcaster works with Jamii. A broadcaster or owner who wants a change or removal can write to us on the <Link className="link" to="/copyright">Copyright</Link> page.</p>
      </S>
      <S id="market" t="9. Jamii Market: buying and selling">
        <p>Sellers are responsible for their listings, prices, stock, delivery and for following consumer law. Listings must be true, legal and for goods or services the seller can supply. Buyers must pay through Jamii; paying outside the app removes the escrow protection.</p>
        <p>Auctions: a bid is a promise to buy. The winning bidder must pay within the time shown. If not, the sale is cancelled and the held part of the bid goes back; we may stop people who do this often from bidding. Sellers must not bid on their own lots.</p>
      </S>
      <S id="getgo" t="10. GetGo: travel, rides and parcels">
        <p>Bus, matatu, train, ferry and flight operators, drivers and couriers are <b>independent businesses</b> responsible for the trip or delivery. Jamii looks at a driver’s papers before the driver may work on Jamii, but does not employ drivers. Fares are shown before you book; the operator’s cancellation and luggage rules apply to tickets.</p>
        <p>In a ride, use the SOS button if you feel unsafe: it alerts your trusted contacts and our team. Do not send illegal, dangerous or prohibited items by parcel. Drivers must keep their licence, PSV badge, insurance and vehicle documents valid and follow the traffic laws.</p>
      </S>
      <S id="events" t="11. Jamii Events and tickets">
        <p>Organisers are responsible for their events. A ticket is a right to attend under the organiser’s conditions. If an event is cancelled, the organiser must refund ticket holders; when the organiser cancels it in Jamii, the refunds are started for everybody who paid. Reselling tickets is allowed only through Jamii’s resale where the organiser allows it.</p>
      </S>
      <S id="business" t="12. Businesses on Jamii">
        <p>If you use Jamii Business, you confirm that you are allowed to act for the business, that its details are true, and that you will follow the law in what you sell and how you treat customers and staff. You are responsible for your staff’s actions in Jamii, including answering customer chats, giving refunds and using the till.</p>
        <p>Customer information you receive through Jamii (names, phone numbers, chats, orders) may be used only to serve those customers and as the law allows. You must not export it for spam or sell it. For your customers’ data you are a data controller yourself under the Data Protection Act, and you may have to register with the Data Commissioner. Your business app, chat link and pages must not copy another business’s name or brand.</p>
      </S>
      <S id="schools" t="13. Schools and parents">
        <p>Schools add learners, staff and parents, and are responsible for the information they put in (attendance, marks, fees). Parents and guardians see only their own children’s information. Fees paid through Jamii go to the school’s own wallet; fee disputes are between the parent and the school, and we help where we can.</p>
      </S>
      <S id="rules" t="14. Community rules">
        <p>You must not use Jamii to:</p>
        <ul>
          <li>commit fraud or scams, launder money, finance terrorism, or avoid sanctions;</li>
          <li>pretend to be someone else, a business, a school or Jamii;</li>
          <li>harass, threaten, bully, stalk, or share hate speech or content that encourages violence;</li>
          <li>share sexual content involving anyone under 18, or any sexual content without consent;</li>
          <li>sell or advertise illegal goods, drugs, weapons, counterfeit goods or stolen property;</li>
          <li>share other people’s private information or images without their permission;</li>
          <li>send spam, chain messages or unwanted bulk messages, or collect people’s contacts for marketing;</li>
          <li>spread false information that may cause harm, or interfere with elections;</li>
          <li>break, scrape, overload or reverse-engineer the service, or get around its limits or security.</li>
        </ul>
        <p>We may remove content, limit features, freeze money linked to wrongdoing, and report to the authorities where the law requires.</p>
      </S>
      <S id="ip" t="15. Intellectual property">
        <p>The Jamii name, the app names (Ji Chat, Onea, GetGo, Jamii Market, Jamii Live, Jamii Events), logos, designs and software belong to Jamii or its licensors. You may use the apps for their purpose, but you may not copy, sell or build on them without our written permission. Businesses keep the rights in their own names and logos and allow us to show them in Jamii.</p>
      </S>
      <S id="third" t="16. Other companies’ services">
        <p>Some parts of Jamii rely on other companies: Google (sign-in), Reawap (WhatsApp codes), Olefi (payments), mobile networks (mobile money), YouTube, TV and radio stations, map, picture and web-search providers, and the businesses you deal with. Their own terms apply to their part. Web pages shown in search belong to their owners.</p>
      </S>
      <S id="avail" t="17. Availability and changes to the service">
        <p>We work to keep Jamii running all the time, but it may sometimes be slow or unavailable because of maintenance, networks or events outside our control. Calls and messages need an internet connection. We may add, change or remove features; if we remove a paid feature you use, we will tell you in advance and refund any unused prepaid amount.</p>
      </S>
      <S id="liability" t="18. Our responsibility to you">
        <p><b>We do not limit</b> our responsibility for death or injury caused by our carelessness, for fraud or false statements by us, for money we hold for you, for breaking the Data Protection Act, or for anything else that the law does not let us limit. Your rights under the Consumer Protection Act and other Kenyan law stay whole.</p>
        <p>Apart from that, the business, driver, seller, school or person you deal with is responsible for what they sell, do or post. Jamii is responsible for its own part: running the service with reasonable care, holding and releasing money as these terms say, and acting when you report something.</p>
        <p>We are not responsible for a loss caused by events outside our reasonable control, or because you gave your PIN to somebody. For other losses of a <b>business</b> that uses Jamii for its trade, our total responsibility is limited to the fees it paid to Jamii in the 12 months before the claim. This limit is not for people who use Jamii as consumers.</p>
      </S>
      <S id="indemnity" t="19. Your responsibility to us">
        <p>If you break the law or these terms on purpose or by serious carelessness, and Jamii has to pay somebody because of it, you must pay back Jamii’s real and reasonable loss, as far as the law allows. We tell you about the claim first and do not settle it behind your back.</p>
      </S>
      <S id="suspend" t="20. Suspending or closing accounts">
        <p>You can close your account at any time in <Link className="link" to="/safety">Safety & privacy</Link>; take your money out first; if you cannot, tell us and we help you. We may suspend or close an account that breaks these terms, that the law or Olefi requires us to close, or that has not been used for a long time. We tell you why and how to ask a person to look at it again, and first if we can, unless the law or somebody’s safety does not allow it. Money that is yours stays yours. Payment records are kept as the law requires even after an account is closed.</p>
      </S>
      <S id="complaints" t="21. Complaints and disputes">
        <p>Tell us through <Link className="link" to="/support">Help & support</Link>. If you have no account, use the <Link className="link" to="/legal/ask">legal request form</Link>. We aim to reply within 2 working days and to settle complaints within 14 days. If you are not satisfied with a payment complaint you may take it to the Central Bank of Kenya; for personal data, to the Office of the Data Protection Commissioner; for consumer matters, to the Competition Authority of Kenya. You may also go to court, including the Small Claims Court, at any time. You never have to use arbitration or mediation unless you agree to it after the dispute has started.</p>
      </S>
      <S id="law" t="22. Law and courts">
        <p>These terms are governed by the laws of Kenya. The courts of Kenya decide any dispute that is not resolved as in section 21. If you live in another country and its law gives you, as a consumer, protection or a court at home that cannot be taken away by agreement, you keep it.</p>
        <p>Jamii is made for people in Kenya. If one part of these terms is not valid, the rest stays.</p>
      </S>
      <S id="changes" t="23. Changes to these terms">
        <p>We may update these terms when the service or the law changes. We will tell you in the app at least 14 days before important changes take effect (sooner if the law or safety requires). We ask you to agree again before you pay. What you bought before stays under the terms of that day. If you do not agree, you may close your account and take your money out.</p>
      </S>
      <S id="contact" t="24. Contact us">
        <p>Use <Link className="link" to="/support">Help & support</Link> in the app, the <Link className="link" to="/legal/ask">legal request form</Link> (no account needed), or the <Link className="link" to="/security">Security</Link> page to report a security problem. Our details are on <Link className="link" to="/company">Who runs Jamii</Link>.</p>
      </S>
      <S id="bookings" t="25. Bookings">
        <p>With <b>Bookings</b> you book rooms, tables, trips, cars, classes, halls, services, meetings with professionals and new products from businesses on Jamii. The booking is between you and the business. Jamii takes the payment, holds it, and helps when something goes wrong. You tick that you agree to the terms before every booking.</p>
        <ul>{(book.data?.rule || ['The cancelling rule is shown before you book.']).map((x) => <li key={x}>{x}</li>)}<li>If the business cancels, or the service does not happen, all your money comes back.</li><li>If you do not come, it counts as cancelling in the last hours.</li><li>The rule you saw when you booked stays the rule for that booking, even if we change it later.</li></ul>
        {book.data?.terms && <p style={{ whiteSpace: 'pre-wrap' }}>{book.data.terms}</p>}
        <p><b>Homes and land:</b> Jamii only books the viewing and takes no payment. Never pay a deposit or rent before you have seen the place and checked who owns it. <b>New products:</b> you pay a deposit now and the rest when the product is ready; if it does not come, the deposit comes back. <b>Health:</b> bookings are not for emergencies. In an emergency call 999 or 112.</p>
        <p>What is marked <b>Example</b> is there to show how Bookings works. It is not a real business and no money moves.</p>
      </S>
      <p className="small muted center">See also the <Link className="link" to="/privacy">Privacy notice</Link>.</p>
    </Page>
  );
}

/** What we do, with what, why we may (Data Protection Act, section 30; GDPR, article 6), and for how long. */
const USES = [
  ['Your account and signing in', 'Name, phone number, Google email, PIN (kept scrambled), your devices', 'To carry out our agreement with you', 'Until you delete your account. The phone number stays, see below'],
  ['Payments, receipts, holding money and refunds', 'Who paid whom, how much, when, phone number', 'Our agreement, and our legal duty to keep money records', 'As long as tax and anti-money-laundering law ask, up to 7 years'],
  ['Checking who you are (only if you ask for the tick or open a business)', 'ID number, ID photos, business papers', 'Your consent for the tick; our legal duty for businesses', 'ID photos are deleted when we answer. We keep your name and a hidden number like 1*****78. Business papers stay while the business is open'],
  ['Ji Chat and calls', 'Messages and files, who is in a chat, when you were online, who called whom and how long', 'Our agreement', 'Chats until they are deleted or their timer ends. Call records 2 years. Sound and video of calls are not kept'],
  ['Contacts you add', 'Names, numbers and emails you choose to add', 'Our agreement. Add only people who would not mind', 'Until you delete them'],
  ['Rides, parcels and deliveries', 'Where you are while it is on, addresses, driver papers', 'Our agreement', 'With the trip record. Live place only during the trip'],
  ['Orders, bookings, tickets', 'What, when, for whom, and what you write for the business', 'Our agreement', 'With the payment record'],
  ['What you post', 'Posts, pictures, comments, reviews', 'Our agreement', 'Until you delete it'],
  ['Choosing what you see (CBI)', 'What you open, watch, save and hide, and what you picked', 'Our fair interest in showing things you like. You can clear it any time', 'Older things count less and less. Cleared when you delete your account'],
  ['Adverts that fit you', 'The same, and your town', 'Only your consent. Off until you switch it on', 'Until you switch it off'],
  ['Offers from a business', 'Your contact with that business', 'Only if you tapped Get offers', 'Until you tap Stop offers'],
  ['Safety: SOS, blocking, reports, fraud', 'Your trusted contact, reports, and the last messages of a chat that somebody reports', 'Our fair interest and our legal duty to keep people safe', 'As long as the case needs'],
  ['Errors', 'The page and what went wrong, without your name or number', 'Our fair interest in a service that works', 'Until solved and cleared'],
];
const GETS = [
  ['The person, shop, driver, school or business you deal with', 'What they need to serve you', 'Kenya, mostly'],
  ['Convex', 'Keeps our database and files', 'Ireland (EU)'], ['Google Cloud', 'Runs our website', 'Belgium (EU)'], ['Google', 'Signing in with your Google account', 'EU, USA and other countries'],
  ['Olefi, and Safaricom, Airtel and Telkom', 'Payments: phone number, amount', 'Kenya'], ['Reawap and WhatsApp', 'Your number and the code or notice we send', 'Kenya and other countries'],
  ['The makers of your browser', 'Delivering notifications, if you switched them on', 'EU, USA and other countries'], ['YouTube and TV and radio stations', 'Your internet address, when you play their video or radio', 'Many countries'],
  ['OpenStreetMap', 'The place on the map, when you ask for the map', 'EU'], ['NVIDIA or Anthropic (Quick AI)', 'What you write to Quick AI. If you ask it about your own things, such as your balance, orders or chats, it gets those too, and they can hold names and numbers. Nothing goes there if you do not use Quick AI', 'USA'],
  ['Brave or Google search', 'The words you look for on the web, not who you are', 'USA'], ['Cloudflare', 'Helps a call connect when your network blocks it, when this is switched on', 'Many countries'],
  ['Police, courts and authorities', 'Only when the law requires it. We ask for the written order', 'Kenya'],
];
const Table = ({ rows, heads }) => <div className="lg-t">{rows.map((r) => <div key={r[0]}><b>{r[0]}</b>{r.slice(1).map((x, i) => <span key={i} style={{ display: 'block' }}><small style={{ display: 'inline' }}>{`${heads[i]}: `}</small>{x}</span>)}</div>)}</div>;
const PRIV = [['who', 'Who is responsible'], ['uses', 'What we use, why, and for how long'], ['gets', 'Who gets it, and in which country'], ['rights', 'Your rights'], ['delete', 'When you delete your account'], ['sensitive', 'Health, children and other sensitive things'], ['machine', 'What computers decide'], ['safe', 'How we protect it'], ['abroad', 'If you are in Europe, the UK or another country'], ['change', 'Changes']];

export function Privacy() {
  const { user } = useAuth(), c = useCompany().data, { hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash]);
  return (
    <Page title="Privacy notice" subtitle={`Updated ${UPDATED}`} back={-1} nav={!!user} icons={false}>
      <TestNote c={c} />
      <section className="card legal-sec"><h2>In short</h2><ul>
        <li>We do not sell your data.</li><li>We do not read your private chats or calls, and never use them for adverts. Quick AI looks into your chats only when you ask it to. We look at messages only when somebody in the chat reports it, the law requires it, or a life is in danger.</li>
        <li>Adverts do not follow what you like unless you say yes.</li><li>You can see, correct, download and delete your data.</li></ul></section>
      <Toc items={PRIV} />
      <S id="who" t="1. Who is responsible">
        <p>{c?.name ? <><b>{c.name}</b>{c.address && `, ${c.address}`}</> : 'Jamii, run from Kenya,'} decides how your data is used in Jamii and all its apps (the “data controller”). Contact for data: {c?.data_person ? `${c.data_person}, ` : ''}{c?.data_email || c?.email || <Link className="link" to="/legal/ask?kind=see">our request form</Link>}. Our details are on <Link className="link" to="/company">Who runs Jamii</Link>.{c?.odpc_no && ` We are registered with the Data Commissioner: ${c.odpc_no}.`}</p>
        <p>A business, school or organiser you deal with is responsible itself for what it does with the data it gets from you. This notice follows the Data Protection Act, 2019 of Kenya.</p>
      </S>
      <S id="uses" t="2. What we use, why, and for how long"><p>You must give us your name, phone number and Google account to have an account; the rest is needed only for the part you use. Without it that part does not work.</p>
        <Table rows={USES} heads={['What', 'Why we may', 'How long']} /></S>
      <S id="gets" t="3. Who gets it, and in which country"><p>Only these, and only what they need:</p><Table rows={GETS} heads={['What for', 'Where']} />
        <p>So some of your data leaves Kenya. We send it because we need it to give you the service you asked for, and our main computers stand in the European Union, which has its own strict data law. If you ask, we tell you more about how a transfer is protected.</p></S>
      <S id="rights" t="4. Your rights"><ul>
        <li><b>Know and see:</b> ask what we have about you, and get a copy. We answer within 7 days, free.</li><li><b>Correct</b> what is wrong, and <b>delete</b> what we no longer may keep: within 14 days.</li>
        <li><b>Say no or stop:</b> to adverts always, and to other uses. You can take back a consent at any time, as easily as you gave it.</li><li><b>Take it with you</b> to another service: within 30 days.</li>
        <li><b>Complain:</b> to us, and to the <a className="link" href="https://www.odpc.go.ke" target="_blank" rel="noopener noreferrer">Office of the Data Protection Commissioner</a>. You do not have to ask us first.</li></ul>
        <p>With an account: <Link className="link" to="/safety">Safety & privacy</Link> lets you download the main part of your data and delete your account, and <Link className="link" to="/cbi">What CBI knows</Link> shows and clears what we learned. For everything else, or without an account: <Link className="link" to="/legal/ask?kind=see">send a request</Link>. We may ask you to show who you are.</p></S>
      <S id="delete" t="5. When you delete your account"><p><b>Gone at once:</b> your name, email, photo, devices, drafts, contacts, what CBI learned, and what is in your Chat Mail.</p>
        <p><b>Stays:</b> your phone number, so that nobody can quietly take over old records; payment records, because of the law; and posts, reviews and messages you sent to others, now under “Deleted user”. Delete those first if you do not want them to stay, or <Link className="link" to="/legal/ask?kind=erase">ask us to delete them</Link>.</p></S>
      <S id="sensitive" t="6. Health, children and other sensitive things"><ul>
        <li><b>Children:</b> you must be 18 to have an account. A child uses Jamii only through a parent or guardian, who agrees for the child, or a school that has the parent’s consent. We make no advert profile of a child. If a child has an account, tell us and we close it.</li>
        <li><b>Health:</b> if you write something about your health to a doctor, a school or a tour guide, it goes to them only, because you chose to.</li>
        <li><b>Religion, politics, health:</b> CBI does not learn these from what you watch. If you pick such a subject yourself, it is used only for your feed, never for adverts.</li>
        <li><b>Fingerprint and face:</b> they stay in your phone. Jamii only hears yes or no.</li></ul></S>
      <S id="machine" t="7. What computers decide"><p>A computer chooses the order of your feed and which adverts you see, and can stop a payment that looks like fraud. If a computer’s result matters to you, you can ask for the reason and for a person to look at it again: <Link className="link" to="/legal/ask?kind=stop">write to us</Link>.</p></S>
      <S id="safe" t="8. How we protect it"><p>Everything travels over an encrypted connection, PINs are kept scrambled, and only the people who run Jamii can open its admin pages. Ji Chat is not end-to-end encrypted. No system is perfectly safe. If data gets into wrong hands and could harm you, we tell the Data Commissioner within 72 hours after we find out, and you as soon as we can, with what you should do.</p></S>
      <S id="abroad" t="9. If you are in Europe, the UK or another country"><p>Jamii is made for people in Kenya. Where the European or UK data law (GDPR) still covers you, you have its rights too: to see, correct, delete, limit, move and object, and to complain to the data authority where you live. The reasons we may use your data are those in part 2.</p></S>
      <S id="change" t="10. Changes"><p>If we want to use your data in a new way, we tell you in the app first, and ask when the law says we must. What is kept on your phone is on <Link className="link" to="/cookies">Cookies and videos</Link>.</p></S>
      <p className="small muted center">See also the <Link className="link" to="/terms">Terms and Conditions</Link> and <Link className="link" to="/legal">all legal pages</Link>.</p>
    </Page>
  );
}
