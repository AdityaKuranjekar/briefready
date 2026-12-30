import type { Brief, Item } from "../../engine/types";
import { groupOf, type Group } from "../marks";

export interface RowInput {
  hours: string;
  low: string;
  high: string;
}

export interface EstimateDraft {
  rate: string;
  rows: Record<string, RowInput>;
}

export interface EstimateRow {
  id: string;
  title: string;
  group: Group;
  open: boolean;
  hasHours: boolean;
  lowHours: number;
  highHours: number;
  lowRupees: number;
  highRupees: number;
}

export interface EstimateSummary {
  rate: number | null;
  rows: EstimateRow[];
  totalLowHours: number;
  totalHighHours: number;
  totalLowRupees: number;
  totalHighRupees: number;
  hasOpen: boolean;
  hasAnyHours: boolean;
}

export const EMPTY_ROW: RowInput = { hours: "", low: "", high: "" };

export function emptyDraft(): EstimateDraft {
  return { rate: "", rows: {} };
}

export function isOpenItem(item: Item): boolean {
  return groupOf(item) !== "confirmed";
}

export function parseNonNegative(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  const value = Number(clean);
  // Past this the number is a typing slip, and the total would stop being readable.
  if (!Number.isFinite(value) || value < 0 || value > 1_000_000) return null;
  return value;
}

function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatHours(value: number): string {
  return String(roundHours(value));
}

export function formatHoursRange(low: number, high: number): string {
  const lo = roundHours(low);
  const hi = roundHours(high);
  return lo === hi ? `${lo} hr` : `${lo} to ${hi} hr`;
}

