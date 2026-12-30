import { ReceiptDownload } from "../receipt/ReceiptDownload";
import { dropLink, keepLink, linkFor, localLinks, markOf, readLinks, type SavedLink } from "./links";
import { useEffect, useRef, useState } from "react";
import type { Brief } from "../../engine/types";
import { type EmailDraft, type OwnerAction, type OwnerView, type Proposal, type Rules, type Snapshot } from "../../loop/types";
import { Button } from "../Buttons";
import { asProblem, createLoopApi, LoopError, parseLoopLink, type LoopApi } from "./api";
import { useLive } from "./live";
import { day, kept, Points } from "./Parts";
import { toSnapshot } from "./snapshot";
import "../home/world.css";
import "../styles.css";
import "./loop.css";

const stateWords: Record<OwnerView["state"], string> = {
  draft: "Not sent yet", "needs-approval": "An email needs your approval", waiting: "Waiting for the client",
  answered: "The client answered", ready: "Ready for sign off", signed: "Signed off", stopped: "Stopped",
};
const freedoms = ["Only write drafts", "Ask me before every email", "Send reminders without asking"];

const emailNames: Record<EmailDraft["purpose"], string> = { questions: "questions", reminder: "reminder", signoff: "sign off" };
const happened: Record<string, string> = {
  "Project created": "The client link is ready.", "New version published": "You published a new version.",
  "Client replied": "The client replied.", "Answer reviewed": "You reviewed an answer.",
  "Email drafted": "You asked for an email.", "Draft rejected": "You rejected the draft.",
  "Email sent": "The email was sent.", "Owner sent the email": "You sent the email.", "Reminder sent": "We sent a reminder.",
};

/** One line: what happened, what we prepared, and what it waits for. */
export function nextLine(view: OwnerView): string {
  if (view.state === "signed") return "The client signed off. Nothing else is waiting.";
  if (view.state === "stopped") return "You stopped this project. Nothing else will be sent.";
  const last = [...view.events].reverse().find((event) => happened[event.what]);
  const count = view.toReview;
  const review = `${count} ${count === 1 ? "answer" : "answers"}`;
  const waits = view.pending
    ? "It waits for your approval." + (count ? ` ${review} also ${count === 1 ? "waits" : "wait"} for your review.` : "")
    : count ? `Waiting for you to review ${review}.`
    : {
      draft: "Waiting for you to write an email or share the link.", "needs-approval": "Waiting for your approval.",
      waiting: "Waiting for the client.", answered: "Waiting for you to read the reply.",
      ready: "Waiting for the client to sign off.",
    }[view.state];
  const prepared = view.pending ? `The ${emailNames[view.pending.purpose]} email is written.` : "No email is waiting.";
  return [last && happened[last.what], prepared, waits].filter(Boolean).join(" ");
}

export const withLink = (body: string, link?: string) => !link || body.includes(link) ? body : body + "\n\n" + link;

