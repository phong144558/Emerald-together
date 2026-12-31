import { MgbaHost } from "./emulator/mgbaHost";
import { presenceKey, readPresence, type PresenceSnapshot } from "./emerald/ramReader";
import { applyBps, RETAIL_EMERALD_SHA1, sha1Hex } from "./emerald/bps";
import {
  armMailbox,
  pickPartner,
  readMailbox,
  writePartner,
  tokenFor,
  writeRemotes,
  writeSettings,
  writeSocial,
  writeSpeed,
  type MailboxSnapshot,
  type PeerMailbox,
} from "./emerald/mailbox";
import { mapName } from "./emerald/mapNames";
import { nationalDex } from "./emerald/nationalDex";
import { decryptSpecies } from "./emerald/pokemon";
import { speciesName } from "./emerald/species";
import { InputState } from "./input";
import { MockEmerald } from "./mock/mockEmerald";
import { GameSocket, loadSession, peerFromMailbox, type MailboxMessage, type PeerInfo } from "./net/socket";
import { PresenceOverlay, renderPlayerList, type PlayerCard, type RemotePlayer } from "./overlay";
import { inspectGbaRom, selectRomFile, sha256Hex } from "./rom";
import { downloadBytes, idbGet, idbSet } from "./storage/idb";

const params = new URLSearchParams(location.search);
const debugMode = params.get("debug") === "1";
const mockMode = params.has("mock");
const debugOverlay = debugMode && params.get("debugOverlay") === "1";
const perfMode = debugMode && params.get("perf") === "1";
const mailboxDebug = params.get("mailboxDebug") === "1" || debugMode;
const SCALE = 3;

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <header>
    <div>
      <p class="eyebrow"><a href="/">All games</a> · Play Pokemon Emerald with friends</p>
      <h1>Emerald Together</h1>
    </div>
    <p id="status" class="status">Load your Pokemon Emerald (USA/Europe) ROM.</p>
  </header>
  <main>
    <section class="stage">
      <div class="screen-wrap">
        <canvas id="game" width="240" height="160"></canvas>
        <canvas id="overlay" width="${240 * SCALE}" height="${160 * SCALE}" hidden></canvas>
      </div>
      <div class="speed-row" id="speedTouch">
        <button type="button" data-speed="1">1x</button>
        <button type="button" data-speed="2">2x</button>
        <button type="button" data-speed="3">3x</button>
        <button type="button" data-speed="4">4x</button>
        <button type="button" data-speed="5">5x</button>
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
        <p class="muted">Load your Pokemon Emerald (USA/Europe) ROM.</p>
        <div id="romDrop" class="rom-drop">
          <p>Drop your Pokemon Emerald .gba file here, or choose a file</p>
          <label class="file">Choose a file<input id="rom" type="file" accept=".gba,application/octet-stream" /></label>
        </div>
        <p id="romStatus" class="muted">Your ROM stays in this browser.</p>
        <div class="row">
          <button id="exportSave" type="button">Export save</button>
          <label class="file small">Import save<input id="importSave" type="file" accept=".sav,.srm" /></label>
        </div>
        <label>Game speed
          <select id="gameSpeed">
            <option value="1">1x</option>
            <option value="2">2x</option>
            <option value="3">3x</option>
            <option value="4">4x</option>
            <option value="5">5x</option>
          </select>
        </label>
        <p class="muted">Speed is saved in this browser. Hold Tab for 5x, or press \` to change speed. Sound plays at 1x only.</p>
        ${debugMode && mockMode ? `<p class="note">Practice mode is on.</p>` : ""}
      </section>
      <section>
        <h2>Room</h2>
        <label>Your name<input id="playerName" maxlength="16" value="Player" /></label>
        <label>Passphrase<input id="pass" type="password" maxlength="64" /></label>
        <label>Room code<input id="room" maxlength="8" placeholder="Leave blank to create a room" /></label>
        <label class="check"><input id="bossExtra" type="checkbox" /> Give bosses one extra Pokémon in co-op battles</label>
        <p class="muted">The host chooses this when the room is created.</p>
        <div class="row">
          <button id="createRoom" type="button">Create room</button>
          <button id="joinRoom" type="button">Join room</button>
          <button id="leaveRoom" type="button" hidden>Leave room</button>
        </div>
        <p id="connStatus" class="muted">Offline</p>
        <div id="roomShare" class="room-share" hidden>
          <span>Room code <strong id="roomCode"></strong></span>
          <div class="row">
            <button id="copyRoom" type="button">Copy room code</button>
            <button id="shareRoom" type="button">Share</button>
          </div>
        </div>
        <p id="roomStatus" class="muted">Create a room, or enter a room code to join.</p>
        ${debugMode ? `<pre id="debugPanel" class="debug-panel"></pre>` : ""}
      </section>
      <section>
        <h2>Players</h2>
        <div id="players"></div>
      </section>
      <section>
        <h2>Controls</h2>
        <p class="muted">Move with the arrow keys or WASD. Z is A, X is B, Enter is Start, and Shift is Select. A gamepad works too.</p>
        <p class="muted">Walk up to a friend and press A to trade, battle, or follow them.</p>
      </section>
    </aside>
  </main>
`;

