import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bannedExt = new Set([".gba", ".gb", ".gbc", ".sav", ".srm", ".bios", ".zip", ".7z"]);
const bannedNames = [/gba_bios/i, /bios\.bin$/i, /pokemon.*emerald/i, /^neogeo\.zip$/i, /kof\d+/i, /sf2/i, /ssf2/i, /mvsc/i, /samsho/i];
const skip = new Set(["node_modules", ".git", "dist"]);

const hits = [];

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    const ext = path.extname(entry.name).toLowerCase();
    if (bannedExt.has(ext) || bannedNames.some((re) => re.test(entry.name))) {
      hits.push(path.relative(root, full));
    }
  }
}

walk(root);
if (hits.length) {
  console.error("ROM, save, or BIOS-like files found:\n" + hits.join("\n"));
  process.exit(1);
}
console.log("No ROM, BIOS, or save files in the repository tree.");
