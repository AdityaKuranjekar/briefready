// Run with: node --test ops/zip-extension.test.mjs
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { crc32, inflateRawSync } from "node:zlib";
import { zipFolder } from "./zip-extension.mjs";

/** Reads a zip the way an unzip tool does: from the directory at the end. */
function unzip(zip) {
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  const files = new Map();
  let at = zip.readUInt32LE(end + 16);
  for (let index = 0; index < zip.readUInt16LE(end + 10); index++) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    const size = zip.readUInt32LE(at + 20);
    const length = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + zip.readUInt16LE(local + 26);
    const data = inflateRawSync(zip.subarray(start, start + size));
    assert.equal(crc32(data), zip.readUInt32LE(at + 16));
    files.set(zip.toString("utf8", at + 46, at + 46 + length), data.toString());
    at += 46 + length;
  }
  return files;
}

test("the zip opens and holds the manifest at the top", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "briefready-zip-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, "manifest.json"), '{"manifest_version":3}');
  mkdirSync(join(dir, "icons"));
  writeFileSync(join(dir, "icons", "a.txt"), "a".repeat(5000));

  const files = unzip(zipFolder(dir));
  assert.deepEqual([...files.keys()], ["icons/a.txt", "manifest.json"]);
  assert.equal(files.get("manifest.json"), '{"manifest_version":3}');
  assert.equal(files.get("icons/a.txt").length, 5000);
});