const statusEl = document.querySelector("#status")!;
const romStatus = document.querySelector("#romStatus")!;
const roomStatus = document.querySelector("#roomStatus")!;
const connStatus = document.querySelector("#connStatus")!;
const roomShare = document.querySelector<HTMLElement>("#roomShare")!;
const roomCodeEl = document.querySelector("#roomCode")!;
const playersEl = document.querySelector<HTMLElement>("#players")!;
const gameCanvas = document.querySelector<HTMLCanvasElement>("#game")!;
const overlayCanvas = document.querySelector<HTMLCanvasElement>("#overlay")!;
overlayCanvas.style.width = `${240 * SCALE}px`;
overlayCanvas.style.height = `${160 * SCALE}px`;
gameCanvas.style.width = `${240 * SCALE}px`;
gameCanvas.style.height = `${160 * SCALE}px`;
if (debugOverlay || (debugMode && mockMode)) overlayCanvas.hidden = false;

const input = new InputState();
input.attach();
const overlay = new PresenceOverlay(overlayCanvas);
const remotes = new Map<string, RemotePlayer>();
const peerMail = new Map<string, PeerMailbox>();
let localPresence: PresenceSnapshot | null = null;
let localMail: MailboxSnapshot | null = null;
let lastSentKey = "";
let lastSendAt = 0;
let lastPresenceSentAt = 0;
let host: MgbaHost | null = null;
let mock: MockEmerald | null = null;
let romHash = "";
let romSha1 = "";
let romTitle = "";
let romGameCode = "";
let romPatched = false;
let romReady = false;
let partnerGone = false;
let roomBossExtra = false;
let currentRoom = "";
const SPEED_KEY = "emerald-together-speed";
let gameSpeed = loadSpeed();
let turboHeld = false;
let emulatedFrames = 0;
let statsStartedAt = performance.now();

function loadSpeed(): number {
  const raw = Number(localStorage.getItem(SPEED_KEY) || "1");
  return raw >= 1 && raw <= 5 ? raw : 1;
}

function effectiveSpeed(): number {
  return turboHeld ? 5 : gameSpeed;
}

