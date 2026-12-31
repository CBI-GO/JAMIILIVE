/**
 * v14 Business catalog: 5 tiers, 16 categories, their sub-categories, the screens (modules) each one switches on,
 * and the ready-made staff roles. Modules are the app's tool keys (app/src/categories.js TOOLS).
 *
 * Permissions (what a role may do):
 *   pay          take payments (till, POS, send a prompt)
 *   refund       void / refund (cashiers without it ask a supervisor)
 *   stock_view   see items and stock
 *   stock_edit   change stock and prices
 *   reports      see reports (scope says how much: all | branch | shift | own)
 *   wallet       see the business wallet balance
 *   payout       move money out — ALWAYS only to the business's own Jamii Wallet or bank (Jamii never holds it)
 *   payout_prep  prepare a payout for the owner to approve
 *   staff        add, change, pause and remove staff
 *   post         post on Jamii Market and Jamii Live for the business
 *   settings     business settings, modules, roles
 */
export const PERMS = ['pay', 'refund', 'stock_view', 'stock_edit', 'reports', 'wallet', 'payout', 'payout_prep', 'staff', 'post', 'settings',
  // v15 institution switches
  'people', 'people_edit', 'kyc', 'fees', 'fees_manage', 'cash', 'expenses', 'timetable', 'lessons', 'marks', 'gate', 'canteen', 'announce', 'payroll', 'shifts'];
/** v15 what kind of organisation: picks which categories show first */
export const ORG_KINDS = [
  { key: 'business', label: 'Business', icon: 'store', sub: 'Shops, hotels, transport, services' },
  { key: 'institution', label: 'Institution', icon: 'county', sub: 'Schools, colleges, universities, hospitals' },
  { key: 'ngo', label: 'NGO / community', icon: 'gift', sub: 'NGOs, CBOs, churches, chamas' },
  { key: 'public_company', label: 'Public company', icon: 'briefcase', sub: 'Listed or large companies, chains' },
  { key: 'government', label: 'Government', icon: 'shield', sub: 'Counties, ministries, utilities' },
];
export const ORG_CATS = { business: null, institution: ['education', 'health', 'faith', 'public'], ngo: ['faith', 'professional', 'agri'], public_company: null, government: ['public', 'education', 'health', 'transport'] };

export const TIERS = [
  { key: 'solo', label: 'Solo / micro', who: 'Mama mboga, boda rider, fundi, kibanda, online seller', maxStaff: 1 },
  { key: 'small', label: 'Small', who: 'Duka, salon, small café, chemist, garage', maxStaff: 10 },
  { key: 'medium', label: 'Medium', who: 'Supermarket, hotel, private school, clinic, SACCO', maxStaff: 50 },
  { key: 'large', label: 'Large / chain', who: 'Chains, hospitals, bus companies, universities', maxStaff: null },
  { key: 'public', label: 'Public & institutions', who: 'Counties, water projects, churches, NGOs, co-operatives', maxStaff: null },
];
export const tierFor = (staffCount: number, category: string) => {
  if (['public', 'faith'].includes(category)) return 'public';
  if (staffCount <= 1) return 'solo';
  if (staffCount <= 10) return 'small';
  if (staffCount <= 50) return 'medium';
  return 'large';
};

