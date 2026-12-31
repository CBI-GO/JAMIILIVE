/**
 * Chat Mail: real email inside Ji Chat, name@jiichat.com.
 *   /chat/mail            choose an address · the inbox, folders, labels, search, several at once
 *   /chat/mail/m/:id      a conversation: files, pictures, answer, team notes
 *   /chat/mail/write      a new email: saves itself, files, templates, Quick AI, send later, take back
 *   /chat/mail/settings   signature, away answer, rules, labels, blocked, templates, team and more addresses for a business
 *   /admin/mail           the owner connects the mail host
 * What others wrote is shown in a closed frame: no programs, and pictures from the internet only when the person says so.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, uploadRaw } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Field, Page, VerifiedTick, useAsync } from '../../components/ui.jsx';
import { initials, size } from './lib.jsx';
import './mail.css';

const FOLDERS = [['inbox', 'Inbox', 'mail'], ['starred', 'Starred', 'star'], ['snoozed', 'Snoozed', 'clock'], ['sent', 'Sent', 'send'], ['drafts', 'Drafts', 'doc'], ['outbox', 'Going out', 'upload'], ['archive', 'Archive', 'archive'], ['all', 'All mail', 'layers'], ['spam', 'Spam', 'alert'], ['trash', 'Bin', 'trash']];
const nameOf = (w) => w?.name || w?.address?.split('@')[0] || '';
const day = (t) => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', ...(d.getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) }); };
const long = (t) => new Date(t).toLocaleString('en-KE', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const hue = (s) => [...String(s)].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 360, 7);
const Ava = ({ w, s = 40 }) => <span className="jm-ava" style={{ '--h': hue(w?.address), width: s, height: s, fontSize: s * 0.38 }}>{initials(nameOf(w))}</span>;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lines = (s) => esc(s).split('\n').map((l) => `<div>${l || '<br>'}</div>`).join('');
const act = (ids, what, value, all = true) => api('/mail/act', { method: 'POST', body: { ids, what, value: value ?? null, all } });
const bus = (d) => dispatchEvent(new CustomEvent('jm:say', { detail: d }));

/** Only plain writing marks stay: a draft or a pasted text can never carry a program. */
const KEEP = new Set(['A', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'P', 'DIV', 'SPAN', 'BR', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'HR', 'TABLE', 'TBODY', 'THEAD', 'TR', 'TD', 'TH', 'FONT', 'PRE', 'CODE']);
export function clean(html) {
  const d = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html');
  d.querySelectorAll('script,style,iframe,object,embed,form,input,button,link,meta,svg,math,template,noscript,img,video,audio').forEach((e) => e.remove());
  for (const e of [...d.body.querySelectorAll('*')]) {
    if (!KEEP.has(e.tagName)) { e.replaceWith(...e.childNodes); continue; }
    for (const a of [...e.attributes]) if (!(a.name === 'href' && /^(https?:|mailto:|tel:)/i.test(a.value.trim())) && !(a.name === 'color' && e.tagName === 'FONT') && !(a.name === 'style' && /^[\w\s:;#%.,()-]*$/.test(a.value) && !/url|expression|position/i.test(a.value))) e.removeAttribute(a.name);
  }
  return d.body.innerHTML;
}

/** The line at the bottom: "Sent · Undo". */
function Snack() {
  const [s, setS] = useState(null), t = useRef(0);
  useEffect(() => { const f = (e) => { setS(e.detail); clearTimeout(t.current); t.current = setTimeout(() => setS(null), e.detail.ms || 5000); }; addEventListener('jm:say', f); return () => { removeEventListener('jm:say', f); clearTimeout(t.current); }; }, []);
  useEffect(() => { const k = sessionStorage.getItem('jm_say'); if (k) { sessionStorage.removeItem('jm_say'); const d = JSON.parse(k), ms = d.until - Date.now(); if (ms > 500) bus({ ...d, ms }); } }, []);
  if (!s) return null;
  return <div className="jm-snack" role="status"><span>{s.text}</span>{s.undo && <button type="button" onClick={async () => { setS(null); try { await api(`/mail/undo/${s.undo}`, { method: 'POST' }); location.assign(`/chat/mail/write?box=${s.box}&draft=${s.undo}`); } catch (e) { bus({ text: e.message }); } }}>Undo</button>}{s.back && <button type="button" onClick={() => { setS(null); s.back(); }}>Undo</button>}</div>;
}

/** My addresses, and the one in use (kept on this phone). */
function useBoxes() {
  const { activeMerchant } = useAuth();
  const me = useAsync(() => api('/mail/me'), []), [sp, setSp] = useSearchParams(), all = useMemo(() => (me.data ? [me.data.person, ...me.data.businesses.flatMap((b) => b.boxes)].filter(Boolean) : []), [me.data]);
  let kept = ''; try { kept = localStorage.getItem('jm_box') || ''; } catch { /* private mode */ }
  const biz = sp.get('biz') ? activeMerchant?.id || '' : '';
  const box = biz ? all.find((b) => b.merchantId === biz) || null : all.find((b) => b.id === sp.get('box')) || all.find((b) => b.id === kept) || all[0] || null;
  const pick = (id) => { try { localStorage.setItem('jm_box', id); } catch { /* full */ } const n = new URLSearchParams(); n.set('box', id); setSp(n, { replace: true }); };
  return { me, all, box, pick, biz };
}

export default function ChatMail() {
  const { me, all, box, pick, biz } = useBoxes(), [sp] = useSearchParams(), nav = useNavigate(), making = sp.get('new') || biz;
  if (!me.data) return <Page title="Chat Mail" subtitle="Ji Chat" back="/chat" icons={false}>{me.error ? <Alert>{me.error}</Alert> : <div className="tc-skel-list">{[1, 2, 3, 4].map((i) => <div key={i} />)}</div>}</Page>;
  if (!box || sp.get('new')) return <Start me={me.data} onDone={(id) => { me.reload(); pick(id); }} back={biz ? '/merchant' : box ? '/chat/mail' : '/chat'} forBiz={making} />;
  return <Inbox key={box.id} box={box} all={all} me={me.data} pick={pick} nav={nav} />;
}

// ---------------- choose an address ----------------
function Start({ me, onDone, back, forBiz }) {
  const { activeMerchant } = useAuth(), can = [...(me.person ? [] : [['me', 'For me', 'user']]), ...me.businesses.filter((b) => b.owner && b.boxes.length < b.max).map((b) => [b.id, b.name, 'store'])];
  const [who, setWho] = useState(forBiz && forBiz !== '1' ? forBiz : can.find((c) => c[0] === activeMerchant?.id && me.person)?.[0] || can[0]?.[0] || 'me'), biz = me.businesses.find((b) => b.id === who), first = biz?.boxes.find((b) => b.main), base = first ? `${first.address.split('@')[0]}.` : '';
  const ideas = biz ? (base ? ['sales', 'orders', 'accounts', 'info'].map((x) => base + x) : biz.ideas) : me.ideas, okay = biz ? biz.verified : me.verified;
  const [name, setName] = useState(''), [show, setShow] = useState(''), [say, setSay] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  useEffect(() => { setName(base); setSay(null); setErr(''); setShow(''); }, [who, base]);
  useEffect(() => { const n = name.trim().toLowerCase(); if (n.length < 3 || n === base) { setSay(null); return undefined; } const t = setTimeout(() => api(`/mail/free?name=${encodeURIComponent(n)}`).then(setSay).catch(() => setSay(null)), 350); return () => clearTimeout(t); }, [name, base]);
  const make = async () => { setBusy(true); setErr(''); try { const r = await api('/mail/boxes', { method: 'POST', body: { name: name.trim(), ...(biz ? { merchantId: biz.id } : {}), ...(show.trim() ? { show: show.trim() } : {}) } }); onDone(r.id); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return <Page title="Chat Mail" subtitle="Your own email address" back={back} icons={false}>
    <section className="jm-hero"><span className="jm-hero-ic"><Icon name="mail" size={30} /></span><h2>A real email address, inside Ji Chat</h2><p>Write to any email in the world. Nobody else can ever take your name.</p></section>
    {can.length > 1 && <div className="jm-who">{can.map(([k, l, ic]) => <button key={k} type="button" className={who === k ? 'on' : ''} onClick={() => setWho(k)}><Icon name={ic} size={18} /><span>{l}</span></button>)}</div>}
    {!okay ? <section className="card stack"><b>{biz ? `${biz.name} is not checked yet` : 'Verify your name first'}</b><span className="small muted">{biz ? 'Jamii checks a business, or its owner’s ID, before it gets an address.' : 'Only verified people get an address, so that everybody knows who writes. It needs your ID and a selfie.'}</span><Link className="btn btn-primary" to={biz ? '/merchant/setup' : '/wallet'}>{biz ? 'Finish the checks' : 'Verify my name with my ID'}</Link></section>
      : <section className="card stack">
        <Field label={biz ? 'Address of the business' : 'Choose your address'}><div className={`jm-name ${say ? (say.ok ? 'ok' : 'bad') : ''}`}><input value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/\s+/g, '.'))} placeholder={ideas[0] || 'your.name'} autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={30} aria-label="Address name" /><span>@{me.domain}</span></div></Field>
        {say && <span className={`small ${say.ok ? 'ok-text' : 'bad-text'}`}>{say.ok ? `${say.address} is free` : say.why}</span>}
        {ideas.length > 0 && <div className="chips">{ideas.map((i) => <button key={i} type="button" className={`chip ${name === i ? 'on' : ''}`} onClick={() => setName(i)}>{i}</button>)}</div>}
        {biz && <Field label="Name people see (optional)"><input value={show} onChange={(e) => setShow(e.target.value)} placeholder={base ? `${biz.name} Sales` : biz.name} maxLength={60} /></Field>}
        <Alert>{err}</Alert><Btn className="btn-lg" loading={busy} disabled={!say?.ok} onClick={make}>Make this my address</Btn>
        <span className="small muted">Choose well: an address cannot be changed or given to somebody else later.</span></section>}
    <section className="jm-gives"><b>{biz ? 'A business gets more' : 'What you get'}</b><ul>{(biz ? ['Up to 10 addresses: sales, orders, accounts', 'One inbox for the whole team, with who does what', 'Notes on an email that the customer never sees', 'Ready answers, and 500 emails a day'] : ['All your email in Ji Chat, kept as long as you want', 'Take an email back, send it later, or be reminded', 'Labels, rules, search, signature and away answer', 'Quick AI writes, corrects and translates']).map((x) => <li key={x}><Icon name="check" size={16} />{x}</li>)}</ul></section>
  </Page>;
}

// ---------------- the inbox ----------------
function Inbox({ box, all, me, pick, nav }) {
  const [sp, setSp] = useSearchParams(), folder = sp.get('f') || 'inbox', label = sp.get('l') || '', find = sp.get('q') || '', mine = sp.get('mine') === '1';
  const [d, setD] = useState(null), [err, setErr] = useState(''), [sel, setSel] = useState(new Set()), [side, setSide] = useState(false), [q, setQ] = useState(find), [more, setMore] = useState(false), [counts, setCounts] = useState(null), alive = useRef(0);
  const url = useCallback((before) => `/mail/box/${box.id}/list?folder=${folder}${label ? `&label=${encodeURIComponent(label)}` : ''}${find ? `&q=${encodeURIComponent(find)}` : ''}${mine ? '&mine=1' : ''}${before ? `&before=${before}` : ''}`, [box.id, folder, label, find, mine]);
  const load = useCallback(() => { const n = ++alive.current; return api(url()).then((r) => { if (n === alive.current) { setD(r); if (r.counts) setCounts(r.counts); setErr(''); } }).catch((e) => { if (n === alive.current) setErr(e.message); }); }, [url]);
  useEffect(() => { setD(null); setSel(new Set()); load(); const t = setInterval(() => { if (!document.hidden) load(); }, 20_000); const f = () => load(); addEventListener('jm:load', f); return () => { clearInterval(t); alive.current++; removeEventListener('jm:load', f); }; }, [load]);
  const go = (p) => { const n = new URLSearchParams(); n.set('box', box.id); for (const [k, v] of Object.entries(p)) if (v) n.set(k, v); setSp(n, { replace: false }); setSide(false); setQ(p.q || ''); };
  const refresh = async () => { setD(null); await api('/mail/refresh', { method: 'POST' }).catch(() => null); await load(); setTimeout(load, 4000); };
  const next = async () => { setMore(true); try { const r = await api(url(d.next)); setD((x) => ({ ...r, items: [...x.items, ...r.items.filter((i) => !x.items.some((y) => y.id === i.id))] })); } catch (e) { setErr(e.message); } finally { setMore(false); } };
  const open = (m) => (m.folder === 'drafts' ? nav(`/chat/mail/write?box=${box.id}&draft=${m.id}`) : nav(`/chat/mail/m/${m.id}`));
  const back = { archive: 'inbox', trash: 'inbox', spam: 'notspam', read: 'unread', unread: 'read' };
  const many = async (what, value) => {
    const ids = [...sel]; if (!ids.length) return; if (what === 'delete' && !confirm(`Delete ${ids.length === 1 ? 'this email' : `${ids.length} emails`} for good?`)) return;
    if (['archive', 'trash', 'spam', 'delete', 'inbox', 'notspam', 'snooze'].includes(what)) setD((x) => ({ ...x, items: x.items.filter((i) => !ids.includes(i.id)) }));
    setSel(new Set()); try { await act(ids, what, value); const word = { archive: 'Archived', trash: 'Moved to the bin', spam: 'Marked as spam', delete: 'Deleted', snooze: 'Snoozed', inbox: 'Back in the inbox', notspam: 'Back in the inbox' }[what]; if (word) bus({ text: word, back: back[what] && folder === 'inbox' ? async () => { await act(ids, back[what]).catch(() => null); load(); } : null }); } catch (e) { bus({ text: e.message }); } load();
  };
  const star = async (e, m) => { e.stopPropagation(); setD((x) => ({ ...x, items: x.items.map((i) => (i.id === m.id ? { ...i, star: !m.star } : i)) })); await act([m.id], m.star ? 'unstar' : 'star').catch((x) => bus({ text: x.message })); };
  const tick = (id) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const title = find ? `“${find}”` : label || FOLDERS.find((f) => f[0] === folder)?.[1] || 'Inbox', bin = folder === 'trash' || folder === 'spam';
  return <Page title={title} subtitle={box.address} back="/chat" icons={false} action={<div className="tc-top-acts"><button type="button" className="icon-btn" onClick={refresh} aria-label="Look for new mail"><Icon name="flip" size={19} /></button><Link className="icon-btn" to={`/chat/mail/settings?box=${box.id}`} aria-label="Mail settings"><Icon name="settings" size={20} /></Link></div>}>
    <div className="jm">
      {side && <button type="button" className="jm-shade" onClick={() => setSide(false)} aria-label="Close" />}
      <aside className={`jm-side ${side ? 'open' : ''}`}>
        <button type="button" className="jm-write" onClick={() => nav(`/chat/mail/write?box=${box.id}`)}><Icon name="edit" size={20} /> Write</button>
        <nav aria-label="Folders">{FOLDERS.filter(([k]) => k !== 'outbox' || counts?.outbox || folder === 'outbox').map(([k, l, ic]) => <button key={k} type="button" className={!label && !find && folder === k ? 'on' : ''} onClick={() => go({ f: k === 'inbox' ? '' : k })}><Icon name={ic} size={18} /><span>{l}</span>{counts?.[k] > 0 && <b>{counts[k] > 99 ? '99+' : counts[k]}</b>}</button>)}
          {box.kind === 'business' && <button type="button" className={mine ? 'on' : ''} onClick={() => go({ mine: '1' })}><Icon name="user" size={18} /><span>Given to me</span></button>}</nav>
        <div className="jm-side-h">Labels</div>
        <nav aria-label="Labels">{box.labels.map((l) => <button key={l} type="button" className={label === l ? 'on' : ''} onClick={() => go({ l })}><i style={{ background: `hsl(${hue(l)} 60% 48%)` }} /><span>{l}</span></button>)}</nav>
        <div className="jm-side-h">Addresses</div>
        <nav aria-label="Addresses">{all.map((b) => <button key={b.id} type="button" className={b.id === box.id ? 'on' : ''} onClick={() => { setSide(false); pick(b.id); }}><Icon name={b.kind === 'business' ? 'store' : 'user'} size={18} /><span>{b.address.split('@')[0]}</span>{b.unread > 0 && b.id !== box.id && <b>{b.unread > 99 ? '99+' : b.unread}</b>}</button>)}
          {(!me.person || me.businesses.some((b) => b.owner && b.boxes.length < b.max)) && <button type="button" onClick={() => nav('/chat/mail?new=1')}><Icon name="plus" size={18} /><span>Add an address</span></button>}</nav>
        <p className="jm-used">{size(box.bytes) || '0 kB'} used · no limit</p>
      </aside>
      <section className="jm-main">
        <form className="jm-find" onSubmit={(e) => { e.preventDefault(); go({ q: q.trim(), f: folder === 'inbox' ? '' : folder }); }}><button type="button" className="jm-burger" onClick={() => setSide(true)} aria-label="Folders"><Icon name="menu" size={20} />{counts?.inbox > 0 && folder !== 'inbox' && <i />}</button><input type="search" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value && find) go({}); }} placeholder="Search mail" aria-label="Search mail" /><button type="submit" aria-label="Search"><Icon name="search" size={18} /></button></form>
        {!me.connected && <p className="jm-note"><Icon name="info" size={16} /><span>Mail between @{me.domain} addresses works now. Mail to and from Gmail and others starts when Jamii connects its mail host.</span></p>}
        {sel.size > 0 ? <div className="jm-bar"><button type="button" onClick={() => setSel(new Set())} aria-label="Stop choosing"><Icon name="close" size={20} /></button><b>{sel.size}</b><span className="grow" />
          {bin ? <><button type="button" onClick={() => many(folder === 'spam' ? 'notspam' : 'inbox')} aria-label="Put back"><Icon name="mail" size={20} /></button><button type="button" onClick={() => many('delete')} aria-label="Delete for good"><Icon name="trash" size={20} /></button></>
            : <>{!['drafts', 'outbox', 'sent'].includes(folder) && <><button type="button" onClick={() => many(folder === 'archive' ? 'inbox' : 'archive')} aria-label={folder === 'archive' ? 'Move to the inbox' : 'Archive'}><Icon name={folder === 'archive' ? 'mail' : 'archive'} size={20} /></button><button type="button" onClick={() => many('spam')} aria-label="Spam"><Icon name="alert" size={20} /></button><button type="button" onClick={() => many([...sel].some((id) => d?.items.find((i) => i.id === id)?.unread) ? 'read' : 'unread')} aria-label="Read or unread"><Icon name="eye" size={20} /></button></>}
              {!['drafts', 'outbox'].includes(folder) && <select aria-label="Add a label" value="" onChange={(e) => many('label', e.target.value)}><option value="">Label…</option>{box.labels.map((l) => <option key={l} value={l}>{l}</option>)}</select>}
              <button type="button" onClick={() => many('trash')} aria-label="Move to the bin"><Icon name="trash" size={20} /></button></>}
          <button type="button" className="jm-all" onClick={() => setSel(new Set(d.items.map((i) => i.id)))}>All</button></div>
          : bin && d?.items.length > 0 && <div className="jm-bar soft"><span className="grow small">Emails here are deleted after 30 days.</span>{box.role !== 'team' && <button type="button" className="jm-all" onClick={async () => { if (!confirm('Delete everything here for good?')) return; try { let r; do r = await api(`/mail/box/${box.id}/empty`, { method: 'POST', body: { folder } }); while (r.more); } catch (e) { bus({ text: e.message }); } load(); }}>Empty now</button>}</div>}
        {err && <Alert>{err}</Alert>}
        {!d && !err ? <div className="tc-skel-list">{[1, 2, 3, 4, 5, 6].map((i) => <div key={i} />)}</div> : d && !d.items.length ? <div className="tc-empty"><Icon name={FOLDERS.find((f) => f[0] === folder)?.[2] || 'mail'} size={40} /><b>{find ? 'Nothing found' : folder === 'inbox' ? 'You have read everything' : 'Nothing here'}</b>{find && <span className="small muted">You can also search from:name, to:name, subject:word, has:file, is:unread, before:2026-12-31</span>}</div>
          : <ul className="jm-list">{d?.items.map((m) => { const out = ['sent', 'drafts', 'outbox'].includes(m.folder), w = out ? m.to[0] || { name: 'No address yet' } : m.from; return <li key={m.id} className={`${m.unread && !out ? 'unread' : ''} ${sel.has(m.id) ? 'sel' : ''}`}>
            <button type="button" className="jm-tick" onClick={() => tick(m.id)} aria-label={sel.has(m.id) ? 'Chosen' : 'Choose'}>{sel.has(m.id) ? <span className="jm-ava on"><Icon name="check" size={20} /></span> : <Ava w={w} />}</button>
            <button type="button" className="jm-row" onClick={() => (sel.size ? tick(m.id) : open(m))}><span className="jm-top"><b>{out && 'To: '}{nameOf(w)}{out && m.to.length > 1 ? ` +${m.to.length - 1}` : ''}{m.n > 1 && <small>{m.n}</small>}</b>{m.verified && !out && <VerifiedTick size={13} />}<time>{m.send_at && m.state === 'waiting' ? day(m.send_at) : m.snooze ? day(m.snooze) : day(m.at)}</time></span>
              <span className="jm-subj">{m.subject || '(no subject)'}</span><span className="jm-snip">{m.snippet}</span>
              <span className="jm-tags">{m.state === 'failed' && <em className="bad">Did not go</em>}{m.state === 'waiting' && <em>{m.send_at > Date.now() + 60_000 ? `Goes ${long(m.send_at)}` : 'Going…'}</em>}{m.files > 0 && <em><Icon name="clip" size={12} /> {m.files}</em>}{m.assignee_name && <em>{m.assignee_name}</em>}{m.labels.map((l) => <em key={l} style={{ color: `hsl(${hue(l)} 60% 38%)`, background: `hsl(${hue(l)} 70% 50% / .13)` }}>{l}</em>)}</span></button>
            <button type="button" className={`jm-star ${m.star ? 'on' : ''}`} onClick={(e) => star(e, m)} aria-label={m.star ? 'Take the star away' : 'Star'}><Icon name="star" size={19} /></button></li>; })}</ul>}
        {d?.next && <Btn variant="ghost" className="jm-more" loading={more} onClick={next}>Older emails</Btn>}
      </section>
      <button type="button" className="tc-fab jm-fab" onClick={() => nav(`/chat/mail/write?box=${box.id}`)} aria-label="Write an email"><Icon name="edit" size={24} /></button>
    </div><Snack />
  </Page>;
}

