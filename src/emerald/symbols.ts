/**
 * Pokemon Emerald (US, BPEE) RAM symbols.
 * Verified against pret/pokeemerald `symbols` branch file pokeemerald.sym
 * and the matching struct layouts in include/global.h, include/global.fieldmap.h,
 * include/fieldmap.h, include/pokemon.h, and include/main.h.
 *
 * Save blocks are relocated at runtime. Always follow the pointers; do not
 * read gSaveblock1 / gSaveblock2 as if they were the live structs.
 */
export const SYMBOLS = {
  gSaveBlock1Ptr: 0x03005d8c,
  gSaveBlock2Ptr: 0x03005d90,
  gPlayerPartyCount: 0x020244e9,
  gPlayerParty: 0x020244ec,
  gObjectEvents: 0x02037350,
  gPlayerAvatar: 0x02037590,
  gFieldCamera: 0x03005dd0,
  gTotalCameraPixelOffsetY: 0x03005de8,
  gTotalCameraPixelOffsetX: 0x03005dec,
  gMain: 0x030022c0,
} as const;

export const MAP_OFFSET = 7;
export const PARTY_SIZE = 6;
export const POKEMON_SIZE = 100;
export const OBJECT_EVENT_SIZE = 0x24;
export const PLAYER_NAME_LENGTH = 7;

/** SaveBlock1 offsets from pret include/global.h. */
export const SAVE1 = {
  posX: 0x00,
  posY: 0x02,
  mapGroup: 0x04,
  mapNum: 0x05,
} as const;

/** SaveBlock2 offsets from pret include/global.h. */
export const SAVE2 = {
  playerName: 0x00,
  playerGender: 0x08,
} as const;

/** ObjectEvent offsets from pret include/global.fieldmap.h. Size 0x24. */
export const OBJECT_EVENT = {
  flags0: 0x00,
  mapNum: 0x09,
  mapGroup: 0x0a,
  currentX: 0x10,
  currentY: 0x12,
  facing: 0x18,
  movementActionId: 0x1c,
} as const;

/** PlayerAvatar offsets. */
export const AVATAR = {
  flags: 0x00,
  runningState: 0x02,
  objectEventId: 0x05,
  gender: 0x07,
} as const;

/** CameraObject gFieldCamera. x/y are at +0x10 and +0x14 after callback, spriteId, speeds. */
export const FIELD_CAMERA = {
  x: 0x10,
  y: 0x14,
} as const;

/** gMain.inBattle is bit 1 of the byte at 0x439. */
export const MAIN_FLAGS = 0x439;
