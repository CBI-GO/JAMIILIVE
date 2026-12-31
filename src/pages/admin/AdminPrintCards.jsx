import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { QrImage, useAsync } from '../../components/ui.jsx';

/** Sticker / card artwork: each has the Jamii mark, last-4 code and a small backup QR (same link as the NFC chip). */
export default function AdminPrintCards() {
  const { id } = useParams();
  const d = useAsync(() => api(`/admin/card-batches/${id}/codes`), [id]);
  const codes = (d.data?.codes || []).filter((c) => c.status === 'unassigned');
  return (
    <div className="print-page">
      <div className="no-print print-bar">
        <span>{codes.length} unused cards</span>
        <button className="btn btn-primary" onClick={() => window.print()}>Print / Save PDF</button>
      </div>
      <div className="print-grid">
        {codes.map((c) => (
          <div key={c.code} className="print-card">
            <div className="print-left">
              <div className="logo-word small-logo">jamii</div>
              <div className="print-tag">Scan · Prompt · Paid</div>
              <div className="print-code">{c.code.replace(/(.{4})/g, '$1 ').trim()}</div>
              <div className="print-help">Lost it? Block it in Jamii: Settings, or call support.</div>
            </div>
            <QrImage value={`${window.location.origin}/n/${c.code}`} size={120} dark="#000000" />
          </div>
        ))}
      </div>
    </div>
  );
}