function setGameSpeed(speed: number, persist: boolean): void {
  gameSpeed = speed >= 1 && speed <= 5 ? speed : 1;
  if (persist) localStorage.setItem(SPEED_KEY, String(gameSpeed));
  const select = document.querySelector<HTMLSelectElement>("#gameSpeed");
  if (select) select.value = String(gameSpeed);
  for (const button of document.querySelectorAll<HTMLButtonElement>("#speedTouch button")) {
    button.classList.toggle("active", Number(button.dataset.speed) === gameSpeed);
  }
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function setConnection(text: string): void {
  connStatus.textContent = text;
}

function showRoom(code: string): void {
  currentRoom = code;
  roomCodeEl.textContent = code;
  roomShare.hidden = !code;
}

function leadFromParty(party: Uint8Array | null, count: number): string {
  if (!party || count < 1 || party.byteLength < 100) return "No Pokémon yet";
  const national = nationalDex(decryptSpecies(party.subarray(0, 100)));
  return national ? speciesName(national) : "No Pokémon yet";
}

function locationText(mapGroup: number, mapNum: number, inBattle: boolean, inOverworld: boolean, gameReady: boolean): string {
  if (!gameReady) return "Starting the game…";
  const place = mapName(mapGroup, mapNum);
  if (inBattle) return `${place} · In a battle`;
  if (!inOverworld) return place;
  return place;
}

function localDisplayName(): string {
  const typed = (document.querySelector("#playerName") as HTMLInputElement | null)?.value.trim();
  return typed || localMail?.name || "You";
}

function partnerName(partnerToken: number): string {
  if (tokenFor(net.selfId || "local") === partnerToken) return localDisplayName();
  const peer = [...peerMail.values()].find((item) => item.token === partnerToken);
  if (!peer) return "a friend";
  const remote = remotes.get(peer.id);
  return remote?.name || "a friend";
}

function partnerText(followRole: number, partnerToken: number, self: boolean): string {
  if (!partnerToken || !followRole) return "";
  const name = partnerName(partnerToken);
  if (followRole === 2) return `Following ${name}`;
  if (followRole === 1) return self ? `${name} is following you` : `${name} is following`;
  return "";
}

function playerCards(): PlayerCard[] {
  const cards: PlayerCard[] = [];
  if (localMail?.gameReady) {
    cards.push({
      name: localDisplayName(),
      you: true,
      location: locationText(localMail.mapGroup, localMail.mapNum, localMail.inBattle, localMail.inOverworld, true),
      lead: leadFromParty(localMail.party, localMail.partyCount),
      partyCount: localMail.partyCount,
      partner: partnerText(localMail.followRole, localMail.partnerToken, true),
    });
  } else if (localPresence) {
    cards.push({
      name: localDisplayName(),
      you: true,
      location: locationText(localPresence.mapGroup, localPresence.mapNum, false, localPresence.inOverworld, true),
      lead: localPresence.partySpecies ? speciesName(localPresence.partySpecies) : "No Pokémon yet",
      partyCount: localPresence.partyCount,
      partner: "",
    });
  }
  for (const remote of remotes.values()) {
    const peer = peerMail.get(remote.id);
    if (!peer) {
      cards.push({
        name: remote.name,
        you: false,
        location: "Joining the game…",
        lead: "No Pokémon yet",
        partyCount: 0,
        partner: "",
      });
      continue;
    }
    cards.push({
      name: remote.name || "Player",
      you: false,
      location: locationText(peer.mapGroup, peer.mapNum, peer.inBattle, peer.inOverworld, true),
      lead: leadFromParty(peer.party, peer.partyCount),
      partyCount: peer.partyCount,
      partner: partnerText(peer.followRole, peer.partnerToken, false),
    });
  }
  return cards;
}

function refreshDebug(): void {
  if (!debugMode) return;
  const panel = document.querySelector("#debugPanel");
  if (!panel) return;
  panel.textContent = [
    `room ${currentRoom || "-"}`,
    `socket ${net.connected ? "open" : "closed"} self ${net.selfId || "-"}`,
    `peers ${remotes.size}`,
    romSha1 ? `rom ${romTitle || "-"} ${romGameCode || "-"} sha1 ${romSha1}${romPatched ? " patched" : ""}` : "rom not loaded",
    localMail
      ? `mailbox ready ${localMail.gameReady ? 1 : 0} map ${localMail.mapGroup}.${localMail.mapNum} xy ${localMail.x},${localMail.y} party ${localMail.partyCount} flags ow ${localMail.inOverworld ? 1 : 0} battle ${localMail.inBattle ? 1 : 0}`
      : "mailbox not ready",
    `speed ${effectiveSpeed()}x`,
  ].join("\n");
}

const net = new GameSocket({
  onStatus: (text) => {
    if (text === "Connected" || text === "Connecting..." || text === "Reconnecting..." || text === "Offline") {
      setConnection(text === "Connecting..." ? "Connecting..." : text);
      return;
    }
    roomStatus.textContent = text;
  },
  onJoined: (info) => {
    roomActionLocked = true;
    inRoom = true;
    setRoomButtons(true);
    roomBossExtra = info.bossExtra;
    (document.querySelector("#bossExtra") as HTMLInputElement).checked = info.bossExtra;
    (document.querySelector("#bossExtra") as HTMLInputElement).disabled = true;
    setConnection("Connected");
    showRoom(info.room);
    roomStatus.textContent = info.host ? "You are the host. Share the room code and passphrase." : "You joined the room.";
    (document.querySelector("#room") as HTMLInputElement).value = info.room;
    remotes.clear();
    peerMail.clear();
    partnerGone = false;
    for (const peer of info.peers) {
      if (peer.id !== info.id) remotes.set(peer.id, blankRemote(peer));
    }
  },
  onPeer: (peer) => {
    if (peer.id === net.selfId) return;
    if (!remotes.has(peer.id)) remotes.set(peer.id, blankRemote(peer));
  },
  onBye: (id) => {
    remotes.delete(id);
    peerMail.delete(id);
    partnerGone = true;
  },
  onPresence: (id, presence) => {
    const remote = remotes.get(id) ?? blankRemote({ id, name: presence.name, host: false });
    remote.presence = presence;
    remote.name = presence.name || remote.name;
    remotes.set(id, remote);
  },
  onMailbox: (id, message) => {
    if (id === net.selfId) return;
    peerMail.set(id, peerFromMailbox(id, message));
    partnerGone = false;
    const remote = remotes.get(id) ?? blankRemote({ id, name: "Player", host: false });
    remote.presence = presenceFromMailbox(message);
    remotes.set(id, remote);
  },
  onError: (message) => {
    roomStatus.textContent = message;
    setStatus(message);
    setConnection(inRoom ? "Reconnecting..." : "Offline");
    if (!inRoom) {
      roomActionLocked = false;
      setRoomButtons(false);
    }
  },
});

function blankRemote(peer: PeerInfo): RemotePlayer {
  return { id: peer.id, name: peer.name, presence: null, displayX: 0, displayY: 0 };
}

function presenceFromMailbox(message: MailboxMessage): PresenceSnapshot {
  return {
    inOverworld: message.inOverworld,
    mapGroup: message.mapGroup,
    mapNum: message.mapNum,
    x: message.x,
    y: message.y,
    pixelX: message.x * 16,
    pixelY: message.y * 16,
    facing: message.facing,
    movement: 0,
    name: "",
    gender: message.gender,
    partySpecies: 0,
    partyCount: message.partyCount,
    cameraPixelX: 0,
    cameraPixelY: 0,
    fieldCameraX: 0,
    fieldCameraY: 0,
  };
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
    setStatus(debugMode ? "Practice mode is running." : "Ready to play.");
    return;
  }
  host = new MgbaHost(gameCanvas);
  setStatus("Starting the game…");
  await host.boot();
  const cached = await idbGet("rom");
  if (cached) await startRom(cached, true);
  else setStatus("Load your Pokemon Emerald (USA/Europe) ROM.");
}

