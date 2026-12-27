import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";
import type { Brief, Item, Question } from "../engine/types";
import { briefText, checklistText, replyText } from "../reply";
import { extractMessage } from "./extract";
import { DRAFT_KEY, MESSAGE_LIMIT, initialState, reducer, restoreDraft } from "./state";
import type { Action } from "./state";
import plumbEmpty from "./plumb/empty.svg";
import plumbIdle from "./plumb/idle.svg";
import plumbWaiting from "./plumb/waiting.svg";
import plumbClear from "./plumb/clear.svg";
import "./styles.css";

const example = "Hi! We run a small bakery in Pune and need a modern website. Home, menu and contact page, plus online orders. We'll send the photos and the menu text. Need it before 15 February for the wedding season. Keep it simple. Can you share price and timeline?";

function loadDraft() {
  try {
    return restoreDraft(localStorage.getItem(DRAFT_KEY));
  } catch {
    return initialState();
  }
}

function Line({ mood, children }: { mood: "empty" | "idle" | "waiting" | "clear"; children: ReactNode }) {
  const images = { empty: plumbEmpty, idle: plumbIdle, waiting: plumbWaiting, clear: plumbClear };
  return <div className="line">
    <svg aria-hidden="true" viewBox="0 0 1000 24" preserveAspectRatio="none">
      <path d="M0 2 Q500 42 1000 2" vectorEffect="non-scaling-stroke" />
    </svg>
    <div className="plumb"><img src={images[mood]} alt="" /><p>{children}</p></div>
  </div>;
}

function Letter({ source, items, selected, onSelect }: {
  source: string; items: Item[]; selected: string[]; onSelect: (ids: string[]) => void;
}) {
  const evidence = items.flatMap((item) => item.evidence.map((span) => ({ ...span, id: item.id })));
  const boundaries = [...new Set([0, source.length, ...evidence.flatMap(({ start, end }) => [start, end])])]
    .sort((a, b) => a - b);
  return <section className="sheet letter" aria-labelledby="letter-title">
    <h2 id="letter-title">What they wrote</h2>
    <p className="source">{boundaries.slice(0, -1).map((start, index) => {
      const end = boundaries[index + 1]!;
      const value = source.slice(start, end);
      const ids = [...new Set(evidence.filter((span) => span.start <= start && span.end >= end).map(({ id }) => id))];
      const active = ids.some((id) => selected.includes(id));
      const vague = items.some((item) => item.vagueWords.some((word) => word.start <= start && word.end >= end));
      return ids.length ? <button key={start} type="button" className={vague ? "quote vague" : "quote"} aria-pressed={active}
        onClick={() => onSelect(ids)}>{value}</button> : <span key={start}>{value}</span>;
    })}</p>
  </section>;
}

function ItemCard({ item, selected, select, dispatch, requestFocus }: {
  item: Item; selected: boolean; select: () => void; dispatch: (action: Action) => void;
  requestFocus: (id: string) => void;
}) {
  const [editing, setEditing] = useState<"rename" | "condition" | null>(null);
  const headingId = `item-${item.id}`;
  const status = item.place === "clear" ? "Clear" : item.place === "clear-if" ? "Clear with your condition" :
    item.label === "missing" ? "Missing from the message" : item.origin === "user" ? "Added by you, still waiting" :
      "Asked for, but not settled";
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("value") ?? "").trim();
    if (editing === "rename" && !value) return;
    if (editing === "rename") dispatch({ type: "rename", id: item.id, title: value });
    else dispatch({ type: "condition", id: item.id, condition: value });
    requestFocus(headingId);
    setEditing(null);
  }
  return <li className={`card ${selected ? "selected" : ""}`} aria-labelledby={headingId}>
    <h3 id={headingId} tabIndex={-1}>{item.title}</h3>
    <p className="item-status">{status}</p>
    {item.evidence.length > 0 && <button className="evidence text-button" type="button" aria-pressed={selected}
      onClick={select}>{item.evidence.map(({ quote }) => `“${quote}”`).join(" · ")}</button>}
    {item.answers?.map(({ decisionId, text }) => <p key={decisionId}><strong>Their answer:</strong> {text}</p>)}
    {item.condition && <p><strong>Include it if</strong> {item.condition}</p>}
    {editing ? <form className="edit-form" onSubmit={save}>
      <label>{editing === "rename" ? "Item name" : "Include it if…"}
        <input autoFocus name="value" defaultValue={editing === "rename" ? item.title : item.condition}
          required={editing === "rename"} key={editing} />
      </label>
      {editing === "condition" && item.condition && <p>Leave blank to remove the condition.</p>}
      <div className="actions"><button className="pill" type="submit">Save</button>
        <button className="text-button" type="button" onClick={() => {
          document.getElementById(headingId)?.focus();
          setEditing(null);
        }}>Cancel</button></div>
    </form> : <div className="actions item-actions">
      <button className="text-button" type="button" aria-describedby={headingId} onClick={() => setEditing("rename")}>Rename</button>
      <button className="text-button" type="button" aria-describedby={headingId} onClick={() => setEditing("condition")}>Include it if…</button>
      <button className="text-button" type="button" aria-describedby={headingId} onClick={() => {
        requestFocus("undo");
        dispatch({ type: "remove", id: item.id });
      }}>Remove</button>
    </div>}
  </li>;
}

