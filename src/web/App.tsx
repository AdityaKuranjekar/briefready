import { flushSync } from "react-dom";
import { Button } from "./Buttons";
import type { OwnerView } from "../loop/types";
import { useMemo, Suspense, useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { later, Safe } from "./later";
import type { FormEvent } from "react";
import { buildBrief } from "../engine/buildBrief";
import { answersFound } from "../assist/index";
import { startReading } from "./extract";
import { Ask } from "./Ask";
import { Consent } from "./clarity/Consent";
import { stopClarity } from "./clarity/clarity";
import { Home } from "./Home";
import type { ChatExport } from "./bringin";
import { wordAnswers } from "./state";
import { learnFrom, loadLearned, saveLearned } from "./learn/order";
import { saveDraft } from "./desk/drafts";
import { applyTheme, loadSettings, loadTabKey, saveSettings, saveTabKey } from "./settings/store";
import { applyWords, kindHints } from "./settings/words";
import { readMessageFile } from "./readFile";
import { Reading } from "./Reading";
import { Result } from "./Result";
import { DRAFT_KEY, MESSAGE_LIMIT, asksFor, composedReply, initialState, reducer, restoreDraft, savedDraft } from "./state";
import "./styles.css";
import { errors, notices, reading as readingCopy } from "./copy";
import type { Brief } from "../engine/types";
import { briefText } from "../reply";
import "./desk/theme.css";

const CLARITY_ID = "1011nyag6ts";
const Finish = later(() => import("./guide/Finish").then((part) => part.Finish));
const Tour = later(() => import("./guide/Tour").then((part) => part.Tour));
const Desk = later(() => import("./desk/Desk").then((part) => part.Desk));
const Estimate = later(() => import("./estimate").then((part) => part.Estimate));
const Agreement = later(() => import("./agree/Agreement").then((part) => part.Agreement));
const Connect = later(() => import("./connect/Connect").then((part) => part.Connect));
const Readers = later(() => import("./readers/Readers").then((part) => part.Readers));
const TakeOut = later(() => import("./takeout/TakeOut").then((part) => part.TakeOut));
const Connections = later(() => import("./tools/Connections").then((part) => part.Connections));
const AccuracySummary = later(() => import("./trust/Summary").then((part) => part.Summary));
const SettingsDialog = later(() => import("./settings/Settings").then((part) => part.SettingsDialog));
const ClientLoop = later(() => import("./loop/ClientLoop").then((part) => part.ClientLoop));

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
    (target ?? document.getElementById("work-title"))?.focus({ preventScroll: id === "brief-title" });
    // The brief they asked for starts at the top of the phone screen, not halfway down.
    if (id === "brief-title") target?.closest("section")?.scrollIntoView({ block: "start" });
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
  const [mine, setMine] = useState(() => ({ settings: loadSettings(), tabKey: loadTabKey() }));
  const { brief: plain, draft } = state;
  const brief = useMemo(() => plain && applyWords(plain, mine.settings.extraUnclear, wordAnswers(draft.edits)), [plain, mine.settings.extraUnclear, draft.edits]);
  const [error, setError] = useState<{ text: string; retry?: boolean } | null>(null);
  const [pending, setPending] = useState<{ source: string; arrived: string | null; landing: boolean } | null>(null);
  const [file, setFile] = useState<{ name: string; source: string; before: string; chat?: ChatExport } | null>(null);
  const [settingUp, setSettingUp] = useState(false);
  const [touring, setTouring] = useState(false);
  const [client, setClient] = useState<OwnerView>();
  const [fileBusy, setFileBusy] = useState(false);
  const [fileError, setFileError] = useState("");
  const reading = useRef<ReturnType<typeof startReading> | null>(null);
  /** Back was pressed while reading: whatever comes back is dropped. */
  const cancelled = useRef(false);
  const latest = useRef(state);
  latest.current = state;
  const finish = useRef<(() => void) | null>(null);
  const arrived = useRef(false);

  useEffect(() => {
    try {
      if (draft.message || draft.points !== null) localStorage.setItem(DRAFT_KEY, savedDraft(state));
      else localStorage.removeItem(DRAFT_KEY);
    } catch { /* The draft remains available during this visit. */ }
  }, [draft, state.previousDraft]);

  /** Counts what they kept or skipped. Only changes within one read message count. */
  const counted = useRef(draft);
  useEffect(() => {
    const before = counted.current;
    counted.current = draft;
    if (!draft.learn || !draft.points || !before.points || before.message !== draft.message) return;
    const learned = loadLearned();
    const next = learnFrom(learned, draft.learn.kind, before.edits, draft.edits);
    if (next !== learned) saveLearned(next);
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
    cancelled.current = false;
    finish.current = () => { skipped = true; task.useQuickReading(); };
    try {
      const { points, mode, reason, work, questions, also, summary, reading: kind } = await task.result;
      if (cancelled.current) return;
      const details = work || questions || also || summary || kind ? { work, questions, also, summary, reading: kind } : undefined;
      const brief = buildBrief(source, points, details);
      const request = !brief.reading || brief.reading.kind === "request";
      const read = { source, points, mode, reason, details };
      const show = () => dispatch(answers ? { type: "followup", answers, ...read } : { type: "read", learn: loadLearned(), ...read });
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
      if (cancelled.current) return;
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
    // Back on the first screen with the message unchanged: the work is still here.
    if (brief) return dispatch({ type: "visit", to: draft.step });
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
    setFile({ name: chosen.name, source: result.text, before: file?.before ?? draft.message, chat: result.chat });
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

  /** Moves between the questions and the reply. On a phone the brief is further down, so asking for it goes there. */
  function step(next: number | undefined, toBrief = false) {
    dispatch({ type: "step", step: next });
    window.scrollTo(0, 0);
    focus(toBrief && matchMedia("(max-width: 899px)").matches ? "brief-title" : "work-title");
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

  const home = !brief || draft.home;
  const typed = Boolean(draft.message);
  useEffect(() => applyTheme(mine.settings.theme), [mine.settings.theme]);
  // The last few finished briefs stay on this device, one entry for each message.
  useEffect(() => {
    if (!brief || home || pending) return;
    const id = draft.message.slice(0, 200);
    saveDraft({ id, title: draft.message.trim().slice(0, 60), data: savedDraft(state) });
  }, [state, home, pending]);
  // Recording ends before their words can be on the screen.
  useEffect(() => { if (typed || !home) stopClarity(); }, [typed, home]);
  // The browser extension passes the text after "#", which never reaches a server.
  useEffect(() => {
    if (!location.hash.startsWith("#t=")) return;
    try { changeMessage(decodeURIComponent(location.hash.slice(3)).slice(0, MESSAGE_LIMIT)); } catch { /* A broken link opens an empty page. */ }
    history.replaceState(history.state, "", location.pathname);
  }, []);
  // Each screen is one history entry. Only its name is stored, never their words.
  const here = pending ? "reading" : home ? "home" : asking ? "q" + draft.step : "result";
  useEffect(() => {
    const entry = history.state as { screen?: string; from?: string } | null;
    if (entry?.screen === here) return;
    if (!entry?.screen) {
      history.replaceState({ screen: "home" }, "");
      if (here !== "home") history.pushState({ screen: here, from: "home" }, "");
    } else if (entry.from === here && (here.startsWith("q") || entry.screen === "reading")) history.back();
    else if (entry.screen === "reading") history.replaceState({ screen: here, from: entry.from }, "");
    else history.pushState({ screen: here, from: entry.screen }, "");
  }, [here]);
  useEffect(() => {
    function pop({ state: entry }: PopStateEvent) {
      const target = (entry as { screen?: string } | null)?.screen;
      if (!target || target === "reading") return;
      if (reading.current) {
        cancelled.current = true;
        finish.current?.();
        reading.current = null;
        setPending(null);
      }
      setError(null);
      const { brief, draft, previousDraft } = latest.current;
      if (target !== "home") {
        // Back after "New message" brings the work back, as long as nothing new was typed.
        if (!brief && previousDraft?.points && !draft.message) dispatch({ type: "undo" });
        else if (!brief) return history.replaceState({ screen: "home" }, "");
      }
      dispatch({ type: "visit", to: target === "home" ? "home" : target === "result" ? undefined : Number(target.slice(1)) });
      window.scrollTo(0, 0);
      focus(target === "home" ? "message" : "work-title");
    }
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []);

  const screen = !brief || home ? <Home message={draft.message} error={error} file={file?.name ?? ""}
    fileBusy={fileBusy} fileError={fileError} notice={state.notice}
    undo={state.previousDraft ? undo : undefined} onRead={read} onChange={changeMessage}
    onExample={(value) => { setFile(null); changeMessage(value); }}
    chat={file?.chat} onChatDone={() => setFile(file && { ...file, chat: undefined })} onSettings={() => setSettingUp(true)} onGuide={() => setTouring(true)}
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
    })} onNew={fresh} client={client} onGuide={() => setTouring(true)} />;

  const commands = [
    { id: "new", name: "New message", run: fresh },
    ...(brief ? [{ id: "copy", name: "Copy the brief", run: () => void navigator.clipboard.writeText(briefText(brief)).catch(() => {}) }] : []),
    { id: "settings", name: "Settings", run: () => setSettingUp(true) },
    { id: "accuracy", name: "See how accurate it is", run: () => { location.hash = "trust"; } },
    { id: "receipt", name: "Check a sign-off receipt", run: () => { location.hash = "receipt"; } },
  ];
  return <>
    {(!pending || pending.landing) && screen}
    {!pending && brief && !home && !asking && (!brief.reading || brief.reading.kind === "request") && <Safe key={"next " + brief.source} what="The next steps"><Suspense fallback={null}>
      <div className="next"><Finish key={brief.source}
        ready={<><Desk brief={brief} commands={commands} />{mine.settings.workKind !== "general" && <div><h3>Also check for this kind of work</h3><ul>{kindHints(mine.settings.workKind).map((hint) => <li key={hint}>{hint}</li>)}</ul></div>}</>}
        readers={<Readers brief={brief} />} estimate={<Estimate brief={brief} />}
        client={<ClientLoop brief={brief} onView={setClient} onAccept={(proposal) => dispatch({ type: "answer", id: proposal.decisionId, value: proposal.text, accepted: true })} />}
        connect={<Connect brief={brief} />} agreement={<Agreement brief={brief} />}
        takeOut={<div className="take-out"><TakeOut brief={brief} settings={mine.settings} /><Button className="txt" onClick={() => setSettingUp(true)}>Settings</Button></div>} /></div>
    </Suspense></Safe>}
    {!pending && home && !typed && <Safe what="Your saved briefs"><Suspense fallback={null}><Desk brief={null} commands={commands} /></Suspense></Safe>}
    {settingUp && <Safe what="Settings"><Suspense fallback={null}><SettingsDialog open connections={<Connections />} accuracy={<AccuracySummary />} onDeleteAll={() => location.replace(location.pathname)} onForgetOrder={() => dispatch({ type: "forget" })} settings={mine.settings} tabKey={mine.tabKey} onClose={() => setSettingUp(false)}
      onSave={(next) => { saveSettings(next.settings); saveTabKey(next.tabKey); setMine(next); setSettingUp(false); }} /></Suspense></Safe>}
    {!pending && home && !typed && <Consent projectId={CLARITY_ID} />}
    {pending && <Reading source={pending.source} arrived={pending.arrived} landing={pending.landing}
      onSkip={() => finish.current?.()} onReady={() => ready.current()} onDone={() => done.current()} />}
    {touring && <Safe what="The guide"><Suspense fallback={null}><Tour open onClose={() => setTouring(false)} /></Suspense></Safe>}
  </>;
}
