/** Admin: are Olefi and WhatsApp working, does the Jamii Wallet book add up, who paid what, the exact messages, and ID papers and names to check. */
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { api, downloadFile, fmtDate, kes } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import MoneyList from '../../components/Money.jsx';
import { ReceiptCard } from '../Receipt.jsx';
import { Alert, Btn, Field, Page, Stat, useAsync } from '../../components/ui.jsx';

const MODE = { test: 'No Olefi keys yet. Every payment is a pretend one.', sandbox: 'Connected to the Olefi sandbox. No real money moves.', live: 'Live. Real money moves.' };
const TYPES = [['', 'All'], ['payment', 'Payments'], ['topup', 'Deposits'], ['received', 'Received'], ['send', 'Sent'], ['bill', 'Bills'], ['refund', 'Refunds'], ['unmatched', 'Not matched']];
const pretty = (t) => { try { return JSON.stringify(JSON.parse(t), null, 2); } catch { return t; } };
function Copy({ text, label }) { const [ok, setOk] = useState(false); return <Btn variant="ghost" onClick={async () => { try { await navigator.clipboard.writeText(text); setOk(true); setTimeout(() => setOk(false), 2000); } catch { /* select by hand */ } }}>{ok ? 'Copied' : label}</Btn>; }
const Step = ({ ok, title, children }) => <li className={ok === true ? 'ok' : ok === false ? 'no' : ''}><span aria-hidden="true">{ok === true ? '✓' : ok === false ? '✕' : '…'}</span><div><b>{title}</b><span className="small">{children}</span></div></li>;

