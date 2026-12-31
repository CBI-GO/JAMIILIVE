import { jsx, jsxs, Fragment } from './jsx-runtime.js';

/** The same while developing (npm run dev). */
export const jsxDEV = (type, props, key, many) => (many ? jsxs : jsx)(type, props, key);
export { Fragment };
