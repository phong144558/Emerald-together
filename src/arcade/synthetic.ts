export interface ArcadeCore {
  reset(): void;
  setInputs(p1: number, p2: number): void;
  runFrame(): void;
  saveState(): Uint8Array;
  loadState(state: Uint8Array): void;
  stateHash(): string;
  draw?(canvas: HTMLCanvasElement): void;
}

const WIDTH = 320;
const HEIGHT = 224;

export class SyntheticCore implements ArcadeCore {
  frame = 0;
  p1x = 80;
  p2x = 240;
  p1hp = 100;
  p2hp = 100;
  p1 = 0;
  p2 = 0;

  reset(): void {
    this.frame = 0;
    this.p1x = 80;
    this.p2x = 240;
    this.p1hp = 100;
    this.p2hp = 100;
    this.p1 = 0;
    this.p2 = 0;
  }

  setInputs(p1: number, p2: number): void {
    this.p1 = p1 & 0xffff;
    this.p2 = p2 & 0xffff;
  }

  runFrame(): void {
    this.p1x = clamp(this.p1x + axis(this.p1), 16, WIDTH - 16);
    this.p2x = clamp(this.p2x + axis(this.p2), 16, WIDTH - 16);
    if ((this.p1 & 16) && Math.abs(this.p1x - this.p2x) < 28) this.p2hp = Math.max(0, this.p2hp - 2);
    if ((this.p2 & 16) && Math.abs(this.p1x - this.p2x) < 28) this.p1hp = Math.max(0, this.p1hp - 2);
    this.frame += 1;
  }

  saveState(): Uint8Array {
    const out = new Uint8Array(28);
    const view = new DataView(out.buffer);
    view.setUint32(0, this.frame);
    view.setInt16(4, this.p1x);
    view.setInt16(6, this.p2x);
    view.setInt16(8, this.p1hp);
    view.setInt16(10, this.p2hp);
    view.setUint16(12, this.p1);
    view.setUint16(14, this.p2);
    return out;
  }

  loadState(state: Uint8Array): void {
    const view = new DataView(state.buffer, state.byteOffset, state.byteLength);
    this.frame = view.getUint32(0);
    this.p1x = view.getInt16(4);
    this.p2x = view.getInt16(6);
    this.p1hp = view.getInt16(8);
    this.p2hp = view.getInt16(10);
    this.p1 = view.getUint16(12);
    this.p2 = view.getUint16(14);
  }

  stateHash(): string {
    const bytes = this.saveState();
    let hash = 2166136261;
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 16777619);
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  draw(canvas: HTMLCanvasElement): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    ctx.fillStyle = "#142018";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = "#d7b15a";
    ctx.fillRect(this.p1x - 12, 140, 24, 48);
    ctx.fillStyle = "#7ec8e3";
    ctx.fillRect(this.p2x - 12, 140, 24, 48);
    ctx.fillStyle = "#f3efe4";
    ctx.fillRect(16, 16, this.p1hp, 8);
    ctx.fillRect(WIDTH - 16 - this.p2hp, 16, this.p2hp, 8);
  }
}

function axis(bits: number): number {
  return ((bits & 8) ? 1 : 0) - ((bits & 4) ? 1 : 0);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
