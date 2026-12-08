// Loads the few server-side keys this app needs from the shared ecosystem env file
// (GOTTI_ENV_FILE, else the first .env found walking up from the repo root, i.e. E:\repos\.env
// on the host). Never overrides real env vars (compose injects them in Docker), and only reads
// the whitelisted INTERNAL_* keys, so no other secret (or NEXT_PUBLIC_* value) enters this process.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KEYS = ["INTERNAL_SERVICE_TOKEN", "INTERNAL_BACKEND_URL", "INTERNAL_VISUALIZE_URL", "INTERNAL_STOCK_ALCHEMIST_URL"];

export function loadGottiEnv() {
  let file = process.env.GOTTI_ENV_FILE;
  if (!file) {
    let dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    while (!fs.existsSync(path.join(dir, ".env")) && path.dirname(dir) !== dir) dir = path.dirname(dir);
    file = path.join(dir, ".env");
  }
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && KEYS.includes(m[1]) && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }
}
