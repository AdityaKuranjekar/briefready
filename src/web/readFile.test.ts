import { deflateRawSync } from "node:zlib";
import { beforeAll, describe, expect, it } from "vitest";
import { readMessageFile } from "./readFile";
import { MESSAGE_LIMIT } from "./state";

// Node has no web workers, so pdf.js uses this copy of its worker on the main thread.
beforeAll(async () => {
  // @ts-expect-error: the worker build ships without type declarations.
  await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
});

const file = (name: string, content: string | Uint8Array<ArrayBuffer>) => new File([content], name);

interface Entry { name: string; data: string; method?: 0 | 8; flags?: number; claimedSize?: number }

function zip(...entries: Entry[]): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const { name, data, method = 8, flags = 0, claimedSize } of entries) {
    const raw = Buffer.from(data);
    const packed = method === 8 ? deflateRawSync(raw) : raw;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(claimedSize ?? raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    parts.push(local, Buffer.from(name), packed);
    directory.push(central, Buffer.from(name));
    offset += 30 + name.length + packed.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.reduce((sum, part) => sum + part.length, 0), 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...parts, ...directory, end]));
}

const documentXml = (body: string) => `<?xml version="1.0"?><w:document xmlns:w="w"><w:body>${body}</w:body></w:document>`;
const paragraph = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
const docx = (body: string, extra: Partial<Entry> = {}) =>
  file("brief.docx", zip({ name: "[Content_Types].xml", data: "<Types/>" }, { name: "word/document.xml", data: documentXml(body), ...extra }));

