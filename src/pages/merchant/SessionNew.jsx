import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Field, Page } from '../../components/ui.jsx';

const KINDS = [
  { kind: 'gate_pass', label: 'Gate pass', mode: 'fixed' },
  { kind: 'ticket', label: 'Event ticket', mode: 'tiers' },
  { kind: 'fare', label: 'Matatu fare', mode: 'tiers' },
  { kind: 'parking', label: 'Parking (flat fee)', mode: 'fixed' },
  { kind: 'parking_lot', label: 'Parking lot (by time)', mode: 'custom' },
  { kind: 'market', label: 'Market fee', mode: 'tiers' },
  { kind: 'cess', label: 'Cess / barrier', mode: 'tiers' },
  { kind: 'buspark', label: 'Bus park / loading', mode: 'tiers' },
  { kind: 'shop', label: 'Shop / menu', mode: 'menu' },
  { kind: 'fee', label: 'Fees / any amount', mode: 'custom' },
  { kind: 'attendance', label: 'Attendance (no charge)', mode: 'fixed' },
];
const MODES = [
  { mode: 'fixed', label: 'One price', hint: 'Every scan charges the same amount' },
  { mode: 'tiers', label: 'Price options', hint: 'Regular / VIP / Child, or matatu stages — pick before scanning' },
  { mode: 'menu', label: 'Menu', hint: 'Pick items into a cart, then scan' },
  { mode: 'custom', label: 'Any amount', hint: 'Type the amount before each scan' },
];
const TEMPLATES = {
  ticket: [{ label: 'Regular', amount: 500 }, { label: 'VIP', amount: 1500 }, { label: 'Child', amount: 200 }],
  fare: [{ label: 'Town → Stage 1', amount: 50 }, { label: 'Town → Stage 2', amount: 80 }, { label: 'Full route', amount: 100 }],
  shop: [{ label: 'Tea', amount: 30 }, { label: 'Mandazi', amount: 20 }, { label: 'Chapati', amount: 30 }],
  market: [{ label: 'Daily trader fee', amount: 30 }, { label: 'Stall (day)', amount: 50 }, { label: 'Hawker', amount: 20 }],
  cess: [{ label: 'Pickup', amount: 200 }, { label: 'Lorry', amount: 500 }, { label: 'Trailer', amount: 1000 }],
  buspark: [{ label: 'Matatu (14 seater)', amount: 100 }, { label: 'Minibus', amount: 150 }, { label: 'Bus', amount: 300 }],
};

