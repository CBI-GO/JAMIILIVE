/**
 * v18.1 EXPLORE — what is on Jamii, without signing in.
 * Reads the read-only /api/discover routes (verified shops and their items, public Jamii Profiles, upcoming events,
 * open jobs, personal posts). Tapping anything that needs an account sends the visitor to sign in.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, kes } from '../api.js';
import { Logo } from '../components/Icon.jsx';
import { DemoStats } from '../components/DemoMode.jsx';
import Feed from '../components/Feed.jsx';
import { Img, ItemCard } from './Market.jsx';

const TABS = [['all', 'Everything'], ['products', 'Products'], ['shops', 'Shops'], ['events', 'Events'], ['people', 'People'], ['jobs', 'Jobs'], ['posts', 'Posts']];
const when = (d) => new Date(d).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const ago = (d) => { const s = (Date.now() - new Date(d).getTime()) / 1000; if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`; if (s < 86400) return `${Math.floor(s / 3600)}h ago`; return `${Math.floor(s / 86400)}d ago`; };

function useLoad(path) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  useEffect(() => {
    let live = true;
    setState({ data: null, error: '', loading: true });
    api(path).then((data) => live && setState({ data, error: '', loading: false })).catch((e) => live && setState({ data: null, error: e.message, loading: false }));
    return () => { live = false; };
  }, [path]);
  return state;
}

function Empty({ what }) {
  return <p className="muted center" style={{ padding: '28px 12px' }}>No {what} to show yet. Check back soon.</p>;
}
function Shell({ s, what, children }) {
  if (s.loading) return <p className="muted center" style={{ padding: 28 }}>Loading…</p>;
  if (s.error) return <p className="muted center" style={{ padding: 28 }}>{s.error}</p>;
  return children || <Empty what={what} />;
}

function Products() {
  const s = useLoad('/discover/market');
  const d = s.data;
  const rows = d ? [['Trending now', d.trending], ['Just added', d.fresh], ['Services near you', d.services], ['Houses and shops to rent', d.rentals], ['Live auctions', d.auctions]].filter(([, x]) => x?.length) : [];
  return (
    <Shell s={s} what="products">
      {rows.length ? rows.map(([title, items]) => (
        <section key={title} className="mk-row">
          <div className="section-head"><h3>{title}</h3></div>
          <div className="mk-scroll">{items.map((it) => <ItemCard key={it.id} it={it} />)}</div>
        </section>
      )) : null}
    </Shell>
  );
}

function Shops() {
  const s = useLoad('/discover/market');
  const shops = s.data?.shops || [];
  return (
    <Shell s={s} what="shops">
      {shops.length ? <div className="xp-grid">{shops.map((x) => (
        <Link key={x.id} to={`/market/shop/${x.id}`} className="xp-card">
          <div className="xp-cover"><Img src={x.cover_url} seed={x.id + 'c'} alt="" /></div>
          <div className="xp-row"><span className="xp-logo"><Img src={x.logo_url} seed={x.id} alt="" /></span>
            <div><b>{x.name}</b><span className="small muted">{x.area} · {x.items} items · {x.followers} followers</span></div></div>
        </Link>))}</div> : null}
    </Shell>
  );
}

function Events() {
  const s = useLoad('/discover/events');
  const list = s.data?.events || [];
  return (
    <Shell s={s} what="events">
      {list.length ? <div className="xp-grid">{list.map((e) => (
        <Link key={e.id} to={`/events/${e.id}`} className="xp-card">
          <div className="xp-cover"><Img src={e.cover_url} seed={e.id} alt="" /></div>
          <div className="xp-body"><b>{e.title}</b><span className="small muted">{when(e.starts_at)}</span><span className="small muted">{e.venue}</span>
            <span className="small">{Number(e.price) > 0 ? kes(e.price) : 'Free'} · {e.going} going</span></div>
        </Link>))}</div> : null}
    </Shell>
  );
}

function People() {
  const s = useLoad('/discover/people');
  const list = s.data?.people || [];
  return (
    <Shell s={s} what="profiles">
      {list.length ? <div className="xp-grid">{list.map((p) => (
        <Link key={p.id} to={`/profiles/${p.id}`} className="xp-card xp-person">
          <span className="xp-avatar"><Img src={p.photo_url} seed={p.id} alt="" /></span>
          <div className="xp-body"><b>{p.name}</b><span className="small muted">{p.headline}</span><span className="small muted">{p.location}</span>
            <span className="xp-tags">{(p.skills || []).slice(0, 3).map((k) => <i key={k}>{k}</i>)}</span>
            <span className="small">{p.connections} connections · {p.endorsements} endorsements{p.open_to_work ? ' · Open to work' : ''}</span></div>
        </Link>))}</div> : null}
    </Shell>
  );
}

function Jobs() {
  const s = useLoad('/discover/jobs');
  const list = s.data?.jobs || [];
  return (
    <Shell s={s} what="jobs">
      {list.length ? <div className="xp-grid">{list.map((j) => (
        <Link key={j.id} to={`/jobs/${j.id}`} className="xp-card xp-person">
          <span className="xp-avatar"><Img src={j.logo_url} seed={j.shop_id} alt="" /></span>
          <div className="xp-body"><b>{j.title}</b><span className="small muted">{j.company} · {j.location}</span>
            <span className="small">{String(j.job_type || '').replace('_', ' ')}{j.pay ? ` · ${j.pay}` : ''}</span></div>
        </Link>))}</div> : null}
    </Shell>
  );
}

function Posts() {
  const s = useLoad('/discover/posts');
  const list = s.data?.posts || [];
  return (
    <Shell s={s} what="posts">
      {list.length ? <div className="xp-posts">{list.map((p) => (
        <article key={p.id} className="xp-post">
          <header><span className="xp-avatar sm"><Img src={p.user_photo} seed={p.user_id} alt="" /></span>
            <div><b>{p.user_name}</b><span className="small muted">{p.user_headline || 'Jamii member'} · {ago(p.created_at)}</span></div></header>
          {p.body && <p>{p.body}</p>}
          {(p.media || []).slice(0, 1).map((m, i) => (m.type === 'video'
            ? <video key={i} src={m.url} controls preload="metadata" playsInline />
            : <Img key={i} src={m.url} seed={p.id} alt="" />))}
          <footer className="small muted">♥ {p.likes} · {p.comments} comments</footer>
        </article>))}</div> : null}
    </Shell>
  );
}

export default function Explore() {
  const [tab, setTab] = useState('all');
  return (
    <div className="xp">
      <header className="xp-top">
        <Link to="/welcome" aria-label="Jamii"><Logo size={34} /></Link>
        <Link to="/login" className="btn btn-primary btn-sm">Sign in</Link>
      </header>
      <h2 className="xp-title">Explore Jamii</h2>
      <p className="muted xp-sub">Shops, products, events, people and jobs. Browse freely, sign in when you want to buy, book or connect.</p>
      <DemoStats />
      <div className="chips xp-tabs" role="tablist">
        {TABS.map(([k, v]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{v}</button>)}
      </div>
      {tab === 'all' && <Feed endpoint="/discover/feed" title="Popular on Jamii" sub="Products, shops, events, people and more" />}
      {tab === 'products' && <Products />}
      {tab === 'shops' && <Shops />}
      {tab === 'events' && <Events />}
      {tab === 'people' && <People />}
      {tab === 'jobs' && <Jobs />}
      {tab === 'posts' && <Posts />}
    </div>
  );
}