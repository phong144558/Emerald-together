/** EWRAM mailbox shared with the patched Emerald ROM. The browser only reads and writes these bytes. */

export const MAILBOX_ADDR = 0x0203f000;
export const MAILBOX_MAGIC = 0x484f454e;
export const MAILBOX_VERSION = 3;
export const MAILBOX_SIZE = 0xa00;
export const SOCIAL_PEER_STRIDE = 0xe0;
export const TRADE_MON_BYTES = 100;
export const TRAINER_FLAG_BYTES = 108;
export const SETTING_BOSS_EXTRA = 1;
export const REMOTE_COUNT = 3;
export const REMOTE_STRIDE = 18;
export const PARTY_BYTES = 600;
export const WILD_BYTES = 200;
export const CHOICE_BYTES = 8;

export const OFF = {
  magic: 0x000,
  version: 0x004,
  clientReady: 0x006,
  remoteCount: 0x007,
  remotes: 0x008,
  gameReady: 0x040,
  mapGroup: 0x041,
  mapNum: 0x042,
  facing: 0x043,
  gender: 0x044,
  inBattle: 0x045,
  inOverworld: 0x046,
  partyCount: 0x047,
  x: 0x048,
  y: 0x04a,
  name: 0x04c,
  localParty: 0x054,
  phase: 0x2ac,
  role: 0x2ad,
  peerPhase: 0x2ae,
  disconnect: 0x2af,
  seed: 0x2b0,
  turn: 0x2b4,
  peerPartyCount: 0x2b6,
  wild: 0x2b8,
  peerParty: 0x380,
  localChoice: 0x5d8,
  remoteChoice: 0x5e0,
  localBusy: 0x5ff,
  battleKind: 0x600,
  trainerId: 0x602,
  settings: 0x604,
  peerBusy: 0x605,
  localSpeed: 0x60c,
  localToken: 0x610,
  partnerToken: 0x612,
  socialSeq: 0x614,
  socialAction: 0x615,
  socialTarget: 0x616,
  socialState: 0x618,
  tradeSlot: 0x619,
  tradeReady: 0x61a,
  tradeConfirm: 0x61b,
  followRole: 0x61c,
  friendlyBattle: 0x61d,
  storyBadges: 0x61e,
  tradeMon: 0x620,
  trainerFlags: 0x684,
  remoteToken: 0x6f0,
  peerSocial: 0x6f8,
} as const;

export interface MailboxSnapshot {
  gameReady: boolean;
  mapGroup: number;
  mapNum: number;
  facing: number;
  gender: number;
  inBattle: boolean;
  inOverworld: boolean;
  partyCount: number;
  x: number;
  y: number;
  name: string;
  nameBytes: Uint8Array;
  party: Uint8Array;
  phase: number;
  role: number;
  seed: number;
  turn: number;
  wild: Uint8Array;
  choice: Uint8Array;
  busy: boolean;
  battleKind: number;
  trainerId: number;
  partnerToken: number;
  socialSeq: number;
  socialAction: number;
  socialTarget: number;
  socialState: number;
  tradeSlot: number;
  tradeReady: number;
  tradeConfirm: number;
  followRole: number;
  friendlyBattle: number;
  storyBadges: number;
  tradeMon: Uint8Array;
  trainerFlags: Uint8Array;
}

export interface PeerMailbox {
  id: string;
  mapGroup: number;
  mapNum: number;
  facing: number;
  gender: number;
  inBattle: boolean;
  inOverworld: boolean;
  partyCount: number;
  x: number;
  y: number;
  nameBytes: Uint8Array;
  party: Uint8Array | null;
  phase: number;
  role: number;
  seed: number;
  turn: number;
  wild: Uint8Array | null;
  choice: Uint8Array | null;
  busy: boolean;
  battleKind: number;
  trainerId: number;
  token: number;
  partnerToken: number;
  socialSeq: number;
  socialAction: number;
  socialTarget: number;
  socialState: number;
  tradeSlot: number;
  tradeReady: number;
  tradeConfirm: number;
  followRole: number;
  friendlyBattle: number;
  storyBadges: number;
  tradeMon: Uint8Array | null;
  trainerFlags: Uint8Array | null;
}

function u16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function i16(bytes: Uint8Array, offset: number): number {
  const value = u16(bytes, offset);
  return value & 0x8000 ? value - 0x10000 : value;
}

