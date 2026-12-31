import crypto from "node:crypto";

export const ARCADE_MAX_CONNECTIONS = 4;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeCode() {
  let code = "";
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

function send(ws, payload) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
}

function safeText(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
}

export class ArcadeHub {
  constructor() {
    this.rooms = new Map();
    this.sockets = new Map();
  }

  connectionCount() {
    return this.sockets.size;
  }

  accept(ws, req) {
    const id = crypto.randomBytes(8).toString("hex");
    const client = { id, ws, room: null, role: "player", name: "Player" };
    this.sockets.set(id, client);
    ws.on("message", (data, isBinary) => this.onMessage(client, data, isBinary));
    ws.on("close", () => this.drop(client));
    ws.on("error", () => this.drop(client));
    send(ws, { t: "hello", id });
  }

  onMessage(client, data, isBinary) {
    if (isBinary) {
      send(client.ws, { t: "err", msg: "Something went wrong. Try joining again." });
      return;
    }
    let msg;
    try {
      msg = JSON.parse(typeof data === "string" ? data : data.toString("utf8"));
    } catch {
      send(client.ws, { t: "err", msg: "Something went wrong. Try joining again." });
      return;
    }
    if (!msg || typeof msg !== "object") return;
    if (msg.t === "ping") {
      send(client.ws, { t: "pong", at: Date.now(), echo: Number(msg.at) || 0 });
      return;
    }
    if (msg.t === "join") return this.join(client, msg);
    if (msg.t === "leave") {
      this.leave(client);
      send(client.ws, { t: "left" });
      return;
    }
    if (!client.room) return;
    const room = this.rooms.get(client.room);
    if (!room) return;
    if (msg.t === "ready") {
      const player = room.players.get(client.id);
      if (!player) return;
      player.hash = safeText(msg.hash, 80);
      player.driver = safeText(msg.driver, 32);
      this.broadcast(room, { t: "ready", id: client.id, hash: player.hash, driver: player.driver });
      this.maybeStart(room);
      return;
    }
    if (msg.t === "input" || msg.t === "hash" || msg.t === "state" || msg.t === "rematch") {
      this.broadcast(room, { ...msg, id: client.id }, client.id);
    }
  }

  join(client, msg) {
    const pass = safeText(msg.pass, 64);
    const name = safeText(msg.name, 16) || "Player";
    const create = Boolean(msg.create);
    const spectate = Boolean(msg.spectate);
    let code = safeText(msg.room, 8).toUpperCase();
    if (!pass) {
      send(client.ws, { t: "err", msg: "A room passphrase is required." });
      return;
    }
    this.leave(client);
    let room = code ? this.rooms.get(code) : null;
    if (!room && create) {
      if (!code) {
        do code = makeCode();
        while (this.rooms.has(code));
      }
      room = { code, pass, game: safeText(msg.game, 32), players: new Map(), spectators: new Map(), started: false };
      this.rooms.set(code, room);
    }
    if (!room) {
      send(client.ws, { t: "err", msg: "That room isn't open yet. Ask the host to create it." });
      return;
    }
    if (room.pass !== pass) {
      send(client.ws, { t: "err", msg: "Wrong passphrase." });
      return;
    }
    client.name = name;
    client.room = room.code;
    if (spectate || room.players.size >= 2) {
      if (room.spectators.size >= 2) {
        send(client.ws, { t: "err", msg: "That room already has two watchers." });
        client.room = null;
        return;
      }
      client.role = "spectator";
      room.spectators.set(client.id, { id: client.id, name });
    } else {
      client.role = room.players.size === 0 ? "p1" : "p2";
      room.players.set(client.id, { id: client.id, name, role: client.role, hash: "", driver: "" });
    }
    send(client.ws, {
      t: "joined",
      id: client.id,
      room: room.code,
      role: client.role,
      game: room.game || "",
      players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, role: p.role })),
    });
    this.broadcast(room, { t: "peer", id: client.id, name, role: client.role }, client.id);
  }

  maybeStart(room) {
    const players = [...room.players.values()];
    if (players.length < 2) return;
    if (!players.every((p) => p.hash)) return;
    if (players[0].hash !== players[1].hash) {
      this.broadcast(room, { t: "mismatch", msg: "Both players need the same game file. Load the same ROM set and try again." });
      return;
    }
    room.started = true;
    this.broadcast(room, {
      t: "start",
      hash: players[0].hash,
      driver: players[0].driver,
      players: players.map((p) => ({ id: p.id, name: p.name, role: p.role })),
    });
  }

  broadcast(room, payload, exceptId) {
    for (const id of [...room.players.keys(), ...room.spectators.keys()]) {
      if (id === exceptId) continue;
      const sock = this.sockets.get(id);
      if (sock) send(sock.ws, payload);
    }
  }

  leave(client) {
    if (!client.room) return;
    const room = this.rooms.get(client.room);
    client.room = null;
    if (!room) return;
    room.players.delete(client.id);
    room.spectators.delete(client.id);
    this.broadcast(room, { t: "bye", id: client.id });
    if (room.players.size + room.spectators.size === 0) this.rooms.delete(room.code);
  }

  drop(client) {
    if (this.sockets.get(client.id) !== client) return;
    this.leave(client);
    this.sockets.delete(client.id);
  }

  closeAll() {
    for (const client of this.sockets.values()) {
      try { client.ws.close(); } catch { /* ignore */ }
    }
    this.sockets.clear();
    this.rooms.clear();
  }
}
