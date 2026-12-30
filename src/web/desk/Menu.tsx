import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./menu.css";

export interface MenuCommand {
  id: string;
  name: string;
  keys?: string;
  run: () => void;
}

export interface MenuProps {
  commands: MenuCommand[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  label?: string;
}

export function isMenuShortcut(event: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): boolean {
  return Boolean((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "k");
}

export function filterCommands(commands: MenuCommand[], query: string): MenuCommand[] {
  const clean = query.trim().toLowerCase();
  if (!clean) return commands;
  const words = clean.split(/\s+/);
  return commands.filter((command) => {
    const text = `${command.name} ${command.keys ?? ""}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function nextIndex(current: number, total: number, key: string): number | null {
  if (total <= 0) return key === "ArrowDown" || key === "ArrowUp" || key === "Home" || key === "End" ? 0 : null;
  switch (key) {
    case "ArrowDown":
      return (current + 1) % total;
    case "ArrowUp":
      return (current - 1 + total) % total;
    case "Home":
      return 0;
    case "End":
      return total - 1;
    default:
      return null;
  }
}

export function Menu({ commands, open: controlledOpen, onOpenChange, label = "Quick menu" }: MenuProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  const setOpen = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setInternalOpen(next);
      onOpenChange?.(next);
      if (!next) {
        setQuery("");
        setActive(0);
        const target = restoreFocusRef.current;
        restoreFocusRef.current = null;
        if (target && typeof target.focus === "function") target.focus();
      }
    },
    [controlledOpen, onOpenChange],
  );

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!isMenuShortcut(event)) return;
      event.preventDefault();
      if (!open) {
        restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }
      setOpen(!open);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, setOpen]);

  useEffect(() => {
    if (!open) return;
    if (!restoreFocusRef.current && document.activeElement instanceof HTMLElement) {
      restoreFocusRef.current = document.activeElement;
    }
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  const matches = useMemo(() => filterCommands(commands, query), [commands, query]);
  const index = matches.length === 0 ? 0 : Math.min(active, matches.length - 1);
  const current = matches[index];

  function runCommand(command: MenuCommand | undefined) {
    if (!command) return;
    setOpen(false);
    command.run();
  }

  if (!open) return null;

  return (
    <div
      className="desk-menu-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div
        className="desk-menu"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            setOpen(false);
            return;
          }
          if (event.key === "Tab") {
            event.preventDefault();
            if (document.activeElement === inputRef.current) closeRef.current?.focus();
            else inputRef.current?.focus();
          }
        }}
      >
        <div className="desk-menu-bar">
          <label className="sr-only" htmlFor="desk-menu-input">
            Search actions
          </label>
          <input
            ref={inputRef}
            id="desk-menu-input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="desk-menu-list"
            aria-activedescendant={current ? `desk-cmd-${current.id}` : undefined}
            aria-autocomplete="list"
            value={query}
            placeholder="What do you want to do?"
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              const moved = nextIndex(index, matches.length, event.key);
              if (moved !== null) {
                event.preventDefault();
                setActive(moved);
                return;
              }
              if (event.key === "Enter") {
                event.preventDefault();
                runCommand(current);
              }
            }}
          />
          <button ref={closeRef} type="button" className="button txt" onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
        <ul id="desk-menu-list" className="desk-menu-list" role="listbox" aria-label={label}>
          {matches.length === 0 ? (
            <li className="desk-menu-empty quiet">Nothing matches that.</li>
          ) : (
            matches.map((command, at) => {
              const selected = at === index;
              return (
                <li
                  key={command.id}
                  id={`desk-cmd-${command.id}`}
                  role="option"
                  aria-selected={selected}
                  className={selected ? "desk-menu-item active" : "desk-menu-item"}
                  onMouseEnter={() => setActive(at)}
                  onClick={() => runCommand(command)}
                >
                  <span>{command.name}</span>
                  {command.keys && <kbd>{command.keys}</kbd>}
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
