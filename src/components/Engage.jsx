/**
 * v13.4 Follow · Endorse · Comment · Share — one bar used on TV/radio channels, people, shops and products.
 * When you follow or endorse, you are listed first among the followers / endorsers.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { api, tokenStore } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from './Icon.jsx';
import SendToChat from '../pages/jamiichat/Share.jsx';
import { Alert, VerifiedTick, feedback } from './ui.jsx';
import { askSignIn } from './SignIn.jsx';
import { ReportButton, openReport } from './Report.jsx';

const REPORT_AS = { item: 'item', shop: 'shop', u: 'user', ch: 'station' };

/** Signed in: the share sheet also offers Ji Chat. */
const chatOn = () => !!tokenStore.get();

export const num = (n) => { n = Number(n || 0); return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'K' : String(n); };
const ago = (d) => { const s = (Date.now() - new Date(d).getTime()) / 1000; if (s < 60) return 'now'; if (s < 3600) return Math.floor(s / 60) + 'm'; if (s < 86400) return Math.floor(s / 3600) + 'h'; if (s < 604800) return Math.floor(s / 86400) + 'd'; return new Date(d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }); };
const ini = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export function Face({ p, size = 32 }) {
  const [bad, setBad] = useState(false);
  if (p?.photo && !bad) return <img className="face" src={p.photo} alt="" style={{ width: size, height: size }} onError={() => setBad(true)} />;
  let h = 0; for (const ch of String(p?.id || p?.name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return <span className="face ini" style={{ width: size, height: size, fontSize: size * 0.38, '--h': h % 360 }}>{ini(p?.name)}</span>;
}

export function Sheet({ title, onClose, children }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  return createPortal(
    <div className="pay-sheet-bg" onClick={onClose} role="presentation">
      <div className="pay-sheet eg-sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <span className="pay-sheet-grip" aria-hidden />
        <div className="eg-sheet-head"><b>{title}</b><button type="button" className="search-x" onClick={onClose} aria-label="Close"><Icon name="close" size={16} /></button></div>
        {children}
      </div>
    </div>, document.body);
}

/** Opens the person's own WhatsApp with the message ready: Jamii itself never writes to anybody. */
export const WaButton = ({ phone, text, children = 'Send it from my WhatsApp' }) => { const n = String(phone || '').replace(/\D/g, '').replace(/^0/, '254'); return <a className="btn btn-small btn-ghost" href={`https://wa.me/${n}?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">{children}</a>; };

/** Share to WhatsApp, Facebook, X, copy, or the phone's own share menu */
export function ShareSheet({ title, text, url, onClose, onShared }) {
  const [copied, setCopied] = useState(false);
  const msg = `${text || title} ${url}`;
  const done = () => { onShared?.(); };
  const open = (href) => { done(); window.open(href, '_blank', 'noopener'); };
  return (
    <Sheet title="Share" onClose={onClose}>
      {chatOn() && <><b className="small">Send in Ji Chat</b><SendToChat text={text || title} url={url} onDone={done} /></>}
      <div className="share-grid">
        <button type="button" onClick={() => open(`https://wa.me/?text=${encodeURIComponent(msg)}`)}><span className="sh-ico wa">WA</span>WhatsApp</button>
        <button type="button" onClick={() => { done(); location.href = `sms:?&body=${encodeURIComponent(msg)}`; }}><span className="sh-ico sms"><Icon name="chat" size={20} /></span>SMS</button>
        <button type="button" onClick={() => open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`)}><span className="sh-ico fb">f</span>Facebook</button>
        <button type="button" onClick={() => open(`https://x.com/intent/post?text=${encodeURIComponent(msg)}`)}><span className="sh-ico x">X</span>X</button>
        <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(url); } catch { /* old phone */ } setCopied(true); done(); }}><span className="sh-ico cp"><Icon name={copied ? 'check' : 'link'} size={20} /></span>{copied ? 'Copied' : 'Copy link'}</button>
        {typeof navigator !== 'undefined' && navigator.share && <button type="button" onClick={() => navigator.share({ title, text, url }).then(done).catch(() => {})}><span className="sh-ico more"><Icon name="share" size={20} /></span>More</button>}
      </div>
      <div className="share-url small muted">{url}</div>
    </Sheet>
  );
}

