import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function waitFor(ws, predicate, timeout = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), timeout);
    const onMessage = (data) => {
      const msg = JSON.parse(String(data));
      if (predicate(msg)) {
        clearTimeout(timer);
        ws.off("message", onMessage);
        resolve(msg);
      }
    };
    ws.on("message", onMessage);
  });
}

async function open(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  await waitFor(ws, (msg) => msg.t === "hello");
  return ws;
}

test("relay joins a room, rejects a bad passphrase, and forwards presence", async () => {
  const port = 18080 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ["server/index.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await delay(400);
    const health = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(health.status, 200);
    assert.equal(health.headers.get("cross-origin-opener-policy"), "same-origin");
    assert.equal(health.headers.get("cross-origin-embedder-policy"), "require-corp");
    const csp = health.headers.get("content-security-policy") || "";
    assert.match(csp, /default-src 'self'/);
    assert.match(csp, /connect-src 'self'/);
    assert.match(csp, /wasm-unsafe-eval/);
    assert.doesNotMatch(csp, /https?:/);

    const host = await open(port);
    host.send(JSON.stringify({ t: "join", create: true, room: "TEST01", pass: "friends", name: "Host" }));
    const joined = await waitFor(host, (msg) => msg.t === "joined");
    assert.equal(joined.bossExtra, false);
    assert.equal(joined.room, "TEST01");

    const guest = await open(port);
    guest.send(JSON.stringify({ t: "join", create: false, room: "TEST01", pass: "nope", name: "Guest" }));
    const denied = await waitFor(guest, (msg) => msg.t === "err");
    assert.equal(denied.code, "pass");

    guest.send(JSON.stringify({ t: "join", create: false, room: "TEST01", pass: "friends", name: "Guest" }));
    const guestJoined = await waitFor(guest, (msg) => msg.t === "joined");
    assert.equal(guestJoined.bossExtra, false);

    const presenceWait = waitFor(guest, (msg) => msg.t === "p");
    host.send(JSON.stringify({
      t: "p", g: 0, n: 9, x: 12, y: 8, px: 192, py: 128, f: 1, m: 2, gd: 0, sp: 252, pc: 1, ow: 1, nm: "BRENDAN",
    }));
    const presence = await presenceWait;
    assert.equal(presence.x, 12);
    assert.equal(presence.nm, "BRENDAN");
    assert.equal(presence.id, joined.id);

    const mailboxWait = waitFor(guest, (msg) => msg.t === "m");
    host.send(JSON.stringify({
      t: "m", g: 0, n: 16, x: 8, y: 15, f: 1, gd: 0, ib: 0, ow: 1, pc: 1,
      nm: "QkVOREFO", party: "", ph: 1, role: 1, seed: 7, turn: 0, wild: "", ch: "",
      busy: 1, kind: 1, tid: 265,
    }));
    const mailbox = await mailboxWait;
    assert.equal(mailbox.x, 8);
    assert.equal(mailbox.n, 16);
    assert.equal(mailbox.id, joined.id);
    assert.equal(mailbox.busy, 1);
    assert.equal(mailbox.kind, 1);
    assert.equal(mailbox.tid, 265);
    assert.equal(mailbox.role, 1);

    host.close();
    guest.close();
  } finally {
    child.kill("SIGTERM");
  }
});

test("rapid rejoins from the same client leave exactly one player", async () => {
  const port = 20080 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ["server/index.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await delay(400);
    const host = await open(port);
    host.send(JSON.stringify({ t: "join", create: true, room: "DEDUP1", pass: "friends", name: "Host" }));
    await waitFor(host, (msg) => msg.t === "joined");

    const client = "aabbccddeeff00112233445566778899";
    const guests = [];
    let joined = null;
    for (let i = 0; i < 4; i++) {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?client=${client}`);
      guests.push(ws);
      const joinedWait = waitFor(ws, (msg) => msg.t === "joined");
      await new Promise((resolve, reject) => {
        ws.once("open", resolve);
        ws.once("error", reject);
      });
      ws.send(JSON.stringify({ t: "join", create: false, room: "DEDUP1", pass: "friends", name: "Lodai", client }));
      joined = await joinedWait;
    }
    assert.equal(joined.peers.filter((peer) => peer.name === "Lodai").length, 1);
    assert.equal(joined.peers.length, 2);

    await delay(200);
    const health = await fetch(`http://127.0.0.1:${port}/api/health`);
    const body = await health.json();
    assert.equal(body.connections, 2);

    const openGuests = guests.filter((ws) => ws.readyState === WebSocket.OPEN);
    assert.equal(openGuests.length, 1);

    host.close();
    for (const ws of guests) ws.close();
  } finally {
    child.kill("SIGTERM");
  }
});

test("fifth websocket is rejected and binary payloads are refused", async () => {
  const port = 19080 + Math.floor(Math.random() * 1000);
  const child = spawn(process.execPath, ["server/index.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await delay(400);
    const sockets = [];
    for (let i = 0; i < 4; i++) sockets.push(await open(port));
    const fifth = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const failed = await new Promise((resolve) => {
      fifth.once("unexpected-response", (_req, res) => resolve(res.statusCode));
      fifth.once("error", () => resolve("error"));
      fifth.once("open", () => resolve("open"));
    });
    assert.equal(failed, 503);

    const rom = Buffer.alloc(1024, 7);
    sockets[0].send(rom);
    const refused = await waitFor(sockets[0], (msg) => msg.t === "err");
    assert.equal(refused.code, "binary");

    const huge = await fetch(`http://127.0.0.1:${port}/api/health`, {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: Buffer.alloc(4096, 1),
    });
    assert.notEqual(huge.status, 200);

    for (const ws of sockets) ws.close();
  } finally {
    child.kill("SIGTERM");
  }
});
