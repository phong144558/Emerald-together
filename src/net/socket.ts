import type { PresenceSnapshot } from "../emerald/ramReader";

export interface PeerInfo {
  id: string;
  name: string;
  host: boolean;
}

export interface NetHandlers {
  onStatus(text: string): void;
  onJoined(info: { id: string; room: string; host: boolean; peers: PeerInfo[] }): void;
  onPeer(peer: PeerInfo): void;
  onBye(id: string): void;
  onPresence(id: string, presence: PresenceSnapshot): void;
  onError(message: string): void;
}

const SESSION_KEY = "emerald-together-session";

export interface Session {
  room: string;
  pass: string;
  name: string;
  create: boolean;
}

export function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) as Session : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null): void {
  if (!session) sessionStorage.removeItem(SESSION_KEY);
  else sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export class GameSocket {
  private ws: WebSocket | null = null;
  private session: Session | null = null;
  private retry = 0;
  private closedByUser = false;
  private pingTimer = 0;
  selfId = "";

  constructor(private handlers: NetHandlers) {}

  connect(session: Session): void {
    this.session = session;
    this.closedByUser = false;
    saveSession(session);
    this.open();
  }

  disconnect(): void {
    this.closedByUser = true;
    this.session = null;
    saveSession(null);
    window.clearInterval(this.pingTimer);
    this.ws?.close();
    this.ws = null;
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  sendPresence(p: PresenceSnapshot): boolean {
    return this.send({
      t: "p",
      g: p.mapGroup,
      n: p.mapNum,
      x: p.x,
      y: p.y,
      px: p.pixelX,
      py: p.pixelY,
      f: p.facing,
      m: p.movement,
      gd: p.gender,
      sp: p.partySpecies,
      pc: p.partyCount,
      ow: p.inOverworld ? 1 : 0,
      nm: p.name,
    });
  }

  private open(): void {
    if (!this.session) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    this.handlers.onStatus(this.retry ? "Reconnecting…" : "Connecting…");
    ws.addEventListener("open", () => {
      this.retry = 0;
      this.handlers.onStatus("Connected. Joining room…");
      this.send({ t: "join", ...this.session });
      window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.send({ t: "ping" }), 25000);
    });
    ws.addEventListener("message", (event) => this.onMessage(String(event.data)));
    ws.addEventListener("close", () => {
      window.clearInterval(this.pingTimer);
      if (this.closedByUser || !this.session) return;
      this.retry += 1;
      const wait = Math.min(8000, 500 * this.retry);
      this.handlers.onStatus(`Disconnected. Rejoining in ${Math.round(wait / 1000)}s…`);
      window.setTimeout(() => this.open(), wait);
    });
    ws.addEventListener("error", () => {
      this.handlers.onError("WebSocket connection failed. If this is Azure, confirm the app is running and WebSockets are allowed.");
    });
  }

  private onMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return;
    }
    if (msg.t === "joined") {
      this.selfId = String(msg.id || "");
      if (this.session) {
        this.session.room = String(msg.room || this.session.room);
        this.session.create = true;
        saveSession(this.session);
      }
      this.handlers.onJoined({
        id: this.selfId,
        room: String(msg.room || ""),
        host: Boolean(msg.host),
        peers: (msg.peers as PeerInfo[]) || [],
      });
      this.handlers.onStatus(`In room ${String(msg.room || "")}`);
      return;
    }
    if (msg.t === "peer") {
      this.handlers.onPeer({ id: String(msg.id), name: String(msg.name || "Player"), host: Boolean(msg.host) });
      return;
    }
    if (msg.t === "bye") {
      this.handlers.onBye(String(msg.id));
      return;
    }
    if (msg.t === "p") {
      this.handlers.onPresence(String(msg.id), {
        inOverworld: Number(msg.ow) === 1,
        mapGroup: Number(msg.g),
        mapNum: Number(msg.n),
        x: Number(msg.x),
        y: Number(msg.y),
        pixelX: Number(msg.px),
        pixelY: Number(msg.py),
        facing: Number(msg.f),
        movement: Number(msg.m),
        name: String(msg.nm || ""),
        gender: Number(msg.gd),
        partySpecies: Number(msg.sp),
        partyCount: Number(msg.pc),
        cameraPixelX: 0,
        cameraPixelY: 0,
        fieldCameraX: 0,
        fieldCameraY: 0,
      });
      return;
    }
    if (msg.t === "err") {
      const message = String(msg.msg || "Server error");
      if (msg.code === "missing" && this.session && !this.session.create) {
        this.handlers.onStatus(message + " Retrying…");
        window.setTimeout(() => this.send({ t: "join", ...this.session }), 1000);
        return;
      }
      this.handlers.onError(message);
    }
  }

  private send(payload: unknown): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }
}
