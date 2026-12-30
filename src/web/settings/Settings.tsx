import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from "react";
import { loadExtra, saveExtra } from "../hidden/store";
import { forgetLearned } from "../learn/order";
import { TermsPanel } from "../terms/TermsPanel";
import { SectionIcon, type SectionId } from "./icons";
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
import { LIMITS } from "../../loop/types";
import { kindHints } from "./words";
import "./settings.css";

export interface SettingsDialogProps {
  open: boolean;
  settings: Settings;
  tabKey: TabKey;
  onSave: (next: { settings: Settings; tabKey: TabKey }) => void;
  onClose: () => void;
  onDeleteAll?: () => void;
  onForgetOrder?: () => void;
  /** Cards shown first under Connections. */
  connections?: ReactNode;
  accuracy?: ReactNode;
  /** The section to open on. */
  section?: SectionId;
}

export type { SectionId };

const SECTIONS: { id: SectionId; label: string }[] = [
  { id: "general", label: "General" },
  { id: "reading", label: "Reading" },
  { id: "ai", label: "AI" },
  { id: "connections", label: "Connections" },
  { id: "terms", label: "Your terms" },
  { id: "accuracy", label: "Accuracy" },
  { id: "privacy", label: "Privacy and data" },
];

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function SettingsDialog({ open, settings, tabKey, onSave, onClose, onDeleteAll, onForgetOrder, connections, accuracy, section }: SettingsDialogProps) {
  const titleId = useId();
  const formId = useId();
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
  const [active, setActive] = useState<SectionId>(section ?? "general");
  const [hideWords, setHideWords] = useState(loadExtra);
  const termsRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const termsTyped = useRef(false);
  // The caller passes a new onClose on every render, which must not move the focus.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // biome-ignore lint/correctness/useExhaustiveDependencies: each section starts at its top.
  useEffect(() => { contentRef.current?.scrollTo(0, 0); }, [active]);

  useEffect(() => {
    if (!open) return;
    setActive(section ?? "general");
    setHideWords(loadExtra());
    setForgot(false);
    termsTyped.current = false;
  }, [open, section]);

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
    // Sections that are not on screen have no boxes, so their controls are skipped.
    const reachable = () => Array.from(node?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
      .filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0);
    (node?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]') ?? node)?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab" || !node) return;
      const list = reachable();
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
  }, [open]);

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
    const invalid = dialogRef.current?.querySelector<HTMLInputElement>('input[type="url"]:invalid');
    if (invalid) {
      setActive("connections");
      requestAnimationFrame(() => invalid.reportValidity());
      return;
    }
    // The terms have their own form and store, so Save sends that one too.
    if (termsTyped.current) termsRef.current?.querySelector("form")?.requestSubmit();
    saveExtra(hideWords);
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

  const tabId = (id: SectionId) => `${titleId}-tab-${id}`;
  const panel = (id: SectionId) => ({
    role: "tabpanel",
    id: `${titleId}-panel-${id}`,
    "aria-labelledby": tabId(id),
    hidden: active !== id,
    className: "br-set-panel",
  });

  function moveTab(event: ReactKeyboardEvent) {
    const at = SECTIONS.findIndex((item) => item.id === active);
    const step: Record<string, number> = { ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: SECTIONS.length - 1 };
    const next = step[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const { id } = SECTIONS[(next + SECTIONS.length) % SECTIONS.length]!;
    setActive(id);
    document.getElementById(tabId(id))?.focus();
  }

  return (
    <div
      className="br-modal-backdrop br-set-backdrop"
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
        <header className="br-set-head">
          <div>
            <h2 id={titleId}>Settings</h2>
            <p>Set how BriefReady reads, writes and sends.</p>
          </div>
          <button type="button" className="br-set-close" onClick={onClose} aria-label="Close settings">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div className="br-set-body">
          <div role="tablist" aria-orientation="vertical" aria-label="Settings sections" className="br-set-menu" onKeyDown={moveTab}>
            {SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={tabId(item.id)}
                aria-controls={`${titleId}-panel-${item.id}`}
                aria-selected={active === item.id}
                tabIndex={active === item.id ? 0 : -1}
                onClick={(event) => {
                  setActive(item.id);
                  event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                }}
              >
                <SectionIcon name={item.id} />
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <div className="br-set-content" ref={contentRef}>
            <section {...panel("general")}>
              <h3>General</h3>
              <label className="br-set-row">
                <span>Kind of work</span>
                <select
                  form={formId}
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
              <div className="br-set-row">
                <span>Theme<small>Dark changes the part after the brief, the pop-ups and the menu.</small></span>
                <div className="br-set-actions" role="group" aria-label="Theme">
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
              </div>
              <label className="br-set-row">
                <span>Email signature</span>
                <input
                  form={formId}
                  type="text"
                  value={draft.emailSignature}
                  onChange={(event) => setDraft((prev) => ({ ...prev, emailSignature: event.target.value }))}
                  placeholder="Best, Sam"
                />
              </label>
              <div className="br-set-row">
                <span>Question order<small>Questions you usually ask move up. Only counts are kept, never message text.</small></span>
                <div className="br-set-actions">
                  <button type="button" className="button line" onClick={handleForgetOrder}>Forget my question order</button>
                  {forgot && <span role="status">Question order forgotten.</span>}
                </div>
              </div>
            </section>

            <section {...panel("reading")}>
              <h3>Reading</h3>
              <div className="br-set-row">
                <span>Extra missing checks<small>Follows the kind of work you chose under General.</small></span>
                {draft.workKind === "general"
                  ? <p>None for general work.</p>
                  : <ul>{kindHints(draft.workKind).map((hint) => <li key={hint}>{hint}</li>)}</ul>}
              </div>
              <label className="br-set-row">
                <span>Extra words to treat as unclear</span>
                <input
                  form={formId}
                  type="text"
                  value={unclearInput}
                  onChange={(event) => setUnclearInput(event.target.value)}
                  placeholder="soon, quick, simple, nice"
                />
              </label>
              <label className="br-set-row">
                <span>Words to hide<small>Swapped out before your text is sent. Kept in this tab only.</small></span>
                <input
                  form={formId}
                  type="text"
                  value={hideWords}
                  onChange={(event) => setHideWords(event.target.value)}
                  placeholder="Company name, project name"
                />
              </label>
            </section>

            <section {...panel("ai")}>
              <h3>AI</h3>
              <p className="br-set-note">Your own key is optional. It is kept only in this tab and clears when you close it.</p>
              <div className="br-set-row">
                <span>Provider</span>
                <div className="br-set-actions" role="group" aria-label="Provider">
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
              </div>
              <div className="br-set-row">
                <label htmlFor={`${formId}-key`}>AI key</label>
                <div className="br-set-actions">
                  <input
                    id={`${formId}-key`}
                    form={formId}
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
                  <button type="button" className="button line" disabled={testing || !keyDraft.apiKey.trim()} onClick={() => void testKey()}>
                    {testing ? "Testing..." : "Test key"}
                  </button>
                </div>
              </div>
              {testResult && (
                <p role="status" className={testResult.ok ? "br-ok" : "error"}>
                  {testResult.message}
                </p>
              )}
            </section>

            <section {...panel("connections")}>
              <h3>Connections</h3>
              {connections}
              <label className="br-set-row">
                <span>WhatsApp country code</span>
                <input
                  form={formId}
                  type="text"
                  inputMode="numeric"
                  value={draft.countryCode}
                  onChange={(event) => setDraft((prev) => ({ ...prev, countryCode: event.target.value.replace(/\D/g, "").slice(0, 4) }))}
                  placeholder="91"
                />
              </label>
              <label className="br-set-row">
                <span>Slack address<small>Saved on this device. Sent only when you send a brief there.</small></span>
                <input
                  form={formId}
                  type="url"
                  value={draft.slackUrl}
                  onChange={(event) => setDraft((prev) => ({ ...prev, slackUrl: event.target.value }))}
                  placeholder="https://hooks.slack.com/services/..."
                />
              </label>
              <label className="br-set-row">
                <span>Discord address<small>Saved on this device. Sent only when you send a brief there.</small></span>
                <input
                  form={formId}
                  type="url"
                  value={draft.discordUrl}
                  onChange={(event) => setDraft((prev) => ({ ...prev, discordUrl: event.target.value }))}
                  placeholder="https://discord.com/api/webhooks/..."
                />
              </label>
            </section>

            <section {...panel("terms")}>
              <h3 className="sr-only">Your terms</h3>
              <div ref={termsRef} onInput={() => { termsTyped.current = true; }}>
                <TermsPanel />
              </div>
            </section>

            <section {...panel("accuracy")}>
              <h3>Accuracy</h3>
              {accuracy ?? (
                <>
                  <p>See how the reading was tested and where it gets things wrong.</p>
                  <a href="#trust" onClick={onClose}>Open the accuracy page</a>
                </>
              )}
            </section>

            <section {...panel("privacy")}>
              <h3>Privacy and data</h3>
              <h4>Stays on this device</h4>
              <p>Your drafts with the client's message, these settings, the Slack and Discord addresses, your terms and the question order counts. Your AI key and words to hide stay in this tab.</p>
              <h4>Sent, and when</h4>
              <ul>
                <li>When a message is read: emails, phone numbers, names, addresses and ID numbers that are recognised are hidden first. Then it goes to our server on Cloudflare and on to the AI service (Google Gemini, or Adaption). Hiding works by patterns and can miss things.</li>
                <li>Treat what Google receives as usable to improve its products, and readable by people. With your own key, this depends on your billing.</li>
                <li>When you add screenshots: the images are sent to be read, with the boxes you draw painted over.</li>
                <li>When you use or test your own key: the key goes to our server and the AI service.</li>
                <li>When you send to Slack or Discord, or make a task: the text, and the address or token needed to deliver it.</li>
                <li>When you make a client link: the points and questions, with private details hidden, are kept on our server for up to {LIMITS.days} days or until you delete them. Replies, and any client email you add, are kept with them.</li>
                <li>Home page usage: only if you allow it.</li>
              </ul>
              <h4>Delete</h4>
              <p>This clears this device and this tab. It does not delete client links on our server.</p>
              {!confirmDelete ? (
                <button type="button" className="button line br-danger-btn" onClick={() => setConfirmDelete(true)}>
                  Delete everything on this device
                </button>
              ) : (
                <div className="br-set-actions">
                  <span className="error">This removes all drafts, settings, and keys here.</span>
                  <button type="button" className="button line br-danger-btn" onClick={handleDeleteAll}>
                    Yes, delete everything
                  </button>
                  <button type="button" className="button txt" onClick={() => setConfirmDelete(false)}>
                    Keep my data
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>

        <form id={formId} className="br-set-foot" onSubmit={handleSave} noValidate>
          <button type="button" className="button txt" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button primary">
            Save
          </button>
        </form>
      </div>
    </div>
  );
}

export { SettingsDialog as Settings };
