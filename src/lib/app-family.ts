/**
 * The Jamii family of apps. Jamii is one app with everything in it; each area can also be put on the
 * home screen as an app of its own (its own icon, name, colour and bottom bar). Every app is the same website,
 * so they share one account, one sign-in and one PIN: lock one and they are all locked, unlock one and the
 * others open with the same PIN.
 *
 * Businesses and schools get an app of their own too: /pwa/b/<slug> (a business's page and shop) and
 * /pwa/s/<slug> (a school's parents' portal). Their names and colours come from the business's branding.
 *
 * Used by the app (src/appmode.jsx) and by the manifest route (src/routes/pwa/$kind.$slug.tsx).
 */

export type AppTab = { to: string; label: string; icon: string; role?: "merchant" | "admin" | "agent"; center?: boolean };
export type FamilyApp = {
  id: string;
  name: string;
  short: string;
  about: string;
  start: string;
  color: string;
  background: string;
  icon: string; // a name from src/components/Icon.jsx
  /** Addresses that belong to this app: "/" in this app opens `start`, and these stay inside the app. */
  paths: string[];
  tabs: AppTab[];
  categories: string[];
  shortcuts?: { name: string; url: string }[];
  /** The top of this app's menu: the most-used things from the rest of Jamii that belong with this app. */
  menu?: AppTab[];
  /** Only people with this role see the app in the App Centre. */
  role?: "merchant";
};

