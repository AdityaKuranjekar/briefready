import { classifyReading, messageView } from "../extract/guard";
import { extractWithRules } from "../extract/rules";
import { extractSafely, type SafeExtractionResult } from "../extract/run";
import { createServerExtractor, serverProblems } from "./api";
import { loadExtra, withHidden } from "./hidden/store";

type ReadingResult = Omit<SafeExtractionResult, "problem"> & { reason?: string };

const tooSlow = "AI took too long";
const reasons: ReadonlyMap<string, string> = new Map([
  [serverProblems.offline, "you were offline"],
  [serverProblems.notSetUp, "AI isn't set up here"],
  [serverProblems.limit, "the reading limit was reached"],
  [serverProblems.timeout, tooSlow],
  [serverProblems.busy, "AI is busy"],
  ["ai-off", "AI is switched off"],
  ["spend-ceiling", "today's AI budget is used up"],
  ["spend-unknown", "AI is busy"],
  ["timeout", tooSlow],
  ["privacy-blocked", "the server detected private details"],
  ["visitor-minute-limit", "you read several messages quickly; wait a minute for AI"],
  ["visitor-hourly-limit", "you have read many messages this hour; AI is back within the hour"],
  ["visitor-daily-limit", "today's AI readings for you are used up"],
  ["shared-daily-limit", "today's shared AI readings are used up"],
  ["shared-hourly-limit", "many people are reading right now; AI is back within the hour"],
  ["too-many-requests", "you read several messages quickly; wait a minute for AI"],
  ["The model found nothing; used local rules.", "AI found no usable points"],
]);

/** Masks, asks the server, and falls back to the rules in this browser if anything goes wrong. */
export async function extractMessage(source: string, signal?: AbortSignal): Promise<ReadingResult> {
  const server = createServerExtractor({ signal });
  const extractor = { extract: (text: string) => withHidden(text, loadExtra(), (safe) => server.extract(safe)) };
  const { problem, ...result } = await extractSafely({ source, extractor, rules: extractWithRules });
  // A blocked message never reaches the server, so there is no fallback to explain.
  if (result.mode === "ai" || result.reading && !problem) return result;
  return { ...result, reason: reasons.get(problem ?? "") ?? "AI was unavailable" };
}

function quickRules(source: string, reason: string): ReadingResult {
  const view = messageView(source);
  const points = view.blocked ? [] : extractWithRules(view.text);
  const reading = classifyReading(view, points);
  return reading.kind === "request" ? { points, mode: "rules", reason } : { points: [], mode: "rules", reason, reading };
}

export function startReading(source: string) {
  const controller = new AbortController();
  let finishQuick!: (result: ReadingResult) => void;
  const quick = new Promise<ReadingResult>((resolve) => { finishQuick = resolve; });
  function useRules(reason: string) {
    finishQuick(quickRules(source, reason));
    controller.abort();
  }
  const timer = setTimeout(() => useRules(tooSlow), 12_000);
  const result = Promise.race([extractMessage(source, controller.signal), quick]).finally(() => clearTimeout(timer));
  return {
    result,
    useQuickReading() {
      useRules("you skipped ahead");
    },
  };
}
