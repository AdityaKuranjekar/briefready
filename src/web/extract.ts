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
  ["The model found nothing; used local rules.", "AI found no usable points"],
]);

/** Masks, asks the server, and falls back to the rules in this browser if anything goes wrong. */
export async function extractMessage(source: string, signal?: AbortSignal): Promise<ReadingResult> {
  const { points, mode, problem } = await extractSafely({ source, extractor: createServerExtractor({ signal }), rules: extractWithRules });
  return mode === "ai" ? { points, mode } : { points, mode, reason: reasons.get(problem ?? "") ?? "AI was unavailable" };
}

export function startReading(source: string, offerQuickReading: () => void) {
  const controller = new AbortController();
  const timer = setTimeout(offerQuickReading, 6_000);
  let finishQuick!: (result: ReadingResult) => void;
  const quick = new Promise<ReadingResult>((resolve) => { finishQuick = resolve; });
  const result = Promise.race([extractMessage(source, controller.signal), quick]).finally(() => clearTimeout(timer));
  return {
    result,
    useQuickReading() {
      finishQuick({ points: extractWithRules(source), mode: "rules", reason: tooSlow });
      controller.abort();
    },
  };
}