export const FAMILY: FamilyApp[] = [
  {
    id: "jamii", name: "Jamii", short: "Jamii", about: "Everything in one app: pay, Onea, GetGo, Jamii Market, Jamii Live and more.",
    start: "/", color: "#F26A12", background: "#FFF7F0", icon: "tap", paths: ["/"], tabs: [], categories: ["finance", "shopping", "social", "travel"],
    shortcuts: [{ name: "Scan to pay", url: "/scan" }, { name: "My QR", url: "/qr" }, { name: "Jamii Market", url: "/market" }, { name: "GetGo", url: "/getgo" }],
  },
  {
    id: "chat", name: "Jamii Chat", short: "Jamii Chat", about: "Messages, voice and video calls, groups, communities, channels and meetings. Chat with businesses too.",
    start: "/chat", color: "#0EA371", background: "#F2FBF6", icon: "message",
    paths: ["/chat", "/messages"],
    tabs: [
      { to: "/chat", label: "Chats", icon: "message" },
      { to: "/chat/status", label: "Status", icon: "status" },
      { to: "/chat/calls", label: "Calls", icon: "call" },
      { to: "/chat/channels", label: "Channels", icon: "channel" },
      { to: "/chat/communities", label: "Communities", icon: "community" },
    ],
    categories: ["social", "communication"],
    shortcuts: [{ name: "New chat", url: "/chat/new" }, { name: "Calls", url: "/chat/calls" }, { name: "New meeting", url: "/chat/new?meeting=1" }],
    menu: [
      { to: "/chat/new?meeting=1", label: "New meeting", icon: "video" }, { to: "/chat/new?group=1", label: "New group", icon: "users" },
      { to: "/chat/starred", label: "Starred", icon: "star" }, { to: "/merchant/chat", label: "Business chats", icon: "store", role: "merchant" },
      { to: "/onea", label: "Onea", icon: "users" }, { to: "/live", label: "Jamii Live", icon: "live" },
    ],
  },
  {
    id: "onea", name: "Onea", short: "Onea", about: "Friends, posts, reels, groups, pages and messages.",
    start: "/onea", color: "#1D4ED8", background: "#F3F6FF", icon: "users",
    paths: ["/onea", "/notifications", "/profiles", "/jobs", "/following"],
    tabs: [
      { to: "/onea", label: "Feed", icon: "home" },
      { to: "/onea/reels", label: "Reels", icon: "play" },
      { to: "/onea/groups", label: "Groups", icon: "layers" },
      { to: "/chat", label: "Jamii Chat", icon: "message" },
      { to: "/onea/people", label: "People", icon: "users" },
    ],
    categories: ["social", "entertainment"],
    shortcuts: [{ name: "Reels", url: "/onea/reels" }, { name: "Jamii Chat", url: "/chat" }, { name: "Groups", url: "/onea/groups" }],
    menu: [
      { to: "/notifications", label: "Notifications", icon: "bell" }, { to: "/following", label: "Following", icon: "heart" },
      { to: "/market", label: "Jamii Market", icon: "bag" }, { to: "/events", label: "Events near me", icon: "calendar" },
      { to: "/live", label: "Jamii Live", icon: "live" }, { to: "/netiplay", label: "Netiplay films", icon: "film" },
      { to: "/jobs", label: "Jobs", icon: "briefcase" }, { to: "/profiles", label: "Jamii Profiles", icon: "user" },
      { to: "/leaders", label: "Leaders", icon: "trend" }, { to: "/sounds", label: "Sounds", icon: "headphones" },
    ],
  },
  {
    id: "getgo", name: "GetGo", short: "GetGo", about: "Buses, SGR, flights, ferries, cabs, boda, stays, car hire, parcels and errands.",
    start: "/getgo", color: "#0E7490", background: "#F0FBFC", icon: "bus",
    paths: ["/getgo", "/trip/", "/bus/", "/p/parcel/", "/p/track/", "/p/rider/"],
    tabs: [
      { to: "/getgo", label: "Travel", icon: "bus" },
      { to: "/getgo/rides", label: "Rides", icon: "car" },
      { to: "/getgo/parcel", label: "Parcel", icon: "package" },
      { to: "/getgo/trips", label: "My trips", icon: "ticket" },
      { to: "/getgo/drive", label: "Drive", icon: "steeringWheel" },
    ],
    categories: ["travel", "navigation"],
    shortcuts: [{ name: "Get a ride", url: "/getgo/rides" }, { name: "Send a parcel", url: "/getgo/parcel" }, { name: "Stays", url: "/getgo/stays" }, { name: "My trips", url: "/getgo/trips" }],
    menu: [
      { to: "/getgo/stays", label: "Stays", icon: "house" }, { to: "/getgo/parcel", label: "Track a parcel", icon: "package" },
      { to: "/cover", label: "Travel cover", icon: "shield" }, { to: "/events", label: "Events to travel to", icon: "calendar" },
      { to: "/netiplay/downloads", label: "Films for the trip", icon: "film" },
    ],
  },
  {
    id: "market", name: "Jamii Market", short: "Jamii Market", about: "Shops, products, auctions, orders with safe payment.",
    start: "/market", color: "#EA580C", background: "#FFF7F0", icon: "bag",
    paths: ["/market", "/receipts", "/compare", "/price/", "/map"],
    tabs: [
      { to: "/market", label: "Market", icon: "bag" },
      { to: "/market/browse", label: "Browse", icon: "search" },
      { to: "/market/cart", label: "Cart", icon: "cart", center: true },
      { to: "/market/orders", label: "Orders", icon: "receipt" },
      { to: "/market/my", label: "My shop", icon: "store" },
    ],
    categories: ["shopping"],
    shortcuts: [{ name: "Cart", url: "/market/cart" }, { name: "My orders", url: "/market/orders" }, { name: "Auctions", url: "/market/auctions" }],
    menu: [
      { to: "/market/auctions", label: "Auctions", icon: "gavel" }, { to: "/compare", label: "Compare prices", icon: "trend" },
      { to: "/map", label: "Shops near me", icon: "mapPin" }, { to: "/live", label: "Live shopping", icon: "live" },
      { to: "/getgo/parcel", label: "Send a parcel", icon: "package" }, { to: "/chat", label: "Chat with sellers", icon: "message" },
    ],
  },
  {
    id: "live", name: "Jamii Live", short: "Jamii Live", about: "TV, radio, podcasts, videos and people going live.",
    start: "/live", color: "#DB2777", background: "#FFF5FA", icon: "live",
    paths: ["/live", "/watch", "/following"],
    tabs: [
      { to: "/live", label: "Live", icon: "live" },
      { to: "/live/guide", label: "Guide", icon: "list" },
      { to: "/live/post", label: "Go live", icon: "broadcast", center: true },
      { to: "/market", label: "Shop", icon: "bag" },
      { to: "/following", label: "Following", icon: "heart" },
    ],
    menu: [
      { to: "/live/videos", label: "Videos", icon: "video" }, { to: "/live/swipe", label: "Swipe live", icon: "play" },
      { to: "/netiplay", label: "Netiplay films & shows", icon: "film" }, { to: "/market/cart", label: "My cart", icon: "cart" },
      { to: "/live/studio", label: "My studio", icon: "broadcast" }, { to: "/events", label: "Events", icon: "calendar" },
      { to: "/leaders", label: "Leaders", icon: "trend" }, { to: "/sounds", label: "Sounds", icon: "headphones" },
      { to: "/live/media", label: "Media house", icon: "radio" },
    ],
    categories: ["entertainment", "news"],
    shortcuts: [{ name: "TV guide", url: "/live/guide" }, { name: "Videos", url: "/live/videos" }, { name: "Shop", url: "/market" }],
  },
  {
    id: "netiplay", name: "Netiplay", short: "Netiplay", about: "Films and shows to stream or download and watch offline.",
    start: "/netiplay", color: "#E50914", background: "#0B0B10", icon: "film",
    paths: ["/netiplay"],
    tabs: [
      { to: "/netiplay", label: "Home", icon: "home" },
      { to: "/netiplay/movies", label: "Movies", icon: "film" },
      { to: "/netiplay/browse", label: "Search", icon: "search", center: true },
      { to: "/netiplay/shows", label: "Shows", icon: "tv" },
      { to: "/netiplay/downloads", label: "Downloads", icon: "download" },
    ],
    menu: [
      { to: "/netiplay/list", label: "My List", icon: "plus" }, { to: "/netiplay/studio", label: "Netiplay Studio", icon: "upload" },
      { to: "/live", label: "Jamii Live TV", icon: "live" },
    ],
    categories: ["entertainment"],
    shortcuts: [{ name: "Downloads", url: "/netiplay/downloads" }, { name: "My List", url: "/netiplay/list" }, { name: "Search", url: "/netiplay/browse" }],
  },
  // ----- Jamii Editor family: the AI Studio editors, together or one at a time -----
  {
    id: "jamiiphoto", name: "Jamii Photo", short: "Jamii Photo", about: "Photo editor and designer with AI: layers, text, remove background, posters and flyers.",
    start: "/ai/studio/image", color: "#DB2777", background: "#FFF5FA", icon: "image",
    paths: ["/ai/studio/image"],
    tabs: [
      { to: "/ai/studio/image", label: "Editor", icon: "image" },
      { to: "/ai/studio/creations", label: "Saved", icon: "star" },
      { to: "/jamiistore", label: "Jamii Store", icon: "apps" },
    ],
    categories: ["photo", "design"],
    shortcuts: [{ name: "New design", url: "/ai/studio/image" }, { name: "Saved", url: "/ai/studio/creations" }],
  },
  {
    id: "jamiivideo", name: "Jamii Video", short: "Jamii Video", about: "Video editor like CapCut: timeline, cuts, text, music, voice-over, slideshows and AI clips.",
    start: "/ai/studio/video", color: "#0EA5E9", background: "#F0F9FF", icon: "video",
    paths: ["/ai/studio/video"],
    tabs: [
      { to: "/ai/studio/video", label: "Editor", icon: "video" },
      { to: "/ai/studio/creations", label: "Saved", icon: "star" },
      { to: "/jamiistore", label: "Jamii Store", icon: "apps" },
    ],
    categories: ["photo", "entertainment"],
    shortcuts: [{ name: "New video", url: "/ai/studio/video" }, { name: "Saved", url: "/ai/studio/creations" }],
  },
  {
    id: "jamiidocs", name: "Jamii Docs", short: "Jamii Docs", about: "Documents and PDF tools: write, open Word and PDF, convert, merge, sign, with AI.",
    start: "/ai/studio/document", color: "#2563EB", background: "#F3F7FF", icon: "doc",
    paths: ["/ai/studio/document"],
    tabs: [
      { to: "/ai/studio/document", label: "Docs & PDF", icon: "doc" },
      { to: "/ai/studio/creations", label: "Saved", icon: "star" },
      { to: "/jamiistore", label: "Jamii Store", icon: "apps" },
    ],
    categories: ["productivity", "business"],
    shortcuts: [{ name: "New document", url: "/ai/studio/document" }],
  },
  {
    id: "jamiisheets", name: "Jamii Sheets", short: "Jamii Sheets", about: "Spreadsheets: formulas, budgets, stock lists, charts, open and save Excel and CSV.",
    start: "/ai/studio/sheet", color: "#16A34A", background: "#F3FBF5", icon: "grid",
    paths: ["/ai/studio/sheet"],
    tabs: [
      { to: "/ai/studio/sheet", label: "Sheets", icon: "grid" },
      { to: "/ai/studio/creations", label: "Saved", icon: "star" },
      { to: "/jamiistore", label: "Jamii Store", icon: "apps" },
    ],
    categories: ["productivity", "business", "finance"],
    shortcuts: [{ name: "My sheet", url: "/ai/studio/sheet" }],
  },
  {
    id: "jamiislides", name: "Jamii Slides", short: "Jamii Slides", about: "Presentations: themes, pictures, notes, present full screen, save as PowerPoint or PDF.",
    start: "/ai/studio/slides", color: "#EA580C", background: "#FFF7F1", icon: "screen",
    paths: ["/ai/studio/slides"],
    tabs: [
      { to: "/ai/studio/slides", label: "Slides", icon: "screen" },
      { to: "/ai/studio/creations", label: "Saved", icon: "star" },
      { to: "/jamiistore", label: "Jamii Store", icon: "apps" },
    ],
    categories: ["productivity", "education", "business"],
    shortcuts: [{ name: "My slides", url: "/ai/studio/slides" }],
  },
  {
    id: "jamiieditor", name: "Jamii Editor", short: "Jamii Editor", about: "All the editors in one app: photo & design, video, documents and PDF — with Quick AI.",
    start: "/ai/studio/image", color: "#7C3AED", background: "#F8F5FF", icon: "sparkle",
    paths: ["/ai/studio"],
    tabs: [
      { to: "/ai/studio/image", label: "Photo", icon: "image" },
      { to: "/ai/studio/video", label: "Video", icon: "video" },
      { to: "/ai/studio/document", label: "Docs", icon: "doc" },
      { to: "/ai/studio/sheet", label: "Sheets", icon: "grid" },
      { to: "/ai/studio/slides", label: "Slides", icon: "screen" },
    ],
    categories: ["photo", "productivity"],
    shortcuts: [{ name: "Photo", url: "/ai/studio/image" }, { name: "Video", url: "/ai/studio/video" }, { name: "Documents", url: "/ai/studio/document" }],
  },
  {
    id: "events", name: "Jamii Events", short: "Events", about: "Events near you, tickets, group pay and gate scanning.",
    start: "/events", color: "#7C3AED", background: "#F8F5FF", icon: "calendar",
    paths: ["/events", "/my-events", "/tickets", "/discover/events", "/t/"],
    tabs: [
      { to: "/events", label: "Events", icon: "calendar" },
      { to: "/discover/events", label: "Discover", icon: "search" },
      { to: "/events/new", label: "Create", icon: "plus", center: true },
      { to: "/my-events", label: "Tickets", icon: "ticket" },
      { to: "/notifications", label: "Alerts", icon: "bell" },
    ],
    menu: [
      { to: "/my-events", label: "My tickets & events I host", icon: "ticket" }, { to: "/getgo", label: "Travel to the event", icon: "bus" },
      { to: "/getgo/stays", label: "Stays nearby", icon: "house" }, { to: "/collect", label: "Group pay", icon: "collect" },
    ],
    categories: ["entertainment", "lifestyle"],
  },
  {
    id: "business", name: "Jamii Business", short: "Business", about: "For owners and staff: till, sales, stock, team and the business wallet.",
    start: "/merchant", color: "#15803D", background: "#F2FBF5", icon: "store", role: "merchant",
    paths: ["/merchant", "/erp", "/serve", "/inst", "/county", "/settings/integrations", "/biz/"],
    tabs: [
      { to: "/merchant", label: "Today", icon: "home" },
      { to: "/erp/pos", label: "Till", icon: "scan" },
      { to: "/merchant/paycode", label: "Get paid", icon: "qr", center: true },
      { to: "/merchant/chat", label: "Chats", icon: "message" },
      { to: "/merchant/wallet", label: "Wallet", icon: "wallet" },
    ],
    categories: ["business", "productivity"],
    shortcuts: [{ name: "Till", url: "/erp/pos" }, { name: "Customer chats", url: "/merchant/chat" }, { name: "Stock", url: "/erp" }],
    menu: [
      { to: "/erp", label: "Stock & ERP", icon: "layers" }, { to: "/market/my", label: "My Jamii Market shop", icon: "bag" },
      { to: "/merchant/payouts", label: "Payouts", icon: "cash" }, { to: "/netiplay/studio", label: "Put a film on Netiplay", icon: "film" },
      { to: "/ai/studio/image", label: "AI posters & photos", icon: "sparkle" },
    ],
  },
  {
    id: "school", name: "Jamii School", short: "School", about: "For parents: attendance, fees, results and updates for every school your children attend.",
    start: "/school", color: "#2563EB", background: "#F3F7FF", icon: "cap",
    paths: ["/school", "/portal/"],
    tabs: [
      { to: "/school", label: "My children", icon: "family" },
      { to: "/bills", label: "Fees", icon: "receipt" },
      { to: "/qr", label: "Pay", icon: "qr", center: true },
      { to: "/chat", label: "Jamii Chat", icon: "message" },
      { to: "/notifications", label: "Alerts", icon: "bell" },
    ],
    menu: [
      { to: "/family", label: "Pay-for-me (kids)", icon: "family" }, { to: "/getgo/rides", label: "School rides", icon: "car" },
      { to: "/netiplay/browse?genre=Kids", label: "Kids films", icon: "film" },
    ],
    categories: ["education"],
  },
];

