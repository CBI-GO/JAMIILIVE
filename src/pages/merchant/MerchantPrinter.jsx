import { useState } from 'react';
import { connectPrinter, printerConnected, printerName, printerSupported, printTest } from '../../printer.js';
import { Alert, Btn, Page } from '../../components/ui.jsx';

export default function MerchantPrinter() {
  const [name, setName] = useState(printerName());
  const [msg, setMsg] = useState({});
  const [busy, setBusy] = useState(false);
  const connect = async () => {
    setBusy(true); setMsg({});
    try { setName(await connectPrinter()); setMsg({ ok: 'Connected' }); } catch (e) { setMsg({ err: e.message }); } finally { setBusy(false); }
  };
  const test = async () => { try { await printTest(); setMsg({ ok: 'Test sent' }); } catch (e) { setMsg({ err: e.message }); } };
  return (
    <Page title="Receipt printer" back="/merchant">
      <p className="muted small">Use a Bluetooth thermal receipt printer (58mm or 80mm, ESC/POS). Turn it on, then connect. Chrome on Android only. Reconnect after you reopen the app. Then switch on "Auto-print paid receipts" on the collection screen.</p>
      {!printerSupported() && <Alert>This browser can't use Bluetooth. Open Jamii in Chrome on an Android phone.</Alert>}
      <div className="card row-between"><div><b>{name || 'No printer'}</b><div className="muted small">{printerConnected() ? 'Connected' : 'Not connected'}</div></div>
        <Btn loading={busy} onClick={connect} disabled={!printerSupported()}>{name ? 'Reconnect' : 'Connect'}</Btn></div>
      <Btn variant="ghost" onClick={test} disabled={!printerConnected()}>Print test receipt</Btn>
      <Alert kind="ok">{msg.ok}</Alert><Alert>{msg.err}</Alert>
    </Page>
  );
}
