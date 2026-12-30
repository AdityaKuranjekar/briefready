import { useState } from "react";
import type { SavedBrief } from "./drafts";

export interface DraftsProps {
  items: SavedBrief[];
  activeId?: string;
  deleted?: SavedBrief | null;
  onOpen: (item: SavedBrief) => void;
  onRename: (id: string, title: string) => void;
  onDelete: (id: string) => void;
  onUndo?: () => void;
}

export function Drafts({ items, activeId, deleted, onOpen, onRename, onDelete, onUndo }: DraftsProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  function startRename(item: SavedBrief) {
    setEditingId(item.id);
    setDraftTitle(item.title);
  }

  function submitRename(id: string) {
    const trimmed = draftTitle.trim();
    if (trimmed) onRename(id, trimmed);
    setEditingId(null);
    setDraftTitle("");
  }

  return (
    <section className="desk-drafts" aria-label="Recent briefs">
      <h2 className="desk-heading">Recent briefs</h2>
      {deleted && onUndo && (
        <div className="desk-undo" role="status" aria-live="polite">
          <span>Deleted {deleted.title}.</span>
          <button type="button" className="button txt" onClick={onUndo}>
            Undo
          </button>
        </div>
      )}
      {items.length === 0 ? (
        <p className="quiet">No saved briefs on this device yet.</p>
      ) : (
        <ul className="desk-draft-list">
          {items.map((item) => {
            const editing = editingId === item.id;
            return (
              <li key={item.id} className="desk-draft-row">
                {editing ? (
                  <form
                    className="desk-rename-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      submitRename(item.id);
                    }}
                  >
                    <label className="sr-only" htmlFor={`rename-${item.id}`}>
                      Brief name
                    </label>
                    <input
                      id={`rename-${item.id}`}
                      type="text"
                      value={draftTitle}
                      onChange={(event) => setDraftTitle(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          setEditingId(null);
                          setDraftTitle("");
                        }
                      }}
                    />
                    <button type="submit" className="button line">
                      Save
                    </button>
                    <button
                      type="button"
                      className="button txt"
                      onClick={() => {
                        setEditingId(null);
                        setDraftTitle("");
                      }}
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button desk-draft-open"
                      aria-current={activeId === item.id ? "true" : undefined}
                      onClick={() => onOpen(item)}
                    >
                      {item.title}
                    </button>
                    <div className="desk-draft-actions">
                      <button type="button" className="button txt" onClick={() => startRename(item)}>
                        Rename
                      </button>
                      <button type="button" className="button txt" onClick={() => onDelete(item.id)}>
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
