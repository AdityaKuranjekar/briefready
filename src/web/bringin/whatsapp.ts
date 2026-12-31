import { MESSAGE_LIMIT } from "../state";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface ChatLine {
  speaker: string;
  text: string;
  day: number | null;
}

export interface ChatExport {
  speakers: string[];
  lines: ChatLine[];
  droppedMedia: number;
}

export interface PickOptions {
  speakers?: string[];
  days?: number | null;
  limit?: number;
  now?: number;
}

export interface PickResult {
  text: string;
  used: number;
  total: number;
  trimmed: boolean;
}

const MARKS = /[\uFEFF\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const SPACES = /[\u00A0\u202F]/g;

// Android: "12/01/2026, 09:15 am - Name: text" or "12/01/26, 21:15 - System line"
const ANDROID_LINE = /^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?\s+-\s+(.+)$/i;
// iPhone: "[05/02/26, 14:11:10] Name: text" or "[05/02/2026, 2:11:10 PM] System line"
const IPHONE_LINE = /^\[(\d{1,4})[./-](\d{1,2})[./-](\d{1,4}),?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?\]\s+(.+)$/i;

const SPEAKER_SPLIT = /^([^:\r\n]+):(?:\s(.*)|$)/;

const MEDIA_PLACEHOLDER = /^(?:<media omitted>|(?:image|video|audio|sticker|gif|document|contact card)\s+omitted|<attached:\s*[^>]+>|.+\(file attached\))$/i;
const SYSTEM_PLACEHOLDER = /^(?:messages and calls are end-to-end encrypted.*|this message was deleted\.?|you deleted this message\.?|waiting for this message\.?|null)$/i;

interface RawLine {
  date: [number, number, number];
  speaker: string;
  text: string;
}

function cleanLine(line: string): string {
  return line.replace(MARKS, "").replace(SPACES, " ");
}

function parseYear(raw: number): number {
  return raw < 100 ? 2000 + raw : raw;
}

function resolveDateOrder(dates: [number, number, number][]): "ymd" | "dmy" | "mdy" {
  for (const [a] of dates) {
    if (a > 31) return "ymd";
  }
  let sawFirstOver12 = false;
  let sawSecondOver12 = false;
  for (const [a, b] of dates) {
    if (a > 12) sawFirstOver12 = true;
    if (b > 12) sawSecondOver12 = true;
  }
  if (sawSecondOver12 && !sawFirstOver12) return "mdy";
  return "dmy";
}

function toDayMs(tuple: [number, number, number], order: "ymd" | "dmy" | "mdy"): number | null {
  const [a, b, c] = tuple;
  const year = order === "ymd" ? a : parseYear(c);
  const month = order === "ymd" ? b : order === "mdy" ? a : b;
  const day = order === "ymd" ? c : order === "mdy" ? b : a;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return Date.UTC(year, month - 1, day);
}

/** Parses a WhatsApp export (.txt content). Returns null if the text is not a WhatsApp chat. */
export function parseWhatsApp(raw: string): ChatExport | null {
  const rows = raw.replace(/\r\n?/g, "\n").split("\n");
  const collected: RawLine[] = [];
  let current: RawLine | null = null;
  let stamped = 0;
  let droppedMedia = 0;
  // A message with no words of its own is kept only if caption lines follow it.
  const keep = () => {
    if (current?.text) collected.push(current);
    current = null;
  };

  for (const rawRow of rows) {
    const line = cleanLine(rawRow);
    const match = IPHONE_LINE.exec(line) ?? ANDROID_LINE.exec(line);
    if (match) {
      stamped++;
      keep();
      const date: [number, number, number] = [Number(match[1]), Number(match[2]), Number(match[3])];
      const rest = match[4]!.trim();
      const split = SPEAKER_SPLIT.exec(rest);
      if (!split) {
        if (MEDIA_PLACEHOLDER.test(rest)) droppedMedia++;
        continue;
      }
      const speaker = split[1]!.trim();
      const body = (split[2] ?? "").trim();
      if (!body) continue;
      if (MEDIA_PLACEHOLDER.test(body)) {
        droppedMedia++;
        current = { date, speaker, text: "" };
        continue;
      }
      if (SYSTEM_PLACEHOLDER.test(body)) continue;
      current = { date, speaker, text: body };
    } else if (current) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (MEDIA_PLACEHOLDER.test(trimmed)) {
        droppedMedia++;
        continue;
      }
      if (SYSTEM_PLACEHOLDER.test(trimmed)) continue;
      current.text += (current.text ? "\n" : "") + trimmed;
    }
  }
  keep();

  if (stamped === 0) return null;
  const order = resolveDateOrder(collected.map((item) => item.date));
  const lines: ChatLine[] = collected.map((item) => ({
    speaker: item.speaker,
    text: item.text,
    day: toDayMs(item.date, order),
  }));
  const speakers = [...new Set(lines.map((line) => line.speaker))];
  return { speakers, lines, droppedMedia };
}

function sliceTail(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  let start = text.length - maxChars;
  const code = text.charCodeAt(start);
  // Avoid cutting a UTF-16 surrogate pair in half.
  if (code >= 0xdc00 && code <= 0xdfff && start + 1 < text.length) start++;
  return text.slice(start);
}

/** Filters chat lines by speaker and last N days, keeping the newest messages within the limit. */
export function pickChatMessages(chat: ChatExport, options: PickOptions = {}): PickResult {
  const limit = options.limit ?? MESSAGE_LIMIT;
  const allowed = options.speakers !== undefined ? new Set(options.speakers) : null;
  if (limit <= 0 || (allowed && allowed.size === 0)) {
    return { text: "", used: 0, total: 0, trimmed: false };
  }

  let matched = allowed ? chat.lines.filter((line) => allowed.has(line.speaker)) : chat.lines;

  if (options.days && options.days > 0) {
    let anchor = options.now ?? null;
    if (anchor === null) {
      for (const line of chat.lines) {
        if (line.day !== null && (anchor === null || line.day > anchor)) anchor = line.day;
      }
    }
    if (anchor !== null) {
      const cutoff = anchor - options.days * DAY_MS;
      matched = matched.filter((line) => line.day === null || line.day >= cutoff);
    }
  }

  if (!matched.length) return { text: "", used: 0, total: 0, trimmed: false };

  const labelSpeakers = chat.speakers.length > 1;
  const formatted = matched.map((line) => (labelSpeakers ? `${line.speaker}: ${line.text}` : line.text));

  const kept: string[] = [];
  let length = 0;
  let trimmed = false;

  for (let i = formatted.length - 1; i >= 0; i--) {
    const entry = formatted[i]!;
    const sep = kept.length > 0 ? 1 : 0;
    if (length + sep + entry.length <= limit) {
      kept.push(entry);
      length += sep + entry.length;
    } else {
      trimmed = true;
      if (kept.length === 0) kept.push(sliceTail(entry, limit));
      break;
    }
  }

  kept.reverse();
  return {
    text: kept.join("\n").trim(),
    used: kept.length,
    total: matched.length,
    trimmed,
  };
}
