/** v4 billing for schools, hospitals, churches, chamas, counties and corporates. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, kes, fmtDate } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Btn, Field, Page, Stat, useAsync } from '../../components/ui.jsx';
import { Section, useForm, Msg } from '../../components/kit.jsx';

const KINDS = {
  student: { label: 'Students', ref: 'Admission no.', group: 'Class' },
  patient: { label: 'Patients', ref: 'Patient no.', group: 'Ward' },
  member: { label: 'Members', ref: 'Member no.', group: 'Group' },
  plot: { label: 'Plots (land rates)', ref: 'Plot no.', group: 'Ward' },
  stall: { label: 'Market stalls', ref: 'Stall no.', group: 'Market' },
  household: { label: 'Households (garbage)', ref: 'Account no.', group: 'Estate' },
  water: { label: 'Water meters', ref: 'Meter no.', group: 'Zone' },
};

export default function Billing() {
  const { activeMerchant } = useAuth();
  const county = activeMerchant?.orgType === 'county';
  const [kind, setKind] = useState(county ? 'plot' : 'student');
  return (
    <Page title="Billing & fees" back="/merchant">
      <div className="chips">{Object.entries(KINDS).map(([k, v]) => <button key={k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>{v.label}</button>)}</div>
      <Accounts kind={kind} />
      <BillAll kind={kind} />
      {kind === 'water' && <Water />}
      {kind === 'student' && <ExamCards />}
      {kind === 'student' && <Consent />}
      <NewInvoice />
      <Invoices />
      <Permits county={county} />
      <Campaigns />
      {kind === 'member' && <Chama />}
      <Giving />
    </Page>
  );
}

function Accounts({ kind }) {
  const K = KINDS[kind];
  const [group, setGroup] = useState('');
  const [q, setQ] = useState('');
  const d = useAsync(() => api(`/merchant/billing/accounts?kind=${kind}${group ? `&group=${encodeURIComponent(group)}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`), [kind, group, q]);
  const [open, setOpen] = useState(null);
  const imp = useForm({ text: '' });
  const rows = imp.f.text.split('\n').map((l) => l.split(/[,\t]/).map((x) => x.trim())).filter((r) => r[0] && r[1])
    .map(([reference, name, phone, groupName, amount]) => ({ reference, name, phone: phone || undefined, groupName: groupName || undefined, recurringAmount: amount ? Number(amount) : undefined }));
  const items = d.data?.items || [];
  const totalBal = items.reduce((s, a) => s + Number(a.balance), 0);
  const arrears = items.reduce((s, a) => s + Number(a.arrears), 0);
  return (
    <Section title={K.label} badge={items.length} open>
      <div className="stats"><Stat label="Balance owed" value={kes(totalBal)} /><Stat label="Overdue" value={kes(arrears)} tone={arrears ? 'bad' : undefined} /></div>
      <div className="row gap fit"><select aria-label={K.group} value={group} onChange={(e) => setGroup(e.target.value)}><option value="">All {/s$/i.test(K.group) ? `${K.group.toLowerCase()}es` : `${K.group.toLowerCase()}s`}</option>{(d.data?.groups || []).map((g) => <option key={g}>{g}</option>)}</select>
        <input aria-label="Search" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      <div className="list">{items.slice(0, 100).map((a) => (
        <button key={a.id} className="list-row" onClick={() => setOpen(a.id)}><div style={{ textAlign: 'left' }}>{a.name}<div className="small muted">{a.reference}{a.group_name ? ` · ${a.group_name}` : ''}</div></div>
          <span>{Number(a.balance) > 0 ? <b className={Number(a.arrears) > 0 ? 'text-bad' : ''}>{kes(a.balance)}</b> : <span className="pill pill-ok">Paid up</span>}</span></button>
      ))}</div>
      {open && <AccountDetail id={open} onClose={() => setOpen(null)} />}
      <details><summary className="small">Import / add {K.label.toLowerCase()}</summary>
        <Field label={`One per line: ${K.ref}, name, phone, ${K.group.toLowerCase()}, regular amount`} hint="Paste from Excel. Existing numbers are updated."><textarea rows={5} {...imp.bind('text')} /></Field>
        <Btn loading={imp.busy} disabled={!rows.length} onClick={() => imp.run(async () => { const r = await api('/merchant/billing/accounts', { method: 'POST', body: { kind, rows } }); d.reload(); return `Saved ${r.saved}`; })}>Save {rows.length}</Btn>
        <Msg msg={imp.msg} />
      </details>
    </Section>
  );
}

function AccountDetail({ id, onClose }) {
  const d = useAsync(() => api(`/merchant/billing/accounts/${id}`), [id]);
  const fine = useForm({ reason: '', amount: '' });
  const dep = useForm({ amount: '' });
  const x = d.data;
  if (!x) return null;
  const a = x.account;
  return (
    <div className="card stack statement">
      <div className="row between"><b>{a.name} · {a.reference}</b><button className="link no-print" onClick={onClose}>Close</button></div>
      <div className="stats"><Stat label="Billed" value={kes(x.billed)} /><Stat label="Paid" value={kes(x.paid)} /><Stat label="Balance" value={kes(x.balance)} tone={x.arrears ? 'bad' : undefined} /></div>
      <table className="table"><thead><tr><th>Bill</th><th className="num">Total</th><th className="num">Paid</th></tr></thead>
        <tbody>{x.invoices.map((i) => <tr key={i.code}><td>{i.title}<div className="muted small">{i.code} · {i.status}</div></td><td className="num">{kes(i.total)}</td><td className="num">{kes(i.paid)}</td></tr>)}</tbody></table>
      {x.permits.length > 0 && <div className="small">Permits: {x.permits.map((p) => `${p.kind} ${p.code} (${p.status})`).join(', ')}</div>}
      <div className="row gap no-print"><Btn variant="ghost" onClick={() => window.print()}>Print statement</Btn></div>
      {a.kind === 'student' && <div className="row gap no-print"><input aria-label="Fine reason" placeholder="Fine reason" {...fine.bind('reason')} /><input aria-label="Amount" type="number" placeholder="Amount" {...fine.bind('amount', 'number')} style={{ width: 90 }} />
        <Btn onClick={() => fine.run(async () => { await api('/merchant/billing/fines', { method: 'POST', body: { accountId: id, reason: fine.f.reason, amount: Number(fine.f.amount) } }); d.reload(); return 'Fine sent'; })}>Fine</Btn></div>}
      {a.kind === 'patient' && <div className="row gap no-print"><input aria-label="Deposit" type="number" placeholder="Deposit / bill amount" {...dep.bind('amount', 'number')} />
        <Btn onClick={() => dep.run(async () => { await api(`/merchant/billing/patients/${id}/deposit`, { method: 'POST', body: { amount: Number(dep.f.amount) } }); d.reload(); return 'Sent to the family in Jamii'; })}>Request</Btn></div>}
      <Msg msg={fine.msg} /><Msg msg={dep.msg} />
    </div>
  );
}

function BillAll({ kind }) {
  const { f, msg, busy, run, bind } = useForm({ title: kind === 'student' ? 'Term 1 fees' : kind === 'stall' ? 'Stall rent' : kind === 'plot' ? 'Land rates' : kind === 'household' ? 'Garbage fee' : 'Contribution',
    period: new Date().toISOString().slice(0, 7), group: '', amount: '', dueDate: '' });
  if (kind === 'water') return null;
  return (
    <Section title="Bill everyone">
      <p className="small">Creates one bill per account and SMSes a pay link. Accounts already billed for this period are skipped. Leave amount empty to use each account's regular amount.</p>
      <Field label="What"><input {...bind('title')} /></Field>
      <div className="row gap"><Field label="Period"><input {...bind('period')} placeholder="2027-T1 or 2027-01" /></Field><Field label="Due"><input type="date" {...bind('dueDate')} /></Field></div>
      <div className="row gap"><Field label="Only this group"><input {...bind('group')} /></Field><Field label="Amount"><input type="number" {...bind('amount', 'number')} /></Field></div>
      <Btn loading={busy} onClick={() => run(async () => { const r = await api('/merchant/billing/bill-all', { method: 'POST', body: { kind, title: f.title, period: f.period, group: f.group || undefined, amount: f.amount ? Number(f.amount) : undefined, dueDate: f.dueDate || undefined } }); return `${r.invoices} bills sent`; })}>Send bills</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function Water() {
  const { f, msg, busy, run, bind } = useForm({ period: new Date().toISOString().slice(0, 7), rate: '', standing: '0', text: '' });
  const readings = f.text.split('\n').map((l) => l.split(/[,\t ]+/)).filter((r) => r[0] && r[1]).map(([reference, reading]) => ({ reference, reading: Number(reading) }));
  return (
    <Section title="Water meter readings">
      <div className="row gap"><Field label="Month"><input {...bind('period')} /></Field><Field label="KES per unit"><input type="number" {...bind('rate', 'number')} /></Field><Field label="Standing charge"><input type="number" {...bind('standing', 'number')} /></Field></div>
      <Field label="Meter no. and reading, one per line"><textarea rows={5} {...bind('text')} placeholder={'WM001 1250\nWM002 873'} /></Field>
      <Btn loading={busy} disabled={!readings.length} onClick={() => run(async () => { const r = await api('/merchant/billing/water-readings', { method: 'POST', body: { period: f.period, rate: Number(f.rate), standing: Number(f.standing || 0), readings } }); return `${r.invoices} bills sent`; })}>Bill {readings.length} meters</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function ExamCards() {
  const { f, msg, busy, run, bind } = useForm({ exam: 'End of Term 1', group: '', validTo: '' });
  return (
    <Section title="Exam cards">
      <p className="small">Issued only to students with no unpaid fees. Parents get the card in Jamii; invigilators scan it at the door.</p>
      <Field label="Exam"><input {...bind('exam')} /></Field>
      <div className="row gap"><Field label="Class (optional)"><input {...bind('group')} /></Field><Field label="Valid until"><input type="date" {...bind('validTo')} /></Field></div>
      <Btn loading={busy} onClick={() => run(async () => { const r = await api('/merchant/billing/exam-cards', { method: 'POST', body: { exam: f.exam, group: f.group || undefined, validTo: f.validTo } }); return `${r.issued} cards issued. ${r.withBalance} students still have a balance.`; })}>Issue exam cards</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function Consent() {
  const { f, msg, busy, run, bind } = useForm({ title: '', consentText: '', amount: '', group: '', dueDate: '' });
  return (
    <Section title="Trip / activity consent + payment">
      <p className="small">Parents read the consent, tick "I agree" and pay in one step. Paying = signed consent, with a timestamp.</p>
      <Field label="Activity"><input {...bind('title')} placeholder="Form 2 trip to Hell's Gate" /></Field>
      <Field label="Consent text"><textarea rows={3} {...bind('consentText')} placeholder="I allow my child to travel with the school on… Teachers will supervise…" /></Field>
      <div className="row gap"><Field label="Amount"><input type="number" {...bind('amount', 'number')} /></Field><Field label="Class"><input {...bind('group')} /></Field><Field label="Pay by"><input type="date" {...bind('dueDate')} /></Field></div>
      <Btn loading={busy} onClick={() => run(async () => { const r = await api('/merchant/billing/consent', { method: 'POST', body: { title: f.title, consentText: f.consentText, amount: Number(f.amount), group: f.group || undefined, dueDate: f.dueDate || undefined } }); return `Sent to ${r.sent} parents`; })}>Send to parents</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function NewInvoice() {
  const sessions = useAsync(() => api('/merchant/sessions'), []);
  const { f, msg, busy, run, bind } = useForm({ title: '', customerName: '', phone: '', label: '', amount: '', qty: '1', dueDate: '', mode: 'plain', sessionId: '', guests: '', permitKind: 'business', months: '12' });
  const events = (sessions.data?.sessions || []).filter((s) => ['ticket', 'gate_pass'].includes(s.kind) && s.status === 'open');
  return (
    <Section title="New invoice">
      <div className="chips">{[['plain', 'Invoice'], ['tickets', 'Corporate tickets'], ['permit', 'Permit / licence']].map(([k, l]) => <button key={k} className={`chip ${f.mode === k ? 'on' : ''}`} onClick={() => bind('mode').onChange({ target: { value: k } })}>{l}</button>)}</div>
      <Field label="Title"><input {...bind('title')} /></Field>
      <div className="row gap"><Field label="Customer"><input {...bind('customerName')} /></Field><Field label="Phone"><input inputMode="tel" {...bind('phone')} /></Field></div>
      <div className="row gap"><Field label="Item"><input {...bind('label')} /></Field><Field label="Price"><input type="number" {...bind('amount', 'number')} /></Field><Field label="Qty"><input type="number" {...bind('qty', 'number')} /></Field></div>
      {f.mode === 'tickets' && <><Field label="Event"><select {...bind('sessionId')}><option value="">Choose…</option>{events.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Guests: name, phone per line" hint="Each gets their ticket in Jamii once the invoice is fully paid."><textarea rows={4} {...bind('guests')} /></Field></>}
      {f.mode === 'permit' && <div className="row gap"><Field label="Type"><select {...bind('permitKind')}><option value="business">Business permit</option><option value="health">Health certificate</option><option value="liquor">Liquor licence</option><option value="hawker">Hawker permit</option><option value="other">Other</option></select></Field>
        <Field label="Months valid"><input type="number" {...bind('months', 'number')} /></Field></div>}
      <Field label="Due date"><input type="date" {...bind('dueDate')} /></Field>
      <Btn loading={busy} onClick={() => run(async () => {
        const body = { title: f.title, customerName: f.customerName || undefined, phone: f.phone || undefined, lines: [{ label: f.label || f.title, amount: Number(f.amount), qty: Number(f.qty || 1) }], dueDate: f.dueDate || undefined };
        if (f.mode === 'tickets') body.tickets = { sessionId: f.sessionId, guests: f.guests.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((r) => r[1]).map(([name, phone]) => ({ name, phone })) };
        if (f.mode === 'permit') body.permit = { kind: f.permitKind, holder: f.customerName || undefined, months: Number(f.months) };
        const r = await api('/merchant/billing/invoices', { method: 'POST', body });
        return `Invoice sent: ${r.url}`;
      })}>Create & send</Btn>
      <Msg msg={msg} />
    </Section>
  );
}

function Invoices() {
  const [status, setStatus] = useState('open');
  const d = useAsync(() => api(`/merchant/billing/invoices?status=${status}`), [status]);
  const { msg, run } = useForm({});
  return (
    <Section title="Invoices">
      <div className="chips">{['open', 'partly_paid', 'overdue', 'paid'].map((s) => <button key={s} className={`chip ${status === s ? 'on' : ''}`} onClick={() => setStatus(s)}>{s.replace('_', ' ')}</button>)}</div>
      <div className="list">{(d.data?.items || []).map((i) => (
        <div key={i.id} className="list-row"><div>{i.title}<div className="small muted">{i.code} · {fmtDate(i.created_at)}{i.due_date ? ` · due ${i.due_date.slice(0, 10)}` : ''}</div></div>
          <span>{kes(Number(i.total) - Number(i.paid))} {i.status !== 'paid' && <button className="link" onClick={() => run(async () => { await api(`/merchant/billing/invoices/${i.code}/remind`, { method: 'POST' }); return 'Reminder sent'; })}>Remind</button>}</span></div>
      ))}</div>
      <Msg msg={msg} />
    </Section>
  );
}

function Permits({ county }) {
  const d = useAsync(() => api('/merchant/billing/permits'), []);
  return (
    <Section title={county ? 'Permits & licences' : 'Cards & permits'} badge={d.data?.items.length}>
      <div className="list">{(d.data?.items || []).slice(0, 60).map((p) => <a key={p.id} className="list-row" href={`/p/permit/${p.code}`} target="_blank" rel="noreferrer"><div>{p.holder_name}<div className="small muted">{p.kind} · {p.code}</div></div><span className={`pill ${p.status === 'active' ? 'pill-ok' : ''}`}>{p.status} → {String(p.valid_to).slice(0, 10)}</span></a>)}</div>
      <span className="muted small">Anyone can check a permit by scanning its QR. Fake or expired ones show red.</span>
    </Section>
  );
}

function Campaigns() {
  const d = useAsync(() => api('/merchant/billing/campaigns'), []);
  const { f, msg, busy, run, bind } = useForm({ title: '', story: '', goal: '', endsOn: '', pledges: '', code: '' });
  return (
    <Section title="Harambee & pledges" badge={d.data?.items.length}>
      {(d.data?.items || []).map((c) => (
        <div key={c.id} className="card"><b>{c.title}</b><div className="small">{kes(c.raised)} raised{c.goal ? ` of ${kes(c.goal)}` : ''} · {c.pledges} pledges ({kes(c.pledged)})</div>
          <a className="link small" href={`/p/h/${c.code}`} target="_blank" rel="noreferrer">Open page</a></div>
      ))}
      <Field label="Title"><input {...bind('title')} placeholder="Medical bill for Mama Wanjiru" /></Field>
      <Field label="Story"><textarea rows={3} {...bind('story')} /></Field>
      <div className="row gap"><Field label="Goal"><input type="number" {...bind('goal', 'number')} /></Field><Field label="Ends"><input type="date" {...bind('endsOn')} /></Field></div>
      <Btn loading={busy} onClick={() => run(async () => { const r = await api('/merchant/billing/campaigns', { method: 'POST', body: { title: f.title, story: f.story || undefined, goal: f.goal ? Number(f.goal) : undefined, endsOn: f.endsOn || undefined } }); d.reload(); return `Live: ${r.url}`; })}>Create page</Btn>
      <details><summary className="small">Add pledges (name, phone, amount per line)</summary>
        <select aria-label="Campaign" {...bind('code')}><option value="">Choose…</option>{(d.data?.items || []).map((c) => <option key={c.code} value={c.code}>{c.title}</option>)}</select>
        <textarea rows={4} {...bind('pledges')} />
        <Btn variant="ghost" onClick={() => run(async () => { const rows = f.pledges.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((r) => r[1] && r[2]).map(([name, phone, amount]) => ({ name, phone, amount: Number(amount) })); await api(`/merchant/billing/campaigns/${f.code}/pledges`, { method: 'POST', body: { rows } }); d.reload(); return `${rows.length} pledges saved; each got a WhatsApp message`; })}>Save pledges</Btn>
      </details>
      <Msg msg={msg} />
    </Section>
  );
}

function Chama() {
  const d = useAsync(() => api('/merchant/billing/chama'), []);
  const { f, msg, busy, run, bind } = useForm({ amount: '' });
  const x = d.data;
  return (
    <Section title="Chama rotation (merry-go-round)">
      {x && <><div className="stats"><Stat label="Collected this month" value={kes(x.potThisMonth)} /><Stat label="Next to receive" value={x.next?.name || '—'} /></div>
        <ol className="small">{x.order.map((o) => <li key={o.position}>{o.name} {o.paid_out_at ? `✓ ${kes(o.amount)}` : ''}</li>)}</ol></>}
      {!x?.order.length && <p className="small">Set the order: add members above, then open each member and use their number. (Order = the order you imported them.)</p>}
      <Btn variant="ghost" onClick={() => run(async () => { const a = await api('/merchant/billing/accounts?kind=member'); await api('/merchant/billing/chama', { method: 'PUT', body: { accountIds: a.items.map((m) => m.id) } }); d.reload(); return 'Order set'; })}>Set order from member list</Btn>
      {x?.next && <div className="row gap"><input aria-label="Amount" type="number" placeholder={String(x.potThisMonth)} {...bind('amount', 'number')} /><Btn loading={busy} onClick={() => run(async () => { const r = await api('/merchant/billing/chama/payout', { method: 'POST', body: { amount: Number(f.amount || x.potThisMonth) } }); d.reload(); return `${r.member}: ${r.status}`; })}>Pay {x.next.name}</Btn></div>}
      <Msg msg={msg} />
    </Section>
  );
}

function Giving() {
  const { f, msg, run, bind } = useForm({ phone: '', year: String(new Date().getFullYear()) });
  const [r, setR] = useState(null);
  return (
    <Section title="Giving / contribution statement">
      <div className="row gap"><input aria-label="Phone" inputMode="tel" placeholder="Member phone" {...bind('phone')} /><input aria-label="Year" type="number" style={{ width: 90 }} {...bind('year', 'number')} />
        <Btn onClick={() => run(async () => { setR(await api(`/merchant/billing/giving/${encodeURIComponent(f.phone)}?year=${f.year}`)); })}>Show</Btn></div>
      {r && <div className="card statement"><b>{r.merchant} — {r.year}</b><div className="small">{r.phone}</div>
        <table className="table"><tbody>{r.rows.map((x, k) => <tr key={k}><td>{fmtDate(x.completed_at)}</td><td>{x.fund}</td><td className="num">{kes(x.paid_amount)}</td></tr>)}</tbody>
          <tfoot><tr><td colSpan={2}><b>Total</b></td><td className="num"><b>{kes(r.total)}</b></td></tr></tfoot></table>
        <Btn variant="ghost" className="no-print" onClick={() => window.print()}>Print</Btn></div>}
      <Msg msg={msg} />
      <Link className="small link" to="/merchant">Back</Link>
    </Section>
  );
}