async function patchIfRetail(bytes: Uint8Array): Promise<Uint8Array> {
  const sha1 = await sha1Hex(bytes);
  romSha1 = sha1;
  if (sha1 !== RETAIL_EMERALD_SHA1) return bytes;
  setStatus("Preparing your game for multiplayer…");
  const response = await fetch("/patches/emerald-coop.bps");
  if (!response.ok) throw new Error("This app is missing its multiplayer update. Reload the page and try again.");
  const patch = new Uint8Array(await response.arrayBuffer());
  return applyBps(bytes, patch);
}

async function startRom(bytes: Uint8Array, fromCache: boolean): Promise<void> {
  const check = inspectGbaRom(bytes);
  romTitle = check.title;
  romGameCode = check.gameCode;
  if (!check.ok) {
    romStatus.textContent = check.reason || "This ROM isn't a supported Emerald version.";
    if (debugMode) console.info("ROM rejected", check);
    return;
  }
  let playBytes = bytes;
  try {
    playBytes = await patchIfRetail(bytes);
  } catch (err) {
    romStatus.textContent = "The multiplayer update could not be applied.";
    if (debugMode) console.info("ROM patch failed", err);
    return;
  }
  romPatched = playBytes !== bytes;
  romHash = await sha256Hex(bytes);
  await idbSet("rom", bytes);
  const save = await idbGet(`save:${romHash}`);
  if (!host) {
    host = new MgbaHost(gameCanvas);
    await host.boot();
  }
  host.loadRom(playBytes, save);
  romReady = true;
  romStatus.textContent = fromCache
    ? "Pokemon Emerald is ready. Your last game was restored."
    : "Pokemon Emerald is ready.";
  setStatus("Ready to play.");
  if (debugMode) {
    console.info("ROM loaded", { title: check.title, gameCode: check.gameCode, sha1: romSha1, patched: romPatched });
  }
}

