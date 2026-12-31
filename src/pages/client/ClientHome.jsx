import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, kes, NETWORKS } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { useT, setLang } from '../../i18n.jsx';
import { Alert, Btn, Page, QrImage, StatusPill, useAsync } from '../../components/ui.jsx';

export default function ClientHome() {
  const { user, has } = useAuth();
  const { t } = useT();
  const profile = useAsync(() => api('/client/profile'), []);
  const pays = useAsync(() => api('/client/payments'), []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // refresh pending payments every 5s so results show up
  useEffect(() => {
    const t = setInterval(() => pays.reload(), 5000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const c = profile.data?.client;
  // use the language saved on the account
  useEffect(() => { if (c?.lang) setLang(c.lang); }, [c?.lang]);
  const toggle = async () => {
    setBusy(true); setErr('');
    try { await api('/client/settings', { method: 'PATCH', body: { promptsEnabled: !c.promptsEnabled } }); await profile.reload(); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const recent = (pays.data?.payments || []).slice(0, 3);

  return (
    <Page title={`${t('hi')}, ${user.name.split(' ')[0]}`}>
      {profile.error && <Alert>{profile.error}</Alert>}
      {c && (
        <>
          <section className={`qr-card ${c.promptsEnabled ? '' : 'qr-card-off'}`}>
            <div className="qr-card-head">
              <span>{t('myQr')}</span>
              <span className="muted small">{(profile.data.networks || NETWORKS)[c.networkCode]}</span>
            </div>
            <div className="qr-wrap">
              <QrImage value={c.qrPayload} size={240} />
              {!c.promptsEnabled && <div className="qr-overlay">{t('promptsOff')}</div>}
            </div>
            <div className="qr-code-text">{c.qrCode.replace(/(.{4})/g, '$1 ').trim()}</div>
            <p className="muted small center">{t('showQr')} <b>{user.phone}</b> — {t('enterPin')}</p>
          </section>

          {c.pausedUntil && <Alert>Prompts are paused for safety until {new Date(c.pausedUntil).toLocaleTimeString()} because several prompts went unpaid. If you didn't show your QR or card, block your card in Me → Security.</Alert>}
          {!c.photo && <Link to="/settings" className="card small muted">Optional: add a photo so staff can confirm it's really you when you're scanned →</Link>}
          <section className="card row-between">
            <div>
              <b>{t('allowPrompts')}</b>
              <div className="muted small">{c.promptsEnabled ? `${t('upTo')} ${kes(c.maxPerTxn)} ${t('perPayment')} · ${kes(c.dailyLimit)}${t('perDay')}` : t('cannotPrompt')}</div>
            </div>
            <button className={`switch ${c.promptsEnabled ? 'on' : ''}`} onClick={toggle} disabled={busy} aria-label="Toggle prompts"><span /></button>
          </section>
          <Alert>{err}</Alert>

          <section className="card">
            <div className="row-between"><b>{t('recent')}</b><Link to="/activity" className="link small">{t('seeAll')}</Link></div>
            {recent.length === 0 && <p className="muted small">{t('noPayments')}</p>}
            {recent.map((p) => (
              <div key={p.id} className="list-row">
                <div><div>{p.merchantName}</div><div className="muted small">{p.sessionName}{p.ticketNo ? ` · ${p.ticketNo}` : ''}</div></div>
                <div className="right"><div>{kes(p.amount)}</div><StatusPill status={p.status} /></div>
              </div>
            ))}
          </section>

          <section className="grid-2">
            <Link className="tile tile-light" to="/wallet"><b>Money</b><span>Points, vouchers, split bill, budgets</span></Link>
            <Link className="tile tile-light" to="/safety"><b>Safety</b><span>Freeze, trusted contact, statement</span></Link>
            <Link className="tile tile-light" to="/family"><b>{t('family')}</b><span>{t('familySub')}</span></Link>
            <Link className="tile tile-light" to="/settings#refer"><b>{t('refer')}</b><span>{t('referSub', 'KES')}</span></Link>
            {!has('merchant') && <Link className="tile" to="/merchant/join"><b>Collect payments</b><span>Register as a merchant</span></Link>}
            {has('merchant') && <Link className="tile" to="/merchant"><b>Merchant</b><span>Open collections</span></Link>}
            {!has('agent') && <Link className="tile" to="/agent/apply"><b>Become an agent</b><span>Register customers, earn</span></Link>}
            {has('agent') && <Link className="tile" to="/agent"><b>Agent</b><span>Register a customer</span></Link>}
          </section>
        </>
      )}
    </Page>
  );
}
