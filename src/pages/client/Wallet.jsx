/** v4 customer money tools: points, vouchers, gift a voucher, ask a friend to pay, split a bill, budgets,
 *  festival credit, and (when switched on) the Jamii Wallet with no-PIN small payments and round-up savings. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, kes, fmtDate } from '../../api.js';
import PayStatus from '../../components/PayStatus.jsx';
import { Alert, Btn, Field, Page, Stat, useAsync } from '../../components/ui.jsx';
import Icon from '../../components/Icon.jsx';

function Section({ title, children, open = false }) {
  return <details className="card" open={open}><summary><b>{title}</b></summary><div className="stack" style={{ marginTop: 12 }}>{children}</div></details>;
}
function useForm(init) {
  const [f, setF] = useState(init);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setMsg({}); try { const r = await fn(); setMsg({ ok: r || 'Done' }); } catch (e) { setMsg({ err: e.message }); } finally { setBusy(false); } };
  const bind = (k, type = 'text') => ({ value: f[k], type, onChange: (e) => setF({ ...f, [k]: e.target.value }) });
  return { f, setF, msg, busy, run, bind };
}

export default function Wallet() {
  const d = useAsync(() => api('/me/overview'), []);
  const o = d.data;
  return (
    <Page title="Wallet" subtitle="Money · points · vouchers">
      <nav className="wallet-hub" aria-label="Wallet">
        <Link to="/wallet"><span className="wh-ico tone-teal"><Icon name="wallet" size={22} /></span>Jamii Wallet</Link>
        <Link to="/activity"><span className="wh-ico tone-blue"><Icon name="receipt" size={22} /></span>Receipts</Link>
        <Link to="/bills"><span className="wh-ico tone-amber"><Icon name="bolt" size={22} /></span>Pay bills</Link>
        <Link to="/family"><span className="wh-ico tone-pink"><Icon name="family" size={22} /></span>Pay-for-me</Link>
      </nav>
      {d.error && <Alert>{d.error}</Alert>}
      {o && (
        <div className="stack">
          <div className="stats">
            <Stat label="Points" value={o.wallet.points} />
            {o.walletEnabled && <Stat label="Wallet" value={kes(o.wallet.balance)} />}
            {o.walletEnabled && <Stat label="Savings" value={kes(o.wallet.savings)} tone="ok" />}
          </div>
          {o.frozen && <Alert>Your account is frozen. No payments will go through. Unfreeze it in Safety & privacy.</Alert>}
          <Points points={o.wallet.points} onDone={d.reload} />
          {o.vouchers.length > 0 && <div className="card list"><b>Your vouchers</b>{o.vouchers.map((v) => <div key={v.code} className="list-row"><span>{v.code}<span className="muted small"> · {v.business_name || 'Any shop accepting points'}</span></span><b>{kes(v.balance)}</b></div>)}<span className="muted small">Give the code at the till, or type it on the pay page.</span></div>}
          {o.credits.length > 0 && <div className="card list"><b>Event credit</b>{o.credits.map((c, k) => <div key={k} className="list-row"><span>{c.business_name}</span><b>{kes(c.balance)}</b></div>)}</div>}
          <p className="muted small">Jamii never keeps your money. To pay from a balance, use your own Jamii Wallet: <Link className="link" to="/wallet">Wallet</Link>.</p>
          <Gift />
          <Ask />
          <Split />
          <Budgets />
        </div>
      )}
    </Page>
  );
}

function Points({ points, onDone }) {
  const { msg, busy, run } = useForm({});
  return (
    <Section title={`Jamii points · ${points}`}>
      <p className="small">You earn 1 point for every KES 100 you pay. 100 points = KES 10 off at shops that accept points.</p>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <Btn loading={busy} disabled={points < 100} onClick={() => run(async () => { const r = await api('/me/points/redeem', { method: 'POST', body: { points: Math.floor(points / 100) * 100 } }); onDone(); return `Voucher ${r.code} worth ${kes(r.value)}`; })}>Turn points into a voucher</Btn>
    </Section>
  );
}

function Gift() {
  const { f, msg, busy, run, bind } = useForm({ till: '', amount: '', phone: '', message: '' });
  const [pay, setPay] = useState(null);
  return (
    <Section title="Gift a voucher">
      {pay ? <PayStatus pay={pay} onRetry={() => setPay(null)} successExtra={<Alert kind="ok">We sent the voucher code to them by WhatsApp.</Alert>} /> : (
        <>
          <Field label="Shop's till code (on their Pay-me QR)"><input {...bind('till')} placeholder="M…" /></Field>
          <Field label="Amount"><input type="number" min={50} {...bind('amount', 'number')} /></Field>
          <Field label="Their phone"><input inputMode="tel" {...bind('phone')} /></Field>
          <Field label="Message (optional)"><input maxLength={100} {...bind('message')} /></Field>
          <Alert>{msg.err}</Alert>
          <Btn loading={busy} onClick={() => run(async () => { setPay(await api('/me/vouchers', { method: 'POST', body: { till: f.till, amount: Number(f.amount), recipientPhone: f.phone, message: f.message || undefined } })); })}>Pay & send gift</Btn>
        </>
      )}
    </Section>
  );
}

function Ask() {
  const { f, msg, busy, run, bind } = useForm({ phone: '', amount: '', note: '' });
  const list = useAsync(() => api('/me/requests'), []);
  return (
    <Section title="Ask someone to pay you">
      <p className="small">They get a WhatsApp message with a link. If they pay, the money goes straight into your own Jamii Wallet.</p>
      <Field label="Their phone"><input inputMode="tel" {...bind('phone')} /></Field>
      <Field label="Amount"><input type="number" min={10} {...bind('amount', 'number')} /></Field>
      <Field label="What for?"><input maxLength={80} {...bind('note')} placeholder="e.g. School trip money" /></Field>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <Btn loading={busy} onClick={() => run(async () => { await api('/me/requests', { method: 'POST', body: { phone: f.phone, amount: Number(f.amount), note: f.note || undefined } }); list.reload(); return 'Request sent'; })}>Send request</Btn>
      <div className="list">{(list.data?.items || []).map((r) => <div key={r.code} className="list-row"><span className="small">{r.payer_phone} · {r.note || ''}</span><span>{kes(r.amount)} <span className={`pill ${r.status === 'paid' ? 'pill-ok' : ''}`}>{r.status}</span></span></div>)}</div>
    </Section>
  );
}

function Split() {
  const { f, setF, msg, busy, run, bind } = useForm({ till: '', total: '', phones: ['', ''], note: '' });
  const [res, setRes] = useState(null);
  const watch = useAsync(() => (res ? api(`/me/split/${res.group}`) : Promise.resolve(null)), [res?.group]);
  return (
    <Section title="Split the bill">
      <Field label="Shop's till code"><input {...bind('till')} /></Field>
      <Field label="Total bill"><input type="number" {...bind('total', 'number')} /></Field>
      {f.phones.map((p, k) => <Field key={k} label={`Person ${k + 1} phone${k === 0 ? ' (you)' : ''}`}><input inputMode="tel" value={p} onChange={(e) => setF({ ...f, phones: f.phones.map((x, j) => (j === k ? e.target.value : x)) })} /></Field>)}
      {f.phones.length < 10 && <Btn variant="ghost" onClick={() => setF({ ...f, phones: [...f.phones, ''] })}>+ Add person</Btn>}
      {f.total && <p className="small">Each pays {kes(Math.ceil((Number(f.total) / f.phones.length) * 100) / 100)}</p>}
      <Alert>{msg.err}</Alert>
      <Btn loading={busy} onClick={() => run(async () => { setRes(await api('/me/split', { method: 'POST', body: { till: f.till, total: Number(f.total), phones: f.phones.filter(Boolean), note: f.note || undefined } })); })}>Send prompts to everyone</Btn>
      {res && <div className="card list"><b>{watch.data?.paid ?? 0} of {res.prompts.length} paid</b>{(watch.data?.prompts || res.prompts).map((p, k) => <div key={k} className="list-row"><span>{p.phone}</span><span className={`pill ${p.status === 'SUCCESS' ? 'pill-ok' : p.status === 'FAILED' ? 'pill-bad' : ''}`}>{p.status}</span></div>)}<Btn variant="ghost" onClick={watch.reload}>Refresh</Btn></div>}
    </Section>
  );
}

function Budgets() {
  const list = useAsync(() => api('/me/budgets'), []);
  const { f, msg, busy, run, bind } = useForm({ category: 'Food', limit: '' });
  return (
    <Section title="Monthly budgets">
      <p className="small">We WhatsApp you when you reach 80% of a budget.</p>
      {(list.data?.items || []).map((b) => {
        const pct = Math.min(100, Math.round((Number(b.spent) / Number(b.monthly_limit)) * 100));
        return <div key={b.category}><div className="row between small"><span>{b.category}</span><span>{kes(b.spent)} / {kes(b.monthly_limit)}</span></div><div className={`progress ${pct >= 80 ? 'warn' : ''}`}><span style={{ width: `${pct}%` }} /></div></div>;
      })}
      <div className="row gap">
        <select aria-label="Category" {...bind('category')}>{['Food', 'Transport', 'Fuel', 'School', 'Health', 'Entertainment', 'Shopping', 'Bills'].map((c) => <option key={c}>{c}</option>)}</select>
        <input aria-label="Monthly limit" type="number" placeholder="Limit" {...bind('limit', 'number')} />
        <Btn loading={busy} onClick={() => run(async () => { await api('/me/budgets', { method: 'POST', body: { category: f.category, monthlyLimit: Number(f.limit || 0) } }); list.reload(); return 'Saved'; })}>Set</Btn>
      </div>
      <span className="muted small">Budgets match the shop's category. Set 0 to remove.</span>
      <Alert>{msg.err}</Alert>
    </Section>
  );
}