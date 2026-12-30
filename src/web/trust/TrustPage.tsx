import { Wordmark } from "../Wordmark";
import { GuardDemo } from "./GuardDemo";
import "./trust.css";

export type TrustMeasure = {
  name: string;
  plain: string;
  wrong: number;
  total: number;
  target: number;
};

export type TrustResult = {
  ranAt: string;
  mode: string;
  model: string;
  cases: number;
  labelledBy: string;
  measures: TrustMeasure[];
  known: string[];
};

export type TrustPageProps = {
  result?: TrustResult | null;
  onBack?: () => void;
};

/** A target is the most mistakes we allow, in percent. */
export const targetRate = (target: number): number => Math.max(0, Math.min(1, target / 100));

/** The share we got wrong. With nothing checked, nothing is proved, so it counts as all wrong. */
export const wrongRate = ({ wrong, total }: TrustMeasure): number => total > 0 ? Math.max(0, wrong) / total : 1;

export const isMet = (measure: TrustMeasure): boolean => measure.total > 0 && wrongRate(measure) <= targetRate(measure.target);

export const pct = (value: number): string => `${Math.round(value * 1000) / 10}%`;

export function formatDate(iso: string): string {
  return iso.includes("T") ? iso.slice(0, 10) : iso;
}

export function TrustPage({ result, onBack }: TrustPageProps) {
  const sorted = result
    ? [...result.measures].sort((a, b) => Number(isMet(a)) - Number(isMet(b)))
    : [];
  const metCount = sorted.filter(isMet).length;

  return (
    <main className="trust">
      <div className="trust-inner">
        <header className="trust-top">
          <Wordmark />
          {onBack ? (
            <button type="button" className="button txt" onClick={onBack}>
              Back to app
            </button>
          ) : (
            <a href="#" className="txt">
              Back to app
            </a>
          )}
        </header>

        <section className="trust-head">
          <h1>Accuracy</h1>
          <p className="quiet">
            How BriefReady scores on test client messages. Numbers come from the latest run.
          </p>
        </section>

        {!result ? (
          <section className="trust-card" aria-label="Status">
            <h2>Not measured yet</h2>
            <p className="quiet">
              We have not published a run yet. Run the check on your computer to make a report.
            </p>
          </section>
        ) : (
          <>
            <section className="trust-card" aria-labelledby="trust-summary">
              <div className="trust-summary-head">
                <h2 id="trust-summary">
                  {metCount} of {sorted.length} targets met
                </h2>
                <p className="quiet">
                  Ran on {formatDate(result.ranAt)} on {result.cases} messages, using {result.mode}{result.model === "none" ? "" : ", " + result.model}.
                </p>
              </div>
              <p className="trust-meta">
                <strong>Checked by:</strong> {result.labelledBy}
              </p>

              <ul className="trust-list">
                {sorted.map((m) => {
                  const rate = wrongRate(m);
                  const goal = targetRate(m.target);
                  const met = isMet(m);
                  return (
                    <li key={m.name} className={met ? "trust-row met" : "trust-row missed"}>
                      <div className="trust-row-head">
                        <h3>{m.name}</h3>
                        <span className={met ? "trust-badge met" : "trust-badge missed"}>
                          {met ? "Met target" : "Missed target"}
                        </span>
                      </div>
                      <p className="trust-plain">{m.plain}</p>
                      <p className="trust-count">
                        {m.wrong} wrong of {m.total}, which is {pct(rate)}. The most we allow is {m.target}%.
                      </p>
                      <div className="trust-bar" aria-hidden="true">
                        <div className="trust-fill" style={{ width: pct(rate) }} />
                        <div className="trust-target" style={{ left: pct(goal) }} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="trust-card" aria-labelledby="trust-known">
              <h2 id="trust-known">What we still get wrong</h2>
              {result.known.length === 0 ? (
                <p className="quiet">No known misses listed for this run.</p>
              ) : (
                <ul className="trust-known-list">
                  {result.known.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}

        <GuardDemo />

        <section className="trust-card" aria-labelledby="trust-receipt">
          <h2 id="trust-receipt">Can someone change it later?</h2>
          <p>Not without it showing. Each sign-off gives both sides a receipt that anyone can check.</p>
          <a href="#receipt" className="txt">Check a receipt, or try to fake one</a>
        </section>

        <section className="trust-card" aria-labelledby="trust-rerun">
          <h2 id="trust-rerun">Run this check again</h2>
          <p className="quiet">
            Download the code and run this command to check the numbers yourself.
          </p>
          <pre className="trust-code">
            <code>node bench/r3/run.mjs --split locked --locked</code>
          </pre>
        </section>
      </div>
    </main>
  );
}
