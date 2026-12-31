/** Ji Chat shared parts: the background pulse (new messages, incoming calls), avatars, times, ticks, emoji, voice recording. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, tokenStore } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import './jamiichat.css';

let prefsP = null;
/** My Ji Chat settings (wallpaper, font size, Enter sends), read once. */
export const chatPrefs = (fresh = false) => { if (!prefsP || fresh) prefsP = api('/chat/settings').catch(() => ({})); return prefsP; };

// ---------------- the pulse: one /chat/sync loop for the whole app ----------------
const state = { since: 0, changed: [], calls: [], unread: 0, missed: 0, ver: 0, fast: 0 };
const subs = new Set();
const emit = () => { state.ver++; subs.forEach((f) => f()); };
let timer = null, running = false;
async function tick() {
  if (!tokenStore.get()) { schedule(8000); return; }
  if (document.hidden && !state.fast) { schedule(15000); return; }
  try {
    const r = await api('/chat/sync', { method: 'POST', body: { since: state.since } });
    state.since = r.now - 1; state.calls = r.calls || [];
    if (typeof r.unread === 'number' && r.unread !== state.unread) { state.unread = r.unread; try { navigator.setAppBadge?.(r.unread || undefined); } catch { /* not supported */ } }
    if (typeof r.missed === 'number') state.missed = r.missed;
    if (r.changed?.length) state.changed = r.changed;
    emit();
  } catch { /* offline or signed out: try again soon */ }
  schedule(state.fast > 0 ? 2000 : 5000);
}
function schedule(ms) { clearTimeout(timer); timer = setTimeout(tick, ms); }
export function startPulse() { if (running) return; running = true; tick(); addEventListener('visibilitychange', () => { if (!document.hidden) schedule(200); }); }
/** Pages that show chats ask for quicker updates while they are open. */
export function useFastPulse() { useEffect(() => { state.fast++; schedule(300); return () => { state.fast--; }; }, []); }
export function usePulse() { useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state.ver); return state; }
export const clearMissed = () => { if (state.missed) { state.missed = 0; emit(); } };
/** True while the page moves, and until it has been still for a moment: the floating buttons go away then. */
export function useMoving() {
  const [on, setOn] = useState(false);
  useEffect(() => { let t = 0, y = window.scrollY; const f = () => { if (Math.abs(window.scrollY - y) < 6) return; y = window.scrollY; setOn(true); clearTimeout(t); t = setTimeout(() => setOn(false), 450); }; addEventListener('scroll', f, { passive: true }); return () => { clearTimeout(t); removeEventListener('scroll', f); }; }, []);
  return on;
}
export const kickPulse = () => schedule(100);
export function setUnread(n) { if (state.unread !== n) { state.unread = n; emit(); try { navigator.setAppBadge?.(n || undefined); } catch { /* not supported */ } } }

