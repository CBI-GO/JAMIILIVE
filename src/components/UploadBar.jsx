/** A slim bar at the top of the screen while a big file (a video) uploads, on any page: "Uploading video… 42%". */
import { useEffect, useState } from 'react';

export default function UploadBar() {
  const [u, setU] = useState(null);
  useEffect(() => {
    let t = 0;
    const f = (e) => { clearTimeout(t); const d = e.detail || {}; if (d.done) { setU((x) => x && { ...x, pct: 1 }); t = setTimeout(() => setU(null), 900); } else setU({ name: d.name, pct: d.pct || 0 }); };
    addEventListener('tt:upload', f);
    return () => { removeEventListener('tt:upload', f); clearTimeout(t); };
  }, []);
  if (!u) return null;
  return (
    <div className="up-bar" role="status" aria-live="polite">
      <span className="up-bar-t">{u.pct >= 1 ? 'Uploaded' : `Uploading ${/\.(mp4|mov|webm|3gp|mkv|m4v)$/i.test(u.name) ? 'video' : 'file'}… ${Math.round(u.pct * 100)}%`}</span>
      <span className="up-bar-track"><i style={{ width: `${Math.round(u.pct * 100)}%` }} /></span>
    </div>
  );
}