import { idbGet, idbSet } from "../storage/idb";
import { ARCADE_BUTTON, DEFAULT_KEYS, autoDelayFrames } from "./bits";
import { LockstepSession } from "./lockstep";
import { ArcadeSocket } from "./socket";
import { SyntheticCore } from "./synthetic";

const params = new URLSearchParams(location.search);
const debugMode = params.get("debug") === "1";
const testCore = params.get("core") === "test";

const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <header>
    <div>
      <p class="eyebrow"><a href="/">All games</a> · Arcade</p>
      <h1>Arcade</h1>
    </div>
    <p id="status" class="status">Load your game file to play.</p>
  </header>
  <main>
    <section class="stage">
      <canvas id="arcade" class="arcade-canvas" width="320" height="224"></canvas>
    </section>
    <aside>
      <section>
        <h2>Your game</h2>
        <p class="muted">Drop a ROM set zip here, or choose a file. Neo Geo games also need your neogeo.zip BIOS.</p>
        <label class="file">Choose ROM set<input id="rom" type="file" accept=".zip,application/zip" /></label>
        <label class="file">Choose Neo Geo BIOS<input id="bios" type="file" accept=".zip,application/zip" /></label>
        <p id="romStatus" class="muted">Your files stay in this browser.</p>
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
        <p id="roomStatus" class="muted">Create a room, or enter a room code to join.</p>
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

let romBytes: Uint8Array | null = null;
let biosBytes: Uint8Array | null = null;
let romHash = "";
let driver = testCore ? "test" : "";
let role = "";
let roomCode = "";
let pingMs = 0;
let delayMode: "auto" | number = "auto";
let session: LockstepSession | null = null;
let core = new SyntheticCore();
let keys = 0;
let running = false;
let fbneo: { destroy?: () => Promise<void> } | null = null;

