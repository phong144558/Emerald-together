import { MgbaCore, instantiateMgbaWasm } from "@nostplay/mgba-core";
import { EWRAM_BASE, MGBA_EWRAM_OFFSET, SavestateMemory } from "../emerald/memory";
import { MAILBOX_ADDR, MAILBOX_SIZE } from "../emerald/mailbox";

export class MgbaHost {
  readonly memory = new SavestateMemory();
  private core: MgbaCore | null = null;
  private audioCtx: AudioContext | null = null;
  private nextAudioTime = 0;
  running = false;

  constructor(private canvas: HTMLCanvasElement) {}

  async boot(): Promise<void> {
    const wasmUrl = new URL("/mgba/mgba.wasm", window.location.origin);
    const bytes = await fetch(wasmUrl).then((res) => {
      if (!res.ok) throw new Error("Could not load the mGBA WebAssembly core.");
      return res.arrayBuffer();
    });
    this.core = new MgbaCore({
      instantiate: (imports) => instantiateMgbaWasm(bytes, imports),
    });
    await this.core.initialize();
  }

  loadRom(rom: Uint8Array, save: Uint8Array | null): void {
    if (!this.core) throw new Error("Emulator is not ready.");
    this.core.loadRom(rom);
    if (save && save.byteLength > 0) {
      try {
        this.core.loadBatterySave(save);
      } catch (err) {
        console.warn("Save file was not accepted by the core", err);
      }
    }
    this.running = true;
  }

  frame(inputMask: number): void {
    if (!this.core || !this.running) return;
    const result = this.core.runFrame(inputMask);
    this.blit();
    this.playAudio(result.audioSampleRate);
  }

  snapshotMemory(): boolean {
    if (!this.core || !this.running) return false;
    try {
      return this.memory.loadState(this.core.saveState());
    } catch {
      return false;
    }
  }

  /** Read the mailbox from a fresh savestate. */
  readMailbox(): Uint8Array | null {
    if (!this.core || !this.running) return null;
    try {
      const state = this.core.saveState();
      this.memory.loadState(state);
      const start = MGBA_EWRAM_OFFSET + (MAILBOX_ADDR - EWRAM_BASE);
      return state.slice(start, start + MAILBOX_SIZE);
    } catch {
      return null;
    }
  }

  /**
   * Write mailbox bytes by patching the current savestate and restoring it.
   * The packaged mGBA core has no bus-write export; restore is the write path.
   * Only the mailbox window is changed. The game reads those bytes on the next frame.
   */
  writeMailbox(mutator: (block: Uint8Array) => void): boolean {
    if (!this.core || !this.running) return false;
    try {
      const state = this.core.saveState();
      const start = MGBA_EWRAM_OFFSET + (MAILBOX_ADDR - EWRAM_BASE);
      const block = state.slice(start, start + MAILBOX_SIZE);
      mutator(block);
      state.set(block, start);
      this.core.loadState(state);
      return true;
    } catch {
      return false;
    }
  }

  batterySave(): Uint8Array | null {
    if (!this.core || !this.running) return null;
    return this.core.getBatterySave();
  }

  loadSave(save: Uint8Array): void {
    if (!this.core) return;
    this.core.loadBatterySave(save);
  }

  private blit(): void {
    if (!this.core) return;
    const src = this.core.getFrameBuffer();
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    if (this.canvas.width !== 240) this.canvas.width = 240;
    if (this.canvas.height !== 160) this.canvas.height = 160;
    const image = ctx.createImageData(240, 160);
    for (let i = 0, p = 0; i < 240 * 160; i++, p += 2) {
      const pix = src[p] | (src[p + 1] << 8);
      const r = (pix & 0x1f) << 3;
      const g = ((pix >> 5) & 0x1f) << 3;
      const b = ((pix >> 10) & 0x1f) << 3;
      const o = i * 4;
      image.data[o] = r;
      image.data[o + 1] = g;
      image.data[o + 2] = b;
      image.data[o + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }

  private playAudio(sampleRate: number): void {
    if (!this.core) return;
    const samples = this.core.getAudioSamples();
    if (!samples.length) return;
    if (!this.audioCtx) this.audioCtx = new AudioContext({ sampleRate });
    const ctx = this.audioCtx;
    if (ctx.state === "suspended") void ctx.resume();
    const frames = samples.length / 2;
    const buffer = ctx.createBuffer(2, frames, sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    for (let i = 0; i < frames; i++) {
      left[i] = samples[i * 2] / 32768;
      right[i] = samples[i * 2 + 1] / 32768;
    }
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);
    const now = ctx.currentTime;
    if (this.nextAudioTime < now) this.nextAudioTime = now + 0.02;
    node.start(this.nextAudioTime);
    this.nextAudioTime += buffer.duration;
  }
}
