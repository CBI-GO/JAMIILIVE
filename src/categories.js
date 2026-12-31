/**
 * v8 business categories. Jamii registers each business with one category; its dashboard shows the main jobs
 * for that kind of business first (big buttons) and only the tools that fit. Everything stays inside that business.
 */
export const TOOLS = {
  serve: { to: '/serve', icon: 'grid', tone: 'orange', label: 'Tables & orders', sub: 'Order, kitchen, pay at the table' },
  visits: { to: '/serve', icon: 'family', tone: 'pink', label: 'Visits', sub: 'Charges by department, pay at the door' },
  bills_setup: { to: '/serve/setup', icon: 'settings', tone: 'slate', label: 'Menu & set-up', sub: 'Tables, stations, items, QR cards', manage: true },
  erp: { to: '/erp', icon: 'grid', tone: 'orange', label: 'ERP & stock', sub: 'Products, stock, buying, books, payroll' },
  pos: { to: '/erp/pos', icon: 'scan', tone: 'orange', label: 'Till (POS)', sub: 'Scan items, customer pays by QR' },
  erp_more: { to: '/erp/more', icon: 'gift', tone: 'violet', label: 'More business tools', sub: 'Rooms, gift cards, prescriptions, school …', manage: true },
  till: { to: '/merchant/till', icon: 'qr', tone: 'orange', label: 'Till QR', sub: 'Customers scan & pay you; staff tips' },
  links: { to: '/merchant/links', icon: 'activity', tone: 'blue', label: 'Payment links', sub: 'Send a "pay here" link' },
  repeat: { to: '/merchant/repeat', icon: 'receipt', tone: 'violet', label: 'Repeat payments', sub: 'Fees, rent, gym, chama', manage: true },
  promos: { to: '/merchant/promos', icon: 'bell', tone: 'pink', label: 'Offers to customers', sub: 'To customers who opted in', manage: true },
  vehicles: { to: '/merchant/vehicles', icon: 'county', tone: 'slate', label: 'Vehicles', sub: 'Matatu / SACCO fares', manage: true },
  transport: { to: '/merchant/transport', icon: 'ticket', tone: 'blue', label: 'Transport', sub: 'Fleet, trips, stages, targets', manage: true },
  wallet: { to: '/merchant/wallet', icon: 'wallet', tone: 'teal', label: 'Wallet', sub: 'Your own Jamii Wallet' },
  grow: { to: '/merchant/grow', icon: 'gift', tone: 'amber', label: 'Grow & settings', sub: 'Checklist, offers, test mode, kit' },
  paybills: { to: '/merchant/bills', icon: 'bolt', tone: 'amber', label: 'Bills to pay', sub: 'Pay from your wallet', manage: true },
  shop: { to: '/merchant/shop', icon: 'store', tone: 'orange', label: 'Shop tools', sub: 'Bookings, delivery, queue, cash & shifts' },
  business: { to: '/merchant/business', icon: 'agent', tone: 'blue', label: 'Business', sub: 'Suppliers, wages, expenses, tax', manage: true },
  analytics: { to: '/merchant/analytics', icon: 'activity', tone: 'violet', label: 'Analytics', sub: 'Best days, hours, items, staff', manage: true },
  billing: { to: '/merchant/billing', icon: 'receipt', tone: 'teal', label: 'Accounts & invoices', sub: 'Students, patients, tenants, members', manage: true },
  kit: { to: '/merchant/kit', icon: 'tap', tone: 'pink', label: 'Starter kit', sub: 'Print your Pay-me poster' },
  printer: { to: '/merchant/printer', icon: 'receipt', tone: 'slate', label: 'Printer', sub: 'Bluetooth receipts' },
  county: { to: '/county', icon: 'county', tone: 'orange', label: 'County revenue', sub: 'Zones, officers, penalties, stickers' },
  integrations: { to: '/merchant/integrations', icon: 'settings', tone: 'slate', label: 'Integrations', sub: 'API & webhooks to your system', owner: true },
  reviews: { to: '/merchant/reviews', icon: 'eye', tone: 'amber', label: 'Reviews', sub: 'Ratings & complaints' },
  staff: { to: '/merchant/team', icon: 'users', tone: 'blue', label: 'Staff & roles', sub: 'Add by Gmail, roles, pause', manage: true },
  mail: { to: '/chat/mail?biz=1', icon: 'mail', tone: 'orange', label: 'Chat Mail', sub: 'Email for the whole team' },
  // v14
  team: { to: '/merchant/team', icon: 'users', tone: 'blue', label: 'Staff & roles', sub: 'Add by Gmail, roles, pause', manage: true },
  enforce: { to: '/county/enforce', icon: 'shield', tone: 'orange', label: 'Check a vehicle', sub: 'Paid or not, in seconds' },
  collections: { to: '/merchant/sessions/new', icon: 'ticket', tone: 'blue', label: 'Collections & tickets', sub: 'Gate, tickets, offerings' },
  market: { to: '/market/my', icon: 'bag', tone: 'pink', label: 'Jamii Market shop', sub: 'Sell online, orders, delivery' },
  golive: { to: '/live/studio', icon: 'broadcast', tone: 'violet', label: 'Go live', sub: 'Stream on Jamii Live' },
  // v15 institution management system
  ims: { to: '/inst', icon: 'cap', tone: 'blue', label: 'Institution', sub: 'Today, money, people, timetable' },
  students: { to: '/inst/people', icon: 'users', tone: 'blue', label: 'Students & people', sub: 'Register, parents, KYC' },
  fees: { to: '/inst/fees', icon: 'cash', tone: 'teal', label: 'Fees', sub: 'Structure, collect, balances' },
  cashbook: { to: '/inst/cashbook', icon: 'receipt', tone: 'amber', label: 'Cash book', sub: 'Cash in, expenses' },
  timetable: { to: '/inst/timetable', icon: 'calendar', tone: 'violet', label: 'Timetable', sub: 'Classes, teachers, rooms' },
  lessons: { to: '/inst/lessons', icon: 'book', tone: 'orange', label: 'Lessons', sub: 'Log lessons & homework' },
  exams: { to: '/inst/exams', icon: 'chart', tone: 'pink', label: 'Exams & results', sub: 'Marks, report cards' },
  gate: { to: '/inst/gate', icon: 'door', tone: 'slate', label: 'Gate in / out', sub: 'Scan IDs, parents told' },
  canteen: { to: '/inst/canteen', icon: 'coffee', tone: 'orange', label: 'Canteen', sub: 'Scan student ID to buy' },
  idcards: { to: '/inst/idcards', icon: 'idcard', tone: 'blue', label: 'ID cards', sub: 'Print with QR' },
  updates: { to: '/inst/updates', icon: 'megaphone', tone: 'pink', label: 'Updates to parents', sub: 'Notices in the app and portal' },
  shifts: { to: '/inst/shifts', icon: 'clock', tone: 'teal', label: 'Shifts', sub: 'Who works when' },
  payroll: { to: '/erp/people', icon: 'wallet', tone: 'violet', label: 'Payroll', sub: 'Salaries, payslips', manage: true },
  classes: { to: '/inst/classes', icon: 'layers', tone: 'blue', label: 'Classes & subjects', sub: 'Who teaches what' },
};
/** v14 plain words for each permission */
export const PERM_WORDS = {
  pay: 'Take payments', refund: 'Refunds & voids', stock_view: 'See items & stock', stock_edit: 'Change stock & prices', reports: 'See reports',
  wallet: 'See wallet balance', payout: 'Move money out (own bank / wallet only)', payout_prep: 'Prepare payouts for the owner', staff: 'Manage staff', post: 'Post on Market & Live', settings: 'Business settings & roles',
  people: 'See students / patients / clients', people_edit: 'Add & edit students / clients', kyc: 'Check ID documents (KYC)', fees: 'Collect fees & see balances', fees_manage: 'Set fees & charges',
  cash: 'Record cash received', expenses: 'Record expenses', timetable: 'Make the timetable', lessons: 'Log lessons', marks: 'Enter marks', gate: 'Gate in / out', canteen: 'Sell at the canteen',
  announce: 'Send updates to parents', payroll: 'Prepare payroll', shifts: 'Set shifts'
};
export const PERM_GROUPS = [['Money', ['pay', 'refund', 'fees', 'fees_manage', 'cash', 'expenses', 'wallet', 'payout_prep', 'payout', 'payroll']],
['People', ['people', 'people_edit', 'kyc', 'staff', 'shifts']], ['Teaching', ['timetable', 'lessons', 'marks', 'announce']],
['Daily work', ['gate', 'canteen', 'stock_view', 'stock_edit', 'reports', 'post', 'settings']]];
export const SCOPE_WORDS = { all: 'Whole business', branch: 'Own branch', shift: 'Own shift', own: 'Own work only' };
const COMMON = ['wallet', 'team', 'mail', 'grow', 'paybills', 'reviews', 'printer', 'kit', 'integrations'];
const h = (to, icon, label, sub) => ({ to, icon, label, sub });

