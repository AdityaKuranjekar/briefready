import { flushSync } from "react-dom";
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import type { FormEvent } from "react";
import { buildBrief } from "../engine/buildBrief";
import { answersFound } from "../assist/index";
import { startReading } from "./extract";
import { Ask } from "./Ask";
import { Home } from "./Home";
import { readMessageFile } from "./readFile";
import { Reading } from "./Reading";
import { Result } from "./Result";
import { DRAFT_KEY, MESSAGE_LIMIT, asksFor, composedReply, initialState, reducer, restoreDraft } from "./state";
import "./styles.css";
import { errors, notices, reading as readingCopy } from "./copy";
import type { Brief } from "../engine/types";

function loadDraft() {
  try {
    const restored = restoreDraft(localStorage.getItem(DRAFT_KEY));
    return restored.draft.message ? { ...restored, notice: notices.restored } : restored;
  } catch {
    return initialState();
  }
}

function focus(id: string) {
  requestAnimationFrame(() => {
    const selected = id === "selected-quote" && document.querySelector<HTMLElement>('.source .quote[aria-pressed="true"]');
    const target = selected || document.getElementById(id);
    (target ?? document.getElementById("work-title"))?.focus();
  });
}

const enough = (source: string) => (source.match(/\p{L}/gu)?.length ?? 0) >= 25;
const motionReduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** What the reading screen says once the answer is in, from the brief that was really built. */
function announce(brief: Brief, mode?: string, reason?: string): string {
  if (mode === "rules") return reason === "AI is busy" || reason === "AI took too long" ? readingCopy.busy : readingCopy.rules;
  const unclear = brief.items.filter((item) => item.place === "waiting" && item.evidence.length).length;
  const missing = brief.items.filter((item) => item.place === "waiting" && !item.evidence.length).length;
  return readingCopy.found(unclear, missing);
}

