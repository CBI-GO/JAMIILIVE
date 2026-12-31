// NEW: src/components/InvestorWelcome.jsx
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';
import { apiUrl } from '../api.js';
import { useDemo } from './DemoMode.jsx';

const FEATURES = [
  ['Onea', 'Creators, communities, schools and public pages in one Kenyan feed.', 'users', '/onea'],
  ['Reels + Live', 'Vertical video, YouTube, TV and radio discovery built into the same experience.', 'play', '/onea/reels'],
  ['Market + Events', 'Products, offers, jobs and events can move directly from discovery to action.', 'bag', '/market'],
];

// Sample people and pages only: Jamii never shows made-up posts as if real people or companies wrote them.
const POSTS = [
  {
    name: 'Wanjiru K. (sample)', handle: '@sample_creator', tag: 'Creator',
    image: apiUrl(`/demo/pic/${encodeURIComponent('🎉')}~0`),
    text: 'Saturday plan: market in the morning, football in the afternoon, live music at night. All found on one feed. 🇰🇪', likes: '128', comments: '14'
  },
  {
    name: 'Sauti Studio (sample)', handle: '@sample_station', tag: 'Media',
    image: apiUrl(`/demo/pic/${encodeURIComponent('📻')}~2`),
    text: 'Morning show is live now. Listen, comment and see the programme guide in the same app.', likes: '86', comments: '22'
  },
  {
    name: 'Mama Mboga Fresh (sample)', handle: '@sample_shop', tag: 'Business',
    image: apiUrl(`/demo/pic/${encodeURIComponent('🥦')}~5`),
    text: 'Fresh sukuma and tomatoes today. Tap the post, open the shop, order for delivery.', likes: '41', comments: '6'
  },
];

function Avatar({ name }) {
  return <span className="inv-avatar" aria-hidden="true">{name.split(' ').map((x) => x[0]).join('').slice(0, 2)}</span>;
}

export default function InvestorWelcome() {
  const demo = useDemo(); if (!demo?.demo) return null; // only while the owner has the demo switched on
  return <section className="inv-welcome" aria-label="Onea product preview">
    <div className="inv-glow" aria-hidden="true" />
    <div className="inv-kicker"><span className="inv-live-dot" /> PRODUCT PREVIEW · SAMPLE CONTENT</div>
    <div className="inv-copy">
      <div>
        <h2>One feed for <em>Kenya.</em></h2>
        <p>People discover what is happening, who is worth following, what is live, what is for sale and where to go next — without leaving Jamii.</p>
        <div className="inv-actions">
          <Link className="btn btn-primary btn-lg" to="/onea">Explore Onea <Icon name="chevron" size={18} /></Link>
          <Link className="inv-secondary" to="/onea/reels"><Icon name="play" size={17} /> Watch Reels</Link>
        </div>
      </div>
      <div className="inv-proof">
        <div><b>Social</b><span>posts, reels, groups</span></div>
        <div><b>Market</b><span>shops, auctions, delivery</span></div>
        <div><b>Live</b><span>Kenyan TV & radio</span></div>
        <div><b>Pay</b><span>QR, M-Pesa, wallet</span></div>
      </div>
    </div>

    <div className="inv-feed-preview">
      <div className="inv-feed-head"><div><span className="inv-mini-live" /> Live Kenya feed</div><span>Demo content</span></div>
      <div className="inv-posts">
        {POSTS.map((p) => <article className="inv-post" key={p.handle}>
          <div className="inv-post-head"><Avatar name={p.name} /><span><b>{p.name}</b><small>{p.handle} · {p.tag}</small></span><button type="button">Follow</button></div>
          <p>{p.text}</p>
          <img src={p.image} alt="" loading="lazy" />
          <div className="inv-engage"><span>♡ {p.likes}</span><span>◯ {p.comments}</span><span>↗ Share</span></div>
        </article>)}
      </div>
    </div>

    <div className="inv-features">
      {FEATURES.map(([title, text, icon, to]) => <Link key={title} to={to} className="inv-feature"><span><Icon name={icon} size={20} /></span><div><b>{title}</b><small>{text}</small></div><Icon name="chevron" size={17} /></Link>)}
    </div>
    <div className="inv-disclaimer">These are sample accounts and sample posts made to show how Jamii works. They are not real people or real numbers.</div>
  </section>;
}