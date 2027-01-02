import { useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { useAuth } from './auth.jsx';
import { AppHead, AppHome } from './appmode.jsx';
import { InstallFromLink } from './components/AppCentre.jsx';
import JamiiChatHome, { ChatInfo, ChatSettings, ChatWith, CommunityPage, JoinChat, NewThing, Starred } from './pages/jamiichat/Home.jsx';
import ChatMail, { MailAdmin, MailCompose, MailRead, MailSettings } from './pages/jamiichat/Mail.jsx';
import { CallsAdmin, PhoneCall } from './pages/jamiichat/Phone.jsx';
import ChatRoomNew from './pages/jamiichat/Room.jsx';
import CallScreen, { IncomingCall, MeetLink, SaveRecording } from './pages/jamiichat/Call.jsx';
import { BizChatSettings, BizInbox } from './pages/jamiichat/Biz.jsx';
import QuickAI from './pages/ai/QuickAI.jsx';
import Calls, { DialLink } from './pages/jamiichat/Calls.jsx';
import ChatFab from './pages/jamiichat/ChatFab.jsx';
import UploadBar from './components/UploadBar.jsx';
import JamiiStore, { JamiiStoreApp } from './pages/JamiiStore.jsx';
import NetiplayHome, { NetiplayBrowse, NetiplayDownloads, NetiplayList } from './pages/netiplay/Home.jsx';
import NetiplayTitle from './pages/netiplay/Title.jsx';
import NetiplayWatch from './pages/netiplay/Watch.jsx';
import NetiplayStudio from './pages/netiplay/Studio.jsx';
import Studio from './pages/ai/Studio.jsx';

import Home from './pages/Home.jsx';
import PosterLink from './pages/PosterLink.jsx';
import Receipt from './pages/Receipt.jsx';
import MyHome, { CbiPage, ClipPage } from './pages/MyHome.jsx';
import WhyHost from './components/Why.jsx';
import CbiAdmin from './pages/admin/Cbi.jsx';
import { ClipHost } from './home/blocks.jsx';
import StartPageHost from './components/StartPage.jsx';
import ReportHost from './components/Report.jsx';
import Moderation from './pages/Moderation.jsx';
import ErrorsPage from './pages/admin/Errors.jsx';
import FloatTv from './components/FloatTv.jsx';
import { InstallFloat } from './components/Install.jsx';
import SignInSheet, { loginTo } from './components/SignIn.jsx';
import { Btn, OfflineBar, Page } from './components/ui.jsx';
import { OwnerGate } from './components/OwnerMode.jsx';
import OwnerHome, { OwnerAccount } from './pages/Owner.jsx';
import Login from './pages/Login.jsx';
import Settings from './pages/Settings.jsx';
import TicketVerify from './pages/TicketVerify.jsx';
import NfcLanding from './pages/NfcLanding.jsx';

import ClientHome from './pages/client/ClientHome.jsx';
import ClientActivity from './pages/client/ClientActivity.jsx';

import Accounts, { AccountSwitch, AccountsAdmin, Setup } from './pages/Accounts.jsx';
import MerchantHome, { FillWallet } from './pages/merchant/MerchantHome.jsx';
import SessionNew from './pages/merchant/SessionNew.jsx';
import SessionDetail from './pages/merchant/SessionDetail.jsx';
import Collect from './pages/merchant/Collect.jsx';
import GateVerify from './pages/merchant/GateVerify.jsx';
import SessionReport from './pages/merchant/SessionReport.jsx';
import { PayCode } from './components/GetPaid.jsx';
import Team, { TeamRoles, TeamActivity, BusinessSetup } from './pages/merchant/Team.jsx';
import { OfferBanner, OfferPage } from './components/StaffOffers.jsx';
import Portal from './pages/Portal.jsx';
import { InstHome, People, Person, Classes, Timetable, Lessons, Shifts, Fees, Cashbook, Gate as InstGate, Canteen, Exams, Updates, IdCards } from './pages/inst/Inst.jsx';
import MerchantPayouts from './pages/merchant/MerchantPayouts.jsx';

import AgentApply from './pages/agent/AgentApply.jsx';
import AgentHome from './pages/agent/AgentHome.jsx';
import AgentRegister from './pages/agent/AgentRegister.jsx';
import AgentSwap from './pages/agent/AgentSwap.jsx';

import AdminHome, { FeedManager } from './pages/admin/AdminHome.jsx';
import AdminPrintCards from './pages/admin/AdminPrintCards.jsx';
import AdminCompletion from './pages/admin/AdminCompletion.jsx';
import MediaAdmin from './pages/admin/MediaAdmin.jsx';
import LeadersAdmin, { SoundsAdmin } from './pages/admin/LeadersAdmin.jsx';
import { MediaHouses, ControlRoom, MediaHousesAdmin } from './pages/Media.jsx';
import PayPage from './pages/pay/PayPage.jsx';
import RepeatApprove from './pages/pay/RepeatApprove.jsx';
import Family, { PayForInvite } from './pages/client/Family.jsx';
import MerchantTill from './pages/merchant/MerchantTill.jsx';
import MerchantLinks from './pages/merchant/MerchantLinks.jsx';
import MerchantRepeat from './pages/merchant/MerchantRepeat.jsx';
import MerchantPromos from './pages/merchant/MerchantPromos.jsx';
import MerchantVehicles from './pages/merchant/MerchantVehicles.jsx';
import MerchantPrinter from './pages/merchant/MerchantPrinter.jsx';
import MerchantReviews from './pages/merchant/MerchantReviews.jsx';
import { TravelHome, TripPage, OperatorPage, MyTrips, TicketPage as TravelTicket, TravelManage, GetGoStays } from './pages/Travel.jsx';
import ParcelHome, { ParcelTrack as ParcelJob } from './pages/ParcelHome.jsx';
import TravelRides, { RideTrack, TripShared } from './pages/TravelRides.jsx';
import Drive, { DriveHistory, AdminDrivers } from './pages/Drive.jsx';
import { MyOrders, OrderPage, StoreReceipts } from './pages/MarketOrders.jsx';
import { BizGallery, CategoryDashboard } from './pages/merchant/BizGallery.jsx';
import { RollCall, GateDesk, Exeats, Admissions, LiveDesk } from './pages/inst/InstMore.jsx';
import { PortalApply, PortalStudent } from './pages/Portal.jsx';
import MerchantIntegrations from './pages/merchant/MerchantIntegrations.jsx';
import ParkingLot from './pages/merchant/ParkingLot.jsx';
import CountyHome from './pages/county/CountyHome.jsx';
import CountyEnforce from './pages/county/CountyEnforce.jsx';
import Wallet from './pages/client/Wallet.jsx';
import WalletHome from './pages/client/WalletHome.jsx';
import { QrFull, ScanToPay, Bills, Collect as CollectMoney } from './pages/client/Home5.jsx';
import { BrandHome, BusinessWallet, BusinessBills, AdminBusinesses, AdminBusiness } from './pages/v5/Business5.jsx';
import Erp from './pages/erp/Erp.jsx';
import { LegalGate, LegalPage, Support, AccountSecurity, More, MapPage, Compare, BizMore, ErpPlus, AdminV6, PriceCheck, ScanAndGo, SupplierPortal, PumpPay, PlanTrack, RevenueBoard, ParentView, BusTrack, RegisterEvent, ParcelTrack, Developers, SecurityPage, StickerInfo, Roadshow } from './pages/v6/V6.jsx';
import Pos from './pages/erp/Pos.jsx';
import { CustomerDisplay } from './pages/erp/PosOffline.jsx';
import { Floor, BillScreen, Station, BillsSetup, BillsReport, TableGuest, BillGuest, EndOfDay } from './pages/bills/Bills.jsx';
import Store, { OrderTrack } from './pages/erp/Store.jsx';
import Safety, { Statement } from './pages/client/Safety.jsx';
import Shop, { Kitchen } from './pages/merchant/Shop.jsx';
import Business, { Analytics } from './pages/merchant/Business.jsx';
import Billing from './pages/merchant/Billing.jsx';
import Transport from './pages/merchant/Transport.jsx';
import Kit from './pages/merchant/Kit.jsx';
import { PrintTickets } from './pages/merchant/EventsPlus.jsx';
import CountyPlus from './pages/county/CountyPlus.jsx';
import AgentGrowth, { Training } from './pages/agent/AgentGrowth.jsx';
import AdminPlatform from './pages/admin/AdminPlatform.jsx';
import Dashboards from './pages/admin/Dashboards.jsx';
import OlefiAdmin, { PayRecordOne } from './pages/admin/Olefi.jsx';
import { AccountChoice, AdminApplications, AdminApplication, BusinessPapers } from './pages/Join.jsx';
import { EventsHome, EventForm, EventPage, MyCalendar } from './pages/Events.jsx';
import { ChatList, ChatRoom, Notifications } from './pages/Chats.jsx';
import { MarketHome, MarketBrowse, ItemPage, ShopPage, Cart, MyShops, ShopManage, Auctions, AdminGlance } from './pages/Market.jsx';
import { ProfilesHome, ProfileView, ProfileEdit, JobsList, JobPage } from './pages/Profiles.jsx';
import { MyEvents, TicketPage, MyEventTicket, GroupPay, Gate } from './pages/Tickets.jsx';
import SearchPage, { CommandBar } from './pages/Search.jsx';
import Hub from './pages/Hub.jsx';
import { AdminCentre } from './pages/admin/AdminMore.jsx';
// Batches 5–16
import Tools from './pages/plus/Tools.jsx';
import { RecoverPage } from './pages/plus/Account.jsx';
import { TimetableVersions } from './pages/plus/School.jsx';
import { StockTools, StockTake } from './pages/plus/Stock.jsx';
import { MarketReturns, MarketRecent, SellerQuestions } from './pages/plus/Market.jsx';
import { TripPlans, TripPlan, SharedTrip, SavedPlaces } from './pages/plus/Travel.jsx';
import { Collections, CollectionPage, MyJobs } from './pages/plus/Social.jsx';
import { ChatReminders } from './pages/plus/Chat.jsx';
import { ContinueWatching, StationHealth } from './pages/plus/Watch.jsx';
import { AiTools, AiProject } from './pages/plus/Ai.jsx';
import { FieldWork, Services, ServiceRequest, ServiceDesk, EventInvites, Rsvp } from './pages/plus/Field.jsx';
import { Cloud, CloudLink } from './pages/plus/Cloud.jsx';
import { Automation } from './pages/plus/Automation.jsx';
import { Spaces, SpacePage } from './pages/plus/Spaces.jsx';
import { Modules, ModulePage } from './pages/plus/Modules.jsx';
import { Activity, AdminTools } from './pages/plus/Admin.jsx';
import { Terms, Privacy } from './pages/Legal.jsx';
import { Accessibility, Company, Cookies, Copyright, LegalAdmin, LegalAsk, LegalHome, Refunds } from './pages/LegalMore.jsx';
import { Cover, Farmer, CoopDesk, Credit, CreditReport, PilotAdmin, PilotPublic, TeamRides, AdminPartners } from './pages/V18.jsx';
import SocialHome, { SocialPerson, SocialPost, SocialReels, SocialPeople, SocialGroups, SocialGroup, SocialPages, SocialSaved, SocialTag, SocialAds, SocialStudio } from './pages/SocialHome.jsx';
import { LiveHome, LiveStation, LiveAll, LiveSwipe, StationDesk, LiveWatch, LiveVideo, LiveStudio, LivePost, LiveCreator, Following, VideosBrowse } from './pages/Live.jsx';
import Leaders from './pages/Leaders.jsx';
import './pages/services/services.css';
import Pros, { ProPage, MyBookings, Practice } from './pages/services/Pros.jsx';
import MyAds, { NewAd, AllAds, StationAds, AdsAdmin, Endorse } from './pages/services/Adverts.jsx';
import { TermsGate } from './components/Agree.jsx';
import { ConsentBar } from './components/Consent.jsx';
import Explore, { Category, SearchPage as BookSearch, Saved as BookSaved } from './pages/bookings/Explore.jsx';
import { ItemPage as BookItem, BusinessPage as BookBusiness } from './pages/bookings/Item.jsx';
import BookMine from './pages/bookings/Mine.jsx';
import BookDesk, { BookAdmin } from './pages/bookings/Desk.jsx';
import News, { StoryPage, NewsDesk, AirSheet, Podcasts, PressAdmin } from './pages/services/News.jsx';
import Sim, { SimAdmin, SimCare } from './pages/Sim.jsx';
import GetNumber from './pages/jamiichat/GetNumber.jsx';
import Numbers, { CallMenu, LeaveMessage } from './pages/jamiichat/Numbers.jsx';
import BizMessages from './pages/merchant/Messages.jsx';
import Sounds, { SoundPage } from './pages/Sounds.jsx';
import ProgrammeGuide from './pages/ProgrammeGuide.jsx';
import {
  InvoicePay, BookPage, TrackPage, RiderPage, QueuePage, QueueDisplay, HarambeePage, EventsDirectory, ResalePage, WatchPage,
  PermitVerify, CitizenReport, AskPage, AccountLookup, SeasonTicketPage, StatusPage, CardDone,
} from './pages/pay/PublicPlus.jsx';
import { ZonePay, SeasonPay, StickerCheck, PenaltyPay, LotPay, ValidatorPage, OfficerBadge } from './pages/pay/PublicPages.jsx';

/** Old addresses (links in WhatsApp, posters and saved bookmarks) open the same screen at its new address. */
function Moved({ from, to }) {
  const loc = useLocation();
  return <Navigate to={to + loc.pathname.slice(from.length) + loc.search + loc.hash} replace />;
}

/** Nobody is left on an empty page, or thrown to Home without a word: what happened, a search, and the places people usually want. */
function Lost({ title = 'Page not found', text = 'The link is old, or a letter is missing.', more }) {
  const nav = useNavigate(), [q, setQ] = useState('');
  return <Page title={title} back="/"><section className="card stack lost"><b>{text}</b><form className="row gap fit" onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); }}><input className="grow" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Jamii" aria-label="Search Jamii" /><Btn type="submit">Search</Btn></form>
    <div className="lost-go">{[...(more ? [more] : []), ['/', 'Home'], ['/chat', 'Ji Chat'], ['/live', 'Jamii Live'], ['/market', 'Jamii Market'], ['/support', 'Ask for help']].map(([to, l]) => <Link key={to} className="btn btn-ghost" to={to}>{l}</Link>)}</div></section></Page>;
}

