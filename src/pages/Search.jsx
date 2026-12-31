/** v13.1 one search box for all of Jamii. v17.1: browser-style — Jamii results first, then the web (like Google). */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, kes } from '../api.js';
import Icon, { LogoMark } from '../components/Icon.jsx';
import { Alert, Page, VerifiedTick, pinnedPages, recentPages } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';
import { FAMILY } from '../appmode.jsx';
import { openAI } from './ai/lib.jsx';
import AdSlot from '../components/AdSlot.jsx';
import { COUNTIES } from '../../convex/jamii/business/papers.ts';
import { Pic } from './services/kit.jsx';
import { Mark } from '../components/Player.jsx';
import { Img } from './Market.jsx';
import { AiOverview, ImageResults, NewsResults, VideoResults, useAiSearch } from './ai/SearchAI.jsx';

const KEY = 'tt_recent_search';
const recent = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const remember = (q) => { try { localStorage.setItem(KEY, JSON.stringify([q, ...recent().filter((x) => x !== q)].slice(0, 8))); } catch { /* private mode */ } };
const IDEAS = ['Boda', 'Mombasa', 'School fees', 'Phones', 'NTV', 'Send parcel', 'Flights', 'Jobs'];
/** Every place in the app, so "fees", "boda" or "wallet" takes you straight there. */
const FEATURES = [
  ['Get a ride (boda, tuk tuk, cab)', '/getgo/rides', 'car', 'ride boda bodaboda taxi cab tuk uber'], ['Drive & earn', '/getgo/drive', 'steeringWheel', 'driver drive courier earn rider'],
  ['Send a parcel or errand', '/getgo/parcel', 'package', 'parcel courier delivery errand send package'], ['Bus, matatu, train & flight tickets', '/getgo', 'bus', 'bus matatu train sgr flight plane ticket travel seat'],
  ['My trips', '/getgo/trips', 'route', 'trips tickets bookings'], ['Wallet', '/money', 'wallet', 'wallet balance money statement'],
  ['Send money', '/money', 'send', 'send money transfer'], ['Pay bills (KPLC, water, airtime)', '/bills', 'bolt', 'bills kplc tokens water airtime dstv'],
  ['Scan to pay', '/scan', 'scan', 'scan pay qr'], ['My QR code', '/qr', 'qr', 'qr code receive'], ['Pay-for-me & family', '/family', 'family', 'family child pay for me dependents pocket'],
  ['Jamii Market', '/market', 'bag', 'jamii market shop buy sell jamii'], ['Auctions', '/market/auctions', 'gavel', 'auction bid'], ['My orders (escrow)', '/market/orders', 'bag', 'orders escrow delivery'],
  ['Events & tickets', '/events', 'calendar', 'events tickets concert'], ['TV and radio', '/live', 'live', 'tv radio live stream podcast'],
  ['Onea', '/onea', 'users', 'onea social feed posts friends follow reels groups'], ['Stays & hotels', '/getgo/stays', 'house', 'hotel lodge stay room airbnb guest house book'], ['Car hire', '/getgo/stays?type=car', 'car', 'car hire rental self drive rent'], ['Ji Chat', '/chat', 'message', 'jamiichat chat messages whatsapp call video group'], ['Jamii apps (home screen)', '/apps', 'apps', 'apps app install download home screen pwa onea getgo jamii market live school business'], ['Messages', '/messages', 'message', 'messages chat inbox'],
  ['Jobs', '/jobs', 'briefcase', 'jobs work vacancy cv'], ['Professional profiles', '/profiles', 'user', 'profile cv connect'],
  ['Shop receipts', '/receipts', 'receipt', 'receipts e-receipt'], ['Settings', '/settings', 'settings', 'settings pin language account'],
  ['My business', '/merchant', 'store', 'business merchant till get paid'], ['School', '/inst', 'cap', 'school fees students learners teachers timetable'],
  ['All business dashboards', '/biz/gallery', 'grid', 'dashboards categories business types'],
  ['Insurance & pension', '/cover', 'shield', 'insurance bima cover pension savings nhif sha accident hospital'], ['My credit score & loans', '/credit', 'trend', 'credit score loan lender sacco bike finance'],
  ['My farm & co-op', '/farmer', 'leaf', 'farmer farm coop cooperative coffee tea milk dairy delivery'], ['Co-op desk (record deliveries)', '/coop', 'leaf', 'coop cooperative deliveries farmers payout'],
  ['Staff rides (business pays)', '/merchant/team-rides', 'car', 'staff rides company corporate business account team'], ['Invite & earn', '/getgo/drive', 'gift', 'invite refer referral earn bonus'],
  ['Pilot dashboard', '/admin/pilot', 'trend', 'pilot dashboard stats numbers olefi'],
  ['My calendar', '/calendar', 'calendar', 'calendar schedule agenda upcoming reminders dates diary'], ['Devices signed in', '/settings#devices', 'settings', 'devices sessions sign out logout phone security'],
  ['TV & radio programme guide', '/live/guide', 'clock', 'guide programme schedule tv radio remind'], ['Jamii apps (install)', '/apps', 'grid', 'apps install home screen pwa download'],
  ['Change my Home', '/my-home', 'home', 'home style landing page interests customize mwanzo'], ['What CBI knows about me', '/cbi', 'eye', 'algorithm interests why am i seeing this privacy'], ['My free number, credit and minutes', '/chat/number', 'call', 'free number airtime credit bundles minutes package telkom safaricom airtel sim nambari'], ['My chats', '/chat', 'message', 'chat jamiichat messages inbox'], ['Jamii Hub (tasks, notes, reminders)', '/hub', 'check', 'hub tasks todo notes reminders planner kanban'],
  ['Admin Centre (tasks, incidents, testing, releases)', '/admin/centre', 'check', 'admin incidents releases testing knowledge base tasks centre']
];
const featureHits = (q) => { const t = q.trim().toLowerCase(); if (t.length < 2) return []; return FEATURES.filter(([l, , , k]) => l.toLowerCase().includes(t) || k.split(' ').some((w) => w.startsWith(t) || t.split(' ').some((x) => x.length > 2 && w.startsWith(x)))).slice(0, 5); };
const SHORTCUTS = [['Bookings', '/bookings', 'calendar'], ['GetGo Cabs', '/getgo/rides', 'car'], ['GetGo Parcel', '/getgo/parcel', 'package'], ['GetGo', '/getgo', 'bus'], ['Jamii Market', '/market', 'bag'],
  ['Pay bills', '/bills', 'bolt'], ['Cover', '/cover', 'shield'], ['Credit', '/credit', 'trend'], ['Farm', '/farmer', 'leaf']];
