/**
 * Ji Chat calls. Voice and video, one-to-one and groups up to 16 people (everyone connects to everyone: WebRTC mesh),
 * meetings by link, screen sharing, raise hand, mute, camera on/off, switch camera, call timer.
 * Hosts (the person who started it, group admins): mute, remove, waiting room, lock, end for all. Recording needs a yes from everybody.
 * IncomingCall rings anywhere in Jamii (any of the apps) when someone calls you.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { copyText, api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Sheet } from '../../components/Engage.jsx';
import Icon from '../../components/Icon.jsx';
import { Avatar, dur, nice, ring, startPulse, usePulse } from './lib.jsx';
import { canRecord, recordCall } from './record.js';
import { soundChoices } from './sound.js';

const sendSig = (callId, to, kind, data) => api(`/chat/calls/${callId}/signal`, { method: 'POST', body: { to, kind, data: JSON.stringify(data) } }).catch(() => { });

export default function CallScreen() {
  const { id } = useParams(), [sp] = useSearchParams(), nav = useNavigate(), { user } = useAuth(), me = user?.id;
  const [call, setCall] = useState(null), [err, setErr] = useState(''), [local, setLocal] = useState(null), [remotes, setRemotes] = useState({}), [mic, setMic] = useState(true), [cam, setCam] = useState(false), [screen, setScreen] = useState(false), [hand, setHand] = useState(false), [now, setNow] = useState(Date.now()), [facing, setFacing] = useState('user'), [ended, setEnded] = useState(false), [copied, setCopied] = useState(false);
  const peers = useRef(new Map()), ice = useRef([]), after = useRef(0), localRef = useRef(null), flags = useRef({ mic: true, cam: false, screen: false, hand: false }), screenTrack = useRef(null), done = useRef(false);
  const [gate, setGate] = useState(null), [more, setMore] = useState(false), [leaving, setLeaving] = useState(false), [note, setNote] = useState(''), [outs, setOuts] = useState([]), [outId, setOutId] = useState(null), [pickOut, setPickOut] = useState(false);
  const muteSeen = useRef(0), agree = useRef(false), wake = useRef(null), rec = useRef(null), seen = useRef({}), out = outs.find((o) => o.id === outId);
  flags.current = { mic, cam, screen, hand, muteSeen: muteSeen.current };
  seen.current = { call, remotes, cam: cam || screen };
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
        soundChoices().then((x) => { if (!stop) setOuts(x); });
        let joined;
        for (; ;) { // the door: a waiting room, or a call that is being recorded
          joined = await api(`/chat/calls/${id}/join`, { method: 'POST', body: { cam: !!stream?.getVideoTracks().length, mic: !!stream, agree: agree.current } });
          if (stop) return; if (!joined.wait && !joined.rec_ask) break;
          setCall(joined); setGate(joined.wait ? 'wait' : 'rec');
          await new Promise((ok) => { if (joined.wait) setTimeout(ok, 2500); else wake.current = ok; }); if (stop) return;
        }
        setGate(null);
        setCall(joined);
        const beat = async () => {
          if (stop) return;
          try {
            const r = await api(`/chat/calls/${id}/beat`, { method: 'POST', body: { after: after.current, ...flags.current } });
            if (stop) return;
            for (const s of r.signals) { after.current = Math.max(after.current, s.at); await onSignal(s); }
            if (r.my_mute_at > muteSeen.current) { muteSeen.current = r.my_mute_at; localRef.current?.getAudioTracks().forEach((t) => { t.enabled = false; }); setMic(false); setNote('The host muted you. You can switch your microphone on when you want to speak.'); }
            if (r.share_hosts && !r.host && screenTrack.current) stopShare();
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
    const plug = () => soundChoices().then(setOuts); navigator.mediaDevices?.addEventListener?.('devicechange', plug);
    return () => { stop = true; wake.current?.(); clearTimeout(timer); clearInterval(tick); navigator.mediaDevices?.removeEventListener?.('devicechange', plug); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const hangUp = async (go = true) => {
    if (done.current) return; done.current = true; endRecording();
    for (const o of peers.current.keys()) sendSig(id, o, 'bye', {});
    peers.current.forEach((p) => { try { p.pc.close(); } catch { /* ignore */ } }); peers.current.clear();
    localRef.current?.getTracks().forEach((t) => t.stop()); screenTrack.current?.stop();
    await api(`/chat/calls/${id}/leave`, { method: 'POST' }).catch(() => { });
    if (go) nav(noAnswer.current ? `/chat/leave/${call.chat_id}` : call?.chat_id ? `/chat/${call.chat_id}` : '/chat/calls', { replace: true });
  };
  useEffect(() => () => { hangUp(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ended) { localRef.current?.getTracks().forEach((t) => t.stop()); const t = setTimeout(() => hangUp(true), 1800); return () => clearTimeout(t); } return undefined; }, [ended]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- recording: starts by itself on the phone of the person who asked, when the last one said yes ----------
  function endRecording() { const r = rec.current; rec.current = null; r?.stop().then((file) => { if (file) dispatchEvent(new CustomEvent('jamii:recording', { detail: { ...file, name: nice(seen.current.call?.name || 'Call') } })); }); }
  const recOn = !!(call?.rec?.on && call.rec.mine) && !ended;
  useEffect(() => {
    if (!recOn) { endRecording(); return; }
    const all = () => { const x = seen.current, by = Object.fromEntries((x.call?.people || []).map((p) => [p.id, p])); return [{ id: me, name: nice(user?.name || 'Me'), stream: screenTrack.current ? new MediaStream([screenTrack.current, ...localRef.current.getAudioTracks()]) : localRef.current, cam: x.cam, quiet: by[me]?.quiet }, ...Object.values(by).filter((p) => !p.me).map((p) => ({ id: p.id, name: nice(p.name), stream: x.remotes[p.id], cam: p.cam || p.screen, quiet: p.quiet }))]; };
    try { rec.current = recordCall({ people: all, video: all().some((p) => p.cam) }); } catch { setNote('This phone cannot record.'); record('stop'); }
  }, [recOn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(''), 6000); return () => clearTimeout(t); }, [note]);

  // ---------- video for many people: each phone sends less when there are more of them ----------
  const count = call?.people?.length || 1;
  useEffect(() => {
    const [bits, small] = count <= 2 ? [1_500_000, 1] : count <= 4 ? [600_000, 1.5] : count <= 8 ? [250_000, 2.5] : [120_000, 4];
    for (const p of peers.current.values()) for (const s of p.pc.getSenders()) if (s.track?.kind === 'video' && s.track !== screenTrack.current) { const x = s.getParameters(); if (x.encodings?.length) { x.encodings[0].maxBitrate = bits; x.encodings[0].scaleResolutionDownBy = small; s.setParameters(x).catch(() => { }); } }
  }, [count, cam, remotes]);

  // ---------- buttons ----------
  const say = async (path, body) => { try { const r = await api(`/chat/calls/${id}/${path}`, { method: 'POST', body }); if (r.people) setCall(r); return true; } catch (e) { setNote(e.message); return false; } };
  const host = (act, who) => say('host', { act, who }), setRule = (o) => say('host', { act: 'set', ...o }), record = (act) => say('record', { act });
  function stopShare() { const t = screenTrack.current; if (!t) return; t.stop(); t.onended?.(); }
  const chooseOut = async (o) => {
    setPickOut(false);
    if (o.by === 'mic') { // Android: the microphone we take decides where the sound goes
      const old = localRef.current.getAudioTracks()[0]; old?.stop();
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: { exact: o.id }, echoCancellation: true, noiseSuppression: true, autoGainControl: true } }), t = s.getAudioTracks()[0]; t.enabled = flags.current.mic;
        for (const p of peers.current.values()) await p.pc.getSenders().find((x) => x.track?.kind === 'audio' || x.track === old)?.replaceTrack(t);
        if (old) localRef.current.removeTrack(old); localRef.current.addTrack(t);
      } catch { setNote('This phone did not let us change it.'); return; }
    }
    setOutId(o.id);
  };
  const sound = () => { if (outs.length === 2) chooseOut(outs.find((o) => o.id !== (outId ?? outs.find((y) => y.loud)?.id)) || outs[0]); else setPickOut(true); };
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
    if (screen) { stopShare(); return; }
    if (call?.share_hosts && !call.host) { setNote('Only a host can share the screen.'); return; }
    try {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }), t = s.getVideoTracks()[0]; screenTrack.current = t;
      const cam0 = localRef.current.getVideoTracks()[0];
      for (const p of peers.current.values()) { const snd = p.pc.getSenders().find((x) => x.track?.kind === 'video'); if (snd) await snd.replaceTrack(t); else p.pc.addTrack(t, localRef.current); }
      setScreen(true);
      t.onended = async () => { t.onended = null; for (const p of peers.current.values()) { const snd = p.pc.getSenders().find((x) => x.track === t); await snd?.replaceTrack(cam0 || null); } setScreen(false); screenTrack.current = null; };
    } catch { /* cancelled */ }
  };
  const invite = () => { if (!call?.link_code) return; const url = `${location.origin}/chat/meet/${call.link_code}`; if (navigator.share) navigator.share({ url, text: `Join my Ji Chat call` }).catch(() => { }); else { copyText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } };

  const bye = () => (call?.host && (call.people?.length || 0) > 2 ? setLeaving(true) : hangUp(true));
  if (gate) return <div className="tc-call voice"><div className="tc-call-msg">{gate === 'wait' ? <><span className="spinner" /><b>Waiting for the host</b><span>They let you in to {nice(call?.name || 'the call')}.</span></> : <><i className="tc-dot" /><b>This call is being recorded</b><span>{nice(call?.rec?.by || 'The host')} keeps the recording on their phone. Join only if you agree.</span><button type="button" className="btn btn-primary btn-lg" onClick={() => { agree.current = true; wake.current?.(); }}>I agree, join</button></>}<button type="button" className="link" onClick={() => hangUp(true)}>Leave</button></div></div>;
  if (err) return <div className="tc-call"><div className="tc-call-msg"><Icon name="alert" size={36} /><b>{err}</b><Link to="/chat" className="btn btn-primary">Back to Ji Chat</Link></div></div>;
  const others = (call?.people || []).filter((p) => !p.me), alone = !others.length, n = others.length + 1;
  const status = ended ? (call?.status === 'declined' ? 'Declined' : call?.status === 'missed' ? 'No answer' : 'Call ended') : !call ? 'Connecting…' : alone ? (call.status === 'ringing' && call.ringing?.length ? 'Ringing…' : call.group ? 'Waiting for others…' : 'Calling…') : call.answered_at ? dur((now - call.answered_at) / 1000) : 'Connecting…';
  const video = cam || screen || others.some((p) => p.cam || p.screen);
  return (
    <div className={`tc-call ${video ? 'video' : 'voice'} n${Math.min(n, 9)}`}>
      <header className="tc-call-top"><button type="button" className="tc-icon light" onClick={() => nav(-1)} aria-label="Minimise"><Icon name="back" /></button><span className="grow"><b>{nice(call?.name || 'Call')}</b><small>{call?.kind === 'video' ? 'Ji Chat video call' : 'Ji Chat voice call'} · {status}</small></span>{call?.rec?.on && <span className="tc-recpill"><i className="tc-dot" />Recording</span>}{call?.locked && <Icon name="lock" size={18} />}{call?.link_code && <button type="button" className="tc-icon light" onClick={invite} aria-label="Invite people"><Icon name={copied ? 'check' : 'plus'} /></button>}</header>
      {(alone || !video) && <div className="tc-call-face">
        {alone ? <><Avatar p={{ name: call?.name, id: call?.chat_id }} size={120} ring /><b>{nice(call?.name || '')}</b><span>{status}</span>{call?.ringing?.length > 1 && <small>{call.ringing.map((x) => nice(x.name).split(' ')[0]).join(', ')}</small>}</>
          : <div className="tc-call-faces">{others.map((p) => <div key={p.id}><Avatar p={p} size={n > 4 ? 72 : 100} ring={p.mic} /><b>{nice(p.name).split(' ')[0]}</b>{!p.mic && <Icon name="micOff" size={16} />}{p.hand && <span>✋</span>}</div>)}<small>{status}</small></div>}
      </div>}
      {video && !alone && <div className="tc-grid">{others.map((p) => <Tile key={p.id} p={p} stream={remotes[p.id]} sink={out?.by === 'sink' ? out.id : ''} />)}</div>}
      {!video && others.map((p) => <AudioOut key={p.id} stream={remotes[p.id]} quiet={p.quiet} sink={out?.by === 'sink' ? out.id : ''} />)}
      {local && (cam || screen) && <video className={`tc-self ${facing === 'user' && !screen ? 'mirror' : ''}`} autoPlay playsInline muted ref={(v) => { if (v && v.srcObject !== local) v.srcObject = local; }} />}
      <div className="tc-notes" aria-live="polite">
        {note && <button type="button" className="tc-note" onClick={() => setNote('')}>{note}</button>}
        {hand && <button type="button" className="tc-note" onClick={() => setHand(false)}>✋ Your hand is up. Tap to put it down</button>}
        {call?.waiting?.map((p) => <div key={p.id} className="tc-note row"><span className="grow"><b>{nice(p.name)}</b> wants to come in</span><button type="button" onClick={() => host('refuse', p.id)}>No</button><button type="button" className="yes" onClick={() => host('admit', p.id)}>Let in</button></div>)}
        {call?.rec && !call.rec.on && (call.rec.mine ? <div className="tc-note row"><span className="grow">Asking everybody. {call.rec.left} {call.rec.left === 1 ? 'person has' : 'people have'} not answered</span><button type="button" onClick={() => record('stop')}>Cancel</button></div>
          : !call.rec.agreed && <div className="tc-note ask" role="alertdialog" aria-label="Recording"><b>{nice(call.rec.by)} wants to record this call</b><span>The recording stays on their phone. It starts only if everybody agrees.</span><span className="row gap"><button type="button" onClick={() => record('no')}>No</button><button type="button" className="yes" onClick={() => record('yes')}>I agree</button></span></div>)}
      </div>
      <footer className="tc-call-bar">
        <button type="button" className={mic ? '' : 'off'} onClick={toggleMic} aria-label={mic ? 'Mute' : 'Unmute'}><Icon name={mic ? 'mic' : 'micOff'} /></button>
        <button type="button" className={cam ? '' : 'off'} onClick={toggleCam} aria-label={cam ? 'Camera off' : 'Camera on'}><Icon name={cam ? 'video' : 'videoOff'} /></button>
        {cam && <button type="button" onClick={flip} aria-label="Switch camera"><Icon name="flip" /></button>}
        {navigator.mediaDevices?.getDisplayMedia && !/android|iphone|ipad/i.test(navigator.userAgent) && <button type="button" className={screen ? 'on' : ''} onClick={share} aria-label="Share screen"><Icon name="screen" /></button>}
        {outs.length > 1 && <button type="button" className={(outId ? out?.loud : outs[0]?.by === 'mic') ? 'on' : ''} onClick={sound} aria-label="Loudspeaker"><Icon name="volume" /></button>}
        <button type="button" className={call?.waiting?.length ? 'on' : ''} onClick={() => setMore(true)} aria-label="People and more"><Icon name="dots" /></button>
        <button type="button" className="end" onClick={bye} aria-label="End call"><Icon name="phoneOff" /></button>
      </footer>
      {pickOut && <Sheet title="Where does the sound go?" onClose={() => setPickOut(false)}><div className="cx-more">{outs.map((o) => <button key={o.id} type="button" className="cx-line" onClick={() => chooseOut(o)}><Icon name={o.loud ? 'volume' : 'headphones'} size={22} /><span className="grow">{o.name}</span>{o.id === outId && <Icon name="check" size={20} />}</button>)}</div></Sheet>}
      {leaving && <Sheet title="Leave the call?" onClose={() => setLeaving(false)}><div className="stack"><button type="button" className="btn btn-primary btn-lg" onClick={() => hangUp(true)}>Leave, they go on</button><button type="button" className="btn btn-danger btn-lg" onClick={async () => { await host('end'); hangUp(true); }}>End it for everybody</button></div></Sheet>}
      {more && call && <More c={call} me={me} hand={hand} setHand={setHand} host={host} setRule={setRule} record={record} onClose={() => setMore(false)} />}
    </div>
  );
}

