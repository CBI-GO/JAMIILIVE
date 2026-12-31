/**
 * THE SEED DATABASE. Every example photo, video, company, school, person, group, story, reel, advert, event and auction rests in this one file.
 * The owner switches it on and off in one place: Owner > Demo data. On puts everything in, off takes everything out again.
 * To use your own videos: change a link in VIDEOS. To use your own words, change the lists. Pictures are drawn by Jamii (see pic below).
 * Every name is invented and marked "Example". Nothing can be bought, joined for money or applied for. Example people cannot sign in.
 */
import { BOOK_LOAD, BOOK_STEPS, dropBook, freshBook } from "../book/demo";
import { env } from "../../_generated/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import { nairobiDay } from "../kit";
import { nowIso, randomCode } from "../lib";

// ---------------- pictures and videos ----------------
/** Which drawing stands for a word. Words that are not here get a star. */
const DRAW: Record<string, string> = { "acoustic": "🎸", "african": "🪘", "animation": "🎬", "apartment": "🏢", "avocado": "🥑", "bakery": "🥐", "basket": "🧺", "bedroom": "🛏️", "bicycle": "🚲", "birthday": "🎂", "book": "📖", "books": "📚", "braids": "💇🏾‍♀️", "bread": "🍞", "bus": "🚌", "camping": "⛺", "car": "🚗", "cement": "🧱", "chef": "👩🏾‍🍳", "chess": "♟️", "chicken": "🍗", "children": "🧒🏾", "choir": "🎶", "church": "⛪", "classroom": "🏫", "clay": "🏺", "clinic": "🏥", "code": "💻", "coffee": "☕", "computer": "🖥️", "concert": "🎤", "cooking": "🍳", "cycling": "🚴🏾", "dragon": "🐉", "dress": "👗", "dried": "🐟", "drill": "🛠️", "electrician": "💡", "electronics": "🔌", "fabric": "🧵", "family": "👨🏾‍👩🏾‍👧🏾", "farm": "🌾", "fashion": "👠", "field": "🌽", "fish": "🐟", "fishing": "🎣", "flower": "🌸", "food": "🍲", "football": "⚽", "friends": "🎉", "furniture": "🛋️", "hair": "💇🏾", "hardware": "🧰", "hatchback": "🚙", "headphones": "🎧", "headscarf": "🧣", "hiking": "🥾", "honey": "🍯", "house": "🏠", "irrigation": "💧", "jellyfish": "🪼", "kale": "🥬", "keyboard": "🎹", "keys": "🔑", "kindergarten": "🧸", "kitchen": "🍽️", "lake": "🌅", "land": "🏞️", "lantern": "🏮", "laptop": "💻", "laundry": "🧼", "library": "📚", "livingroom": "🛋️", "map": "🗺️", "market": "🛒", "meeting": "🤝", "microphone": "🎙️", "motorcycle": "🏍️", "mountain": "⛰️", "music": "🎵", "nails": "💅🏾", "notebook": "📓", "nurse": "👩🏾‍⚕️", "office": "💼", "paint": "🎨", "painting": "🖌️", "party": "🎈", "people": "👥", "phone": "📱", "pickup": "🛻", "pilau": "🍛", "plant": "🪴", "powerbank": "🔋", "rabbit": "🐇", "rain": "🌧️", "recording": "🎛️", "rice": "🍚", "roast": "🍖", "robot": "🤖", "rocking": "🪑", "roses": "🌹", "running": "🏃🏾", "salon": "💈", "sandals": "👡", "school": "🎒", "science": "🔬", "shea": "🧴", "shirt": "👔", "shopping": "🛍️", "smartphone": "📱", "snake": "🐍", "soccer": "⚽", "sofa": "🛋️", "solar": "☀️", "speaker": "🔊", "spices": "🌶️", "street": "🏙️", "students": "🎓", "supermarket": "🛒", "television": "📺", "theatre": "🎭", "tomato": "🍅", "tools": "🧰", "tote": "👜", "truck": "🚚", "tyre": "🛞", "university": "🎓", "vegetables": "🥦", "village": "🛖", "walking": "🚶🏾", "warrior": "🛡️", "water": "💧", "wedding": "💍", "wheelbarrow": "🛒", "workshop": "🔧", "zebra": "🦓", "earbuds": "🎧", "pastry": "🥟" };
// Real photographs (free under the Pexels licence, pexels.com/license), most of them taken in Kenya. A subject with no good photo keeps its drawing.
const PHOTO_SET: Record<string, number[]> = { "food": [30987048, 30987055, 22735421, 18755018, 6210451, 34772939, 6210452, 31853440, 6190149, 27962541, 40967741, 6192013, 6192003, 6193435, 6192015, 17212202, 6192011, 34772937, 37415000, 34249412, 5239899, 6193566], "bakery": [36675787, 12927172, 31972322], "cake": [32333371, 12616001, 23384637, 33759172, 27176823, 23495684, 7330772, 15419197, 27176374, 19301032, 30218071, 8014834, 8556164, 3831788, 7099977], "market": [33569520, 9956725, 11925574, 10539744, 40968429, 36866454, 38519852, 37339814, 33063811, 15170758, 34523107, 36827830, 30275077, 31150946, 36943007, 40082919, 33489797, 34107694, 33059929, 36943006, 35726916, 40082918, 36470055, 33784916, 15612248, 36827827, 27917286, 27665470, 11940061, 36877904, 34528396, 9844180, 9844198], "tomato": [41080518, 40968429, 15170758], "bus": [30661414, 27782512, 5043918, 31102079], "moto": [30661400, 30661393, 30661406], "car": [13365861, 28001561, 28001549, 10154857, 36298878], "city": [37993590, 30908923, 35340754, 15496542, 15496495, 19027203, 29003508, 4242550, 29069429, 6362271, 37936424], "party": [1429881, 33523254, 18541972], "bicycle": [1310961, 1310960, 20818748, 28001551], "workshop": [30661415], "concert": [196652, 1179581, 3385614, 4218027, 5759950, 13230484, 14364670, 15509660, 17146421, 23879815, 26447525, 27719494, 33565513, 33986569, 34622947, 34766169, 36675302, 37937566, 40623998, 41038234], "culture": [27720736, 12339475, 667203, 30629413], "school": [28593054, 14554004, 34211750, 10604063, 6281959, 12497063, 27769510, 10604068, 6140610, 30243808, 8197554, 9158715, 8197503, 9159087, 8199656, 5940710, 6238012, 9158718, 6209570], "tech": [1181255, 5244048, 6457554, 5999829, 6393342, 5999848, 6816989], "office": [30688593, 13801544, 9301257, 9301745, 8761679, 9301316, 3869649, 9301299, 6077545, 1181606, 7993903, 9301248, 8549944, 9301197, 8550500, 6699302, 8547345, 7793188, 7446593], "farm": [33654812, 33654809, 38221705, 35735046, 31528044, 34025336, 35735047, 34504227, 5635374, 30541302, 34504229, 7427928, 30541304, 34025339, 30255157, 35141996, 7931188, 31537318, 1240961, 30541298, 11669957], "church": [7520072, 7520351, 30550589, 7520076], "wedding": [30592218, 30297186, 38036193, 34735500, 11618945, 30297187, 40185217, 32895248, 30575396, 15234550, 26711184, 37341166, 32795354, 14739029, 37828100, 29433623, 11892158, 10613744, 37939838, 37939842, 6210067], "family": [30110240, 33693372, 27499880, 4587155, 31127645, 33704089, 36845053, 36535271, 4262410, 12429854, 33763166, 28375921, 7114420, 38656149, 30110310, 33900412, 33248034, 2305212, 40018233], "fashion": [19069468, 18206796], "running": [40486442, 20009464], "football": [28735311, 38242315, 36826363, 32941171, 5246969, 36660044, 36526946, 38404136, 38404125, 38242304, 38242318, 38242317, 30707345, 38404129, 34927818, 5246968, 30782372, 30449603, 1866654, 27294512, 27965332, 27965325], "beach": [15948257, 18914964, 27742228, 20693411, 20693413, 18914959, 27742235, 37476352, 14194592, 37476354, 37476348, 27965323, 13418220, 2369760, 2369762, 27965324, 27722327, 27742223], "safari": [13983136, 36507054, 29878992, 8154968, 13932853, 26999484, 13365342, 35327179, 26689557, 35812990, 20335101, 11235470], "hair": [37489451, 28383173], "clinic": [5430213, 5722166, 5721672, 6129496, 5721671, 6303643, 6098051, 5234465, 19131211, 33433832, 35724804, 6129577, 7447008, 6303603, 29941468, 6676200], "build": [33640549, 33597033, 4442490, 12491632, 36673004, 38284505, 9485313, 19982408, 11293627, 38706745, 36200911, 30674591, 8487341, 8487404, 31327689, 38284507, 38706752, 33595992, 8487760], "solar": [39382227, 40103468, 18306343, 18523430, 6996421, 6876534, 7102661, 25751713, 35425765, 4320449, 9799706, 8853509, 30285845, 4320475, 11645008, 356049], "home": [20418771, 4846087, 6580416, 6758245, 20653874, 4846097, 13086783, 6480707, 7018400, 4469171, 12273851, 276746, 2986011, 11295890, 8135275, 6588592, 6980724, 3105219, 30386991, 4857775], "studio": [31213674, 31236103, 5399014, 27869524, 39023274, 11884525, 19598821, 6892700, 5399030, 7598543, 31236088, 33923588, 37033739, 5399028, 5399012, 5399013, 14195566, 7586689, 5399040], "audio": [210927, 7772548, 5650531, 5269699, 11398246, 2919003, 1591, 11945638, 12671308, 7054718, 20385204, 17743351, 4547849, 13792279, 30428606], "coffee": [27860686, 31711944, 5373242, 13013307, 997670, 459489, 4913342, 111159, 6612350, 19252265, 31139336, 1235706, 8700714, 765162, 36238393], "mountain": [35037648, 40320045, 31936374, 15200226, 11189478, 8427984, 15904775, 37808319, 14711559, 13390285, 31047111, 14711566, 15994016], "flowers": [35026614, 36739287, 31359533, 37222812, 15791190, 30891127, 18158078, 38551722, 15935348, 38392600, 38392601, 30539211, 16039180, 20278829], "tv": [36766039, 9807277, 21792098, 4307904, 9807275, 36766069, 4009402, 33962552, 5157457, 4009398, 6578829, 36766071, 4009407, 4307906], "beauty": [16008945, 13095140, 7691112, 3736398, 39392892, 3785147, 7691161, 3735618, 2866796, 4202326, 26825032, 33362027] };
const PHOTO_WORD: Record<string, string> = { "food": "food", "pilau": "food", "rice": "food", "roast": "food", "chicken": "food", "cooking": "food", "kitchen": "food", "chef": "food", "spices": "food", "bakery": "bakery", "bread": "bakery", "pastry": "bakery", "birthday": "cake", "market": "market", "supermarket": "market", "vegetables": "market", "kale": "market", "avocado": "market", "basket": "market", "shopping": "market", "wheelbarrow": "market", "honey": "market", "tomato": "tomato", "bus": "bus", "motorcycle": "moto", "car": "car", "hatchback": "car", "pickup": "car", "truck": "car", "street": "city", "friends": "party", "party": "party", "people": "party", "bicycle": "bicycle", "cycling": "bicycle", "workshop": "workshop", "tyre": "workshop", "tools": "workshop", "hardware": "workshop", "drill": "workshop", "concert": "concert", "music": "concert", "african": "culture", "warrior": "culture", "village": "culture", "school": "school", "classroom": "school", "students": "school", "university": "school", "kindergarten": "school", "books": "school", "library": "school", "notebook": "school", "book": "school", "phone": "tech", "smartphone": "tech", "laptop": "tech", "code": "tech", "computer": "tech", "office": "office", "meeting": "office", "farm": "farm", "field": "farm", "irrigation": "farm", "land": "farm", "water": "farm", "church": "church", "choir": "church", "wedding": "wedding", "family": "family", "children": "family", "fashion": "fashion", "dress": "fashion", "fabric": "fashion", "shirt": "fashion", "tote": "fashion", "sandals": "fashion", "headscarf": "fashion", "running": "running", "walking": "running", "hiking": "running", "football": "football", "soccer": "football", "lake": "beach", "fishing": "beach", "zebra": "safari", "hair": "hair", "braids": "hair", "salon": "hair", "nails": "hair", "clinic": "clinic", "nurse": "clinic", "cement": "build", "solar": "solar", "electrician": "solar", "furniture": "home", "livingroom": "home", "sofa": "home", "bedroom": "home", "house": "home", "apartment": "home", "rocking": "home", "acoustic": "concert", "keyboard": "concert", "theatre": "concert", "animation": "tv", "television": "tv", "camping": "mountain", "mountain": "mountain", "chess": "party", "clay": "culture", "paint": "culture", "painting": "culture", "coffee": "coffee", "dragon": "safari", "snake": "safari", "rabbit": "safari", "map": "safari", "dried": "beach", "fish": "beach", "jellyfish": "beach", "electronics": "audio", "powerbank": "audio", "speaker": "audio", "headphones": "audio", "earbuds": "audio", "flower": "flowers", "roses": "flowers", "plant": "flowers", "keys": "home", "lantern": "home", "laundry": "home", "microphone": "studio", "recording": "studio", "robot": "school", "science": "school", "rain": "farm", "shea": "beauty" };
const PHOTO_EMOJI: Record<string, string> = { "🪘": "culture", "🏢": "home", "🥑": "market", "🥐": "bakery", "🧺": "market", "🛏️": "home", "🚲": "bicycle", "🎂": "cake", "📖": "school", "📚": "school", "💇🏾‍♀️": "hair", "🍞": "bakery", "🚌": "bus", "🚗": "car", "🧱": "build", "👩🏾‍🍳": "food", "🍗": "food", "🧒🏾": "family", "🎶": "concert", "⛪": "church", "🏫": "school", "🏥": "clinic", "💻": "tech", "🖥️": "tech", "🎤": "concert", "🍳": "food", "🚴🏾": "bicycle", "👗": "fashion", "🛠️": "workshop", "💡": "solar", "🧵": "fashion", "👨🏾‍👩🏾‍👧🏾": "family", "🌾": "farm", "👠": "fashion", "🌽": "farm", "🎣": "beach", "🍲": "food", "⚽": "football", "🎉": "party", "🛋️": "home", "💇🏾": "hair", "🧰": "workshop", "🚙": "car", "🧣": "fashion", "🥾": "running", "🍯": "market", "🏠": "home", "💧": "farm", "🥬": "market", "🧸": "school", "🍽️": "food", "🌅": "beach", "🏞️": "farm", "🛒": "market", "🤝": "office", "🏍️": "moto", "🎵": "concert", "💅🏾": "hair", "📓": "school", "👩🏾‍⚕️": "clinic", "💼": "office", "🎈": "party", "👥": "party", "📱": "tech", "🛻": "car", "🍛": "food", "🍚": "food", "🍖": "food", "🪑": "home", "🏃🏾": "running", "💈": "hair", "👡": "fashion", "🎒": "school", "👔": "fashion", "🛍️": "market", "☀️": "solar", "🌶️": "food", "🏙️": "city", "🎓": "school", "🍅": "tomato", "👜": "fashion", "🚚": "car", "🛞": "workshop", "🥦": "market", "🛖": "culture", "🚶🏾": "running", "🛡️": "culture", "💍": "wedding", "🔧": "workshop", "🦓": "safari", "🥟": "bakery", "🥭": "market", "🥔": "market", "🥚": "market", "🐄": "farm", "🐐": "farm", "🚜": "farm", "👟": "fashion", "🧥": "fashion", "👖": "fashion", "📦": "moto", "🛺": "moto", "📲": "tech", "📕": "school", "📝": "school", "💊": "clinic", "🩺": "clinic", "🩹": "clinic", "😷": "clinic", "🏗️": "build", "🔨": "build", "🏖️": "beach", "🏡": "home", "🚪": "home", "🪟": "home", "🖼️": "home", "🏘️": "city", "🏬": "city", "🐕": "family", "👶🏾": "family", "🎁": "cake", "🥁": "concert", "🎟️": "concert", "🎸": "concert", "🎹": "concert", "🎭": "concert", "🎬": "tv", "🎥": "tv", "🎮": "tv", "📺": "tv", "📷": "tv", "📸": "tv", "⛺": "mountain", "⛰️": "mountain", "🌳": "mountain", "🛣️": "mountain", "♟️": "party", "🏺": "culture", "🗿": "culture", "🎨": "culture", "🖌️": "culture", "🖍️": "culture", "📿": "culture", "☕": "coffee", "🫖": "coffee", "🥛": "coffee", "🧃": "coffee", "🐉": "safari", "🐍": "safari", "🐇": "safari", "🐜": "safari", "🗺️": "safari", "🌍": "safari", "🐟": "beach", "🐠": "beach", "🍤": "beach", "🚤": "beach", "🪼": "beach", "🔌": "audio", "🔋": "audio", "🔊": "audio", "🎧": "audio", "📻": "audio", "📡": "audio", "☎️": "audio", "⌚": "audio", "💾": "audio", "🖨️": "audio", "🌸": "flowers", "🌹": "flowers", "💐": "flowers", "🌿": "flowers", "🪴": "flowers", "🔑": "home", "🔐": "home", "🏮": "home", "🧼": "home", "🧽": "home", "🧹": "home", "🚿": "home", "🚰": "home", "🛌": "home", "🪞": "home", "🧊": "home", "🎙️": "studio", "🎛️": "studio", "🗣️": "studio", "🤖": "school", "🔬": "school", "🧪": "school", "🧠": "school", "👩🏾‍🏫": "school", "🌧️": "farm", "🌀": "farm", "🌡️": "farm", "🧴": "beauty", "💄": "beauty", "💋": "beauty", "🪮": "beauty", "👓": "fashion", "🧢": "fashion", "🏛️": "city", "🏭": "city", "🛢️": "city", "🅿️": "city", "🛑": "city", "🪧": "city", "📊": "office", "📏": "office", "📐": "office", "🧮": "office", "🧾": "office", "⚖️": "office", "🍼": "family", "🥜": "market", "🫓": "food", "🦷": "clinic", "🦽": "clinic", "🩼": "clinic", "🪵": "build" };
/** Anything without its own subject gets an everyday Kenyan street, market or people photo, never a drawing. */
const ANY = "any";
PHOTO_SET[ANY] = [...PHOTO_SET.city, ...PHOTO_SET.market, ...PHOTO_SET.party];
const pexels = (id: number, w = 800, h = 600) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}&h=${h}&fit=crop`;
const real = (set: string | undefined, n: number, w?: number, h?: number) => { const ids = set ? PHOTO_SET[set] : undefined; return ids ? pexels(ids[Math.abs(n) % ids.length], w, h) : null; };

/** A photo by subject for the example bookings ("beach", "room", "food" ...); a full link stays as it is. */
const ROOMS = [6903157, 10917541, 3635802, 29000312, 36418598, 4846087, 13086783, 2986011, 6480707, 8135275], BARBER = [28383173, 37489451];
export const pick = (word: string, n: number) => (word.startsWith("https:") ? word : pexels(at(word === "room" ? ROOMS : word === "barber" ? BARBER : (PHOTO_SET[word] ?? PHOTO_SET.any), n), 900, 700));

// Real photos of Kenyan towns (Pexels licence). Used for people's cover photos, so a person from Mombasa shows the coast.
const TOWN_PHOTOS: Record<string, number[]> = { "Nairobi": [15496542, 15496495, 29003508, 4242550, 29069429, 6362271, 37936424, 37993590, 30908923], "Karen": [35062048, 20881155, 15496542], "Ruaka": [9956725, 37993590], "Kitengela": [19171293, 8427984], "Rongai": [19171293, 15904775], "Thika": [30255157, 35735046], "Machakos": [17192879, 13390285], "Mombasa": [27742231, 15948257, 20693413, 13418220, 27742235, 27742236, 37489740, 20693411, 27742229, 27742223], "Nyali": [20693411, 27742235, 15948257], "Diani": [35890017, 35889770, 1476356], "Malindi": [2041928, 11495414, 2042611, 2164741, 29578085], "Lamu": [15898680, 30282791, 41574082, 28547796, 17368124], "Kisumu": [5285503, 8579241], "Nakuru": [16073298, 7734639, 8341095, 8341090, 27783582, 6587439, 33473224, 22240851], "Naivasha": [35738853, 20013673, 35634783, 35738849, 35634784], "Eldoret": [16964939, 29713177, 30255157], "Kitale": [31528044, 34025336], "Kakamega": [35735046, 30541302], "Voi": [18341011, 4913597, 5044032, 14881252, 6466760, 20741493], "Lodwar": [37452923, 6180490, 1108822, 6180382], "Narok": [13983136, 36507054, 26999484, 13365342], "Meru": [15200226, 35037648], "Nyeri": [31936374, 11189478, 7427928], "Nanyuki": [35037648, 31936374, 11189478] };
export const placePhoto = (place: string, n = 0, w = 1200, h = 500) => { const key = Object.keys(TOWN_PHOTOS).find((k) => place.split(",")[0].trim() === k) ?? Object.keys(TOWN_PHOTOS).find((k) => place.includes(k)); return key ? pexels(TOWN_PHOTOS[key][Math.abs(n) % TOWN_PHOTOS[key].length], w, h) : null; };

// Real product photos (Pexels licence) chosen by what the item is, so the picture matches the words.
const PRODUCT_PHOTOS: Array<[RegExp, number[]]> = [
  [/feature phone/i, [16389492]],
  [/smartphone|refurbished phone/i, [12359130, 16389492, 10104938, 33632627]],
  [/power bank|charger|phone cover|protector|earbuds|smart watch|watch|data recovery|screen replacement/i, [5208777, 13570129, 1670768, 34444234, 4032362, 4526424, 5208307, 13570144]],
  [/\btv\b|tvs/i, [5202925, 6487954, 26571198, 5202917, 34992778]],
  [/home theatre|radio|speaker|instruments lot/i, [210927, 5650531, 6892700]],
  [/laptop|computer|website|coding|copier|printer|logo|brand kit|t-shirts/i, [11129922, 41289721, 8569471, 39712880]],
  [/fridge|freezer/i, [8186517, 6835154]],
  [/cooker|kitchen set|cookware/i, [29149068, 7534297]],
  [/kettle/i, [18071814]],
  [/fan\b|cctv|wi-fi|network/i, [39712880, 28884413]],
  [/solar/i, [30285845, 11645008, 39382227, 4320475]],
  [/dress|leso|batik/i, [19069468, 18206796, 7679742]],
  [/shirt|denim|jeans|hoodie|cap\b|uniform/i, [14534753, 17293347, 8387127, 37080685]],
  [/sandals|sneakers|heels/i, [4901935, 1027130, 15398044, 3375910]],
  [/handbag|kiondo|backpack/i, [22432991, 7953286, 35666033, 9327162]],
  [/necklace|bead/i, [667203, 29051297]],
  [/braids/i, [37489451, 28383173]],
  [/manicure|make-up|lipstick|body mist|shea|soap|hair oil|facial|massage|comb/i, [16008945, 13095140, 7691112, 3736398, 39392892, 2866796]],
  [/haircut|barber/i, [28383173]],
  [/sofa|lounge suite/i, [4846087, 13086783, 2986011, 6480707, 8135275]],
  [/mattress|\bbed\b|guest room/i, [6903157, 10917541, 3635802, 29000312, 36418598]],
  [/dining set|office furniture|desks|stool/i, [7166645, 4469171]],
  [/curtains|mirror|pendant lamp|cleaning|laundry|basket|fruit bowl|fumigation|lock change/i, [20653874, 276746, 6588592, 12273851]],
  [/dinner set|catering/i, [18541972, 6210452]],
  [/plant|garden|roses|bouquet/i, [35026614, 37222812, 30891127, 20278829]],
  [/chicken/i, [6210451, 17212202]],
  [/pilau|chapati|samosa/i, [22735421, 30987055, 6190149, 27962541]],
  [/cake|hamper|party decoration/i, [33759172, 7330772, 3831788, 32333371]],
  [/bread/i, [36675787, 12927172]],
  [/coffee/i, [8700714, 13013307]],
  [/honey|peanut butter/i, [4921856, 5634208, 23940105]],
  [/prawns|aquarium|fishing boat/i, [27742223, 2042611]],
  [/juice|milk/i, [18071816, 30900665, 4958852]],
  [/egg/i, [4184073, 4911785, 4110225]],
  [/avocado|mango|potatoes|sukuma|tomato/i, [34523107, 36877904, 15612248, 11925574, 41080518]],
  [/seed|fertiliser|drip|farm to lease|farmland|acre|tractor|ploughing/i, [30248663, 32487575, 8586455, 30255157, 7427928]],
  [/goat/i, [30629413]],
  [/tuk tuk/i, [29817094, 40048429, 24426788]],
  [/pick-up|pickup/i, [7873720, 29736797]],
  [/suv|saloon|car\b|driving school/i, [13365861, 28001561, 28001549]],
  [/motorbike/i, [30661400, 30661393, 30661406]],
  [/bicycle/i, [1310961, 20818748]],
  [/tyre|battery|brake|engine oil|car service|car wash/i, [30661415, 28001551]],
  [/apartment|studio|bedsitter|office for/i, [15496542, 29003508, 37936424]],
  [/maisonette|bungalow|holiday home|borehole/i, [20693413, 7292829, 37973272]],
  [/shop space|go-down|parking|signboard/i, [30908923, 9844180]],
  [/plot|land survey|beacons/i, [11235470, 30255157, 15948257, 6466760]],
  [/plumbing|wiring|painting|mural|building materials|house plan/i, [9485313, 33640549, 4442490, 8487341]],
  [/moving truck/i, [28001561]],
  [/nanny|teddy/i, [36535271, 4262410]],
  [/land search|title check|registration|tenancy|bookkeeping|tax|business plan|translation/i, [3869649, 9301257, 7446593, 1181606]],
  [/photography|promo video|camera kit/i, [38036193, 31213674]],
  [/blood pressure|thermometer|first-aid|vitamin|wheelchair|crutches|face masks|dental|nurse|counselling|nebuliser|glasses/i, [5721672, 5721671, 5234465, 19131211, 6129496, 35724804]],
  [/revision|textbooks|dictionary|calculator|exercise books|art set|science kit|tuition/i, [28593054, 34211750, 9158715, 8197554]],
  [/piano|guitar|drum/i, [37937566, 196652]],
  [/carving|giraffe|clay pot|mask|canvas painting|paintings|portrait|coast door/i, [12339475, 667203, 27720736]],
  [/dog food/i, [4262410]],
  [/console|controller/i, [28850990]],
  [/tent/i, [37808319, 13390285]],
  [/football/i, [5246968, 28735311]],
];
/** A photo that shows this kind of product; null when none fits. */
const productPhoto = (title: string, seed: string) => { const hit = PRODUCT_PHOTOS.find(([re]) => re.test(title)); return hit ? pexels(hit[1][tone(seed) % hit[1].length], 800, 800) : null; };
/** A real photo by subject when there is one, else a drawn picture. "lock" chooses which photo, so it stays the same every time. */
export const PHOTOS = (tags: string, w: number, h: number, lock: number) => (real(PHOTO_WORD[tags.split(",")[0]] ?? PHOTO_EMOJI[DRAW[tags.split(",")[0]] ?? ""] ?? ANY, lock, w, h) as string);
/** The round letters of an example person. No photo of anybody is used. */
// Real photographs of people in Kenya, free to use under the Pexels licence (pexels.com/license). The names shown are made up, not the people in the photos.
const WOMEN = [1407807, 8357591, 17265789, 33569521, 1108981, 41195418, 31330376, 39490501, 10983527, 31151819, 13434552, 10628684, 36048572, 27597387, 30629416, 1385294, 33569517, 1255010, 1255011, 33569518, 6299632, 27782555, 16863348], MEN = [29079409, 1035835, 27742226, 33641316, 7231008, 37875704, 37973327, 12156755, 36123819, 23483689, 4314678, 12125842, 35034064, 13033068, 31217256, 4155094, 35243817];
const SHE = new Set("Wanjiru Wanja Faith Grace Mercy Ann Achieng Lilian Esther Joyce Naomi Amina Fatuma Zainab Halima Chebet Jepkoech Cherono Atieno Akinyi Adhiambo Njeri Wambui Nyambura Wangari Muthoni Mwende Ndunge Kavata Nekesa Nasimiyu Nafula Kerubo Moraa Pauline Caroline Diana Winnie Sharon Ruth Cynthia Zawadi".split(" "));
const hashOf = (t: string) => { let h = 7; for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return h; };
/** A real portrait photo that fits the person's first name (woman or man). */
export const face = (name: string, n = hashOf(name)) => { const list = SHE.has(name.split(" ")[0]) ? WOMEN : MEN, id = list[n % list.length]; return `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=300&h=300&fit=crop`; };
export const FACE = (seed: string, name = seed) => face(name.replace(/^(Chef|DJ) /, ""), hashOf(seed));
/** Free test films. Put your own https links to .mp4 files here. Tall videos (9:16) look best in Reels. */
export const VIDEOS = {
  flower: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
  friday: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/friday.mp4",
  sintel: "https://media.w3.org/2010/05/sintel/trailer.mp4",
  bunny: "https://media.w3.org/2010/05/bunny/trailer.mp4",
  jellyfish: "https://test-videos.co.uk/vids/jellyfish/mp4/h264/720/Jellyfish_720_10s_1MB.mp4",
  bunnyShort: "https://test-videos.co.uk/vids/bigbuckbunny/mp4/h264/720/Big_Buck_Bunny_720_10s_1MB.mp4",
  sintelShort: "https://test-videos.co.uk/vids/sintel/mp4/h264/720/Sintel_720_10s_1MB.mp4",
  // Real public YouTube videos, shared with the maker's name. They play inside YouTube's own player.
  ytNairobi: "https://www.youtube.com/watch?v=lAh1Tg6fNIU",
  ytKenya: "https://www.youtube.com/watch?v=rvs9_MK4cH8",
  ytSchools: "https://www.youtube.com/watch?v=-JyoQPYkR0U",
};

// ---------------- companies, schools, shops and clubs ----------------
export type Item = [kind: "product" | "service" | "rental", title: string, category: string, price: number, photo: string, unit?: string, was?: number];
type Post = [kind: "" | "news" | "offer" | "notice" | "hiring" | "tip", text: string, photos?: string, n?: number];
export type Page = { name: string; category: string; area: string; lat: number; lng: number; about: string; cover: string; items?: Item[]; posts: Post[]; jobs?: Array<[title: string, type: string, pay: string]> };

export const PAGES: Page[] = [
  {
    name: "Phones Hub", category: "electronics", area: "CBD", lat: -1.2864, lng: 36.8172, about: "Phones, accessories and repairs.", cover: "electronics,shop",
    items: [["product", "Smartphone 128GB", "phones", 21999, "smartphone", undefined, 25999], ["product", "Wireless earbuds", "electronics", 3299, "earbuds"], ["product", "20,000mAh power bank", "electronics", 2499, "powerbank", undefined, 3200], ["product", "Bluetooth speaker", "electronics", 2850, "speaker,bluetooth"], ["product", "Phone case, clear", "phones", 450, "phone,case"], ["product", "Smart watch", "electronics", 4200, "smartwatch", undefined, 5500], ["service", "Screen replacement", "services", 2500, "phone,repair", "from"]],
    posts: [["offer", "New stock is in. 128GB phones, two colours, one year warranty. Come and test before you pay.", "smartphone,shop", 3], ["tip", "Battery going down fast? Turn down the brightness and close the maps. That alone gives you two more hours.", "phone,battery"], ["", "Cracked screen at 9, back in your pocket by 10. Today's repair desk is open until 7pm.", "phone,repair", 2], ["offer", "Student week: show your school ID and get earbuds at a lower price.", "headphones,student"]], jobs: [["Phone repair technician", "Full time", "KES 25,000 to 35,000"]]
  },
  {
    name: "Kitenge Fashion", category: "fashion", area: "Kilimani", lat: -1.2921, lng: 36.7856, about: "African print dresses and shirts.", cover: "fashion,fabric",
    items: [["product", "Ankara maxi dress", "fashion", 3500, "dress,africa"], ["product", "Kitenge shirt", "fashion", 2200, "shirt,pattern"], ["product", "Beaded sandals", "fashion", 1500, "sandals"], ["product", "Print head wrap", "fashion", 400, "headscarf,africa"], ["product", "Couple matching set", "fashion", 5800, "african,fashion", undefined, 6900], ["product", "Canvas tote bag", "fashion", 850, "tote,bag"]],
    posts: [["", "Which one would you wear to a wedding? First, second or third? Tell us in the comments.", "dress,africa,fashion", 3], ["news", "The December prints have arrived. Only a few metres of each, so no two people will look the same at the party.", "fabric,colorful", 4], ["offer", "Two shirts for KES 4,000 until Sunday.", "shirt,pattern"], ["tip", "Wash print fabric in cold water and dry it in the shade. The colours stay strong for years.", "laundry,color"]]
  },
  {
    name: "Fresh Shamba", category: "farm", area: "Ruaka", lat: -1.2056, lng: 36.7818, about: "Vegetables and fruit every morning.", cover: "vegetables,market",
    items: [["product", "Hass avocados, 1 kg", "food", 250, "avocado", "per kg"], ["product", "Free-range eggs, tray", "food", 480, "eggs", "per tray"], ["product", "Mango box, 5 kg", "food", 900, "mango", undefined, 1150], ["product", "Sukuma wiki bundle", "food", 50, "kale"], ["product", "Raw honey, 500 g", "food", 650, "honey,jar"], ["product", "Tomatoes, crate", "farm", 3200, "tomatoes"]],
    posts: [["", "Picked at 5am, on your table by noon. Good morning Ruaka!", "farm,morning,vegetables", 4], ["news", "Mango season has started. First boxes from Makueni are here.", "mango", 3], ["tip", "Put avocados next to ripe bananas and they will be ready in two days.", "avocado,banana"], ["", "This is Mama Njoki's kale garden, one of the farms we buy from.", "kale,garden", 2]], jobs: [["Delivery rider, mornings", "Part time", "KES 800 a day"]]
  },
  {
    name: "Fundi Services", category: "services", area: "Embakasi", lat: -1.3226, lng: 36.8984, about: "Plumbers, electricians and painters.", cover: "tools,workshop",
    items: [["service", "Plumbing call-out", "services", 1500, "plumber", "call-out"], ["service", "House painting", "services", 250, "painting,wall", "per m²"], ["service", "Electrical wiring check", "services", 2000, "electrician"], ["service", "Sofa cleaning", "services", 2800, "sofa,cleaning", "per set"], ["service", "Gate welding", "services", 4500, "welding", "from"]],
    posts: [["", "Before and after. One weekend, two coats, one happy family in Pipeline.", "painting,room", 2], ["tip", "Water meter still turning when all taps are closed? You have a leak. Call someone before the bill comes.", "water,tap"], ["", "Fundi of the week: 14 jobs done, none repeated.", "electrician,work"]]
  },
  {
    name: "Nyumba Homes", category: "real_estate", area: "Westlands", lat: -1.2676, lng: 36.8108, about: "Houses and apartments to rent.", cover: "apartment,building",
    items: [["rental", "2-bedroom apartment", "houses", 55000, "apartment,livingroom", "per month"], ["rental", "Bedsitter", "houses", 9500, "bedroom", "per month"], ["rental", "3-bedroom house", "houses", 38000, "house,garden", "per month"], ["rental", "1-bedroom, Roysambu", "houses", 17000, "kitchen,apartment", "per month"], ["rental", "Small office, CBD", "houses", 22000, "office,desk", "per month"]],
    posts: [["", "Walk through this 2-bedroom in Westlands. Morning sun, two balconies, water every day.", "apartment,interior", 5], ["tip", "Never pay rent before you see the house and the person who owns it. Pay inside Jamii so you have a receipt.", "keys,house"], ["news", "Bedsitters from KES 9,500 in three new places this month.", "bedroom,small", 3]], jobs: [["House viewing agent", "Commission", "KES 2,000 per house"]]
  },
  {
    name: "Kuku Kitchen", category: "food", area: "Thika", lat: -1.0333, lng: 37.0693, about: "Kienyeji chicken, pilau and catering.", cover: "kitchen,food",
    items: [["product", "Kienyeji chicken, cooked", "food", 1800, "roast,chicken"], ["product", "Pilau family pack", "food", 900, "rice,food"], ["product", "Samosa, 10 pieces", "food", 500, "samosa"], ["product", "Fresh juice, 1 litre", "food", 300, "juice"], ["service", "Catering for 50 people", "services", 22000, "buffet", "from"]],
    posts: [["", "Friday pilau is ready. First 30 plates come with free kachumbari.", "rice,food", 2], ["", "Ugali ya moto, kuku na sukuma. Who is hungry?", "african,food", 3], ["offer", "Order for the whole family and pay for four, eat for five.", "chicken,dinner"], ["hiring", "We need a cook who is fast, clean and loves music. Message us.", "chef,kitchen"]], jobs: [["Cook", "Full time", "KES 18,000"]]
  },
  {
    name: "Baraka Hills Academy", category: "education", area: "Ngong", lat: -1.3527, lng: 36.6699, about: "Primary and junior school.", cover: "school,classroom",
    posts: [["news", "Our Grade 7 team built a water filter from sand, charcoal and stones, and it works. Well done to the whole science club!", "school,science", 4], ["notice", "Closing day is Friday. Parents can collect reports from 9am. Fees can be paid here on Jamii.", "school,students"], ["", "Sports day in pictures. Blue house took the cup by two points.", "school,sports", 5], ["tip", "Twenty minutes of reading every evening. That is all we ask for this holiday.", "children,books"]], jobs: [["Mathematics teacher", "Full time", "KES 40,000"]]
  },
  {
    name: "Lakeview Girls High", category: "education", area: "Kisumu", lat: -0.0917, lng: 34.768, about: "Boarding school for girls.", cover: "school,building",
    posts: [["news", "Our drama club is going to the nationals! Forty girls, one bus, a lot of singing.", "theatre,students", 3], ["notice", "Form One parents: the reporting list and the fee structure are ready at the office.", "school,uniform"], ["", "Computer lab, 6am. They did not want to stop.", "computer,classroom", 2]]
  },
  {
    name: "Savanna Technical Institute", category: "education", area: "Nakuru", lat: -0.3031, lng: 36.08, about: "Short courses in trades and IT.", cover: "workshop,students",
    posts: [["news", "January intake is open: electrical, plumbing, welding, solar and computer repair. Three months, weekends possible.", "workshop,training", 3], ["", "Last week of the solar class. They put up a working system on our own roof.", "solar,panel", 3], ["offer", "Bring a friend and both of you save on registration.", "students,campus"]], jobs: [["Welding instructor", "Contract", "KES 45,000"]]
  },
  {
    name: "Jua Solar Company", category: "electronics", area: "Machakos", lat: -1.5177, lng: 37.2634, about: "Solar lamps, panels and water pumps.", cover: "solar,panels",
    items: [["product", "Solar lamp with phone charger", "electronics", 1800, "lantern,solar", undefined, 2400], ["product", "100W solar panel", "electronics", 7900, "solar,panel"], ["product", "Solar water pump", "farm", 34000, "water,pump"], ["product", "Solar security light", "electronics", 2300, "floodlight"]],
    posts: [["", "Lights on in Kalama. 62 homes this month, and not one power bill.", "village,night,light", 3], ["tip", "Clean your panel once a month with a wet cloth. Dust can take a fifth of your power.", "solar,panel"], ["offer", "Pump and panel together, free delivery in Machakos county.", "irrigation,farm", 2]], jobs: [["Solar installer", "Full time", "KES 30,000"], ["Sales person, Kitui", "Commission", "10% per sale"]]
  },
  {
    name: "Pwani Fish Market", category: "food", area: "Mombasa", lat: -4.0435, lng: 39.6682, about: "Fish and seafood from the boats each day.", cover: "fish,market",
    items: [["product", "Red snapper, 1 kg", "food", 750, "fish,fresh", "per kg"], ["product", "Prawns, 1 kg", "food", 1400, "prawns", "per kg"], ["product", "Dried omena, 1 kg", "food", 380, "dried,fish", "per kg"]],
    posts: [["", "The boats came in full this morning. Samaki, kamba, pweza, all here.", "fishing,boat", 4], ["tip", "Fresh fish has clear eyes and smells of the sea, not of fish.", "fish,fresh"], ["offer", "Order before 8am and we pack it in ice for Nairobi on the first train.", "fish,ice"]]
  },
  {
    name: "Afya Njema Clinic", category: "health", area: "Eldoret", lat: 0.5143, lng: 35.2698, about: "Family clinic and laboratory.", cover: "clinic,hospital",
    posts: [["notice", "Free blood pressure checks on Saturday, 9am to 1pm, at the market entrance. Bring your parents.", "clinic,nurse"], ["news", "Our new laboratory is open. Most results are ready on the same day.", "laboratory", 2], ["", "To our nurses: thank you. You make this place feel like home.", "nurse,smile"]], jobs: [["Nurse", "Full time", "KES 48,000"]]
  },
  {
    name: "Mambo Beauty Studio", category: "beauty", area: "South B", lat: -1.3107, lng: 36.8375, about: "Hair, nails and make-up.", cover: "salon,beauty",
    items: [["service", "Knotless braids", "beauty", 2800, "braids,hair", "from"], ["service", "Gel nails", "beauty", 1200, "nails"], ["product", "Shea butter, 250 g", "beauty", 550, "shea,butter"], ["product", "Hair growth oil", "beauty", 700, "hair,oil", undefined, 950]],
    posts: [["", "Knotless, medium, waist length. Six hours of stories included.", "braids,hair", 3], ["", "Nail colours for the holidays. Swipe and pick yours.", "nails,color", 5], ["offer", "Come on a Tuesday or Wednesday and save KES 500 on braids.", "salon"]], jobs: [["Braider", "Part time", "Paid per client"]]
  },
  {
    name: "Simba FC Kibera", category: "events", area: "Kibera", lat: -1.3133, lng: 36.7876, about: "Community football club.", cover: "football,team",
    posts: [["news", "FULL TIME. Simba FC 3, Riverside 1. Two goals in the last ten minutes. What a crowd!", "soccer,match", 4], ["notice", "Under-15 trials on Saturday at 7am. Bring boots if you have them. If you don't, come anyway.", "soccer,kids"], ["", "New kit, same heart.", "football,jersey", 2]]
  },
  {
    name: "Umoja Savings Group", category: "professional", area: "Meru", lat: 0.0463, lng: 37.6559, about: "Savings group for market traders.", cover: "meeting,community",
    posts: [["news", "Today 18 members of our group paid for their own stalls. Slow and steady.", "market,stall", 2], ["tip", "Write down every shilling for one month. You will find money you did not know you were losing.", "notebook,money"], ["notice", "Members meeting on Sunday at 2pm, after church. Tea is on the chairman.", "meeting,people"]]
  },
  {
    name: "Duka Letu Supermarket", category: "shop", area: "Rongai", lat: -1.3961, lng: 36.7517, about: "Everyday shopping, open until late.", cover: "supermarket",
    items: [["product", "Maize flour, 2 kg", "food", 165, "flour", undefined, 190], ["product", "Cooking oil, 3 litres", "food", 890, "cooking,oil", undefined, 990], ["product", "Rice, 5 kg", "food", 780, "rice,bag"], ["product", "Washing powder, 1 kg", "home", 320, "detergent"], ["product", "School exercise books, 12", "education", 480, "notebooks"], ["product", "Thermos flask, 2 litres", "home", 1350, "thermos"]],
    posts: [["offer", "Weekend basket: flour, oil and rice together. Your total shows before you pay.", "groceries", 3], ["news", "We now open at 6am, for everyone who leaves early.", "supermarket,morning"], ["", "New: scan, pack and go. No queue.", "shopping,checkout", 2]], jobs: [["Cashier", "Shifts", "KES 900 a day"]]
  },
  {
    name: "Hodari Motors", category: "auto", area: "Ngong Road", lat: -1.3, lng: 36.77, about: "Used cars, bikes and service.", cover: "car,dealer",
    items: [["product", "Family hatchback, 2016", "vehicles", 890000, "hatchback,car"], ["product", "Motorbike 125cc", "vehicles", 148000, "motorcycle", undefined, 162000], ["product", "Pick-up, 2014", "vehicles", 1350000, "pickup,truck"], ["service", "Full service with oil", "services", 6500, "mechanic", "from"]],
    posts: [["", "One owner, full service book, ready to go. Swipe to look inside.", "car,interior", 5], ["tip", "Check your tyre pressure before every long trip. It takes two minutes at any petrol station.", "tyre,car"], ["", "She saved for three years and collected her first motorbike today. Congratulations!", "motorcycle,woman"]], jobs: [["Mechanic", "Full time", "KES 32,000"]]
  },
  {
    name: "Maua Home and Garden", category: "home", area: "Karen", lat: -1.3197, lng: 36.7073, about: "Furniture, plants and kitchen things.", cover: "furniture,home",
    items: [["product", "Wooden coffee table", "home", 8500, "coffee,table,wood"], ["product", "Snake plant in a pot", "home", 950, "snake,plant"], ["product", "Woven kiondo basket", "art", 1100, "basket,woven", undefined, 1500], ["product", "Cushion covers, 4", "home", 1600, "cushion"], ["product", "Clay cooking pot", "home", 700, "clay,pot"]],
    posts: [["", "A small living room can still feel big. Light curtains, one plant, one good chair.", "livingroom,plant", 4], ["tip", "This plant forgives you. Water it every two weeks and forget about it.", "snake,plant"], ["", "Made by hand in Machakos. Each basket takes three days.", "basket,weaving", 3]]
  },
  {
    name: "Sauti Studio", category: "events", area: "Ngara", lat: -1.2741, lng: 36.826, about: "Recording studio for new artists.", cover: "recording,studio",
    posts: [["", "Midnight session. Can you guess the instrument?", "music,studio", 3], ["news", "Open mic every Thursday at 6pm. Ten minutes each, no judges, only love.", "microphone,stage"], ["hiring", "Looking for a keyboard player for two shows in January.", "keyboard,piano"]]
  },
  {
    name: "Mlima Adventures", category: "services", area: "Nanyuki", lat: 0.0167, lng: 37.0667, about: "Day trips, hiking and camping.", cover: "mountain,kenya",
    items: [["service", "Mount Kenya day hike", "services", 4500, "mountain,hiking", "per person"], ["service", "Weekend camping", "services", 7800, "camping,tent", "per person"], ["service", "Hell's Gate cycling", "services", 3200, "cycling,cliff", "per person"]],
    posts: [["", "Sunrise at 3,300 metres. Nobody spoke for five minutes.", "mountain,sunrise", 5], ["tip", "First hike? Good shoes, two litres of water, and start slowly.", "hiking,boots"], ["offer", "Come as a group of six and one of you goes free.", "camping,friends", 2], ["", "Guess who joined us for breakfast.", "zebra,savanna", 3]], jobs: [["Hiking guide", "Weekends", "KES 2,500 a day"]]
  },
  {
    name: "Green Acres Land", category: "real_estate", area: "Kitengela", lat: -1.4761, lng: 36.9572, about: "Plots with title deeds.", cover: "land,field",
    items: [["product", "Plot 40 by 80, Kitengela", "land", 650000, "land,field"], ["product", "Quarter acre, Juja", "land", 1200000, "field,fence"]],
    posts: [["", "Ready to build: water and power at the road.", "land,field", 3], ["tip", "Before you buy land: see the title deed, do an official search, and walk the borders with a surveyor.", "map,land"]]
  },
  {
    name: "Tech Sisters Hub", category: "education", area: "Mombasa", lat: -4.05, lng: 39.67, about: "Computer skills for girls.", cover: "laptop,women",
    posts: [["", "She wrote her first web page today and sent the link to her grandmother.", "laptop,student", 2], ["news", "Free Saturday classes start again in January. 30 seats.", "computer,class", 3], ["tip", "Learn to type without looking. It is the best gift you can give yourself this holiday.", "keyboard,hands"]]
  },
  {
    name: "Upendo Community Church", category: "events", area: "Donholm", lat: -1.2995, lng: 36.8893, about: "Sunday services, choir and youth club.", cover: "church,choir",
    posts: [["", "Sunday was full of joy. Thank you to the choir and to everybody who cooked. #sunday", "choir,church", 3], ["notice", "Youth club meets on Saturday at 2pm. Bring a friend and a ball.", undefined], ["tip", "Visiting a neighbour who is alone costs nothing. Start this week.", undefined]]
  },
  {
    name: "Nyota Nursery School", category: "education", area: "Syokimau", lat: -1.3603, lng: 36.9366, about: "Play, songs and first letters. Ages 3 to 6.", cover: "kindergarten,colours",
    posts: [["", "Painting day. The floor needed a bath too.", "painting,colours", 3], ["notice", "January places are open. Come and see the classrooms any morning.", "classroom,toys"], ["tip", "Read one story before bed. Ten minutes is enough.", "book,child"]]
  },
  {
    name: "Ziwa University College", category: "education", area: "Kisumu", lat: -0.0917, lng: 34.768, about: "Business, nursing and computer science.", cover: "university,campus",
    posts: [["news", "Our students won the regional robot contest. #tech", "robot,students", 2], ["hiring", "We look for two lecturers in nursing. Send your papers before the end of the month.", undefined], ["", "Library at night. Who else studies best after ten?", "library,night"]], jobs: [["Lecturer, nursing", "full_time", "KES 110,000 a month"]]
  },
  {
    name: "Haraka Sacco Matatus", category: "services", area: "Rongai", lat: -1.3961, lng: 36.7517, about: "Town to Rongai, every ten minutes.", cover: "bus,city",
    posts: [["notice", "Rain on Langata Road this evening. Leave fifteen minutes early. #traffic", undefined], ["", "New seats, same music. Which route should get them first?", "bus,seat", 2], ["hiring", "Two drivers with five years of experience and a clean record.", undefined]], jobs: [["Matatu driver", "full_time", "KES 1,800 a day"]]
  },
  {
    name: "Mkate Bakery", category: "food", area: "Nyali, Mombasa", lat: -4.0229, lng: 39.7153, about: "Bread, cakes and mandazi from 5am.", cover: "bakery,bread",
    items: [["product", "Birthday cake, 2 kg", "food", 3200, "birthday,cake"], ["product", "Mandazi, box of 12", "food", 240, "pastry"], ["product", "Brown bread", "food", 90, "bread,loaf"]],
    posts: [["", "Out of the oven this minute. Can you smell it? #food", "bread,oven", 3], ["offer", "Order a wedding cake this month and the cup cakes are free.", "wedding,cake"], ["tip", "Keep bread in a paper bag, not in plastic. It stays fresh longer.", undefined]]
  },
  {
    name: "Wema Children Trust", category: "professional", area: "Nakuru", lat: -0.3031, lng: 36.08, about: "Books and lunch for children who walk far to school.", cover: "children,school",
    posts: [["news", "This term 412 children had lunch every day. Thank you to everybody who cooks.", "school,lunch", 2], ["", "Saturday book day. Every child took one book home. #learn", "books,children", 3]]
  },
  {
    name: "Buildit Hardware", category: "home", area: "Industrial Area", lat: -1.3107, lng: 36.8512, about: "Cement, steel, paint and tools.", cover: "hardware,tools",
    items: [["product", "Cordless drill", "home", 6900, "drill,tool", undefined, 8200], ["product", "Paint, 20 litres", "home", 5400, "paint,bucket"], ["product", "Wheelbarrow", "home", 4300, "wheelbarrow"]],
    posts: [["tip", "Mix only the cement you can use in one hour. After that it is already getting hard.", "cement,building"], ["offer", "Free delivery in Nairobi for orders over KES 10,000.", "truck,building"]]
  },
  {
    name: "Mwangaza Law Office", category: "professional", area: "Upper Hill", lat: -1.2995, lng: 36.8148, about: "Land, family and company matters in plain words.", cover: "office,books",
    posts: [["tip", "Never sign a paper you have not read. Ask for one night to read it at home.", undefined], ["news", "Free legal hour every first Friday. Ten people, ten questions. #law", "meeting,office"]]
  },
];
/** Reels: which page posts it, the words, which video, the first picture. */
export const CLIPS: Array<[page: string, text: string, video: keyof typeof VIDEOS, photo: string]> = [
  ["Maua Home and Garden", "A flower opens in a few seconds. Watch until the end. #garden", "flower", "flower,bloom"],
  ["Sauti Studio", "Film night pick: the trailer of Sintel, a free film by Blender. #film", "sintel", "dragon,snow"],
  ["Tech Sisters Hub", "This whole film was made with free software. Our animation class starts with it. #learn", "bunny", "rabbit,meadow"],
  ["Pwani Fish Market", "Jellyfish dancing. Ten seconds of calm for your day. #coast", "jellyfish", "jellyfish"],
  ["Mlima Adventures", "Weekend feeling. Who is coming with us on Saturday? #weekend", "friday", "friends,mountain"],
  ["Savanna Technical Institute", "First years learning animation. Frame by frame. #learn", "bunnyShort", "animation,drawing"],
  ["Simba FC Kibera", "Our story is like this film: small team, big fight. #film", "sintelShort", "warrior,snow"],
  ["Mlima Adventures", "Sharing a good one: Nairobi from the air, by Amazing Views Cities on YouTube. #nairobi", "ytNairobi", "city,skyline"],
  ["Sauti Studio", "Worth watching: a traveller's look at Kenya, by Tayo Aina on YouTube. #kenya", "ytKenya", "travel,road"],
  ["Savanna Technical Institute", "Parents, see this report from Citizen TV Kenya on YouTube about the Grade 10 mop-up. #education", "ytSchools", "school,students"],
];
/** days from now, hour, price 0 = free (examples never sell tickets) */
export const EVENTS: Array<[host: string, title: string, category: string, inDays: number, hour: number, venue: string, photo: string, about: string]> = [
  ["Sauti Studio", "Open Mic Night", "music", 2, 18, "Sauti Studio, Ngara", "concert,microphone", "Ten minutes for every artist."],
  ["Sauti Studio", "Rooftop Afro Night", "party", 4, 19, "Ngara rooftop", "party,night,dance", "Dance until the buses start again."],
  ["Simba FC Kibera", "Derby Day: Simba FC and Riverside", "sports", 3, 15, "Kibera grounds", "soccer,stadium", "The match everybody has talked about since August."],
  ["Simba FC Kibera", "Kibera 5K Fun Run", "sports", 11, 7, "Start at Olympic", "running,race", "Run, walk or push a pram."],
  ["Mlima Adventures", "Full Moon Camp", "community", 8, 16, "Nanyuki", "camping,night", "Tents, fire and stories."],
  ["Baraka Hills Academy", "School Science Fair", "education", 6, 9, "Baraka Hills, Ngong", "science,school", "Thirty projects by learners."],
  ["Tech Sisters Hub", "Build Your First Website", "tech", 9, 10, "Tech Sisters Hub, Mombasa", "laptop,workshop", "Bring a laptop, or share ours."],
  ["Savanna Technical Institute", "Open Day: Solar and Welding", "education", 13, 10, "Savanna Institute, Nakuru", "workshop,welding", "See the workshops and try the tools."],
  ["Kuku Kitchen", "Street Food Day", "food", 5, 12, "Thika stadium parking", "street,food", "Twelve kitchens, one long table."],
  ["Umoja Savings Group", "Money Talk for Traders", "business", 7, 14, "Meru town hall", "meeting,business", "Savings, loans and records in plain words."],
  ["Afya Njema Clinic", "Community Health Walk", "community", 10, 7, "Eldoret sports club", "walking,people", "Five kilometres, free checks at the end."],
  ["Kitenge Fashion", "Print and Pattern Show", "party", 15, 17, "Kilimani", "fashion,runway", "Twenty looks by young designers."],
  ["Lakeview Girls High", "Christmas Choir Evening", "church", 6, 17, "Lakeview hall, Kisumu", "choir,christmas", "Two hundred voices."],
  ["Mlima Adventures", "Hell's Gate Group Ride", "sports", 18, 8, "Hell's Gate, Naivasha", "cycling,group", "Thirty kilometres, easy pace."],
];
/** Example auctions. Nobody can bid. hours = how long the clock runs after loading; pressing "Load examples" again starts it again. */
export const AUCTIONS: Array<[page: string, title: string, category: string, start: number, hours: number, photo: string, about: string]> = [
  ["Hodari Motors", "Mountain bike, 21 gears", "vehicles", 6500, 2.6, "bicycle,mountain", "Used for one year. New brakes."],
  ["Phones Hub", "Laptop, 8GB memory", "electronics", 12000, 7.4, "laptop", "Good battery, small mark on the lid."],
  ["Sauti Studio", "Acoustic guitar with bag", "art", 4500, 26, "acoustic,guitar", "Plays well. New strings."],
  ["Maua Home and Garden", "Rocking chair, hard wood", "home", 3800, 50, "rocking,chair", "Made in Karen."],
];

// ---------------- people, with a profile like a CV ----------------
type Job = [title: string, org: string, from: string, to: string];
export type Person = { user: string; name: string; headline: string; town: string; about: string; skills: string[]; jobs: Job[]; school: [school: string, course: string, from: string, to: string]; work?: boolean; cover: string; posts: Array<{ text: string; photos?: string; n?: number; video?: keyof typeof VIDEOS; feeling?: string; place?: string; poll?: string[] }> };
/** Example people. The pictures are drawings, not photos of anybody. They cannot sign in. */
export const PEOPLE: Person[] = [
  {
    user: "achieng_ex", name: "Achieng Odhiambo", headline: "Nurse who runs marathons", town: "Kisumu", about: "Ten years on the children's ward. I write about health in simple words.", skills: ["Nursing", "First aid", "Teaching"], jobs: [["Senior nurse", "Afya Njema Clinic", "2019", "now"], ["Nurse", "County hospital", "2014", "2019"]], school: ["Ziwa University College", "Nursing", "2010", "2014"], cover: "lake,sunset",
    posts: [{ text: "21 kilometres before breakfast. My legs say no, my heart says again. #running", photos: "running,road", n: 3, feeling: "proud", place: "Kisumu" }, { text: "Drink water before you feel thirsty. That is the whole post. #health" }]
  },
  {
    user: "kamau_ex", name: "Kamau Njoroge", headline: "Solar electrician, open to work", town: "Nakuru", about: "I put the sun on roofs. Homes, farms and schools.", skills: ["Solar", "Wiring", "CCTV"], work: true, jobs: [["Solar technician", "Jua Solar Company", "2021", "2026"]], school: ["Savanna Technical Institute", "Electrical work", "2018", "2020"], cover: "solar,roof",
    posts: [{ text: "Twelve panels, one long day, and tonight this farm has light for the first time. #solar", photos: "solar,panel", n: 4, feeling: "happy", place: "Njoro" }, { text: "What should I explain next?", poll: ["Batteries", "How many panels", "Water pumps"] }]
  },
  {
    user: "zawadi_ex", name: "Zawadi Hamisi", headline: "Fashion designer, Mombasa", town: "Mombasa", about: "Kitenge for weddings, work and Tuesdays.", skills: ["Design", "Sewing", "Photography"], jobs: [["Founder", "Own studio", "2020", "now"]], school: ["Tech Sisters Hub", "Online business", "2022", "2022"], cover: "fabric,colour",
    posts: [{ text: "Which colour for the bride's sisters? #fashion", photos: "fabric,pattern", n: 4, poll: ["Blue", "Gold", "Green"] }, { text: "Slow morning at the coast before the sewing machines start.", video: "jellyfish", place: "Nyali" }]
  },
  {
    user: "otieno_ex", name: "Otieno Ouma", headline: "Football coach and father of three", town: "Nairobi", about: "Under 15 team. We win some, we learn the others.", skills: ["Coaching", "First aid"], jobs: [["Youth coach", "Simba FC Kibera", "2017", "now"]], school: ["Savanna Technical Institute", "Sports", "2009", "2011"], cover: "soccer,field",
    posts: [{ text: "We lost 3 to 2, and nobody cried in the bus. That is a win. #football", photos: "soccer,children", n: 2, feeling: "thankful", place: "Kibera grounds" }, { text: "Who takes the derby on Saturday?", poll: ["Simba", "Riverside", "A draw"] }]
  },
  {
    user: "njeri_ex", name: "Njeri Wambui", headline: "Farmer, 400 tomato plants", town: "Kirinyaga", about: "I left an office for a farm. No regrets, some mud.", skills: ["Farming", "Marketing"], jobs: [["Farmer", "Own farm", "2022", "now"], ["Accountant", "A bank", "2015", "2022"]], school: ["Ziwa University College", "Business", "2011", "2015"], cover: "farm,green",
    posts: [{ text: "First red tomato of the season. I named it Monday. #farm", photos: "tomato,farm", n: 3, feeling: "excited" }, { text: "Rain at last. The whole valley smells like a new book.", photos: "rain,field" }]
  },
  {
    user: "brian_ex", name: "Brian Kiprono", headline: "Software student, learns in public", town: "Eldoret", about: "One small program every day.", skills: ["JavaScript", "Design"], work: true, jobs: [["Intern", "Tech Sisters Hub", "2025", "2026"]], school: ["Ziwa University College", "Computer science", "2023", "now"], cover: "laptop,desk",
    posts: [{ text: "Day 40: my first app has three users. One of them is my mother. #tech", photos: "laptop,coffee", feeling: "proud" }, { text: "This rabbit film was made with free software. Watch the fur.", video: "bunnyShort" }]
  },
  {
    user: "fatuma_ex", name: "Fatuma Ali", headline: "Cooks for 200 people without a recipe", town: "Lamu", about: "Pilau, biryani and stories.", skills: ["Cooking", "Events"], jobs: [["Cook", "Kuku Kitchen", "2016", "now"]], school: ["Savanna Technical Institute", "Food", "2013", "2014"], cover: "spices,market",
    posts: [{ text: "Pilau secret: let the onions get darker than you dare. #food", photos: "rice,spices", n: 3 }, { text: "The market at six in the morning is the best place in the world.", photos: "market,fruit", n: 2, place: "Lamu" }]
  },
  {
    user: "mutua_ex", name: "Mutua Musyoka", headline: "Teacher, maths is a game", town: "Machakos", about: "Class 7 and 8. Beans, bottle tops and patience.", skills: ["Teaching", "Maths"], jobs: [["Maths teacher", "Baraka Hills Academy", "2012", "now"]], school: ["Ziwa University College", "Education", "2008", "2012"], cover: "classroom,board",
    posts: [{ text: "Puzzle for tonight: a hen and a half lays an egg and a half in a day and a half. How many eggs from one hen in three days? #learn" }, { text: "They finished the book two weeks early. I have nothing left to teach them, so we play chess.", photos: "chess,school", feeling: "proud" }]
  },
];
export const GROUPS: Array<[name: string, category: string, area: string | undefined, photo: string, about: string, posts: Array<[user: string, text: string, photo?: string]>]> = [
  ["Runners of Kenya", "sports", undefined, "running,morning", "Slow, fast, first time. Everybody runs.", [["achieng_ex", "Sunday 6am at the lake. Ten kilometres, easy. Who is in? #running", "running,lake"], ["otieno_ex", "Best shoes under KES 5,000? Mine are finished."]]],
  ["Small Farms Big Harvest", "farm", undefined, "farm,harvest", "Questions and answers for people who grow food.", [["njeri_ex", "White flies on tomatoes. What worked for you without strong chemicals?", "tomato,leaf"], ["kamau_ex", "I can explain solar pumps for a one acre farm. Ask here."]]],
  ["Nairobi Food Lovers", "food", "Nairobi", "food,plate", "Where to eat, what to cook.", [["fatuma_ex", "Show me your Sunday plate.", "food,table"]]],
  ["Learn to Code Together", "education", undefined, "code,laptop", "Beginners welcome. No silly questions.", [["brian_ex", "I will explain loops tonight at 8 in the comments. #tech"]]],
  ["Fundi Network", "business", undefined, "tools,worker", "Electricians, plumbers, painters. Share work and prices.", [["kamau_ex", "What do you charge for a full house wiring, three rooms?"]]],
  ["Parents Corner", "community", undefined, "family,park", "School, sleep and everything between.", [["mutua_ex", "Homework takes longer than 30 minutes? Stop, and write me a note. Sleep is better."]]],
  ["Nairobi Home Cooks", "food", "Nairobi", "cooking,kitchen", "Share one recipe a week.", [["fatuma_ex", "Chapati that stays soft until tomorrow: warm water and patience. #food", "bread,oven"]]],
  ["Boda Riders Talk", "business", undefined, "motorcycle,road", "Safety, fuel and fair prices.", [["kamau_ex", "Check your chain every Sunday. It takes five minutes."]]],
  ["Kenya Book Club", "education", undefined, "books,reading", "One book a month.", [["mutua_ex", "This month we read something short. Tell me your favourite.", "book,reading"]]],
  ["Weekend Hikers", "sports", undefined, "hiking,mountain", "Easy trails every second Saturday.", [["otieno_ex", "Ngong Hills on Saturday, 7am. Bring water.", "mountain,walking"]]],
  ["Small Shops Big Dreams", "business", undefined, "shopping,shop", "For people with one shop and many plans.", [["zawadi_ex", "I write down every sale in a notebook. After one month I knew what to stop buying. #business", "notebook,pen"]]],
  ["Garden at Home", "community", undefined, "plant,pot", "Balcony, backyard or one pot.", [["njeri_ex", "Start with sukuma. It forgives every mistake.", "kale,garden"]]],
];
/** Stories: page or person, words, photo (or none: words on a colour). They are new again each time the examples are loaded. */
export const STORIES: Array<[who: string, words: string, photo?: string, colour?: string]> = [
  ["Kuku Kitchen", "Today: pilau and kachumbari", "pilau,rice"], ["Kuku Kitchen", "The queue at one o'clock", "people,street"], ["Simba FC Kibera", "Training now", "soccer,training"], ["Kitenge Fashion", "New colours arrived", "fabric,africa"], ["Mlima Adventures", "Above the clouds", "mountain,clouds"],
  ["Baraka Hills Academy", "Science fair in 6 days", undefined, "violet"], ["Mkate Bakery", "Oven is hot", "bakery,oven"], ["zawadi_ex", "Wedding dress, day three", "dress,sewing"], ["otieno_ex", "Derby on Saturday. Who is coming?", undefined, "orange"], ["njeri_ex", "Good morning from the farm", "farm,sunrise"], ["achieng_ex", "Rest day", "lake,boat"],
];
/** Adverts, so the places for them can be seen: page, what, title, words, button. */
export const ADVERTS: Array<[page: string, kind: "page" | "item", what: string, title: string, text: string, button: string]> = [
  ["Jua Solar Company", "page", "", "Light for your whole house", "Example advert. This is how an advert of a company looks.", "Learn more"],
  ["Kitenge Fashion", "item", "Ankara maxi dress", "The dress everybody asks about", "Example advert. This is how an advert of a product looks.", "Buy now"],
  ["Savanna Technical Institute", "page", "", "Learn solar or welding", "Example advert. This is how an advert of a school looks.", "Open"],
  ["Mkate Bakery", "item", "Birthday cake, 2 kg", "A cake by tomorrow", "Example advert. Order before 6pm.", "Buy now"],
  ["Phones Hub", "item", "Smartphone 128GB", "A new phone this week", "Example advert. This is how a phone shop can look.", "Buy now"],
  ["Mlima Adventures", "page", "", "Sleep above the clouds", "Example advert. This is how a trip can look.", "Learn more"],
  ["Afya Njema Clinic", "page", "", "Check your blood pressure", "Example advert. This is how a clinic can look.", "Open"],
  ["Baraka Hills Academy", "page", "", "Places for January", "Example advert. This is how a school can look.", "Learn more"],
  ["Maua Home and Garden", "page", "", "Roses to your door", "Example advert. This is how a flower shop can look.", "Follow"],
  ["Sauti Studio", "page", "", "Record your first song", "Example advert. This is how a studio can look.", "Book"],
];
/** What example people write under example posts. */
export const COMMENTS = ["This made my day.", "Where exactly is this?", "I was there too!", "Send me the price please.", "Congratulations!", "Teach me how to do this.", "My mother would love it.", "See you there.", "I needed this today.", "Wow, the colours!"];

// ---------------- the example station (it has programmes, presenters, adverts and posts) ----------------
const KEY = "example-station";
export async function addExample(ctx: MutationCtx, me: Doc<"ttUsers">, img: (tags: string, w?: number, h?: number) => string, shops: Map<string, Id<"ttMarketShops">>) {
  if ((await ctx.db.query("ttSocialChannels").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).take(50)).some((c) => c.dirKey === KEY)) return false;
  const every = [0, 1, 2, 3, 4, 5, 6], work = [1, 2, 3, 4, 5], channelId = await ctx.db.insert("ttSocialChannels", { kind: "tv", country: "KE", name: "Example TV", shortName: "DEMO", about: "Not a real station. It shows what a full station page looks like.", coverUrl: img("television,studio", 900, 560), streamUrl: VIDEOS.sintel, dirKey: KEY, membersOnly: false, brandColor: "#7C3AED", category: "lifestyle", rank: 90, ownerId: me._id, status: "active" });
  for (const [title, host, from, to, days] of [["Morning coffee", "Wanja Kimani", "06:00", "09:00", work], ["Cook with us", "Chef Kevin Omondi", "09:00", "12:00", every], ["Lunch hour music", "DJ Kalo Mwangi", "12:00", "14:00", every], ["Your health", "Dr. Example", "14:00", "17:00", every], ["Sport at five", "Otis Example", "17:00", "19:00", every], ["News at seven", "Amina Hassan", "19:00", "20:00", every], ["Film night", undefined, "20:00", "23:00", every], ["Night music", "DJ Kalo Mwangi", "23:00", "06:00", every], ["Weekend slow start", "Wanja Kimani", "06:00", "09:00", [0, 6]]] as Array<[string, string | undefined, string, string, number[]]>) await ctx.db.insert("ttSocialPrograms", { channelId, title, host, from, to, days });
  for (const [name, role, photo] of [["Wanja Kimani", "Morning coffee", "wanja"], ["Chef Kevin Omondi", "Cook with us", "chef"], ["DJ Kalo Mwangi", "Music", "dj"], ["Amina Hassan", "News", "amina"]]) await ctx.db.insert("ttSocialPresenters", { channelId, name, role, photoUrl: FACE(photo, name) });
  const shop = shops.get("Maua Home and Garden"), ad = { channelId, byId: me._id, status: "on", shown: 0, taps: 0, isDemo: true };
  await ctx.db.insert("ttSocialAds", { ...ad, title: "Fresh roses to your door", text: "Example advert. Order on air and get them the same day in Nairobi.", imageUrl: img("roses,bouquet", 700, 500), price: "KSh 1,200", action: "shop", shopId: shop, opens: "06:00", closes: "23:00" });
  await ctx.db.insert("ttSocialAds", { ...ad, title: "Pots and plants, 20% off", text: "Example advert. Only while the show is on.", imageUrl: img("plant,pot", 700, 500), price: "From KSh 350", action: shop ? "shop" : "whatsapp", shopId: shop, phone: undefined });
  for (const [k, [body, photo]] of ([["Behind the scenes: ten minutes before we go live.", "television,camera"], ["Tomorrow on Cook with us: pilau the coast way. Tell us in the chat what your family adds.", "pilau,rice"], ["Thank you for 1,000 messages this morning. Wanja read every one of them.", "microphone,studio"]] as string[][]).reverse().entries()) await ctx.db.insert("ttSocialPosts", { userId: me._id, channelId, category: "lifestyle", body, media: [{ type: "image", url: img(photo, 900, 700) }], likes: 0, comments: 0, hidden: false, personal: false, isDemo: true, at: new Date(Date.now() - (25 - k * 11) * 36e5).toISOString() });
  return true;
}
export async function dropExample(ctx: MutationCtx) {
  for (const c of (await ctx.db.query("ttSocialChannels").withIndex("by_status_and_rank").take(500)).filter((x) => x.dirKey === KEY)) {
    for (const t of ["ttSocialPrograms", "ttSocialPresenters"] as const) for (const x of await ctx.db.query(t).withIndex("by_channelId", (q) => q.eq("channelId", c._id)).take(300)) await ctx.db.delete(t, x._id);
    for (const x of await ctx.db.query("ttSocialAds").withIndex("by_channelId_and_status", (q) => q.eq("channelId", c._id)).take(300)) await ctx.db.delete("ttSocialAds", x._id);
    await ctx.db.delete("ttSocialChannels", c._id);
  }
}

// ---------------- loading and removing ----------------
const demoShops = async (ctx: QueryCtx) => (await ctx.db.query("ttMarketShops").withIndex("by_status", (q) => q.eq("status", "verified")).take(5000)).filter((s) => s.isDemo);
const yearOn = (days: number) => nairobiDay(Date.now() + days * 864e5);
const tagsOf = (t: string) => { const l = [...t.matchAll(/#([\p{L}\p{N}_]{2,40})/gu)].map((m) => m[1].toLowerCase()); return l.length ? l : undefined; };
type Img = (tags: string, w?: number, h?: number) => string;
type Ago = (hours: number) => string;
/** Adds what is missing, so it can be pressed again after an update. */
export async function loadSeed(ctx: MutationCtx, me: Doc<"ttUsers">) {
  const have = new Map((await demoShops(ctx)).map((s) => [s.name, s])), ids = new Map<string, Id<"ttMarketShops">>(); let n = 0, lock = 300, posts = 0;
  const img = (tags: string, w = 800, h = 600) => PHOTOS(tags, w, h, ++lock), ago = (hours: number) => new Date(Date.now() - hours * 36e5).toISOString();
  for (const p of PAGES) {
    const old = have.get(`${p.name} (demo)`), logoUrl = old?.logoUrl ?? img(p.cover, 200, 200), about = `Example page, not a real business. ${p.about}`;
    const shopId = old?._id ?? (await ctx.db.insert("ttMarketShops", { ownerId: me._id, name: `${p.name} (demo)`, category: p.category, about, logoUrl, coverUrl: img(p.cover, 1200, 500), area: p.area, lat: p.lat, lng: p.lng, status: "verified", auctioneer: "none", deliveryCents: 0, followers: some(p.name, 180, 6400), stars: some(p.name, 20, 90) * 4, reviews: some(p.name, 20, 90), verifiedAt: nowIso(), isDemo: true })); ids.set(p.name, shopId);
    if (old && !old.logoUrl) await ctx.db.patch("ttMarketShops", old._id, { logoUrl, about });
    const titles = new Set((await ctx.db.query("ttMarketItems").withIndex("by_shopId", (q) => q.eq("shopId", shopId)).take(200)).map((i) => i.title));
    for (const [kind, title, cat, price, tags, priceUnit, was] of p.items ?? []) { if (titles.has(title)) continue; n++; await ctx.db.insert("ttMarketItems", { shopId, kind, title, description: "Example item. It cannot be bought.", category: cat, priceCents: price * 100, wasCents: was ? was * 100 : undefined, priceUnit, images: [img(tags), img(tags)], stock: kind === "product" ? 10 : undefined, attrs: "{}", area: p.area, lat: p.lat, lng: p.lng, status: "active", views: some(title, 120, 6800), sold: kind === "product" ? some(`${title}s`, 4, 480) : 0, saves: some(`${title}h`, 6, 300) }); }
    if (await ctx.db.query("ttSocialPosts").withIndex("by_shopId_and_hidden", (q) => q.eq("shopId", shopId)).first()) continue;
    for (const [k, [kind, body, tags, many]] of p.posts.entries()) { posts++; await ctx.db.insert("ttSocialPosts", { userId: me._id, shopId, kind: kind || undefined, category: p.category, body, tags: tagsOf(body), media: tags ? Array.from({ length: many ?? 1 }, () => ({ type: "image", url: img(tags, 900, many && many > 1 ? 900 : 700) })) : [], likes: 0, comments: 0, hidden: false, personal: false, isDemo: true, at: ago(2 + ((posts * 7) % 60) + k * 26) }); }
    for (const [title, jobType, pay] of p.jobs ?? []) await ctx.db.insert("ttSocialJobs", { shopId, title, jobType, pay, location: p.area, description: "Example job. You cannot apply.", status: "open" });
  }
  let bids = 0;
  for (const [page, title, category, start, hours, photo, about] of AUCTIONS) {
    const shopId = ids.get(page)!, now = nowIso(), endsAt = new Date(Date.now() + hours * 36e5).toISOString(), old = (await ctx.db.query("ttMarketItems").withIndex("by_shopId", (q) => q.eq("shopId", shopId)).take(200)).find((i) => i.kind === "auction" && i.title === title), was = old && (await ctx.db.query("ttMarketAuctions").withIndex("by_itemId", (q) => q.eq("itemId", old._id)).first());
    if (was) { if (was.endsAt < now) { await ctx.db.patch("ttMarketAuctions", was._id, { status: "live", startsAt: now, endsAt }); bids++; } continue; }
    const itemId = await ctx.db.insert("ttMarketItems", { shopId, kind: "auction", title, description: `Example auction. Nobody can bid. ${about}`, category, priceCents: start * 100, images: [img(photo), img(photo)], attrs: "{}", status: "active", views: 0, sold: 0, saves: 0 }); bids++;
    await ctx.db.insert("ttMarketAuctions", { itemId, shopId, sellerId: me._id, startCents: start * 100, raisePct: 5, holdPct: 25, startsAt: now, endsAt, status: "live", bids: 0 });
  }
  const first = !(await ctx.db.query("ttEventsEvents").withIndex("by_isDemo", (q) => q.eq("isDemo", true).gt("_creationTime", 0)).first()), clips = !(await ctx.db.query("ttSocialPosts").withIndex("by_isDemo", (q) => q.eq("isDemo", true)).take(1000)).some((p) => p.media.some((m) => m.type === "video"));
  if (clips) for (const [k, [page, body, url, photo]] of CLIPS.entries()) { posts++; await ctx.db.insert("ttSocialPosts", { userId: me._id, shopId: ids.get(page), category: "events", body, media: [{ type: "video", url: VIDEOS[url] }, { type: "poster", url: img(photo, 900, 600) }], likes: 0, comments: 0, hidden: false, personal: false, isDemo: true, at: ago(3 + k * 9) }); }
  if (first) for (const [host, title, category, inDays, hour, venue, photo, description] of EVENTS) { const startsAt = new Date(Date.parse(`${yearOn(inDays)}T${String(hour).padStart(2, "0")}:00:00+03:00`)).toISOString(); await ctx.db.insert("ttEventsEvents", { creatorId: me._id, host, title, description: `Example event. ${description}`, category, startsAt, overAt: new Date(Date.parse(startsAt) + 5 * 36e5).toISOString(), venue, coverUrl: img(photo, 1000, 700), cents: 0, status: "active", sponsorsOn: false, slots: [], going: some(title, 20, 640), here: 0, followers: some(`${title}f`, 12, 380), posts: 0, isDemo: true }); }
  const tv = await addExample(ctx, me, img, ids);
  const people = await addPeople(ctx, img, ago), more = await addSocial(ctx, me, img, ago, ids, people);
  return n || posts || first || bids || tv || more ? { message: `Example content is in: ${PAGES.length} pages, ${PEOPLE.length} people, ${GROUPS.length} groups, ${n} items, ${posts} posts, ${bids} auctions${first ? ` and ${EVENTS.length} events` : ""}${tv ? ", and one example TV station" : ""}. Remove it before you open to customers.` } : { already: true, message: "The example content is already loaded" };
}
/** People with a profile, so "People you may know" and the CV pages are not empty. Nobody can sign in as them: the phone is not a phone number. */
async function addPeople(ctx: MutationCtx, img: Img, ago: Ago) {
  const ids = new Map<string, Id<"ttUsers">>();
  for (const [i, p] of PEOPLE.entries()) {
    const phone = `example:${p.user}`, old = await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", phone)).first(); if (old) { ids.set(p.user, old._id); continue; }
    const id = await ctx.db.insert("ttUsers", { phone, isDemo: true, name: p.name, roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: `EXAMPLE${randomCode(10)}`, referralCode: `EX${randomCode(8)}`, networkCode: "0", maxPerTxn: 0, dailyLimit: 0, promptsEnabled: false }); ids.set(p.user, id);
    await ctx.db.insert("ttSocialProfiles", { userId: id, isPublic: true, headline: p.headline, about: `Example person, not real. ${p.about}`, location: p.town, photoUrl: FACE(p.user, p.name), coverUrl: placePhoto(p.town, i) ?? img(p.cover, 1200, 500), skills: p.skills, experience: JSON.stringify(p.jobs.map(([title, org, from, to]) => ({ title, org, from, to, note: "" }))), education: JSON.stringify([{ school: p.school[0], course: p.school[1], from: p.school[2], to: p.school[3] }]), certificates: "[]", openToWork: !!p.work, updatedAt: nowIso() });
    for (const [k, x] of p.posts.entries()) { const likes = 3 + ((i * 7 + k * 5) % 20), love = Math.floor(likes / 3), options = x.poll?.map((text, j) => ({ text, n: (i * 3 + j * 5) % 9 })); await ctx.db.insert("ttSocialPosts", { userId: id, body: x.text, tags: tagsOf(x.text), media: x.video ? [{ type: "video", url: VIDEOS[x.video] }, { type: "poster", url: img(p.cover, 700, 900) }] : x.photos ? Array.from({ length: x.n ?? 1 }, () => ({ type: "image", url: img(x.photos!, 900, (x.n ?? 1) > 1 ? 900 : 700) })) : [], feeling: x.feeling, place: x.place, poll: options ? { options, endsAt: new Date(Date.now() + 7 * 864e5).toISOString() } : undefined, likes, moods: { like: likes - love, love }, comments: 0, hidden: false, personal: true, audience: "public", isDemo: true, at: ago(1 + i * 2.3 + k * 17) }); }
  }
  return ids;
}
/** Groups, stories, adverts and a few comments. */
async function addSocial(ctx: MutationCtx, me: Doc<"ttUsers">, img: Img, ago: Ago, shops: Map<string, Id<"ttMarketShops">>, people: Map<string, Id<"ttUsers">>) {
  let n = 0; const all = [...people.values()], have = new Set((await ctx.db.query("ttSocialGroups").withIndex("by_status", (q) => q.eq("status", "active")).take(1000)).filter((g) => g.isDemo).map((g) => g.name));
  for (const [i, [name, category, area, photo, about, posts]] of GROUPS.entries()) {
    if (have.has(name)) continue; n++; const team = all.slice(0, 4 + (i % 4)), groupId = await ctx.db.insert("ttSocialGroups", { ownerId: team[0], name, about: `Example group. ${about}`, coverUrl: img(photo, 1200, 600), category, area, closed: false, members: some(name, 90, 3600), posts: posts.length, status: "active", isDemo: true });
    for (const [k, userId] of team.entries()) await ctx.db.insert("ttSocialGroupMembers", { groupId, userId, role: k ? "member" : "owner", status: "in" });
    for (const [k, [user, body, pic]] of posts.entries()) await ctx.db.insert("ttSocialPosts", { userId: people.get(user)!, groupId, body, tags: tagsOf(body), media: pic ? [{ type: "image", url: img(pic, 900, 700) }] : [], likes: 2 + k * 3, moods: { like: 2 + k * 3 }, comments: 0, hidden: false, personal: false, isDemo: true, at: ago(4 + i * 5 + k * 9) });
  }
  const live = (await ctx.db.query("ttSocialStories").withIndex("by_endsAt", (q) => q.gt("endsAt", Date.now())).take(500)).some((x) => x.isDemo);
  if (!live) for (const [k, [who, words, pic, colour]] of STORIES.entries()) { n++; const shopId = shops.get(who); await ctx.db.insert("ttSocialStories", { userId: shopId ? me._id : people.get(who)!, shopId, kind: pic ? "photo" : "words", url: pic ? img(pic, 720, 1280) : undefined, words, colour, endsAt: Date.now() + 14 * 864e5 - k, views: some(words, 60, 2400), isDemo: true }); }
  if (!(await ctx.db.query("ttSocialBoosts").withIndex("by_status", (q) => q.eq("status", "on")).take(200)).some((b) => b.isDemo)) for (const [page, kind, what, title, text, button] of ADVERTS) { const shopId = shops.get(page), item = shopId && kind === "item" ? (await ctx.db.query("ttMarketItems").withIndex("by_shopId", (q) => q.eq("shopId", shopId)).take(50)).find((x) => x.title === what) : null; if (!shopId || (kind === "item" && !item)) continue; n++; await ctx.db.insert("ttSocialBoosts", { byId: me._id, kind, shopId, itemId: item?._id, title, text, button, days: 30, status: "on", shown: 0, taps: 0, isDemo: true }); }
  // comments from example people under example posts
  const posts = await ctx.db.query("ttSocialPosts").withIndex("by_isDemo", (q) => q.eq("isDemo", true)).take(1000);
  if (all.length && !posts.some((p) => p.comments > 0)) for (const [i, p] of posts.entries()) { if (i % 3 === 2) continue; const many = 1 + (i % 3); for (let k = 0; k < many; k++) { const userId = all[(i + k * 3) % all.length]; if (userId !== p.userId) await ctx.db.insert("ttSocialComments", { target: `post:${p._id}`, userId, body: COMMENTS[(i * 3 + k) % COMMENTS.length], hidden: false }); } const comments = (await ctx.db.query("ttSocialComments").withIndex("by_target_and_hidden", (q) => q.eq("target", `post:${p._id}`)).take(10)).length; await ctx.db.patch("ttSocialPosts", p._id, { comments, likes: some(p._id, 14, 560), moods: moodsOf(some(p._id, 14, 560)), views: some(p._id, 14, 560) * 13 }); }
  return n;
}
async function dropSocial(ctx: MutationCtx) {
  for (const x of await ctx.db.query("ttSocialStories").withIndex("by_endsAt").take(2000)) if (x.isDemo) { for (const w of await ctx.db.query("ttSocialStoryViews").withIndex("by_storyId_and_userId", (q) => q.eq("storyId", x._id)).take(500)) await ctx.db.delete("ttSocialStoryViews", w._id); await ctx.db.delete("ttSocialStories", x._id); }
  for (const status of ["on", "off"]) for (const b of await ctx.db.query("ttSocialBoosts").withIndex("by_status", (q) => q.eq("status", status)).take(1000)) if (b.isDemo) await ctx.db.delete("ttSocialBoosts", b._id);
  for (const g of await ctx.db.query("ttSocialGroups").withIndex("by_status").take(2000)) if (g.isDemo) { for (const m of await ctx.db.query("ttSocialGroupMembers").withIndex("by_groupId_and_userId", (q) => q.eq("groupId", g._id)).take(1000)) await ctx.db.delete("ttSocialGroupMembers", m._id); for (const p of await ctx.db.query("ttSocialPosts").withIndex("by_groupId_and_hidden", (q) => q.eq("groupId", g._id)).take(1000)) if (!p.isDemo) await ctx.db.delete("ttSocialPosts", p._id); await ctx.db.delete("ttSocialGroups", g._id); }
}
/** One example person with everything that hangs on them. */
async function dropPerson(ctx: MutationCtx, u: Doc<"ttUsers">): Promise<number> {
  let n = 1; const gone = () => { n++; };
  const x = await ctx.db.query("ttSocialProfiles").withIndex("by_userId", (q) => q.eq("userId", u._id)).first(); if (x) { await ctx.db.delete("ttSocialProfiles", x._id); gone(); }
  for (const f of await ctx.db.query("ttSocialFollows").withIndex("by_target_and_userId", (q) => q.eq("target", `u:${u._id}`)).take(1000)) { await ctx.db.delete("ttSocialFollows", f._id); gone(); }
  for (const c of await ctx.db.query("ttSocialCounts").withIndex("by_target", (q) => q.eq("target", `u:${u._id}`)).take(5)) { await ctx.db.delete("ttSocialCounts", c._id); gone(); }
  for (const c of await ctx.db.query("ttSocialConnections").withIndex("by_toId_and_status", (q) => q.eq("toId", u._id)).take(1000)) { await ctx.db.delete("ttSocialConnections", c._id); gone(); }
  for (const c of await ctx.db.query("ttSocialComments").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(1000)) { await ctx.db.delete("ttSocialComments", c._id); gone(); }
  for (const c of await ctx.db.query("ttNotices").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(1000)) { await ctx.db.delete("ttNotices", c._id); gone(); }
  for (const d of await ctx.db.query("ttTravelDrivers").withIndex("by_userId", (q) => q.eq("userId", u._id)).take(5)) { await ctx.db.delete("ttTravelDrivers", d._id); gone(); }
  await ctx.db.delete("ttUsers", u._id); return n;
}
async function dropShop(ctx: MutationCtx, s: Doc<"ttMarketShops">): Promise<number> {
  let n = 1;
  for (const i of await ctx.db.query("ttMarketItems").withIndex("by_shopId", (q) => q.eq("shopId", s._id)).take(200)) { for (const a of await ctx.db.query("ttMarketAuctions").withIndex("by_itemId", (q) => q.eq("itemId", i._id)).take(5)) { await ctx.db.delete("ttMarketAuctions", a._id); n++; } await ctx.db.delete("ttMarketItems", i._id); n++; }
  for (const f of await ctx.db.query("ttMarketFollows").withIndex("by_shopId", (q) => q.eq("shopId", s._id)).take(500)) { await ctx.db.delete("ttMarketFollows", f._id); n++; }
  for (const status of ["open", "closed"]) for (const j of await ctx.db.query("ttSocialJobs").withIndex("by_shopId_and_status", (q) => q.eq("shopId", s._id).eq("status", status)).take(50)) { await ctx.db.delete("ttSocialJobs", j._id); n++; }
  await ctx.db.delete("ttMarketShops", s._id); return n;
}
async function dropPost(ctx: MutationCtx, p: Doc<"ttSocialPosts">): Promise<number> {
  let n = 1; const key = `post:${p._id}`;
  for (const l of await ctx.db.query("ttSocialLikes").withIndex("by_target_and_userId", (q) => q.eq("target", key)).take(100)) { await ctx.db.delete("ttSocialLikes", l._id); n++; }
  for (const c of await ctx.db.query("ttSocialComments").withIndex("by_target_and_hidden", (q) => q.eq("target", key)).take(100)) { await ctx.db.delete("ttSocialComments", c._id); n++; }
  for (const c of await ctx.db.query("ttSocialCounts").withIndex("by_target", (q) => q.eq("target", key)).take(5)) { await ctx.db.delete("ttSocialCounts", c._id); n++; }
  await ctx.db.delete("ttSocialPosts", p._id); return n;
}

// =====================================================================================================
// DEMO MODE: at least 10 of everything, so Jamii looks like a place with 10,000 members.
// The owner turns it on and off (Owner > Demo data). Off takes every row below out of the database again.
// It loads in small steps, because one database transaction may only write so much.
// The 10,000 is a number on the screen with the words "sample numbers". It is never counted in the owner's real numbers.
// =====================================================================================================
export const DEMO_MEMBERS = 10_000;
export const STEPS = [
  { key: "start", label: "Pages, groups and stories" }, { key: "people", label: "People and posts" }, { key: "shops", label: "Shops and jobs" }, { key: "items", label: "Products, auctions and adverts" }, { key: "events", label: "Events" },
  { key: "live", label: "Videos, podcasts and live" }, { key: "travel", label: "Buses, trains and flights" }, { key: "business", label: "Businesses on the map" }, { key: "work", label: "School, farmers and drivers" }, { key: "cover", label: "Insurance, pension and lenders" },
  ...BOOK_STEPS,
] as const;
export type StepKey = (typeof STEPS)[number]["key"];
type Counts = Record<string, number>;
/** Pictures are drawn by Jamii itself (more/routes.ts), so they never break and show nobody's real photo. */
const base = () => `${(env.CONVEX_SITE_URL ?? "").replace(/\/$/, "")}/api/demo`;
const tone = (seed: string) => { let h = 7; for (const c of seed) h = (h * 31 + c.codePointAt(0)!) >>> 0; return h; };
const sketch = (symbol: string, seed = symbol) => `${base()}/pic/${encodeURIComponent(symbol)}~${tone(seed) % 8}`;
/** A picture for a symbol: a real photo for things like food, buses or phones, a drawing for letters and the rest. */
export const pic = (symbol: string, seed = symbol) => /^[A-Z]{1,3}$/.test(symbol) ? sketch(symbol, seed) : (real(PHOTO_EMOJI[symbol] ?? ANY, tone(seed)) as string);
const TONES = [["#F26A12", "#FFC08A"], ["#0E8F8C", "#8FE0D2"], ["#6D28D9", "#C9B8FF"], ["#1D4ED8", "#9CC5FF"], ["#BE185D", "#FBB1D3"], ["#15803D", "#9BEBB5"], ["#B45309", "#FCD980"], ["#334155", "#A9B8CC"]];
/** "🍗~3" is a picture, "AK~3" is the round face of a person. Anything else is refused. */
export function drawn(name: string): string | null {
  const m = /^([^~<>&"']{1,24})~([0-7])$/u.exec(name); if (!m) return null;
  const [a, b] = TONES[Number(m[2])], n = tone(m[1] + m[2]), letters = /^[A-Z]{1,2}$/.test(m[1]);
  if (letters) return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="${a}"/><circle cx="72" cy="18" r="34" fill="${b}" opacity=".45"/><text x="48" y="61" font-family="Poppins,Arial,sans-serif" font-size="36" font-weight="700" fill="#fff" text-anchor="middle">${m[1]}</text></svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="600" fill="url(#g)"/><circle cx="${90 + (n % 420)}" cy="${n % 3 ? 600 : 0}" r="250" fill="#fff" opacity=".16"/><circle cx="300" cy="300" r="172" fill="#fff" opacity=".3"/><text x="300" y="376" font-size="216" text-anchor="middle">${m[1]}</text></svg>`;
}

