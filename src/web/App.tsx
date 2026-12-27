import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";
import type { Brief, Item, Question } from "../engine/types";
import { briefText, checklistText, displayLabel, replyText, rowTitle, unsupportedFacts } from "../reply";
import { startReading } from "./extract";
import { DRAFT_KEY, MESSAGE_LIMIT, initialState, reducer, replyNeedsReview, restoreDraft } from "./state";
import type { Action } from "./state";
import { Settled, Open, Seam } from "./stitch";
import tankaEmpty from "./tanka/empty.webp";
import tankaWaiting from "./tanka/waiting.webp";
import tankaStitching from "./tanka/stitching.webp";
import tankaDone from "./tanka/done.webp";
import "./styles.css";

/** Written by us, not real clients. */
const examples = [
  ["A bakery", "Hi! We run a small bakery in Pune and need a modern website. Home, menu and contact page, plus online orders. We'll send the photos and the menu text. Need it before 15 February for the wedding season. Keep it simple. Can you share price and timeline?"],
  ["In Hinglish", "Hi ji, tuition classes ke liye one-page website chahiye. Photos hum denge. WhatsApp pe enquiry aani chahiye. Online payment nahi chahiye. Jaldi ho jayega kya?"],
  ["Almost nothing", "Hi, need a logo and something for Instagram. Same as last time. Budget is reasonable."],
] as const;

function loadDraft() {
  try {
    return restoreDraft(localStorage.getItem(DRAFT_KEY));
  } catch {
    return initialState();
  }
}

function Work({ brief, children }: { brief: Brief; children: ReactNode }) {
  const settled = brief.items.filter(({ place }) => place !== "waiting").length;
  const open = brief.items.length - settled;
  return <div className="progress">
    <img src={open ? settled ? tankaStitching : tankaWaiting : tankaDone} alt="" width="104" height="104" />
    <div>
      <h2 id="work-title">{children}</h2>
      <Seam settled={settled} open={open} />
      <p className="fine">{settled} clear, {open} still open</p>
    </div>
  </div>;
}

function Letter({ source, items, readingNote, selected, onSelect }: {
  source: string; items: Item[]; readingNote: string; selected: string[]; onSelect: (ids: string[]) => void;
}) {
  const evidence = items.flatMap((item) => item.evidence.map((span) => ({ ...span, id: item.id })));
  const boundaries = [...new Set([0, source.length, ...evidence.flatMap(({ start, end }) => [start, end])])]
    .sort((a, b) => a - b);
  return <section className="letter" aria-labelledby="letter-title">
    <h2 id="letter-title" tabIndex={-1}>They wrote</h2>
    <p className="source">{boundaries.slice(0, -1).map((start, index) => {
      const end = boundaries[index + 1]!;
      const value = source.slice(start, end);
      const ids = [...new Set(evidence.filter((span) => span.start <= start && span.end >= end).map(({ id }) => id))];
      const active = ids.some((id) => selected.includes(id));
      const open = items.some(({ id, place }) => ids.includes(id) && place === "waiting");
      // A span, because a real button cannot wrap across lines like the words around it.
      return ids.length ? <span key={start} role="button" tabIndex={0} className={open ? "quote open" : "quote"} aria-pressed={active}
        onClick={() => onSelect(ids)} onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          onSelect(ids);
        }}>{value}</span> : <span key={start}>{value}</span>;
    })}</p>
    {readingNote && <p className="fine reading-note">{readingNote}</p>}
  </section>;
}