/** People in the call, my own extras, and for a host the rules of the call. */
function More({ c, me, hand, setHand, host, setRule, record, onClose }) {
  const [who, setWho] = useState(null), many = c.group || c.people.length > 2, rule = (k, name, title, sub) => <label className="cx-line"><span className="grow">{title}<small>{sub}</small></span><input type="checkbox" role="switch" checked={!!c[k]} onChange={(e) => setRule({ [name]: e.target.checked })} /></label>;
  return <Sheet title={`In this call (${c.people.length})`} onClose={onClose}><div className="cx-more">
    <div className="cx-tools">{c.group && <button type="button" aria-pressed={hand} onClick={() => { setHand(!hand); onClose(); }}><Icon name="hand" size={24} />{hand ? 'Hand down' : 'Raise hand'}</button>}
      {canRecord() && (c.rec ? <button type="button" className="red" onClick={() => { record(c.rec.mine ? 'stop' : 'no'); onClose(); }}><i className="tc-dot" />Stop recording</button> : c.can_record && <button type="button" disabled={c.people.length < 2} onClick={() => { record('ask'); onClose(); }}><i className="tc-dot" />Record</button>)}
      {c.host && many && <button type="button" onClick={() => host('mute_all')}><Icon name="micOff" size={24} />Mute everybody</button>}</div>
    {c.people.map((p) => <div key={p.id}><div className="cx-line"><Avatar p={p} size={40} /><span className="grow">{nice(p.name)}{p.id === me && ' (me)'}{p.host && many && <small>Host</small>}</span>{p.hand && '✋'}<Icon name={p.mic ? 'mic' : 'micOff'} size={20} />{c.host && p.id !== me && <button type="button" className="cx-pick" aria-label={`Options for ${nice(p.name)}`} aria-expanded={who === p.id} onClick={() => setWho(who === p.id ? null : p.id)}><Icon name="dots" size={20} /></button>}</div>
      {who === p.id && <div className="cx-acts"><button type="button" disabled={!p.mic} onClick={() => host('mute', p.id)}>Mute</button>{!p.host && many && <button type="button" onClick={() => host('host', p.id)}>Make host</button>}<button type="button" className="red" onClick={() => { if (window.confirm(`Remove ${nice(p.name)}? They cannot come back to this call.`)) host('remove', p.id); }}>Remove</button></div>}</div>)}
    {c.host && <>{rule('lobby', 'lobby', 'Waiting room', 'You let each person in')}{rule('locked', 'locked', 'Lock the call', 'Nobody new can come in')}{many && rule('hush', 'hush', 'Only hosts speak', 'Everybody else is muted')}{many && rule('share_hosts', 'shareHosts', 'Only hosts share the screen', '')}</>}
  </div></Sheet>;
}
/** One voice: plays where the person chose; silent while a host has muted it. */
function usePlay(stream, sink, quiet) {
  const el = useRef(null);
  useEffect(() => { const v = el.current; if (!v) return; if (stream && v.srcObject !== stream) v.srcObject = stream; v.muted = !!quiet; v.setSinkId?.(sink || '').catch(() => { }); });
  return el;
}

