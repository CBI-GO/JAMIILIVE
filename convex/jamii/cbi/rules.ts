/** The rules of CBI that need no database: which clip is about what, what is hot, and how one person's list is mixed. */
export type Clip = { id: string; src: string; by: string; topic: string; title: string; text?: string; at: number; views: number; home?: boolean; short?: boolean; show?: boolean };

/**
 * The open YouTube channels we read. Only the title, the first line, the time and the views are kept, for a few days.
 * The video itself always plays in YouTube's own player, with the owner's name. "topic" is used when the title does not tell.
 */
export const SOURCES: Array<{ src: string; by: string; channel: string; topic: string; home?: boolean; show?: boolean }> = [
  { src: "citizen-tv", by: "Citizen TV", channel: "UChBQgieUidXV1CmDxSdRm3g", topic: "news", home: true }, { src: "ntv-kenya", by: "NTV Kenya", channel: "UCqBJ47FjJcl61fmSbcadAVg", topic: "news", home: true },
  { src: "ktn-news", by: "KTN News", channel: "UCKVsdeoHExltrWMuK0hOWmg", topic: "news", home: true }, { src: "kbc-channel-1", by: "KBC", channel: "UCypNjM5hP1qcUqQZe57jNfg", topic: "news", home: true },
  { src: "k24-tv", by: "K24 TV", channel: "UCt3SE-Mvs3WwP7UW-PiFdqQ", topic: "news", home: true }, { src: "tv47", by: "TV47", channel: "UC_zA9UIWE1fB-jfFk_DBSYw", topic: "news", home: true },
  { src: "africanews", by: "Africanews", channel: "UC1_E8NeF5QHY2dtdLRBCCLA", topic: "world" }, { src: "bbc-africa", by: "BBC News Africa", channel: "UCvhPRRiwI1_p4OBsY0yz6mg", topic: "world" },
  { src: "bbc-swahili", by: "BBC News Swahili", channel: "UCoerKKIKIMlDYaVFSTlsWGw", topic: "world" }, { src: "al-jazeera", by: "Al Jazeera English", channel: "UCNye-wNBqNL5ZzHSJj3l8Bg", topic: "world" },
  { src: "ktn-home", by: "KTN Home", channel: "UCkWr5PLM8hp8M4WNIkjpKsQ", topic: "entertainment", home: true, show: true }, { src: "churchill", by: "Churchill Television", channel: "UC0YG5UA1s2gLb5tDfUCIWtg", topic: "comedy", home: true, show: true },
  { src: "maisha-magic", by: "Maisha Magic Plus", channel: "UCg_98JrLQ-I9FNYiHB7U-ow", topic: "drama", home: true, show: true }, { src: "trailers", by: "Rotten Tomatoes Trailers", channel: "UCi8e0iOVk1fEOogdfu4YgfA", topic: "movies", show: true },
  { src: "world-athletics", by: "World Athletics", channel: "UCQk7fWv15ChjMJLCRVmtApw", topic: "sports", show: true }, { src: "farm-kenya", by: "Farm Kenya", channel: "UCZfzFgmReSD09S2L-cvg8uA", topic: "farming", home: true, show: true },
  { src: "ted", by: "TED", channel: "UCAuUUnT6oDeKwE6v1NGQxug", topic: "talks", show: true }, { src: "ted-ed", by: "TED-Ed", channel: "UCsooa4yRKGN_zEE8iknghZA", topic: "education", show: true },
  { src: "techcabal", by: "TechCabal", channel: "UCfnyOJc7kgjZyxmvEafMQGQ", topic: "technology", show: true },
];
export const TOPICS = ["news", "politics", "business", "sports", "entertainment", "comedy", "drama", "movies", "education", "technology", "farming", "health", "faith", "world", "talks"] as const;

