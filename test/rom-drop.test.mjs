import test from "node:test";
import assert from "node:assert/strict";
import { inspectGbaRom, ROM_FILE_COPY, selectRomFile } from "../src/rom.ts";

test("selectRomFile accepts one .gba file", () => {
  const file = { name: "emerald.gba" };
  assert.deepEqual(selectRomFile([file]), { ok: true, file });
  assert.deepEqual(selectRomFile([{ name: "POKEMON.GBA" }]), { ok: true, file: { name: "POKEMON.GBA" } });
});

test("selectRomFile rejects missing, non-gba, and multiple files with player copy", () => {
  assert.deepEqual(selectRomFile([]), { ok: false, reason: ROM_FILE_COPY.oneGba });
  assert.deepEqual(selectRomFile(null), { ok: false, reason: ROM_FILE_COPY.oneGba });
  assert.deepEqual(selectRomFile([{ name: "notes.txt" }]), { ok: false, reason: ROM_FILE_COPY.oneGba });
  assert.deepEqual(selectRomFile([{ name: "emerald.gba" }, { name: "other.gba" }]), {
    ok: false,
    reason: ROM_FILE_COPY.onlyOne,
  });
});

test("inspectGbaRom rejects a dummy non-ROM with the existing player copy", () => {
  const small = inspectGbaRom(new TextEncoder().encode("not a rom"));
  assert.equal(small.ok, false);
  assert.equal(small.reason, "That file is too small to be a Pokemon Emerald ROM.");

  const wrong = new Uint8Array(0xc0);
  wrong.set(new TextEncoder().encode("TESTGAME"), 0xa0);
  wrong.set(new TextEncoder().encode("XXXX"), 0xac);
  const check = inspectGbaRom(wrong);
  assert.equal(check.ok, false);
  assert.equal(check.reason, "This ROM isn't a supported Emerald version.");
});
