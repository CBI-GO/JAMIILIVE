/**
 * JamiiStore (/jamiistore) — like an app store for Jamii. Every Jamii app can be put on the home screen as an app of
 * its own: Jamii Chat, Onea, GetGo, Jamii Market, Jamii Live, Netiplay, Jamii Events, the Jamii Editor apps, Jamii
 * Business, Jamii School, and the apps of your businesses and your children's schools.
 * All of them share one account and one PIN. Install puts the app straight on the home screen.
 * /jamiistore/:id shows one app: what it does, what is inside, install or open.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Page, useAsync } from '../components/ui.jsx';
import { InstallBtn, PushSwitch, iconOf } from '../components/AppCentre.jsx';
import { FAMILY, isIos, isStandalone, openJamii, useApp } from '../appmode.jsx';
import './jamiistore.css';

const CATS = [['all', 'All apps', 'apps'], ['everyday', 'Everyday', 'wallet'], ['social', 'Social & chat', 'message'], ['fun', 'Watch & listen', 'play'], ['go', 'Shopping & travel', 'bag'], ['create', 'Creative tools', 'sparkle'], ['work', 'Work & school', 'briefcase']];
/** What each app is for, in the store. */
const INFO = {
  jamii: { cat: 'everyday', tag: 'Pay, shop, chat, watch and travel — everything in one', features: ['Pay any shop by QR or show your QR', 'Wallet, bills, vouchers and receipts', 'Every Jamii app inside, with one PIN', 'Quick AI and Global Search'] },
  chat: { cat: 'social', tag: 'Messages, calls, groups and meetings', features: ['Chats, voice notes, photos, files and polls', 'Voice and video calls, group meetings', 'Groups, communities and channels', 'Send money in a chat with your PIN', 'Chat with businesses'] },
  onea: { cat: 'social', tag: 'Friends, posts, reels and groups', features: ['Post photos, videos and reels', 'Follow friends, pages and groups', 'Stories and live comments', 'Share to Jamii Chat'] },
  getgo: { cat: 'go', tag: 'Buses, SGR, flights, cabs, boda, stays and parcels', features: ['Book buses, SGR, flights and ferries', 'Get a cab or boda', 'Send parcels and errands', 'Stays and car hire', 'All your trips and tickets'] },
  market: { cat: 'go', tag: 'Shops, deals, auctions and safe orders', features: ['Shop from businesses near you', 'Cart and safe payment (held until delivery)', 'Auctions and price compare', 'Your own shop'] },
  live: { cat: 'fun', tag: 'TV, radio, podcasts, live shopping', features: ['Kenyan TV and radio, live', 'TV guide and videos', 'Go live yourself', 'Shop what you see'] },
  netiplay: { cat: 'fun', tag: 'Films and shows — stream or download', features: ['Films and shows to stream', 'Download to watch with no data', 'Continue watching and My List', 'Put your own films on Netiplay'] },
  events: { cat: 'fun', tag: 'Events near you, tickets and gate scanning', features: ['Find events near you', 'Buy and transfer tickets', 'Group pay', 'Scan tickets at the gate'] },
  jamiieditor: { cat: 'create', tag: 'Photo, video and document editors with AI', features: ['Photo & design: layers, text, remove background, templates', 'Video: timeline, cuts, transitions, music, voice-over', 'Documents: Word and PDF, convert, merge, sign', 'Quick AI does the edit for you'], star: true },
  jamiiphoto: { cat: 'create', tag: 'Edit photos and design posters with AI', features: ['Light, colour, 12 looks', 'Text, shapes, stickers, drawing', 'Remove background', 'Posters, flyers, cards, thumbnails'] },
  jamiivideo: { cat: 'create', tag: 'Edit videos like CapCut', features: ['Timeline: trim, split, speed', 'Transitions, filters, text and stickers', 'Music and voice-over', 'Photos + music slideshows, AI clips'] },
  jamiidocs: { cat: 'create', tag: 'Documents and PDF tools with AI', features: ['Write with templates: letter, CV, invoice', 'Open and save Word and PDF', 'Merge, split, sign PDFs', 'Summarise, translate and fix with AI'] },
  jamiisheets: { cat: 'create', tag: 'Spreadsheets with formulas and charts', features: ['Formulas: SUM, IF, VLOOKUP, SUMIF and more', 'Open and save Excel (.xlsx) and CSV', 'Money, % and date formats, colours, sort, find', 'Bar and pie charts from your numbers', 'Several sheets, undo, save as PDF'] },
  jamiislides: { cat: 'create', tag: 'Presentations on your phone', features: ['Themes and layouts', 'Pictures from your phone, shapes, drag to move', 'Present full screen: swipe, notes and timer', 'Save as PowerPoint (.pptx) or PDF', 'Outline with Quick AI'] },
  business: { cat: 'work', tag: 'Till, sales, stock, team and business wallet', features: ['Get paid by QR and till', 'Sales, stock and team', 'Customer chats', 'Business wallet and payouts'] },
  school: { cat: 'work', tag: 'Attendance, fees, results and updates', features: ['Every school your children attend', 'Pay fees', 'Results and attendance', 'Messages from the school'] },
};
const FEATURED = ['jamiieditor', 'netiplay', 'chat'];