function PeopleSheet({ kind, id, tab: tab0, onClose }) {
  const [tab, setTab] = useState(tab0), [only, setOnly] = useState('');
  const [list, setList] = useState(null);
  useEffect(() => { setList(null); api(`/engage/${kind}/${id}/${tab}${tab === 'endorsers' && only ? `?only=${only}` : ''}`).then(setList).catch(() => setList({ items: [], total: 0 })); }, [kind, id, tab, only]);
  return (
    <Sheet title={tab === 'followers' ? 'Followers' : 'Endorsed by'} onClose={onClose}>
      <div className="seg">{kind !== 'item' && <button type="button" className={tab === 'followers' ? 'on' : ''} onClick={() => setTab('followers')}>Followers</button>}<button type="button" className={tab === 'endorsers' ? 'on' : ''} onClick={() => setTab('endorsers')}>Endorsed by</button></div>
      {tab === 'endorsers' && list && (list.people > 0 || list.businesses > 0) && <div className="chips eg-only">
        <button type="button" className={`chip ${!only ? 'on' : ''}`} onClick={() => setOnly('')}>All {num((list.people || 0) + (list.businesses || 0))}</button>
        <button type="button" className={`chip ${only === 'people' ? 'on' : ''}`} onClick={() => setOnly('people')}><Icon name="user" size={13} /> People {num(list.people || 0)}</button>
        <button type="button" className={`chip ${only === 'businesses' ? 'on' : ''}`} onClick={() => setOnly('businesses')}><Icon name="store" size={13} /> Businesses {num(list.businesses || 0)}</button>
      </div>}
      {tab === 'endorsers' && <p className="small muted" style={{ margin: '4px 0 0' }}>Only verified people and verified businesses can endorse.</p>}
      <div className="eg-people">
        {!list && <div className="lv-skel"><div /></div>}
        {list && !list.items.length && <p className="small muted center">No one yet — be the first.</p>}
        {list?.items.map((p) => (
          <Link key={`${p.kind || 'u'}${p.id}`} to={p.kind === 'shop' ? `/market/shop/${p.id}` : `/live/u/${p.id}`} className="eg-person" onClick={onClose}>
            <Face p={p} size={40} /><span className="grow"><b>{p.me && p.kind !== 'shop' ? 'You' : p.name}{p.verified && <VerifiedTick size={12} />}</b>{p.kind === 'shop' && <span className="small muted"><Icon name="store" size={12} /> Business{p.me ? ' · yours' : ''}</span>}{p.note && <span className="small muted">“{p.note}”</span>}</span>
          </Link>
        ))}
        {list && list.next != null && <p className="small muted center">and more…</p>}
      </div>
    </Sheet>
  );
}

/** Endorse: as yourself or as one of your verified businesses. Only verified people and businesses may endorse. */
function EndorseSheet({ name, onClose, onDone, already, canEndorse, asList = [], endorsedAs = [] }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false), [as, setAs] = useState('');
  const mineAs = as ? endorsedAs.includes(as) : already;
  if (!canEndorse) return (
    <Sheet title={`Endorse ${name}`} onClose={onClose}>
      <p style={{ margin: 0 }}><Icon name="verified" size={16} /> Endorsements are a trust mark, so only <b>verified people</b> and <b>verified businesses</b> can give them.</p>
      <p className="small muted" style={{ margin: 0 }}>Send a photo of your ID once in your Jamii Wallet. When Jamii has checked it, your name gets the tick and you can endorse people, businesses and products you trust.</p>
      <Link to="/wallet" className="btn btn-primary btn-lg" onClick={onClose}>Get verified</Link>
    </Sheet>
  );
  return (
    <Sheet title={mineAs ? 'Your endorsement' : `Endorse ${name}`} onClose={onClose}>
      <p className="small muted" style={{ margin: 0 }}>Tell others you trust {name}. Your name (or your business) is shown with your endorsement.</p>
      {asList.length > 0 && <div className="chips"><span className="small muted">Endorse as</span><button type="button" className={`chip ${!as ? 'on' : ''}`} onClick={() => setAs('')}>Me</button>{asList.map((x) => <button key={x.id} type="button" className={`chip ${as === x.id ? 'on' : ''}`} onClick={() => setAs(x.id)}><Icon name="store" size={13} /> {x.name}</button>)}</div>}
      <div className="chips">{['Honest and reliable', 'Top quality', 'Always on time', 'Very professional', 'Great value'].map((x) => <button key={x} type="button" className={`chip ${note === x ? 'on' : ''}`} onClick={() => setNote(x)}>{x}</button>)}</div>
      <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Add a few words (optional)" aria-label="Endorsement note" />
      <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={async () => { setBusy(true); await onDone(true, note, as); setBusy(false); }}><Icon name="verified" size={18} /> {mineAs ? 'Update' : 'Endorse'}</button>
      {mineAs && <button type="button" className="link" onClick={() => onDone(false, '', as)}>Take back the endorsement</button>}
    </Sheet>
  );
}

