/** Add photos from the phone or computer. They are made smaller first, so they upload fast and load fast. */
import { useState } from 'react';
import { uploadMedia } from '../api.js';
import Icon from './Icon.jsx';

async function smaller(file, max = 1400) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const img = await createImageBitmap(file), k = Math.min(1, max / Math.max(img.width, img.height)); if (k === 1 && file.size < 400_000) return file;
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82)); return b ? new File([b], 'photo.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
/** value: list of links. max 1 = one photo (a logo or cover). */
export default function PhotoPicker({ value = [], onChange, max = 8, label = 'Add photos' }) {
  const [busy, setBusy] = useState(0), [err, setErr] = useState('');
  const add = async (e) => {
    const files = [...e.target.files].slice(0, max === 1 ? 1 : max - value.length); e.target.value = ''; setErr(''); setBusy(files.length); const got = [];
    for (const f of files) { try { got.push((await uploadMedia(await smaller(f))).url); } catch (x) { setErr(x.message); } setBusy((n) => n - 1); }
    if (got.length) onChange(max === 1 ? got.slice(0, 1) : [...value, ...got]);
  };
  return (
    <div className="phx">
      <div className="phx-list">
        {value.map((u, i) => <span key={u} className="phx-it"><img src={u} alt="" />{i === 0 && max > 1 && <small>Main</small>}<button type="button" aria-label="Remove photo" onClick={() => onChange(value.filter((x) => x !== u))}><Icon name="close" size={14} /></button></span>)}
        {(value.length < max || max === 1) && <label className="phx-add"><Icon name="camera" size={22} /><span>{busy > 0 ? 'Uploading…' : label}</span><input type="file" accept="image/*" multiple={max > 1} onChange={add} disabled={busy > 0} /></label>}
      </div>
      {err && <span className="small bad-text" role="alert">{err}</span>}
    </div>
  );
}