import { MgbaHost } from "./emulator/mgbaHost";
import { presenceKey, readPresence, type PresenceSnapshot } from "./emerald/ramReader";
import { InputState } from "./input";
import { MockEmerald } from "./mock/mockEmerald";
import { GameSocket, loadSession, type PeerInfo } from "./net/socket";
import { PresenceOverlay, renderPlayerList, type RemotePlayer } from "./overlay";
import { inspectGbaRom, sha256Hex } from "./rom";
import { downloadBytes, idbGet, idbSet } from "./storage/idb";

const mockMode = new URLSearchParams(location.search).has("mock");
const SCALE = 3;

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <header>
    <div>
      <p class="eyebrow">Private group · Pokemon Emerald US</p>
      <h1>Emerald Together</h1>
    </div>
    <p id="status" class="status">Load your own ROM. Nothing is uploaded.</p>
  </header>
  <main>
    <section class="stage">
      <div class="screen-wrap">
        <canvas id="game" width="240" height="160"></canvas>
        <canvas id="overlay" width="${240 * SCALE}" height="${160 * SCALE}"></canvas>
      </div>
      <div class="touch" id="touch">
        <button data-bit="64">▲</button>
        <div><button data-bit="128">◀</button><button data-bit="32">▼</button><button data-bit="16">▶</button></div>
        <div><button data-bit="2">B</button><button data-bit="1">A</button><button data-bit="8">Start</button></div>
      </div>
    </section>
    <aside>
      <section>
        <h2>Your game</h2>
        <label class="file">Choose .gba<input id="rom" type="file" accept=".gba,application/octet-stream" /></label>
        <p id="romStatus" class="muted">No ROM loaded. The file stays in this browser.</p>
        <div class="row">
          <button id="exportSave" type="button">Export save</button>
          <label class="file small">Import save<input id="importSave" type="file" accept=".sav,.srm" /></label>
        </div>
        ${mockMode ? `<p class="note">Mock overworld is on. Arrow keys move a fake player so presence can be tested without a ROM. Open a second tab with <code>&amp;slot=1</code> so the two mock players start on nearby tiles.</p>` : ""}
      </section>
      <section>
        <h2>Room</h2>
        <label>Display name<input id="playerName" maxlength="16" value="Player" /></label>
        <label>Passphrase<input id="pass" type="password" maxlength="64" /></label>
        <label>Room code<input id="room" maxlength="8" placeholder="Leave blank to create" /></label>
        <div class="row">
          <button id="createRoom" type="button">Create room</button>
          <button id="joinRoom" type="button">Join room</button>
        </div>
        <p id="roomStatus" class="muted">Not in a room.</p>
      </section>
      <section>
        <h2>Players</h2>
        <div id="players"></div>
      </section>
      <section>
        <h2>Controls</h2>
        <p class="muted">Arrows or WASD move. Z is A, X is B, Enter is Start, Shift is Select, A/S are L/R. A gamepad works too.</p>
        <p class="muted">Native in-game sprites are not used in this phase. Other players are drawn on the overlay when they share your map.</p>
      </section>
    </aside>
  </main>
