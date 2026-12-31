/**
 * v14 Team: business type & screens, staff by Gmail + one-time code (the staff member's consent), roles & permissions,
 * the staff home (only their role's screens), activity log, and the public "I agree" page from the email.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, fmtDate } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Field, Page, feedback, useAsync } from '../../components/ui.jsx';
import { Face, Sheet } from '../../components/Engage.jsx';
import { TOOLS, PERM_WORDS, PERM_GROUPS, SCOPE_WORDS } from '../../categories.js';
import { GetPaidBar } from '../../components/GetPaid.jsx';
import { inApp } from '../../appmode.jsx';

const ago = (d) => { if (!d) return ''; const s = (Date.now() - new Date(d)) / 1000; return s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : fmtDate(d); };
export const useTeamMe = () => useAsync(() => api('/team/me'), []);

// =============================================================== staff home
/** What a staff member sees: their business, their role, and only their screens. */
export function StaffHome({ me }) {
  const nav = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const tiles = me.tiles.map((k) => ({ key: k, ...TOOLS[k] })).filter((t) => t.to);
  const [main, ...rest] = tiles;
  const leave = async () => {
    await api('/team/leave', { method: 'POST' }); feedback(true); window.location.assign(inApp('/'));
  };
  return (
    <div className="staff-home">
      <section className="staff-card" style={{ '--b': me.business.branding?.color || '#0E3B2E' }}>
        <span className="staff-biz-ico"><Icon name={me.business.icon || 'store'} size={22} /></span>
        <div className="grow"><span className="small">Working at</span><b>{me.business.name}</b></div>
        <span className="staff-role">{me.label}{me.branch ? ` · ${me.branch}` : ''}</span>
      </section>
      {me.perms.includes('pay') && <GetPaidBar />}
      {!tiles.length && <div className="empty-card"><Icon name="clock" size={28} /><b>No screens yet</b><span className="small muted">Ask the business admin to give your role some screens.</span></div>}
      {main && <Link to={main.to} className="staff-main"><i><Icon name={main.icon} size={30} /></i><div><b>{main.label}</b><span>{main.sub}</span></div><Icon name="chevron" size={20} /></Link>}
      {rest.length > 0 && <div className="tools-grid">{rest.map((t) => <Link key={t.key} to={t.to} className="tool"><i className={`tool-ico tone-${t.tone}`}><Icon name={t.icon} size={20} /></i><b>{t.label}</b><span>{t.sub}</span></Link>)}</div>}
      <div className="staff-can card">
        <b className="small">What your role can do</b>
        <div className="chips">{me.perms.length ? me.perms.map((p) => <span key={p} className="chip">{PERM_WORDS[p] || p}</span>) : <span className="small muted">View your screens only</span>}</div>
        <span className="small muted">{SCOPE_WORDS[me.scope]} · every action is signed with your name</span>
      </div>
      <div className="row gap">
        <button type="button" className="btn btn-ghost grow" onClick={() => nav('/')}><Icon name="user" size={16} /> Personal account</button>
        <button type="button" className="btn btn-ghost grow danger" onClick={() => setLeaving(true)}>Leave business</button>
      </div>
      {leaving && <Sheet title="Leave this business?" onClose={() => setLeaving(false)}>
        <p className="small">You’ll stop seeing {me.business.name}’s screens. The admin can add you again later.</p>
        <Btn variant="danger" onClick={leave}>Leave {me.business.name}</Btn>
      </Sheet>}
    </div>
  );
}

