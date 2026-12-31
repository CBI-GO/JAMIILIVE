/** v4 business tools: branches & staff targets, supplier pay, bulk casual pay, approvals, expenses & profit, customers,
 *  tax export, loan check, branding, refer a business, and the owner analytics dashboard. */
import { useState } from 'react';
import { api, kes, fmtDate, downloadFile } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Field, Page, Stat, useAsync } from '../../components/ui.jsx';
import { Section, useForm, Msg, Bars } from '../../components/kit.jsx';

export default function Business() {
  const { activeMerchant } = useAuth();
  const owner = activeMerchant?.role === 'owner';
  return (
    <Page title="Business" back="/merchant">
      <Approvals />
      <Expenses />
      <Suppliers />
      <BulkPay />
      <Customers owner={owner} />
      <Branches owner={owner} />
      <Tax owner={owner} />
      {owner && <Loan />}
      {owner && <Branding />}
      <Refer />
    </Page>
  );
}

function Approvals() {
  const d = useAsync(() => api('/merchant/shop/approvals'), []);
  const { msg, run } = useForm({});
  const pending = (d.data?.items || []).filter((a) => a.status === 'pending');
  return (
    <Section title="Approvals" badge={pending.length || null} open={pending.length > 0}>
      <p className="small">Payouts and refunds above {kes(d.data?.threshold)} need a second manager. Nobody can approve their own request.</p>
      {(d.data?.items || []).map((a) => (
        <div key={a.id} className="list-row"><div><b>{a.kind}</b> {kes(a.amount)}<div className="small muted">by {a.requested_by_name} · {fmtDate(a.created_at)}</div></div>
          {a.status === 'pending' ? <span className="row gap"><Btn className="btn-small" onClick={() => run(async () => { await api(`/merchant/shop/approvals/${a.id}`, { method: 'POST', body: { approve: true } }); d.reload(); return 'Approved'; })}>Approve</Btn>
            <Btn className="btn-small" variant="ghost" onClick={() => run(async () => { await api(`/merchant/shop/approvals/${a.id}`, { method: 'POST', body: { approve: false } }); d.reload(); return 'Rejected'; })}>Reject</Btn></span> : <span className="pill">{a.status}</span>}</div>
      ))}
      <Msg msg={msg} />
    </Section>
  );
}

function Expenses() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const d = useAsync(() => api(`/merchant/shop/expenses?month=${month}`), [month]);
  const { f, msg, busy, run, bind } = useForm({ category: 'Stock', amount: '', note: '' });
  const x = d.data;
  return (
    <Section title="Expenses & profit">
      <input aria-label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      {x && <div className="stats"><Stat label="In" value={kes(x.income)} /><Stat label="Spent" value={kes(x.spent)} /><Stat label="Profit" value={kes(x.profit)} tone={x.profit >= 0 ? 'ok' : 'bad'} /></div>}
      <div className="row gap"><select aria-label="Category" {...bind('category')}>{['Stock', 'Rent', 'Wages', 'Fuel', 'Repairs', 'Transport', 'Electricity', 'Water', 'Airtime', 'Licences', 'Other'].map((c) => <option key={c}>{c}</option>)}</select>
        <input aria-label="Amount" type="number" placeholder="Amount" {...bind('amount', 'number')} /></div>
      <input aria-label="Note" placeholder="Note" {...bind('note')} />
      <Btn loading={busy} onClick={() => run(async () => { await api('/merchant/shop/expenses', { method: 'POST', body: { category: f.category, amount: Number(f.amount), note: f.note || undefined } }); d.reload(); return 'Saved'; })}>Add expense</Btn>
      <Msg msg={msg} />
      <div className="list">{(x?.items || []).map((e) => <div key={e.id} className="list-row"><span className="small">{e.spent_on?.slice(0, 10)} · {e.category}{e.plate ? ` · ${e.plate}` : ''}{e.note ? ` · ${e.note}` : ''}</span><b>{kes(e.amount)}</b></div>)}</div>
    </Section>
  );
}

