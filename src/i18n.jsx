import { useEffect, useState } from 'react';

/**
 * Customer-facing texts in English and Kiswahili. Merchant/admin screens are English.
 * Have a native speaker review the Kiswahili before launch.
 */
const D = {
  en: {
    tagline: 'Scan. Prompt. Paid.',
    welcomeSub: 'Show your Jamii QR at the gate, till or matatu. The merchant scans, you approve on your phone, and your receipt is in the app.',
    getStarted: 'Get started',
    paying: 'Paying?', payingSub: 'Register with your name and phone, or get a Jamii card from an agent.',
    collecting: 'Collecting?', collectingSub: 'Jamii sets up your business with its own Jamii Wallet and dashboard.',
    agent: 'Agent?', agentSub: 'Sign up customers with Jamii cards and earn.',
    poweredBy: 'Payments powered by Jamii Pay · M-Pesa · Airtel Money',
    enterPhone: 'Enter your phone number. We\'ll text you a 6-digit code.',
    phone: 'Phone number', sendCode: 'Send code', codeSent: 'We sent a code to', fullName: 'Your full name',
    fullNameHint: 'Shown to merchants when they scan you', code6: '6-digit code', createAccount: 'Create my account', login: 'Log in',
    otherNumber: 'Use a different number', resend: 'Resend code', welcome: 'Welcome', createTitle: 'Create account', enterCode: 'Enter code',
    hi: 'Hi', myQr: 'My Jamii QR', showQr: 'Show this QR to the merchant (or tap your Jamii NFC sticker if you have one). You\'ll get a prompt on',
    enterPin: 'enter your PIN to pay.', promptsOff: 'Prompts are off', allowPrompts: 'Allow payment prompts',
    upTo: 'Up to', perPayment: 'per payment', perDay: '/day', cannotPrompt: 'Merchants cannot prompt you',
    recent: 'Recent', seeAll: 'See all', noPayments: 'No payments yet.', activity: 'Activity', tickets: 'Tickets', payments: 'Payments',
    totalPaid: 'Total paid with Jamii', receipt: 'Receipt', ticket: 'Ticket', receiptNo: 'Receipt no.', amount: 'Amount', status: 'Status',
    reason: 'Reason', time: 'Time', usedAtGate: 'Used at gate', rate: 'Rate this merchant', complain: 'Report a problem', send: 'Send',
    transfer: 'Give to a friend', transferTo: 'Friend\'s phone number', friendName: 'Friend\'s name (optional)', transferred: 'Ticket sent!',
    noTickets: 'No tickets yet.', used: 'Used', valid: 'Valid', from: 'from',
    me: 'Me', language: 'Language', receiptsBy: 'Send my receipts by', save: 'Save', saved: 'Saved', logout: 'Log out',
    family: 'Family cards', familySub: 'Cards for children or elderly parents — the prompt comes to YOUR phone.',
    refer: 'Invite friends', referSub: (r) => `Earn ${r} when a friend you invite makes their first payment.`,
    copy: 'Copy', copied: 'Copied',
    // pay page
    payTo: 'Pay', amountToPay: 'Amount', tipOptional: 'Add a tip (optional)', noTip: 'No tip', yourPhone: 'Your M-Pesa phone number',
    yourName: 'Your name (optional)', payNow: 'Pay', total: 'Total', checkPhone: 'Check your phone and enter your PIN…',
    paid: 'Paid!', failed: 'Payment failed', tryAgain: 'Try again', yourTickets: 'Your tickets', receiptSms: 'Your receipt is in the Jamii app.',
    ticketsLeft: 'tickets left', soldOut: 'Sold out', quantity: 'Quantity', choose: 'Choose', tipFor: 'Tip for',
    secure: 'You approve the payment on your own phone with your PIN. Jamii never sees your PIN.',
    // repeat
    repeatTitle: 'Approve repeat payment', repeatWho: 'wants to send you a payment prompt', every: 'every',
    weekly: 'week', monthly: 'month', firstOn: 'First prompt on', times: 'times', untilCancel: 'until you cancel',
    repeatNote: 'You still enter your PIN each time, and you can cancel anytime in the app or by asking the merchant.',
    getCode: 'Send me a code', approve: 'Approve', approved: 'Approved! You will get the first prompt on',
    // ticket page
    ticketNotFound: 'Ticket not found', notPaid: 'Not paid', paidUsed: 'Paid — already used', paidValid: 'Paid & valid',
    training: 'Training — not a real payment', forLabel: 'For', paidAt: 'Paid at', usedAt: 'Used at',
    getOffers: 'Get offers from this merchant in Jamii', thanks: 'Thank you!',
  },
  sw: {
    tagline: 'Skani. Ombi. Imelipwa.',
    welcomeSub: 'Onyesha QR yako ya Jamii langoni, dukani au kwenye matatu. Mfanyabiashara anaskani, unaidhinisha kwenye simu yako, na risiti iko kwenye programu.',
    getStarted: 'Anza',
    paying: 'Unalipa?', payingSub: 'Jisajili kwa jina na nambari ya simu, au pata kadi ya Jamii kutoka kwa wakala.',
    collecting: 'Unapokea malipo?', collectingSub: 'Jamii inasajili biashara yako na Jamii Wallet yake na dashibodi.',
    agent: 'Wakala?', agentSub: 'Sajili wateja kwa kadi za Jamii upate kamisheni.',
    poweredBy: 'Malipo kupitia Jamii Pay · M-Pesa · Airtel Money',
    enterPhone: 'Weka nambari yako ya simu. Tutakutumia nambari ya siri yenye tarakimu 6.',
    phone: 'Nambari ya simu', sendCode: 'Tuma nambari', codeSent: 'Tumetuma nambari kwa', fullName: 'Jina lako kamili',
    fullNameHint: 'Linaonyeshwa kwa wafanyabiashara wanapokuskani', code6: 'Nambari ya tarakimu 6', createAccount: 'Fungua akaunti', login: 'Ingia',
    otherNumber: 'Tumia nambari nyingine', resend: 'Tuma tena', welcome: 'Karibu', createTitle: 'Fungua akaunti', enterCode: 'Weka nambari',
    hi: 'Habari', myQr: 'QR yangu ya Jamii', showQr: 'Onyesha QR hii kwa mfanyabiashara (au gusa stika yako ya NFC kama unayo). Utapata ombi kwenye',
    enterPin: 'weka PIN yako kulipa.', promptsOff: 'Maombi yamezimwa', allowPrompts: 'Ruhusu maombi ya malipo',
    upTo: 'Hadi', perPayment: 'kwa malipo', perDay: '/siku', cannotPrompt: 'Wafanyabiashara hawawezi kukutumia ombi',
    recent: 'Ya karibuni', seeAll: 'Ona yote', noPayments: 'Bado hakuna malipo.', activity: 'Shughuli', tickets: 'Tiketi', payments: 'Malipo',
    totalPaid: 'Jumla uliyolipa kwa Jamii', receipt: 'Risiti', ticket: 'Tiketi', receiptNo: 'Nambari ya risiti', amount: 'Kiasi', status: 'Hali',
    reason: 'Sababu', time: 'Saa', usedAtGate: 'Imetumika langoni', rate: 'Kadiria mfanyabiashara', complain: 'Ripoti tatizo', send: 'Tuma',
    transfer: 'Mpe rafiki', transferTo: 'Nambari ya simu ya rafiki', friendName: 'Jina la rafiki (si lazima)', transferred: 'Tiketi imetumwa!',
    noTickets: 'Bado huna tiketi.', used: 'Imetumika', valid: 'Halali', from: 'kutoka',
    me: 'Mimi', language: 'Lugha', receiptsBy: 'Nitumie risiti kwa', save: 'Hifadhi', saved: 'Imehifadhiwa', logout: 'Toka',
    family: 'Kadi za familia', familySub: 'Kadi za watoto au wazazi wazee — ombi linakuja kwenye simu YAKO.',
    refer: 'Alika marafiki', referSub: (r) => `Pata ${r} rafiki uliyemwalika anapolipa mara ya kwanza.`,
    copy: 'Nakili', copied: 'Imenakiliwa',
    payTo: 'Lipa', amountToPay: 'Kiasi', tipOptional: 'Ongeza bakshishi (si lazima)', noTip: 'Bila bakshishi', yourPhone: 'Nambari yako ya M-Pesa',
    yourName: 'Jina lako (si lazima)', payNow: 'Lipa', total: 'Jumla', checkPhone: 'Angalia simu yako na uweke PIN…',
    paid: 'Imelipwa!', failed: 'Malipo hayakufaulu', tryAgain: 'Jaribu tena', yourTickets: 'Tiketi zako', receiptSms: 'Risiti yako iko kwenye programu ya Jamii.',
    ticketsLeft: 'tiketi zimebaki', soldOut: 'Zimeisha', quantity: 'Idadi', choose: 'Chagua', tipFor: 'Bakshishi kwa',
    secure: 'Unaidhinisha malipo kwenye simu yako kwa PIN yako. Jamii haioni PIN yako kamwe.',
    repeatTitle: 'Idhinisha malipo ya kurudia', repeatWho: 'anataka kukutumia ombi la malipo', every: 'kila',
    weekly: 'wiki', monthly: 'mwezi', firstOn: 'Ombi la kwanza tarehe', times: 'mara', untilCancel: 'hadi utakapoghairi',
    repeatNote: 'Bado utaweka PIN kila mara, na unaweza kughairi wakati wowote kwenye programu, au kwa kumwambia mfanyabiashara.',
    getCode: 'Nitumie nambari', approve: 'Idhinisha', approved: 'Imeidhinishwa! Utapata ombi la kwanza tarehe',
    ticketNotFound: 'Tiketi haipatikani', notPaid: 'Haijalipwa', paidUsed: 'Imelipwa — imeshatumika', paidValid: 'Imelipwa na ni halali',
    training: 'Mazoezi — si malipo halisi', forLabel: 'Kwa', paidAt: 'Ililipwa', usedAt: 'Ilitumika',
    getOffers: 'Pata matangazo ya mfanyabiashara huyu kwenye Jamii', thanks: 'Asante!',
  },

  // v6 #19: main screens in Somali, Kikuyu and Luo — DRAFT, have native speakers check before launch.
  so: { tagline: 'Iskaan. Ogolow. La bixiyay.', getStarted: 'Bilow', welcome: 'Soo dhawoow', enterPhone: 'Geli lambarkaaga taleefanka. Waxaan kuu soo diri doonaa koodh 6 god ah.', phone: 'Lambarka taleefanka', sendCode: 'Dir koodhka', codeSent: 'Koodh ayaan u dirnay', login: 'Gal', hi: 'Haye', myQr: 'QR-kayga Jamii', enterCode: 'Geli koodhka', createTitle: 'Samee akoon', createAccount: 'Samee akoonkayga', send: 'Dir' },
  ki: { tagline: 'Thikana. Itĩkĩria. Nĩ kũrĩhwo.', getStarted: 'Ambĩrĩria', welcome: 'Wamũkĩire', enterPhone: 'Andĩka namba yaku ya thimũ. Nĩ tũgũgũtũmĩra namba ya mĩhiano 6.', phone: 'Namba ya thimũ', sendCode: 'Tũma namba', codeSent: 'Twatũma namba kũrĩ', login: 'Ingĩra', hi: 'Ũhoro', myQr: 'QR yakwa ya Jamii', enterCode: 'Andĩka namba', createTitle: 'Thondeka akaunti', createAccount: 'Thondeka akaunti yakwa', send: 'Tũma' },
  luo: { tagline: 'Sken. Yie. Osechul.', getStarted: 'Chak', welcome: 'Oruaki', enterPhone: 'Ket namba simu mari. Wabiro oroni namba mar nyiso 6.', phone: 'Namba simu', sendCode: 'Or namba', codeSent: 'Waseoro namba ne', login: 'Donj', hi: 'Misawa', myQr: 'QR mara mar Jamii', enterCode: 'Ket namba', createTitle: 'Los akaunt', createAccount: 'Los akaunt mara', send: 'Or' },
};

