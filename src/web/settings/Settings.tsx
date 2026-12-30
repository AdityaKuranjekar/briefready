import { useEffect, useId, useRef, useState } from "react";
import { forgetLearned } from "../learn/order";
import {
  DEFAULT_SETTINGS,
  DEFAULT_TAB_KEY,
  WORK_KINDS,
  applyTheme,
  deleteEverythingOnDevice,
  parseUnclearWords,
  saveSettings,
  saveTabKey,
  type OwnProvider,
  type Settings,
  type TabKey,
  type WorkKind,
} from "./store";
import "./settings.css";

export interface SettingsDialogProps {
  open: boolean;
  settings: Settings;
  tabKey: TabKey;
  onSave: (next: { settings: Settings; tabKey: TabKey }) => void;
  onClose: () => void;
  onDeleteAll?: () => void;
  onForgetOrder?: () => void;
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function SettingsDialog({ open, settings, tabKey, onSave, onClose, onDeleteAll, onForgetOrder }: SettingsDialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnToRef = useRef<HTMLElement | null>(null);

  const [draft, setDraft] = useState<Settings>(settings);
  const [unclearInput, setUnclearInput] = useState(settings.extraUnclear.join(", "));
  const [keyDraft, setKeyDraft] = useState<TabKey>(tabKey);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [forgot, setForgot] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(settings);
    setUnclearInput(settings.extraUnclear.join(", "));
    setKeyDraft(tabKey);
    setShowKey(false);
    setTesting(false);
    setTestResult(null);
    setConfirmDelete(false);
  }, [open, settings, tabKey]);

  useEffect(() => {
    if (!open) return;
    returnToRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const node = dialogRef.current;
    const focusables = node ? Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
    (focusables[0] ?? node)?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !node) return;
      const list = Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (!list.length) {
        event.preventDefault();
        return;
      }
      const first = list[0]!;
      const last = list[list.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || !node.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !node.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      returnToRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  async function testKey() {
    const trimmed = keyDraft.apiKey.trim();
    if (!trimmed || testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const response = await fetch("/api/test-key", {
        method: "POST",
        referrerPolicy: "same-origin",
        headers: {
          "X-Own-Key": trimmed,
          "X-Own-Provider": keyDraft.provider,
        },
      });
      const body = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      setTestResult({
        ok: Boolean(body.ok),
        message: body.message || (response.ok ? "Key works." : "Could not check this key."),
      });
    } catch {
      setTestResult({ ok: false, message: "Could not reach the server." });
    } finally {
      setTesting(false);
    }
  }

  function handleSave(event: React.FormEvent) {
    event.preventDefault();
    const savedSettings = saveSettings({
      ...draft,
      extraUnclear: parseUnclearWords(unclearInput),
    });
    const savedKey = saveTabKey(keyDraft);
    applyTheme(savedSettings.theme);
    onSave({ settings: savedSettings, tabKey: savedKey });
    onClose();
  }

  function handleForgetOrder() {
    forgetLearned();
    onForgetOrder?.();
    setForgot(true);
  }

  function handleDeleteAll() {
    deleteEverythingOnDevice();
    applyTheme(DEFAULT_SETTINGS.theme);
    // Saving again here would write back what was just deleted.
    if (onDeleteAll) onDeleteAll();
    else onSave({ settings: { ...DEFAULT_SETTINGS, extraUnclear: [] }, tabKey: { ...DEFAULT_TAB_KEY } });
    onClose();
  }

  return (
    <div
      className="br-modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="br-modal br-settings"
      >
        <div className="br-modal-head">
          <h2 id={titleId}>Settings</h2>
          <button type="button" className="button txt" onClick={onClose} aria-label="Close settings">
            Close
          </button>
        </div>

        <form onSubmit={handleSave} className="br-settings-form">
          <fieldset className="br-group">
            <legend>Own AI key</legend>
            <p className="quiet">Kept only in this tab. It clears when you close the tab.</p>
            <div className="br-row">
              {(["gemini", "adaption"] as OwnProvider[]).map((provider) => (
                <button
                  key={provider}
                  type="button"
                  className="button line br-pill"
                  aria-pressed={keyDraft.provider === provider}
                  onClick={() => {
                    setTestResult(null);
                    setKeyDraft((prev) => ({ ...prev, provider }));
                  }}
                >
                  {provider === "gemini" ? "Gemini" : "Adaption"}
                </button>
              ))}
            </div>
            <label className="br-field">
              <span>AI key</span>
              <div className="br-input-row">
                <input
                  type={showKey ? "text" : "password"}
                  autoComplete="off"
                  spellCheck={false}
                  value={keyDraft.apiKey}
                  onChange={(event) => {
                    setTestResult(null);
                    setKeyDraft((prev) => ({ ...prev, apiKey: event.target.value }));
                  }}
                  placeholder={keyDraft.provider === "gemini" ? "AIza..." : "adp_..."}
                />
                <button type="button" className="button line" onClick={() => setShowKey((v) => !v)}>
                  {showKey ? "Hide" : "Show"}
                </button>
                <button
                  type="button"
                  className="button line"
                  disabled={testing || !keyDraft.apiKey.trim()}
                  onClick={() => void testKey()}
                >
                  {testing ? "Testing..." : "Test key"}
                </button>
              </div>
            </label>
            {testResult && (
              <p role="status" className={testResult.ok ? "br-ok" : "error"}>
                {testResult.message}
              </p>
            )}
          </fieldset>

          <fieldset className="br-group">
            <legend>Work and wording</legend>
            <label className="br-field">
              <span>Kind of work</span>
              <select
                value={draft.workKind}
                onChange={(event) => setDraft((prev) => ({ ...prev, workKind: event.target.value as WorkKind }))}
              >
                {WORK_KINDS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="br-field">
              <span>Extra words to treat as unclear</span>
              <input
                type="text"
                value={unclearInput}
                onChange={(event) => setUnclearInput(event.target.value)}
                placeholder="soon, quick, simple, nice"
              />
            </label>

            <label className="br-field">
              <span>Email signature</span>
              <input
                type="text"
                value={draft.emailSignature}
                onChange={(event) => setDraft((prev) => ({ ...prev, emailSignature: event.target.value }))}
                placeholder="Best, Sam"
              />
            </label>

            <label className="br-field">
              <span>Country code</span>
              <input
                type="text"
                inputMode="numeric"
                value={draft.countryCode}
                onChange={(event) => setDraft((prev) => ({ ...prev, countryCode: event.target.value.replace(/\D/g, "").slice(0, 4) }))}
                placeholder="91"
              />
            </label>
          </fieldset>

          <fieldset className="br-group">
            <legend>Slack and Discord</legend>
            <p className="quiet">Saved only on this device. Our server never logs it.</p>
            <label className="br-field">
              <span>Slack address</span>
              <input
                type="url"
                value={draft.slackUrl}
                onChange={(event) => setDraft((prev) => ({ ...prev, slackUrl: event.target.value }))}
                placeholder="https://hooks.slack.com/services/..."
              />
            </label>
            <label className="br-field">
              <span>Discord address</span>
              <input
                type="url"
                value={draft.discordUrl}
                onChange={(event) => setDraft((prev) => ({ ...prev, discordUrl: event.target.value }))}
                placeholder="https://discord.com/api/webhooks/..."
              />
            </label>
          </fieldset>

          <fieldset className="br-group">
            <legend>Appearance</legend>
            <p className="quiet">Dark changes the part after the brief, the pop-ups and the menu.</p>
            <div className="br-row">
              {(["light", "dark"] as const).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  className="button line br-pill"
                  aria-pressed={draft.theme === choice}
                  onClick={() => setDraft((prev) => ({ ...prev, theme: choice }))}
                >
                  {choice === "light" ? "Light" : "Dark"}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="br-group br-danger">
            <legend>This device</legend>
            <p className="quiet">Questions you usually ask move up. Only counts are kept here, never message text.</p>
            <div className="br-row">
              <button type="button" className="button line" onClick={handleForgetOrder}>Forget my question order</button>
              {forgot && <span role="status">Question order forgotten.</span>}
            </div>
            {!confirmDelete ? (
              <button type="button" className="button line br-danger-btn" onClick={() => setConfirmDelete(true)}>
                Delete everything on this device
              </button>
            ) : (
              <div className="br-row">
                <span className="error">This removes all drafts, settings, and keys here.</span>
                <button type="button" className="button line br-danger-btn" onClick={handleDeleteAll}>
                  Yes, delete everything
                </button>
                <button type="button" className="button txt" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </button>
              </div>
            )}
          </fieldset>

          <div className="br-modal-foot">
            <button type="button" className="button txt" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button primary">
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export { SettingsDialog as Settings };
