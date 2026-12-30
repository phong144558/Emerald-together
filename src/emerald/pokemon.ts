/**
 * Substruct slot for each type, indexed by personality % 24.
 * From pret/pokeemerald src/pokemon.c GetSubstruct / SUBSTRUCT_CASE.
 * Entry [type] is the slot that holds that substruct.
 */
const SUBSTRUCT_SLOT: number[][] = [
  [0, 1, 2, 3],
  [0, 1, 3, 2],
  [0, 2, 1, 3],
  [0, 3, 1, 2],
  [0, 2, 3, 1],
  [0, 3, 2, 1],
  [1, 0, 2, 3],
  [1, 0, 3, 2],
  [2, 0, 1, 3],
  [3, 0, 1, 2],
  [2, 0, 3, 1],
  [3, 0, 2, 1],
  [1, 2, 0, 3],
  [1, 3, 0, 2],
  [2, 1, 0, 3],
  [3, 1, 0, 2],
  [2, 3, 0, 1],
  [3, 2, 0, 1],
  [1, 2, 3, 0],
  [1, 3, 2, 0],
  [2, 1, 3, 0],
  [3, 1, 2, 0],
  [2, 3, 1, 0],
  [3, 2, 1, 0],
];

export function decryptSpecies(mon: Uint8Array): number {
  if (mon.byteLength < 80) return 0;
  const personality = mon[0] | (mon[1] << 8) | (mon[2] << 16) | (mon[3] << 24);
  const otId = mon[4] | (mon[5] << 8) | (mon[6] << 16) | (mon[7] << 24);
  const key = (personality ^ otId) >>> 0;
  const slot = SUBSTRUCT_SLOT[personality % 24]?.[0] ?? 0;
  const offset = 32 + slot * 12;
  const b0 = mon[offset] ^ (key & 0xff);
  const b1 = mon[offset + 1] ^ ((key >>> 8) & 0xff);
  return (b0 | (b1 << 8)) & 0xffff;
}

export function encryptSpeciesForTest(species: number, personality: number, otId: number): Uint8Array {
  const mon = new Uint8Array(100);
  mon[0] = personality & 0xff;
  mon[1] = (personality >>> 8) & 0xff;
  mon[2] = (personality >>> 16) & 0xff;
  mon[3] = (personality >>> 24) & 0xff;
  mon[4] = otId & 0xff;
  mon[5] = (otId >>> 8) & 0xff;
  mon[6] = (otId >>> 16) & 0xff;
  mon[7] = (otId >>> 24) & 0xff;
  const key = (personality ^ otId) >>> 0;
  const slot = SUBSTRUCT_SLOT[personality % 24][0];
  const offset = 32 + slot * 12;
  mon[offset] = (species & 0xff) ^ (key & 0xff);
  mon[offset + 1] = ((species >>> 8) & 0xff) ^ ((key >>> 8) & 0xff);
  return mon;
}
