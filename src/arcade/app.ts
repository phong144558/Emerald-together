import { idbGet, idbSet } from "../storage/idb";
import { ARCADE_BUTTON, DEFAULT_KEYS, autoDelayFrames } from "./bits";
import { ARCADE_GAMES, driverFromFileName, gameById } from "./catalog";
import { FbneoCore } from "./fbneoCore";
import { LockstepSession } from "./lockstep";
import { ArcadeSocket } from "./socket";
import { findNestedBios } from "./zipscan";

const params = new URLSearchParams(location.search);
const debugMode = params.get("debug") === "1";

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <header>
    <div>
      <p class="eyebrow"><a href="/">All games</a> · Arcade</p>
      <h1>Arcade</h1>
    </div>
    <p id="status" class="status">Add your game files, then pick a game.</p>
  </header>
  <main>
    <section class="stage">
      <canvas id="arcade" class="arcade-canvas" width="320" height="224"></canvas>
    </section>
    <aside>
      <section>
        <h2>Your files</h2>
        <p class="muted">Drop one or more zip files, or a folder. Neo Geo BIOS files are found automatically. Your files stay in this browser.</p>
        <div id="drop" class="rom-drop">
          <p>Drop game files here, or choose files</p>
          <label class="file">Choose files<input id="files" type="file" accept=".zip,application/zip" multiple /></label>
          <label class="file">Choose a folder<input id="folder" type="file" webkitdirectory multiple /></label>
        </div>
        <p id="romStatus" class="muted">No game files yet.</p>
      </section>
      <section>
        <h2>Games</h2>
        <div id="games" class="game-grid"></div>
      </section>
      <section>
        <h2>Room</h2>
        <label>Your name<input id="playerName" maxlength="16" value="Player" /></label>
        <label>Passphrase<input id="pass" type="password" maxlength="64" /></label>
        <label>Room code<input id="room" maxlength="8" placeholder="Leave blank to create a room" /></label>
        <div class="row">
          <button id="createRoom" type="button">Create room</button>
          <button id="joinRoom" type="button">Join room</button>
          <button id="watchRoom" type="button">Watch</button>
          <button id="leaveRoom" type="button" hidden>Leave room</button>
        </div>
        <p id="roomStatus" class="muted">Pick a game, then create a room or join with a room code.</p>
        <p id="ping" class="muted ping">Not connected</p>
        <label>Input delay
          <select id="delay">
            <option value="auto">Automatic</option>
            <option value="1">1 frame</option>
            <option value="2">2 frames</option>
            <option value="3">3 frames</option>
            <option value="4">4 frames</option>
            <option value="5">5 frames</option>
            <option value="6">6 frames</option>
          </select>
        </label>
        <button id="rematch" type="button" hidden>Rematch</button>
      </section>
      <section>
        <h2>Controls</h2>
        <p class="muted">Move with the arrow keys. Z, X, C, and V are the attack buttons. Enter is Start, Shift is Coin. A gamepad works too.</p>
        <p class="muted">Arrow keys and Space do not scroll the page while you play.</p>
      </section>
    </aside>
  </main>
