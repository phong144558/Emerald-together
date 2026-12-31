import type { PresenceSnapshot } from "../emerald/ramReader";
import { base64ToBytes, bytesToBase64, CHOICE_BYTES, PARTY_BYTES, TRADE_MON_BYTES, TRAINER_FLAG_BYTES, WILD_BYTES, tokenFor, type PeerMailbox } from "../emerald/mailbox";

export interface PeerInfo {
  id: string;
  name: string;
  host: boolean;
}

export interface MailboxMessage {
  mapGroup: number;
  mapNum: number;
  x: number;
  y: number;
  facing: number;
  gender: number;
  inBattle: boolean;
  inOverworld: boolean;
  partyCount: number;
  nameBytes: Uint8Array;
  party: Uint8Array | null;
  phase: number;
  role: number;
  seed: number;
  turn: number;
  wild: Uint8Array | null;
  choice: Uint8Array | null;
  busy: boolean;
  battleKind: number;
  trainerId: number;
  partnerToken: number;
  socialSeq: number;
  socialAction: number;
  socialTarget: number;
  socialState: number;
  tradeSlot: number;
  tradeReady: number;
  tradeConfirm: number;
  followRole: number;
  friendlyBattle: number;
  storyBadges: number;
  tradeMon: Uint8Array;
  trainerFlags: Uint8Array;
}

export interface NetHandlers {
  onStatus(text: string): void;
  onJoined(info: { id: string; room: string; host: boolean; peers: PeerInfo[]; bossExtra: boolean }): void;
  onPeer(peer: PeerInfo): void;
  onBye(id: string): void;
  onPresence(id: string, presence: PresenceSnapshot): void;
  onMailbox(id: string, message: MailboxMessage): void;
  onError(message: string): void;
}

const SESSION_KEY = "emerald-together-session";
const CLIENT_KEY = "emerald-together-client";

export function clientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_KEY) || "";
    if (/^[a-f0-9]{32}$/.test(existing)) return existing;
  } catch {
    /* private mode still gets a per-page id below */
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const id = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(CLIENT_KEY, id);
  } catch {
    /* ignore */
  }
  return id;
}

