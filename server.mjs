/**
 * The website server for Google Cloud Run: the finished files from dist/client, everything else from the app (dist/server).
 * Listens on $PORT (8080 unless Cloud Run says so). CONVEX_SITE_URL tells the app where the Jamii server is.
 */
import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompress, constants, gzip } from "node:zlib";
import { promisify } from "node:util";
import { Readable } from "node:stream";
import app from "./dist/server/server.js";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "dist", "client");
const PORT = Number(process.env.PORT) || 8080;
const TYPES = {
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".webp": "image/webp", ".jpg": "image/jpeg", ".woff2": "font/woff2", ".ttf": "font/ttf", ".wasm": "application/wasm",
};
const SAFE = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=31536000",
  "Content-Security-Policy": "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
  // Google's sign-in window must be able to answer the page that opened it.
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
};
const packGzip = promisify(gzip), packBrotli = promisify(brotliCompress);

/** Every file is read once at the start, so no address can reach a file outside dist/client. */
const files = new Map();
for (const f of await readdir(ROOT, { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue;
  const full = join(f.parentPath, f.name), type = TYPES[extname(f.name)] ?? "application/octet-stream";
  files.set("/" + relative(ROOT, full).split(sep).join("/"), { body: await readFile(full), type, text: /text|json|svg|manifest/.test(type), packed: {} });
}

async function sendFile(req, res, path, file) {
  const accepts = String(req.headers["accept-encoding"] ?? ""), how = !file.text || file.body.length < 1024 ? null : /\bbr\b/.test(accepts) ? "br" : /\bgzip\b/.test(accepts) ? "gzip" : null;
  if (how) file.packed[how] ??= how === "br" ? packBrotli(file.body, { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }) : packGzip(file.body);
  const body = how ? await file.packed[how] : file.body;
  res.writeHead(200, {
    ...SAFE, "Content-Type": file.type, "Content-Length": body.length, Vary: "Accept-Encoding", ...(how ? { "Content-Encoding": how } : {}),
    // files in /assets have their version in the name; the rest is asked for again after a short time
    "Cache-Control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : path === "/sw.js" ? "no-cache" : "public, max-age=3600",
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

const server = createServer(async (req, res) => {
  try {
    const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost"), proto = String(req.headers["x-forwarded-proto"] ?? "http").split(",")[0];
    const url = new URL(req.url ?? "/", `${proto}://${host}`), read = req.method === "GET" || req.method === "HEAD", file = read && files.get(url.pathname);
    if (file) return await sendFile(req, res, url.pathname, file);
    if (url.pathname.startsWith("/assets/")) { res.writeHead(404, { ...SAFE, "Content-Type": "text/plain" }); return res.end("Not found"); }
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !k.startsWith(":")) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
    const answer = await app.fetch(new Request(url, { method: req.method, headers, ...(read ? {} : { body: Readable.toWeb(req), duplex: "half" }) }));
    const out = Object.fromEntries(answer.headers);
    res.writeHead(answer.status, { ...SAFE, ...out });
    if (req.method === "HEAD" || !answer.body) return res.end();
    Readable.fromWeb(answer.body).on("error", () => res.destroy()).pipe(res);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500, { ...SAFE, "Content-Type": "text/plain" });
    res.end("Something went wrong. Please try again.");
  }
});
server.listen(PORT, "0.0.0.0", () => console.log(`Jamii is on port ${PORT}`));
// Cloud Run asks the program to stop before it takes the machine away: finish what is open first.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