// ---------------- the switch ----------------
export const demoState = (ctx: QueryCtx) => ctx.db.query("ttDemo").first();
const hostOf = (ctx: QueryCtx) => ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.eq("phone", "example:host")).first();
const person = (phone: string, name: string) => ({ phone, isDemo: true, name, roles: ["client"], status: "active", pinFails: 0, lang: "en", qrCode: `EXAMPLE${randomCode(10)}`, referralCode: `EX${randomCode(8)}`, networkCode: "0", maxPerTxn: 0, dailyLimit: 0, promptsEnabled: false });
/** Everything in the demo belongs to this example account, so nothing of it stands between the owner's or an admin's own things. */
async function host(ctx: MutationCtx): Promise<Doc<"ttUsers">> { return (await hostOf(ctx)) ?? (await ctx.db.get("ttUsers", await ctx.db.insert("ttUsers", person("example:host", "Jamii Example"))))!; }
export async function switchDemo(ctx: MutationCtx, byId: Id<"ttUsers">, on: boolean) {
  const s = await demoState(ctx); if (!s || STEPS.some((x) => !s.steps.includes(x.key))) return false;
  await ctx.db.patch("ttDemo", s._id, { on, at: nowIso(), byId }); return true;
}
/** One step. A step that is already in is not loaded twice. */
export async function loadStep(ctx: MutationCtx, byId: Id<"ttUsers">, key: StepKey): Promise<Counts> {
  const s = (await demoState(ctx)) ?? (await ctx.db.get("ttDemo", await ctx.db.insert("ttDemo", { on: false, steps: [], counts: "{}", at: nowIso(), byId })))!; if (s.steps.includes(key)) return {};
  const me = await host(ctx), got = await LOAD[key](ctx, me), all = JSON.parse(s.counts) as Counts;
  for (const [k, n] of Object.entries(got)) all[k] = (all[k] ?? 0) + n;
  await ctx.db.patch("ttDemo", s._id, { steps: [...s.steps, key], counts: JSON.stringify(all), at: nowIso() }); return got;
}

