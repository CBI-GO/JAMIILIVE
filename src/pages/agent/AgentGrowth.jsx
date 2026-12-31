/** v4 agents: level & earnings ladder, sign up businesses, freeze a customer's account, QR poster campaigns; plus the training quizzes. */
import { useState } from 'react';
import { api, kes, fmtDate } from '../../api.js';
import { Alert, Btn, Page, Stat, useAsync } from '../../components/ui.jsx';
import { Section, useForm, Msg } from '../../components/kit.jsx';

export default function AgentGrowth() {
  const d = useAsync(() => api('/growth/agent'), []);
  const x = d.data;
  const fr = useForm({ phone: '' });
  const cmp = useAsync(() => api('/growth/campaigns'), []);
  const nc = useForm({ name: '' });
  return (
    <Page title="Grow & earn" back="/agent">
      {x && (
        <>
          <div className="stats"><Stat label="Level" value={x.level} /><Stat label="Per customer" value={kes(x.perClient)} /><Stat label="Active customers" value={x.activeClients} /></div>
          {x.next && <Alert kind="ok">{x.next.needed} more active customers to reach {x.next.name}.</Alert>}
          <Section title="Sign up businesses" open>
            <p className="small">{x.merchantReward}. Share your link or open it on their phone.</p>
            <input aria-label="Business signup link" readOnly value={x.merchantSignupUrl} onFocus={(e) => e.target.select()} />
            <div className="list">{x.merchants.map((m, k) => <div key={k} className="list-row"><span>{m.business_name}<span className="small muted"> · {m.status}</span></span><span className="small">{kes(m.collected)} / {kes(10000)}</span></div>)}</div>
          </Section>
          <Section title="Training">
            <div className="list">{QUIZZES.map((q) => { const r = x.quizzes.find((y) => y.quiz === q.id); return <a key={q.id} className="list-row" href={`/training/${q.id}`}><span>{q.title}</span><span className={`pill ${r && r.score / r.total >= 0.8 ? 'pill-ok' : ''}`}>{r ? `${r.score}/${r.total}` : 'Start'}</span></a>; })}</div>
          </Section>
        </>
      )}
      <Section title="Freeze a customer's account">
        <p className="small">If a customer lost their phone or card. They unfreeze later themselves with a WhatsApp code.</p>
        <div className="row gap"><input aria-label="Customer phone" inputMode="tel" placeholder="Customer phone" {...fr.bind('phone')} /><Btn variant="danger" loading={fr.busy} onClick={() => fr.run(async () => { const r = await api('/agent/freeze', { method: 'POST', body: { phone: fr.f.phone } }); return `Frozen: ${r.phone}`; })}>Freeze</Btn></div>
        <Msg msg={fr.msg} />
      </Section>
      <Section title="QR poster campaigns">
        <p className="small">Make a QR for each poster or market. We count scans and sign-ups per poster.</p>
        <div className="row gap"><input aria-label="Campaign name" placeholder="e.g. Gikomba gate poster" {...nc.bind('name')} /><Btn onClick={() => nc.run(async () => { await api('/growth/campaigns', { method: 'POST', body: { name: nc.f.name } }); cmp.reload(); })}>Create</Btn></div>
        <Msg msg={nc.msg} />
        <div className="list">{(cmp.data?.items || []).map((c) => <div key={c.id} className="list-row"><div>{c.name}<div className="small muted">{`${location.origin}/c/${c.code}`} · {fmtDate(c.created_at)}</div></div><span className="small">{c.scans} scans · {c.signups} joined</span></div>)}</div>
      </Section>
    </Page>
  );
}

// ---------------- Training quizzes (agents, cashiers, officers) ----------------
export const QUIZZES = [
  { id: 'agent-basics', title: 'Agent basics', questions: [
    { q: 'The customer\'s OTP code is for…', a: ['You to keep for later', 'Confirming the customer agreed — read it from their phone, never ask them to forward it', 'Paying your commission'], c: 1 },
    { q: 'A customer has no smartphone. You…', a: ['Can\'t register them', 'Register them with a printed QR card', 'Use your own phone number'], c: 1 },
    { q: 'Taking a photo of the customer is…', a: ['Required', 'Optional, only with their consent', 'Needed for every payment'], c: 1 },
    { q: 'A customer lost their phone. You can…', a: ['Freeze their account in Grow & earn', 'Give them your phone', 'Nothing'], c: 0 },
    { q: 'You earn commission when…', a: ['You register anyone', 'The customer makes their first real payment', 'At the end of the year'], c: 1 },
  ] },
  { id: 'cashier', title: 'Cashier & gate staff', questions: [
    { q: 'Green on the screen means…', a: ['Prompt sent', 'Money received', 'Customer is rich'], c: 1 },
    { q: 'A customer says they paid but it shows red. You…', a: ['Let them in', 'Tap Re-prompt or ask them to pay again — red means not received', 'Call the police'], c: 1 },
    { q: 'Cash sales should be…', a: ['Ignored', 'Recorded in Shop tools so cash-up balances', 'Added to M-Pesa'], c: 1 },
    { q: 'At the end of your shift…', a: ['Close shift and count cash', 'Just leave', 'Delete payments'], c: 0 },
    { q: 'A ticket says "18+ — check ID". You…', a: ['Ignore it', 'Check ID before letting them in', 'Refund them'], c: 1 },
  ] },
  { id: 'officer', title: 'County officers', questions: [
    { q: 'A car shows "paid" on your screen. You…', a: ['Clamp it anyway', 'Leave it — it\'s paid', 'Ask for cash'], c: 1 },
    { q: 'Should you ever accept cash?', a: ['Yes, small amounts', 'Never — every payment goes through Jamii', 'Only on Fridays'], c: 1 },
    { q: 'Your badge QR lets citizens…', a: ['Check you are a real officer and report problems', 'Pay you directly', 'Nothing'], c: 0 },
    { q: 'While on duty, location sharing…', a: ['Is always on, even at home', 'Is on only when you start duty', 'Is never used'], c: 1 },
  ] },
];

export function Training({ id }) {
  const quiz = QUIZZES.find((q) => q.id === id) || QUIZZES[0];
  const [ans, setAns] = useState({});
  const [done, setDone] = useState(null);
  const score = quiz.questions.filter((q, k) => ans[k] === q.c).length;
  const submit = async () => { const r = await api('/me/quiz', { method: 'POST', body: { quiz: quiz.id, score, total: quiz.questions.length } }).catch(() => ({ passed: score / quiz.questions.length >= 0.8 })); setDone(r); };
  return (
    <Page title={quiz.title} back="/agent/growth">
      {quiz.questions.map((q, k) => (
        <fieldset key={k} className="card stack"><legend><b>{k + 1}. {q.q}</b></legend>
          {q.a.map((a, j) => <label key={j} className={`check ${done ? (j === q.c ? 'text-ok' : ans[k] === j ? 'text-bad' : '') : ''}`}><input type="radio" name={`q${k}`} checked={ans[k] === j} disabled={!!done} onChange={() => setAns({ ...ans, [k]: j })} /> {a}</label>)}
        </fieldset>
      ))}
      {done ? <Alert kind={done.passed ? 'ok' : 'error'}>{score}/{quiz.questions.length} — {done.passed ? 'Passed!' : 'Not yet. Read the answers in green and try again.'}</Alert>
        : <Btn disabled={Object.keys(ans).length < quiz.questions.length} onClick={submit}>Check my answers</Btn>}
      {done && !done.passed && <Btn variant="ghost" onClick={() => { setAns({}); setDone(null); }}>Try again</Btn>}
    </Page>
  );
}
