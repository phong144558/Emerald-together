import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("Azure zip package.json cannot start a build or install", () => {
  if (!fs.existsSync(path.join(root, "dist", "index.html"))) {
    const built = spawnSync("npm", ["run", "build"], { cwd: root, encoding: "utf8" });
    assert.equal(built.status, 0, built.stderr || built.stdout);
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hoenn-azure-test-"));
  const zipPath = path.join(dir, "hoenn-together-azure.zip");
  const packed = spawnSync(process.execPath, ["scripts/package-azure.mjs", "--out", zipPath], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(packed.status, 0, packed.stderr || packed.stdout);

  const unpacked = path.join(dir, "unpacked");
  fs.mkdirSync(unpacked);
  const unzipped = spawnSync("unzip", ["-q", zipPath, "-d", unpacked], { encoding: "utf8" });
  assert.equal(unzipped.status, 0, unzipped.stderr || unzipped.stdout);

  const pkg = JSON.parse(fs.readFileSync(path.join(unpacked, "package.json"), "utf8"));
  assert.equal(pkg.scripts?.build, undefined);
  assert.equal(pkg.scripts?.postinstall, undefined);
  assert.equal(pkg.scripts?.prepare, undefined);
  assert.deepEqual(pkg.scripts, { start: "node server/index.mjs" });
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(fs.existsSync(path.join(unpacked, "server", "index.mjs")), true);
  assert.equal(fs.existsSync(path.join(unpacked, "dist", "index.html")), true);
});
