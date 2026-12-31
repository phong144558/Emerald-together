import test from "node:test";
import assert from "node:assert/strict";
import { SavestateMemory, MGBA_STATE_MAGIC, MGBA_STATE_SIZE, MGBA_EWRAM_OFFSET, MGBA_IWRAM_OFFSET } from "../src/emerald/memory.ts";

// The RAM reader is TypeScript. These tests exercise the same layout through a tiny JS mirror
// so node:test can run without a compile step. The browser build typechecks the TS sources.

const SYMBOLS = {
  gSaveBlock1Ptr: 0x03005d8c,
  gSaveBlock2Ptr: 0x03005d90,
  gPlayerPartyCount: 0x020244e9,
  gPlayerParty: 0x020244ec,
  gObjectEvents: 0x02037350,
  gPlayerAvatar: 0x02037590,
};

function makeMem() {
  const ewram = new Uint8Array(0x40000);
  const iwram = new Uint8Array(0x8000);
  const read8 = (address) => {
    const region = address >>> 24;
    if (region === 0x02) return ewram[address & 0x3ffff];
    if (region === 0x03) return iwram[address & 0x7fff];
    return 0;
  };
  const write8 = (address, value) => {
    const region = address >>> 24;
    if (region === 0x02) ewram[address & 0x3ffff] = value & 0xff;
    if (region === 0x03) iwram[address & 0x7fff] = value & 0xff;
  };
  const write16 = (address, value) => { write8(address, value); write8(address + 1, value >> 8); };
  const write32 = (address, value) => { write16(address, value); write16(address + 2, value >>> 16); };
  return { read8, write8, write16, write32, ewram, iwram };
}

test("savestate offsets match the mGBA 0.11.1 GBA layout", () => {
  assert.equal(MGBA_STATE_MAGIC, 0x0100000b);
  assert.equal(MGBA_STATE_SIZE, 0x61000);
  assert.equal(MGBA_IWRAM_OFFSET, 0x19000);
  assert.equal(MGBA_EWRAM_OFFSET, 0x21000);
  const state = new Uint8Array(MGBA_STATE_SIZE);
  state[0] = 0x0b;
  state[1] = 0x00;
  state[2] = 0x00;
  state[3] = 0x01;
  state[MGBA_EWRAM_OFFSET + 0x244e9] = 3;
  state[MGBA_IWRAM_OFFSET + 0x5d8c] = 0x00;
  state[MGBA_IWRAM_OFFSET + 0x5d8d] = 0x5a;
  state[MGBA_IWRAM_OFFSET + 0x5d8e] = 0x02;
  state[MGBA_IWRAM_OFFSET + 0x5d8f] = 0x02;
  const mem = new SavestateMemory();
  assert.equal(mem.loadState(state), true);
  assert.equal(mem.read8(SYMBOLS.gPlayerPartyCount), 3);
  assert.equal(mem.read32(SYMBOLS.gSaveBlock1Ptr), 0x02025a00);
});

test("verified Emerald symbol addresses stay inside EWRAM or IWRAM", () => {
  for (const [name, address] of Object.entries(SYMBOLS)) {
    const region = address >>> 24;
    assert.ok(region === 0x02 || region === 0x03, `${name} is not in RAM`);
  }
  assert.equal(SYMBOLS.gPlayerParty - SYMBOLS.gPlayerPartyCount, 3);
});

test("mock memory can store a relocated save block pointer", () => {
  const mem = makeMem();
  mem.write32(SYMBOLS.gSaveBlock1Ptr, 0x02025a10);
  mem.write16(0x02025a10, 14);
  mem.write16(0x02025a12, 9);
  mem.write8(0x02025a14, 0);
  mem.write8(0x02025a15, 9);
  const ptr = mem.read8(SYMBOLS.gSaveBlock1Ptr) | (mem.read8(SYMBOLS.gSaveBlock1Ptr + 1) << 8) | (mem.read8(SYMBOLS.gSaveBlock1Ptr + 2) << 16) | (mem.read8(SYMBOLS.gSaveBlock1Ptr + 3) << 24);
  assert.equal(ptr >>> 0, 0x02025a10);
  assert.equal(mem.read8(ptr) | (mem.read8(ptr + 1) << 8), 14);
});
