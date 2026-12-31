/**
 * v16 Vehicle drawings (side view) and seat maps. Drawn in SVG so they are sharp on every phone and need no photos.
 */
const shade = (c, k) => `color-mix(in srgb, ${c} ${k}%, #000)`;

/** Side view of the vehicle type: coach, VIP coach, mini-bus, 14-seater matatu, shuttle, 7-seater, train, ferry */
export function VehicleArt({ layout = 'bus49', color = '#0E7490', name = '', className = '' }) {
  const c = color;
  if (layout === 'train_coach') return (
    <svg className={`veh-art ${className}`} viewBox="0 0 320 110" role="img" aria-label={name || 'Train'}>
      <rect x="6" y="18" width="300" height="62" rx="16" fill={c} /><rect x="6" y="62" width="300" height="10" fill={shade(c, 70)} />
      {[30, 80, 130, 180, 230].map((x) => <rect key={x} x={x} y="30" width="36" height="22" rx="5" fill="#E0F2FE" opacity=".95" />)}
      <rect x="272" y="28" width="26" height="40" rx="6" fill="#E0F2FE" /><path d="M0 92h320" stroke="#64748B" strokeWidth="3" />
      {[40, 70, 240, 270].map((x) => <circle key={x} cx={x} cy="84" r="8" fill="#1F2937" />)}
    </svg>);
  if (layout === 'ferry') return (
    <svg className={`veh-art ${className}`} viewBox="0 0 320 110" role="img" aria-label={name || 'Ferry'}>
      <path d="M10 62h300l-26 30H38z" fill={c} /><rect x="60" y="34" width="190" height="28" rx="4" fill="#F8FAFC" />
      {[72, 102, 132, 162, 192, 222].map((x) => <rect key={x} x={x} y="42" width="20" height="12" rx="3" fill="#93C5FD" />)}
      <rect x="120" y="16" width="60" height="18" rx="4" fill={shade(c, 75)} /><path d="M0 98c20-6 40 6 60 0s40 6 60 0 40 6 60 0 40 6 60 0 40 6 60 0" stroke="#38BDF8" strokeWidth="4" fill="none" />
    </svg>);
  if (layout === 'dash8' || layout === 'jet96') return (
    <svg className={`veh-art ${className}`} viewBox="0 0 320 110" role="img" aria-label={name || 'Aircraft'}>
      <path d="M28 58c0-9 8-15 20-15h200c22 0 46 7 58 15-12 8-36 15-58 15H48c-12 0-20-6-20-15z" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="2" />
      <path d="M40 66h230" stroke={c} strokeWidth="6" strokeLinecap="round" />
      <path d="M30 50 14 22h18l30 22z" fill={c} />
      <path d="M140 62l-30 38h20l54-38z" fill={shade(c, 75)} /><path d="M150 54l-22-30h16l42 30z" fill={shade(c, 75)} opacity=".7" />
      {Array.from({ length: layout === 'jet96' ? 14 : 11 }, (_, i) => <circle key={i} cx={70 + i * 15} cy="54" r="3.4" fill="#93C5FD" />)}
      <path d="M282 50c8 2 16 5 20 8h-20z" fill="#1E293B" />
      {layout === 'dash8' && <><rect x="128" y="72" width="22" height="9" rx="4" fill={shade(c, 60)} /><path d="M152 66v20M146 76h12" stroke="#334155" strokeWidth="2" /></>}
    </svg>);
  const van = ['hiace14', 'shuttle11'].includes(layout); const small = layout === 'noah7'; const mini = layout === 'coaster33';
  const L = van ? 230 : small ? 190 : mini ? 260 : 300;
  const H = van ? 64 : small ? 52 : 70;
  const top = 92 - 18 - H;
  const wins = van ? 4 : small ? 3 : mini ? 6 : 8;
  const ww = (L - (van ? 90 : small ? 80 : 70)) / wins;
  return (
    <svg className={`veh-art ${className}`} viewBox="0 0 320 110" role="img" aria-label={name || 'Vehicle'}>
      <ellipse cx={14 + L / 2} cy="98" rx={L / 2} ry="5" fill="rgba(0,0,0,.12)" />
      <path d={`M14 ${top + 10} q0 -10 10 -10 H${14 + L - (van || small ? 46 : 18)} q${van || small ? 32 : 14} 4 ${van || small ? 40 : 18} ${van || small ? 30 : 22} V${92 - 6} q0 6 -6 6 H20 q-6 0 -6 -6 Z`} fill={c} />
      <rect x="14" y={92 - 22} width={L} height="8" fill={shade(c, 72)} />
      {Array.from({ length: wins }, (_, i) => <rect key={i} x={26 + i * ww} y={top + 9} width={ww - 6} height={H * 0.36} rx="4" fill="#E0F2FE" opacity=".95" />)}
      <path d={`M${14 + L - (van || small ? 42 : 16)} ${top + 9} h${van || small ? 18 : 6} l${van || small ? 16 : 8} ${H * 0.36} h-${van || small ? 34 : 14}z`} fill="#BAE6FD" />
      {van && <rect x={14 + L - 98} y={top + 10} width="4" height={H - 20} fill={shade(c, 60)} />}
      <rect x={20} y={top + 4 + H * 0.5} width={L - 30} height="4" rx="2" fill="rgba(255,255,255,.55)" />
      {[46, L - (van || small ? 30 : 46)].map((x) => <g key={x}><circle cx={x} cy="90" r={van || small ? 11 : 13} fill="#111827" /><circle cx={x} cy="90" r={van || small ? 5 : 6} fill="#9CA3AF" /></g>)}
      <rect x={14 + L - 6} y={92 - 18} width="6" height="6" rx="2" fill="#FDE68A" />
    </svg>
  );
}