const romInput = document.querySelector<HTMLInputElement>("#rom")!;
const romDrop = document.querySelector<HTMLElement>("#romDrop")!;
let windowDragDepth = 0;

function isFileDrag(event: DragEvent): boolean {
  return Boolean(event.dataTransfer?.types && [...event.dataTransfer.types].includes("Files"));
}

function setRomDropActive(active: boolean): void {
  romDrop.classList.toggle("rom-drop-active", active);
}

function preventBrowserFileOpen(event: DragEvent): void {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
}

async function loadRomFiles(files: FileList | File[] | null | undefined): Promise<void> {
  const picked = selectRomFile(files);
  if (!picked.ok) {
    romStatus.textContent = picked.reason;
    return;
  }
  const bytes = new Uint8Array(await picked.file.arrayBuffer());
  await startRom(bytes, false);
}

romInput.addEventListener("change", async (event) => {
  const input = event.target as HTMLInputElement;
  await loadRomFiles(input.files);
  input.value = "";
});

romDrop.addEventListener("dragenter", (event) => {
  preventBrowserFileOpen(event);
  if (isFileDrag(event)) setRomDropActive(true);
});
romDrop.addEventListener("dragover", (event) => {
  preventBrowserFileOpen(event);
  if (isFileDrag(event)) setRomDropActive(true);
});
romDrop.addEventListener("dragleave", (event) => {
  if (event.relatedTarget instanceof Node && romDrop.contains(event.relatedTarget)) return;
  if (!romReady && windowDragDepth > 0) return;
  setRomDropActive(false);
});
romDrop.addEventListener("drop", (event) => {
  preventBrowserFileOpen(event);
  windowDragDepth = 0;
  setRomDropActive(false);
  void loadRomFiles(event.dataTransfer?.files);
});

window.addEventListener("dragenter", (event) => {
  preventBrowserFileOpen(event);
  if (!isFileDrag(event) || romReady) return;
  windowDragDepth += 1;
  setRomDropActive(true);
});
window.addEventListener("dragover", (event) => {
  preventBrowserFileOpen(event);
  if (isFileDrag(event) && !romReady) setRomDropActive(true);
});
window.addEventListener("dragleave", (event) => {
  if (!isFileDrag(event) || romReady) return;
  windowDragDepth = Math.max(0, windowDragDepth - 1);
  if (windowDragDepth === 0) setRomDropActive(false);
});
window.addEventListener("drop", (event) => {
  preventBrowserFileOpen(event);
  windowDragDepth = 0;
  setRomDropActive(false);
  if (romReady) return;
  if (event.target instanceof Node && romDrop.contains(event.target)) return;
  void loadRomFiles(event.dataTransfer?.files);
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
    setStatus("Save loaded.");
  } catch {
    setStatus("That save could not be loaded.");
  }
});