`;

const statusEl = document.querySelector("#status")!;
const romStatus = document.querySelector("#romStatus")!;
const roomStatus = document.querySelector("#roomStatus")!;
const pingEl = document.querySelector("#ping")!;
const canvas = document.querySelector<HTMLCanvasElement>("#arcade")!;
const leaveBtn = document.querySelector<HTMLButtonElement>("#leaveRoom")!;
const rematchBtn = document.querySelector<HTMLButtonElement>("#rematch")!;
const gamesEl = document.querySelector("#games")!;

const files = new Map<string, Uint8Array>();
let selected = "";
let role = "";
let pingMs = 0;
let delayMode: "auto" | number = "auto";
let session: LockstepSession | null = null;
let core: FbneoCore | null = null;
let keys = 0;
let roomGame = "";

function setStatus(text: string): void { statusEl.textContent = text; }
function currentDelay(): number { return delayMode === "auto" ? autoDelayFrames(pingMs) : delayMode; }

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function biosBytes(): Uint8Array | null {
  return files.get("neogeo") ?? null;
}

function gameReady(id: string): boolean {
  const game = gameById(id);
  if (!game || !files.get(id)) return false;
  return !game.bios || Boolean(biosBytes());
}

async function gameHash(id: string): Promise<string> {
  const rom = files.get(id);
  if (!rom) return "";
  const bios = gameById(id)?.bios ? biosBytes() : null;
  if (!bios) return sha256Hex(rom);
  const parts = new Uint8Array(rom.byteLength + bios.byteLength);
  parts.set(rom, 0);
  parts.set(bios, rom.byteLength);
  return sha256Hex(parts);
}

function renderGames(): void {
  gamesEl.innerHTML = ARCADE_GAMES.map((game) => {
    const ready = gameReady(game.id);
    return `<button type="button" class="game-tile ${selected === game.id ? "selected" : ""}" data-game="${game.id}">
      <strong>${game.name}</strong>
      <span>${game.system}</span>
      <span>${ready ? "Ready" : "Add this game's files to play"}</span>
    </button>`;
  }).join("");
}

async function remember(name: string, bytes: Uint8Array): Promise<void> {
  files.set(name, bytes);
  await idbSet(`arcade:${name}`, bytes);
}

async function ingest(list: File[]): Promise<void> {
  for (const file of list) {
    const base = file.name.replace(/^.*[\\/]/, "");
    if (!base.toLowerCase().endsWith(".zip")) continue;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const driver = driverFromFileName(base);
    if (driver === "neogeo") await remember("neogeo", bytes);
    else if (gameById(driver)) await remember(driver, bytes);
    const nested = await findNestedBios(bytes);
    if (nested) await remember("neogeo", nested);
  }
  const readyCount = ARCADE_GAMES.filter((game) => gameReady(game.id)).length;
  romStatus.textContent = readyCount ? `${readyCount} game${readyCount === 1 ? "" : "s"} ready.` : "No matching game files yet.";
  renderGames();
}

async function loadStored(): Promise<void> {
  for (const game of ARCADE_GAMES) {
    const bytes = await idbGet(`arcade:${game.id}`);
    if (bytes) files.set(game.id, bytes);
  }
  const bios = await idbGet("arcade:neogeo");
  if (bios) files.set("neogeo", bios);
  renderGames();
}

async function startSelected(): Promise<void> {
  const game = gameById(selected);
  if (!game) return;
  if (!gameReady(game.id)) {
    setStatus("Add this game's files to play");
    return;
  }
  try {
    setStatus("Starting the game…");
    const next = new FbneoCore();
    await next.boot(files.get(game.id)!, game.bios ? biosBytes() : null, game.id, game.system);
    core = next;
    setStatus("Ready to play.");
  } catch (err) {
    core = null;
    setStatus(err instanceof Error ? err.message : "That game could not start.");
    if (debugMode) console.info(err);
  }
}

const net = new ArcadeSocket({
  onJoined: async (info) => {
    role = info.role;
    roomGame = info.game || selected;
    leaveBtn.hidden = false;
    (document.querySelector("#room") as HTMLInputElement).value = info.room;
    const game = gameById(roomGame);
    if (game && !gameReady(game.id) && info.role !== "spectator") {
      roomStatus.textContent = `This room is playing ${game.name}. Add this game's files to play.`;
      return;
    }
    roomStatus.textContent = info.role === "spectator" ? "You are watching this room." : info.role === "p1" ? "You are player 1. Share the room code." : "You are player 2.";
    if (game && gameReady(game.id)) net.ready(await gameHash(game.id), game.id);
  },
  onPeer: () => { roomStatus.textContent = "A friend joined. Waiting for both games to match."; },
  onBye: () => {
    roomStatus.textContent = "The other player left. You can rematch or leave the room.";
    rematchBtn.hidden = false;
    session = null;
  },
  onStart: () => { void beginMatch(); },
  onMismatch: (message) => { roomStatus.textContent = message; },
  onInput: (_id, frame, bits) => { session?.receiveRemote({ frame, bits }); },
  onHash: (_id, frame, hash) => {
    if (session && !session.checkRemoteHash(frame, hash)) {
      roomStatus.textContent = "The games went out of sync. Starting the match again.";
      void beginMatch();
    }
  },
  onState: (_id, frame, data) => {
    if (!session) return;
    session.restore(Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0)), frame);
    roomStatus.textContent = "The match was synced again.";
  },
  onRematch: () => { void beginMatch(); },
  onError: (message) => { roomStatus.textContent = message; },
  onPing: (ms) => {
    pingMs = ms;
    pingEl.textContent = `Connection ${ms} ms`;
    if (session && delayMode === "auto") session.setDelay(currentDelay());
  },
});

async function beginMatch(): Promise<void> {
  const game = gameById(roomGame || selected);
  if (!game || !gameReady(game.id)) {
    roomStatus.textContent = "Add this game's files to play";
    return;
  }
  const next = new FbneoCore();
  await next.boot(files.get(game.id)!, game.bios ? biosBytes() : null, game.id, game.system);
  core = next;
  session = new LockstepSession(core, currentDelay(), true, role === "p2" ? 2 : 1);
  rematchBtn.hidden = true;
  setStatus(role === "spectator" ? "Watching the match." : "Match started.");
  roomStatus.textContent = `Match started. Input delay ${currentDelay()} frames.`;
}

