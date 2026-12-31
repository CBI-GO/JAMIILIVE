/**
 * Kiswahili on every screen. The screens are written in English; when somebody chooses Kiswahili, words that stand in
 * src/say/words.js are swapped just before they are drawn. Words that are not in the list stay English, and what
 * people typed themselves (names, posts, prices) is not in the list. vite.config.ts points every screen here.
 */
import { Fragment, jsx as jsx0, jsxs as jsxs0 } from 'react/jsx-runtime';
import { SW } from './words.js';

const on = (() => { try { return typeof window !== 'undefined' && localStorage.getItem('tt_lang') === 'sw'; } catch { return false; } })();
const SHOWN = ['placeholder', 'aria-label', 'title', 'alt'];
export const say = (s) => {
  if (!on || typeof s !== 'string') return s;
  const k = s.trim(), w = k && Object.hasOwn(SW, k) ? SW[k] : null;
  return w === null ? s : s.replace(k, () => w);
};
function swap(type, props) {
  if (!props) return props;
  const out = { ...props }, c = props.children;
  if (typeof c === 'string') out.children = say(c); else if (Array.isArray(c)) out.children = c.map(say);
  if (typeof type !== 'string') return out;   // links and other ready-made parts: only the words between the tags
  if (type === 'option' && props.value === undefined && typeof c === 'string') out.value = c;   // the choice that is saved stays the English word
  for (const k of SHOWN) if (typeof props[k] === 'string') out[k] = say(props[k]);
  return out;
}
export const jsx = on ? (t, p, k) => jsx0(t, swap(t, p), k) : jsx0;
export const jsxs = on ? (t, p, k) => jsxs0(t, swap(t, p), k) : jsxs0;
export { Fragment };