/** Seat map. layout.rows: cells are {s, vip}, 'D' driver, 'door', or null (aisle). */
export function SeatMap({ layout, taken = [], picked = [], onPick, max = 10 }) {
  if (!layout?.rows?.length) return <div className="vseat-free"><b>Open seating</b><span className="small muted">Any seat on board — pick how many tickets.</span></div>;
  const takenSet = new Set(taken); const pickSet = new Set(picked);
  const cols = Math.max(...layout.rows.map((r) => r.length));
  return (
    <div className="vseatmap" role="group" aria-label="Seat map" style={{ '--cols': cols }}>
      <div className="seatmap-front"><span>FRONT</span></div>
      {layout.rows.map((row, i) => (
        <div key={i} className="vseat-row" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {row.map((c, j) => {
            if (c === 'D') return <span key={j} className="vseat-x driver" title="Driver"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2.2" /><circle cx="12" cy="12" r="2.5" fill="currentColor" /><path d="M3.5 12h6M14.5 12h6M12 14.5V21" stroke="currentColor" strokeWidth="2.2" /></svg></span>;
            if (c === 'door') return <span key={j} className="vseat-x door">door</span>;
            if (!c) return <span key={j} className="vseat-x aisle" />;
            const t = takenSet.has(c.s); const p = pickSet.has(c.s);
            return (
              <button key={j} type="button" className={`vseat ${t ? 'taken' : p ? 'picked' : 'free'} ${c.vip ? 'vip' : ''}`} disabled={t}
                aria-pressed={p} aria-label={`Seat ${c.s}${t ? ', taken' : p ? ', selected' : ', free'}${c.vip ? ', VIP' : ''}`}
                onClick={() => onPick?.(p ? picked.filter((x) => x !== c.s) : picked.length >= max ? picked : [...picked, c.s])}>
                <svg viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="3" width="22" height="20" rx="5" /><rect x="3" y="20" width="26" height="8" rx="3" /></svg>
                <span>{c.s}</span>
              </button>);
          })}
        </div>
      ))}
    </div>
  );
}
