import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer } from "ws";
import { RoomHub, MAX_CONNECTIONS, clientIdFromRequest } from "./rooms.mjs";
import { ArcadeHub } from "./arcade.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");
const port = Number(process.env.PORT || 8080);
const host = process.env.HOST || "0.0.0.0";

const app = express();
app.disable("x-powered-by");

const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

function setIsolation(res) {
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Embedder-Policy", "require-corp");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("Referrer-Policy", "no-referrer");
}

app.use((req, res, next) => {
  setIsolation(res);
  next();
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    connections: hub.connectionCount() + arcade.connectionCount(),
    maxConnections: MAX_CONNECTIONS,
  });
});

app.use(express.static(dist, {
  index: "index.html",
  setHeaders(res) {
    setIsolation(res);
  },
}));

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api") || req.path.startsWith("/ws")) return next();
  res.sendFile(path.join(dist, "index.html"), (err) => {
    if (err) next(err);
  });
});

const server = http.createServer(app);
const hub = new RoomHub();
const arcade = new ArcadeHub();

const wss = new WebSocketServer({
  noServer: true,
  perMessageDeflate: false,
  maxPayload: 16384,
});
const arcadeWss = new WebSocketServer({
  noServer: true,
  perMessageDeflate: false,
  maxPayload: 4 * 1024 * 1024,
});

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url || "/", "http://localhost");
  const arcadePath = url.pathname === "/ws/arcade";
  if (url.pathname !== "/ws" && !arcadePath) {
    socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
    socket.destroy();
    return;
  }
  const total = hub.connectionCount() + arcade.connectionCount();
  const emeraldOk = hub.allowsConnection(clientIdFromRequest(req));
  if (total >= MAX_CONNECTIONS && (arcadePath || !emeraldOk)) {
    const body = "This server allows 4 WebSocket connections. All seats are taken.";
    socket.write(
      "HTTP/1.1 503 Service Unavailable\r\n" +
        "Connection: close\r\n" +
        "Content-Type: text/plain; charset=utf-8\r\n" +
        `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n` +
        body,
    );
    socket.destroy();
    return;
  }
  const serverWs = arcadePath ? arcadeWss : wss;
  serverWs.handleUpgrade(req, socket, head, (ws) => {
    serverWs.emit("connection", ws, req);
  });
});

wss.on("connection", (ws, req) => {
  hub.accept(ws, req);
});
arcadeWss.on("connection", (ws, req) => {
  arcade.accept(ws, req);
});

const heartbeat = setInterval(() => {
  hub.heartbeat();
}, 25000);
heartbeat.unref();

server.listen(port, host, () => {
  console.log(`Emerald Together listening on http://${host}:${port}`);
});

function shutdown() {
  clearInterval(heartbeat);
  hub.closeAll();
  arcade.closeAll();
  server.close(() => process.exit(0));
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