function sessionFromForm(create: boolean) {
  const name = (document.querySelector("#playerName") as HTMLInputElement).value.trim() || "Player";
  const pass = (document.querySelector("#pass") as HTMLInputElement).value;
  const room = (document.querySelector("#room") as HTMLInputElement).value.trim().toUpperCase();
  const bossExtra = (document.querySelector("#bossExtra") as HTMLInputElement).checked;
  return { name, pass, room, create, bossExtra };
}

const createRoomBtn = document.querySelector<HTMLButtonElement>("#createRoom")!;
const joinRoomBtn = document.querySelector<HTMLButtonElement>("#joinRoom")!;
const leaveRoomBtn = document.querySelector<HTMLButtonElement>("#leaveRoom")!;
let roomActionLocked = false;
let inRoom = false;

function setRoomButtons(disabled: boolean): void {
  createRoomBtn.disabled = disabled;
  joinRoomBtn.disabled = disabled;
  leaveRoomBtn.hidden = !inRoom;
  leaveRoomBtn.disabled = !inRoom;
}

function returnToLobby(message: string): void {
  inRoom = false;
  roomActionLocked = false;
  partnerGone = true;
  remotes.clear();
  peerMail.clear();
  currentRoom = "";
  showRoom("");
  (document.querySelector("#bossExtra") as HTMLInputElement).disabled = false;
  setRoomButtons(false);
  setConnection("Offline");
  roomStatus.textContent = message;
}

function beginRoom(session: ReturnType<typeof sessionFromForm>): void {
  if (roomActionLocked || inRoom) return;
  roomActionLocked = true;
  setRoomButtons(true);
  setConnection("Connecting...");
  net.connect(session);
}

createRoomBtn.addEventListener("click", () => {
  const session = sessionFromForm(true);
  if (!session.pass) {
    roomStatus.textContent = "Choose a passphrase first.";
    return;
  }
  beginRoom(session);
});

joinRoomBtn.addEventListener("click", () => {
  const session = sessionFromForm(false);
  if (!session.pass || !session.room) {
    roomStatus.textContent = "Enter the room code and passphrase.";
    return;
  }
  beginRoom(session);
});

leaveRoomBtn.addEventListener("click", () => {
  if (!inRoom && !net.active) return;
  net.leave();
  returnToLobby("You left the room. You can create or join another room.");
});

async function copyRoomCode(): Promise<void> {
  if (!currentRoom) return;
  try {
    await navigator.clipboard.writeText(currentRoom);
    roomStatus.textContent = "Room code copied.";
  } catch {
    roomStatus.textContent = `Room code: ${currentRoom}`;
  }
}

