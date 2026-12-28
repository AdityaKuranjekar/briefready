import { useState } from "react";
import type { FormEvent } from "react";
import type { Question } from "../engine/types";
import { Button } from "./Buttons";
import { NO_GUESS, type Action } from "./state";
import { know as copy } from "./copy";

/** Opens under a question when the user already knows the answer, or has an idea to offer. */
export function Know({ question, dispatch, onClose, onUnsure }: {
  question: Question; dispatch: (action: Action) => void; onClose: () => void; onUnsure: () => void;
}) {
  const [picked, setPicked] = useState("");
  const [typed, setTyped] = useState("");
  const [empty, setEmpty] = useState(false);
  const value = picked || typed.trim();

  function save(mine: boolean) {
    if (!value) return setEmpty(true);
    dispatch({ type: "answer", id: question.id, value, ...(mine && { mine: true }) });
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save(false);
  }

  return <div className="know" role="group" aria-label={question.question} id={"know-" + question.id}
    onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}>
    {question.options.length > 0 && <div className="choices">
      {question.options.map((option) => <Button className="choice" key={option} aria-pressed={picked === option}
        onClick={() => { setPicked(picked === option ? "" : option); setTyped(""); setEmpty(false); }}>
        {copy.options.get(option) ?? option}</Button>)}
    </div>}
    <form onSubmit={submit}>
      <input aria-label={copy.input} placeholder={question.options.length ? copy.orType : copy.type}
        autoFocus={!question.options.length} value={typed}
        onChange={(event) => { setTyped(event.target.value); setPicked(""); setEmpty(false); }} />
      <div className="actions">
        <Button type="submit" className="line">{copy.told}</Button>
        {!NO_GUESS.has(question.id) && <Button className="line" onClick={() => save(true)}>{copy.suggest}</Button>}
        <Button className="txt" onClick={onUnsure}>{copy.unsure}</Button>
      </div>
    </form>
    {empty && <p className="error" role="alert">{question.options.length ? copy.pickOrType : copy.typeFirst}</p>}
  </div>;
}