function Suppliers() {
  const d = useAsync(() => api('/merchant/shop/suppliers'), []);
  const add = useForm({ name: '', channel: '63902', account: '' });
  const pay = useForm({ supplierId: '', amount: '', reason: '' });
  return (
    <Section title="Pay suppliers">
      <Field label="Supplier"><select {...pay.bind('supplierId')}><option value="">Choose…</option>{(d.data?.items || []).map((s) => <option key={s.id} value={s.id}>{s.name} · {s.account}</option>)}</select></Field>
      <div className="row gap"><input aria-label="Amount" type="number" placeholder="Amount" {...pay.bind('amount', 'number')} /><input aria-label="Reason" placeholder="Invoice no." {...pay.bind('reason')} /></div>
      <Btn loading={pay.busy} onClick={() => pay.run(async () => { const r = await api('/merchant/shop/pay-supplier', { method: 'POST', body: { supplierId: pay.f.supplierId, amount: Number(pay.f.amount), reason: pay.f.reason || undefined } }); d.reload(); return r.status === 'awaiting_approval' ? 'Sent for approval' : 'Payment sent'; })}>Pay</Btn>
      <Msg msg={pay.msg} />
      <b className="small">Add supplier</b>
      <div className="row gap"><input aria-label="Name" placeholder="Name" {...add.bind('name')} /><select aria-label="Channel" {...add.bind('channel')}><option value="63902">M-Pesa</option><option value="63903">Airtel</option><option value="0">Jamii Wallet</option></select></div>
      <input aria-label="Phone or account" placeholder="Phone or account" {...add.bind('account')} />
      <Btn variant="ghost" loading={add.busy} onClick={() => add.run(async () => { await api('/merchant/shop/suppliers', { method: 'POST', body: add.f }); d.reload(); })}>Save supplier</Btn>
      <Msg msg={add.msg} />
      <div className="list">{(d.data?.payouts || []).slice(0, 15).map((p) => <div key={p.id} className="list-row"><span className="small">{p.name || p.receiver} · {p.kind} · {fmtDate(p.created_at)}</span><span>{kes(p.amount)} <span className="pill">{p.status}</span></span></div>)}</div>
    </Section>
  );
}

