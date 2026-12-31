import { parseEml } from "./bringin/eml";
import { parseWhatsApp, pickChatMessages, type ChatExport } from "./bringin/whatsapp";
import { ZipError, findChatTxtEntry, listZipEntries, readZipEntry } from "./bringin/zip";
import { MESSAGE_LIMIT } from "./state";

const FILE_LIMIT = 5 * 1024 * 1024;
// Word's XML is many times longer than its text, but a message never needs this much.
const UNPACKED_LIMIT = 10 * 1024 * 1024;
const CHAT_UNPACKED_LIMIT = 5 * 1024 * 1024;

/** An error whose message is written for the person who chose the file. */
class FileProblem extends Error {}

const NOT_TEXT = "This is not plain text. Save it as a UTF-8 .txt file, or paste the message.";
const EMPTY = "This file is empty. Choose another file, or paste the message.";
const NO_TEXT = "This file has no text in it. Choose another file, or paste the message.";
const TOO_LONG = `This file has more than ${MESSAGE_LIMIT.toLocaleString("en-US")} characters. Copy the part you need and paste it.`;
const DAMAGED_DOCX = "This Word file looks damaged. Open it in Word, save a new copy, or paste the text.";
const LOCKED_DOCX = "This Word file is password-protected or in the old format. Save it as .docx without a password, or paste the text.";
const DAMAGED_ZIP = "This zip file looks damaged. Export the chat again, or paste the messages.";
const NO_CHAT_TXT = "We found no chat text file in this zip. Export the chat from WhatsApp, or paste the messages.";
const NO_CHAT_MESSAGES = "We found no readable messages in this chat export.";

export type ReadFileResult =
  | { text: string; chat?: ChatExport; trimmed?: boolean }
  | { error: string };

export async function readMessageFile(file: File): Promise<ReadFileResult> {
  try {
    const kind = /\.(docx|pdf|txt|doc|zip|eml)$/i.exec(file.name)?.[1]?.toLowerCase();
    if (kind === "doc") throw new FileProblem("Old .doc files can't be read. Save it as .docx, or paste the text.");
    if (!kind) throw new FileProblem("Choose a .docx, .pdf, .txt, .zip or .eml file, or paste the message.");
    if (file.size === 0) throw new FileProblem(EMPTY);
    if (file.size > FILE_LIMIT) throw new FileProblem("This file is over 5 MB. Choose a smaller one, or paste the message.");

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (kind === "zip") return await readChatZip(bytes);
    if (kind === "eml") {
      // A mail names a charset per part, so only UTF-16 and binary files are settled here.
      const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
      if (!utf16 && bytes.includes(0)) throw new FileProblem(NOT_TEXT);
      const text = tidy(parseEml(utf16 ? readPlain(bytes) : bytes));
      if (!text) throw new FileProblem(NO_TEXT);
      if (text.length > MESSAGE_LIMIT) throw new FileProblem(TOO_LONG);
      return { text };
    }
    if (kind === "txt") {
      const raw = readPlain(bytes);
      const chat = parseWhatsApp(raw);
      if (chat) return finishChat(chat);
      const text = tidy(raw);
      if (!text) throw new FileProblem(NO_TEXT);
      if (text.length > MESSAGE_LIMIT) throw new FileProblem(TOO_LONG);
      return { text };
    }

    const raw = kind === "pdf" ? await readPdf(bytes) : await readDocx(bytes);
    const text = tidy(raw);
    if (!text) throw new FileProblem(NO_TEXT);
    if (text.length > MESSAGE_LIMIT) throw new FileProblem(TOO_LONG);
    return { text };
  } catch (problem) {
    return { error: problem instanceof FileProblem ? problem.message : "Could not open this file. Choose it again, or paste the message." };
  }
}

