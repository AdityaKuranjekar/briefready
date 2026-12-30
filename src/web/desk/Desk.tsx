import { useState } from "react";
import type { Brief } from "../../engine/types";
import { DRAFT_KEY } from "../state";
import { listDrafts, removeDraft, renameDraft, undoRemoveDraft, type DeletedBrief } from "./drafts";
import { Drafts } from "./DraftsView";
import { Menu, type MenuCommand } from "./Menu";
import { Ready } from "./ReadyView";
import "./desk.css";

/** Saved briefs. Opening one puts it back as the current draft, then the page starts from it as after any reload. */
export function Saved() {
  const [items, setItems] = useState(listDrafts);
  const [deleted, setDeleted] = useState<DeletedBrief | null>(null);
  if (!items.length && !deleted) return null;
  return <Drafts items={items} deleted={deleted?.item} onRename={(id, title) => setItems(renameDraft(id, title))}
    onOpen={(item) => {
      try { localStorage.setItem(DRAFT_KEY, item.data); } catch { return; }
      history.replaceState(null, "", location.pathname);
      location.reload();
    }}
    onDelete={(id) => { setDeleted(removeDraft(id)); setItems(listDrafts()); }}
    onUndo={() => { if (deleted) setItems(undoRemoveDraft(deleted)); setDeleted(null); }} />;
}

export function Desk({ brief, commands }: { brief: Brief | null; commands: MenuCommand[] }) {
  return <>
    <Menu commands={commands} />
    {brief ? <Ready brief={brief} /> : <Saved />}
  </>;
}
