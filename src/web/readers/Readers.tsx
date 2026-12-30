import { useEffect, useRef, useState } from "react";
import type { Brief } from "../../engine/types";
import type { FetchLike } from "../../extract/model";
import { hideExtra, unhideExtra } from "../hidden/Hidden";
import { loadExtra } from "../hidden/store";
import { mask, unmask } from "../../privacy/mask";
import { ROLES, type Readings, type Unclear } from "../../readers/readers";
import { Button } from "../Buttons";
import { loadTabKey, ownKeyHeaders } from "../settings/store";
import "./readers.css";

const MAX_PHRASES = 4;
const MAX_PHRASE_LENGTH = 160;

const ROLE_LABELS: Record<(typeof ROLES)[number], string> = {
  designer: "Designer",
  developer: "Developer",
  client: "Client",
  tester: "Tester",
};

export interface ReaderItem {
  quote: string;
  readings: Readings;
  question: string;
}

export type ReadersOutcome =
  | { kind: "ok"; items: ReaderItem[] }
  | { kind: "error"; message: string };

/** Picks up to four candidate phrases from the brief that still appear in the masked text. */
export function collectPhrases(brief: Brief, maskedText: string): string[] {
  const lower = maskedText.toLowerCase();
  const candidates: string[] = [];

  for (const item of brief.items) {
    if (item.label !== "unclear") continue;
    const spans = item.evidence.length ? item.evidence : item.vagueWords;
    for (const span of spans) candidates.push(span.quote);
  }
  for (const q of [...brief.questions, ...brief.laterQuestions]) {
    if (q.about?.quote) candidates.push(q.about.quote);
  }
  for (const item of brief.items) {
    if (item.label === "unclear") continue;
    for (const span of item.evidence) candidates.push(span.quote);
  }
  for (const span of brief.unused) candidates.push(span.quote);

  const seen = new Set<string>();
  const picked: string[] = [];
  for (const raw of candidates) {
    const clean = raw.trim();
    const key = clean.toLowerCase();
    if (!clean || clean.length > MAX_PHRASE_LENGTH || seen.has(key)) continue;
    if (!lower.includes(key)) continue;
    seen.add(key);
    picked.push(clean);
    if (picked.length >= MAX_PHRASES) break;
  }
  return picked;
}

/** Finds the single best question from the brief for a phrase, or forms one plain question. */
export function questionForPhrase(brief: Brief, quote: string): string {
  const target = quote.trim().toLowerCase();
  const allQuestions = [...brief.questions, ...brief.laterQuestions];

  const direct = allQuestions.find((q) => q.about?.quote.trim().toLowerCase() === target);
  if (direct) return direct.ask;

  const matchingItems = brief.items.filter((item) =>
    [...item.evidence, ...item.vagueWords].some((span) => {
      const text = span.quote.trim().toLowerCase();
      return text === target || text.includes(target) || target.includes(text);
    }),
  );
  for (const item of matchingItems) {
    const linked = allQuestions.find((q) => q.itemIds.includes(item.id));
    if (linked) return linked.ask;
  }
  return `When you say "${quote.trim()}", what should be built?`;
}

export function problemMessage(code: string | undefined, status: number): string {
  if (code === "offline" || status === 0) return "You appear to be offline. Check your connection and try again.";
  if (code === "ai-off") return "AI is switched off right now.";
  if (code === "not-set-up") return "AI is not set up here yet.";
  if (code === "spend-ceiling") return "Today's AI budget is used up. Try again tomorrow.";
  if (code === "visitor-minute-limit" || code === "too-many-requests") {
    return "You ran several checks quickly. Wait a minute and try again.";
  }
  if (code === "visitor-hourly-limit" || code === "shared-hourly-limit") {
    return "The hourly AI limit was reached. Try again within the hour.";
  }
  if (code === "visitor-daily-limit" || code === "shared-daily-limit") {
    return "Today's AI reading limit was reached. Try again tomorrow.";
  }
  if (code === "rate-limited" || status === 429) return "AI is busy right now. Wait a moment and try again.";
  if (code === "timeout" || status === 504) return "AI took too long to answer. Try again.";
  if (code === "bad-own-key") return "Your saved API key looks invalid. Check it in Settings.";
  if (code === "privacy-blocked") return "Private details were still in the text, so it was not sent.";
  return "Could not run the four-reader check right now. Try again in a moment.";
}

function ownHeaders(): Record<string, string> {
  try {
    return ownKeyHeaders(loadTabKey());
  } catch {
    return {};
  }
}

