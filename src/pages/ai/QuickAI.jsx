/**
 * Quick AI: the floating AI button in every Jamii app (it replaces the old Quick button). Drag it anywhere.
 * Ask anything; the AI looks up your own Jamii account (never anyone else's), searches Jamii first and then the web,
 * makes pictures, and opens the image, video and document studio. Posting, messaging and notifying come back as
 * drafts you check and confirm here. The Jamii owner also gets Admin AI. Chats are kept on this device.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { copyText, api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { askSignIn } from '../../components/SignIn.jsx';
import { getPrefs } from '../../prefs.js';
import { useBackClose } from '../../lib/backclose.js';
import { FEATURES } from '../../../convex/jamii/ai/features.ts';
import SendToChat from '../jamiichat/Share.jsx';
import { Markdown, blobOf, download, keep, loadThreads, postMedia, saveThreads, shrink } from './lib.jsx';

const QA_TEXT = 'tt_qa_text';

const POS = 'tt_ai_pos3';   // v3: new default place, just above the footer
const IDEAS = {
  all: ['What is my wallet balance and what did I spend this week?', 'Make a poster for my shop’s weekend offer', 'Plan a trip from Nairobi to Mombasa this Friday', 'Write a birthday message in Kiswahili'],
  market: ['Write a great description for a product I sell', 'Find phones under KES 15,000 on Jamii Market', 'Make a product photo of a red handbag on a white table'],
  getgo: ['Cheapest way to get to Kisumu tomorrow?', 'Find a hotel in Naivasha for the weekend', 'What do I need to send a parcel?'],
  onea: ['Write a funny caption for my photo', 'Make an image for my post about Nairobi traffic', 'Turn this idea into a short reel script'],
  merchant: ['How were my sales today?', 'Write an offer and notify my customers', 'Make a flyer for my business', 'What stock is running low?'],
  admin: ['Analyse today’s platform numbers and tell me what to fix', 'Which risks or fraud alerts need me now?', 'Summarise new applications waiting for review'],
};
const ideasFor = (path, admin) => (admin ? IDEAS.admin : path.startsWith('/market') ? IDEAS.market : path.startsWith('/getgo') ? IDEAS.getgo : path.startsWith('/onea') ? IDEAS.onea : /^\/(merchant|erp)/.test(path) ? IDEAS.merchant : IDEAS.all);
const newThread = () => ({ id: `t${Date.now()}`, title: 'New chat', at: Date.now(), messages: [] });

export default function QuickAI() {
  const { user } = useAuth(), { pathname } = useLocation(), [open, setOpen] = useState(false), [seed, setSeed] = useState(null);
  const [pos, setPos] = useState(() => { try { return JSON.parse(localStorage.getItem(POS)) || null; } catch { return null; } }), drag = useRef(null), moved = useRef(false);
  useEffect(() => { const f = (e) => { if (!user) { askSignIn(); return; } setSeed(e.detail || null); setOpen(true); }; addEventListener('tt:ai', f); return () => removeEventListener('tt:ai', f); }, [user]);
  const close = useBackClose(open, () => setOpen(false));   // phone Back closes Quick AI
  if (/^\/(chat\/(call|mail)|netiplay\/watch)(\/|$)/.test(pathname)) return null;   // not over calls, films, or email (it has its own Quick AI)
  const hidden = getPrefs().quick === false || /^\/(chat(\/(status|calls|channels|communities))?$|accounts\/setup|sim)/.test(pathname) || /^\/(qr|scan|start|recover|roadshow|login|n|t|v|o|p|b|qd|table|bill|trip|plan|rsvp|supplier|portal|pilot|price|revenue|s|serve\/station|merchant\/sessions\/[^/]+\/(collect|verify|print)|watch|discover|erp\/(pos|display)|merchant\/(paycode|till|kitchen)|live\/swipe|onea\/reels|chat\/.+|merchant\/chat\/.+)(\/|$)/.test(pathname);   // Ji Chat has it in its header
  const down = (e) => { moved.current = false; drag.current = { x: e.clientX, y: e.clientY, sx: pos?.x ?? e.currentTarget.getBoundingClientRect().left, sy: pos?.y ?? e.currentTarget.getBoundingClientRect().top }; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = (e) => { const d = drag.current; if (!d) return; const dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.abs(dx) + Math.abs(dy) > 6) moved.current = true; if (moved.current) setPos({ x: Math.max(6, Math.min(innerWidth - 66, d.sx + dx)), y: Math.max(60, Math.min(innerHeight - 80, d.sy + dy)) }); };
  const up = () => { drag.current = null; if (moved.current && pos) { try { localStorage.setItem(POS, JSON.stringify(pos)); } catch { /* private mode */ } } };
  return <>
    {!open && !hidden && <button type="button" className="qa-fab" style={pos ? { left: pos.x, top: pos.y, right: 'auto', bottom: 'auto' } : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up}
      onClick={() => { if (moved.current) return; if (!user) { askSignIn(); return; } setSeed(null); setOpen(true); }} aria-label="Quick AI: ask anything">
      <span className="qa-fab-glow" /><Icon name="sparkle" size={20} /><b>AI</b>
    </button>}
    {open && <Panel seed={seed} onClose={close} />}
  </>;
}