function QuestionCard({ question, answer, dispatch }: {
  question: Question; answer: string | null | undefined; dispatch: (action: Action) => void;
}) {
  const [custom, setCustom] = useState(false);
  const customButton = useRef<HTMLButtonElement>(null);
  const heading = `question-${question.id}`;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("answer") ?? "").trim();
    if (!value) return;
    setCustom(false);
    customButton.current?.focus();
    dispatch({ type: "answer", id: question.id, value });
  }
  return <li className="question-card" aria-labelledby={heading}>
    <h3 id={heading}>{question.question}</h3>
    <div className="actions">
      {question.options.map((value) => <button className="pill" key={value} type="button"
        aria-pressed={answer === value} onClick={() => {
          setCustom(false);
          dispatch({ type: "answer", id: question.id, value });
        }}>{value}</button>)}
      <button ref={customButton} className="pill" type="button" aria-expanded={custom}
        onClick={() => setCustom(!custom)}>{question.options.length ? "Something else" : "Type their answer"}</button>
      <button className="pill" type="button" aria-pressed={answer === null} onClick={() => {
        setCustom(false);
        dispatch({ type: "answer", id: question.id, value: null });
      }}>Not sure</button>
    </div>
    {custom && <form className="edit-form" onSubmit={submit}>
      <label>Your answer<input autoFocus name="answer" required /></label>
      <button className="pill" type="submit">Save answer</button>
    </form>}
    {answer !== undefined && <p><strong>{answer === null ? "Not sure, so it keeps waiting" : "Too open to settle this"}</strong>
      {answer !== null && <> · {answer}</>}</p>}
  </li>;
}