// ---------------- the lists: change any word you like ----------------
const SURNAMES = "Kamau Mwangi Otieno Odhiambo Ochieng Wafula Barasa Kiprono Kipchumba Mutua Musyoka Njoroge Kariuki Maina Ondieki Nyabuto Simiyu Omondi Onyango Kimani Githinji Wekesa Rotich Kosgei Langat Owino Chege Ndegwa Kilonzo Mohamed".split(" ");
const FIRST = "Wanjiru Brian Faith Peter Grace David Mercy James Ann John Achieng Kevin Lilian Samuel Esther Collins Joyce Dennis Naomi Victor Amina Hassan Fatuma Omar Zainab Yusuf Halima Ali Chebet Kipkemboi Jepkoech Kiplagat Cherono Kibet Atieno Odhiambo Akinyi Ochieng Adhiambo Okoth Njeri Kariuki Wambui Mwangi Nyambura Kamau Wangari Maina Muthoni Njoroge Mwende Mutua Ndunge Musyoka Kavata Kyalo Nekesa Wafula Nasimiyu Barasa Nafula Simiyu Kerubo Nyabuto Moraa Ondieki Pauline Stephen Caroline Eric Diana George Winnie Patrick Sharon Martin Ruth Isaac Cynthia Felix".split(" ");
const PLACES: Array<[area: string, lat: number, lng: number]> = [["CBD, Nairobi", -1.2864, 36.8172], ["Westlands, Nairobi", -1.2676, 36.8108], ["Kilimani, Nairobi", -1.2921, 36.7856], ["Kasarani, Nairobi", -1.2219, 36.8986], ["Rongai", -1.3963, 36.7447], ["Thika", -1.0333, 37.0693], ["Kitengela", -1.4762, 36.9617], ["Ruaka", -1.2056, 36.7818], ["Karen, Nairobi", -1.3197, 36.7073], ["Embakasi, Nairobi", -1.3226, 36.8984], ["Mombasa", -4.0435, 39.6682], ["Nyali, Mombasa", -4.022, 39.708], ["Kisumu", -0.0917, 34.768], ["Nakuru", -0.3031, 36.08], ["Eldoret", 0.5143, 35.2698], ["Nyeri", -0.4201, 36.9476], ["Machakos", -1.5177, 37.2634], ["Meru", 0.047, 37.6496], ["Malindi", -3.2192, 40.1169], ["Kakamega", 0.2827, 34.7519]];
/** headline|skills */
const WORK = ["Software developer|JavaScript,React,SQL", "Accountant, SME books and tax|Accounting,Payroll,Excel", "Graphic designer|Branding,Posters,Canva", "Licensed electrician|Wiring,Solar,Safety", "Registered nurse, home care|Patient care,First aid,Elderly care", "Sales lead, wholesale goods|Sales,Negotiation,Excel", "Chef, events catering|Catering,Pastry,Menu planning", "Plumber and tiler|Plumbing,Water tanks,Tiling", "Advocate, land and contracts|Conveyancing,Contracts,Company law", "Driver and logistics coordinator|Driving,Logistics,Fleet", "Primary school teacher|CBC,Lesson planning,Mathematics", "Hair stylist and braider|Braiding,Weaving,Hair care", "Barber|Fades,Shaving,Customer care", "Photographer and video editor|Photography,Editing,Drone", "Dairy farmer|Dairy,Feeds,Silage", "Boda boda rider|Riding,Deliveries,Road safety", "Tailor, African wear|Tailoring,Kitenge,Alterations", "Phone repair technician|Screens,Soldering,Software", "Real estate agent|Lettings,Viewings,Valuation", "Civil engineer|Site work,AutoCAD,Costing", "Pharmaceutical technologist|Dispensing,Stock,Customer care", "Motor mechanic|Engines,Diagnostics,Servicing", "Event planner|Weddings,Budgets,Vendors", "Digital marketer|Social media,Adverts,Copywriting", "Carpenter and furniture maker|Joinery,Design,Finishing", "Clinical officer|Diagnosis,Counselling,Records", "Bookshop owner|Retail,Stock,Schools supply", "DJ and sound engineer|Mixing,Live sound,Lighting", "Agronomist|Soil testing,Irrigation,Crop advice", "Fitness coach|Strength,Running,Group classes", "Cyber and e-services operator|Printing,iTax help,Typing", "Interior decorator|Curtains,Colour,Space planning", "Swahili and English translator|Translation,Transcription,Proofreading", "Security supervisor|Guarding,Reports,First aid", "Hotel front office manager|Reservations,Guest care,Billing", "Welder and fabricator|Gates,Grills,MIG", "Beautician and make-up artist|Make-up,Nails,Skin care", "Data analyst|Excel,SQL,Dashboards", "Tour guide|Wildlife,Hiking,Languages", "Baker|Cakes,Bread,Decorating"];
/** Things to buy: picture|name|price in KES|unit|kind. At least 12 in every market category. */
const GOODS: Record<string, string[]> = {
  phones: ["📱|Smartphone 128GB, dual SIM|18499", "📱|Smartphone 256GB, 5G|34999", "📱|Refurbished phone 64GB|12500", "☎️|Feature phone with torch|1650", "🔋|Power bank 20,000mAh|2499", "🔌|Fast charger 33W|1200", "🎧|Wireless earbuds|2800", "🛡️|Tempered glass protector|300", "📲|Phone cover, shockproof|550", "⌚|Smart watch, heart-rate|3900", "🔧|Screen replacement, same day|2500|from|service", "💾|Data recovery|1800|from|service"],
  electronics: ["📺|43-inch smart TV|28500", "📺|32-inch digital TV|14500", "🔊|Home theatre 3.1|11900", "📻|Portable FM radio|1900", "💻|Laptop 14-inch, 8GB RAM|38900", "🖨️|Ink tank printer|21500", "🧊|Double-door fridge 138L|32900", "🌀|Standing fan|3400", "🍳|2-burner gas cooker|3200", "🫖|Electric kettle 1.8L|1450", "💡|Solar lights kit, 4 rooms|8900", "📷|CCTV kit, 4 cameras|17500"],
  fashion: ["👗|Ankara maxi dress|3500", "👔|Kitenge shirt, men|2200", "👡|Beaded sandals|1500", "👜|Kiondo handbag|2800", "👟|Canvas sneakers|1900", "👖|Denim jeans|1600", "🧥|Fleece hoodie|1750", "👠|Block heels|2400", "🎒|School backpack|1400", "🧢|Embroidered cap|700", "📿|Maasai bead necklace|950", "🧣|Leso pair|900"],
  beauty: ["💇🏾‍♀️|Knotless braids|3500|from|service", "💅🏾|Gel manicure|1200||service", "💄|Bridal make-up|7500|from|service", "💈|Haircut and beard trim|400||service", "🧴|Shea butter body cream|850", "🧼|African black soap|450", "🌿|Aloe hair oil|600", "🧖🏾‍♀️|Facial treatment|2000||service", "💋|Matte lipstick set|1100", "🪮|Afro comb set|350", "🌸|Body mist 250ml|980", "💆🏾‍♀️|Full body massage|3000|per hour|service"],
  home: ["🛋️|3-seater sofa, grey|42000", "🛏️|5x6 bed, mahogany|28000", "🛏️|Medium-density mattress 5x6|14500", "🪑|Dining set, 4 chairs|31000", "🧺|Sisal laundry basket|1300", "🍲|Cookware set, 8 pieces|7800", "🪟|Curtains, per pair|3500", "💡|Pendant lamp|2600", "🪞|Full-length mirror|4200", "🧹|Cleaning set|950", "🍽️|Dinner set, 24 pieces|3900", "🪴|Indoor plant with pot|1200"],
  food: ["🍗|Kienyeji chicken, whole|1800", "🍚|Pilau family pack|900", "🥟|Samosas, box of 12|600", "🎂|Birthday cake 1kg|2200", "🍞|Fresh bread loaf|75", "☕|Roasted coffee beans 250g|650", "🍯|Pure honey 500g|700", "🥜|Peanut butter 800g|580", "🍤|Coast prawns 1kg|1900", "🫓|Chapati, pack of 10|250", "🧃|Fresh juice 1L|300", "🍽️|Event catering|650|per person|service"],
  farm: ["🥑|Hass avocados|250|per kg", "🥬|Sukuma wiki, bunch|40", "🥚|Free-range eggs|480|per tray", "🥭|Mango box 5kg|900", "🍅|Tomatoes crate|3800", "🥔|Potatoes 50kg|3200", "🌽|Hybrid maize seed 2kg|780", "🧪|Planting fertiliser 50kg|4800", "💧|Drip kit, 1/8 acre|9500", "🐐|Dairy goat|18000", "🥛|Fresh milk|65|per litre", "🚜|Tractor ploughing|3500|per acre|service"],
  vehicles: ["🚗|Saloon car 1500cc, 2015|895000", "🚙|Family SUV, 2016|2350000", "🛻|Double-cab pick-up, 2014|1980000", "🏍️|Motorbike 150cc|165000", "🛺|Tuk tuk, petrol|385000", "🚲|Mountain bicycle|16500", "🛞|Tyre 195/65 R15|7800", "🔋|Car battery N70|11500", "🛑|Front brake pads|3200", "🛢️|Engine oil 4L|3600", "🔧|Full car service|6500|from|service", "🚿|Car wash and vacuum|600||service"],
  houses: ["🏠|2-bedroom apartment|45000|per month|rental", "🏠|1-bedroom apartment|22000|per month|rental", "🏢|Studio, furnished|30000|per month|rental", "🏘️|Bedsitter near stage|9500|per month|rental", "🏡|3-bedroom maisonette|65000|per month|rental", "🏡|4-bedroom bungalow|85000|per month|rental", "🏬|Shop space 20 m²|18000|per month|rental", "🏢|Office for 6 people|40000|per month|rental", "🏖️|Holiday home, sleeps 6|9500|per night|rental", "🛌|Guest room with breakfast|3500|per night|rental", "🏭|Go-down 300 m²|120000|per month|rental", "🅿️|Secure parking bay|5000|per month|rental"],
  land: ["🌍|1/8 acre plot, ready title|850000", "🌍|1/4 acre, residential|1650000", "🌾|1 acre farmland|1200000", "🌾|5 acres, river access|5500000", "🏗️|50x100 corner plot|1100000", "🌳|1/2 acre, gated estate|3800000", "🛣️|Commercial plot by the road|4700000", "🏞️|Holiday plot near the lake|980000", "🌽|Farm to lease|15000|per acre a season|rental", "🏖️|Beach second-row plot|6200000", "📏|Land survey and beacons|15000|from|service", "🏡|2 acres with borehole|4200000"],
  services: ["🚰|Plumbing call-out|1500|call-out|service", "💡|House wiring|4500|per room|service", "🎨|House painting|250|per m²|service", "☀️|Solar panel install|18000|from|service", "🧽|Deep house cleaning|3500|from|service", "🛋️|Sofa and carpet cleaning|2500|from|service", "🚚|House moving truck|8000|from|service", "🐜|Fumigation|4000|from|service", "🌿|Garden and lawn care|1500|per visit|service", "🔐|Lock change and keys|1200|from|service", "📡|Wi-Fi and network setup|3000|from|service", "👶🏾|Nanny placement|5000|once|service"],
  professionals: ["⚖️|Land search and title check|3500||service", "🏛️|Company registration help|12000||service", "📝|Tenancy agreement|5000||service", "📊|Monthly bookkeeping|8000|per month|service", "🧾|Tax return filing|1000||service", "📸|Wedding photography, full day|45000||service", "🎥|Business promo video|25000|from|service", "🖌️|Logo and brand kit|9500||service", "💻|Business website|35000|from|service", "📐|House plan, 3 bedrooms|30000||service", "🧮|Business plan writing|10000||service", "🗣️|Sworn translation|1500|per page|service"],
  health: ["🩺|Digital blood pressure monitor|4200", "🌡️|Infrared thermometer|1800", "🩹|Home first-aid kit|2400", "💊|Vitamin C, 60 tablets|1300", "🦽|Wheelchair, foldable|14500", "🩼|Crutches, pair|2800", "😷|Face masks, box of 50|450", "👓|Reading glasses|900", "🦷|Dental check and cleaning|2500||service", "🏠|Home nurse visit|2000|per visit|service", "🧠|Counselling session|2500|per hour|service", "🍼|Baby nebuliser|5600"],
  education: ["📚|KCSE revision kit|1800", "📕|Grade 7 textbooks set|4600", "📖|Advanced English dictionary|1500", "🧮|Scientific calculator|2200", "📓|Exercise books, pack of 12|650", "🖍️|Art set for children|850", "🔬|Junior science kit|3400", "🎒|School uniform set|3200", "👩🏾‍🏫|Home tuition, maths|1000|per hour|service", "💻|Coding class for teens|6000|per month|service", "🎹|Piano lessons|1500|per lesson|service", "🚗|Driving school, full course|16500||service"],
  art: ["🖼️|Canvas painting, savannah|6500", "🗿|Soapstone carving|1800", "🪵|Carved wooden giraffe|2500", "🥁|Goat-skin drum|3800", "🧵|Batik wall hanging|2900", "🏺|Clay pot, hand-made|1400", "📿|Beaded table mat set|1200", "🎭|Carved mask|2100", "🧺|Woven fruit bowl|800", "🪑|Lamu-style stool|5500", "🖌️|Portrait from your photo|4000|from|service", "🎨|Mural painting|1200|per m²|service"],
  other: ["🎁|Gift hamper|3500", "💐|Fresh roses bouquet|1500", "🎈|Party decoration set|2200", "🐕|Dog food 10kg|3100", "🐠|Aquarium, 60 litres|6800", "🎮|Game console controller|3600", "⛺|3-person tent|7500", "🎸|Acoustic guitar|9800", "⚽|Football, size 5|1400", "🧸|Teddy bear, large|1900", "🪧|Shop signboard|6500|from|service", "🖨️|Branded T-shirts, 10 pieces|7500||service"],
};
/** Ten shops in every shop category: what they sell, picture, words, names. */
const SHOPS: Record<string, [sells: string[], symbol: string, about: string, names: string]> = {
  shop: [["home", "food", "other"], "🏪", "Everyday goods at fair prices. Open 7am to 9pm.", "Jirani General Stores, Mtaa Mart, Duka Letu, Tumaini Stores, Neema Mini Mart, Baraka Traders, Umoja Corner Shop, Kila Siku Stores, Pamoja Mart, Asubuhi Stores"],
  food: [["food"], "🍲", "Cooked fresh every day. Delivery and pick-up.", "Kuku Kitchen, Mama Pilau, Swahili Pot, Chapo Corner, Nyama na Ugali, Lakeside Fish Place, Tamu Bakery, Chai Point Mtaani, Mbuzi Grill, Juice Safi"],
  fashion: [["fashion"], "👗", "New stock every week. Free exchange within 7 days.", "Mama Njeri Fashion, Kitenge Corner, Mitindo House, Shuka and Style, Vazi Boutique, Savannah Threads, Denim Den, Little Stars Kidswear, Mrembo Closet, Kiatu Hub"],
  electronics: [["phones", "electronics"], "📱", "Tested before sale. 6-month shop warranty.", "Jamii Phones Hub, Simu Centre, Volt Electronics, Digital Duka, Gadget Yard, Umeme Electricals, Screen Doctor, Sauti Sound Shop, Nuru Solar and Lights, Byte Computers"],
  beauty: [["beauty"], "💅🏾", "Salon, nails and skin care. Book or walk in.", "Glow Beauty Bar, Urembo Salon, Crown Braids, Fresh Cut Barbers, Nails by Amani, Shea and Silk, Malaika Spa, Pendo Beauty, Nywele Studio, Ngozi Skin Care"],
  home: [["home"], "🛋️", "Furniture and home goods, delivered and fitted.", "Nyumba Decor, Fundi Furniture, Sofa Yard, Kitanda Beds, Jikoni Kitchenware, Pazia Curtains, Sisal and Wood, Homely Interiors, Bustani Plants, Taa Lighting"],
  services: [["services"], "🧰", "Trained fundis. Call-out within 2 hours in most areas.", "Fundi Pro Services, Haraka Plumbers, Bright Spark Electric, Safi Cleaners, Movers Mtaani, Rangi Painters, Jua Solar Team, Shield Locks, Green Thumb Gardens, Bug Free Fumigation"],
  professional: [["professionals"], "💼", "Clear prices and written agreements.", "Haki Legal Desk, Hesabu Accountants, Studio Faith Photography, Pixel and Print, Ramani Architects, Biashara Advisers, Lugha Translators, Webcraft Studio, Kodi Tax Help, Picha Films"],
  real_estate: [["houses", "land"], "🏘️", "Houses, plots and shops. No viewing fee.", "Jirani Homes, Plot Yangu, Keja Finder, Savannah Estates, Coast View Homes, Lakeside Realty, Highland Properties, Makao Lettings, Ardhi Trust Agents, City Rooms"],
  auto: [["vehicles"], "🚗", "Cars, bikes, spares and servicing.", "AutoMax Spares, Gari Safi, Boda World, Tyre Bay, Garage Mtaani, Highway Motors, Spanner Boys, Rift Auto Yard, Pikipiki Centre, Coast Car Bazaar"],
  farm: [["farm"], "🥑", "Straight from the farm. Morning deliveries.", "Fresh Shamba Produce, Shamba Supplies, Green Valley Farm, Kilimo Agrovet, Mboga Fresh, Maziwa Dairy, Highland Potatoes, Kuku Farm Direct, Mavuno Seeds, Matunda Orchard"],
  health: [["health"], "🩺", "Home health products and care services.", "Afya Wellness, Tiba Home Care, Uzima Health Shop, Macho Opticals, Meno Dental Care, Healthy Steps, Care Plus Supplies, Moyo Clinic Shop, Pona Pharmacy Goods, Mama na Mtoto Care"],
  education: [["education"], "📚", "Books, uniforms and lessons. School prices available.", "Soma Bookshop, Elimu Supplies, Kalamu Stationers, Bright Minds Tuition, Uniform House, Code Cubs, Msomi Books, Shule Corner, Music Room Lessons, Safe Wheels Driving"],
  events: [["other", "art", "food"], "🎉", "Tents, sound, décor and cakes for every occasion.", "Sherehe Events, Tent City Hire, Sound Bila Noise, Harusi Planners, Keki za Amani, Party Pack Hire, Maua Florists, Stage Light Crew, Chakula Caterers, Kumbukumbu Gifts"],
  auctioneer: [["art", "other"], "🔨", "Every lot inspected before it is listed.", "Mzalendo Auctioneers, Nyundo Auctions, Bei Bora Auctions, Lakeside Lots, Highland Auction House, Pwani Auction Mart, Haki Auctions, Gavel and Co, Rift Lots, Mji Auctioneers"],
  other: [["art", "other", "health"], "🛍️", "Gifts, crafts and things you did not know you needed.", "Ufundi Crafts, Zawadi Gifts, Sanaa Gallery, Ngoma Music Shop, Pet Corner, Toto Toys, Camp and Trail, Msanii Studio, Shanga Beads, Mwangaza Curios"],
};
/** picture|lot|category|first price */
const LOTS = ["🚗|Saloon car 2014|vehicles|850000", "💻|Business laptop 14-inch|electronics|45000", "🪑|Office furniture, 10 desks|home|40000", "📷|Camera kit with 2 lenses|electronics|60000", "🚪|Hand-carved coast door|art|120000", "🏍️|Motorbike 150cc|vehicles|90000", "🧊|Chest freezer 300L|electronics|28000", "🚜|Farm tractor, 60 hp|farm|1150000", "🛺|Tuk tuk 2021|vehicles|240000", "🖼️|Set of 5 paintings|art|35000", "🍳|Restaurant kitchen set|home|95000", "🖨️|Office copier|electronics|52000", "🛻|Pick-up 2013|vehicles|980000", "⌚|Vintage watch|other|18000", "🛋️|Leather lounge suite|home|70000", "🎸|Studio instruments lot|other|88000", "🥁|Antique drum|art|22000", "🚤|Fishing boat with engine|vehicles|310000", "📺|10 hotel TVs|electronics|110000", "🧱|Building materials lot|other|64000"];
/** picture|title|words|page */
const MARKET_ADS = ["🎉|Jamii Market is open|Shops near you, all in one place|/market", "🔨|Live auctions|New lots every day|/market/auctions", "🏠|Find your next home|Houses with no viewing fee|/market/browse?category=houses", "🧰|Need a fundi today?|Plumbers and electricians close by|/market/browse?category=services", "🥑|Fresh from the farm|Order today, delivered tomorrow|/market/browse?category=farm", "🎟️|What is on this week|Music, sport, food and more|/events", "🚌|Book your seat|Buses, shuttles, trains and flights|/travel", "📺|Watch and listen|TV, radio and podcasts|/live", "💼|Jobs open now|Apply with your Jamii Profile|/jobs", "👗|New in fashion|Kitenge, beads and sneakers|/market/browse?category=fashion"];
const ROLES = ["Shop attendant|KES 18,000 a month", "Delivery rider|KES 900 a day", "Cashier|KES 22,000 a month", "Store keeper|KES 25,000 a month", "Sales person|Base pay + commission", "Accounts assistant|KES 35,000 a month", "Social media assistant|KES 28,000 a month", "Trainee|KES 12,000 stipend", "Branch supervisor|KES 48,000 a month", "Cleaner|KES 15,000 a month"];
/** Ten events in every category. */
const SHOWS: Record<string, [symbol: string, titles: string]> = {
  music: ["🎵", "Afrobeats Night, Lakeside Jazz Evening, Benga Reunion, Taarab by the Sea, Open Mic Friday, Choir Festival, Acoustic Sundown, Gengetone Showcase, Battle of the Bands, Vinyl Sunday"],
  sports: ["⚽", "Forest Fun Run 10K, Estate Football Finals, Sunrise Cycling Tour, Beach Volleyball Cup, Rugby Sevens Social, Night Run 5K, Basketball 3x3, Swimming Gala, Chess Open, Hill Climb Challenge"],
  church: ["⛪", "Sunday Praise Concert, Youth Camp Meeting, Couples Dinner, Prayer Breakfast, Sunday School Sports Day, Harvest Thanksgiving, Gospel Music Night, Men’s Conference, Women of Faith Forum, Carols by Candlelight"],
  business: ["💼", "Jamii Market Pop-up, SME Finance Clinic, Women in Trade Forum, Export Basics Workshop, Founders Breakfast, Franchise Day, Digital Payments Talk, Sacco Open Day, Craft Sellers Fair, Property Expo"],
  education: ["🎓", "Career Day, Science Fair, Book Swap, Coding Bootcamp Open Day, Scholarship Talk, Debate Championship, Parents and CBC Forum, University Choices Day, Spelling Contest, Teachers Meet-up"],
  community: ["🤝", "Estate Clean-up, Blood Donation Drive, Tree Planting Saturday, Free Medical Camp, Senior Citizens Lunch, Neighbourhood Watch Meeting, Clothes Donation Day, Youth Skills Day, River Clean-up, Road Safety Walk"],
  party: ["🎈", "Rooftop Sundowner, White Party, New Year Countdown, 90s Night, Pool Day, Karaoke Battle, Silent Disco, Ladies Night, Game Night, Coast Beach Party"],
  food: ["🍢", "Nyama Choma Fest, Swahili Food Night, Coffee Tasting, Street Food Market, Baking Class, Fish Festival, Farm to Table Lunch, Chapati Challenge, Honey Tasting, Pilau Cook-off"],
  tech: ["💻", "Developers Meet-up, AI for Small Business, Women in Code, Hack for Health, Robotics for Kids, Design Systems Talk, Data Night, Cyber Safety Workshop, Startup Demo Day, Maker Saturday"],
  other: ["🎨", "Art Walk, Photography Walk, Pottery Class, Poetry Evening, Fashion Runway, Pet Day Out, Vintage Car Show, Film Night, Museum Family Day, Kite Festival"],
};
const VENUES = ["Uhuru Social Hall", "Lakeside Gardens", "Savannah Grounds", "Mtaa Arena", "Hillview Centre", "Coast Pavilion", "Jamhuri Garden", "Riverside Hall", "The Old Workshop", "Sunset Terrace"];
/** picture|words. {a} becomes a place. */
const SAY = ["🍛|Pilau for 150 people done by 11am. The kitchen team were champions. Weekend bookings are open in {a}.", "☀️|Finished a solar install in {a} today. Lights stay on during blackouts now.", "📸|Saturday wedding in {a}. Golden hour did most of the work.", "💻|Shipped a new app feature this week. Always test on a cheap phone too.", "|Roads are clear out of {a} this morning. Drive safe 🙏", "🚰|Leaking tap or dirty tank? I am around {a} all week.", "|Small business owners: keep one line only for the business. Your books will thank you.", "|Buying land? Do an official search before you pay a single shilling.", "|Home-care tip: small sips of water through the day make a big difference for elderly parents.", "📦|Deliveries to {a} now go out twice a week.", "|Learn SQL before chasing frameworks. It has helped in every job I have had.", "🔌|Never wire a socket without an earth. Ten minutes now saves a fire later.", "🎂|Cake orders for the weekend are open. Vanilla, red velvet and black forest.", "|File your returns early, even a nil return, and keep the receipt.", "🛠️|Before and after: bathroom retile in {a}. Two days, one happy family.", "🎬|Behind the scenes from a product shoot in {a}.", "|Sales is not about talking. It is listening and following up.", "🥑|First avocado harvest of the season from our small farm near {a}.", "💇🏾‍♀️|Three full heads of braids today. My hands need a holiday 😅", "🏃🏾‍♀️|Morning run done. 8 km around {a} before the sun came out.", "📚|Our book club meets this Saturday in {a}. New readers are welcome.", "|Asante to everyone who shared my post. I found two new clients this week.", "🪑|Finished this dining set today. Solid wood, no shortcuts.", "🐄|Our dairy group crossed 500 litres a day this month.", "👗|New kitenge pieces are ready. Which colour would you pick?", "|Looking for a reliable fundi in {a}. Who do you recommend?", "🎓|Graduated at last! Thank you to my family for every prayer and every bus fare.", "🌧️|Rains have started in {a}. Clean your gutters and check your roof.", "🎶|Band practice in {a} tonight. Come through if you play bass.", "|What is one thing you wish you knew before starting your business?", "🚲|Cycled from {a} and back today. My legs are asking questions.", "🍅|Tomato prices are up again. Farmers, what are you seeing on your side?", "☕|Good coffee, slow morning, long to-do list.", "|Customer service tip: reply even when the answer is no.", "🧵|Uniform orders for January are open. Schools in {a}, get in touch early.", "🌳|We planted 200 trees in {a} today. Same time next month?", "🩺|Check your blood pressure at least twice a year. It takes five minutes.", "📷|Sunset over {a}. No filter.", "|Grateful for a busy month and an honest team.", "🎨|New mural finished in {a}. Four days on a ladder and worth it."];
const ANSWERS = ["Congratulations! 👏", "Nimependa sana 😍", "How much for the full package?", "Asante for the tip!", "Great work 🔥", "Do you serve Thika too?", "Sawa sawa, I will message you.", "This is so true.", "Can you share more details?", "Safi sana!", "Following for more 🙌", "Please do more of these.", "Just what I needed today.", "Keep going!", "Where exactly is this?", "Saved this one.", "My sister needs to see this.", "Hii ni noma!"];
/** picture, podcast, videos */
const WATCH: Record<string, [symbol: string, podcast: string, videos: string]> = {
  news: ["📰", "The Morning Brief", "Five stories today, Market prices this week, How the county budget works, Weather for farmers, Road works update"],
  music: ["🎵", "Behind the Beat", "Live acoustic set, Benga guitar lesson, Choir rehearsal, Dance challenge, Drum solo"],
  sports: ["⚽", "Full Time Talk", "Derby build-up, Top ten goals, Marathon training week 1, Rugby basics, Estate league highlights"],
  faith: ["🙏", "Quiet Time", "Sunday worship, Morning prayer, Choir special, Family devotion, Youth talk"],
  comedy: ["😂", "Two Idiots One Mic", "Matatu stories, When mum calls, Village vs city, Office mornings, The landlord"],
  business: ["💼", "Pesa Mtaani", "Start with 5000 shillings, Pricing your product, Keeping simple books, How I got my first 100 customers, Packaging ideas"],
  kids: ["🧸", "Story Time", "Counting to twenty, The clever hare, Drawing animals, Swahili colours, Paper boats"],
  education: ["🎓", "Learn in Ten", "Fractions made easy, Essay writing tips, Chemistry at home, Using a spreadsheet, Spotting fake messages"],
  lifestyle: ["🍳", "Afya Yako", "Pilau in 20 minutes, Small kitchen ideas, Kitenge styling, Balcony garden, Matatu art tour"],
  events: ["🎪", "Backstage Pass", "Jazz night highlights, Food festival walk, Fashion runway, Tree planting day, Career day talks"],
};
/** category|title|people watching */
const ON_AIR = ["sports|Matchday live: derby build-up|1840", "lifestyle|Cooking live: chapati for 20|612", "faith|Evening worship live|960", "events|Backstage before the show|405", "business|Ask me anything: starting a duka|288", "music|Acoustic requests hour|1330", "education|Maths revision live|740", "comedy|Open mic live|1120", "news|Market prices live|390", "kids|Story time live|210", "lifestyle|Balcony garden Q&A|165", "sports|Running coach live|330"];
/** Ten companies for every way to travel: layouts, hours, names, words, routes (from, to, KES, hours). */
const COACHES: Record<string, { layouts: string[]; times: number[]; names: string; about: string; routes: Array<[from: string, to: string, kes: number, hours: number]> }> = {
  bus: { layouts: ["bus49", "vip36", "coaster33"], times: [7, 13, 21], names: "Pwani Express,Rift Valley Coach,Highland Liner,Savannah Bus,Lakeside Coaches,Simba Trail,Twiga Coaches,Nyota Express,Kaskazi Bus,Upepo Lines", about: "Daily coaches with Wi-Fi and USB charging.", routes: [["Nairobi", "Mombasa", 1600, 8], ["Mombasa", "Nairobi", 1600, 8], ["Nairobi", "Kisumu", 1400, 7], ["Nairobi", "Eldoret", 1300, 6], ["Nairobi", "Nakuru", 600, 2.5], ["Nairobi", "Kitale", 1500, 7.5], ["Kisumu", "Nairobi", 1400, 7], ["Mombasa", "Malindi", 600, 2.5], ["Nairobi", "Meru", 900, 4.5], ["Eldoret", "Nairobi", 1300, 6]] },
  shuttle: { layouts: ["shuttle11", "noah7"], times: [6, 10, 15], names: "Swift Shuttle,Comfy Vans,Ziwa Shuttles,Executive Eleven,Mbio Shuttle,Highway Seven,Kijani Shuttles,Door to Door Vans,Asubuhi Shuttle,Milima Vans", about: "Small executive vans that leave on time.", routes: [["Nairobi", "Nakuru", 700, 2], ["Nairobi", "Kisumu", 1500, 6], ["Nairobi", "Nyeri", 600, 2.5], ["Nakuru", "Nairobi", 700, 2], ["Nairobi", "Nanyuki", 750, 3.5], ["Eldoret", "Kisumu", 600, 2.5], ["Nairobi", "Machakos", 350, 1.3], ["Mombasa", "Diani", 400, 1.5], ["Nairobi", "Narok", 650, 2.5], ["Nyeri", "Nairobi", 600, 2.5]] },
  matatu: { layouts: ["hiace14", "coaster33"], times: [6, 12, 17], names: "Mlima Sacco,Jiji Commuter Sacco,Umoja Line,Nganya Sacco,Barabara Sacco,Estate Riders,Mtaa Connect,Ring Road Sacco,Bypass Line,City Hopper", about: "City and town routes. Leaves when full.", routes: [["Nairobi CBD", "Rongai", 100, 0.9], ["Nairobi CBD", "Kitengela", 150, 1], ["Nairobi CBD", "Thika", 120, 1], ["Nairobi CBD", "Kasarani", 80, 0.7], ["Nairobi CBD", "Ruaka", 80, 0.7], ["Nairobi", "Nyeri", 500, 2.5], ["Nairobi CBD", "Embakasi", 80, 0.8], ["Nairobi CBD", "Karen", 100, 0.9], ["Mombasa", "Nyali", 70, 0.5], ["Kisumu", "Kakamega", 250, 1.2]] },
  flight: { layouts: ["dash8", "jet96"], times: [6.5, 14], names: "Kipepeo Air,Savanna Skies,Coastal Wings,Flamingo Air,Highland Air,Lake Air Link,Acacia Airways,Twiga Air,Mawingu Air,Kifaru Jet", about: "Domestic flights, 23 kg bag included.", routes: [["Nairobi", "Mombasa", 6500, 1], ["Mombasa", "Nairobi", 6500, 1], ["Nairobi", "Kisumu", 5900, 0.9], ["Nairobi", "Eldoret", 6400, 0.8], ["Nairobi", "Malindi", 7200, 1.2], ["Nairobi", "Lodwar", 9800, 1.5], ["Kisumu", "Nairobi", 5900, 0.9], ["Nairobi", "Lamu", 8900, 1.3], ["Nairobi", "Diani", 7500, 1.1], ["Eldoret", "Nairobi", 6400, 0.8]] },
  train: { layouts: ["train_coach"], times: [8, 15], names: "Coastline Rail,Inland Rail,Rift Rail,Ziwa Rail,Savannah Rail,Highland Rail,Commuter Rail East,Commuter Rail North,Port Link Rail,Scenic Rail", about: "Comfortable coaches with large windows.", routes: [["Nairobi", "Mombasa", 1500, 6], ["Mombasa", "Nairobi", 1500, 6], ["Nairobi", "Naivasha", 400, 2], ["Nairobi", "Nanyuki", 500, 4.5], ["Nairobi", "Kisumu", 900, 9], ["Nairobi", "Nyeri", 450, 3.5], ["Nairobi CBD", "Embakasi", 60, 0.6], ["Nairobi CBD", "Ruiru", 60, 0.7], ["Nairobi", "Voi", 900, 4], ["Naivasha", "Nairobi", 400, 2]] },
};
/** name|product|for who */
const COVERS: Record<string, string[]> = {
  insurance: ["Jamii Cover|Rider accident and hospital cash|drivers", "Shamba Bima|Crop and livestock cover|farmers", "Afya Pamoja|Family hospital cover|all", "Duka Salama|Shop fire and theft|all", "Mama Care|Maternity cover|all", "Masomo Cover|School fees protection|all", "Simu Shield|Phone theft and damage|all", "Safari Cover|Travel accident cover|all", "Mvua Bima|Rain and flood cover|farmers", "Gari Cover|Third-party for tuk tuks|drivers"],
  pension: ["Pamoja Pension Plan|Save for old age|all", "Akiba ya Kesho|Daily savings plan|all", "Boda Retire|Pension for riders|drivers", "Mkulima Fund|Pension for farmers|farmers", "Jua Kali Pension|For informal workers|all", "Women Save Fund|Group pension|all", "Youth First Fund|Start small, start early|all", "Teachers Top-up|Extra pension savings|all", "Golden Years Plan|Monthly income later|all", "Haba na Haba Fund|From KES 20 a day|all"],
};
/** name|kind|what they offer */
const LENDERS = ["Boda Asset Finance|asset|Motorbike and tuk tuk loans", "Highland Farmers Sacco|sacco|Input loans and school fees", "Biashara Microfinance|lender|Stock loans for shops", "Mjengo Finance|lender|Building materials loans", "Wanawake Sacco|sacco|Group loans", "Kilimo Credit|lender|Seed and fertiliser loans", "Nuru Solar Finance|asset|Solar on credit", "Mtaa Bank|bank|Small business loans", "Elimu Loans|lender|School fees loans", "Dereva Sacco|sacco|Loans for drivers"];
/** kind: picture, last word of the name */
const FIRMS: Record<string, [symbol: string, word: string]> = { "supermarket": ["🛒", "Supermarket"], "shop": ["🏪", "Shop"], "restaurant": ["🍽️", "Restaurant"], "hotel": ["🏨", "Hotel"], "hospital": ["🏥", "Medical Centre"], "pharmacy": ["💊", "Pharmacy"], "school": ["🏫", "Academy"], "transport": ["🚌", "Sacco"], "church": ["⛪", "Fellowship"], "events": ["🎪", "Events"], "salon": ["💇🏾‍♀️", "Salon"], "garage": ["🔧", "Garage"], "fuel": ["⛽", "Fuel Station"], "parking": ["🅿️", "Parking"], "business": ["🌾", "Farmers Co-op"] };
const FIRM_WORDS = ["Amani", "Baraka", "Tumaini", "Upendo", "Neema", "Umoja", "Furaha", "Imani", "Nuru", "Zawadi"];
/** crop, grade, unit, KES */
const CROPS: Array<[crop: string, grade: string, unit: string, kes: number]> = [["Avocado", "A", "kg", 70], ["Coffee cherry", "A", "kg", 110], ["Tea leaf", "A", "kg", 28], ["Milk", "A", "litre", 52], ["Mango", "A", "kg", 35], ["Macadamia", "A", "kg", 120], ["French beans", "A", "kg", 80], ["Potatoes", "A", "kg", 32], ["Tomatoes", "A", "kg", 45], ["Honey", "A", "kg", 450]];