/** The ten roles every business gets. tiles = which screens show on their staff home (filtered by the business's modules). */
type Role = { key: string; label: string; perms: string[]; scope: string; tiles: string[]; legacy: string; erp: string; ownerOnly?: boolean };
type TradeRole = { key: string; label: string; like: string; tiles: string[]; perms?: string[]; scope?: string; erp?: string };
type Sub = { key: string; label: string; kind?: string };
export type Category = { key: string; label: string; icon: string; kind: string; subs: Sub[]; modules: string[]; questions: Array<{ key: string; label: string; module: string }>; roles: TradeRole[]; ims?: unknown };
const ALL = '*';
export const COMMON_ROLES: Role[] = [
  { key: 'owner', label: 'Owner', perms: PERMS, scope: 'all', tiles: [ALL], legacy: 'owner', erp: 'admin', ownerOnly: true },
  { key: 'admin', label: 'Admin', perms: PERMS.filter((p) => p !== 'payout'), scope: 'all', tiles: [ALL], legacy: 'manager', erp: 'admin', ownerOnly: true },
  { key: 'branch_manager', label: 'Branch manager', perms: ['pay', 'refund', 'stock_view', 'stock_edit', 'reports', 'wallet', 'staff', 'people', 'people_edit', 'kyc', 'fees', 'fees_manage', 'cash', 'expenses', 'timetable', 'lessons', 'marks', 'gate', 'canteen', 'announce', 'shifts'], scope: 'branch', tiles: [ALL], legacy: 'manager', erp: 'admin' },
  { key: 'supervisor', label: 'Supervisor', perms: ['pay', 'refund', 'stock_view', 'reports'], scope: 'shift', tiles: ['pos', 'till', 'serve', 'visits', 'shop', 'links', 'reviews', 'collections'], legacy: 'operator', erp: 'supervisor' },
  { key: 'accountant', label: 'Accountant', perms: ['stock_view', 'reports', 'wallet', 'payout_prep', 'people', 'fees', 'cash', 'expenses', 'payroll'], scope: 'all', tiles: ['wallet', 'business', 'analytics', 'billing', 'paybills', 'erp'], legacy: 'operator', erp: 'accountant' },
  { key: 'cashier', label: 'Cashier', perms: ['pay', 'stock_view', 'reports'], scope: 'shift', tiles: ['pos', 'till', 'links', 'serve', 'visits', 'collections'], legacy: 'operator', erp: 'cashier' },
  { key: 'sales', label: 'Sales attendant', perms: ['pay', 'stock_view', 'reports'], scope: 'own', tiles: ['till', 'links', 'shop', 'pos'], legacy: 'operator', erp: 'cashier' },
  { key: 'stock_keeper', label: 'Stock keeper', perms: ['stock_view', 'stock_edit', 'reports'], scope: 'own', tiles: ['erp'], legacy: 'operator', erp: 'storekeeper' },
  { key: 'rider', label: 'Delivery / rider', perms: ['pay'], scope: 'own', tiles: ['shop', 'till'], legacy: 'operator', erp: 'cashier' },
  { key: 'marketing', label: 'Marketing', perms: ['stock_view', 'reports', 'post'], scope: 'all', tiles: ['promos', 'reviews', 'market', 'golive', 'analytics'], legacy: 'operator', erp: 'cashier' },
  { key: 'viewer', label: 'Viewer / auditor', perms: ['stock_view', 'reports', 'wallet'], scope: 'all', tiles: ['analytics', 'wallet', 'reviews', 'erp', 'billing'], legacy: 'operator', erp: 'accountant' },
];

// trade role helper: like(base role) + own label + tiles
const T = (key: string, label: string, like: string, tiles: string[], extra: Partial<TradeRole> = {}): TradeRole => ({ key, label, like, tiles, ...extra });
const S = (key: string, label: string, kind?: string): Sub => ({ key, label, kind });

/** 16 categories. kind = the dashboard family it uses (merchants.kind). modules = screens switched on by default;
 *  questions = yes/no set-up questions that switch extra modules on. */