function Panel({ seed, onClose }) {
  const { user } = useAuth(), { pathname } = useLocation(), nav = useNavigate();
  const [status, setStatus] = useState(null), [threads, setThreads] = useState(() => loadThreads(user?.id)), [cur, setCur] = useState(() => newThread()), [text, setTextRaw] = useState(() => { try { return localStorage.getItem(QA_TEXT) || ''; } catch { return ''; } }), [imgs, setImgs] = useState([]);
  // the question being typed survives closing the panel, a refresh or a dropped connection (this device only)
  const setText = (v) => { setTextRaw(v); try { if (v) localStorage.setItem(QA_TEXT, v.slice(0, 20000)); else localStorage.removeItem(QA_TEXT); } catch { /* full */ } };
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [mode, setMode] = useState('me'), [think, setThink] = useState(false), [showHist, setShowHist] = useState(false), [feats, setFeats] = useState(false), [listening, setListening] = useState(false);
  const list = useRef(null), file = useRef(null), ta = useRef(null), rec = useRef(null);
  useEffect(() => { api('/ai/status').then(setStatus).catch(() => setStatus({ on: false })); }, []);
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); document.documentElement.classList.add('qa-open'); return () => { removeEventListener('keydown', k); document.documentElement.classList.remove('qa-open'); }; }, [onClose]);
  useEffect(() => { list.current?.scrollTo({ top: 1e9, behavior: 'smooth' }); }, [cur.messages.length, busy]);
  const store = useCallback((t) => { setCur(t); setThreads((all) => { const next = [t, ...all.filter((x) => x.id !== t.id)]; saveThreads(user?.id, next); return next; }); }, [user?.id]);

  const ask = async (q, extra = {}) => {
    const words = (q ?? text).trim(); if ((!words && !imgs.length) || busy) return;
    const mine = { role: 'user', content: words || 'What is in this picture?', images: imgs, at: Date.now() };
    const t = { ...cur, title: cur.messages.length ? cur.title : (words || 'Picture').slice(0, 60), at: Date.now(), messages: [...cur.messages, mine] };
    store(t); setText(''); setImgs([]); setBusy(true); setErr('');
    try {
      const r = await api('/ai/chat', { method: 'POST', body: { messages: t.messages.map((m) => ({ role: m.role, content: m.content || '', images: m.role === 'user' && m.images?.length ? m.images : undefined })).slice(-20), mode, think, page: pathname, ...extra }, timeout: 110_000 });
      store({ ...t, messages: [...t.messages, { role: 'assistant', content: r.reply, attachments: r.attachments, actions: r.actions, sources: r.sources, at: Date.now() }] });
      api('/ai/status').then(setStatus).catch(() => { });
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  useEffect(() => { if (seed?.prompt) ask(seed.prompt); }, [seed]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = async (e) => { const fs = [...(e.target.files || [])].slice(0, 4 - imgs.length); e.target.value = ''; for (const f of fs) { try { const d = await shrink(f, 1280); setImgs((x) => [...x, d]); } catch (z) { setErr(z.message); } } };
  const listen = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) { setErr('Voice typing is not available in this browser'); return; }
    if (listening) { rec.current?.stop(); return; }
    const r = new SR(); r.lang = navigator.language?.startsWith('sw') ? 'sw-KE' : 'en-KE'; r.interimResults = true; r.continuous = false;
    r.onresult = (e) => setText([...e.results].map((x) => x[0].transcript).join(' ')); r.onend = () => setListening(false); r.onerror = () => setListening(false);
    rec.current = r; r.start(); setListening(true);
  };
  const off = status && !status.on;
  return createPortal(
    <div className="qa-bg" onClick={onClose} role="presentation">
      <aside className="qa" role="dialog" aria-label="Quick AI" onClick={(e) => e.stopPropagation()}>
        <header className="qa-head">
          <span className="qa-logo"><Icon name="sparkle" size={20} /></span>
          <span className="grow"><b>Quick AI</b><small>{mode === 'admin' ? 'Admin AI · whole platform' : 'Your account only · Jamii first, then the web'}</small></span>
          <button type="button" className={`qa-icon ${feats ? 'on' : ''}`} onClick={() => { setFeats(!feats); setShowHist(false); }} aria-label="All features" aria-pressed={feats}><Icon name="apps" size={20} /></button>
          <button type="button" className="qa-icon" onClick={() => { setShowHist(!showHist); setFeats(false); }} aria-label="Past chats"><Icon name="clock" size={20} /></button>
          <button type="button" className="qa-icon" onClick={() => { setCur(newThread()); setShowHist(false); }} aria-label="New chat"><Icon name="plus" size={20} /></button>
          <button type="button" className="qa-icon" onClick={onClose} aria-label="Close"><Icon name="close" size={20} /></button>
        </header>
        <div className="qa-modes">
          {status?.admin && <div className="qa-seg">{[['me', 'My AI'], ['admin', 'Admin AI']].map(([k, l]) => <button key={k} type="button" className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>{l}</button>)}</div>}
          <label className="qa-think"><input type="checkbox" checked={think} onChange={(e) => setThink(e.target.checked)} /> Think deeper</label>
          <div className="qa-studio">{[['image', 'image', 'Image'], ['video', 'video', 'Video'], ['document', 'doc', 'Docs'], ['creations', 'star', 'Saved']].map(([k, ic, l]) => <button key={k} type="button" onClick={() => onClose(() => nav(`/ai/studio/${k}`))}><Icon name={ic} size={15} />{l}</button>)}</div>
        </div>
        {feats || (off && !showHist) ? <Features admin={mode === 'admin'} onGo={(p) => onClose(() => nav(p))} onAsk={(q) => { setFeats(false); ask(q); }} on={!off} /> : showHist ? <div className="qa-hist">
          {!threads.length && <p className="small muted">No past chats on this device.</p>}
          {threads.map((t) => <div key={t.id} className="qa-hist-row"><button type="button" className="grow" onClick={() => { setCur(t); setShowHist(false); }}><b>{t.title}</b><small>{new Date(t.at).toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short' })} · {t.messages.length} messages</small></button>
            <button type="button" className="qa-icon" aria-label="Delete" onClick={() => { const next = threads.filter((x) => x.id !== t.id); setThreads(next); saveThreads(user?.id, next); if (cur.id === t.id) setCur(newThread()); }}><Icon name="trash" size={16} /></button></div>)}
          {threads.length > 0 && <button type="button" className="link small" onClick={() => { setThreads([]); saveThreads(user?.id, []); setCur(newThread()); }}>Delete all past chats</button>}
        </div> : <div className="qa-list" ref={list}>
          {off && <div className="qa-off"><Icon name="lock" size={22} /><b>Quick AI is not switched on yet</b><span className="small">The Jamii team adds the NVIDIA key to switch it on.</span></div>}
          {!cur.messages.length && !off && <div className="qa-hello">
            <b>Hi {String(user?.name || '').split(' ')[0].replace(/^\w/, (c) => c.toUpperCase()).replace(/\B\w+/, (w) => w.toLowerCase())}, what can I do for you?</b>
            <span className="small muted">Ask in English or Kiswahili. I can check your account, find things on Jamii and the web, make pictures and videos, edit documents, and draft posts and messages for you to send.</span>
            <div className="qa-ideas">{ideasFor(pathname, mode === 'admin').map((x) => <button key={x} type="button" onClick={() => ask(x)}>{x}</button>)}<button type="button" className="all" onClick={() => setFeats(true)}>Show everything Jamii can do</button></div>
            {status?.left && <small className="muted">Left today: {status.left.chat} questions · {status.left.image} pictures · {status.left.video} videos</small>}
          </div>}
          {cur.messages.map((m, i) => <Bubble key={i} m={m} onAsk={ask} onGo={(p) => onClose(() => nav(p))} />)}
          {busy && <div className="qa-msg ai"><span className="qa-dots"><i /><i /><i /></span><small className="muted">{think ? 'Thinking it through…' : 'Working on it…'}</small></div>}
          {err && <p className="qa-err">{err}</p>}
        </div>}
        <footer className="qa-compose">
          {imgs.length > 0 && <div className="qa-imgs">{imgs.map((d, i) => <span key={i}><img src={d} alt="" /><button type="button" onClick={() => setImgs(imgs.filter((_, k) => k !== i))} aria-label="Remove"><Icon name="close" size={12} /></button></span>)}</div>}
          <div className="qa-bar">
            <button type="button" className="qa-icon" onClick={() => file.current?.click()} aria-label="Add a photo"><Icon name="image" size={20} /></button>
            <textarea ref={ta} rows={1} value={text} placeholder={off ? 'Quick AI is off' : listening ? 'Listening…' : 'Ask Quick AI anything…'} disabled={off} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !/android|iphone|ipad/i.test(navigator.userAgent)) { e.preventDefault(); ask(); } }} aria-label="Your question" />
            <button type="button" className={`qa-icon ${listening ? 'on' : ''}`} onClick={listen} aria-label="Speak"><Icon name="mic" size={20} /></button>
            <button type="button" className="qa-send" onClick={() => ask()} disabled={busy || off || (!text.trim() && !imgs.length)} aria-label="Send"><Icon name="send" size={20} /></button>
          </div>
          <input ref={file} type="file" accept="image/*" multiple hidden onChange={pick} />
          <small className="qa-note">Quick AI can make mistakes. Check important things. It never moves money or sends anything without you. What you ask, and what it looks up for you, goes to an AI company in the USA. Do not write secrets. <a href="/privacy#gets" target="_blank" rel="noopener">More</a></small>
        </footer>
      </aside>
    </div>, document.body);
}

