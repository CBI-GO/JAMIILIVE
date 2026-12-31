import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import TapReader from '../../components/TapReader.jsx';
import { Alert, Btn, Page, feedback } from '../../components/ui.jsx';

const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full */ } },
};
const parseCode = (raw) => {
  const s = String(raw || '').trim();
  const m = s.replace(/\s/g, '').match(/^(?:JAMII:)?([ACD][A-Z0-9]{11})$/i) || s.match(/\/(?:q|n)\/([ACD][A-Z0-9]{11})/i);
  return m ? m[1].toUpperCase() : null;
};

/**
 * Gate check: scan a ticket holder's QR (or type a ticket no.).
 * IN / OUT for re-entry, a gate name for live counts, and OFFLINE mode for venues with no network:
 * download the ticket list, check locally, upload the scans later.
 */
export default function GateVerify() {
  const { id } = useParams();
  const [gate, setGate] = useState(() => store.get('tt_gate_name', ''));
  const [direction, setDirection] = useState('in');
  const [offline, setOffline] = useState(() => !!store.get(`tt_gate_list_${id}`, null) && store.get(`tt_gate_offline_${id}`, false));
  const [list, setList] = useState(() => store.get(`tt_gate_list_${id}`, null));
  const [queue, setQueue] = useState(() => store.get(`tt_gate_queue_${id}`, []));
  const [result, setResult] = useState(null);
  const [ticket, setTicket] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState({});

  useEffect(() => store.set('tt_gate_name', gate), [gate]);
  useEffect(() => store.set(`tt_gate_offline_${id}`, offline), [offline, id]);
  useEffect(() => store.set(`tt_gate_queue_${id}`, queue), [queue, id]);

  const download = async () => {
    setBusy(true); setMsg({});
    try {
      const r = await api(`/merchant/sessions/${id}/gate-list`);
      store.set(`tt_gate_list_${id}`, r); setList(r); setOffline(true);
      setMsg({ ok: `${r.tickets.length} tickets saved on this phone. You can now check tickets with no network.` });
    } catch (e) { setMsg({ err: e.message }); } finally { setBusy(false); }
  };
  const sync = async () => {
    if (!queue.length) return;
    setBusy(true); setMsg({});
    try {
      const r = await api(`/merchant/sessions/${id}/gate-sync`, { method: 'POST', body: { events: queue } });
      setQueue([]);
      setMsg({ ok: `Uploaded ${r.results.length} scans${r.conflicts.length ? ` · ${r.conflicts.length} conflict(s): ${r.conflicts.slice(0, 3).map((c) => `${c.ticketNo} ${c.reason}`).join('; ')}` : ''}` });
    } catch (e) { setMsg({ err: `Still offline? ${e.message}` }); } finally { setBusy(false); }
  };

  /** Offline check mirrors the server rules (re-entry, multi-day passes). */
  const checkLocal = (body) => {
    const today = new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
    const tickets = list.tickets;
    let cands;
    if (body.ticketNo) cands = tickets.filter((t) => t.ticket_no === body.ticketNo);
    else {
      const code = parseCode(body.qr || body.tap?.url || body.tap?.text);
      cands = code ? tickets.filter((t) => (t.codes || []).includes(code)) : [];
    }
    if (!cands.length) return { valid: false, reason: 'No ticket on this phone\'s list (list may be old — sync when online)' };
    const day = (t) => (t.last_entry_date ? String(t.last_entry_date).slice(0, 10) : null);
    const usable = (t) => !t.inside && (t.entries_used < t.entries_allowed || (list.session.allowReentry && day(t) === today));
    const t = direction === 'out' ? cands.find((x) => x.inside) : cands.find(usable);
    if (!t) return { valid: false, reason: direction === 'out' ? 'Not checked in' : `Already used${cands[0].inside ? ' (inside)' : ''}`, ticket: { ticketNo: cands[0].ticket_no, holderName: cands[0].holder } };
    if (direction === 'in') { if (day(t) !== today) t.entries_used += 1; t.last_entry_date = today; t.inside = true; } else t.inside = false;
    store.set(`tt_gate_list_${id}`, list);
    setQueue((q) => [...q, { ticketNo: t.ticket_no, direction, gate: gate || undefined, at: new Date().toISOString() }]);
    return { valid: true, direction, offline: true, ticket: { ticketNo: t.ticket_no, holderName: t.holder, label: t.label, seat: t.seat_label, entriesAllowed: t.entries_allowed, entriesUsed: t.entries_used } };
  };

  const check = async (body) => {
    setBusy(true);
    try {
      const r = offline ? checkLocal(body) : await api(`/merchant/sessions/${id}/redeem`, { method: 'POST', body: { ...body, direction, gate: gate || undefined } });
      feedback(r.valid); setResult(r);
    } catch (e) { feedback(false); setResult({ valid: false, reason: e.message }); }
    finally { setBusy(false); }
  };

  const tk = result?.ticket;
  return (
    <Page title="Gate check" back={`/merchant/sessions/${id}`} nav={false}>
      <div className="row gap">
        <input className="grow" placeholder="Gate name (e.g. Gate A)" value={gate} onChange={(e) => setGate(e.target.value)} />
        <div className="tabs" style={{ flex: 'none' }}>
          <button className={direction === 'in' ? 'on' : ''} onClick={() => setDirection('in')}>IN</button>
          <button className={direction === 'out' ? 'on' : ''} onClick={() => setDirection('out')}>OUT</button>
        </div>
      </div>
      <div className="row-between card small">
        <label className="check"><input type="checkbox" checked={offline} disabled={!list} onChange={(e) => setOffline(e.target.checked)} /><span>Offline mode{list ? ` · list from ${fmtDate(list.downloadedAt)}` : ''}</span></label>
        <button className="link" onClick={download} disabled={busy}>{list ? 'Refresh list' : 'Download list'}</button>
      </div>
      {queue.length > 0 && <Alert kind="info">{queue.length} offline scan(s) waiting. <button className="link" onClick={sync}>Upload now</button></Alert>}
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>

      <TapReader onTap={(payload) => check(payload)} paused={busy || !!result} hint="Hold the customer's sticker to the phone" />
      {result && (
        <div className={`verdict ${result.valid ? 'verdict-ok' : 'verdict-bad'}`}>
          <div className="verdict-icon">{result.valid ? (result.direction === 'out' ? '↩' : '✓') : '✕'}</div>
          <div className="verdict-text">
            <b>{result.valid ? (result.direction === 'out' ? 'OUT — may come back' : 'VALID — let in') : 'NOT VALID'}</b>
            {tk && <span>{tk.holderName} · {tk.ticketNo}{tk.label ? ` · ${tk.label}` : ''}</span>}
            {tk?.seat && <span className="seat-big">Seat {tk.seat}</span>}
            {result.reason && <span>{result.reason}</span>}
            {result.valid && tk?.entriesAllowed > 1 && <span className="small">Pass: day {tk.entriesUsed} of {tk.entriesAllowed}</span>}
            {result.valid && result.checkId && <b className="pill pill-bad">18+ — check ID</b>}
            {result.valid && result.ticketsLeft > 0 && <span className="small">{result.ticketsLeft} more ticket(s) on this QR — scan again for each person</span>}
            {result.offline && <span className="small">Checked offline</span>}
          </div>
        </div>
      )}
      {result && <Btn className="btn-lg" onClick={() => setResult(null)}>Scan next</Btn>}
      <form className="row gap" onSubmit={(e) => { e.preventDefault(); if (ticket) check({ ticketNo: ticket }); }}>
        <input className="grow" placeholder="Or type ticket no. e.g. GP-0012" value={ticket} onChange={(e) => setTicket(e.target.value.toUpperCase())} />
        <Btn type="submit" loading={busy} variant="ghost">Check</Btn>
      </form>
    </Page>
  );
}