export function formatIndianDigits(value: number): string {
  const whole = Math.round(Math.abs(value));
  const digits = String(whole);
  if (digits.length <= 3) return value < 0 ? `-${digits}` : digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${value < 0 ? "-" : ""}${grouped},${lastThree}`;
}

export function formatRupees(amount: number): string {
  return `₹${formatIndianDigits(amount)}`;
}

/** A rate keeps its paise, so the lines and the total agree. */
export function formatRate(rate: number): string {
  const paise = Math.round((rate % 1) * 100);
  return paise ? `₹${formatIndianDigits(Math.trunc(rate))}.${String(paise).padStart(2, "0")}` : formatRupees(rate);
}

export function formatRupeeRange(low: number, high: number): string {
  const lo = Math.round(low);
  const hi = Math.round(high);
  return lo === hi ? formatRupees(lo) : `${formatRupees(lo)} to ${formatRupees(hi)}`;
}

export function buildEstimate(brief: Brief, draft: EstimateDraft): EstimateSummary {
  const rate = parseNonNegative(draft.rate);
  let totalLowHours = 0;
  let totalHighHours = 0;
  let totalLowRupees = 0;
  let totalHighRupees = 0;
  let hasOpen = false;
  let hasAnyHours = false;

  const rows: EstimateRow[] = brief.items.map((item) => {
    const group = groupOf(item);
    const open = group !== "confirmed";
    if (open) hasOpen = true;

    const input = draft.rows[item.id] ?? EMPTY_ROW;
    let hasHours = false;
    let lowHours = 0;
    let highHours = 0;

    if (open) {
      const lo = parseNonNegative(input.low);
      const hi = parseNonNegative(input.high);
      hasHours = lo !== null || hi !== null;
      if (lo !== null && hi !== null) {
        lowHours = Math.min(lo, hi);
        highHours = Math.max(lo, hi);
      } else if (lo !== null) {
        lowHours = lo;
        highHours = lo;
      } else if (hi !== null) {
        lowHours = 0;
        highHours = hi;
      }
    } else {
      const h = parseNonNegative(input.hours);
      hasHours = h !== null;
      lowHours = h ?? 0;
      highHours = h ?? 0;
    }

    if (hasHours) hasAnyHours = true;

    const lowRupees = rate !== null ? Math.round(lowHours * rate) : 0;
    const highRupees = rate !== null ? Math.round(highHours * rate) : 0;

    totalLowHours += lowHours;
    totalHighHours += highHours;
    // Totals sum the whole-rupee row values so every line adds up exactly.
    totalLowRupees += lowRupees;
    totalHighRupees += highRupees;

    return {
      id: item.id,
      title: item.title,
      group,
      open,
      hasHours,
      lowHours,
      highHours,
      lowRupees,
      highRupees,
    };
  });

  return {
    rate,
    rows,
    totalLowHours: roundHours(totalLowHours),
    totalHighHours: roundHours(totalHighHours),
    totalLowRupees,
    totalHighRupees,
    hasOpen,
    hasAnyHours,
  };
}

export function formatEstimateText(brief: Brief, summary: EstimateSummary): string {
  const lines: string[] = [];
  const heading = brief.summary?.trim();
  lines.push(heading ? `Price sheet: ${heading}` : "Price sheet");
  lines.push(summary.rate !== null ? `Rate: ${formatRate(summary.rate)} per hour` : "Rate: not set");
  lines.push("");

  for (const row of summary.rows) {
    const tag = row.open ? " (open)" : "";
    if (!row.hasHours) {
      lines.push(`- ${row.title}${tag}: hours not set`);
    } else if (summary.rate === null) {
      lines.push(`- ${row.title}${tag}: ${formatHoursRange(row.lowHours, row.highHours)}`);
    } else {
      lines.push(
        `- ${row.title}${tag}: ${formatHoursRange(row.lowHours, row.highHours)}, ${formatRupeeRange(row.lowRupees, row.highRupees)}`,
      );
    }
  }

  lines.push("");
  if (summary.rate !== null && summary.hasAnyHours) {
    lines.push(
      `Total: ${formatHoursRange(summary.totalLowHours, summary.totalHighHours)}, ${formatRupeeRange(summary.totalLowRupees, summary.totalHighRupees)}`,
    );
  } else if (summary.hasAnyHours) {
    lines.push(`Total: ${formatHoursRange(summary.totalLowHours, summary.totalHighHours)}`);
  } else {
    lines.push("Total: not set");
  }

  if (summary.hasOpen) {
    lines.push("Open points use a low and high range because they are not settled yet.");
  }

  return lines.join("\n");
}

function hashSource(source: string): string {
  let hash = 2166136261;
  for (let i = 0; i < source.length; i++) {
    hash ^= source.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function sourceOf(target: Brief | string): string {
  return typeof target === "string" ? target : target.source;
}

export function storageKeyFor(target: Brief | string): string {
  return `briefready.estimate.v1.${hashSource(sourceOf(target))}`;
}

function defaultStorage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanField(value: unknown): string {
  return typeof value === "string" ? value.slice(0, 24) : "";
}

export function loadEstimate(target: Brief | string, storage: Storage | undefined = defaultStorage()): EstimateDraft {
  try {
    const raw = storage?.getItem(storageKeyFor(target));
    if (!raw) return emptyDraft();
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return emptyDraft();
    const rate = cleanField(parsed.rate);
    const rows: Record<string, RowInput> = {};
    if (isRecord(parsed.rows)) {
      for (const [id, entry] of Object.entries(parsed.rows)) {
        if (!isRecord(entry)) continue;
        rows[id] = {
          hours: cleanField(entry.hours),
          low: cleanField(entry.low),
          high: cleanField(entry.high),
        };
      }
    }
    return { rate, rows };
  } catch {
    return emptyDraft();
  }
}

export function saveEstimate(
  target: Brief | string,
  draft: EstimateDraft,
  storage: Storage | undefined = defaultStorage(),
): void {
  try {
    storage?.setItem(storageKeyFor(target), JSON.stringify(draft));
  } catch {
    // Ignore storage quota or private mode errors.
  }
}

export function clearEstimate(target: Brief | string, storage: Storage | undefined = defaultStorage()): void {
  try {
    storage?.removeItem(storageKeyFor(target));
  } catch {
    // Ignore storage errors.
  }
}