export function shareLinks(subject: string, body: string, to = "") {
  const [s, b, t] = [subject, body, to].map(encodeURIComponent);
  return {
    whatsapp: "https://wa.me/?text=" + b,
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${t}&su=${s}&body=${b}`,
    mail: `mailto:${t}?subject=${s}&body=${b}`,
  };
}

function Share({ subject, body, to, copy, copyLabel }: { subject: string; body: string; to?: string; copy: string; copyLabel: string }) {
  const [status, setStatus] = useState("");
  const links = shareLinks(subject, body, to);
  async function onCopy() {
    try { await navigator.clipboard.writeText(copy); setStatus("Copied."); }
    catch { setStatus("We could not copy. Select the text and copy it yourself."); }
  }
  return (
    <div className="loop-actions">
      <Button className="line" onClick={() => void onCopy()}>{copyLabel}</Button>
      <a href={links.whatsapp} target="_blank" rel="noreferrer">WhatsApp</a>
      <a href={links.gmail} target="_blank" rel="noreferrer">Gmail</a>
      <a href={links.mail}>Mail app</a>
      <span role="status">{status}</span>
    </div>
  );
}

export function SharePreview({ snapshot, agreed, busy, label, onAgree, onSend }: {
  snapshot: Omit<Snapshot, "version">; agreed: boolean; busy: boolean; label: string; onAgree(agreed: boolean): void; onSend(): void;
}) {
  return (
    <section aria-label="What the client will see">
      <h3>The client will see only this</h3>
      <p><strong>{snapshot.title}</strong></p>
      <Points points={snapshot.points} />
      {snapshot.questions.length > 0 && (
        <ol className="loop-numbered">
          {snapshot.questions.map((q) => <li key={q.id}>{q.ask}{q.options.length > 0 && <span className="quiet"> Choices: {q.options.join(", ")}</span>}</li>)}
        </ol>
      )}
      <p className="quiet">{kept()}</p>
      <label className="loop-option">
        <input type="checkbox" checked={agreed} onChange={(e) => onAgree(e.target.checked)} />
        <span>I have read this and agree to share it.</span>
      </label>
      <Button variant="primary" disabled={!agreed || busy} onClick={onSend}>{label}</Button>
    </section>
  );
}

function Email({ draft, view, link, busy, onAction }: {
  draft: EmailDraft; view: OwnerView; link?: string; busy: boolean; onAction(action: OwnerAction): void;
}) {
  const body = withLink(draft.body, link);
  const approve = (sentBy: "service" | "owner") => onAction({ type: "approve-email", draftId: draft.id, sentBy });
  return (
    <section aria-label="Email waiting for you">
      <h3>Email waiting for you</h3>
      <p><strong>{draft.subject}</strong></p>
      <p className="loop-text">{body}</p>
      <Share subject={draft.subject} body={body} to={view.clientEmail} copy={body} copyLabel="Copy message" />
      <div className="loop-actions">
        {view.canEmail && view.clientEmail && <Button variant="primary" disabled={busy} onClick={() => approve("service")}>Approve and send</Button>}
        <Button className="line" disabled={busy} onClick={() => approve("owner")}>I sent it</Button>
        <Button className="txt" disabled={busy} onClick={() => onAction({ type: "reject-email", draftId: draft.id })}>Reject</Button>
      </div>
    </section>
  );
}

function RulesForm({ rules, busy, onSave }: { rules: Rules; busy: boolean; onSave(rules: Rules): void }) {
  // Only what was changed here is kept, so a refresh never replaces it.
  const [edit, setNext] = useState<Rules>();
  const next = edit ?? rules;
  const saved = JSON.stringify(rules);
  useEffect(() => setNext((now) => JSON.stringify(now) === saved ? undefined : now), [saved]);
  const number = (label: string, key: "dailyEmails" | "remindAfterDays" | "maxRounds", min: number, max: number) => (
    <label>{label}
      <input type="number" required min={min} max={max} value={next[key]} onChange={(e) => setNext({ ...next, [key]: Number(e.target.value) })} />
    </label>
  );
  return (
    <details>
      <summary>Reminder rules</summary>
      <form onSubmit={(e) => { e.preventDefault(); onSave(next); }}>
        <fieldset className="loop-plain">
          <legend>What may happen without you</legend>
          {freedoms.map((words, freedom) => (
            <label key={words} className="loop-option">
              <input type="radio" name="freedom" checked={next.freedom === freedom} onChange={() => setNext({ ...next, freedom: freedom as Rules["freedom"] })} />
              <span>{words}</span>
            </label>
          ))}
        </fieldset>
        {number("Emails a day, 0 to 3", "dailyEmails", 0, 3)}
        {number("Days before a reminder", "remindAfterDays", 1, 14)}
        {number("Maximum question rounds", "maxRounds", 1, 10)}
        <Button className="line" type="submit" disabled={busy}>Save rules</Button>
      </form>
    </details>
  );
}

interface DashboardProps {
  view: OwnerView; clientLink?: string; busy: boolean;
  onAction(action: OwnerAction): void; onDelete(): void;
}

export function OwnerDashboard({ view, clientLink, busy, onAction, onDelete }: DashboardProps) {
  const [email, setEmail] = useState(view.clientEmail ?? "");
  const [sure, setSure] = useState(false);
  const agreed = view.agreed.length > 0 || view.snapshot.points.some(({ status }) => status === "confirmed");
  const live = view.state !== "stopped" && view.state !== "signed";
  const events = [
    ...view.events.map((e) => ({ at: e.at, text: `${e.by === "owner" ? "You" : e.by === "client" ? "Client" : "BriefReady"}: ${e.what}` })),
    ...view.comments.map((c) => ({ at: c.at, text: "Client comment: " + c.text })),
  ].sort((a, b) => b.at - a.at);
  const decide = (proposal: Proposal, decision: "accepted" | "kept-open") => onAction({ type: "decide", proposalId: proposal.id, decision });
  return (
    <>
      <p role="status"><strong>{stateWords[view.state]}.</strong> {view.round > 0 && <>Round {view.round}. </>}Version {view.snapshot.version}. Stored until {day(view.expiresAt)}.</p>
      <p>{nextLine(view)}</p>
      {view.canEmail && live && <p className="quiet">{view.emailsLeft} {view.emailsLeft === 1 ? "email" : "emails"} left today.</p>}
      {view.signoff && <p className="notice">Signed off by {view.signoff.name} on {day(view.signoff.at)}.</p>}
      {view.receipt && <ReceiptDownload receipt={view.receipt} />}
      {clientLink
        ? <section aria-label="Client link">
            <h3>Client link</h3>
            <p className="loop-text">{clientLink}</p>
            <Share subject={view.snapshot.title} body={"Please check this and answer: " + clientLink} to={view.clientEmail} copy={clientLink} copyLabel="Copy link" />
          </section>
        : <p className="quiet">The client link is only kept in the browser that made it.</p>}
      {view.pending && <Email key={view.pending.id} draft={view.pending} view={view} link={clientLink} busy={busy} onAction={onAction} />}
      {live && !view.pending && (
        <div className="loop-actions">
          {(["questions", "reminder", "signoff"] as const).map((purpose) => (
            <Button key={purpose} className="line" disabled={busy || purpose === "signoff" && !agreed} onClick={() => onAction({ type: "draft-email", purpose })}>
              {{ questions: "Write questions email", reminder: "Write reminder", signoff: "Write sign off email" }[purpose]}
            </Button>
          ))}
          {!agreed && <p className="quiet">Sign off opens once a point is confirmed or you accept an answer.</p>}
        </div>
      )}
      {live && (
        <form onSubmit={(e) => { e.preventDefault(); onAction({ type: "set-client-email", email: email.trim() }); }}>
          <label>Client email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <Button className="line" type="submit" disabled={busy}>Save email</Button>
          {!view.canEmail && <p className="quiet">We cannot send email from here. Copy the message and send it yourself.</p>}
        </form>
      )}
      <section aria-label="Answers from the client">
        <h3>Answers from the client</h3>
        {!view.proposals.length && <p className="quiet">No answers yet.</p>}
        <ul className="loop-list">
          {view.proposals.map((p) => (
            <li key={p.id}>
              <span className="quiet">{view.snapshot.questions.find((q) => q.id === p.questionId)?.ask ?? "An earlier question"}</span>
              <q>{p.text}</q>
              {p.kind === "open" && <span>This does not settle the question.</span>}
              {p.decided
                ? <strong>{p.decided === "accepted" ? "Accepted" : "Kept open"}</strong>
                : <div className="loop-actions">
                    {p.kind === "answer" && <Button className="line" disabled={busy} onClick={() => decide(p, "accepted")}>Accept</Button>}
                    <Button className="line" disabled={busy} onClick={() => decide(p, "kept-open")}>Keep open</Button>
                  </div>}
            </li>
          ))}
        </ul>
      </section>
      <RulesForm rules={view.rules} busy={busy} onSave={(rules) => onAction({ type: "set-rules", rules })} />
      <section aria-label="Activity">
        <h3>Activity</h3>
        {!events.length && <p className="quiet">Nothing yet.</p>}
        <ul className="loop-list">{events.map((e, i) => <li key={i}><span className="quiet">{day(e.at)}</span>{e.text}</li>)}</ul>
      </section>
      <div className="loop-actions">
        {sure
          ? <>
              <span role="alert">This ends the client link. Choose what to do.</span>
              {view.state !== "stopped" && <Button className="line" disabled={busy} onClick={() => { setSure(false); onAction({ type: "stop" }); }}>Stop only</Button>}
              <Button className="line" disabled={busy} onClick={onDelete}>Delete everything</Button>
              <Button className="txt" onClick={() => setSure(false)}>Cancel</Button>
            </>
          : <Button className="txt" onClick={() => setSure(true)}>Stop and delete</Button>}
      </div>
    </>
  );
}


function restore(source?: string): SavedLink | null {
  const link = typeof location === "undefined" ? null : parseLoopLink(location.hash, "p");
  if (!link) return source === undefined ? null : linkFor(readLinks(localLinks()), source);
  const saved = readLinks(localLinks()).find(({ id }) => id === link.id);
  return { ...saved, id: link.id, ownerKey: link.key };
}


const defaultApi = createLoopApi();

export function LoopPanel({ brief, api = defaultApi, onAccept, onView }: { brief?: Brief; api?: LoopApi; onAccept?(proposal: Proposal): void; onView?(view: OwnerView | undefined): void }) {
  const [saved, setSaved] = useState(() => restore(brief?.source));
  const [view, setView] = useState<OwnerView>();
  useEffect(() => onView?.(view), [view, onView]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [gone, setGone] = useState(false);
  // The tick belongs to the exact text that was on screen when it was made.
  const [agreed, setAgreed] = useState("");
  const snapshot = brief && toSnapshot(brief);
  const text = JSON.stringify(snapshot);
  const changed = !!snapshot && !!view && JSON.stringify({ ...view.snapshot, version: undefined }) !== text;

  const forget = () => { if (saved) dropLink(localLinks(), saved.id); setSaved(null); setView(undefined); setGone(false); setProblem(""); setAgreed(""); };

  // Counts the person's own requests, so a slower background check never puts an older view back.
  const turn = useRef(0);
  const shown = useRef(view);
  shown.current = view;
  const working = useRef(busy);
  working.current = busy;
  const touch = useLive(!!view && !!saved && !gone, async () => {
    const before = turn.current;
    let next: OwnerView;
    try {
      next = await api.owner(saved!.id, saved!.ownerKey);
    } catch (error) {
      if (error instanceof LoopError && [403, 404, 410].includes(error.status)) {
        setProblem(asProblem(error));
        setGone(true);
      }
      throw error;
    }
    if (turn.current !== before || working.current || JSON.stringify(next) === JSON.stringify(shown.current)) return false;
    setView(next);
    return true;
  });

  async function run(task: () => Promise<void>) {
    turn.current++;
    touch();
    setBusy(true);
    setProblem("");
    try {
      await task();
    } catch (error) {
      setProblem(asProblem(error));
      if (error instanceof LoopError && [403, 404, 410].includes(error.status)) setGone(true);
      if (error instanceof LoopError && error.status === 409 && saved) await api.owner(saved.id, saved.ownerKey).then(setView, () => {});
    } finally {
      setBusy(false);
    }
  }
  const refresh = () => void run(async () => setView(await api.owner(saved!.id, saved!.ownerKey)));
  // Load once for a project kept from before. A new one arrives with its view.
  const [loadKept] = useState(() => () => { if (saved) refresh(); });
  useEffect(loadKept, [loadKept]);

  const create = () => run(async () => {
    const made = await api.create(snapshot!);
    const next: SavedLink = { id: made.id, ownerKey: made.ownerKey, clientKey: made.clientKey, message: markOf(brief!.source) };
    keepLink(localLinks(), next);
    setSaved(next);
    setView(made.view);
    setAgreed("");
  });
  const act = (action: OwnerAction) => void run(async () => {
    const next = await api.act(saved!.id, saved!.ownerKey, action);
    setView(next);
    // The brief takes an answer only after the server has recorded the decision.
    const taken = action.type === "decide" && action.decision === "accepted" && next.proposals.find((p) => p.id === action.proposalId);
    if (taken) onAccept?.(taken);
  });
  const remove = () => void run(async () => { await api.remove(saved!.id, saved!.ownerKey); forget(); });
  const preview = (label: string, onSend: () => void) => snapshot && (
    <SharePreview snapshot={snapshot} agreed={agreed === text} busy={busy} label={label} onAgree={(yes) => setAgreed(yes ? text : "")} onSend={onSend} />
  );

  return (
    <section className="loop" aria-label="Client link" aria-busy={busy}>
      <h2>Ask the client</h2>
      {problem && <p role="alert" className="error">{problem}</p>}
      {!saved && (preview("Send to client", () => void create()) ?? <p className="quiet">Read a message first. Then you can send it to the client.</p>)}
      {saved && !view && !problem && <p role="status">Loading.</p>}
      {saved && !view && problem && !gone && <Button className="line" onClick={refresh}>Try again</Button>}
      {gone && <Button className="line" onClick={forget}>Start again</Button>}
      {view && saved && !gone && (
        <>
          <Button className="txt" disabled={busy} onClick={refresh}>Check for answers</Button>
          <OwnerDashboard view={view} busy={busy} onAction={act} onDelete={remove}
            clientLink={saved.clientKey ? `${location.origin}/#c=${saved.id}.${saved.clientKey}` : undefined} />
          {changed && view.state !== "stopped" && (
            <details>
              <summary>Your brief changed. Send a new version</summary>
              {preview("Send new version", () => act({ type: "publish", snapshot: snapshot! }))}
            </details>
          )}
        </>
      )}
    </section>
  );
}
