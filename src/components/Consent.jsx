/** Asking before anything from another company loads. See lib/consent.js. */
import { Link, useLocation } from 'react-router-dom';
import { allowNow, choose, useConsent } from '../lib/consent.js';
import './consent.css';

/** Stands where the video would be, until the person says yes. */
export function Ask({ from, kind = 'video', small }) {
  const google = from === 'YouTube', what = kind === 'map' ? 'map' : 'video';
  return <div className={`cs-ask ${small ? 'small' : ''}`} role="group" aria-label={`This ${what} comes from ${from}`}>
    <b>{`This ${what} comes from ${from}`}</b>
    <p>{google ? 'Playing it connects your phone to YouTube (Google). YouTube sees your internet address and may use cookies.' : `Opening it connects your phone to ${from}, which sees your internet address.`}</p>
    <span><button type="button" onClick={(e) => { e.stopPropagation(); allowNow(kind); }}>{kind === 'map' ? 'Show the map' : 'Play'}</button><button type="button" onClick={(e) => { e.stopPropagation(); choose({ [kind]: true }); }}>Always allow</button></span>
  </div>;
}
export function Gate({ kind = 'video', from, small, children }) { const c = useConsent(); return c[kind] ? children : <Ask from={from} kind={kind} small={small} />; }

const WHERE = /^\/($|welcome|live|onea|news|netiplay|search)/;
/** Asked once, where such videos are. Both answers are one tap and look the same. */
export function ConsentBar() {
  const c = useConsent(), { pathname } = useLocation();
  if (c.answered || !WHERE.test(pathname)) return null;
  return <section className="cs-bar" role="region" aria-label="Your privacy choice"><div>
    <b>Your privacy choice</b>
    <p>Videos, TV and maps come from other companies, such as YouTube. They see your internet address and may use cookies. May we load them? <Link to="/cookies">Read more or choose</Link></p>
    <span><button type="button" onClick={() => choose({ video: false, map: false })}>Only what is needed</button><button type="button" onClick={() => choose({ video: true, map: true })}>Allow all</button></span>
  </div></section>;
}
