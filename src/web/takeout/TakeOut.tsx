import { hideAll } from "../hidden/store";
import { useEffect, useId, useRef, useState } from "react";
import type { Brief } from "../../engine/types";
import type { Settings } from "../settings/store";
import {
  briefTitle,
  formatFor,
  gmailUrl,
  mailtoUrl,
  toEmail,
  toWhatsApp,
  whatsAppUrl,
  type TakeOutFormat,
} from "./formats";
import "../settings/settings.css";
import "./takeout.css";

export interface TakeOutProps {
  brief: Brief;
  settings: Settings;
  defaultOpen?: boolean;
}

const FORMATS: { id: TakeOutFormat; label: string }[] = [
  { id: "whatsapp", label: "WhatsApp" },
  { id: "email", label: "Email" },
  { id: "markdown", label: "Markdown" },
  { id: "jira", label: "Jira CSV" },
  { id: "linear", label: "Linear" },
  { id: "notion", label: "Notion" },
];

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function TakeOut({ brief, settings, defaultOpen = false }: TakeOutProps) {
  const titleId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnToRef = useRef<HTMLElement | null>(null);

  const [open, setOpen] = useState(defaultOpen);
  const [format, setFormat] = useState<TakeOutFormat>("whatsapp");
  const [phone, setPhone] = useState("");
  const [emailTo, setEmailTo] = useState("");
  const [slackUrl, setSlackUrl] = useState(settings.slackUrl);
  const [discordUrl, setDiscordUrl] = useState(settings.discordUrl);
  const [notice, setNotice] = useState("");
  const [pushing, setPushing] = useState<"slack" | "discord" | null>(null);
  const [pushStatus, setPushStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    setSlackUrl(settings.slackUrl);
    setDiscordUrl(settings.discordUrl);
  }, [settings.slackUrl, settings.discordUrl]);

  useEffect(() => {
    if (!open) return;
    returnToRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : triggerRef.current;
    const node = dialogRef.current;
    const focusables = node ? Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
    (focusables[0] ?? node)?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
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
      (returnToRef.current ?? triggerRef.current)?.focus();
    };
  }, [open]);

  const active = formatFor(brief, format, settings.emailSignature);
  const mail = toEmail(brief, settings.emailSignature);
  const waText = toWhatsApp(brief);

  async function copySelected() {
    try {
      await navigator.clipboard.writeText(active.content);
      setNotice("Copied to clipboard.");
    } catch {
      setNotice("Could not copy here.");
    }
  }

  function downloadSelected() {
    const blob = new Blob([active.content], { type: active.mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = active.filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(`Downloaded ${active.filename}.`);
  }

  async function sendWebhook(provider: "slack" | "discord") {
    const target = (provider === "slack" ? slackUrl : discordUrl).trim();
    if (!target || pushing) return;
    setPushing(provider);
    setPushStatus(null);
    try {
      const response = await fetch("/api/push", {
        method: "POST",
        referrerPolicy: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          url: target,
          title: hideAll(briefTitle(brief)),
          text: hideAll(waText),
          questions: brief.questions.map((q) => hideAll(q.ask)),
        }),
      });
      if (response.ok) {
        setPushStatus({ ok: true, message: `Sent to ${provider === "slack" ? "Slack" : "Discord"}.` });
      } else {
        const body = (await response.json().catch(() => ({}))) as { error?: string };
        setPushStatus({
          ok: false,
          message: body.error === "invalid-webhook"
            ? "Check that this is a valid Slack or Discord address."
            : "Could not send right now.",
        });
      }
    } catch {
      setPushStatus({ ok: false, message: "Could not reach the server." });
    } finally {
      setPushing(null);
    }
  }

  return (
    <div className="br-takeout-wrap">
      <button
        ref={triggerRef}
        type="button"
        className="button line"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setNotice("");
          setPushStatus(null);
          setOpen(true);
        }}
      >
        Send or save
      </button>

      {open && (
        <div
          className="br-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            className="br-modal br-takeout"
          >
            <div className="br-modal-head">
              <h2 id={titleId}>Send or save</h2>
              <button type="button" className="button txt" onClick={() => setOpen(false)} aria-label="Close send or save">
                Close
              </button>
            </div>

            <section className="br-group">
              <h3>Copy or download</h3>
              <div className="br-row" role="group" aria-label="Format">
                {FORMATS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="button line br-pill"
                    aria-pressed={format === item.id}
                    onClick={() => {
                      setFormat(item.id);
                      setNotice("");
                    }}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <pre className="br-preview">{active.content}</pre>
              <div className="br-row">
                <button type="button" className="button primary" onClick={() => void copySelected()}>
                  Copy text
                </button>
                <button type="button" className="button line" onClick={downloadSelected}>
                  Download file
                </button>
                {notice && <span role="status" className="br-ok">{notice}</span>}
              </div>
            </section>

            <section className="br-group">
              <h3>Send to client</h3>
              <div className="br-input-row">
                <input
                  type="tel"
                  aria-label="Client WhatsApp number"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder="Phone number (optional)"
                />
                <a
                  className="button line"
                  href={whatsAppUrl(waText, phone, settings.countryCode)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  WhatsApp
                </a>
              </div>
              <div className="br-input-row">
                <input
                  type="email"
                  aria-label="Client email address"
                  value={emailTo}
                  onChange={(event) => setEmailTo(event.target.value)}
                  placeholder="Client email (optional)"
                />
                <a
                  className="button line"
                  href={gmailUrl(mail.subject, mail.body, emailTo)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Gmail
                </a>
                <a className="button line" href={mailtoUrl(mail.subject, mail.body, emailTo)}>
                  Mail app
                </a>
              </div>
            </section>

            <section className="br-group">
              <h3>Send to team</h3>
              <div className="br-input-row">
                <input
                  type="url"
                  aria-label="Slack address"
                  value={slackUrl}
                  onChange={(event) => setSlackUrl(event.target.value)}
                  placeholder="https://hooks.slack.com/services/..."
                />
                <button
                  type="button"
                  className="button line"
                  disabled={pushing !== null || !slackUrl.trim()}
                  onClick={() => void sendWebhook("slack")}
                >
                  {pushing === "slack" ? "Sending..." : "Send to Slack"}
                </button>
              </div>
              <div className="br-input-row">
                <input
                  type="url"
                  aria-label="Discord address"
                  value={discordUrl}
                  onChange={(event) => setDiscordUrl(event.target.value)}
                  placeholder="https://discord.com/api/webhooks/..."
                />
                <button
                  type="button"
                  className="button line"
                  disabled={pushing !== null || !discordUrl.trim()}
                  onClick={() => void sendWebhook("discord")}
                >
                  {pushing === "discord" ? "Sending..." : "Send to Discord"}
                </button>
              </div>
              {pushStatus && (
                <p role="status" className={pushStatus.ok ? "br-ok" : "error"}>
                  {pushStatus.message}
                </p>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
