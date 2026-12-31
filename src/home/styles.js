/**
 * The home styles. A style is a list of tools (big icons) and a list of blocks (see blocks.jsx). To make a new one, add it here
 * and its id to STYLES in convex/jamii/cbi/rules.ts. Scan to pay and My QR always stand on top, whatever the style.
 */
export const STYLES = [
  // ---- by what you like
  { id: 'mix', name: 'Jamii Mix', sub: 'A bit of everything', icon: 'home', color: '#C2410C', draw: 'tiles wide two row' },
  { id: 'news', name: 'News', sub: 'What happens now, politics, money', icon: 'news', color: '#1D5FBF', draw: 'wide two wide row', tab: 'all',
    tools: [['/news', 'news', 'All news'], ['/live?tab=tv', 'live', 'TV'], ['/live?tab=radio', 'headphones', 'Radio'], ['/podcasts', 'mic', 'Podcasts']], blocks: ['story:breaking', 'story:politics', 'wire:news', 'tv', 'story:business', 'wire:world', 'story:sports', 'wire:health', 'listen'] },
  { id: 'reels', name: 'Videos and reels', sub: 'Short videos, one after another', icon: 'play', color: '#B8276F', draw: 'tall tall row', tab: 'videos',
    tools: [['/onea/reels', 'play', 'Reels'], ['/live/swipe', 'live', 'Live swipe'], ['/sounds', 'music', 'Sounds'], ['/live/post', 'plus', 'Post a video']], blocks: ['wire:shorts', 'clips', 'story:comedy', 'live', 'wire:entertainment', 'wire:shorts', 'story:drama'] },
  { id: 'market', name: 'Market', sub: 'Deals, auctions and shops', icon: 'bag', color: '#9A6200', draw: 'four row two', tab: 'market',
    tools: [['/market', 'bag', 'Market'], ['/market/auctions', 'gavel', 'Auctions'], ['/market/orders', 'package', 'My orders'], ['/market/cart', 'cart', 'Cart']], blocks: ['deals', 'four', 'glow', 'phones', 'auctions', 'home', 'style', 'shops', 'cars', 'farm', 'land', 'more'] },
  { id: 'movies', name: 'Movies and fun', sub: 'Films, drama, comedy and music', icon: 'film', color: '#A61B1B', draw: 'wide tall row', tab: 'videos',
    tools: [['/netiplay', 'film', 'Netiplay'], ['/live', 'live', 'Live TV'], ['/sounds', 'music', 'Sounds'], ['/events', 'ticket', 'Events']], blocks: ['story:movies', 'wire:drama', 'story:comedy', 'live', 'wire:entertainment', 'wire:movies', 'events', 'listen'] },
  { id: 'learn', name: 'Learn and work', sub: 'Jobs, skills, education, technology', icon: 'cap', color: '#0B7285', draw: 'row wide two', tab: 'jobs',
    tools: [['/jobs', 'briefcase', 'Jobs'], ['/profiles', 'user', 'My profile'], ['/bookings/c/class', 'cap', 'Classes'], ['/ai/tools', 'sparkle', 'Quick AI']], blocks: ['story:education', 'classes', 'wire:technology', 'story:talks', 'pros', 'wire:business', 'wire:farming', 'listen'] },
  { id: 'faith', name: 'Faith and family', sub: 'Church, home, children and health', icon: 'family', color: '#6B3FC4', draw: 'two wide row', tab: 'following',
    tools: [['/family', 'family', 'Family'], ['/collect', 'collect', 'Collect money'], ['/calendar', 'calendar', 'Calendar'], ['/onea/groups', 'users', 'Groups']], blocks: ['story:faith', 'story:education', 'health', '!family', 'wire:health', 'home', 'events', 'classes', '!together', 'wire:talks'] },
  { id: 'out', name: 'Go out and travel', sub: 'Events, hotels, food and trips', icon: 'ticket', color: '#17713F', draw: 'wide row wide', tab: 'events',
    tools: [['/events', 'ticket', 'Events'], ['/bookings', 'calendar', 'Bookings'], ['/getgo', 'bus', 'Travel'], ['/my-events', 'heart', 'My tickets']], blocks: ['events', 'trip', 'table', 'tour', '!go', 'hall', 'sport', 'beauty', 'story:entertainment', 'stay'] },
  // ---- by your work
  { id: 'creator', name: 'Content creator', sub: 'Post, go live, grow and earn', icon: 'video', color: '#B8276F', work: true, draw: 'tools tall row', tab: 'trending',
    tools: [['/live/post', 'plus', 'Post a video'], ['/live/studio', 'broadcast', 'Go live'], ['/onea/studio', 'grid', 'My studio'], ['/ai/studio', 'sparkle', 'Design'], ['/leaders', 'star', 'Leaders'], ['/ads/endorse', 'collect', 'Paid posts'], ['/onea/ads', 'bell', 'Advertise'], ['/sounds', 'music', 'Sounds']], blocks: ['wire:shorts', 'big:trending', 'story:entertainment', 'clips', 'wire:comedy', 'posts:trending'] },
  { id: 'shop', name: 'Shop', sub: 'Sales, stock and customers', icon: 'store', color: '#C2410C', work: true, biz: true, draw: 'tools two row', tab: 'market',
    tools: [['/merchant', 'store', 'My business'], ['/erp/pos', 'scan', 'Till'], ['/erp', 'package', 'Stock'], ['/market/sales', 'receipt', 'Online orders'], ['/market/my', 'bag', 'Market shop'], ['/merchant/promos', 'bell', 'Offers'], ['/merchant/analytics', 'activity', 'Numbers'], ['/onea/ads', 'collect', 'Advertise']], blocks: ['story:business', 'glow', 'small:companies', '!parcel', 'shops', 'wire:business'] },
  { id: 'food', name: 'Hotel and food', sub: 'Tables, rooms, kitchen and bookings', icon: 'house', color: '#0B7285', work: true, biz: true, draw: 'tools wide row', tab: 'market',
    tools: [['/serve', 'grid', 'Tables, orders'], ['/merchant/bookings', 'calendar', 'Bookings'], ['/merchant/kitchen', 'fire', 'Kitchen'], ['/serve/setup', 'settings', 'Menu'], ['/erp', 'package', 'Stock'], ['/serve/eod', 'receipt', 'End of day'], ['/merchant/reviews', 'star', 'Reviews'], ['/merchant', 'store', 'My business']], blocks: ['farm', 'table', 'story:business', 'stay', 'small:companies', 'hall'] },
  { id: 'transport', name: 'Transport', sub: 'Trips, parcels and fares', icon: 'bus', color: '#17713F', work: true, draw: 'tools row two', tab: 'all',
    tools: [['/getgo/drive', 'bus', 'Drive now'], ['/getgo/drive/history', 'receipt', 'My trips'], ['/getgo/parcel', 'package', 'Parcels'], ['/map', 'mapPin', 'Map'], ['/getgo/manage', 'calendar', 'Buses'], ['/merchant/vehicles', 'grid', 'Vehicles'], ['/wallet', 'wallet', 'Wallet'], ['/cover', 'shield', 'Insurance']], blocks: ['story:news', 'cars', 'wire:business', 'table', 'story:sports', '!go'] },
  { id: 'school', name: 'School', sub: 'Students, fees, classes and marks', icon: 'cap', color: '#1D5FBF', work: true, biz: true, draw: 'tools two wide', tab: 'schools',
    tools: [['/inst', 'cap', 'Today'], ['/inst/people', 'users', 'Students'], ['/inst/fees', 'wallet', 'Fees'], ['/inst/timetable', 'calendar', 'Timetable'], ['/inst/exams', 'check', 'Marks'], ['/inst/rollcall', 'eye', 'Roll call'], ['/inst/updates', 'bell', 'Tell parents'], ['/inst/idcards', 'user', 'ID cards']], blocks: ['story:education', 'wire:talks', 'classes', 'wire:technology', 'small:companies', 'wire:health'] },
  { id: 'health', name: 'Health', sub: 'Patients, visits and bookings', icon: 'shield', color: '#0B7285', work: true, biz: true, draw: 'tools row wide', tab: 'companies',
    tools: [['/serve', 'family', 'Visits'], ['/merchant/bookings', 'calendar', 'Bookings'], ['/inst/people', 'users', 'Patients'], ['/merchant/billing', 'receipt', 'Bills'], ['/erp', 'package', 'Medicine stock'], ['/merchant/chat', 'message', 'Messages'], ['/merchant/reviews', 'star', 'Reviews'], ['/merchant', 'store', 'My business']], blocks: ['story:health', 'wire:health', 'health', 'story:news', 'wire:talks', 'small:companies'] },
  { id: 'pro', name: 'Professional', sub: 'Clients, jobs and appointments', icon: 'briefcase', color: '#475569', work: true, draw: 'tools two row', tab: 'jobs',
    tools: [['/pros/bookings', 'calendar', 'Appointments'], ['/profiles', 'user', 'My profile'], ['/jobs', 'briefcase', 'Jobs'], ['/field', 'mapPin', 'Field work'], ['/chat', 'message', 'Clients'], ['/calendar', 'clock', 'Calendar'], ['/wallet', 'wallet', 'Wallet'], ['/ai/tools', 'sparkle', 'Quick AI']], blocks: ['story:business', 'pros', 'wire:technology', 'wire:talks', 'small:companies', 'story:news'] },
  { id: 'media', name: 'Media station', sub: 'Newsroom, live and adverts', icon: 'broadcast', color: '#8A1538', work: true, draw: 'tools wide wide', tab: 'trending',
    tools: [['/news/desk', 'edit', 'Newsroom'], ['/live/studio', 'broadcast', 'Go live'], ['/live/health', 'activity', 'Station check'], ['/live/guide', 'calendar', 'Programmes'], ['/ads', 'bell', 'Adverts'], ['/onea/studio', 'grid', 'My posts'], ['/leaders', 'star', 'Leaders'], ['/ai/studio', 'sparkle', 'Design']], blocks: ['story:breaking', 'story:politics', 'wire:news', 'big:trending', 'story:sports', 'wire:world'] },
  { id: 'public', name: 'County, church, group', sub: 'Members, collections and messages', icon: 'county', color: '#6B3FC4', work: true, biz: true, draw: 'tools two wide', tab: 'companies',
    tools: [['/merchant', 'store', 'Today'], ['/merchant/sessions/new', 'collect', 'Collect money'], ['/merchant/messages', 'message', 'Send messages'], ['/merchant/billing', 'users', 'Members'], ['/services/desk', 'help', 'Requests'], ['/events/new', 'ticket', 'New event'], ['/live/studio', 'broadcast', 'Go live'], ['/merchant/team', 'user', 'Team']], blocks: ['story:news', 'events', 'story:politics', 'hall', 'small:companies', 'wire:faith'] },
];
export const styleOf = (id) => STYLES.find((s) => s.id === id) || STYLES[0];