function ItemRow({ item, selected, select, dispatch, requestFocus, children }: {
  item: Item; selected: boolean; select: () => void; dispatch: (action: Action) => void;
  requestFocus: (id: string) => void; children?: ReactNode;
}) {
  const [editing, setEditing] = useState<"rename" | "condition" | null>(null);
  const [menu, setMenu] = useState(false);
  const headingId = `item-${item.id}`;
  const settled = item.place !== "waiting";
  const label = displayLabel(item);
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("value") ?? "").trim();
    if (editing === "rename" && !value) return;
    if (editing === "rename") dispatch({ type: "rename", id: item.id, title: value });
    else dispatch({ type: "condition", id: item.id, condition: value });
    requestFocus(headingId);
    setEditing(null);
    setMenu(false);
  }
  return <li className={`item ${settled ? "settled" : "open"}${selected ? " selected" : ""}`} aria-labelledby={headingId}>
    {settled ? <Settled /> : <Open />}
    <div className="item-body">
      <div className="item-head">
        <h3 id={headingId} tabIndex={-1}>{rowTitle(item)}</h3>
        <span className={`label ${label}`}>{label === "confirmed" ? "Confirmed" : label === "missing" ? "Missing" : "Unclear"}</span>
        <button className="quiet" type="button" aria-expanded={menu} aria-label={`Change ${item.title}`} onClick={() => setMenu(!menu)}>Change</button>
      </div>
      {item.evidence.length > 0 ? <button className="evidence" type="button" aria-pressed={selected} aria-label={`Show in their message: ${item.evidence.map(({ quote }) => quote).join(", ")}`}
        onClick={select}>{item.evidence.map(({ quote }) => `“${quote}”`).join(" and ")}</button>
        : <p className="none">{item.origin === "user" ? "You added this." : "They didn’t mention it."}</p>}
      {item.answers?.map(({ decisionId, text }) => <p key={decisionId}>Their answer: <strong>{text}</strong></p>)}
      {item.condition && <p>Included only if <strong>{item.condition}</strong></p>}
      {settled && item.type === "deadline" && item.origin === "client" && <p>{item.reason}</p>}
      {editing ? <form className="edit-form" onSubmit={save}>
        <label>{editing === "rename" ? "Item name" : "Include it only if…"}
          <input autoFocus name="value" defaultValue={editing === "rename" ? item.title : item.condition}
            required={editing === "rename"} key={editing} />
        </label>
        {editing === "condition" && item.condition && <p className="fine">Leave blank to remove the condition.</p>}
        <div className="actions"><button className="choice" type="submit">Save</button>
          <button className="quiet" type="button" onClick={() => {
            document.getElementById(headingId)?.focus();
            setEditing(null);
          }}>Cancel</button></div>
      </form> : menu && <div className="actions">
        <button className="choice" type="button" onClick={() => setEditing("rename")}>Rename</button>
        <button className="choice" type="button" onClick={() => setEditing("condition")}>Include only if…</button>
        <button className="choice" type="button" onClick={() => {
          requestFocus("undo");
          dispatch({ type: "remove", id: item.id });
        }}>Remove</button>
      </div>}
      {children}
    </div>
  </li>;
}

function Ask({ question, number, answer, suggestion, dispatch }: {
  question: Question; number: number; answer: string | null | undefined; suggestion?: string; dispatch: (action: Action) => void;
}) {
  const [custom, setCustom] = useState(false);
  const [mine, setMine] = useState(suggestion !== undefined);
  const customButton = useRef<HTMLButtonElement>(null);
  const heading = `question-${question.id}`;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("answer") ?? "").trim();
    if (!value) return;
    setCustom(false);
    customButton.current?.focus();
    dispatch({ type: "answer", id: question.id, value, ...(mine && { mine }) });
  }
  return <div className="ask" role="group" aria-labelledby={heading}>
    <h4 id={heading}><span className="number">{number}</span>{question.question}</h4>
    <label className="mine"><input type="checkbox" checked={mine} onChange={() => setMine(!mine)} />They haven’t said. This is my suggestion.</label>
    <div className="actions">
      {question.options.map((value) => <button className="choice" key={value} type="button"
        aria-pressed={answer === value || suggestion === value} onClick={() => {
          setCustom(false);
          dispatch({ type: "answer", id: question.id, value, ...(mine && { mine }) });
        }}>{value}</button>)}
      <button ref={customButton} className="choice" type="button" aria-expanded={custom}
        onClick={() => setCustom(!custom)}>{question.options.length ? "Something else" : "Type their answer"}</button>
      <button className="choice" type="button" aria-pressed={answer === null} onClick={() => {
        setCustom(false);
        dispatch({ type: "answer", id: question.id, value: null });
      }}>Not sure</button>
    </div>
    {custom && <form className="edit-form" onSubmit={submit}>
      <label>{mine ? "Your suggestion" : "Their answer"}<input autoFocus name="answer" required /></label>
      <button className="choice" type="submit">{mine ? "Save suggestion" : "Save answer"}</button>
    </form>}
    {suggestion !== undefined && <div className="actions"><p>You suggest <strong>{suggestion}</strong>. It stays open until they agree.</p>
      <button className="choice" type="button" onClick={() => dispatch({ type: "answer", id: question.id, value: suggestion })}>They agreed</button></div>}
    {answer !== undefined && <p>{answer === null ? "Not sure, so it stays open." : `“${answer}” is still too open to settle this.`}</p>}
  </div>;
}

