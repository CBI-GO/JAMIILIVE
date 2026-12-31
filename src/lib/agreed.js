/**
 * Terms and Conditions before any payment.
 * Screens that take money show the tick themselves (components/Agree.jsx). Every other payment, big or small, passes the
 * gate in api.js: the first time on this phone, or after the terms changed, <TermsGate /> asks before anything is sent.
 */
/** Change it when the terms change: people who agreed before are asked again. */
export const TERMS_DAY = '2026-12-31';
const KEY = (name) => `tt_agree:${name}`, NAMES = ['pay', 'getgo', 'market', 'adverts'];
let here = false; // private windows cannot keep it: then it holds until the page closes
export const agreedTo = (name) => { try { return localStorage.getItem(KEY(name)) === TERMS_DAY; } catch { return false; } };
export function setAgreedTo(name, yes) { try { if (yes) localStorage.setItem(KEY(name), TERMS_DAY); else localStorage.removeItem(KEY(name)); } catch { here = yes; } }

/** What a client sends when money is about to move. Bookings and professionals are not here: they ask every time, with their own rules. */
const MONEY = [
  /^\/(w|mw|v6\/me)\/bills\/[^?]+\/pay(-split)?$/, /^\/w\/send$/, /^\/(w|me)\/wallet\/topup$/, /^\/bills\/(public\/[bt]\/[^/]+|bills\/[^/]+)\/pay$/,
  /^\/pay\/(start|card\/start|lot\/[^/]+|penalty\/[^/]+|season\/[^/]+|zone\/[^/]+|repeat\/[^/]+\/approve)$/, /^\/p2\/season-ticket\//, /^\/payfor$/, /^\/portal\/[^/]+\/pay$/,
  /^\/market\/(checkout|orders\/checkout|auctions\/[^/]+\/(bid|pay-balance))$/, /^\/store\/[^/]+\/order$/, /^\/v6\/public\/cart\/[^/]+\/[^/]+\/pay$/,
  /^\/(rides|parcels|adverts|adverts\/deals|voice\/plans|cover\/plans)$/, /^\/phone\/(packs\/buy|credit\/load)$/, /^\/cover\/plans\/[^/]+\/pay$/, /^\/travel\/trips\/[^/]+\/book$/, /^\/social\/events\/[^/]+\/(join|group-pay)$/,
];
export const movesMoney = (method, path) => method === 'POST' && MONEY.some((r) => r.test(path.split('?')[0]));

let ask = null;
/** The gate's screen puts itself here; it answers true or false. */
export const setAsk = (fn) => { ask = fn; };
export async function termsFirst() {
  if (here || NAMES.some(agreedTo) || !ask) return true;
  const yes = await ask();
  if (yes) setAgreedTo('pay', true);
  return yes;
}
