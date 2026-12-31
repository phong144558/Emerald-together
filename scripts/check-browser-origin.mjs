import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 18080 + Math.floor(Math.random() * 400);
const debugPort = 19222 + Math.floor(Math.random() * 200);
const chrome = process.env.CHROME_PATH || "/usr/bin/google-chrome";

if (!fs.existsSync(path.join(root, "dist", "index.html"))) {
  console.error("dist/ is missing. Run npm run build first.");
  process.exit(1);
}
if (!fs.existsSync(chrome)) {
  console.error("Chrome is required for the same-origin browser check.");
  process.exit(1);
}

const server = spawn(process.execPath, ["server/index.mjs"], {
  cwd: root,
  env: { ...process.env, PORT: String(port) },
  stdio: ["ignore", "pipe", "pipe"],
});

const userData = fs.mkdtempSync("/tmp/hoenn-chrome-");
const browser = spawn(chrome, [
  "--headless=new",
  "--disable-gpu",
  "--no-first-run",
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${userData}`,
  "about:blank",
], { stdio: ["ignore", "pipe", "pipe"] });

function shutdown(code) {
  browser.kill("SIGKILL");
  server.kill("SIGTERM");
  process.exit(code);
}

try {
  await delay(600);
  const version = await fetch(`http://127.0.0.1:${debugPort}/json/version`).then((res) => res.json());
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve);
    ws.addEventListener("error", reject);
  });

  let nextId = 0;
  const pending = new Map();
  const requests = [];
  ws.addEventListener("message", (event) => {
    const msg = JSON.parse(String(event.data));
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
    if (msg.method === "Network.requestWillBeSent") {
      requests.push(msg.params.request.url);
    }
  });
  function send(method, params = {}) {
    const id = ++nextId;
    ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve) => pending.set(id, resolve));
  }

  const targets = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((res) => res.json());
  const page = targets.find((item) => item.type === "page") || targets[0];
  const pageWs = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    pageWs.addEventListener("open", resolve);
    pageWs.addEventListener("error", reject);
  });
  const pagePending = new Map();
  let pageId = 0;
  pageWs.addEventListener("message", (event) => {
    const msg = JSON.parse(String(event.data));
    if (msg.id && pagePending.has(msg.id)) {
      pagePending.get(msg.id)(msg);
      pagePending.delete(msg.id);
    }
    if (msg.method === "Network.requestWillBeSent") requests.push(msg.params.request.url);
  });
  function pageSend(method, params = {}) {
    const id = ++pageId;
    pageWs.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve) => pagePending.set(id, resolve));
  }

  await pageSend("Network.enable");
  await pageSend("Page.enable");
  const pageUrl = `http://127.0.0.1:${port}/`;
  await pageSend("Page.navigate", { url: pageUrl });
  await delay(2500);

  const origin = new URL(pageUrl).origin;
  const external = requests.filter((url) => {
    if (url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("about:")) return false;
    try {
      return new URL(url).origin !== origin;
    } catch {
      return true;
    }
  });
  if (!requests.some((url) => url.startsWith(origin))) {
    console.error("Browser check saw no same-origin requests.", requests);
    shutdown(1);
  }
  if (external.length) {
    console.error("Browser requested a non-same-origin URL:\n" + external.join("\n"));
    shutdown(1);
  }
  const health = await fetch(`${origin}/api/health`);
  const csp = health.headers.get("content-security-policy") || "";
  if (!csp.includes("default-src 'self'") || !csp.includes("connect-src 'self'")) {
    console.error("Missing same-origin Content-Security-Policy.");
    shutdown(1);
  }
  console.log(`Browser stayed on ${origin}. Requests: ${requests.length}.`);
  pageWs.close();
  ws.close();
  shutdown(0);
} catch (err) {
  console.error(err);
  shutdown(1);
}
