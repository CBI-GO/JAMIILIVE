/** v17 Pick a place: type to search Kenyan places, or use the phone's GPS. Also the small live map of a trip. */
import { useState } from 'react';
import Icon from './Icon.jsx';
import { searchPlaces, myLocation } from './places.js';

export function PlacePicker({ label, value, onPick, gps = false, dot = 'from' }) {
  const [q, setQ] = useState(value?.label || ''); const [open, setOpen] = useState(false); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const list = searchPlaces(q);
  const useGps = async () => { setBusy(true); setErr(''); const p = await myLocation(); setBusy(false); if (p) { onPick(p); setQ(p.label); setOpen(false); } else setErr('Location is off. Type the place instead.'); };
  return (
    <div className="pp">
      <label className="pp-field"><i className={`pp-dot ${dot}`} /><span className="pp-lab">{label}</span>
        <input value={q} placeholder="Search a place" onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); if (value) onPick(null); }} aria-label={label} /></label>
      {open && <div className="pp-list" role="listbox">
        {gps && <button type="button" className="pp-it gps" onClick={useGps} disabled={busy}><Icon name="navigation" size={16} /> {busy ? 'Finding you…' : 'Use my location'}</button>}
        {list.map((p) => <button key={p.label} type="button" className="pp-it" onClick={() => { onPick(p); setQ(p.label); setOpen(false); }}><Icon name="mapPin" size={16} /> {p.label}</button>)}
        {!list.length && <span className="pp-none small muted">No match. Try a nearby town or landmark.</span>}
      </div>}
      {err && <span className="small bad-text">{err}</span>}
    </div>
  );
}

/** A small to-scale picture of pickup (green), drop-off (orange) and the driver (blue), no map tiles needed. */
export function MiniMap({ from, to, driver, height = 170 }) {
  const pts = [from, to, driver].filter((p) => p && p.lat != null);
  if (pts.length < 2) return null;
  const lats = pts.map((p) => p.lat), lngs = pts.map((p) => p.lng);
  const pad = 0.12, minLat = Math.min(...lats), maxLat = Math.max(...lats), minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
  const spanLat = Math.max(maxLat - minLat, 0.004), spanLng = Math.max(maxLng - minLng, 0.004);
  const W = 340, H = height;
  const X = (lng) => W * (pad + (1 - 2 * pad) * (lng - minLng) / spanLng);
  const Y = (lat) => H * (1 - pad - (1 - 2 * pad) * (lat - minLat) / spanLat);
  return (
    <svg className="minimap" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Trip map">
      <defs><pattern id="mmgrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0H0V24" fill="none" stroke="currentColor" strokeOpacity=".08" /></pattern></defs>
      <rect width={W} height={H} fill="url(#mmgrid)" />
      {from && to && <path d={`M${X(from.lng)} ${Y(from.lat)} L${X(to.lng)} ${Y(to.lat)}`} stroke="#0E7490" strokeWidth="3" strokeDasharray="6 5" fill="none" />}
      {from && <g><circle cx={X(from.lng)} cy={Y(from.lat)} r="9" fill="#16A34A" /><circle cx={X(from.lng)} cy={Y(from.lat)} r="3.5" fill="#fff" /></g>}
      {to && <g><rect x={X(to.lng) - 8} y={Y(to.lat) - 8} width="16" height="16" rx="3" fill="#EA580C" /><circle cx={X(to.lng)} cy={Y(to.lat)} r="3.5" fill="#fff" /></g>}
      {driver?.lat != null && <g className="mm-driver"><circle cx={X(driver.lng)} cy={Y(driver.lat)} r="16" fill="#2563EB" fillOpacity=".18" /><circle cx={X(driver.lng)} cy={Y(driver.lat)} r="8" fill="#2563EB" stroke="#fff" strokeWidth="2.5" /></g>}
    </svg>
  );
}