const WORDS: Array<[string, RegExp]> = [
  ["politics", /\b(ruto|gachagua|kalonzo|sifuna|oparanya|mudavadi|raila|kindiki|matiang|murkomen|president(ial)?|parliament|senat(e|or)|governor|\bmps?\b|\bmcas?\b|minister|cabinet|iebc|election|polls?|campaign|opposition|uda|odm|dcp|jubilee|impeach\w*|coalition|politic\w*|siasa|rais|bunge|uchaguzi|seneta|gavana|mbunge|upinzani|waziri|kisiasa)\b/i],
  ["sports", /\b(football|soccer|harambee stars|gor mahia|afc leopards|marathon|rugby|afcon|chan|fkf|premier league|champions league|athletics|olympi\w*|goals?|coach|match|bayern|arsenal|chelsea|kandanda|soka|michezo|fainali|timu)\b/i],
  ["business", /\b(econom\w*|inflation|shilling|tax(es)?|budget|bank\w*|trade|market|prices?|fuel|loans?|invest\w*|business|kra|cost of living|tourism|biashara|uchumi|bei|ushuru|utalii|wafanyabiashara)\b/i],
  ["education", /\b(schools?|kcse|kcpe|kjsea|grade \d+|students?|teachers?|universit\w*|tsc|knut|kuppet|exams?|wanafunzi|walimu|shule|chuo|elimu)\b/i],
  ["health", /\b(hospitals?|health|doctors?|nurses?|sha|cancer|malaria|ebola|vaccin\w*|afya|hospitali|madaktari|ugonjwa)\b/i],
  ["technology", /\b(tech(nology)?|\bai\b|artificial intelligence|starlink|internet|smartphone|start-?ups?|digital|teknolojia)\b/i],
  ["faith", /\b(church|bishop|pastor|mosque|imam|pope|gospel|kanisa|askofu|msikiti|dini)\b/i],
  ["farming", /\b(farm\w*|maize|tea|coffee|crops?|livestock|fertili[sz]er|wakulima|kilimo|mahindi)\b/i],
  ["entertainment", /\b(music\w*|concert|artiste?s?|celebrit\w*|film|actor|actress|comedian|festival|album|dance|wasanii|muziki|burudani)\b/i],
];
export const topicOf = (title: string, own: string, show?: boolean) => (show && own !== "entertainment" ? own : WORDS.find(([, r]) => r.test(title))?.[0] ?? own);
/** Sad or violent news is never pushed onto the first screen of a visitor. It stays in the news lists. */
export const HARD = /\b(murder\w*|kill\w*|dead|dies|died|death|shot|shoot\w*|rape\w*|defile\w*|bod(y|ies)|corpse|suicide|stab\w*|massacre|burnt|crash|accident|attack\w*|strikes?|war|mauaji|aua\w*|wauawa|afariki|kifo|ajali|mwili)\b/i;

/** Many views count, and they count half as much every 14 hours. Our own stations go first. */
export const heat = (c: Clip, now: number) => Math.log1p(c.views) * 0.5 ** (Math.max(0, now - c.at) / 36e5 / (c.show ? 96 : 14)) * (c.home ? 1.35 : 1);
/** New news from a Kenyan station with many views for its age. */
export const breaking = (list: Clip[], now: number) => {
  const score = (c: Clip) => Math.log1p(c.views / Math.max(1, (now - c.at) / 36e5)) + (now - c.at < 6 * 36e5 ? 2 : 0) - (/\bLIVE\b|\|\|| II /.test(c.title) ? 3 : 0);
  for (const h of [12, 30, 96]) { const l = list.filter((c) => c.home && !c.show && !c.short && now - c.at < h * 36e5); if (l.length >= 4) return l.sort((a, b) => score(b) - score(a)); }
  return list.filter((c) => c.home && !c.show && !c.short).sort((a, b) => b.at - a.at);
};
/** One maker does not fill the list: each time the same name comes, it counts less. */
export function spread(list: Array<{ c: Clip; s: number }>) {
  const left = [...list].sort((a, b) => b.s - a.s), times = new Map<string, number>(), out: Clip[] = [];
  while (left.length) {
    let k = 0, top = -Infinity;
    for (let i = 0; i < Math.min(left.length, 40); i++) { const s = left[i].s * 0.72 ** (times.get(left[i].c.src) ?? 0); if (s > top) { top = s; k = i; } }
    const [x] = left.splice(k, 1); times.set(x.c.src, (times.get(x.c.src) ?? 0) + 1); out.push(x.c);
  }
  return out;
}
/** A person's list: what they like first, and every 8th place is something they have not shown an interest in, so the feed never closes in on one subject. */
export function mix(list: Clip[], likes: Record<string, number>, now: number) {
  const known = Object.values(likes).some((n) => n > 0.5), sorted = spread(list.map((c) => ({ c, s: heat(c, now) * (1 + Math.min(2.2, Math.log1p(likes[c.topic] ?? 0))) })));
  if (!known) return sorted;
  const fresh = sorted.filter((c) => (likes[c.topic] ?? 0) < 0.5), rest = sorted.filter((c) => !fresh.includes(c)), out: Clip[] = [];
  for (let i = 0; fresh.length || rest.length; i++) { const x = (i % 8 === 7 ? fresh.shift() ?? rest.shift() : rest.shift() ?? fresh.shift()); if (x) out.push(x); }
  return out;
}

