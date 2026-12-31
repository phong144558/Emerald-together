import { encodeEmeraldString } from "../emerald/charmap";
import type { MemorySource } from "../emerald/memory";
import { encryptSpeciesForTest } from "../emerald/pokemon";
import {
  AVATAR,
  MAP_OFFSET,
  OBJECT_EVENT,
  OBJECT_EVENT_SIZE,
  SAVE1,
  SAVE2,
  SYMBOLS,
} from "../emerald/symbols";
import { BUTTON } from "../input";

const SB1 = 0x02025a00;
const SB2 = 0x02024a54;

export class MockEmerald implements MemorySource {
  readonly canvas: HTMLCanvasElement;
  private ewram = new Uint8Array(0x40000);
  private iwram = new Uint8Array(0x8000);
  x = 10;
  y = 12;
  facing = 1;
  mapGroup = 0;
  mapNum = 9;
  name: string;
  gender: number;
  species: number;
  private hold = 0;

  constructor(canvas: HTMLCanvasElement, opts: { name: string; gender: number; species: number; x: number; y: number }) {
    this.canvas = canvas;
    this.name = opts.name;
    this.gender = opts.gender;
    this.species = opts.species;
    this.x = opts.x;
    this.y = opts.y;
    this.writeWorld();
  }

  step(mask: number): void {
    this.hold++;
    if (this.hold % 8 !== 0) {
      this.draw();
      return;
    }
    let moving = 0;
    if (mask & BUTTON.DOWN) { this.y++; this.facing = 1; moving = 2; }
    else if (mask & BUTTON.UP) { this.y--; this.facing = 2; moving = 2; }
    else if (mask & BUTTON.LEFT) { this.x--; this.facing = 3; moving = 2; }
    else if (mask & BUTTON.RIGHT) { this.x++; this.facing = 4; moving = 2; }
    this.x = Math.max(0, Math.min(29, this.x));
    this.y = Math.max(0, Math.min(19, this.y));
    this.writeWorld(moving);
    this.draw();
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
    return (this.read8(address) | (this.read8(address + 1) << 8) | (this.read8(address + 2) << 16) | (this.read8(address + 3) << 24)) >>> 0;
  }
  readBytes(address: number, length: number): Uint8Array {
    const out = new Uint8Array(length);
    for (let i = 0; i < length; i++) out[i] = this.read8(address + i);
    return out;
  }

  private write8(address: number, value: number): void {
    const region = address >>> 24;
    if (region === 0x02) this.ewram[address & 0x3ffff] = value & 0xff;
    if (region === 0x03) this.iwram[address & 0x7fff] = value & 0xff;
  }
  private write16(address: number, value: number): void {
    this.write8(address, value);
    this.write8(address + 1, value >> 8);
  }
  private write32(address: number, value: number): void {
    this.write16(address, value);
    this.write16(address + 2, value >>> 16);
  }

  private writeWorld(movement = 0): void {
    this.write32(SYMBOLS.gSaveBlock1Ptr, SB1);
    this.write32(SYMBOLS.gSaveBlock2Ptr, SB2);
    this.write16(SB1 + SAVE1.posX, this.x);
    this.write16(SB1 + SAVE1.posY, this.y);
    this.write8(SB1 + SAVE1.mapGroup, this.mapGroup);
    this.write8(SB1 + SAVE1.mapNum, this.mapNum);
    const name = encodeEmeraldString(this.name, 8);
    for (let i = 0; i < 8; i++) this.write8(SB2 + SAVE2.playerName + i, name[i]);
    this.write8(SB2 + SAVE2.playerGender, this.gender);
    this.write8(SYMBOLS.gPlayerPartyCount, 1);
    const mon = encryptSpeciesForTest(this.species, 0x12345678, 0x11112222);
    for (let i = 0; i < mon.length; i++) this.write8(SYMBOLS.gPlayerParty + i, mon[i]);
    this.write8(SYMBOLS.gPlayerAvatar + AVATAR.objectEventId, 0);
    this.write8(SYMBOLS.gPlayerAvatar + AVATAR.runningState, movement);
    this.write8(SYMBOLS.gPlayerAvatar + AVATAR.gender, this.gender);
    const ev = SYMBOLS.gObjectEvents;
    this.write8(ev + OBJECT_EVENT.flags0, 1);
    this.write8(ev + OBJECT_EVENT.mapGroup, this.mapGroup);
    this.write8(ev + OBJECT_EVENT.mapNum, this.mapNum);
    this.write16(ev + OBJECT_EVENT.currentX, this.x + MAP_OFFSET);
    this.write16(ev + OBJECT_EVENT.currentY, this.y + MAP_OFFSET);
    this.write16(ev + OBJECT_EVENT.facing, this.facing);
    this.write16(SYMBOLS.gTotalCameraPixelOffsetX, 0);
    this.write16(SYMBOLS.gTotalCameraPixelOffsetY, 0);
    void OBJECT_EVENT_SIZE;
  }

  private draw(): void {
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    this.canvas.width = 240;
    this.canvas.height = 160;
    ctx.imageSmoothingEnabled = false;
    // Match Emerald's overworld camera: the local player tile sits at
    // screen tile (MAP_OFFSET, MAP_OFFSET) = (7, 7).
    for (let y = 0; y < 10; y++) {
      for (let x = 0; x < 15; x++) {
        const wx = this.x - 7 + x;
        const wy = this.y - 7 + y;
        const grass = ((wx + wy) & 1) === 0;
        ctx.fillStyle = grass ? "#3f8f4a" : "#367a40";
        ctx.fillRect(x * 16, y * 16, 16, 16);
        if (wx === 0 || wy === 0 || wx === 29 || wy === 19) {
          ctx.fillStyle = "#6b4a2b";
          ctx.fillRect(x * 16, y * 16, 16, 16);
        }
      }
    }
    ctx.fillStyle = this.gender ? "#e7a0c3" : "#d9d2c5";
    ctx.fillRect(7 * 16 + 3, 7 * 16 + 1, 10, 14);
    ctx.fillStyle = "#1d2a22";
    ctx.font = "8px sans-serif";
    ctx.fillText("MOCK", 4, 12);
  }
}
