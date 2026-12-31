export interface ZipEntry {
  name: string;
  method: number;
  compressed: Uint8Array;
  uncompressedSize: number;
}

export function listZipEntries(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.byteLength - 22; i >= 0 && i >= bytes.byteLength - 22 - 0xffff; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return [];
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const entries: ZipEntry[] = [];
  for (let i = 0; i < count; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const local = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    const localNameLen = view.getUint16(local + 26, true);
    const localExtra = view.getUint16(local + 28, true);
    const dataStart = local + 30 + localNameLen + localExtra;
    entries.push({
      name,
      method,
      compressed: bytes.subarray(dataStart, dataStart + compressedSize),
      uncompressedSize,
    });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

export async function inflateZipEntry(entry: ZipEntry): Promise<Uint8Array> {
  if (entry.method === 0) return entry.compressed.slice();
  if (entry.method !== 8) throw new Error("unsupported zip method");
  const stream = new Blob([entry.compressed.slice()]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function findNestedBios(bytes: Uint8Array): Promise<Uint8Array | null> {
  for (const entry of listZipEntries(bytes)) {
    const base = entry.name.replace(/^.*[\\/]/, "").toLowerCase();
    if (base === "neogeo.zip") return inflateZipEntry(entry);
  }
  return null;
}
