import crypto from "node:crypto";

export const MAX_CONNECTIONS = 4;
export const MAX_PLAYERS_PER_ROOM = 4;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function now() {
  return Date.now();
}

function makeCode() {
  let code = "";
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

function makeId() {
  return crypto.randomBytes(8).toString("hex");
}

function send(ws, payload) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
}

function safeText(value, max) {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max);
}

export class RoomHub {
  constructor() {
    this.rooms = new Map();
    this.sockets = new Map();
  }

  connectionCount() {
    return this.sockets.size;
  }

  accept(ws) {
    if (this.sockets.size >= MAX_CONNECTIONS) {
      send(ws, { t: "err", code: "full", msg: "This server allows 4 connections. All seats are taken." });
      ws.close(4000, "full");
      return;
    }
    const id = makeId();
    const client = { id, ws, room: null, alive: true, joined: false };
    this.sockets.set(id, client);
    ws.isAlive = true;
    ws.on("pong", () => {
      client.alive = true;
      ws.isAlive = true;
    });
    ws.on("message", (data, isBinary) => this.onMessage(client, data, isBinary));
    ws.on("close", () => this.drop(client));
    ws.on("error", () => this.drop(client));
    send(ws, { t: "hello", id, max: MAX_CONNECTIONS });
  }

  onMessage(client, data, isBinary) {
    if (isBinary) {
      send(client.ws, { t: "err", code: "binary", msg: "Binary messages are not accepted." });
      return;
    }
    const text = typeof data === "string" ? data : data.toString("utf8");
    if (text.length > 12000) {
      send(client.ws, { t: "err", code: "too_large", msg: "Message too large." });
      return;
    }
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      send(client.ws, { t: "err", code: "bad_json", msg: "Messages must be JSON." });
      return;
    }
    if (!msg || typeof msg !== "object") return;
    if (msg.t === "ping") {
      send(client.ws, { t: "pong", at: now() });
      return;
    }
    if (msg.t === "join") {
      this.join(client, msg);
      return;
    }
    if (msg.t === "p") {
      this.relayPresence(client, msg);
      return;
    }
    if (msg.t === "m") {
      this.relayMailbox(client, msg);
      return;
    }
    if (msg.t === "leave") {
      this.leaveRoom(client);
      send(client.ws, { t: "left" });
    }
  }

  join(client, msg) {
    const pass = safeText(msg.pass, 64);
    const name = safeText(msg.name, 16) || "Player";
    const create = Boolean(msg.create);
    let code = safeText(msg.room, 8).toUpperCase();
    if (!pass) {
      send(client.ws, { t: "err", code: "pass", msg: "A room passphrase is required." });
      return;
    }
    this.leaveRoom(client);

    let room = code ? this.rooms.get(code) : null;
    if (!room && create) {
      if (!code) {
        do code = makeCode();
        while (this.rooms.has(code));
      }
      if (!/^[A-Z0-9]{4,8}$/.test(code)) {
        send(client.ws, { t: "err", code: "code", msg: "Room codes are 4-8 letters or digits." });
        return;
      }
      room = {
        code,
        pass,
        hostId: client.id,
        players: new Map(),
        touched: now(),
        bossExtra: Boolean(msg.bossExtra),
      };
      this.rooms.set(code, room);
    }
    if (!room) {
      send(client.ws, { t: "err", code: "missing", msg: "Room not found. The host may still be reconnecting." });
      return;
    }
    if (room.pass !== pass) {
      send(client.ws, { t: "err", code: "pass", msg: "Wrong passphrase." });
      return;
    }
    if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
      send(client.ws, { t: "err", code: "room_full", msg: "That room already has 4 players." });
      return;
    }
    room.players.set(client.id, { id: client.id, name, presence: null, mailbox: null });
    room.touched = now();
    if (!room.players.has(room.hostId)) room.hostId = client.id;
    client.room = room.code;
    client.joined = true;

    const peers = [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      host: p.id === room.hostId,
    }));
    send(client.ws, {
      t: "joined",
      id: client.id,
      room: room.code,
      host: room.hostId === client.id,
      peers,
      bossExtra: Boolean(room.bossExtra),
    });
    this.broadcast(room, { t: "peer", id: client.id, name, host: room.hostId === client.id }, client.id);
    for (const peer of room.players.values()) {
      if (peer.id !== client.id && peer.presence) {
        send(client.ws, { t: "p", id: peer.id, ...peer.presence });
      }
      if (peer.id !== client.id && peer.mailbox) {
        send(client.ws, { t: "m", id: peer.id, ...peer.mailbox });
      }
    }
  }

  relayPresence(client, msg) {
    if (!client.room) return;
    const room = this.rooms.get(client.room);
    if (!room) return;
    const player = room.players.get(client.id);
    if (!player) return;
    const presence = compactPresence(msg);
    if (!presence) return;
    player.presence = presence;
    room.touched = now();
    this.broadcast(room, { t: "p", id: client.id, ...presence }, client.id);
  }

  relayMailbox(client, msg) {
    if (!client.room) return;
    const room = this.rooms.get(client.room);
    if (!room) return;
    const player = room.players.get(client.id);
    if (!player) return;
    const mailbox = compactMailbox(msg);
    if (!mailbox) return;
    player.mailbox = mailbox;
    room.touched = now();
    this.broadcast(room, { t: "m", id: client.id, ...mailbox }, client.id);
  }

  broadcast(room, payload, exceptId) {
    for (const peer of room.players.values()) {
      if (peer.id === exceptId) continue;
      const sock = this.sockets.get(peer.id);
      if (sock) send(sock.ws, payload);
    }
  }

  leaveRoom(client) {
    if (!client.room) return;
    const room = this.rooms.get(client.room);
    client.room = null;
    client.joined = false;
    if (!room) return;
    room.players.delete(client.id);
    this.broadcast(room, { t: "bye", id: client.id });
    if (room.players.size === 0) {
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === client.id) {
      room.hostId = room.players.keys().next().value;
      const host = room.players.get(room.hostId);
      this.broadcast(room, { t: "host", id: room.hostId, name: host?.name || "" });
    }
  }

  drop(client) {
    if (!this.sockets.has(client.id)) return;
    this.leaveRoom(client);
    this.sockets.delete(client.id);
  }

  heartbeat() {
    const cutoff = now() - ROOM_TTL_MS;
    for (const [code, room] of this.rooms) {
      if (room.touched < cutoff && room.players.size === 0) this.rooms.delete(code);
    }
    for (const client of this.sockets.values()) {
      if (!client.alive) {
        client.ws.terminate();
        this.drop(client);
        continue;
      }
      client.alive = false;
      try {
        client.ws.ping();
      } catch {
        client.ws.terminate();
        this.drop(client);
      }
    }
  }

  closeAll() {
    for (const client of this.sockets.values()) {
      try { client.ws.close(); } catch { /* ignore */ }
    }
    this.sockets.clear();
    this.rooms.clear();
  }
}

function compactPresence(msg) {
  const nums = ["g", "n", "x", "y", "f", "m", "gd", "sp", "pc", "ow", "px", "py"];
  const out = {};
  for (const key of nums) {
    const value = Number(msg[key]);
    if (!Number.isFinite(value)) return null;
    out[key] = Math.trunc(value);
  }
  out.nm = safeText(msg.nm, 12);
  return out;
}

function compactMailbox(msg) {
  const nums = ["g", "n", "x", "y", "f", "gd", "ib", "ow", "pc", "ph", "role", "seed", "turn"];
  const out = {};
  for (const key of nums) {
    const value = Number(msg[key]);
    if (!Number.isFinite(value)) return null;
    out[key] = Math.trunc(value);
  }
  out.nm = safeText(msg.nm, 16);
  out.party = safeText(msg.party, 900);
  out.wild = safeText(msg.wild, 320);
  out.ch = safeText(msg.ch, 24);
  out.busy = Number(msg.busy) === 1 ? 1 : 0;
  out.kind = Number.isFinite(Number(msg.kind)) ? Math.trunc(Number(msg.kind)) : 0;
  out.tid = Number.isFinite(Number(msg.tid)) ? Math.trunc(Number(msg.tid)) : 0;
  return out;
}
