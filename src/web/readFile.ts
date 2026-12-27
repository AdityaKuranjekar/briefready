import { MESSAGE_LIMIT } from "./state";

const FILE_LIMIT = 5 * 1024 * 1024;
// Word's XML is many times longer than its text, but a message never needs this much.
const UNPACKED_LIMIT = 10 * 1024 * 1024;

/** An error whose message is written for the person who chose the file. */
class FileProblem extends Error {}

const EMPTY = "This file is empty. Choose another file, or paste the message.";
const NO_TEXT = "This file has no text in it. Choose another file, or paste the message.";
const TOO_LONG = `This file has more than ${MESSAGE_LIMIT.toLocaleString("en-US")} characters. Copy the part you need and paste it.`;
const DAMAGED_DOCX = "This Word file looks damaged. Open it in Word, save a new copy, or paste the text.";
const LOCKED_DOCX = "This Word file is password-protected or in the old format. Save it as .docx without a password, or paste the text.";

export async function readMessageFile(file: File): Promise<{ text: string } | { error: string }> {
  try {
    const kind = /\.(docx|pdf|txt|doc)$/i.exec(file.name)?.[1]?.toLowerCase();
    if (kind === "doc") throw new FileProblem("Old .doc files can't be read. Save it as .docx, or paste the text.");
    if (!kind) throw new FileProblem("Choose a .docx, .pdf or .txt file, or paste the message.");
    if (file.size === 0) throw new FileProblem(EMPTY);
    if (file.size > FILE_LIMIT) throw new FileProblem("This file is over 5 MB. Choose a smaller one, or paste the message.");

    const bytes = new Uint8Array(await file.arrayBuffer());
    const raw = kind === "pdf" ? await readPdf(bytes) : kind === "docx" ? await readDocx(bytes) : readPlain(bytes);
    const text = tidy(raw);
    if (!text) throw new FileProblem(NO_TEXT);
    if (text.length > MESSAGE_LIMIT) throw new FileProblem(TOO_LONG);
    return { text };
  } catch (problem) {
    return { error: problem instanceof FileProblem ? problem.message : "Could not open this file. Choose it again, or paste the message." };
  }
}

function tidy(text: string): string {
  return text.replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function readPlain(bytes: Uint8Array): string {
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  try {
    const text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
    if (!text.includes("\0")) return text;
  } catch {
    // Not valid text: reported below.
  }
  throw new FileProblem("This is not plain text. Save it as a UTF-8 .txt file, or paste the message.");
}

async function readDocx(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  // Word wraps a password-protected .docx, like an old .doc, in a different container.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new FileProblem(LOCKED_DOCX);
  try {
    return documentText(new TextDecoder().decode(await unzipEntry(bytes, "word/document.xml")));
  } catch (problem) {
    throw problem instanceof FileProblem ? problem : new FileProblem(DAMAGED_DOCX);
  }
}

/** Unpacks one file from a zip, found through the directory at the end of the archive. */
async function unzipEntry(bytes: Uint8Array<ArrayBuffer>, wanted: string): Promise<Uint8Array> {
  // Reads past the end throw, which the caller reports as a damaged file.
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new FileProblem(DAMAGED_DOCX);

  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    const nameLength = view.getUint16(at + 28, true);
    if (new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)) === wanted) {
      if (view.getUint16(at + 8, true) & 1) throw new FileProblem(LOCKED_DOCX);
      const method = view.getUint16(at + 10, true);
      const size = view.getUint32(at + 20, true);
      const header = view.getUint32(at + 42, true);
      const start = header + 30 + view.getUint16(header + 26, true) + view.getUint16(header + 28, true);
      if (start + size > bytes.length) break;
      const packed = bytes.subarray(start, start + size);
      if (method === 0) return packed;
      if (method === 8) return inflate(packed);
      break;
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  throw new FileProblem(DAMAGED_DOCX);
}

/** Counts the bytes as they come out, because a zip can lie about how big they will be. */
async function inflate(packed: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    total += part.value.length;
    if (total > UNPACKED_LIMIT) {
      await reader.cancel();
      throw new FileProblem("This Word file is too large to unpack. Copy the part you need and paste it.");
    }
    chunks.push(part.value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name] ?? whole;
    const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function documentText(xml: string): string {
  // One pass with no look-ahead, so a hostile file cannot make this slow.
  const tokens = /<w:t(?:\s[^<>]*)?(?<!\/)>([^<]*)<\/w:t>|<(\/?)(w:tabs|w:moveFrom|mc:Fallback)(?:\s[^<>]*)?(?<!\/)>|<w:(tab|br|cr|noBreakHyphen)(?:\s[^<>]*)?\/>|<\/w:p>|<w:p(?:\s[^<>]*)?\/>/g;
  let text = "";
  // Inside tab stop settings, moved-away text or the old-Word copy of a text box, nothing counts.
  let skipped = 0;
  for (const [, run, closing, hidden, mark] of xml.matchAll(tokens)) {
    if (hidden) skipped += closing ? -1 : 1;
    else if (skipped > 0) continue;
    else if (run !== undefined) text += decodeEntities(run);
    else text += mark === "tab" ? "\t" : mark === "noBreakHyphen" ? "-" : "\n";
  }
  return text;
}

/** pdf.js is large, so it is only downloaded when someone picks a PDF. The worker comes from our own site. */
async function loadPdfjs() {
  try {
    const [pdfjs, worker] = await Promise.all([
      import("pdfjs-dist/legacy/build/pdf.mjs"),
      import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    return pdfjs;
  } catch {
    throw new FileProblem("Could not load the PDF reader. Check your connection, or paste the text.");
  }
}

async function readPdf(bytes: Uint8Array): Promise<string> {
  const pdfjs = await loadPdfjs();
  const task = pdfjs.getDocument({ data: bytes, verbosity: pdfjs.VerbosityLevel.ERRORS });
  try {
    const pdf = await task.promise;
    let text = "";
    for (let number = 1; number <= pdf.numPages; number++) {
      const content = await (await pdf.getPage(number)).getTextContent();
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : "");
      }
      // Stop early: a long document is refused anyway.
      if (tidy(text).length > MESSAGE_LIMIT) return text;
      text += "\n\n";
    }
    if (!text.trim()) throw new FileProblem("This PDF has no text to read. It may be a scan or a photo. Type or paste the message.");
    return text;
  } catch (problem) {
    if (problem instanceof FileProblem) throw problem;
    if (problem instanceof Error && problem.name === "PasswordException") {
      throw new FileProblem("This PDF is password-protected. Save a copy without the password, or paste the text.");
    }
    throw new FileProblem("This PDF looks damaged. Save or export it again, or paste the text.");
  } finally {
    await task.destroy();
  }
}