function u32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function writeU16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
}

function writeI16(bytes: Uint8Array, offset: number, value: number): void {
  writeU16(bytes, offset, value & 0xffff);
}

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
  bytes[offset + 2] = (value >> 16) & 0xff;
  bytes[offset + 3] = (value >> 24) & 0xff;
}

export function decodeEmeraldName(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    if (byte === 0xff || byte === 0) break;
    if (byte >= 0xbb && byte <= 0xd4) out += String.fromCharCode(65 + (byte - 0xbb));
    else if (byte >= 0xd5 && byte <= 0xee) out += String.fromCharCode(97 + (byte - 0xd5));
    else out += "?";
  }
  return out;
}

export function readMailbox(block: Uint8Array): MailboxSnapshot | null {
  if (block.byteLength < MAILBOX_SIZE) return null;
  if (u32(block, OFF.magic) !== MAILBOX_MAGIC) return null;
  const nameBytes = block.slice(OFF.name, OFF.name + 8);
  return {
    gameReady: block[OFF.gameReady] === 1,
    mapGroup: block[OFF.mapGroup],
    mapNum: block[OFF.mapNum],
    facing: block[OFF.facing],
    gender: block[OFF.gender],
    inBattle: block[OFF.inBattle] === 1,
    inOverworld: block[OFF.inOverworld] === 1,
    partyCount: block[OFF.partyCount],
    x: i16(block, OFF.x),
    y: i16(block, OFF.y),
    name: decodeEmeraldName(nameBytes),
    nameBytes,
    party: block.slice(OFF.localParty, OFF.localParty + PARTY_BYTES),
    phase: block[OFF.phase],
    role: block[OFF.role],
    seed: u32(block, OFF.seed),
    turn: u16(block, OFF.turn),
    wild: block.slice(OFF.wild, OFF.wild + WILD_BYTES),
    choice: block.slice(OFF.localChoice, OFF.localChoice + CHOICE_BYTES),
    busy: block[OFF.localBusy] === 1,
    battleKind: block[OFF.battleKind],
    trainerId: u16(block, OFF.trainerId),
    partnerToken: u16(block, OFF.partnerToken),
    socialSeq: block[OFF.socialSeq],
    socialAction: block[OFF.socialAction],
    socialTarget: u16(block, OFF.socialTarget),
    socialState: block[OFF.socialState],
    tradeSlot: block[OFF.tradeSlot],
    tradeReady: block[OFF.tradeReady],
    tradeConfirm: block[OFF.tradeConfirm],
    followRole: block[OFF.followRole],
    friendlyBattle: block[OFF.friendlyBattle],
    storyBadges: block[OFF.storyBadges],
    tradeMon: block.slice(OFF.tradeMon, OFF.tradeMon + TRADE_MON_BYTES),
    trainerFlags: block.slice(OFF.trainerFlags, OFF.trainerFlags + TRAINER_FLAG_BYTES),
  };
}

export function tokenFor(id: string): number {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  const token = (hash >>> 0) & 0xffff;
  return token === 0 ? 1 : token;
}

export function armMailbox(block: Uint8Array): void {
  writeU32(block, OFF.magic, MAILBOX_MAGIC);
  writeU16(block, OFF.version, MAILBOX_VERSION);
  block[OFF.clientReady] = 1;
  // The ROM reads follow and trade fields before the first peer sync.
  // Leftover EWRAM must not look like an active follow or offer.
  if (block[OFF.followRole] > 2) block[OFF.followRole] = 0;
  if (block[OFF.socialState] > 4) block[OFF.socialState] = 0;
}

export function writeRemotes(block: Uint8Array, peers: PeerMailbox[]): void {
  block[OFF.remoteCount] = Math.min(REMOTE_COUNT, peers.length);
  for (let slot = 0; slot < REMOTE_COUNT; slot++) {
    const base = OFF.remotes + slot * REMOTE_STRIDE;
    const peer = peers[slot];
    if (!peer) {
      block.fill(0, base, base + REMOTE_STRIDE);
      continue;
    }
    block[base] = peer.inOverworld || peer.inBattle ? 1 : 0;
    block[base + 1] = peer.mapGroup & 0xff;
    block[base + 2] = peer.mapNum & 0xff;
    block[base + 3] = peer.facing & 0xff;
    block[base + 4] = peer.gender & 0xff;
    block[base + 5] = peer.inBattle ? 1 : 0;
    writeI16(block, base + 6, peer.x);
    writeI16(block, base + 8, peer.y);
    block.set(peer.nameBytes.subarray(0, 8), base + 10);
  }
}

