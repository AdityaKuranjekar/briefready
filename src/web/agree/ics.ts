import type { Brief } from "../../engine/types";
import { rowTitle } from "../../reply";

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const encoder = new TextEncoder();

function oneLine(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseDate(date: string): { year: number; month: number; day: number } | null {
  const match = DATE_RE.exec(date.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Returns true only for real YYYY-MM-DD calendar dates. */
export function isValidDate(date: string): boolean {
  return parseDate(date) !== null;
}

export function briefHeading(brief: Brief): string {
  if (brief.summary?.trim()) {
    return oneLine(brief.summary).replace(/\.$/, "").slice(0, 90);
  }
  const first = brief.items.find((item) => item.label !== "missing") ?? brief.items[0];
  return first ? oneLine(rowTitle(first)).slice(0, 90) : "Project scope";
}

function escapeIcsText(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .replaceAll("\n", "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
}

/** Folds one RFC 5545 content line to at most 75 UTF-8 octets per line. */
function foldLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  let limit = 75;

  for (const char of line) {
    const charBytes = encoder.encode(char).length;
    if (currentBytes + charBytes > limit) {
      parts.push(current);
      current = " " + char;
      currentBytes = 1 + charBytes;
      limit = 75;
    } else {
      current += char;
      currentBytes += charBytes;
    }
  }
  if (current) parts.push(current);
  return parts.join("\r\n");
}

function formatUtcStamp(date: Date): string {
  return (
    String(date.getUTCFullYear()) +
    pad2(date.getUTCMonth() + 1) +
    pad2(date.getUTCDate()) +
    "T" +
    pad2(date.getUTCHours()) +
    pad2(date.getUTCMinutes()) +
    pad2(date.getUTCSeconds()) +
    "Z"
  );
}

function formatDateValue(year: number, month: number, day: number): string {
  return String(year) + pad2(month) + pad2(day);
}

function buildDescription(brief: Brief): string {
  const openQuestions = [...brief.questions, ...brief.laterQuestions];
  if (openQuestions.length > 0) {
    const lines = [
      "Check open points before starting work:",
      ...openQuestions.map((question, index) => `${index + 1}. ${question.ask}`),
    ];
    return lines.join("\n");
  }
  return `Follow up on the scope agreement for ${briefHeading(brief)}.`;
}

export interface IcsOptions {
  now?: Date;
  uid?: string;
}

/** Builds a valid RFC 5545 .ics all-day follow-up reminder for the chosen YYYY-MM-DD date. */
export function buildFollowUpIcs(brief: Brief, date: string, options: IcsOptions = {}): string {
  const parsed = parseDate(date);
  if (!parsed) {
    throw new Error("Invalid follow-up date. Use YYYY-MM-DD.");
  }

  const next = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + 1));
  const startValue = formatDateValue(parsed.year, parsed.month, parsed.day);
  const endValue = formatDateValue(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
  const now = options.now ?? new Date();
  const stamp = formatUtcStamp(now);
  const uid = options.uid ?? `followup-${startValue}-${stamp}@briefready`;
  const summary = `Follow up: ${briefHeading(brief)}`;
  const description = buildDescription(brief);

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//BriefReady//Scope Agreement//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${startValue}`,
    `DTEND;VALUE=DATE:${endValue}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return lines.map(foldLine).join("\r\n") + "\r\n";
}

export function icsFilename(_brief: Brief, date: string): string {
  const clean = date.trim().replace(/[^0-9-]/g, "");
  return clean ? `follow-up-${clean}.ics` : "follow-up.ics";
}