/** Builds a one-font PDF, one page per string; an empty string makes a page with only a drawing. */
function pdf(pages: string[], trailer = ""): Uint8Array<ArrayBuffer> {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  const kids: string[] = [];
  for (const text of pages) {
    const lines = text.split("\n").map((line) => `(${line}) Tj 0 -14 Td`).join(" ");
    const stream = text ? `BT /F1 12 Tf 20 700 Td ${lines} ET` : "10 10 100 100 re f";
    const id = objects.length + 1;
    kids.push(`${id} 0 R`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id + 1} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;
  let out = "%PDF-1.4\n";
  const offsets = objects.map((body, index) => {
    const at = out.length;
    out += `${index + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R ${trailer}>>\nstartxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(out);
}

async function errorFor(input: File): Promise<string> {
  const result = await readMessageFile(input);
  if (!("error" in result)) throw new Error(`Expected an error, got: ${result.text.slice(0, 80)}`);
  return result.error;
}

describe("text files", () => {
  it("reads UTF-8 text and tidies line endings", async () => {
    await expect(readMessageFile(file("NOTE.TXT", "\ufeffHello\r\nनमस्ते\r\n"))).resolves.toEqual({ text: "Hello\nनमस्ते" });
  });

  it.each([["utf-16le", [0xff, 0xfe, 72, 0, 105, 0]], ["utf-16be", [0xfe, 0xff, 0, 72, 0, 105]]])("reads %s with a byte-order mark", async (_, bytes) => {
    await expect(readMessageFile(file("note.txt", new Uint8Array(bytes)))).resolves.toEqual({ text: "Hi" });
  });

  it.each([["not UTF-8", [72, 0x93, 105]], ["binary", [1, 0, 2, 3]]])("rejects a file that is %s", async (_, bytes) => {
    expect(await errorFor(file("note.txt", new Uint8Array(bytes)))).toMatch(/plain text.*UTF-8/i);
  });
});

describe("limits and file types", () => {
  it.each(["a.txt", "a.docx", "a.pdf"])("says an empty %s is empty", async (name) => {
    expect(await errorFor(file(name, ""))).toMatch(/empty/i);
  });

  it("says a file with only spaces has no text", async () => {
    expect(await errorFor(file("a.txt", " \n\t "))).toMatch(/no text/i);
    expect(await errorFor(docx(paragraph(" ")))).toMatch(/no text/i);
  });

  it.each(["photo.png", "noextension", "sheet.xlsx"])("rejects %s", async (name) => {
    expect(await errorFor(file(name, "x"))).toMatch(/\.docx, \.pdf, \.txt, \.zip or \.eml/);
  });

  it("tells an old .doc user what to do", async () => {
    expect(await errorFor(file("old.doc", "x"))).toMatch(/save it as \.docx/i);
  });

  it("rejects a file over 5 MB", async () => {
    expect(await errorFor(file("big.txt", "a".repeat(5 * 1024 * 1024 + 1)))).toMatch(/5 MB/);
  });

  it("accepts text at the message limit and rejects one more character", async () => {
    const full = "a".repeat(MESSAGE_LIMIT);
    await expect(readMessageFile(file("a.txt", full))).resolves.toEqual({ text: full });
    for (const input of [file("a.txt", `${full}a`), docx(paragraph(`${full}a`)), file("a.pdf", pdf(Array<string>(12).fill(Array<string>(40).fill("thirty characters on each line").join("\n"))))]) {
      expect(await errorFor(input)).toMatch(/6,000.*paste/i);
    }
  });

  it("returns an error when the file cannot be opened", async () => {
    const gone = file("a.txt", "x");
    gone.arrayBuffer = () => Promise.reject(new Error("NotReadableError"));
    expect(await errorFor(gone)).toMatch(/could not open/i);
  });
});

describe("Word files", () => {
  it("reads paragraphs, tabs, line breaks and entities", async () => {
    const body =
      `<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr><w:r><w:t xml:space="preserve">Fish &amp; </w:t></w:r><w:r><w:t>chips &lt;&#8377;&#x20B9;&gt; &amp;lt;</w:t></w:r></w:p>` +
      `<w:p><w:r><w:t>Name</w:t><w:tab/><w:t>Asha</w:t><w:br/><w:t>Pune</w:t><w:noBreakHyphen/><w:t>East</w:t></w:r></w:p><w:p/>` +
      paragraph("&quot;Bye&apos;");
    await expect(readMessageFile(docx(body))).resolves.toEqual({ text: "Fish & chips <₹₹> &lt;\nName\tAsha\nPune-East\n\n\"Bye'" });
  });

  it("leaves out deleted, moved-away and duplicate fallback text", async () => {
    const body =
      `<w:p><w:r><w:t>Keep</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del>` +
      `<w:moveFrom w:id="1"><w:r><w:t>old place</w:t></w:r></w:moveFrom>` +
      `<mc:AlternateContent><mc:Choice><w:r><w:t> box</w:t></w:r></mc:Choice><mc:Fallback><w:r><w:t> box</w:t></w:r></mc:Fallback></mc:AlternateContent></w:p>`;
    await expect(readMessageFile(docx(body))).resolves.toEqual({ text: "Keep box" });
  });

  it("does not slow down on thousands of unfinished tags", async () => {
    const hostile = docx("<w:t <w:tabs <mc:Fallback>".repeat(100_000) + paragraph("x"));
    expect(await errorFor(hostile)).toMatch(/no text/i);
  }, 2000);

  it("reads an entry stored without compression", async () => {
    await expect(readMessageFile(docx(paragraph("Stored"), { method: 0 }))).resolves.toEqual({ text: "Stored" });
  });

  it.each([0, 8] as const)("stops a zip bomb that lies about its size (method %i)", async (method) => {
    const bomb = docx(paragraph("a") + " ".repeat(11 * 1024 * 1024), { method, claimedSize: 100 });
    // A stored bomb is over the file limit before it reaches the unpacking limit.
    expect(await errorFor(bomb)).toMatch(method ? /too large to unpack/i : /5 MB/);
  });

  it("says a locked or old-format Word file needs saving again", async () => {
    const locked = new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    expect(await errorFor(file("a.docx", locked))).toMatch(/password/i);
    expect(await errorFor(docx(paragraph("x"), { flags: 1 }))).toMatch(/password/i);
  });

  it.each([
    ["not a zip", file("a.docx", "just some words")],
    ["cut short", file("a.docx", zip({ name: "word/document.xml", data: "x" }).slice(0, 40))],
    ["a zip without a document", file("a.docx", zip({ name: "other.xml", data: "x" }))],
    ["broken compressed data", docx(paragraph("x"), { method: 9 as 8 })],
  ])("says a file that is %s may be damaged", async (_, input) => {
    expect(await errorFor(input)).toMatch(/damaged/i);
  });
});

describe("PDF files", () => {
  it("reads lines and pages", async () => {
    await expect(readMessageFile(file("a.pdf", pdf(["We need a site.\nBudget is small.", "Thanks"])))).resolves.toEqual({
      text: "We need a site.\nBudget is small.\n\nThanks",
    });
  });

  it("says a scanned PDF has no text to read", async () => {
    expect(await errorFor(file("scan.pdf", pdf(["", ""])))).toMatch(/scan.*(screenshot|picture)/i);
  });

  it("says a password-protected PDF needs the password removed", async () => {
    const key = "0".repeat(64);
    const locked = pdf(["Secret"], `/Encrypt << /Filter /Standard /V 1 /R 2 /P -4 /O <${key}> /U <${key}> >> /ID [<00> <00>] `);
    expect(await errorFor(file("a.pdf", locked))).toMatch(/password/i);
  });

  it("says a broken PDF may be damaged", async () => {
    expect(await errorFor(file("a.pdf", "not a pdf at all"))).toMatch(/damaged/i);
  });
});