/** Changes screen with the shared words carried across, where the browser can and motion is allowed. */
function moving(change: () => void) {
  if (!document.startViewTransition || motionReduced()) return change();
  document.startViewTransition(() => flushSync(change));
}

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, loadDraft);
  const { brief, draft } = state;
  const [error, setError] = useState<{ text: string; retry?: boolean } | null>(null);
  const [pending, setPending] = useState<{ source: string; arrived: string | null; landing: boolean } | null>(null);
  const [file, setFile] = useState<{ name: string; source: string; before: string } | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const [fileError, setFileError] = useState("");
  const reading = useRef<ReturnType<typeof startReading> | null>(null);
  const finish = useRef<(() => void) | null>(null);
  const arrived = useRef(false);

  useEffect(() => {
    try {
      if (draft.message || draft.points !== null) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* The draft remains available during this visit. */ }
  }, [draft]);

  useLayoutEffect(() => {
    if (!brief || pending || !arrived.current) return;
    arrived.current = false;
    window.scrollTo(0, 0);
    document.getElementById("work-title")?.focus({ preventScroll: true });
  }, [brief, pending]);

  /** Reads a message. Their words stay on screen until the answer is in, then travel to the result. */
  async function extract(source: string, answers?: { id: string; value: string }[]) {
    setError(null);
    setFileError("");
    setPending({ source, arrived: null, landing: false });
    const task = startReading(source);
    reading.current = task;
    let skipped = false;
    finish.current = () => { skipped = true; task.useQuickReading(); };
    try {
      const { points, mode, reason, work, questions, also, summary, reading: kind } = await task.result;
      const details = work || questions || also || summary || kind ? { work, questions, also, summary, reading: kind } : undefined;
      const brief = buildBrief(source, points, details);
      const request = !brief.reading || brief.reading.kind === "request";
      const read = { source, points, mode, reason, details };
      const show = () => dispatch(answers ? { type: "followup", answers, ...read } : { type: "read", ...read });
      if (skipped || !request || motionReduced()) {
        arrived.current = true;
        show();
        return;
      }
      await new Promise<void>((resolve) => {
        finish.current = () => { skipped = true; resolve(); };
        ready.current = resolve;
        setPending({ source, arrived: announce(brief, mode, reason), landing: false });
      });
      arrived.current = true;
      show();
      if (skipped) return;
      await new Promise<void>((resolve) => {
        finish.current = resolve;
        done.current = resolve;
        setPending((now) => now && { ...now, landing: true });
      });
    } catch {
      setError({ text: errors.unread, retry: true });
    } finally {
      reading.current = null;
      finish.current = null;
      setPending(null);
    }
  }
  const ready = useRef<() => void>(() => {});
  const done = useRef<() => void>(() => {});

  function read(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (reading.current || fileBusy) return;
    const source = draft.message;
    const issue = !source.trim() ? errors.empty : source.length > MESSAGE_LIMIT ? errors.tooLong
      : !enough(source) ? errors.short : "";
    if (issue) {
      setError({ text: issue });
      focus("message");
      return;
    }
    moving(() => void extract(source));
  }

  function changeMessage(value: string) {
    setError(null);
    setFileError("");
    dispatch({ type: "message", value });
  }

  async function addFile(chosen: File) {
    setFileBusy(true);
    setFileError("");
    setError(null);
    const result = await readMessageFile(chosen);
    setFileBusy(false);
    if ("error" in result) {
      setFileError(result.error);
      return;
    }
    setFile({ name: chosen.name, source: result.text, before: file?.before ?? draft.message });
    dispatch({ type: "message", value: result.text });
    focus("message");
  }

  /** Reads their answer, numbered the way the questions were sent. */
  function followUp(text: string) {
    if (!brief) return;
    const sent = composedReply(brief, draft.edits).questions.map(({ id, text: ask, question }) =>
      ({ id, ask: question && ask.includes(question.ask) ? question.ask : ask, options: question?.options }));
    void extract(draft.message + "\n\n" + text, answersFound(sent, text).found.map(({ id, answer }) => ({ id, value: answer })));
  }

  function undo() {
    const target = state.previousDraft && !state.previousDraft.points ? "message" : "work-title";
    setError(null);
    setFileError("");
    dispatch({ type: "undo" });
    focus(target);
  }

  /** Moves between the questions and the reply. */
  function step(next: number | undefined) {
    dispatch({ type: "step", step: next });
    window.scrollTo(0, 0);
    focus("work-title");
  }

  function fresh() {
    moving(() => {
      setFile(null);
      setError(null);
      setFileError("");
      dispatch({ type: "new" });
      window.scrollTo(0, 0);
      focus("message");
    });
  }

  const asks = brief ? asksFor(brief, draft.edits) : [];
  const asking = draft.step !== undefined && draft.step < asks.length;

  const screen = !brief ? <Home message={draft.message} error={error} file={file?.name ?? ""}
    fileBusy={fileBusy} fileError={fileError} notice={state.notice}
    undo={state.previousDraft ? undo : undefined} onRead={read} onChange={changeMessage}
    onExample={(value) => { setFile(null); changeMessage(value); }}
    onFile={addFile} onRemoveFile={() => {
      if (file && file.source === draft.message) changeMessage(file.before);
      setFile(null);
      focus("message");
    }} />
    : asking ? <Ask key={draft.message} state={state} brief={brief} asks={asks} at={draft.step!} dispatch={dispatch} onStep={step} onNew={fresh} />
    : <Result onAnswers={asks.length ? () => step(0) : undefined} key={draft.message} arriving={pending !== null} problem={error?.text} state={state} brief={brief} dispatch={dispatch} onUndo={undo} focus={focus}
    onFollowUp={followUp} onBack={() => moving(() => {
      setError(null);
      dispatch({ type: "back" });
      window.scrollTo(0, 0);
      focus("message");
    })} onNew={fresh} />;

  return <>
    {(!pending || pending.landing) && screen}
    {pending && <Reading source={pending.source} arrived={pending.arrived} landing={pending.landing}
      onSkip={() => finish.current?.()} onReady={() => ready.current()} onDone={() => done.current()} />}
  </>;
}
