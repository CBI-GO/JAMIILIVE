import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, kes, fmtDate, downloadFile } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Field, Page, Stat, StatusPill, useAsync } from '../../components/ui.jsx';
import { Recon, Complaints, Onboarding, Rewards } from './AdminMore.jsx';

export default function AdminHome() {
  const [sp, setSp] = useSearchParams(); const tab = sp.get('tab') || 'overview', setTab = (t) => setSp(t === 'overview' ? {} : { tab: t }, { replace: true });
  return (
    <Page title="Admin" action={<Link to="/admin/platform" className="icon-btn" aria-label="Platform tools"><Icon name="settings" size={20} /></Link>}>
      <div className="dash-grid two">{[['/admin/sim', 'phone', 'Jamii SIM', 'Practise joining, customer care, ID photos'], ['/admin/accounts', 'users', 'Accounts', 'Each type, and where people stop'], ['/admin/legal', 'shieldCheck', 'Legal', 'Company details, requests about data and copyright'], ['/admin/cbi', 'sparkle', 'CBI', 'What people like, advert results, stations'], ['/admin/adverts', 'megaphone', 'Adverts', 'Approve, prices, problems'], ['/admin/bookings', 'calendar', 'Bookings', 'Rules, fees, terms, problems'], ['/admin/press', 'doc', 'Press cards', 'Check reporters'], ['/admin/olefi', 'wallet', 'Jamii Pay', 'Money report, wallets, ID papers'], ['/admin/leaders', 'trend', 'Leaders & rewards', 'Prizes, winners to reward'], ['/admin/sounds', 'headphones', 'Reported sounds', 'Keep or take down'], ['/admin/media-houses', 'radio', 'Media houses', 'Approve TV & radio companies'], ['/admin/centre', 'check', 'Admin Centre', 'Tasks, incidents, testing, releases, guides'], ['/admin/feed', 'layers', 'Feed manager', 'What people see first'], ['/admin/glance', 'bag', 'Market and shops', 'Verify shops, ads'], ['/admin/applications', 'doc', 'Business applications', 'Check papers'], ['/admin/businesses', 'store', 'All businesses', 'Register, wallets'], ['/admin/drivers', 'car', 'Drivers and couriers', 'Approve'], ['/admin/partners', 'handshake', 'Insurers and lenders', 'Cover, credit'], ['/admin/v6', 'help', 'Support and approvals', 'Tickets, two admins'], ['/admin/pilot', 'trend', 'Pilot numbers', 'Share a link'], ['/dashboards', 'grid', 'All dashboards', 'Open any business'], ['/admin/media', 'tv', 'TV & Radio studio', 'Stations, schedules, presenters, now playing and ads'], ['/admin/completion', 'check', 'Completion tracker', 'Track the missing platform work']].map(([to, ic, t, sub]) => <Link key={to} to={to}><span className="dash-ico"><Icon name={ic} size={22} /></span><span className="grow"><b>{t}</b><span className="small muted">{sub}</span></span><Icon name="chevron" size={16} /></Link>)}</div>
      <div className="tabs scroll">
        {['overview', 'alerts', 'recon', 'complaints', 'merchants', 'onboarding', 'agents', 'rewards', 'cards', 'payments'].map((t) => <button key={t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'alerts' && <Alerts />}
      {tab === 'recon' && <Recon />}
      {tab === 'complaints' && <Complaints />}
      {tab === 'onboarding' && <Onboarding />}
      {tab === 'rewards' && <Rewards />}
      {tab === 'merchants' && <Merchants />}
      {tab === 'agents' && <Agents />}
      {tab === 'cards' && <Cards />}
      {tab === 'payments' && <Payments />}
    </Page>
  );
}

function Overview() {
  const d = useAsync(() => api('/admin/overview'), []);
  const s = d.data?.stats;
  if (!s) return null;
  return (
    <div className="stats-grid">
      <Stat label="Volume" value={kes(s.volume)} tone="ok" />
      <Stat label="Paid txns" value={s.paid_count} />
      <Stat label="Failed txns" value={s.failed_count} tone="bad" />
      <Stat label="Customers" value={s.clients} />
      <Stat label="Merchants" value={s.merchants} />
      <Stat label="Pending merchants" value={s.merchants_pending} tone={s.merchants_pending ? 'bad' : ''} />
      <Stat label="Agents" value={s.agents} />
      <Stat label="Pending agents" value={s.agents_pending} tone={s.agents_pending ? 'bad' : ''} />
      <Stat label="Open alerts" value={s.open_alerts} tone={s.open_alerts ? 'bad' : ''} />
      <Stat label="Open complaints" value={s.open_complaints} tone={s.open_complaints ? 'bad' : ''} />
      <Stat label="Recon issues" value={s.recon_open} tone={s.recon_open ? 'bad' : ''} />
      <Stat label="Businesses waiting to join" value={s.onboarding_new} />
    </div>
  );
}

function Merchants() {
  const d = useAsync(() => api('/admin/merchants'), []);
  const set = async (id, body) => { await api(`/admin/merchants/${id}`, { method: 'PATCH', body }); d.reload(); };
  return (
    <div className="stack">
      {(d.data?.merchants || []).map((m) => (
        <div key={m.id} className="card stack">
          <div className="row-between"><b>{m.business_name}</b><span className={`pill pill-${m.status === 'active' ? 'ok' : m.status === 'pending' ? 'wait' : 'bad'}`}>{m.status}</span></div>
          <div className="muted small">{m.owner_name} · {m.owner_phone} · {m.category} · {m.location}</div>
          <div className="muted small">KRA {m.kra_pin || '—'} · {m.settlement_mode} · payout {m.payout_account || '—'} · fee {m.fee_percent}%</div>
          <div className="row gap">
            {m.status !== 'active' && <Btn onClick={() => set(m.id, { status: 'active' })}>Approve</Btn>}
            {m.status === 'pending' && <Btn variant="ghost" onClick={() => set(m.id, { status: 'rejected' })}>Reject</Btn>}
            {m.status === 'active' && <Btn variant="danger-soft" onClick={() => set(m.id, { status: 'suspended' })}>Suspend</Btn>}
            <Btn variant="ghost" onClick={() => set(m.id, { orgType: m.org_type === 'county' ? 'business' : 'county' })}>{m.org_type === 'county' ? 'County ✓' : 'Make county'}</Btn>
          </div>
        </div>
      ))}
    </div>
  );
}

function Agents() {
  const d = useAsync(() => api('/admin/agents'), []);
  const set = async (id, body) => { await api(`/admin/agents/${id}`, { method: 'PATCH', body }); d.reload(); };
  const paid = async (id) => { if (confirm('Mark all accrued commission as paid?')) { await api(`/admin/agents/${id}/commissions/mark-paid`, { method: 'POST' }); d.reload(); } };
  return (
    <div className="stack">
      {(d.data?.agents || []).map((a) => (
        <div key={a.user_id} className="card stack">
          <div className="row-between"><b>{a.name}</b><span className={`pill pill-${a.status === 'active' ? 'ok' : 'wait'}`}>{a.status}</span></div>
          <div className="muted small">{a.phone} · {a.territory} · ID {a.id_number}</div>
          <div className="small">{a.activated} activated · {a.available} cards left · due {kes(a.commission_due)} · pending {kes(a.commission_pending)}{Number(a.open_alerts) ? ` · ${a.open_alerts} alerts` : ''}</div>
          <Registrations agentId={a.user_id} />
          <div className="row gap">
            {a.status !== 'active' && <Btn onClick={() => set(a.user_id, { status: 'active' })}>Approve</Btn>}
            {a.status === 'active' && <Btn variant="danger-soft" onClick={() => set(a.user_id, { status: 'suspended' })}>Suspend</Btn>}
            {Number(a.commission_due) > 0 && <Btn variant="ghost" onClick={() => paid(a.user_id)}>Mark paid</Btn>}
          </div>
        </div>
      ))}
    </div>
  );
}

function Cards() {
  const d = useAsync(() => api('/admin/card-batches'), []);
  const [f, setF] = useState({ quantity: 100, agentPhone: '', label: '', kind: 'qr_card' });
  const secure = useAsync(() => api('/admin/nfc/secure-setup'), []);
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const create = async (e) => {
    e.preventDefault(); setBusy(true); setMsg({});
    try {
      const body = { quantity: Number(f.quantity), label: f.label || undefined, agentPhone: f.agentPhone || undefined, kind: f.kind };
      await api('/admin/card-batches', { method: 'POST', body }); setMsg({ ok: 'Batch created' }); d.reload();
    } catch (e2) { setMsg({ err: e2.message }); } finally { setBusy(false); }
  };
  return (
    <div className="stack">
      <form className="card stack" onSubmit={create}>
        <b>Generate a batch of Jamii cards</b>
        <Field label="Type">
          <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            <option value="qr_card">Printed QR cards (main)</option>
            <option value="nfc_basic">Optional: NFC stickers with printed QR (NTAG213/215)</option>
          </select>
        </Field>
        <div className="grid-2">
          <Field label="Quantity"><input type="number" min="1" max="2000" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field>
          <Field label="Label"><input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="e.g. Kibera Dec" /></Field>
        </div>
        <Field label="Give to agent (phone, optional)"><input value={f.agentPhone} onChange={(e) => setF({ ...f, agentPhone: e.target.value })} /></Field>
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
        <Btn loading={busy} type="submit">Generate</Btn>
      </form>
      <div className="card stack small">
        <b>Optional: secure NFC stickers (NTAG 424 DNA)</b>
        <span className="muted">No batch needed: each genuine sticker registers itself the first time an agent taps it. Give your supplier this URL template and the keys from your server settings (see NFC.md).</span>
        {secure.data && <code className="code-block">{secure.data.urlTemplate}</code>}
        {secure.data && <span>{secure.data.keysConfigured ? 'Keys configured' : 'Keys NOT configured'} · {secure.data.diversifiedKeys ? 'per-sticker keys' : 'shared key (dev only)'}</span>}
      </div>
      {(d.data?.batches || []).map((b) => (
        <div key={b.id} className="card row-between">
          <div><b>{b.label || 'Batch'}</b><div className="muted small">{b.kind === 'qr_card' ? 'QR cards' : 'NFC stickers'} · {b.quantity} · {b.activated} active · {b.agent_name || 'unassigned'} · {fmtDate(b.created_at)}</div></div>
          <div className="stack" style={{ gap: 6 }}>
            {b.kind !== 'qr_card' && <button className="btn btn-ghost" onClick={() => downloadFile(`/admin/card-batches/${b.id}/encode.csv`, `jamii-stickers-${b.id.slice(0, 8)}.csv`)}>Encoder CSV</button>}
            <Link className="btn btn-ghost" to={`/admin/batches/${b.id}/print`}>{b.kind === 'qr_card' ? 'Print' : 'Print artwork'}</Link>
          </div>
        </div>
      ))}
    </div>
  );
}

function Payments() {
  const d = useAsync(() => api('/admin/payments'), []);
  return (
    <div className="card list">
      {(d.data?.payments || []).map((p) => (
        <div key={p.id} className="list-row">
          <div><div>{p.business_name} · {p.session_name}</div><div className="muted small">{p.phone} · {fmtDate(p.created_at)} · {p.ticket_no || p.result_desc}</div></div>
          <div className="right"><div>{kes(p.amount)}</div><StatusPill status={p.status} /></div>
        </div>
      ))}
    </div>
  );
}

const ALERT_TEXT = {
  not_this_person: 'Staff said the person scanned was NOT the owner',
  prompt_spam: 'Many unpaid prompts — prompts paused',
  card_travel: 'Used at two merchants within 5 minutes',
  cloned_sticker: 'COPIED sticker detected (chip serial mismatch)',
  nfc_replay: 'Secure sticker tap replayed (copy attempt)',
  nfc_invalid: 'Fake secure sticker (signature failed)',
  agent_burst: 'Agent registered many customers in 30 minutes',
  name_mismatch: 'Name differs from M-Pesa registered name',
  duplicate_id: 'ID number already used on another phone',
  card_blocked_by_sms: 'Customer blocked their card',
};

function Alerts() {
  const d = useAsync(() => api('/admin/risk'), []);
  const resolve = async (id) => { await api(`/admin/risk/${id}/resolve`, { method: 'POST' }); d.reload(); };
  const list = d.data?.events || [];
  return (
    <div className="stack">
      {list.length === 0 && <p className="muted center">No open alerts.</p>}
      {list.map((e) => (
        <div key={e.id} className="card stack">
          <div className="row-between"><b>{ALERT_TEXT[e.kind] || e.kind}</b><span className={`pill pill-${e.severity === 'high' ? 'bad' : e.severity === 'medium' ? 'wait' : 'muted'}`}>{e.severity}</span></div>
          <div className="muted small">
            {fmtDate(e.created_at)}
            {e.client_name && ` · customer ${e.client_name} (${e.client_phone})`}
            {e.agent_name && ` · agent ${e.agent_name}`}
            {e.business_name && ` · at ${e.business_name}`}
            {e.card_code && ` · card ••••${e.card_code.slice(-4)}`}
          </div>
          {e.details && Object.keys(e.details).length > 0 && <div className="small">{Object.entries(e.details).map(([k, v]) => `${k}: ${v}`).join(' · ')}</div>}
          <Btn variant="ghost" onClick={() => resolve(e.id)}>Mark resolved</Btn>
        </div>
      ))}
    </div>
  );
}

/** Where & when an agent registered people — spot fake sign-ups (same spot, minutes apart, never paid) */
function Registrations({ agentId }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState(null);
  const toggle = async () => {
    if (!open && !rows) setRows((await api(`/admin/agents/${agentId}/registrations`)).registrations);
    setOpen(!open);
  };
  return (
    <div>
      <button className="link" onClick={toggle}>{open ? 'Hide registrations' : 'Show registrations & locations'}</button>
      {open && rows && (
        <div className="list" style={{ padding: 0 }}>
          {rows.length === 0 && <p className="muted small">None yet</p>}
          {rows.map((r) => (
            <div key={r.id} className="list-row small">
              <div>
                <div>{r.client_name} {r.kind === 'card_swap' && <span className="muted">(card swap)</span>}</div>
                <div className="muted">{fmtDate(r.created_at)} · {r.photo_taken ? 'photo' : 'no photo'} · {r.has_paid ? 'has paid' : 'never paid'}</div>
              </div>
              {r.lat != null
                ? <a className="link" href={`https://maps.google.com/?q=${r.lat},${r.lng}`} target="_blank" rel="noreferrer">Map</a>
                : <span className="muted">no GPS</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The owner decides what leads on Home: order of the chapters, on or off, and how many cards each one shows. No code needed. */

const FM = [['home', 'Home'], ['social', 'Onea'], ['ads', 'Adverts']];
function FeedAds() {
  const d = useAsync(() => api('/feed/ads'), []), [err, setErr] = useState(''), list = d.data?.items || [], act = async (id, on) => { setErr(''); try { await api(`/feed/ads/${id}`, { method: 'POST', body: { on } }); d.reload(); } catch (e) { setErr(e.message); } };
  const part = (title, l, btn) => l.length > 0 && <section className="stack"><h3 className="so-h">{title} ({l.length})</h3>{l.map((a) => <article key={a.id} className="card dsk-ad">{a.image && <img src={a.image} alt="" />}<div><b>{a.title}</b><small>{[a.asked_by, a.area, `${a.days} ${a.days === 1 ? 'day' : 'days'}`, `${a.shown} saw it`, `${a.taps} tapped`].filter(Boolean).join(', ')}</small>{a.text && <p>{a.text}</p>}<div className="row gap">{btn(a)}{a.to && <Link to={a.to.startsWith('http') ? '/onea/ads' : a.to} hidden={a.to.startsWith('http')} className="btn btn-ghost btn-small">Look</Link>}</div></div></article>)}</section>;
  return <div className="stack"><p className="lead">Sellers ask for these adverts in Onea. Nothing shows before you say yes.</p><Alert>{err || d.error}</Alert>
    {part('Waiting for you', list.filter((a) => a.status === 'asked'), (a) => <><Btn className="btn-small" onClick={() => act(a.id, true)}>Yes, show it</Btn><Btn variant="ghost" className="btn-small" onClick={() => act(a.id, false)}>No</Btn></>)}
    {part('Showing now', list.filter((a) => a.status === 'on' && !a.over), (a) => <Btn variant="ghost" className="btn-small" onClick={() => act(a.id, false)}>Stop</Btn>)}
    {part('Finished or stopped', list.filter((a) => a.status === 'off' || a.over), (a) => <Btn variant="ghost" className="btn-small" onClick={() => act(a.id, true)}>Show again</Btn>)}
    {d.data && !list.length && <p className="sl-none">No adverts yet.</p>}</div>;
}
export function FeedManager() {
  const [sp, setSp] = useSearchParams(), tab = FM.some(([k]) => k === sp.get('tab')) ? sp.get('tab') : 'home', [soc, setSoc] = useState(null);
  const d = useAsync(() => api('/feed/plan'), []), [list, setList] = useState(null), [smart, setSmart] = useState(true), [busy, setBusy] = useState(''), [msg, setMsg] = useState({});
  useEffect(() => { if (d.data) { setSoc(d.data.social); setList(d.data.chapters); setSmart(d.data.smart); } }, [d.data]);
  const change = (i, x) => { setMsg({}); setList(list.map((c, k) => (k === i ? { ...c, ...x } : c))); };
  const move = (i, by) => { const j = i + by; if (j < 0 || j >= list.length) return; setMsg({}); const l = [...list];[l[i], l[j]] = [l[j], l[i]]; setList(l); };
  const run = async (k, fn, ok) => { setBusy(k); setMsg({}); try { await fn(); setMsg({ ok }); } catch (e) { setMsg({ err: e.message }); } finally { setBusy(''); } };
  const save = () => run('save', () => api('/feed/plan', { method: 'PUT', body: { smart, social: { adsEvery: soc.adsEvery, rowEvery: soc.rowEvery, blocks: soc.blocks.map(({ id, on }) => ({ id, on })) }, chapters: list.map(({ id, on, cards }) => ({ id, on, cards })) } }), 'Saved. Everyone sees it the next time they open the feed.');
  const put = (x) => { setMsg({}); setSoc({ ...soc, ...x }); }, block = (i, on) => put({ blocks: soc.blocks.map((b, k) => (k === i ? { ...b, on } : b)) }), shift = (i, by) => { const l = [...soc.blocks], j = i + by; if (j < 0 || j >= l.length) return;[l[i], l[j]] = [l[j], l[i]]; put({ blocks: l }); };
  const reset = () => run('reset', async () => { await api('/feed/plan', { method: 'DELETE' }); await d.reload(); }, 'The first order is back.');
  return (
    <Page title="Feed manager" back="/admin">
      <div className="so-t fm-tabs" role="tablist">{FM.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setSp(k === 'home' ? {} : { tab: k }, { replace: true })}>{t}</button>)}</div>
      {d.error && <Alert>{d.error}</Alert>}
      {tab === 'ads' && <FeedAds />}
      {tab === 'social' && soc && <><p className="lead">What stands between the posts in Onea.</p>
        <section className="card stack"><Field label="One advert after this many posts"><select value={soc.adsEvery} onChange={(e) => put({ adsEvery: Number(e.target.value) })}>{[...new Set([4, 5, 7, 10, 15, 20, 30, 40, soc.adsEvery])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} posts</option>)}</select></Field><Field label="One row to slide after this many posts"><select value={soc.rowEvery} onChange={(e) => put({ rowEvery: Number(e.target.value) })}>{[2, 3, 4, 5, 6, 8, 10, 12].concat([2, 3, 4, 5, 6, 8, 10, 12].includes(soc.rowEvery) ? [] : [soc.rowEvery]).map((n) => <option key={n} value={n}>{n} posts</option>)}</select></Field></section>
        <ol className="fm">{soc.blocks.map((b, i) => <li key={b.id} className={b.on ? '' : 'off'}><span className="fm-n">{i + 1}</span><div className="fm-t"><b>{b.name}</b><small>{b.say}</small><div className="fm-set"><label className="fm-on"><input type="checkbox" checked={b.on} onChange={(e) => block(i, e.target.checked)} /> Show</label></div></div><span className="fm-move"><button type="button" aria-label={`Move ${b.name} up`} disabled={!i} onClick={() => shift(i, -1)}><Icon name="chevron" size={18} /></button><button type="button" aria-label={`Move ${b.name} down`} disabled={i === soc.blocks.length - 1} onClick={() => shift(i, 1)}><Icon name="chevron" size={18} /></button></span></li>)}</ol></>}
      {tab === 'home' && <p className="lead">This is the order of the Home feed. The top one is seen first.</p>}
      {tab === 'home' && list && <ol className="fm">{list.map((c, i) => (
        <li key={c.id} className={c.on ? '' : 'off'}>
          <span className="fm-n">{i + 1}</span>
          <div className="fm-t"><b>{c.name}</b><small>{c.say}</small>
            <div className="fm-set"><label className="fm-on"><input type="checkbox" checked={c.on} onChange={(e) => change(i, { on: e.target.checked })} /> Show</label>
              <span className="fm-cards" role="group" aria-label={`Cards in ${c.name}`}><button type="button" aria-label="One card less" disabled={!c.on || c.cards < 1} onClick={() => change(i, { cards: c.cards - 1 })}>-</button><span>{c.cards} {c.cards === 1 ? 'card' : 'cards'}</span><button type="button" aria-label="One card more" disabled={!c.on || c.cards > 5} onClick={() => change(i, { cards: c.cards + 1 })}>+</button></span></div></div>
          <span className="fm-move"><button type="button" aria-label={`Move ${c.name} up`} disabled={!i} onClick={() => move(i, -1)}><Icon name="chevron" size={18} /></button><button type="button" aria-label={`Move ${c.name} down`} disabled={i === list.length - 1} onClick={() => move(i, 1)}><Icon name="chevron" size={18} /></button></span>
        </li>))}</ol>}
      {tab === 'home' && list && <label className="card fm-smart"><input type="checkbox" checked={smart} onChange={(e) => { setMsg({}); setSmart(e.target.checked); }} /><span><b>Fit the order to each person</b><small>The first {d.data?.fixed ?? 4} stay where you put them. The others can move up for what a person likes and the time of day: jobs and schools in the morning, videos in the evening, events at the weekend.</small></span></label>}
      <div aria-live="polite"><Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert></div>
      {tab !== 'ads' && list && <div className="fm-save"><Btn className="btn-lg" loading={busy === 'save'} onClick={save}>{tab === 'home' ? 'Save the order' : 'Save'}</Btn></div>}
      {tab !== 'ads' && list && <div className="fm-more"><div className="row gap"><Link to={tab === 'home' ? '/' : '/onea'} className="btn btn-ghost grow">See {tab === 'home' ? 'Home' : 'Social'}</Link><Btn variant="ghost" className="grow" loading={busy === 'reset'} onClick={reset}>First order</Btn></div>{d.data?.at && <small className="muted">Last saved {fmtDate(d.data.at)}</small>}</div>}
    </Page>
  );
}