const BY_KIND = { shop: 'shop', salon: 'shop', garage: 'shop', restaurant: 'food', hotel: 'food', transport: 'transport', school: 'school', hospital: 'health', church: 'public', county: 'public', business: 'pro' };
const BY_PICK = { news: 'news', politics: 'news', business: 'news', sports: 'news', reels: 'reels', comedy: 'reels', entertainment: 'reels', shopping: 'market', auctions: 'market', fashion: 'market', property: 'market', cars: 'market', movies: 'movies', music: 'movies', education: 'learn', technology: 'learn', jobs: 'learn', farming: 'learn', faith: 'faith', family: 'faith', health: 'faith', travel: 'out', events: 'out', food: 'out' };
/** The style that fits: a business first, else what most of the chosen subjects point to. */
export function suggest(picks, kind) {
  if (kind && BY_KIND[kind]) return BY_KIND[kind];
  const n = {}; for (const p of picks) { const s = BY_PICK[p]; if (s) n[s] = (n[s] || 0) + 1; }
  const [best, second] = Object.entries(n).sort((a, b) => b[1] - a[1]); return best && (!second || best[1] > second[1]) ? best[0] : 'mix';
}
export const PICK_ICONS = { news: 'news', politics: 'county', sports: 'star', comedy: 'smile', music: 'music', movies: 'film', entertainment: 'heart', reels: 'play', shopping: 'bag', auctions: 'gavel', fashion: 'gift', food: 'fire', travel: 'bus', events: 'ticket', business: 'activity', jobs: 'briefcase', education: 'cap', technology: 'bolt', farming: 'grid', faith: 'shieldCheck', family: 'family', property: 'house', cars: 'scan', health: 'shield' };
