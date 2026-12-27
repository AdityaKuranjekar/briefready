import { extractWithRules } from "../extract/rules";
import { extractSafely, type SafeExtractionResult } from "../extract/run";
import { createServerExtractor } from "./api";

/** Masks, asks the server, and falls back to the rules in this browser if anything goes wrong. */
export function extractMessage(source: string): Promise<SafeExtractionResult> {
  return extractSafely({ source, extractor: createServerExtractor(), rules: extractWithRules });
}