`;

const statusEl = document.querySelector("#status")!;
const romStatus = document.querySelector("#romStatus")!;
const roomStatus = document.querySelector("#roomStatus")!;
const playersEl = document.querySelector<HTMLElement>("#players")!;
const gameCanvas = document.querySelector<HTMLCanvasElement>("#game")!;
const overlayCanvas = document.querySelector<HTMLCanvasElement>("#overlay")!;
overlayCanvas.style.width = `${240 * SCALE}px`;
overlayCanvas.style.height = `${160 * SCALE}px`;
gameCanvas.style.width = `${240 * SCALE}px`;
gameCanvas.style.height = `${160 * SCALE}px`;

const input = new InputState();
input.attach();
const overlay = new PresenceOverlay(overlayCanvas);
const remotes = new Map<string, RemotePlayer>();
let localPresence: PresenceSnapshot | null = null;
let lastSentKey = "";
let lastSendAt = 0;
let lastPresenceSentAt = 0;
let host: MgbaHost | null = null;
let mock: MockEmerald | null = null;
let romHash = "";

function setStatus(text: string): void {
  statusEl.textContent = text;
}

const net = new GameSocket({
  onStatus: (text) => { roomStatus.textContent = text; },
  onJoined: (info) => {
    roomStatus.textContent = `Room ${info.room}${info.host ? " · you are host" : ""}`;
    (document.querySelector("#room") as HTMLInputElement).value = info.room;
    remotes.clear();
    for (const peer of info.peers) {
      if (peer.id !== info.id) remotes.set(peer.id, blankRemote(peer));
    }
  },
  onPeer: (peer) => {
    if (peer.id === net.selfId) return;
    if (!remotes.has(peer.id)) remotes.set(peer.id, blankRemote(peer));
  },
  onBye: (id) => { remotes.delete(id); },
  onPresence: (id, presence) => {
    const remote = remotes.get(id) ?? blankRemote({ id, name: presence.name, host: false });
    remote.presence = presence;
    remote.name = presence.name || remote.name;
    remotes.set(id, remote);
  },
  onError: (message) => {
    roomStatus.textContent = message;
    setStatus(message);
  },
});

function blankRemote(peer: PeerInfo): RemotePlayer {
  return { id: peer.id, name: peer.name, presence: null, displayX: 0, displayY: 0 };
}

async function bootEmulator(): Promise<void> {
  if (mockMode) {
    const slot = Number(new URLSearchParams(location.search).get("slot") || "0");
    mock = new MockEmerald(gameCanvas, {
      name: slot ? "GUEST" : "HOST",
      gender: slot ? 1 : 0,
      species: slot ? 255 : 252,
      x: slot ? 12 : 10,
      y: 12,
    });
    setStatus("Mock Emerald memory is running.");
    return;
  }
  host = new MgbaHost(gameCanvas);
  setStatus("Starting mGBA…");
  await host.boot();
  const cached = await idbGet("rom");
  if (cached) await startRom(cached, true);
  else setStatus("Choose your Pokemon Emerald ROM.");
}

async function startRom(bytes: Uint8Array, fromCache: boolean): Promise<void> {
  const check = inspectGbaRom(bytes);
  if (!check.ok) {
    romStatus.textContent = check.reason || "Not an Emerald ROM.";
    return;
  }
  romHash = await sha256Hex(bytes);
  await idbSet("rom", bytes);
  const save = await idbGet(`save:${romHash}`);
  if (!host) {
    host = new MgbaHost(gameCanvas);
    await host.boot();
  }
  host.loadRom(bytes, save);
  romStatus.textContent = `${check.title || "POKEMON EMER"} · ${check.gameCode}${fromCache ? " · restored from this browser" : " · cached locally"}`;
  setStatus("Emulator running. ROM bytes stay in this browser.");
}

document.querySelector("#rom")!.addEventListener("change", async (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  await startRom(bytes, false);
});

document.querySelector("#exportSave")!.addEventListener("click", async () => {
  const live = host?.batterySave();
  const stored = romHash ? await idbGet(`save:${romHash}`) : null;
  const save = live ?? stored;
  if (!save) {
    setStatus("No save to export yet.");
    return;
  }
  downloadBytes("emerald.sav", save);
});

document.querySelector("#importSave")!.addEventListener("change", async (event) => {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (!file) return;
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (romHash) await idbSet(`save:${romHash}`, bytes);
  try {
    host?.loadSave(bytes);
    setStatus("Save imported into this browser.");
  } catch (err) {
    setStatus(err instanceof Error ? err.message : "Could not import that save.");
  }
});

function sessionFromForm(create: boolean) {
  const name = (document.querySelector("#playerName") as HTMLInputElement).value.trim() || "Player";
  const pass = (document.querySelector("#pass") as HTMLInputElement).value;
  const room = (document.querySelector("#room") as HTMLInputElement).value.trim().toUpperCase();
  return { name, pass, room, create };
}

document.querySelector("#createRoom")!.addEventListener("click", () => {
  const session = sessionFromForm(true);
  if (!session.pass) {
    roomStatus.textContent = "Choose a passphrase first.";
    return;
  }
  net.connect(session);
});

document.querySelector("#joinRoom")!.addEventListener("click", () => {
  const session = sessionFromForm(false);
  if (!session.pass || !session.room) {
    roomStatus.textContent = "Room code and passphrase are required.";
    return;
  }
  net.connect(session);
});

document.querySelector("#touch")!.addEventListener("pointerdown", (event) => {
  const button = (event.target as HTMLElement).closest("button");
  if (!button) return;
  input.setButton(Number(button.dataset.bit), true);
});
document.querySelector("#touch")!.addEventListener("pointerup", (event) => {
  const button = (event.target as HTMLElement).closest("button");
  if (!button) return;
  input.setButton(Number(button.dataset.bit), false);
});

function currentMemory() {
  if (mock) return mock;
  if (host?.snapshotMemory()) return host.memory;
  return null;
}

let lastFrame = performance.now();
let accumulator = 0;
function loop(now: number): void {
  const dt = Math.min(100, now - lastFrame);
  lastFrame = now;
  accumulator += dt;
  input.pollGamepad();
  const mask = input.mask;
  while (accumulator >= 1000 / 60) {
    if (mock) mock.step(mask);
    else host?.frame(mask);
    accumulator -= 1000 / 60;
  }
  const mem = mock ?? (host?.running ? host.memory : null);
  if (host?.running && now - lastSendAt > 50) host.snapshotMemory();
  const snap = mem ? readPresence(mem) : null;
  if (snap) localPresence = snap;
  const due = now - lastSendAt >= 66;
  if (snap && due) {
    const key = presenceKey(snap);
    if ((key !== lastSentKey || now - lastPresenceSentAt > 1000) && net.connected) {
      if (net.sendPresence(snap)) {
        lastSentKey = key;
        lastPresenceSentAt = now;
      }
    }
    lastSendAt = now;
  }
  overlay.draw(localPresence, [...remotes.values()], SCALE);
  renderPlayerList(playersEl, localPresence, [...remotes.values()]);
  requestAnimationFrame(loop);
}

setInterval(() => {
  const save = host?.batterySave();
  if (save && romHash) void idbSet(`save:${romHash}`, save);
}, 5000);

const existing = loadSession();
if (existing) {
  (document.querySelector("#playerName") as HTMLInputElement).value = existing.name;
  (document.querySelector("#pass") as HTMLInputElement).value = existing.pass;
  (document.querySelector("#room") as HTMLInputElement).value = existing.room;
  net.connect(existing);
}

bootEmulator().catch((err) => {
  setStatus(err instanceof Error ? err.message : "Emulator failed to start.");
});
requestAnimationFrame(loop);
