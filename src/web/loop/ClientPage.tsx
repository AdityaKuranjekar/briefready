import { useCallback, useEffect, useRef, useState } from "react";
import { LIMITS, type ClientReply, type ClientView } from "../../loop/types";
import { Button } from "../Buttons";
import { asProblem, createLoopApi, LoopError, parseLoopLink, problemText, type Link, type LoopApi } from "./api";
import { day, kept, Points } from "./Parts";
import "../home/world.css";
import "../styles.css";
import "./loop.css";

export interface Draft { picks: Record<string, string>; texts: Record<string, string>; comment: string }
const emptyDraft: Draft = { picks: {}, texts: {}, comment: "" };

/** Typed words win over a tapped option. Returns null when there is nothing to send. */
export function buildReply(view: ClientView, draft: Draft): ClientReply | null {
  const answers = view.snapshot.questions.filter((q) => !view.answered.includes(q.id)).flatMap((q) => {
    // A choice tapped before the questions changed may no longer be offered.
    const picked = q.options.find((option) => option === draft.picks[q.id]);
    const text = draft.texts[q.id]?.trim() || picked;
    return text ? [{ questionId: q.id, text }] : [];
  });
  const comment = draft.comment.trim();
  if (!answers.length && !comment) return null;
  return { version: view.snapshot.version, answers, ...(comment ? { comment } : {}) };
}

interface FormProps {
  view: ClientView; draft: Draft; name: string; busy: boolean; problem: string; notice?: string;
  onDraft(draft: Draft): void; onName(name: string): void; onSend(): void; onSign(): void; onRefresh(): void;
}

export function ClientForm({ view, draft, name, busy, problem, notice, onDraft, onName, onSend, onSign, onRefresh }: FormProps) {
  const { snapshot, signoff, state } = view;
  const open = snapshot.questions.filter((q) => !view.answered.includes(q.id));
  const closed = !!signoff || state === "stopped";
  return (
    <>
      <h1>{snapshot.title}</h1>
      <p className="quiet">No account needed. Check what we understood, then answer.</p>
      {notice && <p role="status" className="notice">{notice}</p>}
      {signoff && <p role="status" className="notice">Signed off by {signoff.name} on {day(signoff.at)}. Nothing more is needed.</p>}
      {state === "stopped" && !signoff && <p role="status" className="notice">The sender has stopped this. No more answers are needed.</p>}
      <section aria-labelledby="understood">
        <h2 id="understood">What we understood</h2>
        <Points points={snapshot.points} />
      </section>
      {!closed && (
        <form onSubmit={(event) => { event.preventDefault(); onSend(); }}>
          <fieldset className="loop-plain" disabled={busy}>
            <legend><h2>Questions for you</h2></legend>
            {!open.length && <p className="quiet">No questions are waiting for you.</p>}
            {open.map((q) => (
              <fieldset key={q.id} className="loop-question">
                <legend>{q.ask}</legend>
                {q.options.map((option) => (
                  <label key={option} className="loop-option">
                    <input type="radio" name={q.id} checked={draft.picks[q.id] === option && !draft.texts[q.id]}
                      onChange={() => onDraft({ ...draft, picks: { ...draft.picks, [q.id]: option }, texts: { ...draft.texts, [q.id]: "" } })} />
                    <span>{option}</span>
                  </label>
                ))}
                <label>Or in your own words
                  <textarea rows={2} maxLength={LIMITS.text} value={draft.texts[q.id] ?? ""}
                    onChange={(e) => onDraft({ ...draft, texts: { ...draft.texts, [q.id]: e.target.value } })} />
                </label>
              </fieldset>
            ))}
            <label>Comment (optional)
              <textarea rows={3} maxLength={LIMITS.comment} value={draft.comment}
                onChange={(e) => onDraft({ ...draft, comment: e.target.value })} />
            </label>
            <Button variant="primary" type="submit" disabled={busy || !buildReply(view, draft)}>{busy ? "Sending" : "Send"}</Button>
          </fieldset>
        </form>
      )}
      {!closed && state === "ready" && (
        <form onSubmit={(event) => { event.preventDefault(); onSign(); }}>
          <h2>Sign off</h2>
          <p>Signing means you agree with the points above.</p>
          <label>Your name
            <input autoComplete="name" maxLength={LIMITS.name} value={name} onChange={(e) => onName(e.target.value)} />
          </label>
          <Button variant="primary" type="submit" disabled={busy || !name.trim()}>Sign off</Button>
        </form>
      )}
      {!closed && state !== "ready" && <p className="quiet">You can sign off here once the open points are settled.</p>}
      {problem && <p role="alert" className="error">{problem}</p>}
      {!closed && <Button className="txt" onClick={onRefresh} disabled={busy}>Check for updates</Button>}
      <p className="quiet">{kept(view.expiresAt)}</p>
    </>
  );
}

function LiveClient({ link, api }: { link: Link; api: LoopApi }) {
  const [view, setView] = useState<ClientView>();
  const [draft, setDraft] = useState(emptyDraft);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [notice, setNotice] = useState("");
  const [gone, setGone] = useState("");
  const top = useRef<HTMLDivElement>(null);

  const fail = useCallback((error: unknown) => {
    if (error instanceof LoopError && [403, 404, 410].includes(error.status)) setGone(error.message);
    else setProblem(asProblem(error));
  }, []);
  const load = useCallback(async () => {
    setProblem("");
    try { setView(await api.client(link.id, link.key)); } catch (error) { fail(error); }
  }, [api, link.id, link.key, fail]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (notice) top.current?.focus(); }, [notice]);

  async function send(request: () => Promise<ClientView>, done: string, sent: boolean) {
    setBusy(true);
    setProblem("");
    setNotice("");
    try {
      setView(await request());
      if (sent) setDraft(emptyDraft);
      setNotice(done);
    } catch (error) {
      // What was typed stays on screen while the new version loads.
      if (error instanceof LoopError && error.status === 409) {
        await load();
        setNotice(problemText(409));
      } else fail(error);
    } finally {
      setBusy(false);
    }
  }

  if (gone) return <p role="alert">{gone}</p>;
  if (!view) return problem
    ? <><p role="alert" className="error">{problem}</p><Button variant="primary" onClick={() => void load()}>Try again</Button></>
    : <p role="status">Loading.</p>;
  return (
    <div ref={top} tabIndex={-1}>
      <ClientForm view={view} draft={draft} name={name} busy={busy} problem={problem} notice={notice}
        onDraft={setDraft} onName={setName} onRefresh={() => void load()}
        onSend={() => {
          const reply = buildReply(view, draft);
          if (reply) void send(() => api.reply(link.id, link.key, reply), "Sent. Thank you.", true);
        }}
        onSign={() => void send(() => api.signoff(link.id, link.key, { version: view.snapshot.version, name: name.trim() }), "Signed off. Thank you.", false)} />
    </div>
  );
}

const defaultApi = createLoopApi();

export function ClientPage({ hash = window.location.hash, api = defaultApi }: { hash?: string; api?: LoopApi }) {
  const link = parseLoopLink(hash, "c");
  return (
    <main className="loop loop-page">
      {link ? <LiveClient key={hash} link={link} api={api} /> : <p role="alert">This link is not complete. Ask the sender for the full link.</p>}
    </main>
  );
}