const tabs = ["Reply", "Brief", "Checklist"] as const;
function Output({ brief, handReply, stale, answers, dispatch }: {
  brief: Brief;
  handReply: string | null; stale: boolean; answers: Record<string, string | null>; dispatch: (action: Action) => void;
}) {
  const [tab, setTab] = useState<typeof tabs[number]>("Reply");
  const [copy, setCopy] = useState<"copied" | "manual" | null>(null);
  const [replace, setReplace] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const tabButtons = useRef<(HTMLButtonElement | null)[]>([]);
  const copyAttempt = useRef(0);
  const generated = replyText(brief);
  const value = tab === "Reply" ? handReply ?? generated : tab === "Brief" ? briefText(brief) : checklistText(brief);
  const edited = tab === "Reply" && handReply !== null;
  const unsupported = edited ? unsupportedFacts({ ...brief, recordedAnswers: Object.values(answers) }, handReply) : [];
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
  return <section id="output" className="output" aria-labelledby="output-title">
    <h2 id="output-title">You reply</h2>
    <div className="output-bar">
      <div role="tablist" aria-label="Output" className="tabs">
        {tabs.map((name, index) => <button key={name} id={`tab-${name}`} type="button" role="tab"
          ref={(node) => { tabButtons.current[index] = node; }} aria-selected={tab === name}
          aria-controls="output-panel" tabIndex={tab === name ? 0 : -1} onClick={() => switchTab(name)}
          onKeyDown={(event) => navigate(event, index)}>{name}</button>)}
      </div>
      <div className="actions">
        {edited && <button className="quiet" type="button" aria-expanded={replace}
          onClick={() => setReplace(!replace)}>Use the suggested reply</button>}
        <button className="primary" type="button" onClick={copyText} aria-label={`Copy ${tab.toLowerCase()}`}>{status === "copied" ? "Copied" : "Copy"}</button>
      </div>
    </div>
    <div role="tabpanel" id="output-panel" aria-labelledby={`tab-${tab}`}>
      {edited && <>
        <p className="fine">{stale ? "Your brief changed after you edited this reply." : "Your edits are saved here."}</p>
        {replace && <div className="reply-note"><p>Replace your edits with the latest suggested reply?</p><div className="actions">
          <button className="choice" type="button" onClick={() => {
            dispatch({ type: "reply", value: null });
            setReplace(false);
            field.current?.focus();
          }}>Replace my reply</button>
          <button className="quiet" type="button" onClick={() => {
            setReplace(false);
            field.current?.focus();
          }}>Keep my edits</button>
        </div></div>}
        {unsupported.map((fact) => <p key={fact} className="fine">Check before you send: {fact} is not in their message or answers.</p>)}
      </>}
      <textarea ref={field} aria-label={tab === "Reply" ? "Your reply, editable" : tab} rows={12}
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
  const [quickAvailable, setQuickAvailable] = useState(false);
  const [adding, setAdding] = useState(false);
  const main = useRef<HTMLElement>(null);
  const focusTarget = useRef("");
  const reading = useRef<ReturnType<typeof startReading> | null>(null);
  const { brief, draft } = state;
  const requestFocus = (id: string) => { focusTarget.current = id; };
  const canUndo = Boolean(state.previousDraft || draft.edits.length);
  const tooLong = draft.message.length > MESSAGE_LIMIT;
  const readingNote = draft.mode === "ai" ? "Read by AI. Our code checked every quote."
    : draft.mode === "rules" && draft.reason ? `Read by our own rules, because ${draft.reason}.`
    : draft.mode === "rules" ? "Read by our own rules." : "";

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
      main.current?.querySelector<HTMLElement>('.quote[aria-pressed="true"]') :
      document.getElementById(focusTarget.current);
    (target ?? document.getElementById(brief ? "letter-title" : "message"))?.focus({ preventScroll: focusTarget.current.startsWith("item-") && matchMedia("(min-width: 960px)").matches });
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
    setBusy(true);
    try {
      reading.current = startReading(draft.message, () => setQuickAvailable(true));
      const result = await reading.current.result;
      requestFocus("letter-title");
      dispatch({ type: "read", source: draft.message, ...result });
    } catch {
      setError("The message could not be read. Try again.");
    } finally {
      reading.current = null;
      setQuickAvailable(false);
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

  const settled = brief?.items.filter(({ place }) => place !== "waiting") ?? [];
  const asks = brief?.questions ?? [];
  const waiting = brief?.items.filter(({ place }) => place === "waiting") ?? [];
  /** Each question sits inside the first open item it settles; the rest follow in message order. */
  const home = new Map<string, { question: Question; number: number }[]>();
  const loose: { question: Question; number: number }[] = [];
  asks.forEach((question, index) => {
    const owner = waiting.find(({ id }) => question.itemIds.includes(id));
    const entry = { question, number: index + 1 };
    if (owner) home.set(owner.id, [...home.get(owner.id) ?? [], entry]);
    else loose.push(entry);
  });
  const rank = ({ id }: Item) => home.get(id)?.[0]?.number ?? asks.length + 1;
  const ordered = [...waiting].sort((a, b) => rank(a) - rank(b));
  const answerAnd = (action: Action) => {
    const owner = action.type === "answer" && asks.find(({ id }) => id === action.id)?.itemIds[0];
    if (owner && action.type === "answer" && action.value !== null) requestFocus(`item-${owner}`);
    dispatch(action);
  };
  const ask = ({ question, number }: { question: Question; number: number }) =>
    <Ask key={question.id} question={question} number={number} answer={state.answers[question.id]} suggestion={brief?.suggestions?.[question.id]} dispatch={answerAnd} />;
  const row = (item: Item) => <ItemRow key={item.id} item={item} selected={selected.includes(item.id)} dispatch={dispatch}
    requestFocus={requestFocus} select={() => {
      setSelected([item.id]);
      requestFocus("first-selected-quote");
    }}>{home.get(item.id)?.map(ask)}</ItemRow>;

  if (!brief) return <div className="start">
    <header><h1>BriefReady</h1>{canUndo && <button id="undo" className="quiet" type="button" disabled={busy} onClick={() => {
      if (state.previousDraft?.points) requestFocus("letter-title");
      dispatch({ type: "undo" });
    }}>Undo</button>}</header>
    <main ref={main}>
      <p className="notice" role="status">{state.notice}</p>
      <form onSubmit={read}>
        <h2><label htmlFor="message">Paste what your client sent</label></h2>
        <p>See what’s clear, what to ask, and a reply you can send.</p>
        <div className="patch"><textarea id="message" rows={7} value={draft.message} readOnly={busy} placeholder="Hi! I need a website…"
          aria-invalid={Boolean(error || tooLong)} aria-describedby={`${error ? "message-error " : ""}message-count privacy`}
          onChange={(event) => changeMessage(event.target.value)} /></div>
        {error && <p id="message-error" className="error" role="alert">{error}</p>}
        <p id="message-count" className={tooLong ? "error" : "fine"}>
          {draft.message.length >= 5400 ? `${draft.message.length.toLocaleString("en-US")} of 6,000 characters` : ""}
          {tooLong && ". Shorten the message to continue."}
        </p>
        <div className="actions">
          <button className="primary" type="submit" disabled={busy}>{busy ? "Reading…" : "Read the message"}</button>
          {quickAvailable && <button className="quiet" type="button" onClick={() => reading.current?.useQuickReading()}>
            Use the quick reading now
          </button>}
          <span className="try">or try</span>
          {examples.map(([name, text]) => <button key={name} className="choice" type="button" disabled={busy} onClick={() => {
            changeMessage(text);
            document.getElementById("message")?.focus();
          }}>{name}</button>)}
        </div>
        <p id="privacy" className="fine">If AI is available, the text goes to Google Gemini through our server. Phone numbers and email addresses we detect are hidden first.</p>
      </form>
      <img className="guide" src={draft.message.trim() ? tankaWaiting : tankaEmpty} alt="Tanka, a tailorbird with a measuring tape" width="560" height="560" />
    </main>
  </div>;

  return <div className="desk">
    <header>
      <h1>BriefReady</h1>
      <p className="notice" role="status">{state.notice}</p>
      <div className="actions">
        {canUndo && <button id="undo" className="quiet" type="button" onClick={() => {
          setSelected([]);
          setError("");
          if (state.previousDraft || draft.edits.length === 1) requestFocus("letter-title");
          dispatch({ type: "undo" });
        }}>Undo</button>}
        <button className="quiet" type="button" onClick={newMessage}>New message</button>
      </div>
    </header>
    <main ref={main}>
      <Letter source={brief.source} items={brief.items} readingNote={readingNote} selected={selected} onSelect={(ids) => {
        setSelected(ids);
        requestFocus(`item-${ids[0]}`);
      }} />
      <section className="work" aria-labelledby="work-title">
        <Work brief={brief}>{asks.length ? asks.length === 1 ? "One thing worth asking first" : `${asks.length} things worth asking first`
          : waiting.length ? "A few parts are still open" : "All measured. You can price this now"}</Work>
        {ordered.length > 0 && <><h3 className="group" id="waiting-title">Ask first</h3>
          <ul aria-labelledby="waiting-title">{ordered.map(row)}</ul></>}
        {loose.map(ask)}
        {settled.length > 0 && <><h3 className="group" id="clear-title">Clear, so it goes in your reply</h3>
          <ul aria-labelledby="clear-title">{settled.map(row)}</ul></>}
        {brief.rejected.length > 0 && <details className="unused">
          <summary>Not used ({brief.rejected.length})</summary>
          <ul>{brief.rejected.map(({ point, reason }, index) => <li key={index}>
            <strong>{point.title}</strong>
            <p className="fine">“{point.quote}”</p>
            <p>{reason === "quote-not-found" ? "These words are not in their message" : reason === "client-does-it" ? "They will do this themselves" : "They said no to this"}</p>
          </li>)}</ul>
        </details>}
        {adding ? <form className="edit-form" onSubmit={add}>
          <label>New item name<input autoFocus name="title" required /></label>
          <div className="actions"><button className="choice" type="submit">Add item</button>
            <button className="quiet" type="button" onClick={() => {
              requestFocus("add-item");
              setAdding(false);
            }}>Cancel</button></div>
        </form> : <button className="quiet" type="button" id="add-item" onClick={() => setAdding(true)}>Add an item</button>}
        <a className="jump" href="#output">See your reply</a>
      </section>
      <Output brief={brief} handReply={draft.reply} stale={replyNeedsReview(state)} answers={state.answers} dispatch={dispatch} />
    </main>
  </div>;
}
