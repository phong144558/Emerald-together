import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { MgbaCore, instantiateMgbaWasm } from "@nostplay/mgba-core";
import { SavestateMemory } from "../src/emerald/memory.ts";

/** Minimal homebrew ROM. Not a commercial game and not a Nintendo BIOS image. */
function makeProbeRom() {
  const rom = new Uint8Array(0x200);
  rom.set([0x2e, 0x00, 0x00, 0xea], 0); // b 0xC0
  rom[0xb2] = 0x96;
  const words = [
    0xe59f0014, // ldr r0, =0x02000000
    0xe59f1014, // ldr r1, =0xC0FFEE01
    0xe5801000, // str r1, [r0]
    0xe59f0010, // ldr r0, =0x03005D8C
    0xe59f1010, // ldr r1, =0x02025A00
    0xe5801000, // str r1, [r0]
    0xeafffffe, // b .
    0x02000000,
    0xc0ffee01,
    0x03005d8c,
    0x02025a00,
  ];
  let off = 0xc0;
  for (const word of words) {
    rom[off++] = word & 0xff;
    rom[off++] = (word >>> 8) & 0xff;
    rom[off++] = (word >>> 16) & 0xff;
    rom[off++] = (word >>> 24) & 0xff;
  }
  return rom;
}

test("mGBA savestate exposes EWRAM and IWRAM at the documented offsets", async () => {
  const wasm = await readFile(new URL("../node_modules/@nostplay/mgba-core/wasm/mgba.wasm", import.meta.url));
  const core = new MgbaCore({
    instantiate: (imports) => instantiateMgbaWasm(wasm, imports),
  });
  await core.initialize();
  core.loadRom(makeProbeRom());
  for (let i = 0; i < 8; i++) core.runFrame(0);
  const mem = new SavestateMemory();
  assert.equal(mem.loadState(core.saveState()), true);
  assert.equal(mem.read32(0x02000000), 0xc0ffee01);
  assert.equal(mem.read32(0x03005d8c), 0x02025a00);
  core.dispose();
});
