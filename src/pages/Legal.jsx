/**
 * Terms and Conditions and Privacy notice for Jamii and every app in the family (Jamii, Ji Chat, Onea, GetGo,
 * Jamii Market, Jamii Live, Jamii Events, Jamii Business, Jamii School, and business and school apps).
 * Plain-language drafts: have a Kenyan advocate review them before launch, and update UPDATED when they change.
 * Public pages (no sign-in) so app stores, payment partners and the ODPC can open them.
 */
import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { Page, useAsync } from '../components/ui.jsx';

/** When the terms change, change TERMS_DAY in lib/agreed.js too: then everybody is asked again. */
const UPDATED = '31 December 2026';
const S = ({ id, t, children }) => <section className="card legal-sec" id={id}><h3>{t}</h3>{children}</section>;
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
  const { user } = useAuth(), book = useAsync(() => api('/book/rules'), []), { hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash, book.loading]);
  return (
    <Page title="Terms and Conditions" subtitle={`Updated ${UPDATED}`} back={-1} nav={!!user} icons={false}>
      <Toc items={TERMS} />
      <S id="about" t="1. About these terms">
        <p>These Terms and Conditions are an agreement between you and Jamii. They apply when you open, install or use Jamii or any app in the Jamii family, on the web or on your home screen. By creating an account or using the service you agree to them. If you do not agree, do not use Jamii.</p>
        <p>Some parts have extra rules (for example a business’s own refund policy, an event’s ticket conditions or a school’s fee rules). Those rules are shown before you agree to them and apply together with these terms. If they conflict, these terms apply unless the law says otherwise.</p>
      </S>
      <S id="who" t="2. Who we are">
        <p>Jamii is a technology platform run by Jamii, a company registered in Kenya (“Jamii”, “we”, “us”). We are not a bank, and money in Jamii does not earn interest. <b>Jamii Wallet</b>, <b>Jamii Pay (JiPay)</b> and <b>JamiiTap (JiTap)</b> are names of Jamii services. Payments are carried by <b>Olefi</b>, our payment service provider. The money of all Jamii Wallets is kept together in one Jamii collection account with Olefi, and Jamii keeps the record of how much belongs to each person and business. Mobile money (M-Pesa, Airtel Money, T-Kash) is provided by the mobile network operators under their own terms.</p>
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
        <p>You can pay from your Jamii Wallet or by mobile money. Before you approve a payment we show who you are paying, the amount and any fee. Payments you approve with your PIN cannot normally be reversed by Jamii; contact the person or business you paid, or use the dispute steps in section 6.</p>
        <p>Money you send in Ji Chat comes from your Jamii Wallet, always needs your PIN, and goes to the person you chose. Check the name before you approve. Limits for each payment and each day apply and are shown in Settings. Fees for businesses are in their Jamii Business plan. We may change fees with at least 14 days’ notice in the app; the fee shown when you approve is the one that applies.</p>
        <p>We may refuse, delay or reverse a payment that looks like fraud, breaks the law or these terms, or that Olefi or the authorities ask us to stop.</p>
      </S>
      <S id="escrow" t="6. Escrow, refunds and disputes">
        <p>For Jamii Market orders, auctions, GetGo rides and parcels, and some tickets, your money is held safely (escrow) and released to the seller, driver or business when you confirm, or automatically after the time shown, unless you raise a problem first. If the order, trip or event is cancelled as these terms or the seller’s policy allow, the money comes back to you.</p>
        <p>To raise a problem, open the order, trip or receipt and tap <b>Report a problem</b>, or contact Help & support, within the time shown (usually 24 to 48 hours after delivery or the trip). We look at what both sides send us and decide how the held money is released. Our decision on held money is final for the platform, but it does not stop you from using your other legal rights.</p>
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
        <p>You own what you post on Onea, Jamii Live, Ji Chat channels and anywhere else in Jamii. You give Jamii a non-exclusive, worldwide, royalty-free licence to host, show, share within the app, and promote your public content in Jamii, for as long as it stays on Jamii. You confirm that you have the right to post it, including the music, images and people in it.</p>
        <p>Stories and status updates disappear after 24 hours. Adverts and boosted posts must follow our advert rules and are reviewed before they show. We may remove content, limit how far it spreads, or turn off features for accounts that break these terms. You can appeal from the notice we send you.</p>
        <p>Live TV and radio channels are links to the broadcasters’ own streams, shown with their permission or under their public terms.</p>
      </S>
      <S id="market" t="9. Jamii Market: buying and selling">
        <p>Sellers are responsible for their listings, prices, stock, delivery and for following consumer law. Listings must be true, legal and for goods or services the seller can supply. Buyers must pay through Jamii; paying outside the app removes the escrow protection.</p>
        <p>Auctions: a bid is a promise to buy. The winning bidder must pay within the time shown or may lose their deposit as the auction rules say. Sellers must not bid on their own lots.</p>
      </S>
      <S id="getgo" t="10. GetGo: travel, rides and parcels">
        <p>Bus, matatu, train, ferry and flight operators, drivers and couriers are <b>independent businesses</b> responsible for the trip or delivery. Jamii checks drivers’ identity and licence, but does not employ them. Fares are shown before you book; the operator’s cancellation and luggage rules apply to tickets.</p>
        <p>In a ride, use the SOS button if you feel unsafe: it alerts your trusted contacts and our team. Do not send illegal, dangerous or prohibited items by parcel. Drivers must keep their licence, PSV badge, insurance and vehicle documents valid and follow the traffic laws.</p>
      </S>
      <S id="events" t="11. Jamii Events and tickets">
        <p>Organisers are responsible for their events. A ticket is a right to attend under the organiser’s conditions. If an event is cancelled, the organiser must refund ticket holders; money held by Jamii for that event is returned to buyers. Reselling tickets is allowed only through Jamii’s resale where the organiser allows it.</p>
      </S>
      <S id="business" t="12. Businesses on Jamii">
        <p>If you use Jamii Business, you confirm that you are allowed to act for the business, that its details are true, and that you will follow the law in what you sell and how you treat customers and staff. You are responsible for your staff’s actions in Jamii, including answering customer chats, giving refunds and using the till.</p>
        <p>Customer information you receive through Jamii (names, phone numbers, chats, orders) may be used only to serve those customers and as the law allows. You must not export it for spam or sell it. Your business app, chat link and pages must not copy another business’s name or brand.</p>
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
        <p>Some parts of Jamii rely on other companies: Google (sign-in), Reawap (WhatsApp codes), Olefi (payments), mobile networks (mobile money), map, streaming and web-search providers, and the businesses you deal with. Their own terms apply to their part. Web pages shown in search belong to their owners.</p>
      </S>
      <S id="avail" t="17. Availability and changes to the service">
        <p>We work to keep Jamii running all the time, but it may sometimes be slow or unavailable because of maintenance, networks or events outside our control. Calls and messages need an internet connection. We may add, change or remove features; if we remove a paid feature you use, we will tell you in advance and refund any unused prepaid amount.</p>
      </S>
      <S id="liability" t="18. Our responsibility to you">
        <p>Nothing in these terms limits rights you have under the Consumer Protection Act or other Kenyan law that cannot be excluded. Subject to that, Jamii is not responsible for the goods, services, trips, events or content of businesses, drivers, sellers, schools or other users, or for losses caused by your PIN or device being used by someone you allowed, or by events outside our reasonable control. Where we are responsible, our total liability for any claim is limited to the fees you paid Jamii in the 12 months before the claim, except for money we hold for you, which we will always return as these terms say.</p>
      </S>
      <S id="indemnity" t="19. Your responsibility to us">
        <p>If you break these terms or the law and someone makes a claim against Jamii because of it, you agree to cover Jamii’s reasonable costs of that claim.</p>
      </S>
      <S id="suspend" t="20. Suspending or closing accounts">
        <p>You can close your account at any time in <Link className="link" to="/safety">Safety & privacy</Link>; money in your wallet is paid out to you first. We may suspend or close an account that breaks these terms, that the law or Olefi requires us to close, or that has not been used for a long time (after notice). Payment records are kept as the law requires even after an account is closed.</p>
      </S>
      <S id="complaints" t="21. Complaints and disputes">
        <p>Tell us through <Link className="link" to="/support">Help & support</Link>. We reply within 2 working days and aim to resolve payment complaints within 14 days. If you are not satisfied with a payment complaint you may take it to the Central Bank of Kenya; for personal data, to the Office of the Data Protection Commissioner; for consumer matters, to the Competition Authority of Kenya. You may also go to court or agree with us to use mediation.</p>
      </S>
      <S id="law" t="22. Law and courts">
        <p>These terms are governed by the laws of Kenya. The courts of Kenya decide any dispute that is not resolved as in section 21.</p>
      </S>
      <S id="changes" t="23. Changes to these terms">
        <p>We may update these terms when the service or the law changes. We will tell you in the app at least 14 days before important changes take effect (sooner if the law or safety requires). If you keep using Jamii after that, the new terms apply. If you do not agree, you may close your account.</p>
      </S>
      <S id="contact" t="24. Contact us">
        <p>Use <Link className="link" to="/support">Help & support</Link> in the app, or see the <Link className="link" to="/security">Security</Link> page to report a security problem.</p>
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

export function Privacy() {
  const { user } = useAuth();
  return (
    <Page title="Privacy notice" subtitle={`Updated ${UPDATED}`} back={-1} nav={!!user} icons={false}>
      <S t="Who is responsible">
        <p>Jamii is the data controller for your Jamii account and the apps in the family. Businesses and schools you deal with are responsible for how they use the information they receive from you. This notice follows the Data Protection Act, 2019.</p>
      </S>
      <S t="What we collect">
        <p>Your name, phone number, the email of your Google account, your ID number and ID photos if you ask for the verified tick (the photos are deleted when we answer; we keep your name and a hidden number like 1*****78; papers of a business are kept), photo if you add one, your payments and receipts, orders, tickets, rides and deliveries, and — while you use rides, parcels or Drive — your location. Drivers also give licence, vehicle and plate details.</p>
        <p><b>Ji Chat:</b> your messages and the files you send, the chats and groups you are in, reactions and votes, whether messages were delivered and read, when you were last online (you choose who sees it), your “about” line, the contacts you choose to check (only to find who is on Jamii; we do not keep your phone book), and call records (who, when, how long — not the sound or video; if a person records a call after everybody in it agreed, the file is only on their own phone).</p>
        <p><b>Devices:</b> the kind of browser and phone you use, and a push address if you switch notifications on.</p>
      </S>
      <S t="Why we use it">
        <p>To run your account, payments and chats; deliver messages and calls to your devices; match rides and deliveries; keep you safe (SOS, trusted contacts, blocking and reports); stop fraud and abuse; meet our legal duties; and show you things you may like. We do not sell your data and we do not use the content of your private chats for adverts.</p>
      </S>
      <S t="Who we share it with">
        <p>Olefi and the mobile networks (payments), Google (sign-in), Reawap and WhatsApp (codes only), push services of your browser (Google, Apple, Mozilla, Microsoft) to deliver notifications, call relay servers when your network blocks direct calls, the driver, shop, school or business you deal with (only what they need), and authorities when the law requires.</p>
      </S>
      <S t="Location">
        <p>Riders share location while booking and on a trip. Drivers share location only while online. In Ji Chat your location is shared only when you send it, and live location stops at the time you choose. You can turn location off in your phone settings.</p>
      </S>
      <S t="How long we keep it">
        <p>Payment records are kept for 7 years as the law requires. Chats stay until you or the other people delete them, or until their disappearing timer ends. Call records are kept for 2 years. Other data is deleted or made anonymous when you delete your account.</p>
      </S>
      <S t="Your choices and rights">
        <p>In Ji Chat settings you choose who sees your last seen, photo and read receipts, who can add you to groups and who can call you. You can block people and delete messages for yourself or, within 2 days, for everyone.</p>
        <p>You can see, correct, download or delete your data, and object to marketing. Go to <Link className="link" to="/safety">Safety & privacy</Link>, or contact <Link className="link" to="/support">Help & support</Link>. You may complain to the Office of the Data Protection Commissioner (ODPC).</p>
      </S>
      <S t="Children">
        <p>Children use Jamii only through a parent or guardian (Pay-for-me). Schools add learners with parent consent.</p>
      </S>
      <p className="small muted center">See also the <Link className="link" to="/terms">Terms and Conditions</Link>.</p>
    </Page>
  );
}