function join(create: boolean, spectate = false): void {
  const name = (document.querySelector("#playerName") as HTMLInputElement).value.trim() || "Player";
  const pass = (document.querySelector("#pass") as HTMLInputElement).value;
  const room = (document.querySelector("#room") as HTMLInputElement).value.trim().toUpperCase();
  if (!pass) { roomStatus.textContent = "Choose a passphrase first."; return; }
  if (!create && !room) { roomStatus.textContent = "Enter the room code and passphrase."; return; }
  if (create && !selected) { roomStatus.textContent = "Pick a game first."; return; }
  if (create && !gameReady(selected)) { roomStatus.textContent = "Add this game's files to play"; return; }
  net.join({ create, room, pass, name, spectate, game: selected });
}

gamesEl.addEventListener("click", (event) => {
  const button = (event.target as HTMLElement).closest("button");
  if (!button?.dataset.game) return;
  selected = button.dataset.game;
  renderGames();
  void startSelected();
});
document.querySelector("#createRoom")!.addEventListener("click", () => join(true));
document.querySelector("#joinRoom")!.addEventListener("click", () => join(false));
document.querySelector("#watchRoom")!.addEventListener("click", () => join(false, true));
leaveBtn.addEventListener("click", () => {
  net.leave();
  leaveBtn.hidden = true;
  rematchBtn.hidden = true;
  session = null;
  role = "";
  pingEl.textContent = "Not connected";
  roomStatus.textContent = "You left the room. You can create or join another room.";
});
rematchBtn.addEventListener("click", () => { net.rematch(); void beginMatch(); });
document.querySelector("#delay")!.addEventListener("change", (event) => {
  const value = (event.target as HTMLSelectElement).value;
  delayMode = value === "auto" ? "auto" : Number(value);
  session?.setDelay(currentDelay());
});
document.querySelector("#files")!.addEventListener("change", (event) => {
  void ingest([...(event.target as HTMLInputElement).files ?? []]);
});
document.querySelector("#folder")!.addEventListener("change", (event) => {
  void ingest([...(event.target as HTMLInputElement).files ?? []]);
});
const drop = document.querySelector("#drop")!;
drop.addEventListener("dragover", (event) => { event.preventDefault(); drop.classList.add("rom-drop-active"); });
drop.addEventListener("dragleave", () => drop.classList.remove("rom-drop-active"));
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  drop.classList.remove("rom-drop-active");
  void ingest([...((event as DragEvent).dataTransfer?.files ?? [])]);
});

window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
  if (event.code === "Space" || event.code.startsWith("Arrow")) event.preventDefault();
  const bit = DEFAULT_KEYS[event.code];
  if (bit) keys |= bit;
});
window.addEventListener("keyup", (event) => {
  const bit = DEFAULT_KEYS[event.code];
  if (bit) keys &= ~bit;
});

function padBits(): number {
  const pad = navigator.getGamepads?.()[0];
  if (!pad) return 0;
  let bits = 0;
  if (pad.buttons[12]?.pressed || pad.axes[1] < -0.5) bits |= ARCADE_BUTTON.UP;
  if (pad.buttons[13]?.pressed || pad.axes[1] > 0.5) bits |= ARCADE_BUTTON.DOWN;
  if (pad.buttons[14]?.pressed || pad.axes[0] < -0.5) bits |= ARCADE_BUTTON.LEFT;
  if (pad.buttons[15]?.pressed || pad.axes[0] > 0.5) bits |= ARCADE_BUTTON.RIGHT;
  if (pad.buttons[0]?.pressed) bits |= ARCADE_BUTTON.A;
  if (pad.buttons[1]?.pressed) bits |= ARCADE_BUTTON.B;
  if (pad.buttons[2]?.pressed) bits |= ARCADE_BUTTON.C;
  if (pad.buttons[3]?.pressed) bits |= ARCADE_BUTTON.D;
  if (pad.buttons[9]?.pressed) bits |= ARCADE_BUTTON.START;
  if (pad.buttons[8]?.pressed) bits |= ARCADE_BUTTON.COIN;
  return bits;
}

function loop(): void {
  if (session && core && role !== "spectator") {
    const packet = session.queueLocal(keys | padBits());
    net.input(packet.frame, packet.bits);
    if (session.canAdvance()) session.advance();
    if (session.frame % 30 === 0) {
      const hash = session.hashAt(session.frame);
      if (hash) net.hash(session.frame, hash);
    }
    core.draw?.(canvas);
  } else if (core && !session) {
    core.setInputs(keys | padBits(), 0);
    core.runFrame();
    core.draw?.(canvas);
  }
  requestAnimationFrame(loop);
}

await loadStored();
requestAnimationFrame(loop);