function AppIcon({ id, size = 56, color }) {
  return id.includes(':') ? <span className="tsx-ic letter" style={{ width: size, height: size, '--c': color || '#15213B' }}><Icon name={id.startsWith('s:') ? 'cap' : 'store'} size={size * 0.45} /></span>
    : <img className="tsx-ic" src={iconOf(id)} alt="" width={size} height={size} />;
}

function OpenBtn({ id, start, small = true }) {
  const app = useApp();
  if (app.id === id && app.inApp) return <span className="tsx-here"><Icon name="check" size={14} /> You are here</span>;
  return <button type="button" className={`btn btn-ghost ${small ? 'btn-small' : ''}`} onClick={() => (id === 'jamii' ? openJamii() : location.assign(`${start}?app=${encodeURIComponent(id)}`))}>Open</button>;
}

export default function JamiiStore() {
  const { user, merchants, has } = useAuth(), nav = useNavigate(), [cat, setCat] = useState('all'), [q, setQ] = useState('');
  const schools = useAsync(() => (user ? api('/apps').catch(() => ({ items: [] })) : Promise.resolve({ items: [] })), [user?.id]);
  const apps = useMemo(() => FAMILY.filter((a) => !a.role || has(a.role)), [has]);
  const brands = [
    ...(merchants || []).filter((m) => m.slug && m.org_type !== 'county').map((m) => ({ id: `b:${m.slug}`, name: m.business_name, about: 'Your business page and shop, as an app', start: `/b/${m.slug}`, color: m.branding?.color })),
    ...((schools.data?.items) || []).filter((s) => s.slug).map((s) => ({ id: `s:${s.slug}`, name: s.name, about: 'Attendance, fees, results and updates', start: `/portal/${s.slug}`, color: s.branding?.color })),
  ];
  const words = q.trim().toLowerCase();
  const shown = apps.filter((a) => (cat === 'all' || INFO[a.id]?.cat === cat) && (!words || `${a.name} ${a.about} ${INFO[a.id]?.tag || ''}`.toLowerCase().includes(words)));
  const row = (a) => (
    <div key={a.id} className="tsx-row">
      <Link to={`/jamiistore/${a.id}`} className="tsx-row-main"><AppIcon id={a.id} color={a.color} /><span className="grow"><b>{a.name}</b><small>{INFO[a.id]?.tag || a.about}</small><em>{CATS.find((c) => c[0] === INFO[a.id]?.cat)?.[1] || 'Jamii'} · Free</em></span></Link>
      <InstallBtn id={a.id} name={a.name} />
    </div>
  );
  return (
    <Page title="Jamii Store" subtitle="Jamii apps for your home screen" back={-1}>
      <div className="tsx">
        <label className="tsx-search"><Icon name="search" size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search apps" /></label>
        {!words && cat === 'all' && <div className="tsx-feat">{FEATURED.map((id) => {
          const a = FAMILY.find((x) => x.id === id); if (!a) return null; return (
            <Link key={id} to={`/jamiistore/${id}`} className="tsx-feat-card" style={{ '--c': a.color }}>
              <span className="tsx-feat-tag">{id === 'jamiieditor' ? 'New · Creative tools' : id === 'netiplay' ? 'New · Films & shows' : 'Popular'}</span>
              <AppIcon id={id} size={64} /><b>{a.name}</b><span>{INFO[id]?.tag}</span>
            </Link>);
        })}</div>}
        <nav className="tsx-cats" aria-label="Categories">{CATS.map(([k, n, ic]) => <button key={k} type="button" className={cat === k ? 'on' : ''} onClick={() => setCat(k)}><Icon name={ic} size={16} />{n}</button>)}</nav>

        {!words && cat === 'all' && <>
          <section className="tsx-sec"><div className="tsx-sec-h"><b>Creative tools</b><button type="button" onClick={() => setCat('create')}>See all</button></div>
            <div className="tsx-strip">{apps.filter((a) => INFO[a.id]?.cat === 'create').map((a) => <Link key={a.id} to={`/jamiistore/${a.id}`} className="tsx-tile"><AppIcon id={a.id} size={68} /><b>{a.name}</b><small>{INFO[a.id].tag}</small></Link>)}</div></section>
          <section className="tsx-sec"><div className="tsx-sec-h"><b>Watch & listen</b><button type="button" onClick={() => setCat('fun')}>See all</button></div>
            <div className="tsx-strip">{apps.filter((a) => INFO[a.id]?.cat === 'fun').map((a) => <Link key={a.id} to={`/jamiistore/${a.id}`} className="tsx-tile"><AppIcon id={a.id} size={68} /><b>{a.name}</b><small>{INFO[a.id].tag}</small></Link>)}</div></section>
        </>}

        <section className="tsx-sec"><div className="tsx-sec-h"><b>{words ? `Results for “${q.trim()}”` : cat === 'all' ? 'All Jamii apps' : CATS.find((c) => c[0] === cat)?.[1]}</b></div>
          {shown.length ? shown.map(row) : <p className="small muted">No app matches that.</p>}</section>

        {brands.length > 0 && (cat === 'all' || cat === 'work') && <section className="tsx-sec"><div className="tsx-sec-h"><b>Your businesses & schools</b></div>
          <p className="small muted">Each has its own app with its name and colours. Customers and parents can install it too, from its Jamii page.</p>
          {brands.map((b) => <div key={b.id} className="tsx-row"><span className="tsx-row-main"><AppIcon id={b.id} color={b.color} /><span className="grow"><b>{b.name}</b><small>{b.about}</small></span></span><InstallBtn id={b.id} name={b.name} /><OpenBtn id={b.id} start={b.start} /></div>)}</section>}

        <section className="card tsx-how">
          <b><Icon name="shieldCheck" size={18} /> One account, one PIN</b>
          <p className="small muted">Every app here is Jamii, so you sign in once. Lock one and they all lock; unlock any of them with your PIN. Apps update themselves.{isIos() ? ' On iPhone: tap Install, then Share → “Add to Home Screen”. Each iPhone home-screen app asks you to sign in once.' : ''}</p>
          {isStandalone() && <button type="button" className="btn btn-ghost btn-small" onClick={() => nav('/')}>Back to my app</button>}
        </section>
        <PushSwitch />
      </div>
    </Page>
  );
}

