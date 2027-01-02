/** "Your Home, your way": what a person likes, then the look of their Home. New people come here once; it is always in the menu. */
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Page, useAsync } from '../components/ui.jsx';
import { ClipView, useClip } from '../home/blocks.jsx';
import { PICK_ICONS, STYLES, styleOf, suggest } from '../home/styles.js';
import { getPrefs, setPrefs } from '../prefs.js';
import './guest.css';
import './myhome.css';
import '../components/why.css';

const Drawing = ({ s }) => <span className="mh-draw" style={{ '--b': s.color }} aria-hidden="true"><i className="pay" />{s.draw.split(' ').map((k, i) => <i key={i} className={k}>{Array.from({ length: { tiles: 8, tools: 8, two: 2, row: 3, four: 4, tall: 3 }[k] || 0 }, (_, j) => <u key={j} />)}</i>)}</span>;

export default function MyHome() {
  const { merchants } = useAuth(), nav = useNavigate(), qs = new URLSearchParams(useLocation().search), fresh = qs.get('new') === '1', next = /^\/(?!\/)/.test(qs.get('next') || '') ? qs.get('next') : '/';
  const d = useAsync(() => api('/cbi/me'), []), [step, setStep] = useState(qs.get('step') === 'look' ? 1 : 0), [picks, setPicks] = useState(null), [style, setStyle] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), top = useRef(null);
  useEffect(() => { if (d.data && !picks) { setPicks(d.data.picks); setStyle(d.data.asked ? d.data.style : null); } }, [d.data, picks]);
  const kind = merchants?.[0]?.kind, best = suggest(picks || [], kind), chosen = style || best, go = (n) => { setStep(n); setErr(''); top.current?.scrollIntoView?.(); scrollTo(0, 0); };
  // saved after each step, so a person who leaves goes on from there
  const save = async (body, n) => { setBusy(true); setErr(''); try { await api('/cbi/me', { method: 'POST', body }); if (body.style) setPrefs({ homeStyle: body.style }); go(n); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const flip = (id) => setPicks((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const card = (s) => <button key={s.id} type="button" className={`mh-style ${chosen === s.id ? 'on' : ''}`} aria-pressed={chosen === s.id} onClick={() => setStyle(s.id)}><Drawing s={s} /><b>{s.name}</b><small>{s.sub}</small>{best === s.id && <em>Good for you</em>}{chosen === s.id && <span className="mh-tick"><Icon name="check" size={16} /></span>}</button>;
  return <Page title={['What do you like?', 'Choose your Home', 'Your Home is ready'][step]} subtitle={step < 2 ? `Step ${step + 1} of 2` : 'Jamii'} back={step === 1 ? undefined : fresh ? undefined : '/'} nav={false}>
    <div className="mh" ref={top}><Alert>{err || d.error}</Alert>
      {step === 0 && <><p className="mh-lead">Tap what you want to see. You can change it any time. Faith, health and politics are used only if you tap them, only for your feed, and never for adverts.</p>
        <div className="mh-picks">{d.data && picks ? d.data.interests.map((x) => <button key={x.id} type="button" className={picks.includes(x.id) ? 'on' : ''} aria-pressed={picks.includes(x.id)} onClick={() => flip(x.id)}><Icon name={picks.includes(x.id) ? 'check' : PICK_ICONS[x.id] || 'star'} size={19} />{x.name}</button>) : <span className="spinner" />}</div>
        <div className="mh-end"><Btn loading={busy} disabled={!picks} onClick={() => save({ picks }, 1)}>{picks?.length ? `Continue with ${picks.length}` : 'Continue'}</Btn><button type="button" className="link" disabled={!picks || busy} onClick={() => save({}, fresh ? 2 : 1)}>Skip</button></div></>}
      {step === 1 && <><p className="mh-lead">Scan to pay always stays in the bar below. The rest follows you.</p>
        <h3>By what you like</h3><div className="mh-styles">{STYLES.filter((s) => !s.work).map(card)}</div>
        <h3>By your work</h3><div className="mh-styles">{STYLES.filter((s) => s.work).map(card)}</div>
        <div className="mh-end"><Btn loading={busy} onClick={() => save({ style: chosen }, 2)}>{`Use ${styleOf(chosen).name}`}</Btn><button type="button" className="link" onClick={() => go(0)}>Back</button></div></>}
      {step === 2 && <><div className="mh-done"><Drawing s={styleOf(chosen)} /><b>{styleOf(chosen).name}</b><small>Your account is a Jamii Home account.</small></div>
        <Btn onClick={() => { setPrefs({ landing: '/' }); nav(next, { replace: true }); }}>{next === '/' ? 'Open my Home' : 'Continue'}</Btn>
        <div className="mh-next">{[['/start', 'wallet', 'Open your Jamii Wallet', 'Pay, send and get money'], ['/chat/number', 'call', 'Get your free number', 'Choose the last digits yourself'], ['/accounts', 'store', 'Add an account for your work', 'Shop, creator, school, transport and more']].map(([to, ic, t, s]) => <Link key={to} to={to} className="more-row"><span className="more-ico"><Icon name={ic} /></span><span className="grow"><b>{t}</b><span className="small muted">{s}</span></span><Icon name="chevron" size={18} /></Link>)}</div>
        <p className="mh-lead">You can do these later too. They are in the menu.</p></>}
    </div></Page>;
}

/** What CBI knows about me, and how to change it. */
export function CbiPage() {
  const d = useAsync(() => api('/cbi/me'), []), [note, setNote] = useState(''), [busy, setBusy] = useState(false), x = d.data;
  const again = async () => { if (!window.confirm('Forget everything CBI learned about you? What you chose yourself stays.')) return; setBusy(true); try { await api('/cbi/reset', { method: 'POST', body: {} }); setNote('Done. CBI starts again with what you chose.'); d.reload(); } catch (e) { setNote(e.message); } finally { setBusy(false); } };
  return <Page title="What CBI knows" subtitle="Your feed" back="/settings"><div className="mh"><Alert>{d.error}</Alert>
    <p className="mh-lead">CBI is Jamii's own brain. It looks at what you open, watch, save and hide, and puts more of what you like in your feed.</p>
    {x && (x.knows.length ? <section className="card mh-knows"><h3>You seem to like</h3>{x.knows.map((k) => <div key={k.name}><span>{k.name}</span><i><u style={{ width: `${k.part}%` }} /></i></div>)}</section> : <section className="card"><b>Nothing yet</b><p className="muted">Watch and open a few things, or choose what you like.</p></section>)}
    {x && <section className="card"><label className="sw"><span>Adverts that fit me<small>Off until you switch it on. Off or on, you see the same number of adverts.</small></span><input type="checkbox" checked={!!x.fitAds} disabled={busy} onChange={async (e) => { const fitAds = e.target.checked; setBusy(true); try { await api('/cbi/me', { method: 'POST', body: { fitAds } }); await d.reload(); } catch (z) { setNote(z.message); } finally { setBusy(false); } }} /></label></section>}
    <Link to="/my-home" className="btn btn-primary">Change what I like</Link><Btn variant="ghost" loading={busy} onClick={again}>Start again</Btn>{note && <p role="status" className="mh-lead">{note}</p>}
    <section className="card"><h3>What CBI never does</h3><p>It never works out your health, your religion or who you vote for, and adverts never use them. Your messages and calls are not read.</p></section>
  </div></Page>;
}
/** A shared clip opens here, also for people without an account. */
export function ClipPage() {
  const { id } = useParams(), nav = useNavigate(), d = useClip(id), c = d?.clip || (d && !d.error ? { id, title: 'Video', by: 'YouTube', at: Date.now(), views: 0 } : null);
  return <Page title="Watch" subtitle="Jamii" back="/"><Alert>{d?.error}</Alert>{c ? <div className="yc-page"><ClipView c={c} more={d.more} onPick={(x) => nav(`/news/v/${x.id}`, { replace: true })} /></div> : !d && <span className="spinner" />}</Page>;
}