export const appById = (id: string | null | undefined): FamilyApp | undefined => FAMILY.find((a) => a.id === id);

/** "b:<slug>" is a business's own app, "s:<slug>" a school's. */
export const brandAppOf = (id: string | null | undefined): { kind: "b" | "s"; slug: string } | null => {
  const m = /^([bs]):([a-z0-9-]{1,80})$/i.exec(id ?? "");
  return m ? { kind: m[1].toLowerCase() as "b" | "s", slug: m[2].toLowerCase() } : null;
};

/**
 * Every app lives in its own part of the address: /x/jamii/…, /x/chat/…, /x/onea/…, /x/b-<business>/…, /x/s-<school>/…
 * Android (Chrome) refuses to install a second app whose address is inside one that is already installed, so no two
 * apps may share a scope. The whole app runs inside its part (src/legacy-root.jsx gives it to the router), so it
 * never leaves its own window, and each part keeps its own sign-in (src/api.js).
 */
export const appSeg = (id: string): string => { const b = brandAppOf(id); return b ? `${b.kind}-${b.slug}` : id; };
/** "b-mama-mboga" → "b:mama-mboga"; "chat" → "chat"; anything unknown → null. */
export const appFromSeg = (seg: string | null | undefined): string | null => {
  const k = (seg ?? "").toLowerCase();
  const b = /^([bs])-([a-z0-9-]{1,80})$/.exec(k);
  if (b) return `${b[1]}:${b[2]}`;
  return appById(k) ? k : null;
};
/** "/x/chat" for Jamii Chat. */
export const appBase = (id: string): string => `/x/${appSeg(id)}`;
/** The app part of an address: "/x/chat/chat/123" → { id: "chat", base: "/x/chat", rest: "/chat/123" }. */
export const baseOf = (pathname: string): { id: string; base: string; rest: string } | null => {
  const m = /^\/x\/([a-z0-9-]{1,90})(\/.*)?$/i.exec(pathname);
  const id = m ? appFromSeg(m[1]) : null;
  return m && id ? { id, base: `/x/${m[1].toLowerCase()}`, rest: m[2] || "/" } : null;
};

