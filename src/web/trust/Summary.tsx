import "./trust.css";
import result from "./result.json";
import { formatDate, isMet, type TrustResult } from "./TrustPage";

/** The measured numbers in short, for Settings. Missed targets come first. */
export function Summary() {
  const run = result as TrustResult | null;
  if (!run) return <p>Not measured yet.</p>;
  const measures = [...run.measures].sort((a, b) => Number(isMet(a)) - Number(isMet(b)));
  return <div className="trust-short">
    <p>{measures.filter(isMet).length} of {measures.length} targets met on {run.cases} test messages. Ran on {formatDate(run.ranAt)} using {run.mode}.</p>
    <table>
      <thead><tr><th scope="col">What we check</th><th scope="col">Wrong</th><th scope="col">Most we allow</th></tr></thead>
      <tbody>{measures.map((measure) => <tr key={measure.name}>
        <th scope="row">{measure.name}</th><td>{measure.wrong} of {measure.total}</td><td>{measure.target}%, {isMet(measure) ? "met" : "missed"}</td>
      </tr>)}</tbody>
    </table>
    <p><a href="#trust">See the full report, and watch it catch a made-up quote</a></p>
  </div>;
}
