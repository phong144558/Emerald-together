# Emerald Together

Private-group browser app for playing **Pokemon Emerald (US, game code BPEE)** with a few friends. Each player loads their own `.gba` file. The ROM and save stay in that browser's IndexedDB. The server never receives ROM bytes.

Phase 1 is co-presence: 2–4 players join a passphrase-protected room and see each other on the overworld when they share a map. Co-op battles are not included. See [docs/phase2-coop-battles.md](docs/phase2-coop-battles.md).

This repository does not contain a Pokemon ROM, a GBA BIOS, or Nintendo assets. Use a ROM you own.

## What you need

- Node.js 20 or newer
- A Pokemon Emerald US ROM (`BPEE`) that you provide locally
- A current Chrome, Edge, or Firefox

`@thenick775/mgba-wasm` was evaluated first. Its public API can run a game and export battery saves, but it does not expose GBA memory reads. Presence needs those reads, so the emulator core is `@nostplay/mgba-core` 1.0.3 (mGBA 0.11.1, HLE BIOS, no BIOS file required). RAM is read from the core savestate. The layout is documented in [docs/ram-layout.md](docs/ram-layout.md).

## Local run

```bash
npm install
npm run build
npm start
```

Open [http://localhost:8080](http://localhost:8080).

1. Choose your Emerald `.gba`. It is checked for game code `BPEE` and cached in IndexedDB, so a later visit reloads it.
2. Create a room with a passphrase, or join with the room code and the same passphrase.
3. Walk around. Other players on the same map appear as an overlay on the GBA screen. The sidebar lists each player's map, coordinates, and first party species.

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

Touch buttons appear on narrow screens.

## Tests

```bash
npm test
npm run check:no-rom
```

The server tests start the relay, check the isolation headers, join a room, reject a bad passphrase, forward a presence packet, refuse a fifth socket, and refuse a binary WebSocket payload.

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

Build locally so the F1 instance does not spend its CPU quota on `vite build`.

```bash
npm install
npm run build
npm prune --omit=dev

# Zip the files Azure should run. Do not zip the parent folder.
zip -r ../emerald-together.zip \
  package.json package-lock.json server dist \
  -x "*.gba" -x "*.sav"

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

az webapp config set \
  --resource-group <resource-group> \
  --name <app-name> \
  --startup-file "npm start" \
  --web-sockets-enabled true

az webapp config appsettings set \
  --resource-group <resource-group> \
  --name <app-name> \
  --settings SCM_DO_BUILD_DURING_DEPLOYMENT=false WEBSITE_NODE_DEFAULT_VERSION="~22"

az webapp deploy \
  --resource-group <resource-group> \
  --name <app-name> \
  --src-path ../emerald-together.zip \
  --type zip
```

`npm start` runs `node server/index.mjs` and listens on `process.env.PORT`.

Linux App Service does not use `web.config`. That file is included only for a Windows App Service deploy, where it sets the Node handler. On Linux, the startup command above is what matters.

If you instead let Azure build the app, set `SCM_DO_BUILD_DURING_DEPLOYMENT=true` and include source files. The first start then runs `npm install` and `npm run build`, which can consume a large share of the F1 CPU quota.

### GitHub Actions

A manual workflow is in [`.github/workflows/azure-f1.yml`](.github/workflows/azure-f1.yml). Add repository secrets:

- `AZURE_CREDENTIALS` — output of `az ad sp create-for-rbac --sdk-auth`
- `AZURE_WEBAPP_NAME`
- `AZURE_RESOURCE_GROUP`

Then run the workflow. It builds, prunes dev dependencies, and zip-deploys.

## Known limits

- **NAT.** Presence uses the app's WebSocket, not WebRTC, so ordinary HTTPS WebSocket connectivity is enough. A network that blocks WebSockets will not join a room.
- **F1 WebSocket cap.** Four players can connect. A fifth connection is rejected with HTTP 503 and a clear message. Azure itself allows five WebSockets on Linux Free and returns HTTP 429 past that.
- **F1 quotas.** Heavy emulator use is on each player's machine. The server only relays small presence packets. Even so, F1 can return 403 after the CPU or bandwidth quota is exhausted.
- **Restarts.** Rooms disappear when the instance restarts. Clients retry. The previous host recreates the room with the same code and passphrase stored in that tab's session.
- **Same map only.** The overlay draws a player only when map group and map number match. Connected maps are different map ids, so a friend one route over is listed in the sidebar and not drawn on your screen.
- **No native sprites.** Other players are a canvas overlay. Drawing them as Emerald object events would need a ROM patch or unsafe writes into the game's sprite system. The overlay is the supported renderer.
- **Stock Emerald only.** RAM addresses are for the US ROM, game code BPEE. Other languages and ROM hacks will not match.
- **Real-ROM verification.** Automated tests use mocked Emerald memory and a relay. They do not load a commercial ROM.

## Privacy

The file picker reads the ROM in the page. The client stores the ROM and save in IndexedDB. WebSocket messages are room joins, pings, and small presence packets (map, coordinates, facing, name, gender, party count, first species). There is no ROM upload route.
