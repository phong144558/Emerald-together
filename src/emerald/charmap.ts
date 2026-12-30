const CHARMAP = new Map<number, string>([
  [0x00, " "],
  [0xab, "!"],
  [0xac, "?"],
  [0xad, "."],
  [0xae, "-"],
  [0xb4, "'"],
  [0xb5, "♂"],
  [0xb6, "♀"],
  [0xb8, ","],
  [0xba, "/"],
]);

for (let i = 0; i < 10; i++) CHARMAP.set(0xa1 + i, String(i));
for (let i = 0; i < 26; i++) {
  CHARMAP.set(0xbb + i, String.fromCharCode(65 + i));
  CHARMAP.set(0xd5 + i, String.fromCharCode(97 + i));
}

export function decodeEmeraldString(bytes: Uint8Array): string {
  let out = "";
  for (const byte of bytes) {
    if (byte === 0xff) break;
    out += CHARMAP.get(byte) ?? "";
  }
  return out.trim();
}

export function encodeEmeraldString(text: string, length: number): Uint8Array {
  const out = new Uint8Array(length);
  out.fill(0xff);
  const chars = [...text].slice(0, length);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (ch >= "A" && ch <= "Z") out[i] = 0xbb + ch.charCodeAt(0) - 65;
    else if (ch >= "a" && ch <= "z") out[i] = 0xd5 + ch.charCodeAt(0) - 97;
    else if (ch >= "0" && ch <= "9") out[i] = 0xa1 + ch.charCodeAt(0) - 48;
    else out[i] = 0x00;
  }
  return out;
}