export const CATEGORIES: Category[] = [
  {
    key: 'retail', label: 'Retail & shops', icon: 'store', kind: 'shop',
    subs: [S('supermarket', 'Supermarket', 'supermarket'), S('duka', 'Mini-mart / duka'), S('wholesale', 'Wholesale & distributor', 'supermarket'), S('hardware', 'Hardware'), S('electronics', 'Electronics & phones'), S('fashion', 'Fashion & shoes'), S('cosmetics', 'Cosmetics & beauty shop'), S('books', 'Books & stationery'), S('furniture', 'Furniture & home'), S('liquor', 'Liquor store'), S('butchery', 'Butchery'), S('agrovet', 'Agrovet')],
    modules: ['pos', 'erp', 'till', 'links', 'promos', 'analytics', 'business', 'shop', 'market'],
    questions: [{ key: 'delivery', label: 'Do you deliver to customers?', module: 'shop' }, { key: 'online', label: 'Sell online on Jamii Market?', module: 'market' }],
    roles: [T('shelf', 'Shelf attendant', 'sales', ['erp', 'till']), T('storekeeper', 'Storekeeper', 'stock_keeper', ['erp']), T('buyer', 'Buyer', 'stock_keeper', ['erp', 'business'], { erp: 'buyer' }), T('butcher', 'Butcher', 'sales', ['pos', 'till']), T('store_manager', 'Store manager', 'branch_manager', [ALL])]
  },
  {
    key: 'food', label: 'Food & drink', icon: 'grid', kind: 'restaurant',
    subs: [S('restaurant', 'Restaurant'), S('cafe', 'Café'), S('fastfood', 'Fast food'), S('bar', 'Bar & lounge'), S('club', 'Night club'), S('kibanda', 'Kibanda / food stall', 'business'), S('foodtruck', 'Food truck'), S('catering', 'Catering'), S('bakery', 'Bakery', 'shop')],
    modules: ['serve', 'bills_setup', 'erp', 'till', 'shop', 'analytics', 'promos', 'business'],
    questions: [{ key: 'delivery', label: 'Takeaway or delivery?', module: 'shop' }, { key: 'online', label: 'Show your menu on Jamii Market?', module: 'market' }],
    roles: [T('waiter', 'Waiter', 'sales', ['serve', 'till']), T('head_waiter', 'Head waiter', 'supervisor', ['serve', 'till', 'reviews']), T('chef', 'Chef', 'stock_keeper', ['serve', 'erp']), T('kitchen', 'Kitchen staff', 'stock_keeper', ['serve']), T('bartender', 'Bartender', 'cashier', ['serve', 'pos', 'till']), T('host', 'Host', 'sales', ['serve', 'shop']), T('restaurant_manager', 'Restaurant manager', 'branch_manager', [ALL])]
  },
  {
    key: 'stays', label: 'Hotels & stays', icon: 'county', kind: 'hotel', ims: 'guests',
    subs: [S('hotel', 'Hotel'), S('resort', 'Resort & lodge'), S('guesthouse', 'Guest house / B&B'), S('airbnb', 'Airbnb / short-stay host', 'business'), S('apartments', 'Serviced apartments'), S('hostel', 'Hostel'), S('campsite', 'Campsite')],
    modules: ['erp_more', 'till', 'links', 'analytics', 'business', 'billing'],
    questions: [{ key: 'restaurant', label: 'Restaurant or bar on site?', module: 'serve' }, { key: 'spa', label: 'Spa or extra services?', module: 'shop' }, { key: 'shop', label: 'A shop or minibar stock?', module: 'erp' }],
    roles: [T('receptionist', 'Receptionist', 'cashier', ['erp_more', 'till', 'links', 'billing']), T('reservations', 'Reservations', 'sales', ['erp_more', 'links']), T('night_auditor', 'Night auditor', 'viewer', ['analytics', 'billing', 'erp_more']), T('housekeeper', 'Housekeeper', 'stock_keeper', ['erp_more']), T('housekeeping_sup', 'Housekeeping supervisor', 'supervisor', ['erp_more', 'erp']), T('porter', 'Porter / concierge', 'rider', ['erp_more']), T('maintenance', 'Maintenance', 'stock_keeper', ['erp_more']), T('security', 'Security', 'viewer', ['erp_more'], { perms: [] }), T('waiter', 'Waiter', 'sales', ['serve', 'till']), T('chef', 'Chef', 'stock_keeper', ['serve', 'erp']), T('gm', 'General manager', 'branch_manager', [ALL])]
  },
  {
    key: 'health', label: 'Health', icon: 'shield', kind: 'hospital', ims: 'patients',
    subs: [S('hospital', 'Hospital'), S('clinic', 'Clinic / health centre'), S('pharmacy', 'Pharmacy / chemist', 'pharmacy'), S('lab', 'Laboratory'), S('dental', 'Dental'), S('optical', 'Optical'), S('maternity', 'Maternity'), S('vet', 'Vet clinic'), S('physio', 'Physiotherapy')],
    modules: ['visits', 'bills_setup', 'billing', 'erp_more', 'till', 'links', 'analytics', 'repeat', 'students', 'shifts', 'gate', 'idcards'],
    questions: [{ key: 'pharmacy', label: 'Do you dispense medicine?', module: 'erp' }, { key: 'insurance', label: 'Do you bill insurance (SHA, private)?', module: 'billing' }],
    roles: [T('records', 'Records clerk', 'sales', ['visits', 'billing']), T('triage', 'Triage nurse', 'sales', ['visits'], { perms: ['reports'] }), T('nurse', 'Nurse', 'sales', ['visits'], { perms: ['reports'] }), T('doctor', 'Doctor / clinical officer', 'sales', ['visits', 'erp_more'], { perms: ['reports'] }), T('pharmacist', 'Pharmacist', 'cashier', ['pos', 'erp', 'erp_more', 'visits']), T('lab_tech', 'Lab technician', 'sales', ['visits'], { perms: ['reports'] }), T('insurance_clerk', 'Insurance clerk', 'accountant', ['billing', 'visits']), T('med_super', 'Medical superintendent', 'branch_manager', [ALL])]
  },
  {
    key: 'education', label: 'Schools & institutions', icon: 'cap', kind: 'school', ims: 'students',
    subs: [S('daycare', 'Daycare / playgroup'), S('ecde', 'ECDE / kindergarten'), S('primary_public', 'Public primary school'), S('primary_private', 'Private primary school'),
    S('comprehensive', 'Comprehensive school (PP1 – Grade 9)'), S('jss', 'Junior school (Grade 7–9)'), S('senior_school', 'Senior school (Grade 10–12)'),
    S('secondary_mixed', 'Secondary: Grade 10–11 + Form 3–4 (CBE & 8-4-4)'), S('secondary_public', 'Public secondary school'), S('secondary_private', 'Private secondary school'), S('international', 'International school'),
    S('special', 'Special needs school'), S('boarding', 'Boarding school'), S('tvet', 'TVET / polytechnic'), S('college', 'College'), S('teachers_college', 'Teachers’ training college'),
    S('medical_college', 'Medical training college'), S('university_public', 'Public university'), S('university_private', 'Private university'), S('institute', 'Training institute'),
    S('tuition', 'Tuition centre'), S('driving', 'Driving school'), S('madrasa', 'Madrasa / religious school'), S('homeschool', 'Homeschool hub')],
    modules: ['ims', 'students', 'fees', 'cashbook', 'timetable', 'lessons', 'exams', 'gate', 'idcards', 'updates', 'shifts', 'payroll', 'billing', 'links', 'till', 'analytics'],
    questions: [{ key: 'canteen', label: 'A canteen or tuck shop?', module: 'canteen' }, { key: 'bus', label: 'School bus?', module: 'transport' }, { key: 'boarding', label: 'Boarding / hostels?', module: 'erp_more' }],
    roles: [T('principal', 'Principal / head teacher', 'branch_manager', [ALL]), T('deputy', 'Deputy principal', 'branch_manager', [ALL], { perms: ['people', 'people_edit', 'kyc', 'timetable', 'lessons', 'marks', 'announce', 'shifts', 'reports', 'staff', 'gate'] }),
    T('dean', 'Dean / director of studies', 'supervisor', ['timetable', 'lessons', 'exams', 'students', 'updates'], { perms: ['people', 'timetable', 'lessons', 'marks', 'announce', 'reports'] }),
    T('hod', 'Head of department', 'supervisor', ['timetable', 'lessons', 'exams', 'students'], { perms: ['people', 'lessons', 'marks', 'reports'] }),
    T('teacher', 'Teacher', 'viewer', ['timetable', 'lessons', 'exams', 'students'], { perms: ['people', 'lessons', 'marks'], scope: 'own' }),
    T('class_teacher', 'Class teacher', 'viewer', ['timetable', 'lessons', 'exams', 'students', 'updates'], { perms: ['people', 'lessons', 'marks', 'announce'], scope: 'own' }),
    T('lecturer', 'Lecturer', 'viewer', ['timetable', 'lessons', 'exams', 'students'], { perms: ['people', 'lessons', 'marks'], scope: 'own' }),
    T('tutor', 'Tutor', 'viewer', ['timetable', 'lessons', 'students'], { perms: ['people', 'lessons'], scope: 'own' }),
    T('bursar', 'Bursar', 'accountant', ['fees', 'cashbook', 'payroll', 'wallet', 'analytics', 'billing'], { erp: 'hr', perms: ['people', 'fees', 'fees_manage', 'cash', 'expenses', 'payroll', 'reports', 'wallet', 'payout_prep', 'pay'] }),
    T('fees_clerk', 'Fees clerk', 'cashier', ['fees', 'cashbook', 'till', 'links'], { perms: ['people', 'fees', 'cash', 'pay', 'reports'] }),
    T('registrar', 'Registrar / admissions', 'viewer', ['students', 'idcards', 'updates'], { perms: ['people', 'people_edit', 'kyc', 'announce'] }),
    T('exams_officer', 'Exams officer', 'viewer', ['exams', 'students'], { perms: ['people', 'marks', 'reports'] }),
    T('librarian', 'Librarian', 'viewer', ['students', 'erp_more'], { perms: ['people'] }),
    T('lab_tech', 'Lab technician', 'stock_keeper', ['erp', 'timetable']),
    T('nurse', 'School nurse', 'viewer', ['students'], { perms: ['people', 'kyc'] }),
    T('matron', 'Matron / boarding master', 'viewer', ['students', 'gate', 'shifts'], { perms: ['people', 'gate'] }),
    T('gate', 'Gate / security', 'viewer', ['gate'], { perms: ['gate'] }),
    T('canteen', 'Canteen attendant', 'cashier', ['canteen', 'pos'], { perms: ['canteen', 'pay', 'stock_view'] }),
    T('cook', 'Cook', 'stock_keeper', ['erp', 'shifts']), T('cleaner', 'Cleaner / support staff', 'viewer', ['shifts'], { perms: [] }),
    T('driver', 'Bus driver', 'rider', ['transport', 'shifts']), T('ict', 'ICT officer', 'viewer', ['students', 'idcards'], { perms: ['people', 'people_edit'] })]
  },
  {
    key: 'transport', label: 'Transport & logistics', icon: 'ticket', kind: 'transport',
    subs: [S('sacco', 'Matatu SACCO / owner'), S('boda', 'Boda boda group'), S('taxi', 'Taxi & ride'), S('bus', 'Long-distance bus'), S('staffbus', 'School / staff bus'), S('courier', 'Courier & parcels'), S('haulage', 'Trucks & haulage'), S('carhire', 'Car hire', 'business')],
    modules: ['transport', 'vehicles', 'erp_more', 'links', 'till', 'analytics', 'collections'],
    questions: [{ key: 'parcels', label: 'Do you carry parcels?', module: 'shop' }, { key: 'bookings', label: 'Seat bookings?', module: 'links' }],
    roles: [T('driver', 'Driver', 'rider', ['vehicles', 'transport']), T('conductor', 'Conductor', 'cashier', ['vehicles', 'till', 'transport']), T('marshal', 'Stage marshal', 'supervisor', ['transport']), T('booking_clerk', 'Booking clerk', 'cashier', ['transport', 'links', 'till']), T('parcel_clerk', 'Parcel clerk', 'cashier', ['transport', 'shop']), T('dispatcher', 'Dispatcher', 'supervisor', ['transport', 'vehicles']), T('fleet_manager', 'Fleet manager', 'branch_manager', [ALL]), T('treasurer', 'SACCO treasurer', 'accountant', ['wallet', 'analytics', 'business'])]
  },
  {
    key: 'auto', label: 'Auto & fuel', icon: 'bolt', kind: 'garage',
    subs: [S('fuel', 'Fuel station', 'fuel'), S('garage', 'Garage / mechanic'), S('carwash', 'Car wash'), S('spares', 'Spare parts', 'shop'), S('tyres', 'Tyres & batteries', 'shop'), S('caryard', 'Car yard', 'business'), S('parking', 'Parking operator', 'parking')],
    modules: ['serve', 'bills_setup', 'erp', 'erp_more', 'till', 'links', 'analytics', 'pos'],
    questions: [{ key: 'shop', label: 'A shop or parts counter?', module: 'pos' }, { key: 'bookings', label: 'Service bookings?', module: 'shop' }],
    roles: [T('pump', 'Pump attendant', 'cashier', ['till', 'erp_more']), T('shift_sup', 'Shift supervisor', 'supervisor', ['pos', 'till', 'erp_more', 'erp']), T('mechanic', 'Mechanic', 'sales', ['serve'], { perms: ['stock_view'] }), T('advisor', 'Service advisor', 'cashier', ['serve', 'links', 'till']), T('washer', 'Car-wash attendant', 'sales', ['serve', 'till']), T('parts_clerk', 'Parts clerk', 'cashier', ['pos', 'erp']), T('parking_att', 'Parking attendant', 'cashier', ['collections', 'till']), T('station_manager', 'Station manager', 'branch_manager', [ALL])]
  },
  {
    key: 'beauty', label: 'Beauty & wellness', icon: 'collect', kind: 'salon',
    subs: [S('salon', 'Salon'), S('barber', 'Barber'), S('spa', 'Spa & massage'), S('nails', 'Nail bar'), S('gym', 'Gym & fitness'), S('clinic', 'Beauty clinic')],
    modules: ['serve', 'bills_setup', 'shop', 'till', 'links', 'promos', 'repeat'],
    questions: [{ key: 'products', label: 'Do you sell products?', module: 'pos' }, { key: 'members', label: 'Memberships or packages?', module: 'repeat' }],
    roles: [T('stylist', 'Stylist / barber', 'sales', ['serve', 'till']), T('nail_tech', 'Nail technician', 'sales', ['serve', 'till']), T('therapist', 'Therapist', 'sales', ['serve', 'till']), T('trainer', 'Trainer', 'sales', ['serve', 'repeat']), T('receptionist', 'Receptionist', 'cashier', ['serve', 'shop', 'till', 'links']), T('salon_manager', 'Salon manager', 'branch_manager', [ALL])]
  },
  {
    key: 'events', label: 'Events & entertainment', icon: 'ticket', kind: 'events',
    subs: [S('organiser', 'Event organiser'), S('venue', 'Venue & halls'), S('cinema', 'Cinema'), S('sports', 'Sports club & arena'), S('gaming', 'Gaming centre', 'business'), S('tours', 'Tour operator', 'business')],
    modules: ['collections', 'till', 'links', 'promos', 'analytics', 'erp_more', 'golive'],
    questions: [{ key: 'vendors', label: 'Vendors or stalls at your events?', module: 'serve' }, { key: 'stream', label: 'Stream events on Jamii Live?', module: 'golive' }],
    roles: [T('usher', 'Gate usher', 'sales', ['collections'], { perms: [] }), T('ticketing', 'Ticketing clerk', 'cashier', ['collections', 'till', 'links']), T('vendor_coord', 'Vendor coordinator', 'supervisor', ['serve', 'collections']), T('promoter', 'Promoter', 'marketing', ['promos', 'links', 'golive']), T('security', 'Security', 'viewer', ['collections'], { perms: [] }), T('producer', 'Stream producer', 'marketing', ['golive']), T('event_manager', 'Event manager', 'branch_manager', [ALL])]
  },
  {
    key: 'professional', label: 'Professional services', icon: 'briefcase', kind: 'business',
    subs: [S('law', 'Law firm'), S('accounting', 'Accountant / auditor'), S('consultant', 'Consultant'), S('realestate', 'Real-estate agent'), S('insurance', 'Insurance agent'), S('architect', 'Architect / engineer'), S('cyber', 'Printing & cyber café'), S('it', 'IT services')],
    modules: ['billing', 'links', 'till', 'repeat', 'analytics', 'business'],
    questions: [{ key: 'retainers', label: 'Retainers or monthly clients?', module: 'repeat' }, { key: 'counter', label: 'A walk-in counter?', module: 'pos' }],
    roles: [T('partner', 'Partner', 'branch_manager', [ALL]), T('associate', 'Associate', 'sales', ['billing', 'links']), T('assistant', 'Assistant', 'sales', ['billing', 'links', 'till']), T('billing_clerk', 'Billing clerk', 'accountant', ['billing', 'links', 'wallet']), T('field_agent', 'Field agent', 'sales', ['links', 'till']), T('receptionist', 'Receptionist', 'cashier', ['till', 'links'])]
  },
  {
    key: 'property', label: 'Property & rentals', icon: 'house', kind: 'business',
    subs: [S('landlord', 'Landlord'), S('manager', 'Property manager / agency'), S('hostel', 'Hostel'), S('coworking', 'Co-working'), S('storage', 'Storage'), S('land', 'Land seller')],
    modules: ['billing', 'repeat', 'links', 'till', 'analytics', 'business'],
    questions: [{ key: 'meters', label: 'Water or power sub-meters?', module: 'billing' }, { key: 'listings', label: 'List units or plots on Jamii Market?', module: 'market' }],
    roles: [T('caretaker', 'Caretaker', 'sales', ['billing', 'till']), T('rent_collector', 'Rent collector', 'cashier', ['billing', 'links', 'till']), T('property_manager', 'Property manager', 'branch_manager', [ALL]), T('fundi', 'Maintenance fundi', 'stock_keeper', ['billing'], { perms: [] }), T('security', 'Security', 'viewer', ['billing'], { perms: [] })]
  },
  {
    key: 'agri', label: 'Agriculture', icon: 'gift', kind: 'business',
    subs: [S('farm', 'Farm'), S('dairy', 'Dairy & milk collection'), S('coop', 'Farmers’ co-operative'), S('agrodealer', 'Agro-dealer', 'shop'), S('poultry', 'Poultry'), S('fish', 'Fish farming'), S('greenhouse', 'Greenhouse'), S('trader', 'Produce trader')],
    modules: ['billing', 'erp', 'links', 'till', 'analytics', 'business', 'collections'],
    questions: [{ key: 'farmers', label: 'Do you pay farmers for deliveries?', module: 'business' }, { key: 'sell', label: 'Sell produce on Jamii Market?', module: 'market' }],
    roles: [T('collection_clerk', 'Collection clerk', 'sales', ['collections', 'billing']), T('grader', 'Grader', 'stock_keeper', ['erp']), T('field_officer', 'Field officer', 'sales', ['billing', 'links']), T('farm_manager', 'Farm manager', 'branch_manager', [ALL]), T('store_clerk', 'Store clerk', 'stock_keeper', ['erp']), T('treasurer', 'Co-op treasurer', 'accountant', ['wallet', 'business', 'analytics', 'billing'])]
  },
  {
    key: 'faith', label: 'Faith & community', icon: 'gift', kind: 'church',
    subs: [S('church', 'Church'), S('mosque', 'Mosque'), S('temple', 'Temple'), S('chama', 'Chama'), S('welfare', 'Welfare group'), S('ngo', 'NGO / CBO'), S('team', 'Sports team'), S('alumni', 'Alumni group')],
    modules: ['collections', 'till', 'links', 'repeat', 'billing', 'erp_more', 'promos'],
    questions: [{ key: 'projects', label: 'Harambee or building projects?', module: 'collections' }, { key: 'stream', label: 'Stream services on Jamii Live?', module: 'golive' }],
    roles: [T('treasurer', 'Treasurer', 'accountant', ['wallet', 'billing', 'analytics', 'collections']), T('secretary', 'Secretary', 'viewer', ['billing', 'promos'], { perms: ['reports', 'post'] }), T('usher', 'Usher / collector', 'cashier', ['collections', 'till']), T('project_lead', 'Project lead', 'supervisor', ['collections', 'links']), T('chair', 'Chair (approves)', 'branch_manager', [ALL]), T('clergy', 'Clergy (view only)', 'viewer', ['analytics', 'collections'])]
  },
  {
    key: 'trades', label: 'Home & trade services', icon: 'settings', kind: 'business',
    subs: [S('plumber', 'Plumber'), S('electrician', 'Electrician'), S('builder', 'Builder / mason'), S('carpenter', 'Carpenter'), S('cleaning', 'Cleaning company'), S('laundry', 'Laundry'), S('security', 'Security company'), S('movers', 'Movers'), S('gas', 'Gas delivery', 'shop'), S('water', 'Water vendor')],
    modules: ['serve', 'bills_setup', 'links', 'till', 'repeat', 'analytics'],
    questions: [{ key: 'materials', label: 'Do you keep materials or stock?', module: 'erp' }, { key: 'contracts', label: 'Monthly contracts?', module: 'repeat' }],
    roles: [T('fundi', 'Technician / fundi', 'sales', ['serve', 'till', 'links']), T('team_lead', 'Team lead', 'supervisor', ['serve', 'links', 'till']), T('dispatcher', 'Dispatcher', 'supervisor', ['serve']), T('guard', 'Guard', 'viewer', ['serve'], { perms: [] }), T('laundry_att', 'Laundry attendant', 'cashier', ['serve', 'till'])]
  },
  {
    key: 'online', label: 'Online sellers & creators', icon: 'video', kind: 'business',
    subs: [S('shop', 'Online shop'), S('social', 'Instagram / TikTok seller'), S('creator', 'Content creator'), S('artist', 'Artist / musician'), S('photographer', 'Photographer'), S('digital', 'Digital services')],
    modules: ['market', 'links', 'till', 'golive', 'shop', 'promos', 'analytics'],
    questions: [{ key: 'stock', label: 'Do you keep stock?', module: 'erp' }, { key: 'bookings', label: 'Take bookings?', module: 'shop' }],
    roles: [T('assistant', 'Assistant', 'marketing', ['market', 'links', 'shop']), T('packer', 'Packer', 'stock_keeper', ['shop', 'erp']), T('rider', 'Rider', 'rider', ['shop']), T('editor', 'Editor / producer', 'marketing', ['golive', 'market'])]
  },
  {
    key: 'media', label: 'Media', icon: 'radio', kind: 'media',
    subs: [S('tv', 'TV station'), S('radio', 'Radio station'), S('news', 'Newspaper or news site'), S('podcast', 'Podcast'), S('production', 'Film and video production')],
    modules: ['golive', 'market', 'links', 'till', 'promos', 'analytics', 'business'],
    questions: [{ key: 'adverts', label: 'Do you sell adverts?', module: 'billing' }, { key: 'events', label: 'Do you sell event tickets?', module: 'collections' }],
    roles: [T('presenter', 'Presenter', 'marketing', ['golive']), T('editor', 'Editor / producer', 'marketing', ['golive', 'market']), T('ad_sales', 'Advert sales', 'sales', ['links', 'billing', 'till'])]
  },
  {
    key: 'public', label: 'Public sector & utilities', icon: 'county', kind: 'county',
    subs: [S('county', 'County revenue'), S('market_fees', 'Market fees'), S('parking', 'Parking'), S('cess', 'Cess'), S('permits', 'Business permits'), S('water', 'Water project / utility', 'business'), S('public_hospital', 'Public hospital', 'hospital'), S('office', 'Government office', 'business')],
    modules: ['county', 'enforce', 'billing', 'erp_more', 'links', 'analytics', 'collections'],
    questions: [{ key: 'enforce', label: 'Enforcement officers in the field?', module: 'enforce' }, { key: 'bills', label: 'Monthly bills (water, rent)?', module: 'repeat' }],
    roles: [T('collector', 'Revenue collector', 'cashier', ['county', 'collections', 'till']), T('enforcer', 'Enforcement officer', 'viewer', ['enforce'], { perms: ['reports'] }), T('revenue_sup', 'Revenue supervisor', 'supervisor', ['county', 'enforce', 'analytics']), T('finance_officer', 'Finance officer', 'accountant', ['wallet', 'analytics', 'billing', 'county']), T('chief_officer', 'Chief officer', 'branch_manager', [ALL]), T('auditor', 'Auditor', 'viewer', ['analytics', 'county', 'billing'])]
  },
];
export const OTHER: Category = { key: 'other', label: 'Other', icon: 'store', kind: 'business', subs: [S('other', 'Other business')], modules: ['till', 'links', 'repeat', 'promos', 'shop', 'erp', 'analytics', 'business'], questions: [], roles: [] };

