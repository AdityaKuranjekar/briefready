import { useEffect, useId, useState } from "react";
import type { Brief } from "../../engine/types";
import {
  buildEstimate,
  clearEstimate,
  EMPTY_ROW,
  emptyDraft,
  formatEstimateText,
  formatHoursRange,
  formatRupeeRange,
  loadEstimate,
  saveEstimate,
  type EstimateDraft,
  type RowInput,
} from "./estimate";
import "./estimate.css";

export interface EstimateProps {
  brief: Brief;
}

const STATUS_LABEL = {
  confirmed: "Confirmed",
  unclear: "Open",
  missing: "Open",
} as const;

export function Estimate({ brief }: EstimateProps) {
  const headingId = useId();
  const rateId = useId();
  const source = brief.source;
  const [draft, setDraft] = useState<EstimateDraft>(() => loadEstimate(source));
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setDraft(loadEstimate(source));
    setNotice("");
  }, [source]);

  const summary = buildEstimate(brief, draft);

  function updateDraft(next: EstimateDraft) {
    setDraft(next);
    setNotice("");
    saveEstimate(source, next);
  }

  function setRate(value: string) {
    updateDraft({ ...draft, rate: value });
  }

  function setRowField(id: string, field: keyof RowInput, value: string) {
    const current = draft.rows[id] ?? EMPTY_ROW;
    updateDraft({
      ...draft,
      rows: {
        ...draft.rows,
        [id]: { ...current, [field]: value },
      },
    });
  }

  function reset() {
    clearEstimate(source);
    setDraft(emptyDraft());
    setNotice("Cleared.");
  }

  async function copyText() {
    const text = formatEstimateText(brief, summary);
    try {
      await navigator.clipboard.writeText(text);
      setNotice("Copied price sheet.");
    } catch {
      setNotice("Could not copy here.");
    }
  }

  return (
    <section className="est-sheet" aria-labelledby={headingId}>
      <div className="est-head">
        <h2 id={headingId}>Price sheet</h2>
        <p className="quiet est-note">Kept only on this device.</p>
      </div>

      <div className="est-rate">
        <label htmlFor={rateId}>Hourly rate (₹)</label>
        <input
          id={rateId}
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={draft.rate}
          placeholder="Your rate"
          onChange={(event) => setRate(event.target.value)}
        />
      </div>

      {summary.rows.length === 0 ? (
        <p className="quiet est-empty">No points to price yet.</p>
      ) : (
        <>
          <ul className="est-rows">
            {summary.rows.map((row) => {
              const input = draft.rows[row.id] ?? EMPTY_ROW;
              const amountText =
                summary.rate !== null && row.hasHours
                  ? formatRupeeRange(row.lowRupees, row.highRupees)
                  : "-";

              return (
                <li key={row.id} className="est-row">
                  <div className="est-point">
                    <div className="est-point-title">{row.title}</div>
                    <span className={`est-badge t-${row.group}`}>{STATUS_LABEL[row.group]}</span>
                  </div>

                  {row.open ? (
                    <div className="est-hours is-range">
                      <label className="est-field">
                        <span>Low hours</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          aria-label={`Low hours for ${row.title}`}
                          value={input.low}
                          placeholder="Low"
                          onChange={(event) => setRowField(row.id, "low", event.target.value)}
                        />
                      </label>
                      <label className="est-field">
                        <span>High hours</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          aria-label={`High hours for ${row.title}`}
                          value={input.high}
                          placeholder="High"
                          onChange={(event) => setRowField(row.id, "high", event.target.value)}
                        />
                      </label>
                    </div>
                  ) : (
                    <div className="est-hours">
                      <label className="est-field">
                        <span>Hours</span>
                        <input
                          type="number"
                          inputMode="decimal"
                          min="0"
                          step="any"
                          aria-label={`Hours for ${row.title}`}
                          value={input.hours}
                          placeholder="Hours"
                          onChange={(event) => setRowField(row.id, "hours", event.target.value)}
                        />
                      </label>
                    </div>
                  )}

                  <div className="est-amount" aria-label={`Amount for ${row.title}`}>
                    {amountText}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="est-total" aria-live="polite">
            <div className="est-total-line">
              <span className="est-total-label">Total</span>
              <span className="est-total-value">
                {summary.rate !== null && summary.hasAnyHours
                  ? formatRupeeRange(summary.totalLowRupees, summary.totalHighRupees)
                  : "-"}
              </span>
            </div>
            {summary.hasAnyHours ? (
              <p className="est-total-hours">
                {formatHoursRange(summary.totalLowHours, summary.totalHighHours)}
              </p>
            ) : (
              <p className="est-total-hours">Type your rate and hours to see the total.</p>
            )}
            {summary.hasOpen && (
              <p className="est-range-note">
                Open points take a low and high range because they are not settled yet.
              </p>
            )}
          </div>

          <div className="est-actions">
            <button type="button" className="button primary" onClick={() => void copyText()}>
              Copy as text
            </button>
            <button type="button" className="button line" onClick={reset}>
              Clear
            </button>
            {notice && (
              <span role="status" className="est-status">
                {notice}
              </span>
            )}
          </div>
        </>
      )}
    </section>
  );
}
