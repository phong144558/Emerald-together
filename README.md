# Emerald Together

Play Pokemon Emerald with a few friends, in the same game, from a browser. The same site also has an Arcade for classic fighting games.

Each person loads a game they already own. The game stays in that browser. The server only relays the room. It never receives a ROM, a BIOS, or a save.

This is a fan project. It is not affiliated with Nintendo, Game Freak, The Pokemon Company, SNK, Capcom, or any other game publisher. No ROM, BIOS, or save is included or downloaded.

## What you can do

- See friends as Emerald characters, with a name tag above each one
- Trade using Emerald's own trade screen, including trade evolutions, held-item evolutions, and Everstone
- Battle a friend with no money or experience change, and no whiteout
- Follow a partner through a door or warp, and share gym badges and trainer-defeat flags while partnered
- Share a wild or trainer double battle with that partner. A third player on the map does not join that battle
- Play Pokemon Emerald with up to four people in one room
- Set Emerald game speed from 1x to 5x on your own machine. Sound stays on at 1x
- Open the Arcade and play a fighting game locally, or fight a friend online as player 1 or player 2

## Screenshots

![Name tag above the other player](docs/screenshots/name-tag.png)

![Trade evolution](docs/screenshots/trade-evolution.png)

![Steelix after an Onix trade](docs/screenshots/steelix-party.png)

![Kadabra holding Everstone](docs/screenshots/everstone-party.png)

![Trade, Battle, Follow, Cancel](docs/screenshots/interact-menu.png)

## Quick start

You need Node.js 20 or newer. For Emerald, bring a Pokemon Emerald USA or Europe ROM (game code `BPEE`). For the Arcade, bring a MAME/FBNeo ROM set zip named after the game, such as `kof2003.zip`. Neo Geo games also need your own `neogeo.zip` BIOS.

```bash
npm install
npm run build
npm start
```

Open http://localhost:8080 and choose Emerald Together or Arcade.

### Emerald Together

1. Drop your `.gba` file on the page, or choose a file. A clean retail ROM is patched in the browser. The ROM and save stay in IndexedDB.
2. Create a room with a passphrase, or join with the room code and the same passphrase. Use Leave room when you want to go back and join or create another room.
3. Walk. Friends on the same map appear in the game. Press A on a friend for Trade, Battle, Follow, or Cancel.

| Action | Keyboard |
| --- | --- |
| Move | Arrows or WASD |
| A | Z |
| B | X |
| Start | Enter |
| Select | Shift |
| Hold 5x | Tab |
| Cycle speed | ` |

Arrows do not scroll the page while the game is focused. Name, room, and passphrase fields still accept typing.

### Arcade

1. Open Arcade. Drop one or more zip files, or a folder. The page recognizes each game by its file name and finds a Neo Geo BIOS zip among the files you added. The files stay in this browser.
2. Pick a game from the list. A game that is ready can be played here, or used to create a room.
3. A friend joins with the room code. The room names the game and checks that both players have the same files. If the files do not match, the match does not start.
4. Player 1 and player 2 fight online. A third person can watch. The server sends button presses only, not video.
5. Use Leave room to go back to the Arcade lobby. Rematch starts the fight again.

Arcade controls: arrow keys to move, Z X C V for attacks, Enter for Start, and Shift for Coin. A gamepad works too. Arrow keys and Space do not scroll the page while you play.

The Arcade uses FinalBurn Neo, built for this site so each match can run one frame at a time. It can run Neo Geo games such as The King of Fighters 2003 and other KOF titles, plus Capcom CPS-1 and CPS-2 fighting games such as Street Fighter II, Street Fighter Alpha, Marvel vs. Capcom, and similar sets, when you provide a complete ROM set. FinalBurn Neo is used here for private, non-commercial play. Its license is in [docs/fbneo-license.txt](docs/fbneo-license.txt). This site does not include a commercial ROM or BIOS, and it does not include a homebrew game.

## Azure

The zip for Azure App Service is built with `scripts/package-azure.mjs`. It contains the built site and a server whose only script is `start`. Deploy steps, WebSocket settings, and the F1 limits are in [docs/technical.md](docs/technical.md).

## Limits

- Four connections on this server. A fifth connection is refused.
- Rooms live in memory and disappear if the server restarts.
- In Emerald, a friend is drawn only when you are on the same map.
- In Emerald, a co-op battle is the current Follow partner only.
- Trade evolution itself does not cancel if you hold B. B cancels the trade before the scene, and it answers No on a move-learn prompt.
- The Arcade needs the ROM set you provide. This site does not download games or a BIOS.

## Legal

Bring your own legally obtained Pokemon Emerald USA or Europe ROM, arcade ROM set, and Neo Geo BIOS. This repository does not contain a ROM, a BIOS, or publisher assets, and the app does not download any of those.

Technical notes, the RAM layout, and the Azure deploy commands are in [docs/technical.md](docs/technical.md).