function TrainingRoute() { const { id } = useParams(); return <Training id={id} />; }

/** The small Quick button, for customers and staff. The owner has the owner menu instead. */
/** Quick AI: the floating AI button in every app (it replaced the old Quick button). Visitors are asked to sign in when they tap it. */
/** Floating buttons: Ji Chat just above the bottom bar, Quick AI right above it. */
/** Always there: uploads, chat and Quick AI buttons, the connection bar, and the Command Centre (Ctrl+K). */
function Shortcuts() { return <><ConsentBar /><TermsGate /><UploadBar /><AccountSwitch /><ChatFab /><QuickAI /><InstallFloat /><OfflineBar /><CommandBar /></>; }

/** Only for people who are signed in. Locked: the PIN first. Not signed in: the sign-in page, and then back here. */
// The page this visit began on. A shared link stays open for everybody; the next page asks to join.
const cameTo = { path: null };
const JOIN_FIRST = /^\/(market|bookings|live|events|getgo|onea|netiplay|pros|search|news|podcasts|sounds|leaders|jobs|apps|jamiistore|compare|watch|discover|ads)(\/|$)/;
/** Visitors have the guest page, payment links and any link that somebody sent them. Everything else: join first, then straight to the page they tapped. */
function GuestGate({ children }) {
  const { user, loading, locked } = useAuth(), loc = useLocation(); cameTo.path ??= loc.pathname;
  return !user && !loading && !locked && loc.pathname !== cameTo.path && JOIN_FIRST.test(loc.pathname) ? <Navigate to={loginTo(loc.pathname + loc.search)} replace /> : children;
}