const looksLikeUrl = (q) => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(q.trim()) && !/\s/.test(q.trim());
const toUrl = (q) => (/^https?:\/\//i.test(q.trim()) ? q.trim() : `https://${q.trim()}`);
const openWeb = (url) => { window.open(url, '_blank', 'noopener,noreferrer'); };
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

function WebResults({ q, data, busy }) {
  const g = data?.google_url || `https://www.google.com/search?q=${encodeURIComponent(q)}`;
  if (busy && !data) return <div className="lv-skel"><div /><div /></div>;
  return (
    <div className="gs-web">
      {data?.items?.map((w) => (
        <a key={w.url} className="gs-res" href={w.url} target="_blank" rel="noopener noreferrer">
          <span className="gs-site">{w.icon ? <img src={w.icon} alt="" /> : <span className="gs-fav"><Icon name="globe" size={14} /></span>}<span><b>{w.site || hostOf(w.url)}</b><small>{w.url}</small></span></span>
          <h4>{w.title}</h4>
          {w.snippet && <p>{w.snippet}</p>}
        </a>
      ))}
      {data?.error && <span className="small muted">{data.error}</span>}
      <div className="gs-engines">
        <a className="gs-engine" href={g} target="_blank" rel="noopener noreferrer"><span className="sr-ico"><Icon name="globe" size={18} /></span><span className="grow"><b>{data?.items?.length ? 'More on Google' : `Search Google for “${q}”`}</b><span className="small muted">Opens your browser</span></span><Icon name="external" size={16} /></a>
        <a className="gs-engine" href={`https://www.google.com/maps/search/${encodeURIComponent(q)}`} target="_blank" rel="noopener noreferrer"><span className="sr-ico"><Icon name="mapPin" size={18} /></span><span className="grow"><b>Maps</b><span className="small muted">Places for “{q}”</span></span><Icon name="external" size={16} /></a>
        <a className="gs-engine" href={`https://en.wikipedia.org/w/index.php?search=${encodeURIComponent(q)}`} target="_blank" rel="noopener noreferrer"><span className="sr-ico"><Icon name="book" size={18} /></span><span className="grow"><b>Wikipedia</b><span className="small muted">Learn about “{q}”</span></span><Icon name="external" size={16} /></a>
      </div>
    </div>
  );
}

/** The middle of each county, roughly: enough to say which one you are in or next to. */
const MID = { Mombasa: [-4.05, 39.67], Kwale: [-4.18, 39.1], Kilifi: [-3.2, 39.7], 'Tana River': [-1.6, 39.8], Lamu: [-2.2, 40.8], 'Taita Taveta': [-3.4, 38.4], Garissa: [-0.5, 40.0], Wajir: [1.8, 40.0], Mandera: [3.4, 41.0], Marsabit: [2.9, 37.7], Isiolo: [1.0, 38.5], Meru: [0.15, 37.7], 'Tharaka Nithi': [-0.25, 37.9], Embu: [-0.5, 37.5], Kitui: [-1.6, 38.2], Machakos: [-1.3, 37.35], Makueni: [-2.1, 37.7], Nyandarua: [-0.35, 36.5], Nyeri: [-0.4, 36.95], Kirinyaga: [-0.55, 37.3], "Murang'a": [-0.78, 37.05], Kiambu: [-1.08, 36.85], Turkana: [3.3, 35.5], 'West Pokot': [1.7, 35.2], Samburu: [1.5, 37.0], 'Trans Nzoia': [1.05, 34.98], 'Uasin Gishu': [0.5, 35.3], 'Elgeyo Marakwet': [0.8, 35.5], Nandi: [0.18, 35.1], Baringo: [0.6, 35.95], Laikipia: [0.3, 36.8], Nakuru: [-0.4, 36.1], Narok: [-1.2, 35.6], Kajiado: [-2.0, 36.8], Kericho: [-0.35, 35.3], Bomet: [-0.75, 35.3], Kakamega: [0.35, 34.75], Vihiga: [0.07, 34.72], Bungoma: [0.7, 34.65], Busia: [0.35, 34.2], Siaya: [-0.05, 34.25], Kisumu: [-0.13, 34.8], 'Homa Bay': [-0.6, 34.4], Migori: [-1.05, 34.3], Kisii: [-0.75, 34.8], Nyamira: [-0.6, 34.95], Nairobi: [-1.29, 36.85] };
const countyNear = (la, lo) => { let best = null, d = 6; for (const c of COUNTIES) { const m = MID[c]; if (!m) continue; const x = (m[0] - la) ** 2 + (m[1] - lo) ** 2; if (x < d) { d = x; best = c; } } return best; };

const when = (d) => new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function SearchBox({ value, onChange, placeholder = 'Global search', autoFocus, onSubmit }) {
  const ref = useRef(null);
  useEffect(() => { if (autoFocus) setTimeout(() => ref.current?.focus(), 60); }, [autoFocus]);
  return (
    <form className="search-pill" role="search" onSubmit={(e) => { e.preventDefault(); onSubmit?.(value); ref.current?.blur(); }}>
      <Icon name="search" size={18} />
      <input ref={ref} type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} enterKeyHint="search" autoComplete="off" />
      {value && <button type="button" className="search-x" onClick={() => onChange('')} aria-label="Clear"><Icon name="close" size={16} /></button>}
    </form>
  );
}