describe("WhatsApp exports and email files", () => {
  it("reads a WhatsApp .txt export and attaches the parsed chat", async () => {
    const raw = [
      "12/01/2026, 09:15 am - Asha: We need a website for our shop.",
      "12/01/2026, 09:16 am - Asha: <Media omitted>",
      "12/01/2026, 09:17 am - Ravi: What is your budget?",
    ].join("\n");
    const result = await readMessageFile(file("WhatsApp Chat.txt", raw));
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.text).toContain("We need a website for our shop.");
    expect(result.text).not.toContain("Media omitted");
    expect(result.chat?.speakers).toEqual(["Asha", "Ravi"]);
  });

  it("reads a WhatsApp .zip export while ignoring macOS metadata", async () => {
    const archive = zip(
      { name: "__MACOSX/._chat.txt", data: "junk" },
      { name: "_chat.txt", data: "[05/02/26, 14:11:10] Asha: Need a logo for our cafe.\n[05/02/26, 14:12:00] Asha: image omitted" },
      { name: "00001-PHOTO.jpg", data: "binary" },
    );
    const result = await readMessageFile(file("WhatsApp Chat.zip", archive));
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.text).toContain("Need a logo for our cafe.");
    expect(result.chat?.speakers).toEqual(["Asha"]);
  });

  it("stops a WhatsApp .zip bomb that lies about its unpacked size", async () => {
    const bomb = file("chat.zip", zip({ name: "_chat.txt", data: "01/01/2026, 10:00 am - Asha: hi\n" + " ".repeat(6 * 1024 * 1024), method: 8, claimedSize: 50 }));
    expect(await errorFor(bomb)).toMatch(/too large to unpack/i);
  });

  it("rejects a .zip without a chat text file", async () => {
    expect(await errorFor(file("photos.zip", zip({ name: "img.jpg", data: "x" })))).toMatch(/chat/i);
  });

  it("reads a .eml file without quoted history or signature", async () => {
    const eml = [
      "Subject: New landing page",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "We need a landing page with a contact form.",
      "",
      "-- ",
      "Meera Rao",
      "",
      "On Mon, 12 Jan 2026 at 10:00, Ravi <ravi@example.test> wrote:",
      "> Old quoted line",
    ].join("\r\n");
    const result = await readMessageFile(file("client.eml", eml));
    expect("error" in result).toBe(false);
    if ("error" in result) return;
    expect(result.text).toContain("We need a landing page with a contact form.");
    expect(result.text).not.toContain("Meera Rao");
    expect(result.text).not.toContain("Old quoted line");
  });
});

describe("layout and encoding in real files", () => {
  const latin = (text: string) => new Uint8Array(Array.from(text, (char) => char.charCodeAt(0)));

  it.each(["windows-1252", "iso-8859-1"])("reads an 8-bit %s .eml", async (charset) => {
    const eml = `Subject: Caf\xe9\nContent-Type: text/plain; charset=${charset}\nContent-Transfer-Encoding: 8bit\n\nR\xe9sum\xe9 page needed.`;
    await expect(readMessageFile(file("a.eml", latin(eml)))).resolves.toEqual({ text: "Subject: Café\n\nRésumé page needed." });
  });

  it("reads an 8-bit UTF-8 .eml, even when labelled us-ascii", async () => {
    for (const charset of ["utf-8", "us-ascii"]) {
      const eml = `Subject: ₹\nContent-Type: text/plain; charset=${charset}\n\nBudget ₹15,000`;
      await expect(readMessageFile(file("a.eml", eml))).resolves.toEqual({ text: "Subject: ₹\n\nBudget ₹15,000" });
    }
  });

  it("still refuses a binary .eml", async () => {
    expect(await errorFor(file("a.eml", new Uint8Array([1, 0, 2, 3])))).toMatch(/plain text/i);
  });

  it("keeps the cells of a Word table row on one line", async () => {
    const cell = (text: string) => `<w:tc>${text ? paragraph(text) : "<w:p/>"}</w:tc>`;
    const body = `<w:tbl><w:tr>${cell("Logo")}${cell("₹15,000")}</w:tr><w:tr>${cell("Site")}${cell("")}</w:tr></w:tbl>${paragraph("End")}`;
    await expect(readMessageFile(docx(body))).resolves.toEqual({ text: "Logo | ₹15,000\nSite\nEnd" });
  });

  it("puts a space in a PDF line only where there is a real gap", async () => {
    const input = pdf(["Logo) Tj 200 0 Td (15000", "Hel) Tj 18 0 Td (lo"]);
    const result = await readMessageFile(file("a.pdf", input));
    expect(result).toEqual({ text: expect.stringMatching(/^Logo 15000\s+Hello$/) });
  });
});
