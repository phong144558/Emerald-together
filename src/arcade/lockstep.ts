import type { ArcadeCore } from "./synthetic";

export interface InputPacket {
  frame: number;
  bits: number;
}

export class LockstepSession {
  frame = 0;
  inputFrame = 0;
  delay: number;
  rollback: boolean;
  desync = false;
  private core: ArcadeCore;
  private slot: 1 | 2;
  private local = new Map<number, number>();
  private remote = new Map<number, number>();
  private predicted = new Map<number, number>();
  private states = new Map<number, Uint8Array>();
  private hashes = new Map<number, string>();

  constructor(core: ArcadeCore, delay = 2, rollback = true, slot: 1 | 2 = 1) {
    this.core = core;
    this.slot = slot;
    this.delay = Math.max(0, Math.min(8, delay));
    this.rollback = rollback;
    this.core.reset();
    this.states.set(0, this.core.saveState());
    for (let frame = 0; frame < this.delay; frame++) {
      this.local.set(frame, 0);
      this.remote.set(frame, 0);
    }
  }

  setDelay(delay: number): void {
    this.delay = Math.max(0, Math.min(8, delay));
  }

  queueLocal(bits: number): InputPacket {
    const frame = this.inputFrame + this.delay;
    this.inputFrame += 1;
    this.local.set(frame, bits & 0xffff);
    return { frame, bits: bits & 0xffff };
  }

  receiveRemote(packet: InputPacket): boolean {
    const bits = packet.bits & 0xffff;
    const previous = this.remote.get(packet.frame);
    this.remote.set(packet.frame, bits);
    if (this.rollback && packet.frame < this.frame && previous !== bits) {
      this.resimulate(packet.frame);
      return true;
    }
    return false;
  }

  canAdvance(): boolean {
    return this.local.has(this.frame) && (this.remote.has(this.frame) || this.rollback);
  }

  advance(): boolean {
    if (!this.local.has(this.frame)) return false;
    const local = this.local.get(this.frame) ?? 0;
    let remote = this.remote.get(this.frame);
    if (remote === undefined) {
      if (!this.rollback) return false;
      remote = this.predicted.get(this.frame - 1) ?? 0;
      this.predicted.set(this.frame, remote);
    }
    if (this.slot === 1) this.core.setInputs(local, remote);
    else this.core.setInputs(remote, local);
    this.core.runFrame();
    this.frame += 1;
    this.states.set(this.frame, this.core.saveState());
    if (this.frame % 30 === 0) this.hashes.set(this.frame, this.core.stateHash());
    this.trim();
    return true;
  }

  hashAt(frame: number): string | undefined {
    return this.hashes.get(frame);
  }

  checkRemoteHash(frame: number, hash: string): boolean {
    const local = this.hashes.get(frame);
    if (!local) return true;
    if (local !== hash) {
      this.desync = true;
      return false;
    }
    return true;
  }

  snapshot(): Uint8Array {
    return this.core.saveState();
  }

  restore(state: Uint8Array): void {
    this.core.loadState(state);
    this.frame = new DataView(state.buffer, state.byteOffset, state.byteLength).getUint32(0);
    this.desync = false;
    this.states.set(this.frame, this.core.saveState());
  }

  private resimulate(from: number): void {
    const saved = this.states.get(from);
    if (!saved) return;
    this.core.loadState(saved);
    const end = this.frame;
    this.frame = from;
    while (this.frame < end) {
      const local = this.local.get(this.frame) ?? 0;
      const remote = this.remote.get(this.frame) ?? this.predicted.get(this.frame) ?? 0;
      if (this.slot === 1) this.core.setInputs(local, remote);
      else this.core.setInputs(remote, local);
      this.core.runFrame();
      this.frame += 1;
      this.states.set(this.frame, this.core.saveState());
    }
  }

  private trim(): void {
    const keep = this.frame - 120;
    for (const frame of this.local.keys()) if (frame < keep) this.local.delete(frame);
    for (const frame of this.remote.keys()) if (frame < keep) this.remote.delete(frame);
    for (const frame of this.states.keys()) if (frame < keep) this.states.delete(frame);
  }
}