// ---------------- small parts ----------------
const COLORS = ['#0EA371', '#2563EB', '#DB2777', '#EA580C', '#7C3AED', '#0E7490', '#CA8A04', '#DC2626'];
export const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const colorOf = (s) => COLORS[[...String(s || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];
export function Avatar({ p, size = 44, ring = false, online = false, icon }) {
  const name = p?.name || '?';
  return (
    <span className={`tc-ava ${ring ? 'ring' : ''}`} style={{ width: size, height: size, '--c': colorOf(p?.id || name), fontSize: size * 0.38 }}>
      {p?.photo ? <img src={p.photo} alt="" /> : icon ? <Icon name={icon} size={size * 0.5} /> : initials(name)}
      {online && <i className="tc-online" aria-label="online" />}
    </span>
  );
}
export const nice = (n) => String(n || '').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\(You\)/i, '(You)');

const day = (t) => new Date(t).toDateString();
export function when(t) {
  if (!t) return '';
  const d = new Date(t), n = new Date();
  if (day(t) === day(n)) return d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });
  const y = new Date(n); y.setDate(n.getDate() - 1); if (day(t) === day(y)) return 'Yesterday';
  if (n - d < 6 * 864e5) return d.toLocaleDateString('en-KE', { weekday: 'long' });
  return d.toLocaleDateString('en-KE', { day: 'numeric', month: 'numeric', year: '2-digit' });
}
export const clock = (t) => new Date(t).toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' });
export function dayLabel(t) {
  const n = new Date(), y = new Date(n); y.setDate(n.getDate() - 1);
  if (day(t) === day(n)) return 'Today'; if (day(t) === day(y)) return 'Yesterday';
  return new Date(t).toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long', ...(new Date(t).getFullYear() !== n.getFullYear() ? { year: 'numeric' } : {}) });
}
export const lastSeen = (p) => {
  if (!p) return '';
  if (p.online) return 'online';
  if (!p.last_seen) return '';
  return `last seen ${day(p.last_seen) === day(Date.now()) ? 'today' : when(p.last_seen).toLowerCase()} at ${clock(p.last_seen)}`;
};
export const dur = (s) => { s = Math.max(0, Math.round(s || 0)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
export const size = (b) => (!b ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} kB`);

export function Ticks({ t }) {
  if (!t) return null;
  if (t === 'sent') return <span className="tc-ticks" aria-label="Sent"><Icon name="tick" size={15} stroke={2.2} /></span>;
  return <span className={`tc-ticks ${t === 'read' ? 'read' : ''}`} aria-label={t === 'read' ? 'Read' : 'Delivered'}><Icon name="ticks" size={17} stroke={2} /></span>;
}

export const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
export const EMOJI = {
  Smileys: '😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😗 😙 😚 😋 😛 😝 😜 🤪 🤨 🧐 🤓 😎 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😖 😫 😩 🥺 😢 😭 😤 😠 😡 🤯 😳 🥵 🥶 😱 😨 😰 😥 😓 🤗 🤔 🤭 🤫 🤥 😶 😐 😑 😬 🙄 😯 😦 😧 😮 😲 🥱 😴 🤤 😪 😵 🤐 🥴 🤢 🤮 🤧 😷 🤒 🤕'.split(' '),
  People: '👋 🤚 🖐 ✋ 🖖 👌 🤌 🤏 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ 👍 👎 ✊ 👊 🤛 🤜 👏 🙌 👐 🤲 🤝 🙏 💪 🦾 👀 🧠 👶 🧒 👦 👧 🧑 👨 👩 🧓 👴 👵 🙋 🙇 🤦 🤷 💃 🕺 👫 👪'.split(' '),
  Love: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 ✨ 🔥 🎉 🎊 🎁 🎈 🏆 🥇 ⭐ 🌟 💫'.split(' '),
  Kenya: '🇰🇪 🦁 🐘 🦒 🦓 🐆 🦏 🌍 ☕ 🍵 🌽 🍌 🥭 🍍 🥑 🍖 🍗 🍚 🫓 🍲 🥘 ⚽ 🏃 🚌 🚐 🏍 🚕 ✈️ 🚆 🏖 🌅 🌧 ☀️ 🌙 💸 💰 📱 📞 🎶 📸'.split(' '),
  Things: '📎 📌 📍 🗓 ⏰ 📚 ✏️ 📝 💼 🏠 🏫 🏥 🏪 🛒 🎓 💡 🔑 🔒 🎵 🎤 🎧 📺 📷 🎥 💻 🖨 ⌚ 💊 🩺 🧾 🛍 🎮 ⚽ 🏀 🎾 🚗 🛵'.split(' '),
};
export const STICKERS = ['🥳', '😍', '🙏', '😂', '🔥', '💯', '🎉', '❤️', '👏', '🤝', '🇰🇪', '☕', '🦁', '💸', '🙌', '😎'];

export function EmojiPicker({ onPick, onClose }) {
  const [tab, setTab] = useState('Smileys'), ref = useRef(null);
  useEffect(() => { const f = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); }; setTimeout(() => addEventListener('pointerdown', f)); return () => removeEventListener('pointerdown', f); }, [onClose]);
  return (
    <div className="tc-emoji" ref={ref} role="dialog" aria-label="Emoji">
      <div className="tc-emoji-tabs">{Object.keys(EMOJI).map((k) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{EMOJI[k][0]}</button>)}</div>
      <div className="tc-emoji-grid">{EMOJI[tab].map((e, i) => <button key={e + i} type="button" onClick={() => onPick(e)}>{e}</button>)}</div>
    </div>
  );
}

// ---------------- voice notes ----------------
/** Record a voice note: start, then send (a File) or cancel. */
export function useRecorder() {
  const [rec, setRec] = useState(null), [secs, setSecs] = useState(0), chunks = useRef([]), t = useRef(null), start0 = useRef(0), levels = useRef([]), [wave, setWave] = useState([]);
  const start = async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg'].find((x) => window.MediaRecorder?.isTypeSupported?.(x)) || '';
    const r = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 32000 } : undefined);
    chunks.current = []; levels.current = []; r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data); r.start(250);
    // a live wave while recording
    try {
      const A = window.AudioContext || window.webkitAudioContext, ac = new A(), an = ac.createAnalyser(); an.fftSize = 256; ac.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.frequencyBinCount); r._ac = ac;
      r._wave = setInterval(() => { an.getByteTimeDomainData(buf); let peak = 0; for (const b of buf) peak = Math.max(peak, Math.abs(b - 128)); levels.current.push(Math.min(1, peak / 64)); setWave(levels.current.slice(-40)); }, 100);
    } catch { /* no wave */ }
    start0.current = Date.now(); setSecs(0); t.current = setInterval(() => setSecs((Date.now() - start0.current) / 1000), 200);
    setRec({ r, stream });
  };
  const stop = (keep) => new Promise((done) => {
    if (!rec) { done(null); return; }
    const { r, stream } = rec; clearInterval(t.current); clearInterval(r._wave); try { r._ac?.close(); } catch { /* ignore */ }
    r.onstop = () => {
      stream.getTracks().forEach((x) => x.stop()); setRec(null);
      if (!keep) { done(null); return; }
      const mime = (r.mimeType || 'audio/webm').split(';')[0], blob = new Blob(chunks.current, { type: mime });
      const sec = (Date.now() - start0.current) / 1000;
      done(sec < 0.8 ? null : { file: new File([blob], `voice-${Date.now()}.${mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'}`, { type: mime }), dur: sec, wave: levels.current });
    };
    r.stop();
  });
  useEffect(() => () => { if (rec) { rec.r.stop(); rec.stream.getTracks().forEach((x) => x.stop()); } }, [rec]);
  return { on: !!rec, secs, wave, start, send: () => stop(true), cancel: () => stop(false) };
}