export interface Session {
  room: string;
  pass: string;
  name: string;
  create: boolean;
  bossExtra?: boolean;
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

export function socketUrl(): string {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  return `${proto}://${location.host}/ws?client=${encodeURIComponent(clientId())}`;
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
    this.session = { ...session, client: clientId() } as Session & { client: string };
    this.closedByUser = false;
    saveSession(session);
    if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) {
      if (this.ws.readyState === WebSocket.OPEN) this.sendJoin();
      return;
    }
    this.open();
  }

  leave(): void {
    this.send({ t: "leave" });
    this.disconnect();
  }

  disconnect(): void {
    this.closedByUser = true;
    this.session = null;
    this.retry = 0;
    this.selfId = "";
    saveSession(null);
    window.clearInterval(this.pingTimer);
    const ws = this.ws;
    this.ws = null;
    ws?.close();
  }

  get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  get active(): boolean {
    const state = this.ws?.readyState;
    return state === WebSocket.CONNECTING || state === WebSocket.OPEN;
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

  sendMailbox(message: MailboxMessage): boolean {
    return this.send({
      t: "m",
      g: message.mapGroup,
      n: message.mapNum,
      x: message.x,
      y: message.y,
      f: message.facing,
      gd: message.gender,
      ib: message.inBattle ? 1 : 0,
      ow: message.inOverworld ? 1 : 0,
      pc: message.partyCount,
      nm: bytesToBase64(message.nameBytes),
      party: message.party ? bytesToBase64(message.party) : "",
      ph: message.phase,
      role: message.role,
      seed: message.seed >>> 0,
      turn: message.turn,
      wild: message.wild ? bytesToBase64(message.wild) : "",
      ch: message.choice ? bytesToBase64(message.choice) : "",
      busy: message.busy ? 1 : 0,
      kind: message.battleKind,
      tid: message.trainerId,
      pt: message.partnerToken,
      sq: message.socialSeq,
      sa: message.socialAction,
      st: message.socialTarget,
      ss: message.socialState,
      ts: message.tradeSlot,
      tr: message.tradeReady,
      tc: message.tradeConfirm,
      fr: message.followRole,
      fb: message.friendlyBattle,
      sb: message.storyBadges,
      tm: bytesToBase64(message.tradeMon),
      tf: bytesToBase64(message.trainerFlags),
    });
  }

  private sendJoin(): void {
    if (!this.session) return;
    this.send({ t: "join", ...this.session, client: clientId() });
  }

  private open(): void {
    if (!this.session) return;
    if (this.ws && (this.ws.readyState === WebSocket.CONNECTING || this.ws.readyState === WebSocket.OPEN)) return;
    const ws = new WebSocket(socketUrl());
    this.ws = ws;
    this.handlers.onStatus(this.retry ? "Reconnecting..." : "Connecting...");
    ws.addEventListener("open", () => {
      if (this.ws !== ws) return;
      this.retry = 0;
      this.handlers.onStatus("Connecting...");
      this.sendJoin();
      window.clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.send({ t: "ping" }), 25000);
    });
    ws.addEventListener("message", (event) => {
      if (this.ws !== ws) return;
      this.onMessage(String(event.data));
    });
    ws.addEventListener("close", () => {
      if (this.ws !== ws) return;
      window.clearInterval(this.pingTimer);
      this.ws = null;
      if (this.closedByUser || !this.session) return;
      this.retry += 1;
      const wait = Math.min(8000, 500 * this.retry);
      this.handlers.onStatus("Reconnecting...");
      window.setTimeout(() => this.open(), wait);
    });
    ws.addEventListener("error", () => {
      if (this.closedByUser || this.ws !== ws) return;
      this.handlers.onError("Could not connect. Check that the game is still running, then try again.");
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
        bossExtra: Boolean(msg.bossExtra),
      });
      this.handlers.onStatus("Connected");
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
    if (msg.t === "m") {
      const nameBytes = base64ToBytes(String(msg.nm || ""), 8) ?? new Uint8Array(8);
      this.handlers.onMailbox(String(msg.id), {
        mapGroup: Number(msg.g) || 0,
        mapNum: Number(msg.n) || 0,
        x: Number(msg.x) || 0,
        y: Number(msg.y) || 0,
        facing: Number(msg.f) || 0,
        gender: Number(msg.gd) || 0,
        inBattle: Number(msg.ib) === 1,
        inOverworld: Number(msg.ow) === 1,
        partyCount: Number(msg.pc) || 0,
        nameBytes,
        party: msg.party ? base64ToBytes(String(msg.party), PARTY_BYTES) : null,
        phase: Number(msg.ph) || 0,
        role: Number(msg.role) || 0,
        seed: Number(msg.seed) >>> 0,
        turn: Number(msg.turn) || 0,
        wild: msg.wild ? base64ToBytes(String(msg.wild), WILD_BYTES) : null,
        choice: msg.ch ? base64ToBytes(String(msg.ch), CHOICE_BYTES) : null,
        busy: Number(msg.busy) === 1,
        battleKind: Number(msg.kind) || 0,
        trainerId: Number(msg.tid) || 0,
        partnerToken: Number(msg.pt) || 0,
        socialSeq: Number(msg.sq) || 0,
        socialAction: Number(msg.sa) || 0,
        socialTarget: Number(msg.st) || 0,
        socialState: Number(msg.ss) || 0,
        tradeSlot: Number(msg.ts) || 0,
        tradeReady: Number(msg.tr) || 0,
        tradeConfirm: Number(msg.tc) || 0,
        followRole: Number(msg.fr) || 0,
        friendlyBattle: Number(msg.fb) || 0,
        storyBadges: Number(msg.sb) || 0,
        tradeMon: base64ToBytes(String(msg.tm || ""), TRADE_MON_BYTES) ?? new Uint8Array(TRADE_MON_BYTES),
        trainerFlags: base64ToBytes(String(msg.tf || ""), TRAINER_FLAG_BYTES) ?? new Uint8Array(TRAINER_FLAG_BYTES),
      });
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
      const message = String(msg.msg || "Something went wrong. Try again.");
      if (msg.code === "missing" && this.session && !this.session.create) {
        this.handlers.onStatus("Reconnecting...");
        window.setTimeout(() => this.sendJoin(), 1000);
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

export function peerFromMailbox(id: string, message: MailboxMessage): PeerMailbox {
  return { id, token: tokenFor(id), ...message };
}
