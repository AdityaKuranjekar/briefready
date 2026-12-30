import { useMemo } from "react";
import type { Brief } from "../../engine/types";
import { compareMessage } from "../../loop/compare";
import type { OwnerView, Proposal } from "../../loop/types";
import { ChangeCheck } from "./ChangeCheck";
import { LoopPanel } from "./LoopPanel";
import { toSnapshot } from "./snapshot";

/** Everything after the brief: send it, take the answers, and check later messages for changes. */
export function ClientLoop({ brief, onAccept, onView }: { brief: Brief; onAccept(proposal: Proposal): void; onView?(view: OwnerView | undefined): void }) {
  const agreed = useMemo(() => toSnapshot(brief).points.filter((point) => point.status !== "missing"), [brief]);
  return <section className="client-loop" aria-labelledby="loop-title">
    <h2 id="loop-title">Send it to your client</h2>
    <LoopPanel brief={brief} onAccept={onAccept} onView={onView} />
    <details>
      <summary>Did they ask for something new later?</summary>
      <ChangeCheck compare={(later) => {
        const found = compareMessage(agreed, later);
        return {
          added: [...found.added, ...found.unclear.filter((item) => !item.before)].map((item) => item.after),
          changed: [...found.changed, ...found.unclear.filter((item) => item.before)].map((item) => ({ before: item.before ?? item.title, after: item.after })),
          removed: found.removed.map((item) => item.after),
        };
      }} />
    </details>
  </section>;
}
