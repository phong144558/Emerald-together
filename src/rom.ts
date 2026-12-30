export interface RomCheck {
  ok: boolean;
  title: string;
  gameCode: string;
  reason?: string;
}

export function inspectGbaRom(bytes: Uint8Array): RomCheck {
  if (bytes.byteLength < 0xc0) {
    return { ok: false, title: "", gameCode: "", reason: "File is too small to be a GBA ROM." };
  }
  const title = new TextDecoder("ascii").decode(bytes.subarray(0xa0, 0xac)).replace(/\0/g, "").trim();
  const gameCode = new TextDecoder("ascii").decode(bytes.subarray(0xac, 0xb0));
  if (gameCode !== "BPEE") {
    return {
      ok: false,
      title,
      gameCode,
      reason: `Expected Pokemon Emerald US (game code BPEE), found ${gameCode || "unknown"}.`,
    };
  }
  return { ok: true, title, gameCode };
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