// ---------------- read ----------------
/** The words of a mail in a closed frame: it cannot run anything, and it cannot load pictures unless allowed. */
function Frame({ m, pictures }) {
  const ref = useRef(null), [h, setH] = useState(80), [html, setHtml] = useState(m.html || '');
  useEffect(() => { if (m.html_url) fetch(m.html_url).then((r) => r.text()).then(setHtml).catch(() => setHtml(`<pre>${esc(m.text)}</pre>`)); }, [m.html_url, m.text]);
  const doc = useMemo(() => {
    let x = html; for (const f of m.files) if (f.cid && f.url) x = x.split(`cid:${f.cid}`).join(f.url);
    const own = m.files.map((f) => { try { return new URL(f.url).origin; } catch { return ''; } }).filter(Boolean)[0] || '';
    return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data: ${own}${pictures ? ' https:' : ''}; font-src data:"><base target="_blank"><meta name="referrer" content="no-referrer"><style>html{overflow-x:auto;overflow-y:hidden}body{margin:0;padding:2px;font:15px/1.55 Inter,Arial,sans-serif;color:#161B26;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}blockquote{margin:8px 0 8px 4px;padding-left:10px;border-left:3px solid #ddd;color:#555}pre{white-space:pre-wrap}a{color:#C2410C}</style></head><body>${x}</body></html>`;
  }, [html, m.files, pictures]);
  const fit = () => { const b = ref.current?.contentDocument?.documentElement; if (b) setH(Math.min(20_000, Math.max(40, ref.current.contentDocument.body.scrollHeight + 8))); };
  return <iframe ref={ref} className="jm-frame" title="Email" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={doc} style={{ height: h }} onLoad={() => { fit(); setTimeout(fit, 400); setTimeout(fit, 1500); }} />;
}
const hasPics = (h) => /<img[^>]+src=["']?https?:|url\(["']?https?:/i.test(h || '');
/** Plain words: links can be tapped; the old conversation under it is folded away. */
function Words({ text }) {
  const [all, setAll] = useState(false), cut = text.search(/\n(On .{5,120} wrote:|-{3,} ?(Forwarded|Original) message|>)/), show = all || cut < 0 ? text : text.slice(0, cut);
  return <div className="jm-words">{show.split(/(https?:\/\/[^\s<>"')]+)/g).map((p, i) => (i % 2 ? <a key={i} href={p} target="_blank" rel="noopener noreferrer nofollow">{p}</a> : p))}{cut >= 0 && !all && <button type="button" className="jm-dots" onClick={() => setAll(true)} aria-label="Show the earlier emails">•••</button>}</div>;
}
function Files({ files }) {
  const list = files.filter((f) => !f.cid); if (!list.length) return null;
  const save = async (f) => { try { const b = await (await fetch(f.url)).blob(), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } catch { window.open(f.url, '_blank', 'noopener'); } };
  return <div className="jm-files">{list.map((f) => <button key={f.storageId} type="button" onClick={() => save(f)}>{/^image\/(png|jpe?g|webp|gif)/.test(f.mime) ? <img src={f.url} alt="" loading="lazy" /> : <span><Icon name="doc" size={22} /></span>}<b>{f.name}</b><small>{size(f.size)}</small></button>)}</div>;
}
const soon = () => { const t = new Date(), at = (d, h) => { const x = new Date(t); x.setDate(x.getDate() + d); x.setHours(h, 0, 0, 0); return x.getTime(); }, mon = ((8 - t.getDay()) % 7) || 7; return [...(t.getHours() < 16 ? [['Later today', at(0, 18)]] : []), ['Tomorrow morning', at(1, 8)], ['Tomorrow afternoon', at(1, 14)], ['Monday morning', at(mon, 8)]]; };
function When({ title, onPick, onClose }) {
  const [v, setV] = useState('');
  return <div className="jm-sheet" role="dialog" aria-label={title}><button type="button" className="jm-shade" onClick={onClose} aria-label="Close" /><div><b>{title}</b>{soon().map(([l, t]) => <button key={l} type="button" onClick={() => onPick(t)}><span>{l}</span><small>{long(t)}</small></button>)}<label><span>Another time</span><input type="datetime-local" value={v} onChange={(e) => setV(e.target.value)} /></label><Btn disabled={!v} onClick={() => onPick(new Date(v).getTime())}>Use this time</Btn></div></div>;
}

export function MailRead() {
  const { id } = useParams(), nav = useNavigate(), d = useAsync(() => api(`/mail/msg/${id}`), [id]), [open, setOpen] = useState({}), [pics, setPics] = useState({}), [menu, setMenu] = useState(false), [snooze, setSnooze] = useState(false), [note, setNote] = useState(''), [err, setErr] = useState(''), team = useAsync(() => (d.data?.box.kind === 'business' ? api(`/mail/box/${d.data.box.id}/team`) : Promise.resolve(null)), [d.data?.box.id]);
  const x = d.data, last = x?.items.at(-1), read = useRef('');
  useEffect(() => { if (x && read.current !== x.id && x.items.some((m) => m.unread)) { read.current = x.id; act([x.id], 'read').catch(() => null); } }, [x]);
  if (!x) return <Page title="Email" subtitle="Chat Mail" back="/chat/mail" icons={false}>{d.error ? <Alert>{d.error}</Alert> : <div className="tc-skel-list">{[1, 2, 3].map((i) => <div key={i} />)}</div>}</Page>;
  const box = x.box, home = `/chat/mail?box=${box.id}`, bin = ['trash', 'spam'].includes(last.folder), out = last.folder === 'outbox', other = [...x.items].reverse().find((m) => m.from.address !== box.address) || last, first = x.items[0];
  const go = async (what, value, stay) => { setMenu(false); setErr(''); try { await act([x.id], what, value); if (stay) d.reload(); else nav(home); } catch (e) { setErr(e.message); } };
  const write = (kind, m = last) => nav(`/chat/mail/write?box=${box.id}&${kind}=${m.id}`);
  const isOpen = (m) => open[m.id] ?? (m === last || m.unread || x.items.length < 3);
  return <Page title={x.subject || '(no subject)'} subtitle={box.address} back={home} icons={false}>
    <div className="jm-read">
      <div className="jm-bar"><button type="button" onClick={() => nav(home)} aria-label="Back to the list"><Icon name="back" size={20} /></button>
        {bin ? <><button type="button" onClick={() => go(last.folder === 'spam' ? 'notspam' : 'inbox')} aria-label="Put back"><Icon name="mail" size={20} /></button><button type="button" onClick={() => confirm('Delete this for good?') && go('delete')} aria-label="Delete for good"><Icon name="trash" size={20} /></button></>
          : !out && <><button type="button" onClick={() => go('archive')} aria-label="Archive"><Icon name="archive" size={20} /></button><button type="button" onClick={() => setSnooze(true)} aria-label="Snooze"><Icon name="clock" size={20} /></button><button type="button" onClick={() => go('trash')} aria-label="Move to the bin"><Icon name="trash" size={20} /></button></>}
        <span className="grow" />{!bin && !out && <button type="button" className={`jm-star ${x.items.some((m) => m.star) ? 'on' : ''}`} onClick={() => go(x.items.some((m) => m.star) ? 'unstar' : 'star', null, true)} aria-label="Star"><Icon name="star" size={20} /></button>}
        <button type="button" onClick={() => setMenu(!menu)} aria-label="More" aria-expanded={menu}><Icon name="dots" size={20} /></button>
        {menu && <div className="jm-menu"><button type="button" onClick={() => go('unread')}>Mark as unread</button>{!bin && <button type="button" onClick={() => go('spam')}>This is spam</button>}{other.from.address !== box.address && <button type="button" onClick={() => confirm(`Block ${other.from.address}? New emails from this address go to Spam.`) && go('block')}>Block this sender</button>}<button type="button" onClick={() => { setMenu(false); print(); }}>Print</button><div className="jm-menu-h">Labels</div>{box.labels.map((l) => { const on = x.items.some((m) => m.labels.includes(l)); return <button key={l} type="button" onClick={() => go(on ? 'unlabel' : 'label', l, true)}><i style={{ background: `hsl(${hue(l)} 60% 48%)` }} />{l}{on && <Icon name="check" size={15} />}</button>; })}</div>}</div>
      <h2 className="jm-title">{x.subject || '(no subject)'} {[...new Set(x.items.flatMap((m) => m.labels))].map((l) => <em key={l} style={{ color: `hsl(${hue(l)} 60% 38%)`, background: `hsl(${hue(l)} 70% 50% / .13)` }}>{l}</em>)}</h2>
      <Alert>{err}</Alert>
      {out && <section className={`jm-warn ${last.state === 'failed' ? 'bad' : ''}`}><span className="grow">{last.state === 'failed' ? `This email did not go. ${last.error || ''}` : last.state === 'sending' ? 'Going out now…' : `Goes ${long(last.send_at)}${last.error ? `. Last try: ${last.error}` : ''}`}</span>{last.state === 'failed' && <Btn className="btn-small" onClick={() => api(`/mail/retry/${last.id}`, { method: 'POST' }).then(() => d.reload()).catch((e) => setErr(e.message))}>Try again</Btn>}{last.state !== 'sending' && <Btn variant="ghost" className="btn-small" onClick={() => api(`/mail/undo/${last.id}`, { method: 'POST' }).then(() => nav(`/chat/mail/write?box=${box.id}&draft=${last.id}`)).catch((e) => setErr(e.message))}>Change it</Btn>}</section>}
      {box.kind === 'business' && !out && <section className="jm-team"><Icon name="user" size={16} /><select aria-label="Who does this" value={x.assignee?.id || ''} onChange={(e) => go('assign', e.target.value || null, true)}><option value="">Nobody has this yet</option>{(team.data?.items || []).filter((t) => t.on || t.always).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></section>}
      {x.items.map((m) => <article key={m.id} className={`jm-mail ${isOpen(m) ? 'open' : ''}`}>
        <button type="button" className="jm-from" onClick={() => setOpen({ ...open, [m.id]: !isOpen(m) })} aria-expanded={isOpen(m)}><Ava w={m.from} /><span className="grow"><span className="jm-top"><b>{m.from.address === box.address ? (m.by && m.by !== box.name ? `${box.name} (${m.by})` : 'Me') : nameOf(m.from)}</b>{m.verified && <VerifiedTick size={14} />}<time>{day(m.at)}</time></span><small>{isOpen(m) ? `${m.from.address} → ${[...m.to, ...m.cc].map((t) => (t.address === box.address ? 'me' : t.address)).join(', ')}${m.bcc.length ? `, hidden: ${m.bcc.map((t) => t.address).join(', ')}` : ''}` : m.snippet}</small></span></button>
        {isOpen(m) && <div className="jm-body">
          {m.doubt && <p className="jm-warn bad"><Icon name="alert" size={16} /><span>{m.doubt}. Do not send money or codes because of it.</span></p>}
          {/\b(pin|otp|password|m-?pesa code|one[- ]time code)\b/i.test(`${m.subject} ${m.text}`) && !m.inside && m.from.address !== box.address && <p className="jm-warn"><Icon name="lock" size={16} /><span>This email talks about a PIN, a code or a password. Never give yours to anybody, not even to Jamii.</span></p>}
          {(m.html || m.html_url) && hasPics(m.html) && !box.settings.pictures && !pics[m.id] && m.from.address !== box.address && <p className="jm-warn soft"><Icon name="image" size={16} /><span className="grow">Pictures are hidden, so the sender cannot see that you read this.</span><button type="button" onClick={() => setPics({ ...pics, [m.id]: true })}>Show</button></p>}
          {(m.html || m.html_url) && !(m.from.address === box.address && !m.html_url && !/<(table|h\d|ul|ol|a|b|strong|i|em|u|font)\b/i.test(m.html)) ? <Frame m={m} pictures={box.settings.pictures || pics[m.id] || m.from.address === box.address} /> : <Words text={m.text} />}
          {m.error && !out && <p className="jm-warn bad"><span>{m.error}</span></p>}<Files files={m.files} />
          <div className="jm-foot">{m.unsubscribe && <a href={m.unsubscribe} target="_blank" rel="noopener noreferrer">Stop these emails</a>}{!bin && !out && m !== last && <><button type="button" onClick={() => write('re', m)}>Answer</button><button type="button" onClick={() => write('fwd', m)}>Forward</button></>}</div></div>}
      </article>)}
      {!bin && !out && <div className="jm-answer"><Btn onClick={() => write('re', other)}><Icon name="reply" size={17} /> Answer</Btn>{[...other.to, ...other.cc].filter((t) => t.address !== box.address).length > 0 && <Btn variant="ghost" onClick={() => write('all', other)}>Answer all</Btn>}<Btn variant="ghost" onClick={() => write('fwd')}><Icon name="forward" size={17} /> Forward</Btn>
        {x.jamii && <Link className="btn btn-ghost" to={x.jamii.userId ? `/chat/with/${x.jamii.userId}` : `/chat/to-business?id=${x.jamii.merchantId}`}><Icon name="message" size={17} /> Chat</Link>}{x.jamii?.userId && <Link className="btn btn-ghost" to={`/chat/with/${x.jamii.userId}?money=1`}><Icon name="wallet" size={17} /> JiTap</Link>}</div>}
      {box.kind === 'business' && <section className="jm-notes"><b>Notes for the team</b><small className="muted">{nameOf(first.from.address === box.address ? first.to[0] : first.from)} never sees these.</small>{x.notes.map((n) => <p key={n.id}><b>{n.by}</b> {n.text}<time>{day(n.at)}</time></p>)}<form onSubmit={async (e) => { e.preventDefault(); if (!note.trim()) return; try { await api('/mail/note', { method: 'POST', body: { id: x.id, text: note.trim() } }); setNote(''); d.reload(); } catch (z) { setErr(z.message); } }}><input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write a note" aria-label="Write a note" maxLength={2000} /><Btn type="submit" className="btn-small" disabled={!note.trim()}>Add</Btn></form></section>}
    </div>
    {snooze && <When title="Show it again" onClose={() => setSnooze(false)} onPick={(t) => { setSnooze(false); go('snooze', t); }} />}<Snack />
  </Page>;
}

// ---------------- write ----------------
const ADDRESS = /^[^\s@<>"(),;:\\]{1,64}@[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,24}$/i;
function People({ label, list, onChange, boxId, auto, end }) {
  const [v, setV] = useState(''), [hits, setHits] = useState([]), [bad, setBad] = useState('');
  useEffect(() => { const q = v.trim(); if (!q) { setHits([]); return undefined; } const t = setTimeout(() => api(`/mail/box/${boxId}/contacts?q=${encodeURIComponent(q)}`).then((r) => setHits(r.items.filter((i) => !list.some((l) => l.address === i.address)))).catch(() => null), 200); return () => clearTimeout(t); }, [v, boxId]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = (raw) => { const parts = String(raw).split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean), good = [], left = []; for (const p of parts) { const m = p.match(/^(.*?)<([^>]+)>$/), a = (m ? m[2] : p).trim().toLowerCase(), n = m ? m[1].replace(/"/g, '').trim() : ''; if (ADDRESS.test(a)) good.push({ address: a, ...(n ? { name: n } : {}) }); else left.push(p); } if (good.length) onChange([...list, ...good.filter((g) => !list.some((l) => l.address === g.address))]); setV(left.join(', ')); setBad(left.length ? 'That is not an email address' : ''); if (good.length) setHits([]); };
  return <div className="jm-to"><span>{label}</span><div>{list.map((p) => <span key={p.address} className="jm-chip" title={p.address}>{p.name || p.address}<button type="button" onClick={() => onChange(list.filter((l) => l !== p))} aria-label={`Take out ${p.address}`}><Icon name="close" size={13} /></button></span>)}
    <input value={v} autoFocus={auto} type="email" multiple inputMode="email" autoComplete="off" autoCapitalize="none" aria-label={label} onChange={(e) => { setBad(''); if (/[,;\s]$/.test(e.target.value) && ADDRESS.test(e.target.value.trim().replace(/[,;]$/, ''))) add(e.target.value); else setV(e.target.value); }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Tab') { if (v.trim()) { e.preventDefault(); if (hits[0] && !ADDRESS.test(v.trim())) { onChange([...list, { address: hits[0].address, ...(hits[0].name ? { name: hits[0].name } : {}) }]); setV(''); setHits([]); } else add(v); } } else if (e.key === 'Backspace' && !v && list.length) onChange(list.slice(0, -1)); }} onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/[,;\n]/.test(t)) { e.preventDefault(); add(t); } }} onBlur={() => setTimeout(() => { if (v.trim()) add(v); setHits([]); }, 180)} />
    {bad && <small className="bad-text">{bad}</small>}{hits.length > 0 && <ul>{hits.map((h) => <li key={h.address}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange([...list, { address: h.address, ...(h.name ? { name: h.name } : {}) }]); setV(''); setHits([]); }}><Ava w={h} s={30} /><span><b>{h.name || h.address}</b><small>{h.address}</small></span></button></li>)}</ul>}</div>{end}</div>;
}

export function MailCompose() {
  const [sp] = useSearchParams(), nav = useNavigate(), { me, all, box, pick } = useBoxes(), ed = useRef(null), file = useRef(null), draft = useRef(sp.get('draft') || ''), sent = useRef(false), dirty = useRef(false), saving = useRef(Promise.resolve());
  const [to, setTo] = useState([]), [cc, setCc] = useState([]), [bcc, setBcc] = useState([]), [more, setMore] = useState(false), [subject, setSubject] = useState(''), [files, setFiles] = useState([]), [reply, setReply] = useState(''), [ready, setReady] = useState(false), [note, setNote] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [when, setWhen] = useState(false), [panel, setPanel] = useState(''), [ask, setAsk] = useState('');
  const now = useRef({}); now.current = { to, cc, bcc, subject, files, reply, box };
  useEffect(() => {
    if (!box || ready) return; const src = sp.get('draft') || sp.get('re') || sp.get('all') || sp.get('fwd'), sign = box.settings.signatureOn && box.settings.signature ? `<br>${lines(`-- \n${box.settings.signature}`)}` : '';
    const put = (h) => { if (ed.current) ed.current.innerHTML = clean(h); };
    if (!src) { const t = (sp.get('to') || '').split(',').map((a) => a.trim().toLowerCase()).filter((a) => ADDRESS.test(a)); setTo(t.map((address) => ({ address }))); setSubject(sp.get('subject') || ''); put(`${sp.get('text') ? lines(sp.get('text')) : '<div><br></div>'}${sign}`); setReady(true); return; }
    api(`/mail/msg/${src}`).then((x) => {
      const m = x.items.find((i) => i.id === src) || x.items.at(-1), bare = m.subject.replace(/^\s*((re|fwd?):\s*)+/i, '');
      if (sp.get('draft')) { setTo(m.to); setCc(m.cc); setBcc(m.bcc); setMore(m.cc.length + m.bcc.length > 0); setSubject(m.subject); setFiles(m.files.map((f) => ({ ...f, done: 1 }))); setReply(m.reply_of || ''); put(m.html || lines(m.text)); setReady(true); return; }
      const mine = m.from.address === box.address, whoTo = mine ? m.to : [m.reply_to ? { address: m.reply_to } : m.from], quote = m.text.split('\n').slice(0, 400).join('\n');
      if (sp.get('fwd')) { setSubject(`Fwd: ${bare}`); setFiles(m.files.filter((f) => !f.cid).map((f) => ({ ...f, done: 1 }))); put(`<div><br></div>${sign}<br><div>---------- Forwarded message ----------</div><div>From: ${esc(nameOf(m.from))} &lt;${esc(m.from.address)}&gt;</div><div>Date: ${long(m.at)}</div><div>Subject: ${esc(m.subject)}</div><br>${lines(quote)}`); }
      else { setTo(whoTo.map((w) => ({ address: w.address, ...(w.name ? { name: w.name } : {}) }))); if (sp.get('all')) { const c = [...m.to, ...m.cc].filter((w) => w.address !== box.address && !whoTo.some((t) => t.address === w.address)); setCc(c); setMore(c.length > 0); } setSubject(`Re: ${bare}`); setReply(m.id); put(`<div><br></div>${sign}<br><div>On ${long(m.at)}, ${esc(nameOf(m.from))} wrote:</div><blockquote style="margin:0 0 0 8px;padding-left:10px;border-left:3px solid #ccc">${lines(quote)}</blockquote>`); }
      setReady(true); setTimeout(() => { if (ed.current && !sp.get('fwd')) { ed.current.focus(); const r = document.createRange(); r.setStart(ed.current, 0); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } }, 60);
    }).catch((e) => { setErr(e.message); setReady(true); });
  }, [box]); // eslint-disable-line react-hooks/exhaustive-deps
  const body = () => { const n = now.current, p = (l) => l.map((w) => ({ address: w.address, ...(w.name ? { name: w.name } : {}) })); return { boxId: n.box.id, ...(draft.current ? { id: draft.current } : {}), to: p(n.to), cc: p(n.cc), bcc: p(n.bcc), subject: n.subject, html: clean(ed.current?.innerHTML || ''), files: n.files.filter((f) => f.storageId).map((f) => ({ storageId: f.storageId, name: f.name, mime: f.mime })), ...(n.reply ? { replyOf: n.reply } : {}) }; };
  // it saves itself, one save after the other
  const save = () => { if (sent.current || !dirty.current || !now.current.box) return saving.current; dirty.current = false; const b = body; saving.current = saving.current.then(() => (sent.current ? null : api('/mail/draft', { method: 'POST', body: b() }).then((r) => { draft.current = r.id; setNote('Saved in Drafts'); }).catch((e) => { dirty.current = true; setNote(e.code === 'NETWORK' ? 'Not saved: no internet' : e.message); }))); return saving.current; };
  const touch = () => { dirty.current = true; setNote(''); };
  useEffect(() => { if (ready) { const t = setInterval(save, 4000); return () => { clearInterval(t); save(); }; } return undefined; }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const cmd = (c, v = null) => { ed.current?.focus(); document.execCommand(c, false, v); touch(); };
  const attach = async (list) => { for (const f of list) { const key = Math.random(); setErr(''); if (files.reduce((n, x) => n + x.size, 0) + f.size > 20 * 1024 * 1024) { setErr('The files are more than 20 MB together. Put big files on Jamii Cloud and send the link.'); continue; } setFiles((x) => [...x, { key, name: f.name, size: f.size, mime: f.type, done: 0 }]); try { const r = await uploadRaw(f, (p) => setFiles((x) => x.map((y) => (y.key === key ? { ...y, done: p } : y)))); setFiles((x) => x.map((y) => (y.key === key ? { ...y, ...r, done: 1 } : y))); touch(); } catch (e) { setFiles((x) => x.filter((y) => y.key !== key)); setErr(`${f.name}: ${e.message}`); } } };
  const send = async (sendAt) => {
    setErr(''); setWhen(false); if (!to.length && !cc.length && !bcc.length) return setErr('Who is it for? Add an email address.'); if (files.some((f) => !f.storageId)) return setErr('A file is still going up. Wait a moment.');
    if (!subject.trim() && !confirm('Send it without a subject?')) return undefined; const words = (ed.current?.innerText || '').split(/\nOn .+ wrote:|---------- Forwarded/)[0]; if (!files.length && /\b(attached|attachment|nimeambatisha|kiambatisho)\b/i.test(words) && !confirm('You wrote about an attached file, but there is none. Send anyway?')) return undefined;
    setBusy('send'); try { await saving.current; const r = await api('/mail/send', { method: 'POST', body: { ...body(), ...(sendAt ? { sendAt } : {}) } }); sent.current = true; try { sessionStorage.setItem('jm_say', JSON.stringify({ text: r.later ? `Goes ${long(sendAt)}` : 'Sent', undo: r.id, box: box.id, until: r.later ? Date.now() + 8000 : r.undo_until - 400 })); } catch { /* full */ } nav(`/chat/mail?box=${box.id}`, { replace: true }); } catch (e) { setErr(e.message); dirty.current = true; save(); } finally { setBusy(''); } return undefined;
  };
  const drop = async () => { if (!confirm('Throw this email away?')) return; sent.current = true; await saving.current; if (draft.current) await act([draft.current], 'delete', null, false).catch(() => null); nav(`/chat/mail?box=${box.id}`, { replace: true }); };
  const ai = async (action, instruction) => {
    const s = getSelection(), picked = s.rangeCount && !s.isCollapsed && ed.current?.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null, full = ed.current?.innerText || '', cut = full.search(/\nOn .+ wrote:|\n---------- Forwarded/), text = picked ? picked.toString() : (cut >= 0 ? full.slice(0, cut) : full).trim();
    if (action !== 'custom' && !text) return setErr('Write something first.'); setBusy('ai'); setErr('');
    try {
      const r = await api('/ai/doc', { method: 'POST', body: { text: (action === 'custom' ? `${text}\n\n${cut >= 0 ? `The email being answered:\n${full.slice(cut, cut + 6000)}` : ''}` : text).trim() || '(empty)', action, ...(instruction ? { instruction: `Write only the words of an email, no subject line, no notes, no Markdown marks. What the person wants: ${instruction}` } : {}) } }), html = lines(r.text.replace(/^#+\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').trim());
      if (picked) { picked.deleteContents(); const x = document.createElement('div'); x.innerHTML = clean(html); picked.insertNode(x); } else { const q = [...ed.current.childNodes].findIndex((n) => /^(-- |On .+ wrote:|---------- Forwarded)/.test(n.textContent)), rest = q >= 0 ? [...ed.current.childNodes].slice(q) : [], top = document.createElement('div'); top.innerHTML = clean(`${html}<div><br></div>`); ed.current.replaceChildren(...top.childNodes, ...rest); } touch(); setPanel(''); setAsk('');
    } catch (e) { setErr(e.message); } finally { setBusy(''); } return undefined;
  };
  const template = (t) => { ed.current.innerHTML = clean(lines(t.text)) + ed.current.innerHTML; if (t.subject && !subject) setSubject(t.subject); setPanel(''); touch(); };
  if (!me.data) return <Page title="New email" back="/chat/mail" icons={false}><div className="tc-skel-list"><div /></div></Page>;
  if (!box) return <ChatMail />;
  return <Page title={reply ? 'Answer' : 'New email'} subtitle={note || box.address} back={`/chat/mail?box=${box.id}`} icons={false} action={<div className="tc-top-acts"><button type="button" className="icon-btn" onClick={() => file.current?.click()} aria-label="Add a file"><Icon name="clip" size={20} /></button><button type="button" className="icon-btn" onClick={() => send()} disabled={!!busy} aria-label="Send"><Icon name="send" size={20} /></button></div>}>
    <div className="jm-comp" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { if (e.dataTransfer.files.length) { e.preventDefault(); attach([...e.dataTransfer.files]); } }}>
      {all.length > 1 && <label className="jm-to"><span>From</span><select value={box.id} disabled={!!draft.current} onChange={(e) => pick(e.target.value)}>{all.map((b) => <option key={b.id} value={b.id}>{b.name} · {b.address}</option>)}</select></label>}
      <People label="To" list={to} onChange={(l) => { setTo(l); touch(); }} boxId={box.id} auto={!sp.get('re') && !sp.get('all') && !sp.get('draft')} end={!more && <button type="button" className="jm-cc" onClick={() => setMore(true)}>Cc Bcc</button>} />
      {more && <><People label="Cc" list={cc} onChange={(l) => { setCc(l); touch(); }} boxId={box.id} /><People label="Bcc" list={bcc} onChange={(l) => { setBcc(l); touch(); }} boxId={box.id} /></>}
      <label className="jm-to"><span>Subject</span><input value={subject} onChange={(e) => { setSubject(e.target.value); touch(); }} maxLength={300} /></label>
      <div ref={ed} className="jm-ed" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="The email" onInput={touch} onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); attach(f); return; } const h = e.clipboardData.getData('text/html'); if (h) { e.preventDefault(); document.execCommand('insertHTML', false, clean(h)); touch(); } }} />
      {files.length > 0 && <div className="jm-files edit">{files.map((f, i) => <span key={f.storageId || f.key}><span><Icon name="doc" size={20} /></span><b>{f.name}</b><small>{f.done < 1 ? `${Math.round(f.done * 100)}%` : size(f.size)}</small><button type="button" onClick={() => { setFiles(files.filter((_, k) => k !== i)); touch(); }} aria-label={`Take out ${f.name}`}><Icon name="close" size={15} /></button></span>)}</div>}
      <Alert>{err}</Alert>
      {panel === 'ai' && <section className="jm-panel"><b>Quick AI</b><div className="jm-askrow"><input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="Say what to write: ask for leave next week…" aria-label="Say what to write" onKeyDown={(e) => { if (e.key === 'Enter' && ask.trim()) ai('custom', ask.trim()); }} /><Btn className="btn-small" loading={busy === 'ai'} disabled={!ask.trim()} onClick={() => ai('custom', ask.trim())}>Write</Btn></div><div className="chips">{[['fix', 'Fix spelling'], ['formal', 'Make formal'], ['simple', 'Make simple'], ['translate_sw', 'To Kiswahili'], ['translate_en', 'To English']].map(([k, l]) => <button key={k} type="button" className="chip" disabled={!!busy} onClick={() => ai(k)}>{l}</button>)}</div></section>}
      {panel === 'tpl' && <section className="jm-panel"><b>Templates</b>{box.settings.templates.map((t) => <button key={t.name} type="button" className="jm-tpl" onClick={() => template(t)}><b>{t.name}</b><small>{t.text.slice(0, 90)}</small></button>)}{!box.settings.templates.length && <span className="small muted">You have none yet. Make them in settings.</span>}</section>}
      <div className="jm-tools">{[['bold', 'B', 'Bold'], ['italic', 'I', 'Italic'], ['underline', 'U', 'Underline']].map(([c, l, n]) => <button key={c} type="button" className={`t-${c}`} onMouseDown={(e) => e.preventDefault()} onClick={() => cmd(c)} aria-label={n}>{l}</button>)}<button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('insertUnorderedList')} aria-label="List"><Icon name="list" size={18} /></button><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { const u = prompt('Link address (https://…)'); if (u && /^https?:\/\//.test(u)) cmd('createLink', u); }} aria-label="Link"><Icon name="link" size={18} /></button>
        <button type="button" onClick={() => file.current?.click()} aria-label="Add a file"><Icon name="clip" size={18} /></button><button type="button" className={panel === 'ai' ? 'on' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => setPanel(panel === 'ai' ? '' : 'ai')} aria-label="Quick AI"><Icon name="sparkle" size={18} /></button><button type="button" className={panel === 'tpl' ? 'on' : ''} onClick={() => setPanel(panel === 'tpl' ? '' : 'tpl')} aria-label="Templates"><Icon name="layers" size={18} /></button><span className="grow" /><button type="button" onClick={drop} aria-label="Throw away"><Icon name="trash" size={18} /></button></div>
      <div className="jm-send"><Btn className="btn-lg grow" loading={busy === 'send'} onClick={() => send()}><Icon name="send" size={18} /> Send</Btn><button type="button" className="btn btn-ghost btn-lg" onClick={() => setWhen(true)} aria-label="Send later"><Icon name="clock" size={20} /></button></div>
      <input ref={file} type="file" multiple hidden onChange={(e) => { attach([...e.target.files]); e.target.value = ''; }} />
    </div>{when && <When title="Send it later" onClose={() => setWhen(false)} onPick={(t) => send(t)} />}
  </Page>;
}

// ---------------- settings ----------------
export function MailSettings() {
  const { me, all, box, pick } = useBoxes(), [f, setF] = useState(null), [say, setSay] = useState({}), [busy, setBusy] = useState(false), nav = useNavigate();
  const team = useAsync(() => (box?.kind === 'business' ? api(`/mail/box/${box.id}/team`) : Promise.resolve(null)), [box?.id]);
  useEffect(() => { if (box) setF({ name: box.name, labels: box.labels, ...box.settings }); }, [box?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me.data || (box && !f)) return <Page title="Mail settings" back="/chat/mail" icons={false}><div className="tc-skel-list"><div /></div></Page>;
  if (!box) return <ChatMail />;
  const set = (k, v) => setF({ ...f, [k]: v }), biz = box.kind === 'business', boss = box.role !== 'team', kept = me.data.businesses.find((b) => b.id === box.merchantId);
  const save = async (keys) => { setBusy(true); setSay({}); try { await api(`/mail/boxes/${box.id}`, { method: 'PATCH', body: Object.fromEntries(keys.map((k) => [k, f[k]])) }); setSay({ ok: 'Saved' }); me.reload(); } catch (e) { setSay({ err: e.message }); } finally { setBusy(false); } };
  const Check = ({ k, children }) => <label className="check"><input type="checkbox" checked={!!f[k]} onChange={(e) => set(k, e.target.checked)} /> <span>{children}</span></label>;
  const row = (k, i, p) => set(k, f[k].map((x, n) => (n === i ? { ...x, ...p } : x))), drop = (k, i) => set(k, f[k].filter((_, n) => n !== i));
  return <Page title="Mail settings" subtitle={box.address} back={`/chat/mail?box=${box.id}`} icons={false}>
    {all.length > 1 && <select className="jm-pick" value={box.id} onChange={(e) => pick(e.target.value)} aria-label="Address">{all.map((b) => <option key={b.id} value={b.id}>{b.address}</option>)}</select>}
    <Alert kind="ok">{say.ok}</Alert><Alert>{say.err}</Alert>
    {!boss ? <p className="muted">Only the owner or a manager can change these.</p> : <div className="stack jm-set">
      <section className="card stack"><h3>Name and signature</h3><Field label="Name people see"><input value={f.name} onChange={(e) => set('name', e.target.value)} maxLength={60} /></Field><Field label="Signature, under every email"><textarea rows={4} value={f.signature} onChange={(e) => set('signature', e.target.value)} maxLength={1500} placeholder={biz ? `${box.name}\nPhone, place, opening hours` : `${box.name}\nPhone`} /></Field>{Check({ k: 'signatureOn', children: 'Put my signature under new emails' })}<Btn loading={busy} onClick={() => save(['name', 'signature', 'signatureOn'])}>Save</Btn></section>
      <section className="card stack"><h3>Away answer</h3>{Check({ k: 'awayOn', children: biz ? 'Answer by itself when we are closed' : 'Answer by itself when I am away' })}{f.awayOn && <><div className="grid-2"><Field label="From (optional)"><input type="date" value={f.awayFrom} onChange={(e) => set('awayFrom', e.target.value)} /></Field><Field label="Until (optional)"><input type="date" value={f.awayTo} onChange={(e) => set('awayTo', e.target.value)} /></Field></div><Field label="What it says"><textarea rows={4} value={f.awayText} onChange={(e) => set('awayText', e.target.value)} maxLength={3000} /></Field><span className="small muted">Each person gets it once in four days.</span></>}<Btn loading={busy} onClick={() => save(['awayOn', 'awayText', 'awayFrom', 'awayTo'])}>Save</Btn></section>
      {biz && <section className="card stack"><h3>Team</h3><span className="small muted">Who can read and answer {box.address}. The owner and managers always can.</span>{(team.data?.items || []).map((t) => <label key={t.id} className="check"><input type="checkbox" disabled={t.always} checked={t.always || f.team.includes(t.id)} onChange={(e) => set('team', e.target.checked ? [...f.team, t.id] : f.team.filter((x) => x !== t.id))} /> <span>{t.name} <small className="muted">{t.role}</small></span></label>)}<Btn loading={busy} onClick={() => save(['team'])}>Save</Btn>{kept?.owner && kept.boxes.length < kept.max && <Btn variant="ghost" onClick={() => nav(`/chat/mail?new=${kept.id}`)}><Icon name="plus" size={16} /> Add another address ({kept.boxes.length} of {kept.max})</Btn>}</section>}
      <section className="card stack"><h3>Rules</h3><span className="small muted">New emails are sorted by themselves.</span>{f.rules.map((r, i) => <div key={i} className="jm-rule"><div className="grid-2"><input value={r.from || ''} onChange={(e) => row('rules', i, { from: e.target.value })} placeholder="From has…" aria-label="From has" /><input value={r.subject || ''} onChange={(e) => row('rules', i, { subject: e.target.value })} placeholder="Subject has…" aria-label="Subject has" /></div><select value={r.label || ''} onChange={(e) => row('rules', i, { label: e.target.value || undefined })} aria-label="Label"><option value="">No label</option>{f.labels.map((l) => <option key={l} value={l}>{l}</option>)}</select>{biz && <select value={r.assignee || ''} onChange={(e) => row('rules', i, { assignee: e.target.value || undefined })} aria-label="Give to"><option value="">Give to nobody</option>{(team.data?.items || []).filter((t) => t.always || f.team.includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}<div className="row wrap small">{[['star', 'Star'], ['read', 'Mark read'], ['archive', 'Skip the inbox'], ['trash', 'Bin']].map(([k, l]) => <label key={k} className="check"><input type="checkbox" checked={!!r[k]} onChange={(e) => row('rules', i, { [k]: e.target.checked || undefined })} /> <span>{l}</span></label>)}<button type="button" className="link" onClick={() => drop('rules', i)}>Remove</button></div></div>)}<div className="row wrap gap"><Btn variant="ghost" onClick={() => set('rules', [...f.rules, { from: '' }])}><Icon name="plus" size={16} /> Add a rule</Btn><Btn loading={busy} onClick={() => save(['rules'])}>Save</Btn></div></section>
      <section className="card stack"><h3>Labels</h3><div className="chips">{f.labels.map((l) => <span key={l} className="jm-chip">{l}<button type="button" onClick={() => set('labels', f.labels.filter((x) => x !== l))} aria-label={`Remove ${l}`}><Icon name="close" size={13} /></button></span>)}</div><form className="jm-askrow" onSubmit={(e) => { e.preventDefault(); const v = e.target.elements.l.value.trim(); if (v && !f.labels.includes(v)) set('labels', [...f.labels, v]); e.target.reset(); }}><input name="l" placeholder="New label" aria-label="New label" maxLength={30} /><Btn type="submit" variant="ghost" className="btn-small">Add</Btn></form><Btn loading={busy} onClick={() => save(['labels'])}>Save</Btn></section>
      <section className="card stack"><h3>Templates</h3><span className="small muted">Ready answers for emails you write often.</span>{f.templates.map((t, i) => <div key={i} className="jm-rule"><input value={t.name} onChange={(e) => row('templates', i, { name: e.target.value })} placeholder="Name" aria-label="Name" maxLength={60} /><input value={t.subject || ''} onChange={(e) => row('templates', i, { subject: e.target.value })} placeholder="Subject (optional)" aria-label="Subject" maxLength={200} /><textarea rows={4} value={t.text} onChange={(e) => row('templates', i, { text: e.target.value })} placeholder="The email" aria-label="The email" maxLength={5000} /><button type="button" className="link small" onClick={() => drop('templates', i)}>Remove</button></div>)}<div className="row wrap gap"><Btn variant="ghost" onClick={() => set('templates', [...f.templates, { name: '', text: '' }])}><Icon name="plus" size={16} /> Add a template</Btn><Btn loading={busy} onClick={() => save(['templates'])}>Save</Btn></div></section>
      <section className="card stack"><h3>More</h3><Field label="Time to take an email back"><select value={f.undoS} onChange={(e) => set('undoS', Number(e.target.value))}>{[0, 5, 8, 15, 30].map((s) => <option key={s} value={s}>{s ? `${s} seconds` : 'Send at once'}</option>)}</select></Field>{Check({ k: 'notify', children: 'Tell me about new emails' })}{Check({ k: 'pictures', children: 'Always show pictures (senders can then see that you read it)' })}{me.data.google && <>{Check({ k: 'copyToGoogle', children: `Also send new emails to ${me.data.google}` })}</>}<Btn loading={busy} onClick={() => save(['undoS', 'notify', 'pictures', 'copyToGoogle'])}>Save</Btn></section>
      <section className="card stack"><h3>Blocked senders</h3>{f.blocked.length ? <div className="chips">{f.blocked.map((b) => <span key={b} className="jm-chip">{b}<button type="button" onClick={() => set('blocked', f.blocked.filter((x) => x !== b))} aria-label={`Unblock ${b}`}><Icon name="close" size={13} /></button></span>)}</div> : <span className="small muted">Nobody is blocked.</span>}<form className="jm-askrow" onSubmit={(e) => { e.preventDefault(); const v = e.target.elements.b.value.trim().toLowerCase().replace(/^@/, ''); if (v.includes('.') && !f.blocked.includes(v)) set('blocked', [...f.blocked, v]); e.target.reset(); }}><input name="b" placeholder="name@company.com or company.com" aria-label="Block an address" /><Btn type="submit" variant="ghost" className="btn-small">Block</Btn></form><Btn loading={busy} onClick={() => save(['blocked'])}>Save</Btn></section>
      <p className="small muted center">{box.sent_today} of {box.day_limit} emails sent today · {size(box.bytes) || '0 kB'} kept</p></div>}
  </Page>;
}

// ---------------- the owner: connect the mail host ----------------
export function MailAdmin() {
  const d = useAsync(() => api('/mail/admin'), []), [t, setT] = useState(null), [busy, setBusy] = useState(false), x = d.data;
  if (!x) return <Page title="Chat Mail" subtitle="Owner" back="/owner">{d.error ? <Alert>{d.error}</Alert> : <div className="tc-skel-list"><div /></div>}</Page>;
  const Ok = ({ on, children }) => <li className={on ? 'ok' : ''}><Icon name={on ? 'check' : 'clock'} size={17} /><span>{children}</span></li>;
  return <Page title="Chat Mail" subtitle={`@${x.domain}`} back="/owner"><div className="stack jm-set">
    <section className="card stack"><h3>{x.connected ? (x.error ? 'The mail host has a problem' : 'Connected') : 'Not connected yet'}</h3>{x.error && <Alert>{x.error}</Alert>}<ul className="jm-steps"><Ok on={x.keys.MAIL_HOST}>MAIL_HOST: mail.{x.domain}</Ok><Ok on={x.keys.MAIL_USER}>MAIL_USER: the one mailbox that receives everything</Ok><Ok on={x.keys.MAIL_PASSWORD}>MAIL_PASSWORD: its password</Ok></ul><span className="small muted">These are saved in Convex, never here. The steps are in docs/CHATMAIL.md.{x.read_at ? ` Last look for new mail: ${long(x.read_at)}.` : ''}</span>
      <Btn loading={busy} disabled={!x.connected} onClick={async () => { setBusy(true); setT(null); try { setT(await api('/mail/admin/test', { method: 'POST' })); } catch (e) { setT({ out: e.message, in: '' }); } finally { setBusy(false); d.reload(); } }}>Test the connection</Btn>{t && <><Alert kind={t.out === 'ok' ? 'ok' : 'error'}>Sending: {t.out === 'ok' ? 'works' : t.out}</Alert>{t.in && <Alert kind={t.in === 'ok' ? 'ok' : 'error'}>Receiving: {t.in === 'ok' ? 'works' : t.in}</Alert>}</>}</section>
    <section className="card stack"><h3>This hour</h3><p>{x.sent_hour} of {x.hour_limit} emails went out. The rest waits for the next hour.</p><span className="small muted">Your mail host has its own limit. Ask HostAfrica for the number, and save it as MAIL_HOUR_LIMIT.</span></section>
    <section className="card stack"><h3>Addresses ({x.boxes.length})</h3>{x.boxes.map((b) => <div key={b.id} className="row jm-adm"><span className="grow"><b>{b.address}</b><small className="muted">{b.name} · {b.kind === 'business' ? 'Business' : 'Person'} · {b.sent_today} today · {size(b.bytes) || '0 kB'}</small></span><Btn variant="ghost" className="btn-small" onClick={async () => { if (b.status === 'on' && !confirm(`Switch ${b.address} off? It cannot send or receive.`)) return; try { await api(`/mail/admin/box/${b.id}`, { method: 'POST', body: { status: b.status === 'on' ? 'off' : 'on' } }); d.reload(); } catch (e) { alert(e.message); } }}>{b.status === 'on' ? 'Switch off' : 'Switch on'}</Btn></div>)}{!x.boxes.length && <span className="small muted">Nobody has an address yet.</span>}</section>
  </div></Page>;
}
