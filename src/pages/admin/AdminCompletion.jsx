// NEW: src/pages/admin/AdminCompletion.jsx
import { useMemo, useState } from 'react';
import { Page } from '../../components/ui.jsx';

const GROUPS = [
  { id: 'business', title: 'Business management', items: [
    'Business registration and KYC workflow', 'Business dashboard and financial KPIs',
    'Full accounting and reconciliation', 'KRA eTIMS integration', 'Inventory and warehouse management',
    'Staff HR and payroll', 'Customer CRM and loyalty', 'Online storefront and order management',
    'Branch performance management', 'Business security and audit trails',
  ]},
  { id: 'media', title: 'TV and radio', items: [
    'Verified Kenyan and international TV directory', 'Working authorised live TV streams',
    'Complete radio streaming directory', 'TV programme guide and schedules',
    'Channel logos and programme artwork', 'Channel favourites and viewing history',
    'Premium channel subscriptions', 'TV parental controls', 'Radio programme information',
    'TV advertising management',
  ]},
  { id: 'live', title: 'Jamii Live', items: [
    'Real Cloudflare broadcasting integration', 'OBS and RTMP support', 'Broadcast scheduling',
    'Stream recording and replay', 'Chat moderators and content controls', 'Creator analytics',
    'Creator subscriptions and donations', 'Copyright and reporting controls',
    'Captions and accessibility', 'Stream health monitoring',
  ]},
  { id: 'admin', title: 'Platform administration', items: [
    'Central business administration', 'TV and radio station administration',
    'Creator verification', 'Content moderation', 'Advertiser administration',
    'Platform finance and analytics', 'Customer support centre', 'Unified demo-data management',
    'Audit logs and access controls', 'Full production and regression testing',
  ]},
  { id: 'social', title: 'Social and content', items: [
    'Post scheduling and drafts', 'Advanced content search, saved posts and collections',
    'Hashtags, trending topics and topic subscriptions', 'Organisation and business verification',
    'Creator, reach and watch-time analytics', 'Moderation, spam and copyright workflows',
    'Account impersonation reports and appeals', 'Community management and announcements',
    'Swahili and local-language translation support',
  ]},
];

const STORAGE_KEY = 'jamii_completion_tracker_v1';
function readProgress() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}'); } catch { return {}; }
}

export default function AdminCompletion() {
  const [progress, setProgress] = useState(readProgress);
  const [filter, setFilter] = useState('all');
  const [expanded, setExpanded] = useState('business');
  const all = GROUPS.flatMap((g) => g.items.map((label) => ({ key: `${g.id}:${label}`, group: g.id, label })));
  const done = all.filter((x) => progress[x.key] === true).length;
  const pct = Math.round((done / all.length) * 100);
  const visible = useMemo(() => GROUPS.filter((g) => filter === 'all' || g.id === filter), [filter]);
  function toggle(key) {
    setProgress((old) => {
      const next = { ...old, [key]: !old[key] };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }
  function reset() {
    if (!window.confirm('Reset all completion marks on this browser?')) return;
    localStorage.removeItem(STORAGE_KEY);
    setProgress({});
  }
  return (
    <Page title="Platform completion" back="/admin">
      <section className="card stack" aria-label="Overall completion">
        <div className="row between wrap"><div><b>Implementation tracker</b><div className="small muted">Progress is saved in this browser. A checked item means your team has verified it is implemented; this tracker does not deploy or certify features.</div></div><strong>{done}/{all.length}</strong></div>
        <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${pct}%` }} /></div>
        <div className="row between"><b>{pct}% complete</b><button className="btn btn-ghost btn-small" onClick={reset}>Reset marks</button></div>
      </section>
      <div className="tabs scroll" aria-label="Filter modules">
        <button className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>All areas</button>
        {GROUPS.map((g) => <button key={g.id} className={filter === g.id ? 'on' : ''} onClick={() => setFilter(g.id)}>{g.title}</button>)}
      </div>
      <div className="stack">
        {visible.map((g) => {
          const count = g.items.filter((label) => progress[`${g.id}:${label}`]).length;
          const open = expanded === g.id || filter !== 'all';
          return <section className="card stack" key={g.id}>
            <button className="row between" style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', color: 'inherit' }} onClick={() => setExpanded(open ? '' : g.id)} aria-expanded={open}>
              <span><b>{g.title}</b><span className="small muted" style={{ display: 'block' }}>{count} of {g.items.length} verified complete</span></span>
              <span className="pill">{Math.round(count / g.items.length * 100)}%</span>
            </button>
            {open && <div className="stack">
              {g.items.map((label) => {
                const key = `${g.id}:${label}`;
                return <label className="row gap" key={key} style={{ alignItems: 'flex-start' }}>
                  <input type="checkbox" checked={!!progress[key]} onChange={() => toggle(key)} />
                  <span>{label}</span>
                </label>;
              })}
            </div>}
          </section>;
        })}
      </div>
      <section className="card stack">
        <b>Production dependencies to verify</b>
        <p className="small muted">Some audit items require external credentials, provider approval, legal authorisation or live infrastructure. They must not be marked complete based on demo data.</p>
        <ul className="small">
          <li>KRA eTIMS: approved integration credentials and tax-compliance testing.</li>
          <li>Payments and reconciliation: live provider credentials, webhook verification and settlement tests.</li>
          <li>TV/radio: station-authorised stream URLs, usage rights and playback monitoring.</li>
          <li>Jamii Live: configured Cloudflare Stream account, live-input credentials and end-to-end broadcast tests.</li>
          <li>Security and finance: role-based access review, audit retention and independent reconciliation.</li>
        </ul>
      </section>
    </Page>
  );
}