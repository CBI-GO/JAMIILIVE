/** v4 safety, privacy & accessibility: freeze, trusted contact, disputes, app lock, read aloud, large text, dark mode,
 *  download / delete my data, statements and receipt search. */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, downloadFile, kes, fmtDate } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';
import { getPrefs, setPrefs, enableLock, disableLock, lockSupported, speak } from '../../prefs.js';

export default function Safety() {
  const d = useAsync(() => api('/me/overview'), []);
  const { logout } = useAuth();
  const [p, setP] = useState(getPrefs());
  const [msg, setMsg] = useState({});
  const [code, setCode] = useState('');
  const [dev, setDev] = useState('');
  const [trusted, setTrusted] = useState('');
  const run = async (fn) => { setMsg({}); try { setMsg({ ok: (await fn()) || 'Done' }); } catch (e) { setMsg({ err: e.message }); } };
  const pref = (k, v) => setP(setPrefs({ [k]: v }));
  const frozen = d.data?.frozen;
  const disputes = useAsync(() => api('/me/disputes'), []);
  return (
    <Page title="Safety & privacy" back="/settings">
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>

      <div className="card stack">
        <b>{frozen ? '🔒 Account frozen' : 'Lost your phone or card?'}</b>
        <p className="small">{frozen ? 'No payments can go through. To unfreeze, we send a code to your number.' : 'Freeze stops every prompt, card and wallet payment at once. You can also ask any Jamii agent.'}</p>
        {!frozen ? <Btn variant="danger" onClick={() => run(async () => { await api('/me/freeze', { method: 'POST', body: { frozen: true } }); d.reload(); return 'Frozen'; })}>Freeze my account</Btn> : (
          <>
            <Btn variant="ghost" onClick={() => run(async () => { const r = await api('/me/freeze/otp', { method: 'POST' }); if (r.devCode) setDev(r.devCode); return 'Code sent by WhatsApp'; })}>Send unfreeze code</Btn>
            {dev && <span className="muted small">Test code: {dev}</span>}
            <div className="row gap"><input aria-label="Code" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code" /><Btn onClick={() => run(async () => { await api('/me/freeze', { method: 'POST', body: { frozen: false, code } }); d.reload(); return 'Unfrozen'; })}>Unfreeze</Btn></div>
          </>
        )}
      </div>

      <div className="card stack">
        <b>Trusted contact</b>
        <p className="small">A family member gets a WhatsApp message every time you pay. Good for elderly parents or teens.{d.data?.trustedPhone ? ` Now: ${d.data.trustedPhone}` : ''}</p>
        <div className="row gap"><input aria-label="Trusted phone" inputMode="tel" placeholder="0712 345 678" value={trusted} onChange={(e) => setTrusted(e.target.value)} />
          <Btn onClick={() => run(async () => { await api('/me/trusted', { method: 'POST', body: { phone: trusted || null } }); d.reload(); return trusted ? 'Saved' : 'Removed'; })}>{trusted ? 'Save' : 'Remove'}</Btn></div>
      </div>

      <div className="card stack">
        <b>Phone lock</b>
        <label className="check"><input type="checkbox" checked={!!p.lock} disabled={!lockSupported()} onChange={(e) => run(async () => { if (e.target.checked) await enableLock(); else disableLock(); setP(getPrefs()); return e.target.checked ? 'Jamii now asks for your fingerprint / face / phone PIN' : 'Lock off'; })} /> <span>Ask for fingerprint or face when Jamii opens</span></label>
        {!lockSupported() && <span className="muted small">This phone's browser can't do this. The installed app can.</span>}
      </div>

      <div className="card stack">
        <b>Easier to use</b>
        <label className="check"><input type="checkbox" checked={!!p.readAloud} onChange={(e) => { pref('readAloud', e.target.checked); if (e.target.checked) setTimeout(() => speak('Read aloud is on. Paid. 500 shillings.'), 50); }} /> <span>Read amounts aloud (good for low vision)</span></label>
        <label className="check"><input type="checkbox" checked={!!p.largeText} onChange={(e) => pref('largeText', e.target.checked)} /> <span>Large text</span></label>
        <Field label="Dark mode"><select value={p.dark} onChange={(e) => pref('dark', e.target.value)}><option value="system">Same as my phone</option><option value="on">On</option><option value="off">Off</option></select></Field>
      </div>

      <div className="card stack">
        <b>Complaints</b>
        <p className="small">Raise a complaint from any receipt in Activity. The business has 3 days to answer, then Jamii support steps in.</p>
        <div className="list">{(disputes.data?.items || []).map((x) => <div key={x.id} className="list-row"><div><div className="small">{x.business_name}: {x.message}</div>{x.response && <div className="small muted">Reply: {x.response}</div>}</div><span className="pill">{x.status}</span></div>)}</div>
      </div>

      <div className="card stack">
        <b>Statements & receipts</b>
        <Link className="btn btn-ghost" to="/account-security">Change phone number · two-step login</Link>
        <Link className="btn btn-ghost" to="/statement">Monthly statement & receipt search</Link>
      </div>

      <div className="card stack">
        <b>Your data</b>
        <p className="small">Under Kenya's Data Protection Act you can download everything we hold about you, or delete your account. Payment records are kept for 7 years by law but your name is removed.</p>
        <Btn variant="ghost" onClick={() => run(async () => { await downloadFile('/me/export', 'jamii-my-data.json'); return 'Downloaded'; })}>Download my data</Btn>
        <DeleteAccount onDeleted={logout} />
      </div>
    </Page>
  );
}