function finishChat(chat: ChatExport): { text: string; chat: ChatExport; trimmed: boolean } {
  if (!chat.lines.length) throw new FileProblem(NO_CHAT_MESSAGES);
  const picked = pickChatMessages(chat, { limit: MESSAGE_LIMIT });
  if (!picked.text) throw new FileProblem(NO_CHAT_MESSAGES);
  return { text: picked.text, chat, trimmed: picked.trimmed };
}

async function readChatZip(bytes: Uint8Array<ArrayBuffer>): Promise<{ text: string; chat?: ChatExport; trimmed?: boolean }> {
  let entryBytes: Uint8Array;
  try {
    const entries = listZipEntries(bytes);
    const target = findChatTxtEntry(entries);
    if (!target) throw new FileProblem(NO_CHAT_TXT);
    entryBytes = await readZipEntry(bytes, target, CHAT_UNPACKED_LIMIT);
  } catch (problem) {
    if (problem instanceof FileProblem) throw problem;
    if (problem instanceof ZipError) {
      if (problem.code === "too_large") throw new FileProblem("This zip file is too large to unpack. Export without media, or paste the messages.");
      if (problem.code === "locked") throw new FileProblem("This zip file is password-protected. Unpack it first, or paste the messages.");
    }
    throw new FileProblem(DAMAGED_ZIP);
  }
  const raw = readPlain(entryBytes);
  const chat = parseWhatsApp(raw);
  if (chat) return finishChat(chat);
  const text = tidy(raw);
  if (!text) throw new FileProblem(NO_TEXT);
  if (text.length > MESSAGE_LIMIT) throw new FileProblem(TOO_LONG);
  return { text };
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
  throw new FileProblem(NOT_TEXT);
}

async function readDocx(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  // Word wraps a password-protected .docx, like an old .doc, in a different container.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) throw new FileProblem(LOCKED_DOCX);
  try {
    const entry = listZipEntries(bytes).find((item) => item.name === "word/document.xml");
    if (!entry) throw new FileProblem(DAMAGED_DOCX);
    return documentText(new TextDecoder().decode(await readZipEntry(bytes, entry, UNPACKED_LIMIT)));
  } catch (problem) {
    if (problem instanceof FileProblem) throw problem;
    if (problem instanceof ZipError) {
      if (problem.code === "locked") throw new FileProblem(LOCKED_DOCX);
      if (problem.code === "too_large") throw new FileProblem("This Word file is too large to unpack. Copy the part you need and paste it.");
    }
    throw new FileProblem(DAMAGED_DOCX);
  }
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
  const tokens = /<w:t(?:\s[^<>]*)?(?<!\/)>([^<]*)<\/w:t>|<(\/?)(w:tabs|w:moveFrom|mc:Fallback)(?:\s[^<>]*)?(?<!\/)>|<w:(tab|br|cr|noBreakHyphen)(?:\s[^<>]*)?\/>|<\/(w:p|w:tc|w:tr)>|<w:p(?:\s[^<>]*)?\/>/g;
  const parts: string[] = [];
  // Inside tab stop settings, moved-away text or the old-Word copy of a text box, nothing counts.
  let skipped = 0;
  for (const [, run, closing, hidden, mark, end] of xml.matchAll(tokens)) {
    if (hidden) skipped += closing ? -1 : 1;
    else if (skipped > 0) continue;
    else if (run !== undefined) parts.push(decodeEntities(run));
    else if (end === "w:tc") {
      // A cell's last line break becomes the divider, so a table row reads as one line.
      if (parts.at(-1) === "\n") parts.pop();
      parts.push(" | ");
    } else if (end === "w:tr") {
      while (parts.at(-1) === " | ") parts.pop();
      parts.push("\n");
    } else parts.push(mark === "tab" ? "\t" : mark === "noBreakHyphen" ? "-" : "\n");
  }
  return parts.join("");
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
    if (!text.trim()) throw new FileProblem("This PDF has no text to read. It may be a scan or a photo. Add a screenshot or picture of the page instead, or type the message.");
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
