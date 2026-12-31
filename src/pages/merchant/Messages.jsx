/** SMS and WhatsApp for a business. Both open when Jamii has its company keys; until then a business says which plan it wants. Nothing is charged here. */
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Page, useAsync } from '../../components/ui.jsx';
import { Tag, useDo } from '../services/kit.jsx';

const WHAT = [
  ['sms', 'phone', 'SMS to your customers', 'Send news, receipts and reminders to any phone, with the name of your business as the sender.', ['Up to 1,000 a month', 'Up to 10,000 a month', 'More than 10,000']],
  ['whatsapp', 'comment', 'WhatsApp in Ji Chat', 'Connect the WhatsApp numbers of your business. Messages arrive in Ji Chat and your team answers there. It is for answering people, not for sending to many.', ['1 number', '3 numbers', '10 numbers or more']],
];
export default function BizMessages() {
  const d = useAsync(() => api('/voice/plans'), []), go = useDo(d.reload), want = (w) => d.data?.wanted.find((x) => x.what === w)?.plan;
  return <Page title="SMS and WhatsApp" subtitle="Jamii Business" back="/merchant"><div className="sv"><Alert>{d.error}</Alert>{go.ui}
    <section className="card stack"><div className="row-between"><h3><Icon name="jichat" size={20} /> Ji Chat</h3><Tag tone="ok">Open now, free</Tag></div><p>Chat with every customer on Jamii, with greetings, quick answers and Quick AI.</p><div className="sv-acts"><Link className="btn btn-primary" to="/merchant/chat">Customer chats</Link><Link className="btn btn-ghost" to="/merchant/chat/settings">Settings and AI answers</Link></div></section>
    {WHAT.map(([w, icon, title, text, plans]) => <section key={w} className="card stack"><div className="row-between"><h3><Icon name={icon} size={20} /> {title}</h3><Tag tone="wait">Opens soon</Tag></div><p>{text}</p><b className="small">How much would you need?</b><div className="chips">{plans.map((p) => <button key={p} type="button" className={`chip ${want(w) === p ? 'on' : ''}`} disabled={go.busy} onClick={() => go(() => api('/voice/plans', { method: 'POST', body: { what: w, plan: p, on: want(w) !== p } }))}>{p}</button>)}</div>{want(w) && <Alert kind="ok">We will tell you when it opens. You pay nothing now.</Alert>}</section>)}
    <Btn variant="ghost" onClick={() => history.back()}>Back</Btn></div></Page>;
}
