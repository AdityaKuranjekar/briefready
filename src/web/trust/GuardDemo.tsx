import { useState } from "react";
import type { ExtractedPoint } from "../../engine/types";
import { guardReport, type GuardReport } from "../../extract/report";

export const DEMO_MESSAGE =
  "Hi, we need a website for our bakery with Home, Menu and Contact pages. Maybe we can add online ordering later. Please finish it by 20 January.";

export const DEMO_FAKE_AI: readonly ExtractedPoint[] = [
  {
    type: "pages",
    title: "Home, Menu and Contact pages",
    quote: "Home, Menu and Contact pages",
    settles: [{ decisionId: "pages.list", quote: "Home, Menu and Contact pages" }],
  },
  {
    type: "ordering",
    title: "Online ordering",
    quote: "online ordering",
    settles: [{ decisionId: "ordering.how", quote: "online ordering" }],
  },
  {
    type: "payments",
    title: "UPI payments",
    quote: "customers will pay via UPI",
    settles: [{ decisionId: "payments.how", quote: "pay via UPI" }],
  },
  {
    type: "deadline",
    title: "Finish by 15 January",
    quote: "finish it by 15 January",
    settles: [{ decisionId: "deadline.date", quote: "by 15 January" }],
  },
];

export function GuardDemo() {
  const [report, setReport] = useState<GuardReport | null>(null);

  function runCheck() {
    setReport(guardReport(DEMO_MESSAGE, DEMO_FAKE_AI));
  }

  return (
    <section className="trust-card" aria-labelledby="trust-guard-demo">
      <h2 id="trust-guard-demo">Watch us catch a made-up quote</h2>
      <p className="quiet">
        This is an example. The fake AI answer below has two planted fakes (an invented UPI quote and a changed date) plus one hedged request. Click the button to run our real code checks in your browser.
      </p>

      <div className="trust-demo-box">
        <h3>Client message (example)</h3>
        <p className="trust-demo-quote">{DEMO_MESSAGE}</p>
      </div>

      <div className="trust-demo-box">
        <h3>Fake AI answer (example)</h3>
        <ul className="trust-demo-list">
          {DEMO_FAKE_AI.map((point) => (
            <li key={`${point.type}-${point.quote}`}>
              <strong>{point.title}:</strong> &ldquo;{point.quote}&rdquo;
            </li>
          ))}
        </ul>
      </div>

      <div className="trust-demo-actions">
        <button type="button" className="button" onClick={runCheck}>
          {report ? "Run our checks again" : "Run our checks"}
        </button>
      </div>

      {report && (
        <div className="trust-demo-results" aria-live="polite">
          <p className="trust-demo-summary">
            {report.dropped.length} dropped, {report.movedToUnclear.length} moved to Unclear, {report.verified.length} quotes found word for word.
          </p>

          <div className="trust-demo-group">
            <h3>Dropped</h3>
            <ul className="trust-demo-list">
              {report.dropped.map((item) => (
                <li key={`${item.type}-${item.quote}`} className="trust-demo-item dropped">
                  <span className="trust-badge missed">Dropped</span>
                  <div>
                    <p>
                      <strong>{item.title}:</strong> &ldquo;{item.quote}&rdquo;
                    </p>
                    <p className="quiet">{item.reason}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="trust-demo-group">
            <h3>Moved from Confirmed to Unclear</h3>
            <ul className="trust-demo-list">
              {report.movedToUnclear.map((item) => (
                <li key={`${item.type}-${item.quote}`} className="trust-demo-item moved">
                  <span className="trust-badge">Unclear</span>
                  <div>
                    <p>
                      <strong>{item.title}:</strong> &ldquo;{item.quote}&rdquo;
                    </p>
                    <p className="quiet">{item.reason}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="trust-demo-group">
            <h3>Quotes found word for word</h3>
            <ul className="trust-demo-list">
              {report.verified.map((item) => (
                <li key={`${item.type}-${item.quote}`} className="trust-demo-item verified">
                  <span className="trust-badge met">Found</span>
                  <div>
                    <p>
                      <strong>{item.title}:</strong> &ldquo;{item.matched}&rdquo;
                    </p>
                    <p className="quiet">{item.reason}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
