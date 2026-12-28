import { Fragment, useState } from "react";
import type { Brief, Item } from "../engine/types";
import { contradictions } from "../assist/index";
import { displayLabel } from "../reply";
import { Button } from "./Buttons";
import { ItemRow } from "./ItemRow";
import { Reply, type Doc } from "./Reply";
import { Lines } from "./Lines";
import { marksFor, phraseFor, type Mark } from "./marks";
import { composedReply, replyChoices, replyNeedsReview, type Action, type State } from "./state";
import { hero, result as copy } from "./copy";
import "./home/world.css";
import "./night.css";

function Source({ brief, marks, active, hot, quoted, onHot, onSelect, full }: {
  brief: Brief; marks: Mark[]; active: number; hot: number | null; quoted: string;
  onHot: (question: number | null) => void; onSelect: (mark: Mark) => void; full: boolean;
}) {
  let done = 0;
  const parts = marks.map((mark) => {
    const before = brief.source.slice(done, mark.start);
    done = mark.end;
    const words = brief.source.slice(mark.start, mark.end);
    const on = quoted ? mark.items.includes(quoted) : mark.questions.includes(active);
    // Shared words take the colour of the question being looked at.
    const shown = mark.questions.find((at) => at === hot) ?? mark.questions.find((at) => at === active) ?? mark.questions[0];
    const hover = shown === undefined ? {} : { onPointerEnter: () => onHot(shown), onPointerLeave: () => onHot(null),
      onFocus: () => onHot(shown), onBlur: () => onHot(null) };
    return <Fragment key={mark.start}>{before}<mark role="button" tabIndex={0} {...hover}
      className={"quote " + mark.kind + (shown === undefined ? "" : " c" + (shown % 3 + 1)) + (on ? " on" : "") +
        (hot !== null && mark.questions.includes(hot) ? " hot" : "") + (words.length <= 28 ? " whole" : "")}
      data-q={mark.questions.join(" ") || undefined} data-n={mark.questions.map((at) => at + 1).join(" ") || undefined}
      aria-description={mark.questions.length ? mark.questions.map((at) => copy.question(at + 1)).join(", ") : undefined}
      aria-pressed={on} onClick={() => onSelect(mark)} onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onSelect(mark);
      }}>{words}</mark></Fragment>;
  });
  return <p className={"source" + (full ? " full" : "") + (brief.source.length > 420 ? " long" : "")}>{parts}{brief.source.slice(done)}</p>;
}

/** One calm screen when there is no work to price. Their message stays, and there is one thing to do. */
function Refusal({ brief, onBack }: { brief: Brief; onBack: () => void }) {
  const text = copy.refusal[brief.reading!.kind as keyof typeof copy.refusal];
  return <main className="refusal">
    <header className="result-top"><span className="wordmark">{hero.brand}</span></header>
    <div>
      <h1 id="work-title" tabIndex={-1}>{text.title}</h1>
      <p>{text.help}</p>
      <Button variant="primary" onClick={onBack}>{text.next}</Button>
      <section aria-labelledby="wrote-title">
        <h2 id="wrote-title">{copy.wrote}</h2>
        <div id="client-message" role="region" aria-label={copy.message} tabIndex={0}><p>{brief.source}</p></div>
      </section>
    </div>
  </main>;
}

