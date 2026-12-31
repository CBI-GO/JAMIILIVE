/**
 * Where the Jamii server is: the Convex site address, https://<deployment>.convex.site.
 * On Cloud Run it is the variable CONVEX_SITE_URL, read when the website starts, so it can change without a new build.
 * The website server writes it into the page (src/routes/__root.tsx) for the browser. While developing it comes from .env.local.
 */
declare global { interface Window { __JAMII_API__?: string } }

export function apiUrl(): string {
  const given = typeof window === "undefined" ? process.env.CONVEX_SITE_URL : window.__JAMII_API__;
  const u = String(given || import.meta.env.VITE_CONVEX_SITE_URL || "").trim().replace(/\/+$/, "");
  return /^https?:\/\/[\w.:-]+$/.test(u) ? u : "";
}
