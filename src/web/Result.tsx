import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { Brief, Item } from "../engine/types";
import { displayLabel } from "../reply";
import { Button } from "./Buttons";
import { ItemRow } from "./ItemRow";
import { Output } from "./Output";
import { Question } from "./Question";
import { replyNeedsReview, type Action, type State } from "./state";
import { Tabs } from "./Tabs";

const topics: Record<string, string> = {
  "logo.use": "Logo use", "logo.deliverables": "Files needed", "style.reference": "Style",
  "video.length": "Length", "video.footage": "Footage", "video.platform": "Where it's shown",
  "video.use": "Where it's shown", "video.where": "Where it's shown", "video.format": "Format",
  "deadline.date": "Date", "approval.who": "Approval", "ordering.how": "Ordering",
  "pages.list": "Pages", "content.who": "Text & photos", "payments.how": "Payment",
  "social.count": "Post schedule", "social.captions": "Captions", "social.platform": "Platforms",
  "writing.length": "Length", "writing.reviewer": "Fact check", "app.features": "App features",
  "app.platform": "Devices",
};

function topic(id: string) {
  const [area, detail] = id.split(".");
  const label = detail && !["what", "who", "how", "where", "when", "which"].includes(detail) ? detail : area!;
  return topics[id] ?? label.charAt(0).toUpperCase() + label.slice(1).replace(/[-_]/g, " ");
}

function Source({ brief, selected, onSelect }: {
  brief: Brief; selected: string[]; onSelect: (ids: string[]) => void;
}) {
  const evidence = brief.items.flatMap((item) => item.evidence.map((span) => ({ ...span, id: item.id })));
  const boundaries = [...new Set([0, brief.source.length, ...evidence.flatMap(({ start, end }) => [start, end])])]
    .sort((a, b) => a - b);
  return <p className="source">{boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1]!;
    const words = brief.source.slice(start, end);
    const ids = [...new Set(evidence.filter((span) => span.start <= start && span.end >= end).map(({ id }) => id))];
    return ids.length ? <span key={start} role="button" tabIndex={0} className="quote"
      aria-pressed={ids.some((id) => selected.includes(id))} onClick={() => onSelect(ids)} onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onSelect(ids);
      }}>{words}</span> : <span key={start}>{words}</span>;
  })}</p>;
}