function BulkPay() {
  const { f, msg, busy, run, bind } = useForm({ text: '', reason: 'Casual wages' });
  const rows = f.text.split('\n').map((l) => l.split(/[,\t]/).map((x) => x.trim())).filter((r) => r.length >= 2 && r[r.length - 1])
    .map((r) => (r.length >= 3 ? { name: r[0], phone: r[1], amount: Number(r[2]) } : { phone: r[0], amount: Number(r[1]) }));
  const total = rows.reduce((s, r) => s + (r.amount || 0), 0);
  return (
    <Section title="Bulk pay casual workers">
      <Field label="One per line: name, phone, amount" hint="Paste from Excel works too."><textarea rows={5} {...bind('text')} placeholder={'Otieno, 0712345678, 800\nWanjiku, 0722000111, 800'} /></Field>
      <input aria-label="Reason" {...bind('reason')} />
      <p className="small">{rows.length} people · {kes(total)}</p>
      <Btn loading={busy} disabled={!rows.length} onClick={() => run(async () => { if (!confirm(`Pay ${rows.length} people ${kes(total)}?`)) return 'Cancelled'; const r = await api('/merchant/shop/bulk-pay', { method: 'POST', body: { rows, reason: f.reason } }); return r.status === 'awaiting_approval' ? 'Sent for a second manager to approve' : `Sent ${r.sent} of ${r.count}`; })}>Pay everyone</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function Customers({ owner }) {
  const [q, setQ] = useState('');
  const d = useAsync(() => api(`/merchant/shop/customers${q ? `?q=${encodeURIComponent(q)}` : ''}`), [q]);
  const sms = useForm({ message: '', minVisits: '2', inactiveDays: '30' });
  return (
    <Section title="Customers">
      <input aria-label="Search" placeholder="Search name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list">{(d.data?.items || []).slice(0, 50).map((c, k) => <div key={k} className="list-row"><div>{c.name || c.phone}<div className="small muted">{c.visits} visits · last {fmtDate(c.last_visit)}</div></div><b>{kes(c.spent)}</b></div>)}</div>
      {owner && (
        <div className="card stack">
          <b>Win back regulars</b>
          <div className="row gap small">Visited at least <input aria-label="Min visits" type="number" style={{ width: 60 }} {...sms.bind('minVisits', 'number')} /> times, not seen for <input aria-label="Days" type="number" style={{ width: 60 }} {...sms.bind('inactiveDays', 'number')} /> days</div>
          <textarea rows={3} maxLength={300} placeholder="e.g. We miss you! 10% off this week." {...sms.bind('message')} />
          <Btn loading={sms.busy} onClick={() => sms.run(async () => { const r = await api('/merchant/shop/customers/reawap', { method: 'POST', body: { message: sms.f.message, minVisits: Number(sms.f.minVisits), inactiveDays: Number(sms.f.inactiveDays) } }); return `Sent to ${r.sent}`; })}>Send WhatsApp</Btn>
          <Msg msg={sms.msg} />
        </div>
      )}
    </Section>
  );
}

function Branches({ owner }) {
  const d = useAsync(() => api('/merchant/shop/branches'), []);
  const { f, msg, busy, run, bind } = useForm({ name: '', location: '' });
  return (
    <Section title="Branches">
      <div className="list">{(d.data?.items || []).map((b) => <div key={b.id} className="list-row"><span>{b.name}<span className="small muted"> {b.location}</span></span><b>{kes(b.today)} today</b></div>)}</div>
      {owner && <><div className="row gap"><input aria-label="Branch name" placeholder="Branch name" {...bind('name')} /><input aria-label="Location" placeholder="Location" {...bind('location')} /></div>
        <Btn loading={busy} onClick={() => run(async () => { await api('/merchant/shop/branches', { method: 'POST', body: { name: f.name, location: f.location || undefined } }); d.reload(); })}>Add branch</Btn>
        <span className="muted small">Assign staff and collections to a branch in Staff. Sales then show per branch.</span></>}
      <Msg msg={msg} />
    </Section>
  );
}

function Tax({ owner }) {
  const { f, msg, busy, run, bind } = useForm({ vatRate: '16', kraPin: '', pricesIncludeVat: true, month: new Date().toISOString().slice(0, 7) });
  return (
    <Section title="Tax (VAT) & KRA export">
      {owner && <><div className="row gap"><Field label="VAT %"><input type="number" {...bind('vatRate', 'number')} /></Field><Field label="KRA PIN"><input {...bind('kraPin')} /></Field></div>
        <label className="check"><input type="checkbox" {...bind('pricesIncludeVat', 'checkbox')} /> Prices already include VAT</label>
        <Btn variant="ghost" loading={busy} onClick={() => run(async () => { await api('/merchant/shop/tax', { method: 'PUT', body: { vatRate: Number(f.vatRate), kraPin: f.kraPin || undefined, pricesIncludeVat: f.pricesIncludeVat } }); return 'Saved'; })}>Save</Btn></>}
      <div className="row gap"><input aria-label="Month" type="month" {...bind('month')} /><Btn onClick={() => run(async () => { await downloadFile(`/merchant/shop/tax/export?month=${f.month}`, `jamii-sales-${f.month}.csv`); return 'Downloaded'; })}>Download sales CSV</Btn></div>
      <Msg msg={msg} />
    </Section>
  );
}

function Loan() {
  const d = useAsync(() => api('/merchant/shop/loan'), []);
  const { f, msg, busy, run, bind } = useForm({ amount: '', purpose: '', consent: false });
  const x = d.data;
  if (!x) return null;
  return (
    <Section title="Business loan check">
      <p className="small">{x.note}</p>
      <div className="stats"><Stat label="Sales, 90 days" value={kes(x.sales90d)} /><Stat label="Days with sales" value={x.activeDays} /></div>
      {!x.enabled ? <p className="muted small">Not available yet. Jamii is still signing a lending partner.</p> : x.eligible ? (
        <>
          <Alert kind="ok">You may qualify for about {kes(x.indicative)}.</Alert>
          <input aria-label="Amount" type="number" placeholder="Amount you need" {...bind('amount', 'number')} />
          <input aria-label="Purpose" placeholder="What for?" {...bind('purpose')} />
          <label className="check"><input type="checkbox" {...bind('consent', 'checkbox')} /> <span className="small">I agree Jamii may share my 90-day sales summary with the lender.</span></label>
          <Btn loading={busy} disabled={!f.consent} onClick={() => run(async () => { await api('/merchant/shop/loan', { method: 'POST', body: { amount: Number(f.amount), purpose: f.purpose || undefined, consent: true } }); return 'Sent. The lender will call you.'; })}>Ask the lender</Btn>
        </>
      ) : <p className="small">Keep selling through Jamii: you need 45 days with sales and KES 30,000 in 90 days.</p>}
      <Msg msg={msg} />
    </Section>
  );
}

function Branding() {
  const { f, setF, msg, busy, run, bind } = useForm({ color: '#0E3B2E', tagline: '', logo: '' });
  const pick = (file) => { if (!file) return; const r = new FileReader(); r.onload = () => setF({ ...f, logo: r.result }); r.readAsDataURL(file); };
  return (
    <Section title="Your brand on pay pages">
      <div className="row gap"><Field label="Colour"><input type="color" {...bind('color')} /></Field><Field label="Tagline"><input maxLength={80} {...bind('tagline')} /></Field></div>
      <label className="btn btn-ghost">Upload logo (small PNG)<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => pick(e.target.files[0])} /></label>
      {f.logo && <img src={f.logo} alt="Logo preview" height={48} />}
      <Btn loading={busy} onClick={() => run(async () => { await api('/merchant/shop/branding', { method: 'PUT', body: { color: f.color, tagline: f.tagline || undefined, logo: f.logo || undefined } }); return 'Saved'; })}>Save</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function Refer() {
  const d = useAsync(() => api('/merchant/shop/refer'), []);
  return (
    <Section title="Refer another business">
      <p className="small">{d.data?.reward}</p>
      {d.data && <><input aria-label="Referral link" readOnly value={d.data.url} onFocus={(e) => e.target.select()} /><span className="small">{d.data.referred} businesses joined with your link.</span>
        <a className="btn btn-ghost" href={`https://wa.me/?text=${encodeURIComponent(`Collect payments with Jamii: ${d.data.url}`)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a></>}
    </Section>
  );
}

/** /merchant/analytics */
export function Analytics() {
  const [days, setDays] = useState(30);
  const d = useAsync(() => api(`/merchant/shop/analytics?days=${days}`), [days]);
  const x = d.data;
  const total = (x?.daily || []).reduce((s, r) => s + Number(r.total), 0);
  const best = (x?.hours || []).reduce((b, r) => (Number(r.total) > Number(b?.total || 0) ? r : b), null);
  return (
    <Page title="How business is going" back="/merchant">
      <div className="chips">{[7, 30, 90].map((n) => <button key={n} className={`chip ${days === n ? 'on' : ''}`} onClick={() => setDays(n)}>{n} days</button>)}</div>
      {d.error && <Alert>{d.error}</Alert>}
      {x && (
        <div className="stack">
          <div className="stats">
            <Stat label="Total" value={kes(total)} />
            <Stat label="Returning customers" value={x.repeat.customers ? `${Math.round((x.repeat.returning / x.repeat.customers) * 100)}%` : '—'} />
            <Stat label="Busiest hour" value={best ? `${best.hour}:00` : '—'} />
          </div>
          <div className="card"><b>Sales per day</b><Bars rows={x.daily} label={(r) => r.day.slice(5)} value={(r) => r.total} /></div>
          <div className="card"><b>By hour of day</b><Bars rows={x.hours} label={(r) => `${String(r.hour).padStart(2, '0')}:00`} value={(r) => r.total} /></div>
          <div className="card"><b>Top items</b><Bars rows={x.items} label={(r) => r.item} value={(r) => r.total} /></div>
          <div className="card"><b>Staff</b><table className="table"><thead><tr><th>Name</th><th className="num">Collected</th><th className="num">Payments</th></tr></thead>
            <tbody>{x.staff.map((s) => <tr key={s.name}><td>{s.name}</td><td className="num">{kes(s.total)}</td><td className="num">{s.n}</td></tr>)}</tbody></table></div>
          <div className="card"><b>Cash vs mobile</b><Bars rows={[{ k: 'Mobile', v: x.cash.mobile }, { k: 'Cash', v: x.cash.cash }]} label={(r) => r.k} value={(r) => r.v} /></div>
        </div>
      )}
    </Page>
  );
}