// ---------------- small helpers ----------------
const part = (s: string) => s.split("|");
const names = (s: string) => s.split(",").map((x) => x.trim());
const at = <T,>(l: readonly T[], i: number): T => l[((i % l.length) + l.length) % l.length];
/** The same "random" number every time, from a to b. */
const some = (seed: string, a: number, b: number) => a + (tone(seed) % (b - a + 1));
const back = (hours: number) => new Date(Date.now() - hours * 36e5).toISOString();
const on = (days: number, hour: number) => new Date(Date.parse(`${yearOn(days)}T00:00:00+03:00`) + hour * 36e5).toISOString();
const moodsOf = (likes: number) => { const love = Math.floor(likes * 0.28), wow = Math.floor(likes * 0.06); return { like: likes - love - wow, ...(love ? { love } : {}), ...(wow ? { wow } : {}) }; };
const crowd = (ctx: QueryCtx) => ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.gte("phone", "example:p").lt("phone", "example:q")).take(200);
const extraShops = async (ctx: QueryCtx, me: Doc<"ttUsers">) => (await ctx.db.query("ttMarketShops").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).take(500)).filter((s) => s.isDemo);
async function talkUnder(ctx: MutationCtx, post: Id<"ttSocialPosts">, people: Id<"ttUsers">[], seed: number, n: number) { for (let k = 0; k < n; k++) await ctx.db.insert("ttSocialComments", { target: `post:${post}`, userId: at(people, seed * 5 + k * 7), body: at(ANSWERS, seed * 3 + k), hidden: false, likes: (seed + k) % 9 }); }

