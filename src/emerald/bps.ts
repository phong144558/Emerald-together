/** Apply a BPS patch in the browser. The patch is served by this app; the ROM never leaves the page. */

function readVarint(data: Uint8Array, offset: { value: number }): number {
  let value = 0;
  let shift = 1;
  while (true) {
    if (offset.value >= data.byteLength) throw new Error("Truncated BPS patch.");
    const byte = data[offset.value++];
    value += (byte & 0x7f) * shift;
    if (byte & 0x80) return value;
    shift <<= 7;
    value += shift;
  }
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function applyBps(source: Uint8Array, patch: Uint8Array): Uint8Array {
  if (patch.byteLength < 16 || String.fromCharCode(...patch.subarray(0, 4)) !== "BPS1") {
    throw new Error("That file is not a BPS patch.");
  }
  const patchCrc = patch[patch.byteLength - 4] | (patch[patch.byteLength - 3] << 8) | (patch[patch.byteLength - 2] << 16) | (patch[patch.byteLength - 1] << 24);
  if (crc32(patch.subarray(0, patch.byteLength - 4)) !== (patchCrc >>> 0)) {
    throw new Error("The co-op patch failed its checksum.");
  }
  const offset = { value: 4 };
  const sourceSize = readVarint(patch, offset);
  const targetSize = readVarint(patch, offset);
  const metadataSize = readVarint(patch, offset);
  offset.value += metadataSize;
  if (sourceSize !== source.byteLength) throw new Error("This patch is for a different ROM size.");
  const sourceCrc = patch[patch.byteLength - 12] | (patch[patch.byteLength - 11] << 8) | (patch[patch.byteLength - 10] << 16) | (patch[patch.byteLength - 9] << 24);
  if (crc32(source) !== (sourceCrc >>> 0)) throw new Error("This patch does not match the loaded ROM.");

  const output = new Uint8Array(targetSize);
  let out = 0;
  let sourceRel = 0;
  let targetRel = 0;
  const end = patch.byteLength - 12;
  while (offset.value < end) {
    const command = readVarint(patch, offset);
    const action = command & 3;
    const length = (command >> 2) + 1;
    if (out + length > targetSize) throw new Error("The co-op patch wrote past the end of the ROM.");
    if (action === 0) {
      output.set(source.subarray(out, out + length), out);
      out += length;
    } else if (action === 1) {
      output.set(patch.subarray(offset.value, offset.value + length), out);
      offset.value += length;
      out += length;
    } else if (action === 2) {
      const delta = readVarint(patch, offset);
      sourceRel += delta & 1 ? -(delta >> 1) : delta >> 1;
      output.set(source.subarray(sourceRel, sourceRel + length), out);
      sourceRel += length;
      out += length;
    } else {
      const delta = readVarint(patch, offset);
      targetRel += delta & 1 ? -(delta >> 1) : delta >> 1;
      for (let i = 0; i < length; i++) output[out++] = output[targetRel++];
    }
  }
  if (out !== targetSize) throw new Error("The co-op patch did not produce a full ROM.");
  const targetCrc = patch[patch.byteLength - 8] | (patch[patch.byteLength - 7] << 8) | (patch[patch.byteLength - 6] << 16) | (patch[patch.byteLength - 5] << 24);
  if (crc32(output) !== (targetCrc >>> 0)) throw new Error("The patched ROM failed its checksum.");
  return output;
}

export const RETAIL_EMERALD_SHA1 = "f3ae088181bf583e55daf962a92bb46f4f1d07b7";

export async function sha1Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", bytes.slice());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