function Group({ title, icon, children, count }) {
  if (!count) return null;
  return <section className="sr-group"><h3><Icon name={icon} size={16} />{title}<span className="small muted">{count}</span></h3><div className="sr-list">{children}</div></section>;
}

export default function SearchPage() {
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const [q, setQ] = useState(sp.get('q') || '');
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [hist, setHist] = useState(recent());
  const [tab, setTab] = useState(sp.get('tab') || 'all');
  const [web, setWeb] = useState(null), [county, setCounty] = useState(''), [exact, setExact] = useState(''), [sug, setSug] = useState([]), [near, setNear] = useState('');
  useEffect(() => { const t = q.trim(); if (t.length < 2) { setSug([]); return undefined; } const h = setTimeout(() => api(`/search/suggest?q=${encodeURIComponent(t)}`).then((x) => setSug(x.items || [])).catch(() => { }), 200); return () => clearTimeout(h); }, [q]);
  const nearMe = () => { if (!navigator.geolocation) { setNear('This phone cannot tell where you are'); return; } setNear('Finding you…'); navigator.geolocation.getCurrentPosition(({ coords }) => { const c = countyNear(coords.latitude, coords.longitude); setNear(''); if (c) setCounty(c); else setNear('You are outside Kenya. Choose a county.'); }, () => setNear('Allow location, or choose a county'), { maximumAge: 6e5, timeout: 9000 }); };
  const [webBusy, setWebBusy] = useState(false);
  useEffect(() => {
    const t = q.trim(); setWeb(null);
    if (t.length < 2 || tab === 'jamii' || ['images', 'videos', 'news'].includes(tab)) return undefined;
    setWebBusy(true);
    const h = setTimeout(async () => { try { setWeb(await api(`/search/web?q=${encodeURIComponent(t)}`)); } catch { setWeb({ items: [] }); } finally { setWebBusy(false); } }, 650);
    return () => clearTimeout(h);
  }, [q, tab]);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) { setRes(null); return undefined; }
    setBusy(true);
    const h = setTimeout(async () => {
      try { setRes(await api(`/search?q=${encodeURIComponent(t)}${county ? `&county=${encodeURIComponent(county)}` : ''}${exact === t ? '&exact=1' : ''}`)); setErr(''); } catch (e) { setErr(e.message); } finally { setBusy(false); }
    }, 280);
    return () => clearTimeout(h);
  }, [q, county, exact]);
  const submit = (v) => { const t = (v || '').trim(); if (t.length >= 2) { remember(t); setHist(recent()); setSp({ q: t }, { replace: true }); } };
  const go = (to) => { submit(q); nav(to); };
  const r = res || {};
  const feats = featureHits(q);
  const ai = useAiSearch(q, ['all', 'images', 'videos', 'news'].includes(tab));
  const media = ['images', 'videos', 'news'].includes(tab);
  return (
    <Page title="Global search" back={-1} icons={false}>
      {q.trim().length < 2 ? (
        <div className="gs-hero">
          <span className="gs-word"><LogoMark size={40} /><span>ja<em>mii</em></span></span>
          <b className="gs-sub">Global Search</b>
          <p>Rides, shops, TV, events, people and the web.</p>
          <SearchBox value={q} onChange={setQ} autoFocus onSubmit={submit} placeholder="Global search" />
          <div className="gs-tiles">{SHORTCUTS.map(([l, to, ic]) => <Link key={to} to={to} className="gs-tile"><span><Icon name={ic} size={22} /></span><span>{l}</span></Link>)}</div>
        </div>
      ) : (
        <div className="search-sticky pin-top"><SearchBox value={q} onChange={setQ} onSubmit={submit} placeholder="Global search" /></div>
      )}
      {q.trim().length >= 2 && (
        <div className="gs-tabs" role="tablist">
          {[['all', 'All', 'search'], ['jamii', 'In Jamii', 'zap'], ['web', 'Web', 'globe'], ['images', 'Images', 'image'], ['videos', 'Videos', 'video'], ['news', 'News', 'doc']].map(([k, l, ic]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><Icon name={ic} size={15} />{l}</button>)}
        </div>
      )}
      {q.trim().length >= 2 && sug.length > 0 && <div className="chips scroll" aria-label="Suggestions">{sug.slice(0, 8).map((s) => <button key={s} type="button" className="chip" onClick={() => { setQ(s); submit(s); }}><Icon name="search" size={13} /> {s}</button>)}</div>}
      {q.trim().length >= 2 && !media && tab !== 'web' && <div className="sv-tools sr-near"><select value={county} onChange={(e) => setCounty(e.target.value)} aria-label="County"><option value="">All of Kenya</option>{COUNTIES.map((c) => <option key={c}>{c}</option>)}</select><button type="button" className="btn btn-ghost btn-small" onClick={nearMe}><Icon name="mapPin" size={15} /> Near me</button>{near && <small className="muted">{near}</small>}</div>}
      {r.meant && <p className="small">Showing results for <b>{r.meant}</b>. <button type="button" className="link" onClick={() => setExact(q.trim())}>Search for “{q.trim()}” instead</button></p>}
      {looksLikeUrl(q) && <button type="button" className="gs-engine" onClick={() => { submit(q); openWeb(toUrl(q)); }}><span className="sr-ico"><Icon name="globe" size={18} /></span><span className="grow"><b>Open {hostOf(toUrl(q))}</b><span className="small muted">{toUrl(q)}</span></span><Icon name="external" size={16} /></button>}
      {tab === 'all' && q.trim().length >= 3 && <AiOverview q={q.trim()} d={ai.d} busy={ai.busy} />}
      {tab === 'images' && (ai.busy && !ai.d ? <div className="lv-skel"><div /><div /></div> : <ImageResults items={ai.d?.images} />)}
      {tab === 'videos' && (ai.busy && !ai.d ? <div className="lv-skel"><div /><div /></div> : <VideoResults items={ai.d?.videos} />)}
      {tab === 'news' && (ai.busy && !ai.d ? <div className="lv-skel"><div /><div /></div> : <NewsResults items={ai.d?.news} />)}
      {!media && tab !== 'web' && feats.length > 0 && <section className="sr-group"><h3><Icon name="zap" size={16} />Go to</h3><div className="sr-list">{feats.map(([l, to, ic]) => <button key={to + l} type="button" className="sr-row" onClick={() => go(to)}><span className="sr-ico"><Icon name={ic} size={18} /></span><span className="grow"><b>{l}</b></span><Icon name="chevron" size={16} /></button>)}</div></section>}
      <Alert>{err}</Alert>
      {!res && q.trim().length < 2 && (
        <>
          {hist.length > 0 && <section className="sr-group"><h3><Icon name="clock" size={16} />Recent</h3><div className="chips">{hist.map((h) => <button key={h} className="chip" onClick={() => setQ(h)}>{h}</button>)}</div></section>}
          <section className="sr-group"><h3><Icon name="sparkle" size={16} />Try</h3><div className="chips">{IDEAS.map((h) => <button key={h} className="chip" onClick={() => setQ(h)}>{h}</button>)}</div></section>
        </>
      )}
      {!media && tab !== 'web' && busy && !res && <div className="lv-skel"><div /><div /></div>}
      {tab === 'jamii' && res && r.total === 0 && !feats.length && <div className="empty-card"><Icon name="search" size={28} /><b>Nothing in Jamii for “{r.q}”</b><span className="small muted">Try a shorter word, a town, or look on the web.</span><button type="button" className="btn btn-ghost" onClick={() => setTab('web')}>Search the web</button></div>}
      {tab === 'all' && res && r.total === 0 && !feats.length && <span className="small muted">Nothing in Jamii for “{r.q}”. Here’s what the web has:</span>}
      {!media && tab !== 'web' && res && r.total > 0 && <div className="gs-divider"><span className="gs-jamii-badge"><Icon name="zap" size={12} />In Jamii · {r.total}</span></div>}
      {!media && tab !== 'web' && res && (
        <div className="sr">
          <AdSlot place="search" county={county} />
          <Group title="Bookings" icon="calendar" count={r.bookings?.length}>
            {r.bookings?.map((x) => <button key={x.id} type="button" className="sr-row" onClick={() => go(`/bookings/i/${x.id}`)}><Pic src={x.image} icon="calendar" size={42} /><span className="grow"><b>{x.title}</b><span className="small muted">{[x.kind, x.county, x.price ? kes(x.price) : null, x.example ? 'Example' : null].filter(Boolean).join(' · ')}</span></span><Icon name="chevron" size={16} /></button>)}
          </Group>
          <Group title="Professionals" icon="briefcase" count={r.pros?.length}>
            {r.pros?.map((x) => <button key={x.id} type="button" className="sr-row" onClick={() => go(`/pros/${x.id}`)}><Pic src={x.photo || x.image || x.cover_url} icon="user" size={42} /><span className="grow"><b>{x.name}</b><span className="small muted">{[x.title, x.county].filter(Boolean).join(' · ')}</span></span><Icon name="chevron" size={16} /></button>)}
          </Group>
          <Group title="Services to book" icon="calendar" count={r.services?.length}>
            {r.services?.map((x) => <button key={x.id} type="button" className="sr-row" onClick={() => go(`/pros/${x.pro.id}`)}><Pic src={x.photo || x.image || x.cover_url} icon="calendar" size={42} /><span className="grow"><b>{x.title || x.name}</b><span className="small muted">{[x.pro.name, x.price ? kes(x.price) : 'Free'].filter(Boolean).join(' · ')}</span></span><Icon name="chevron" size={16} /></button>)}
          </Group>
          <Group title="GetGo Travel" icon="bus" count={r.travel?.length}>
            {r.travel?.map((t) => <button key={t.from_town + t.to_town + t.kind} type="button" className="sr-row" onClick={() => go(`/getgo?from=${encodeURIComponent(t.from_town)}&to=${encodeURIComponent(t.to_town)}&kind=${t.kind === 'flight' || t.kind === 'train' ? t.kind : 'all'}`)}><span className="sr-ico"><Icon name={t.kind === 'flight' ? 'plane' : t.kind === 'train' ? 'train' : 'bus'} size={18} /></span><span className="grow"><b>{t.from_town} → {t.to_town}</b><span className="small muted">{t.trips} departures · {(t.operators || []).slice(0, 2).join(', ')}</span></span><b className="small">from {kes(t.from_price)}</b></button>)}
          </Group>
          <Group title="Businesses & schools" icon="store" count={r.places?.length}>
            {r.places?.map((b) => <button key={b.id} type="button" className="sr-row" onClick={() => go(b.org_kind === 'institution' ? `/portal/${b.slug || b.id}` : b.slug ? `/b/${b.slug}` : b.till_code ? `/p/m/${b.till_code}` : `/map?q=${encodeURIComponent(b.name)}`)}><span className="sr-ico"><Icon name={b.org_kind === 'institution' ? 'cap' : 'store'} size={18} /></span><span className="grow"><b>{b.name}</b><span className="small muted">{b.org_kind === 'institution' ? 'School · parent portal' : (b.category || 'Business').replace(/_/g, ' ')}</span></span><Icon name="chevron" size={16} /></button>)}
          </Group>
          <Group title="News" icon="doc" count={r.news?.length}>
            {r.news?.map((x) => <button key={x.id} type="button" className="sr-row" onClick={() => go(`/news/${x.id}`)}><Pic src={x.photo || x.image || x.cover_url} icon="doc" size={42} /><span className="grow"><b>{x.title || x.name}</b><span className="small muted">{[x.house?.name || x.house, x.county].filter(Boolean).join(' · ')}</span></span><Icon name="chevron" size={16} /></button>)}
          </Group>
          <Group title="Podcast episodes" icon="headphones" count={r.episodes?.length}>
            {r.episodes?.map((x) => <button key={x.id} type="button" className="sr-row" onClick={() => go(`/live/v/${x.id}`)}><Pic src={x.photo || x.image || x.cover_url} icon="headphones" size={42} /><span className="grow"><b>{x.title || x.name}</b><span className="small muted">{x.channel_name || x.host_name || x.show || ''}</span></span><Icon name="chevron" size={16} /></button>)}
          </Group>
          <Group title="TV & radio" icon="tv" count={r.channels?.length}>
            {r.channels?.map((c) => <button key={c.id} className="sr-row" onClick={() => go(`/live/c/${c.id}`)}><Mark c={c} size={42} round={c.kind !== 'tv'} /><span className="grow"><b>{c.name}</b><span className="small muted">{c.kind === 'tv' ? 'TV' : c.kind === 'radio' ? 'Radio' : 'Podcast'} · {c.country === 'KE' ? 'Kenya' : 'International'}</span></span><Icon name="chevron" size={16} /></button>)}
          </Group>
          <Group title="Live now" icon="broadcast" count={r.live?.length}>
            {r.live?.map((s) => <button key={s.id} className="sr-row" onClick={() => go(`/live/s/${s.id}`)}><Img src={s.cover_url} alt={s.title} seed={s.id} className="sr-thumb" /><span className="grow"><b>{s.title}</b><span className="small muted"><span className="lv-live-dot" />{s.viewers} watching</span></span></button>)}
          </Group>
          <Group title="Market" icon="bag" count={r.items?.length}>
            <div className="sr-items">{r.items?.map((x) => <button key={x.id} className="sr-item" onClick={() => go(`/market/item/${x.id}`)}><Img src={x.image} alt={x.title} seed={x.id} /><b>{x.title}</b><span>{x.kind === 'auction' ? 'Auction' : kes(x.price)}</span></button>)}</div>
          </Group>
          <Group title="Shops" icon="store" count={r.shops?.length}>
            {r.shops?.map((s) => <button key={s.id} className="sr-row" onClick={() => go(`/market/shop/${s.id}`)}><Img src={s.logo_url} alt={s.name} seed={s.id} className="sr-thumb round" /><span className="grow"><b>{s.name}</b><span className="small muted">{s.category}{s.area ? ' · ' + s.area : ''}</span></span><Icon name="chevron" size={16} /></button>)}
          </Group>
          <Group title="Events" icon="calendar" count={r.events?.length}>
            {r.events?.map((e) => <button key={e.id} className="sr-row" onClick={() => go(`/events/${e.id}`)}><Img src={e.cover_url} alt={e.title} seed={e.id} className="sr-thumb" /><span className="grow"><b>{e.title}</b><span className="small muted">{when(e.starts_at)}{e.venue ? ' · ' + e.venue : ''}</span></span></button>)}
          </Group>
          <Group title="Videos & podcasts" icon="video" count={r.videos?.length}>
            {r.videos?.map((v) => <button key={v.id} className="sr-row" onClick={() => go(`/live/v/${v.id}`)}><Img src={v.cover_url} alt={v.title} seed={v.id} className="sr-thumb" /><span className="grow"><b>{v.title}</b><span className="small muted">{v.host_name} · {v.views} views</span></span></button>)}
          </Group>
          <Group title="People" icon="users" count={r.people?.length}>
            {r.people?.map((p) => <button key={p.id} className="sr-row" onClick={() => go(`/profiles/${p.id}`)}><Img src={p.photo_url} alt={p.name} seed={p.id} className="sr-thumb round" /><span className="grow"><b>{p.name}{p.verified && <VerifiedTick size={12} />}</b><span className="small muted">{p.headline}</span></span></button>)}
          </Group>
          <Group title="Auctions" icon="gavel" count={r.auctions?.length}>
            {r.auctions?.map((a) => <button key={a.id} type="button" className="sr-row" onClick={() => go(`/market/item/${a.item_id}`)}><Img src={a.images?.[0]} alt={a.title} seed={a.item_id} className="sr-thumb" /><span className="grow"><b>{a.title}</b><span className="small muted">{a.status === 'live' ? 'Live now' : 'Starts soon'} · ends {when(a.ends_at)}</span></span><b className="small">{kes(a.price)}</b></button>)}
          </Group>
          <Group title="Posts" icon="message" count={r.posts?.length}>
            {r.posts?.map((p) => <button key={p.id} type="button" className="sr-row" onClick={() => go(`/onea/p/${p.id}`)}><span className="sr-ico"><Icon name="users" size={18} /></span><span className="grow"><b>{p.user_name}</b><span className="small muted">{(p.body || '').slice(0, 90)}</span></span></button>)}
          </Group>
          <Group title="Jobs" icon="briefcase" count={r.jobs?.length}>
            {r.jobs?.map((j) => <Link key={j.id} className="sr-row" to={`/jobs/${j.id}`} onClick={() => submit(q)}><span className="sr-ico"><Icon name="briefcase" size={18} /></span><span className="grow"><b>{j.title}</b><span className="small muted">{j.company}{j.location ? ' · ' + j.location : ''}</span></span></Link>)}
          </Group>
        </div>
      )}
      {tab === 'all' && (ai.d?.images?.length > 0 || ai.d?.videos?.length > 0) && <>
        {ai.d.images?.length > 0 && <><div className="gs-divider"><button type="button" className="link" onClick={() => setTab('images')}>Images</button></div><ImageResults items={ai.d.images} compact /></>}
        {ai.d.videos?.length > 0 && <><div className="gs-divider"><button type="button" className="link" onClick={() => setTab('videos')}>Videos</button></div><VideoResults items={ai.d.videos} compact /></>}
      </>}
      {!media && tab !== 'jamii' && q.trim().length >= 2 && <>
        <div className="gs-divider">From the web</div>
        <WebResults q={q.trim()} data={web} busy={webBusy} />
      </>}
      {tab === 'all' && ai.d?.news?.length > 0 && <><div className="gs-divider"><button type="button" className="link" onClick={() => setTab('news')}>News</button></div><NewsResults items={ai.d.news.slice(0, 4)} /></>}
    </Page>
  );
}
// ---------------- Command Centre: Ctrl+K (⌘K) anywhere — go to any place, find anything you may see, or ask Quick AI ----------------
const CKEY = 'tt_recent_cmd';
const recentCmds = () => { try { return JSON.parse(localStorage.getItem(CKEY) || '[]'); } catch { return []; } };
/** Open the Command Centre from a button: dispatchEvent(new Event('tt:command')). */
export const openCommand = () => dispatchEvent(new Event('tt:command'));