function Setup({ h }) {
  const k = h.keys, [r, setR] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const test = async () => { setBusy(true); setErr(''); try { setR(await api('/admin/olefi/test', { method: 'POST', body: {} })); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <>
      <section className="card stack"><h3>Olefi</h3>
        <ul className="jamii-steps">
          <Step ok={k.url} title="OLEFI_URL">Olefi's address</Step><Step ok={k.clientId} title="OLEFI_CLIENT_ID">From Olefi</Step><Step ok={k.authKey} title="OLEFI_AUTH_KEY">From Olefi</Step><Step ok={k.accountCode} title="OLEFI_ACCOUNT_CODE">Jamii's one collection account</Step>
          <Step ok={k.payouts || undefined} title="OLEFI_PAYOUTS">{k.payouts ? 'Money can be taken out' : 'Taking money out is off until this is "on"'}</Step>
          <Step ok={h.last_message ? true : undefined} title="Messages">{h.last_message ? `The last one came ${fmtDate(h.last_message)}` : 'None yet'}</Step>
        </ul>
        <Field label="Olefi sends its answers to this address"><textarea readOnly rows={2} value={h.address} onFocus={(e) => e.target.select()} /></Field><Copy text={h.address} label="Copy address" />
      </section>
      <section className="card stack"><h3>WhatsApp (Reawap)</h3>
        <ul className="jamii-steps"><Step ok={h.whatsapp} title="REAWAP_API_KEY">{h.whatsapp ? 'Codes go by WhatsApp' : 'Codes show on the screen while testing'}</Step><Step ok={h.whatsapp_hook} title="REAWAP_WEBHOOK_SECRET">Tells us if a code arrived</Step><Step ok={h.app_url} title="APP_URL">For the links in messages</Step></ul>
        <Field label="Put this address in Reawap as the webhook"><textarea readOnly rows={2} value={h.whatsapp_address} onFocus={(e) => e.target.select()} /></Field><Copy text={h.whatsapp_address} label="Copy address" />
      </section>
      <section className="card stack"><h3>Test the connection</h3><p className="small">No money moves.</p>
        {r && <ul className="jamii-steps" aria-live="polite"><Step ok={r.olefi.ok} title="Olefi">{r.olefi.message}</Step><Step ok={r.whatsapp.ok} title="WhatsApp">{r.whatsapp.message}</Step></ul>}
        <Alert>{err}</Alert><Btn loading={busy} onClick={test}>Test now</Btn>
      </section>
    </>
  );
}
/** The Jamii Wallet book against the one Olefi account. */
function Book({ b, onCheck }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const go = async () => { setBusy(true); setErr(''); try { await api('/admin/olefi/check', { method: 'POST', body: {} }); await onCheck(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <section className="card stack"><h3>Jamii Wallets and the Olefi account</h3>
      {b ? <>
        {!b.ok && <Alert>The book does not add up. Stop payouts and call your developer.</Alert>}
        <div className="kv"><span>Must be in the Olefi account</span><b>{kes(b.at_olefi)}</b></div><div className="kv"><span>In people's and businesses' wallets</span><b>{kes(b.wallets)}</b></div><div className="kv"><span>Held for orders</span><b>{kes(b.held)}</b></div><div className="kv"><span>On its way out</span><b>{kes(b.on_the_way)}</b></div><div className="kv"><span>Not matched</span><b>{kes(b.unknown)}</b></div>
        <p className="small muted">Counted {fmtDate(b.at)}. Compare the first line with the balance in your Olefi account.</p></> : <p className="small muted">Not counted yet. It is counted every night.</p>}
      <Alert>{err}</Alert><Btn variant="ghost" loading={busy} onClick={go}>Count now</Btn>
    </section>
  );
}
function Papers() {
  const d = useAsync(() => api('/admin/papers'), []), [why, setWhy] = useState({}), [err, setErr] = useState('');
  const act = async (k, ok) => { setErr(''); try { await api(`/admin/papers/${k.id}`, { method: 'POST', body: { ok, why: why[k.id] || undefined } }); d.reload(); } catch (e) { setErr(e.message); } };
  return <section className="stack"><p>Compare the face, the name and the ID number before you answer. A person’s photos are deleted after your answer. Business papers are kept.</p><Alert>{err || d.error}</Alert>{d.data && !d.data.items.length && <p className="muted">Nobody is waiting.</p>}
    {(d.data?.items || []).map((k) => <div key={k.id} className="card stack"><div className="row-between"><b>{k.name}</b><span className="pill">{k.kind}</span></div><span className="small muted">{[k.phone, k.id_number && `ID ${k.id_number}`, fmtDate(k.at)].filter(Boolean).join(' · ')}</span>
      <div className="row gap wrap">{k.files.map((f) => <a key={f.label} href={f.url} target="_blank" rel="noreferrer" className="stack center small">{f.type.startsWith('image/') ? <img src={f.url} alt={f.label} style={{ width: 120, height: 90, objectFit: 'cover', borderRadius: 10 }} /> : <Icon name="doc" size={40} />}{f.label}</a>)}</div>
      <input aria-label="Reason, if you refuse" placeholder="Reason, if you refuse" value={why[k.id] || ''} onChange={(e) => setWhy({ ...why, [k.id]: e.target.value })} /><div className="row gap"><Btn onClick={() => act(k, true)}>Approve</Btn><Btn variant="ghost" onClick={() => act(k, false)}>Refuse</Btn></div></div>)}</section>;
}
function Names() {
  const d = useAsync(() => api('/admin/names'), []), [edit, setEdit] = useState({}), [err, setErr] = useState('');
  const act = async (u, ok) => { setErr(''); try { await api(`/admin/names/${u.id}`, { method: 'POST', body: { ok, name: edit[u.id] ?? u.name } }); d.reload(); } catch (e) { setErr(e.message); } };
  return <section className="stack"><p>These people typed their name themselves. Check it with their ID before you approve.</p><Alert>{err}</Alert>{d.data && !d.data.items.length && <p className="muted">Nobody is waiting.</p>}
    {(d.data?.items || []).map((u) => <div key={u.id} className="card stack"><span className="small muted">{u.phone}{u.username ? ` · ${u.username}` : ''} · {fmtDate(u.created_at)}</span><input aria-label="Full name" value={edit[u.id] ?? u.name} onChange={(e) => setEdit({ ...edit, [u.id]: e.target.value })} /><div className="row gap"><Btn onClick={() => act(u, true)}>Approve</Btn><Btn variant="ghost" onClick={() => act(u, false)}>Reject</Btn></div></div>)}</section>;
}
export default function Olefi() {
  const [sp, setSp] = useSearchParams(), tab = sp.get('tab') || 'report', kind = sp.get('kind') || '', [q, setQ] = useState(''), [find, setFind] = useState(''), [n, setN] = useState(0), d = useAsync(() => api('/admin/olefi'), [n]), h = d.data, [err, setErr] = useState('');
  const set = (o) => setSp({ ...(tab !== 'report' ? { tab } : {}), ...(kind ? { kind } : {}), ...o }, { replace: true }), qs = new URLSearchParams({ ...(kind ? { kind } : {}), ...(find ? { q: find } : {}) }).toString();
  return (
    <Page title="Jamii Pay" subtitle="Money report" back="/admin">
      {d.error && <Alert>{d.error}</Alert>}
      {h && <Alert kind="info">{MODE[h.mode]}</Alert>}
      <div className="tabs scroll" role="tablist">{[['report', 'Report'], ['book', 'Wallets'], ['papers', 'ID papers'], ['connect', 'Connect and test'], ['names', `Names to check${h?.names ? ` (${h.names})` : ''}`]].map(([k, v]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setSp(k === 'report' ? {} : { tab: k }, { replace: true })}>{v}</button>)}</div>
      {tab === 'connect' && h && <Setup h={h} />}
      {tab === 'book' && h && <Book b={h.book} onCheck={async () => { await new Promise((ok) => setTimeout(ok, 1500)); setN((x) => x + 1); }} />}
      {tab === 'papers' && <Papers />}
      {tab === 'names' && <Names />}
      {tab === 'report' && h && <>
        <div className="stats-row"><Stat label="Paid in today" value={kes(h.today.in)} tone="ok" /><Stat label="Sent out today" value={kes(h.today.out)} /><Stat label="Not paid today" value={h.today.failed} /><Stat label="Paid, no name" value={h.today.no_name} /></div>
        {h.unmatched > 0 && <button type="button" className="alert alert-info as-btn" onClick={() => set({ kind: 'unmatched' })}>{h.unmatched} payments came in that Jamii did not ask for. Look at them.</button>}
        <form className="row gap" onSubmit={(e) => { e.preventDefault(); setFind(q.trim()); }}><div className="search-row with-ico grow"><Icon name="search" size={18} /><input type="search" placeholder="Name, phone or code" aria-label="Find" value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setFind(''); }} /></div><Btn type="submit">Find</Btn></form>
        <div className="chips scroll">{TYPES.map(([k, v]) => <button key={v} type="button" aria-pressed={kind === k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setSp(k ? { kind: k } : {}, { replace: true })}>{v}</button>)}</div>
        <MoneyList path={`/admin/money${qs ? `?${qs}` : ''}`} admin link={(x) => `/admin/olefi/${x.id}`} refresh={n} empty="No money has moved yet." />
        <Alert>{err}</Alert><Btn variant="ghost" onClick={() => downloadFile(`/admin/money/csv${qs ? `?${qs}` : ''}`, 'jamii-money.csv').catch((e) => setErr(e.message))}>Download for Excel</Btn>
      </>}
    </Page>
  );
}
export function PayRecordOne() {
  const { id } = useParams(), d = useAsync(() => api(`/admin/money/${id}`), [id]), x = d.data;
  return <Page title="Transaction" back="/admin/olefi">{d.error && <Alert>{d.error}</Alert>}{x && <><ReceiptCard r={x.item} /><section className="stack"><h3>Messages from Olefi</h3>{!x.messages.length && <p className="muted">{x.item.mode === 'test' ? 'This was a test, so Olefi sent nothing.' : 'No message has arrived for this one.'}</p>}{x.messages.map((m) => <div key={m.id} className="card stack"><div className="row-between"><b>{m.kind}</b><span className="small muted">{fmtDate(m.at)}</span></div><pre className="raw">{pretty(m.text)}</pre><Copy text={pretty(m.text)} label="Copy message" /></div>)}</section></>}</Page>;
}