const tabs = ["Reply", "Brief", "Checklist"] as const;
function Output({ brief, handReply, dispatch }: {
  brief: Brief;
  handReply: string | null; dispatch: (action: Action) => void;
}) {
  const [tab, setTab] = useState<typeof tabs[number]>("Reply");
  const [copy, setCopy] = useState<"copied" | "manual" | null>(null);
  const [replace, setReplace] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const copyAttempt = useRef(0);
  const generated = replyText(brief);
  const value = tab === "Reply" ? handReply ?? generated : tab === "Brief" ? briefText(brief) : checklistText(brief);
  const lastCopy = useRef<{ tab: typeof tab; value: string } | null>(null);
  const status = lastCopy.current?.tab === tab && lastCopy.current.value === value ? copy : null;

  function switchTab(next: typeof tab) {
    copyAttempt.current++;
    setCopy(null);
    setReplace(false);
    setTab(next);
  }
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowRight": next = (index + 1) % tabs.length; break;
      case "ArrowLeft": next = (index + tabs.length - 1) % tabs.length; break;
      case "Home": next = 0; break;
      case "End": next = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    switchTab(tabs[next]!);
    tabButtons.current[next]?.focus();
  }
  async function copyText() {
    const attempt = ++copyAttempt.current;
    const button = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const textarea = field.current;
    lastCopy.current = { tab, value };
    try {
      await navigator.clipboard.writeText(value);
      if (attempt === copyAttempt.current) setCopy("copied");
    } catch {
      if (attempt !== copyAttempt.current || !textarea?.isConnected || textarea.value !== value) return;
      textarea.focus();
      textarea.select();
      try {
        if (document.execCommand("copy")) {
          button?.focus();
          setCopy("copied");
          return;
        }
      } catch {
        // Keep the text selected for the user's copy command.
      }
      setCopy("manual");
    }
  }
  return <section className="sheet output" aria-labelledby="output-title">
    <h2 id="output-title">Your reply and notes</h2>
    <div className="output-bar">
      <div role="tablist" aria-label="Output" className="tabs">
        {tabs.map((name, index) => <button key={name} id={`tab-${name}`} type="button" role="tab"
          ref={(node) => { tabButtons.current[index] = node; }} aria-selected={tab === name}
          aria-controls="output-panel" tabIndex={tab === name ? 0 : -1} onClick={() => switchTab(name)}
          onKeyDown={(event) => navigate(event, index)}>{name}</button>)}
      </div>
      <button className="primary" type="button" onClick={copyText} aria-label={`Copy ${tab.toLowerCase()}`}>Copy</button>
    </div>
    <div role="tabpanel" id="output-panel" aria-labelledby={`tab-${tab}`}>
      {tab === "Reply" && handReply !== null && <div className="reply-note">
        {replace ? <><p>Replace your edits with the latest suggested reply?</p><div className="actions">
          <button className="pill" type="button" onClick={() => {
            dispatch({ type: "reply", value: null });
            setReplace(false);
            field.current?.focus();
          }}>Replace my reply</button>
          <button className="text-button" type="button" onClick={() => {
            setReplace(false);
            field.current?.focus();
          }}>Keep my edits</button>
        </div></> : <><p>Your edits are saved here.</p>
          <button className="text-button" type="button" onClick={() => setReplace(true)}>Use the suggested reply</button></>}
      </div>}
      <textarea ref={field} aria-label={tab === "Reply" ? "Your reply, editable" : tab} rows={15}
        readOnly={tab !== "Reply"} value={value} onChange={(event) => {
          copyAttempt.current++;
          setCopy(null);
          dispatch({ type: "reply", value: event.target.value });
        }} />
    </div>
    <div role="status">{status === "copied" ? `${tab} copied.` : status === "manual" ?
      "Text selected. Use your device’s copy command." : ""}</div>
    <p className="fine">Clear means the scope is clear. Price, effort and dates are your call.</p>
  </section>;
}

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, loadDraft);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const main = useRef<HTMLElement>(null);
  const focusTarget = useRef("");
  const reading = useRef(false);
  const { brief, draft } = state;
  const requestFocus = (id: string) => { focusTarget.current = id; };
  const canUndo = Boolean(state.previousDraft || draft.edits.length);
  const tooLong = draft.message.length > MESSAGE_LIMIT;

  useEffect(() => {
    try {
      if (draft.message || draft.points !== null) localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      else localStorage.removeItem(DRAFT_KEY);
    } catch {
      // The draft remains available during this visit.
    }
  }, [draft]);

  useLayoutEffect(() => {
    if (!focusTarget.current) return;
    const target = focusTarget.current === "first-selected-quote" ?
      main.current?.querySelector<HTMLButtonElement>('.quote[aria-pressed="true"]') :
      document.getElementById(focusTarget.current);
    (target ?? document.getElementById(brief ? "letter-title" : "message"))?.focus();
    focusTarget.current = "";
  });

  async function read(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reading.current) return;
    if (!draft.message.trim() || tooLong) {
      setError(tooLong ? "Shorten the message to 6,000 characters before reading it." : "Paste a message first, or try the bakery example.");
      document.getElementById("message")?.focus();
      return;
    }
    setError("");
    reading.current = true;
    setBusy(true);
    try {
      const { points, mode } = await extractMessage(draft.message);
      requestFocus("letter-title");
      dispatch({ type: "read", source: draft.message, points, mode });
    } catch {
      setError("The message could not be read. Try again.");
    } finally {
      reading.current = false;
      setBusy(false);
    }
  }

  function changeMessage(value: string) {
    setError("");
    dispatch({ type: "message", value });
  }

  function newMessage() {
    setSelected([]);
    setAdding(false);
    setError("");
    requestFocus("message");
    dispatch({ type: "new" });
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    if (!title) return;
    requestFocus("add-item");
    dispatch({ type: "add", title, itemType: "other" });
    setAdding(false);
  }

  const above = brief?.items.filter(({ place }) => place !== "waiting") ?? [];
  const below = brief?.items.filter(({ place }) => place === "waiting") ?? [];
  const cards = (items: Item[]) => <ul className="cards">{items.map((item) =>
    <ItemCard key={item.id} item={item} selected={selected.includes(item.id)} dispatch={dispatch}
      requestFocus={requestFocus} select={() => {
        setSelected([item.id]);
        requestFocus("first-selected-quote");
      }} />)}</ul>;

  return <>
    <header className="sheet top">
      <h1>BriefReady</h1>
      <div className="actions">
        {canUndo && <button id="undo" className="text-button" type="button" disabled={busy} onClick={() => {
          setSelected([]);
          setError("");
          if (state.previousDraft || draft.edits.length === 1) requestFocus(brief || state.previousDraft?.points ? "letter-title" : "message");
          dispatch({ type: "undo" });
        }}>Undo</button>}
        {brief && <button className="text-button" type="button" onClick={newMessage}>Start with a new message</button>}
      </div>
    </header>
    <main ref={main}>
      <div className="sheet notice" role="status">{state.notice}</div>
      {!brief ? <>
        <section className="sheet intro" aria-labelledby="paste-title">
          <h2 id="paste-title">What did your client ask for?</h2>
          <form onSubmit={read}>
            <label htmlFor="message">Paste their message</label>
            <textarea id="message" rows={8} value={draft.message} readOnly={busy}
              aria-invalid={Boolean(error || tooLong)} aria-describedby={`${error ? "message-error " : ""}message-count`}
              onChange={(event) => changeMessage(event.target.value)} />
            <p id="message-count" className={tooLong ? "error" : "fine"}>
              {draft.message.length >= 5400 ? `${draft.message.length.toLocaleString("en-US")} / 6,000 characters` : "Up to 6,000 characters"}
              {tooLong && " · Shorten the message to continue."}
            </p>
            <p className="fine">If AI is available, the text goes to Google Gemini. Phone numbers and email addresses are hidden first.</p>
            {error && <p id="message-error" className="error" role="alert">{error}</p>}
            <div className="actions">
              <button className="primary" type="submit" disabled={busy}>{busy ? "Reading…" : "Read the message"}</button>
              <button className="text-button" type="button" disabled={busy} onClick={() => {
                changeMessage(example);
                document.getElementById("message")?.focus();
              }}>Try the bakery example</button>
            </div>
          </form>
        </section>
        <Line mood={draft.message.trim() ? "idle" : "empty"}>Let’s see what’s clear and what still needs an answer.</Line>
      </> : <>
        <Letter source={brief.source} items={brief.items} selected={selected} onSelect={(ids) => {
          setSelected(ids);
          requestFocus(`item-${ids[0]}`);
        }} />
        <section className="sheet above" aria-labelledby="clear-title">
          <h2 id="clear-title">Ready to include in your reply</h2>
          {above.length ? cards(above) : <p>Nothing ready to include yet.</p>}
        </section>
        <Line mood={below.length ? "waiting" : "clear"}>
          {below.length ? "Ask about anything still below the line." : "Everything on the line is clear or has your condition."}
        </Line>
        <section className="sheet below" aria-labelledby="waiting-title">
          <h2 id="waiting-title">Wait for their answer</h2>
          {below.length ? cards(below) : <p>Nothing waiting below the line.</p>}
          {adding ? <form className="edit-form add-form" onSubmit={add}>
            <label>New item name<input autoFocus name="title" required /></label>
            <div className="actions"><button className="pill" type="submit">Add item</button>
              <button className="text-button" type="button" onClick={() => {
                requestFocus("add-item");
                setAdding(false);
              }}>Cancel</button></div>
          </form> : <button className="text-button" type="button" id="add-item" onClick={() => setAdding(true)}>Add an item</button>}
        </section>
        {brief.questions.length > 0 && <section className="sheet questions" aria-labelledby="questions-title">
          <h2 id="questions-title">Questions to ask</h2>
          <ol>{brief.questions.map((question) => <QuestionCard key={question.id} question={question}
            answer={state.answers[question.id]} dispatch={dispatch} />)}</ol>
        </section>}
        <Output brief={brief} handReply={draft.reply} dispatch={dispatch} />
      </>}
    </main>
  </>;
}
