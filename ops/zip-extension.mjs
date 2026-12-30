// Zips the built extension into dist/briefready-extension.zip. Run after build-extension and the site build.
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

/** Every file under `from`, with paths relative to it, so manifest.json sits at the top of the zip. */
export function zipFolder(from) {
  const names = readdirSync(from, { recursive: true })
    .map(String)
    .filter((name) => statSync(join(from, name)).isFile())
    .sort();
  const files = [];
  const list = [];
  let offset = 0;
  for (const file of names) {
    const data = readFileSync(join(from, file));
    const packed = deflateRawSync(data);
    const name = Buffer.from(file.replaceAll("\\", "/"));
    // The fields both headers share: version 2.0, UTF-8 names, deflate, a fixed date of 1 January 1980.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0);
    shared.writeUInt16LE(0x800, 2);
    shared.writeUInt16LE(8, 4);
    shared.writeUInt16LE(0x21, 8);
    shared.writeUInt32LE(crc32(data), 10);
    shared.writeUInt32LE(packed.length, 14);
    shared.writeUInt32LE(data.length, 18);
    shared.writeUInt16LE(name.length, 22);

    const local = Buffer.alloc(4);
    local.writeUInt32LE(0x04034b50);
    files.push(local, shared, name, packed);

    const central = Buffer.alloc(6);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20, 4);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    list.push(central, shared, tail, name);
    offset += 30 + name.length + packed.length;
  }
  const directory = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(names.length, 8);
  end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, directory, end]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const from = join(root, "extension/dist");
  const to = join(root, "dist/briefready-extension.zip");
  if (!existsSync(join(from, "manifest.json"))) {
    console.error("FAIL: extension/dist is not built. Run node ops/build-extension.mjs first.");
    process.exit(1);
  }
  mkdirSync(dirname(to), { recursive: true });
  writeFileSync(to, zipFolder(from));
  console.log("Wrote dist/briefready-extension.zip");
}