export default function SessionNew() {
  const navigate = useNavigate();
  const [f, setF] = useState({
    name: '', kind: 'gate_pass', pricingMode: 'fixed', price: '', items: [], maxQty: 10, ticketPrefix: '',
    allowRepeat: false, verify: false, capacity: '', training: false, publicSale: false, vehicleId: '', description: '',
    maxPerPerson: '', allowReentry: false, sections: [], splits: [],
    lot: { graceMinutes: 15, firstHour: 100, perHour: 50, dailyMax: 500, monthlyPass: 3000, exitMinutes: 15 },
  });
  const [vehicles, setVehicles] = useState([]);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('/merchant/tools/vehicles').then((r) => setVehicles(r.vehicles.filter((v) => v.active))).catch(() => {}); }, []);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));

  const pickKind = (k) => {
    set({ kind: k.kind, pricingMode: k.mode, items: f.items.length ? f.items : (TEMPLATES[k.kind] || []).map((i) => ({ ...i })), allowRepeat: k.kind === 'fare' || f.allowRepeat });
  };
  const setItem = (i, patch) => set({ items: f.items.map((it, j) => (j === i ? { ...it, ...patch } : it)) });

  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      const body = {
        name: f.name, kind: f.kind, pricingMode: f.pricingMode, price: Number(f.price) || 0, maxQty: Number(f.maxQty) || 10,
        items: ['tiers', 'menu'].includes(f.pricingMode) ? f.items.filter((i) => i.label && Number(i.amount) > 0).map((i) => ({ label: i.label, amount: Number(i.amount) })) : [],
        allowRepeat: f.allowRepeat, verifyBeforePrompt: f.verify, isTraining: f.training, publicSale: f.publicSale,
        description: f.description || undefined,
        allowReentry: f.allowReentry, maxPerPerson: f.maxPerPerson ? Number(f.maxPerPerson) : undefined,
        splits: f.splits.filter((x) => x.name && x.account && Number(x.percent) > 0).map((x) => ({ ...x, percent: Number(x.percent) })),
        sections: f.sections.length ? f.sections.map((x) => ({ name: x.name, rows: Number(x.rows), perRow: Number(x.perRow) })) : undefined,
        parking: f.kind === 'parking_lot' ? Object.fromEntries(Object.entries(f.lot).map(([k, v]) => [k, Number(v) || 0])) : undefined,
      };
      if (['tiers', 'menu'].includes(f.pricingMode)) {
        body.items = f.items.filter((i) => i.label && Number(i.amount) > 0).map((i) => ({
          label: i.label, amount: Number(i.amount),
          ...(Number(i.earlyAmount) > 0 && i.earlyUntil ? { earlyAmount: Number(i.earlyAmount), earlyUntil: new Date(`${i.earlyUntil}T23:59:59+03:00`).toISOString() } : {}),
          ...(Number(i.entries) > 1 ? { entries: Number(i.entries) } : {}),
        }));
      }
      if (f.ticketPrefix) body.ticketPrefix = f.ticketPrefix;
      if (f.capacity) body.capacity = Number(f.capacity);
      if (f.vehicleId) body.vehicleId = f.vehicleId;
      const r = await api('/merchant/sessions', { method: 'POST', body });
      navigate(`/merchant/sessions/${r.session.id}`, { replace: true });
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  const attendance = f.kind === 'attendance';
  const lotKind = f.kind === 'parking_lot';
  const eventKind = ['ticket', 'gate_pass'].includes(f.kind);
  const setLot = (k, v) => set({ lot: { ...f.lot, [k]: v } });
  return (
    <Page title="New collection" back="/merchant">
      <form className="stack" onSubmit={submit}>
        <div className="chips">
          {KINDS.map((k) => <button type="button" key={k.kind} className={`chip ${f.kind === k.kind ? 'on' : ''}`} onClick={() => pickKind(k)}>{k.label}</button>)}
        </div>
        <Field label="Name" hint="Shown on receipts, e.g. 'Saturday Concert' or 'KBX 123A morning'">
          <input value={f.name} onChange={(e) => set({ name: e.target.value })} required />
        </Field>

        {lotKind ? (
          <div className="card stack">
            <b>Parking rates</b>
            <div className="grid-2">
              <Field label="Free minutes (grace)"><input type="number" min="0" value={f.lot.graceMinutes} onChange={(e) => setLot('graceMinutes', e.target.value)} /></Field>
              <Field label="First hour (KES)"><input type="number" min="0" value={f.lot.firstHour} onChange={(e) => setLot('firstHour', e.target.value)} /></Field>
              <Field label="Each extra hour"><input type="number" min="0" value={f.lot.perHour} onChange={(e) => setLot('perHour', e.target.value)} /></Field>
              <Field label="Max per day"><input type="number" min="0" value={f.lot.dailyMax} onChange={(e) => setLot('dailyMax', e.target.value)} /></Field>
              <Field label="Monthly pass (0 = none)"><input type="number" min="0" value={f.lot.monthlyPass} onChange={(e) => setLot('monthlyPass', e.target.value)} /></Field>
              <Field label="Minutes to exit after paying"><input type="number" min="1" value={f.lot.exitMinutes} onChange={(e) => setLot('exitMinutes', e.target.value)} /></Field>
            </div>
            <span className="muted small">Set "Capacity" below to the number of spaces to show live free spaces.</span>
          </div>
        ) : attendance ? (
          <Alert kind="info">Scanning records who arrived — no money is charged. Parents with family cards get a WhatsApp message when their child checks in.</Alert>
        ) : (
          <>
            <div className="mode-grid">
              {MODES.map((m) => (
                <label key={m.mode} className="radio-card">
                  <input type="radio" name="mode" checked={f.pricingMode === m.mode} onChange={() => set({ pricingMode: m.mode, items: f.items.length ? f.items : (TEMPLATES[f.kind] || [{ label: '', amount: '' }]).map((i) => ({ ...i })) })} />
                  <div><b>{m.label}</b><span className="muted small">{m.hint}</span></div>
                </label>
              ))}
            </div>

            {f.pricingMode === 'fixed' && (
              <Field label="Standard price (KES)" hint="Every scan prompts this amount">
                <input type="number" inputMode="numeric" min="1" value={f.price} onChange={(e) => set({ price: e.target.value })} required className="big-input" />
              </Field>
            )}
            {['tiers', 'menu'].includes(f.pricingMode) && (
              <div className="card stack">
                <b>{f.pricingMode === 'menu' ? 'Menu items' : f.kind === 'fare' ? 'Fare stages' : 'Price options'}</b>
                {f.items.map((it, i) => (
                  <div key={i} className="stack" style={{ gap: 4 }}>
                    <div className="item-row">
                      <input placeholder="Label" value={it.label} onChange={(e) => setItem(i, { label: e.target.value })} />
                      <input placeholder="KES" type="number" min="1" value={it.amount} onChange={(e) => setItem(i, { amount: e.target.value })} />
                      <button type="button" className="icon-btn" onClick={() => set({ items: f.items.filter((_, j) => j !== i) })} aria-label="Remove">×</button>
                    </div>
                    {eventKind && f.pricingMode === 'tiers' && (
                      <div className="item-extra">
                        <input placeholder="Early-bird KES" type="number" min="1" value={it.earlyAmount || ''} onChange={(e) => setItem(i, { earlyAmount: e.target.value })} />
                        <input type="date" title="Early-bird until" value={it.earlyUntil || ''} onChange={(e) => setItem(i, { earlyUntil: e.target.value })} />
                        <input placeholder="Days (pass)" type="number" min="1" max="60" value={it.entries || ''} onChange={(e) => setItem(i, { entries: e.target.value })} />
                      </div>
                    )}
                  </div>
                ))}
                {eventKind && <span className="muted small">Optional per option: early-bird price & last day, and "Days" for a multi-day pass (one entry per day).</span>}
                <button type="button" className="link" onClick={() => set({ items: [...f.items, { label: '', amount: '' }] })}>+ Add</button>
              </div>
            )}
            {['fixed', 'tiers'].includes(f.pricingMode) && (
              <Field label="Max tickets per scan (group pay)" hint="Lets one person pay for friends: ×2, ×3…">
                <input type="number" min="1" max="100" value={f.maxQty} onChange={(e) => set({ maxQty: e.target.value })} />
              </Field>
            )}
          </>
        )}

        <div className="grid-2">
          <Field label="Ticket prefix" hint="e.g. GP → GP-0001"><input maxLength={6} value={f.ticketPrefix} onChange={(e) => set({ ticketPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} /></Field>
          {!attendance && <Field label="Capacity (optional)"><input type="number" min="1" value={f.capacity} onChange={(e) => set({ capacity: e.target.value })} /></Field>}
        </div>

        {vehicles.length > 0 && (
          <Field label="Vehicle (matatu)" hint="Collections for a vehicle appear in its owner's daily WhatsApp">
            <select value={f.vehicleId} onChange={(e) => set({ vehicleId: e.target.value })}>
              <option value="">— none —</option>
              {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}{v.route ? ` · ${v.route}` : ''}</option>)}
            </select>
          </Field>
        )}

        {eventKind && (
          <div className="card stack">
            <b>Event options</b>
            <div className="grid-2">
              <Field label="Max tickets per person"><input type="number" min="1" value={f.maxPerPerson} onChange={(e) => set({ maxPerPerson: e.target.value })} /></Field>
            </div>
            <label className="check"><input type="checkbox" checked={f.allowReentry} onChange={(e) => set({ allowReentry: e.target.checked })} /><span>Allow re-entry (scan OUT, then back IN the same day)</span></label>
            <b className="small">Reserved seating (optional)</b>
            {f.sections.map((sec, i) => (
              <div key={i} className="item-extra">
                <input placeholder="Section e.g. VIP" value={sec.name} onChange={(e) => set({ sections: f.sections.map((x, j) => (j === i ? { ...x, name: e.target.value.toUpperCase().slice(0, 12) } : x)) })} />
                <input placeholder="Rows" type="number" min="1" value={sec.rows} onChange={(e) => set({ sections: f.sections.map((x, j) => (j === i ? { ...x, rows: e.target.value } : x)) })} />
                <input placeholder="Seats/row" type="number" min="1" value={sec.perRow} onChange={(e) => set({ sections: f.sections.map((x, j) => (j === i ? { ...x, perRow: e.target.value } : x)) })} />
              </div>
            ))}
            <button type="button" className="link" onClick={() => set({ sections: [...f.sections, { name: '', rows: 5, perRow: 10 }] })}>+ Add seating section</button>
            {f.sections.length > 0 && <span className="muted small">Section 1 uses price option 1, section 2 uses option 2, and so on.</span>}
            <b className="small">Revenue split (optional)</b>
            {f.splits.map((x, i) => (
              <div key={i} className="item-extra">
                <input placeholder="Who (venue, artist)" value={x.name} onChange={(e) => set({ splits: f.splits.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} />
                <input placeholder="M-Pesa or Jamii Wallet no." value={x.account} onChange={(e) => set({ splits: f.splits.map((y, j) => (j === i ? { ...y, account: e.target.value } : y)) })} />
                <input placeholder="%" type="number" min="1" max="99" value={x.percent} onChange={(e) => set({ splits: f.splits.map((y, j) => (j === i ? { ...y, percent: e.target.value } : y)) })} />
              </div>
            ))}
            <button type="button" className="link" onClick={() => set({ splits: [...f.splits, { name: '', channel: '63902', account: '', percent: '' }] })}>+ Add a share</button>
            {f.splits.length > 0 && <span className="muted small">Each party's share of ticket sales (tips excluded) is paid to them every night by M-Pesa (Jamii-collects mode).</span>}
          </div>
        )}

        {!attendance && !lotKind && (
          <div className="card stack">
            <label className="check"><input type="checkbox" checked={f.allowRepeat} onChange={(e) => set({ allowRepeat: e.target.checked })} />
              <span>Same person may pay more than once</span></label>
            <label className="check"><input type="checkbox" checked={f.verify} onChange={(e) => set({ verify: e.target.checked })} />
              <span>Check the customer's photo &amp; name before each prompt (slower, safer)</span></label>
            {['fixed', 'tiers'].includes(f.pricingMode) && (
              <label className="check"><input type="checkbox" checked={f.publicSale} onChange={(e) => set({ publicSale: e.target.checked })} />
                <span>Sell tickets online before the day (presale link to share)</span></label>
            )}
            {f.publicSale && <Field label="Event details (shown on the sale page)"><input value={f.description} onChange={(e) => set({ description: e.target.value })} placeholder="Date, time, venue" /></Field>}
            <label className="check"><input type="checkbox" checked={f.training} onChange={(e) => set({ training: e.target.checked })} />
              <span><b>Training mode</b> — fake payments for practice. No money, no WhatsApp, not counted in your balance.</span></label>
          </div>
        )}
        <Alert>{err}</Alert>
        <Btn loading={busy} type="submit" className="btn-lg">Create collection</Btn>
      </form>
    </Page>
  );
}
