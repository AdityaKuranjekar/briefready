import { useState } from "react";
import type { FormEvent } from "react";
import type { Item } from "../engine/types";
import { displayLabel, rowTitle } from "../reply";
import { Button } from "./Buttons";
import type { Action } from "./state";
import { point as copy, result } from "./copy";

export function ItemRow({ item, group, selected, showQuote, dispatch, requestFocus }: {
  item: Item; group: string; selected: boolean; showQuote: () => void; dispatch: (action: Action) => void;
  requestFocus: (id: string) => void;
}) {
  const [editing, setEditing] = useState<"rename" | "condition" | null>(null);
  const [menu, setMenu] = useState(false);
  const headingId = "item-" + item.id;
  const label = displayLabel(item);
  function closeEdit() {
    requestFocus(headingId);
    setEditing(null);
    setMenu(false);
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("value") ?? "").trim();
    if (editing === "rename" && !value) return;
    dispatch(editing === "rename" ? { type: "rename", id: item.id, title: value }
      : { type: "condition", id: item.id, condition: value });
    closeEdit();
  }

  const quotes = item.evidence.map(({ quote }) => quote);
  return <li className={"item" + (selected ? " selected" : "")}
    aria-labelledby={headingId} onKeyDown={(event) => {
      if (event.key !== "Escape" || !menu) return;
      closeEdit();
    }}>
    <div className="item-head">
      <h3 id={headingId} tabIndex={-1} dir="auto">{rowTitle(item)}</h3>
      {/* The group header already says it. Only a point that differs from its group says so again. */}
      {label !== group && <span className={"label " + label}>{copy.states[label]}</span>}
      <Button className="row-menu" aria-label={copy.changeNamed(item.title)} aria-expanded={menu}
        onClick={() => { setMenu(!menu); setEditing(null); }}>
        {copy.change}
      </Button>
    </div>
    {quotes.length ? <Button className="evidence" aria-pressed={selected}
      aria-label={copy.show(quotes.join(", "))} onClick={showQuote}>
      {quotes.map((quote, index) => <span key={index}>{index > 0 && copy.and}<mark className={item.place === "waiting" ? "" : "ok"}>“{quote}”</mark></span>)}
    </Button> : <p className="fine">{item.origin === "user" ? copy.added : copy.unmentioned}</p>}
    {item.answers?.map(({ decisionId, text }) => <p key={decisionId}>{copy.answer}<mark>{text}</mark></p>)}
    {item.condition && <p>{copy.onlyIf}<strong>{item.condition}</strong></p>}
    {item.type === "deadline" && item.origin === "client" && (item.evidence.length > 0 || Boolean(item.answers?.length)) && <p className="date-wish">
      {item.reason.startsWith(copy.wish) ? item.reason : <><strong>{copy.wish}</strong>{item.reason && <> · {item.reason}</>}</>}
    </p>}
    {editing ? <form className="edit-form" onSubmit={save}>
      <label>{editing === "rename" ? copy.name : copy.condition}
        <input autoFocus name="value" key={editing} defaultValue={editing === "rename" ? item.title : item.condition}
          required={editing === "rename"} />
      </label>
      {editing === "condition" && item.condition && <p className="fine">{copy.blank}</p>}
      <div className="actions"><Button className="line" type="submit">{copy.save}</Button>
        <Button className="txt" onClick={closeEdit}>{result.cancel}</Button></div>
    </form> : menu && <div className="actions item-menu">
      <Button className="line" onClick={() => setEditing("rename")}>{copy.rename}</Button>
      <Button className="line" onClick={() => setEditing("condition")}>{copy.includeIf}</Button>
      <Button className="line" onClick={() => {
        requestFocus("undo");
        dispatch({ type: "remove", id: item.id });
      }}>{copy.remove}</Button>
    </div>}
  </li>;
}
