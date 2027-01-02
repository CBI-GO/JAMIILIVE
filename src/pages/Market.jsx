/**
 * v12 Jamii Market: ads slider, search + near me, live auctions, trending / new / popular, your trusted shops,
 * professionals, houses for rent near you, verified shops, item page (gallery, cart, bid), shop page, cart + test
 * checkout, my shops (open a business, inventory, auctions, jobs, orders) and the owner's at-a-glance dashboard.
 */
import { LeaderBadges } from './Leaders.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, kes } from '../api.js';
import AdSlot from '../components/AdSlot.jsx';
import { useAuth } from '../auth.jsx';
import { DemoPanel } from '../components/DemoMode.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Field, Page, VerifiedTick, feedback, useAsync } from '../components/ui.jsx';
import { Countdown } from './Tickets.jsx';
import Engage, { Comments } from '../components/Engage.jsx';
import { EscrowCheckout } from './MarketOrders.jsx';
import Feed, { nice } from '../components/Feed.jsx';
import { ItemQuestions } from './plus/Market.jsx';

export const ITEM_CAT = { phones: 'Phones', electronics: 'Electronics', fashion: 'Fashion', beauty: 'Beauty', home: 'Household', food: 'Food', farm: 'Farm', vehicles: 'Vehicles', houses: 'Houses', land: 'Land', services: 'Services', professionals: 'Professionals', health: 'Health', education: 'Education', art: 'Art', other: 'Other' };
export const SHOP_CAT = { shop: 'General shop', food: 'Food & drinks', fashion: 'Fashion', electronics: 'Electronics', beauty: 'Beauty & salon', home: 'Home & furniture', services: 'Services (fundi, cleaning…)', professional: 'Professional (lawyer, accountant…)', real_estate: 'Real estate (houses, land)', auto: 'Cars & spares', farm: 'Farm produce', health: 'Health', education: 'Education', events: 'Events', auctioneer: 'Auctioneer', other: 'Other' };
const CAT_ICON = { phones: 'phone', electronics: 'laptop', fashion: 'shirt', beauty: 'sparkle', home: 'house', food: 'utensils', farm: 'leaf', vehicles: 'car', houses: 'house', land: 'map', services: 'wrench', professionals: 'briefcase', health: 'heart', education: 'book', art: 'palette', other: 'grid' };
/** v15 each category its own colour (gradient tile + white icon) so the strip reads at a glance */
const CAT_TONE = {
  phones: ['#2563EB', '#60A5FA'], electronics: ['#4F46E5', '#818CF8'], fashion: ['#DB2777', '#F472B6'], beauty: ['#C026D3', '#E879F9'], home: ['#0D9488', '#5EEAD4'],
  food: ['#EA580C', '#FDBA74'], farm: ['#16A34A', '#86EFAC'], vehicles: ['#334155', '#94A3B8'], houses: ['#B45309', '#FCD34D'], land: ['#65A30D', '#BEF264'], services: ['#0891B2', '#67E8F9'],
  professionals: ['#7C3AED', '#C4B5FD'], health: ['#DC2626', '#FCA5A5'], education: ['#1D4ED8', '#93C5FD'], art: ['#9333EA', '#D8B4FE'], other: ['#475569', '#CBD5E1']
};
// last-resort picture drawn on the phone (no internet needed): soft brand gradient + the item's first letters
const PH_COLORS = [['#F26A12', '#FFB37A'], ['#0EA5A4', '#7DD3C0'], ['#7C3AED', '#C4B5FD'], ['#2563EB', '#93C5FD'], ['#DB2777', '#F9A8D4'], ['#15803D', '#86EFAC'], ['#B45309', '#FCD34D'], ['#334155', '#94A3B8']];
export const localPicture = (seed = '', label = '') => {
  let h = 0; for (const ch of String(seed || label)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const [a, b] = PH_COLORS[h % PH_COLORS.length];
  const word = String(label || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="400" height="300" fill="url(#g)"/><circle cx="330" cy="50" r="120" fill="#fff" opacity=".13"/><circle cx="60" cy="280" r="90" fill="#fff" opacity=".1"/><text x="200" y="178" text-anchor="middle" font-family="Poppins,Arial,sans-serif" font-weight="700" font-size="76" fill="#fff" opacity=".92">${word.replace(/[<&]/g, '')}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
};
// a background picture with a drawn fallback underneath (shows if the photo can't load)
export const coverBg = (url, seed, label) => `url("${url}"), url("${localPicture(seed, label)}")`;
export function Img({ src, alt = '', seed, className = '', ...rest }) {
  const onError = (e) => {
    const el = e.currentTarget; const step = Number(el.dataset.f || 0);
    if (step < 2) { el.dataset.f = '2'; el.src = localPicture(seed, alt); }
  };
  return <img className={className} src={src || localPicture(seed, alt)} alt={alt} loading="lazy" decoding="async" onError={onError} {...rest} />;
}
const unit = (u) => (u ? ` ${u}` : '');
const ago = (d) => { const s = (Date.now() - new Date(d).getTime()) / 1000; if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`; return `${Math.floor(s / 86400)}d ago`; };

function useCoords() {
  const [c, setC] = useState(() => { try { return JSON.parse(sessionStorage.getItem('tt_coords') || 'null'); } catch { return null; } });
  const [err, setErr] = useState('');
  const ask = () => {
    if (!navigator.geolocation) { setErr('Location is not available on this phone'); return; }
    navigator.geolocation.getCurrentPosition((p) => { const v = { lat: +p.coords.latitude.toFixed(4), lng: +p.coords.longitude.toFixed(4) }; setC(v); try { sessionStorage.setItem('tt_coords', JSON.stringify(v)); } catch { /* ignore */ } },
      () => setErr('Allow location to see what is near you'), { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 });
  };
  const clear = () => { setC(null); try { sessionStorage.removeItem('tt_coords'); } catch { /* ignore */ } };
  return { coords: c, ask, clear, err };
}
const qsOf = (o) => Object.entries(o).filter(([, v]) => v != null && v !== '').map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');

export function HubSwitch({ on }) {
  return <div className="hub-switch" role="navigation" aria-label="Explore">
    <Link to="/events" className={on === 'events' ? 'on' : ''}><Icon name="calendar" size={18} /> Events</Link>
    <Link to="/market" className={on === 'market' ? 'on' : ''}><Icon name="bag" size={18} /> Jamii Market</Link>
    <Link to="/profiles" className={on === 'profiles' ? 'on' : ''}><Icon name="users" size={18} /> Profiles</Link>
  </div>;
}
function CartBtn({ n }) {
  return <Link to="/market/cart" className="icon-btn cart-btn" aria-label={`Cart, ${n || 0} items`}><Icon name="cart" size={20} />{n > 0 && <span className="badge">{n > 9 ? '9+' : n}</span>}</Link>;
}

// ---------------------------------------------------------------- cards
export function ItemCard({ it, wide }) {
  const a = it.auction;
  return (
    <Link to={`/market/item/${it.id}`} className={`mk-card ${wide ? 'wide' : ''}`}>
      <div className="mk-img">
        <Img src={it.image} seed={it.id} alt="" />
        {a && <span className={`mk-badge ${a.status === 'live' ? 'live' : ''}`}><Icon name="gavel" size={12} /> {a.status === 'live' ? 'LIVE' : 'Soon'}</span>}
        {it.kind === 'rental' && <span className="mk-badge rent">For rent</span>}
        {it.kind === 'service' && <span className="mk-badge svc">Service</span>}
        {it.distance_km != null && <span className="mk-dist"><Icon name="pin" size={11} /> {it.distance_km < 1 ? `${Math.round(it.distance_km * 1000)} m` : `${it.distance_km} km`}</span>}
      </div>
      <div className="mk-body">
        {a ? <b className="mk-price">{kes(a.top_bid ?? a.start_price)}<small>{a.top_bid ? ` · ${a.bids} bids` : ' start'}</small></b>
          : <b className="mk-price">{kes(it.price)}<small>{unit(it.price_unit)}</small></b>}
        <span className="mk-title">{it.title}</span>
        {it.kind === 'rental' && it.attrs?.bedrooms != null && <span className="mk-meta">{Number(it.attrs.bedrooms) === 0 ? 'Bedsitter/studio' : `${it.attrs.bedrooms} bed`}{it.attrs.bathrooms ? ` · ${it.attrs.bathrooms} bath` : ''}</span>}
        {a && <span className="mk-meta">{a.status === 'live' ? <>Ends in <Countdown to={a.ends_at} compact done="ending" /></> : <>Opens in <Countdown to={a.starts_at} compact done="now" /></>}</span>}
        <span className="mk-shop">{nice(it.shop_name)}{it.shop_verified && <VerifiedTick size={12} title="Verified shop" />}</span>
      </div>
    </Link>
  );
}
function Row({ title, icon, more, items, wide }) {
  if (!items?.length) return null;
  return (
    <section className="mk-row">
      <div className="section-head"><h3>{icon && <Icon name={icon} size={18} />} {title}</h3>{more && <Link to={more} className="link small">See all</Link>}</div>
      <div className="mk-scroll">{items.map((it) => <ItemCard key={it.id} it={it} wide={wide} />)}</div>
    </section>
  );
}
function AdSlider({ ads }) {
  const ref = useRef(null); const [i, setI] = useState(0);
  useEffect(() => {
    if (!ads?.length) return undefined;
    const t = setInterval(() => { if (document.hidden || !ref.current) return; const n = (i + 1) % ads.length; ref.current.scrollTo({ left: n * ref.current.clientWidth, behavior: 'smooth' }); }, 4500);
    return () => clearInterval(t);
  }, [i, ads]);
  if (!ads?.length) return null;
  return (
    <div className="ad-wrap">
      <div className="ad-slider" ref={ref} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))} aria-label="Offers" role="region">
        {ads.map((a) => (
          <Link key={a.id} to={a.link || '/market'} className="ad-slide">
            <Img src={a.image_url} seed={a.id} alt="" />
            <div className="ad-text"><b>{a.title}</b>{a.subtitle && <span>{a.subtitle}</span>}</div>
          </Link>
        ))}
      </div>
      <div className="ad-dots" aria-hidden="true">{ads.map((a, k) => <span key={a.id} className={k === i ? 'on' : ''} />)}</div>
    </div>
  );
}

// ---------------------------------------------------------------- home
export function MarketHome() {
  const { coords, ask, clear, err: locErr } = useCoords();
  const [q, setQ] = useState('');
  const [typed, setTyped] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(typed.trim()), 300); return () => clearTimeout(t); }, [typed]);
  const d = useAsync(() => api(`/market/home?${qsOf(coords || {})}`), [coords?.lat, coords?.lng]);
  const s = useAsync(() => (q ? api(`/market/items?${qsOf({ q, ...(coords || {}), sort: coords ? 'near' : 'popular' })}`) : Promise.resolve(null)), [q, coords?.lat]);
  const h = d.data;
  return (
    <Page title="Jamii Market" subtitle="Buy and sell in Kenya" back="/" action={<CartBtn n={h?.cartCount} />}>
      <HubSwitch on="market" />
      <div className="mk-search pin-top">
        <div className="search-row with-ico grow"><Icon name="search" size={18} /><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search products, shops, fundis, houses…" aria-label="Search Jamii Market" /></div>
        <button className={`chip near ${coords ? 'on' : ''}`} onClick={coords ? clear : ask} aria-pressed={!!coords}><Icon name="pin" size={16} /> Near me</button>
      </div>
      {locErr && !coords && <p className="small muted">{locErr}</p>}
      {q ? (
        <section className="stack">
          {s.loading && <p className="muted small">Searching…</p>}
          {(s.data?.shops || []).length > 0 && <div className="mk-shops-row">{s.data.shops.map((x) => <Link key={x.id} to={`/market/shop/${x.id}`} className="mk-shop-chip"><Img src={x.logo_url} seed={x.id} alt="" /><span>{x.name}</span></Link>)}</div>}
          <div className="mk-grid">{(s.data?.items || []).map((it) => <ItemCard key={it.id} it={it} />)}</div>
          {s.data && !s.data.items.length && !s.data.shops.length && <div className="empty-card"><Icon name="search" size={28} /><b>Nothing found for “{q}”</b><span className="small muted">Try another word.</span></div>}
        </section>
      ) : <>
        {d.error && <Alert>{d.error}</Alert>}
        {!h && !d.error && <div className="mk-skeleton" aria-hidden="true"><span /><span /><span /></div>}
        {h && <>
          <AdSlider ads={h.ads} />
          <div className="mk-feat">
            <Link to="/market/auctions" className="mk-feat-card auc"><span className="mk-feat-ico"><Icon name="gavel" size={22} /></span><b>Auctions</b><small>{h.auctions?.length ? `${h.auctions.length} live now` : 'Bid & win'}</small></Link>
            <Link to="/market/browse?kind=rental" className="mk-feat-card hou"><span className="mk-feat-ico"><Icon name="house" size={22} /></span><b>Houses</b><small>Rent · buy · land</small></Link>
            <Link to="/market/browse?kind=service" className="mk-feat-card pro"><span className="mk-feat-ico"><Icon name="wrench" size={22} /></span><b>Fundis & pros</b><small>Hire near you</small></Link>
          </div>
          <div className="mk-cats2" role="list" aria-label="Categories">
            {Object.entries(ITEM_CAT).filter(([k]) => !['houses', 'services', 'professionals'].includes(k)).map(([k, v]) => (
              <Link key={k} to={`/market/browse?category=${k}`} className="mk-cat2" role="listitem" style={{ '--c1': (CAT_TONE[k] || CAT_TONE.other)[0], '--c2': (CAT_TONE[k] || CAT_TONE.other)[1] }}>
                <span className="mk-cat2-ico"><Icon name={CAT_ICON[k] || 'grid'} size={22} /></span><span className="mk-cat2-t">{v}</span>
              </Link>
            ))}
            <Link to="/market/browse" className="mk-cat2 all" role="listitem"><span className="mk-cat2-ico"><Icon name="apps" size={22} /></span><span className="mk-cat2-t">All</span></Link>
          </div>
          <div className="trust-strip"><Icon name="verified" size={20} /><span><b>Jamii checks a shop before it may sell.</b> Shops marked (demo) are examples. Auction money is held until you confirm.</span></div>
          {h.forYou?.length > 0 && <Row title="For you" icon="sparkle" more="/market/browse?followed=1" items={h.forYou} />}
          <Row title="Live auctions" icon="gavel" more="/market/auctions" items={h.auctions} wide />
          {coords && <Row title="Near you" icon="pin" more="/market/browse?sort=near" items={h.near} />}
          <Row title="Trending now" icon="fire" more="/market/browse?sort=trending" items={h.trending} />
          <Row title="Your trusted shops" icon="heart" more="/market/browse?followed=1" items={h.yours} />
          <Row title="New in" icon="sparkle" more="/market/browse?sort=new" items={h.fresh} />
          <Row title="Find professionals & fundis" icon="briefcase" more="/market/browse?kind=service" items={h.services} />
          <Row title={coords ? 'Houses for rent near you' : 'Houses for rent'} icon="house" more="/market/browse?kind=rental&sort=near" items={h.rentals} wide />
          <Row title="Most popular" icon="star" more="/market/browse?sort=popular" items={h.popular} />
          <Row title="Upcoming auctions" icon="clock" more="/market/auctions?tab=scheduled" items={h.upcoming} />
          {h.shops?.length > 0 && <section className="mk-row">
            <div className="section-head"><h3><Icon name="verified" size={18} /> Shops you can buy from</h3></div>
            <div className="mk-scroll">{h.shops.map((x) => (
              <Link key={x.id} to={`/market/shop/${x.id}`} className="shop-card">
                <div className="shop-cover"><Img src={x.cover_url} seed={'c' + x.id} alt="" /></div>
                <Img className="shop-logo" src={x.logo_url} seed={x.id} alt="" />
                <b>{x.name} <VerifiedTick size={13} title="Verified shop" /></b>
                <span className="small muted">{SHOP_CAT[x.category] || x.category}{x.area ? ` · ${x.area}` : ''}</span>
                <span className="small">{x.items} items · {x.followers} followers</span>
              </Link>
            ))}</div>
          </section>}
          <Link to="/market/my" className="sell-cta"><Icon name="store" size={26} /><span className="grow"><b>Sell on Jamii Market</b><span>Open your shop, add inventory, get verified.</span></span><Icon name="chevron" size={18} /></Link>
          <Link to="/market/orders" className="sell-cta esc"><Icon name="shield" size={24} /><span className="grow"><b>My orders · escrow</b><span>Money held safely until you say “received”.</span></span><Icon name="chevron" size={18} /></Link>
          <Link to="/market/ads" className="sell-cta"><Icon name="megaphone" size={24} /><span className="grow"><b>Adverts and offers</b><span>Every advert on Jamii in one place.</span></span><Icon name="chevron" size={18} /></Link>
          <AdSlot place="market" n={2} />
          <Feed endpoint="/feed/market" title="Picked for you" grid />
        </>}
      </>}
      <Link to="/market/my" className="fab" aria-label="Sell something"><Icon name="plus" size={26} /></Link>
    </Page>
  );
}

// ---------------------------------------------------------------- browse
export function MarketBrowse() {
  const [sp, setSp] = useSearchParams();
  const { coords, ask } = useCoords();
  const kind = sp.get('kind') || ''; const category = sp.get('category') || ''; const sort = sp.get('sort') || 'new'; const followed = sp.get('followed') || '';
  const [q, setQ] = useState(sp.get('q') || '');
  const d = useAsync(() => api(`/market/items?${qsOf({ kind, category, sort, followed, q, ...(coords || {}) })}`), [kind, category, sort, followed, q, coords?.lat]);
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const title = kind === 'rental' ? 'Houses for rent' : kind === 'service' ? 'Professionals & fundis' : category ? ITEM_CAT[category] : followed ? 'Your trusted shops' : 'Jamii Market';
  return (
    <Page title={title} subtitle="Jamii Market" back="/market">
      <div className="search-row with-ico pin-top"><Icon name="search" size={18} /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" aria-label="Search" /></div>
      <div className="chips scroll nowrap">
        {[['new', 'Newest'], ['trending', 'Trending'], ['popular', 'Popular'], ['near', 'Near me'], ['price_asc', 'Price ↑'], ['price_desc', 'Price ↓']].map(([k, v]) => (
          <button key={k} className={`chip ${sort === k ? 'on' : ''}`} onClick={() => { if (k === 'near' && !coords) ask(); set('sort', k); }}>{v}</button>
        ))}
      </div>
      {!kind && <div className="chips scroll nowrap">{[['', 'All'], ...Object.entries(ITEM_CAT)].map(([k, v]) => <button key={k || 'all'} className={`chip ${category === k ? 'on' : ''}`} onClick={() => set('category', k)}>{v}</button>)}</div>}
      {d.error && <Alert>{d.error}</Alert>}
      <div className="mk-grid">{(d.data?.items || []).map((it) => <ItemCard key={it.id} it={it} />)}</div>
      {d.data && !d.data.items.length && <div className="empty-card"><Icon name="bag" size={28} /><b>Nothing here yet</b></div>}
    </Page>
  );
}

// ---------------------------------------------------------------- item page
export function ItemPage() {
  const { id } = useParams(); const nav = useNavigate();
  const d = useAsync(() => api(`/market/items/${id}`), [id]);
  const [qty, setQty] = useState(1); const [bid, setBid] = useState(''); const [note, setNote] = useState('');
  const [msg, setMsg] = useState({}); const [busy, setBusy] = useState(''); const [img, setImg] = useState(0);
  const [saved, setSaved] = useState(null); const [pick, setPick] = useState({});
  const it = d.data?.item; const shop = d.data?.shop; const a = it?.auction;
  useEffect(() => { if (a?.next_min && !bid) setBid(String(a.next_min)); }, [a?.next_min]);
  useEffect(() => { if (a?.status === 'live') { const t = setInterval(() => { if (!document.hidden) d.reload(); }, 15000); return () => clearInterval(t); } return undefined; }, [a?.status]);
  if (!it) return <Page title="Item" back="/market">{d.error ? <Alert>{d.error}</Alert> : <div className="mk-skeleton" aria-hidden="true"><span /></div>}</Page>;
  const act = async (k, fn) => { setBusy(k); setMsg({}); try { const out = await fn(); if (out) setMsg({ ok: out }); } catch (x) { setMsg({ err: x.message }); feedback(false); } finally { setBusy(''); } };
  const addCart = (go) => act(go ? 'buy' : 'cart', async () => { const want = it.options || [], open = want.find((o) => !pick[o.name]); if (open) throw new Error(`Choose ${open.name.toLowerCase()} first`); await api('/market/cart', { method: 'POST', body: { itemId: it.id, qty, ...(want.length ? { choice: want.map((o) => `${o.name}: ${pick[o.name]}`).join(', ') } : {}) } }); feedback(true); if (go) { nav('/market/cart'); return null; } return 'Added to cart ✓'; });
  const message = () => act('msg', async () => { const r = await api('/chat/direct', { method: 'POST', body: { userId: shop.owner_user_id } }); nav(`/chat/${r.id}`); return null; });
  const share = async () => { const url = `${window.location.origin}/market/item/${it.id}`; try { if (navigator.share) await navigator.share({ title: it.title, url }); else { await navigator.clipboard.writeText(url); setMsg({ ok: 'Link copied' }); } } catch { /* cancelled */ } };
  const isSaved = saved ?? d.data.saved;
  const images = it.images?.length ? it.images : [null];
  return (
    <Page title={it.title} subtitle={nice(shop.name)} back={-1} action={<><button className="icon-btn" onClick={share} aria-label="Share"><Icon name="share" size={20} /></button><CartBtn /></>}>
      <div className="gallery">
        <div className="gallery-track" onScroll={(e) => setImg(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}>
          {images.map((src, k) => <Img key={k} src={src} seed={it.id + k} alt={k === 0 ? it.title : ''} />)}
        </div>
        {images.length > 1 && <div className="ad-dots">{images.map((_, k) => <span key={k} className={k === img ? 'on' : ''} />)}</div>}
        <button className={`save-btn ${isSaved ? 'on' : ''}`} aria-label={isSaved ? 'Unsave' : 'Save'} onClick={() => act('save', async () => { const r = await api(`/market/items/${it.id}/save`, { method: 'POST' }); setSaved(r.saved); return null; })}><Icon name="heart" size={20} /></button>
      </div>
      <section className="card stack">
        {a ? <b className="item-price">{kes(a.top_bid ?? a.start_price)} <small>{a.top_bid ? `top bid · ${a.bids} bids` : 'starting price'}</small></b>
          : <b className="item-price">{kes(it.price)}<small>{unit(it.price_unit)}</small></b>}
        <h2 className="item-title">{it.title}</h2>
        <div className="item-tags">
          <span className="tag">{ITEM_CAT[it.category] || it.category}</span>
          {it.condition && <span className="tag">{it.condition}</span>}
          {it.area && <span className="tag"><Icon name="pin" size={12} /> {it.area}</span>}
          {it.kind === 'product' && it.stock != null && <span className={`tag ${it.stock <= 3 ? 'warn' : ''}`}>{it.stock > 0 ? `${it.stock} in stock` : 'Sold out'}</span>}
          <span className="tag muted">{it.views} views · {ago(it.created_at)}</span>
        </div>
        {Object.keys(it.attrs || {}).length > 0 && <dl className="attrs">{Object.entries(it.attrs).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl>}
      </section>

      {a && <AuctionBox a={a} shop={shop} myBid={d.data.myBid} bids={d.data.bids} hasWallet={d.data.hasWallet} bid={bid} setBid={setBid} note={note} setNote={setNote} busy={busy}
        act={act} reload={d.reload} />}

      <Link to={`/market/shop/${shop.id}`} className="card shop-row">
        <Img className="shop-logo sm" src={shop.logo_url} seed={shop.id} alt="" />
        <div className="grow"><b>{nice(shop.name)} {shop.verified && <VerifiedTick size={14} title="Verified shop" />}</b><span className="small muted">{shop.area || 'Kenya'} · {shop.followers} followers</span></div>
        <Icon name="chevron" size={18} />
      </Link>
      {it.description && <section className="card"><p className="pre">{it.description}</p></section>}
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>

      {it.example && <Alert kind="info">{a ? 'This is an example auction. Nobody can bid.' : 'This is an example, to show how a real one looks. It cannot be bought or booked.'}</Alert>}
      {!a && !shop.mine && !it.example && (it.options || []).map((o) => <Field key={o.name} label={o.name}><div className="chips" role="radiogroup" aria-label={o.name}>{o.values.map((v) => <button key={v} type="button" role="radio" aria-checked={pick[o.name] === v} className={`chip ${pick[o.name] === v ? 'on' : ''}`} onClick={() => setPick({ ...pick, [o.name]: v })}>{v}</button>)}</div></Field>)}

      {!a && !shop.mine && !it.example && it.status === 'active' && (
        <div className="buy-bar">
          {it.kind === 'product' && <div className="qty"><button aria-label="Less" onClick={() => setQty(Math.max(1, qty - 1))}>−</button><span aria-live="polite">{qty}</span><button aria-label="More" onClick={() => setQty(Math.min(99, it.stock ?? 99, qty + 1))}>+</button></div>}
          {it.kind === 'product' ? <>
            <Btn variant="ghost" loading={busy === 'cart'} onClick={() => addCart(false)}><Icon name="cart" size={18} /></Btn>
            <Btn className="grow" loading={busy === 'buy'} onClick={() => addCart(true)}>Buy now</Btn>
          </> : <>
            {shop.phone && <a className="btn btn-ghost" href={`tel:+${shop.phone}`}><Icon name="tap" size={18} /> Call</a>}
            <Btn className="grow" loading={busy === 'msg'} onClick={message}><Icon name="chat" size={18} /> {it.kind === 'rental' ? 'Ask to view' : 'Book / ask'}</Btn>
          </>}
        </div>
      )}
      {!shop.mine && !a && !it.example && it.kind === 'product' && <button className="link center" onClick={message}>Message the seller</button>}
      {shop.mine && <Link className="btn btn-ghost" to={`/market/my/${shop.id}`}>Manage in my shop</Link>}
      <Engage kind="item" id={it.id} name={it.title} endorseLabel="Endorse" shareText={`${it.title} — ${it.kind === 'auction' ? 'auction' : kes(it.price)} on Jamii Market`} commentsTitle="Questions & answers" />
      <ItemQuestions itemId={it.id} />
      {d.data.more.length > 0 && <Row title={`More from ${nice(shop.name)}`} items={d.data.more} />}
    </Page>
  );
}

function AuctionBox({ a, shop, myBid, bids, hasWallet, bid, setBid, note, setNote, busy, act, reload }) {
  const amount = Number(bid) || 0;
  const hold = Math.ceil(amount * a.hold_pct / 100);
  const place = () => act('bid', async () => { const r = await api(`/market/auctions/${a.id}/bid`, { method: 'POST', body: { amount } }); feedback(true); reload(); setBid(String(r.nextMin)); return `Bid placed ✓ ${kes(r.held)} held in Jamii escrow${r.extended ? ' · auction extended 2 min' : ''}`; });
  return (
    <section className="card auction-box stack">
      <div className="row between"><b><Icon name="gavel" size={18} /> Auction</b>
        {a.status === 'live' ? <span className="status-pill live">LIVE</span> : <span className="status-pill">{({ scheduled: 'Opens soon', pending_fee: 'Waiting for listing fee', awaiting_payment: 'Waiting for winner', in_escrow: 'In Jamii escrow', released: 'Completed', refunded: 'Refunded', cancelled: 'Cancelled', ended_no_bids: 'Ended — no bids' })[a.status] || a.status}</span>}</div>
      {a.status === 'live' && <><span className="small muted">Ends in</span><Countdown to={a.ends_at} done="Ending…" /></>}
      {a.status === 'scheduled' && <><span className="small muted">Bidding opens in</span><Countdown to={a.starts_at} done="Opening…" /></>}
      <div className="auction-facts"><span>Start <b>{kes(a.start_price)}</b></span><span>Raise by <b>{a.raise_pct}%</b>+</span><span>Hold <b>{a.hold_pct}%</b></span></div>
      {a.status === 'live' && !shop.mine && <>
        {a.top_is_me && <Alert kind="ok">You're the top bidder 🎉</Alert>}
        {!hasWallet ? <Alert kind="info">Bids are held in Jamii escrow — <Link className="link" to="/wallet">open your Jamii Wallet</Link> to bid.</Alert> : <>
          <div className="row gap"><input type="number" inputMode="numeric" aria-label="Your bid" value={bid} onChange={(e) => setBid(e.target.value)} min={a.next_min} /><Btn loading={busy === 'bid'} disabled={amount < a.next_min} onClick={place}>Bid</Btn></div>
          <div className="chips">{[0, 5, 10].map((p) => { const v = Math.ceil(a.next_min * (1 + p / 100)); return <button key={p} className="chip" onClick={() => setBid(String(v))}>{kes(v)}</button>; })}</div>
          <p className="small muted">Minimum {kes(a.next_min)}. We hold {kes(hold)} ({a.hold_pct}%) of your bid in Jamii escrow — given back at once if someone outbids you.</p>
        </>}
      </>}
      {a.winner_is_me && a.status === 'awaiting_payment' && <>
        <Alert kind="info">You won! Pay the balance from your Jamii Wallet into escrow within 24 h.</Alert>
        <Btn loading={busy === 'bal'} onClick={() => act('bal', async () => { await api(`/market/auctions/${a.id}/pay-balance`, { method: 'POST' }); reload(); return 'Paid into Jamii escrow ✓'; })}>Pay balance</Btn>
      </>}
      {a.winner_is_me && a.status === 'in_escrow' && <>
        <Alert kind="ok">{kes(a.escrow_amount)} is safe in Jamii escrow. When the item reaches you, tap Received. If it's not as described, Reject to get your money back.</Alert>
        <p className="small muted">Answer within <Countdown to={a.escrow_until} compact done="now" /> — after that the money goes to the auctioneer.</p>
        <Btn loading={busy === 'rcv'} onClick={() => window.confirm('Confirm you received the item? The money will go to the auctioneer.') && act('rcv', async () => { await api(`/market/auctions/${a.id}/decide`, { method: 'POST', body: { decision: 'received' } }); reload(); return 'Thank you — money released to the auctioneer'; })}>Received ✓</Btn>
        <Field label="Problem? Say why, then reject"><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. not as described" /></Field>
        <Btn variant="danger-soft" disabled={!note.trim()} loading={busy === 'rej'} onClick={() => act('rej', async () => { await api(`/market/auctions/${a.id}/decide`, { method: 'POST', body: { decision: 'rejected', note } }); reload(); return 'Rejected — refunded to your wallet'; })}>Reject & refund</Btn>
      </>}
      {shop.mine && a.status === 'pending_fee' && <Btn variant="ghost" loading={busy === 'fee'} onClick={() => act('fee', async () => { await api(`/market/auctions/${a.id}/fee-retry`, { method: 'POST' }); return `Check your phone to pay the ${kes(a.fee_amount)} listing fee`; })}>Pay listing fee ({kes(a.fee_amount)})</Btn>}
      {myBid && !a.winner_is_me && <p className="small muted">Your best bid {kes(myBid.amount)} · hold {myBid.status === 'held' ? `${kes(myBid.hold_amount)} held` : 'given back'}</p>}
      {bids.length > 0 && <details><summary>{bids.length} bids</summary><div className="stack small">{bids.map((b, k) => <div key={k} className="row between"><span>{b.mine ? 'You' : b.bidder}</span><b>{kes(b.amount)}</b><span className="muted">{ago(b.created_at)}</span></div>)}</div></details>}
      <p className="small muted"><Icon name="shield" size={13} /> Money goes from the buyer into escrow, and to the auctioneer's Jamii Wallet when you confirm.</p>
    </section>
  );
}

// ---------------------------------------------------------------- auctions list
export function Auctions() {
  const [sp] = useSearchParams();
  const [tab, setTab] = useState(sp.get('tab') || 'live');
  const d = useAsync(() => (tab === 'mine' ? api('/market/auctions/mine') : api(`/market/auctions?tab=${tab}`)), [tab]);
  return (
    <Page title="Auctions" subtitle="Jamii Market" back="/market">
      <div className="trust-strip"><Icon name="shield" size={20} /><span>Verified auctioneers only. You need {25}% of your bid in your Jamii Wallet; it's held in escrow and given back if you're outbid.</span></div>
      <div className="tabs" role="tablist">{[['live', 'Live now'], ['scheduled', 'Upcoming'], ['mine', 'My bids']].map(([k, v]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v}</button>)}</div>
      {d.error && <Alert>{d.error}</Alert>}
      {tab === 'mine' ? <div className="stack">{(d.data?.items || []).map((x) => (
        <Link key={x.id} to={`/market/item/${x.item_id}`} className="card shop-row"><Img className="shop-logo sm" src={x.image} seed={x.item_id} alt="" />
          <div className="grow"><b>{x.title}</b><span className="small muted">My bid {kes(x.my_bid)} · top {kes(x.top_bid)}</span></div>
          <span className={`status-pill ${x.won || x.leading ? 'ok' : ''}`}>{x.won ? (x.status === 'in_escrow' ? 'Won · confirm' : x.status === 'awaiting_payment' ? 'Won · pay' : 'Won') : x.leading && x.status === 'live' ? 'Leading' : x.status === 'live' ? 'Outbid' : x.status}</span></Link>
      ))}{d.data && !d.data.items.length && <p className="muted center">No bids yet.</p>}</div>
        : <div className="mk-grid">{(d.data?.items || []).map((it) => <ItemCard key={it.id} it={it} />)}</div>}
      {tab !== 'mine' && d.data && !d.data.items.length && <div className="empty-card"><Icon name="gavel" size={28} /><b>No auctions here right now</b></div>}
    </Page>
  );
}

// ---------------------------------------------------------------- shop page
export function ShopPage() {
  const { id } = useParams(); const nav = useNavigate();
  const d = useAsync(() => api(`/market/shops/${id}`), [id]);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const s = d.data?.shop;
  if (!s) return <Page title="Shop" back="/market">{d.error ? <Alert>{d.error}</Alert> : <div className="mk-skeleton" aria-hidden="true"><span /></div>}</Page>;
  const go = async (k, fn) => { setBusy(k); setErr(''); try { await fn(); } catch (x) { setErr(x.message); } finally { setBusy(''); } };
  return (
    <Page title={nice(s.name)} subtitle="Jamii Market" back={-1}>
      <div className="shop-hero"><Img src={s.cover_url} seed={'c' + s.id} alt="" /><Img className="shop-logo lg" src={s.logo_url} seed={s.id} alt="" /></div>
      <section className="card stack center">
        <h2>{nice(s.name)} {s.verified && <VerifiedTick size={18} title="Verified by Jamii" />}</h2>
        <span className="small muted">{SHOP_CAT[s.category] || s.category}{s.area ? ` · ${s.area}` : ''}</span>
        <div className="ev-stats"><span><b>{d.data.items.length}</b> items</span><span><b>{s.followers}</b> followers</span><span><b>{d.data.jobs.length}</b> jobs</span></div>
        {!s.mine ? <div className="row gap center-row">
          <Btn variant="ghost" loading={busy === 'm'} onClick={() => go('m', async () => { const r = await api('/chat/direct', { method: 'POST', body: { userId: s.owner_user_id } }); nav(`/chat/${r.id}`); })}><Icon name="chat" size={18} /> Message</Btn>
          {s.phone && <a className="btn btn-ghost" href={`tel:+${s.phone}`} aria-label="Call"><Icon name="tap" size={18} /></a>}
        </div> : <Link className="btn btn-primary" to={`/market/my/${s.id}`}>Manage my shop</Link>}
        {s.about && <p className="pre small">{s.about}</p>}
      </section>
      <LeaderBadges kind="shop" id={s.id} />
      <Engage kind="shop" id={s.id} name={s.name} endorseLabel="Endorse" shareText={`${s.name} on Jamii Market — verified by Jamii`} comments={false} />
      <Alert>{err}</Alert>
      {d.data.jobs.length > 0 && <section className="card stack"><b><Icon name="briefcase" size={16} /> Hiring</b>{d.data.jobs.map((j) => <Link key={j.id} to={`/jobs/${j.id}`} className="row between"><span>{j.title}</span><span className="small muted">{j.location}</span></Link>)}</section>}
      {d.data.endorsed.length > 0 && <section className="card stack"><b><Icon name="verified" size={16} /> People {s.name} trusts</b><div className="chips">{d.data.endorsed.map((e) => <Link key={e.user_id} to={`/profiles/${e.user_id}`} className="chip">{e.name}</Link>)}</div></section>}
      <div className="mk-grid">{d.data.items.map((it) => <ItemCard key={it.id} it={it} />)}</div>
      <Comments kind="shop" id={s.id} title="Reviews" />
    </Page>
  );
}

// ---------------------------------------------------------------- cart
export function Cart() {
  const d = useAsync(() => api('/market/cart'), []);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [paid, setPaid] = useState(null);
  const setQty = async (id, qty, choice) => { setBusy(id); try { await api('/market/cart', { method: 'POST', body: { itemId: id, qty, set: true, choice } }); d.reload(); } catch (x) { setErr(x.message); } finally { setBusy(''); } };
  if (paid) return (
    <Page title="Paid into escrow" back="/market">
      <section className="card stack center">
        <span className="big-check"><Icon name="shield" size={34} /></span>
        <h2>Money held safely</h2>
        <p className="muted">{paid.note}</p>
        {paid.orders.map((o) => <Link key={o.id} to={`/market/orders/${o.id}`} className="order-row"><div className="grow"><b>{o.shop?.name || 'Order'} · {o.ref}</b><span className="small muted">Delivery code {o.deliveryCode}</span></div><b>{kes(o.total)}</b></Link>)}
        <Link className="btn btn-primary" to="/market/orders">Track my orders</Link>
      </section>
    </Page>
  );
  const lines = d.data?.lines || [];
  const byShop = lines.reduce((m, l) => ((m[l.shop_name] ||= []).push(l), m), {});
  return (
    <Page title="Cart" subtitle="Jamii Market" back="/market">
      {d.error && <Alert>{d.error}</Alert>}
      {Object.entries(byShop).map(([shopName, ls]) => (
        <section key={shopName} className="card stack">
          <b><Icon name="store" size={16} /> {shopName}</b>
          {ls.map((l) => (
            <div key={`${l.id}${l.choice || ''}`} className={`cart-line ${l.ok ? '' : 'bad'}`}>
              <Img className="cart-img" src={l.image} seed={l.id} alt="" />
              <div className="grow"><Link to={`/market/item/${l.id}`}><b>{l.title}</b></Link><span className="small muted">{kes(l.price)}{l.choice ? ` · ${l.choice}` : ''}{l.ok ? '' : ' · not available'}</span></div>
              <div className="qty sm"><button aria-label="Less" disabled={busy === l.id} onClick={() => setQty(l.id, l.qty - 1, l.choice)}>{l.qty === 1 ? '×' : '−'}</button><span>{l.qty}</span><button aria-label="More" disabled={busy === l.id} onClick={() => setQty(l.id, l.qty + 1, l.choice)}>+</button></div>
            </div>
          ))}
        </section>
      ))}
      {d.data && !lines.length && <div className="empty-card"><Icon name="cart" size={28} /><b>Your cart is empty</b><Link className="btn btn-primary" to="/market">Shop now</Link></div>}
      {lines.length > 0 && <EscrowCheckout total={d.data.total + Object.values(byShop).reduce((n, ls) => n + (ls.find((l) => l.ok)?.delivery_fee || 0), 0)} onDone={setPaid} />}
      <Alert>{err}</Alert>
    </Page>
  );
}

// ---------------------------------------------------------------- my shops (sell)
const blankShop = { name: '', category: 'shop', area: '', about: '', logoUrl: '', coverUrl: '', phone: '', email: '', lat: null, lng: null };
export function MyShops() {
  const nav = useNavigate();
  const d = useAsync(() => api('/market/my/shops'), []);
  const [f, setF] = useState(blankShop); const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const loc = () => navigator.geolocation?.getCurrentPosition((p) => setF((x) => ({ ...x, lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) })), () => setErr('Allow location to pin your shop'));
  const create = async () => { setBusy(true); setErr(''); try { const r = await api('/market/shops', { method: 'POST', body: f }); nav(`/market/my/${r.shop.id}`); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  const shops = d.data?.shops || [];
  return (
    <Page title="My shops" subtitle="Sell on Jamii Market" back="/market">
      {shops.map((s) => (
        <Link key={s.id} to={`/market/my/${s.id}`} className="card shop-row">
          <Img className="shop-logo sm" src={s.logo_url} seed={s.id} alt="" />
          <div className="grow"><b>{s.name}</b><span className="small muted">{SHOP_CAT[s.category]} · {s.items} items</span></div>
          <span className={`status-pill ${s.status === 'verified' ? 'ok' : s.status === 'pending' ? 'wait' : 'bad'}`}>{s.status === 'verified' ? 'Verified ✓' : s.status === 'pending' ? 'Waiting for verification' : s.status}</span>
        </Link>
      ))}
      {!open ? <Btn className="btn-lg" onClick={() => setOpen(true)}><Icon name="plus" size={18} /> {shops.length ? 'Open another shop' : 'Open my shop'}</Btn> : (
        <section className="card stack">
          <h3>Open a shop</h3>
          <p className="small muted">Products, services, houses for rent or auctions. Jamii checks and verifies every shop before it shows to buyers — you can add inventory while you wait.</p>
          <Field label="Shop / business name"><input value={f.name} onChange={set('name')} /></Field>
          <Field label="Category"><select value={f.category} onChange={set('category')}>{Object.entries(SHOP_CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Area / town"><input value={f.area} onChange={set('area')} placeholder="e.g. Westlands, Nairobi" /></Field>
          <Btn variant="ghost" onClick={loc}><Icon name="pin" size={16} /> {f.lat ? `Pinned ✓ (${f.lat}, ${f.lng})` : 'Pin my location (for “near me”)'}</Btn>
          <Field label="About"><textarea rows={3} value={f.about} onChange={set('about')} /></Field>
          <Field label="Logo picture link (https://…)"><input value={f.logoUrl} onChange={set('logoUrl')} placeholder="https://…" /></Field>
          <Field label="Cover picture link (https://…)"><input value={f.coverUrl} onChange={set('coverUrl')} placeholder="https://…" /></Field>
          <div className="row gap"><Field label="Shop phone"><input inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="Your number" /></Field><Field label="Email"><input type="email" value={f.email} onChange={set('email')} /></Field></div>
          <Alert>{err}</Alert>
          <Btn loading={busy} disabled={f.name.trim().length < 2} onClick={create}>Submit for verification</Btn>
        </section>
      )}
    </Page>
  );
}

const blankItem = { kind: 'product', title: '', category: 'other', price: '', priceUnit: '', stock: '', condition: '', images: '', description: '', bedrooms: '', bathrooms: '' };
export function ShopManage() {
  const { id } = useParams();
  const d = useAsync(() => api(`/market/shops/${id}/inventory`), [id]);
  const meta = useAsync(() => api('/market/my/shops'), []);
  const [tab, setTab] = useState('items');
  const [msg, setMsg] = useState({}); const [busy, setBusy] = useState('');
  const s = d.data?.shop;
  const act = async (k, fn) => { setBusy(k); setMsg({}); try { const out = await fn(); if (out) setMsg({ ok: out }); d.reload(); } catch (x) { setMsg({ err: x.message }); } finally { setBusy(''); } };
  if (!s) return <Page title="My shop" back="/market/my">{d.error && <Alert>{d.error}</Alert>}</Page>;
  const tabs = [['items', 'Inventory'], ['add', 'Add item'], ['auction', 'Auction'], ['orders', 'Orders'], ['jobs', 'Jobs']];
  return (
    <Page title={s.name} subtitle="My shop" back="/market/my" action={<Link className="icon-btn" to={`/market/shop/${s.id}`} aria-label="View shop"><Icon name="eye" size={20} /></Link>}>
      {s.status === 'pending' && <Alert kind="info">Waiting for Jamii to verify your shop. Add your inventory now — it goes live the moment you're verified.</Alert>}
      {s.status === 'verified' && <div className="trust-strip"><Icon name="verified" size={20} /><span><b>Verified shop.</b> Your items show on Jamii Market.</span></div>}
      {['rejected', 'suspended'].includes(s.status) && <Alert>Your shop was {s.status}{s.review_note ? `: ${s.review_note}` : ''}.</Alert>}
      <div className="ev-stats card"><span><b>{d.data.items.filter((i) => i.status === 'active').length}</b> live</span><span><b>{d.data.lowStock}</b> low stock</span><span><b>{d.data.orders.length}</b> orders</span><span><b>{d.data.items.reduce((t, i) => t + i.views, 0)}</b> views</span></div>
      <div className="tabs scroll" role="tablist">{tabs.map(([k, v]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v}</button>)}</div>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      {tab === 'items' && <div className="stack">
        {d.data.items.map((it) => (
          <div key={it.id} className="card inv-row">
            <Img className="cart-img" src={it.image} seed={it.id} alt="" />
            <div className="grow"><Link to={`/market/item/${it.id}`}><b>{it.title}</b></Link><span className="small muted">{kes(it.price)}{unit(it.price_unit)} · {it.kind}{it.auction ? ` · ${it.auction.status}` : ''} · {it.views} views · {it.sold} sold</span></div>
            {it.kind === 'product' && <div className="qty sm" aria-label="Stock"><button aria-label="Less stock" onClick={() => act(it.id, () => api(`/market/items/${it.id}`, { method: 'PATCH', body: { stock: Math.max(0, (it.stock || 0) - 1) } }))}>−</button><span>{it.stock ?? '∞'}</span><button aria-label="More stock" onClick={() => act(it.id, () => api(`/market/items/${it.id}`, { method: 'PATCH', body: { stock: (it.stock || 0) + 1 } }))}>+</button></div>}
            {!it.auction && <button className="link small" onClick={() => act(it.id, () => api(`/market/items/${it.id}`, { method: 'PATCH', body: { status: it.status === 'hidden' ? 'active' : 'hidden' } }))}>{it.status === 'hidden' ? 'Show' : 'Hide'}</button>}
          </div>
        ))}
        {!d.data.items.length && <div className="empty-card"><Icon name="tag" size={28} /><b>No inventory yet</b><Btn onClick={() => setTab('add')}>Add your first item</Btn></div>}
      </div>}
      {tab === 'add' && <ItemForm shop={s} cats={meta.data?.itemCategories} onDone={(t) => { setMsg({ ok: t }); setTab('items'); d.reload(); }} />}
      {tab === 'auction' && (s.auctioneer_status === 'verified' && s.status === 'verified'
        ? <AuctionForm shop={s} fee={meta.data?.listingFee} hasWallet={meta.data?.hasWallet} onDone={(t) => { setMsg({ ok: t }); setTab('items'); d.reload(); }} />
        : <section className="card stack"><h3><Icon name="gavel" size={18} /> Sell by auction</h3>
          <p className="small muted">Only auctioneers verified by Jamii can list. Each item pays a listing fee for a 24-hour auction. Bidders must hold 25% of their bid in Jamii escrow; the winning money stays in escrow until the buyer confirms.</p>
          {s.auctioneer_status === 'pending' ? <span className="status-pill wait">Auctioneer request is being checked</span>
            : <Btn loading={busy === 'au'} onClick={() => act('au', async () => { await api(`/market/shops/${s.id}/auctioneer`, { method: 'POST' }); return 'Request sent — the owner will verify you'; })}>Ask to become a verified auctioneer</Btn>}
        </section>)}
      {tab === 'orders' && <div className="stack">{d.data.orders.map((o) => <div key={o.id + o.line.itemId} className="card row between"><div><b>{o.line.qty}× {o.line.title}</b><div className="small muted">{o.buyer} · {new Date(o.created_at).toLocaleString('en-KE')}</div></div><span className="status-pill wait">{o.status === 'simulated' ? 'test order' : o.status}</span></div>)}{!d.data.orders.length && <p className="muted center">No orders yet.</p>}</div>}
      {tab === 'jobs' && <JobForm shop={s} onDone={(t) => setMsg({ ok: t })} />}
    </Page>
  );
}

function ItemForm({ shop, cats, onDone }) {
  const [f, setF] = useState({ ...blankItem, kind: shop.category === 'real_estate' ? 'rental' : ['services', 'professional'].includes(shop.category) ? 'service' : 'product' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const images = useMemo(() => f.images.split(/\s+/).map((x) => x.trim()).filter(Boolean), [f.images]);
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const attrs = {}; if (f.kind === 'rental') { if (f.bedrooms !== '') attrs.bedrooms = Number(f.bedrooms); if (f.bathrooms !== '') attrs.bathrooms = Number(f.bathrooms); }
      const r = await api(`/market/shops/${shop.id}/items`, { method: 'POST', body: { kind: f.kind, title: f.title, category: f.category, price: Number(f.price), priceUnit: f.priceUnit, stock: f.kind === 'product' && f.stock !== '' ? Number(f.stock) : null, condition: f.condition || null, images, description: f.description, attrs } });
      onDone(r.live ? 'Added ✓ — live on Jamii Market' : 'Added ✓ — goes live when your shop is verified');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <section className="card stack">
      <div className="seg" role="radiogroup" aria-label="What are you listing">{[['product', 'Product'], ['service', 'Service'], ['rental', 'House / rental']].map(([k, v]) => <button key={k} role="radio" aria-checked={f.kind === k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k, category: k === 'rental' ? 'houses' : k === 'service' ? 'services' : f.category })}>{v}</button>)}</div>
      <Field label="Title"><input value={f.title} onChange={set('title')} placeholder={f.kind === 'rental' ? 'e.g. 2-bedroom apartment, Kilimani' : f.kind === 'service' ? 'e.g. Plumbing call-out' : 'e.g. Samsung Galaxy A15'} /></Field>
      <div className="row gap"><Field label="Price (KES)"><input type="number" inputMode="numeric" value={f.price} onChange={set('price')} /></Field><Field label="Per (optional)"><input value={f.priceUnit} onChange={set('priceUnit')} placeholder={f.kind === 'rental' ? 'per month' : f.kind === 'service' ? 'per hour / from' : ''} /></Field></div>
      <Field label="Category"><select value={f.category} onChange={set('category')}>{(cats || Object.keys(ITEM_CAT)).map((k) => <option key={k} value={k}>{ITEM_CAT[k] || k}</option>)}</select></Field>
      {f.kind === 'product' && <div className="row gap"><Field label="Stock (inventory)"><input type="number" inputMode="numeric" value={f.stock} onChange={set('stock')} /></Field><Field label="Condition"><select value={f.condition} onChange={set('condition')}><option value="">—</option><option value="new">New</option><option value="used">Used</option><option value="refurbished">Refurbished</option></select></Field></div>}
      {f.kind === 'rental' && <div className="row gap"><Field label="Bedrooms (0 = studio)"><input type="number" value={f.bedrooms} onChange={set('bedrooms')} /></Field><Field label="Bathrooms"><input type="number" value={f.bathrooms} onChange={set('bathrooms')} /></Field></div>}
      <Field label="Picture links (https://…, one per line)" hint="Up to 8"><textarea rows={3} value={f.images} onChange={set('images')} placeholder="https://…" /></Field>
      {images.length > 0 && <div className="thumbs">{images.slice(0, 8).map((u) => <Img key={u} src={u} seed={u} alt="" />)}</div>}
      <Field label="Description"><textarea rows={4} value={f.description} onChange={set('description')} /></Field>
      <Alert>{err}</Alert>
      <Btn loading={busy} disabled={f.title.trim().length < 2 || f.price === ''} onClick={save}>Add to my shop</Btn>
    </section>
  );
}
function AuctionForm({ shop, fee, hasWallet, onDone }) {
  const [f, setF] = useState({ title: '', category: 'other', startPrice: '', raisePct: '5', startsAt: '', images: '', description: '', condition: 'used' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const images = f.images.split(/\s+/).map((x) => x.trim()).filter(Boolean);
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api(`/market/shops/${shop.id}/auctions`, { method: 'POST', body: { title: f.title, category: f.category, startPrice: Number(f.startPrice), raisePct: Number(f.raisePct), images, description: f.description, condition: f.condition, startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : undefined } });
      onDone(r.fee ? r.fee.message : 'Auction listed ✓');
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <section className="card stack">
      <h3><Icon name="gavel" size={18} /> New auction item</h3>
      {!hasWallet && <Alert kind="info">Open your Jamii Wallet first — the winning money is released into it. <Link className="link" to="/wallet">Open wallet</Link></Alert>}
      <Field label="Item"><input value={f.title} onChange={set('title')} /></Field>
      <div className="row gap"><Field label="Starting price (KES)"><input type="number" value={f.startPrice} onChange={set('startPrice')} /></Field><Field label="Each new bid must beat by (%)"><input type="number" min={1} max={50} value={f.raisePct} onChange={set('raisePct')} /></Field></div>
      <div className="row gap"><Field label="Category"><select value={f.category} onChange={set('category')}>{Object.entries(ITEM_CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field><Field label="Opens (empty = now)"><input type="datetime-local" value={f.startsAt} onChange={set('startsAt')} /></Field></div>
      <Field label="Picture links (https://…, one per line)"><textarea rows={3} value={f.images} onChange={set('images')} /></Field>
      <Field label="Description & viewing details"><textarea rows={4} value={f.description} onChange={set('description')} /></Field>
      <p className="small muted">Runs for 24 hours. Listing fee: <b>{kes(fee)}</b> per item (paid on your phone to Jamii). Bidders hold 25% in Jamii escrow; the winner's money stays in escrow until they confirm, then goes to your wallet.</p>
      <Alert>{err}</Alert>
      <Btn loading={busy} disabled={!f.title || !f.startPrice || !images.length} onClick={save}>List & pay {kes(fee)} fee</Btn>
    </section>
  );
}
function JobForm({ shop, onDone }) {
  const [f, setF] = useState({ title: '', location: shop.area || '', jobType: 'full_time', pay: '', closesOn: '', description: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  if (shop.status !== 'verified') return <Alert kind="info">You can post jobs once your shop is verified.</Alert>;
  const save = async () => { setBusy(true); setErr(''); try { const r = await api(`/profiles/companies/${shop.id}/jobs`, { method: 'POST', body: f }); onDone(`Job posted ✓ — ${r.notified} followers notified`); setF({ ...f, title: '', pay: '', description: '' }); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  return (
    <section className="card stack">
      <h3><Icon name="briefcase" size={18} /> Advertise a job</h3>
      <p className="small muted">People who follow {shop.name} get a notification. Applicants send their Jamii Profile (CV).</p>
      <Field label="Job title"><input value={f.title} onChange={set('title')} /></Field>
      <div className="row gap"><Field label="Type"><select value={f.jobType} onChange={set('jobType')}><option value="full_time">Full time</option><option value="part_time">Part time</option><option value="contract">Contract</option><option value="internship">Internship</option><option value="gig">Gig / casual</option></select></Field><Field label="Pay"><input value={f.pay} onChange={set('pay')} placeholder="e.g. KES 30,000/month" /></Field></div>
      <div className="row gap"><Field label="Location"><input value={f.location} onChange={set('location')} /></Field><Field label="Closes on"><input type="date" value={f.closesOn} onChange={set('closesOn')} /></Field></div>
      <Field label="Description"><textarea rows={4} value={f.description} onChange={set('description')} /></Field>
      <Alert>{err}</Alert>
      <Btn loading={busy} disabled={f.title.trim().length < 2} onClick={save}>Post job</Btn>
      <Link className="link center" to="/jobs">See all jobs</Link>
    </section>
  );
}

// ---------------------------------------------------------------- owner: at a glance
export function AdminGlance() {
  const { has } = useAuth();
  const d = useAsync(() => api('/market/admin/glance'), []);
  const [msg, setMsg] = useState({}); const [busy, setBusy] = useState(''); const [note, setNote] = useState({});
  const [ad, setAd] = useState({ title: '', subtitle: '', imageUrl: '', link: '' });
  const act = async (k, fn) => { setBusy(k); setMsg({}); try { const out = await fn(); if (out) setMsg({ ok: out }); d.reload(); } catch (x) { setMsg({ err: x.message }); } finally { setBusy(''); } };
  if (!has('admin')) return <Page title="Owner" back="/"><Alert>Owner only.</Alert></Page>;
  const c = d.data?.counts || {};
  const tiles = [
    ['shops_pending', 'Shops to verify', 'store', '#pending', true], ['auctioneers_pending', 'Auctioneers to verify', 'gavel', '#pending', true], ['business_pending', 'Business KYC to check', 'doc', '/admin/applications', true],
    ['reports', 'Reported posts (7d)', 'flag', null, true], ['users', 'Users', 'users'], ['users_today', 'New today', 'sparkle'], ['verified_users', 'Blue ticks', 'verified'],
    ['shops', 'Verified shops', 'bag', '/market'], ['items', 'Live items', 'tag', '/market'], ['auctions_live', 'Live auctions', 'gavel', '/market/auctions'], ['in_escrow', 'In escrow', 'shield'],
    ['events_upcoming', 'Upcoming events', 'calendar', '/events'], ['orders_today', 'Orders today', 'cart'], ['jobs_open', 'Open jobs', 'briefcase', '/jobs'], ['profiles', 'Public profiles', 'user', '/profiles'],
  ];
  return (
    <Page title="At a glance" subtitle="Owner" back="/">
      {d.error && <Alert>{d.error}</Alert>}
      <div className="glance-grid">
        {tiles.map(([k, label, ic, to, alert]) => {
          const v = c[k] ?? '–'; const hot = alert && Number(v) > 0;
          const inner = <><span className="glance-ico"><Icon name={ic} size={22} />{hot && <span className="badge">{v}</span>}</span><b>{v}</b><span>{label}</span></>;
          return to ? (to.startsWith('#') ? <a key={k} href={to} className={`glance ${hot ? 'hot' : ''}`}>{inner}</a> : <Link key={k} to={to} className={`glance ${hot ? 'hot' : ''}`}>{inner}</Link>) : <div key={k} className={`glance ${hot ? 'hot' : ''}`}>{inner}</div>;
        })}
        <div className="glance money"><span className="glance-ico"><Icon name="wallet" size={22} /></span><b>{kes(c.escrow_value)}</b><span>Held in escrow</span></div>
        <div className="glance money"><span className="glance-ico"><Icon name="receipt" size={22} /></span><b>{kes(c.fees_month)}</b><span>Jamii fees this month</span></div>
      </div>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <h3 className="section-title" id="pending"><Icon name="bell" size={18} /> Pending verifications</h3>
      <div className="stack">
        {(d.data?.pending || []).map((s) => {
          const what = s.status === 'pending' ? 'shop' : 'auctioneer';
          return (
            <section key={s.id} className="card stack">
              <div className="shop-row"><Img className="shop-logo sm" src={s.logo_url} seed={s.id} alt="" /><div className="grow"><b>{s.name}</b><span className="small muted">{SHOP_CAT[s.category]} · {s.area || '—'} · {s.items} items</span><span className="small">Owner: {s.owner_name}{s.owner_verified && <VerifiedTick size={12} />} · 0{String(s.owner_phone).slice(3)}</span></div><span className="status-pill wait">{what === 'shop' ? 'Shop' : 'Auctioneer'}</span></div>
              <input placeholder="Note to the owner (optional)" value={note[s.id] || ''} onChange={(e) => setNote({ ...note, [s.id]: e.target.value })} aria-label="Note" />
              <div className="row gap">
                <Btn className="grow" loading={busy === s.id + 'v'} onClick={() => act(s.id + 'v', async () => { await api(`/market/admin/shops/${s.id}/decide`, { method: 'POST', body: { what, decision: 'verified', note: note[s.id] } }); return `${s.name} verified ✓`; })}>Verify ✓</Btn>
                <Btn variant="danger-soft" loading={busy === s.id + 'r'} onClick={() => act(s.id + 'r', async () => { await api(`/market/admin/shops/${s.id}/decide`, { method: 'POST', body: { what, decision: 'rejected', note: note[s.id] } }); return `${s.name} rejected`; })}>Reject</Btn>
                <Link className="btn btn-ghost" to={`/market/shop/${s.id}`}>View</Link>
              </div>
            </section>
          );
        })}
        {d.data && !d.data.pending.length && <p className="muted center">Nothing waiting 🎉</p>}
      </div>
      <h3 className="section-title"><Icon name="image" size={18} /> Market ads (slider)</h3>
      <section className="card stack">
        <Field label="Title"><input value={ad.title} onChange={(e) => setAd({ ...ad, title: e.target.value })} /></Field>
        <Field label="Subtitle"><input value={ad.subtitle} onChange={(e) => setAd({ ...ad, subtitle: e.target.value })} /></Field>
        <Field label="Picture link (https://…)"><input value={ad.imageUrl} onChange={(e) => setAd({ ...ad, imageUrl: e.target.value })} /></Field>
        <Field label="Opens (e.g. /market/shop/…)"><input value={ad.link} onChange={(e) => setAd({ ...ad, link: e.target.value })} /></Field>
        <Btn loading={busy === 'ad'} disabled={!ad.title || !ad.imageUrl} onClick={() => act('ad', async () => { await api('/market/admin/ads', { method: 'POST', body: ad }); setAd({ title: '', subtitle: '', imageUrl: '', link: '' }); return 'Ad added'; })}>Add ad</Btn>
      </section>
      <h3 className="section-title"><Icon name="sparkle" size={18} /> Demo data</h3>
      <DemoPanel onChange={d.reload} />
    </Page>
  );
}