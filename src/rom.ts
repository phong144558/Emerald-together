export interface RomCheck {
  ok: boolean;
  title: string;
  gameCode: string;
  reason?: string;
}

export interface NamedRomFile {
  name: string;
}

export type RomFilePick<T extends NamedRomFile> =
  | { ok: true; file: T }
  | { ok: false; reason: string };

export const ROM_FILE_COPY = {
  oneGba: "Please choose a Pokemon Emerald .gba file.",
  onlyOne: "Please choose one Pokemon Emerald .gba file.",
} as const;

export function selectRomFile<T extends NamedRomFile>(files: ArrayLike<T> | null | undefined): RomFilePick<T> {
  if (!files || files.length === 0) {
    return { ok: false, reason: ROM_FILE_COPY.oneGba };
  }
  if (files.length > 1) {
    return { ok: false, reason: ROM_FILE_COPY.onlyOne };
  }
  const file = files[0];
  if (!file.name.toLowerCase().endsWith(".gba")) {
    return { ok: false, reason: ROM_FILE_COPY.oneGba };
  }
  return { ok: true, file };
}

export function inspectGbaRom(bytes: Uint8Array): RomCheck {
  if (bytes.byteLength < 0xc0) {
    return { ok: false, title: "", gameCode: "", reason: "That file is too small to be a Pokemon Emerald ROM." };
  }
  const title = new TextDecoder("ascii").decode(bytes.subarray(0xa0, 0xac)).replace(/\0/g, "").trim();
  const gameCode = new TextDecoder("ascii").decode(bytes.subarray(0xac, 0xb0));
  if (gameCode !== "BPEE") {
    return {
      ok: false,
      title,
      gameCode,
      reason: "This ROM isn't a supported Emerald version.",
    };
  }
  return { ok: true, title, gameCode };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
