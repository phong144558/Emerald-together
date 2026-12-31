#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function runtimePackageJson(pkg) {
  return {
    name: pkg.name,
    version: pkg.version,
    private: true,
    type: "module",
    engines: { node: pkg.engines?.node || ">=20" },
    scripts: { start: "node server/index.mjs" },
  };
}

function argValue(flag, fallback) {
  const index = process.argv.indexOf(flag);
  if (index < 0 || index + 1 >= process.argv.length) return fallback;
  return process.argv[index + 1];
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit" });
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed`);
  }
}

function main() {
  const dist = path.join(root, "dist");
  if (!fs.existsSync(path.join(dist, "index.html"))) {
    throw new Error("dist/index.html is missing. Run npm run build before packaging.");
  }

  const out = path.resolve(argValue("--out", path.join(root, "deploy.zip")));
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), "hoenn-azure-"));
  try {
    fs.mkdirSync(path.join(stage, "server"));
    const esbuild = path.join(root, "node_modules", ".bin", "esbuild");
    run(esbuild, [
      "server/index.mjs",
      "--bundle",
      "--platform=node",
      "--format=esm",
      "--outfile=" + path.join(stage, "server", "index.mjs"),
      "--banner:js=import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
    ], root);

    fs.cpSync(dist, path.join(stage, "dist"), { recursive: true });
    const source = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    fs.writeFileSync(path.join(stage, "package.json"), JSON.stringify(runtimePackageJson(source), null, 2) + "\n");
    fs.copyFileSync(path.join(root, "DEPLOY.txt"), path.join(stage, "DEPLOY.txt"));

    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.rmSync(out, { force: true });
    run("zip", ["-r", out, "."], stage);
    console.log(`Wrote ${out}`);
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
