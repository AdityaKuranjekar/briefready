import { useId, useState } from "react";
import {
  EMPTY_TERMS,
  TERMS_PLACEHOLDERS,
  clearTerms,
  hasTerms,
  loadTerms,
  saveTerms,
  type StandardTerms,
} from "./store";
import "./terms.css";

export interface TermsPanelProps {
  onChange?: (terms: StandardTerms) => void;
}

export function TermsPanel({ onChange }: TermsPanelProps) {
  const headingId = useId();
  const [saved, setSaved] = useState<StandardTerms>(() => loadTerms());
  const [draft, setDraft] = useState<StandardTerms>(saved);
  const [notice, setNotice] = useState("");

  function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const next = saveTerms(draft);
    setSaved(next);
    setDraft(next);
    setNotice(hasTerms(next) ? "Saved on this device." : "Terms cleared.");
    onChange?.(next);
  }

  function handleClear() {
    clearTerms();
    const empty = { ...EMPTY_TERMS };
    setSaved(empty);
    setDraft(empty);
    setNotice("Terms cleared.");
    onChange?.(empty);
  }

  const canClear = hasTerms(draft) || hasTerms(saved);

  return (
    <section className="br-terms-panel" aria-labelledby={headingId}>
      <div className="br-terms-head">
        <h3 id={headingId}>Your standard terms</h3>
        <p className="quiet">Saved once on this device. Added to your scope agreement when filled in.</p>
      </div>

      <form onSubmit={handleSave} className="br-terms-form">
        <label className="br-terms-field">
          <span>Payment</span>
          <textarea
            rows={2}
            value={draft.payment}
            onChange={(event) => {
              setDraft((prev) => ({ ...prev, payment: event.target.value }));
              setNotice("");
            }}
            placeholder={TERMS_PLACEHOLDERS.payment}
          />
        </label>

        <label className="br-terms-field">
          <span>Revisions</span>
          <textarea
            rows={2}
            value={draft.revisions}
            onChange={(event) => {
              setDraft((prev) => ({ ...prev, revisions: event.target.value }));
              setNotice("");
            }}
            placeholder={TERMS_PLACEHOLDERS.revisions}
          />
        </label>

        <label className="br-terms-field">
          <span>What is not included</span>
          <textarea
            rows={2}
            value={draft.notIncluded}
            onChange={(event) => {
              setDraft((prev) => ({ ...prev, notIncluded: event.target.value }));
              setNotice("");
            }}
            placeholder={TERMS_PLACEHOLDERS.notIncluded}
          />
        </label>

        <div className="br-terms-actions">
          <button type="submit" className="button primary">
            Save terms
          </button>
          {canClear && (
            <button type="button" className="button txt" onClick={handleClear}>
              Clear
            </button>
          )}
          {notice && (
            <span role="status" className="br-terms-status">
              {notice}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
