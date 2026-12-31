import { useState } from 'react';
import { api } from '../../api.js';
import { Alert, Btn, DraftBar, Field, Page, useDraft } from '../../components/ui.jsx';
import { CATEGORY_LIST } from '../../categories.js';

/**
 * v8: businesses don't sign themselves up. Jamii registers each business after checking its documents (KYC) and opening
 * its own Jamii Wallet; the owner then gets their dashboard. This page sends the request.
 */
export default function MerchantOnboard() {
  // kept as a draft while typing: a refresh or a dropped connection does not lose the request
  const [f, setF, draft] = useDraft('merchant:onboard', { businessName: '', category: 'restaurant', location: '', kraPin: '', notes: '' });
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try {
      await api('/merchant/onboarding-request', { method: 'POST', body: { businessName: f.businessName, category: f.category, location: f.location || undefined, kraPin: f.kraPin || undefined, notes: f.notes || undefined } });
      draft.clear(); setSent(true);
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  if (sent) return <Page title="Request sent" back="/"><div className="card stack center"><div className="verdict-icon ok">✓</div><b>Thank you — we'll call you</b>
    <span className="small">A Jamii officer will contact you within 1 working day to check your documents (ID, KRA PIN, business permit) and open your business's own Jamii Wallet. Then your dashboard appears here.</span></div></Page>;
  return (
    <Page title="Get Jamii for your business" back="/">
      <div className="card stack">
        <b>How it works</b>
        <ol className="small how-list"><li>Send this request.</li><li>Jamii checks your documents and opens your own Jamii Wallet — customers pay straight into it.</li><li>You get your business dashboard: tills, tables, patients or fees, depending on your business.</li></ol>
      </div>
      <form className="card stack" onSubmit={submit}>
        <Field label="Business name"><input value={f.businessName} onChange={set('businessName')} required /></Field>
        <Field label="Type of business"><select value={f.category} onChange={set('category')}>{CATEGORY_LIST.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <div className="grid-2"><Field label="Location"><input value={f.location} onChange={set('location')} placeholder="Town, street" /></Field><Field label="KRA PIN (optional)"><input value={f.kraPin} onChange={set('kraPin')} /></Field></div>
        <Field label="Anything we should know (optional)"><textarea rows={3} value={f.notes} onChange={set('notes')} placeholder="e.g. 3 branches, 12 tables, 40 staff" /></Field>
        <DraftBar draft={draft} what="business request" />
        <Alert>{err}</Alert>
        <Btn loading={busy} type="submit" className="btn-lg">Send request</Btn>
      </form>
    </Page>
  );
}