function setStatus(text: string): void {
  statusEl.textContent = text;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function currentDelay(): number {
  return delayMode === "auto" ? autoDelayFrames(pingMs) : delayMode;
}

async function refreshHash(): Promise<void> {
  if (testCore) {
    romHash = "test-core";
    driver = "test";
    romStatus.textContent = "Practice game is ready.";
    return;
  }
  if (!romBytes) return;
  const parts = biosBytes ? new Uint8Array(romBytes.byteLength + biosBytes.byteLength) : romBytes;
  if (biosBytes) {
    parts.set(romBytes, 0);
    parts.set(biosBytes, romBytes.byteLength);
  }
  romHash = await sha256Hex(parts);
  romStatus.textContent = "Game file is ready. Your files stay in this browser.";
}

async function loadStored(): Promise<void> {
  romBytes = await idbGet("arcade-rom");
  biosBytes = await idbGet("arcade-bios");
  if (romBytes) await refreshHash();
}

async function takeZip(file: File | undefined, kind: "rom" | "bios"): Promise<void> {
  if (!file) return;
  if (!file.name.toLowerCase().endsWith(".zip")) {
    romStatus.textContent = "Please choose a .zip game file.";
    return;
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (kind === "rom") {
    romBytes = bytes;
    driver = file.name.replace(/\.zip$/i, "").toLowerCase();
    await idbSet("arcade-rom", bytes);
  } else {
    biosBytes = bytes;
    await idbSet("arcade-bios", bytes);
  }
  await refreshHash();
}

async function startLocal(): Promise<void> {
  if (testCore || !romBytes) {
    core = new SyntheticCore();
    core.reset();
    running = true;
    setStatus(testCore ? "Practice game is running." : "Load your game file to play.");
    return;
  }
  try {
    setStatus("Starting the game…");
    const sdkUrl = new URL("/fbneo/fbneo.sdk.js", location.origin).href;
    const { default: FbneoSDK } = await import(/* @vite-ignore */ sdkUrl);
    const play = await new FbneoSDK()
      .config({
        jsUrl: new URL("/fbneo/fbneo.js", location.origin).href,
        wasmUrl: new URL("/fbneo/fbneo.wasm", location.origin).href,
      })
      .options({ driver, romFileName: `${driver}.zip` })
      .assets({
        rom: () => romBytes!.slice().buffer,
        bios: biosBytes ? () => biosBytes!.slice().buffer : undefined,
      })
      .storage({ namespace: driver, persist: null })
      .mount(canvas)
      .start();
    fbneo = play;
    running = true;
    setStatus("Ready to play.");
  } catch (err) {
    running = false;
    setStatus("That game could not start. Check the ROM set, and add neogeo.zip for Neo Geo games.");
    if (debugMode) console.info(err);
  }
}

const net = new ArcadeSocket({
  onJoined: (info) => {
    role = info.role;
    roomCode = info.room;
    leaveBtn.hidden = false;
    roomStatus.textContent = info.role === "spectator" ? "You are watching this room." : info.role === "p1" ? "You are player 1. Share the room code." : "You are player 2.";
    (document.querySelector("#room") as HTMLInputElement).value = info.room;
    if (romHash) net.ready(romHash, driver);
  },
  onPeer: () => {
    roomStatus.textContent = "A friend joined. Waiting for both games to match.";
  },
  onBye: () => {
    roomStatus.textContent = "The other player left. You can rematch or leave the room.";
    rematchBtn.hidden = false;
    session = null;
  },
  onStart: () => {
    beginMatch();
  },
  onMismatch: (message) => {
    roomStatus.textContent = message;
  },
  onInput: (_id, frame, bits) => {
    session?.receiveRemote({ frame, bits });
  },
  onHash: (_id, frame, hash) => {
    if (session && !session.checkRemoteHash(frame, hash)) {
      roomStatus.textContent = "The games went out of sync. Starting the match again.";
      beginMatch();
    }
  },
  onState: (_id, _frame, data) => {
    if (!session) return;
    const bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
    session.restore(bytes);
    roomStatus.textContent = "The match was synced again.";
  },
  onRematch: () => beginMatch(),
  onError: (message) => {
    roomStatus.textContent = message;
  },
  onPing: (ms) => {
    pingMs = ms;
    pingEl.textContent = `Connection ${ms} ms`;
    if (session && delayMode === "auto") session.setDelay(currentDelay());
  },
});

function beginMatch(): void {
  const slot = role === "p2" ? 2 : 1;
  core = new SyntheticCore();
  session = new LockstepSession(core, currentDelay(), true, slot);
  running = true;
  rematchBtn.hidden = true;
  setStatus(role === "spectator" ? "Watching the match." : "Match started.");
  roomStatus.textContent = `Match started. Input delay ${currentDelay()} frames.`;
}

function join(create: boolean, spectate = false): void {
  const name = (document.querySelector("#playerName") as HTMLInputElement).value.trim() || "Player";
  const pass = (document.querySelector("#pass") as HTMLInputElement).value;
  const room = (document.querySelector("#room") as HTMLInputElement).value.trim().toUpperCase();
  if (!pass) {
    roomStatus.textContent = "Choose a passphrase first.";
    return;
  }
  if (!create && !room) {
    roomStatus.textContent = "Enter the room code and passphrase.";
    return;
  }
  if (!romHash && !spectate) {
    roomStatus.textContent = "Load your game file first.";
    return;
  }
  net.join({ create, room, pass, name, spectate });
}

document.querySelector("#createRoom")!.addEventListener("click", () => join(true));
document.querySelector("#joinRoom")!.addEventListener("click", () => join(false));
document.querySelector("#watchRoom")!.addEventListener("click", () => join(false, true));
leaveBtn.addEventListener("click", () => {
  net.leave();
  leaveBtn.hidden = true;
  rematchBtn.hidden = true;
  session = null;
  role = "";
  roomCode = "";
  pingEl.textContent = "Not connected";
  roomStatus.textContent = "You left the room. You can create or join another room.";
});
rematchBtn.addEventListener("click", () => {
  net.rematch();
  beginMatch();
});
document.querySelector("#delay")!.addEventListener("change", (event) => {
  const value = (event.target as HTMLSelectElement).value;
  delayMode = value === "auto" ? "auto" : Number(value);
  session?.setDelay(currentDelay());
});
document.querySelector("#rom")!.addEventListener("change", async (event) => {
  await takeZip((event.target as HTMLInputElement).files?.[0], "rom");
  await startLocal();
});
document.querySelector("#bios")!.addEventListener("change", async (event) => {
  await takeZip((event.target as HTMLInputElement).files?.[0], "bios");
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
  if (session && role !== "spectator") {
    const packet = session.queueLocal(keys | padBits());
    net.input(packet.frame, packet.bits);
    if (session.canAdvance()) session.advance();
    if (session.frame % 30 === 0) {
      const hash = session.hashAt(session.frame);
      if (hash) net.hash(session.frame, hash);
    }
    core.draw?.(canvas);
  } else if (running && (testCore || !fbneo)) {
    core.setInputs(keys | padBits(), 0);
    core.runFrame();
    core.draw?.(canvas);
  }
  requestAnimationFrame(loop);
}

await loadStored();
if (testCore) await refreshHash();
await startLocal();
requestAnimationFrame(loop);