function isUnclear(value: unknown): value is Unclear {
  if (!value || typeof value !== "object") return false;
  const item = value as { quote?: unknown; readings?: Record<string, unknown> };
  if (typeof item.quote !== "string" || !item.readings || typeof item.readings !== "object") return false;
  return ROLES.every((role) => typeof item.readings![role] === "string");
}

export async function requestReaders(
  brief: Brief,
  fetchFn: FetchLike = (input, init) => globalThis.fetch(input, init),
  signal?: AbortSignal,
): Promise<ReadersOutcome> {
  const masked = mask(brief.source);
  const own = hideExtra(masked.text, loadExtra());
  const phrases = collectPhrases(brief, own.text);
  if (!phrases.length) return { kind: "ok", items: [] };

  let response: Response;
  try {
    response = await fetchFn("/api/readers", {
      method: "POST",
      mode: "same-origin",
      referrerPolicy: "same-origin",
      headers: { "Content-Type": "application/json", ...ownHeaders() },
      body: JSON.stringify({ text: own.text, phrases }),
      signal,
    });
  } catch {
    return { kind: "error", message: problemMessage("offline", 0) };
  }

  const payload = await response.json().catch(() => null) as {
    unclear?: unknown;
    mode?: unknown;
    problem?: unknown;
    error?: unknown;
  } | null;

  if (!response.ok) {
    const code = typeof payload?.error === "string" ? payload.error : undefined;
    return { kind: "error", message: problemMessage(code, response.status) };
  }

  if (payload?.mode === "rules") {
    const problem = typeof payload.problem === "string" ? payload.problem : "unavailable";
    return { kind: "error", message: problemMessage(problem, response.status) };
  }

  const list = Array.isArray(payload?.unclear) ? payload.unclear.filter(isUnclear) : [];
  const items: ReaderItem[] = list.map((entry) => {
    const quote = unmask(unhideExtra(entry.quote, own.entries), masked.entries);
    return {
      quote,
      readings: entry.readings,
      question: questionForPhrase(brief, quote),
    };
  });
  return { kind: "ok", items };
}

export interface ReadersViewProps {
  status: "idle" | "loading" | "done" | "error";
  items: readonly ReaderItem[];
  error: string;
  canCheck: boolean;
  onCheck: () => void;
}

export function ReadersView({ status, items, error, canCheck, onCheck }: ReadersViewProps) {
  const loading = status === "loading";
  return (
    <section className="readers" aria-label="Four readers">
      <div className="readers-head">
        <div>
          <h2>How four people might read this</h2>
          <p className="quiet">
            Check vague phrases through a designer, developer, client, and tester lens.
          </p>
        </div>
        <Button className="line" disabled={loading || !canCheck} onClick={onCheck}>
          {loading ? "Reading..." : "See how four people read it"}
        </Button>
      </div>

      {!canCheck && <p className="quiet">No phrases to check in this message.</p>}

      {loading && (
        <p className="quiet" role="status" aria-live="polite">
          Reading with four perspectives...
        </p>
      )}

      {status === "error" && error && (
        <div className="readers-error">
          <p className="error" role="alert">{error}</p>
        </div>
      )}

      {status === "done" && items.length === 0 && (
        <p className="quiet" role="status">
          All four readers read these phrases the same way. Still check any open questions before starting.
        </p>
      )}

      {status === "done" && items.length > 0 && (
        <ul className="readers-list">
          {items.map((item) => (
            <li key={item.quote} className="readers-card">
              <p className="readers-quote">"{item.quote}"</p>
              <dl className="readers-grid">
                {ROLES.map((role) => (
                  <div key={role} className="readers-role">
                    <dt>{ROLE_LABELS[role]}</dt>
                    <dd>{item.readings[role]}</dd>
                  </div>
                ))}
              </dl>
              <p className="readers-ask">
                <strong>Question to ask:</strong> {item.question}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function Readers({ brief }: { brief: Brief }) {
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [items, setItems] = useState<ReaderItem[]>([]);
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  const canCheck = collectPhrases(brief, mask(brief.source).text).length > 0;

  useEffect(() => () => { abortRef.current?.abort(); }, []);

  async function check() {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setStatus("loading");
    setError("");
    const outcome = await requestReaders(brief, undefined, controller.signal);
    if (controller.signal.aborted) return;
    if (outcome.kind === "error") {
      setStatus("error");
      setError(outcome.message);
      return;
    }
    setItems(outcome.items);
    setStatus("done");
  }

  return <ReadersView status={status} items={items} error={error} canCheck={canCheck} onCheck={() => void check()} />;
}