export function writeSettings(block: Uint8Array, bossExtra: boolean): void {
  block[OFF.settings] = bossExtra ? SETTING_BOSS_EXTRA : 0;
}

export function writeSpeed(block: Uint8Array, speed: number): void {
  const clamped = speed < 1 ? 1 : speed > 5 ? 5 : speed;
  block[OFF.localSpeed] = clamped;
}

export function writeSocial(block: Uint8Array, localToken: number, peers: PeerMailbox[]): void {
  writeU16(block, OFF.localToken, localToken);
  for (let slot = 0; slot < REMOTE_COUNT; slot++) {
    const peer = peers[slot];
    const tokenAt = OFF.remoteToken + slot * 2;
    const base = OFF.peerSocial + slot * SOCIAL_PEER_STRIDE;
    if (!peer) {
      writeU16(block, tokenAt, 0);
      block.fill(0, base, base + SOCIAL_PEER_STRIDE);
      continue;
    }
    writeU16(block, tokenAt, peer.token);
    writeU16(block, base, peer.token);
    writeU16(block, base + 2, peer.partnerToken);
    block[base + 4] = peer.socialSeq & 0xff;
    block[base + 5] = peer.socialAction & 0xff;
    writeU16(block, base + 6, peer.socialTarget);
    block[base + 8] = peer.socialState & 0xff;
    block[base + 9] = peer.tradeSlot & 0xff;
    block[base + 10] = peer.tradeReady & 0xff;
    block[base + 11] = peer.tradeConfirm & 0xff;
    block[base + 12] = peer.followRole & 0xff;
    block[base + 13] = peer.friendlyBattle & 0xff;
    block[base + 14] = peer.storyBadges & 0xff;
    if (peer.tradeMon) block.set(peer.tradeMon.subarray(0, TRADE_MON_BYTES), base + 0x10);
    if (peer.trainerFlags) block.set(peer.trainerFlags.subarray(0, TRAINER_FLAG_BYTES), base + 0x74);
  }
}

export function writePartner(block: Uint8Array, partner: PeerMailbox | null, localRole: number, disconnected: boolean): void {
  block[OFF.disconnect] = disconnected ? 1 : 0;
  if (!partner) {
    block[OFF.peerPhase] = 0;
    block[OFF.peerPartyCount] = 0;
    block[OFF.peerBusy] = 0;
    return;
  }
  block[OFF.peerPhase] = partner.phase & 0xff;
  block[OFF.peerPartyCount] = partner.partyCount & 0xff;
  block[OFF.peerBusy] = partner.busy ? 1 : 0;
  if (partner.party) block.set(partner.party.subarray(0, PARTY_BYTES), OFF.peerParty);
  if (partner.choice) block.set(partner.choice.subarray(0, CHOICE_BYTES), OFF.remoteChoice);
  // The player who started the fight is battle role 1. The partner copies that
  // player's seed, battle kind, trainer id, and wild Pokemon.
  if (localRole !== 1 && partner.role === 1 && partner.phase >= 1) {
    writeU32(block, OFF.seed, partner.seed >>> 0);
    block[OFF.battleKind] = partner.battleKind & 0xff;
    writeU16(block, OFF.trainerId, partner.trainerId & 0xffff);
    if (partner.wild) block.set(partner.wild.subarray(0, WILD_BYTES), OFF.wild);
  }
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function base64ToBytes(value: string, expected: number): Uint8Array | null {
  try {
    const binary = atob(value);
    if (binary.length !== expected) return null;
    const out = new Uint8Array(expected);
    for (let i = 0; i < expected; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function pickPartner(local: MailboxSnapshot | null, peers: PeerMailbox[]): PeerMailbox | null {
  if (!local || !peers.length) return null;
  const token = local.partnerToken || (local.friendlyBattle || local.socialState ? local.socialTarget : 0);
  if (!token) return null;
  return peers.find((peer) => peer.token === token) ?? null;
}
