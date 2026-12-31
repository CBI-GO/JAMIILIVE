/** Saves the keys you filled in in .env.convex to Convex. Empty lines are skipped.  pnpm save-keys  (or: pnpm save-keys --prod) */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

let text;
try { text = readFileSync(".env.convex", "utf8"); } catch { console.error("First copy .env.example to .env.convex and fill in your keys."); process.exit(1); }
const filled = text.split(/\r?\n/).filter((l) => /^[A-Z][A-Z0-9_]*=\s*\S/.test(l));
if (!filled.length) { console.error(".env.convex has no filled-in keys yet."); process.exit(1); }
console.log(`Saving ${filled.length} keys: ${filled.map((l) => l.split("=")[0]).join(", ")}`);
// The values go in through the program's input, so they never show in the command line or its history.
const r = spawnSync("npx", ["convex", "env", "set", "--force", ...process.argv.slice(2)], { input: filled.join("\n") + "\n", stdio: ["pipe", "inherit", "inherit"], shell: process.platform === "win32" });
process.exit(r.status ?? 1);
