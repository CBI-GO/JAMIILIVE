import { useState } from 'react';
import { api, kes, fmtDate, fmtTime } from '../../api.js';
import { Alert, Btn, Field, useAsync } from '../../components/ui.jsx';

/** Event tools on a collection: live gates, guest tickets, promo codes, waitlist, revenue shares, cancel & refund. */
export default function EventTools({ session, canManage, isOwner, onChange }) {
  const [tab, setTab] = useState('gates');
  const tabs = ['gates', canManage && 'guests', canManage && 'promos', 'waitlist', session.splits?.length && 'shares', isOwner && 'cancel'].filter(Boolean);
  return (
    <div className="card stack">
      <b>Event tools</b>
      <div className="tabs scroll">{tabs.map((x) => <button key={x} className={tab === x ? 'on' : ''} onClick={() => setTab(x)}>{x}</button>)}</div>
      {tab === 'gates' && <Gates id={session.id} />}
      {tab === 'guests' && <Guests session={session} />}
      {tab === 'promos' && <Promos id={session.id} />}
      {tab === 'waitlist' && <Waitlist id={session.id} canManage={canManage} />}
      {tab === 'shares' && <Shares id={session.id} />}
      {tab === 'cancel' && <Cancel session={session} onChange={onChange} />}
    </div>
  );
}

function Gates({ id }) {
  const d = useAsync(() => api(`/merchant/sessions/${id}/gates`), [id]);
  const g = d.data;
  if (!g) return null;
  return (
    <div className="stack">
      <div className="stats-row">
        <div className="stat stat-ok"><div className="stat-value">{g.inside}</div><div className="stat-label">Inside now</div></div>
        <div className="stat"><div className="stat-value">{g.arrived}</div><div className="stat-label">Arrived</div></div>
        <div className="stat"><div className="stat-value">{g.valid}</div><div className="stat-label">Tickets</div></div>
      </div>
      {g.gates.map((x) => <div key={x.gate} className="row-between small"><span>{x.gate}</span><span>{x.ins} in · {x.outs} out · last {fmtTime(x.last_at)}</span></div>)}
      <button className="link" onClick={d.reload}>Refresh</button>
    </div>
  );
}

function Guests({ session }) {
  const [text, setText] = useState('');
  const [itemId, setItemId] = useState(session.items?.[0]?.id || '');
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setMsg({});
    const guests = text.split(/\n|,/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = l.match(/^(.*?)(\+?\d[\d\s]{8,})$/);
      return m ? { name: m[1].trim() || undefined, phone: m[2].replace(/\s/g, '') } : { phone: l };
    });
    try { const r = await api(`/merchant/sessions/${session.id}/comps`, { method: 'POST', body: { guests, itemId: itemId || undefined } }); setMsg({ ok: `Sent ${r.issued.length} guest ticket(s)` }); setText(''); }
    catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  return (
    <form className="stack" onSubmit={send}>
      <span className="muted small">Free tickets for VIPs, press and sponsors. One guest per line: "Name 0712345678". Each gets a WhatsApp message; their Jamii QR is the ticket.</span>
      {session.items?.length > 0 && <select value={itemId} onChange={(e) => setItemId(e.target.value)}>{session.items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</select>}
      <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder={'Jane Wanjiku 0712345678\nBrian 0722111222'} required />
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <Btn loading={busy} type="submit">Send guest tickets</Btn>
    </form>
  );
}

