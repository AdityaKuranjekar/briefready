import { extractWithRules } from "../extract/rules";
import { extractSafely, type SafeExtractionResult } from "../extract/run";
import { createServerExtractor, serverProblems } from "./api";

type ReadingResult = Omit<SafeExtractionResult, "problem"> & { reason?: string };

const tooSlow = "AI took too long";
const reasons: ReadonlyMap<string, string> = new Map([
  [serverProblems.offline, "you were offline"],
  [serverProblems.notSetUp, "AI isn't set up here"],
  [serverProblems.limit, "the reading limit was reached"],
  [serverProblems.timeout, tooSlow],
  ["timeout", tooSlow],
  ["privacy-blocked", "the server detected private details"],
  ["visitor-minute-limit", "you read several messages quickly; wait a minute for AI"],
  ["visitor-daily-limit", "today's AI readings for you are used up"],
  ["shared-daily-limit", "today's shared AI readings are used up"],
  ["The model found nothing; used local rules.", "AI found no usable points"],
]);

/** Masks, asks the server, and falls back to the rules in this browser if anything goes wrong. */
export async function extractMessage(source: string, signal?: AbortSignal): Promise<ReadingResult> {
  const { points, mode, problem } = await extractSafely({ source, extractor: createServerExtractor({ signal }), rules: extractWithRules });
  return mode === "ai" ? { points, mode } : { points, mode, reason: reasons.get(problem ?? "") ?? "AI was unavailable" };
}

export function startReading(source: string) {
  const controller = new AbortController();
  let finishQuick!: (result: ReadingResult) => void;
  const quick = new Promise<ReadingResult>((resolve) => { finishQuick = resolve; });
  function useRules(reason: string) {
    finishQuick({ points: extractWithRules(source), mode: "rules", reason });
    controller.abort();
  }
  const timer = setTimeout(() => useRules(tooSlow), 4_000);
  const result = Promise.race([extractMessage(source, controller.signal), quick]).finally(() => clearTimeout(timer));
  return {
    result,
    useQuickReading() {
      useRules("you skipped ahead");
    },
  };
}