export function JamiiStoreApp() {
  const { id } = useParams(), { has } = useAuth(), a = FAMILY.find((x) => x.id === id && (!x.role || has(x.role)));
  if (!a) return <Page title="Jamii Store" back="/jamiistore"><p className="small muted">That app is not in JamiiStore.</p></Page>;
  const info = INFO[a.id] || { tag: a.about, features: [] };
  const share = () => { const u = `${location.origin}/jamiistore/${a.id}`; if (navigator.share) navigator.share({ title: a.name, text: info.tag, url: u }).catch(() => { }); else navigator.clipboard?.writeText(u); };
  return (
    <Page title={a.name} subtitle="Jamii Store" back="/jamiistore">
      <div className="tsx">
        <section className="tsx-hero" style={{ '--c': a.color, '--bg': a.background }}>
          <AppIcon id={a.id} size={92} />
          <div className="grow"><h1>{a.name}</h1><span>Jamii</span><small>{CATS.find((c) => c[0] === info.cat)?.[1] || 'Jamii'} · Free · no sign-up</small></div>
        </section>
        <div className="tsx-acts"><InstallBtn id={a.id} name={a.name} className="btn btn-primary btn-lg" label={`Install ${a.short}`} /><OpenBtn id={a.id} start={a.start} small={false} /><button type="button" className="btn btn-ghost" onClick={share} aria-label="Share"><Icon name="share" size={18} /></button></div>
        <div className="tsx-facts"><span><b>1</b><small>account & PIN</small></span><span><b>&lt;1 MB</b><small>on your phone</small></span><span><b>Auto</b><small>updates</small></span><span><b>KES 0</b><small>to install</small></span></div>
        <section className="tsx-sec"><b className="tsx-h">About this app</b><p>{a.about}</p>
          <ul className="tsx-feats">{info.features.map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul></section>
        {a.tabs?.length > 0 && <section className="tsx-sec"><b className="tsx-h">Inside the app</b><div className="tsx-inside" style={{ '--c': a.color }}>{a.tabs.map((t) => <span key={t.to}><Icon name={t.icon} size={22} />{t.label}</span>)}</div></section>}
        {a.shortcuts?.length > 0 && <section className="tsx-sec"><b className="tsx-h">Shortcuts</b><p className="small muted">Press and hold the app icon on your home screen for: {a.shortcuts.map((s) => s.name).join(' · ')}.</p></section>}
        <section className="card tsx-how"><b><Icon name="lock" size={16} /> Safety</b><p className="small muted">Made by Jamii. Uses your Jamii account; payments always ask for your PIN. Remove it any time like any other app — your account and data stay in Jamii.</p></section>
        <section className="tsx-sec"><b className="tsx-h">More apps</b><div className="tsx-strip">{FAMILY.filter((x) => x.id !== a.id && (!x.role || has(x.role))).map((x) => <Link key={x.id} to={`/jamiistore/${x.id}`} className="tsx-tile"><AppIcon id={x.id} size={60} /><b>{x.name}</b></Link>)}</div></section>
      </div>
    </Page>
  );
}