document.querySelector("#copyRoom")!.addEventListener("click", () => {
  void copyRoomCode();
});
document.querySelector("#shareRoom")!.addEventListener("click", () => {
  if (!currentRoom) return;
  const text = `Join my Emerald Together room: ${currentRoom}`;
  if (navigator.share) {
    void navigator.share({ title: "Emerald Together", text }).catch(() => copyRoomCode());
  } else {
    void copyRoomCode();
  }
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

function syncMailbox(): void {
  if (!host?.running) return;
  const peers = [...peerMail.values()].sort((a, b) => a.id.localeCompare(b.id));
  const partner = pickPartner(localMail, peers);
  host.writeMailbox((block) => {
    armMailbox(block);
    writeSettings(block, roomBossExtra);
    writeSpeed(block, effectiveSpeed());
    writeRemotes(block, peers.slice(0, 3));
    writeSocial(block, tokenFor(net.selfId || "local"), peers.slice(0, 3));
    writePartner(block, partner, localMail?.role ?? 0, partnerGone && Boolean(localMail?.inBattle));
  });
  const block = host.readMailbox();
  localMail = block ? readMailbox(block) : null;
  if (localMail?.gameReady) {
    localPresence = {
      inOverworld: localMail.inOverworld,
      mapGroup: localMail.mapGroup,
      mapNum: localMail.mapNum,
      x: localMail.x,
      y: localMail.y,
      pixelX: localMail.x * 16,
      pixelY: localMail.y * 16,
      facing: localMail.facing,
      movement: 0,
      name: localMail.name,
      gender: localMail.gender,
      partySpecies: 0,
      partyCount: localMail.partyCount,
      cameraPixelX: 0,
      cameraPixelY: 0,
      fieldCameraX: 0,
      fieldCameraY: 0,
    };
  }
}

let lastFrame = performance.now();
let accumulator = 0;
const perfSamples: { syncMs: number; frameMs: number; totalMs: number }[] = [];
function loop(now: number): void {
  const dt = Math.min(100, now - lastFrame);
  lastFrame = now;
  accumulator += dt;
  input.pollGamepad();
  const mask = input.mask;
  const speed = effectiveSpeed();
  while (accumulator >= 1000 / 60) {
    if (mock) {
      for (let i = 0; i < speed; i++) mock.step(mask);
      emulatedFrames += speed;
    } else {
      const syncStart = perfMode ? performance.now() : 0;
      syncMailbox();
      const frameStart = perfMode ? performance.now() : 0;
      for (let i = 0; i < speed; i++) {
        const last = i === speed - 1;
        host?.frame(mask, last, speed === 1);
        emulatedFrames += 1;
      }
      if (host?.running) {
        const block = host.readMailbox();
        localMail = block ? readMailbox(block) : localMail;
      }
      if (perfMode) {
        const frameEnd = performance.now();
        perfSamples.push({
          syncMs: frameStart - syncStart,
          frameMs: frameEnd - frameStart,
          totalMs: frameEnd - syncStart,
        });
        if (perfSamples.length > 600) perfSamples.shift();
      }
    }
    accumulator -= 1000 / 60;
  }

  if (mock) {
    const snap = readPresence(mock);
    if (snap) localPresence = snap;
  } else if (host?.running && debugOverlay) {
    host.snapshotMemory();
    const snap = readPresence(host.memory);
    if (snap) localPresence = snap;
  }

  const due = now - lastSendAt >= 16;
  if (localMail?.gameReady && due && net.connected) {
    const key = `${localMail.mapGroup}:${localMail.mapNum}:${localMail.x}:${localMail.y}:${localMail.facing}:${localMail.phase}:${localMail.role}:${localMail.turn}:${localMail.busy ? 1 : 0}:${localMail.battleKind}:${localMail.trainerId}:${localMail.choice[0]}:${localMail.choice[1]}:${localMail.choice[2]}:${localMail.socialSeq}:${localMail.socialState}:${localMail.tradeReady}:${localMail.tradeConfirm}:${localMail.tradeMon[0]}:${localMail.tradeMon[99]}:${localMail.followRole}:${localMail.friendlyBattle}:${localMail.partnerToken}:${localMail.storyBadges}`;
    if (key !== lastSentKey || now - lastPresenceSentAt > 500) {
      if (net.sendMailbox({
        mapGroup: localMail.mapGroup,
        mapNum: localMail.mapNum,
        x: localMail.x,
        y: localMail.y,
        facing: localMail.facing,
        gender: localMail.gender,
        inBattle: localMail.inBattle,
        inOverworld: localMail.inOverworld,
        partyCount: localMail.partyCount,
        nameBytes: localMail.nameBytes,
        party: localMail.party,
        phase: localMail.phase,
        role: localMail.role,
        seed: localMail.seed,
        turn: localMail.turn,
        wild: localMail.role === 1 ? localMail.wild : null,
        choice: localMail.choice,
        busy: localMail.busy,
        battleKind: localMail.battleKind,
        trainerId: localMail.trainerId,
        partnerToken: localMail.partnerToken,
        socialSeq: localMail.socialSeq,
        socialAction: localMail.socialAction,
        socialTarget: localMail.socialTarget,
        socialState: localMail.socialState,
        tradeSlot: localMail.tradeSlot,
        tradeReady: localMail.tradeReady,
        tradeConfirm: localMail.tradeConfirm,
        followRole: localMail.followRole,
        friendlyBattle: localMail.friendlyBattle,
        storyBadges: localMail.storyBadges,
        tradeMon: localMail.tradeMon,
        trainerFlags: localMail.trainerFlags,
      })) {
        lastSentKey = key;
        lastPresenceSentAt = now;
      }
    }
    lastSendAt = now;
  } else if (mock && localPresence && due) {
    const key = presenceKey(localPresence);
    if ((key !== lastSentKey || now - lastPresenceSentAt > 1000) && net.connected) {
      if (net.sendPresence(localPresence)) {
        lastSentKey = key;
        lastPresenceSentAt = now;
      }
    }
    lastSendAt = now;
  }

  if (debugOverlay || (debugMode && mockMode)) overlay.draw(localPresence, [...remotes.values()], SCALE);
  renderPlayerList(playersEl, playerCards());
  refreshDebug();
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
  roomActionLocked = true;
  setRoomButtons(true);
  setConnection("Connecting...");
  net.connect(existing);
}

setGameSpeed(gameSpeed, false);
document.querySelector("#gameSpeed")!.addEventListener("change", (event) => {
  setGameSpeed(Number((event.target as HTMLSelectElement).value), true);
});
document.querySelector("#speedTouch")!.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("button");
  if (!button) return;
  setGameSpeed(Number(button.dataset.speed), true);
});
window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  if (event.code === "Tab") {
    event.preventDefault();
    turboHeld = true;
  } else if (event.code === "Backquote" && !event.repeat) {
    event.preventDefault();
    setGameSpeed(gameSpeed === 5 ? 1 : gameSpeed + 1, true);
  }
});
window.addEventListener("keyup", (event) => {
  if (event.code === "Tab") turboHeld = false;
});