function Private({ children, role }) {
  const { user, loading, has, locked, activeMerchant } = useAuth(), loc = useLocation();
  if (loading) return <div className="splash"><div className="splash-logo">jamii</div></div>;
  if (locked) return <Page title="Jamii"><section className="card stack center"><b>Jamii is locked</b><span className="muted">Enter your PIN to see this page.</span><Btn onClick={() => window.dispatchEvent(new Event('tt:locked'))}>Enter my PIN</Btn></section></Page>;
  if (!user) return <Navigate to={loginTo(loc.pathname + loc.search)} replace />;
  if (role && role !== 'merchant' && !has(role)) return <Lost title="Not for this account" text={role === 'agent' ? 'This page is for Jamii agents.' : 'This page is for the people who run Jamii.'} more={role === 'agent' ? ['/agent/apply', 'Become an agent'] : null} />;
  if (role && !has(role) && activeMerchant) return <Navigate to="/" replace />;
  // a business page, but this account has no business yet (or was removed from it): say so, instead of an empty page
  if (role === 'merchant' && !activeMerchant) return <Page title="Business" back="/"><section className="card stack center"><b>You do not have a business on Jamii yet</b><span className="muted">Open one for your shop, school, church, media house or any other business. Staff: ask the owner to add you.</span><Link className="btn btn-primary" to="/business/apply">Start a business</Link><Link className="btn btn-ghost" to="/">Back to Jamii</Link></section></Page>;
  return children;
}

/** v14: an account made only for staff work (signed in with the Gmail a business invited) opens straight into the business */
function StaffFirst({ children }) {
  const { user, merchants } = useAuth();
  if (user && !user.roles?.includes('client') && merchants?.some((m) => m.staff_mode)) return <Navigate to="/merchant" replace />;
  return children;
}

// An extra account on the same phone has two more digits in its Jamii number. Calls and WhatsApp use the phone itself.
if (typeof document !== 'undefined') document.addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href^="tel:"], a[href*="wa.me/"]'), to = a?.getAttribute('href').replace(/((?:tel:|wa\.me\/)\+?254\d{9})\d{2}(?!\d)/, '$1');
  if (a && to !== a.getAttribute('href')) a.setAttribute('href', to);
}, true);