function Promos({ id }) {
  const d = useAsync(() => api(`/merchant/sessions/${id}/promos`), [id]);
  const [f, setF] = useState({ code: '', percentOff: '', amountOff: '', maxUses: '' });
  const [err, setErr] = useState('');
  const add = async (e) => {
    e.preventDefault(); setErr('');
    try {
      await api(`/merchant/sessions/${id}/promos`, { method: 'POST', body: { code: f.code, percentOff: Number(f.percentOff) || undefined, amountOff: Number(f.amountOff) || undefined, maxUses: Number(f.maxUses) || undefined } });
      setF({ code: '', percentOff: '', amountOff: '', maxUses: '' }); d.reload();
    } catch (e2) { setErr(e2.message); }
  };
  const toggle = async (pid) => { await api(`/merchant/sessions/${id}/promos/${pid}/toggle`, { method: 'POST' }); d.reload(); };
  return (
    <div className="stack">
      {(d.data?.promos || []).map((p) => (
        <div key={p.id} className="row-between small">
          <span><b>{p.code}</b> · {p.percent_off ? `${p.percent_off}%` : kes(p.amount_off)} off · {p.uses}{p.max_uses ? `/${p.max_uses}` : ''} used</span>
          <button className="link" onClick={() => toggle(p.id)}>{p.active ? 'Disable' : 'Enable'}</button>
        </div>
      ))}
      <form className="stack" onSubmit={add}>
        <div className="item-extra">
          <input placeholder="CODE" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} required />
          <input placeholder="% off" type="number" value={f.percentOff} onChange={(e) => setF({ ...f, percentOff: e.target.value })} />
          <input placeholder="KES off" type="number" value={f.amountOff} onChange={(e) => setF({ ...f, amountOff: e.target.value })} />
        </div>
        <Field label="Max uses (optional)"><input type="number" value={f.maxUses} onChange={(e) => setF({ ...f, maxUses: e.target.value })} /></Field>
        <Alert>{err}</Alert>
        <Btn type="submit" variant="ghost">Add promo code</Btn>
      </form>
      <span className="muted small">Promo codes work on the online sale page.</span>
    </div>
  );
}

function Waitlist({ id, canManage }) {
  const d = useAsync(() => api(`/merchant/sessions/${id}/waitlist`), [id]);
  const [msg, setMsg] = useState('');
  const notify = async () => { const r = await api(`/merchant/sessions/${id}/waitlist/notify`, { method: 'POST' }); setMsg(`Sent to ${r.notified}`); d.reload(); };
  const list = d.data?.waitlist || [];
  return (
    <div className="stack">
      <span className="small">{list.length} waiting · {list.filter((w) => !w.notified_at).length} not yet told</span>
      {list.slice(0, 20).map((w, i) => <div key={i} className="row-between small"><span>{w.name || '—'} ×{w.qty}</span><span className="muted">{w.notified_at ? `told ${fmtDate(w.notified_at)}` : fmtDate(w.created_at)}</span></div>)}
      {canManage && <span className="muted small">Raise capacity or release seats, then tell the waiting list by WhatsApp.</span>}
      {canManage && <Btn variant="ghost" onClick={notify} disabled={!list.some((w) => !w.notified_at)}>WhatsApp the waiting list</Btn>}
      {msg && <span className="small">{msg}</span>}
    </div>
  );
}

function Shares({ id }) {
  const d = useAsync(() => api(`/merchant/sessions/${id}/splits`), [id]);
  return (
    <div className="stack">
      {(d.data?.splits || []).map((x, i) => <div key={i} className="row-between small"><span>{x.name} · {x.percent}%</span><span className="muted">{x.account}</span></div>)}
      <b className="small">Ledger</b>
      {(d.data?.ledger || []).map((x, i) => <div key={i} className="row-between small"><span>{x.party_name} · {x.status}</span><span>{kes(x.amount)} ({x.payments})</span></div>)}
      <span className="muted small">"due" is paid automatically every night at 10pm. "manual" means you collect directly into your own Jamii Wallet, so pay these shares yourself.</span>
    </div>
  );
}

function Cancel({ session, onChange }) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [msg, setMsg] = useState({});
  const go = async (e) => {
    e.preventDefault(); setMsg({});
    try { const r = await api(`/merchant/sessions/${session.id}/cancel`, { method: 'POST', body: { reason, confirm: typed } }); setMsg({ ok: `Cancelled. Refunding ${r.refunds} payment(s) to M-Pesa in the background.` }); onChange?.(); }
    catch (e2) { setMsg({ err: e2.message }); }
  };
  if (session.cancelledAt) return <Alert kind="info">This event was cancelled on {fmtDate(session.cancelledAt)}.</Alert>;
  return (
    <form className="stack" onSubmit={go}>
      <Alert>Cancelling closes the event and refunds EVERY paid ticket to the buyer's M-Pesa. This can't be undone.</Alert>
      <Field label="Reason (sent to buyers)"><input value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>
      <Field label='Type CANCEL to confirm'><input value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())} /></Field>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <Btn variant="danger" type="submit" disabled={typed !== 'CANCEL' || !reason}>Cancel event & refund all</Btn>
    </form>
  );
}