/** The manifest address for an app id. */
export const manifestHref = (id: string): string => {
  const b = brandAppOf(id);
  if (b) return `/pwa/${b.kind}/${b.slug}`;
  return id === "jamii" || !appById(id) ? "/manifest.webmanifest" : `/pwa/app/${id}`;
};

/** Which of the family apps an address belongs to (for the "Get the app" offers on each area's pages). */
export const appForPath = (pathname: string): FamilyApp | undefined =>
  FAMILY.filter((a) => a.id !== "jamii").find((a) => a.paths.some((p) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p || pathname.startsWith(p + "/"))));

/** The brand page a business or school app opens on. */
export const brandStart = (kind: "b" | "s", slug: string) => (kind === "b" ? `/b/${slug}` : `/portal/${slug}`);

const ICON_SIZES = [192, 512];
/** The web app manifest for a family app. */
export function familyManifest(a: FamilyApp): Record<string, unknown> {
  const icons = a.id === "jamii"
    ? [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" }, { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }]
    : [
      ...ICON_SIZES.map((s) => ({ src: `/pwa/img/${a.id}/icon-${s}.png`, sizes: `${s}x${s}`, type: "image/png", purpose: "any" })),
      { src: `/pwa/img/${a.id}/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ];
  return {
    // The id never changes, so apps already on phones update to the new address instead of becoming a second app.
    id: a.id === "jamii" ? "/" : `/app/${a.id}`,
    name: a.name,
    short_name: a.short,
    description: a.about,
    start_url: `${appBase(a.id)}/?app=${a.id}`,
    scope: `${appBase(a.id)}/`,
    display: "standalone",
    display_override: ["standalone"],
    orientation: "any",
    background_color: a.background,
    theme_color: a.color,
    lang: "en",
    categories: a.categories,
    prefer_related_applications: false,
    icons,
    shortcuts: (a.shortcuts ?? []).map((s) => ({ name: s.name, url: `${appBase(a.id)}${s.url}${s.url.includes("?") ? "&" : "?"}app=${a.id}`, icons: [{ src: icons[0].src, sizes: icons[0].sizes, type: "image/png" }] })),
  };
}

/** The web app manifest for one business or school, from its public page details. Its icons are PNGs made from its
 *  logo or its initials (src/routes/pwa/icon.$kind.$slug.tsx), so the app on the phone has the business's own icon. */
export function brandManifest(kind: "b" | "s", slug: string, info: { name?: string | null; color?: string | null; logo?: string | null } | null): Record<string, unknown> {
  const name = (info?.name || (kind === "b" ? "Business" : "School")).slice(0, 60);
  const color = /^#[0-9a-f]{6}$/i.test(info?.color ?? "") ? (info!.color as string) : kind === "b" ? "#15803D" : "#2563EB";
  const v = encodeURIComponent(`${color.slice(1)}${info?.logo ? "l" + info.logo.length : ""}`), icon = `/pwa/icon/${kind}/${slug}?v=${v}`;
  const id = `${kind}:${slug}`, base = appBase(id);
  return {
    id: `/app/${kind}/${slug}`,
    name,
    short_name: shortName(name),
    description: kind === "b" ? `${name} on Jamii: shop, book, pay and get receipts.` : `${name} parents' portal on Jamii: attendance, fees, results and updates.`,
    start_url: `${base}/?app=${id}`,
    scope: `${base}/`,
    display: "standalone",
    orientation: "any",
    background_color: "#FFFFFF",
    theme_color: color,
    lang: "en",
    categories: kind === "b" ? ["shopping", "business"] : ["education"],
    prefer_related_applications: false,
    icons: [
      { src: `${icon}&png=192`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${icon}&png=512`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${icon}&png=512&m=1`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

/** A home-screen name: whole words up to 12 letters ("Mama Mboga Groceries" → "Mama Mboga"). */
export function shortName(name: string): string {
  if (name.length <= 12) return name;
  let out = "";
  for (const w of name.split(/\s+/)) { if ((out ? out.length + 1 : 0) + w.length > 12) break; out = out ? `${out} ${w}` : w; }
  return out || name.slice(0, 12);
}

/** A square icon: the business logo on white, or the first letters of the name on its colour. `maskable` leaves the
 *  safe margin Android needs when it cuts icons into circles. `logo` is a data: address (fetched by the icon route). */
export function initialsIcon(name: string, color: string, opts: { maskable?: boolean; logo?: string | null } = {}): string {
  const letters = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase().replace(/[^A-Z0-9]/g, "") || "T";
  const c = /^#[0-9a-f]{6}$/i.test(color) ? color : "#15803D", rx = opts.maskable ? 0 : 112, pad = opts.maskable ? 102 : 56;
  if (opts.logo) return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 512 512"><rect width="512" height="512" rx="${rx}" fill="#fff"/><image x="${pad}" y="${pad}" width="${512 - pad * 2}" height="${512 - pad * 2}" preserveAspectRatio="xMidYMid meet" xlink:href="${opts.logo}" href="${opts.logo}"/></svg>`;
  const size = (letters.length > 1 ? 200 : 260) * (opts.maskable ? 0.8 : 1);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="${rx}" fill="${c}"/>${opts.maskable ? "" : '<circle cx="410" cy="102" r="54" fill="#fff" opacity=".18"/>'}<text x="256" y="${256 + size * 0.36}" text-anchor="middle" font-family="Poppins" font-weight="700" font-size="${size}" fill="#fff">${letters}</text></svg>`;
}