export default function App() {
  return (
    <>
      <AppHead />
      <InstallFromLink />
      <IncomingCall /><SaveRecording />
      <LegalGate />
      <OfferBanner />
      <FloatTv />
      <SignInSheet />
      <Shortcuts />
      <StartPageHost />
      <ClipHost />
      <WhyHost />
      <ReportHost />

      <ErrorBoundary>
        <OwnerGate>
          <GuestGate><Routes>
            <Route path="/owner" element={<Private role="admin"><OwnerHome /></Private>} />
            <Route path="/owner/account" element={<Private role="admin"><OwnerAccount /></Private>} />
            <Route path="/welcome" element={<Navigate to="/" replace />} />
            <Route path="/explore" element={<Navigate to="/" replace />} />   {/* Home shows everything to visitors too */}
            <Route path="/c/:code" element={<PosterLink />} />
            <Route path="/portal/:slug" element={<Portal />} />
            <Route path="/staff/offer/:id" element={<Private><OfferPage /></Private>} />
            <Route path="/inst" element={<Private role="merchant"><InstHome /></Private>} />
            <Route path="/inst/people" element={<Private role="merchant"><People /></Private>} />
            <Route path="/inst/people/:id" element={<Private role="merchant"><Person /></Private>} />
            <Route path="/inst/classes" element={<Private role="merchant"><Classes /></Private>} />
            <Route path="/inst/timetable" element={<Private role="merchant"><Timetable /></Private>} />
            <Route path="/inst/lessons" element={<Private role="merchant"><Lessons /></Private>} />
            <Route path="/inst/shifts" element={<Private role="merchant"><Shifts /></Private>} />
            <Route path="/inst/fees" element={<Private role="merchant"><Fees /></Private>} />
            <Route path="/inst/cashbook" element={<Private role="merchant"><Cashbook /></Private>} />
            <Route path="/inst/gate" element={<Private role="merchant"><InstGate /></Private>} />
            <Route path="/inst/canteen" element={<Private role="merchant"><Canteen /></Private>} />
            <Route path="/inst/exams" element={<Private role="merchant"><Exams /></Private>} />
            <Route path="/inst/updates" element={<Private role="merchant"><Updates /></Private>} />
            <Route path="/inst/idcards" element={<Private role="merchant"><IdCards /></Private>} />
            <Route path="/apps" element={<JamiiStore />} />
            <Route path="/jamiistore" element={<JamiiStore />} />
            <Route path="/jamiistore/:id" element={<JamiiStoreApp />} />
            <Route path="/netiplay" element={<NetiplayHome />} />
            <Route path="/netiplay/browse" element={<NetiplayBrowse />} />
            <Route path="/netiplay/movies" element={<NetiplayBrowse kind="movie" />} />
            <Route path="/netiplay/shows" element={<NetiplayBrowse kind="show" />} />
            <Route path="/netiplay/list" element={<NetiplayList />} />
            <Route path="/netiplay/downloads" element={<NetiplayDownloads />} />
            <Route path="/netiplay/t/:id" element={<NetiplayTitle />} />
            <Route path="/netiplay/watch/:id" element={<NetiplayWatch />} />
            <Route path="/netiplay/studio" element={<Private><NetiplayStudio /></Private>} />
            <Route path="/ai/studio" element={<Private><Studio /></Private>} />
            <Route path="/ai/studio/:tool" element={<Private><Studio /></Private>} />
            <Route path="/login" element={<Login />} />
            <Route path="/terms" element={<Terms />} />
            <Route path="/privacy" element={<Privacy />} />
            <Route path="/cookies" element={<Cookies />} />
            <Route path="/refunds" element={<Refunds />} />
            <Route path="/copyright" element={<Copyright />} />
            <Route path="/accessibility" element={<Accessibility />} />
            <Route path="/company" element={<Company />} />
            <Route path="/legal" element={<LegalHome />} />
            <Route path="/legal/ask" element={<LegalAsk />} />
            <Route path="/admin/legal" element={<Private role="admin"><LegalAdmin /></Private>} />
            <Route path="/trip/:token" element={<TripShared />} />
            <Route path="/credit-report/:token" element={<CreditReport />} />
            <Route path="/pilot/:token" element={<PilotPublic />} />
            <Route path="/cover" element={<Private><Cover /></Private>} />
            <Route path="/farmer" element={<Private><Farmer /></Private>} />
            <Route path="/credit" element={<Private><Credit /></Private>} />
            <Route path="/coop" element={<Private role="merchant"><CoopDesk /></Private>} />
            <Route path="/merchant/team-rides" element={<Private role="merchant"><TeamRides /></Private>} />
            <Route path="/admin/pilot" element={<Private role="admin"><PilotAdmin /></Private>} />
            <Route path="/admin/partners" element={<Private role="admin"><AdminPartners /></Private>} />
            <Route path="/t/:ticketNo" element={<TicketVerify />} />
            <Route path="/n" element={<NfcLanding />} />
            <Route path="/p/m/:code" element={<PayPage kind="till" />} />
            <Route path="/p/l/:code" element={<PayPage kind="link" />} />
            <Route path="/p/s/:code" element={<PayPage kind="event" />} />
            <Route path="/p/r/:code" element={<RepeatApprove />} />
            <Route path="/p/z/:code" element={<ZonePay />} />
            <Route path="/p/season/:till" element={<SeasonPay />} />
            <Route path="/p/check/:code" element={<StickerCheck />} />
            <Route path="/p/pen/:code" element={<PenaltyPay />} />
            <Route path="/p/lot/:id" element={<LotPay />} />
            <Route path="/v/:code" element={<ValidatorPage />} />
            <Route path="/o/:code" element={<OfficerBadge />} />
            <Route path="/n/:code" element={<NfcLanding />} />
            {/* v4 public */}
            <Route path="/p/i/:code" element={<InvoicePay />} />
            <Route path="/p/b/:till" element={<BookPage />} />
            <Route path="/p/track/:code" element={<TrackPage />} />
            <Route path="/p/rider/:code" element={<RiderPage />} />
            <Route path="/p/q/:code" element={<QueuePage />} />
            <Route path="/qd/:code" element={<QueueDisplay />} />
            <Route path="/p/h/:code" element={<HarambeePage />} />
            {/* public business-events directory (no sign-in) */}
            <Route path="/discover/events" element={<EventsDirectory />} />
            <Route path="/p/resale/:sessionId" element={<ResalePage />} />
            <Route path="/watch" element={<WatchPage />} />
            <Route path="/p/permit/:code" element={<PermitVerify />} />
            <Route path="/p/report/:till" element={<CitizenReport />} />
            <Route path="/p/ask/:code" element={<AskPage />} />
            <Route path="/p/plot/:till" element={<AccountLookup />} />
            <Route path="/p/season-ticket/:id" element={<SeasonTicketPage />} />
            <Route path="/p/card-done" element={<CardDone />} />
            <Route path="/status" element={<StatusPage />} />
            {/* v6 public */}
            <Route path="/legal/:kind" element={<LegalPage />} />
            <Route path="/p/pay-for/:token" element={<PayForInvite />} />
            <Route path="/table/:qr" element={<TableGuest />} />
            <Route path="/bill/:code" element={<BillGuest />} />
            <Route path="/serve" element={<Private role="merchant"><Floor /></Private>} />
            <Route path="/serve/b/:id" element={<Private role="merchant"><BillScreen /></Private>} />
            <Route path="/serve/station/:id" element={<Private role="merchant"><Station /></Private>} />
            <Route path="/serve/setup" element={<Private role="merchant"><BillsSetup /></Private>} />
            <Route path="/serve/report" element={<Private role="merchant"><BillsReport /></Private>} />
            <Route path="/serve/eod" element={<Private role="merchant"><EndOfDay /></Private>} />
            <Route path="/pay-for" element={<Private><Family /></Private>} />
            <Route path="/map" element={<MapPage />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/price/:slug" element={<PriceCheck />} />
            <Route path="/s/:slug/go" element={<ScanAndGo />} />
            <Route path="/supplier/:token" element={<SupplierPortal />} />
            <Route path="/p/pump/:code" element={<PumpPay />} />
            <Route path="/p/plan/:ref" element={<PlanTrack />} />
            <Route path="/revenue/:till" element={<RevenueBoard />} />
            <Route path="/bus/:id" element={<BusTrack />} />
            <Route path="/p/reg/:till/:event" element={<RegisterEvent />} />
            <Route path="/p/parcel/:code" element={<ParcelTrack />} />
            <Route path="/developers" element={<Developers />} />
            <Route path="/security" element={<SecurityPage />} />
            <Route path="/sticker" element={<StickerInfo />} />
            <Route path="/roadshow" element={<Private><Roadshow /></Private>} />
            <Route path="/support" element={<Private><Support /></Private>} />
            <Route path="/account-security" element={<Private><AccountSecurity /></Private>} />
            <Route path="/more" element={<Private><More /></Private>} />
            <Route path="/start" element={<Private><AccountChoice /></Private>} />
            <Route path="/events" element={<EventsHome />} />
            <Route path="/calendar" element={<Private><MyCalendar /></Private>} />
            <Route path="/hub" element={<Private><Hub /></Private>} />
            {/* Batches 5–16 */}
            <Route path="/tools" element={<Private><Tools /></Private>} />
            <Route path="/recover" element={<RecoverPage />} />
            <Route path="/my-activity" element={<Private><Activity /></Private>} />
            <Route path="/inst/timetable/versions" element={<Private role="merchant"><TimetableVersions /></Private>} />
            <Route path="/erp/stocktake" element={<Private role="merchant"><StockTools /></Private>} />
            <Route path="/erp/stocktake/:id" element={<Private role="merchant"><StockTake /></Private>} />
            <Route path="/market/returns" element={<Private><MarketReturns /></Private>} />
            <Route path="/market/recent" element={<Private><MarketRecent /></Private>} />
            <Route path="/market/questions" element={<Private><SellerQuestions /></Private>} />
            <Route path="/getgo/plans" element={<Private><TripPlans /></Private>} />
            <Route path="/getgo/plans/:id" element={<Private><TripPlan /></Private>} />
            <Route path="/getgo/places" element={<Private><SavedPlaces /></Private>} />
            <Route path="/plan/:token" element={<SharedTrip />} />
            <Route path="/onea/collections" element={<Private><Collections /></Private>} />
            <Route path="/onea/collections/:id" element={<Private><CollectionPage /></Private>} />
            <Route path="/jobs/my" element={<Private><MyJobs /></Private>} />
            <Route path="/chat/reminders" element={<Private><ChatReminders /></Private>} />
            <Route path="/live/continue" element={<Private><ContinueWatching /></Private>} />
            <Route path="/live/health" element={<Private><StationHealth /></Private>} />
            <Route path="/ai/tools" element={<Private><AiTools /></Private>} />
            <Route path="/ai/projects/:id" element={<Private><AiProject /></Private>} />
            <Route path="/field" element={<Private role="merchant"><FieldWork /></Private>} />
            <Route path="/services" element={<Private><Services /></Private>} />
            <Route path="/services/r/:ref" element={<Private><ServiceRequest /></Private>} />
            <Route path="/services/desk" element={<Private role="merchant"><ServiceDesk /></Private>} />
            <Route path="/events/:id/invites" element={<Private><EventInvites /></Private>} />
            <Route path="/rsvp/:token" element={<Rsvp />} />
            <Route path="/cloud" element={<Private><Cloud /></Private>} />
            <Route path="/cloud/s/:token" element={<CloudLink />} />
            <Route path="/automation" element={<Private><Automation /></Private>} />
            <Route path="/spaces" element={<Private><Spaces /></Private>} />
            <Route path="/spaces/:id" element={<Private><SpacePage /></Private>} />
            <Route path="/merchant/modules" element={<Private role="merchant"><Modules /></Private>} />
            <Route path="/merchant/modules/:id" element={<Private role="merchant"><ModulePage /></Private>} />
            <Route path="/admin/tools" element={<Private role="admin"><AdminTools /></Private>} />
            <Route path="/admin/centre" element={<Private role="admin"><Page title="Admin Centre" subtitle="The team's own work" back="/admin"><AdminCentre /></Page></Private>} />
            <Route path="/events/new" element={<Private><EventForm /></Private>} />
            <Route path="/events/:id/edit" element={<Private><EventForm /></Private>} />
            <Route path="/events/:id" element={<EventPage />} />
            <Route path="/events/:id/ticket" element={<Private><MyEventTicket /></Private>} />
            <Route path="/events/:id/group" element={<Private><GroupPay /></Private>} />
            <Route path="/events/:id/gate" element={<Private><Gate /></Private>} />
            <Route path="/my-events" element={<Private><MyEvents /></Private>} />
            <Route path="/tickets/:id" element={<Private><TicketPage /></Private>} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/live" element={<LiveHome />} />
            <Route path="/leaders" element={<Leaders />} />
            <Route path="/sounds" element={<Sounds />} />
            <Route path="/sounds/:id" element={<SoundPage />} />
            <Route path="/live/all" element={<LiveAll />} />
            <Route path="/live/guide" element={<ProgrammeGuide />} />
            <Route path="/live/swipe" element={<LiveSwipe />} />
            <Route path="/live/videos" element={<Page title="Videos" subtitle="Jamii Live" back="/live"><VideosBrowse /></Page>} />
            <Route path="/live/c/:id/desk" element={<Private><StationDesk /></Private>} />
            {/* Onea (was Onea) and GetGo (all travel). The old addresses still work. */}
            <Route path="/social/*" element={<Moved from="/social" to="/onea" />} />
            <Route path="/social" element={<Navigate to="/onea" replace />} />
            <Route path="/travel/*" element={<Moved from="/travel" to="/getgo" />} />
            <Route path="/travel" element={<Moved from="/travel" to="/getgo" />} />
            <Route path="/parcel/*" element={<Moved from="/parcel" to="/getgo/parcel" />} />
            <Route path="/parcel" element={<Moved from="/parcel" to="/getgo/parcel" />} />
            <Route path="/onea" element={<SocialHome />} />
            <Route path="/onea/studio" element={<Private><SocialStudio /></Private>} />
            <Route path="/onea/moderation" element={<Navigate to="/moderation" replace />} />
            <Route path="/moderation" element={<Private><Moderation /></Private>} />
            <Route path="/admin/errors" element={<Private role="admin"><ErrorsPage /></Private>} />
            <Route path="/onea/u/:id" element={<SocialPerson />} />
            <Route path="/onea/p/:id" element={<SocialPost />} />
            <Route path="/onea/reels" element={<SocialReels />} />
            <Route path="/onea/people" element={<Private><SocialPeople /></Private>} />
            <Route path="/onea/groups" element={<SocialGroups />} />
            <Route path="/onea/g/:id" element={<SocialGroup />} />
            <Route path="/onea/pages" element={<SocialPages />} />
            <Route path="/onea/saved" element={<Private><SocialSaved /></Private>} />
            <Route path="/onea/t/:tag" element={<SocialTag />} />
            <Route path="/onea/ads" element={<Private><SocialAds /></Private>} />
            <Route path="/live/s/:id" element={<LiveWatch />} />
            <Route path="/live/v/:id" element={<LiveVideo />} />
            <Route path="/live/c/:id" element={<LiveStation />} />
            <Route path="/live/u/:id" element={<LiveCreator />} />
            <Route path="/following" element={<Private><Following /></Private>} />
            <Route path="/live/studio" element={<Private><LiveStudio /></Private>} />
            <Route path="/live/post" element={<Private><LivePost /></Private>} />
            <Route path="/market" element={<MarketHome />} />
            <Route path="/market/browse" element={<MarketBrowse />} />
            <Route path="/market/item/:id" element={<ItemPage />} />
            <Route path="/market/shop/:id" element={<ShopPage />} />
            <Route path="/getgo" element={<TravelHome />} />
            <Route path="/getgo/stays" element={<GetGoStays />} />
            <Route path="/getgo/rides" element={<Private><TravelRides /></Private>} />
            <Route path="/getgo/rides/:id" element={<Private><RideTrack /></Private>} />
            <Route path="/getgo/drive" element={<Private><Drive /></Private>} />
            <Route path="/getgo/drive/history" element={<Private><DriveHistory /></Private>} />
            <Route path="/getgo/parcel" element={<Private><ParcelHome /></Private>} />
            <Route path="/getgo/parcel/:id" element={<Private><ParcelJob /></Private>} />
            <Route path="/admin/drivers" element={<Private role="admin"><AdminDrivers /></Private>} />
            <Route path="/getgo/trip/:id" element={<TripPage />} />
            <Route path="/getgo/op/:id" element={<OperatorPage />} />
            <Route path="/getgo/trips" element={<Private><MyTrips /></Private>} />
            <Route path="/getgo/ticket/:code" element={<Private><TravelTicket /></Private>} />
            <Route path="/getgo/manage" element={<Private role="merchant"><TravelManage /></Private>} />
            <Route path="/market/orders" element={<Private><MyOrders /></Private>} />
            <Route path="/market/sales" element={<Private><MyOrders sales /></Private>} />
            <Route path="/market/orders/:id" element={<Private><OrderPage /></Private>} />
            <Route path="/receipts" element={<Private><StoreReceipts /></Private>} />
            <Route path="/biz/gallery" element={<Private><BizGallery /></Private>} />
            <Route path="/biz/gallery/:cat" element={<Private><CategoryDashboard /></Private>} />
            <Route path="/settings/integrations" element={<Private role="merchant"><MerchantIntegrations /></Private>} />
            <Route path="/inst/rollcall" element={<Private role="merchant"><RollCall /></Private>} />
            <Route path="/inst/gatedesk" element={<Private role="merchant"><GateDesk /></Private>} />
            <Route path="/inst/exeats" element={<Private role="merchant"><Exeats /></Private>} />
            <Route path="/inst/admissions" element={<Private role="merchant"><Admissions /></Private>} />
            <Route path="/inst/live" element={<Private role="merchant"><LiveDesk /></Private>} />
            <Route path="/portal/:slug/apply" element={<PortalApply />} />
            <Route path="/portal/:slug/student" element={<PortalStudent />} />
            <Route path="/market/cart" element={<Private><Cart /></Private>} />
            <Route path="/market/auctions" element={<Auctions />} />
            <Route path="/market/my" element={<Private><MyShops /></Private>} />
            <Route path="/market/my/:id" element={<Private><ShopManage /></Private>} />
            <Route path="/admin/glance" element={<Private role="admin"><AdminGlance /></Private>} />
            <Route path="/profiles" element={<Private><ProfilesHome /></Private>} />
            <Route path="/profiles/me/edit" element={<Private><ProfileEdit /></Private>} />
            <Route path="/profiles/:id" element={<Private><ProfileView /></Private>} />
            <Route path="/jobs" element={<JobsList />} />
            <Route path="/jobs/:id" element={<JobPage />} />
            {/* Ji Chat: messages, groups, communities, channels, calls and meetings */}
            <Route path="/chat" element={<Private><JamiiChatHome /></Private>} />
            <Route path="/chat/status" element={<Private><JamiiChatHome tab="status" /></Private>} />
            <Route path="/chat/calls" element={<Private><Calls /></Private>} />
            <Route path="/chat/channels" element={<Private><JamiiChatHome tab="channels" /></Private>} />
            <Route path="/chat/communities" element={<Private><JamiiChatHome tab="communities" /></Private>} />
            <Route path="/chat/mail" element={<Private><ChatMail /></Private>} />
            <Route path="/chat/mail/write" element={<Private><MailCompose /></Private>} />
            <Route path="/chat/mail/settings" element={<Private><MailSettings /></Private>} />
            <Route path="/chat/mail/m/:id" element={<Private><MailRead /></Private>} />
            <Route path="/chat/dial" element={<Private><DialLink /></Private>} />
            <Route path="/chat/phone/:id" element={<Private><PhoneCall /></Private>} />
            <Route path="/admin/calls" element={<Private role="admin"><CallsAdmin /></Private>} />
            <Route path="/admin/mail" element={<Private role="admin"><MailAdmin /></Private>} />
            <Route path="/chat/new" element={<Private><NewThing /></Private>} />
            <Route path="/chat/settings" element={<Private><ChatSettings /></Private>} />
            <Route path="/chat/starred" element={<Private><Starred /></Private>} />
            <Route path="/chat/join/:code" element={<Private><JoinChat /></Private>} />
            <Route path="/chat/meet/:code" element={<Private><MeetLink /></Private>} />
            <Route path="/chat/call/:id" element={<Private><CallScreen /></Private>} />
            <Route path="/chat/community/:id" element={<Private><CommunityPage /></Private>} />
            <Route path="/chat/with/:userId" element={<Private><ChatWith /></Private>} />
            <Route path="/chat/to-business" element={<Private><ChatWith business /></Private>} />
            <Route path="/chat/:id" element={<Private><ChatRoomNew /></Private>} />
            <Route path="/chat/:id/info" element={<Private><ChatInfo /></Private>} />
            <Route path="/merchant/chat" element={<Private role="merchant"><BizInbox /></Private>} />
            <Route path="/merchant/chat/settings" element={<Private role="merchant"><BizChatSettings /></Private>} />
            <Route path="/merchant/chat/:id" element={<Private role="merchant"><ChatRoomNew biz /></Private>} />
            <Route path="/messages" element={<Navigate to="/chat" replace />} />
            <Route path="/messages/old" element={<Private><ChatList /></Private>} />
            <Route path="/messages/:id" element={<Private><ChatRoom /></Private>} />
            <Route path="/notifications" element={<Private><Notifications /></Private>} />
            <Route path="/business/apply" element={<Navigate to="/accounts" replace />} />
            <Route path="/accounts" element={<Private><Accounts /></Private>} />
            <Route path="/accounts/setup/:id" element={<Private><Setup /></Private>} />
            <Route path="/admin/accounts" element={<Private role="admin"><AccountsAdmin /></Private>} />
            <Route path="/admin/applications" element={<Private role="admin"><AdminApplications /></Private>} />
            <Route path="/admin/applications/:id" element={<Private role="admin"><AdminApplication /></Private>} />
            <Route path="/school" element={<Private><ParentView /></Private>} />
            <Route path="/merchant/grow" element={<Private role="merchant"><BizMore /></Private>} />
            <Route path="/erp/more" element={<Private role="merchant"><ErpPlus /></Private>} />
            <Route path="/admin/v6" element={<Private role="admin"><AdminV6 /></Private>} />
            {/* v5 public */}
            <Route path="/b/:slug" element={<BrandHome />} />
            <Route path="/s/:slug" element={<Store />} />
            <Route path="/s/:slug/o/:no" element={<OrderTrack />} />

            <Route path="/" element={<AppHome><StaffFirst><Home /></StaffFirst></AppHome>} />
            <Route path="/home-classic" element={<Private><ClientHome /></Private>} />
            <Route path="/qr" element={<Private><QrFull /></Private>} />
            <Route path="/scan" element={<Private><ScanToPay /></Private>} />
            <Route path="/bills" element={<Private><Bills /></Private>} />
            <Route path="/collect" element={<Private><CollectMoney /></Private>} />
            <Route path="/money" element={<Private><Wallet /></Private>} />
            <Route path="/activity" element={<Private><ClientActivity /></Private>} />
            <Route path="/settings" element={<Private><Settings /></Private>} />
            <Route path="/family" element={<Private><Family /></Private>} />
            <Route path="/wallet" element={<Private><WalletHome /></Private>} />
            <Route path="/receipt/:id" element={<Private><Receipt /></Private>} />
            <Route path="/safety" element={<Private><Safety /></Private>} />
            <Route path="/statement" element={<Private><Statement /></Private>} />
            <Route path="/training/:id" element={<Private><TrainingRoute /></Private>} />

            <Route path="/merchant/join" element={<Navigate to="/accounts" replace />} />
            <Route path="/bookings" element={<Explore />} />
            <Route path="/bookings/c/:cat" element={<Category />} />
            <Route path="/bookings/search" element={<BookSearch />} />
            <Route path="/bookings/saved" element={<Private><BookSaved /></Private>} />
            <Route path="/bookings/mine" element={<Private><BookMine /></Private>} />
            <Route path="/bookings/i/:id" element={<BookItem />} />
            <Route path="/bookings/by/:id" element={<BookBusiness />} />
            <Route path="/merchant/bookings" element={<Private role="merchant"><BookDesk /></Private>} />
            <Route path="/pros" element={<Pros />} />
            <Route path="/pros/bookings" element={<Private><MyBookings /></Private>} />
            <Route path="/pros/:id" element={<ProPage />} />
            <Route path="/merchant/practice" element={<Private role="merchant"><Practice /></Private>} />
            <Route path="/merchant/messages" element={<Private role="merchant"><BizMessages /></Private>} />
            <Route path="/admin/bookings" element={<Private role="admin"><BookAdmin /></Private>} />
            <Route path="/ads" element={<Private><MyAds /></Private>} />
            <Route path="/ads/new" element={<Private><NewAd /></Private>} />
            <Route path="/ads/endorse" element={<Private><Endorse /></Private>} />
            <Route path="/market/ads" element={<AllAds />} />
            <Route path="/live/c/:id/adverts" element={<Private><StationAds /></Private>} />
            <Route path="/live/c/:id/air" element={<Private><AirSheet /></Private>} />
            <Route path="/admin/cbi" element={<Private role="admin"><CbiAdmin /></Private>} />
            <Route path="/admin/adverts" element={<Private role="admin"><AdsAdmin /></Private>} />
            <Route path="/news" element={<News />} />
            <Route path="/news/desk" element={<Private><NewsDesk /></Private>} />
            <Route path="/news/v/:id" element={<ClipPage />} />
            <Route path="/news/:id" element={<StoryPage />} />
            <Route path="/my-home" element={<Private><MyHome /></Private>} />
            <Route path="/cbi" element={<Private><CbiPage /></Private>} />
            <Route path="/podcasts" element={<Podcasts />} />
            <Route path="/admin/press" element={<Private role="admin"><PressAdmin /></Private>} />
            <Route path="/sim" element={<Private><Sim /></Private>} />
            <Route path="/sim/care" element={<Private><SimCare /></Private>} />
            <Route path="/admin/sim" element={<Private role="admin"><SimAdmin /></Private>} />
            <Route path="/chat/number" element={<Private><GetNumber /></Private>} />
            <Route path="/chat/numbers" element={<Private><Numbers /></Private>} />
            <Route path="/chat/menu/:chatId" element={<Private><CallMenu /></Private>} />
            <Route path="/chat/leave/:chatId" element={<Private><LeaveMessage /></Private>} />
            <Route path="/merchant/papers" element={<Private role="merchant"><BusinessPapers /></Private>} />
            <Route path="/merchant/fund" element={<Private role="merchant"><FillWallet /></Private>} />
            <Route path="/merchant" element={<Private role="merchant"><MerchantHome /></Private>} />
            <Route path="/merchant/sessions/new" element={<Private role="merchant"><SessionNew /></Private>} />
            <Route path="/merchant/sessions/:id" element={<Private role="merchant"><SessionDetail /></Private>} />
            <Route path="/merchant/sessions/:id/collect" element={<Private role="merchant"><Collect /></Private>} />
            <Route path="/merchant/sessions/:id/verify" element={<Private role="merchant"><GateVerify /></Private>} />
            <Route path="/merchant/sessions/:id/report" element={<Private role="merchant"><SessionReport /></Private>} />
            <Route path="/merchant/staff" element={<Navigate to="/merchant/team" replace />} />
            <Route path="/merchant/paycode" element={<Private role="merchant"><PayCode /></Private>} />
            <Route path="/merchant/team" element={<Private role="merchant"><Team /></Private>} />
            <Route path="/merchant/team/roles" element={<Private role="merchant"><TeamRoles /></Private>} />
            <Route path="/merchant/team/activity" element={<Private role="merchant"><TeamActivity /></Private>} />
            <Route path="/merchant/setup" element={<Private role="merchant"><BusinessSetup /></Private>} />
            <Route path="/merchant/payouts" element={<Private role="merchant"><BusinessWallet /></Private>} />
            <Route path="/merchant/payouts-legacy" element={<Private role="merchant"><MerchantPayouts /></Private>} />
            <Route path="/merchant/wallet" element={<Private role="merchant"><BusinessWallet /></Private>} />
            <Route path="/merchant/bills" element={<Private role="merchant"><BusinessBills /></Private>} />
            <Route path="/erp/display" element={<Private role="merchant"><CustomerDisplay /></Private>} />
            <Route path="/erp/pos" element={<Private role="merchant"><Pos /></Private>} />
            <Route path="/erp" element={<Private role="merchant"><Erp /></Private>} />
            <Route path="/erp/:section" element={<Private role="merchant"><Erp /></Private>} />
            <Route path="/merchant/till" element={<Private role="merchant"><MerchantTill /></Private>} />
            <Route path="/merchant/links" element={<Private role="merchant"><MerchantLinks /></Private>} />
            <Route path="/merchant/repeat" element={<Private role="merchant"><MerchantRepeat /></Private>} />
            <Route path="/merchant/promos" element={<Private role="merchant"><MerchantPromos /></Private>} />
            <Route path="/merchant/vehicles" element={<Private role="merchant"><MerchantVehicles /></Private>} />
            <Route path="/merchant/printer" element={<Private role="merchant"><MerchantPrinter /></Private>} />
            <Route path="/merchant/reviews" element={<Private role="merchant"><MerchantReviews /></Private>} />
            <Route path="/merchant/integrations" element={<Private role="merchant"><MerchantIntegrations /></Private>} />
            <Route path="/merchant/lots/:id" element={<Private role="merchant"><ParkingLot /></Private>} />
            <Route path="/merchant/shop" element={<Private role="merchant"><Shop /></Private>} />
            <Route path="/merchant/kitchen" element={<Private role="merchant"><Kitchen /></Private>} />
            <Route path="/merchant/business" element={<Private role="merchant"><Business /></Private>} />
            <Route path="/merchant/analytics" element={<Private role="merchant"><Analytics /></Private>} />
            <Route path="/merchant/billing" element={<Private role="merchant"><Billing /></Private>} />
            <Route path="/merchant/transport" element={<Private role="merchant"><Transport /></Private>} />
            <Route path="/merchant/kit" element={<Private role="merchant"><Kit /></Private>} />
            <Route path="/merchant/sessions/:id/print" element={<Private role="merchant"><PrintTickets /></Private>} />
            <Route path="/county/more" element={<Private role="merchant"><CountyPlus /></Private>} />
            <Route path="/county" element={<Private role="merchant"><CountyHome /></Private>} />
            <Route path="/county/enforce" element={<Private role="merchant"><CountyEnforce /></Private>} />

            <Route path="/agent/apply" element={<Private><AgentApply /></Private>} />
            <Route path="/agent" element={<Private role="agent"><AgentHome /></Private>} />
            <Route path="/agent/register" element={<Private role="agent"><AgentRegister /></Private>} />
            <Route path="/agent/swap" element={<Private role="agent"><AgentSwap /></Private>} />
            <Route path="/agent/growth" element={<Private role="agent"><AgentGrowth /></Private>} />

            <Route path="/admin" element={<Private role="admin"><AdminHome /></Private>} />
            <Route path="/dashboards" element={<Private role="admin"><Dashboards /></Private>} />
            <Route path="/admin/feed" element={<Private role="admin"><FeedManager /></Private>} />
            <Route path="/admin/olefi" element={<Private role="admin"><OlefiAdmin /></Private>} />
            <Route path="/admin/olefi/:id" element={<Private role="admin"><PayRecordOne /></Private>} />
            <Route path="/admin/businesses" element={<Private role="admin"><AdminBusinesses /></Private>} />
            <Route path="/admin/businesses/:id" element={<Private role="admin"><AdminBusiness /></Private>} />
            <Route path="/admin/platform" element={<Private role="admin"><AdminPlatform /></Private>} />
            <Route path="/admin/completion" element={<Private role="admin"><AdminCompletion /></Private>} />
            <Route path="/admin/media" element={<Private role="admin"><MediaAdmin /></Private>} />
            <Route path="/admin/leaders" element={<Private role="admin"><LeadersAdmin /></Private>} />
            <Route path="/admin/sounds" element={<Private role="admin"><SoundsAdmin /></Private>} />
            <Route path="/admin/media-houses" element={<Private role="admin"><MediaHousesAdmin /></Private>} />
            <Route path="/live/media" element={<Private><MediaHouses /></Private>} />
            <Route path="/live/c/:id/room" element={<Private><ControlRoom /></Private>} />
            <Route path="/admin/batches/:id/print" element={<Private role="admin"><AdminPrintCards /></Private>} />

            <Route path="*" element={<Lost />} />
          </Routes></GuestGate>
        </OwnerGate>
      </ErrorBoundary>
    </>
  );
}