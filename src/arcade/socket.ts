export interface ArcadeHandlers {
  onJoined(info: { id: string; room: string; role: string; game: string; players: { id: string; name: string; role: string }[] }): void;
  onPeer(peer: { id: string; name: string; role: string }): void;
  onBye(id: string): void;
  onStart(info: { hash: string; driver: string }): void;
  onMismatch(message: string): void;
  onInput(id: string, frame: number, bits: number): void;
  onHash(id: string, frame: number, hash: string): void;
  onState(id: string, frame: number, data: string): void;
  onRematch(id: string): void;
  onError(message: string): void;
  onPing(ms: number): void;
}

export class ArcadeSocket {
  private ws: WebSocket | null = null;
  private pingTimer = 0;
  selfId = "";

  constructor(private handlers: ArcadeHandlers) {}

  connect(): void {
    if (this.ws) return;
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws/arcade`);
    this.ws = ws;
    ws.addEventListener("open", () => {
      this.pingTimer = window.setInterval(() => this.send({ t: "ping", at: Date.now() }), 2000);
      this.send({ t: "ping", at: Date.now() });
    });
    ws.addEventListener("message", (event) => this.onMessage(String(event.data)));
    ws.addEventListener("close", () => {
      window.clearInterval(this.pingTimer);
      this.ws = null;
    });
  }

  join(payload: { create: boolean; room: string; pass: string; name: string; spectate?: boolean; game?: string }): void {
    this.connect();
    const sendJoin = () => this.send({ t: "join", ...payload });
    if (this.ws?.readyState === WebSocket.OPEN) sendJoin();
    else this.ws?.addEventListener("open", sendJoin, { once: true });
  }

  ready(hash: string, driver: string): void {
    this.send({ t: "ready", hash, driver });
  }

  input(frame: number, bits: number): void {
    this.send({ t: "input", frame, bits });
  }

  hash(frame: number, hash: string): void {
    this.send({ t: "hash", frame, hash });
  }

  state(frame: number, data: string): void {
    this.send({ t: "state", frame, data });
  }

  rematch(): void {
    this.send({ t: "rematch" });
  }

  leave(): void {
    this.send({ t: "leave" });
    this.ws?.close();
    this.ws = null;
  }

  private onMessage(raw: string): void {
    let msg: Record<string, unknown>;
    try { msg = JSON.parse(raw) as Record<string, unknown>; } catch { return; }
    if (msg.t === "pong") {
      const echo = Number(msg.echo) || 0;
      if (echo) this.handlers.onPing(Math.max(0, Date.now() - echo));
      return;
    }
    if (msg.t === "joined") {
      this.selfId = String(msg.id || "");
      this.handlers.onJoined({
        id: this.selfId,
        room: String(msg.room || ""),
        role: String(msg.role || "player"),
        game: String(msg.game || ""),
        players: (msg.players as { id: string; name: string; role: string }[]) || [],
      });
      return;
    }
    if (msg.t === "peer") {
      this.handlers.onPeer({ id: String(msg.id), name: String(msg.name || "Player"), role: String(msg.role || "player") });
      return;
    }
    if (msg.t === "bye") return this.handlers.onBye(String(msg.id));
    if (msg.t === "start") return this.handlers.onStart({ hash: String(msg.hash || ""), driver: String(msg.driver || "") });
    if (msg.t === "mismatch") return this.handlers.onMismatch(String(msg.msg || "Both players need the same game file."));
    if (msg.t === "input") return this.handlers.onInput(String(msg.id), Number(msg.frame) || 0, Number(msg.bits) || 0);
    if (msg.t === "hash") return this.handlers.onHash(String(msg.id), Number(msg.frame) || 0, String(msg.hash || ""));
    if (msg.t === "state") return this.handlers.onState(String(msg.id), Number(msg.frame) || 0, String(msg.data || ""));
    if (msg.t === "rematch") return this.handlers.onRematch(String(msg.id));
    if (msg.t === "err") this.handlers.onError(String(msg.msg || "Something went wrong. Try again."));
  }

  private send(payload: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(payload));
  }
}