export function useEngage(kind, id) {
  const [s, setS] = useState(null);
  const load = () => api(`/engage/${kind}/${id}`).then(setS).catch(() => {});
  useEffect(() => { if (id) load(); }, [kind, id]); // eslint-disable-line react-hooks/exhaustive-deps
  return [s, setS, load];
}

/**
 * The bar. Props: kind ('ch'|'u'|'shop'|'item'), id, name, labels (optional: { endorse, comments }),
 * comments: show the comment section under the bar (default true), title for comments.
 */
export default function Engage({ kind, id, name, shareText, comments = true, commentsTitle, endorseLabel = 'Endorse', compact, endorse: canEndorse = true, report }) {
  const { user } = useAuth();
  const [s, setS, load] = useEngage(kind, id);
  const [sheet, setSheet] = useState(null), [shops, setShops] = useState([]);
  const listRef = useRef(null);
  useEffect(() => { if (user && sheet === 'endorse') api('/market/my/shops').then((r) => setShops(r.items || r.shops || [])).catch(() => {}); }, [user?.id, sheet]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <div className="eg-bar eg-loading" aria-hidden><span /><span /><span /><span /></div>;
  const follow = async () => {
    const r = await api(`/engage/${kind}/${id}/follow`, { method: 'POST', body: { on: !s.following } });
    feedback(true);
    setS({ ...s, following: r.following, followers: r.followers,
      followersPreview: r.following ? [{ id: user?.id, name: user?.name, me: true, verified: !!user?.verified }, ...s.followersPreview.filter((p) => !p.me)] : s.followersPreview.filter((p) => !p.me) });
  };
  const endorse = async (on, note, as) => {
    let r; try { r = await api(`/engage/${kind}/${id}/endorse`, { method: 'POST', body: { on, note, shopId: as || undefined } }); } catch (e) { alert(e.message); return; }
    setSheet(null); feedback(true);
    if (as) { setS({ ...s, endorsements: r.endorsements, endorsed_as: on ? [...(s.endorsed_as || []), as] : (s.endorsed_as || []).filter((x) => x !== as), endorsed_businesses: (s.endorsed_businesses || 0) + (on ? 1 : -1) }); return; }
    setS({ ...s, endorsed: r.endorsed, endorsements: r.endorsements, myNote: on ? note || null : null,
      endorsers: on ? [{ id: user?.id, name: user?.name, me: true, note: note || null }, ...s.endorsers.filter((p) => !p.me)] : s.endorsers.filter((p) => !p.me) });
  };
  const myShops = shops.filter((x) => x.status === 'verified' && x.id !== s.shop_id);
  const url = typeof location !== 'undefined' ? location.href : '';
  const fp = s.followersPreview || [];
  const others = s.followers - Math.min(fp.length, 2);
  return (
    <section className={`eg ${compact ? 'compact' : ''}`}>
      <div className="eg-bar">
        {s.canFollow && <button type="button" className={`eg-btn ${s.following ? 'on' : 'primary'}`} onClick={follow}><Icon name={s.following ? 'check' : 'plus'} size={17} /><span>{s.following ? 'Following' : 'Follow'}</span>{s.followers > 0 && <b>{num(s.followers)}</b>}</button>}
        {!s.mine && canEndorse && s.can_be_endorsed !== false && <button type="button" className={`eg-btn ${s.endorsed ? 'on' : ''}`} onClick={() => (user ? setSheet('endorse') : askSignIn())}><Icon name="verified" size={17} /><span>{s.endorsed ? 'Endorsed' : endorseLabel}</span>{s.endorsements > 0 && <b>{num(s.endorsements)}</b>}</button>}
        {comments && <button type="button" className="eg-btn" onClick={() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><Icon name="chat" size={17} /><b>{num(s.comments)}</b></button>}
        <button type="button" className="eg-btn" onClick={() => setSheet('share')}><Icon name="share" size={17} /><span>Share</span>{s.shares > 0 && <b>{num(s.shares)}</b>}</button>
        {!s.mine && <ReportButton type={report?.type || REPORT_AS[kind]} id={report?.id || id} name={name} className="eg-btn" size={17} />}
      </div>
      {(s.followers > 0 || s.endorsements > 0) && (
        <button type="button" className="eg-social" onClick={() => setSheet(s.followers > 0 && s.canFollow !== false ? 'followers' : 'endorsers')}>
          <span className="eg-faces">{[...fp.slice(0, 3), ...(fp.length ? [] : s.endorsers.slice(0, 3))].map((p) => <Face key={p.id} p={p} size={24} />)}</span>
          <span className="eg-social-text">
            {s.followers > 0 && <>Followed by <b>{fp.slice(0, 2).map((p) => (p.me ? 'you' : p.name.split(' ')[0])).join(', ')}</b>{others > 0 && <> and <b>{num(others)} {others === 1 ? 'other' : 'others'}</b></>}</>}
            {s.followers > 0 && s.endorsements > 0 && ' · '}
            {s.endorsements > 0 && <><Icon name="verified" size={13} /> Endorsed by {num(s.endorsed_people ?? s.endorsements)} {(s.endorsed_people ?? s.endorsements) === 1 ? 'person' : 'people'}{s.endorsed_businesses > 0 && <> · <b>{num(s.endorsed_businesses)} business{s.endorsed_businesses === 1 ? '' : 'es'}</b></>}</>}
          </span>
          <Icon name="chevron" size={14} />
        </button>
      )}
      {s.endorsers?.find((p) => p.note && !p.me) && (
        <div className="eg-quote"><Face p={s.endorsers.find((p) => p.note && !p.me)} size={26} /><span>“{s.endorsers.find((p) => p.note && !p.me).note}” <b>— {s.endorsers.find((p) => p.note && !p.me).name.split(' ')[0]}</b></span></div>
      )}
      {comments && <div ref={listRef}><Comments kind={kind} id={id} summary={s} onCount={(n) => setS((x) => ({ ...x, comments: n }))} title={commentsTitle} reload={load} /></div>}
      {sheet === 'share' && <ShareSheet title={name} text={shareText || `${name} on Jamii`} url={url} onClose={() => setSheet(null)} onShared={() => api(`/engage/${kind}/${id}/share`, { method: 'POST' }).then((r) => setS((x) => ({ ...x, shares: r.shares }))).catch(() => {})} />}
      {(sheet === 'followers' || sheet === 'endorsers') && <PeopleSheet kind={kind} id={id} tab={sheet} onClose={() => setSheet(null)} />}
      {sheet === 'endorse' && <EndorseSheet name={name} already={s.endorsed} canEndorse={s.can_endorse !== false} asList={myShops} endorsedAs={s.endorsed_as || []} onClose={() => setSheet(null)} onDone={endorse} />}
    </section>
  );
}

export function Comments({ kind, id, summary = null, onCount, title = 'Comments' }) {
  const { user } = useAuth();
  const [items, setItems] = useState(summary?.latest || []);
  const [count, setCount] = useState(summary?.comments || 0);
  const [text, setText] = useState('');
  const [reply, setReply] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState((summary?.comments || 0) > (summary?.latest?.length || 0));
  const [mod, setMod] = useState(!!summary?.canModerate);
  const inp = useRef(null);
  useEffect(() => { if (summary) { setItems(summary.latest || []); setCount(summary.comments || 0); setMod(!!summary.canModerate); } }, [summary?.target]); // eslint-disable-line react-hooks/exhaustive-deps
  // used on its own (no summary passed): load the comments itself
  useEffect(() => {
    if (summary !== null) return;
    api(`/engage/${kind}/${id}`).then((x) => { setItems(x.latest || []); setCount(x.comments || 0); setMore((x.comments || 0) > (x.latest || []).length); setMod(!!x.canModerate); }).catch(() => {});
  }, [kind, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const send = async (e) => {
    e.preventDefault(); if (!text.trim()) return;
    setBusy(true); setErr('');
    try {
      const r = await api(`/engage/${kind}/${id}/comments`, { method: 'POST', body: { body: text.trim(), parentId: reply?.id } });
      setItems((x) => [...x, r.comment]); setCount((n) => { onCount?.(n + 1); return n + 1; }); setText(''); setReply(null); feedback(true);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const remove = async (c) => { await api(`/engage/comments/${c.id}`, { method: 'DELETE' }); setItems((x) => x.filter((y) => y.id !== c.id)); setCount((n) => { onCount?.(n - 1); return n - 1; }); };
  const older = async () => { const r = await api(`/engage/${kind}/${id}/comments?before=${encodeURIComponent(items[0]?.created_at || new Date().toISOString())}`); setItems((x) => [...r.items, ...x]); setMore(r.more); };
  const top = items.filter((c) => !c.parent_id || !items.some((p) => p.id === c.parent_id));
  const kids = (c) => items.filter((k) => k.parent_id === c.id);
  const row = (c, child) => (
    <div key={c.id} className={`eg-c ${child ? 'child' : ''}`}>
      <Link to={`/live/u/${c.user_id}`}><Face p={{ id: c.user_id, name: c.name, photo: c.photo }} size={child ? 28 : 34} /></Link>
      <div className="grow">
        <div className="eg-c-bubble"><b>{c.user_id === user?.id ? 'You' : c.name}{c.verified && <VerifiedTick size={11} />}</b><span>{c.body}</span></div>
        <div className="eg-c-meta"><span>{ago(c.created_at)}</span>{!child && <button type="button" onClick={() => { setReply(c); inp.current?.focus(); }}>Reply</button>}{(c.user_id === user?.id || mod) && <button type="button" onClick={() => remove(c)}>Remove</button>}{c.user_id !== user?.id && <button type="button" onClick={() => openReport({ type: 'comment', id: c.id, name: c.body })}>Report</button>}</div>
        {!child && kids(c).map((k) => row(k, true))}
      </div>
    </div>
  );
  return (
    <section className="eg-comments">
      <div className="lv-row-head"><h3><Icon name="chat" size={18} />{title}<span className="small muted eg-count">{num(count)}</span></h3></div>
      {more && <button type="button" className="link small" onClick={older}>See earlier comments</button>}
      {!items.length && <p className="small muted">No comments yet. Start the conversation 👋</p>}
      <div className="eg-c-list">{top.map((c) => row(c, false))}</div>
      <Alert>{err}</Alert>
      <form className="lv-chat-input eg-input" onSubmit={send}>
        <Face p={{ id: user?.id, name: user?.name }} size={32} />
        <div className="grow">
          {reply && <div className="eg-replying small">Replying to <b>{reply.name}</b> <button type="button" onClick={() => setReply(null)} aria-label="Cancel reply">×</button></div>}
          <input ref={inp} value={text} onChange={(e) => setText(e.target.value)} placeholder={reply ? 'Write a reply…' : 'Write a comment…'} maxLength={500} aria-label="Comment" />
        </div>
        <button className="btn btn-primary btn-small" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" size={16} /></button>
      </form>
    </section>
  );
}