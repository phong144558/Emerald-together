import test from "node:test";
import assert from "node:assert/strict";
import { rgb565ToRgb } from "../src/emulator/rgb565.js";

test("RGB565 framebuffer bytes expand to the matching 8-bit channels", () => {
  assert.deepEqual(rgb565ToRgb(0xff, 0xff), [255, 255, 255]);
  assert.deepEqual(rgb565ToRgb(0x00, 0xf8), [255, 0, 0]);
  assert.deepEqual(rgb565ToRgb(0xe0, 0x07), [0, 255, 0]);
  assert.deepEqual(rgb565ToRgb(0x1f, 0x00), [0, 0, 255]);
  // Game Freak logo pixel from the WASM core: little-endian 0x4C80 is dark green.
  assert.deepEqual(rgb565ToRgb(0x80, 0x4c), [74, 146, 0]);
});
