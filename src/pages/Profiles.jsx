/**
 * v12 Jamii Profiles: search people and companies, a profile that works as a CV (skills, experience, education,
 * certificates), connect, my connections, endorsements ("trusted by" when a business endorses), comments,
 * inbox, follow companies and get their job alerts, jobs board and applying with your profile.
 */
import { LeaderBadges } from './Leaders.jsx';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, uploadMedia } from '../api.js';
import { useAuth } from '../auth.jsx';
import Icon from '../components/Icon.jsx';
import { Alert, Btn, DraftBar, Field, Page, VerifiedTick, useAsync, useDraft } from '../components/ui.jsx';
import { SaveJobButton } from './plus/Social.jsx';
import { HubSwitch, Img } from './Market.jsx';
import { askSignIn } from '../components/SignIn.jsx';
import Engage from '../components/Engage.jsx';
import { shrinkDoc } from './Join.jsx';
import { ReportButton } from '../components/Report.jsx';

const JOB_TYPE = { full_time: 'Full time', part_time: 'Part time', contract: 'Contract', internship: 'Internship', gig: 'Gig' };
const initials = (n = '') => n.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
const title = (n = '') => n.split(' ').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ');
function Avatar({ src, name, size = 'md' }) {
  return src ? <Img className={`avatar ${size} photo`} src={src} seed={name} alt="" /> : <span className={`avatar ${size}`}>{initials(name)}</span>;
}
function PersonRow({ p, right }) {
  return (
    <Link to={`/profiles/${p.user_id}`} className="person-card">
      <Avatar src={p.photo_url} name={p.name} />
      <div className="grow"><b>{title(p.username && p.username.length < 3 ? p.name : p.name)}</b>{p.verified && <VerifiedTick size={13} />}
        {p.headline && <div className="small">{p.headline}</div>}
        <div className="small muted">{[p.location, p.connections != null ? `${p.connections} connections` : null, p.trusted_by ? `🛡 trusted by ${p.trusted_by}` : null].filter(Boolean).join(' · ')}</div>
      </div>
      {right || (p.open_to_work && <span className="tag ok">Open to work</span>)}
    </Link>
  );
}

