/** v4 onboarding kit: everything a new business needs on day one, printable. */
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Btn, Page, QrImage, useAsync } from '../../components/ui.jsx';

export default function Kit() {
  const d = useAsync(() => api('/growth/kit'), []);
  const x = d.data;
  const color = x?.merchant?.branding?.color || '#0E3B2E';
  return (
    <Page title="Starter kit" back="/merchant">
      {x?.merchant && (
        <>
          <div className="poster print-area" style={{ borderColor: color }}>
            {x.merchant.branding?.logo && <img src={x.merchant.branding.logo} alt="" height={56} />}
            <h2>{x.merchant.business_name}</h2>
            <p>Scan to pay with M-Pesa or Airtel</p>
            <QrImage value={x.payUrl} size={260} dark={color} />
            <p className="small">No app needed · Receipt by WhatsApp · Powered by Jamii</p>
          </div>
          <Btn className="no-print" onClick={() => window.print()}>Print my Pay-me poster</Btn>
          <div className="card no-print"><b>Your first day</b>
            <ol className="small">{x.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            <div className="row gap"><Link className="link" to="/merchant/staff">Staff</Link><Link className="link" to="/merchant/sessions/new">New collection</Link><Link className="link" to="/training/cashier">Staff training quiz</Link></div>
          </div>
        </>
      )}
      {x && !x.merchant && <p>Register your business first.</p>}
    </Page>
  );
}