/** Screens every business has whatever its category */
export const ALWAYS = ['wallet', 'team', 'grow', 'paybills', 'reviews', 'printer', 'kit', 'integrations'];
/** Every module an owner may switch on in Settings → Features */
export const ALL_MODULES = ['ims', 'students', 'fees', 'cashbook', 'timetable', 'lessons', 'exams', 'gate', 'canteen', 'idcards', 'updates', 'shifts', 'payroll', 'pos', 'erp', 'erp_more', 'till', 'links', 'repeat', 'promos', 'serve', 'visits', 'bills_setup', 'shop', 'business', 'analytics', 'billing', 'transport', 'vehicles', 'county', 'enforce', 'collections', 'market', 'golive'];

export const categoryByKey = (k: string): Category => CATEGORIES.find((c) => c.key === k) || OTHER;
/** Which category an older business (merchants.kind only) belongs to */
const KIND_TO_CAT: Record<string, string[]> = { supermarket: ['retail', 'supermarket'], shop: ['retail', 'duka'], restaurant: ['food', 'restaurant'], hotel: ['stays', 'hotel'], hospital: ['health', 'hospital'], pharmacy: ['health', 'pharmacy'], school: ['education', 'primary'], county: ['public', 'county'], transport: ['transport', 'sacco'], church: ['faith', 'church'], media: ['media', 'tv'], events: ['events', 'organiser'], salon: ['beauty', 'salon'], garage: ['auto', 'garage'], fuel: ['auto', 'fuel'], parking: ['auto', 'parking'], business: ['other', 'other'] };
export const categoryForKind = (kind: string) => KIND_TO_CAT[kind] || ['other', 'other'];
export const kindFor = (catKey: string, subKey: string) => { const c = categoryByKey(catKey); return c.subs.find((s) => s.key === subKey)?.kind || c.kind; };