if (perfMode || mailboxDebug) {
  const debugWindow = window as Window & {
    __hoennPerf?: () => { syncMs: number; frameMs: number; totalMs: number }[];
    __hoennStats?: () => { emulatedFrames: number; elapsedMs: number; speed: number; emulatedFps: number };
    __hoennMailbox?: {
      read: () => number[] | null;
      write: (offset: number, bytes: number[]) => boolean;
    };
    __hoennEwram?: {
      read: (offset: number, length: number) => number[] | null;
    };
  };
  if (perfMode) {
    debugWindow.__hoennPerf = () => perfSamples.slice();
    debugWindow.__hoennStats = () => {
      const elapsedMs = performance.now() - statsStartedAt;
      return {
        emulatedFrames,
        elapsedMs,
        speed: effectiveSpeed(),
        emulatedFps: elapsedMs > 0 ? (emulatedFrames * 1000) / elapsedMs : 0,
      };
    };
  }
  if (mailboxDebug) {
    debugWindow.__hoennMailbox = {
      read: () => {
        const block = host?.readMailbox();
        return block ? [...block] : null;
      },
      write: (offset, bytes) => host?.writeMailbox((block) => {
        for (let i = 0; i < bytes.length; i++) block[offset + i] = bytes[i] & 0xff;
      }) ?? false,
    };
    debugWindow.__hoennEwram = {
      read: (offset, length) => {
        const bytes = host?.readEwram(offset, length);
        return bytes ? [...bytes] : null;
      },
    };
  }
}

bootEmulator().catch(() => {
  setStatus("The game could not start. Reload the page and try again.");
});
requestAnimationFrame(loop);
