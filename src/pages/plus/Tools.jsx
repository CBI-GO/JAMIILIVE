// 82. NEW FILE: src/pages/plus/Tools.jsx
/** /tools — every tool added in Batches 5–16 in one place, grouped, hiding what is switched off or not for this person. */
import { Link } from 'react-router-dom';
import { useAuth } from '../../auth.jsx';
import Icon from '../../components/Icon.jsx';
import { Page } from '../../components/ui.jsx';
import { useFlags } from './kit.jsx';

const GROUPS = [
  ['For me', null, [
    ['/my-activity', 'activity', 'My activity', 'Everything on your account, searchable', null],
    ['/cloud', 'upload', 'Jamii Cloud', 'Files, folders, versions and sharing', 'plus.cloud'],
    ['/spaces', 'family', 'Shared spaces', 'Family, team and project tasks, lists and contacts', 'plus.spaces'],
    ['/automation', 'bolt', 'Automation', 'When this happens, do that', 'plus.automation'],
    ['/ai/tools', 'sparkle', 'Quick AI memory & prompts', 'What Quick AI remembers, saved prompts, projects', 'plus.ai'],
    ['/getgo/plans', 'route', 'Trip plans', 'Travel, stays and reminders in one plan', 'plus.travel'],
    ['/getgo/places', 'mapPin', 'Saved places', 'Home, work and parcel recipients', 'plus.travel'],
    ['/market/recent', 'eye', 'Recently viewed', 'Items you looked at in the market', 'plus.market'],
    ['/market/returns', 'reply', 'Returns & cancellations', 'Follow every request', 'plus.market'],
    ['/onea/collections', 'archive', 'My collections', 'Saved posts in folders with tags', 'plus.social'],
    ['/jobs/my', 'briefcase', 'My jobs', 'Applications, saved jobs and alerts', 'plus.social'],
    ['/chat/reminders', 'clock', 'Message reminders', 'Jamii Chat messages to come back to', 'plus.chat'],
    ['/live/continue', 'play', 'Continue watching', 'Pick up where you stopped, on any device', 'plus.watch'],
    ['/services', 'county', 'Public services', 'Report a problem and follow it', 'plus.field'],
    ['/settings#recovery', 'key', 'Recovery codes', 'Get back in if you lose your phone', null],
    ['/settings#parental', 'shield', 'Parental controls', 'Age limit for films and shows', null],
  ]],
  ['For my business', 'merchant', [
    ['/erp/stocktake', 'layers', 'Stock counts & transfers', 'Count stock, move it between branches, role preview', 'plus.erp'],
    ['/field', 'agent', 'Field work', 'Tasks, visits and reviews for your team', 'plus.field'],
    ['/merchant/modules', 'grid', 'Custom modules', 'Design your own forms and records', 'plus.modules'],
    ['/services/desk', 'county', 'Requests desk', 'For public offices: citizens\' requests', 'plus.field'],
    ['/market/questions', 'comment', 'Buyers\' questions', 'Answer questions about your items', 'plus.market'],
    ['/inst/timetable/versions', 'calendar', 'Timetable versions', 'Clashes, workload, save and restore', 'plus.school'],
    ['/live/health', 'broadcast', 'Station health', 'Is my station playing? Replays and streams', 'plus.watch'],
  ]],
  ['Jamii admin', 'admin', [
    ['/admin/tools', 'settings', 'Platform tools', 'Feature switches, jobs, security log, appeals', null],
  ]],
];

export default function Tools() {
  const { has } = useAuth(), on = useFlags();
  return (
    <Page title="Tools" subtitle="Everything new in Jamii" back="/more">
      {GROUPS.filter(([, role]) => !role || has?.(role)).map(([title, , items]) => {
        const shown = items.filter((x) => !x[4] || on(x[4]));
        return shown.length ? <section key={title} className="stack" style={{ gap: 6 }}>
          <h3 style={{ margin: '8px 4px 0' }}>{title}</h3>
          {shown.map(([to, icon, name, sub]) => <Link key={to} to={to} className="more-row"><span className="more-ico"><Icon name={icon} /></span><span><b>{name}</b><span className="small muted">{sub}</span></span><Icon name="chevron" size={18} /></Link>)}
        </section> : null;
      })}
    </Page>
  );
}