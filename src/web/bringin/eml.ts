const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeBytes(bytes: Uint8Array, charset: string): string {
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

function decodeBase64(text: string, charset: string): string {
  const clean = text.replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return decodeBytes(bytes, charset);
}

function decodeQuotedPrintable(text: string, charset: string): string {
  const unfolded = text.replace(/=\r?\n/g, "");
  const out: number[] = [];
  for (let i = 0; i < unfolded.length; i++) {
    if (unfolded[i] === "=" && /^[0-9a-f]{2}/i.test(unfolded.slice(i + 1, i + 3))) {
      out.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      out.push(unfolded.charCodeAt(i) & 0xff);
    }
  }
  return decodeBytes(new Uint8Array(out), charset);
}

function decodeHeaderWords(value: string): string {
  return value.replace(/=\?([^?]+)\?([bq])\?([^?]+)\?=/gi, (whole, charset: string, mode: string, data: string) => {
    try {
      if (mode.toLowerCase() === "b") return decodeBase64(data, charset);
      return decodeQuotedPrintable(data.replace(/_/g, " "), charset);
    } catch {
      return whole;
    }
  });
}

function parseHeaders(block: string): Record<string, string> {
  const headers: Record<string, string> = {};
  const unfolded = block.replace(/\n[ \t]+/g, " ");
  for (const line of unfolded.split("\n")) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    headers[key] = val;
  }
  return headers;
}

function headerParam(header: string, name: string): string {
  const match = new RegExp(`${name}\\s*=\\s*(?:"([^"]+)"|([^;\\s]+))`, "i").exec(header);
  return (match?.[1] ?? match?.[2] ?? "").trim();
}

function decodeBody(raw: string, encoding: string, charset: string): string {
  const enc = encoding.toLowerCase();
  try {
    if (enc === "base64") return decodeBase64(raw, charset);
    if (enc === "quoted-printable") return decodeQuotedPrintable(raw, charset);
  } catch {
    // Fall back to raw text if transfer decoding fails.
  }
  return raw;
}

function htmlToText(html: string): string {
  const stripped = html
    .replace(/<(style|script|head)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return stripped.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (whole, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
    const code = name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

function extractEntityText(raw: string): { plain: string | null; html: string | null; subject: string } {
  const split = raw.indexOf("\n\n");
  if (split < 0) return { plain: raw.trim(), html: null, subject: "" };

  const headers = parseHeaders(raw.slice(0, split));
  const body = raw.slice(split + 2);
  const subject = headers.subject ? decodeHeaderWords(headers.subject).trim() : "";
  const disposition = (headers["content-disposition"] ?? "").toLowerCase();
  if (disposition.startsWith("attachment")) return { plain: null, html: null, subject };

  const contentType = headers["content-type"] ?? "text/plain; charset=utf-8";
  const mime = (contentType.split(";")[0] ?? "text/plain").trim().toLowerCase();
  const charset = headerParam(contentType, "charset") || "utf-8";
  const encoding = headers["content-transfer-encoding"] ?? "";

  if (mime.startsWith("multipart/")) {
    const boundary = headerParam(contentType, "boundary");
    if (!boundary) return { plain: null, html: null, subject };
    const marker = `--${boundary}`;
    const chunks = body.split(marker).slice(1);
    let plain: string | null = null;
    let html: string | null = null;
    for (const chunk of chunks) {
      if (chunk.startsWith("--")) break;
      const part = chunk.replace(/^\n/, "").replace(/\n$/, "");
      const sub = extractEntityText(part);
      if (sub.plain && !plain) plain = sub.plain;
      if (sub.html && !html) html = sub.html;
    }
    return { plain, html, subject };
  }

  const decoded = decodeBody(body, encoding, charset);
  if (mime === "text/plain") return { plain: decoded, html: null, subject };
  if (mime === "text/html") return { plain: null, html: htmlToText(decoded), subject };
  return { plain: null, html: null, subject };
}

const REPLY_CUTOFF = [
  /^On .+wrote:\s*$/i,
  /^-{2,}\s*Original Message\s*-{2,}\s*$/i,
  /^_{5,}\s*$/,
];

const MOBILE_SIG = /^(?:Sent from my (?:iPhone|iPad|Android|Galaxy|Pixel|Samsung|mobile|phone)|Get Outlook for (?:iOS|Android)|Sent from (?:Mail for Windows|Yahoo Mail))/i;

function stripHistoryAndSignature(body: string): string {
  const lines = body.replace(/\r\n?/g, "\n").split("\n");
  const kept: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const trimmed = line.trim();

    // Standard RFC 3676 signature delimiter.
    if (line === "-- " || trimmed === "--") break;
    if (MOBILE_SIG.test(trimmed)) break;
    if (REPLY_CUTOFF.some((pattern) => pattern.test(trimmed))) break;

    // Two-line wrapped "On <date>, <name>\nwrote:" header.
    if (/^On\s+.+/i.test(trimmed) && i + 1 < lines.length && /wrote:\s*$/i.test(lines[i + 1]!.trim())) {
      break;
    }

    // Outlook header block: "From: ..." followed closely by "Sent:" or "Date:".
    if (/^From:\s+.+/i.test(trimmed)) {
      const nextFew = lines.slice(i + 1, i + 4).join("\n");
      if (/^(?:Sent|Date):/im.test(nextFew)) break;
    }

    // Drop inline quoted lines.
    if (/^>/.test(trimmed)) continue;

    kept.push(line.trimEnd());
  }

  return kept.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Extracts readable text from a .eml file with quoted history and signatures removed. */
export function parseEml(raw: string): string {
  const normalized = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const { plain, html, subject } = extractEntityText(normalized);
  const body = stripHistoryAndSignature(plain ?? html ?? "");
  if (!body) return "";
  const cleanSubject = subject.replace(/^(?:(?:re|fwd|fw)\s*:\s*)+/i, "").trim();
  if (!cleanSubject) return body;
  return `Subject: ${cleanSubject}\n\n${body}`;
}
