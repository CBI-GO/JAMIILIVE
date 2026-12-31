/**
 * Makes an export of the old Convex deployment ready for Jamii Live.
 *   node scripts/prepare-snapshot.mjs <old-snapshot.zip> <new-file.zip>
 * It takes out the old sign-in (Hercules accounts, sessions, codes) and changes the old names. Phones, PINs, shops, posts and history stay.
 * The files hold real people's data: keep them on your computer, never in this repository (it is public).
 */
import { readFile, writeFile } from "node:fs/promises";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";

const [from, to] = process.argv.slice(2);
if (!from || !to) { console.error("Use: node scripts/prepare-snapshot.mjs <old-snapshot.zip> <new-file.zip>"); process.exit(1); }

// Everybody signs in again with Google and a WhatsApp code, so nothing of the old sign-in is needed.
const DROP_TABLES = new Set(["users", "ttHerculesPasses", "ttSasaRequests", "ttSessions", "ttOtps", "ttPhoneChecks", "ttPushSubs"]);
const DROP_FIELDS = new Set(["herculesSub", "herculesEmail"]);
const RENAME_FIELDS = { sasapayRef: "olefiRef" };
const WORDS = [[/SASAPAY/g, "JAMII"], [/SasaPay/g, "Jamii Pay"], [/sasapay/g, "jamii"], [/\bSasa(?= [A-Z])/g, "Jamii"], [/TipTap|Tiptap/g, "Jamii"], [/tiptap/g, "jamii"], [/TipChat|Tipchat/g, "Jamii Chat"], [/tipchat/g, "jamiichat"], [/TapStore/g, "Jamii Store"], [/tapstore/g, "jamiistore"], [/\bhercules\./g, "google."]];

function clean(v) {
  if (typeof v === "string") return /^(data:|https?:)/.test(v) || v.includes("@") ? v : WORDS.reduce((s, [a, b]) => s.replace(a, b), v);
  if (Array.isArray(v)) return v.map(clean);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).filter(([k]) => !DROP_FIELDS.has(k)).map(([k, x]) => [RENAME_FIELDS[k] ?? k, k === "_id" ? x : clean(x)]));
  return v;
}

const zip = unzipSync(new Uint8Array(await readFile(from))), out = {}, count = { kept: 0, tables: 0, left: [] };
const lines = (bytes) => strFromU8(bytes).split("\n").filter((l) => l.trim());
const text = (rows) => strToU8(rows.length ? rows.join("\n") + "\n" : "");
for (const [path, bytes] of Object.entries(zip)) {
  if (path.endsWith("/")) continue;
  const [table, name] = path.split("/");
  if (DROP_TABLES.has(table)) { if (name === "documents.jsonl" && bytes.length) count.left.push(table); continue; }
  // Convex works the types out again from the new schema
  if (name === "generated_schema.jsonl" && table !== "_storage") continue;
  if (table === "_tables") out[path] = text(lines(bytes).filter((l) => !DROP_TABLES.has(JSON.parse(l).name)));
  else if (name === "documents.jsonl" && !table.startsWith("_")) {
    const rows = lines(bytes).map((l) => JSON.stringify(clean(JSON.parse(l))));
    out[path] = text(rows); count.kept += rows.length; count.tables++;
  } else out[path] = bytes;
}
await writeFile(to, zipSync(out));
console.log(`Ready: ${to}\n${count.kept} records in ${count.tables} tables. Left out: ${count.left.join(", ")}.`);
