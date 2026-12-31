/**
 * v18.2 words and numbers for the demo data. Everything here is made up: no real companies, no real people, no photos.
 * Pictures are drawn by the app itself (colour + symbol), so they never break and need no outside website.
 */
export const DEMO_PEOPLE = 10_000;

// ------------------------------------------------------------------ pictures (tiny SVGs, no internet needed)
const COLORS = [['#F26A12', '#FFC08A'], ['#0E8F8C', '#8FE0D2'], ['#6D28D9', '#C9B8FF'], ['#1D4ED8', '#9CC5FF'], ['#BE185D', '#FBB1D3'], ['#15803D', '#9BEBB5'], ['#B45309', '#FCD980'], ['#334155', '#A9B8CC']];
const hash = (s) => { let h = 7; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
export function pic(symbol, seed = symbol, w = 400, h = 300) {
  const n = hash(seed); const [a, b] = COLORS[n % COLORS.length]; const s = Math.round(Math.min(w, h) * 0.46);
  return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}'><linearGradient id='g' x2='1' y2='1'><stop stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient><rect width='${w}' height='${h}' fill='url(#g)'/><circle cx='${40 + (n % (w - 80))}' cy='${n % 3 ? h : 0}' r='${Math.round(h * 0.42)}' fill='#fff' opacity='.16'/><circle cx='${w / 2}' cy='${h / 2}' r='${Math.round(s * 0.78)}' fill='#fff' opacity='.22'/><text x='${w / 2}' y='${Math.round(h / 2 + s * 0.35)}' font-size='${s}' text-anchor='middle'>${symbol}</text></svg>`);
}
/** Avatar with initials. Built in SQL for all 10,000 people: 'AVATAR_A' || colour || 'AVATAR_B' || initials || 'AVATAR_C' */
export const AVATAR = ["data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 96'%3E%3Crect width='96' height='96' fill='%23", "'/%3E%3Ctext x='48' y='61' font-family='Poppins,Arial,sans-serif' font-size='36' font-weight='700' fill='%23fff' text-anchor='middle'%3E", '%3C/text%3E%3C/svg%3E'];
export const AVATAR_COLORS = ['C2410C', '0F766E', '6D28D9', '1D4ED8', 'BE185D', '15803D', 'B45309', '334155', '7C2D12', '4338CA'];

// ------------------------------------------------------------------ people
export const FIRST = `WANJIRU BRIAN FAITH PETER GRACE DAVID MERCY JAMES ANN JOHN ACHIENG KEVIN LILIAN SAMUEL ESTHER COLLINS JOYCE DENNIS NAOMI VICTOR AMINA HASSAN FATUMA OMAR ZAINAB YUSUF HALIMA ALI CHEBET KIPKEMBOI JEPKOECH KIPLAGAT CHERONO KIBET ATIENO ODHIAMBO AKINYI OCHIENG ADHIAMBO OKOTH NJERI KARIUKI WAMBUI MWANGI NYAMBURA KAMAU WANGARI MAINA MUTHONI NJOROGE MWENDE MUTUA NDUNGE MUSYOKA KAVATA KYALO NEKESA WAFULA NASIMIYU BARASA NAFULA SIMIYU KERUBO NYABUTO MORAA ONDIEKI PAULINE STEPHEN CAROLINE ERIC DIANA GEORGE WINNIE PATRICK SHARON MARTIN RUTH ISAAC CYNTHIA FELIX IRENE CALEB AGNES MOSES`.split(/\s+/);
export const LAST = `KAMAU OTIENO NJERI MWANGI ACHIENG KIPROTICH WAMBUI MUTUA NGATHIA OCHIENG KIMANI ODUOR CHEPKOECH KARANJA WANYAMA NJUGUNA OMONDI KIPCHUMBA GITAU ANYANGO MUTISO KIRUI WAWERU OWINO KOECH NDUNGU AWUOR LANGAT GICHURU OUMA ROTICH MACHARIA ONYANGO CHERUIYOT KINYUA AUMA BETT MURIITHI OKELLO TANUI MURIMI WERE SANG GITHINJI OPIYO KORIR NYAGA ODERO CHEPNGETICH MUNENE JUMA ABDI MOHAMED SALIM BAKARI SAID HUSSEIN IBRAHIM ADAN NOOR MUSEMBI KILONZO NZIOKA MUTHAMA MULI KIOKO NDETI MAKAU KITHEKA MUTUKU WEKESA KHAEMBA MASINDE WANJALA SITATI MAKOKHA KUNDU SIFUNA NAMUNYAK LEKISHON NYAMWEYA OGARO MOMANYI NYABOKE ARAMBE MOGAKA BOSIRE MWENDWA GATHONI NDERITU KAGWE THUKU WACHIRA MUGO NJAGI IRERI MBOGO KATHURIMA MWITI KABERIA`.split(/\s+/);
export const AREAS = [['CBD, Nairobi', -1.2864, 36.8172], ['Westlands, Nairobi', -1.2676, 36.8108], ['Kilimani, Nairobi', -1.2921, 36.7856], ['Kasarani, Nairobi', -1.2219, 36.8986], ['Rongai', -1.3963, 36.7447], ['Thika', -1.0333, 37.0693], ['Kitengela', -1.4762, 36.9617], ['Ruaka', -1.2056, 36.7818], ['Karen, Nairobi', -1.3197, 36.7073], ['Embakasi, Nairobi', -1.3226, 36.8984],
['Mombasa', -4.0435, 39.6682], ['Nyali, Mombasa', -4.0220, 39.7080], ['Kisumu', -0.0917, 34.7680], ['Nakuru', -0.3031, 36.0800], ['Eldoret', 0.5143, 35.2698], ['Nyeri', -0.4201, 36.9476], ['Machakos', -1.5177, 37.2634], ['Meru', 0.0470, 37.6496], ['Malindi', -3.2192, 40.1169], ['Kakamega', 0.2827, 34.7519]];
// headline · symbol · skills
export const JOBS = [
  'Software developer|JavaScript,React,SQL', 'Accountant, SME books and tax|Accounting,Payroll,Excel', 'Graphic designer|Branding,Posters,Canva', 'Licensed electrician|Wiring,Solar,Safety', 'Registered nurse, home care|Patient care,First aid,Elderly care', 'Sales lead, wholesale goods|Sales,Negotiation,Excel', 'Chef, events catering|Catering,Pastry,Menu planning', 'Plumber and tiler|Plumbing,Water tanks,Tiling', 'Advocate, land and contracts|Conveyancing,Contracts,Company law', 'Driver and logistics coordinator|Driving,Logistics,Fleet',
  'Primary school teacher|CBC,Lesson planning,Mathematics', 'Hair stylist and braider|Braiding,Weaving,Hair care', 'Barber|Fades,Shaving,Customer care', 'Photographer and video editor|Photography,Editing,Drone', 'Dairy farmer|Dairy,Feeds,Silage', 'Boda boda rider|Riding,Deliveries,Road safety', 'Tailor, African wear|Tailoring,Kitenge,Alterations', 'Phone repair technician|Screens,Soldering,Software', 'Real estate agent|Lettings,Viewings,Valuation', 'Civil engineer|Site work,AutoCAD,Costing',
  'Pharmaceutical technologist|Dispensing,Stock,Customer care', 'Motor mechanic|Engines,Diagnostics,Servicing', 'Event planner|Weddings,Budgets,Vendors', 'Digital marketer|Social media,Adverts,Copywriting', 'Carpenter and furniture maker|Joinery,Design,Finishing', 'Clinical officer|Diagnosis,Counselling,Records', 'Bookshop owner|Retail,Stock,Schools supply', 'DJ and sound engineer|Mixing,Live sound,Lighting', 'Agronomist|Soil testing,Irrigation,Crop advice', 'Fitness coach|Strength,Running,Group classes',
  'Cyber and e-services operator|Printing,iTax help,Typing', 'Interior decorator|Curtains,Colour,Space planning', 'Swahili and English translator|Translation,Transcription,Proofreading', 'Security supervisor|Guarding,Reports,First aid', 'Hotel front office manager|Reservations,Guest care,Billing', 'Welder and fabricator|Gates,Grills,MIG', 'Beautician and make-up artist|Make-up,Nails,Skin care', 'Data analyst|Excel,SQL,Dashboards', 'Tour guide|Wildlife,Hiking,Languages', 'Baker|Cakes,Bread,Decorating',
].map((x) => { const [headline, s] = x.split('|'); return { headline, skills: s.split(',') }; });

// ------------------------------------------------------------------ market: 12 things per item category → symbol|title|price|unit|kind
const items = (s) => s.trim().split('\n').map((l) => { const [symbol, title, price, unit, kind] = l.trim().split('|'); return { symbol, title, price: Number(price), unit: unit || null, kind: kind || 'product' }; });
export const ITEMS = {
  phones: items(`📱|Smartphone 128GB, dual SIM|18499
    📱|Smartphone 256GB, 5G|34999
    📱|Refurbished phone 64GB|12500
    ☎️|Feature phone with torch|1650
    🔋|Power bank 20,000mAh|2499
    🔌|Fast charger 33W|1200
    🎧|Wireless earbuds|2800
    🛡️|Tempered glass protector|300
    📲|Phone cover, shockproof|550
    ⌚|Smart watch, heart-rate|3900
    🔧|Screen replacement, same day|2500|from|service
    💾|Data recovery|1800|from|service`),
  electronics: items(`📺|43-inch smart TV|28500
    📺|32-inch digital TV|14500
    🔊|Home theatre 3.1|11900
    📻|Portable FM radio|1900
    💻|Laptop 14-inch, 8GB RAM|38900
    🖨️|Ink tank printer|21500
    🧊|Double-door fridge 138L|32900
    🌀|Standing fan|3400
    🍳|2-burner gas cooker|3200
    🫖|Electric kettle 1.8L|1450
    💡|Solar lights kit, 4 rooms|8900
    📷|CCTV kit, 4 cameras|17500`),
  fashion: items(`👗|Ankara maxi dress|3500
    👔|Kitenge shirt, men|2200
    👡|Beaded sandals|1500
    👜|Kiondo handbag|2800
    👟|Canvas sneakers|1900
    👖|Denim jeans|1600
    🧥|Fleece hoodie|1750
    👠|Block heels|2400
    🎒|School backpack|1400
    🧢|Embroidered cap|700
    📿|Maasai bead necklace|950
    🧣|Leso pair|900`),
  beauty: items(`💇🏾‍♀️|Knotless braids|3500|from|service
    💅🏾|Gel manicure|1200||service
    💄|Bridal make-up|7500|from|service
    💈|Haircut and beard trim|400||service
    🧴|Shea butter body cream|850
    🧼|African black soap|450
    🌿|Aloe hair oil|600
    🧖🏾‍♀️|Facial treatment|2000||service
    💋|Matte lipstick set|1100
    🪮|Afro comb set|350
    🌸|Body mist 250ml|980
    💆🏾‍♀️|Full body massage|3000|per hour|service`),
  home: items(`🛋️|3-seater sofa, grey|42000
    🛏️|5x6 bed, mahogany|28000
    🛏️|Medium-density mattress 5x6|14500
    🪑|Dining set, 4 chairs|31000
    🧺|Sisal laundry basket|1300
    🍲|Cookware set, 8 pieces|7800
    🪟|Curtains, per pair|3500
    💡|Pendant lamp|2600
    🪞|Full-length mirror|4200
    🧹|Cleaning set|950
    🍽️|Dinner set, 24 pieces|3900
    🪴|Indoor plant with pot|1200`),
  food: items(`🍗|Kienyeji chicken, whole|1800
    🍚|Pilau family pack|900
    🥟|Samosas, box of 12|600
    🎂|Birthday cake 1kg|2200
    🍞|Fresh bread loaf|75
    ☕|Roasted coffee beans 250g|650
    🍯|Pure honey 500g|700
    🥜|Peanut butter 800g|580
    🍤|Coast prawns 1kg|1900
    🫓|Chapati, pack of 10|250
    🧃|Fresh juice 1L|300
    🍽️|Event catering|650|per person|service`),
  farm: items(`🥑|Hass avocados|250|per kg
    🥬|Sukuma wiki, bunch|40
    🥚|Free-range eggs|480|per tray
    🥭|Mango box 5kg|900
    🍅|Tomatoes crate|3800
    🥔|Potatoes 50kg|3200
    🌽|Hybrid maize seed 2kg|780
    🧪|Planting fertiliser 50kg|4800
    💧|Drip kit, 1/8 acre|9500
    🐐|Dairy goat|18000
    🥛|Fresh milk|65|per litre
    🚜|Tractor ploughing|3500|per acre|service`),
  vehicles: items(`🚗|Saloon car 1500cc, 2015|895000
    🚙|Family SUV, 2016|2350000
    🛻|Double-cab pick-up, 2014|1980000
    🏍️|Motorbike 150cc|165000
    🛺|Tuk tuk, petrol|385000
    🚲|Mountain bicycle|16500
    🛞|Tyre 195/65 R15|7800
    🔋|Car battery N70|11500
    🛑|Front brake pads|3200
    🛢️|Engine oil 4L|3600
    🔧|Full car service|6500|from|service
    🚿|Car wash and vacuum|600||service`),
  houses: items(`🏠|2-bedroom apartment|45000|per month|rental
    🏠|1-bedroom apartment|22000|per month|rental
    🏢|Studio, furnished|30000|per month|rental
    🏘️|Bedsitter near stage|9500|per month|rental
    🏡|3-bedroom maisonette|65000|per month|rental
    🏡|4-bedroom bungalow|85000|per month|rental
    🏬|Shop space 20 m²|18000|per month|rental
    🏢|Office for 6 people|40000|per month|rental
    🏖️|Holiday home, sleeps 6|9500|per night|rental
    🛌|Guest room with breakfast|3500|per night|rental
    🏭|Go-down 300 m²|120000|per month|rental
    🅿️|Secure parking bay|5000|per month|rental`),
  land: items(`🌍|1/8 acre plot, ready title|850000
    🌍|1/4 acre, residential|1650000
    🌾|1 acre farmland|1200000
    🌾|5 acres, river access|5500000
    🏗️|50x100 corner plot|1100000
    🌳|1/2 acre, gated estate|3800000
    🛣️|Commercial plot by the road|4700000
    🏞️|Holiday plot near the lake|980000
    🌽|Farm to lease|15000|per acre a season|rental
    🏖️|Beach second-row plot|6200000
    📏|Land survey and beacons|15000|from|service
    🏡|2 acres with borehole|4200000`),
  services: items(`🚰|Plumbing call-out|1500|call-out|service
    💡|House wiring|4500|per room|service
    🎨|House painting|250|per m²|service
    ☀️|Solar panel install|18000|from|service
    🧽|Deep house cleaning|3500|from|service
    🛋️|Sofa and carpet cleaning|2500|from|service
    🚚|House moving truck|8000|from|service
    🐜|Fumigation|4000|from|service
    🌿|Garden and lawn care|1500|per visit|service
    🔐|Lock change and keys|1200|from|service
    📡|Wi-Fi and network setup|3000|from|service
    👶🏾|Nanny placement|5000|once|service`),
  professionals: items(`⚖️|Land search and title check|3500||service
    🏛️|Company registration help|12000||service
    📝|Tenancy agreement|5000||service
    📊|Monthly bookkeeping|8000|per month|service
    🧾|Tax return filing|1000||service
    📸|Wedding photography, full day|45000||service
    🎥|Business promo video|25000|from|service
    🖌️|Logo and brand kit|9500||service
    💻|Business website|35000|from|service
    📐|House plan, 3 bedrooms|30000||service
    🧮|Business plan writing|10000||service
    🗣️|Sworn translation|1500|per page|service`),
  health: items(`🩺|Digital blood pressure monitor|4200
    🌡️|Infrared thermometer|1800
    🩹|Home first-aid kit|2400
    💊|Vitamin C, 60 tablets|1300
    🦽|Wheelchair, foldable|14500
    🩼|Crutches, pair|2800
    😷|Face masks, box of 50|450
    👓|Reading glasses|900
    🦷|Dental check and cleaning|2500||service
    🏠|Home nurse visit|2000|per visit|service
    🧠|Counselling session|2500|per hour|service
    🍼|Baby nebuliser|5600`),
  education: items(`📚|KCSE revision kit|1800
    📕|Grade 7 textbooks set|4600
    📖|Advanced English dictionary|1500
    🧮|Scientific calculator|2200
    📓|Exercise books, pack of 12|650
    🖍️|Art set for children|850
    🔬|Junior science kit|3400
    🎒|School uniform set|3200
    👩🏾‍🏫|Home tuition, maths|1000|per hour|service
    💻|Coding class for teens|6000|per month|service
    🎹|Piano lessons|1500|per lesson|service
    🚗|Driving school, full course|16500||service`),
  art: items(`🖼️|Canvas painting, savannah|6500
    🗿|Soapstone carving|1800
    🪵|Carved wooden giraffe|2500
    🥁|Goat-skin drum|3800
    🧵|Batik wall hanging|2900
    🏺|Clay pot, hand-made|1400
    📿|Beaded table mat set|1200
    🎭|Carved mask|2100
    🧺|Woven fruit bowl|800
    🪑|Lamu-style stool|5500
    🖌️|Portrait from your photo|4000|from|service
    🎨|Mural painting|1200|per m²|service`),
  other: items(`🎁|Gift hamper|3500
    💐|Fresh roses bouquet|1500
    🎈|Party decoration set|2200
    🐕|Dog food 10kg|3100
    🐠|Aquarium, 60 litres|6800
    🎮|Game console controller|3600
    ⛺|3-person tent|7500
    🎸|Acoustic guitar|9800
    ⚽|Football, size 5|1400
    🧸|Teddy bear, large|1900
    🪧|Shop signboard|6500|from|service
    🖨️|Branded T-shirts, 10 pieces|7500||service`),
};
// shop category → item categories it sells, symbol, "about" line, 10 shop names
const shop = (from, symbol, about, names) => ({ from, symbol, about, names: names.split(',').map((x) => x.trim()) });
export const SHOPS = {
  shop: shop(['home', 'food', 'other'], '🏪', 'Everyday goods at fair prices. Open 7am to 9pm.', 'Jirani General Stores, Mtaa Mart, Duka Letu, Tumaini Stores, Neema Mini Mart, Baraka Traders, Umoja Corner Shop, Kila Siku Stores, Pamoja Mart, Asubuhi Stores'),
  food: shop(['food'], '🍲', 'Cooked fresh every day. Delivery and pick-up.', 'Kuku Kitchen, Mama Pilau, Swahili Pot, Chapo Corner, Nyama na Ugali, Lakeside Fish Place, Tamu Bakery, Chai Point Mtaani, Mbuzi Grill, Juice Safi'),
  fashion: shop(['fashion'], '👗', 'New stock every week. Free exchange within 7 days.', 'Mama Njeri Fashion, Kitenge Corner, Mitindo House, Shuka and Style, Vazi Boutique, Savannah Threads, Denim Den, Little Stars Kidswear, Mrembo Closet, Kiatu Hub'),
  electronics: shop(['phones', 'electronics'], '📱', 'Tested before sale. 6-month shop warranty.', 'Jamii Phones Hub, Simu Centre, Volt Electronics, Digital Duka, Gadget Yard, Umeme Electricals, Screen Doctor, Sauti Sound Shop, Nuru Solar and Lights, Byte Computers'),
  beauty: shop(['beauty'], '💅🏾', 'Salon, nails and skin care. Book or walk in.', 'Glow Beauty Bar, Urembo Salon, Crown Braids, Fresh Cut Barbers, Nails by Amani, Shea and Silk, Malaika Spa, Pendo Beauty, Nywele Studio, Ngozi Skin Care'),
  home: shop(['home'], '🛋️', 'Furniture and home goods, delivered and fitted.', 'Nyumba Decor, Fundi Furniture, Sofa Yard, Kitanda Beds, Jikoni Kitchenware, Pazia Curtains, Sisal and Wood, Homely Interiors, Bustani Plants, Taa Lighting'),
  services: shop(['services'], '🧰', 'Trained fundis. Call-out within 2 hours in most areas.', 'Fundi Pro Services, Haraka Plumbers, Bright Spark Electric, Safi Cleaners, Movers Mtaani, Rangi Painters, Jua Solar Team, Shield Locks, Green Thumb Gardens, Bug Free Fumigation'),
  professional: shop(['professionals'], '💼', 'Clear prices and written agreements.', 'Haki Legal Desk, Hesabu Accountants, Studio Faith Photography, Pixel and Print, Ramani Architects, Biashara Advisers, Lugha Translators, Webcraft Studio, Kodi Tax Help, Picha Films'),
  real_estate: shop(['houses', 'land'], '🏘️', 'Houses, plots and shops. No viewing fee.', 'Jirani Homes, Plot Yangu, Keja Finder, Savannah Estates, Coast View Homes, Lakeside Realty, Highland Properties, Makao Lettings, Ardhi Trust Agents, City Rooms'),
  auto: shop(['vehicles'], '🚗', 'Cars, bikes, spares and servicing.', 'AutoMax Spares, Gari Safi, Boda World, Tyre Bay, Garage Mtaani, Highway Motors, Spanner Boys, Rift Auto Yard, Pikipiki Centre, Coast Car Bazaar'),
  farm: shop(['farm'], '🥑', 'Straight from the farm. Morning deliveries.', 'Fresh Shamba Produce, Shamba Supplies, Green Valley Farm, Kilimo Agrovet, Mboga Fresh, Maziwa Dairy, Highland Potatoes, Kuku Farm Direct, Mavuno Seeds, Matunda Orchard'),
  health: shop(['health'], '🩺', 'Home health products and care services.', 'Afya Wellness, Tiba Home Care, Uzima Health Shop, Macho Opticals, Meno Dental Care, Healthy Steps, Care Plus Supplies, Moyo Clinic Shop, Pona Pharmacy Goods, Mama na Mtoto Care'),
  education: shop(['education'], '📚', 'Books, uniforms and lessons. School prices available.', 'Soma Bookshop, Elimu Supplies, Kalamu Stationers, Bright Minds Tuition, Uniform House, Code Cubs, Msomi Books, Shule Corner, Music Room Lessons, Safe Wheels Driving'),
  events: shop(['other', 'art', 'food'], '🎉', 'Tents, sound, décor and cakes for every occasion.', 'Sherehe Events, Tent City Hire, Sound Bila Noise, Harusi Planners, Keki za Amani, Party Pack Hire, Maua Florists, Stage Light Crew, Chakula Caterers, Kumbukumbu Gifts'),
  auctioneer: shop(['art', 'other'], '🔨', 'Every lot inspected before it is listed.', 'Mzalendo Auctioneers, Nyundo Auctions, Bei Bora Auctions, Lakeside Lots, Highland Auction House, Pwani Auction Mart, Haki Auctions, Gavel and Co, Rift Lots, Mji Auctioneers'),
  other: shop(['art', 'other', 'health'], '🛍️', 'Gifts, crafts and things you did not know you needed.', 'Ufundi Crafts, Zawadi Gifts, Sanaa Gallery, Ngoma Music Shop, Pet Corner, Toto Toys, Camp and Trail, Msanii Studio, Shanga Beads, Mwangaza Curios'),
};
export const LOTS = ['🚗|Saloon car 2014|vehicles|850000', '💻|Business laptop 14-inch|electronics|45000', '🪑|Office furniture, 10 desks|home|40000', '📷|Camera kit with 2 lenses|electronics|60000', '🚪|Hand-carved coast door|art|120000', '🏍️|Motorbike 150cc|vehicles|90000', '🧊|Chest freezer 300L|electronics|28000', '🚜|Farm tractor, 60 hp|farm|1150000', '🛺|Tuk tuk 2021|vehicles|240000', '🖼️|Set of 5 paintings|art|35000',
  '🍳|Restaurant kitchen set|home|95000', '🖨️|Office copier|electronics|52000', '🛻|Pick-up 2013|vehicles|980000', '⌚|Vintage watch|other|18000', '🛋️|Leather lounge suite|home|70000', '🎸|Studio instruments lot|other|88000', '🥁|Antique drum|art|22000', '🚤|Fishing boat with engine|vehicles|310000', '📺|10 hotel TVs|electronics|110000', '🧱|Building materials lot|other|64000'].map((x) => { const [symbol, title, cat, start] = x.split('|'); return { symbol, title, cat, start: Number(start) }; });
export const ADS = ['🎉|Jamii Market is open|Shops near you, all in one place|/market', '🔨|Live auctions|New lots every day|/market/auctions', '🏠|Find your next home|Houses with no viewing fee|/market/browse?category=houses', '🧰|Need a fundi today?|Plumbers and electricians close by|/market/browse?category=services', '🥑|Fresh from the farm|Order today, delivered tomorrow|/market/browse?category=farm', '🎟️|What is on this week|Music, sport, food and more|/events', '🚌|Book your seat|Buses, shuttles, trains and flights|/travel', '📺|Watch and listen|TV, radio and podcasts|/live', '💼|Jobs open now|Apply with your Jamii Profile|/jobs', '👗|New in fashion|Kitenge, beads and sneakers|/market/browse?category=fashion'].map((x) => x.split('|'));
export const ROLES = ['Shop attendant|KES 18,000 a month', 'Delivery rider|KES 900 a day', 'Cashier|KES 22,000 a month', 'Store keeper|KES 25,000 a month', 'Sales person|Base pay + commission', 'Accounts assistant|KES 35,000 a month', 'Social media assistant|KES 28,000 a month', 'Trainee|KES 12,000 stipend', 'Branch supervisor|KES 48,000 a month', 'Cleaner|KES 15,000 a month'].map((x) => x.split('|'));

// ------------------------------------------------------------------ events: 10 per category
const ev = (symbol, titles) => ({ symbol, titles: titles.split(',').map((x) => x.trim()) });
export const EVENTS = {
  music: ev('🎵', 'Afrobeats Night, Lakeside Jazz Evening, Benga Reunion, Taarab by the Sea, Open Mic Friday, Choir Festival, Acoustic Sundown, Gengetone Showcase, Battle of the Bands, Vinyl Sunday'),
  sports: ev('⚽', 'Forest Fun Run 10K, Estate Football Finals, Sunrise Cycling Tour, Beach Volleyball Cup, Rugby Sevens Social, Night Run 5K, Basketball 3x3, Swimming Gala, Chess Open, Hill Climb Challenge'),
  church: ev('⛪', 'Sunday Praise Concert, Youth Camp Meeting, Couples Dinner, Prayer Breakfast, Sunday School Sports Day, Harvest Thanksgiving, Gospel Music Night, Men’s Conference, Women of Faith Forum, Carols by Candlelight'),
  business: ev('💼', 'Jamii Market Pop-up, SME Finance Clinic, Women in Trade Forum, Export Basics Workshop, Founders Breakfast, Franchise Day, Digital Payments Talk, Sacco Open Day, Craft Sellers Fair, Property Expo'),
  education: ev('🎓', 'Career Day, Science Fair, Book Swap, Coding Bootcamp Open Day, Scholarship Talk, Debate Championship, Parents and CBC Forum, University Choices Day, Spelling Contest, Teachers Meet-up'),
  community: ev('🤝', 'Estate Clean-up, Blood Donation Drive, Tree Planting Saturday, Free Medical Camp, Senior Citizens Lunch, Neighbourhood Watch Meeting, Clothes Donation Day, Youth Skills Day, River Clean-up, Road Safety Walk'),
  party: ev('🎈', 'Rooftop Sundowner, White Party, New Year Countdown, 90s Night, Pool Day, Karaoke Battle, Silent Disco, Ladies Night, Game Night, Coast Beach Party'),
  food: ev('🍢', 'Nyama Choma Fest, Swahili Food Night, Coffee Tasting, Street Food Market, Baking Class, Fish Festival, Farm to Table Lunch, Chapati Challenge, Honey Tasting, Pilau Cook-off'),
  tech: ev('💻', 'Developers Meet-up, AI for Small Business, Women in Code, Hack for Health, Robotics for Kids, Design Systems Talk, Data Night, Cyber Safety Workshop, Startup Demo Day, Maker Saturday'),
  other: ev('🎨', 'Art Walk, Photography Walk, Pottery Class, Poetry Evening, Fashion Runway, Pet Day Out, Vintage Car Show, Film Night, Museum Family Day, Kite Festival'),
};
export const VENUES = ['Uhuru Social Hall', 'Lakeside Gardens', 'Savannah Grounds', 'Mtaa Arena', 'Hillview Centre', 'Coast Pavilion', 'Jamhuri Garden', 'Riverside Hall', 'The Old Workshop', 'Sunset Terrace'];
export const EVENT_POSTS = ['Who else is coming? 🙌', 'Setting up now, the place looks great!', 'Parking is at the back gate. See you there.', 'Last time was 🔥', 'Bring a friend, it is better together.', 'The programme is out, see the photos.', 'We have added more seats.', 'Gates open one hour early.', 'Water points will be at every corner 💧', 'Volunteers needed, reply here if you can help.'];
export const SPONSORS = [['Main sponsor', 150000, 'Logo on stage and all posters'], ['Drinks partner', 60000, 'Exclusive drinks stand'], ['Media partner', 40000, 'Interviews and backstage access']];

// ------------------------------------------------------------------ JamiiProfile posts. {a}=area
export const POSTS = ['🍛|Pilau for 150 people done by 11am. The kitchen team were champions. Weekend bookings are open in {a}.', '☀️|Finished a solar install in {a} today. Lights stay on during blackouts now.', '📸|Saturday wedding in {a}. Golden hour did most of the work.', '💻|Shipped a new app feature this week. Always test on a cheap phone too.', '|Roads are clear out of {a} this morning. Drive safe 🙏', '🚰|Leaking tap or dirty tank? I am around {a} all week.',
  '|Small business owners: keep one line only for the business. Your books will thank you.', '|Buying land? Do an official search before you pay a single shilling.', '|Home-care tip: small sips of water through the day make a big difference for elderly parents.', '📦|Deliveries to {a} now go out twice a week.', '|Learn SQL before chasing frameworks. It has helped in every job I have had.', '🔌|Never wire a socket without an earth. Ten minutes now saves a fire later.',
  '🎂|Cake orders for the weekend are open. Vanilla, red velvet and black forest.', '|File your returns early, even a nil return, and keep the receipt.', '🛠️|Before and after: bathroom retile in {a}. Two days, one happy family.', '🎬|Behind the scenes from a product shoot in {a}.', '|Sales is not about talking. It is listening and following up.', '🥑|First avocado harvest of the season from our small farm near {a}.', '💇🏾‍♀️|Three full heads of braids today. My hands need a holiday 😅', '🏃🏾‍♀️|Morning run done. 8 km around {a} before the sun came out.',
  '📚|Our book club meets this Saturday in {a}. New readers are welcome.', '|Asante to everyone who shared my post. I found two new clients this week.', '🪑|Finished this dining set today. Solid wood, no shortcuts.', '🐄|Our dairy group crossed 500 litres a day this month.', '👗|New kitenge pieces are ready. Which colour would you pick?', '|Looking for a reliable fundi in {a}. Who do you recommend?', '🎓|Graduated at last! Thank you to my family for every prayer and every bus fare.', '🌧️|Rains have started in {a}. Clean your gutters and check your roof.',
  '🎶|Band practice in {a} tonight. Come through if you play bass.', '|What is one thing you wish you knew before starting your business?', '🚲|Cycled from {a} and back today. My legs are asking questions.', '🍅|Tomato prices are up again. Farmers, what are you seeing on your side?', '☕|Good coffee, slow morning, long to-do list.', '|Customer service tip: reply even when the answer is no.', '🧵|Uniform orders for January are open. Schools in {a}, get in touch early.', '🌳|We planted 200 trees in {a} today. Same time next month?', '🩺|Check your blood pressure at least twice a year. It takes five minutes.', '📷|Sunset over {a}. No filter.', '|Grateful for a busy month and an honest team.', '🎨|New mural finished in {a}. Four days on a ladder and worth it.'].map((x) => { const i = x.indexOf('|'); return [x.slice(0, i), x.slice(i + 1)]; });
export const COMMENTS = ['Congratulations! 👏', 'Nimependa sana 😍', 'How much for the full package?', 'Asante for the tip!', 'Great work 🔥', 'Do you serve Thika too?', 'Sawa sawa, I will message you.', 'This is so true.', 'Can you share more details?', 'Safi sana!', 'Following for more 🙌', 'Please do more of these.', 'Just what I needed today.', 'Keep going!', 'Where exactly is this?', 'Saved this one.', 'My sister needs to see this.', 'Hii ni noma!'];

// ------------------------------------------------------------------ Jamii Live
const lv = (symbol, channel, podcast, videos) => ({ symbol, channel, podcast, videos: videos.split(',').map((x) => x.trim()) });
export const LIVE = {
  news: lv('📰', 'Mtaa News Desk', 'The Morning Brief', 'Five stories today, Market prices this week, How the county budget works, Weather for farmers, Road works update, Explaining the new curriculum, Small towns big stories, Fuel prices explained, Your questions answered, Week in pictures'),
  music: lv('🎵', 'Ngoma Sessions', 'Behind the Beat', 'Live acoustic set, Benga guitar lesson, Choir rehearsal, Dance challenge, Drum solo, How we wrote this song, Studio tour, Taarab medley, DJ mix 20 minutes, Karaoke hits'),
  sports: lv('⚽', 'Uwanja Sports', 'Full Time Talk', 'Derby build-up, Top ten goals, Marathon training week 1, Rugby basics, Estate league highlights, Interview with the coach, Boxing drills, Swimming for beginners, Cycling the highlands, Match day vlog'),
  faith: lv('🙏', 'Tumaini Channel', 'Quiet Time', 'Sunday worship, Morning prayer, Choir special, Family devotion, Youth talk, Hymns on piano, A word on patience, Thanksgiving service, Songs of hope, Evening reflection'),
  comedy: lv('😂', 'Cheka Kidogo', 'Two Idiots One Mic', 'Matatu stories, When mum calls, Village vs city, Office mornings, The landlord, School days, Wedding committee, First date disaster, The neighbour, Stand-up short set'),
  business: lv('💼', 'Biashara Yangu', 'Pesa Mtaani', 'Start with 5000 shillings, Pricing your product, Keeping simple books, How I got my first 100 customers, Packaging ideas, Selling on your phone, Stock control basics, Hiring your first person, Handling a bad review, Growing a kiosk'),
  kids: lv('🧸', 'Watoto Club', 'Story Time', 'Counting to twenty, The clever hare, Drawing animals, Swahili colours, Paper boats, Alphabet song, Why lions roar, Washing hands song, Simple science, Bedtime story'),
  education: lv('🎓', 'Soma Online', 'Learn in Ten', 'Fractions made easy, Essay writing tips, Chemistry at home, Using a spreadsheet, Spotting fake messages, How to revise, English tenses, Map reading, Intro to coding, CV writing'),
  lifestyle: lv('🍳', 'Mtaa TV', 'Afya Yako', 'Pilau in 20 minutes, Small kitchen ideas, Kitenge styling, Balcony garden, Matatu art tour, Morning stretch, Beach weekend, Budget meal plan, Home cleaning day, Skin care routine'),
  events: lv('🎪', 'On Stage', 'Backstage Pass', 'Jazz night highlights, Food festival walk, Fashion runway, Tree planting day, Career day talks, Fun run finish line, Art walk, Book fair, Street market tour, Countdown party'),
};
export const STREAMS = ['sports|Matchday live: derby build-up|1840', 'lifestyle|Cooking live: chapati for 20|612', 'faith|Evening worship live|960', 'events|Backstage before the show|405', 'business|Ask me anything: starting a duka|288', 'music|Acoustic requests hour|1330', 'education|Maths revision live|740', 'comedy|Open mic live|1120', 'news|Market prices live|390', 'kids|Story time live|210', 'lifestyle|Balcony garden Q&A|165', 'sports|Running coach live|330'].map((x) => x.split('|'));

// ------------------------------------------------------------------ travel: 10 companies for each way to travel
export const TRAVEL = {
  bus: {
    layouts: ['bus49', 'vip36', 'coaster33'], times: [7, 13, 21], names: 'Pwani Express,Rift Valley Coach,Highland Liner,Savannah Bus,Lakeside Coaches,Simba Trail,Twiga Coaches,Nyota Express,Kaskazi Bus,Upepo Lines', about: 'Daily coaches with Wi-Fi and USB charging.',
    routes: [['Nairobi', 'Mombasa', 1600, 8], ['Mombasa', 'Nairobi', 1600, 8], ['Nairobi', 'Kisumu', 1400, 7], ['Nairobi', 'Eldoret', 1300, 6], ['Nairobi', 'Nakuru', 600, 2.5], ['Nairobi', 'Kitale', 1500, 7.5], ['Kisumu', 'Nairobi', 1400, 7], ['Mombasa', 'Malindi', 600, 2.5], ['Nairobi', 'Meru', 900, 4.5], ['Eldoret', 'Nairobi', 1300, 6]]
  },
  shuttle: {
    layouts: ['shuttle11', 'noah7'], times: [6, 10, 15], names: 'Swift Shuttle,Comfy Vans,Ziwa Shuttles,Executive Eleven,Mbio Shuttle,Highway Seven,Kijani Shuttles,Door to Door Vans,Asubuhi Shuttle,Milima Vans', about: 'Small executive vans that leave on time.',
    routes: [['Nairobi', 'Nakuru', 700, 2], ['Nairobi', 'Kisumu', 1500, 6], ['Nairobi', 'Nyeri', 600, 2.5], ['Nakuru', 'Nairobi', 700, 2], ['Nairobi', 'Nanyuki', 750, 3.5], ['Eldoret', 'Kisumu', 600, 2.5], ['Nairobi', 'Machakos', 350, 1.3], ['Mombasa', 'Diani', 400, 1.5], ['Nairobi', 'Narok', 650, 2.5], ['Nyeri', 'Nairobi', 600, 2.5]]
  },
  matatu: {
    layouts: ['hiace14', 'coaster33'], times: [6, 12, 17], names: 'Mlima Sacco,Jiji Commuter Sacco,Umoja Line,Nganya Sacco,Barabara Sacco,Estate Riders,Mtaa Connect,Ring Road Sacco,Bypass Line,City Hopper', about: 'City and town routes. Leaves when full.',
    routes: [['Nairobi CBD', 'Rongai', 100, 0.9], ['Nairobi CBD', 'Kitengela', 150, 1], ['Nairobi CBD', 'Thika', 120, 1], ['Nairobi CBD', 'Kasarani', 80, 0.7], ['Nairobi CBD', 'Ruaka', 80, 0.7], ['Nairobi', 'Nyeri', 500, 2.5], ['Nairobi CBD', 'Embakasi', 80, 0.8], ['Nairobi CBD', 'Karen', 100, 0.9], ['Mombasa', 'Nyali', 70, 0.5], ['Kisumu', 'Kakamega', 250, 1.2]]
  },
  flight: {
    layouts: ['dash8', 'jet96'], times: [6.5, 14], names: 'Jambo Air,Savanna Skies,Coastal Wings,Flamingo Air,Highland Air,Lake Air Link,Acacia Airways,Twiga Air,Mawingu Air,Kifaru Jet', about: 'Domestic flights, 23 kg bag included.',
    routes: [['Nairobi', 'Mombasa', 6500, 1], ['Mombasa', 'Nairobi', 6500, 1], ['Nairobi', 'Kisumu', 5900, 0.9], ['Nairobi', 'Eldoret', 6400, 0.8], ['Nairobi', 'Malindi', 7200, 1.2], ['Nairobi', 'Lodwar', 9800, 1.5], ['Kisumu', 'Nairobi', 5900, 0.9], ['Nairobi', 'Lamu', 8900, 1.3], ['Nairobi', 'Diani', 7500, 1.1], ['Eldoret', 'Nairobi', 6400, 0.8]]
  },
  train: {
    layouts: ['train_coach'], times: [8, 15], names: 'Coastline Rail,Inland Rail,Rift Rail,Ziwa Rail,Savannah Rail,Highland Rail,Commuter Rail East,Commuter Rail North,Port Link Rail,Scenic Rail', about: 'Comfortable coaches with large windows.',
    routes: [['Nairobi', 'Mombasa', 1500, 6], ['Mombasa', 'Nairobi', 1500, 6], ['Nairobi', 'Naivasha', 400, 2], ['Nairobi', 'Nanyuki', 500, 4.5], ['Nairobi', 'Kisumu', 900, 9], ['Nairobi', 'Nyeri', 450, 3.5], ['Nairobi CBD', 'Embakasi', 60, 0.6], ['Nairobi CBD', 'Ruiru', 60, 0.7], ['Nairobi', 'Voi', 900, 4], ['Naivasha', 'Nairobi', 400, 2]]
  },
};

// ------------------------------------------------------------------ insurers, pension funds, lenders (names always say "(demo)")
export const COVER = {
  insurance: ['Jamii Cover|Rider accident and hospital cash|drivers', 'Shamba Bima|Crop and livestock cover|farmers', 'Afya Pamoja|Family hospital cover|all', 'Duka Salama|Shop fire and theft|all', 'Mama Care|Maternity cover|all', 'Masomo Cover|School fees protection|all', 'Simu Shield|Phone theft and damage|all', 'Safari Cover|Travel accident cover|all', 'Mvua Bima|Rain and flood cover|farmers', 'Gari Cover|Third-party for tuk tuks|drivers'],
  pension: ['Pamoja Pension Plan|Save for old age|all', 'Akiba ya Kesho|Daily savings plan|all', 'Boda Retire|Pension for riders|drivers', 'Mkulima Fund|Pension for farmers|farmers', 'Jua Kali Pension|For informal workers|all', 'Women Save Fund|Group pension|all', 'Youth First Fund|Start small, start early|all', 'Teachers Top-up|Extra pension savings|all', 'Golden Years Plan|Monthly income later|all', 'Haba na Haba Fund|From KES 20 a day|all'],
};
export const LENDERS = ['Boda Asset Finance|asset|Motorbike and tuk tuk loans', 'Highland Farmers Sacco|sacco|Input loans and school fees', 'Biashara Microfinance|lender|Stock loans for shops', 'Mjengo Finance|lender|Building materials loans', 'Wanawake Sacco|sacco|Group loans', 'Kilimo Credit|lender|Seed and fertiliser loans', 'Nuru Solar Finance|asset|Solar on credit', 'Mtaa Bank|bank|Small business loans', 'Elimu Loans|lender|School fees loans', 'Dereva Sacco|sacco|Loans for drivers'];

// ------------------------------------------------------------------ businesses (merchant side): 10 for each kind
export const BUSINESS = {
  supermarket: ['🛒', 'Supermarket'], shop: ['🏪', 'Shop'], restaurant: ['🍽️', 'Restaurant'], hotel: ['🏨', 'Hotel'], hospital: ['🏥', 'Medical Centre'], pharmacy: ['💊', 'Pharmacy'], school: ['🏫', 'Academy'], transport: ['🚌', 'Sacco'], church: ['⛪', 'Fellowship'], events: ['🎪', 'Events'],
  salon: ['💇🏾‍♀️', 'Salon'], garage: ['🔧', 'Garage'], fuel: ['⛽', 'Fuel Station'], parking: ['🅿️', 'Parking'], business: ['🌾', 'Farmers Co-op']
};
export const BIZ_WORDS = ['Amani', 'Baraka', 'Tumaini', 'Upendo', 'Neema', 'Umoja', 'Furaha', 'Imani', 'Nuru', 'Zawadi'];
export const CLASSES = ['PP1', 'PP2', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8'];
export const SUBJECTS = ['Mathematics', 'English', 'Kiswahili', 'Science', 'Social Studies', 'Creative Arts', 'Agriculture', 'Religious Education', 'Physical Education', 'Computer Studies'];
export const SCHOOL_NEWS = ['Opening day|School opens at 7:30am on Monday.', 'Parents meeting|All parents are invited this Friday at 2pm.', 'Sports day|Please send sports shoes and a water bottle.', 'Exam timetable|The timetable is now in the portal.', 'School trip|Grade 6 visits the museum next week.', 'Fees reminder|Please clear balances before half-term.', 'Library week|Bring one story book to share.', 'New bus route|Bus 3 now serves the estate stage.', 'Health day|Dental check-ups for all pupils.', 'Closing day|Reports will be given at 11am.'];
export const CROPS = [['Avocado', 'A', 'kg', 70], ['Coffee cherry', 'A', 'kg', 110], ['Tea leaf', 'A', 'kg', 28], ['Milk', 'A', 'litre', 52], ['Mango', 'A', 'kg', 35], ['Macadamia', 'A', 'kg', 120], ['French beans', 'A', 'kg', 80], ['Potatoes', 'A', 'kg', 32], ['Tomatoes', 'A', 'kg', 45], ['Honey', 'A', 'kg', 450]];
export const CHAT = ['Habari! Is the delivery still on for tomorrow?|Yes, between 10 and 12.|Perfect, asante.', 'Can I get a quote for 50 people?|Sure, which date?|Saturday next week.', 'Do you have this in blue?|Two left in medium.|Please keep one for me.', 'Thanks for connecting!|Karibu. What do you do?|I run a small print shop.', 'Is the house still available?|Yes, viewing is free.|I will come on Sunday.', 'What time does the event start?|Gates open at 4pm.|See you there!', 'Your post was very helpful 🙏|Glad it helped!|Please do one on packaging.', 'Can you fix a phone screen today?|Yes, it takes one hour.|On my way.', 'Are you hiring riders?|We open again on Monday.|I will apply.', 'Do you deliver to Thika?|Every Tuesday and Friday.|Great, I will order.'].map((x) => x.split('|'));
export const NOTICES = [['follow', 'A new person follows you', 'Say hello', '/onea'], ['market', 'New items in shops you follow', 'See what was added today', '/market'], ['auction', 'An auction ends in 1 hour', 'See the live lots', '/market/auctions'], ['social', 'Your event has new people going', 'See who is coming', '/events'], ['connect', 'Someone wants to connect', 'Open to accept', '/profiles'], ['job', 'New jobs near you', 'Apply with your profile', '/jobs'], ['comment', 'New comments today', 'Read and reply', '/onea'], ['social', 'A live show is starting', 'Watch now', '/live'], ['market', 'Trip prices dropped', 'See buses and flights', '/getgo'], ['social', 'Weekly round-up is ready', 'Your week on Jamii', '/onea']];