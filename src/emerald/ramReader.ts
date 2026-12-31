import { decodeEmeraldString } from "./charmap";
import type { MemorySource } from "./memory";
import { decryptSpecies } from "./pokemon";
import {
  AVATAR,
  FIELD_CAMERA,
  MAIN_FLAGS,
  MAP_OFFSET,
  OBJECT_EVENT,
  OBJECT_EVENT_SIZE,
  PARTY_SIZE,
  POKEMON_SIZE,
  SAVE1,
  SAVE2,
  SYMBOLS,
} from "./symbols";

export interface PresenceSnapshot {
  inOverworld: boolean;
  mapGroup: number;
  mapNum: number;
  x: number;
  y: number;
  pixelX: number;
  pixelY: number;
  facing: number;
  movement: number;
  name: string;
  gender: number;
  partySpecies: number;
  partyCount: number;
  cameraPixelX: number;
  cameraPixelY: number;
  fieldCameraX: number;
  fieldCameraY: number;
}

function s16(mem: MemorySource, address: number): number {
  const value = mem.read16(address);
  return value & 0x8000 ? value - 0x10000 : value;
}

function s32(mem: MemorySource, address: number): number {
  return mem.read32(address) | 0;
}

function inEwram(ptr: number): boolean {
  return ptr >= 0x02000000 && ptr < 0x02040000;
}

export function readPresence(mem: MemorySource): PresenceSnapshot | null {
  mem.refresh?.();
  const sb1 = mem.read32(SYMBOLS.gSaveBlock1Ptr);
  const sb2 = mem.read32(SYMBOLS.gSaveBlock2Ptr);
  if (!inEwram(sb1) || !inEwram(sb2)) return null;

  const mapGroup = mem.read8(sb1 + SAVE1.mapGroup);
  const mapNum = mem.read8(sb1 + SAVE1.mapNum);
  const x = s16(mem, sb1 + SAVE1.posX);
  const y = s16(mem, sb1 + SAVE1.posY);

  const avatarId = mem.read8(SYMBOLS.gPlayerAvatar + AVATAR.objectEventId);
  const eventBase = SYMBOLS.gObjectEvents + (avatarId & 15) * OBJECT_EVENT_SIZE;
  const flags0 = mem.read8(eventBase + OBJECT_EVENT.flags0);
  const active = (flags0 & 1) === 1;
  const facing = mem.read16(eventBase + OBJECT_EVENT.facing) & 0xf;
  const movement = mem.read8(SYMBOLS.gPlayerAvatar + AVATAR.runningState);
  const gender = mem.read8(sb2 + SAVE2.playerGender) & 1;
  const name = decodeEmeraldString(mem.readBytes(sb2 + SAVE2.playerName, 8));

  const partyCount = Math.min(PARTY_SIZE, mem.read8(SYMBOLS.gPlayerPartyCount));
  let partySpecies = 0;
  if (partyCount > 0) {
    partySpecies = decryptSpecies(mem.readBytes(SYMBOLS.gPlayerParty, POKEMON_SIZE));
  }

  const inBattle = (mem.read8(SYMBOLS.gMain + MAIN_FLAGS) & 0x2) !== 0;
  const sane = x > -20 && x < 200 && y > -20 && y < 200 && mapGroup < 64;
  const inOverworld = active && sane && !inBattle && partyCount > 0;

  return {
    inOverworld,
    mapGroup,
    mapNum,
    x,
    y,
    pixelX: x * 16,
    pixelY: y * 16,
    facing: facing || 1,
    movement,
    name: name || "Player",
    gender,
    partySpecies,
    partyCount,
    cameraPixelX: mem.read16(SYMBOLS.gTotalCameraPixelOffsetX),
    cameraPixelY: mem.read16(SYMBOLS.gTotalCameraPixelOffsetY),
    fieldCameraX: s32(mem, SYMBOLS.gFieldCamera + FIELD_CAMERA.x),
    fieldCameraY: s32(mem, SYMBOLS.gFieldCamera + FIELD_CAMERA.y),
  };
}

/**
 * Screen position of a remote player, using the same map-to-sprite math as
 * pret SetSpritePosToMapCoords. Returned point is the top-left of a 16x16 marker
 * sitting on the remote tile.
 */
export function remoteScreenPos(
  local: PresenceSnapshot,
  remote: { x: number; y: number },
): { x: number; y: number } {
  let dx = -local.cameraPixelX - local.fieldCameraX;
  let dy = -local.cameraPixelY - local.fieldCameraY;
  if (local.fieldCameraX > 0) dx += 16;
  if (local.fieldCameraX < 0) dx -= 16;
  if (local.fieldCameraY > 0) dy += 16;
  if (local.fieldCameraY < 0) dy -= 16;
  const mapX = remote.x + MAP_OFFSET;
  const mapY = remote.y + MAP_OFFSET;
  return {
    x: ((mapX - local.x) << 4) + dx,
    y: ((mapY - local.y) << 4) + dy,
  };
}

export function presenceKey(p: PresenceSnapshot): string {
  return [
    p.inOverworld ? 1 : 0,
    p.mapGroup,
    p.mapNum,
    p.x,
    p.y,
    p.facing,
    p.movement,
    p.gender,
    p.partySpecies,
    p.partyCount,
    p.name,
  ].join("|");
}
