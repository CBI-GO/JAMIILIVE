/**
 * Ji Chat calls. Voice and video, one-to-one and groups up to 16 people (everyone connects to everyone: WebRTC mesh),
 * meetings by link, screen sharing, raise hand, mute, camera on/off, switch camera, call timer.
 * IncomingCall rings anywhere in Jamii (any of the apps) when someone calls you.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { copyText, api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { Avatar, dur, nice, ring, startPulse, usePulse } from './lib.jsx';

const sendSig = (callId, to, kind, data) => api(`/chat/calls/${callId}/signal`, { method: 'POST', body: { to, kind, data: JSON.stringify(data) } }).catch(() => { });

export default function CallScreen() {
  const { id } = useParams(), [sp] = useSearchParams(), nav = useNavigate(), { user } = useAuth(), me = user?.id;
  const [call, setCall] = useState(null), [err, setErr] = useState(''), [local, setLocal] = useState(null), [remotes, setRemotes] = useState({}), [mic, setMic] = useState(true), [cam, setCam] = useState(false), [screen, setScreen] = useState(false), [hand, setHand] = useState(false), [now, setNow] = useState(Date.now()), [facing, setFacing] = useState('user'), [ended, setEnded] = useState(false), [copied, setCopied] = useState(false);
  const peers = useRef(new Map()), ice = useRef([]), after = useRef(0), localRef = useRef(null), flags = useRef({ mic: true, cam: false, screen: false, hand: false }), screenTrack = useRef(null), done = useRef(false);
  flags.current = { mic, cam, screen, hand };
  const noAnswer = useRef(false); noAnswer.current = !!call?.chat_id && call.by?.id === me && !call.group && ['missed', 'declined'].includes(call.status);

  // ---------- one connection per other person ----------
  const peer = (other) => {
    let p = peers.current.get(other);
    if (p) return p;
    const pc = new RTCPeerConnection({ iceServers: ice.current });
    p = { pc, queue: [], polite: me > other };
    localRef.current?.getTracks().forEach((t) => pc.addTrack(t, localRef.current));
    pc.ontrack = (e) => { const s = e.streams[0] || new MediaStream([e.track]); setRemotes((r) => ({ ...r, [other]: s })); };
    pc.onicecandidate = (e) => { if (e.candidate) sendSig(id, other, 'ice', e.candidate.toJSON()); };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && !p.polite) pc.createOffer({ iceRestart: true }).then((o) => pc.setLocalDescription(o)).then(() => sendSig(id, other, 'offer', pc.localDescription)).catch(() => { });
    };
    peers.current.set(other, p);
    return p;
  };
  const drop = (other) => { const p = peers.current.get(other); if (p) { try { p.pc.close(); } catch { /* ignore */ } peers.current.delete(other); } setRemotes((r) => { const n = { ...r }; delete n[other]; return n; }); };
  const offerTo = async (other) => { const p = peer(other), o = await p.pc.createOffer(); await p.pc.setLocalDescription(o); sendSig(id, other, 'offer', p.pc.localDescription); };
  const onSignal = async (s) => {
    const data = JSON.parse(s.data);
    try {
      if (s.kind === 'offer') {
        const p = peer(s.from);
        if (p.pc.signalingState !== 'stable') { if (!p.polite) return; await p.pc.setLocalDescription({ type: 'rollback' }).catch(() => { }); }
        await p.pc.setRemoteDescription(data);
        const a = await p.pc.createAnswer(); await p.pc.setLocalDescription(a); sendSig(id, s.from, 'answer', p.pc.localDescription);
        for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c).catch(() => { });
      } else if (s.kind === 'answer') {
        const p = peers.current.get(s.from); if (p && p.pc.signalingState === 'have-local-offer') { await p.pc.setRemoteDescription(data); for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c).catch(() => { }); }
      } else if (s.kind === 'ice') {
        const p = peer(s.from); if (p.pc.remoteDescription) await p.pc.addIceCandidate(data).catch(() => { }); else p.queue.push(data);
      } else if (s.kind === 'renegotiate') { if (me < s.from) await offerTo(s.from); }
      else if (s.kind === 'bye') drop(s.from);
    } catch { /* the next offer fixes it */ }
  };

  // ---------- start ----------
  useEffect(() => {
    let stop = false, timer = null;
    (async () => {
      try {
        const info = await api(`/chat/calls/${id}`);
        if (!['ringing', 'live'].includes(info.status)) { setCall(info); setEnded(true); return; }
        ice.current = (await api('/chat/ice')).iceServers;
        const answer = sp.get('answer'), video = (answer || info.kind) === 'video';
        let stream = null;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: video ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } : false }); }
        catch { try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { setErr('Allow the microphone (and camera) to join the call'); } }
        if (stop) { stream?.getTracks().forEach((t) => t.stop()); return; }
        localRef.current = stream || new MediaStream(); setLocal(localRef.current); setCam(!!stream?.getVideoTracks().length); setMic(!!stream?.getAudioTracks().length);
        const joined = await api(`/chat/calls/${id}/join`, { method: 'POST', body: { cam: !!stream?.getVideoTracks().length, mic: !!stream } });
        setCall(joined);
        const beat = async () => {
          if (stop) return;
          try {
            const r = await api(`/chat/calls/${id}/beat`, { method: 'POST', body: { after: after.current, ...flags.current } });
            if (stop) return;
            for (const s of r.signals) { after.current = Math.max(after.current, s.at); await onSignal(s); }
            setCall(r);
            if (r.out || ['ended', 'missed', 'declined'].includes(r.status)) { setEnded(true); return; }
            const others = r.people.filter((p) => !p.me).map((p) => p.id);
            for (const o of others) if (!peers.current.has(o) && me < o) await offerTo(o); // the smaller id starts, so two offers never cross
            for (const o of [...peers.current.keys()]) if (!others.includes(o)) drop(o);
          } catch { /* keep trying */ }
          timer = setTimeout(beat, peers.current.size && [...peers.current.values()].every((p) => p.pc.connectionState === 'connected') ? 1500 : 700);
        };
        beat();
      } catch (e) { setErr(e.message); }
    })();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { stop = true; clearTimeout(timer); clearInterval(tick); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const hangUp = async (go = true) => {
    if (done.current) return; done.current = true;
    for (const o of peers.current.keys()) sendSig(id, o, 'bye', {});
    peers.current.forEach((p) => { try { p.pc.close(); } catch { /* ignore */ } }); peers.current.clear();
    localRef.current?.getTracks().forEach((t) => t.stop()); screenTrack.current?.stop();
    await api(`/chat/calls/${id}/leave`, { method: 'POST' }).catch(() => { });
    if (go) nav(noAnswer.current ? `/chat/leave/${call.chat_id}` : call?.chat_id ? `/chat/${call.chat_id}` : '/chat/calls', { replace: true });
  };
  useEffect(() => () => { hangUp(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ended) { localRef.current?.getTracks().forEach((t) => t.stop()); const t = setTimeout(() => hangUp(true), 1800); return () => clearTimeout(t); } return undefined; }, [ended]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- buttons ----------
  const toggleMic = () => { const on = !mic; localRef.current?.getAudioTracks().forEach((t) => { t.enabled = on; }); setMic(on); };
  const toggleCam = async () => {
    const v = localRef.current?.getVideoTracks()[0];
    if (v) { v.enabled = !cam; setCam(!cam); return; }
    try { // a voice call becomes a video call
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing } }), t = s.getVideoTracks()[0];
      localRef.current.addTrack(t); setLocal(new MediaStream(localRef.current.getTracks()));
      for (const [o, p] of peers.current) { p.pc.addTrack(t, localRef.current); if (me < o) await offerTo(o); else sendSig(id, o, 'renegotiate', {}); }
      setCam(true);
    } catch { alert('Allow the camera'); }
  };
  const flip = async () => {
    const next = facing === 'user' ? 'environment' : 'user';
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } }), t = s.getVideoTracks()[0], old = localRef.current.getVideoTracks()[0];
      for (const p of peers.current.values()) { const snd = p.pc.getSenders().find((x) => x.track?.kind === 'video'); await snd?.replaceTrack(t); }
      if (old) { localRef.current.removeTrack(old); old.stop(); } localRef.current.addTrack(t); setLocal(new MediaStream(localRef.current.getTracks())); setFacing(next);
    } catch { /* one camera only */ }
  };
  const share = async () => {
    if (screen) { screenTrack.current?.stop(); return; }
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }), t = s.getVideoTracks()[0]; screenTrack.current = t;
      const cam0 = localRef.current.getVideoTracks()[0];
      for (const p of peers.current.values()) { const snd = p.pc.getSenders().find((x) => x.track?.kind === 'video'); if (snd) await snd.replaceTrack(t); else p.pc.addTrack(t, localRef.current); }
      setScreen(true);
      t.onended = async () => { for (const p of peers.current.values()) { const snd = p.pc.getSenders().find((x) => x.track === t); await snd?.replaceTrack(cam0 || null); } setScreen(false); screenTrack.current = null; };
    } catch { /* cancelled */ }
  };
  const invite = () => { if (!call?.link_code) return; const url = `${location.origin}/chat/meet/${call.link_code}`; if (navigator.share) navigator.share({ url, text: `Join my Ji Chat call` }).catch(() => { }); else { copyText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } };

  if (err) return <div className="tc-call"><div className="tc-call-msg"><Icon name="alert" size={36} /><b>{err}</b><Link to="/chat" className="btn btn-primary">Back to Ji Chat</Link></div></div>;
  const others = (call?.people || []).filter((p) => !p.me), alone = !others.length, n = others.length + 1;
  const status = ended ? (call?.status === 'declined' ? 'Declined' : call?.status === 'missed' ? 'No answer' : 'Call ended') : !call ? 'Connecting…' : alone ? (call.ringing?.length ? 'Ringing…' : call.group ? 'Waiting for others…' : 'Calling…') : call.answered_at ? dur((now - call.answered_at) / 1000) : 'Connecting…';
  const video = cam || screen || others.some((p) => p.cam || p.screen);
  return (
    <div className={`tc-call ${video ? 'video' : 'voice'} n${Math.min(n, 9)}`}>
      <header className="tc-call-top"><button type="button" className="tc-icon light" onClick={() => nav(-1)} aria-label="Minimise"><Icon name="back" /></button><span className="grow"><b>{nice(call?.name || 'Call')}</b><small>{call?.kind === 'video' ? 'Ji Chat video call' : 'Ji Chat voice call'} · {status}</small></span>{call?.link_code && <button type="button" className="tc-icon light" onClick={invite} aria-label="Invite people"><Icon name={copied ? 'check' : 'plus'} /></button>}</header>
      {(alone || !video) && <div className="tc-call-face">
        {alone ? <><Avatar p={{ name: call?.name, id: call?.chat_id }} size={120} ring /><b>{nice(call?.name || '')}</b><span>{status}</span>{call?.ringing?.length > 1 && <small>{call.ringing.map((x) => nice(x.name).split(' ')[0]).join(', ')}</small>}</>
          : <div className="tc-call-faces">{others.map((p) => <div key={p.id}><Avatar p={p} size={n > 4 ? 72 : 100} ring={p.mic} /><b>{nice(p.name).split(' ')[0]}</b>{!p.mic && <Icon name="micOff" size={16} />}{p.hand && <span>✋</span>}</div>)}<small>{status}</small></div>}
      </div>}
      {video && !alone && <div className="tc-grid">{others.map((p) => <Tile key={p.id} p={p} stream={remotes[p.id]} />)}</div>}
      {!video && others.map((p) => <AudioOut key={p.id} stream={remotes[p.id]} />)}
      {local && (cam || screen) && <video className={`tc-self ${facing === 'user' && !screen ? 'mirror' : ''}`} autoPlay playsInline muted ref={(v) => { if (v && v.srcObject !== local) v.srcObject = local; }} />}
      {hand && <div className="tc-hand">✋ Your hand is up</div>}
      <footer className="tc-call-bar">
        <button type="button" className={mic ? '' : 'off'} onClick={toggleMic} aria-label={mic ? 'Mute' : 'Unmute'}><Icon name={mic ? 'mic' : 'micOff'} /></button>
        <button type="button" className={cam ? '' : 'off'} onClick={toggleCam} aria-label={cam ? 'Camera off' : 'Camera on'}><Icon name={cam ? 'video' : 'videoOff'} /></button>
        {cam && <button type="button" onClick={flip} aria-label="Switch camera"><Icon name="flip" /></button>}
        {navigator.mediaDevices?.getDisplayMedia && !/android|iphone|ipad/i.test(navigator.userAgent) && <button type="button" className={screen ? 'on' : ''} onClick={share} aria-label="Share screen"><Icon name="screen" /></button>}
        {call?.group && <button type="button" className={hand ? 'on' : ''} onClick={() => setHand(!hand)} aria-label="Raise hand"><Icon name="hand" /></button>}
        <button type="button" className="end" onClick={() => hangUp(true)} aria-label="End call"><Icon name="phoneOff" /></button>
      </footer>
    </div>
  );
}