function DeleteAccount({ onDeleted }) {
  const [step, setStep] = useState(0);
  const [code, setCode] = useState('');
  const [dev, setDev] = useState('');
  const [err, setErr] = useState('');
  if (!step) return <Btn variant="danger" onClick={async () => { setErr(''); try { const r = await api('/me/delete/otp', { method: 'POST' }); if (r.devCode) setDev(r.devCode); setStep(1); } catch (e) { setErr(e.message); } }}>Delete my account…{err && ` (${err})`}</Btn>;
  return (
    <div className="stack">
      <Alert>This can't be undone. Enter the code we sent you.</Alert>
      {dev && <span className="muted small">Test code: {dev}</span>}
      <input aria-label="Code" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} />
      <Alert>{err}</Alert>
      <Btn variant="danger" onClick={async () => { try { await api('/me/delete', { method: 'POST', body: { code } }); onDeleted(); } catch (e) { setErr(e.message); } }}>Delete forever</Btn>
    </div>
  );
}

/** /statement: monthly statement (printable) + receipt search */
export function Statement() {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const s = useAsync(() => api(`/me/statement?month=${month}`), [month]);
  const [q, setQ] = useState({ q: '', from: '', to: '' });
  const [found, setFound] = useState(null);
  const search = async (e) => { e.preventDefault(); const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v)); setFound((await api(`/me/search?${p}`)).items); };
  const x = s.data;
  return (
    <Page title="Statement" back="/safety">
      <div className="row gap no-print"><input aria-label="Month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /><Btn variant="ghost" onClick={() => window.print()}>Print / save PDF</Btn></div>
      {x && (
        <div className="card statement">
          <div className="row between"><div><b>jamii</b> statement</div><div className="small">{x.month}</div></div>
          <div className="small">{x.name} · {x.phone}</div>
          <table className="table"><thead><tr><th>Date</th><th>Paid to</th><th>Ref</th><th className="num">Amount</th></tr></thead>
            <tbody>{x.rows.map((r, k) => <tr key={k}><td>{fmtDate(r.completed_at)}</td><td>{r.business_name}<div className="muted small">{r.session}</div></td><td className="small">{r.transaction_code || r.ticket_no}</td><td className="num">{kes(r.paid_amount || r.amount)}</td></tr>)}</tbody>
            <tfoot><tr><td colSpan={3}><b>Total</b></td><td className="num"><b>{kes(x.total)}</b></td></tr></tfoot></table>
          <div className="small">{Object.entries(x.byCategory).map(([c, v]) => `${c}: ${kes(v)}`).join(' · ')}</div>
        </div>
      )}
      <form className="card stack no-print" onSubmit={search}>
        <b>Find a receipt</b>
        <input aria-label="Search" placeholder="Shop, event, M-Pesa code or ticket" value={q.q} onChange={(e) => setQ({ ...q, q: e.target.value })} />
        <div className="row gap"><input aria-label="From" type="date" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value })} /><input aria-label="To" type="date" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value })} /></div>
        <Btn type="submit">Search</Btn>
        {found && <div className="list">{found.map((r) => <div key={r.id} className="list-row"><div><div>{r.business_name}</div><div className="muted small">{fmtDate(r.created_at)} · {r.transaction_code || r.ticket_no || ''}</div></div><span>{kes(r.amount)} <span className="pill">{r.status}</span></span></div>)}{!found.length && <p className="muted">Nothing found.</p>}</div>}
      </form>
    </Page>
  );
}