/** A voice note player with speed (1×, 1.5×, 2×) and a progress bar you can tap. */
export function Voice({ src, d, mine, photo }) {
  const a = useRef(null), [on, setOn] = useState(false), [at, setAt] = useState(0), [len, setLen] = useState(d || 0), [rate, setRate] = useState(1);
  const bars = useRef(Array.from({ length: 32 }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin((i + 1) * 1.7 + (src?.length || 3))))).current;
  return (
    <div className={`tc-voice ${mine ? 'mine' : ''}`}>
      {photo !== undefined && <Avatar p={photo} size={38} icon="mic" />}
      <button type="button" className="tc-voice-play" aria-label={on ? 'Pause' : 'Play'} onClick={() => { const x = a.current; if (!x) return; if (x.paused) { document.querySelectorAll('audio').forEach((o) => o !== x && o.pause()); x.play(); } else x.pause(); }}><Icon name={on ? 'pause' : 'play'} size={20} /></button>
      <div className="tc-voice-bar" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(), x = a.current; if (x && len) x.currentTime = ((e.clientX - r.left) / r.width) * len; }}>
        {bars.map((h, i) => <i key={i} style={{ height: `${h * 100}%`, opacity: i / bars.length <= at / (len || 1) ? 1 : 0.35 }} />)}
      </div>
      <span className="tc-voice-time">{dur(on || at ? at : len)}</span>
      <button type="button" className="tc-voice-rate" onClick={() => { const n = rate === 1 ? 1.5 : rate === 1.5 ? 2 : 1; setRate(n); if (a.current) a.current.playbackRate = n; }}>{rate}×</button>
      <audio ref={a} src={src} preload="metadata" onPlay={() => setOn(true)} onPause={() => setOn(false)} onEnded={() => { setOn(false); setAt(0); }} onTimeUpdate={(e) => setAt(e.target.currentTime)} onLoadedMetadata={(e) => { if (isFinite(e.target.duration)) setLen(e.target.duration); }} />
    </div>
  );
}

/** Text with links that open and @names in bold; *bold*, _italic_, ~strike~ and ```code``` like WhatsApp. */
export function Rich({ text }) {
  if (!text) return null;
  const parts = String(text).split(/(https?:\/\/[^\s]+|```[\s\S]+?```|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|@[\w.]+)/g);
  return <>{parts.map((p, i) => {
    if (/^https?:\/\//.test(p)) return <a key={i} href={p} target="_blank" rel="noopener noreferrer">{p}</a>;
    if (/^```[\s\S]+```$/.test(p)) return <code key={i} className="tc-code">{p.slice(3, -3)}</code>;
    if (/^\*[^*]+\*$/.test(p)) return <b key={i}>{p.slice(1, -1)}</b>;
    if (/^_[^_]+_$/.test(p)) return <i key={i}>{p.slice(1, -1)}</i>;
    if (/^~[^~]+~$/.test(p)) return <s key={i}>{p.slice(1, -1)}</s>;
    if (/^@[\w.]+$/.test(p)) return <b key={i} className="tc-mention">{p}</b>;
    return p;
  })}</>;
}

/** Ring tone for incoming calls, and a short "pop" for new messages. */
let ringCtx = null, ringTimer = null;
export function ring(on) {
  clearInterval(ringTimer); ringTimer = null;
  if (!on) { try { ringCtx?.close(); } catch { /* ignore */ } ringCtx = null; try { navigator.vibrate?.(0); } catch { /* ignore */ } return; }
  try {
    const A = window.AudioContext || window.webkitAudioContext; ringCtx = new A();
    const beep = () => { if (!ringCtx) return;[0, 0.25].forEach((d) => { const o = ringCtx.createOscillator(), g = ringCtx.createGain(); o.frequency.value = 520; o.connect(g); g.connect(ringCtx.destination); const t0 = ringCtx.currentTime + d; g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2); o.start(t0); o.stop(t0 + 0.22); }); try { navigator.vibrate?.([300, 200, 300]); } catch { /* ignore */ } };
    beep(); ringTimer = setInterval(beep, 2200);
  } catch { /* no sound */ }
}