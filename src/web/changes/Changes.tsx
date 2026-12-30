import { useMemo, useRef, useState } from "react";
import { compareBriefs, type Change, type ChangeRow } from "../../engine/compare";
import type { Brief } from "../../engine/types";
import { changeNote, type Drift } from "../../loop/drift";
import { Button } from "../Buttons";
import { changes as copy } from "../copy";
import { restoreDraft, type State } from "../state";
import "./changes.css";

/** The change note from the rows. Hours and rate are left blank for the owner to type. */
export function noteFor(rows: ChangeRow[]): string {
  const of = (change: Change) => rows.filter((row) => row.change === change)
    .map(({ title, was, now }) => ({ title, ...(was ? { before: was } : {}), after: now! }));
  const drift: Drift = { added: of("added"), changed: of("changed"), removed: of("dropped"), unclear: [] };
  return changeNote(drift);
}

export function Changes({ before, brief }: { before: NonNullable<State["draft"]["before"]>; brief: Brief }) {
  const rows = useMemo(() => {
    const old = restoreDraft(JSON.stringify(before)).brief;
    return old ? compareBriefs(old, brief) : [];
  }, [before, brief]);
  const moved = rows.some(({ change }) => change !== "unchanged");
  const note = noteFor(rows);
  const field = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState<"copied" | "manual" | null>(null);

  async function copyNote() {
    try {
      await navigator.clipboard.writeText(field.current!.value);
      setCopied("copied");
    } catch {
      field.current?.select();
      setCopied("manual");
    }
  }

  return <div className="changes">
    {!moved && <p>{copy.none}</p>}
    <ul>{rows.map(({ change, type, title, was, now }) => <li key={change + type + title} className={change}>
      <p><span className="kind">{copy.kinds[change]}</span> <strong dir="auto">{title}</strong></p>
      {was && change !== "unchanged" && <p dir="auto">{copy.was}“{was}”</p>}
      {now && <p dir="auto">{change === "unchanged" ? "" : copy.now}“{now}”</p>}
    </li>)}</ul>
    <p className="quiet">{copy.check}</p>
    {moved && <>
      {/* A new comparison replaces the note; what they typed stays until then. */}
      <label>{copy.note}<textarea key={note} ref={field} dir="auto" rows={10} defaultValue={note} onChange={() => setCopied(null)} /></label>
      <Button variant="primary" onClick={copyNote}>{copy.copy}</Button>
      <p role="status">{copied ? copy[copied] : ""}</p>
    </>}
  </div>;
}