/** Default modules for a category + yes answers */
export function modulesFor(catKey: string, answers: Record<string, boolean> = {}) {
  const c = categoryByKey(catKey);
  const extra = (c.questions || []).filter((q) => answers[q.key]).map((q) => q.module);
  return [...new Set([...c.modules, ...extra])];
}

/** All role templates for a category: 10 common roles, then that trade's roles (perms inherited from `like`). */
export function rolesFor(catKey: string) {
  const c = categoryByKey(catKey);
  const base = Object.fromEntries(COMMON_ROLES.map((r) => [r.key, r]));
  const trade = (c.roles || []).map((t) => {
    const b = base[t.like];
    return { key: t.key, label: t.label, perms: t.perms || b.perms, scope: t.scope || b.scope, tiles: t.tiles, legacy: b.legacy, erp: t.erp || b.erp, trade: true, ownerOnly: false };
  });
  return [...COMMON_ROLES.map((r) => ({ ...r, trade: false })), ...trade.filter((t) => !base[t.key])];
}

export const PEOPLE_WORD = { education: 'students', health: 'patients', stays: 'guests', faith: 'members', public: 'citizens' };
export const catalog = () => ({
  orgKinds: ORG_KINDS, orgCats: ORG_CATS, tiers: TIERS, categories: [...CATEGORIES, OTHER].map(({ key, label, icon, kind, subs, modules, questions }) =>
    ({ key, label, icon, kind, subs: subs.map(({ key: k, label: l }) => ({ key: k, label: l })), modules, questions, roles: rolesFor(key).map(({ key: rk, label: rl, perms, scope, tiles, trade }) => ({ key: rk, label: rl, perms, scope, tiles, trade })) })),
  perms: PERMS, modules: ALL_MODULES, always: ALWAYS
});