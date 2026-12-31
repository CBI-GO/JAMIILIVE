import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PinPad } from '../../components/Money.jsx';
import Icon from '../../components/Icon.jsx';
import { api, kes, merchantStore } from '../../api.js';
import { Alert, Btn, Empty, Field, Page, Stat, useAsync } from '../../components/ui.jsx';
import { categoryOf, TOOLS } from '../../categories.js';
import { StaffHome, useTeamMe } from './Team.jsx';
import { OpenLocked } from '../Accounts.jsx';
import { GetPaidBar } from '../../components/GetPaid.jsx';

/** v8: each business sees a dashboard for its own category (supermarket, restaurant, hospital, school, county …). */
export default function MerchantHome() {
  const me = useTeamMe();
  if (me.data?.staffMode) return <Page title={me.data.business.name} subtitle={me.data.label}><StaffHome me={me.data} /></Page>;
  if (me.error && /paused/.test(me.error)) return <Page title="Business"><Alert>{me.error}</Alert></Page>;
  return <OwnerHome me={me.data} />;
}

const SELL = ['till', 'pos', 'links', 'repeat', 'collections', 'market', 'fees', 'canteen', 'enforce', 'vehicles'];   // these take money: they open after the check
/** What works now and what waits, while Jamii checks the papers. */
function Waiting({ id }) {
  const d = useAsync(() => api('/accounts'), []), b = d.data?.businesses.find((x) => x.id === id);
  return <section className="card stack wait-card"><b><Icon name="clock" size={18} /> {b?.back ? 'Jamii asked you to change something' : 'Jamii is checking this business'}</b>{b?.back?.note && <Alert>{b.back.note}</Alert>}{b && <OpenLocked type={b.type} missing={b.missing} />}
    <div className="row gap wrap-row"><Link className="btn btn-primary btn-small" to={b?.back ? `/accounts/setup/${b.back.id}` : '/merchant/papers'}>{b?.back ? 'Change it' : 'Papers'}</Link><Link className="btn btn-ghost btn-small" to="/merchant/fund">Fill the wallet</Link></div></section>;
}
function OwnerHome({ me }) {
  const dash = useAsync(() => api('/merchant/dashboard'), []);
  const sessions = useAsync(() => api('/merchant/sessions'), []);
  const nav = useNavigate();
  const m = dash.data?.merchant;
  const s = dash.data?.stats;
  const canManage = m && (['owner', 'manager'].includes(m.role) || m.viewOnly);
  const cat = categoryOf(m?.kind, m?.orgType);
  // v14: the business's switched-on screens (category + sub-category + answers) when it has been set up
  const keys = me?.business?.setupDone ? me.tiles : cat.tools;
  const tools = [...new Set(keys)].map((k) => ({ key: k, ...TOOLS[k] })).filter((t) => t.to && !cat.hero.some((h) => h.to === t.to) && (!t.manage || canManage) && (!t.owner || m?.role === 'owner' || m?.viewOnly));
  const exitView = () => { try { sessionStorage.removeItem('tt_view_as'); } catch { /* ignore */ } merchantStore.set(null); nav('/admin/businesses'); window.location.reload(); };
  return (
    <Page title={m?.businessName || 'Business'} action={canManage && !m?.viewOnly && <Link to="/merchant/team" className="icon-btn" aria-label="Staff & roles"><Icon name="users" size={20} /></Link>}>
      {m?.viewOnly && <div className="view-banner"><Icon name="eye" size={18} /> Viewing as Jamii admin — read only. Money can't be moved from here. <button className="link" onClick={exitView}>Exit</button></div>}
      {dash.error && <Alert>{dash.error}</Alert>}
      {m && <span className="cat-pill"><Icon name={me?.business?.setupDone ? me.business.icon : cat.icon} size={16} /> {me?.business?.setupDone ? [me.business.categoryLabel, me.business.subLabel].filter(Boolean).join(' · ') : cat.label}{me?.tier && <i className="tier-chip">{me.tier.label}</i>}</span>}
      {m && !m.viewOnly && m.status === 'active' && <GetPaidBar />}
      {m && !m.viewOnly && <nav className="desk-row biz" aria-label="More for your business">
        {m.kind === 'transport' || m.bizCategory === 'transport' ? <Link to="/getgo/manage"><i><Icon name="bus" size={18} /></i><span>Trips & seats</span></Link> : null}
        {(m.bizCategory === 'agri' || me?.business?.category === 'agri') && <Link to="/coop"><i><Icon name="leaf" size={18} /></i><span>Co-op desk</span></Link>}
        <Link to="/merchant/bookings"><i><Icon name="calendar" size={18} /></i><span>Bookings</span></Link>
        <Link to="/merchant/practice"><i><Icon name="briefcase" size={18} /></i><span>Meetings and clients</span></Link>
        <Link to="/ads"><i><Icon name="megaphone" size={18} /></i><span>Adverts</span></Link>
        <Link to="/merchant/messages"><i><Icon name="comment" size={18} /></i><span>SMS and WhatsApp</span></Link>
        <Link to="/merchant/papers"><i><Icon name="doc" size={18} /></i><span>Papers</span></Link>
        <Link to="/merchant/fund"><i><Icon name="wallet" size={18} /></i><span>Fill the wallet</span></Link>
        <button type="button" onClick={async () => { const r = await api('/merchant/market-shop', { method: 'POST' }); nav(`/market/my/${r.id}`); }}><i><Icon name="bag" size={18} /></i><span>Market page</span></button>
        <Link to="/market/sales"><i><Icon name="truck" size={18} /></i><span>Deliveries</span></Link>
        <Link to="/merchant/team-rides"><i><Icon name="car" size={18} /></i><span>Staff rides</span></Link>
        <Link to="/settings/integrations"><i><Icon name="layers" size={18} /></i><span>Stock sync</span></Link>
        <Link to="/biz/gallery"><i><Icon name="grid" size={18} /></i><span>All dashboards</span></Link>
      </nav>}
      {me && !me.business.setupDone && canManage && !m?.viewOnly && <Link to="/merchant/setup" className="setup-nudge"><Icon name="sparkle" size={20} /><div className="grow"><b>Pick your type of business</b><span className="small">Get screens and staff roles made for your trade — hotel, clinic, school, matatu…</span></div><Icon name="chevron" size={18} /></Link>}
      {m?.status === 'pending' && <Waiting id={m.id} />}
      {m?.status === 'suspended' && <Alert>Your business is suspended. Contact Jamii support.</Alert>}
      {s && (
        <div className="stats-row">
          <Stat label="Today" value={kes(s.today)} tone="ok" />
          <Stat label="All time" value={kes(s.all_time)} />
          <Stat label={cat.countLabel || 'Open collections'} value={s.openSessions} />
        </div>
      )}
      <div className="cat-hero">
        {cat.hero.map((h, i) => (
          <Link key={h.to} to={h.to} className={`hero-action ${i === 0 ? 'main' : ''}`}><Icon name={h.icon} size={i === 0 ? 30 : 24} /><b>{h.label}</b><span>{h.sub}</span></Link>
        ))}
      </div>
      <div className="tools-grid">
        {tools.map((t) => (
          <Link key={t.key} to={t.to} className="tool">{m?.status === 'pending' && SELL.includes(t.key) && <em className="tool-lock"><Icon name="lock" size={13} /> After the check</em>}<i className={`tool-ico tone-${t.tone}`}><Icon name={t.icon} size={20} /></i>
            <b>{t.key === 'reviews' && s?.rating ? `${t.label} ${s.rating}★` : t.label}</b><span>{t.key === 'reviews' && Number(s?.openComplaints) ? `${s.openComplaints} open complaint(s)` : t.sub}</span></Link>
        ))}
      </div>
      {cat.showCollections && <>
        <div className="section-head"><h3>Collections</h3>{canManage && <Link to="/merchant/sessions/new" className="link small">+ New</Link>}</div>
        {sessions.data?.sessions?.length === 0 && <Empty>No collections yet. Create one — e.g. "Gate pass KES 200" — then tap Start collecting.</Empty>}
        <div className="stack">
          {(sessions.data?.sessions || []).map((x) => (
            <Link key={x.id} to={x.kind === 'parking_lot' ? `/merchant/lots/${x.id}` : `/merchant/sessions/${x.id}`} className="session-card">
              <div className="row-between"><b>{x.name}</b><span className={`pill pill-${x.status === 'open' ? 'ok' : x.status === 'paused' ? 'wait' : 'muted'}`}>{x.status}</span></div>
              <div className="row-between muted small"><span>{kes(x.price)} · {x.kind.replace('_', ' ')} · {x.ticketPrefix}</span><span>{x.paidCount} paid · {kes(x.collected)}</span></div>
            </Link>
          ))}
        </div>
      </>}
    </Page>
  );
}
/** /merchant/fund: from the person's own wallet into the business wallet. */
export function FillWallet() {
  const w = useAsync(() => api('/w/home'), []), nav = useNavigate(), [n, setN] = useState(''), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [pinErr, setPinErr] = useState(''), have = w.data?.balance ?? w.data?.client?.balance;
  const go = async (pin) => { setBusy(true); setPinErr(''); setErr(''); try { await api('/merchant/fund', { method: 'POST', body: { amount: Number(n), pin } }); nav('/merchant/wallet'); } catch (e) { if (/PIN/.test(e.code)) setPinErr(e.message); else { setAsk(false); setErr(e.message); } } finally { setBusy(false); } };
  return <Page title="Fill the business wallet" back="/merchant"><section className="card stack">
    {ask ? <PinPad sub={`Move ${kes(n)} to the business`} err={pinErr} busy={busy} onPin={go} onCancel={() => setAsk(false)} />
      : <><Field label="Amount (KES)" hint={have != null ? `From your own wallet. You have ${kes(have)}.` : 'From your own Jamii Wallet.'}><input inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, '').slice(0, 6))} /></Field><Alert>{err}</Alert><Btn disabled={!Number(n)} onClick={() => setAsk(true)}>Continue</Btn></>}
  </section></Page>;
}
