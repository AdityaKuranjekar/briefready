const MAX_ENTRIES = 2000;

export interface ZipEntry {
  name: string;
  flags: number;
  method: number;
  packedSize: number;
  headerOffset: number;
}

export class ZipError extends Error {
  readonly code: "damaged" | "locked" | "too_large" | "missing";
  constructor(code: "damaged" | "locked" | "too_large" | "missing", message: string) {
    super(message);
    this.code = code;
  }
}

/** Lists files in a zip archive from its central directory. */
export function listZipEntries(bytes: Uint8Array<ArrayBuffer>): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new ZipError("damaged", "Archive is damaged.");

  const count = view.getUint16(end + 10, true);
  if (count > MAX_ENTRIES) throw new ZipError("too_large", "Archive has too many files.");

  const entries: ZipEntry[] = [];
  const decoder = new TextDecoder();
  let at = view.getUint32(end + 16, true);
  for (let left = count; left > 0; left--) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) {
      throw new ZipError("damaged", "Archive directory is damaged.");
    }
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const packedSize = view.getUint32(at + 20, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const headerOffset = view.getUint32(at + 42, true);
    if (at + 46 + nameLen > bytes.length) throw new ZipError("damaged", "Archive entry is cut short.");
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLen));
    entries.push({ name, flags, method, packedSize, headerOffset });
    at += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/** Unpacks one zip entry while counting real output bytes to stop zip bombs. */
export async function readZipEntry(
  bytes: Uint8Array<ArrayBuffer>,
  entry: ZipEntry,
  maxBytes: number,
): Promise<Uint8Array> {
  if (entry.flags & 1) throw new ZipError("locked", "Archive is password-protected.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.headerOffset;
  if (offset + 30 > bytes.length) throw new ZipError("damaged", "Archive header is cut short.");
  const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
  if (start + entry.packedSize > bytes.length) throw new ZipError("damaged", "Archive data is cut short.");

  const packed = bytes.subarray(start, start + entry.packedSize);
  if (entry.method === 0) {
    if (packed.length > maxBytes) throw new ZipError("too_large", "File is too large to unpack.");
    return packed;
  }
  if (entry.method !== 8) throw new ZipError("damaged", "Archive uses an unsupported method.");

  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  try {
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      total += part.value.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new ZipError("too_large", "File is too large to unpack.");
      }
      chunks.push(part.value);
    }
  } catch (err) {
    if (err instanceof ZipError) throw err;
    throw new ZipError("damaged", "Archive data could not be unpacked.");
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

function isMetadata(name: string): boolean {
  const parts = name.replace(/\\/g, "/").split("/");
  return parts.includes("__MACOSX") || parts.some((part) => part.startsWith("._"));
}

/** Picks the chat text file inside a WhatsApp .zip export. */
export function findChatTxtEntry(entries: ZipEntry[]): ZipEntry | null {
  const txt = entries.filter((entry) => !entry.name.endsWith("/") && !isMetadata(entry.name) && /\.txt$/i.test(entry.name));
  if (!txt.length) return null;
  txt.sort((a, b) => scoreChatName(a.name) - scoreChatName(b.name));
  return txt[0] ?? null;
}

function scoreChatName(name: string): number {
  const lower = name.toLowerCase();
  if (/(?:^|\/)_chat\.txt$/.test(lower)) return 0;
  if (lower.includes("whatsapp") || lower.includes("chat")) return 1;
  return 2;
}
