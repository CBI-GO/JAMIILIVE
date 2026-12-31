/** v4 event extras shown inside an event collection: directory listing, 18+, festival credit, season series,
 *  livestream codes, emergency WhatsApp, post-event survey, printable tickets. Also /merchant/sessions/:id/print. */
import { useParams } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import { Btn, Field, QrImage, useAsync } from '../../components/ui.jsx';
import { Section, useForm, Msg } from '../../components/kit.jsx';

export default function EventsPlus({ session: s, onChange }) {
  const series = useAsync(() => api('/merchant/events/series'), []);
  const set = useForm({});
  const save = (body, okText) => set.run(async () => { await api(`/merchant/events/${s.id}/settings`, { method: 'PATCH', body }); onChange?.(); return okText || 'Saved'; });
  const ser = useForm({ name: '', seasonPrice: '' });
  const em = useForm({ message: '', insideOnly: true });
  const stream = useForm({ url: s.streamUrl || '' });
  return (
    <Section title="More event tools">
      <label className="check"><input type="checkbox" checked={!!s.listed} onChange={(e) => save({ listed: e.target.checked })} /> <span>List on the Jamii events page (/events)</span></label>
      <label className="check"><input type="checkbox" checked={!!s.ageRestricted} onChange={(e) => save({ ageRestricted: e.target.checked })} /> <span>18+ event (buyers confirm age; gate staff see "check ID")</span></label>
      <label className="check"><input type="checkbox" checked={!!s.creditEnabled} onChange={(e) => save({ creditEnabled: e.target.checked })} /> <span>Festival credit: guests top up once, then pay at bars and stalls instantly</span></label>

      <Field label="Season / series">
        <select value={s.seriesId || ''} onChange={(e) => save({ seriesId: e.target.value || null })}><option value="">Not part of a season</option>{(series.data?.items || []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      </Field>
      <div className="row gap"><input aria-label="New series name" placeholder="New season name" {...ser.bind('name')} /><input aria-label="Season price" type="number" placeholder="Season price" {...ser.bind('seasonPrice', 'number')} style={{ width: 110 }} />
        <Btn variant="ghost" onClick={() => ser.run(async () => { await api('/merchant/events/series', { method: 'POST', body: { name: ser.f.name, seasonPrice: Number(ser.f.seasonPrice) } }); series.reload(); })}>Add</Btn></div>
      {(series.data?.items || []).filter((x) => x.id === s.seriesId).map((x) => <a key={x.id} className="link small" href={`/p/season-ticket/${x.id}`} target="_blank" rel="noreferrer">Season ticket page ({x.holders} holders)</a>)}
      <Msg msg={ser.msg} />

      <b>Livestream</b>
      <div className="row gap"><input aria-label="Stream link" placeholder="https://… (YouTube unlisted, Vimeo…)" {...stream.bind('url')} />
        <Btn variant="ghost" onClick={() => stream.run(async () => { await api(`/merchant/events/${s.id}/settings`, { method: 'PATCH', body: { streamUrl: stream.f.url || null } }); const r = await api(`/merchant/events/${s.id}/stream-codes`, { method: 'POST' }); return `Sent ${r.sent} personal watch links`; })}>Send codes</Btn></div>
      <Msg msg={stream.msg} />

      <b>Emergency WhatsApp</b>
      <textarea rows={2} maxLength={300} placeholder="e.g. Heavy rain: please use Gate B. Event continues." {...em.bind('message')} />
      <label className="check"><input type="checkbox" {...em.bind('insideOnly', 'checkbox')} /> Only people inside now</label>
      <Btn variant="danger" onClick={() => em.run(async () => { if (!confirm('Send to everyone?')) return 'Cancelled'; const r = await api(`/merchant/events/${s.id}/emergency`, { method: 'POST', body: { message: em.f.message, insideOnly: em.f.insideOnly } }); return `Sent to ${r.sent}`; })}>Send urgent WhatsApp</Btn>
      <Msg msg={em.msg} />

      <div className="row gap">
        <Btn variant="ghost" disabled={!!s.surveySentAt} onClick={() => set.run(async () => { const r = await api(`/merchant/events/${s.id}/survey`, { method: 'POST' }); onChange?.(); return `Rating WhatsApp sent to ${r.sent} guests`; })}>{s.surveySentAt ? 'Survey sent' : 'Send rating WhatsApp'}</Btn>
        <a className="btn btn-ghost" href={`/merchant/sessions/${s.id}/print`}>Print tickets</a>
      </div>
      <p className="muted small">Selling to a company? Billing → New invoice → Corporate tickets: guests get tickets when the invoice is paid.</p>
      <Msg msg={set.msg} />
    </Section>
  );
}

export function PrintTickets() {
  const { id } = useParams();
  const d = useAsync(() => api(`/merchant/events/${id}/print`), [id]);
  const x = d.data;
  return (
    <div className="print-tickets">
      <div className="no-print row gap" style={{ padding: 12 }}><a href={`/merchant/sessions/${id}`}>← Back</a><Btn onClick={() => window.print()}>Print</Btn><span className="small">{x?.tickets.length || 0} tickets</span></div>
      <div className="ticket-sheet">{(x?.tickets || []).map((t) => (
        <div key={t.ticket_no} className="paper-ticket">
          <div><div className="logo-word">jamii</div><b>{x.event.name}</b><div className="small">{x.event.startsAt ? fmtDate(x.event.startsAt) : ''} · {x.event.merchant}</div>
            <div>{t.label}{t.seat_label ? ` · Seat ${t.seat_label}` : ''}</div>{t.name && <div className="small">{t.name}</div>}{x.event.ageRestricted && <b>18+</b>}<div className="mono">{t.ticket_no}</div></div>
          <QrImage value={`${x.verifyBase}${t.ticket_no}`} size={110} />
        </div>
      ))}</div>
    </div>
  );
}