export function CommandBar() {
  const { user, has } = useAuth(), nav = useNavigate();
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [res, setRes] = useState(null), [busy, setBusy] = useState(false), [at, setAt] = useState(0), input = useRef(null);
  useEffect(() => {
    const key = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); } };
    const ask = () => setOpen(true);
    addEventListener('keydown', key); addEventListener('tt:command', ask);
    return () => { removeEventListener('keydown', key); removeEventListener('tt:command', ask); };
  }, []);
  useEffect(() => { if (open) { setQ(''); setRes(null); setAt(0); setTimeout(() => input.current?.focus(), 30); } }, [open]);
  // Jamii search, through the same permission-checked search as the Search page: only what this person may see
  useEffect(() => {
    const t = q.trim(); if (t.length < 2) { setRes(null); return undefined; }
    setBusy(true); const h = setTimeout(() => { api(`/search?q=${encodeURIComponent(t)}`).then(setRes).catch(() => setRes(null)).finally(() => setBusy(false)); }, 280);
    return () => clearTimeout(h);
  }, [q]);
  const go = useCallback((c) => {
    setOpen(false);
    try { localStorage.setItem(CKEY, JSON.stringify([{ label: c.label, to: c.to, icon: c.icon }, ...recentCmds().filter((x) => x.to !== c.to)].slice(0, 6))); } catch { /* private mode */ }
    if (c.ai) openAI(c.ai); else if (c.to) nav(c.to);
  }, [nav]);
  if (!open) return null;
  const t = q.trim().toLowerCase();
  const apps = FAMILY.filter((a) => (!a.role || has(a.role)) && t.length >= 2 && (a.name.toLowerCase().includes(t) || (a.about || '').toLowerCase().includes(t))).map((a) => ({ label: `Open ${a.name}`, to: a.start, icon: 'grid', group: 'Apps' }));
  const places = (t.length >= 2 ? featureHits(q) : []).map(([label, to, icon]) => ({ label, to, icon, group: 'Go to' }));
  const found = res ? [
    ...(res.people || []).slice(0, 3).map((p) => ({ label: p.name, sub: p.headline, to: `/profiles/${p.id}`, icon: 'user', group: 'People' })),
    ...(res.places || []).slice(0, 3).map((m) => ({ label: m.name, sub: m.category, to: m.slug ? `/b/${m.slug}` : `/search?q=${encodeURIComponent(m.name)}`, icon: 'store', group: 'Businesses' })),
    ...(res.shops || []).slice(0, 3).map((s2) => ({ label: s2.name, sub: s2.area, to: `/market/shop/${s2.id}`, icon: 'bag', group: 'Shops' })),
    ...(res.items || []).slice(0, 3).map((x) => ({ label: x.title, sub: x.price ? kes(x.price) : x.shop_name, to: `/market/item/${x.id}`, icon: 'bag', group: 'Products' })),
    ...(res.events || []).slice(0, 3).map((e) => ({ label: e.title, sub: e.venue, to: `/events/${e.id}`, icon: 'calendar', group: 'Events' })),
    ...(res.channels || []).slice(0, 2).map((c) => ({ label: c.name, to: `/live/c/${c.id}`, icon: 'live', group: 'TV & radio' })),
    ...(res.jobs || []).slice(0, 2).map((j) => ({ label: j.title, to: `/jobs/${j.id}`, icon: 'briefcase', group: 'Jobs' })),
  ] : [];
  const list = t.length < 2 ? [...pinnedPages().map((p) => ({ label: p.title, to: p.path, icon: 'star', group: 'Pinned' })), ...recentCmds().map((c) => ({ ...c, group: 'Recent commands' })), ...recentPages().slice(0, 5).map((p) => ({ label: p.title, to: p.path, icon: 'clock', group: 'Recently viewed' }))].filter((c, i, a) => a.findIndex((y) => y.to === c.to) === i) : [...places, ...apps, ...found, ...(user ? [{ label: `Ask Quick AI: “${q.trim()}”`, ai: q.trim(), icon: 'sparkle', group: 'Quick AI' }] : []), { label: `Search everything for “${q.trim()}”`, to: `/search?q=${encodeURIComponent(q.trim())}`, icon: 'search', group: 'Search' }];
  const pick = Math.min(at, Math.max(0, list.length - 1));
  const keys = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setAt((pick + 1) % Math.max(1, list.length)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((pick - 1 + list.length) % Math.max(1, list.length)); }
    else if (e.key === 'Enter' && list[pick]) { e.preventDefault(); go(list[pick]); }
  };
  let lastGroup = '';
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Command Centre" onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
      style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,.45)', display: 'flex', justifyContent: 'center', alignItems: 'flex-start', padding: '10vh 12px 12px' }}>
      <div className="card" style={{ width: '100%', maxWidth: 620, padding: 0, overflow: 'hidden', boxShadow: '0 20px 60px rgba(0,0,0,.35)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderBottom: '1px solid var(--line, rgba(0,0,0,.08))' }}>
          <Icon name="search" size={20} />
          <input ref={input} autoFocus value={q} onChange={(e) => { setQ(e.target.value); setAt(0); }} onKeyDown={keys} placeholder="Go to a place, find anything, or ask Quick AI…" aria-label="Command"
            role="combobox" aria-expanded="true" aria-controls="tt-cmd-list" aria-activedescendant={list[pick] ? `tt-cmd-${pick}` : undefined} style={{ flex: 1, border: 0, outline: 0, background: 'transparent', fontSize: 17 }} />
          {busy ? <span className="spinner" /> : <kbd className="small muted">Esc</kbd>}
        </div>
        <div id="tt-cmd-list" role="listbox" style={{ maxHeight: '60vh', overflowY: 'auto', padding: 6 }}>
          {list.map((c, i) => {
            const head = c.group !== lastGroup ? c.group : null; lastGroup = c.group;
            return (
              <div key={`${c.group}${c.label}${i}`}>
                {head && <div className="small muted" style={{ padding: '8px 10px 4px' }}>{head}</div>}
                <div id={`tt-cmd-${i}`} role="option" aria-selected={i === pick} onMouseEnter={() => setAt(i)} onClick={() => go(c)}
                  style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 10px', borderRadius: 10, cursor: 'pointer', background: i === pick ? 'var(--soft, rgba(21,128,61,.10))' : 'transparent' }}>
                  <Icon name={c.icon || 'chevron'} size={18} />
                  <span className="grow" style={{ minWidth: 0 }}><span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.label}</span>{c.sub && <span className="small muted">{c.sub}</span>}</span>
                  {i === pick && <span className="small muted">↵</span>}
                </div>
              </div>
            );
          })}
          {!list.length && <p className="small muted" style={{ padding: 12 }}>Type to go anywhere in Jamii — “fees”, “my trips”, “devices” — or to search.</p>}
        </div>
        <div className="small muted" style={{ padding: '8px 14px', borderTop: '1px solid var(--line, rgba(0,0,0,.08))' }}>↑ ↓ to move · Enter to open · Ctrl+K to close</div>
      </div>
    </div>,
    document.body,
  );
}