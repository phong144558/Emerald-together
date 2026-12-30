# Phase 2: co-op battles

Phase 1 only shares overworld presence. Two players can stand on the same map and see each other. They cannot enter one battle together.

## Recommended approach

The practical path is a **user-applied patch** built from pokeemerald or pokeemerald-expansion, not live RAM surgery on a stock Emerald ROM.

A stock wild encounter starts a single battle with one player battler. A co-op fight needs the battle engine to treat the encounter as a double battle in which both human players control one side, wild Pokemon occupy the other side, and both clients agree on turn order, RNG, HP, and the end of the battle.

pokeemerald-expansion already has link, partner, and multi-battle scaffolding that vanilla Emerald does not. A patch can:

1. Detect that a second local-group player is on the same map and in range when a wild encounter starts.
2. Start a double battle with the partner as the second player-side battler.
3. Exchange battle inputs and a battle seed over the existing room WebSocket.
4. Keep each player's own party, bag, and save. Only the battle session is shared.

Each player would apply the same patch to their own legally obtained ROM, in the browser or with a local patcher. The server still never receives ROM bytes.

## Why RAM-level battle sync is a poor first choice

Driving a stock battle by writing RAM looks smaller, but the battle engine assumes one local player:

- `gBattleMons`, battle controllers, and the battle script are built for the vanilla battler layout.
- RNG (`gRngValue` at `0x03005D80`) diverges as soon as one client takes an extra frame.
- Catching, experience, evolution, and the post-battle script all write the local save. Mirroring those writes from outside the game races the battle scripts.
- A desync inside a battle is much harder to repair than a missed overworld position packet.

RAM reads are enough to *observe* a battle. They are not a reliable way to *run* a shared one.

## Risks

- **ROM mismatch.** Both players must run the same patched build. A stock BPEE ROM and a patched ROM will not share battle RAM layouts.
- **Determinism.** Both games must start from the same seed and apply inputs on the same turn boundaries. Frame timing in the browser emulator will drift unless the patch locks the battle to exchanged commands.
- **Partial parties.** One player may have one healthy Pokemon. The patch has to define what the second battler slot does.
- **Disconnects.** If the partner drops mid-battle, the remaining player needs a defined fallback: finish as a single battle, or flee without corrupting the save.
- **Save safety.** Battle code writes party HP, PP, and experience. A failed sync must not leave one save half-updated.
- **Scope.** Trainer battles, catching, and running away each need their own rules. Phase 2 should start with wild double battles only.

## What phase 1 already leaves in place

The WebSocket relay forwards small JSON messages inside a room. Phase 2 can add a `battle` message type beside presence without changing ROM handling, IndexedDB saves, or the rule that game bytes stay on the player's machine.