let current = (() => { try { return localStorage.getItem('tt_lang') || 'en'; } catch { return 'en'; } })();
const listeners = new Set();

export function setLang(l) {
  const before = current; let kept = false;
  current = ['sw', 'so', 'ki', 'luo'].includes(l) ? l : 'en';
  try { localStorage.setItem('tt_lang', current); kept = localStorage.getItem('tt_lang') === current; } catch { /* ignore */ }
  // Every screen is drawn again in the new language (src/say). Only when the choice was kept, so it can never go round.
  if (kept && before !== current && (before === 'sw' || current === 'sw')) setTimeout(() => location.reload(), 600);
  listeners.forEach((fn) => fn(current));
}
export const getLang = () => current;

export function useT() {
  const [lang, setL] = useState(current);
  useEffect(() => { listeners.add(setL); return () => listeners.delete(setL); }, []);
  const t = (key, ...args) => {
    const v = (D[lang] && D[lang][key]) ?? D.en[key] ?? key;
    return typeof v === 'function' ? v(...args) : v;
  };
  return { t, lang, setLang };
}

export function LangToggle({ className = '' }) {
  const { lang } = useT();
  return (
    <button type="button" className={`lang-toggle ${className}`} onClick={() => setLang(lang === 'en' ? 'sw' : 'en')} aria-label={lang === 'en' ? 'Kiswahili: change language' : 'English: change language'}>
      {lang === 'en' ? 'Kiswahili' : 'English'}
    </button>
  );
}