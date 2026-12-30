import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { Brief, Question } from "../engine/types";
import { replyChecks, type ReplyCheck } from "../assist/index";
import { briefText, checklistText, unsupportedFacts } from "../reply";
import { Button } from "./Buttons";
import { Tabs } from "./Tabs";
import { Know } from "./Question";
import { MESSAGE_LIMIT, NO_GUESS, composedReply, replyChoices, toggleLine, withTicks, type Action, type ReplyLine, type State } from "./state";
import { changes as changesCopy, know as knowCopy, notices, reply as copy, result } from "./copy";
import { whyMoved } from "./learn/order";

export type Doc = "Brief" | "Checklist";
export type View = Doc | "Changes";
const docNames = { Brief: copy.brief, Checklist: copy.checklist } as const;

export function Reply({ onCopied, state, brief, composed, stale, active, onSelect, view, onView, changes, dispatch, focus, onFollowUp, hot, onHot, unmentioned, tones, onUndo }: { onCopied?: () => void;
  state: State; brief: Brief; composed: ReturnType<typeof composedReply>; stale: boolean; active: string;
  onSelect: (id: string) => void; view: View | null; onView: (view: View | null) => void;
  /** Given only after a follow-up, when there is an earlier draft to compare with. */
  changes?: ReactNode; dispatch: (action: Action) => void;
  focus: (id: string) => void; onFollowUp: (text: string) => void;
  hot: number | null; onHot: (question: number | null) => void; unmentioned: boolean[]; tones: string[]; onUndo: () => void;
}) {
  const doc = view === "Changes" ? null : view;
  const [going, setGoing] = useState("");
  const [nudged, setNudged] = useState("");
  const { draft, answers, notice } = state;
  const [editing, setEditing] = useState(draft.reply !== null);
  const [know, setKnow] = useState("");
  const [adding, setAdding] = useState(false);
  const [replace, setReplace] = useState(false);
  const [copyState, setCopy] = useState<"copied" | "manual" | null>(null);
  const [warning, setWarning] = useState<ReplyCheck | null>(null);
  const [sent, setSent] = useState(false);
  const [followError, setFollowError] = useState("");
  const [editList, setEditList] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const attempt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saved = doc ? draft.documents?.[doc] ?? null : draft.reply;
  const value = saved ?? (doc === "Brief" ? briefText(brief)
    : doc === "Checklist" ? withTicks(checklistText(brief), draft.ticks ?? []) : composed.text);
  const unsupported = !doc && !warning && draft.reply !== null
    ? unsupportedFacts({ ...brief, recordedAnswers: Object.values(answers) }, draft.reply) : [];
  const name = doc ? doc.toLowerCase() : "reply";
  const textarea = doc === "Brief" || (doc === "Checklist" ? editList : editing);
  /** The suggested reply can still be changed line by line. A hand-written one is the user's own. */
  const suggested = !doc && !editing && draft.reply === null;
  const { added } = replyChoices(draft.edits);
  const current = composed.questions.findIndex(({ id }) => id === active);
  const moved = whyMoved(brief, composed.questions.map(({ id }) => id), draft.learn?.kind ?? "other");

  useEffect(() => () => {
    clearTimeout(timer.current);
    attempt.current++;
  }, []);
  // A copied label or a warning must never outlive the text it was about.
  useEffect(() => { attempt.current++; setCopy(null); setWarning(null); setReplace(false); }, [value]);

  function edit(text: string | null) {
    dispatch(doc ? { type: "document", name: doc, value: text } : { type: "reply", value: text });
  }
  function copied() {
    setCopy("copied");
    if (!doc) { setSent(true); onCopied?.(); }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopy(null), 2000);
  }
  async function copyText() {
    // Warn once, never block: the same press again copies.
    if (!doc && !warning) {
      const found = replyChecks(value, draft.message);
      // A price matters most, so it is the one named.
      const first = found.find(({ kind }) => kind === "price") ?? found[0];
      if (first) {
        setWarning(first);
        focus("copy-anyway");
        return;
      }
    }
    const mine = ++attempt.current;
    try {
      await navigator.clipboard.writeText(value);
      if (mine === attempt.current) copied();
    } catch {
      if (mine !== attempt.current) return;
      if (!doc) setEditing(true);
      if (doc === "Checklist") setEditList(true);
      requestAnimationFrame(() => {
        field.current?.focus();
        field.current?.select();
        try {
          if (document.execCommand("copy")) return copied();
        } catch { /* The text stays selected for manual copying. */ }
        setCopy("manual");
      });
    }
  }
  function follow(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get("followup") ?? "").trim();
    if (!text) return setFollowError(copy.pasteFirst);
    if (draft.message.length + text.length + 2 > MESSAGE_LIMIT) {
      return setFollowError(copy.overLimit);
    }
    onFollowUp(text);
  }
  function open(next: View | null) {
    onView(next);
    setCopy(null);
    setKnow("");
    setAdding(false);
    setEditList(false);
    focus("doc-tab-" + (next ?? "Reply"));
  }
  function addPoint(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = String(new FormData(event.currentTarget).get("title") ?? "").trim();
    if (!title) return;
    dispatch({ type: "add", title, itemType: "other" });
    setAdding(false);
    focus("add-item");
  }
  function close(id: string) {
    setKnow("");
    requestAnimationFrame(() => document.getElementById("know-button-" + id)?.focus());
  }
  function answer(action: Action) {
    dispatch(action);
    // A vague answer keeps the panel open, so the user can say more.
    if (action.type === "answer" && action.mine) close(action.id);
  }
  function leave(id: string) {
    const out = () => {
      setGoing("");
      dispatch({ type: "leave", id });
      setKnow("");
      requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLElement>(".q-text, .act .copy")?.focus()));
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return out();
    setGoing(id);
    timer.current = setTimeout(out, 160);
  }

  /** Not knowing is a fine answer: the question stays in the reply, and the next one comes up. */
  function unsure(id: string) {
    setKnow("");
    dispatch({ type: "answer", id, value: null });
    setNudged(id);
    const asked = composed.questions;
    const next = asked[(asked.findIndex((line) => line.id === id) + 1) % asked.length]?.id ?? id;
    onSelect(next);
    focus("question-" + next);
  }

  const question = ({ id, text }: ReplyLine, at: number) => <div key={id} className={"q t-" + tones[at] +
    (active === id && suggested ? " on" : "") + (hot === at ? " hot" : "") + (going === id ? " going" : "") + (nudged === id ? " nudge" : "")}
    onPointerEnter={() => onHot(at)} onPointerLeave={() => onHot(null)} onFocus={() => onHot(at)} onBlur={() => onHot(null)}
    onAnimationEnd={() => setNudged("")}>
    <span className={"tag" + (unmentioned[at] ? " none" : "")}><b data-line={at} aria-hidden="true">{at + 1}</b>
      {unmentioned[at] && <span>{result.never}</span>}</span>
    <button type="button" className="q-text" id={"question-" + id} dir="auto" aria-current={active === id && suggested || undefined}
      aria-description={unmentioned[at] ? result.never : undefined}
      onClick={() => { onSelect(id); setKnow(""); }}>{text}</button>
  </div>;

  /** Exactly the text that gets copied, with each question in it pressable. */
  function letter() {
    let next = 0;
    return composed.text.split("\n").map((line, index) => {
      const asked = composed.questions[next];
      if (asked && line.includes(asked.text)) {
        next++;
        return question({ ...asked, text: line }, next - 1);
      }
      return line ? <p key={index} dir="auto">{line}</p> : <br key={index} />;
    });
  }

  /** Their checklist as real boxes to tick. The text underneath is what gets copied. */
  function ticklist() {
    if (!value.trim()) return <p className="empty">{copy.emptyList}</p>;
    return value.split("\n").map((line, at) => {
      const box = /^\[([ x])\] (.*)$/.exec(line);
      if (box) return <label key={at} className="tick-row">
        <input type="checkbox" checked={box[1] === "x"} onChange={() => saved === null
          ? dispatch({ type: "tick", line: box[2]! }) : edit(toggleLine(saved, at))} />
        <span dir="auto">{box[2]}</span>
      </label>;
      if (!line.trim()) return null;
      return line.startsWith("- ") ? <p key={at} className="later" dir="auto">{line.slice(2)}</p>
        : <h2 key={at} dir="auto">{line.replace(/^#+ /, "")}</h2>;
    });
  }

  /** Everything about the selected question. It sits under the box, so none of it looks copied. */
  function about(line: ReplyLine) {
    const { id, question: decision } = line;
    const suggestion = NO_GUESS.has(id) ? undefined : brief.suggestions?.[id];
    const vague = answers[id];
    const why = decision?.why ?? (id === "also" && brief.also ? copy.whyAlso(brief.also.quote) : copy.whyBoth);
    return <div className="about" role="group" aria-label={copy.about(current + 1)}>
      <p><strong>{copy.about(current + 1)}</strong> {why}</p>
      {suggestion !== undefined && <p className="suggestion">{copy.suggest(suggestion)[0]}<strong>{suggestion}</strong>{copy.suggest(suggestion)[2]}
        <Button className="txt" onClick={() => dispatch({ type: "answer", id, value: suggestion })}>{copy.agreed}</Button></p>}
      {vague !== undefined && vague !== null && <p role="status"><mark>“{vague}”</mark>{copy.vague}</p>}
      <div className="about-actions">
        {decision && <Button className="txt" id={"know-button-" + id} aria-expanded={know === id}
          onClick={() => setKnow(know === id ? "" : id)}>{copy.know}</Button>}
        {decision && know !== id && <Button className="txt" onClick={() => unsure(id)}>{knowCopy.unsure}</Button>}
        <Button className="leave" aria-label={copy.leave} title={copy.leave} onClick={() => leave(id)}>×</Button>
      </div>
      {decision && know === id && <Know key={id} question={decision} dispatch={answer} onClose={() => close(id)} onUnsure={() => unsure(id)}></Know>}
    </div>;
  }

  const noted = notice && <div className="noted"><p className="notice" role="status">{notice}</p>
    {notice === notices.leftOut && <Button className="txt" onClick={onUndo}>{copy.putBack}</Button>}</div>;
  const tabNames = ["Reply", "Brief", "Checklist", ...(changes ? ["Changes" as const] : [])] as const;
  const tabs = <div className="docs">
    <Tabs id="doc" label={copy.docsLabel} values={tabNames} value={view ?? "Reply"} onChange={(tab) => open(tab === "Reply" ? null : tab)}
      name={(tab) => tab === "Reply" ? copy.replyTab : tab === "Changes" ? changesCopy.tab : docNames[tab]} />
  </div>;
  if (view === "Changes") {
    return <section className="reply" aria-label={copy.label}>
      {noted}{tabs}
      <div id="doc-panel" role="tabpanel" aria-labelledby="doc-tab-Changes" className="sheet">{changes}</div>
    </section>;
  }

  return <section className="reply" aria-label={copy.label}>
    {noted}
    {tabs}
    <div id="doc-panel" role="tabpanel" aria-labelledby={"doc-tab-" + (doc ?? "Reply")} className={doc ? "sheet" : "letter"}>
      {!doc && <span className="unsent">{copy.unsent}</span>}
      {textarea ? <textarea ref={field} dir="auto" aria-label={doc ? docNames[doc] : copy.editor} rows={12}
        value={value} onChange={(event) => edit(event.target.value)} />
        : doc ? <div className="ticks">{ticklist()}</div>
        : draft.reply !== null ? <div className="own" dir="auto">{draft.reply}</div>
        : <div className="letter-text">{letter()}</div>}
    </div>
    {suggested && moved && <p className="quiet">{moved}</p>}
    {saved !== null && <div className="edited">
      <p>{!doc && stale ? copy.stale : copy.saved}
        <Button className="txt" aria-expanded={replace} onClick={() => setReplace(!replace)}>{copy.useSuggested(name)}</Button></p>
      {replace && <p>{copy.confirmReplace(name)}
        <Button className="line" onClick={() => { edit(null); setReplace(false); if (!doc) setEditing(false); }}>{copy.replace(name)}</Button>
        <Button className="txt" onClick={() => setReplace(false)}>{copy.keep}</Button></p>}
      {unsupported.map((fact) => <p key={fact} className="error">{copy.check(fact)}</p>)}
    </div>}
    {suggested && brief.also && !added.has("also") && <div className="offer">
      <p><strong>{copy.also}</strong> {brief.also.question}</p>
      <Button className="line" onClick={() => {
        dispatch({ type: "ask", id: "also", question: brief.also!.question });
        onSelect("also");
        focus("question-also");
      }}>{copy.add}</Button>
    </div>}
    {doc && (adding ? <form className="edit-form" onSubmit={addPoint}>
      <label>{result.addLabel}<input autoFocus name="title" required /></label>
      <div className="actions"><Button className="line" type="submit">{result.addSave}</Button>
        <Button className="txt" onClick={() => { setAdding(false); focus("add-item"); }}>{result.cancel}</Button></div>
    </form> : <Button className="txt" id="add-item" onClick={() => setAdding(true)}>{result.add}</Button>)}
    <div className="act">
      {warning && !doc && copyState !== "copied" && <div className="warn" role="alert">
        <p>{copy.warn[warning.kind]}: “{warning.quote}”.</p>
        <Button className="txt" id="copy-anyway" onClick={copyText}>{copy.anyway}</Button>
        {!editing && <Button className="txt" onClick={() => {
          setWarning(null);
          setEditing(true);
          requestAnimationFrame(() => field.current?.focus());
        }}>{copy.edit}</Button>}
      </div>}
      <Button variant="primary" className={"copy" + (copyState === "copied" ? " done" : "")} onClick={copyText}>
        <span className="swap" aria-hidden="true">
          <svg viewBox="0 0 20 20"><rect x="7" y="7" width="10" height="10" rx="2" /><path d="M13 4H5a2 2 0 0 0-2 2v8" /></svg>
          <svg viewBox="0 0 20 20"><path d="m3 10.5 5 4.5 9-10" /></svg>
        </span>
        {/* Both labels share one cell, so the button never changes width. */}
        <span className="labels"><span>{copy.copy(name)}</span><span>{copy.copied}</span></span>
      </Button>
      {doc ? doc === "Checklist" && <Button className="txt" onClick={() => setEditList(!editList)}>{editList ? copy.done : copy.edit}</Button>
        : !(warning && !editing && copyState !== "copied") && <Button className="txt" onClick={() => { setEditing(!editing); setKnow(""); }}>{editing ? copy.done : copy.edit}</Button>}
      <span className={"copy-status" + (copyState === "copied" ? " sr-only" : "")} role="status">{copyState === "copied" ? copy.copiedNotice(doc ? docNames[doc] : "Reply")
        : copyState === "manual" ? copy.manual : ""}</span>
    </div>
    {suggested && current >= 0 && about(composed.questions[current]!)}
    {/* With a hand-edited reply the questions stay reachable, so answers can still be recorded. */}
    {!doc && !suggested && composed.questions.some((line) => line.question) && <div className="still-open">
      <h2>{copy.stillToAnswer}</h2>
      {composed.questions.filter((line) => line.question).map((line) => <div key={line.id}>
        <p>{line.text}</p>
        <Button className="txt" id={"know-button-" + line.id} aria-label={copy.know + ": " + line.text} aria-expanded={know === line.id}
          onClick={() => { onSelect(line.id); setKnow(know === line.id ? "" : line.id); }}>{copy.know}</Button>
        {know === line.id && <Know question={line.question!} dispatch={answer} onClose={() => close(line.id)} onUnsure={() => unsure(line.id)}></Know>}
      </div>)}
    </div>}
    {!doc && sent && <form className="follow" onSubmit={follow}>
      <h2>{copy.gotAnswer}</h2>
      <textarea name="followup" rows={3} aria-label={copy.paste} placeholder={copy.paste}
        onChange={() => setFollowError("")} />
      <Button type="submit" className="line">{copy.readAnswer}</Button>
      {followError && <p className="error" role="alert">{followError}</p>}
    </form>}
  </section>;
}
