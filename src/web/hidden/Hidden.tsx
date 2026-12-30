import { useId, useMemo } from "react";
import { mask, type MaskKind } from "../../privacy/mask";
import { hideExtra } from "./words";
import "./hidden.css";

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
