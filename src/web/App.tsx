import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { Item } from "../engine/types";
import { Dot, type DotMoment } from "./Dot";
import { startReading } from "./extract";
import { Home } from "./Home";
import { readMessageFile } from "./readFile";
import { captureSheet, landSheet, readingEvidence, type SheetFlight } from "./Reading";
import { Result } from "./Result";
import { DRAFT_KEY, MESSAGE_LIMIT, initialState, reducer, restoreDraft, type Action } from "./state";
import "./styles.css";
import "./result.css";

function loadDraft() {
  try {
    const restored = restoreDraft(localStorage.getItem(DRAFT_KEY));
    return restored.draft.message ? { ...restored, notice: "Draft restored." } : restored;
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
type Reading = Awaited<ReturnType<typeof startReading>["result"]>;
const motionReduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, loadDraft);
  const { brief, draft } = state;
  const [moment, setMoment] = useState<DotMoment | "answer-recorded" | null>(null);
  const [error, setError] = useState<{ text: string; attempt: number; retry?: boolean } | null>(null);
  const attempts = useRef(0);
  const [pending, setPending] = useState(false);
  const [evidence, setEvidence] = useState<Item["evidence"] | null>(null);
  const [file, setFile] = useState<{ name: string; source: string; before: string } | null>(null);
  const [fileBusy, setFileBusy] = useState(false);
  const [fileError, setFileError] = useState("");
  const reading = useRef<ReturnType<typeof startReading> | null>(null);
  const finish = useRef<(() => void) | null>(null);
  const flight = useRef<SheetFlight | null | undefined>(undefined);

  useEffect(() => {
    try {
      if (draft.message || draft.points !== null) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* The draft remains available during this visit. */ }
  }, [draft]);

  useLayoutEffect(() => {
    if (!brief || flight.current === undefined) return;
    window.scrollTo(0, 0);
    document.getElementById("work-title")?.focus({ preventScroll: true });
    if (flight.current) landSheet(flight.current);
    flight.current = undefined;
  }, [brief]);

  function commitRead(source: string, result: Reading, animate: boolean) {
    flight.current = animate && !motionReduced() ? captureSheet() : null;
    setMoment("result");
    dispatch({ type: "read", source, ...result });
  }

  async function read(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (reading.current || fileBusy) return;
    const source = draft.message;
    const issue = !source.trim() ? "Paste a message first." : source.length > MESSAGE_LIMIT
      ? "Shorten the message to 6,000 characters before reading it." : !enough(source)
      ? "Add a little more of their message." : "";
    if (issue) {
      setError({ text: issue, attempt: ++attempts.current });
      setMoment(source.trim() && !enough(source) ? "short" : "problem");
      focus("message");
      return;
    }
    setError(null);
    setFileError("");
    setPending(true);
    setEvidence(null);
    setMoment("reading");
    const started = performance.now();
    const task = startReading(source);
    reading.current = task;
    let skipped = false;
    finish.current = () => { skipped = true; task.useQuickReading(); };
    try {
      const result = await task.result;
      const found = readingEvidence(source, result.points);
      // The fold runs during extraction. Never restart the clock for slow responses.
      const elapsed = performance.now() - started;
      const animate = !skipped && !motionReduced() && elapsed < 1250;
      if (animate) {
        setEvidence(found);
        setMoment("checking");
        const unfold = Math.max(0, 690 - elapsed);
        const duration = unfold + found.length * 165 + 240;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, duration);
          finish.current = () => {
            skipped = true;
            clearTimeout(timer);
            resolve();
          };
        });
      }
      commitRead(source, result, animate && !skipped);
    } catch {
      setError({ text: "The message couldn't be read. Your message is safe.", attempt: ++attempts.current, retry: true });
      setMoment("problem");
    } finally {
      reading.current = null;
      finish.current = null;
      setPending(false);
      setEvidence(null);
    }
  }

  function changeMessage(value: string) {
    setError(null);
    setFileError("");
    setMoment(null);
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
      setMoment("problem");
      return;
    }
    setFile({ name: chosen.name, source: result.text, before: file?.before ?? draft.message });
    dispatch({ type: "message", value: result.text });
    setMoment(!enough(result.text) ? "short" : result.text.length >= 320 ? "long" : null);
    focus("message");
  }

  function undo() {
    const target = state.previousDraft && !state.previousDraft.points ? "message" : "work-title";
    setError(null);
    setFileError("");
    setMoment(null);
    dispatch({ type: "undo" });
    focus(target);
  }

  function changeBrief(action: Action) {
    if (action.type === "answer") setMoment(action.mine ? "suggestion" : action.value !== null ? "answer-recorded" : null);
    dispatch(action);
  }

  if (!brief) return <Home message={draft.message} error={error} pending={pending} evidence={evidence} file={file?.name ?? ""}
    fileBusy={fileBusy} fileError={fileError} notice={state.notice} dot={<Dot moment={moment === "answer-recorded" ? null : moment ?? (draft.message.trim() ? null : "empty")} home />}
    undo={state.previousDraft ? undo : undefined} onRead={read} onSkip={() => finish.current?.()}
    onChange={changeMessage} onExample={(value) => { setFile(null); changeMessage(value); }}
    onEmptyFocus={() => setMoment("empty")}
    onPaste={(text) => {
      // Paste is followed by the textarea's change event.
      if (text.trim()) requestAnimationFrame(() => setMoment(!enough(text) ? "short" : text.length >= 320 ? "long" : null));
    }}
    onFile={addFile} onRemoveFile={() => {
      if (file && file.source === draft.message) changeMessage(file.before);
      setFile(null);
      focus("message");
    }} />;

  const ready = !brief.questions.length && !brief.items.some((item) => item.place === "waiting");
  const resultMoment = moment === "answer-recorded" ? ready ? "answered" : null
    : moment === "result" && !brief.questions.length ? null : moment;
  return <Result state={state} brief={brief} dispatch={changeBrief}
    dot={<Dot moment={resultMoment} />}
    sheetDot={resultMoment === "copied" || resultMoment === "problem" ? <Dot moment={resultMoment} /> : null}
    onCopy={() => setMoment("copied")} onCopyError={() => setMoment("problem")} onUndo={undo} focus={focus} onNew={() => {
      setFile(null);
      setError(null);
      setFileError("");
      setMoment(null);
      dispatch({ type: "new" });
      window.scrollTo(0, 0);
      focus("message");
    }} />;
}
