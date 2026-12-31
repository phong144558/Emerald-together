import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const allowedHosts = new Set(["www.w3.org"]);
const hits = [];

function walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (!/\.(html|js|css|mjs|json|svg|txt|map)$/i.test(entry.name)) continue;
    const text = fs.readFileSync(full, "utf8");
    const re = /https?:\/\/([^/\s"'`]+)/gi;
    let match;
    while ((match = re.exec(text))) {
      const host = match[1].toLowerCase();
      if (allowedHosts.has(host)) continue;
      hits.push(`${path.relative(root, full)}: ${match[0]}`);
    }
  }
}

if (!fs.existsSync(dist)) {
  console.error("dist/ is missing. Run npm run build first.");
  process.exit(1);
}

walk(dist);
if (hits.length) {
  console.error("Build output references an external host:\n" + hits.join("\n"));
  process.exit(1);
}
console.log("Build output has no external http(s) hosts.");
