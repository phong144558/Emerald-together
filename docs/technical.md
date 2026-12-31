# Technical notes

Private-group browser app for playing Pokemon Emerald (USA or Europe, game code BPEE) with a few friends. Each player loads their own `.gba` file. The ROM and save stay in that browser's IndexedDB. The server never receives ROM bytes.

After the ROM patch, other players appear as real Emerald characters. Two partnered players on the same map can share a wild double battle or a trainer battle in the game's own battle screen. See [phase3-coop-battles.md](phase3-coop-battles.md).

This repository does not contain a Pokemon ROM, a GBA BIOS, or Nintendo assets. Use a ROM you own.

## What you need

- Node.js 20 or newer
- A Pokemon Emerald USA or Europe ROM (`BPEE`) that you provide locally
- A current Chrome, Edge, or Firefox

The emulator core is `@nostplay/mgba-core` 1.0.3 (mGBA 0.11.1, HLE BIOS, no BIOS file required). The page reads and writes the patched game's EWRAM mailbox in the emulator's live memory. The game itself draws remote players and runs co-op battles.

## Local run

```bash
npm install
npm run build
npm start
```

Open [http://localhost:8080](http://localhost:8080).

1. Drop your Emerald `.gba` on the page, or choose a file. It is checked for game code `BPEE` and cached in IndexedDB, so a later visit reloads it. A clean retail ROM (SHA1 `f3ae088181bf583e55daf962a92bb46f4f1d07b7`) is patched in the browser with the bundled `.bps`. You can also apply that patch yourself before loading the file.
2. Create a room with a passphrase, or join with the room code and the same passphrase. Join and Create stay disabled while that browser is connecting or already in the room. Leave room closes that connection, clears the saved room session, and returns the player to the lobby. A second join from the same browser replaces the earlier connection instead of adding another player.
3. Walk around. Other players on the same map appear inside the game as overworld characters. If a partner is on the same map and not in a menu, dialogue, or another battle, a wild encounter or trainer battle pulls both players into one double battle. Each player sees their own trainer and Pokemon beside the partner, and chooses moves for their own Pokemon on the game's battle screen. In a wild double battle, catching one wild Pokemon does not end the fight. The room host can leave boss parties vanilla, or turn on one extra boss Pokemon when creating the room.

The old canvas overlay is not part of the normal screen. Add `?debugOverlay=1` only if you need that debug drawing.

Saves are written to IndexedDB while you play. **Export save** downloads a `.sav`. **Import save** loads one back into this browser.

### Mock mode (no ROM)

Open [http://localhost:8080/?mock=1](http://localhost:8080/?mock=1). A fake overworld writes the same Emerald RAM layout the real reader uses. Open a second tab at [http://localhost:8080/?mock=1&slot=1](http://localhost:8080/?mock=1&slot=1) so the two mock players start two tiles apart, then create and join a room and watch the overlay move. This is the path used to test netcode without a commercial ROM.

### Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Move | Arrows or WASD | D-pad / left stick |
| A | Z | A |
| B | X | B |
| Start | Enter | Start |
| Select | Shift | Select |
| L / R | A / S | L / R |
| Hold 5x | Tab | |
| Cycle speed | \` | |

Each player chooses 1x through 5x in **Game speed**. The choice is stored in this browser. The game runs that many emulator frames per display frame. Sound plays at 1x and is muted at higher speeds. Mailbox updates stay on wall-clock time, so a 5x player does not send five times as many WebSocket messages. A co-op battle waits for the partner even when the two games run at different speeds.

While the game is running, arrows, WASD, Space, Enter, Backspace, Tab, and \` do not scroll or move the page. Room code, passphrase, and name fields still accept typing. The desktop layout keeps the game in the viewport; the player list scrolls on its own if it is long.

Touch buttons appear on narrow screens. The speed buttons stay under the game screen.

## Tests

```bash
npm test
npm run check:no-rom
npm run build
npm run check:same-origin
```

The server tests start the relay, check the isolation headers and Content-Security-Policy, join a room, reject a bad passphrase, forward presence and mailbox packets, refuse a fifth socket, refuse a binary WebSocket payload, check that rapid rejoins from one browser leave exactly one player, and check that leaving a room removes that player so the other side sees them go and a later rejoin does not duplicate them. `check:same-origin` scans the build for external `http(s)` hosts and opens the app in Chrome to fail on any request that is not same-origin.

Rebuild the patch from source with `scripts/build-coop-patch.sh` after installing pret's agbcc toolchain. That script keeps the built ROM outside the repository.

## Azure App Service Free (F1), Linux, Node

Deploy this app yourself. Do not expect a Grok Build publish step.

F1 limits that matter here:

- 60 CPU minutes per day, and a short CPU quota of about 3 minutes per 5 minutes
- 1 GB RAM
- Up to 5 concurrent WebSockets on Linux Free. This app hard-caps **4** connections and rejects extras.
- The app idle-restarts. Room state is in memory and is lost on restart. Clients reconnect and rejoin; the host recreates the same room code.
- If the daily CPU, short CPU, or bandwidth quota is hit, Azure stops the app and requests return **HTTP 403** until the quota resets (CPU day and bandwidth reset at midnight UTC; the short CPU quota resets every 5 minutes).

### Enable WebSockets

On **Linux**, App Service already accepts WebSockets. Still turn the setting on so the configuration matches the portal and any Windows plan:

```bash
az webapp config set \
  --resource-group <resource-group> \
  --name <app-name> \
  --web-sockets-enabled true
```

Portal: App Service → **Configuration** → **General settings** → **Web sockets** → On → Save.

Azure's Node guidance for App Service also recommends leaving per-message compression off. This server sets `perMessageDeflate: false`.

Clients send a ping about every 25 seconds, and the server sends WebSocket pings on the same interval, so Azure is less likely to drop an idle socket.

### Zip deploy with the Azure CLI

Build locally so the F1 instance does not spend its CPU quota on `vite build`. The packaging script bundles the server and writes a runtime `package.json` whose only script is `start`. That file has no dependencies, so a deploy cannot run `npm run build` or look for `scripts/copy-wasm.mjs`.

Set `SCM_DO_BUILD_DURING_DEPLOYMENT=false` before the first deploy. Portal deploys and VS Code deploys run Oryx when that setting is missing or true.

```bash
npm install
npm run build
node scripts/package-azure.mjs --out ../hoenn-together-azure.zip
```

```bash
az group create --name <resource-group> --location <region>

az appservice plan create \
  --resource-group <resource-group> \
  --name <plan-name> \
  --sku F1 \
  --is-linux

az webapp create \
  --resource-group <resource-group> \
  --plan <plan-name> \
  --name <app-name> \
  --runtime "NODE:22-lts"

az webapp config appsettings set \
  --resource-group <resource-group> \
  --name <app-name> \
  --settings SCM_DO_BUILD_DURING_DEPLOYMENT=false WEBSITE_NODE_DEFAULT_VERSION="~22"

az webapp config set \
  --resource-group <resource-group> \
  --name <app-name> \
  --startup-file "node server/index.mjs" \
  --web-sockets-enabled true

az webapp deploy \
  --resource-group <resource-group> \
  --name <app-name> \
  --src-path ../hoenn-together-azure.zip \
  --type zip
```

`node server/index.mjs` serves `dist/` and listens on `process.env.PORT`.

Linux App Service does not use `web.config`. That file is included only for a Windows App Service deploy, where it sets the Node handler. On Linux, the startup command above is what matters.

Do not set `SCM_DO_BUILD_DURING_DEPLOYMENT=true` for this zip. The package is already built, and the runtime `package.json` has no build script. After the app is running, the server does not fetch packages, patches, fonts, or emulator files from anywhere else.

## Restricted network

At runtime the browser and the server talk only to this app's own origin.

- JavaScript, CSS, the mGBA `.wasm`, and `patches/emerald-coop.bps` are files in the deployed app.
- The WebSocket URL is derived from `location`: `ws` on HTTP and `wss` on HTTPS, same host, path `/ws`.
- There is no CDN, external font, analytics, WebRTC, STUN/TURN, or third-party login.
- The ROM, the patch application, and the save stay in the player's browser. The page does not download a ROM, a BIOS, or a patch from another site.
- Responses send `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; ...`. `'self'` covers same-origin `ws` and `wss`. `wasm-unsafe-eval` is required for the mGBA WebAssembly core.
- `npm run check:same-origin` fails if the build mentions an external host or if Chrome requests a URL outside the app origin.

### GitHub Actions

A manual workflow is in [`.github/workflows/azure-f1.yml`](../.github/workflows/azure-f1.yml). Add repository secrets:

- `AZURE_CREDENTIALS` — output of `az ad sp create-for-rbac --sdk-auth`
- `AZURE_WEBAPP_NAME`
- `AZURE_RESOURCE_GROUP`

Then run the workflow. It builds, checks same-origin output, writes the runtime zip with `scripts/package-azure.mjs`, sets `SCM_DO_BUILD_DURING_DEPLOYMENT=false`, and zip-deploys that package so the running server does not install packages.

## Known limits

- **NAT.** Presence uses the app's WebSocket, not WebRTC, so ordinary HTTPS WebSocket connectivity is enough. A network that blocks WebSockets will not join a room.
- **F1 WebSocket cap.** Four players can connect. A fifth connection is rejected with HTTP 503 and a clear message. Azure itself allows five WebSockets on Linux Free and returns HTTP 429 past that.
- **F1 quotas.** Heavy emulator use is on each player's machine. The server only relays small presence packets. Even so, F1 can return 403 after the CPU or bandwidth quota is exhausted.
- **Restarts.** Rooms disappear when the instance restarts. Clients retry. The previous host recreates the room with the same code and passphrase stored in that tab's session.
- **Same map only.** A remote player is spawned only when map group and map number match. A friend on the next route is listed in the sidebar and is not placed on your map.
- **Patched Emerald only.** In-game sprites and co-op battles need the current patch. A stock ROM still runs, but it will not show other players.
- **Same-map co-op.** A partner on the same map is pulled into a wild or trainer battle unless they are busy or disconnected. The pull does not depend on standing next to each other.
- **Real-ROM verification.** The two-emulator check was run locally against a ROM built from the patch. The automated tests in this repository do not load a commercial ROM.

## Privacy

The file picker reads the ROM in the page. The client stores the ROM and save in IndexedDB. WebSocket messages are room joins, pings, and mailbox packets (map, coordinates, facing, party bytes, battle phase, battle kind, trainer id, busy flag, seed, and move choices). There is no ROM upload route.
