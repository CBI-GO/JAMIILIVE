/**
 * v18 screens: Insurance & pension (/cover), Farmer (/farmer), Co-op desk (/coop), Credit score (/credit) + lender view
 * (/credit-report/:token), Pilot dashboard (/admin/pilot, public /pilot/:token), Business ride accounts (/merchant/team-rides),
 * Partners admin (/admin/partners).
 * MONEY RULE: Jamii never holds money. Premiums go from your wallet to the insurer; co-ops pay from their own wallet;
 * lenders lend themselves.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, kes } from '../api.js';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, Empty, Page, feedback, useAsync } from '../components/ui.jsx';

const day = (d) => new Date(d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
const when = (d) => new Date(d).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const per = { daily: 'day', weekly: 'week', monthly: 'month' };
const Skel = () => <div className="lv-skel"><div /><div /></div>;
const share = async (title, text, url, setMsg) => {
  if (navigator.share) { await navigator.share({ title, text, url }).catch(() => {}); return; }
  await navigator.clipboard?.writeText(url).catch(() => {}); setMsg?.('Link copied');
};

// ============================================================ INSURANCE & PENSION
export function Cover() {
  const mine = useAsync(() => api('/cover'), []);
  const partners = useAsync(() => api('/cover/partners'), []);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [ok, setOk] = useState('');
  const plans = mine.data?.plans || [];
  const has = (id) => plans.find((p) => p.partner_id === id);
  const act = async (k, fn, msg) => { setBusy(k); setErr(''); setOk(''); try { await fn(); feedback(true); setOk(msg); mine.reload(); } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(''); } };
  const groups = [['insurance', 'Insurance', 'shield'], ['pension', 'Pension & savings', 'wallet']];
  return (
    <Page title="Insurance & pension" subtitle="From KES 20 a day" back={-1}>
      <section className="cover-hero"><Icon name="shield" size={26} /><div><b>{mine.data?.perDay ? `${kes(mine.data.perDay)} a day protects you` : 'Protect yourself and your family'}</b>
        <small>Paid from your own Jamii Wallet straight to the insurer or pension fund. Jamii never holds the money.</small></div></section>
      <Alert>{err}</Alert><Alert kind="ok">{ok}</Alert>
      {mine.data && !mine.data.wallet && <Alert kind="info">Open your Jamii Wallet first (Wallet → Start my wallet).</Alert>}
      {plans.length > 0 && <section className="inst-sec stack"><h3><Icon name="check" size={18} /> My plans</h3>
        {plans.map((p) => <div key={p.id} className="cover-plan">
          <div className="row-between"><b>{p.partner_name}</b><span className={`pill ${p.status === 'active' ? 'pill-ok' : 'pill-wait'}`}>{p.status}</span></div>
          <span className="small muted">{p.product} · {kes(p.amount)} a {per[p.frequency]} · member {p.member_no}</span>
          <span className="small">{p.paid_count} payments · {kes(p.paid_total)} paid{p.missed ? ` · ${p.missed} missed` : ''}{p.status === 'active' ? ` · next ${day(p.next_due)}` : ''}</span>
          {p.benefit && <span className="small ok-text">{p.benefit}</span>}
          <div className="row gap">
            <Btn className="btn-small" loading={busy === 'p' + p.id} onClick={() => act('p' + p.id, () => api(`/cover/plans/${p.id}/pay`, { method: 'POST' }), `Paid ${kes(p.amount)} to ${p.partner_name}`)}>Pay now</Btn>
            {p.status === 'active' ? <Btn variant="ghost" className="btn-small" loading={busy === 's' + p.id} onClick={() => act('s' + p.id, () => api(`/cover/plans/${p.id}/status`, { method: 'POST', body: { status: 'paused' } }), 'Paused')}>Pause</Btn>
              : <Btn variant="ghost" className="btn-small" loading={busy === 's' + p.id} onClick={() => act('s' + p.id, () => api(`/cover/plans/${p.id}/status`, { method: 'POST', body: { status: 'active' } }), 'Restarted')}>Restart</Btn>}
            <button type="button" className="link small danger" onClick={() => confirm(`Stop ${p.partner_name}? What you already paid stays with ${p.kind === 'pension' ? 'the fund' : 'the insurer'}.`) && act('c' + p.id, () => api(`/cover/plans/${p.id}/status`, { method: 'POST', body: { status: 'cancelled' } }), 'Stopped')}>Stop</button>
          </div>
        </div>)}</section>}
      {!partners.data ? <Skel /> : groups.map(([k, label, ic]) => {
        const list = partners.data.items.filter((x) => x.kind === k);
        if (!list.length) return null;
        return <section key={k} className="inst-sec stack"><h3><Icon name={ic} size={18} /> {label}</h3>
          {list.map((c) => <button key={c.id} type="button" className="cover-card" onClick={() => setPick(c)}>
            <div className="grow"><b>{c.name}</b><span className="small">{c.product}{c.for_who !== 'all' ? ` · for ${c.for_who}` : ''}</span><span className="small muted">{c.about}</span></div>
            <span className="cover-from">from<b>{kes(Math.min(...c.amounts))}</b>/day</span>{has(c.id) && <span className="pill pill-ok">joined</span>}</button>)}
        </section>;
      })}
      {pick && <JoinCover c={pick} plan={has(pick.id)} onClose={() => setPick(null)} onDone={(m) => { setPick(null); setOk(m); mine.reload(); }} />}
    </Page>
  );
}
function JoinCover({ c, plan, onClose, onDone }) {
  const [amount, setAmount] = useState(Number(plan?.amount) || Number(c.amounts[0])); const [freq, setFreq] = useState(plan?.frequency || 'daily');
  const [ben, setBen] = useState(plan?.beneficiary || ''); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const go = async () => {
    setBusy(true); setErr('');
    try { const r = await api('/cover/plans', { method: 'POST', body: { partnerId: c.id, amount: Number(amount), frequency: freq, beneficiary: ben || undefined } }); feedback(true);
      onDone(r.first.ok ? `You joined ${c.name}. First ${kes(amount)} paid.` : `Joined ${c.name}, but the first payment failed (${r.first.message}). Top up and tap Pay now.`); }
    catch (e) { setErr(e.message); feedback(false); } finally { setBusy(false); }
  };
  return (
    <div className="pay-sheet-bg" onClick={onClose} role="presentation"><div className="pay-sheet" role="dialog" aria-label={c.name} onClick={(e) => e.stopPropagation()}>
      <span className="pay-sheet-grip" aria-hidden /><b>{c.name}</b><span className="small muted">{c.product}</span>{c.benefit && <span className="small ok-text">{c.benefit}</span>}
      <div className="chips">{c.amounts.map((a) => <button key={a} type="button" className={`chip ${Number(amount) === Number(a) ? 'on' : ''}`} onClick={() => setAmount(Number(a))}>{kes(a)}</button>)}</div>
      <div className="seg">{['daily', 'weekly', 'monthly'].map((f) => <button key={f} type="button" className={freq === f ? 'on' : ''} onClick={() => setFreq(f)}>Every {per[f]}</button>)}</div>
      {c.kind === 'pension' && <input placeholder="Beneficiary (who gets it if something happens)" value={ben} onChange={(e) => setBen(e.target.value)} />}
      <Alert>{err}</Alert>
      <Btn className="btn-lg" loading={busy} onClick={go}>{plan ? 'Update plan' : `Join · pay ${kes(amount)} now`}</Btn>
      <span className="small muted center">Each {per[freq]} {kes(amount)} goes from your Jamii Wallet to {c.name}. Pause or stop any time.</span>
    </div></div>
  );
}

// ============================================================ FARMER
export function Farmer() {
  const d = useAsync(() => api('/farmer'), []);
  const x = d.data;
  return (
    <Page title="My farm" subtitle="Co-op deliveries & payments" back={-1}>
      {!x ? (d.error ? <Alert>{d.error}</Alert> : <Skel />) : !x.coops.length ? <div className="empty-card"><Icon name="leaf" size={28} /><b>No co-op yet</b>
        <span className="small muted">Ask your co-op or dairy to add you on Jamii with your phone number. Every delivery and payment will show here and come by WhatsApp.</span>
        <Link className="btn btn-ghost" to="/market">Sell produce on Jamii Market</Link></div> : <>
        <div className="stat-row"><div className="stat"><div className="stat-value">{kes(x.unpaid)}</div><div className="stat-label">Waiting to be paid</div></div>
          <div className="stat stat-ok"><div className="stat-value">{kes(x.paid90)}</div><div className="stat-label">Paid in 90 days</div></div></div>
        {x.coops.map((c) => <div key={c.id} className="list-row"><span className="small"><b>{c.name}</b><br /><span className="muted">Member {c.memberNo}{c.centre ? ' · ' + c.centre : ''}{c.crops?.length ? ' · ' + c.crops.join(', ') : ''}</span></span></div>)}
        <section className="inst-sec"><h3><Icon name="package" size={18} /> Deliveries</h3>
          {x.deliveries.map((v) => <div key={v.id} className="list-row"><span className="small"><b>{Number(v.qty)} {v.unit} {v.crop} · grade {v.grade}</b><br /><span className="muted">{when(v.created_at)}{v.centre ? ' · ' + v.centre : ''} · {v.receipt_no}</span></span><b>{kes(v.amount)}</b></div>)}</section>
        {x.payouts.length > 0 && <section className="inst-sec"><h3><Icon name="wallet" size={18} /> Payments</h3>
          {x.payouts.map((p) => <div key={p.id} className="list-row"><span className="small"><b>{p.label}</b><br /><span className="muted">{p.business_name}{Number(p.deductions) ? ` · levy ${kes(p.deductions)}` : ''} · {p.status === 'sent' ? 'sent' : p.status}</span></span><b>{kes(p.net)}</b></div>)}</section>}
        <div className="grid-2"><Link className="btn btn-ghost" to="/cover">Crop & family cover</Link><Link className="btn btn-ghost" to="/credit">Input loans (credit score)</Link></div>
        <Link className="btn btn-ghost" to="/market">Sell produce on Jamii Market</Link>
      </>}
    </Page>
  );
}

// ============================================================ CO-OP DESK (business)
export function CoopDesk() {
  const s = useAsync(() => api('/coop/summary'), []);
  const [tab, setTab] = useState('deliver');
  return (
    <Page title="Co-op desk" subtitle="Deliveries & farmer payouts" back="/merchant">
      {s.error ? <Alert>{s.error}</Alert> : !s.data ? <Skel /> : <>
        <div className="stat-row"><div className="stat"><div className="stat-value">{s.data.members}</div><div className="stat-label">Farmers</div></div>
          <div className="stat"><div className="stat-value">{Number(s.data.qty_month).toLocaleString()}</div><div className="stat-label">Delivered this month</div></div>
          <div className="stat stat-warn"><div className="stat-value">{kes(s.data.unpaid)}</div><div className="stat-label">Owed to farmers</div></div></div>
        {!s.data.wallet && <Alert kind="info">Activate the co-op Jamii Wallet to pay farmers (Business → Wallet).</Alert>}
        <div className="gs-tabs">{[['deliver', 'Record'], ['members', 'Farmers'], ['rates', 'Prices'], ['pay', 'Pay farmers']].map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
        {tab === 'deliver' && <Deliver rates={s.data.rates} onDone={s.reload} />}
        {tab === 'members' && <Members />}
        {tab === 'rates' && <Rates rates={s.data.rates} onDone={s.reload} />}
        {tab === 'pay' && <Payouts unpaid={Number(s.data.unpaid)} onDone={s.reload} />}
      </>}
    </Page>
  );
}
function Deliver({ rates, onDone }) {
  const crops = [...new Set(rates.map((r) => r.crop))];
  const [f, setF] = useState({ member: '', crop: crops[0] || '', grade: 'A', qty: '', centre: '' });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [last, setLast] = useState(null);
  const grades = rates.filter((r) => r.crop === f.crop).map((r) => r.grade);
  const rate = rates.find((r) => r.crop === f.crop && r.grade === f.grade);
  const go = async () => { setBusy(true); setErr(''); try { const r = await api('/coop/deliveries', { method: 'POST', body: { ...f, qty: Number(f.qty), centre: f.centre || undefined } }); feedback(true); setLast(r); setF({ ...f, member: '', qty: '' }); onDone(); } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(false); } };
  if (!rates.length) return <Empty>Set your crop prices first (Prices tab).</Empty>;
  return <section className="stack">
    <input placeholder="Member number or phone" value={f.member} onChange={(e) => setF({ ...f, member: e.target.value })} autoFocus />
    <div className="grid-2"><select value={f.crop} onChange={(e) => setF({ ...f, crop: e.target.value, grade: rates.find((r) => r.crop === e.target.value)?.grade || 'A' })}>{crops.map((c) => <option key={c}>{c}</option>)}</select>
      <select value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })}>{grades.map((g) => <option key={g} value={g}>Grade {g}</option>)}</select></div>
    <div className="grid-2"><input type="number" inputMode="decimal" placeholder={`Quantity (${rate?.unit || 'kg'})`} value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /><input placeholder="Centre (optional)" value={f.centre} onChange={(e) => setF({ ...f, centre: e.target.value })} /></div>
    {rate && Number(f.qty) > 0 && <p className="small">{f.qty} {rate.unit} × {kes(rate.rate)} = <b>{kes(Number(f.qty) * Number(rate.rate))}</b></p>}
    <Alert>{err}</Alert>
    <Btn className="btn-lg" loading={busy} disabled={!f.member || !(Number(f.qty) > 0) || !rate} onClick={go}>Record & WhatsApp farmer</Btn>
    {last && <Alert kind="ok">{last.member.name} ({last.member.member_no}): {Number(last.delivery.qty)} {last.delivery.unit} = {kes(last.delivery.amount)}. Owed now {kes(last.unpaid)}. Receipt {last.delivery.receipt_no}</Alert>}
  </section>;
}
function Members() {
  const [q, setQ] = useState(''); const d = useAsync(() => api(`/coop/members${q ? `?q=${encodeURIComponent(q)}` : ''}`), [q]);
  const [f, setF] = useState({ name: '', phone: '', crops: '', centre: '' }); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const add = async () => { setBusy(true); setErr(''); try { await api('/coop/members', { method: 'POST', body: { name: f.name, phone: f.phone, centre: f.centre || undefined, crops: f.crops.split(',').map((x) => x.trim()).filter(Boolean) } }); feedback(true); setF({ name: '', phone: '', crops: '', centre: '' }); d.reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return <section className="stack">
    <details className="card"><summary><b>Add a farmer</b></summary><div className="stack">
      <input placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /><input placeholder="Phone" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
      <div className="grid-2"><input placeholder="Crops (coffee, milk…)" value={f.crops} onChange={(e) => setF({ ...f, crops: e.target.value })} /><input placeholder="Centre" value={f.centre} onChange={(e) => setF({ ...f, centre: e.target.value })} /></div>
      <Alert>{err}</Alert><Btn loading={busy} disabled={f.name.length < 2 || f.phone.length < 9} onClick={add}>Add & WhatsApp member number</Btn></div></details>
    <input type="search" placeholder="Search name, number or phone" value={q} onChange={(e) => setQ(e.target.value)} />
    {(d.data?.items || []).map((m) => <div key={m.id} className="list-row"><span className="small"><b>{m.name}</b> · {m.member_no}<br /><span className="muted">{m.phone}{m.centre ? ' · ' + m.centre : ''} · {Number(m.qty_month)} this month</span></span><b>{kes(m.unpaid)}</b></div>)}
    {d.data && !d.data.items.length && <Empty>No farmers yet.</Empty>}
  </section>;
}
function Rates({ rates, onDone }) {
  const [f, setF] = useState({ crop: '', grade: 'A', unit: 'kg', rate: '' }); const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const save = async () => { setBusy(true); setErr(''); try { await api('/coop/rates', { method: 'PUT', body: { ...f, rate: Number(f.rate) } }); feedback(true); setF({ crop: '', grade: 'A', unit: 'kg', rate: '' }); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return <section className="stack">
    {rates.map((r) => <div key={r.crop + r.grade} className="list-row"><span className="small"><b>{r.crop}</b> · grade {r.grade}</span><b>{kes(r.rate)}/{r.unit}</b></div>)}
    <div className="grid-2"><input placeholder="Crop (coffee, tea, milk…)" value={f.crop} onChange={(e) => setF({ ...f, crop: e.target.value })} /><input placeholder="Grade" value={f.grade} maxLength={6} onChange={(e) => setF({ ...f, grade: e.target.value })} /></div>
    <div className="grid-2"><select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>{['kg', 'litre', 'crate', 'bag', 'piece'].map((u) => <option key={u}>{u}</option>)}</select><input type="number" placeholder="Price KES" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} /></div>
    <Alert>{err}</Alert><Btn loading={busy} disabled={f.crop.length < 2 || !(Number(f.rate) > 0)} onClick={save}>Save price</Btn>
  </section>;
}
function Payouts({ unpaid, onDone }) {
  const d = useAsync(() => api('/coop/payouts'), []);
  const [label, setLabel] = useState(`${new Date().toLocaleString('en-KE', { month: 'long' })} payout`); const [levy, setLevy] = useState('0');
  const [open, setOpen] = useState(null); const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const run = async (k, fn) => { setBusy(k); setErr(''); setMsg(''); try { const r = await fn(); feedback(true); d.reload(); onDone(); return r; } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(''); } };
  const view = async (id) => setOpen(await api(`/coop/payouts/${id}`));
  return <section className="stack">
    {unpaid > 0 && <div className="card stack"><b>{kes(unpaid)} owed to farmers</b>
      <div className="grid-2"><input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Payout name" /><input type="number" min="0" max="30" value={levy} onChange={(e) => setLevy(e.target.value)} placeholder="Co-op levy %" /></div>
      <Btn loading={busy === 'n'} onClick={() => run('n', () => api('/coop/payouts', { method: 'POST', body: { label, levyPct: Number(levy || 0) } })).then((r) => r && view(r.payout.id))}>Prepare payout</Btn></div>}
    <Alert>{err}</Alert><Alert kind="ok">{msg}</Alert>
    {open && <div className="card stack"><div className="row-between"><b>{open.payout.label}</b><span className="pill">{open.payout.status}</span></div>
      {open.lines.map((l) => <div key={l.id} className="list-row"><span className="small"><b>{l.name}</b> · {l.member_no}<br /><span className="muted">gross {kes(l.gross)}{Number(l.deductions) ? ` − levy ${kes(l.deductions)}` : ''} · {l.status}</span></span><b>{kes(l.net)}</b></div>)}
      {open.payout.status !== 'paid' && <Btn className="btn-lg" loading={busy === 'p'} onClick={() => run('p', () => api(`/coop/payouts/${open.payout.id}/pay`, { method: 'POST' })).then((r) => { if (r) { setMsg(`Sent to ${r.sent} farmer${r.sent === 1 ? '' : 's'}${r.failed ? `, ${r.failed} failed — try again` : ''}.`); view(open.payout.id); } })}>
        Pay {kes(open.payout.total)} from co-op wallet</Btn>}</div>}
    {(d.data?.items || []).map((p) => <button key={p.id} type="button" className="list-row" onClick={() => view(p.id)}><span className="small"><b>{p.label}</b><br /><span className="muted">{p.members} farmers · {p.status}{p.paid_at ? ' · ' + day(p.paid_at) : ''}</span></span><b>{kes(p.total)}</b></button>)}
  </section>;
}

// ============================================================ CREDIT SCORE
function Gauge({ score }) {
  const pct = Math.max(0, Math.min(1, (score - 300) / 550));
  const a = Math.PI * (1 - pct); const x = 100 + 80 * Math.cos(a); const y = 100 - 80 * Math.sin(a);
  return <svg viewBox="0 0 200 116" className="gauge" role="img" aria-label={`Score ${score} out of 850`}>
    <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="var(--line)" strokeWidth="14" strokeLinecap="round" />
    <path d={`M20 100 A80 80 0 0 1 ${x.toFixed(1)} ${y.toFixed(1)}`} fill="none" stroke="var(--brand)" strokeWidth="14" strokeLinecap="round" />
    <text x="100" y="92" textAnchor="middle" className="gauge-n">{score}</text><text x="100" y="112" textAnchor="middle" className="gauge-s">300 – 850</text>
  </svg>;
}
export function Credit() {
  const s = useAsync(() => api('/credit/me'), []);
  const p = useAsync(() => api('/credit/partners'), []);
  const sh = useAsync(() => api('/credit/shares'), []);
  const [pick, setPick] = useState(''); const [purpose, setPurpose] = useState(''); const [busy, setBusy] = useState(''); const [err, setErr] = useState(''); const [done, setDone] = useState(null);
  const send = async () => { setBusy('s'); setErr(''); try { const r = await api('/credit/share', { method: 'POST', body: { partnerId: pick, purpose: purpose || undefined, days: 14 } }); feedback(true); setDone(r); sh.reload(); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const x = s.data;
  return (
    <Page title="My credit score" subtitle="Built from how you use Jamii" back={-1}>
      {!x ? (s.error ? <Alert>{s.error}</Alert> : <Skel />) : <>
        <section className="credit-hero"><Gauge score={x.score} /><b className={`band band-${x.band.toLowerCase()}`}>{x.band}</b>
          {x.monthlyIncome > 0 && <span className="small">About {kes(x.monthlyIncome)} a month through Jamii</span>}</section>
        <section className="inst-sec stack"><h3><Icon name="list" size={18} /> What makes your score</h3>
          {x.factors.map((f) => <div key={f.key} className="factor"><div className="row-between"><span className="small"><b>{f.label}</b> · {f.value}</span><span className="small muted">{f.points}/{f.max}</span></div>
            <span className="factor-bar"><i style={{ width: `${(f.points / f.max) * 100}%` }} /></span></div>)}</section>
        {x.tips.length > 0 && <section className="inst-sec"><h3><Icon name="sparkle" size={18} /> Raise your score</h3>{x.tips.map((t) => <div key={t} className="list-row"><span className="small">{t}</span></div>)}</section>}
        <section className="inst-sec stack"><h3><Icon name="send" size={18} /> Share with a lender</h3>
          <span className="small muted">Only when you choose. The lender sees this score report for 14 days — not your messages or balance. They lend and collect themselves; Jamii never lends.</span>
          {(p.data?.items || []).map((l) => <label key={l.id} className={`cover-card ${pick === l.id ? 'on' : ''}`}><input type="radio" name="lender" checked={pick === l.id} onChange={() => setPick(l.id)} />
            <div className="grow"><b>{l.name}</b><span className="small">{l.products}</span>{l.about && <span className="small muted">{l.about}</span>}</div></label>)}
          {pick && <><input placeholder="What is the loan for? (optional)" value={purpose} onChange={(e) => setPurpose(e.target.value)} /><Alert>{err}</Alert><Btn loading={busy === 's'} onClick={send}>Share my report</Btn></>}
          {done && <Alert kind="ok">Shared with {done.partner}{done.contact ? ` — call ${done.contact}` : ''}. <button type="button" className="link" onClick={() => share('My Jamii credit report', 'My credit report', done.url)}>Send them the link</button></Alert>}
        </section>
        {(sh.data?.items || []).length > 0 && <section className="inst-sec"><h3>Shared reports</h3>{sh.data.items.map((r) => <div key={r.id} className="list-row"><span className="small"><b>{r.partner}</b> · score {r.score}<br /><span className="muted">{r.revoked_at ? 'Stopped' : new Date(r.expires_at) < new Date() ? 'Expired' : `Until ${day(r.expires_at)}`}{r.viewed_at ? ' · seen' : ''}</span></span>
          {!r.revoked_at && new Date(r.expires_at) > new Date() && <button type="button" className="link small danger" onClick={async () => { await api(`/credit/shares/${r.id}/revoke`, { method: 'POST' }); sh.reload(); }}>Stop sharing</button>}</div>)}</section>}
      </>}
    </Page>
  );
}
export function CreditReport() {
  const { token } = useParams();
  const d = useAsync(() => api(`/credit-report/${token}`), [token]);
  const r = d.data?.report;
  return (
    <Page title="Credit report" subtitle="Shared by the person, with consent" nav={false} icons={false}>
      {!r ? (d.error ? <Alert>{d.error}</Alert> : <Skel />) : <>
        <section className="credit-hero"><Gauge score={r.score} /><b className={`band band-${r.band.toLowerCase()}`}>{r.band}</b><b>{r.name}</b><span className="small muted">{r.phone} · on Jamii {r.months} month{r.months === 1 ? '' : 's'}</span></section>
        <div className="list-row"><span className="small">Shared with</span><b>{d.data.partner}</b></div>
        {d.data.purpose && <div className="list-row"><span className="small">For</span><b>{d.data.purpose}</b></div>}
        <div className="list-row"><span className="small">Income through Jamii (monthly, 90-day average)</span><b>{kes(r.monthlyIncome)}</b></div>
        <section className="inst-sec stack">{r.factors.map((f) => <div key={f.key} className="factor"><div className="row-between"><span className="small"><b>{f.label}</b> · {f.value}</span><span className="small muted">{f.points}/{f.max}</span></div><span className="factor-bar"><i style={{ width: `${(f.points / f.max) * 100}%` }} /></span></div>)}</section>
        <p className="small muted center">Report made {when(r.at)} · link expires {when(d.data.expiresAt)}. Jamii does not lend and gives no guarantee; use with your own checks.</p>
      </>}
    </Page>
  );
}

// ============================================================ PILOT DASHBOARD
function Bars({ data, k, label, fmt = (v) => v }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map((x) => x[k]));
  const W = 320; const H = 120; const bw = W / data.length;
  return <figure className="pd-chart"><figcaption className="small"><b>{label}</b>{hover != null ? <span className="muted"> · {day(data[hover].day)}: <b>{fmt(data[hover][k])}</b></span> : <span className="muted"> · last {data.length} days</span>}</figcaption>
    <svg viewBox={`0 0 ${W} ${H + 16}`} role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
      <line x1="0" x2={W} y1={H} y2={H} stroke="var(--line)" />
      {data.map((x, i) => { const h = Math.max(x[k] ? 3 : 0, (x[k] / max) * (H - 8)); const bx = i * bw + 1;
        return <g key={x.day} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
          <rect x={i * bw} y="0" width={bw} height={H} fill="transparent" />
          <path d={h ? `M${bx} ${H} V${H - h + 3} q0 -3 3 -3 h${Math.max(0, bw - 8)} q3 0 3 3 V${H} z` : ''} fill="var(--brand)" opacity={hover == null || hover === i ? 1 : 0.45} />
        </g>; })}
      <text x="0" y={H + 13} className="pd-axis">{day(data[0].day)}</text><text x={W} y={H + 13} textAnchor="end" className="pd-axis">{day(data[data.length - 1].day)}</text>
    </svg></figure>;
}
function PilotView({ x, admin }) {
  const t = x.totals;
  const prog = Math.min(100, Math.round((x.earners / x.target.earners) * 100));
  const txProg = Math.min(100, Math.round((x.txPerDay / x.target.txPerDay) * 100));
  return <>
    <section className="pd-hero"><span className="small">{x.label || x.name}</span><b>{kes(x.moneyMoved)}</b><small>moved through Jamii Wallets and escrow</small></section>
    <div className="pd-tiles">{[['Users', t.users, `+${t.users_week} this week`], ['Drivers', t.drivers, `${t.drivers_active} approved · ${t.drivers_online} online`], ['Trips done', t.trips, `${t.trips_today} today`], ['Businesses', t.businesses, 'collecting with Jamii'],
      ['Payments', t.payments, kes(t.payments_value)], ['Parcels', t.parcels, 'delivered'], ['Cover members', t.cover_members, kes(t.cover_value) + ' paid'], ['Farmers', t.farmers, kes(t.farm_value) + ' delivered']]
      .map(([l, v, s]) => <div key={l} className="pd-tile"><span className="small muted">{l}</span><b>{Number(v).toLocaleString()}</b><small>{s}</small></div>)}</div>
    <section className="inst-sec stack"><h3><Icon name="flag" size={18} /> Target: {x.target.earners.toLocaleString()} earners × {x.target.perEarner} transactions a day</h3>
      <div className="factor"><div className="row-between"><span className="small">Earners (drivers, businesses, farmers)</span><span className="small"><b>{x.earners.toLocaleString()}</b> / {x.target.earners.toLocaleString()}</span></div><span className="factor-bar"><i style={{ width: `${prog}%` }} /></span></div>
      <div className="factor"><div className="row-between"><span className="small">Transactions a day (7-day average)</span><span className="small"><b>{x.txPerDay.toLocaleString()}</b> / {x.target.txPerDay.toLocaleString()}</span></div><span className="factor-bar"><i style={{ width: `${txProg}%` }} /></span></div></section>
    <Bars data={x.series} k="tx" label="Transactions a day" />
    <Bars data={x.series} k="value" label="Money moved a day" fmt={kes} />
    <Bars data={x.series} k="signups" label="New users a day" />
    <details className="card"><summary className="small"><b>Table view</b></summary><table className="pd-table"><thead><tr><th>Day</th><th>Trips</th><th>Transactions</th><th>Value</th><th>Sign-ups</th></tr></thead>
      <tbody>{x.series.slice().reverse().map((r) => <tr key={r.day}><td>{day(r.day)}</td><td>{r.trips}</td><td>{r.tx}</td><td>{kes(r.value)}</td><td>{r.signups}</td></tr>)}</tbody></table></details>
    <p className="small muted center">Live numbers · updated {when(x.at)}{admin ? '' : ' · shared read-only by Jamii'}</p>
  </>;
}
export function PilotAdmin() {
  const [days, setDays] = useState(30);
  const d = useAsync(() => api(`/pilot/stats?days=${days}`), [days]);
  const links = useAsync(() => api('/pilot/links'), []);
  const [label, setLabel] = useState('Partner meeting'); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState('');
  const make = async () => { setBusy(true); try { const r = await api('/pilot/links', { method: 'POST', body: { label, days: 14 } }); links.reload(); await share('Jamii pilot dashboard', `${label} — live Jamii pilot numbers`, r.link.url, setMsg); } catch (e) { setMsg(e.message); } finally { setBusy(false); } };
  return (
    <Page title="Pilot dashboard" subtitle="Live numbers" back="/admin">
      <div className="seg">{[7, 30, 90].map((n) => <button key={n} type="button" className={days === n ? 'on' : ''} onClick={() => setDays(n)}>{n} days</button>)}</div>
      {!d.data ? (d.error ? <Alert>{d.error}</Alert> : <Skel />) : <PilotView x={d.data} admin />}
      <section className="inst-sec stack"><h3><Icon name="link" size={18} /> Share with partners or investors</h3>
        <span className="small muted">A read-only link with these live numbers, no login. It stops after 14 days.</span>
        <div className="row gap"><input className="grow" value={label} onChange={(e) => setLabel(e.target.value)} /><Btn loading={busy} onClick={make}>Make link</Btn></div>{msg && <span className="small ok-text">{msg}</span>}
        {(links.data?.items || []).map((l) => <div key={l.token} className="list-row"><span className="small"><b>{l.label}</b><br /><span className="muted">{l.views} views · {new Date(l.expires_at) > new Date() ? `until ${day(l.expires_at)}` : 'ended'}</span></span>
          {new Date(l.expires_at) > new Date() && <div className="row gap"><button type="button" className="link small" onClick={() => share('Jamii pilot', l.label, l.url, setMsg)}>Share</button><button type="button" className="link small danger" onClick={async () => { await api(`/pilot/links/${l.token}/end`, { method: 'POST' }); links.reload(); }}>End</button></div>}</div>)}
      </section>
    </Page>
  );
}
export function PilotPublic() {
  const { token } = useParams();
  const d = useAsync(() => api(`/pilot/public/${token}`), [token]);
  useEffect(() => { const i = setInterval(d.reload, 60000); return () => clearInterval(i); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <Page title="Jamii pilot" subtitle="Live dashboard" nav={false} icons={false}>{!d.data ? (d.error ? <Alert>{d.error}</Alert> : <Skel />) : <PilotView x={d.data} />}</Page>;
}

// ============================================================ BUSINESS RIDE ACCOUNTS
export function TeamRides() {
  const d = useAsync(() => api('/team-rides'), []);
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const st = useAsync(() => api(`/team-rides/statement?month=${month}`), [month]);
  const [f, setF] = useState({ phone: '', limit: '5000' }); const [busy, setBusy] = useState(''); const [err, setErr] = useState('');
  const run = async (k, fn) => { setBusy(k); setErr(''); try { await fn(); feedback(true); d.reload(); } catch (e) { setErr(e.message); feedback(false); } finally { setBusy(''); } };
  return (
    <Page title="Staff rides & parcels" subtitle="Paid from your business wallet" back="/merchant">
      <section className="cover-hero"><Icon name="car" size={24} /><div><b>Pay your team's work rides and deliveries</b><small>Staff choose your business when they book. Each fare is held in Jamii escrow from your own wallet and paid to the driver on arrival. Monthly limit per person.</small></div></section>
      {d.data && !d.data.wallet && <Alert kind="info">Activate your business Jamii Wallet first.</Alert>}
      <div className="card stack"><b>Add a staff member</b>
        <div className="grid-2"><input placeholder="Phone" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /><input type="number" placeholder="Monthly limit KES" value={f.limit} onChange={(e) => setF({ ...f, limit: e.target.value })} /></div>
        <Alert>{err}</Alert><Btn loading={busy === 'a'} disabled={f.phone.length < 9} onClick={() => run('a', async () => { await api('/team-rides', { method: 'POST', body: { phone: f.phone, monthlyLimit: Number(f.limit) } }); setF({ ...f, phone: '' }); })}>Add</Btn></div>
      {(d.data?.items || []).map((m) => <div key={m.user_id} className="list-row"><span className="small"><b>{m.name}</b>{!m.active && ' (off)'}<br /><span className="muted">{kes(m.spent)} of {kes(m.monthly_limit)} this month</span></span>
        <button type="button" className="link small" onClick={() => run('t' + m.user_id, () => api(`/team-rides/${m.user_id}`, { method: 'POST', body: { active: !m.active } }))}>{m.active ? 'Turn off' : 'Turn on'}</button></div>)}
      <section className="inst-sec"><div className="row-between"><h3>Statement</h3><input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
        {st.data && <><div className="list-row"><span className="small">{st.data.count} completed trips & deliveries</span><b>{kes(st.data.total)}</b></div>
          {st.data.items.map((x) => <div key={x.ref} className="list-row"><span className="small"><b>{x.who}</b> · {x.type}<br /><span className="muted">{when(x.created_at)} · {x.from_label} → {x.to_label} · {x.status}</span></span><b>{kes(x.amount)}</b></div>)}</>}</section>
    </Page>
  );
}

// ============================================================ ADMIN: PARTNERS
export function AdminPartners() {
  const c = useAsync(() => api('/cover/admin/partners'), []);
  const l = useAsync(() => api('/credit/admin/partners'), []);
  const [f, setF] = useState({ kind: 'insurance', name: '', product: '', about: '', benefit: '', amounts: '20,50,100', forWho: 'all', payType: 'JAMII', payCode: '' });
  const [g, setG] = useState({ name: '', kind: 'lender', products: '', about: '', contact: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState('');
  const run = async (k, fn) => { setBusy(k); setErr(''); try { await fn(); feedback(true); c.reload(); l.reload(); } catch (e) { setErr(e.message); } finally { setBusy(''); } };
  const S = (o, set, k) => ({ value: o[k], onChange: (e) => set({ ...o, [k]: e.target.value }) });
  return (
    <Page title="Partners" subtitle="Insurers, pension funds & lenders" back="/admin">
      <Alert>{err}</Alert>
      <section className="inst-sec"><h3><Icon name="shield" size={18} /> Insurance & pension</h3>
        {(c.data?.items || []).map((p) => <div key={p.id} className="list-row"><span className="small"><b>{p.name}</b> · {p.kind}{p.is_demo ? ' · demo' : ''}<br /><span className="muted">{p.product} · {p.members} members · {kes(p.collected)} paid to them · {p.pay_type} {p.pay_code}</span></span>
          <button type="button" className="link small" onClick={() => run('c' + p.id, () => api(`/cover/admin/partners/${p.id}`, { method: 'POST', body: { active: !p.active } }))}>{p.active ? 'Hide' : 'Show'}</button></div>)}
        <details className="card"><summary><b>Add insurer or pension fund</b></summary><div className="stack">
          <div className="grid-2"><select {...S(f, setF, 'kind')}><option value="insurance">Insurance</option><option value="pension">Pension</option></select><select {...S(f, setF, 'forWho')}><option value="all">Everyone</option><option value="drivers">Drivers</option><option value="farmers">Farmers</option></select></div>
          <input placeholder="Partner name" {...S(f, setF, 'name')} /><input placeholder="Product" {...S(f, setF, 'product')} /><input placeholder="About (one line)" {...S(f, setF, 'about')} /><input placeholder="Benefit (what members get)" {...S(f, setF, 'benefit')} />
          <input placeholder="Amounts a day, e.g. 20,50,100" {...S(f, setF, 'amounts')} />
          <div className="grid-2"><select {...S(f, setF, 'payType')}><option value="JAMII">Jamii Pay</option><option>PAYBILL</option><option>TILL</option></select><input placeholder="Their Jamii Pay code / paybill" {...S(f, setF, 'payCode')} /></div>
          <Btn loading={busy === 'nc'} onClick={() => run('nc', () => api('/cover/admin/partners', { method: 'POST', body: { ...f, about: f.about || undefined, benefit: f.benefit || undefined, amounts: f.amounts.split(',').map(Number).filter((n) => n > 0) } }))}>Add partner</Btn></div></details></section>
      <section className="inst-sec"><h3><Icon name="trend" size={18} /> Lenders</h3>
        {(l.data?.items || []).map((p) => <div key={p.id} className="list-row"><span className="small"><b>{p.name}</b> · {p.kind}{p.is_demo ? ' · demo' : ''}<br /><span className="muted">{p.products} · {p.shares} reports shared</span></span></div>)}
        <details className="card"><summary><b>Add lender</b></summary><div className="stack">
          <div className="grid-2"><input placeholder="Name" {...S(g, setG, 'name')} /><select {...S(g, setG, 'kind')}><option value="lender">Lender</option><option value="sacco">Sacco</option><option value="bank">Bank</option><option value="asset">Asset finance</option></select></div>
          <input placeholder="Loans they give" {...S(g, setG, 'products')} /><input placeholder="About" {...S(g, setG, 'about')} /><input placeholder="Contact phone / email" {...S(g, setG, 'contact')} />
          <Btn loading={busy === 'nl'} onClick={() => run('nl', () => api('/credit/admin/partners', { method: 'POST', body: { ...g, about: g.about || undefined, contact: g.contact || undefined } }))}>Add lender</Btn></div></details></section>
    </Page>
  );
}