export function ProfilesHome() {
  const [tab, setTab] = useState('people');
  const [typed, setTyped] = useState(''); const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(typed.trim()), 300); return () => clearTimeout(t); }, [typed]);
  const s = useAsync(() => (tab === 'people' || tab === 'companies' ? api(`/profiles/search?q=${encodeURIComponent(q)}${open ? '&open=1' : ''}`) : Promise.resolve(null)), [q, tab, open]);
  const mine = useAsync(() => api('/profiles/me'), []);
  const me = mine.data?.profile;
  return (
    <Page title="Jamii Profiles" subtitle="People · companies · jobs" back="/">
      <HubSwitch on="profiles" />
      <div className="hub-crosslinks"><Link to="/onea"><Icon name="users" size={15} /> Onea</Link><Link to="/market/auctions"><Icon name="gavel" size={15} /> Auctions</Link><Link to="/live"><Icon name="broadcast" size={15} /> Jamii Live</Link></div>
      <Link to="/profiles/me/edit" className="me-card">
        <Avatar src={me?.photo_url} name={mine.data?.name || ''} />
        <div className="grow"><b>{me?.headline ? title(mine.data?.name || '') : 'Create your Jamii Profile'}</b><span className="small">{me?.headline || 'Your CV on Jamii — skills, experience, certificates. Get found and connect.'}</span>
          {me && <span className="small">{me.is_public ? '🌍 Public' : '🔒 Only connections can see it'}</span>}</div>
        <Icon name="chevron" size={18} />
      </Link>
      <div className="tabs scroll" role="tablist">{[['people', 'People'], ['companies', 'Companies'], ['jobs', 'Jobs'], ['mine', 'My connections']].map(([k, v]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v}</button>)}</div>
      {(tab === 'people' || tab === 'companies') && <>
        <div className="search-row with-ico pin-top"><Icon name="search" size={18} /><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={tab === 'people' ? 'Search names, skills, towns…' : 'Search companies…'} aria-label="Search" /></div>
        {tab === 'people' && <label className="check small"><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> <span>Only people open to work</span></label>}
        {s.error && <Alert>{s.error}</Alert>}
        {tab === 'people' && <div className="stack">{(s.data?.people || []).map((p) => <PersonRow key={p.user_id} p={p} />)}{s.data && !s.data.people.length && <p className="muted center">No one found.</p>}</div>}
        {tab === 'companies' && <div className="stack">{(s.data?.companies || []).map((c) => <CompanyRow key={c.id} c={c} onChanged={s.reload} />)}{s.data && !s.data.companies.length && <p className="muted center">No companies found.</p>}</div>}
      </>}
      {tab === 'jobs' && <JobsList embedded />}
      {tab === 'mine' && <Connections />}
    </Page>
  );
}
function CompanyRow({ c, onChanged }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="person-card">
      <Link to={`/market/shop/${c.id}`}><Img className="shop-logo sm" src={c.logo_url} seed={c.id} alt="" /></Link>
      <Link to={`/market/shop/${c.id}`} className="grow"><b>{c.name}</b> <VerifiedTick size={13} title="Verified business" /><div className="small muted">{c.area || ''} · {c.followers} followers{c.jobs ? ` · ${c.jobs} jobs open` : ''}</div></Link>
      <Btn variant={c.following ? 'ghost' : 'primary'} className="btn-sm" loading={busy} onClick={async () => { setBusy(true); try { await api(`/market/shops/${c.id}/follow`, { method: 'POST' }); onChanged(); } finally { setBusy(false); } }}>{c.following ? 'Following' : 'Follow'}</Btn>
    </div>
  );
}
function Connections() {
  const d = useAsync(() => api('/profiles/connections'), []);
  const respond = async (id, accept) => { await api(`/profiles/u/${id}/respond`, { method: 'POST', body: { accept } }); d.reload(); };
  if (!d.data) return d.error ? <Alert>{d.error}</Alert> : null;
  return (
    <div className="stack">
      {d.data.received.length > 0 && <section className="stack"><h3 className="section-title">Requests ({d.data.received.length})</h3>
        {d.data.received.map((p) => <PersonRow key={p.user_id} p={p} right={<div className="row gap" onClick={(e) => e.preventDefault()}><Btn className="btn-sm" onClick={() => respond(p.user_id, true)}>Accept</Btn><Btn className="btn-sm" variant="ghost" onClick={() => respond(p.user_id, false)}>Ignore</Btn></div>} />)}</section>}
      <h3 className="section-title">Connected ({d.data.connected.length})</h3>
      {d.data.connected.map((p) => <PersonRow key={p.user_id} p={p} />)}
      {!d.data.connected.length && <p className="muted center small">No connections yet — search people and tap Connect.</p>}
      {d.data.sent.length > 0 && <><h3 className="section-title">Waiting ({d.data.sent.length})</h3>{d.data.sent.map((p) => <PersonRow key={p.user_id} p={p} right={<span className="tag">Sent</span>} />)}</>}
      <h3 className="section-title">Companies I follow ({d.data.following.length})</h3>
      {d.data.following.map((c) => <Link key={c.id} to={`/market/shop/${c.id}`} className="person-card"><Img className="shop-logo sm" src={c.logo_url} seed={c.id} alt="" /><b className="grow">{c.name}</b>{c.jobs > 0 && <span className="tag ok">{c.jobs} jobs</span>}</Link>)}
    </div>
  );
}