// ---------------- the steps ----------------
const LOAD: Record<StepKey, (ctx: MutationCtx, me: Doc<"ttUsers">) => Promise<Counts>> = {
  ...BOOK_LOAD,
  start: async (ctx, me) => { await loadSeed(ctx, me); return { people: PEOPLE.length, pages: PAGES.length, groups: GROUPS.length, stories: STORIES.length, events: EVENTS.length, auctions: AUCTIONS.length, videos: CLIPS.length }; },

  people: async (ctx) => {
    const ids: Id<"ttUsers">[] = [], many = 60;
    for (let i = 0; i < many; i++) {
      const first = at(FIRST, i * 7 + (i >> 3)), last = at(SURNAMES, i * 7 + 3), name = `${first} ${last}`, [headline, skills] = part(at(WORK, i)), [area] = at(PLACES, i * 3), id = await ctx.db.insert("ttUsers", person(`example:p${String(i).padStart(3, "0")}`, name)); ids.push(id);
      await ctx.db.insert("ttSocialProfiles", { userId: id, isPublic: true, headline, about: `Example person, not real. ${headline} in ${area}.`, location: area, photoUrl: face(first, i), coverUrl: placePhoto(area, i) ?? pic(at(["🌅", "🏞️", "🌴", "🏙️", "🌾"], i), name), skills: names(skills ?? ""), experience: JSON.stringify([{ title: headline, org: "Own work", from: String(2012 + (i % 11)), to: "now", note: "" }]), education: "[]", certificates: "[]", openToWork: i % 5 === 0, updatedAt: nowIso() });
      await ctx.db.insert("ttSocialCounts", { target: `u:${id}`, followers: some(name, 40, 3800), endorsements: 0, comments: 0, shares: 0 });
    }
    let posts = 0, answers = 0;
    for (const [i, id] of ids.entries()) for (let k = 0; k < (i < 24 ? 2 : 1); k++) {
      const n = i + k * 31, [symbol, text] = part(at(SAY, n)), body = (text ?? symbol).replaceAll("{a}", at(PLACES, n * 3)[0]), photo = text && symbol ? symbol : "", likes = some(`${body}${n}`, 12, 620), talk = n % 4 === 3 ? 0 : 1 + (n % 3); posts++; answers += talk;
      const post = await ctx.db.insert("ttSocialPosts", { userId: id, body, tags: tagsOf(body), media: photo ? [{ type: "image", url: pic(photo, `${body}a`) }] : [], likes, moods: moodsOf(likes), comments: talk, views: likes * 14, hidden: false, personal: true, audience: "public", isDemo: true, at: back(1 + ((n * 5) % 160)) });
      await talkUnder(ctx, post, ids, n, talk);
    }
    return { people: many, profiles: many, posts, comments: answers };
  },

  shops: async (ctx, me) => {
    let shops = 0, jobs = 0, posts = 0; const people = (await crowd(ctx)).map((u) => u._id);
    for (const [c, [, symbol, about, list]] of Object.entries(SHOPS)) for (const [k, name] of names(list).entries()) {
      const [area, lat, lng] = at(PLACES, shops * 3 + k), followers = some(name, 35, 2900), stars = some(`${name}s`, 12, 160), id = await ctx.db.insert("ttMarketShops", { ownerId: me._id, name: `${name} (demo)`, category: c, about: `Example shop, not a real business. ${about}`, logoUrl: pic(symbol, name), coverUrl: pic(symbol, `${name}c`), area, lat: lat + (k - 5) * 0.004, lng: lng + (shops % 7 - 3) * 0.004, status: "verified", auctioneer: c === "auctioneer" ? "verified" : "none", deliveryCents: 15000, followers, stars: Math.round(stars * (4 + (k % 10) / 11)), reviews: stars, verifiedAt: nowIso(), isDemo: true }); shops++;
      if (k % 3 === 0) { const [title, pay] = part(at(ROLES, shops)); jobs++; await ctx.db.insert("ttSocialJobs", { shopId: id, title, jobType: at(["full_time", "part_time", "contract", "gig"], shops), pay, location: area, description: "Example job. You cannot apply.", status: "open" }); }
      if (k % 2 === 0) { const [kind, body] = at([["news", `New stock is on the shelf at ${name}. Come and see it in ${area}.`], ["offer", `This week only: 10% off when you buy two. ${name}, ${area}.`], ["tip", "Ask for the receipt and keep it. It is your warranty."], ["notice", `${name} opens at 9am on Sunday.`], ["hiring", `${name} is looking for one more person. See the job on our page.`]] as const, shops + k), likes = some(body, 8, 340), talk = shops % 3; posts++; const post = await ctx.db.insert("ttSocialPosts", { userId: me._id, shopId: id, kind, category: c, body, media: kind === "news" || kind === "offer" ? [{ type: "image", url: pic(symbol, `${body}p`) }] : [], likes, moods: moodsOf(likes), comments: people.length ? talk : 0, views: likes * 11, hidden: false, personal: false, isDemo: true, at: back(2 + ((shops * 7) % 190)) }); if (people.length) await talkUnder(ctx, post, people, shops, talk); }
    }
    return { shops, jobs, posts };
  },

  items: async (ctx, me) => {
    const shops = await extraShops(ctx, me), by = (c: string) => shops.filter((s) => SHOPS[s.category]?.[0].includes(c)); let products = 0, auctions = 0;
    for (const [c, list] of Object.entries(GOODS)) {
      const sell = by(c); if (!sell.length) continue; for (const [i, line] of list.entries()) for (const turn of [0, 1]) {
        const [symbol, title, price, unit, kind] = part(line), s = at(sell, turn ? i * 3 + 5 : i), seed = `${title}${turn}`, cost = Math.max(10, Math.round((Number(price) * (turn ? 1.06 : 1)) / 10) * 10), sale = !kind && some(seed, 0, 9) < 3, reviews = some(`${seed}r`, 0, 5) < 2 ? 0 : some(`${seed}n`, 4, 180), sold = kind ? 0 : some(`${seed}s`, 0, 420); products++;
        await ctx.db.insert("ttMarketItems", { shopId: s._id, kind: kind || "product", title, description: "Example item. It cannot be bought.", category: c, priceCents: cost * 100, wasCents: sale ? Math.round((cost * (1.12 + (i % 4) / 20)) / 10) * 1000 : undefined, priceUnit: unit || undefined, images: [productPhoto(title, seed) ?? pic(symbol, seed), productPhoto(title, `${seed}2`) ?? pic(symbol, `${seed}2`)], stock: kind ? undefined : some(`${seed}k`, 2, 60), condition: kind ? undefined : /refurbished|used/i.test(title) ? "used" : "new", attrs: "{}", area: s.area, lat: s.lat, lng: s.lng, status: "active", views: some(`${seed}v`, 60, 5200), sold, saves: some(`${seed}h`, 3, 260), ...(reviews ? { reviews, stars: Math.round(reviews * (3.9 + (i % 11) / 10)) } : {}) });
      }
    }
    const houses = shops.filter((s) => s.category === "auctioneer");
    for (const [i, line] of LOTS.entries()) {
      const [symbol, title, c, first] = part(line), s = at(houses, i), bids = some(title, 0, 34), start = Number(first) * 100, hours = 5 + i * 9, itemId = await ctx.db.insert("ttMarketItems", { shopId: s._id, kind: "auction", title, description: "Example auction. Nobody can bid.", category: c, priceCents: start, images: [productPhoto(title, title) ?? pic(symbol, title)], attrs: "{}", area: s.area, lat: s.lat, lng: s.lng, status: "active", views: some(`${title}v`, 90, 3100), sold: 0, saves: some(`${title}h`, 4, 190) }); auctions++;
      await ctx.db.insert("ttMarketAuctions", { itemId, shopId: s._id, sellerId: me._id, startCents: start, raisePct: 5, holdPct: 25, startsAt: back(12), endsAt: new Date(Date.now() + hours * 36e5).toISOString(), status: "live", bids, topCents: bids ? Math.round((start * (1 + bids * 0.03)) / 100) * 100 : undefined });
    }
    for (const [i, line] of MARKET_ADS.entries()) { const [symbol, title, subtitle, link] = part(line); await ctx.db.insert("ttMarketAds", { title, subtitle, imageUrl: pic(symbol, title), link, sort: 50 + i, active: true, isDemo: true }); }
    return { products, auctions, ads: MARKET_ADS.length };
  },

  events: async (ctx, me) => {
    let events = 0; const people = (await crowd(ctx)).map((u) => u._id);
    for (const [c, [symbol, list]] of Object.entries(SHOWS)) for (const [k, title] of names(list).entries()) {
      const [area] = at(PLACES, events * 3), startsAt = on(1 + ((events * 7) % 45), at([9, 10, 14, 16, 18, 19], events)), paid = ["church", "community", "education"].includes(c) ? 0 : at([0, 300, 500, 800, 1000, 1500, 2500], events + k), capacity = some(title, 120, 1200), going = Math.min(capacity - 6, some(`${title}g`, 14, 760));
      const id = await ctx.db.insert("ttEventsEvents", { creatorId: me._id, host: at(VENUES, events + 3), title, description: `Example event. You cannot join it. ${title} at ${at(VENUES, events)} in ${area}. Bring a friend.`, category: c, startsAt, overAt: new Date(Date.parse(startsAt) + 5 * 36e5).toISOString(), venue: `${at(VENUES, events)}, ${area}`, coverUrl: pic(symbol, title), cents: paid * 100, capacity, status: "active", sponsorsOn: false, slots: [], going, here: 0, followers: some(`${title}f`, 10, 420), posts: k < 2 ? 1 : 0, isDemo: true }); events++;
      if (k < 2 && people.length) { const likes = some(`${title}p`, 5, 140); await ctx.db.insert("ttSocialPosts", { userId: at(people, events), eventId: id, body: at(["Who else is coming?", "Setting up now, the place looks great!", "Bring a friend, it is better together.", "Parking is at the back gate. See you there."], events), media: [{ type: "image", url: pic(symbol, `${title}x`) }], likes, moods: moodsOf(likes), comments: 0, hidden: false, personal: false, isDemo: true, at: back(3 + events) }); }
    }
    return { events };
  },

  live: async (ctx, me) => {
    let videos = 0, channels = 0, live = 0; const films = [VIDEOS.flower, VIDEOS.bunnyShort, VIDEOS.jellyfish], people = (await crowd(ctx)).map((u) => u._id); if (!people.length) people.push(me._id);
    for (const [c, [symbol, podcast, list]] of Object.entries(WATCH)) {
      const channelId = await ctx.db.insert("ttSocialChannels", { kind: "podcast", country: "KE", name: `${podcast} (demo)`, shortName: podcast.slice(0, 18), about: "Example podcast. It shows what a podcast page looks like.", logoUrl: pic(symbol, podcast), coverUrl: pic(symbol, `${podcast}c`), dirKey: `demo-${c}`, membersOnly: false, brandColor: TONES[channels % 8][0], category: c, rank: 900 + channels, ownerId: me._id, status: "active" }); channels++;
      for (const [k, title] of names(list).entries()) { videos++; await ctx.db.insert("ttSocialVideos", { userId: at(people, videos * 3), kind: "video", title, description: "Example video.", mediaUrl: at(films, videos), coverUrl: pic(symbol, title), category: c, durationS: 10 + k, views: some(title, 320, 48000), likes: some(`${title}l`, 12, 2400), status: "active", isDemo: true }); }
      for (const n of [1, 2]) { videos++; await ctx.db.insert("ttSocialVideos", { userId: me._id, channelId, kind: "podcast", title: `${podcast}, part ${n}`, description: "Example episode.", mediaUrl: at(films, n), coverUrl: pic(symbol, `${podcast}${n}`), category: c, durationS: 900 + n * 340, views: some(`${podcast}${n}`, 120, 9000), likes: some(`${podcast}l`, 8, 700), status: "active", isDemo: true }); }
    }
    for (const [i, line] of ON_AIR.entries()) { const [c, title, n] = part(line), viewers = Number(n); live++; await ctx.db.insert("ttSocialStreams", { userId: at(people, i * 4 + 1), title, category: c, coverUrl: pic(WATCH[c]?.[0] ?? "📺", title), provider: "demo", providerId: `demo-${i}`, playbackUrl: at(films, i), status: "live", viewers, peak: Math.round(viewers * 1.3), likes: viewers * 3, startedAt: back(0.4 + i * 0.1), isDemo: true }); }
    return { videos, channels, live };
  },

  travel: async (ctx, me) => {
    let companies = 0, trips = 0;
    for (const [kind, t] of Object.entries(COACHES)) for (const [k, name] of names(t.names).entries()) {
      const [from, to, kes, hours] = at(t.routes, k), merchantId = await firm(ctx, me, `${name} (demo)`, "transport", at(PLACES, companies), pic(at(["🚌", "🚐", "🚆", "✈️"], ["bus", "shuttle", "train", "flight"].indexOf(kind)), name)), operatorId = await ctx.db.insert("ttTravelOperators", { merchantId, name: `${name} (demo)`, short: name.slice(0, 16), color: TONES[companies % 8][0], kind, about: `Example company. You cannot book. ${t.about}`, offices: [from, to], rating: 3.8 + (k % 12) / 10, tripsDone: some(name, 120, 5400) }); companies++;
      const vehicleId = await ctx.db.insert("ttTravelFleet", { operatorId, model: at(t.layouts, k), layout: at(t.layouts, k), amenities: kind === "matatu" ? ["Music"] : ["Wi-Fi", "USB charging", "Water"].slice(0, 1 + (k % 3)) });
      for (let d = 1; d <= 7; d++) { const departsAt = on(d, at(t.times, d + k)); trips++; await ctx.db.insert("ttTravelTrips", { operatorId, vehicleId, from, to, fromKey: from.toLowerCase(), toKey: to.toLowerCase(), departsAt, arrivesAt: new Date(Date.parse(departsAt) + hours * 36e5).toISOString(), cents: kes * 100, vipCents: kind === "flight" ? kes * 170 : undefined, stops: [], leavesWhenFull: kind === "matatu", status: "scheduled" }); }
    }
    return { travelCompanies: companies, trips };
  },

  business: async (ctx, me) => {
    let businesses = 0, offers = 0, goods = 0;
    for (const [kind, [symbol, word]] of Object.entries(FIRMS)) for (const [k, w] of FIRM_WORDS.entries()) {
      const id = await firm(ctx, me, `${w} ${word} (demo)`, kind, at(PLACES, businesses * 3 + k), pic(symbol, `${w}${word}`), word, businesses); businesses++;
      if (k < 2) { offers++; await ctx.db.insert("ttBusinessOffers", { merchantId: id, title: at(["10% off this week", "Buy two, get one free", "Free delivery in town", "Double points on Friday"], offers), body: "Example offer.", endsOn: yearOn(30), active: true }); }
      if (kind === "supermarket") for (const [i, [name, price, unit]] of ([["Sugar 1kg", 165, "pc"], ["Milk 500ml", 60, "pc"], ["Cooking oil 1L", 340, "pc"], ["Maize flour 2kg", 185, "pc"], ["Rice 2kg", 420, "pc"], ["Bread 400g", 68, "pc"], ["Tea leaves 250g", 150, "pc"], ["Wheat flour 2kg", 210, "pc"], ["Eggs, tray", 460, "tray"], ["Bar soap 800g", 190, "pc"], ["Tissue, 10 rolls", 320, "pack"], ["Salt 500g", 25, "pc"]] as const).entries()) { goods++; const cents = Math.round(price * (0.95 + ((k * 3 + i) % 11) / 100)) * 100; await ctx.db.insert("ttErpProducts", { merchantId: id, sku: `DEMO${String(i + 1).padStart(3, "0")}`, name, unit, soldByWeight: false, costCents: Math.round(cents * 0.8), priceCents: cents, vatRate: 0, reorderLevel: 10, reorderQty: 40, trackExpiry: false, online: true, active: true, barcodes: [] }); }
    }
    return { businesses, offers, supermarketItems: goods };
  },

  work: async (ctx, me) => {
    const school = await firm(ctx, me, "Example Academy (demo)", "school", at(PLACES, 3), pic("🏫", "academy")), coop = await firm(ctx, me, "Example Farmers Co-op (demo)", "business", at(PLACES, 15), pic("🌾", "coop"));
    for (let i = 0; i < 10; i++) { const classId = await ctx.db.insert("ttSchoolsClasses", { merchantId: school, name: `Grade ${i + 1}`, level: "primary", capacity: 40 }); for (const n of [0, 1]) { const k = i * 2 + n, name = `${at(FIRST, k * 5 + 1)} ${at(FIRST, k * 3 + 8)[0]}.`, ref = `DEMO/${String(k + 1).padStart(3, "0")}`, billed = 1800000; await ctx.db.insert("ttSchoolsPeople", { merchantId: school, type: "learner", name, refNo: ref, refKey: ref.toLowerCase(), classId, gender: k % 2 ? "M" : "F", kycStatus: "none", kyc: "{}", qr: `EXAMPLE${randomCode(12)}`, status: "active", inside: k % 3 !== 0, billed, paid: Math.round(billed * (k % 5) / 4), canteen: (k % 6) * 5000 }); } }
    for (const [i, [crop, grade, unit, kes]] of CROPS.entries()) { await ctx.db.insert("ttCoopRates", { merchantId: coop, crop: crop.toLowerCase(), grade, unit, cents: kes * 100 }); const qty = 20 + i * 9, cents = qty * kes * 100, memberId = await ctx.db.insert("ttCoopMembers", { merchantId: coop, phone: `example:f${i}`, name: `${at(FIRST, i * 9 + 2)} ${at(FIRST, i + 4)[0]}.`, memberNo: `F${String(i + 1).padStart(3, "0")}`, crops: [crop.toLowerCase()], centre: at(PLACES, i + 14)[0], active: true, unpaid: cents }); await ctx.db.insert("ttCoopDeliveries", { merchantId: coop, memberId, crop: crop.toLowerCase(), grade, qty, unit, rateCents: kes * 100, cents, centre: at(PLACES, i + 14)[0], receiptNo: `DEMO${i + 1}`, byId: me._id }); }
    // never "online": no real ride is ever offered to an example driver
    const people = await crowd(ctx); for (const [i, u] of people.slice(0, 12).entries()) await ctx.db.insert("ttTravelDrivers", { userId: u._id, kind: at(["boda", "tuktuk", "cab"], i), vehicle: at(["Motorbike 150cc", "Tuk tuk", "Saloon car"], i), plate: `DEMO ${String(i + 1).padStart(3, "0")}`, licenceNo: "DEMO", idNumber: "00000000", doesParcels: i % 2 === 0, status: "active", online: false, trips: some(`d${i}`, 30, 900), rating: 4 + (i % 10) / 10, ratings: 20 + i });
    return { pupils: 20, farmers: CROPS.length, drivers: Math.min(12, people.length) };
  },

  cover: async (ctx) => {
    let plans = 0;
    for (const [kind, list] of Object.entries(COVERS)) for (const line of list) { const [name, product, forWho] = part(line); plans++; await ctx.db.insert("ttCoverPartners", { kind, name: `${name} (demo)`, product, about: "Example plan. You cannot join it.", benefit: "Sample benefit", amounts: [20, 50, 100, 200], forWho: forWho || "all", payType: "SASAPAY", payCode: "000000", active: true, isDemo: true }); }
    for (const line of LENDERS) { const [name, kind, products] = part(line); await ctx.db.insert("ttCreditPartners", { name: `${name} (demo)`, kind, products, about: "Example lender. You cannot apply.", active: true, shares: 0, isDemo: true }); }
    return { insuranceAndPension: plans, lenders: LENDERS.length };
  },
};
/** A business without a wallet: no payment can ever go to it. */
export const firm = (ctx: MutationCtx, me: Doc<"ttUsers">, name: string, kind: string, [area, lat, lng]: [string, number, number], logo: string, category?: string, i = 0) => ctx.db.insert("ttMerchants", { ownerId: me._id, name, kind, category: category ?? kind, status: "active", country: "KE", currency: "KES", slug: `demo-${name.replace(/ \(demo\)$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${kind}`, settlementMode: "WAAS", kycStatus: "none", feePercent: 0, location: area, lat: lat + ((i % 9) - 4) * 0.006, lng: lng + ((i % 7) - 3) * 0.006, verified: false, logo, onMap: true, isDemo: true });

