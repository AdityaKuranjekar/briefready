import { LIMITS, type Snapshot } from "../../loop/types";

export const statusWords = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" };

export const day = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export const kept = (until?: number) =>
  "We store what is shown here, the answers, the comment and the sign off name. " +
  (until ? `It is kept until ${day(until)}, ${LIMITS.days} days in all,` : `It is kept for ${LIMITS.days} days,`) +
  " or until the sender deletes it.";

export function Points({ points }: { points: Snapshot["points"] }) {
  if (!points.length) return <p className="quiet">No points are listed yet.</p>;
  return (
    <ul className="loop-list">
      {points.map((point) => (
        <li key={point.id}>
          <span className={"loop-status loop-" + point.status}>{statusWords[point.status]}</span>
          <strong>{point.title}</strong>
          {point.quote ? <q>{point.quote}</q> : <span className="quiet">Not in the message.</span>}
        </li>
      ))}
    </ul>
  );
}
