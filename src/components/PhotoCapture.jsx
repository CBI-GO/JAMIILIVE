import { useRef, useState } from 'react';

/** Shrink a photo to max 320px JPEG (~20-40 KB) before upload. */
function shrink(file, max = 320) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}

/**
 * OPTIONAL face photo. Opens the front camera on phones.
 * value: data URL or '' ; onChange(dataUrl | '')
 */
export default function PhotoCapture({ value, onChange, label = 'Take photo' }) {
  const input = useRef(null);
  const [err, setErr] = useState('');
  const pick = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try { setErr(''); onChange(await shrink(f)); } catch (x) { setErr(x.message); }
  };
  return (
    <div className="photo-cap">
      {value ? <img src={value} alt="Customer" className="face" /> : <div className="face face-empty">No photo</div>}
      <div className="stack" style={{ gap: 6 }}>
        <button type="button" className="btn btn-ghost" onClick={() => input.current?.click()}>{value ? 'Retake' : label}</button>
        {value && <button type="button" className="link danger" onClick={() => onChange('')}>Remove photo</button>}
        {err && <span className="small bad-text">{err}</span>}
      </div>
      <input ref={input} type="file" accept="image/*" capture="user" hidden onChange={pick} />
    </div>
  );
}

/** Best-effort GPS (optional — registration still works if the agent declines). */
export function getLocation(timeout = 8000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(undefined);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Math.round(p.coords.accuracy) }),
      () => resolve(undefined),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 }
    );
  });
}
