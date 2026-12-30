import { useId } from "react";
import { findRisks, type Risk } from "../../engine/risks";
import "./terms.css";

export interface RisksProps {
  risks?: Risk[];
  source?: string;
  onAsk?: (question: string, risk: Risk) => void;
}

export function Risks({ risks, source, onAsk }: RisksProps) {
  const headingId = useId();
  const list = risks ?? (source ? findRisks(source) : []);
  if (list.length === 0) return null;

  return (
    <section className="br-risks" aria-labelledby={headingId}>
      <div className="br-risks-head">
        <h3 id={headingId}>Watch out before you quote</h3>
        <p className="quiet">Spotted in the client&apos;s own words. Not legal advice.</p>
      </div>

      <ul className="br-risks-list">
        {list.map((risk) => (
          <li key={risk.kind} className="br-risk-item">
            <p className="br-risk-label">{risk.label}</p>
            <p className="br-risk-quote">&ldquo;{risk.quote}&rdquo;</p>
            <p className="br-risk-ask">Ask: {risk.question}</p>
            {onAsk && (
              <button
                type="button"
                className="button line br-risk-btn"
                onClick={() => onAsk(risk.question, risk)}
              >
                Add question
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
