/** Everything Jamii can do, in one list. Quick AI shows it under "Features" and the AI reads it, so both always know the same things. No server code here: the app imports this file too. */
export type Feature = { group: string; label: string; to: string; icon: string; words?: string };
const g = (group: string, list: Array<[label: string, to: string, icon: string, words?: string]>): Feature[] => list.map(([label, to, icon, words]) => ({ group, label, to, icon, words }));
export const FEATURES: Feature[] = [
  ...g("Money", [
    ["Jamii Wallet", "/wallet", "wallet", "balance add money pesa mpesa"], ["Send money", "/money", "send", "transfer tuma"], ["Scan to pay", "/scan", "scan", "qr lipa"], ["My QR", "/qr", "qr", "no pin limit quick pay"], ["Pay bills", "/bills", "bolt", "kplc water airtime tokens"],
    ["Pay for me", "/family", "family", "someone else pays lipia"], ["Collect money", "/collect", "collect", "harambee contribution"], ["Receipts", "/receipts", "receipt", "statement"], ["Pay without PIN", "/wallet?tab=settings", "shield", "quick scan small amounts limit"], ["Insurance", "/cover", "shield", "cover bima"], ["Credit score", "/credit", "trend"],
  ]),
  ...g("Ji Chat", [
    ["Messages", "/chat", "jichat", "chat ujumbe"], ["Calls", "/chat/calls", "call", "video voice"], ["Call a number", "/chat/dial", "phone", "dial cellular"], ["Choose how my Home looks", "/my-home", "home", "home style landing page interests customize"], ["What CBI knows about me", "/cbi", "eye", "algorithm why am i seeing this interests privacy"], ["My free number, credit and minutes", "/chat/number", "call", "get a number free airtime credit bundles minutes package telkom sim nambari"], ["My numbers and voicemail", "/chat/numbers", "phone", "voice status greeting switchboard"], ["Chat Mail", "/chat/mail", "mail", "email inbox"], ["Status", "/chat/status", "status"],
  ]),
  ...g("Shop and hire", [
    ["Jamii Market", "/market", "bag", "buy duka products"], ["My orders", "/market/orders", "package", "delivery escrow"], ["Bookings: hotels, tables, tours", "/bookings", "calendar", "hotel restaurant table car hire class hall book room hoteli kitanda safari"], ["My bookings", "/bookings/mine", "calendar", "reservation code cancel"], ["Bookings desk of my business", "/merchant/bookings", "store", "rooms tables calendar check in"], ["Professionals", "/pros", "briefcase", "lawyer doctor fundi consultation appointment wakili daktari"], ["My meetings with professionals", "/pros/bookings", "calendar", "appointment"], ["All adverts and offers", "/market/ads", "megaphone", "deals discount"], ["Jobs", "/jobs", "briefcase", "work kazi"],
  ]),
  ...g("Go", [
    ["Buses, trains and flights", "/getgo", "bus", "travel sgr trip safari"], ["Ride", "/getgo/rides", "car", "taxi boda"], ["Send a parcel", "/getgo/parcel", "package", "courier"], ["My trips", "/getgo/trips", "route"], ["Drive and earn", "/getgo/drive", "steeringWheel", "driver"],
  ]),
  ...g("Watch, listen and read", [
    ["Jamii Live", "/live", "live", "tv streams"], ["Radio", "/live/all?kind=radio", "radio"], ["Podcasts", "/podcasts", "headphones", "episodes"], ["News", "/news", "doc", "habari reports live updates"], ["Netiplay", "/netiplay", "film", "movies shows"], ["Onea", "/onea", "users", "posts social feed"], ["Events and tickets", "/events", "ticket", "tamasha"], ["My tickets", "/my-events", "ticket"], ["Leaders", "/leaders", "star", "endorsed top"],
  ]),
  ...g("My business", [
    ["Open a business", "/business/apply", "store", "register kyc verify"], ["Business home", "/merchant", "store", "dashboard till"], ["Business papers", "/merchant/papers", "doc", "permit licence certificate county"], ["Bookings desk", "/merchant/practice", "calendar", "clients consultation services cases"], ["Adverts", "/ads", "megaphone", "promote boost tv radio"], ["Paid endorsements", "/ads/endorse", "handshake", "influencer creator"],
    ["SMS and WhatsApp", "/merchant/messages", "comment", "bulk sms whatsapp plan"], ["Newsroom", "/news/desk", "edit", "reporter editor stories assignments"], ["Media house", "/live/media", "broadcast", "station studio radio tv"], ["Creator studio", "/live/studio", "video", "go live upload"],
  ]),
  ...g("Make with AI", [["Pictures", "/ai/studio/image", "image", "poster logo flyer"], ["Videos", "/ai/studio/video", "video", "cut edit music"], ["Documents", "/ai/studio/document", "doc", "pdf word slides sheet"], ["Saved creations", "/ai/studio/creations", "star"]]),
  ...g("Account", [["Settings", "/settings", "settings", "language theme pin"], ["Search everything", "/search", "search", "tafuta"], ["All apps", "/apps", "apps", "install"], ["Help", "/support", "help", "support msaada"]]),
];