/** What a person can choose at the start, and what CBI then knows. */
export const INTERESTS: Record<string, { name: string; topics: string[] }> = {
  news: { name: "News", topics: ["cat:news", "wire:news"] }, politics: { name: "Politics", topics: ["cat:politics", "wire:politics"] }, sports: { name: "Sports", topics: ["cat:sports", "wire:sports"] },
  comedy: { name: "Comedy", topics: ["cat:comedy", "wire:comedy", "kind:video"] }, music: { name: "Music", topics: ["cat:music", "wire:entertainment"] }, movies: { name: "Movies and drama", topics: ["wire:movies", "wire:drama", "kind:video"] },
  entertainment: { name: "Celebrities", topics: ["cat:lifestyle", "wire:entertainment"] }, reels: { name: "Short videos", topics: ["kind:video"] }, shopping: { name: "Shopping deals", topics: ["kind:market"] },
  auctions: { name: "Auctions", topics: ["kind:auction", "kind:market"] }, fashion: { name: "Fashion and beauty", topics: ["cat:lifestyle", "kind:market"] }, food: { name: "Food", topics: ["cat:lifestyle"] },
  travel: { name: "Travel and hotels", topics: ["kind:travel", "cat:travel"] }, events: { name: "Events", topics: ["kind:events"] }, business: { name: "Business and money", topics: ["cat:business", "wire:business"] },
  jobs: { name: "Jobs", topics: ["kind:jobs", "cat:business"] }, education: { name: "Education", topics: ["cat:education", "wire:education", "wire:talks"] }, technology: { name: "Technology", topics: ["cat:tech", "wire:technology"] },
  farming: { name: "Farming", topics: ["wire:farming", "cat:business"] }, faith: { name: "Faith", topics: ["cat:faith", "wire:faith"] }, family: { name: "Family and kids", topics: ["cat:kids", "cat:education"] },
  property: { name: "Homes and land", topics: ["cat:property"] }, cars: { name: "Cars", topics: ["cat:vehicles"] }, health: { name: "Health", topics: ["wire:health", "cat:lifestyle"] },
};
export const STYLES = ["mix", "news", "reels", "market", "movies", "learn", "faith", "out", "creator", "shop", "food", "transport", "school", "health", "pro", "media", "public"] as const;

const plain = (t: string) => t.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
const cut = (t: string, n: number) => (t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, "")}…`);
/** The clips in one channel's feed. */
export function readFeed(xml: string, s: (typeof SOURCES)[number]): Clip[] {
  const out: Clip[] = [];
  for (const e of xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? []) {
    const one = (r: RegExp) => e.match(r)?.[1] ?? "", id = one(/<yt:videoId>([\w-]{6,20})</), title = plain(one(/<title>([\s\S]*?)<\/title>/)).replace(/\s*[|#].{0,60}#.*$/, "").replace(/(\s*#[\p{L}\d_]+)+$/u, "").replace(/^(.{16,}?)\s+(?:\||ll)\s.*$/u, "$1").trim(), at = Date.parse(one(/<published>([^<]+)</));
    if (!id || title.length < 6 || !at) continue;
    const text = cut(plain(one(/<media:description>([\s\S]*?)<\/media:description>/)).replace(/https?:\/\/\S+/g, "").split(/\s(?:Subscribe|Watch|Follow|SUBSCRIBE|Email|For more)\b/)[0].trim(), 220);
    out.push({ id, src: s.src, by: s.by, topic: topicOf(title, s.topic, s.show), title: cut(title, 140), ...(text.length > 20 ? { text } : {}), at, views: Number(one(/views="(\d+)"/)) || 0, ...(s.home ? { home: true } : {}), ...(e.includes("/shorts/") ? { short: true } : {}), ...(s.show ? { show: true } : {}) });
  }
  return out;
}
/** Old news goes after 4 days, shows and trailers after 30, drama series after a year. The same title twice (also as a short) is kept once. */
export function keep(old: Clip[], fresh: Clip[], now: number): Clip[] {
  const by = new Map(old.map((c) => [c.id, c])); for (const c of fresh) by.set(c.id, c);
  const seen = new Set<string>(), list = [...by.values()].filter((c) => c.at <= now + 36e5 && now - c.at < (c.topic === "drama" ? 400 : c.show ? 30 : 4) * 864e5).sort((a, b) => Number(!!a.short) - Number(!!b.short) || b.at - a.at);
  return list.filter((c) => { const k = c.src + c.title.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.at - a.at).slice(0, 420);
}