export function Result({ onAnswers, arriving, problem, state, brief, dispatch, onNew, onBack, onUndo, onFollowUp, focus }: {
  onAnswers?: () => void; arriving?: boolean; problem?: string; state: State; brief: Brief; dispatch: (action: Action) => void; onNew: () => void; onBack: () => void;
  onUndo: () => void; onFollowUp: (text: string) => void; focus: (id: string) => void;
}) {
  const [picked, setPicked] = useState("");
  const [full, setFull] = useState(false);
  const [shown, setShown] = useState(false);
  const [hot, setHot] = useState<number | null>(null);
  const [quoted, setQuoted] = useState("");
  const [doc, setDoc] = useState<Doc | null>(null);
  const { draft } = state;
  if (brief.reading && brief.reading.kind !== "request") return <Refusal brief={brief} onBack={onBack} />;

  const composed = composedReply(brief, draft.edits);
  const { left, added } = replyChoices(draft.edits);
  const active = composed.questions.find(({ id }) => id === picked) ?? composed.questions[0];
  const lit = quoted ? [quoted] : active?.question?.itemIds ?? [];
  const marks = marksFor(brief, composed.questions);
  const activeAt = composed.questions.findIndex(({ id }) => id === active?.id);
  const unmentioned = composed.questions.map((line) => line.question !== undefined && !phraseFor(brief, line));
  const asked = new Set(composed.questions.flatMap(({ question }) => question?.itemIds ?? []));
  const clear = brief.items.filter((item) => item.place !== "waiting" || displayLabel(item) === "confirmed");
  const open = brief.items.filter((item) => !clear.includes(item) && !asked.has(item.id));
  const pull = draft.reply === null && !added.has("both") ? contradictions(brief.source)[0] : undefined;
  const count = composed.questions.length;
  const heading = count ? copy.heading(count) : left.size && open.length ? copy.asksNothing(open.length) : copy.nothingLeft;
  const busy = draft.reason === "AI is busy" || draft.reason === "AI took too long";
  const note = draft.mode === "ai" ? copy.byAi
    : draft.mode !== "rules" ? "" : busy ? copy.busy : copy.byRules + (draft.reason ? copy.because + draft.reason : "") + ".";

  function pick(id: string) {
    setPicked(id);
    setQuoted("");
    setDoc(null);
  }
  function choose(mark: Mark) {
    const line = composed.questions[mark.questions.includes(activeAt) ? activeAt : mark.questions[0] ?? -1];
    if (line) {
      pick(line.id);
      focus("question-" + line.id);
      return;
    }
    const item = mark.items[0];
    if (!item) return;
    setQuoted(item);
    setShown(true);
    focus("item-" + item);
  }
  function change(action: Action) {
    dispatch(action);
    if (action.type === "answer" && !action.mine) {
      // If the question is gone the answer settled it, so move on to whatever is next.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (document.getElementById("question-" + action.id)) return;
        document.querySelector<HTMLElement>(".q-text, .act .copy")?.focus();
      }));
    }
  }
  function row(item: Item) {
    return <ItemRow key={item.id} item={item} selected={lit.includes(item.id)} dispatch={dispatch} requestFocus={focus}
      showQuote={() => {
        setQuoted(item.id);
        setFull(true);
        focus("selected-quote");
      }} />;
  }
  const list = (title: string, name: string, items: Item[]) => items.length > 0 && <>
    <h3 className="list-title">{title}</h3>
    <ul className="rows" aria-label={name}>{items.map(row)}</ul>
  </>;

  return <main className={"result" + (arriving ? " arriving" : "")}>
    <Lines ids={composed.questions.map(({ id }) => id)} hot={hot} hidden={Boolean(arriving)} />
    <header className="result-top">
      <span className="wordmark">{hero.brand}</span>
      <div>
        {onAnswers && <Button className="txt" onClick={onAnswers}>{copy.changeAnswers}</Button>}
        {(state.previousDraft || draft.before || draft.edits.length > 0) && <Button id="undo" className="txt" onClick={() => {
          setQuoted("");
          onUndo();
        }}>{copy.undo}</Button>}
        <Button className="txt" onClick={onNew}>{copy.newMessage}</Button>
      </div>
    </header>
    <div className="title">
      <h1 id="work-title" tabIndex={-1}>{heading}</h1>
      {!count && !clear.length && <p className="quiet">{copy.nothingClear}</p>}
      {problem && <p className="error" role="alert">{problem}</p>}
    </div>
    <div className="side">
      <section className="wrote" aria-labelledby="wrote-title">
        <h2 id="wrote-title">{copy.wrote}</h2>
        <div id="client-message" role="region" aria-label={copy.message} tabIndex={brief.source.length > 420 ? 0 : undefined}>
          <Source brief={brief} marks={marks} active={activeAt} hot={hot} quoted={quoted} onHot={setHot} onSelect={choose} full={full} />
        </div>
        {brief.source.length > 110 && <Button className="txt show-all" aria-expanded={full} onClick={() => setFull(!full)}>
          {full ? copy.showLess : copy.showAll}</Button>}
      </section>
      <div className="more">
        {pull && <div className="pull" role="group" aria-label={copy.pull}>
          <p>{copy.pull}</p>
          <p><mark>“{pull.first.quote}”</mark> <mark>“{pull.second.quote}”</mark></p>
          <Button className="txt" onClick={() => {
            dispatch({ type: "ask", id: "both", question: pull.question });
            pick("both");
            focus("question-both");
          }}>{copy.addQuestion}</Button>
        </div>}
        <details className="brief" open={shown}>
          <summary onClick={(event) => { event.preventDefault(); setShown(!shown); }}><span className="see">{copy.fullBrief}</span></summary>
          {list(copy.clearCount(clear.length), copy.clearList, clear)}
          {list(copy.openCount(open.length), copy.openList, open)}
          <Button className="txt" id="docs" aria-pressed={doc !== null} onClick={() => {
            setDoc("Brief");
            focus("doc-title");
          }}>{copy.docs}</Button>
        </details>
        <div className="foot">
          {brief.rejected.length > 0 && <details className="unused">
            <summary>{copy.notUsed(brief.rejected.length)}</summary>
            <ul>{brief.rejected.map(({ point, reason }, index) => <li key={index}>
              <strong>{point.title}</strong>
              <p>“{point.quote}”</p>
              <p>{reason === "quote-not-found" ? copy.notFound : reason === "client-does-it" ? copy.clientDoes : copy.refused}</p>
            </li>)}</ul>
          </details>}
          {note && <p className="quiet">{note}{brief.rejected.length > 0 && copy.partly}</p>}
        </div>
      </div>
    </div>
    <div className="answer">
      <Reply state={state} brief={brief} composed={composed} stale={replyNeedsReview(state)} active={active?.id ?? ""} onSelect={pick}
        doc={doc} onDoc={(next) => { setDoc(next); if (!next) setShown(true); }} dispatch={change} hot={hot} onHot={setHot}
        unmentioned={unmentioned} onUndo={onUndo} focus={focus} onFollowUp={onFollowUp} itemsFor={(question) =>
          <ul className="rows" aria-label={copy.thisPoint}>{brief.items.filter((item) =>
            question.itemIds.includes(item.id) && !clear.includes(item)).map(row)}</ul>} />
    </div>
  </main>;
}