export const CATEGORIES = {
  supermarket: {
    label: 'Supermarket', icon: 'store', hero: [h('/erp/pos', 'scan', 'Open till', 'Scan items · customer pays by QR'), h('/erp', 'grid', 'ERP', 'Stock, buying, books, staff')],
    tools: ['erp', 'erp_more', 'till', 'links', 'promos', 'analytics', 'business', 'shop', ...COMMON]
  },
  shop: {
    label: 'Shop', icon: 'store', hero: [h('/erp/pos', 'scan', 'Open till', 'Sell & take payment'), h('/merchant/till', 'qr', 'Till QR', 'Customers scan to pay')],
    tools: ['erp', 'till', 'links', 'promos', 'analytics', 'shop', 'business', ...COMMON]
  },
  restaurant: {
    label: 'Restaurant / bar / café', icon: 'grid', countLabel: 'Open orders', hero: [h('/serve', 'grid', 'Tables & orders', 'Take orders · kitchen · pay at the table'), h('/serve/setup', 'settings', 'Menu & tables', 'Items, stations, table QR cards')],
    tools: ['serve', 'bills_setup', 'erp', 'till', 'shop', 'analytics', 'promos', 'business', ...COMMON]
  },
  hotel: {
    label: 'Hotel / lodge', icon: 'county', countLabel: 'Open tabs', hero: [h('/serve', 'grid', 'Tables, rooms & tabs', 'Restaurant, bar and room service'), h('/erp/more', 'family', 'Rooms & stays', 'Bookings, check-in, deposits')],
    tools: ['serve', 'bills_setup', 'erp_more', 'erp', 'till', 'shop', 'analytics', 'promos', 'business', ...COMMON]
  },
  hospital: {
    label: 'Hospital / clinic', icon: 'shield', countLabel: 'Open visits', hero: [h('/serve', 'family', 'Patient visits', 'Each department adds charges · patient pays at the door'), h('/merchant/billing', 'receipt', 'Patient accounts', 'Invoices, deposits, statements')],
    tools: ['visits', 'bills_setup', 'billing', 'erp_more', 'till', 'links', 'analytics', 'repeat', ...COMMON]
  },
  pharmacy: {
    label: 'Pharmacy', icon: 'shield', hero: [h('/erp/pos', 'scan', 'Open till', 'Sell & take payment'), h('/erp/more', 'receipt', 'Prescriptions', 'Dose, refills, patients')],
    tools: ['erp', 'erp_more', 'visits', 'till', 'links', 'analytics', ...COMMON]
  },
  school: {
    label: 'School', icon: 'cap', hero: [h('/inst', 'cap', 'Institution', 'Students, fees, timetable, gate'), h('/inst/fees', 'cash', 'Fees', 'Collect, balances, parents pay')],
    tools: ['billing', 'repeat', 'erp_more', 'links', 'till', 'analytics', ...COMMON], showCollections: true
  },
  county: {
    label: 'County government', icon: 'county', hero: [h('/county', 'county', 'County revenue', 'Zones, officers, penalties'), h('/county/enforce', 'shield', 'Officer: check a vehicle', 'Paid or not, in seconds')],
    tools: ['county', 'billing', 'erp_more', 'links', 'analytics', ...COMMON], showCollections: true
  },
  transport: {
    label: 'Transport / SACCO', icon: 'ticket', hero: [h('/merchant/transport', 'ticket', 'Fleet & trips', 'Stages, targets, parcels'), h('/merchant/vehicles', 'county', 'Vehicles', 'Each matatu collects by QR')],
    tools: ['transport', 'vehicles', 'erp_more', 'links', 'till', 'analytics', ...COMMON], showCollections: true
  },
  media: {
    label: 'Media house (TV / radio / podcast)', icon: 'radio', hero: [h('/live/media', 'radio', 'Stations & staff', 'Add TV, radio, podcasts · staff permissions'), h('/live/studio', 'broadcast', 'Go live', 'Stream, call-ins, polls, adverts')],
    tools: ['links', 'promos', 'analytics', ...COMMON]
  },
  church: {
    label: 'Church / charity', icon: 'gift', hero: [h('/merchant/sessions/new', 'plus', 'New collection', 'Tithe, offering, building fund'), h('/merchant/billing', 'receipt', 'Pledges & members', 'Harambee, envelopes, minutes')],
    tools: ['till', 'links', 'repeat', 'billing', 'erp_more', 'promos', ...COMMON], showCollections: true
  },
  events: {
    label: 'Events', icon: 'ticket', hero: [h('/merchant/sessions/new', 'ticket', 'New event', 'Tickets, gate scanning, vendors'), h('/merchant/links', 'activity', 'Sell online', 'Share a link, buyers pay by M-Pesa')],
    tools: ['till', 'links', 'promos', 'analytics', 'erp_more', ...COMMON], showCollections: true
  },
  salon: {
    label: 'Salon / barber / spa', icon: 'collect', countLabel: 'Clients now', hero: [h('/serve', 'collect', 'Clients now', 'Services per client · pay at the chair'), h('/merchant/shop', 'store', 'Bookings', 'Online booking with deposit')],
    tools: ['serve', 'bills_setup', 'shop', 'till', 'links', 'promos', 'repeat', ...COMMON]
  },
  garage: {
    label: 'Garage / workshop', icon: 'settings', countLabel: 'Open job cards', hero: [h('/serve', 'settings', 'Job cards', 'Work and parts per car · pay when done'), h('/merchant/links', 'activity', 'Send a pay link', 'Customer pays from anywhere')],
    tools: ['serve', 'bills_setup', 'erp', 'till', 'links', 'analytics', ...COMMON]
  },
  fuel: {
    label: 'Fuel station', icon: 'bolt', hero: [h('/erp/pos', 'scan', 'Open till', 'Fuel, shop and car wash'), h('/erp/more', 'bolt', 'Pumps', 'QR on each pump')],
    tools: ['erp', 'erp_more', 'till', 'links', 'analytics', ...COMMON]
  },
  parking: {
    label: 'Parking', icon: 'county', hero: [h('/merchant/sessions/new', 'county', 'Parking lot', 'Entry, exit, passes'), h('/merchant/till', 'qr', 'Pay station QR', 'Drivers pay before leaving')],
    tools: ['till', 'links', 'analytics', ...COMMON], showCollections: true
  },
  business: {
    label: 'Business', icon: 'store', hero: [h('/merchant/till', 'qr', 'Till QR', 'Customers scan & pay you'), h('/merchant/sessions/new', 'plus', 'New collection', 'Fixed price, menu or any amount')],
    tools: ['till', 'links', 'repeat', 'promos', 'vehicles', 'serve', 'erp', 'shop', 'business', 'analytics', 'billing', 'transport', ...COMMON], showCollections: true
  },
};
export function categoryOf(kind, orgType) {
  if (orgType === 'county' && kind !== 'county') return CATEGORIES.county;
  return CATEGORIES[kind] || CATEGORIES.business;
}
export const CATEGORY_LIST = Object.entries(CATEGORIES).map(([k, v]) => [k, v.label]);
// Real photos of Kenyan towns and places (free under the Pexels licence, pexels.com/license).
export const TOWN_PHOTOS = { "Nairobi": [15496542, 15496495, 29003508, 4242550, 29069429, 6362271, 37936424, 37993590, 30908923], "Karen": [35062048, 20881155, 15496542], "Ruaka": [9956725, 37993590], "Kitengela": [19171293, 8427984], "Rongai": [19171293, 15904775], "Thika": [30255157, 35735046], "Machakos": [17192879, 13390285], "Mombasa": [27742231, 15948257, 20693413, 13418220, 27742235, 27742236, 37489740, 20693411, 27742229, 27742223], "Nyali": [20693411, 27742235, 15948257], "Diani": [35890017, 35889770, 1476356], "Malindi": [2041928, 11495414, 2042611, 2164741, 29578085], "Lamu": [15898680, 30282791, 41574082, 28547796, 17368124], "Kisumu": [5285503, 8579241], "Nakuru": [16073298, 7734639, 8341095, 8341090, 27783582, 6587439, 33473224, 22240851], "Naivasha": [35738853, 20013673, 35634783, 35738849, 35634784], "Eldoret": [16964939, 29713177, 30255157], "Kitale": [31528044, 34025336], "Kakamega": [35735046, 30541302], "Voi": [18341011, 4913597, 5044032, 14881252, 6466760, 20741493], "Lodwar": [37452923, 6180490, 1108822, 6180382], "Narok": [13983136, 36507054, 26999484, 13365342], "Meru": [15200226, 35037648], "Nyeri": [31936374, 11189478, 7427928], "Nanyuki": [35037648, 31936374, 11189478] };
/** A real photo of a town or area, e.g. "Westlands, Nairobi" uses Nairobi. Null when the place is not known. */
export function placePhoto(place, w = 640, h = 360, n = 0) {
  const s = String(place || ''), key = Object.keys(TOWN_PHOTOS).find((k) => s.split(',')[0].trim() === k) || Object.keys(TOWN_PHOTOS).find((k) => s.includes(k));
  if (!key) return null;
  const ids = TOWN_PHOTOS[key], id = ids[Math.abs(n) % ids.length];
  return `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}&h=${h}&fit=crop`;
}