// ---------------- keep it fresh ----------------
/** Every night: buses, events, auctions and posts of the demo move forward, so nothing looks old. */
export async function freshDemo(ctx: MutationCtx) {
  const s = await demoState(ctx); if (!s?.on) return; const now = nowIso(), me = await hostOf(ctx); if (!me) return; const add = (t: string, days: number) => new Date(Date.parse(t) + days * 864e5).toISOString();
  await freshBook(ctx);
  const ops = new Map<string, boolean>();
  for (const t of await ctx.db.query("ttTravelTrips").withIndex("by_departsAt", (q) => q.gt("departsAt", add(now, -15)).lt("departsAt", now)).take(1500)) { if (!ops.has(t.operatorId)) { const o = await ctx.db.get("ttTravelOperators", t.operatorId), m = o && (await ctx.db.get("ttMerchants", o.merchantId)); ops.set(t.operatorId, !!m?.isDemo); } if (!ops.get(t.operatorId)) continue; let d = 7; while (add(t.departsAt, d) < now) d += 7; await ctx.db.patch("ttTravelTrips", t._id, { departsAt: add(t.departsAt, d), arrivesAt: t.arrivesAt ? add(t.arrivesAt, d) : undefined }); }
  for (const e of await ctx.db.query("ttEventsEvents").withIndex("by_isDemo", (q) => q.eq("isDemo", true)).take(300)) if (e.overAt < now) { let d = 28; while (add(e.overAt, d) < now) d += 28; await ctx.db.patch("ttEventsEvents", e._id, { startsAt: add(e.startsAt, d), overAt: add(e.overAt, d) }); }
  for (const i of await ctx.db.query("ttMarketItems").withIndex("by_status_and_kind", (q) => q.eq("status", "active").eq("kind", "auction")).take(300)) { const a = await ctx.db.query("ttMarketAuctions").withIndex("by_itemId", (q) => q.eq("itemId", i._id)).first(); if (a && a.endsAt < now && (await ctx.db.get("ttMarketShops", a.shopId))?.isDemo) await ctx.db.patch("ttMarketAuctions", a._id, { status: "live", startsAt: now, endsAt: new Date(Date.now() + (6 + (tone(i.title) % 90)) * 36e5).toISOString() }); }
  for (const [k, p] of (await ctx.db.query("ttSocialPosts").withIndex("by_isDemo", (q) => q.eq("isDemo", true)).take(500)).entries()) if ((p.at ?? "") < back(168)) await ctx.db.patch("ttSocialPosts", p._id, { at: back(2 + ((k * 5) % 140)) });
  for (const x of await ctx.db.query("ttSocialStories").withIndex("by_userId", (q) => q.eq("userId", me._id)).take(100)) if (x.isDemo && x.endsAt < Date.now() + 2 * 864e5) await ctx.db.patch("ttSocialStories", x._id, { endsAt: Date.now() + 14 * 864e5 });
}

