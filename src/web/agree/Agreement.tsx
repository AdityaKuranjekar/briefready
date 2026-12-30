import { useId, useState } from "react";
import type { Brief, Item } from "../../engine/types";
import { rowTitle } from "../../reply";
import { groupOf } from "../marks";
import { briefHeading, buildFollowUpIcs, icsFilename, isValidDate } from "./ics";
import { loadTerms, termsLines } from "../terms/store";
import { TermsPanel } from "../terms/TermsPanel";
import "./print.css";

export interface AgreementProps {
  brief: Brief;
}

const OPEN_STATE_TEXT = {
  unclear: "Unclear",
  missing: "Missing",
} as const;

function itemQuotes(item: Item): string[] {
  return item.evidence
    .map((span) => span.quote.trim())
    .filter((quote) => quote.length > 0);
}

export function Agreement({ brief }: AgreementProps) {
  const dateId = useId();
  const [followUpDate, setFollowUpDate] = useState("");
  const [notice, setNotice] = useState("");
  const [terms, setTerms] = useState(loadTerms);

  const title = briefHeading(brief);
  const confirmed = brief.items.filter((item) => groupOf(item) === "confirmed");
  const openItems = brief.items.filter((item) => groupOf(item) !== "confirmed");
  const openQuestions = [...brief.questions, ...brief.laterQuestions];
  const canDownload = isValidDate(followUpDate);

  function handlePrint() {
    window.print();
  }

  function handleDownloadIcs() {
    if (!canDownload) {
      setNotice("Pick a valid date first.");
      return;
    }
    const content = buildFollowUpIcs(brief, followUpDate);
    const filename = icsFilename(brief, followUpDate);
    const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`Downloaded ${filename}.`);
  }

  return (
    <div className="agree-wrap">
      <details className="agree-no-print">
        <summary>Your standard terms</summary>
        <TermsPanel onChange={setTerms} />
      </details>
      <div className="agree-tools agree-no-print">
        <button type="button" className="button primary" onClick={handlePrint}>
          Print or save as PDF
        </button>

        <div className="agree-reminder">
          <div className="agree-date-field">
            <label htmlFor={dateId}>Follow-up date</label>
            <input
              id={dateId}
              type="date"
              value={followUpDate}
              onChange={(event) => {
                setFollowUpDate(event.target.value);
                setNotice("");
              }}
            />
          </div>
          <button
            type="button"
            className="button line"
            disabled={!canDownload}
            onClick={handleDownloadIcs}
          >
            Download reminder (.ics)
          </button>
        </div>
      </div>

      {notice && (
        <p role="status" className="agree-status agree-no-print">
          {notice}
        </p>
      )}

      <article className="agree-sheet" aria-label="Scope agreement">
        <header className="agree-head">
          <p className="agree-kicker">Scope agreement</p>
          <h2>{title}</h2>
        </header>

        <section className="agree-section">
          <h3>Confirmed points</h3>
          {confirmed.length === 0 ? (
            <p className="agree-note">No points are confirmed yet.</p>
          ) : (
            <ul className="agree-list">
              {confirmed.map((item) => {
                const quotes = itemQuotes(item);
                const answers = item.answers ?? [];
                const condition = item.condition?.trim();
                return (
                  <li key={item.id} className="agree-item t-confirmed">
                    <p className="agree-item-title">{rowTitle(item)}</p>
                    {quotes.map((quote, index) => (
                      <p key={index} className="agree-quote">
                        &ldquo;{quote}&rdquo;
                      </p>
                    ))}
                    {answers.map((answer, index) => (
                      <p key={index} className="agree-note">
                        Client answer: {answer.text}
                      </p>
                    ))}
                    {condition && (
                      <p className="agree-note">Condition: {condition}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="agree-section">
          <h3>Points still open</h3>
          {openItems.length === 0 && openQuestions.length === 0 ? (
            <p className="agree-note">All points are confirmed.</p>
          ) : (
            <>
              {openItems.length > 0 && (
                <ul className="agree-list">
                  {openItems.map((item) => {
                    const group = groupOf(item);
                    const stateWord = group === "missing" ? OPEN_STATE_TEXT.missing : OPEN_STATE_TEXT.unclear;
                    const quotes = itemQuotes(item);
                    return (
                      <li key={item.id} className={`agree-item t-${group}`}>
                        <p className="agree-item-title">
                          {rowTitle(item)}
                          <span className="agree-badge">({stateWord})</span>
                        </p>
                        {quotes.map((quote, index) => (
                          <p key={index} className="agree-quote">
                            &ldquo;{quote}&rdquo;
                          </p>
                        ))}
                        {item.reason.trim() && (
                          <p className="agree-note">{item.reason}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {openQuestions.length > 0 && (
                <div className="agree-questions">
                  <h4>Questions to settle</h4>
                  <ul>
                    {openQuestions.map((question) => (
                      <li key={question.id}>{question.ask}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}
        </section>

        <section className="agree-section agree-rule">
          <h3>Not included unless we both add it</h3>
          <p>
            Anything not listed under Confirmed points above is not part of this work.
            Open points are not included until both sides confirm them in writing.
          </p>
        </section>

        {termsLines(terms).map(({ label, text }) => (
          <section key={label} className="agree-section agree-rule">
            <h3>{label === "Not included" ? "Also not included" : label}</h3>
            <p>{text}</p>
          </section>
        ))}

        <section className="agree-section agree-rule">
          <h3>Changes to this scope</h3>
          <p>
            If either side wants to add or change work, we agree on the updated scope,
            time, and price in writing before the extra work starts.
          </p>
        </section>

        <section className="agree-signatures" aria-label="Signatures">
          <div className="agree-sig">
            <h4>Client</h4>
            <div className="agree-line">
              Signature
              <span aria-hidden="true" />
            </div>
            <div className="agree-line">
              Name and date
              <span aria-hidden="true" />
            </div>
          </div>

          <div className="agree-sig">
            <h4>Freelancer</h4>
            <div className="agree-line">
              Signature
              <span aria-hidden="true" />
            </div>
            <div className="agree-line">
              Name and date
              <span aria-hidden="true" />
            </div>
          </div>
        </section>
      </article>
    </div>
  );
}
