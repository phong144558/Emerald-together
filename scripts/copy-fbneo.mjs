import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "node_modules/@wasm-gaming/fbneo-wasm/dist/fbneo");
const distMode = process.argv.includes("--dist");
const destDir = distMode ? path.join(root, "dist/fbneo") : path.join(root, "public/fbneo");

if (!fs.existsSync(path.join(src, "fbneo.wasm"))) {
  console.error("Missing @wasm-gaming/fbneo-wasm. Run npm install first.");
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
for (const name of fs.readdirSync(src)) {
  if (name.endsWith(".map") || name === "romsets" || name === "app") continue;
  const from = path.join(src, name);
  if (fs.statSync(from).isFile()) fs.copyFileSync(from, path.join(destDir, name));
}
console.log(`Copied FBNeo wasm to ${path.relative(root, destDir)}/`);
