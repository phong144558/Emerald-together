import { MgbaHost } from "./emulator/mgbaHost";
import { presenceKey, readPresence, type PresenceSnapshot } from "./emerald/ramReader";
import { applyBps, RETAIL_EMERALD_SHA1, sha1Hex } from "./emerald/bps";
import {
  armMailbox,
  pickPartner,
  readMailbox,
  writePartner,
  writeRemotes,
  writeSettings,
  type MailboxSnapshot,
  type PeerMailbox,
} from "./emerald/mailbox";
import { InputState } from "./input";
import { MockEmerald } from "./mock/mockEmerald";
import { GameSocket, loadSession, peerFromMailbox, type MailboxMessage, type PeerInfo } from "./net/socket";
import { PresenceOverlay, renderPlayerList, type RemotePlayer } from "./overlay";
import { inspectGbaRom, sha256Hex } from "./rom";
import { downloadBytes, idbGet, idbSet } from "./storage/idb";

const params = new URLSearchParams(location.search);
const mockMode = params.has("mock");
const debugOverlay = params.get("debugOverlay") === "1";
const perfMode = params.get("perf") === "1";
const mailboxDebug = params.get("mailboxDebug") === "1";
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
        <canvas id="overlay" width="${240 * SCALE}" height="${160 * SCALE}" hidden></canvas>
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
        <label class="check"><input id="bossExtra" type="checkbox" /> Bosses get one extra Pokemon in co-op</label>
        <p class="muted">Off is the vanilla party. The room host chooses this when the room is created.</p>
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
        <p class="muted">Other players are drawn by the patched game as real characters. This page only copies mailbox bytes over the room WebSocket.</p>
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
if (debugOverlay || mockMode) overlayCanvas.hidden = false;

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
let partnerGone = false;
let roomBossExtra = false;

function setStatus(text: string): void {
  statusEl.textContent = text;
}

const net = new GameSocket({
  onStatus: (text) => { roomStatus.textContent = text; },
  onJoined: (info) => {
    roomBossExtra = info.bossExtra;
    (document.querySelector("#bossExtra") as HTMLInputElement).checked = info.bossExtra;
    (document.querySelector("#bossExtra") as HTMLInputElement).disabled = true;
    roomStatus.textContent = `Room ${info.room}${info.host ? " · you are host" : ""}${info.bossExtra ? " · boss extra Pokemon" : ""}`;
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

async function patchIfRetail(bytes: Uint8Array): Promise<Uint8Array> {
  const sha1 = await sha1Hex(bytes);
  if (sha1 !== RETAIL_EMERALD_SHA1) return bytes;
  setStatus("Applying the co-op patch to your ROM in this browser…");
  const response = await fetch("/patches/emerald-coop.bps");
  if (!response.ok) throw new Error("The co-op patch is missing from this app.");
  const patch = new Uint8Array(await response.arrayBuffer());
  return applyBps(bytes, patch);
}

async function startRom(bytes: Uint8Array, fromCache: boolean): Promise<void> {
  const check = inspectGbaRom(bytes);
  if (!check.ok) {
    romStatus.textContent = check.reason || "Not an Emerald ROM.";
    return;
  }
  let playBytes = bytes;
  try {
    playBytes = await patchIfRetail(bytes);
  } catch (err) {
    romStatus.textContent = err instanceof Error ? err.message : "Could not apply the co-op patch.";
    return;
  }
  romHash = await sha256Hex(bytes);
  await idbSet("rom", bytes);
  const save = await idbGet(`save:${romHash}`);
  if (!host) {
    host = new MgbaHost(gameCanvas);
    await host.boot();
  }
  host.loadRom(playBytes, save);
  const patched = playBytes !== bytes;
  romStatus.textContent = `${check.title || "POKEMON EMER"} · ${check.gameCode}${fromCache ? " · restored from this browser" : " · cached locally"}${patched ? " · co-op patch applied" : ""}`;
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
  const bossExtra = (document.querySelector("#bossExtra") as HTMLInputElement).checked;
  return { name, pass, room, create, bossExtra };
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

function syncMailbox(): void {
  if (!host?.running) return;
  const peers = [...peerMail.values()].sort((a, b) => a.id.localeCompare(b.id));
  const partner = pickPartner(localMail, peers);
  host.writeMailbox((block) => {
    armMailbox(block);
    writeSettings(block, roomBossExtra);
    writeRemotes(block, peers.slice(0, 3));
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
  while (accumulator >= 1000 / 60) {
    if (mock) mock.step(mask);
    else {
      const syncStart = perfMode ? performance.now() : 0;
      syncMailbox();
      const frameStart = perfMode ? performance.now() : 0;
      host?.frame(mask);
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

  const due = now - lastSendAt >= 66;
  if (localMail?.gameReady && due && net.connected) {
    const key = `${localMail.mapGroup}:${localMail.mapNum}:${localMail.x}:${localMail.y}:${localMail.facing}:${localMail.phase}:${localMail.role}:${localMail.turn}:${localMail.busy ? 1 : 0}:${localMail.battleKind}:${localMail.trainerId}:${localMail.choice[0]}:${localMail.choice[1]}:${localMail.choice[2]}`;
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

  if (debugOverlay || mockMode) overlay.draw(localPresence, [...remotes.values()], SCALE);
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

if (perfMode || mailboxDebug) {
  const debugWindow = window as Window & {
    __hoennPerf?: () => { syncMs: number; frameMs: number; totalMs: number }[];
    __hoennMailbox?: {
      read: () => number[] | null;
      write: (offset: number, bytes: number[]) => boolean;
    };
  };
  if (perfMode) debugWindow.__hoennPerf = () => perfSamples.slice();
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
  }
}

bootEmulator().catch((err) => {
  setStatus(err instanceof Error ? err.message : "Emulator failed to start.");
});
requestAnimationFrame(loop);
