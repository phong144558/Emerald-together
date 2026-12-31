# Emerald US RAM layout used by presence

Addresses below were checked against the pret/pokeemerald symbol file (`pokeemerald.sym`) and the struct definitions in that decompilation. Live save data is **not** read from the `gSaveblock1` / `gSaveblock2` symbols. Those buffers are relocated by `SetSaveBlocksPointers`. Presence follows the pointers.

| Symbol | Address | Notes |
| --- | --- | --- |
| `gSaveBlock1Ptr` | `0x03005D8C` | IWRAM pointer to the live `SaveBlock1` |
| `gSaveBlock2Ptr` | `0x03005D90` | IWRAM pointer to the live `SaveBlock2` |
| `gPlayerPartyCount` | `0x020244E9` | `u8` |
| `gPlayerParty` | `0x020244EC` | 6 × 100-byte `struct Pokemon` (`0x258` bytes) |
| `gObjectEvents` | `0x02037350` | 16 × `0x24` byte object events |
| `gPlayerAvatar` | `0x02037590` | `objectEventId` at `+0x05`, `runningState` at `+0x02` |
| `gFieldCamera` | `0x03005DD0` | `CameraObject.x` at `+0x10`, `.y` at `+0x14` |
| `gTotalCameraPixelOffsetY` | `0x03005DE8` | `u16` |
| `gTotalCameraPixelOffsetX` | `0x03005DEC` | `u16` |
| `gMain` | `0x030022C0` | `inBattle` is bit 1 of the byte at `+0x439` |

`SaveBlock1.pos` is at `+0x00` / `+0x02` and does **not** include `MAP_OFFSET` (7). `location.mapGroup` is at `+0x04` and `location.mapNum` at `+0x05`.

`SaveBlock2.playerName` is 8 bytes at `+0x00`. `playerGender` is at `+0x08` (`0` boy, `1` girl).

Party species is encrypted. The reader XORs the secure block with `personality ^ otId` and uses the `personality % 24` substruct order from `GetSubstruct` in `src/pokemon.c`.

The public `@thenick775/mgba-wasm` API can load a ROM and read battery saves, but it does not export GBA bus reads. This app uses `@nostplay/mgba-core` (mGBA 0.11.1) and reads EWRAM/IWRAM from that core's savestate. The pinned `serialize.h` places IWRAM at `0x19000` and WRAM at `0x21000` inside a `0x61000`-byte state with magic `0x0100000B`.

## Co-op mailbox

The patched ROM publishes co-op state at EWRAM `0x0203F000`. Magic is `0x484F454E` and the phase 3 version is 2. The client reads `0x610` bytes.

| Offset | Field |
| --- | --- |
| `0x2AC` | Battle phase |
| `0x2AD` | Battle role. `1` is the player who started the fight |
| `0x2B0` | Shared battle seed |
| `0x2B8` | Two wild Pokemon chosen by the triggering game |
| `0x5D8` | Local battle choice |
| `0x5FF` | Local busy flag |
| `0x600` | Battle kind. `0` wild, `1` trainer |
| `0x602` | Trainer id |
| `0x604` | Room settings. Bit 0 adds one boss Pokemon |
| `0x605` | Partner busy flag, written by the client |
| `0x606` | Local badge bits |