function Tile({ p, stream, sink }) {
  const el = usePlay(stream, sink, p.quiet);
  return <div className={`tc-tile ${p.cam || p.screen ? '' : 'nocam'}`}>
    {stream && <video autoPlay playsInline ref={el} />}
    {!(p.cam || p.screen) && <Avatar p={p} size={84} ring={p.mic} />}
    <span className="tc-tile-name">{!p.mic && <Icon name="micOff" size={13} />}{p.hand && '✋ '}{nice(p.name).split(' ')[0]}{p.screen && ' · sharing screen'}</span>
  </div>;
}
function AudioOut({ stream, sink, quiet }) { return <audio autoPlay ref={usePlay(stream, sink, quiet)} />; }

/** After the call: the recording is only in this page's memory, so the person saves it now. */
export function SaveRecording() {
  const [f, setF] = useState(null);
  useEffect(() => { const h = (e) => setF({ ...e.detail, url: URL.createObjectURL(e.detail.blob) }); addEventListener('jamii:recording', h); return () => removeEventListener('jamii:recording', h); }, []);
  useEffect(() => { if (!f) return undefined; const h = (e) => { e.preventDefault(); }; addEventListener('beforeunload', h); return () => { removeEventListener('beforeunload', h); URL.revokeObjectURL(f.url); }; }, [f]);
  if (!f) return null;
  const name = `Ji Chat ${f.name.replace(/[^\p{L}\p{N} ]/gu, '')} ${new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')}.${f.ext}`, file = new File([f.blob], name, { type: f.blob.type }), drop = () => { if (window.confirm('Delete this recording? It is not saved anywhere else.')) setF(null); };
  return <Sheet title="Your recording" onClose={drop}><div className="stack">{f.video ? <video src={f.url} controls playsInline className="tc-rec" /> : <audio src={f.url} controls className="tc-rec" />}<small className="muted">{(f.blob.size / 1e6).toFixed(1)} MB. Jamii has no copy.</small>
    <a className="btn btn-primary btn-lg" href={f.url} download={name} onClick={() => setTimeout(() => { if (window.confirm('Is it in your downloads? Then we close this.')) setF(null); }, 1500)}>Save to this phone</a>{navigator.canShare?.({ files: [file] }) && <button type="button" className="btn btn-ghost" onClick={() => navigator.share({ files: [file] }).catch(() => { })}>Send or save elsewhere</button>}<button type="button" className="link" onClick={drop}>Delete</button></div></Sheet>;
}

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