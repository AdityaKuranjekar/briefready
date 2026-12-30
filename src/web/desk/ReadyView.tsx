import type { Brief } from "../../engine/types";
import { assessReadiness } from "./ready";

export interface ReadyProps {
  brief: Brief;
}

export function Ready({ brief }: ReadyProps) {
  const result = assessReadiness(brief);

  return (
    <section className="desk-ready" aria-labelledby="desk-ready-title">
      <h2 id="desk-ready-title" className="desk-heading">
        Can I price this?
      </h2>
      <p className="desk-ready-verdict" data-verdict={result.verdict}>
        {result.label}
      </p>
      <p className="desk-ready-count">{result.summary}</p>
      {result.reasons.length > 0 && (
        <ul className="desk-ready-reasons">
          {result.reasons.map((reason, index) => (
            <li key={`${reason.kind}-${index}`} data-kind={reason.kind}>
              {reason.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
