import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "vendor/fbneo");
const distMode = process.argv.includes("--dist");
const destDir = distMode ? path.join(root, "dist/fbneo") : path.join(root, "public/fbneo");

if (!fs.existsSync(path.join(src, "fbneo.wasm"))) {
  console.error("Missing vendor/fbneo/fbneo.wasm. Build the FBNeo core first.");
  process.exit(1);
}

fs.mkdirSync(destDir, { recursive: true });
for (const name of ["fbneo.js", "fbneo.wasm"]) {
  fs.copyFileSync(path.join(src, name), path.join(destDir, name));
}
console.log(`Copied FBNeo wasm to ${path.relative(root, destDir)}/`);
