import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { Item } from "../engine/types";
import { displayLabel, rowTitle } from "../reply";
import { Button } from "./Buttons";
import type { Action } from "./state";

export const stateName = { confirmed: "Clear", unclear: "Unclear", missing: "Missing" } as const;

export function ItemRow({ item, selected, showQuote, dispatch, requestFocus, children }: {
  item: Item; selected: boolean; showQuote: () => void; dispatch: (action: Action) => void;
  requestFocus: (id: string) => void; children?: ReactNode;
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
  return <li className={"item" + (children ? " active-item" : "") + (selected ? " selected" : "")}
    aria-labelledby={headingId} onKeyDown={(event) => {
      if (event.key !== "Escape" || !menu) return;
      closeEdit();
    }}>
    <div className="item-head">
      <h3 id={headingId} tabIndex={-1}>{rowTitle(item)}</h3>
      <span className={"label " + label}>{stateName[label]}</span>
      <Button className="row-menu" aria-label={"Change " + item.title} aria-expanded={menu}
        onClick={() => { setMenu(!menu); setEditing(null); }}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
          <circle cx="4" cy="10" r="1.5" /><circle cx="10" cy="10" r="1.5" /><circle cx="16" cy="10" r="1.5" />
        </svg>
      </Button>
    </div>
    {quotes.length ? <Button className="evidence" aria-pressed={selected}
      aria-label={"Show in their message: " + quotes.join(", ")} onClick={showQuote}>
      {quotes.map((quote, index) => <span key={index}>{index > 0 && " and "}<mark data-result-quote={quote}>“{quote}”</mark></span>)}
    </Button> : <p className="fine">{item.origin === "user" ? "You added this." : "They didn't mention it."}</p>}
    {item.answers?.map(({ decisionId, text }) => <p key={decisionId}>Their answer: <mark>{text}</mark></p>)}
    {item.condition && <p>Included only if <strong>{item.condition}</strong></p>}
    {item.type === "deadline" && item.origin === "client" && (item.evidence.length > 0 || Boolean(item.answers?.length)) && <p className="date-wish">
      <strong>Their wish, not your promise</strong>{item.reason && <> · {item.reason}</>}
    </p>}
    {editing ? <form className="edit-form" onSubmit={save}>
      <label>{editing === "rename" ? "Item name" : "Include it only if…"}
        <input autoFocus name="value" key={editing} defaultValue={editing === "rename" ? item.title : item.condition}
          required={editing === "rename"} />
      </label>
      {editing === "condition" && item.condition && <p className="fine">Leave blank to remove the condition.</p>}
      <div className="actions"><Button variant="choice" type="submit">Save</Button>
        <Button onClick={closeEdit}>Cancel</Button></div>
    </form> : menu && <div className="actions item-menu">
      <Button variant="choice" onClick={() => setEditing("rename")}>Rename</Button>
      <Button variant="choice" onClick={() => setEditing("condition")}>Include only if…</Button>
      <Button variant="choice" onClick={() => {
        requestFocus("undo");
        dispatch({ type: "remove", id: item.id });
      }}>Remove</Button>
    </div>}
    {children}
  </li>;
}
