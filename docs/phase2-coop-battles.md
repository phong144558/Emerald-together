# Phase 2: in-game co-op

Phase 3 replaces the nearby wild-battle rule with same-map wild and trainer co-op. See [phase3-coop-battles.md](phase3-coop-battles.md).

Phase 2 moves presence and wild co-op battles into the patched Pokemon Emerald ROM. The browser does not draw other players, battle menus, or battle state on top of the emulator.

## What the player sees

After a clean US Emerald ROM is patched, two players on the same map see each other as ordinary overworld characters. Those characters are object events spawned by the game and drawn by the GBA sprite engine, so they sort behind trees and roofs and walk with the usual animation.

When both players are nearby and one of them enters a wild encounter, the patched game starts a double battle. Each player controls their own Pokemon with the game's own battle interface. A catch belongs to the player whose battler threw the ball.

Trainer and boss co-op battles are not part of this phase.

## How the pieces fit

1. Each player loads a Pokemon Emerald US ROM they own. If the file is the clean retail ROM (SHA1 `f3ae088181bf583e55daf962a92bb46f4f1d07b7`), the page applies `patches/emerald-coop.bps` locally. The ROM and the patched copy stay in that browser.
2. The patched game publishes its map, position, party, and battle choices into a mailbox at `0x0203F000`.
3. The page reads that mailbox and writes the other players' mailbox bytes back. It does this by editing the emulator savestate and restoring it, because the packaged mGBA core can snapshot RAM but has no bus-write call.
4. The room WebSocket carries those mailbox bytes to the other players. The server relays JSON. It never receives a ROM.
5. The patched game spawns remote players and runs the co-op battle. Disconnecting during a battle makes the remaining game supply a default action for the missing partner after a short wait.

The canvas overlay from phase 1 is off. It can be turned back on only with `?debugOverlay=1`, and that debug view is not the co-op renderer.

## Patch contents

Source changes live in `patches/pokeemerald/` against pret/pokeemerald commit `d2e25d26edb99e4341377c8c42af1c41e452a635`. That commit builds a ROM whose SHA1 matches the retail US/EU image.

`scripts/build-coop-patch.sh` applies those patches, builds the ROM in a work directory, and writes the BPS. The repository stores the source patches and the BPS. It does not store a `.gba` file.

The mailbox layout is in `patches/pokeemerald/include_hoenn_netplay.h.patch`.

## Limits

- Both players need the same patch. A stock ROM will not publish the mailbox.
- Co-op wild battles are for two nearby players. Extra players in the room can still appear on the map, up to three remote characters.
- Battle sync is lockstep: both games use the shared seed and the exchanged move choices. A late choice waits instead of guessing, until the disconnect fallback.
- The browser verification path depends on the patched ROM. Automated tests in this repository do not load a commercial ROM.