// =============================================================== team list
export default function Team() {
  const d = useAsync(() => api('/team'), []);
  const [sheet, setSheet] = useState(null);   // {kind:'add'} | {kind:'code', invite} | {kind:'member', m}
  const x = d.data;
  const roles = x?.roles || [];
  const pending = (x?.invites || []).filter((i) => i.status === 'pending');
  const waiting = (x?.invites || []).filter((i) => i.status === 'accepted' && !i.expired);
  const closed = (x?.invites || []).filter((i) => i.status === 'declined' || i.expired || i.status === 'expired');
  const active = (x?.members || []).filter((m) => m.status !== 'paused');
  const paused = (x?.members || []).filter((m) => m.status === 'paused');
  const hoursLeft = (d) => Math.max(0, Math.round((new Date(d) - Date.now()) / 36e5));
  const cancel = async (i) => { await api(`/team/invites/${i.id}`, { method: 'DELETE' }); d.reload(); };
  return (
    <Page title="Staff & roles" back="/merchant" action={x && <button type="button" className="icon-btn" aria-label="Add staff" onClick={() => setSheet({ kind: 'add' })}><Icon name="plus" size={20} /></button>}>
      {d.error && <Alert>{d.error}</Alert>}
      {x && <>
        <section className="team-top">
          <div><b>{x.members.length}</b><span>staff</span></div>
          <div><b>{pending.length + waiting.length}</b><span>invited</span></div>
          <div><b>{x.tier.label}</b><span>tier{x.tier.maxStaff ? ` · up to ${x.tier.maxStaff}` : ''}</span></div>
        </section>
        <button type="button" className="btn btn-primary btn-lg" onClick={() => setSheet({ kind: 'add' })}><Icon name="plus" size={18} /> Add staff by phone</button>
        <ol className="how-steps small">
          <li><b>You add them</b> — a code goes to their phone.</li>
          <li><b>They give you the code</b> — that’s them accepting.</li>
          <li><b>A private Start key</b> goes to their phone. They open Jamii, read the job, agree and enter it within 24 h.</li>
        </ol>

        {pending.length > 0 && <section className="team-sec"><h3>Step 2 · waiting for their code</h3>
          {pending.map((i) => (
            <div key={i.id} className="team-row">
              <Face p={{ id: i.id, name: i.name }} size={40} />
              <div className="grow"><b>{i.name}</b><span className="small muted">+{i.phone} · {i.roleLabel}</span><span className="small muted">{new Date(i.expiresAt) > new Date() ? `Code valid until ${new Date(i.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Code expired — resend'}</span></div>
              <button type="button" className="btn btn-small" onClick={() => setSheet({ kind: 'code', invite: i })}>Enter code</button>
            </div>))}
        </section>}
        {waiting.length > 0 && <section className="team-sec"><h3>Step 3 · Start key sent</h3>
          {waiting.map((i) => (
            <div key={i.id} className="team-row">
              <Face p={{ id: i.id, name: i.name }} size={40} />
              <div className="grow"><b>{i.name}</b><span className="small muted">+{i.phone} · {i.roleLabel}</span>
                <span className="small ok-text"><Icon name="key" size={12} /> {i.opened ? 'Reading the job profile' : 'Waiting for them to open the prompt'} · {hoursLeft(i.startExpiresAt)} h left</span></div>
              <button type="button" className="link small danger" onClick={() => cancel(i)}>Cancel</button>
            </div>))}
        </section>}
        {closed.length > 0 && <section className="team-sec"><h3>Declined or expired</h3>
          {closed.map((i) => (
            <div key={i.id} className="team-row">
              <Face p={{ id: i.id, name: i.name }} size={40} />
              <div className="grow"><b>{i.name}</b><span className="small muted">{i.roleLabel} · {i.status === 'declined' ? 'declined' : 'expired after 24 h'}</span>
                {i.declinedReason && <span className="small decline-reason">“{i.declinedReason}”</span>}</div>
              <div className="col-btns"><button type="button" className="btn btn-small" onClick={async () => { await cancel(i); setSheet({ kind: 'add', preset: { phone: i.phone ? '0' + String(i.phone).slice(3) : '', name: i.name, role: i.role, branch: i.branch || '' } }); }}>Add again</button>
                <button type="button" className="link small" onClick={() => cancel(i)}>Clear</button></div>
            </div>))}
        </section>}

        <section className="team-sec"><h3>Staff</h3>
          {active.map((m) => <MemberRow key={m.id} m={m} onOpen={() => !m.owner && !m.me && setSheet({ kind: 'member', m })} />)}
        </section>
        {paused.length > 0 && <section className="team-sec"><h3>Paused</h3>{paused.map((m) => <MemberRow key={m.id} m={m} onOpen={() => setSheet({ kind: 'member', m })} />)}</section>}

        <div className="team-links">
          <Link to="/merchant/team/roles" className="card lv-post-link"><span className="lv-round"><Icon name="shield" size={16} /></span><div className="grow"><b>Roles & permissions</b><span className="small muted">{roles.length} roles · edit or make your own</span></div><Icon name="chevron" size={18} /></Link>
          <Link to="/merchant/team/activity" className="card lv-post-link"><span className="lv-round"><Icon name="activity" size={16} /></span><div className="grow"><b>Activity log</b><span className="small muted">Every action, signed with a name</span></div><Icon name="chevron" size={18} /></Link>
          <Link to="/merchant/setup" className="card lv-post-link"><span className="lv-round"><Icon name="grid" size={16} /></span><div className="grow"><b>Business type & screens</b><span className="small muted">Category, sub-category, features</span></div><Icon name="chevron" size={18} /></Link>
        </div>
      </>}
      {sheet?.kind === 'add' && <AddSheet preset={sheet.preset} roles={roles} myRole={x.myRole} onClose={() => setSheet(null)} onSent={(r) => { d.reload(); setSheet({ kind: 'code', invite: r.invite, devCode: r.devCode, fresh: true }); }} />}
      {sheet?.kind === 'code' && <CodeSheet invite={sheet.invite} devCode={sheet.devCode} fresh={sheet.fresh} onClose={() => { setSheet(null); d.reload(); }} />}
      {sheet?.kind === 'member' && <MemberSheet m={sheet.m} roles={roles} myRole={x.myRole} onClose={() => setSheet(null)} onDone={() => { setSheet(null); d.reload(); }} />}
    </Page>
  );
}

function MemberRow({ m, onOpen }) {
  return (
    <button type="button" className={`team-row ${m.status === 'paused' ? 'paused' : ''}`} onClick={onOpen}>
      <Face p={m} size={40} />
      <div className="grow">
        <b>{m.name}{m.me && <span className="small muted"> (you)</span>}</b>
        <span className="small muted">{m.phone ? '+' + m.phone : m.email}{m.branch ? ` · ${m.branch}` : ''}</span>
        {m.lastActive && <span className="small muted">Active {ago(m.lastActive)}</span>}
      </div>
      <span className={`role-pill ${m.owner ? 'owner' : ''}`}>{m.roleLabel}</span>
      {!m.owner && !m.me && <Icon name="chevron" size={16} />}
    </button>
  );
}

function RolePicker({ roles, value, onChange, myRole }) {
  const usable = roles.filter((r) => r.key !== 'owner' && (!r.ownerOnly || myRole === 'owner'));
  const groups = [['Ready-made for every business', usable.filter((r) => !r.trade && !r.custom)], ['For your kind of business', usable.filter((r) => r.trade)], ['Your own roles', usable.filter((r) => r.custom)]];
  const cur = roles.find((r) => r.key === value);
  return (
    <>
      <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Role">
        <option value="">Choose a role…</option>
        {groups.filter(([, l]) => l.length).map(([g, l]) => <optgroup key={g} label={g}>{l.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</optgroup>)}
      </select>
      {cur && <div className="role-preview">
        <div className="chips">{cur.perms.length ? cur.perms.map((p) => <span key={p} className="chip">{PERM_WORDS[p]}</span>) : <span className="chip">View screens only</span>}</div>
        <span className="small muted">Screens: {cur.tiles.includes('*') ? 'everything switched on' : cur.tiles.map((t) => TOOLS[t]?.label).filter(Boolean).join(', ') || 'none'} · {SCOPE_WORDS[cur.scope]}</span>
      </div>}
    </>
  );
}

function AddSheet({ roles, myRole, onClose, onSent, preset }) {
  const [f, setF] = useState(preset || { phone: '', name: '', role: '', branch: '', email: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => {
    e.preventDefault(); setErr('');
    if (!f.role) return setErr('Pick a role');
    setBusy(true);
    try { const r = await api('/team/invites', { method: 'POST', body: { ...f, email: (f.email || '').trim().toLowerCase() } }); feedback(true); onSent(r); } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title="Add staff" onClose={onClose}>
      <form className="stack" onSubmit={send}>
        <Field label="Their phone number" hint="The code and their private Start key go here by WhatsApp"><input inputMode="tel" autoComplete="off" placeholder="07… or 01…" value={f.phone} onChange={set('phone')} required /></Field>
        <Field label="Name"><input value={f.name} onChange={set('name')} placeholder="e.g. Wanja Kamau" required /></Field>
        <Field label="Role"><RolePicker roles={roles} value={f.role} onChange={(role) => setF({ ...f, role })} myRole={myRole} /></Field>
        <Field label="Branch (optional)"><input value={f.branch} onChange={set('branch')} placeholder="e.g. Main campus, Westlands" /></Field>
        <Field label="Email (optional)"><input type="email" inputMode="email" placeholder="name@gmail.com" value={f.email || ''} onChange={set('email')} /></Field>
        <Alert>{err}</Alert>
        <Btn loading={busy} type="submit" className="btn-lg"><Icon name="send" size={16} /> Send code to their phone</Btn>
        <p className="small muted center">Nothing happens until they accept and enter their own Start key.</p>
      </form>
    </Sheet>
  );
}

function CodeSheet({ invite, devCode, fresh, onClose }) {
  const [code, setCode] = useState(''); const [msg, setMsg] = useState({}); const [busy, setBusy] = useState(false); const [dev, setDev] = useState(devCode);
  const [done, setDone] = useState(null);
  const confirm = async (c = code) => {
    if (c.length !== 6) return;
    setBusy(true); setMsg({});
    try { const r = await api(`/team/invites/${invite.id}/confirm`, { method: 'POST', body: { code: c } }); feedback(true); setDone(r); } catch (e) { setMsg({ err: e.message }); setCode(''); } finally { setBusy(false); }
  };
  const resend = async () => { setMsg({}); try { const r = await api(`/team/invites/${invite.id}/resend`, { method: 'POST' }); setDev(r.devCode); setMsg({ ok: 'New code sent' }); } catch (e) { setMsg({ err: e.message }); } };
  if (done) return (
    <Sheet title="Accepted" onClose={onClose}>
      <div className="code-done"><span className="ok-ring"><Icon name="key" size={28} /></span>
        <b>{invite.name} accepted</b>
        <span className="small muted">A private Start key went to their phone — you won’t see it. They open Jamii, tap the prompt, read the {invite.roleLabel} job profile, agree and enter the key within 24 hours. Then their work screens appear under “My work”.</span>
        <Btn onClick={onClose}>Done</Btn></div>
    </Sheet>
  );
  return (
    <Sheet title={fresh ? 'Code sent' : 'Enter their code'} onClose={onClose}>
      <p className="small">We sent a 6-digit code to <b>{invite.name}</b>’s phone{invite.phone ? <> (+{invite.phone})</> : ''}. Ask them for it — giving it to you is how they accept the <b>{invite.roleLabel}</b> job.</p>
      <input className="code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" aria-label="6-digit code" value={code}
        onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) confirm(v); }} />
      {dev && <span className="small muted center">Test mode code: <b>{dev}</b></span>}
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <Btn loading={busy} disabled={code.length !== 6} onClick={() => confirm()}>Confirm</Btn>
      <div className="row-between"><button type="button" className="link small" onClick={resend}>Resend code</button><span className="small muted">Valid 15 min · 5 tries</span></div>
    </Sheet>
  );
}

function MemberSheet({ m, roles, myRole, onClose, onDone }) {
  const [role, setRole] = useState(m.role); const [branch, setBranch] = useState(m.branch || ''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (fn) => { setErr(''); setBusy(true); try { await fn(); feedback(true); onDone(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  return (
    <Sheet title={m.name} onClose={onClose}>
      <div className="member-head"><Face p={m} size={54} /><div><b>{m.name}</b><span className="small muted">{m.email || m.phone}</span>
        {m.consentAt && <span className="small ok-text"><Icon name="check" size={12} /> Agreed {fmtDate(m.consentAt)}</span>}</div></div>
      <Field label="Role"><RolePicker roles={roles} value={role} onChange={setRole} myRole={myRole} /></Field>
      <Field label="Branch"><input value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="All branches" /></Field>
      <Alert>{err}</Alert>
      <Btn loading={busy} onClick={() => run(() => api(`/team/members/${m.id}`, { method: 'PATCH', body: { role, branch: branch || null } }))}>Save</Btn>
      <div className="row gap">
        {m.status === 'paused'
          ? <button type="button" className="btn btn-ghost grow" onClick={() => run(() => api(`/team/members/${m.id}`, { method: 'PATCH', body: { status: 'active' } }))}><Icon name="play" size={16} /> Turn back on</button>
          : <button type="button" className="btn btn-ghost grow" onClick={() => run(() => api(`/team/members/${m.id}`, { method: 'PATCH', body: { status: 'paused' } }))}><Icon name="pause" size={16} /> Pause</button>}
        <button type="button" className="btn btn-ghost grow danger" onClick={() => window.confirm(`Remove ${m.name}?`) && run(() => api(`/team/members/${m.id}`, { method: 'DELETE' }))}>Remove</button>
      </div>
    </Sheet>
  );
}

// =============================================================== roles
export function TeamRoles() {
  const d = useAsync(() => api('/team/roles'), []);
  const me = useTeamMe();
  const [edit, setEdit] = useState(null);
  const roles = d.data?.roles || [];
  const groups = [['Every business', roles.filter((r) => !r.trade && !r.custom)], ['Your kind of business', roles.filter((r) => r.trade)], ['Your own roles', roles.filter((r) => r.custom)]];
  const canEdit = me.data?.perms?.includes('settings');
  return (
    <Page title="Roles" back="/merchant/team" action={canEdit && <button type="button" className="icon-btn" aria-label="New role" onClick={() => setEdit({ key: null, label: '', perms: ['pay'], scope: 'own', tiles: [], custom: true })}><Icon name="plus" size={20} /></button>}>
      {d.error && <Alert>{d.error}</Alert>}
      {groups.filter(([, l]) => l.length).map(([g, l]) => (
        <section key={g} className="team-sec"><h3>{g}</h3>
          {l.map((r) => (
            <button key={r.key} type="button" className="role-row" onClick={() => canEdit && r.key !== 'owner' && setEdit(r)}>
              <div className="grow"><b>{r.label}</b><span className="small muted">{r.perms.length ? r.perms.map((p) => PERM_WORDS[p]).join(' · ') : 'View screens only'}</span></div>
              {r.members > 0 && <span className="role-count">{r.members}</span>}
              {canEdit && r.key !== 'owner' && <Icon name="chevron" size={16} />}
            </button>))}
        </section>))}
      {edit && <RoleSheet r={edit} modules={d.data.modules} isOwner={me.data?.role === 'owner'} roles={roles} onClose={() => setEdit(null)} onDone={() => { setEdit(null); d.reload(); }} />}
    </Page>
  );
}

function RoleSheet({ r, modules, isOwner, roles, onClose, onDone }) {
  const [f, setF] = useState({ label: r.label, perms: r.perms, scope: r.scope, tiles: r.tiles.includes('*') ? ['*'] : r.tiles, from: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const tog = (k, v) => setF({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });
  const screens = [...new Set([...modules, 'wallet', 'paybills', 'reviews', 'printer', 'kit', 'team'])].filter((k) => TOOLS[k]);
  const copyFrom = (key) => { const b = roles.find((x) => x.key === key); if (b) setF({ ...f, from: key, perms: b.perms.filter((p) => isOwner || p !== 'payout'), scope: b.scope, tiles: b.tiles }); };
  const save = async () => {
    setErr(''); setBusy(true);
    try {
      if (r.key) await api(`/team/roles/${r.key}`, { method: 'PATCH', body: { label: f.label, perms: f.perms, scope: f.scope, tiles: f.tiles } });
      else await api('/team/roles', { method: 'POST', body: f });
      feedback(true); onDone();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Sheet title={r.key ? `Edit ${r.label}` : 'New role'} onClose={onClose}>
      <Field label="Name"><input value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} placeholder="e.g. Pool attendant" /></Field>
      {!r.key && <Field label="Start from"><select value={f.from} onChange={(e) => copyFrom(e.target.value)}><option value="">Blank</option>{roles.filter((x) => x.key !== 'owner').map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}</select></Field>}
      <b className="small">They can</b>
      {PERM_GROUPS.map(([g, list]) => (
        <div key={g} className="perm-group"><span className="perm-g">{g}</span>
          <div className="perm-list">{list.map((p) => {
            const locked = p === 'payout' && !isOwner;
            return <label key={p} className={`perm sw ${locked ? 'locked' : ''}`}><span>{PERM_WORDS[p]}</span>{p === 'payout' && <Icon name="shield" size={14} />}<input type="checkbox" role="switch" checked={f.perms.includes(p)} disabled={locked} onChange={() => tog('perms', p)} /></label>;
          })}</div>
        </div>))}
      <Field label="How much they see"><div className="seg">{Object.entries(SCOPE_WORDS).map(([k, w]) => <button key={k} type="button" className={f.scope === k ? 'on' : ''} onClick={() => setF({ ...f, scope: k })}>{w}</button>)}</div></Field>
      <b className="small">Screens on their home</b>
      <label className="perm"><input type="checkbox" checked={f.tiles.includes('*')} onChange={() => setF({ ...f, tiles: f.tiles.includes('*') ? [] : ['*'] })} /><span>Everything the business has switched on</span></label>
      {!f.tiles.includes('*') && <div className="chips pick">{screens.map((k) => <button key={k} type="button" className={`chip ${f.tiles.includes(k) ? 'on' : ''}`} onClick={() => tog('tiles', k)}><Icon name={TOOLS[k].icon} size={14} /> {TOOLS[k].label}</button>)}</div>}
      <p className="small muted">Payouts only ever go to the business’s own Jamii Wallet or bank — never to staff.</p>
      <Alert>{err}</Alert>
      <Btn loading={busy} onClick={save}>{r.key ? 'Save role' : 'Create role'}</Btn>
      {r.custom && r.key && <button type="button" className="link danger small" onClick={async () => { try { await api(`/team/roles/${r.key}`, { method: 'DELETE' }); onDone(); } catch (e) { setErr(e.message); } }}>Delete role</button>}
    </Sheet>
  );
}

const ACT = { 'staff.invite': 'invited', 'staff.invite_resend': 'resent a code to', 'staff.consent': 'agreed to join', 'staff.confirm': 'confirmed the code for', 'staff.joined': 'signed in and joined', 'staff.pause': 'paused', 'staff.resume': 'turned back on',
  'staff.change': 'changed access for', 'staff.remove': 'removed', 'staff.leave': 'left the business', 'staff.invite_cancel': 'cancelled the invite for', 'role.create': 'created role', 'role.change': 'changed role', 'business.setup': 'set the business type', 'integration.webhook': 'changed where payment news is sent', 'integration.api_key': 'made a new API key' };
export function TeamActivity() {
  const d = useAsync(() => api('/team/activity'), []);
  return (
    <Page title="Activity log" back="/merchant/team">
      {d.error && <Alert>{d.error}</Alert>}
      <div className="act-list">{(d.data?.items || []).map((a) => (
        <div key={a.id} className="act-row"><span className="act-dot" /><div className="grow"><span><b>{a.name || a.detail?.email || 'Someone'}</b> {ACT[a.action] || a.action.replace(/[._]/g, ' ')} {a.detail?.email && a.name ? <b>{a.detail.email}</b> : ''}{a.detail?.label ? <b> {a.detail.label}</b> : ''}{a.detail?.role ? <span className="muted"> · {a.detail.role.replace(/_/g, ' ')}</span> : ''}</span><span className="small muted">{ago(a.created_at)}</span></div></div>))}
      </div>
    </Page>
  );
}

// =============================================================== business type & screens
export function BusinessSetup() {
  const cat = useAsync(() => api('/biz/catalog'), []);
  const cur = useAsync(() => api('/team/setup'), []);
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [f, setF] = useState(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (cur.data && !f) setF({ orgKind: cur.data.orgKind || '', category: cur.data.setupDone ? cur.data.category : '', sub: cur.data.setupDone ? cur.data.sub : '', answers: cur.data.answers || {}, modules: cur.data.customModules ? cur.data.modules : null, tier: cur.data.tierOverride }); }, [cur.data, f]);
  const C = cat.data?.categories || [];
  const c = C.find((x) => x.key === f?.category);
  const defaults = useMemo(() => (c ? [...new Set([...c.modules, ...c.questions.filter((q) => f.answers[q.key]).map((q) => q.module)])] : []), [c, f]);
  const mods = f?.modules || defaults;
  if (!f || !C.length) return <Page title="Business type" back="/merchant">{cat.error || cur.error ? <Alert>{cat.error || cur.error}</Alert> : <div className="lv-skel"><div /><div /></div>}</Page>;
  const save = async () => {
    setErr(''); setBusy(true);
    try { await api('/team/setup', { method: 'PUT', body: { orgKind: f.orgKind || undefined, category: f.category, sub: f.sub, answers: f.answers, modules: f.modules, tier: f.tier ?? null } }); feedback(true); nav('/merchant'); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const steps = ['Type', 'Kind', 'Questions', 'Screens'];
  return (
    <Page title="Business type" back="/merchant">
      <div className="steps">{steps.map((s, i) => <button key={s} type="button" disabled={i > 0 && !f.category || i > 1 && !f.sub} className={i === step ? 'on' : i < step ? 'done' : ''} onClick={() => setStep(i)}><i>{i < step ? '✓' : i + 1}</i>{s}</button>)}</div>
      {step === 0 && <>
        <p className="lead">What are you?</p>
        <div className="org-kinds">{(cat.data.orgKinds || []).map((o) => <button key={o.key} type="button" className={`org-kind ${f.orgKind === o.key ? 'on' : ''}`} onClick={() => setF({ ...f, orgKind: o.key })}><Icon name={o.icon} size={20} /><b>{o.label}</b><span>{o.sub}</span></button>)}</div>
        <p className="lead">{f.orgKind === 'institution' ? 'What kind of institution?' : 'What do you do?'}</p>
        <div className="cat-grid">{[...C].sort((a1, b1) => { const pick = cat.data.orgCats?.[f.orgKind]; if (!pick) return 0; const ia = pick.indexOf(a1.key), ib = pick.indexOf(b1.key); return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib); }).map((x) => <button key={x.key} type="button" className={`cat-tile ${f.category === x.key ? 'on' : ''}`} onClick={() => { setF({ ...f, category: x.key, sub: x.subs.length === 1 ? x.subs[0].key : '', answers: {}, modules: null }); setStep(1); }}><Icon name={x.icon} size={24} /><b>{x.label}</b><span>{x.subs.slice(0, 3).map((s) => s.label).join(', ')}…</span></button>)}</div>
      </>}
      {step === 1 && c && <>
        <p className="lead">{c.label}: which one?</p>
        <div className="chips pick big">{c.subs.map((s) => <button key={s.key} type="button" className={`chip ${f.sub === s.key ? 'on' : ''}`} onClick={() => { setF({ ...f, sub: s.key }); setStep(2); }}>{s.label}</button>)}</div>
      </>}
      {step === 2 && c && <>
        <p className="lead">A few quick questions</p>
        <div className="stack">{c.questions.map((q) => (
          <div key={q.key} className="q-row"><span className="grow">{q.label}</span><div className="seg mini">{[[true, 'Yes'], [false, 'No']].map(([v, t]) => <button key={t} type="button" className={!!f.answers[q.key] === v ? 'on' : ''} onClick={() => setF({ ...f, answers: { ...f.answers, [q.key]: v }, modules: null })}>{t}</button>)}</div></div>))}
          {!c.questions.length && <p className="small muted">Nothing to ask.</p>}
        </div>
        <Btn onClick={() => setStep(3)}>Next</Btn>
      </>}
      {step === 3 && c && <>
        <p className="lead">Your screens</p>
        <p className="small muted">Switched on for {c.subs.find((s) => s.key === f.sub)?.label || c.label}. Tap to add or remove; staff only ever see the screens their role allows.</p>
        <div className="mod-grid">{cat.data.modules.filter((k) => TOOLS[k]).map((k) => { const on = mods.includes(k); return (
          <button key={k} type="button" className={`mod ${on ? 'on' : ''}`} onClick={() => setF({ ...f, modules: on ? mods.filter((x) => x !== k) : [...mods, k] })}>
            <i className={`tool-ico tone-${TOOLS[k].tone}`}><Icon name={TOOLS[k].icon} size={18} /></i><b>{TOOLS[k].label}</b><span className="mod-check">{on ? <Icon name="check" size={14} /> : null}</span></button>); })}</div>
        {f.modules && <button type="button" className="link small" onClick={() => setF({ ...f, modules: null })}>Back to the defaults for this type</button>}
        <Field label="Tier" hint="Worked out from your staff count unless you pick one"><select value={f.tier || ''} onChange={(e) => setF({ ...f, tier: e.target.value || null })}><option value="">Automatic{cur.data?.tier ? ` (now ${cur.data.tier.label})` : ''}</option>{cat.data.tiers.map((t) => <option key={t.key} value={t.key}>{t.label} — {t.who}</option>)}</select></Field>
        <div className="card stack"><b className="small">Ready-made staff roles for this type</b><div className="chips">{c.roles.filter((r) => r.trade).map((r) => <span key={r.key} className="chip">{r.label}</span>)}</div><span className="small muted">Plus Owner, Admin, Branch manager, Supervisor, Accountant, Cashier, Sales attendant, Stock keeper, Delivery, Marketing and Viewer.</span></div>
        <Alert>{err}</Alert>
        <Btn loading={busy} className="btn-lg" onClick={save}>Save</Btn>
      </>}
    </Page>
  );
}