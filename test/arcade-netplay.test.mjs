import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { autoDelayFrames } from "../src/arcade/bits.ts";
import { LockstepSession } from "../src/arcade/lockstep.ts";
import { SyntheticCore } from "../src/arcade/synthetic.ts";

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

async function openArcade(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/arcade`);
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  await waitFor(ws, (msg) => msg.t === "hello");
  return ws;
}

test("automatic input delay grows with ping and stays in range", () => {
  assert.equal(autoDelayFrames(0), 2);
  assert.equal(autoDelayFrames(20), 3);
  assert.equal(autoDelayFrames(80), 6);
  assert.equal(autoDelayFrames(400), 8);
});

test("lockstep waits for delayed inputs and stays in sync", () => {
  const a = new LockstepSession(new SyntheticCore(), 2, false, 1);
  const b = new LockstepSession(new SyntheticCore(), 2, false, 2);
  for (let i = 0; i < 12; i++) {
    const left = a.queueLocal(i > 3 ? 8 : 0);
    const right = b.queueLocal(i > 3 ? 4 : 0);
    b.receiveRemote(left);
    a.receiveRemote(right);
    if (a.canAdvance()) a.advance();
    if (b.canAdvance()) b.advance();
  }
  assert.equal(a.frame, b.frame);
  assert.equal(a.snapshot().join(","), b.snapshot().join(","));
  assert.ok(a.frame >= 8);
});

test("rollback corrects a late remote input", () => {
  const session = new LockstepSession(new SyntheticCore(), 0, true, 1);
  session.queueLocal(8);
  session.advance();
  const before = session.snapshot();
  session.receiveRemote({ frame: 0, bits: 4 });
  assert.notEqual(session.snapshot().join(","), before.join(","));
});

test("desync detection flags a mismatched state hash", () => {
  const session = new LockstepSession(new SyntheticCore(), 0, false, 1);
  for (let i = 0; i < 30; i++) {
    session.queueLocal(0);
    session.receiveRemote({ frame: i, bits: 0 });
    session.advance();
  }
  const hash = session.hashAt(30);
  assert.ok(hash);
  assert.equal(session.checkRemoteHash(30, hash), true);
  assert.equal(session.checkRemoteHash(30, "ffffffff"), false);
  assert.equal(session.desync, true);
});

test("arcade rooms relay inputs, reject a hash mismatch, and free a seat on leave", async () => {
  const port = 22080 + Math.floor(Math.random() * 800);
  const child = spawn(process.execPath, ["server/index.mjs"], {
    cwd: root,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  try {
    await delay(400);
    const host = await openArcade(port);
    host.send(JSON.stringify({ t: "join", create: true, room: "ARC1", pass: "friends", name: "Host", game: "kof2003" }));
    const hostJoined = await waitFor(host, (msg) => msg.t === "joined");
    assert.equal(hostJoined.role, "p1");
    assert.equal(hostJoined.game, "kof2003");

    const guest = await openArcade(port);
    guest.send(JSON.stringify({ t: "join", create: false, room: "ARC1", pass: "friends", name: "Guest" }));
    const guestJoined = await waitFor(guest, (msg) => msg.t === "joined");
    assert.equal(guestJoined.role, "p2");

    host.send(JSON.stringify({ t: "ready", hash: "aaa", driver: "kof2003" }));
    guest.send(JSON.stringify({ t: "ready", hash: "bbb", driver: "kof2003" }));
    const mismatch = await waitFor(host, (msg) => msg.t === "mismatch");
    assert.match(mismatch.msg, /same game file/);

    host.send(JSON.stringify({ t: "ready", hash: "same", driver: "test" }));
    guest.send(JSON.stringify({ t: "ready", hash: "same", driver: "test" }));
    await waitFor(host, (msg) => msg.t === "start");

    const inputWait = waitFor(guest, (msg) => msg.t === "input");
    host.send(JSON.stringify({ t: "input", frame: 4, bits: 8 }));
    const input = await inputWait;
    assert.equal(input.frame, 4);
    assert.equal(input.bits, 8);

    const byeWait = waitFor(host, (msg) => msg.t === "bye");
    guest.send(JSON.stringify({ t: "leave" }));
    const bye = await byeWait;
    assert.equal(bye.id, guestJoined.id);

    const again = await openArcade(port);
    again.send(JSON.stringify({ t: "join", create: false, room: "ARC1", pass: "friends", name: "Guest" }));
    const rejoined = await waitFor(again, (msg) => msg.t === "joined");
    assert.equal(rejoined.role, "p2");

    host.close();
    again.close();
  } finally {
    child.kill("SIGTERM");
  }
});
