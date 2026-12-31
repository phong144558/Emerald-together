import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "node_modules/@nostplay/mgba-core/wasm/mgba.wasm");
const distMode = process.argv.includes("--dist");
const destDir = distMode ? path.join(root, "dist/mgba") : path.join(root, "public/mgba");

if (!fs.existsSync(src)) {
  console.error("Missing @nostplay/mgba-core wasm. Run npm install first.");
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
fs.copyFileSync(src, path.join(destDir, "mgba.wasm"));
console.log(`Copied mGBA wasm to ${path.relative(root, destDir)}/mgba.wasm`);
