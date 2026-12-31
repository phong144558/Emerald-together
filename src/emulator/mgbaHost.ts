import { MgbaCore, instantiateMgbaWasm } from "@nostplay/mgba-core";
import { EWRAM_BASE, EWRAM_SIZE, MGBA_EWRAM_OFFSET, SavestateMemory } from "../emerald/memory";
import { MAILBOX_ADDR, MAILBOX_SIZE } from "../emerald/mailbox";
import { rgb565ToRgb } from "./rgb565";

const MAILBOX_EWRAM_OFFSET = MAILBOX_ADDR - EWRAM_BASE;
const PROBE_OFFSET = MAILBOX_EWRAM_OFFSET + 0x60f;

export class MgbaHost {
  readonly memory = new SavestateMemory();
  private core: MgbaCore | null = null;
  private audioCtx: AudioContext | null = null;
  private nextAudioTime = 0;
  private ewramBase = -1;
  private ewramBuffer: ArrayBuffer | null = null;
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
    this.ewramBase = -1;
    this.ewramBuffer = null;
  }

  frame(inputMask: number, present = true, audio = true): void {
    if (!this.core || !this.running) return;
    const result = this.core.runFrame(inputMask);
    if (present) this.blit();
    // Above 1x, drop audio instead of queueing sped-up samples that crackle.
    this.playAudio(result.audioSampleRate, audio);
  }

  snapshotMemory(): boolean {
    if (!this.core || !this.running) return false;
    try {
      return this.memory.loadState(this.core.saveState());
    } catch {
      return false;
    }
  }

  /** Read the mailbox from live EWRAM. Falls back to a savestate if the heap view is unavailable. */
  readEwram(offset: number, length: number): Uint8Array | null {
    const live = this.liveEwram();
    if (!live || offset < 0 || length < 0 || offset + length > live.length) return null;
    return live.slice(offset, offset + length);
  }

  readMailbox(): Uint8Array | null {
    if (!this.core || !this.running) return null;
    const live = this.liveEwram();
    if (live) return live.slice(MAILBOX_EWRAM_OFFSET, MAILBOX_EWRAM_OFFSET + MAILBOX_SIZE);
    try {
      const state = this.core.saveState();
      this.memory.loadState(state);
      const start = MGBA_EWRAM_OFFSET + MAILBOX_EWRAM_OFFSET;
      return state.slice(start, start + MAILBOX_SIZE);
    } catch {
      return null;
    }
  }

  /**
   * Write mailbox bytes into live EWRAM. The packaged core has no bus-write
   * export, so the previous path restored a whole savestate every frame.
   * Direct writes leave the running machine alone. Savestate restore remains
   * the fallback when the live EWRAM view cannot be found.
   */
  writeMailbox(mutator: (block: Uint8Array) => void): boolean {
    if (!this.core || !this.running) return false;
    const live = this.liveEwram();
    if (live) {
      // Mutate the live bytes directly. Copying the mailbox out and writing it
      // back can erase a trade flag the ROM published between the copy and the write.
      const block = live.subarray(MAILBOX_EWRAM_OFFSET, MAILBOX_EWRAM_OFFSET + MAILBOX_SIZE);
      mutator(block);
      return true;
    }
    try {
      const state = this.core.saveState();
      const start = MGBA_EWRAM_OFFSET + MAILBOX_EWRAM_OFFSET;
      const block = state.slice(start, start + MAILBOX_SIZE);
      mutator(block);
      state.set(block, start);
      this.core.loadState(state);
      return true;
    } catch {
      return false;
    }
  }

  private wasmMemory(): WebAssembly.Memory | null {
    const wasm = (this.core as unknown as { wasm?: { memory?: WebAssembly.Memory } } | null)?.wasm;
    return wasm?.memory ?? null;
  }

  private liveEwram(): Uint8Array | null {
    const memory = this.wasmMemory();
    if (!memory) return null;
    if (this.ewramBase < 0 || this.ewramBuffer !== memory.buffer) this.locateEwram();
    if (this.ewramBase < 0 || this.ewramBuffer !== memory.buffer) return null;
    return new Uint8Array(memory.buffer, this.ewramBase, EWRAM_SIZE);
  }

  /**
   * mGBA keeps several EWRAM copies in the WASM heap. Only one is the running
   * game. A savestate refreshes the copies, so the live copy is the one whose
   * probe byte shows up in the next snapshot.
   */
  private locateEwram(): void {
    this.ewramBase = -1;
    this.ewramBuffer = null;
    const memory = this.wasmMemory();
    if (!this.core || !memory) return;
    try {
      const state = this.core.saveState();
      const ewram = state.subarray(MGBA_EWRAM_OFFSET, MGBA_EWRAM_OFFSET + EWRAM_SIZE);
      const needleAt = distinctiveWindow(ewram);
      // Right after reset, EWRAM is still zeroes. A zero needle matches most of
      // the WASM heap and freezes the page. Try again after the game has run.
      if (needleAt < 0) return;
      const heap = new Uint8Array(memory.buffer);
      const needle = ewram.subarray(needleAt, needleAt + 32);
      for (let at = 0; at <= heap.length - EWRAM_SIZE; ) {
        const found = indexOfBytes(heap, needle, at);
        if (found < 0) break;
        at = found + 1;
        const ewramAt = found - needleAt;
        if (ewramAt < 0 || ewramAt + EWRAM_SIZE > heap.length) continue;
        if (!sameBytes(heap, ewramAt, ewram)) continue;
        const probeAt = ewramAt + PROBE_OFFSET;
        const original = heap[probeAt];
        const flipped = original ^ 0xff;
        heap[probeAt] = flipped;
        const probed = this.core.saveState();
        const seen = probed[MGBA_EWRAM_OFFSET + PROBE_OFFSET] === flipped;
        heap[probeAt] = original;
        if (!seen) continue;
        // saveState copied live EWRAM back over the copies. Restore the probe
        // in the live game too, in case this candidate was the live region.
        const live = new Uint8Array(memory.buffer);
        live[probeAt] = original;
        this.ewramBase = ewramAt;
        this.ewramBuffer = memory.buffer;
        return;
      }
    } catch {
      this.ewramBase = -1;
      this.ewramBuffer = null;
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
    // @nostplay/mgba-core hands back little-endian RGB565, not GBA BGR555.
    for (let i = 0, p = 0; i < 240 * 160; i++, p += 2) {
      const [r, g, b] = rgb565ToRgb(src[p], src[p + 1]);
      const o = i * 4;
      image.data[o] = r;
      image.data[o + 1] = g;
      image.data[o + 2] = b;
      image.data[o + 3] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }

  private playAudio(sampleRate: number, audible: boolean): void {
    if (!this.core) return;
    const samples = this.core.getAudioSamples();
    if (!samples.length || !audible) return;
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

function distinctiveWindow(ewram: Uint8Array): number {
  for (let at = 0; at + 32 <= ewram.length; at += 16) {
    let nonzero = 0;
    for (let i = 0; i < 32; i++) if (ewram[at + i] !== 0) nonzero++;
    if (nonzero >= 8) return at;
  }
  return -1;
}

function indexOfBytes(heap: Uint8Array, needle: Uint8Array, from: number): number {
  const last = heap.length - needle.length;
  for (let i = from; i <= last; i++) {
    if (heap[i] !== needle[0]) continue;
    let matched = true;
    for (let j = 1; j < needle.length; j++) {
      if (heap[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return i;
  }
  return -1;
}

function sameBytes(heap: Uint8Array, at: number, bytes: Uint8Array): boolean {
  for (let i = 0; i < bytes.length; i++) {
    if (heap[at + i] !== bytes[i]) return false;
  }
  return true;
}
