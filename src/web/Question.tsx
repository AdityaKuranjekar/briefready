import { useRef, useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import type { Question as BriefQuestion } from "../engine/types";
import { Button } from "./Buttons";
import type { Action } from "./state";

const clientOptions = new Map<string, string>([
  ["Message on WhatsApp", "A message on WhatsApp"],
  ["Order form", "An order form"],
  ["Cart with online payment", "A cart with online payment"],
  ["Pay online", "They should pay online"],
  ["Pay on delivery", "They should pay on delivery"],
  ["Confirmed at once", "Confirm it at once"],
  ["Phone and web only", "I’ll use it on phones and the web only"],
  ["Print or signboard too", "I’ll use it in print or on a signboard too"],
]);

function fillChoice(event: MouseEvent<HTMLButtonElement>) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const button = event.currentTarget;
  const { left, top, width, height } = button.getBoundingClientRect();
  const x = event.detail ? event.clientX - left : width / 2;
  const y = event.detail ? event.clientY - top : height / 2;
  const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
  const ink = document.createElement("span");
  ink.className = "choice-fill";
  ink.style.left = x + "px";
  ink.style.top = y + "px";
  ink.style.width = ink.style.height = 2 * radius + "px";
  button.append(ink);
  const animation = ink.animate([
    { transform: "translate(-50%, -50%) scale(0)", opacity: 0.65 },
    { transform: "translate(-50%, -50%) scale(1)", opacity: 0 },
  ], { duration: 170, easing: "ease-out" });
  animation.onfinish = () => ink.remove();
}

export function Question({ question, answer, suggestion, dispatch }: {
  question: BriefQuestion; answer: string | null | undefined; suggestion?: string; dispatch: (action: Action) => void;
}) {
  const [custom, setCustom] = useState(false);
  const [mine, setMine] = useState(suggestion !== undefined);
  const customButton = useRef<HTMLButtonElement>(null);
  const heading = "question-" + question.id;
  const title = question.id === "style.reference" ? "What kind of look do you want?" : question.question;

  function save(value: string | null) {
    setCustom(false);
    dispatch({ type: "answer", id: question.id, value, ...(mine && value !== null && { mine: true }) });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("answer") ?? "").trim();
    if (!value) return;
    customButton.current?.focus();
    save(value);
  }
  return <div className="ask" role="group" aria-labelledby={heading}>
    <h2 id={heading}>{title}</h2>
    <h3>{mine ? "What do you suggest?" : "What did they say?"}</h3>
    <div className="answer-choices">
      {question.options.map((value) => <Button variant="choice" className="answer-choice" key={value}
        aria-pressed={mine ? suggestion === value : answer === value} onClick={(event) => {
          fillChoice(event);
          save(value);
        }}><span>{mine ? clientOptions.get(value) ?? value : "“" + (clientOptions.get(value) ?? value) + "”"}</span></Button>)}
      <Button ref={customButton} variant="choice" aria-expanded={custom}
        onClick={() => setCustom(!custom)}>{question.options.length ? "Something else" : mine ? "Type your suggestion" : "Type their answer"}</Button>
      <Button aria-pressed={answer === null} onClick={() => save(null)}>Not sure</Button>
    </div>
    <label className="mine"><input type="checkbox" role="switch" checked={mine}
      onChange={(event) => setMine(event.target.checked)} />They haven't said. This is my suggestion.</label>
    {custom && <form className="edit-form" onSubmit={submit}>
      <label>{mine ? "Your suggestion" : "Their answer"}<input autoFocus name="answer" required /></label>
      <Button variant="choice" type="submit">{mine ? "Save suggestion" : "Save answer"}</Button>
    </form>}
    {suggestion !== undefined && <div className="suggestion"><p>You suggest <strong>{suggestion}</strong>. It stays open until they agree.</p>
      <Button variant="choice" onClick={() => {
        setMine(false);
        setCustom(false);
        dispatch({ type: "answer", id: question.id, value: suggestion });
      }}>They agreed</Button>
    </div>}
    {answer !== undefined && <p>{answer === null ? "Not sure, so it stays open."
      : <><mark>“{answer}”</mark> is still too open to settle this.</>}</p>}
  </div>;
}
