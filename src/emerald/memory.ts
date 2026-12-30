export interface MemorySource {
  read8(address: number): number;
  read16(address: number): number;
  read32(address: number): number;
  readBytes(address: number, length: number): Uint8Array;
  refresh?(): void;
}

export function viewSource(readByte: (address: number) => number): MemorySource {
  return {
    read8: (address) => readByte(address) & 0xff,
    read16(address) {
      return this.read8(address) | (this.read8(address + 1) << 8);
    },
    read32(address) {
      return (
        (this.read8(address) |
          (this.read8(address + 1) << 8) |
          (this.read8(address + 2) << 16) |
          (this.read8(address + 3) << 24)) >>>
        0
      );
    },
    readBytes(address, length) {
      const out = new Uint8Array(length);
      for (let i = 0; i < length; i++) out[i] = this.read8(address + i);
      return out;
    },
  };
}

/** mGBA 0.11.1 GBA savestate layout. See include/mgba/internal/gba/serialize.h. */
export const MGBA_STATE_MAGIC = 0x0100000b;
export const MGBA_STATE_SIZE = 0x61000;
export const MGBA_IWRAM_OFFSET = 0x19000;
export const MGBA_EWRAM_OFFSET = 0x21000;
export const EWRAM_BASE = 0x02000000;
export const IWRAM_BASE = 0x03000000;
export const EWRAM_SIZE = 0x40000;
export const IWRAM_SIZE = 0x8000;

export class SavestateMemory implements MemorySource {
  private ewram = new Uint8Array(EWRAM_SIZE);
  private iwram = new Uint8Array(IWRAM_SIZE);
  ready = false;
  gameCode = "";

  loadState(state: Uint8Array): boolean {
    if (state.byteLength < MGBA_STATE_SIZE) {
      this.ready = false;
      return false;
    }
    const magic = state[0] | (state[1] << 8) | (state[2] << 16) | (state[3] << 24);
    if ((magic >>> 0) !== MGBA_STATE_MAGIC) {
      this.ready = false;
      return false;
    }
    this.gameCode = String.fromCharCode(state[0x1c], state[0x1d], state[0x1e], state[0x1f]);
    this.iwram.set(state.subarray(MGBA_IWRAM_OFFSET, MGBA_IWRAM_OFFSET + IWRAM_SIZE));
    this.ewram.set(state.subarray(MGBA_EWRAM_OFFSET, MGBA_EWRAM_OFFSET + EWRAM_SIZE));
    this.ready = true;
    return true;
  }

  read8(address: number): number {
    const region = address >>> 24;
    if (region === 0x02) return this.ewram[address & 0x3ffff] ?? 0;
    if (region === 0x03) return this.iwram[address & 0x7fff] ?? 0;
    return 0;
  }

  read16(address: number): number {
    return this.read8(address) | (this.read8(address + 1) << 8);
  }

  read32(address: number): number {
    return (
      (this.read8(address) |
        (this.read8(address + 1) << 8) |
        (this.read8(address + 2) << 16) |
        (this.read8(address + 3) << 24)) >>>
      0
    );
  }

  readBytes(address: number, length: number): Uint8Array {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) out[i] = this.read8(address + i);
    return out;
  }
}
