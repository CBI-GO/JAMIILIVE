/** Error alerts: what broke on people's phones and on the server. One row for each different problem. */
import { useState } from 'react';
import { api } from '../../api.js';
import Icon from '../../components/Icon.jsx';
import { Alert, Btn, Page, useAsync } from '../../components/ui.jsx';

const KIND = { screen: 'A screen did not load', script: 'Something broke on a screen', server: 'The server failed', test: 'Test alert' };
const when = (d) => new Date(d).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });

export default function Errors() {
  const [tab, setTab] = useState('open'), d = useAsync(() => api(`/care/errors?tab=${tab}`), [tab]), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), items = d.data?.items;
  const run = async (fn, done = '') => { setErr(''); setOk(''); setBusy(true); try { await fn(); setOk(done); d.reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); } };
  const set = (e, status, done) => run(() => api(`/care/errors/${e.id}`, { method: 'POST', body: { status } }), done);
  const copy = (e) => run(() => navigator.clipboard.writeText([KIND[e.kind], `Page: ${e.place}`, `Message: ${e.message}`, `Times: ${e.count}, last ${e.last_at}`, e.stack || ''].join('\n')), 'Copied. Paste it to whoever fixes Jamii.');
  return (
    <Page title="Error alerts" subtitle="Jamii owner" back="/owner">
      <section className="card stack">
        <p style={{ margin: 0 }}>When a screen breaks on somebody’s phone, or the server fails, you get a notice and it is listed here. It never says whose phone it was.</p>
        <Btn variant="ghost" loading={busy} onClick={() => run(() => api('/care/errors/test', { method: 'POST', body: {} }), 'Sent. Look at your bell.')}><Icon name="bell" size={18} /> Send me a test alert</Btn>
      </section>
      <div className="chips" role="tablist">{[['open', 'To fix'], ['fixed', 'Fixed'], ['muted', 'Ignored']].map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={`chip ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
      <Alert kind="ok">{ok}</Alert><Alert>{err || d.error}</Alert>
      {items && !items.length && <div className="empty-card"><Icon name="check" size={28} /><b>{tab === 'open' ? 'Nothing is broken' : 'Nothing here'}</b></div>}
      <div className="rpt-list">{(items || []).map((e) => (
        <article key={e.id} className="rpt-case">
          <header><span className="rpt-ico"><Icon name="alert" size={20} /></span><div className="grow"><small>{KIND[e.kind] || e.kind}{e.count > 1 ? `, ${e.count} times` : ''}</small><b className="rpt-place">{e.place}</b><span className="small muted">Last {when(e.last_at)}{e.count > 1 ? `, first ${when(e.first_at)}` : ''}</span></div></header>
          <p className="rpt-text">{e.message}</p>
          {e.stack && <details><summary className="small">For the person who fixes it</summary><pre className="rpt-stack">{e.stack}</pre></details>}
          <footer>{tab === 'open' ? <><Btn className="btn-small" disabled={busy} onClick={() => set(e, 'fixed', 'Marked as fixed. If it happens again you are told.')}>It is fixed</Btn><Btn className="btn-small" variant="ghost" disabled={busy} onClick={() => copy(e)}>Copy</Btn><Btn className="btn-small" variant="ghost" disabled={busy} onClick={() => set(e, 'muted', 'You will not be told about this one again.')}>Ignore</Btn></> : <Btn className="btn-small" variant="ghost" disabled={busy} onClick={() => set(e, 'open')}>Open again</Btn>}</footer>
        </article>))}</div>
    </Page>
  );
}
