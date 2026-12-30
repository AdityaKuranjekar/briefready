import { unmask, type MaskEntry, type MaskKind } from "../../privacy/mask";
import { Button } from "../Buttons";
import "./media.css";

/** Kinds that can never be shown to AI. */
export const LOCKED_KINDS: ReadonlySet<MaskKind> = new Set([
  "CARD",
  "AADHAAR",
  "PAN",
  "BANK",
  "SECRET",
]);

const KIND_LABELS: Record<MaskKind, string> = {
  NAME: "Name",
  PHONE: "Phone",
  EMAIL: "Email",
  ADDRESS: "Address",
  UPI: "UPI ID",
  URL: "Private link",
  GSTIN: "GSTIN",
  CARD: "Card",
  AADHAAR: "Aadhaar",
  PAN: "PAN",
  BANK: "Bank",
  SECRET: "Secret",
};

export function canShowKind(kind: MaskKind): boolean {
  return !LOCKED_KINDS.has(kind);
}

/** Restores only the allowed entries the user chose to show. Locked kinds stay masked. */
export function applyVisibility(
  maskedText: string,
  entries: readonly MaskEntry[],
  shown: ReadonlySet<string>,
): string {
  const allowed = entries.filter((entry) => canShowKind(entry.kind) && shown.has(entry.placeholder));
  return unmask(maskedText, allowed);
}

export interface HiddenListProps {
  entries: readonly MaskEntry[];
  shown: ReadonlySet<string>;
  onToggle: (placeholder: string) => void;
}

export function HiddenList({ entries, shown, onToggle }: HiddenListProps) {
  if (!entries.length) return null;

  return (
    <section className="media-hidden" aria-label="Hidden details">
      <h3>Hidden before AI reads this</h3>
      <p className="quiet">
        Everything below is hidden by default. Card, Aadhaar, PAN, bank details, and secrets can never be shown.
      </p>
      <ul className="media-hidden-list">
        {entries.map((entry) => {
          const locked = !canShowKind(entry.kind);
          const isShown = !locked && shown.has(entry.placeholder);
          return (
            <li key={entry.placeholder} className="media-hidden-item">
              <div className="media-hidden-info">
                <span className="media-tag">{KIND_LABELS[entry.kind]}</span>
                <span className="media-val">{locked ? entry.placeholder : entry.value}</span>
              </div>
              {locked ? (
                <span className="media-locked" aria-label={`${KIND_LABELS[entry.kind]} is always hidden`}>
                  Hidden (Always hidden)
                </span>
              ) : (
                <div className="media-toggle" role="group" aria-label={`Visibility for ${KIND_LABELS[entry.kind]}`}>
                  <Button
                    className={isShown ? "txt" : "line"}
                    aria-pressed={!isShown}
                    onClick={() => { if (isShown) onToggle(entry.placeholder); }}
                  >
                    Hidden
                  </Button>
                  <Button
                    className={isShown ? "line" : "txt"}
                    aria-pressed={isShown}
                    onClick={() => { if (!isShown) onToggle(entry.placeholder); }}
                  >
                    Show to AI
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
