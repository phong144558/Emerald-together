# Phase 3: same-map co-op battles

Phase 3 keeps presence and battles inside the patched Pokemon Emerald ROM. The browser still only copies mailbox bytes. The game's sprite engine draws the partner, and the game's battle engine runs the fight.

## Pull-in rule

A partner is pulled into a co-op battle when all of these are true:

- Both players are on the same map, meaning the same map group and map number. Distance on that map does not matter.
- The partner is not busy. Busy means a menu, dialogue, cutscene, or another battle is open. An open start menu counts, because it locks field controls.
- The partner is connected and has at least one healthy Pokemon.
- For a wild battle, the map has a wild encounter table.

If the partner is busy, disconnected, or on another map, the player who started the fight gets a normal solo battle.

The player who starts the encounter hosts the battle. The partner is paused on the field, enters the same battle, and returns to the tile they were standing on.

## Wild battles

When either player triggers a wild encounter on a shared map, both games enter one 2v2 wild double battle. Grass, caves, surfing, fishing, Rock Smash, and Sweet Scent all use the same wild-battle start, so they use this rule.

The triggering game chooses both wild Pokemon from that map and writes them into the mailbox. The partner copies those bytes, so both games fight the same pair. The battle intro is the wild double intro, "Wild X and Y appeared!", with two wild Pokemon and two enemy HP boxes. There is no enemy trainer sprite.

Each game shows the local player on the near side and the remote partner beside them. Each trainer uses that player's own Brendan or May back sprite, and the partner is named from the mailbox. Each player sends out the lead Pokemon from their own party, with the species, level, and HP synced over the mailbox.

Each player controls their own Pokemon and throws their own balls. The Pokemon goes to the player whose ball caught it. It is not added to the other player's party or PC. Co-op skips the nickname prompt so both games stay on the same battle script.

Catching one wild Pokemon does not end the battle. The caught Pokemon leaves the field, and the fight continues until both wild Pokemon are caught or fainted, or the players run or white out. If the thrower's opposite slot is already empty, the ball targets the remaining wild Pokemon.

## Trainer and boss battles

Route trainers, rivals, gym leaders, Team Aqua and Team Magma admins and leaders, the Elite Four, and the Champion use the same pull-in rule as wild battles: same map, partner free, partner connected.

Both players fight the trainer in one double battle. Each game shows the local trainer and the remote partner, and the enemy trainer's front sprite. If the trainer has one Pokemon, the second enemy slot stays empty and the fight is 2v1.

A win marks the trainer defeated in both games. A co-op gym win also awards that gym's badge and gym-clear flags in both games. Each player receives half of the vanilla prize money, so the two players together receive the normal payout. Experience uses the trainer bonus and is shared across the two player Pokemon in the double battle. Each player keeps the HP, experience, and levels their own Pokemon earned.

A loss whiteouts both players.

The player who talked to the trainer continues that trainer's script after the battle, including post-battle dialogue and a gym badge scene. The pulled partner has no script of their own, so they return to the field. The badge flags are still set on the partner's save.

## Difficulty setting

The room host can turn on **Bosses get one extra Pokemon in co-op** when creating the room. The default is off, which keeps the vanilla party. When it is on, a boss with fewer than six Pokemon receives a copy of its last Pokemon. Bosses are gym leaders, rivals, Aqua and Magma admins and leaders, the Elite Four, and the Champion.

## Sync and disconnects

Both games reseed the battle RNG from the shared seed and the turn number. Each turn, both games wait for the partner's chosen action before continuing.

If the partner disconnects during a battle, the browser sets the disconnect byte. The remaining game then supplies a default action, move, item cancel, or switch so the battle can finish. A reconnecting player who was frozen mid-battle can finish that same fight alone. If the partner never answers the battle offer, the triggering player falls back to a solo battle after 180 frames.

The browser writes the mailbox into the emulator's live EWRAM. It does not restore a savestate on every frame. The canvas expands the core's little-endian RGB565 framebuffer, so the browser screen uses the same colors as the game.

## What was checked on two emulators

These checks used a ROM built from this patch. Both screens were captured separately.

- Co-op wild doubles from Surf and the Old Rod on Route 104, a land encounter in Granite Cave, and Rock Smash on Route 111. Both games entered the same double battle.
- Co-op trainer battles against May, Brendan, an Aqua grunt, Archie, Sidney, and Wallace. The rival, Aqua, Elite Four, and Champion intros were started by trainer id on Route 101. The Route 103 rival fight and the Rustboro Gym fight were started by talking to the NPC.
- A co-op loss whiteouts both players, halves each game's money, and returns both players to the last heal spot.
- A mid-battle disconnect lets the remaining player finish. The frozen player's party count and money stay the same, and that player can finish the battle after the disconnect byte is set.
- With the boss extra-Pokemon setting on, Roxanne's party in the Rustboro Gym is four Pokemon, and both players receive the badge.
- After the Route 103 rival win, the player who started the fight runs the rival dialogue and the rival leaves. The pulled partner receives the rival flags. After Roxanne, both players are back in the gym with the badge.

Two browser clients also loaded a clean retail-matching ROM, applied this patch in the page, joined one room, showed the other player on Route 101, and entered the same co-op wild double battle.

## Limits

- Roamer battles and Battle Pike wild battles use separate battle starts and stay solo.
- The automated tests in this repository do not load a commercial ROM.
- Mid-fight text can be one message apart between the two screens. The fights that were run to completion ended on both screens.
