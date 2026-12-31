/** Adverts, the same everywhere: always marked "Ad", always open the business's own page. <AdSlot place="feed" /> shows nothing when no advert is running there. */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Icon from './Icon.jsx';
import { askWhy } from './Why.jsx';
import '../pages/services/services.css';

const seen = new Set(), hit = (run, what) => run && api(`/adverts/hit/${run}`, { method: 'POST', body: { what } }).catch(() => { });
/** For adverts drawn somewhere else (in a status): counted once, like the cards. */
export const adSeen = (run) => { if (!seen.has(run)) { seen.add(run); hit(run, 'seen'); } }, adTap = (run) => hit(run, 'tap');
export function AdCard({ a, where }) {
  const ref = useRef(null), [gone, setGone] = useState('');
  useEffect(() => {
    if (!a.run || seen.has(a.run) || !('IntersectionObserver' in window)) return undefined;
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { o.disconnect(); if (!seen.has(a.run)) { seen.add(a.run); hit(a.run, 'seen'); } } }, { threshold: 0.6 });
    o.observe(ref.current); return () => o.disconnect();
  }, [a.run]);
  if (gone) return <p className="ad-gone" role="status">{gone}</p>;
  const card = <Link ref={ref} to={a.to} className="ad-one" onClick={() => hit(a.run, 'tap')}>
    {a.image && <img src={a.image} alt="" loading="lazy" onError={(e) => e.currentTarget.remove()} />}
    <span className="grow">{a.offer && <span className="ad-offer">{a.offer}</span>}<b>{a.title}</b>{a.body && <p>{a.body}</p>}
      <small><span className="ad-mark">Ad</span>{a.business}{a.verified && <Icon name="verified" size={13} />}{where && <span>· {where}</span>}</small></span>
    <span className="ad-go">{a.button}</span>
  </Link>;
  return a.run ? <div className="ad-box">{card}<button type="button" className="ad-q" aria-label="Why this advert?" onClick={() => askWhy({ t: 'run', id: a.run, onHide: setGone })}><Icon name="dots" size={18} /></button></div> : card;
}
export default function AdSlot({ place, county, n = 1 }) {
  const [items, setItems] = useState([]);
  useEffect(() => { let on = true; api(`/adverts/show?place=${place}&n=${n}${county ? `&county=${encodeURIComponent(county)}` : ''}`).then((r) => on && setItems(r.items)).catch(() => { }); return () => { on = false; }; }, [place, county, n]);
  return items.length ? <div className="sv-list ad-slot">{items.map((a) => <AdCard key={a.run} a={a} />)}</div> : null;
}
