# Emerald Together

Play Pokemon Emerald with a few friends, in the same game, from a browser.

Each person loads a Pokemon Emerald ROM they already own. The game stays in that browser. Other players appear on the map, with their names above them. You can trade, follow through doors, and battle together. The server only relays the room. It never receives the ROM, the BIOS, or a save.

This is a fan project. It is not affiliated with Nintendo, Game Freak, or The Pokemon Company. No ROM, BIOS, or save is included or downloaded.

## What you can do

- See friends as Emerald characters, with a name tag above each one
- Trade using Emerald's own trade screen, including trade evolutions, held-item evolutions, and Everstone
- Battle a friend with no money or experience change, and no whiteout
- Follow a partner through a door or warp, and share gym badges and trainer-defeat flags while partnered
- Share a wild or trainer double battle with that partner. A third player on the map does not join that battle
- Play with up to four people in one room
- Set game speed from 1x to 5x on your own machine. Sound stays on at 1x

## Screenshots

![Name tag above the other player](docs/screenshots/name-tag.png)

![Trade evolution](docs/screenshots/trade-evolution.png)

![Steelix after an Onix trade](docs/screenshots/steelix-party.png)

![Kadabra holding Everstone](docs/screenshots/everstone-party.png)

![Trade, Battle, Follow, Cancel](docs/screenshots/interact-menu.png)

## Quick start

You need Node.js 20 or newer, and a Pokemon Emerald USA or Europe ROM (game code `BPEE`).

```bash
npm install
npm run build
npm start
```

Open http://localhost:8080.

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

## Azure

The zip for Azure App Service is built with `scripts/package-azure.mjs`. It contains the built site and a server whose only script is `start`. Deploy steps, WebSocket settings, and the F1 limits are in [docs/technical.md](docs/technical.md).

## Limits

- Four players per room. A fifth connection is refused.
- Rooms live in memory and disappear if the server restarts.
- A friend is drawn only when you are on the same map.
- A co-op battle is the current Follow partner only.
- Trade evolution itself does not cancel if you hold B. B cancels the trade before the scene, and it answers No on a move-learn prompt.

## Legal

Bring your own legally obtained Pokemon Emerald USA or Europe ROM. This repository does not contain a ROM, a GBA BIOS, or Nintendo assets, and the app does not download any of those. Fan project, not affiliated with Nintendo, Game Freak, or The Pokemon Company.

Technical notes, the RAM layout, and the Azure deploy commands are in [docs/technical.md](docs/technical.md).
