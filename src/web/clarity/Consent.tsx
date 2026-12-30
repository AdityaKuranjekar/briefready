import { useEffect, useState } from "react";
import {
  privacyOptOut,
  readConsent,
  saveConsent,
  startClarity,
  stopClarity,
  type ConsentChoice,
} from "./clarity";
import "./consent.css";

export type ConsentProps = {
  projectId?: string;
  screen?: string;
  onChange?: (choice: "allow" | "deny") => void;
};

export function Consent({ projectId, screen = "home", onChange }: ConsentProps) {
  const [choice, setChoice] = useState<ConsentChoice>(() => readConsent());
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    if (choice === "allow" && screen === "home") {
      startClarity(projectId, screen);
    } else {
      stopClarity();
    }
  }, [choice, projectId, screen]);

  if (privacyOptOut()) return null;

  function pick(next: "allow" | "deny") {
    saveConsent(next);
    setChoice(next);
    setEditing(false);
    if (projectId) {
      if (next === "allow" && screen === "home") startClarity(projectId, screen);
      else stopClarity();
    }
    onChange?.(next);
  }

  if (choice !== null && !editing) {
    return (
      <div className="clarity-bar clarity-bar--compact" role="region" aria-label="Home page usage settings">
        <span className="clarity-status">
          Home page usage: {choice === "allow" ? "On" : "Off"}
        </span>
        <button type="button" className="clarity-link" onClick={() => setEditing(true)}>
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="clarity-bar" role="region" aria-label="Home page usage">
      <p className="clarity-text">
        Allow us to see how this home page is used? We never record messages you type or paste.
      </p>
      <div className="clarity-actions">
        <button type="button" className="clarity-btn" onClick={() => pick("allow")}>
          Allow
        </button>
        <button type="button" className="clarity-btn" onClick={() => pick("deny")}>
          No thanks
        </button>
      </div>
    </div>
  );
}