export function Result({ state, brief, dispatch, onNew, onUndo, onCopy, onCopyError, dot, sheetDot, focus }: {
  state: State; brief: Brief; dispatch: (action: Action) => void; onNew: () => void; onUndo: () => void;
  onCopy: () => void; onCopyError: () => void; dot: ReactNode; sheetDot: ReactNode; focus: (id: string) => void;
}) {
  const [questionId, setQuestionId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [wholeOpen, setWholeOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [otherOpen, setOtherOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { draft } = state;
  const asks = brief.questions;
  const active = asks.find(({ id }) => id === questionId) ?? asks[0];
  const owner = active && brief.items.find(({ id, place }) => place === "waiting" && active.itemIds.includes(id));
  const clear = brief.items.filter((item) => item !== owner &&
    (item.place !== "waiting" || displayLabel(item) === "confirmed"));
  const waiting = brief.items.filter((item) => item !== owner && !clear.includes(item));
  const addressed = draft.edits.some((edit) => edit.type === "answer" && edit.value !== null && !edit.mine);
  const note = draft.mode === "ai" ? "Read by AI. Our code checked every quote."
    : draft.mode === "rules" && draft.reason ? "Read by our own rules, because " + draft.reason + "."
    : draft.mode === "rules" ? "Read by our own rules." : "";

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    if (!title) return;
    dispatch({ type: "add", title, itemType: "other" });
    setOtherOpen(true);
    setAdding(false);
    focus("add-item");
  }
  function answer(action: Action) {
    dispatch(action);
    if (action.type === "answer" && action.value !== null && !action.mine && owner) focus("item-" + owner.id);
  }

  const question = active && <Question key={active.id} question={active}
    answer={state.answers[active.id]} suggestion={brief.suggestions?.[active.id]} dispatch={answer} />;
  function row(item: Item, child?: ReactNode) {
    return <ItemRow key={item.id} item={item} selected={selected.includes(item.id)} dispatch={dispatch} requestFocus={focus}
      showQuote={() => {
        setSelected([item.id]);
        setWholeOpen(true);
        focus("selected-quote");
      }}>{child}</ItemRow>;
  }

  return <div className="result-page">
    <header className="result-top">
      <div className="wrap topbar-inner">
        <span className="wordmark">BriefReady</span>
        <div className="actions">
          {(state.previousDraft || draft.edits.length > 0) && <Button id="undo" onClick={() => {
            setSelected([]);
            onUndo();
          }}>Undo</Button>}
          <Button variant="choice" onClick={onNew}>New message</Button>
        </div>
      </div>
    </header>
    <main className="wrap workbench">
      <section className="work" aria-labelledby="work-title">
        <h1 id="work-title" tabIndex={-1}>{asks.length === 0 ? "Nothing left to ask."
          : asks.length === 1 ? "1 thing to ask." : asks.length + " things to ask."}</h1>
        {state.notice && <p className="notice fine" role="status">{state.notice}</p>}
        {note && <p className="reading-note fine">{note}</p>}
        {brief.rejected.length > 0 && <p className="fine">Partly read. Some points couldn't be used.</p>}
        <details id="whole-message" open={wholeOpen} onToggle={(event) => setWholeOpen(event.currentTarget.open)}>
          <summary id="letter-title">Their whole message</summary>
          <div role="region" aria-label="Client message"><Source brief={brief} selected={selected} onSelect={(ids) => {
            setSelected(ids);
            const related = asks.find((ask) => ask.itemIds.some((id) => ids.includes(id)));
            if (related) setQuestionId(related.id);
            if (waiting.some(({ id }) => ids.includes(id))) setOtherOpen(true);
            focus("item-" + ids[0]);
          }} /></div>
        </details>
        {active ? <div className="question-area">
          {asks.length > 1 && <Tabs id="questions" label="Questions" values={asks.map(({ id }) => id)}
            value={active.id} onChange={setQuestionId} name={topic}
            accessibleName={(id, index) => topic(id) + ": " + asks[index]!.question} />}
          <div id="questions-panel" role={asks.length > 1 ? "tabpanel" : undefined}
            aria-labelledby={asks.length > 1 ? "questions-tab-" + active.id : undefined}>
            {owner ? <ul className="rows" aria-label="Ask first">{row(owner, question)}</ul> : question}
          </div>
        </div> : <div className="nothing-to-ask">
          {!waiting.length && addressed && <h2>All answered</h2>}
          {waiting.length > 0 ? <p>These points still need a look before you quote.</p>
            : clear.length === 0 ? <p>No clear points came through. Check their message or add an item.</p>
            : <p>Review the work and the reply before you quote.</p>}
        </div>}
        {!mobileOpen && dot}
        {waiting.length > 0 && <details className="other-points" open={otherOpen || !active}
          onToggle={(event) => { if (active) setOtherOpen(event.currentTarget.open); }}>
          <summary>Other open points ({waiting.length})</summary>
          <ul className="rows" aria-label="Other open points">{waiting.map((item) => row(item))}</ul>
        </details>}
        {clear.length > 0 && <section className="clear-points" aria-labelledby="clear-title">
          <h2 id="clear-title">Clear points</h2>
          <ul className="rows" aria-labelledby="clear-title">{clear.map((item) => row(item))}</ul>
        </section>}
        {brief.rejected.length > 0 && <details className="unused">
          <summary>Not used ({brief.rejected.length})</summary>
          <ul>{brief.rejected.map(({ point, reason }, index) => <li key={index}>
            <strong>{point.title}</strong>
            <p>{reason === "quote-not-found" ? <>“{point.quote}”</> : <mark>“{point.quote}”</mark>}</p>
            <p>{reason === "quote-not-found" ? "These words are not in their message" : reason === "client-does-it" ? "They will do this themselves" : "They said no to this"}</p>
          </li>)}</ul>
        </details>}
        {adding ? <form className="edit-form add-item" onSubmit={add}>
          <label>New item name<input autoFocus name="title" required /></label>
          <div className="actions"><Button variant="choice" type="submit">Add item</Button>
            <Button onClick={() => { setAdding(false); focus("add-item"); }}>Cancel</Button></div>
        </form> : <Button className="add-item" id="add-item" onClick={() => setAdding(true)}>Add an item</Button>}
      </section>
      <Output brief={brief} draft={draft} stale={replyNeedsReview(state)} answers={state.answers} dispatch={dispatch}
        onCopy={onCopy} onCopyError={onCopyError} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} dot={sheetDot} />
    </main>
  </div>;
}
