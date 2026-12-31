import { useState } from 'react';
import { api, fmtDate } from '../../api.js';
import { Alert, Btn, Field, Page, useAsync } from '../../components/ui.jsx';

/** Connect Jamii to your own system (ERP, county revenue system): API key for pulling, webhook for pushing. */
export default function MerchantIntegrations() {
  const d = useAsync(() => api('/merchant/integration'), []);
  const [url, setUrl] = useState(null);
  const [shown, setShown] = useState({});
  const [msg, setMsg] = useState({});
  const origin = window.location.origin;
  const genKey = async () => {
    if (d.data?.hasApiKey && !confirm('Make a new API key? The old one stops working.')) return;
    const r = await api('/merchant/integration/api-key', { method: 'POST' }); setShown({ apiKey: r.apiKey }); d.reload();
  };
  const saveHook = async (e) => {
    e.preventDefault(); setMsg({});
    try { const r = await api('/merchant/integration/webhook', { method: 'PUT', body: { url: url ?? d.data.webhookUrl ?? '' } }); if (r.secret) setShown({ secret: r.secret }); setMsg({ ok: 'Saved' }); d.reload(); }
    catch (e2) { setMsg({ err: e2.message }); }
  };
  const test = async () => { await api('/merchant/integration/webhook/test', { method: 'POST' }); setMsg({ ok: 'Test event queued — it will arrive within 30 seconds' }); setTimeout(d.reload, 35000); };
  const rotate = async () => { const r = await api('/merchant/integration/webhook/rotate-secret', { method: 'POST' }); setShown({ secret: r.secret }); };
  return (
    <Page title="Integrations" back="/merchant">
      <p className="muted small">Send every Jamii transaction to your own system — for counties, the county revenue system. Use either or both.</p>
      {(shown.apiKey || shown.secret) && <Alert kind="info">Copy this now — it is shown only once:<br /><code className="code-block">{shown.apiKey || shown.secret}</code></Alert>}
      <div className="card stack">
        <b>1. Pull: API key</b>
        <span className="small">Your system calls <code>GET {origin}/api/v1/transactions?since=…</code> with header <code>Authorization: Bearer &lt;key&gt;</code>. Counties can also call <code>/api/v1/plates/&lt;plate&gt;</code>.</span>
        <Btn variant="ghost" onClick={genKey}>{d.data?.hasApiKey ? 'Generate a new key' : 'Generate API key'}</Btn>
      </div>
      <form className="card stack" onSubmit={saveHook}>
        <b>2. Push: webhook</b>
        <span className="small">Jamii POSTs <code>payment.succeeded</code> and <code>payment.refunded</code> events as JSON, signed with <code>X-Jamii-Signature: sha256=HMAC(secret, body)</code>. Failed deliveries retry for 24 hours.</span>
        <Field label="Your HTTPS endpoint"><input type="url" value={url ?? d.data?.webhookUrl ?? ''} onChange={(e) => setUrl(e.target.value)} placeholder="https://revenue.county.go.ke/jamii" /></Field>
        <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
        <div className="row gap"><Btn type="submit" className="grow">Save</Btn>{d.data?.webhookUrl && <Btn type="button" variant="ghost" onClick={test}>Send test</Btn>}{d.data?.hasSecret && <Btn type="button" variant="ghost" onClick={rotate}>New secret</Btn>}</div>
      </form>
      <InventorySync />
      <div className="card list">
        <b>Recent deliveries</b>
        {(d.data?.deliveries || []).map((x) => (
          <div key={x.id} className="list-row small"><span>{x.event} · {fmtDate(x.created_at)}</span><span className={`pill pill-${x.status === 'sent' ? 'ok' : x.status === 'failed' ? 'bad' : 'wait'}`}>{x.status}{x.attempts > 1 ? ` ×${x.attempts}` : ''}</span></div>
        ))}
        {d.data?.deliveries?.length === 0 && <p className="muted small">None yet.</p>}
      </div>
    </Page>
  );
}

/** v16 big shops: your till/ERP keeps Jamii's stock in step, buyers can order in the app, receipts land in the buyer's app. */
function InventorySync() {
  const d = useAsync(() => api('/merchant/integration/inventory'), []);
  const [csv, setCsv] = useState(''); const [res, setRes] = useState(null); const [err, setErr] = useState('');
  const parse = (t) => t.trim().split(/\r?\n/).slice(1).map((l) => l.split(',').map((x) => x.trim())).filter((x) => x[0] && x[1]).map(([sku, title, price, stock, category]) => ({ sku, title, price: Number(price) || 0, stock: stock === '' || stock == null ? null : Number(stock), category: category || undefined }));
  const up = async () => { setErr(''); try { setRes(await api('/merchant/integration/inventory/csv', { method: 'POST', body: { rows: parse(csv) } })); d.reload(); } catch (e) { setErr(e.message); } };
  const x = d.data;
  return (
    <div className="card stack">
      <b>3. Stock sync & e-receipts (supermarkets, chemists, bookshops)</b>
      {x && <div className="inst-money"><div className="im-card ok"><span>Items synced</span><b>{x.items}</b><small>{x.live} on sale</small></div><div className="im-card"><span>Last sync</span><b className="small">{x.lastSync ? fmtDate(x.lastSync) : 'Never'}</b></div><div className="im-card"><span>E-receipts sent</span><b>{x.receipts}</b></div></div>}
      <span className="small">Your POS sends price and stock changes to <code>POST /api/v1/inventory</code> (by SKU, up to 1,000 a call). Items show in Jamii Market under your verified shop; stock 0 = sold out. After each sale, send the receipt to <code>POST /api/v1/receipts</code> with the buyer’s phone — it appears in their Jamii receipts (or by WhatsApp link).</span>
      <pre className="code small">{`curl -X POST $APP/api/v1/inventory \\
 -H "Authorization: Bearer $JAMII_KEY" \\
 -d '{"items":[{"sku":"6161101600123","title":"Brookside Milk 500ml","price":65,"stock":240}]}'`}</pre>
      <b className="small">Or paste a CSV: sku,title,price,stock,category</b>
      <textarea rows={4} className="mono" placeholder={'sku,title,price,stock,category\nBR500,Brookside Milk 500ml,65,240,food'} value={csv} onChange={(e) => setCsv(e.target.value)} />
      <Alert>{err}</Alert>{res && <Alert kind="ok">{`${res.created} added · ${res.updated} updated`}</Alert>}
      <Btn variant="ghost" disabled={parse(csv).length === 0} onClick={up}>Import {parse(csv).length || ''} items</Btn>
    </div>
  );
}