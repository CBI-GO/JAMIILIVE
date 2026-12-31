/**
 * Records a call on this phone: everybody's sound in one track, and in a video call a picture of all of them side by side.
 * Nothing is sent to Jamii. The call screen starts it only after everybody agreed (see calls.ts).
 */
export const canRecord = () => 'MediaRecorder' in window && 'AudioContext' in window;
const kindOf = (list) => list.find((m) => MediaRecorder.isTypeSupported(m)) || '';
const W = 1280, H = 720;

/** people(): [{ id, name, stream, cam, quiet }] as they are now. Returns { stop() → Promise<{ blob, video, ext } | null> }. */
export function recordCall({ people, video }) {
  const ac = new AudioContext(), out = ac.createMediaStreamDestination(), ears = new Map(), eyes = new Map(), chunks = [];
  ac.resume().catch(() => { });
  const sync = () => {
    const live = new Set();
    for (const p of people()) for (const t of p.stream?.getAudioTracks() || []) {
      if (t.readyState !== 'live' || p.quiet) continue; live.add(t);
      if (!ears.has(t)) { const n = ac.createMediaStreamSource(new MediaStream([t])); n.connect(out); ears.set(t, n); }
    }
    for (const [t, n] of ears) if (!live.has(t)) { n.disconnect(); ears.delete(t); }
  };
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d'); canvas.width = W; canvas.height = H;
  const draw = () => {
    const list = people().slice(0, 16), cols = Math.ceil(Math.sqrt(list.length || 1)), rows = Math.ceil((list.length || 1) / cols), w = W / cols, h = H / rows, seen = new Set();
    g.fillStyle = '#0B0F14'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle';
    list.forEach((p, i) => {
      const x = (i % cols) * w, y = Math.floor(i / cols) * h, t = p.cam && p.stream?.getVideoTracks().find((v) => v.readyState === 'live'); let el = null;
      if (t) { seen.add(t); el = eyes.get(t); if (!el) { el = document.createElement('video'); el.muted = true; el.playsInline = true; el.srcObject = new MediaStream([t]); el.play().catch(() => { }); eyes.set(t, el); } }
      if (el?.videoWidth) { const k = Math.min((w - 8) / el.videoWidth, (h - 8) / el.videoHeight), a = el.videoWidth * k, b = el.videoHeight * k; g.drawImage(el, x + (w - a) / 2, y + (h - b) / 2, a, b); }
      else { g.fillStyle = '#1A222C'; g.fillRect(x + 4, y + 4, w - 8, h - 8); }
      g.font = '600 24px Inter, Arial, sans-serif'; g.fillStyle = '#fff'; g.shadowColor = '#000'; g.shadowBlur = 6; g.fillText(p.name, x + w / 2, el?.videoWidth ? y + h - 26 : y + h / 2, w - 20); g.shadowBlur = 0;
    });
    for (const [t, el] of eyes) if (!seen.has(t)) { el.srcObject = null; eyes.delete(t); }
  };
  sync(); if (video) draw();
  const timers = [setInterval(sync, 400), ...(video ? [setInterval(draw, 66)] : [])];
  const type = video ? kindOf(['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']) : kindOf(['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm']);
  const rec = new MediaRecorder(new MediaStream([...(video ? canvas.captureStream(15).getVideoTracks() : []), ...out.stream.getAudioTracks()]), { ...(type ? { mimeType: type } : {}), ...(video ? { videoBitsPerSecond: 1_500_000 } : {}), audioBitsPerSecond: 64_000 });
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  let done = null;
  rec.start(1000);
  return {
    stop: () => (done ??= new Promise((ok) => {
      const end = () => { timers.forEach(clearInterval); ac.close().catch(() => { }); eyes.forEach((el) => { el.srcObject = null; }); const mime = (rec.mimeType || type).split(';')[0]; ok(chunks.length ? { blob: new Blob(chunks, { type: mime }), video, ext: mime.includes('mp4') ? (video ? 'mp4' : 'm4a') : 'webm' } : null); };
      if (rec.state === 'inactive') end(); else { rec.onstop = end; rec.stop(); }
    })),
  };
}
