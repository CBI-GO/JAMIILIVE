/**
 * What WhatsApp, Facebook and Google see of an address: title, words and picture.
 * It asks the Jamii server as a visitor who is not signed in, so only what everybody may see is ever shown.
 * Examples, private screens and payment pages are not for Google.
 */
import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { apiUrl } from "@/lib/api-url.ts";

export type ShareMeta = { title: string; description: string; image: string | null; url: string; origin: string; index: boolean; kind: "website" | "article" | "video.other" | "product" | "profile"; ld?: Record<string, unknown> };
type Row = Record<string, unknown>;
type Found = Omit<ShareMeta, "url" | "origin" | "index"> & { example?: boolean };

const s = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : ""), cut = (v: string, n = 180) => (v.length > n ? `${v.slice(0, n - 1).trimEnd()}…` : v), row = (v: unknown): Row => (v && typeof v === "object" ? (v as Row) : {});
const kes = (n: unknown) => `KES ${Number(n || 0).toLocaleString("en-KE")}`, pic = (...x: unknown[]) => x.map(s).find((u) => /^https:\/\//.test(u)) ?? null, demo = (n: unknown) => s(n).replace(/ \(demo\)$/i, "");
const day = (v: unknown) => { const d = new Date(s(v)); return Number.isNaN(+d) ? "" : d.toLocaleString("en-KE", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" }); };

/** The pages people share: where the facts are, and how they read in a message. */
const PAGES: Array<[RegExp, (id: string) => string, (d: Row) => Found | null]> = [
  [/^\/market\/item\/(\w+)$/, (id) => `/market/items/${id}`, (d) => {
    const x = row(d.item); if (!x.id) return null; const sold = x.stock === 0;
    return { title: `${s(x.title)}, ${kes(x.price)}`, description: cut([`From ${demo(x.shop_name)}${x.area ? `, ${s(x.area)}` : ""} on Jamii Market.`, s(x.description)].join(" ")), image: pic(x.image), kind: "product", example: !!x.example, ld: { "@type": "Product", name: s(x.title), description: s(x.description) || undefined, image: pic(x.image) ?? undefined, offers: { "@type": "Offer", price: x.price, priceCurrency: "KES", availability: `https://schema.org/${sold ? "OutOfStock" : "InStock"}`, seller: { "@type": "Organization", name: s(x.shop_name) } } } };
  }],
  [/^\/market\/shop\/(\w+)$/, (id) => `/market/shops/${id}`, (d) => { const x = row(d.shop); return x.id ? { title: `${demo(x.name)}: shop on Jamii`, description: cut(s(x.about) || `See what ${demo(x.name)} sells${x.area ? ` in ${s(x.area)}` : ""}. Order and pay with JiPay.`), image: pic(x.cover_url, x.logo_url), kind: "profile", example: /\(demo\)$/i.test(s(x.name)) } : null; }],
  [/^\/events\/(\w+)$/, (id) => `/social/events/${id}`, (d) => {
    const x = row(d.event); if (!x.id) return null; const price = Number(x.price || 0);
    return { title: `${s(x.title)}, ${day(x.starts_at)}`, description: cut([s(x.venue), price > 0 ? `Tickets from ${kes(price)}` : "Free", s(x.description)].filter(Boolean).join(". ")), image: pic(x.cover_url), kind: "article", example: !!x.is_example, ld: { "@type": "Event", name: s(x.title), startDate: s(x.starts_at), endDate: s(x.ends_at) || undefined, description: s(x.description) || undefined, image: pic(x.cover_url) ?? undefined, eventStatus: x.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled", location: { "@type": "Place", name: s(x.venue) || "Kenya", address: s(x.venue) || "Kenya" }, organizer: { "@type": "Organization", name: s(x.organiser) }, offers: { "@type": "Offer", price, priceCurrency: "KES" } } };
  }],
  [/^\/jobs\/(\w+)$/, (id) => `/profiles/jobs/${id}`, (d) => {
    const x = row(d.job); if (!x.id || x.status !== "open") return null;
    return { title: `Job: ${s(x.title)} at ${demo(x.company)}`, description: cut([s(x.location), s(x.pay), s(x.description)].filter(Boolean).join(". ")), image: pic(x.logo_url), kind: "article", example: /\(demo\)$/i.test(s(x.company)), ld: { "@type": "JobPosting", title: s(x.title), description: s(x.description) || s(x.title), datePosted: s(x.created_at), validThrough: s(x.closes_on) || undefined, employmentType: ({ full_time: "FULL_TIME", part_time: "PART_TIME", contract: "CONTRACTOR", internship: "INTERN", gig: "TEMPORARY" } as Record<string, string>)[s(x.job_type)], hiringOrganization: { "@type": "Organization", name: s(x.company) }, jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: s(x.location) || "Kenya", addressCountry: "KE" } } } };
  }],
  [/^\/live\/c\/(\w+)$/, (id) => `/live/stations/${id}`, (d) => { const x = row(d.channel ?? d.station ?? d); return x.name ? { title: `${s(x.name)}: ${x.members_only ? "TV station" : x.kind === "tv" ? "watch live" : "listen live"} on Jamii`, description: cut(s(x.about) || "Live TV and radio on Jamii."), image: pic(x.cover_url, x.logo_url), kind: "video.other" } : null; }],
  [/^\/live\/s\/(\w+)$/, (id) => `/live/streams/${id}`, (d) => { const x = row(d.stream); return x.id ? { title: `${x.status === "live" ? "Live now: " : ""}${s(x.title)}`, description: `${s(x.channel_name) || s(x.host_name)} on Jamii Live.`, image: pic(x.cover_url), kind: "video.other", example: !!x.example } : null; }],
  [/^\/live\/v\/(\w+)$/, (id) => `/live/videos/${id}`, (d) => { const x = row(d.video); return x.id ? { title: s(x.title), description: cut([`By ${s(x.channel_name) || s(x.host_name)} on Jamii Live.`, s(x.description)].join(" ")), image: pic(x.cover_url), kind: "video.other", example: !!x.example } : null; }],
  [/^\/onea\/p\/(\w+)$/, (id) => `/social/posts/${id}`, (d) => { const x = row(d.post), o = row(x.original), media = [x.media, o.media].flatMap((m) => (Array.isArray(m) ? (m as Row[]) : [])); return x.id ? { title: `${demo(x.user_name) || "Somebody"} on Onea`, description: cut(s(x.body) || s(o.body) || "See this post on Onea."), image: pic(...media.filter((m) => m.type !== "video").map((m) => m.url), x.event_cover, x.user_photo), kind: "article", example: !!x.example } : null; }],
  [/^\/onea\/u\/(\w+)$/, (id) => `/social/u/${id}`, (d) => { const x = row(d.person); return x.name ? { title: `${s(x.name)} on Onea`, description: cut(s(x.headline) || `See the page of ${s(x.name)} on Onea.`), image: pic(x.cover, x.photo), kind: "profile", example: !!x.example } : null; }],
  [/^\/onea\/g\/(\w+)$/, (id) => `/social/g/${id}`, (d) => { const x = row(d.group); return x.id ? { title: `${s(x.name)}: group on Onea`, description: cut(`${Number(x.members || 0).toLocaleString("en-KE")} members. ${s(x.about)}`), image: pic(x.cover_url), kind: "profile", example: !!x.example } : null; }],
  [/^\/bookings\/i\/(\w+)$/, (id) => `/book/item/${id}`, (d) => (d.id ? { title: `${s(d.title)}${d.county ? `, ${s(d.county)}` : ""}`, description: cut([d.from ? `From ${kes(d.from)} ${s(d.unit)}` : "", s(d.about)].filter(Boolean).join(". ") || `Book ${s(d.title)} on Jamii.`), image: pic(...(Array.isArray(d.images) ? (d.images as string[]) : [])), kind: "article", example: !!d.example } : null)],
  [/^\/getgo\/trip\/(\w+)$/, (id) => `/travel/trips/${id}`, (d) => { const x = row(d.trip), o = row(x.operator); return x.id ? { title: `${s(x.from)} to ${s(x.to)}, ${kes(x.price)}`, description: `${day(x.departsAt)} with ${demo(o.name)}. Choose your seat and pay with JiPay.`, image: null, kind: "product", example: true } : null; }],
  [/^\/netiplay\/t\/(\w+)$/, (id) => `/netiplay/t/${id}`, (d) => { const x = row(typeof d.title === "object" ? d.title : d); return s(x.title) ? { title: `${s(x.title)} on Netiplay`, description: cut(s(x.synopsis) || "Kenyan films and shows on Netiplay."), image: pic(x.backdrop, x.poster), kind: "video.other" } : null; }],
  [/^\/sounds\/(\w+)$/, (id) => `/sounds/${id}`, (d) => { const x = row(d.sound ?? d); return s(x.title) ? { title: `${s(x.title)}: a sound on Jamii`, description: "Listen to it and make your own video with it.", image: pic(x.cover), kind: "article" } : null; }],
];
/** The doors of Jamii. Everything not here and not above is not for Google. */
const DOORS: Record<string, [string, string]> = {
  "/": ["Jamii: pay, shop, chat, watch TV, travel and get tickets", "One Kenyan app for JiPay payments, Jamii Market, Ji Chat, live TV and radio, events, buses and rides."],
  "/market": ["Jamii Market: buy and sell in Kenya", "Phones, food, clothes, services and auctions from shops near you. Pay with JiPay, get your money back if it does not arrive."],
  "/live": ["Jamii Live: Kenyan TV and radio", "Watch free TV stations, listen to Kenyan radio, and see people who are live now."],
  "/live/all": ["Free live TV and radio in Kenya", "Every TV and radio station on Jamii Live in one list."],
  "/events": ["Jamii Events: concerts, sports, church and more", "Find events near you, get your ticket on your phone and show it at the gate."],
  "/jobs": ["Jobs in Kenya on Jamii", "Open jobs from checked businesses. Apply with your Jamii profile."],
  "/bookings": ["Bookings on Jamii: hotels, tables, doctors, tours", "Book hotels, restaurant tables, tours, cars, classes, halls, doctors and lawyers in Kenya. Your money is held until you have been served."],
  "/getgo": ["GetGo: buses, rides and parcels", "Book a bus seat, call a ride or send a parcel, and pay with JiPay."],
  "/onea": ["Onea: people, pages and groups", "Photos, videos, groups and pages from Kenya."],
  "/netiplay": ["Netiplay: Kenyan films and shows", "Watch films, shows and shorts from Kenyan makers."],
  "/cookies": ["Cookies and videos at Jamii", "What is kept on your phone, and your choice."], "/refunds": ["Refunds at Jamii", "When your money comes back, and how to ask."], "/copyright": ["Copyright at Jamii", "How to tell us that your work is used without permission."], "/accessibility": ["Accessibility at Jamii", "Bigger text, stronger colours, and what does not work yet."], "/company": ["Who runs Jamii", "Name, address and contacts."],
  "/terms": ["Terms of Jamii", "The rules for using Jamii."], "/privacy": ["Privacy at Jamii", "What Jamii keeps about you, and what you can do about it."],
};

const kept = new Map<string, { at: number; d: Found | null }>(), KEEP = 5 * 60_000;
async function find(path: string): Promise<Found | null> {
  const p = PAGES.find(([re]) => re.test(path)), base = apiUrl(); if (!p || !base) return null;
  const old = kept.get(path); if (old && Date.now() - old.at < KEEP) return old.d;
  try {
    const r = await fetch(`${base}/api${p[1](p[0].exec(path)![1])}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(1_500) }), d = r.ok ? p[2]((await r.json()) as Row) : null;
    if (r.ok || r.status === 404) { if (kept.size > 2_000) kept.clear(); kept.set(path, { at: Date.now(), d }); }
    return d;
  } catch { return null; } // a slow server must never hold the page back
}
/** Runs on the website server only; in the browser the page is already there. */
export const shareMeta = createIsomorphicFn()
  .server(async (pathname: string): Promise<ShareMeta | null> => {
    const path = pathname.replace(/\/+$/, "") || "/", origin = new URL(getRequest().url).origin, url = `${origin}${path === "/" ? "/" : path}`, door = DOORS[path];
    if (door) return { title: door[0], description: door[1], image: null, url, origin, index: true, kind: "website" };
    const x = await find(path); if (!x) return { title: path.startsWith("/p/") ? "Pay safely with JiPay" : "Jamii", description: path.startsWith("/p/") ? "Open the link to see the amount and who you pay, then pay from your Jamii Wallet or M-Pesa." : DOORS["/"][1], image: null, url, origin, index: false, kind: "website" };
    const { example, ...rest } = x; return { ...rest, url, origin, index: !example };
  })
  .client(async (_pathname: string): Promise<ShareMeta | null> => null);

export const DOOR_PATHS = Object.keys(DOORS);
