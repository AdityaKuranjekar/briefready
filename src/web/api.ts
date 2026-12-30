import { loadTabKey, ownKeyHeaders } from "./settings/store";
import { DECISIONS } from "../engine/decisions";
import type { ExtractedPoint, ExtractionProposal } from "../engine/types";
import { ExtractionError, parsePoints, type FetchLike } from "../extract/model";
import { parseDetails } from "../extract/proposals";
import type { RulesExtractionResult } from "../extract/run";

interface ServerExtractorOptions {
  fetch?: FetchLike;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export const serverProblems = {
  offline: "Server extraction is unavailable over the network.",
  notSetUp: "Server extraction is not set up.",
  limit: "Server extraction limit reached.",
  timeout: "Server extraction timed out.",
  unavailable: "Server extraction is unavailable.",
  busy: "The model is busy.",
};

const busyCodes = new Set(["unavailable", "rate-limited"]);
const rulesProblems = new Set(["timeout", "privacy-blocked", "blocked", "ai-off", "spend-ceiling", "spend-unknown"]);
const quotaCodes = new Set(["too-many-requests", "visitor-minute-limit", "visitor-hourly-limit", "visitor-daily-limit", "shared-hourly-limit", "shared-daily-limit"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isRulePoint(value: unknown): value is ExtractedPoint {
  if (!isRecord(value)) return false;
  const { type, title, quote, settles } = value;
  const decisions = DECISIONS.filter((decision) => decision.type === type);
  return decisions.length > 0 && typeof title === "string" && Boolean(title.trim()) &&
    typeof quote === "string" && Boolean(quote.trim()) && Array.isArray(settles) &&
    settles.every((entry: unknown) => isRecord(entry) && typeof entry.quote === "string" &&
      Boolean(entry.quote.trim()) && decisions.some((decision) => decision.id === entry.decisionId));
}

export function createServerExtractor({ fetch: fetchFn = globalThis.fetch.bind(globalThis), timeoutMs = 25_000, signal }: ServerExtractorOptions = {}) {
  return {
    async extract(maskedText: string) {
      const controller = new AbortController();
      const timeoutError = new ExtractionError("timeout", serverProblems.timeout);
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(timeoutError);
          controller.abort();
        }, timeoutMs);
      });

      async function requestPoints(): Promise<ExtractedPoint[] | ExtractionProposal | RulesExtractionResult> {
        let response: Response;
        try {
          response = await fetchFn("/api/extract", {
            method: "POST",
            mode: "same-origin",
            // The page's no-referrer policy would serialize the POST Origin as null.
            referrerPolicy: "same-origin",
            headers: { "Content-Type": "application/json", ...ownKeyHeaders(loadTabKey()) },
            body: JSON.stringify({ text: maskedText }),
            signal: signal ? AbortSignal.any([signal, controller.signal]) : controller.signal,
          });
        } catch {
          throw new ExtractionError("unavailable", serverProblems.offline);
        }
        const payload: unknown = await response.json().catch(() => undefined);
        if (!response.ok) {
          const code = isRecord(payload) ? payload.error : undefined;
          if (code === "timeout") throw timeoutError;
          if (typeof code === "string" && quotaCodes.has(code)) throw new ExtractionError("rate-limited", code);
          if (code === "not-set-up" || response.status === 404) throw new ExtractionError("unavailable", serverProblems.notSetUp);
          if (typeof code === "string" && busyCodes.has(code)) throw new ExtractionError("unavailable", serverProblems.busy);
          if (response.status === 429) throw new ExtractionError("rate-limited", serverProblems.limit);
          if (response.status === 504) throw timeoutError;
          throw new ExtractionError("unavailable", serverProblems.unavailable);
        }

        if (isRecord(payload) && Array.isArray(payload.points)) {
          if (payload.mode === "rules") {
            // Server rules can produce more points or longer quotes than the model.
            if (payload.points.every(isRulePoint)) {
              const { problem } = payload;
              return {
                points: payload.points,
                mode: "rules",
                problem: typeof problem === "string" && rulesProblems.has(problem) ? problem : undefined,
                ...(parseDetails(payload).reading ? { reading: parseDetails(payload).reading } : {}),
              };
            }
          } else {
            const { points, dropped } = parsePoints(payload.points);
            const details = parseDetails(payload);
            if (dropped.length === 0) return Object.keys(details).length ? { points, ...details } : points;
          }
        }
        throw new ExtractionError("bad-response", "Server returned invalid extraction data.");
      }

      try {
        return await Promise.race([deadline, requestPoints()]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
