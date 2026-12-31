import type { ArcadeCore } from "./synthetic";
import { ARCADE_BUTTON } from "./bits";

interface FbneoModule {
  FS: {
    mkdirTree(path: string): void;
    writeFile(path: string, data: Uint8Array): void;
  };
  ccall(name: string, ret: string | null, args: string[], vals: unknown[]): number;
  HEAPU8: Uint8Array;
  _fe_pixels(): number;
  _fe_width(): number;
  _fe_height(): number;
  _fe_pitch(): number;
  _fe_bpp(): number;
  _fe_serialize_size(): number;
  _malloc(size: number): number;
  _free(ptr: number): void;
}

export class FbneoCore implements ArcadeCore {
  private module: FbneoModule | null = null;
  private p1 = 0;
  private p2 = 0;
  private statePtr = 0;
  private stateSize = 0;

  async boot(rom: Uint8Array, bios: Uint8Array | null, driver: string, system: string): Promise<void> {
    void system;
    const js = "/fbneo/fbneo.js";
    const wasm = "/fbneo/fbneo.wasm";
    const mod = await import(/* @vite-ignore */ new URL(js, location.origin).href);
    const module = await mod.default({
      locateFile: (path: string) => path.endsWith(".wasm") ? new URL(wasm, location.origin).href : path,
    }) as FbneoModule;
    module.FS.mkdirTree("/roms");
    module.FS.mkdirTree("/system");
    module.FS.mkdirTree("/save");
    module.FS.writeFile(`/roms/${driver}.zip`, rom);
    if (bios) {
      module.FS.writeFile("/system/neogeo.zip", bios);
      module.FS.writeFile("/roms/neogeo.zip", bios);
    }
    if (module.ccall("fe_init", "number", [], []) !== 0) throw new Error("The arcade core could not start.");
    if (module.ccall("fe_load", "number", ["string"], [`/roms/${driver}.zip`]) !== 0) {
      throw new Error("That game could not start. Check the ROM set, and add the Neo Geo BIOS files if the game needs them.");
    }
    this.module = module;
    this.stateSize = module._fe_serialize_size();
    if (!this.stateSize) {
      throw new Error("That game could not start. Check the ROM set, and add the Neo Geo BIOS files if the game needs them.");
    }
    this.statePtr = module._malloc(this.stateSize || 1);
  }

  reset(): void {
    this.module?.ccall("fe_reset", null, [], []);
  }

  setInputs(p1: number, p2: number): void {
    this.p1 = toRetroPad(p1);
    this.p2 = toRetroPad(p2);
  }

  runFrame(): void {
    this.module?.ccall("fe_run", null, ["number", "number"], [this.p1, this.p2]);
  }

  saveState(): Uint8Array {
    if (!this.module || !this.stateSize) return new Uint8Array();
    this.module.ccall("fe_serialize", "number", ["number", "number"], [this.statePtr, this.stateSize]);
    return this.module.HEAPU8.slice(this.statePtr, this.statePtr + this.stateSize);
  }

  loadState(state: Uint8Array): void {
    if (!this.module || state.byteLength !== this.stateSize) return;
    this.module.HEAPU8.set(state, this.statePtr);
    this.module.ccall("fe_unserialize", "number", ["number", "number"], [this.statePtr, this.stateSize]);
  }

  stateHash(): string {
    const bytes = this.saveState();
    let hash = 2166136261;
    for (let i = 0; i < bytes.length; i += 17) hash = Math.imul(hash ^ bytes[i], 16777619);
    hash = Math.imul(hash ^ bytes.length, 16777619);
    return (hash >>> 0).toString(16).padStart(8, "0");
  }

  draw(canvas: HTMLCanvasElement): void {
    if (!this.module) return;
    const width = this.module._fe_width();
    const height = this.module._fe_height();
    const pitch = this.module._fe_pitch();
    const bpp = this.module._fe_bpp();
    const ptr = this.module._fe_pixels();
    if (!width || !height || !ptr) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const image = ctx.createImageData(width, height);
    const src = this.module.HEAPU8;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const di = (y * width + x) * 4;
        if (bpp === 4) {
          const si = ptr + y * pitch + x * 4;
          image.data[di] = src[si + 2];
          image.data[di + 1] = src[si + 1];
          image.data[di + 2] = src[si];
        } else {
          const si = ptr + y * pitch + x * 2;
          const pix = src[si] | (src[si + 1] << 8);
          image.data[di] = ((pix >> 11) & 31) * 255 / 31;
          image.data[di + 1] = ((pix >> 5) & 63) * 255 / 63;
          image.data[di + 2] = (pix & 31) * 255 / 31;
        }
        image.data[di + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  }
}

function toRetroPad(bits: number): number {
  let pad = 0;
  if (bits & ARCADE_BUTTON.B) pad |= 1 << 0; // B
  if (bits & ARCADE_BUTTON.A) pad |= 1 << 8; // A? keep classic mapping below
  // Libretro joypad ids: B=0, Y=1, Select=2, Start=3, Up=4, Down=5, Left=6, Right=7, A=8, X=9, L=10, R=11
  pad = 0;
  if (bits & ARCADE_BUTTON.A) pad |= 1 << 0;
  if (bits & ARCADE_BUTTON.B) pad |= 1 << 8;
  if (bits & ARCADE_BUTTON.C) pad |= 1 << 1;
  if (bits & ARCADE_BUTTON.D) pad |= 1 << 9;
  if (bits & ARCADE_BUTTON.COIN) pad |= 1 << 2;
  if (bits & ARCADE_BUTTON.START) pad |= 1 << 3;
  if (bits & ARCADE_BUTTON.UP) pad |= 1 << 4;
  if (bits & ARCADE_BUTTON.DOWN) pad |= 1 << 5;
  if (bits & ARCADE_BUTTON.LEFT) pad |= 1 << 6;
  if (bits & ARCADE_BUTTON.RIGHT) pad |= 1 << 7;
  return pad;
}