// ---------------------------------------------------------------- a profile
export function ProfileView() {
  const { id } = useParams(); const nav = useNavigate(); const { user } = useAuth();
  const d = useAsync(() => api(`/profiles/u/${id}`), [id]);
  const [tab, setTab] = useState('cv');
  const [msg, setMsg] = useState({}); const [busy, setBusy] = useState('');
  const [comment, setComment] = useState(''); const [end, setEnd] = useState({ shopId: '', skill: '', note: '' }); const [showEnd, setShowEnd] = useState(false);
  const act = async (k, fn) => { setBusy(k); setMsg({}); try { const out = await fn(); if (out) setMsg({ ok: out }); d.reload(); } catch (x) { setMsg({ err: x.message }); } finally { setBusy(''); } };
  const x = d.data?.user ? d.data : null;
  if (!x) return <Page title="Profile" back="/profiles">{d.error && <Alert>{d.error}</Alert>}</Page>;
  const p = x.profile; const u = x.user; const me = x.state === 'me';
  const connectBtn = { none: ['Connect', 'primary'], sent: ['Request sent', 'ghost'], received: ['Accept request', 'primary'], connected: ['Connected ✓', 'ghost'] }[x.state];
  return (
    <Page title={title(u.name)} subtitle="Jamii Profile" back={-1} action={me && <Link className="icon-btn" to="/profiles/me/edit" aria-label="Edit"><Icon name="settings" size={20} /></Link>}>
      <section className="profile-head card">
        <Avatar src={p.photo_url} name={u.name} size="xl" />
        <h2>{title(u.name)} {u.verified && <VerifiedTick size={18} />}</h2>
        {u.username && <span className="small muted">@{u.username}</span>}
        {p.headline && <p className="headline">{p.headline}</p>}
        <span className="small muted">{[p.location, `${x.connections.length} connections`, x.mutual ? `${x.mutual} mutual` : null].filter(Boolean).join(' · ')}</span>
        {p.open_to_work && <span className="tag ok">Open to work</span>}
        {x.trustedBy.length > 0 && <div className="trusted-by"><Icon name="verified" size={16} /> Trusted by {x.trustedBy.slice(0, 3).map((e) => e.shop_name).join(', ')}{x.trustedBy.length > 3 ? ` +${x.trustedBy.length - 3}` : ''}</div>}
        {!me && <div className="row gap wrap-row center-row">
          {x.state === 'connected'
            ? <Btn variant="ghost" loading={busy === 'c'} onClick={() => window.confirm('Remove this connection?') && act('c', async () => { await api(`/profiles/u/${id}/connect`, { method: 'DELETE' }); return 'Removed'; })}>{connectBtn[0]}</Btn>
            : <Btn variant={connectBtn[1]} disabled={x.state === 'sent'} loading={busy === 'c'} onClick={() => act('c', async () => { const r = await api(`/profiles/u/${id}/connect`, { method: 'POST' }); return r.state === 'connected' ? 'Connected ✓' : 'Request sent'; })}><Icon name="handshake" size={16} /> {connectBtn[0]}</Btn>}
          <Btn variant="ghost" loading={busy === 'm'} onClick={() => act('m', async () => { const r = await api('/chat/direct', { method: 'POST', body: { userId: id } }); nav(`/chat/${r.id}`); return null; })}><Icon name="chat" size={16} /> Inbox</Btn>
          {(x.state === 'connected' || x.myShops.length > 0) && <Btn variant="ghost" onClick={() => setShowEnd(!showEnd)}><Icon name="star" size={16} /> Endorse</Btn>}
        </div>}
      </section>
      <LeaderBadges kind="u" id={id} />
      {!me && <Engage kind="u" id={id} name={u.name} endorse={false} comments={false} shareText={`${u.name} on Jamii Profiles`} />}
      {showEnd && <section className="card stack">
        <b>Endorse {title(u.name).split(' ')[0]}</b>
        {x.myShops.length > 0 && <Field label="Endorse as" hint="A business endorsement shows as “Trusted by”"><select value={end.shopId} onChange={(e) => setEnd({ ...end, shopId: e.target.value })}><option value="">Myself</option>{x.myShops.map((s) => <option key={s.id} value={s.id}>{s.name} (business)</option>)}</select></Field>}
        <Field label="Skill (optional)"><select value={end.skill} onChange={(e) => setEnd({ ...end, skill: e.target.value })}><option value="">—</option>{(p.skills || []).map((s) => <option key={s}>{s}</option>)}</select></Field>
        <Field label="A few words"><input value={end.note} onChange={(e) => setEnd({ ...end, note: e.target.value })} placeholder="e.g. Reliable and on time" /></Field>
        <Btn loading={busy === 'e'} onClick={() => act('e', async () => { await api(`/profiles/u/${id}/endorse`, { method: 'POST', body: { ...end, shopId: end.shopId || null } }); setShowEnd(false); return 'Endorsed ✓'; })}>Endorse</Btn>
      </section>}
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
      <div className="tabs scroll" role="tablist">{[['cv', 'CV'], ['endorse', `Endorsed (${x.endorsements.length})`], ['people', `Network`], ['comments', `Comments (${x.comments.length})`]].map(([k, v]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{v}</button>)}</div>
      {tab === 'cv' && <div className="stack">
        {p.about && <section className="card"><h3 className="cv-h">About</h3><p className="pre">{p.about}</p></section>}
        {p.skills?.length > 0 && <section className="card"><h3 className="cv-h">Skills</h3><div className="chips">{p.skills.map((s) => <span key={s} className="chip static">{s}{x.endorsements.some((e) => e.skill === s) ? ` · ${x.endorsements.filter((e) => e.skill === s).length}★` : ''}</span>)}</div></section>}
        {p.experience?.length > 0 && <section className="card"><h3 className="cv-h">Experience</h3><ol className="timeline">{p.experience.map((e, k) => <li key={k}><b>{e.title}</b>{e.org && <span> · {e.org}</span>}<div className="small muted">{[e.from, e.to].filter(Boolean).join(' – ')}</div>{e.note && <p className="small">{e.note}</p>}</li>)}</ol></section>}
        {p.education?.length > 0 && <section className="card"><h3 className="cv-h">Education</h3><ol className="timeline">{p.education.map((e, k) => <li key={k}><b>{e.school}</b>{e.course && <div className="small">{e.course}</div>}<div className="small muted">{[e.from, e.to].filter(Boolean).join(' – ')}</div></li>)}</ol></section>}
        {p.certificates?.length > 0 && <section className="card"><h3 className="cv-h">Certificates</h3><div className="cert-grid">{p.certificates.map((c, k) => (
          <a key={k} className="cert" href={c.url || undefined} target="_blank" rel="noreferrer noopener">{c.url ? <Img src={c.url} seed={c.name} alt="" /> : <span className="cert-ico"><Icon name="doc" size={28} /></span>}<b>{c.name}</b><span className="small muted">{[c.issuer, c.year].filter(Boolean).join(' · ')}</span></a>
        ))}</div></section>}
        {x.shops.length > 0 && <section className="card"><h3 className="cv-h">Businesses</h3>{x.shops.map((s) => <Link key={s.id} to={`/market/shop/${s.id}`} className="row gap"><Img className="shop-logo sm" src={s.logo_url} seed={s.id} alt="" /><b>{s.name}</b><VerifiedTick size={13} /></Link>)}</section>}
        {!p.about && !p.skills?.length && !p.experience?.length && <p className="muted center">{me ? <Link className="link" to="/profiles/me/edit">Fill in your CV</Link> : 'Nothing here yet.'}</p>}
      </div>}
      {tab === 'endorse' && <div className="stack">{x.endorsements.map((e) => (
        <div key={e.id} className={`card endorse ${e.by_shop_id ? 'biz' : ''}`}>
          {e.by_shop_id ? <Img className="shop-logo sm" src={e.shop_logo} seed={e.by_shop_id} alt="" /> : <Avatar name={e.by_name} size="sm" />}
          <div className="grow"><b>{e.by_shop_id ? <>{e.shop_name} <span className="tag ok">Trusted by</span></> : <Link to={`/profiles/${e.by_user_id}`}>{e.by_name}</Link>}</b>{e.skill && <div className="small">for {e.skill}</div>}{e.note && <p className="small">“{e.note}”</p>}</div>
        </div>
      ))}{!x.endorsements.length && <p className="muted center">No endorsements yet.</p>}</div>}
      {tab === 'people' && <div className="stack">
        <h3 className="section-title">Connections ({x.connections.length})</h3>
        {x.connections.map((c) => <PersonRow key={c.user_id} p={c} />)}
        <h3 className="section-title">Businesses followed ({x.following.length})</h3>
        <div className="chips">{x.following.map((s) => <Link key={s.id} to={`/market/shop/${s.id}`} className="chip">{s.name}</Link>)}</div>
      </div>}
      {tab === 'comments' && <div className="stack">
        <div className="row gap"><input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Write a comment…" aria-label="Comment" /><Btn disabled={!comment.trim()} loading={busy === 'cm'} onClick={() => act('cm', async () => { await api(`/profiles/u/${id}/comments`, { method: 'POST', body: { body: comment } }); setComment(''); return null; })}><Icon name="send" size={18} /></Btn></div>
        {x.comments.map((c) => <div key={c.id} className="card comment"><b><Link to={`/profiles/${c.by_user_id}`}>{c.by_name}</Link></b>{c.by_verified && <VerifiedTick size={12} />}<p>{c.body}</p>
          {(me || c.by_user_id === user?.id) && <button className="link small" onClick={() => act('d' + c.id, async () => { await api(`/profiles/comments/${c.id}`, { method: 'DELETE' }); return 'Removed'; })}>Remove</button>}</div>)}
        {!x.comments.length && <p className="muted center small">No comments yet.</p>}
      </div>}
    </Page>
  );
}

// ---------------------------------------------------------------- edit my CV
export function ProfileEdit() {
  const nav = useNavigate();
  const d = useAsync(() => api('/profiles/me'), []);
  // unsaved changes are kept as a draft (refresh, lost connection, another device) and offered back with Restore
  const [f, setF, draft] = useDraft('profile:cv', null); const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [up, setUp] = useState('');
  const { user } = useAuth();
  useEffect(() => { const p = d.data?.profile; if (p && !f) draft.setBase({ isPublic: p.is_public, headline: p.headline || '', about: p.about || '', location: p.location || '', photoUrl: p.photo_url || '', coverUrl: p.cover_url || '', openToWork: p.open_to_work, skills: (p.skills || []).join(', '), experience: p.experience || [], education: p.education || [], certificates: p.certificates || [] }); }, [d.data]);
  if (!f) return <Page title="My Jamii Profile" back="/profiles">{d.error && <Alert>{d.error}</Alert>}</Page>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const list = (k, blank) => ({
    add: () => setF({ ...f, [k]: [...f[k], blank] }),
    del: (i) => setF({ ...f, [k]: f[k].filter((_, j) => j !== i) }),
    set: (i, key) => (e) => setF({ ...f, [k]: f[k].map((x, j) => (j === i ? { ...x, [key]: e.target.value } : x)) }),
  });
  const ex = list('experience', { title: '', org: '', from: '', to: '', note: '' });
  const ed = list('education', { school: '', course: '', from: '', to: '' });
  const ce = list('certificates', { name: '', issuer: '', year: '', url: '' });
  const photo = (k, side) => async (e) => {
    const x = e.target.files?.[0]; e.target.value = ''; if (!x) return; setUp(k); setErr('');
    try { const b = await (await fetch(await shrinkDoc(x, side))).blob(), r = await uploadMedia(new File([b], 'photo.jpg', { type: 'image/jpeg' })); setF((o) => ({ ...o, [k]: r.url })); } catch (z) { setErr(z.message); } finally { setUp(''); }
  };
  const save = async () => {
    setBusy(true); setErr('');
    try {
      await api('/profiles/me', {
        method: 'PUT', body: {
          ...f, skills: f.skills.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 30),
          experience: f.experience.filter((x) => x.title.trim()), education: f.education.filter((x) => x.school.trim()), certificates: f.certificates.filter((x) => x.name.trim())
        }
      });
      draft.clear();
      nav(`/onea/u/${user.id}`);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <Page title="My Jamii Profile" subtitle="Your CV" back="/profiles">
      <DraftBar draft={draft} what="profile edit" />
      <section className="pe">
        <label className="pe-c">{f.coverUrl && <img src={f.coverUrl} alt="" />}<span><Icon name="image" size={18} /> {up === 'coverUrl' ? 'Uploading…' : f.coverUrl ? 'Change cover' : 'Add a cover photo'}</span><input type="file" accept="image/*" hidden onChange={photo('coverUrl', 1600)} /></label>
        <label className="pe-f">{f.photoUrl ? <img src={f.photoUrl} alt="" /> : <Icon name="user" size={40} />}<span>{up === 'photoUrl' ? 'Uploading…' : 'My photo'}</span><input type="file" accept="image/*" hidden onChange={photo('photoUrl', 700)} /></label>
      </section>
      <section className="card stack">
        <label className="switch-row"><span className="grow"><b>Public profile</b><span className="small muted">Anyone on Jamii can find you and see your CV</span></span><input type="checkbox" checked={f.isPublic} onChange={set('isPublic')} /></label>
        <label className="switch-row"><span className="grow"><b>Open to work</b><span className="small muted">Shows a badge to companies</span></span><input type="checkbox" checked={f.openToWork} onChange={set('openToWork')} /></label>
      </section>
      <section className="card stack">
        <Field label="Headline"><input value={f.headline} onChange={set('headline')} placeholder="e.g. Electrician · solar installs" /></Field>
        <Field label="Town"><input value={f.location} onChange={set('location')} placeholder="e.g. Kasarani, Nairobi" /></Field>
        <Field label="About you"><textarea rows={4} value={f.about} onChange={set('about')} /></Field>
        <Field label="Skills (comma separated)"><input value={f.skills} onChange={set('skills')} placeholder="Wiring, Solar, CCTV" /></Field>
      </section>
      <section className="card stack"><h3 className="cv-h">Experience</h3>
        {f.experience.map((x, i) => <div key={i} className="cv-item stack"><div className="row gap"><input aria-label="Job title" placeholder="Job title" value={x.title} onChange={ex.set(i, 'title')} /><input aria-label="Where" placeholder="Company" value={x.org} onChange={ex.set(i, 'org')} /></div><div className="row gap"><input aria-label="From" placeholder="From (2019)" value={x.from} onChange={ex.set(i, 'from')} /><input aria-label="To" placeholder="To (Now)" value={x.to} onChange={ex.set(i, 'to')} /><button className="icon-btn" aria-label="Remove" onClick={() => ex.del(i)}><Icon name="close" size={16} /></button></div><input aria-label="What you did" placeholder="What you did" value={x.note || ''} onChange={ex.set(i, 'note')} /></div>)}
        <button className="link" onClick={ex.add}>+ Add experience</button></section>
      <section className="card stack"><h3 className="cv-h">Education</h3>
        {f.education.map((x, i) => <div key={i} className="cv-item stack"><div className="row gap"><input aria-label="School" placeholder="School / college" value={x.school} onChange={ed.set(i, 'school')} /><input aria-label="Course" placeholder="Course" value={x.course} onChange={ed.set(i, 'course')} /></div><div className="row gap"><input aria-label="From" placeholder="From" value={x.from} onChange={ed.set(i, 'from')} /><input aria-label="To" placeholder="To" value={x.to} onChange={ed.set(i, 'to')} /><button className="icon-btn" aria-label="Remove" onClick={() => ed.del(i)}><Icon name="close" size={16} /></button></div></div>)}
        <button className="link" onClick={ed.add}>+ Add education</button></section>
      <section className="card stack"><h3 className="cv-h">Certificates</h3>
        {f.certificates.map((x, i) => <div key={i} className="cv-item stack"><div className="row gap"><input aria-label="Certificate" placeholder="Certificate name" value={x.name} onChange={ce.set(i, 'name')} /><input aria-label="Issued by" placeholder="Issued by" value={x.issuer} onChange={ce.set(i, 'issuer')} /></div><div className="row gap"><input aria-label="Year" placeholder="Year" value={x.year} onChange={ce.set(i, 'year')} /><input aria-label="Picture link" placeholder="Picture/PDF link https://…" value={x.url} onChange={ce.set(i, 'url')} /><button className="icon-btn" aria-label="Remove" onClick={() => ce.del(i)}><Icon name="close" size={16} /></button></div></div>)}
        <button className="link" onClick={ce.add}>+ Add certificate</button></section>
      <Alert>{err}</Alert>
      <div className="pay-bar"><span className="small muted grow">{draft.status ? <DraftBar draft={{ ...draft, found: null }} /> : 'Updates show on your profile at once'}</span><Btn className="btn-lg" loading={busy} onClick={save}>Save profile</Btn></div>
    </Page>
  );
}

// ---------------------------------------------------------------- jobs
export function JobsList({ embedded }) {
  const [typed, setTyped] = useState(''); const [q, setQ] = useState(''); const [following, setFollowing] = useState(false);
  useEffect(() => { const t = setTimeout(() => setQ(typed.trim()), 300); return () => clearTimeout(t); }, [typed]);
  const { user } = useAuth();
  const d = useAsync(() => api(`/profiles/jobs?q=${encodeURIComponent(q)}${following ? '&following=1' : ''}`), [q, following]);
  const body = <>
    <div className="search-row with-ico pin-top"><Icon name="search" size={18} /><input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search jobs, companies, towns…" aria-label="Search jobs" /></div>
    {user && <label className="check small"><input type="checkbox" checked={following} onChange={(e) => setFollowing(e.target.checked)} /> <span>Only companies I follow</span></label>}
    {d.error && <Alert>{d.error}</Alert>}
    <div className="stack">{(d.data?.jobs || []).map((j) => (
      <Link key={j.id} to={`/jobs/${j.id}`} className="card job-card">
        <Img className="shop-logo sm" src={j.logo_url} seed={j.shop_id} alt="" />
        <div className="grow"><b>{j.title}</b><div className="small">{j.company} <VerifiedTick size={12} /></div><div className="small muted">{[JOB_TYPE[j.job_type], j.location, j.pay].filter(Boolean).join(' · ')}</div></div>
        {j.applied ? <span className="tag ok">Applied</span> : <Icon name="chevron" size={18} />}
      </Link>
    ))}{d.data && !d.data.jobs.length && <div className="empty-card"><Icon name="briefcase" size={28} /><b>No jobs found</b><span className="small muted">Follow companies to get job alerts.</span></div>}</div>
  </>;
  return embedded ? body : <Page title="Jobs" subtitle="Jamii Profiles" back="/profiles">{body}</Page>;
}
export function JobPage() {
  const { id } = useParams(), { user } = useAuth();
  const d = useAsync(() => api(`/profiles/jobs/${id}`), [id, user?.id]);
  const [note, setNote] = useState(''); const [msg, setMsg] = useState({}); const [busy, setBusy] = useState(false);
  const j = d.data?.job;
  if (!j) return <Page title="Job" back="/jobs">{d.error && <Alert>{d.error}</Alert>}</Page>;
  const apply = async () => { setBusy(true); setMsg({}); try { await api(`/profiles/jobs/${id}/apply`, { method: 'POST', body: { note } }); setMsg({ ok: 'Applied ✓ — the company can see your Jamii Profile' }); d.reload(); } catch (x) { setMsg({ err: x.message, code: x.code }); } finally { setBusy(false); } };
  return (
    <Page title={j.title} subtitle={j.company} back={-1}>
      <section className="card stack">
        <div className="shop-row"><Img className="shop-logo sm" src={j.logo_url} seed={j.shop_id} alt="" /><div className="grow"><Link to={`/market/shop/${j.shop_id}`}><b>{j.company}</b></Link> <VerifiedTick size={13} /></div></div>
        <h2>{j.title}</h2>
        <div className="item-tags"><span className="tag">{JOB_TYPE[j.job_type]}</span>{j.location && <span className="tag"><Icon name="pin" size={12} /> {j.location}</span>}{j.pay && <span className="tag ok">{j.pay}</span>}{j.closes_on && <span className="tag">Closes {new Date(j.closes_on).toLocaleDateString('en-KE')}</span>}</div>
        {j.description && <p className="pre">{j.description}</p>}
        {user && !d.data.mine && <div className="row wrap"><SaveJobButton jobId={id} /><Link to="/jobs/my" className="btn btn-ghost btn-small">My jobs</Link><ReportButton type="job" id={id} name={`${j.title}, ${j.company}`} className="btn btn-ghost btn-small" /></div>}
      </section>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}{msg.code === 'NEED_PROFILE' && <> <Link className="link" to="/profiles/me/edit">Fill in my profile</Link></>}</Alert>
      {!user && <section className="card stack"><b>Want this job?</b><span className="small muted">Join Jamii free. Your Jamii profile is your CV, so you apply with one tap.</span><Btn onClick={askSignIn}>Sign in to apply</Btn></section>}
      {user && !d.data.mine && (d.data.applied ? <span className="status-pill ok center">You applied ✓</span> : <section className="card stack">
        <Field label="Short note to the company (optional)"><textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        <Btn loading={busy} onClick={apply}>Apply with my Jamii Profile</Btn>
      </section>)}
      {d.data.mine && <section className="stack"><h3 className="section-title">Applicants ({d.data.applicants.length})</h3>
        {d.data.applicants.map((a) => <PersonRow key={a.id} p={a} right={<span className="small muted">{new Date(a.created_at).toLocaleDateString('en-KE')}</span>} />)}
        <Btn variant="danger-soft" onClick={async () => { await api(`/profiles/jobs/${id}/close`, { method: 'POST' }); d.reload(); }}>Close this job</Btn>
      </section>}
    </Page>
  );
}