function Tile({ p, stream }) {
  return <div className={`tc-tile ${p.cam || p.screen ? '' : 'nocam'}`}>
    {stream && <video autoPlay playsInline ref={(v) => { if (v && v.srcObject !== stream) v.srcObject = stream; }} />}
    {!(p.cam || p.screen) && <Avatar p={p} size={84} ring={p.mic} />}
    <span className="tc-tile-name">{!p.mic && <Icon name="micOff" size={13} />}{p.hand && '✋ '}{nice(p.name).split(' ')[0]}{p.screen && ' · sharing screen'}</span>
  </div>;
}
function AudioOut({ stream }) { return <audio autoPlay ref={(a) => { if (a && stream && a.srcObject !== stream) a.srcObject = stream; }} />; }

/** Rings in every Jamii app when someone calls; also keeps the Ji Chat pulse going. */
export function IncomingCall() {
  const { user } = useAuth(), pulse = usePulse(), nav = useNavigate(), { pathname } = useLocation(), [gone, setGone] = useState([]);
  useEffect(() => { if (user) startPulse(); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = user && !pathname.startsWith('/chat/call/') ? pulse.calls.find((x) => !gone.includes(x.id)) : null;
  useEffect(() => { ring(!!c); return () => ring(false); }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (c && 'Notification' in window && Notification.permission === 'granted' && document.hidden) { try { new Notification(`Incoming ${c.kind} call`, { body: nice(c.by?.name), tag: `call:${c.id}`, icon: '/pwa/img/chat/icon-192.png' }); } catch { /* ignore */ } } }, [c?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return null;
  const answer = (kind) => { setGone([...gone, c.id]); ring(false); nav(`/chat/call/${c.id}?answer=${kind}`); };
  const decline = () => { setGone([...gone, c.id]); ring(false); api(`/chat/calls/${c.id}/decline`, { method: 'POST' }).catch(() => { }); };
  return createPortal(
    <div className="tc-ringing" role="alertdialog" aria-label={`Incoming ${c.kind} call from ${c.by?.name}`}>
      <Avatar p={c.group ? { name: c.chat, photo: c.photo } : c.by} size={56} ring />
      <span className="grow"><b>{nice(c.group ? c.chat : c.by?.name)}</b><small>{c.group ? `${nice(c.by?.name).split(' ')[0]} · ` : ''}Ji Chat {c.kind} call{c.to_line ? ` · to ${c.to_line}` : ''}…</small></span>
      <button type="button" className="tc-ring-btn no" onClick={decline} aria-label="Decline"><Icon name="phoneOff" /></button>
      {c.kind === 'video' && <button type="button" className="tc-ring-btn yes" onClick={() => answer('video')} aria-label="Answer with video"><Icon name="video" /></button>}
      <button type="button" className="tc-ring-btn yes" onClick={() => answer('voice')} aria-label="Answer"><Icon name="call" /></button>
    </div>, document.body);
}

/** /chat/meet/:code — a meeting link. */
export function MeetLink() {
  const { code } = useParams(), nav = useNavigate(), [d, setD] = useState(null), [err, setErr] = useState('');
  useEffect(() => { api(`/chat/meet/${code}`).then(setD).catch((e) => setErr(e.message)); }, [code]);
  return <div className="tc-call voice"><div className="tc-call-msg">
    <Icon name="video" size={44} />
    {err ? <b>{err}</b> : !d ? <span>Opening…</span> : <><b>{d.title}</b><span>{d.live ? `${d.people} in the call · started by ${nice(d.by)}` : 'This meeting has ended'}</span>
      {d.live && <button type="button" className="btn btn-primary btn-lg" onClick={async () => { try { const r = await api(`/chat/meet/${code}/join`, { method: 'POST' }); nav(`/chat/call/${r.id}?answer=${d.kind}`, { replace: true }); } catch (e) { setErr(e.message); } }}>Join {d.kind === 'video' ? 'video' : 'voice'} call</button>}</>}
    <Link to="/chat" className="link">Ji Chat</Link>
  </div></div>;
}