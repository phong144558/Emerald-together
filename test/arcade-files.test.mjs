import test from "node:test";
import assert from "node:assert/strict";
import { driverFromFileName, gameById } from "../src/arcade/catalog.ts";
import { listZipEntries } from "../src/arcade/zipscan.ts";

test("game files are recognized by romset name", () => {
  assert.equal(driverFromFileName("KOF2003.zip"), "kof2003");
  assert.equal(gameById("kof2003")?.system, "Neo Geo");
  assert.equal(gameById("mvsc")?.bios, false);
  assert.equal(gameById("sf2")?.system, "CPS-1");
});

test("zip listing reads stored entry names", () => {
  const name = Buffer.from("neogeo.zip");
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(name.length, 28);
  central.writeUInt32LE(0, 42);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(central.length + name.length, 12);
  eocd.writeUInt32LE(local.length + name.length, 16);
  const zip = Buffer.concat([local, name, central, name, eocd]);
  const entries = listZipEntries(zip);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, "neogeo.zip");
});