// ---------------- take it out again ----------------
/** Takes out up to about 1,500 rows at a time. Call it again until done is true. Real people's rows stay. */
export async function dropDemo(ctx: MutationCtx): Promise<{ done: boolean; message: string }> {
  const s = await demoState(ctx); if (s?.on) await ctx.db.patch("ttDemo", s._id, { on: false, at: nowIso() });
  let left = 1500; const me = await hostOf(ctx), full = () => left <= 0, more = { done: false, message: "Removing" };
  if (me) {
    for (const m of await ctx.db.query("ttMerchants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).take(400)) {
      if (full()) return more; if (!m.isDemo) continue;
      for (const o of await ctx.db.query("ttTravelOperators").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(5)) { for (const t of await ctx.db.query("ttTravelTrips").withIndex("by_operatorId_and_departsAt", (q) => q.eq("operatorId", o._id)).take(300)) { await ctx.db.delete("ttTravelTrips", t._id); left--; } for (const f of await ctx.db.query("ttTravelFleet").withIndex("by_operatorId", (q) => q.eq("operatorId", o._id)).take(20)) await ctx.db.delete("ttTravelFleet", f._id); await ctx.db.delete("ttTravelOperators", o._id); left -= 2; }
      for (const x of await ctx.db.query("ttBusinessOffers").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(50)) { await ctx.db.delete("ttBusinessOffers", x._id); left--; }
      if (m.kind === "supermarket") for (const x of await ctx.db.query("ttErpProducts").withIndex("by_merchantId_and_sku", (q) => q.eq("merchantId", m._id)).take(100)) { await ctx.db.delete("ttErpProducts", x._id); left--; }
      if (m.kind === "school") { for (const x of await ctx.db.query("ttSchoolsPeople").withIndex("by_merchantId_and_status", (q) => q.eq("merchantId", m._id)).take(200)) { await ctx.db.delete("ttSchoolsPeople", x._id); left--; } for (const x of await ctx.db.query("ttSchoolsClasses").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(50)) { await ctx.db.delete("ttSchoolsClasses", x._id); left--; } }
      if (m.kind === "business") { for (const x of await ctx.db.query("ttCoopDeliveries").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(200)) await ctx.db.delete("ttCoopDeliveries", x._id); for (const x of await ctx.db.query("ttCoopMembers").withIndex("by_merchantId_and_phone", (q) => q.eq("merchantId", m._id)).take(200)) await ctx.db.delete("ttCoopMembers", x._id); for (const x of await ctx.db.query("ttCoopRates").withIndex("by_merchantId_and_crop_and_grade", (q) => q.eq("merchantId", m._id)).take(200)) { await ctx.db.delete("ttCoopRates", x._id); left -= 3; } }
      for (const f of await ctx.db.query("ttMerchantSubscribers").withIndex("by_merchantId", (q) => q.eq("merchantId", m._id)).take(200)) await ctx.db.delete("ttMerchantSubscribers", f._id);
      left -= 24 + 2 * (await dropBook(ctx, m._id)); // one transaction may ask the database about 4,000 questions; each business is over 20 of them
      await ctx.db.delete("ttMerchants", m._id); left--;
    }
    if (full() || (await ctx.db.query("ttMerchants").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).take(400)).some((m) => m.isDemo)) return more;
    for (const c of await ctx.db.query("ttSocialChannels").withIndex("by_ownerId", (q) => q.eq("ownerId", me._id)).take(50)) if (c.dirKey?.startsWith("demo-")) { const n = await ctx.db.query("ttSocialCounts").withIndex("by_target", (q) => q.eq("target", `ch:${c._id}`)).first(); if (n) await ctx.db.delete("ttSocialCounts", n._id); for (const f of await ctx.db.query("ttSocialFollows").withIndex("by_target_and_userId", (q) => q.eq("target", `ch:${c._id}`)).take(200)) await ctx.db.delete("ttSocialFollows", f._id); await ctx.db.delete("ttSocialChannels", c._id); left--; }
  }
  for (const status of ["active", "hidden"]) for (const x of await ctx.db.query("ttSocialVideos").withIndex("by_status", (q) => q.eq("status", status)).take(2000)) if (x.isDemo) { for (const c of await ctx.db.query("ttSocialComments").withIndex("by_target_and_hidden", (q) => q.eq("target", `video:${x._id}`)).take(50)) await ctx.db.delete("ttSocialComments", c._id); await ctx.db.delete("ttSocialVideos", x._id); left--; }
  for (const status of ["live", "ended"]) for (const x of await ctx.db.query("ttSocialStreams").withIndex("by_status", (q) => q.eq("status", status)).order("desc").take(200)) if (x.isDemo) { for (const w of await ctx.db.query("ttSocialViewers").withIndex("by_streamId_and_seenAt", (q) => q.eq("streamId", x._id)).take(200)) await ctx.db.delete("ttSocialViewers", w._id); await ctx.db.delete("ttSocialStreams", x._id); left--; }
  for (const x of await ctx.db.query("ttMarketAds").take(300)) if (x.isDemo) { await ctx.db.delete("ttMarketAds", x._id); left--; }
  for (const x of await ctx.db.query("ttCoverPartners").take(300)) if (x.isDemo) { await ctx.db.delete("ttCoverPartners", x._id); left--; }
  for (const x of await ctx.db.query("ttCreditPartners").take(300)) if (x.isDemo) { await ctx.db.delete("ttCreditPartners", x._id); left--; }
  if (full()) return more;
  for (const shop of await demoShops(ctx)) { if (full()) return more; left -= await dropShop(ctx, shop); }
  for (const p of await ctx.db.query("ttSocialPosts").withIndex("by_isDemo", (q) => q.eq("isDemo", true)).take(600)) { if (full()) return more; left -= await dropPost(ctx, p); }
  if (await ctx.db.query("ttSocialPosts").withIndex("by_isDemo", (q) => q.eq("isDemo", true)).first()) return more;
  for (const e of await ctx.db.query("ttEventsEvents").withIndex("by_isDemo", (q) => q.eq("isDemo", true)).take(400)) { for (const f of await ctx.db.query("ttEventsFollows").withIndex("by_eventId_and_userId", (q) => q.eq("eventId", e._id)).take(100)) await ctx.db.delete("ttEventsFollows", f._id); await ctx.db.delete("ttEventsEvents", e._id); left--; }
  if (full()) return more;
  await dropExample(ctx); await dropSocial(ctx);
  for (const u of await ctx.db.query("ttUsers").withIndex("by_phone", (q) => q.gte("phone", "example:").lt("phone", "example;")).take(120)) { if (full()) return more; if (u.isDemo && u._id !== me?._id) left -= await dropPerson(ctx, u); }
  if (me) await dropPerson(ctx, me);
  if (s) await ctx.db.delete("ttDemo", s._id);
  return { done: true, message: "Demo data is off. Only real people, shops and numbers are in the app now." };
}
/** New examples come in by themselves while the demo is on: one missing step each time. */
export async function catchUp(ctx: MutationCtx) { const s = await demoState(ctx), next = s?.on ? STEPS.find((x) => !s.steps.includes(x.key)) : null; if (s && next) await loadStep(ctx, s.byId, next.key); return !!next; }
