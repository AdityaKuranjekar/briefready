import { useId, useMemo } from "react";
import { mask, type MaskKind } from "../../privacy/mask";
import "./hidden.css";

export interface ExtraEntry {
  placeholder: string;
  value: string;
}

export interface HideExtraResult {
  text: string;
  entries: ExtraEntry[];
}

export interface HiddenItem {
  label: string;
  placeholder: string;
  value: string;
}

export interface HiddenSummary {
  items: HiddenItem[];
  summary: string;
}

export interface HiddenProps {
  message: string;
  extra: string;
  onExtra: (value: string) => void;
}

const KIND_LABELS: Record<MaskKind, string> = {
  EMAIL: "email",
  PHONE: "phone",
  UPI: "UPI",
  URL: "private link",
  PAN: "PAN",
  AADHAAR: "Aadhaar",
  BANK: "bank detail",
  ADDRESS: "address",
  NAME: "name",
  CARD: "card",
  GSTIN: "GSTIN",
  SECRET: "secret",
};

const KNOWN_PLACEHOLDER =
  "\\[(?:HIDDEN|EMAIL|PHONE|UPI|URL|PAN|AADHAAR|BANK|ADDRESS|NAME|CARD|GSTIN|SECRET)_\\d+\\]";

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Splits comma or newline separated words, trims each, and drops blanks and duplicates. */
export function parseExtraWords(words: readonly string[] | string): string[] {
  const raw = typeof words === "string" ? words.split(/[,\n]+/) : words;
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  return cleaned;
}

/** Swaps each extra word for [HIDDEN_1], [HIDDEN_2], etc. Same word keeps the same label, longest first. */
export function hideExtra(text: string, words: readonly string[] | string): HideExtraResult {
  if (!text) return { text, entries: [] };
  const list = parseExtraWords(words);
  if (!list.length) return { text, entries: [] };

  const sorted = [...list].sort((a, b) => b.length - a.length);
  const reserved = new Set<string>();
  for (const match of text.matchAll(/\[HIDDEN_\d+\]/g)) {
    reserved.add(match[0]);
  }

  let nextNumber = 1;
  const byKey = new Map<string, string>();
  const entries: ExtraEntry[] = [];
  const pattern = new RegExp(`(${KNOWN_PLACEHOLDER})|(${sorted.map(escapeRegExp).join("|")})`, "gi");

  const replaced = text.replace(pattern, (full, existing: string | undefined) => {
    if (existing && /^\[[A-Z]+_\d+\]$/.test(existing)) {
      return existing;
    }
    const key = full.toLowerCase();
    const known = byKey.get(key);
    if (known) return known;

    let candidate = `[HIDDEN_${nextNumber}]`;
    while (reserved.has(candidate)) {
      nextNumber += 1;
      candidate = `[HIDDEN_${nextNumber}]`;
    }
    nextNumber += 1;
    reserved.add(candidate);
    byKey.set(key, candidate);
    entries.push({ placeholder: candidate, value: full });
    return candidate;
  });

  return { text: replaced, entries };
}

/** Restores [HIDDEN_N] placeholders back to their original words in one pass. */
export function unhideExtra(text: string, entries: readonly ExtraEntry[]): string {
  if (!text || !entries.length) return text;
  const byPlaceholder = new Map<string, string>();
  const parts: string[] = [];
  for (const entry of entries) {
    if (byPlaceholder.has(entry.placeholder)) continue;
    byPlaceholder.set(entry.placeholder, entry.value);
    parts.push(escapeRegExp(entry.placeholder));
  }
  const regex = new RegExp(parts.join("|"), "g");
  return text.replace(regex, (token) => byPlaceholder.get(token) ?? token);
}

/** Runs mask() and hideExtra() on the message and builds the summary line. */
export function findHidden(message: string, extra: string): HiddenSummary {
  const masked = mask(message);
  const custom = hideExtra(masked.text, extra);
  const items: HiddenItem[] = [
    ...masked.entries.map((entry) => ({
      label: KIND_LABELS[entry.kind],
      placeholder: entry.placeholder,
      value: entry.value,
    })),
    ...custom.entries.map((entry) => ({
      label: "extra word",
      placeholder: entry.placeholder,
      value: entry.value,
    })),
  ];

  if (!items.length) {
    return { items, summary: "No personal details found yet" };
  }

  const labels: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!seen.has(item.label)) {
      seen.add(item.label);
      labels.push(item.label);
    }
  }
  const noun = items.length === 1 ? "detail" : "details";
  return {
    items,
    summary: `We will hide ${items.length} ${noun}: ${labels.join(", ")}`,
  };
}

export function Hidden({ message, extra, onExtra }: HiddenProps) {
  const inputId = useId();
  const { items, summary } = useMemo(() => findHidden(message, extra), [message, extra]);

  if (!message.trim() && !extra.trim()) {
    return null;
  }

  return (
    <details className="hidden-box">
      <summary className="hidden-summary">
        <span className="hidden-summary-text">{summary}</span>
        <span className="hidden-toggle">{items.length ? "See list" : "Add words"}</span>
      </summary>
      <div className="hidden-body">
        {items.length > 0 && (
          <ul className="hidden-list" aria-label="Details that will be hidden">
            {items.map((item) => (
              <li key={item.placeholder} className="hidden-row">
                <span className="hidden-label">{item.label}</span>
                <span className="hidden-value">{item.value}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="hidden-extra">
          <label htmlFor={inputId}>Extra words to hide</label>
          <input
            id={inputId}
            type="text"
            value={extra}
            onChange={(event) => onExtra(event.target.value)}
            placeholder="Company name, project name, separated by commas"
          />
          <p className="hidden-hint">Separate multiple words with commas.</p>
        </div>
      </div>
    </details>
  );
}
