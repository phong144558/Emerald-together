import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("BPS patch round-trips synthetic bytes and the shipped patch is not a ROM", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hoenn-bps-"));
  const source = Buffer.alloc(4096, 7);
  const target = Buffer.from(source);
  target[100] = 9;
  target[2000] = 3;
  fs.writeFileSync(path.join(dir, "source.bin"), source);
  fs.writeFileSync(path.join(dir, "target.bin"), target);
  const created = spawnSync("python3", ["scripts/bps.py", "create", path.join(dir, "source.bin"), path.join(dir, "target.bin"), path.join(dir, "patch.bps")], { cwd: root });
  assert.equal(created.status, 0, created.stderr.toString());
  const applied = spawnSync("python3", ["scripts/bps.py", "apply", path.join(dir, "source.bin"), path.join(dir, "patch.bps"), path.join(dir, "out.bin")], { cwd: root });
  assert.equal(applied.status, 0, applied.stderr.toString());
  assert.deepEqual(fs.readFileSync(path.join(dir, "out.bin")), target);

  const shipped = path.join(root, "public/patches/emerald-coop.bps");
  assert.equal(fs.existsSync(shipped), true);
  const bytes = fs.readFileSync(shipped);
  assert.equal(bytes.subarray(0, 4).toString(), "BPS1");
  assert.equal(bytes.byteLength < 2_000_000, true);
  assert.equal(bytes.includes(Buffer.from("POKEMON EMER")), false);
});
