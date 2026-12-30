import { useState } from "react";
import { type Checked, checkReceipt, type SignatureState } from "../../loop/ledger";
import { Button } from "../Buttons";
import { exampleReceipt, tampered } from "./example";
import { Wordmark } from "../Wordmark";
import "../home/world.css";
import "../styles.css";
import "./receipt.css";

/** Real receipts are far smaller. This keeps a wrong file from freezing the page. */
const MAX_BYTES = 2_000_000;

const SIGNATURE: Record<SignatureState, string> = {
  ours: "Signature: ours. This site signed the title, the confirmed points and the last hash in this file.",
  "not-ours": "Signature: not ours. It does not match this file and this site's key.",
  unsigned: "Signature: none. This receipt is unsigned, so it does not show who made it.",
  unchecked: "Signature: not checked. We could not get this site's public key.",
};

const KIND: Record<string, string> = {
  "project-created": "Project created", "version-published": "New version published", "rules-changed": "Rules changed",
  "client-email-set": "Client email set", "email-drafted": "Email drafted", "email-rejected": "Draft rejected",
  "questions-sent": "Questions sent", "reminder-sent": "Reminder sent", "signoff-sent": "Sign-off request sent",
  "answer-given": "Answer given", "comment-added": "Comment added", "answer-accepted": "Answer accepted",
  "answer-kept-open": "Answer kept open", stopped: "Stopped", signed: "Signed",
};

const when = (at: number) => {
  const date = new Date(at);
  return Number.isNaN(date.getTime()) ? "unknown time" : date.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });
};

export function ReceiptResult({ checked }: { checked: Checked }) {
  const { problems, signature, receipt } = checked;
  return (
    <>
      <section className="receipt-card" role="status">
        <h2>{problems.length ? "Something is wrong with this record" : "The record is intact"}</h2>
        {problems.length
          ? <ul>{problems.slice(0, 20).map((problem) => <li key={problem} className="error">{problem}</li>)}</ul>
          : <p>No entry was changed, removed, added or moved.</p>}
        {receipt && <p>{SIGNATURE[signature]}</p>}
      </section>
      {receipt && (
        <section className="receipt-card">
          <h2>{receipt.title}</h2>
          <h3>Confirmed points</h3>
          {receipt.points.length
            ? <ul>{receipt.points.map((point) => <li key={point.id}>{point.title}{point.quote && <span className="quiet"> “{point.quote}”</span>}</li>)}</ul>
            : <p>No point was confirmed.</p>}
          {receipt.agreed.length > 0 && <>
            <h3>Agreed answers</h3>
            <ul>{receipt.agreed.map(({ ask, answer }) => <li key={ask}>{ask} <b>{answer}</b></li>)}</ul>
          </>}
          <h3>What happened, as written in the file</h3>
          <ol>
            {receipt.chain.map((entry, index) => (
              <li key={index}>{entry.seq}. {KIND[entry.kind] ?? "Unknown step"}, by {entry.who === "client" ? "client" : "owner"}, {when(entry.at)}</li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}

async function siteKey(): Promise<JsonWebKey | null> {
  try {
    const response = await fetch("/api/receipt-key", { cache: "no-store" });
    return response.ok ? ((await response.json()) as { key: JsonWebKey | null }).key : null;
  } catch {
    return null;
  }
}

export function ReceiptPage() {
  const [text, setText] = useState("");
  const [checked, setChecked] = useState<Checked>();
  const [problem, setProblem] = useState("");

  async function check(value: string) {
    setProblem("");
    setChecked(await checkReceipt(value, await siteKey()));
  }
  async function show(changed: boolean) {
    const receipt = await exampleReceipt();
    const value = JSON.stringify(changed ? tampered(receipt) : receipt, null, 2);
    setText(value);
    await check(value);
  }
  async function open(file: File | undefined) {
    if (!file) return;
    setChecked(undefined);
    if (file.size > MAX_BYTES) return setProblem("That file is too big to be a receipt.");
    const value = await file.text().catch(() => "");
    setText(value);
    await check(value);
  }

  return (
    <main className="receipt">
      <header className="receipt-top">
        <Wordmark />
        <a href="#" className="txt">Back to app</a>
      </header>
      <h1>Check a receipt</h1>
      <p>When a client signs off, both sides can keep a receipt. If anyone edits it later, this page shows what changed. The file is checked on this device. It is not uploaded.</p>
      <div className="receipt-try" role="group" aria-label="Try it with an example">
        <Button className="line" onClick={() => void show(false)}>Try an example</Button>
        <Button className="line" onClick={() => void show(true)}>Change “4 page” to “40 page”</Button>
      </div>
      {/* The file button inside does the same for keyboard and touch. */}
      <section aria-label="Receipt file" className="receipt-card receipt-drop"
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => { event.preventDefault(); void open(event.dataTransfer.files[0]); }}>
        <label>Drop the receipt file here, or choose it
          <input type="file" accept=".json,application/json" onChange={(event) => { void open(event.target.files?.[0]); event.target.value = ""; }} />
        </label>
        <label>Or paste its text
          <textarea rows={5} value={text} spellCheck={false} onChange={(event) => { setText(event.target.value); setChecked(undefined); }} />
        </label>
        <Button variant="primary" disabled={!text.trim()} onClick={() => void check(text)}>Check</Button>
      </section>
      {problem && <p role="alert" className="error">{problem}</p>}
      {checked && <ReceiptResult checked={checked} />}
    </main>
  );
}
