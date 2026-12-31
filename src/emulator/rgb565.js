/** Expand one little-endian RGB565 pixel from the mGBA WASM framebuffer. */
export function rgb565ToRgb(lo, hi) {
  const pix = lo | (hi << 8);
  const r5 = (pix >> 11) & 0x1f;
  const g6 = (pix >> 5) & 0x3f;
  const b5 = pix & 0x1f;
  return [(r5 << 3) | (r5 >> 2), (g6 << 2) | (g6 >> 4), (b5 << 3) | (b5 >> 2)];
}
