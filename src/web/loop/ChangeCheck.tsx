import { useState } from "react";
import { Button } from "../Buttons";
import "../home/world.css";
import "../styles.css";
import "./loop.css";

export interface Changes { added: string[]; changed: { before: string; after: string }[]; removed: string[] }

export function ChangeResult({ changes }: { changes: Changes }) {
  const groups = [
    ["Added", changes.added],
    ["Changed", changes.changed.map(({ before, after }) => `Before: ${before}. Now: ${after}`)],
    ["Removed", changes.removed],
  ] as const;
  if (groups.every(([, lines]) => !lines.length)) return <p>No changes found. Read the message yourself too.</p>;
  return (
    <>
      {groups.map(([name, lines]) => lines.length > 0 && (
        <section key={name}>
          <h3>{name} ({lines.length})</h3>
          <ul className="loop-list">{lines.map((line, i) => <li key={i}>{line}</li>)}</ul>
        </section>
      ))}
    </>
  );
}

export function ChangeCheck({ compare }: { compare(later: string): Changes | Promise<Changes> }) {
  const [later, setLater] = useState("");
  const [busy, setBusy] = useState(false);
  const [changes, setChanges] = useState<Changes>();
  const [problem, setProblem] = useState("");
  async function check() {
    setBusy(true);
    setProblem("");
    setChanges(undefined);
    try { setChanges(await compare(later.trim())); }
    catch { setProblem("We could not compare the messages. Try again."); }
    finally { setBusy(false); }
  }
  return (
    <section className="loop" aria-label="Check a later message">
      <h2>Did something change?</h2>
      <form onSubmit={(e) => { e.preventDefault(); void check(); }}>
        <label>Paste their later message
          <textarea rows={5} value={later} onChange={(e) => { setLater(e.target.value); setChanges(undefined); }} />
        </label>
        <Button variant="primary" type="submit" disabled={busy || !later.trim()}>{busy ? "Checking" : "Check for changes"}</Button>
      </form>
      <div role="status">{changes && <ChangeResult changes={changes} />}</div>
      {problem && <p role="alert" className="error">{problem}</p>}
    </section>
  );
}