/** Every feature of Jamii, found by its name or by an everyday word (English or Kiswahili). */
function Features({ onGo, onAsk, on }) {
  const [q, setQ] = useState(''), w = q.trim().toLowerCase().split(/\s+/).filter(Boolean), list = FEATURES.filter((f) => w.every((x) => `${f.label} ${f.group} ${f.words || ''}`.toLowerCase().includes(x))), groups = [...new Set(list.map((f) => f.group))];
  return <div className="qa-feats"><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a feature" aria-label="Find a feature" />
    {groups.map((g) => <section key={g}><h4>{g}</h4><div className="qa-feat-g">{list.filter((f) => f.group === g).map((f) => <button key={f.to} type="button" onClick={() => onGo(f.to)}><Icon name={f.icon} size={18} />{f.label}</button>)}</div></section>)}
    {!list.length && <div className="qa-ideas"><p className="small muted">Nothing with that name.</p>{on && <button type="button" onClick={() => onAsk(`How do I ${q} on Jamii?`)}>Ask Quick AI about “{q}”</button>}</div>}</div>;
}

function Bubble({ m, onAsk, onGo }) {
  if (m.role === 'user') return <div className="qa-msg me">{m.images?.length > 0 && <div className="qa-imgs">{m.images.map((d, i) => <img key={i} src={d} alt="" />)}</div>}<p>{m.content}</p></div>;
  return (
    <div className="qa-msg ai">
      <Markdown text={m.content} />
      {m.attachments?.map((a, i) => <Made key={i} a={a} onGo={onGo} />)}
      {m.actions?.map((a, i) => <Action key={i} a={a} onGo={onGo} />)}
      {m.sources?.length > 0 && <div className="qa-sources">{m.sources.slice(0, 6).map((s, i) => <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer"><b>{i + 1}</b>{s.title}</a>)}</div>}
      <div className="qa-msg-acts"><button type="button" onClick={() => copyText(m.content)}><Icon name="copy" size={14} /> Copy</button><button type="button" onClick={() => onAsk('Say that more simply, in fewer words.')}><Icon name="reply" size={14} /> Simpler</button></div>
    </div>
  );
}

/** A picture the AI made: save it, keep it, edit it, post it or send it. */
function Made({ a, onGo }) {
  const [share, setShare] = useState(false), [note, setNote] = useState('');
  const run = async (fn, ok) => { setNote('…'); try { await fn(); setNote(ok); } catch (e) { setNote(e.message); } };
  if (a.type !== 'image') return null;
  return <div className="qa-made">
    <img src={a.url} alt={a.prompt || 'Made by Quick AI'} />
    <div className="qa-made-acts">
      <button type="button" onClick={() => run(() => download(a.url, `jamii-ai-${Date.now()}.jpg`), 'Saved')}><Icon name="upload" size={15} className="down" />Save</button>
      <button type="button" onClick={() => run(async () => keep({ kind: 'image', name: (a.prompt || 'AI picture').slice(0, 60), blob: await blobOf(a.url), prompt: a.prompt }), 'Kept in My creations')}><Icon name="star" size={15} />Keep</button>
      <button type="button" onClick={() => onGo(`/ai/studio/image?src=${encodeURIComponent(a.url)}`)}><Icon name="edit" size={15} />Edit</button>
      <button type="button" onClick={() => run(async () => postMedia({ blob: await blobOf(a.url), text: '' }), 'Posted on Onea')}><Icon name="send" size={15} />Post</button>
      <button type="button" onClick={() => setShare(!share)}><Icon name="message" size={15} />Ji Chat</button>
    </div>
    {share && <SendToChat text="" url={a.url} onDone={() => setNote('Sent')} />}
    {note && <small className="muted">{note}</small>}
  </div>;
}

/** Things that reach other people come as drafts: change them, then confirm. */
function Action({ a, onGo }) {
  const [text, setText] = useState(a.text || a.body || ''), [title, setTitle] = useState(a.title || ''), [state, setState] = useState(''), [people, setPeople] = useState(null), [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setState(''); try { setState(await fn()); } catch (e) { setState(`⚠ ${e.message}`); } setBusy(false); };
  if (a.kind === 'go') return <button type="button" className="qa-card go" onClick={() => onGo(a.path)}><Icon name="chevron" size={16} /> Open {a.path}</button>;
  if (a.kind === 'studio') return <button type="button" className="qa-card go" onClick={() => onGo(`/ai/studio/${a.tool}${a.prompt ? `?prompt=${encodeURIComponent(a.prompt)}` : ''}`)}><Icon name={a.tool === 'video' ? 'video' : a.tool === 'document' ? 'doc' : 'image'} size={16} /> Open the {a.tool} studio</button>;
  if (a.kind === 'post') return <div className="qa-card">
    <b><Icon name="users" size={15} /> Draft post · {a.where === 'story' ? 'Onea story' : 'Onea'}</b>
    {a.image && <img src={a.image} alt="" />}
    <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} />
    {state && !state.startsWith('⚠') ? <span className="ok-text small">✓ {state}</span> : <button type="button" className="btn btn-primary btn-small" disabled={busy || (!text.trim() && !a.image)} onClick={() => run(async () => {
      if (a.image) await postMedia({ blob: await blobOf(a.image), text, where: a.where === 'story' ? 'story' : 'onea' });
      else await api('/social/posts', { method: 'POST', body: { body: text } });
      return 'Posted';
    })}>Post it</button>}
    {state.startsWith('⚠') && <span className="bad-text small">{state}</span>}
  </div>;
  if (a.kind === 'message') return <div className="qa-card">
    <b><Icon name="message" size={15} /> Draft Ji Chat message to {a.to}</b>
    <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
    {people && <div className="qa-people">{people.length ? people.map((p) => <button key={p.id} type="button" disabled={busy} onClick={() => run(async () => { const c = await api('/chat/direct', { method: 'POST', body: { userId: p.id } }); await api(`/chat/${c.id}/messages`, { method: 'POST', body: { kind: 'text', body: text } }); setPeople(null); return `Sent to ${p.name}`; })}>{p.name}</button>) : <span className="small muted">Nobody found for “{a.to}”. Try their phone number.</span>}</div>}
    {state && !state.startsWith('⚠') ? <span className="ok-text small">✓ {state}</span> : !people && <button type="button" className="btn btn-primary btn-small" disabled={busy || !text.trim()} onClick={() => run(async () => { const r = await api(`/chat/people?q=${encodeURIComponent(a.to)}`); setPeople(r.items.slice(0, 6)); return ''; })}>Choose who and send</button>}
    {state.startsWith('⚠') && <span className="bad-text small">{state}</span>}
  </div>;
  if (a.kind === 'notify') return <div className="qa-card">
    <b><Icon name="bell" size={15} /> {a.audience === 'everyone' ? 'Notify every Jamii user' : 'Message all your customers'}</b>
    <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
    <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} />
    <span className="small muted">{a.audience === 'everyone' ? 'Everyone gets a notification and a push. This cannot be undone.' : 'Each customer who has chatted with your business gets it in Ji Chat, from your business.'}</span>
    {state && !state.startsWith('⚠') ? <span className="ok-text small">✓ {state}</span> : <button type="button" className="btn btn-primary btn-small" disabled={busy || title.trim().length < 2} onClick={() => run(async () => {
      if (a.audience === 'everyone') { await api('/ai/admin/notify', { method: 'POST', body: { title, body: text, link: a.link || undefined } }); return 'Sending to everyone now'; }
      const r = await api('/chat/biz/broadcast', { method: 'POST', body: { title, body: text, link: a.link || undefined } }); return `Sent to ${r.sent} customers`;
    })}>Confirm and send</button>}
    {state.startsWith('⚠') && <span className="bad-text small">{state}</span>}
  </div>;
  return null;
}